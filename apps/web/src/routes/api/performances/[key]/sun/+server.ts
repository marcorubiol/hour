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
 * and the phone may use where it is (never sent here).
 *
 * Auth: the session's JWT; RLS reads the performance (zero rows = 404).
 */

import type { RequestHandler } from './$types';
import { extractAccessToken } from '$lib/auth';
import { isUuid } from '$lib/server/performance-bundle';
import { pgGet, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { json } from '$lib/server/http';
import { jwtSubject } from '$lib/server/auth';
import { cached, quotaTaker, workerCache } from '$lib/server/maps/call';
import { mapsSetup } from '$lib/server/maps';
import { whereIs } from '$lib/server/maps-flows';

type Row = {
  workspace_id: string;
  city: string | null;
  country: string | null;
  venue: {
    address: string | null;
    city: string | null;
    country: string | null;
    directory: { latitude: number | null; longitude: number | null } | null;
  } | null;
};

/** Seconds a lookup's answer is kept, a miss included (a found point stays a week in `whereIs`'s own cache). */
const MISS_TTL = 30 * 60;

export type SunPlace = { point: { lat: number; lng: number } | null; from: 'directory' | 'address' | 'city' | null };

export const GET: RequestHandler = async ({ request, params, platform, locals, url }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;
  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);
  if (!isUuid(params.key)) return json({ error: 'invalid_id' }, 400);
  const lang = /^(es|ca|en|fr)$/.test(url.searchParams.get('lang') ?? '') ? url.searchParams.get('lang')! : 'es';

  try {
    const { data } = await pgGet<Row>(env, 'performance', jwt, {
      search: new URLSearchParams({
        select: 'workspace_id,city,country,venue:venue_id(address,city,country,directory:directory_id(latitude,longitude))',
        id: `eq.${params.key}`,
        deleted_at: 'is.null',
        limit: '1',
      }),
    });
    const row = data[0];
    if (!row) return json({ error: 'not_found' }, 404);

    const dir = row.venue?.directory;
    if (dir?.latitude != null && dir.longitude != null) {
      return json({ point: { lat: dir.latitude, lng: dir.longitude }, from: 'directory' } satisfies SunPlace);
    }

    const city = row.venue?.city ?? row.city;
    const country = row.venue?.country ?? row.country;
    const street = row.venue?.address?.trim() || null;
    const address = street ? [street, city, country].filter(Boolean).join(', ') : null;
    const town = city ? [city, country].filter(Boolean).join(', ') : null;
    if (!address && !town) return json({ point: null, from: null } satisfies SunPlace);
    const cache = workerCache(platform);
    const setup = mapsSetup(platform.env, { fetch, cache, take: quotaTaker(platform.env, jwtSubject(jwt), row.workspace_id) });
    if (!setup) return json({ point: null, from: null } satisfies SunPlace);
    // The whole answer, a miss too, for half an hour: a place the provider does not find costs one ticket, not one per open.
    const place = await cached<SunPlace>(cache, ['sun-place', address, town, lang], MISS_TTL, async () => {
      if (address) {
        const point = await whereIs(setup, address, lang);
        if (point) return { point, from: 'address' };
      }
      if (town) {
        const point = await whereIs(setup, town, lang);
        if (point) return { point, from: 'city' };
      }
      return { point: null, from: null };
    });
    return json(place satisfies SunPlace);
  } catch (err) {
    return pgErrorResponse(err, { route: 'GET /api/performances/[key]/sun', requestId: locals.requestId }, { passUpstream: [401, 403] });
  }
};
