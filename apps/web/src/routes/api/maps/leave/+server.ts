/**
 * GET /api/maps/leave?stage=<uuid>[&known=<s>] — «Sales a las 9h10 para llegar a las
 * 11h40» (G3, ADR-277) for a road leg.
 *
 * → `{ leave, degraded? }`. `leave.traffic` says whether the time is the
 * route provider's with traffic (TomTom or Google, for that day and hour,
 * asked again the same morning: `leaveTtl`; ADR-294) or the leg's written
 * duration. `degraded`: `no_key` (no provider with traffic), `quota`, `error`, `past`,
 * `no_route`. `leave` is null for a leg that is not a car or a taxi, or
 * lacks an hour.
 *
 * `known`: the provider's last answer for the leg, in seconds, from the screen; a
 * refresh that agrees with it costs one Routes call.
 *
 * Auth: the session's JWT; the leg is read through RLS (not yours = 404).
 * The quota ticket is the service role's, for this user (`quotaTaker`).
 */

import type { RequestHandler } from './$types';
import { extractAccessToken } from '$lib/auth';
import type { SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { jsonNoStore, json, UUID_RE } from '$lib/server/http';
import { jwtSubject } from '$lib/server/auth';
import { quotaTaker, workerCache } from '$lib/server/maps/call';
import { mapsSetup } from '$lib/server/maps';
import { leaveFor } from '$lib/server/maps-flows';
import { readStage } from '$lib/server/maps-stage';

export const GET: RequestHandler = async ({ request, url, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;
  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);
  const id = url.searchParams.get('stage') ?? '';
  if (!UUID_RE.test(id)) return json({ error: 'invalid_query' }, 400);
  const knownRaw = Number(url.searchParams.get('known'));
  const known = Number.isInteger(knownRaw) && knownRaw >= 60 && knownRaw <= 86_400 ? knownRaw : null;

  try {
    const stage = await readStage(env, jwt, id);
    if (!stage) return json({ error: 'not_found' }, 404);
    const setup = mapsSetup(platform.env, { fetch, cache: workerCache(platform), take: quotaTaker(platform.env, jwtSubject(jwt), stage.workspace_id) });
    const lang = url.searchParams.get('lang');
    return jsonNoStore(await leaveFor(setup, stage, Date.now(), known, lang && /^(es|ca|en|fr)$/.test(lang) ? lang : 'es'));
  } catch (err) {
    return pgErrorResponse(err, { route: 'GET /api/maps/leave', requestId: locals.requestId }, { passUpstream: [401, 403] });
  }
};
