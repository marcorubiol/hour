/**
 * POST /api/company-places/pick — a place tapped in «Comer» (G1, ADR-276):
 * it becomes a stop of the trip, or a note of the day without one, and a
 * `visited` row that asks «¿Os gustó?» after the meal (G2).
 *
 * Body: `{ workspace_id, name, label, google_place_id?, stage_id?, day,
 * performance_id?, visit_at, city?, venue_id?, route_from?, route_to? }`.
 *
 * One transaction (`pick_company_place`): with a leg of THIS space, the
 * line «Parada: Casa Pepe» is appended to its notes once (never a rewrite of
 * the leg, so a concurrent edit is kept); without, a private note of the
 * day (ADR-093), on the performance when there is one. A Google place not
 * yet the company's leaves a `visited` row with only its `place_id`.
 * Writing the name in the leg's note is Marco's call (28-11): it is the note
 * the person writes by choosing; the address is not copied.
 *
 * → `{ stop: 'leg' | 'note' }`.
 */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { json } from '$lib/server/http';
import { GOOGLE_ID } from '$lib/company-place';

const uuid = v.pipe(v.string(), v.uuid());
const opt = (max: number) => v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(max))));

const BodySchema = v.object({
  workspace_id: uuid,
  name: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(200), v.regex(/^[^\n]*$/)),
  /** «Parada» / «Comer», in the person's language. */
  label: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(40)),
  google_place_id: v.optional(v.nullable(v.pipe(v.string(), v.maxLength(300), v.regex(GOOGLE_ID)))),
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

  try {
    const { data } = await pgPostRpc<{ stop: 'leg' | 'note' }>(env, 'pick_company_place', jwt, {
      p_workspace_id: b.workspace_id,
      p_line: `${b.label}: ${b.name}`,
      p_day: b.day,
      p_visit_at: b.visit_at,
      p_google_place_id: b.google_place_id ?? null,
      p_stage_id: b.stage_id ?? null,
      p_performance_id: b.performance_id ?? null,
      p_city: b.city ?? null,
      p_venue_id: b.venue_id ?? null,
      p_route_from: b.route_from ?? null,
      p_route_to: b.route_to ?? null,
    });
    return json({ stop: data[0]?.stop ?? null }, 201);
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'POST /api/company-places/pick', requestId: locals.requestId },
      { passUpstream: [401, 403], codes: { '42501': { status: 404, error: 'not_found' }, '22023': { status: 400, error: 'invalid_body' }, '23514': { status: 400, error: 'invalid_body' } } },
    );
  }
};
