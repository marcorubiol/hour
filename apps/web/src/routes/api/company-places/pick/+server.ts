/**
 * POST /api/company-places/pick — a place tapped in «Comer» (G1, ADR-276)
 * becomes a STOP (ADR-293): its own row, with a neutral place reference
 * (`place_provider` + `place_ref`: Google's place_id, an OSM id…) or the name
 * and address the person wrote, who put it, and an optional note and hour.
 * Once eaten, a Google place leaves a `visited` row that asks «¿Os gustó?» (G2).
 *
 * Body: `{ workspace_id, place_provider?, place_ref?, name?, address?, lat?,
 * lng?, note?, at?, stage_id?, day, performance_id?, visit_at, city?,
 * venue_id?, route_from?, route_to? }`. Of a Google place only the id is kept
 * (its terms): the RPC drops a name, address or point sent with it; an OSM
 * place keeps them (ODbL).
 *
 * One transaction (`pick_company_place`): on the leg when the person edits
 * the trip or goes on it; else on the day's performance when they go to it
 * or edit it; else on their own day, private.
 *
 * A body of the client before ADR-293 (`google_place_id`, `label`, the name)
 * is read as the Google place it was: the id only, never the name.
 *
 * → `{ stop: 'leg' | 'day' | 'mine', stop_id, can_note }`: `can_note` is
 * false when the place was already someone else's stop there (its note is
 * theirs to write).
 */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { json } from '$lib/server/http';
import type { StopWhere } from '$lib/travel-stop';

const uuid = v.pipe(v.string(), v.uuid());
/** A provider's id: Google's place_id, OSM's «node/123» (never a path up: `..`). */
const PLACE_REF = /^[A-Za-z0-9_:/.-]+$/;
const opt = (max: number) => v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(max))));

const BodySchema = v.pipe(
  v.object({
    workspace_id: uuid,
    place_provider: v.optional(v.nullable(v.pipe(v.string(), v.toLowerCase(), v.regex(/^[a-z][a-z0-9_-]{0,31}$/)))),
    place_ref: v.optional(v.nullable(v.pipe(v.string(), v.maxLength(300), v.regex(PLACE_REF), v.check((r) => !r.includes('..'))))),
    lat: v.optional(v.nullable(v.pipe(v.number(), v.minValue(-90), v.maxValue(90)))),
    lng: v.optional(v.nullable(v.pipe(v.number(), v.minValue(-180), v.maxValue(180)))),
    name: v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(200), v.regex(/^[^\n]*$/)))),
    address: opt(300),
    note: opt(500),
    at: v.optional(v.nullable(v.pipe(v.string(), v.isoTimestamp()))),
    stage_id: v.optional(v.nullable(uuid)),
    performance_id: v.optional(v.nullable(uuid)),
    day: v.pipe(v.string(), v.isoDate()),
    visit_at: v.pipe(v.string(), v.isoTimestamp()),
    city: opt(120),
    venue_id: v.optional(v.nullable(uuid)),
    route_from: opt(120),
    route_to: opt(120),
    /** The client before ADR-293 (a tab left open): its Google id, and the label of its text line. */
    google_place_id: v.optional(v.nullable(v.pipe(v.string(), v.maxLength(300), v.regex(/^[A-Za-z0-9_-]+$/)))),
    label: v.optional(v.unknown()),
  }),
  // The old client's Google place (review 3): the id under its provider, never
  // its name as the person's words (Google's terms).
  v.transform(({ google_place_id, label: _label, ...b }) =>
    google_place_id && !b.place_ref ? { ...b, place_provider: 'google', place_ref: google_place_id, name: null, address: null, lat: null, lng: null } : b,
  ),
  v.check((b) => Boolean(b.place_ref || b.name), 'a stop needs a place or a name'),
  v.check((b) => !b.place_ref === !b.place_provider, 'a place reference needs its provider'),
);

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

  try {
    const { data } = await pgPostRpc<{ stop: StopWhere; stop_id: string; can_note: boolean }>(env, 'pick_company_place', jwt, {
      p_workspace_id: b.workspace_id,
      p_day: b.day,
      p_visit_at: b.visit_at,
      p_place_provider: b.place_provider ?? null,
      p_place_ref: b.place_ref ?? null,
      p_name: b.name ?? null,
      p_address: b.address ?? null,
      p_lat: b.lat ?? null,
      p_lng: b.lng ?? null,
      p_note: b.note || null,
      p_at: b.at ?? null,
      p_stage_id: b.stage_id ?? null,
      p_performance_id: b.performance_id ?? null,
      p_city: b.city ?? null,
      p_venue_id: b.venue_id ?? null,
      p_route_from: b.route_from ?? null,
      p_route_to: b.route_to ?? null,
    });
    const r = data[0];
    return json({ stop: r?.stop ?? null, stop_id: r?.stop_id ?? null, can_note: r?.can_note === true }, 201);
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'POST /api/company-places/pick', requestId: locals.requestId },
      { passUpstream: [401, 403], codes: { '42501': { status: 404, error: 'not_found' }, '22023': { status: 400, error: 'invalid_body' }, '23514': { status: 400, error: 'invalid_body' } } },
    );
  }
};
