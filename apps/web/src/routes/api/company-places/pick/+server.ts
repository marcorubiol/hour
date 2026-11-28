/**
 * POST /api/company-places/pick — a place tapped in «Comer» (G1, ADR-276):
 * it becomes a stop of the trip, or a note of the day without one, and a
 * `visited` row that asks «¿Os gustó?» after the meal (G2).
 *
 * Body: `{ workspace_id, name, google_place_id?, stage_id?, day,
 * performance_id?, visit_at, city?, venue_id?, route_from?, route_to? }`.
 *
 * - With a leg: «Parada: Casa Pepe» appended to the leg's notes
 *   (`update_travel_stage` replaces the leg whole, so the rest is sent as
 *   read). The name is the person's choice written into their plan; the
 *   address is not copied (the link opens it).
 * - Without: a private note of the day (ADR-093), on the performance when
 *   there is one: «Comer: Casa Pepe».
 * - A Google place picked that is not yet the company's: a `visited` row
 *   with only its `place_id` (Google's terms) and when you eat.
 *
 * → `{ stop: 'leg' | 'note', place? }`.
 */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { pgGet, pgInsert, pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { json } from '$lib/server/http';
import { readStage } from '$lib/server/maps-stage';
import { COMPANY_PLACE_SELECT, withStopLine, type CompanyPlace } from '$lib/company-place';
import { stageRpcArgs, type StageInput } from '$lib/travel-stage';

const uuid = v.pipe(v.string(), v.uuid());
const opt = (max: number) => v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(max))));

const BodySchema = v.object({
  workspace_id: uuid,
  name: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(200)),
  /** «Parada» / «Comer», in the person's language. */
  label: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(40)),
  google_place_id: opt(300),
  stage_id: v.optional(v.nullable(uuid)),
  performance_id: v.optional(v.nullable(uuid)),
  day: v.pipe(v.string(), v.isoDate()),
  visit_at: v.pipe(v.string(), v.isoTimestamp()),
  city: opt(120),
  venue_id: v.optional(v.nullable(uuid)),
  route_from: opt(120),
  route_to: opt(120),
});

export const POST: RequestHandler = async ({ request, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;
  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return json({ error: 'invalid_json' }, 400);
  }
  const parsed = v.safeParse(BodySchema, raw);
  if (!parsed.success) return json({ error: 'invalid_body', hint: parsed.issues[0]?.message }, 400);
  const b = parsed.output;
  const line = `${b.label}: ${b.name}`;

  try {
    let stop: 'leg' | 'note';
    const leg = b.stage_id ? await readStage(env, jwt, b.stage_id) : null;
    if (b.stage_id && !leg) return json({ error: 'not_found' }, 404);
    if (leg) {
      const input: StageInput = {
        mode: leg.mode,
        from_city: leg.from_city,
        from_country: leg.from_country,
        from_place: leg.from_place,
        to_city: leg.to_city,
        to_country: leg.to_country,
        to_place: leg.to_place,
        depart_at: leg.depart_at,
        arrive_at: leg.arrive_at,
        depart_tz: leg.depart_tz,
        arrive_tz: leg.arrive_tz,
        from_venue_id: leg.from_venue_id,
        to_venue_id: leg.to_venue_id,
        reference: leg.reference,
        notes: withStopLine(leg.notes, line),
      };
      await pgPostRpc(env, 'update_travel_stage', jwt, { p_stage_id: leg.id, ...stageRpcArgs(input) });
      stop = 'leg';
    } else {
      await pgPostRpc(env, 'create_note', jwt, {
        p_body: line,
        p_on_day: b.day,
        p_workspace_id: b.performance_id ? null : b.workspace_id,
        p_project_id: null,
        p_line_id: null,
        p_performance_id: b.performance_id ?? null,
        p_date_id: null,
        p_person_id: null,
      });
      stop = 'note';
    }

    let place: CompanyPlace | undefined;
    if (b.google_place_id) {
      const { data: had } = await pgGet<{ id: string }>(env, 'company_place', jwt, {
        search: new URLSearchParams({ select: 'id', workspace_id: `eq.${b.workspace_id}`, google_place_id: `eq.${b.google_place_id}`, limit: '1' }),
      });
      if (!had[0]) {
        const { data } = await pgInsert<CompanyPlace>(
          env,
          'company_place',
          jwt,
          {
            workspace_id: b.workspace_id,
            kind: 'visited',
            google_place_id: b.google_place_id,
            city: b.city ?? null,
            venue_id: b.venue_id ?? null,
            route_from: b.route_from ?? null,
            route_to: b.route_to ?? null,
            date_id: leg?.date_id ?? null,
            stage_id: leg?.id ?? null,
            visit_at: b.visit_at,
          },
          { search: new URLSearchParams({ select: COMPANY_PLACE_SELECT }) },
        );
        place = data[0];
      }
    }
    return json({ stop, place }, 201);
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'POST /api/company-places/pick', requestId: locals.requestId },
      { passUpstream: [401, 403], codes: { '42501': { status: 403, error: 'forbidden' }, '22023': { status: 400, error: 'invalid_body' } } },
    );
  }
};
