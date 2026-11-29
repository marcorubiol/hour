/**
 * /api/travel-stops/:id — one stop (ADR-293).
 *
 * PATCH `{ note }` → `{ stop }`: the note written after «Apuntar» (empty
 * takes it off), through `set_travel_stop_note`.
 * DELETE → 204, through `remove_travel_stop` (the screen keeps «Deshacer» a
 * few seconds before calling).
 * Who put it or whoever edits the trip; anything else is 404.
 */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { json } from '$lib/server/http';
import type { TravelStop } from '$lib/travel-stop';

const Id = v.pipe(v.string(), v.uuid());
const PatchSchema = v.object({ note: v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(500))) });
const codes = { '42501': { status: 404, error: 'not_found' }, '22023': { status: 400, error: 'invalid_body' } };

export const PATCH: RequestHandler = async ({ request, params, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);
  if (!v.is(Id, params.id)) return json({ error: 'invalid_id' }, 400);
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return json({ error: 'invalid_json' }, 400);
  }
  const parsed = v.safeParse(PatchSchema, raw);
  if (!parsed.success) return json({ error: 'invalid_body' }, 400);
  try {
    const { data } = await pgPostRpc<TravelStop>(platform.env as unknown as SupabaseEnv, 'set_travel_stop_note', jwt, {
      p_stop_id: params.id,
      p_note: parsed.output.note ?? '',
    });
    return json({ stop: data[0] ?? null });
  } catch (err) {
    return pgErrorResponse(err, { route: 'PATCH /api/travel-stops/[id]', requestId: locals.requestId }, { codes });
  }
};

export const DELETE: RequestHandler = async ({ request, params, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);
  if (!v.is(Id, params.id)) return json({ error: 'invalid_id' }, 400);
  try {
    await pgPostRpc(platform.env as unknown as SupabaseEnv, 'remove_travel_stop', jwt, { p_stop_id: params.id });
    return new Response(null, { status: 204 });
  } catch (err) {
    return pgErrorResponse(err, { route: 'DELETE /api/travel-stops/[id]', requestId: locals.requestId }, { codes });
  }
};
