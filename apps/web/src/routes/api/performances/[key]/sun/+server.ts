/**
 * GET /api/performances/:id/sun → `{ point, from }` (217, ADR-328).
 *
 * Where the performance happens, for the sun view to compute the sun on the
 * device: `point` `{ lat, lng }` and where it came from:
 *   - `directory`: the venue's entry in the venue directory (no call);
 *   - `address`: the venue's address (or the performance's own place)
 *     located by the maps provider (ADR-294), a week in the Worker's cache
 *     and a ticket of the space's monthly geocoding quota;
 *   - `city`: only the city was known (enough for the sun: a few km move it
 *     less than a degree).
 * `point: null` without any of those or without a provider: the view says so
 * and the phone may use where it is (never sent here). The lookup is
 * `placeOf` (`$lib/server/performance-place`), shared with the weather (216).
 *
 * Auth: the session's JWT; RLS reads the performance (zero rows = 404).
 */

import type { RequestHandler } from './$types';
import { extractAccessToken } from '$lib/auth';
import { isUuid } from '$lib/server/performance-bundle';
import { pgGet, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { json } from '$lib/server/http';
import { PLACE_SELECT, placeOf, type PlaceRow, type SunPlace } from '$lib/server/performance-place';

export type { SunPlace };

export const GET: RequestHandler = async ({ request, params, platform, locals, url }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;
  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);
  if (!isUuid(params.key)) return json({ error: 'invalid_id' }, 400);
  const lang = /^(es|ca|en|fr)$/.test(url.searchParams.get('lang') ?? '') ? url.searchParams.get('lang')! : 'es';

  try {
    const { data } = await pgGet<PlaceRow>(env, 'performance', jwt, {
      search: new URLSearchParams({ select: PLACE_SELECT, id: `eq.${params.key}`, deleted_at: 'is.null', limit: '1' }),
    });
    const row = data[0];
    if (!row) return json({ error: 'not_found' }, 404);
    return json((await placeOf(row, { platform, jwt, lang })) satisfies SunPlace);
  } catch (err) {
    return pgErrorResponse(err, { route: 'GET /api/performances/[key]/sun', requestId: locals.requestId }, { passUpstream: [401, 403] });
  }
};
