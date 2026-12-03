/**
 * GET /api/performances/:id/weather → `{ outdoor, hours, point }` (216, ADR-333).
 *
 * The forecast where a performance «al aire libre» happens, for Hoy's line
 * («Lluvia a las 14h en la carga»): `outdoor` is the one rule
 * (`$lib/outdoor`); when it is false, or the performance is not within the
 * next two days, or its place is not known, `hours` is null and Open-Meteo
 * is not asked. `point` is the venue's, rounded to about a kilometre (the
 * device reads the sunset from it, `$lib/sun`). The place is `placeOf`, the
 * sun view's; the forecast, `$lib/server/weather` (the Worker's cache per
 * point and hour).
 *
 * A database without migration 20261203100000 (217) has no `outdoor`: the
 * read answers «not outdoor» (42703), as the performance's detail does.
 *
 * Auth: the session's JWT; RLS reads the performance (zero rows = 404).
 */

import type { RequestHandler } from './$types';
import { extractAccessToken } from '$lib/auth';
import { isUuid } from '$lib/server/performance-bundle';
import { PostgrestError, pgGet, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { json } from '$lib/server/http';
import { PLACE_SELECT, placeOf, type PlaceRow } from '$lib/server/performance-place';
import { forecast, roundPoint } from '$lib/server/weather';
import { workerCache } from '$lib/server/maps/call';
import { isOutdoor } from '$lib/outdoor';
import type { PerformanceWeather } from '$lib/weather';

type Row = PlaceRow & { performed_at: string; outdoor: boolean | null; project: { outdoor: boolean | null } | null };

const DAY = 86_400_000;

export const GET: RequestHandler = async ({ request, params, platform, locals, url }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;
  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);
  if (!isUuid(params.key)) return json({ error: 'invalid_id' }, 400);
  const lang = /^(es|ca|en|fr)$/.test(url.searchParams.get('lang') ?? '') ? url.searchParams.get('lang')! : 'es';
  const none: PerformanceWeather = { outdoor: false, hours: null, point: null };

  try {
    let row: Row | undefined;
    try {
      const { data } = await pgGet<Row>(env, 'performance', jwt, {
        search: new URLSearchParams({ select: `${PLACE_SELECT},performed_at,outdoor,project:project_id(outdoor)`, id: `eq.${params.key}`, deleted_at: 'is.null', limit: '1' }),
      });
      row = data[0];
    } catch (err) {
      if (err instanceof PostgrestError && err.code === '42703') return json(none);
      throw err;
    }
    if (!row) return json({ error: 'not_found' }, 404);
    if (!isOutdoor(row, row.project)) return json(none);
    // Only the next two days (and today's, whatever the zone): never a forecast for a far date.
    const day = Date.parse(`${row.performed_at}T12:00:00Z`);
    const now = Date.now();
    if (!Number.isFinite(day) || day < now - DAY || day > now + 2.5 * DAY) return json({ ...none, outdoor: true });
    const place = await placeOf(row, { platform, jwt, lang });
    if (!place.point) return json({ ...none, outdoor: true });
    const hours = await forecast({ fetch, cache: workerCache(platform), key: platform.env.OPEN_METEO_API_KEY }, place.point, now);
    return json({ outdoor: true, hours, point: roundPoint(place.point) } satisfies PerformanceWeather);
  } catch (err) {
    return pgErrorResponse(err, { route: 'GET /api/performances/[key]/weather', requestId: locals.requestId }, { passUpstream: [401, 403] });
  }
};
