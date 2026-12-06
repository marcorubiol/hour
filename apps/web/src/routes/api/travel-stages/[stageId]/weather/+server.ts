import { appOrigin } from '$lib/app-origin';
/**
 * GET /api/travel-stages/:id/weather → `{ from, to }` (216, ADR-335).
 *
 * The forecast at each end of a road leg (a car, a taxi between cities) of
 * today or tomorrow, for Hoy's line («Nieve a las 9h en la carretera»). The
 * ends are `weatherEnds`: a venue's point in the directory as it is, else
 * the address located by `locateFirst` (a ticket of the space's geocoding
 * quota; a miss kept half an hour where the provider allows it, a failure
 * never); the arrival only when the leg says when it arrives. An end not
 * found, or a leg that is not by road or not within the next two days,
 * answers null and MET Norway is not asked.
 *
 * Auth: the session's JWT; the leg is read through RLS (not yours = 404).
 */

import type { RequestHandler } from './$types';
import { extractAccessToken } from '$lib/auth';
import type { SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { json, UUID_RE } from '$lib/server/http';
import { jwtSubject } from '$lib/server/auth';
import { quotaTaker, workerCache } from '$lib/server/maps/call';
import { mapsSetup } from '$lib/server/maps';
import { locateFirst, weatherEnds } from '$lib/server/maps-flows';
import type { Point } from '$lib/server/maps/types';
import { readStage } from '$lib/server/maps-stage';
import { forecast } from '$lib/server/weather';
import { isRoad, urbanTaxi } from '$lib/leave';
import type { StageWeather } from '$lib/weather';

const DAY = 86_400_000;

export const GET: RequestHandler = async ({ request, params, platform, locals, url }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;
  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);
  if (!UUID_RE.test(params.stageId)) return json({ error: 'invalid_id' }, 400);
  const lang = /^(es|ca|en|fr)$/.test(url.searchParams.get('lang') ?? '') ? url.searchParams.get('lang')! : 'es';
  const none: StageWeather = { from: null, to: null };

  try {
    const stage = await readStage(env, jwt, params.stageId);
    if (!stage) return json({ error: 'not_found' }, 404);
    const now = Date.now();
    const depart = stage.depart_at ? Date.parse(stage.depart_at) : NaN;
    if (!isRoad(stage.mode) || urbanTaxi(stage) || !Number.isFinite(depart) || depart > now + 2.5 * DAY || depart < now - DAY) return json(none);
    const cache = workerCache(platform);
    const setup = mapsSetup(platform.env, { fetch, cache, take: quotaTaker(platform.env, jwtSubject(jwt), stage.workspace_id) });
    const ends = weatherEnds(stage);
    const where = async (end: Point | string | null) => (typeof end === 'string' ? ((await locateFirst(setup, [end], lang))?.point ?? null) : end);
    const [a, b] = await Promise.all([where(ends.from), where(ends.to)]);
    const o = { fetch, cache, contact: platform.env.MET_NORWAY_CONTACT, origin: appOrigin(platform.env) };
    const [from, to] = await Promise.all([a ? forecast(o, a, now) : null, b ? forecast(o, b, now) : null]);
    return json({ from, to } satisfies StageWeather);
  } catch (err) {
    return pgErrorResponse(err, { route: 'GET /api/travel-stages/[stageId]/weather', requestId: locals.requestId }, { passUpstream: [401, 403] });
  }
};
