/**
 * POST /api/schedule/:target/:id/meal: «Quedamos aquí» (ADR-308).
 *
 * Where we eat is one more moment of the running order, of kind `lunch` or
 * `dinner`, that points at a place. One touch in «Comer» puts the day's meal
 * of that kind at that hour and that place: it MOVES the one the order has
 * (keeping its id, words and notes) or adds one, placed by its hour
 * (`putMeal`). The write goes THROUGH the collab doc, which manda on the
 * running order (ADR-090 P2); the DO re-checks the person and materializes
 * the rows before it answers.
 *
 * Body, to put: `{ kind, at, place_id? | address? | found? }`
 *   · `place_id`: a company place of this order's space;
 *   · `address`: a loose address;
 *   · `found`: a place from the search (`/api/maps/eat`), kept as a company
 *     place `visited` (the one Hoy asks «¿Os gustó?» about) unless the
 *     company already keeps it; of Google only its id (its terms).
 *   → `{ slot_id, previous, place_id }`: `previous` is the meal as it was
 *   (null: it is new), for «Deshacer».
 *
 * Body, to undo: `{ undo: { slot_id, previous } }`: puts `previous` back,
 * or takes the new meal out. → `{ undone: true }`.
 *
 * 403 without `edit:performance` on the order (the doc's gate); 503
 * `collab_unavailable` when the doc cannot be reached (nothing written).
 */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { pgGet, pgInsert, pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { json } from '$lib/server/http';
import { jwtSubject } from '$lib/server/auth';
import { RUNNING_ORDER_TARGETS, placeByTime } from '$lib/running-order';
import { MEAL_KINDS, putMeal } from '$lib/meal';
import { PLACE_PROVIDER, PLACE_REF } from '$lib/company-place';
import { putMomentInDoc, readScheduleInDoc, removeMomentInDoc, type DocMoment } from '$lib/server/collab-schedule';

const ParamsSchema = v.object({
  target: v.picklist(RUNNING_ORDER_TARGETS),
  id: v.pipe(v.string(), v.uuid()),
});

const text = (max: number) => v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(max), v.check((s) => !s.includes('\n'), 'one line'));
const uuid = v.pipe(v.string(), v.uuid());
const iso = v.pipe(v.string(), v.isoTimestamp());

const PutSchema = v.object({
  kind: v.picklist(MEAL_KINDS),
  at: iso,
  place_id: v.nullish(uuid),
  address: v.nullish(text(300)),
  found: v.nullish(
    v.object({
      provider: v.pipe(v.string(), v.regex(PLACE_PROVIDER)),
      ref: v.pipe(v.string(), v.maxLength(300), v.regex(PLACE_REF), v.check((s) => !s.includes('..'), 'not a path')),
      name: v.nullish(text(200)),
      address: v.nullish(text(300)),
      venue_id: v.nullish(uuid),
      city: v.nullish(text(120)),
    }),
  ),
});

const MomentSchema = v.object({
  id: uuid,
  kind: v.nullable(v.string()),
  label: v.nullable(v.string()),
  at: iso,
  ends_at: v.nullable(iso),
  notes: v.nullable(v.string()),
  place_id: v.nullish(uuid),
  address: v.nullish(v.string()),
});

const UndoSchema = v.object({
  undo: v.object({ slot_id: uuid, previous: v.nullable(MomentSchema) }),
});

type Parent = { id: string; project_id: string; workspace_id: string };

const docMoment = (m: v.InferOutput<typeof MomentSchema> | (Omit<DocMoment, 'place_id' | 'address'> & { place_id?: string | null; address?: string | null })): DocMoment => ({
  id: m.id,
  kind: m.kind,
  label: m.label,
  at: m.at,
  ends_at: m.ends_at,
  notes: m.notes,
  place_id: m.place_id ?? null,
  address: m.place_id ? null : (m.address ?? null),
});

export const POST: RequestHandler = async ({ request, params, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;
  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);
  const userId = jwtSubject(jwt);
  if (!userId) return json({ error: 'missing_authorization' }, 401);

  const p = v.safeParse(ParamsSchema, params);
  if (!p.success) return json({ error: 'invalid_target' }, 400);
  const { target, id } = p.output;

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return json({ error: 'invalid_json' }, 400);
  }
  const ns = platform.env.ROADSHEET_COLLAB;
  if (!ns) return json({ error: 'collab_unavailable' }, 503);
  const route = 'POST /api/schedule/[target]/[id]/meal';

  // ── The order, as this person may write it ────────────────────────────
  let parent: Parent | undefined;
  try {
    const search = new URLSearchParams({ select: 'id,project_id,workspace_id', id: `eq.${id}`, deleted_at: 'is.null', limit: '1' });
    parent = (await pgGet<Parent>(env, target, jwt, { search })).data[0];
    if (!parent) return json({ error: 'not_found' }, 404);
    const perm = await pgPostRpc<boolean>(env, 'has_permission', jwt, { p_project_id: parent.project_id, p_perm: 'edit:performance' });
    if (perm.data[0] !== true) return json({ error: 'forbidden' }, 403);
  } catch (err) {
    return pgErrorResponse(err, { route, requestId: locals.requestId }, { passUpstream: [401, 403] });
  }

  const failed = (error: unknown) => {
    console.error(JSON.stringify({ level: 'error', kind: 'meal_put_failed', request_id: locals.requestId ?? null, message: error instanceof Error ? error.message : String(error) }));
    return json({ error: 'collab_unavailable' }, 503);
  };

  // ── «Deshacer» ────────────────────────────────────────────────────────
  if (raw && typeof raw === 'object' && 'undo' in raw) {
    const u = v.safeParse(UndoSchema, raw);
    if (!u.success || (u.output.undo.previous && u.output.undo.previous.id !== u.output.undo.slot_id)) {
      return json({ error: 'invalid_body' }, 400);
    }
    const { slot_id, previous } = u.output.undo;
    try {
      if (previous) {
        const order = await readScheduleInDoc(ns, target, id);
        const back = docMoment(previous);
        const at = order.findIndex((m) => m.id === slot_id);
        const index = placeByTime(order, back, at >= 0 ? at : undefined).indexOf(back);
        await putMomentInDoc(ns, target, id, userId, back, index);
      } else {
        await removeMomentInDoc(ns, target, id, userId, slot_id);
      }
    } catch (error) {
      return failed(error);
    }
    return json({ undone: true });
  }

  // ── «Quedamos aquí» ───────────────────────────────────────────────────
  const b = v.safeParse(PutSchema, raw);
  if (!b.success) return json({ error: 'invalid_body', hint: b.issues[0]?.message }, 400);
  const body = b.output;

  let placeId: string | null = null;
  try {
    if (body.place_id) {
      // A company place of THIS space (the doc would drop any other).
      const search = new URLSearchParams({ select: 'id', id: `eq.${body.place_id}`, workspace_id: `eq.${parent.workspace_id}`, limit: '1' });
      placeId = (await pgGet<{ id: string }>(env, 'company_place', jwt, { search })).data[0]?.id ?? null;
      if (!placeId) return json({ error: 'invalid_place' }, 400);
    } else if (body.found) {
      const f = body.found;
      const google = f.provider === 'google';
      // The company keeps it already: that one. Else it is a visit that waits for its «¿Os gustó?».
      const had = await pgGet<{ id: string }>(env, 'company_place', jwt, {
        search: new URLSearchParams({ select: 'id', workspace_id: `eq.${parent.workspace_id}`, place_provider: `eq.${f.provider}`, place_ref: `eq.${f.ref}`, kind: 'neq.visited', limit: '1' }),
      });
      placeId = had.data[0]?.id ?? null;
      if (!placeId) {
        const { data } = await pgInsert<{ id: string }>(
          env,
          'company_place',
          jwt,
          {
            workspace_id: parent.workspace_id,
            kind: 'visited',
            place_provider: f.provider,
            place_ref: f.ref,
            google_place_id: google ? f.ref : null,
            // Of Google only the id (its terms); OpenStreetMap's name and address are ours to keep (ODbL).
            name: google ? null : (f.name ?? null),
            address: google ? null : (f.address ?? null),
            venue_id: f.venue_id ?? null,
            city: f.city ?? null,
            visit_at: body.at,
          },
          { search: new URLSearchParams({ select: 'id' }) },
        );
        placeId = data[0]?.id ?? null;
        if (!placeId) return json({ error: 'forbidden' }, 403);
      }
    }
  } catch (err) {
    return pgErrorResponse(
      err,
      { route, requestId: locals.requestId },
      { passUpstream: [401, 403], codes: { '42501': { status: 403, error: 'forbidden' }, '23514': { status: 400, error: 'invalid_place' } } },
    );
  }

  try {
    const order = await readScheduleInDoc(ns, target, id);
    const plan = putMeal(order, { kind: body.kind, at: body.at, place_id: placeId, address: placeId ? null : (body.address ?? null) }, crypto.randomUUID());
    await putMomentInDoc(ns, target, id, userId, docMoment(plan.moment), plan.index);
    return json({ slot_id: plan.moment.id, previous: plan.previous ? docMoment(plan.previous) : null, place_id: placeId });
  } catch (error) {
    return failed(error);
  }
};
