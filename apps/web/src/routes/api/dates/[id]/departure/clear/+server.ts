/**
 * POST /api/dates/:id/departure/clear `{ real? }` → `trip_departure_clear`
 * (Marco, 30-11): takes the departure off.
 *   - `real: false` (default): the planned hour, by who edits the trip; the
 *     first leg leaves without an hour and a trip of one day is «todo el
 *     día» again (the gap, ADR-310). Not while it has left.
 *   - `real: true`: the real departure, by who said it or who edits the trip.
 * «Deshacer» is the departure's own: `DELETE /api/dates/:id/departure`.
 *
 * Auth: the session's JWT; the RPC decides. 42501 → 403; nothing to take off → 400.
 */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { json, jsonNoStore, UUID_RE } from '$lib/server/http';

const CODES = {
  '42501': { status: 403, error: 'forbidden' },
  '22023': { status: 400, error: 'nothing_to_clear' },
};

const Body = v.object({ real: v.optional(v.boolean(), false) });

export const POST: RequestHandler = async ({ request, params, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;
  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);
  if (!UUID_RE.test(params.id)) return json({ error: 'invalid_id' }, 400);
  let raw: unknown = {};
  try {
    const text = await request.text();
    if (text) raw = JSON.parse(text);
  } catch {
    return json({ error: 'invalid_json' }, 400);
  }
  const parsed = v.safeParse(Body, raw);
  if (!parsed.success) return json({ error: 'invalid_body' }, 400);
  try {
    const { data } = await pgPostRpc<Record<string, unknown>>(env, 'trip_departure_clear', jwt, { p_date_id: params.id, p_real: parsed.output.real });
    return jsonNoStore({ trip: data[0] ?? null });
  } catch (err) {
    return pgErrorResponse(err, { route: 'POST /api/dates/[id]/departure/clear', requestId: locals.requestId }, { codes: CODES, passUpstream: [401] });
  }
};
