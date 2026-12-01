/**
 * GET /api/maps/hotel?workspace_id=uuid&q=Hotel+Margarit&city=Sevilla&lang=es
 * «BUSCAR HOTEL» (task 198): up to five hotels for the stay form, to fill
 * name, address, city and phone in one tap. Nothing is stored here: the
 * person picks, the form saves what they keep.
 *
 * The session first, as `api/maps/place`: the space is read with the
 * person's token (PostgREST verifies it), a space they are not in answers
 * 404, and only then a cent of quota.
 *
 * Who answers, the first with a key (`$lib/server/maps`, ADR-294):
 *   1. Google Places Text Search, `includedType: lodging` (a `places`
 *      ticket of the space).
 *   2. Geoapify autocomplete, amenities, lodging first (a `places` ticket).
 *   3. Without either key (local dev): OpenStreetMap's Nominatim, with its
 *      User-Agent. Its usage policy forbids autocomplete on its public
 *      server, so it is never the fallback of a configured provider.
 * A provider that fails, times out (5 s) or has no ticket hands over to the
 * next configured one. Answers are kept 30 min in the Worker (Google's
 * terms; the same for the others).
 *
 * → `{ items: HotelCandidate[] }`, `{ items: [] }` when nobody answers:
 * typing never breaks the form.
 */

import type { RequestHandler } from './$types';
import { dev } from '$app/environment';
import { extractAccessToken } from '$lib/auth';
import { pgGet, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { json, jsonNoStore, UUID_RE } from '$lib/server/http';
import { jwtSubject } from '$lib/server/auth';
import { cached, getJSON, quotaTaker, workerCache } from '$lib/server/maps/call';
import { GOOGLE_TTL, googleKey, PLACES_SEARCH_URL } from '$lib/server/maps/google';
import { GEOAPIFY_BASE } from '$lib/server/maps/geoapify';
import { dedupeHotels, parseGeoapifyHotelResults, parseGoogleHotelResults, parseNominatimHotelResults, type HotelCandidate } from '$lib/hotel-lookup';

const LANGS = new Set(['es', 'ca', 'en', 'fr']);
const LIMIT = 5;
const TIMEOUT_MS = 5000;
const GOOGLE_FIELDS = 'places.displayName,places.formattedAddress,places.internationalPhoneNumber,places.addressComponents';
const GEOAPIFY_AUTOCOMPLETE_URL = `${GEOAPIFY_BASE}/v1/geocode/autocomplete`;
const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';
const NOMINATIM_UA = 'Hour/1.0 (+https://hour.zerosense.studio)';

type Provider = { id: HotelCandidate['source']; search: () => Promise<HotelCandidate[]> };

export const GET: RequestHandler = async ({ request, url, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);
  const ws = url.searchParams.get('workspace_id') ?? '';
  const q = (url.searchParams.get('q') ?? '').replace(/\s+/g, ' ').trim();
  const city = (url.searchParams.get('city') ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (!UUID_RE.test(ws) || q.length < 2 || q.length > 160) return json({ error: 'invalid_query' }, 400);
  const lang = LANGS.has(url.searchParams.get('lang') ?? '') ? (url.searchParams.get('lang') as string) : 'es';

  try {
    const { data } = await pgGet<{ id: string }>(platform.env as unknown as SupabaseEnv, 'workspace', jwt, {
      search: new URLSearchParams({ select: 'id', id: `eq.${ws}`, limit: '1' }),
    });
    if (data.length === 0) return json({ error: 'not_found' }, 404);
  } catch (err) {
    return pgErrorResponse(err, { route: 'GET /api/maps/hotel', requestId: locals.requestId }, { passUpstream: [401, 403] });
  }

  // The town the stay starts in helps, unless the words already say it.
  const textQuery = city && !q.toLowerCase().includes(city.toLowerCase()) ? `${q} ${city}` : q;
  const env = platform.env as unknown as SupabaseEnv & { GEOAPIFY_API_KEY?: string; SUPABASE_SERVICE_ROLE_KEY?: string };
  const take = quotaTaker(env, jwtSubject(jwt), ws);
  const cache = workerCache(platform);
  const call = { fetch: ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) })) as typeof fetch };
  const ticket = async () => {
    if (!(await take('places'))) throw new Error('maps quota refused');
  };

  const providers: Provider[] = [];
  const gKey = googleKey(env);
  if (gKey) {
    providers.push({
      id: 'google',
      search: async () => {
        await ticket();
        const data = await getJSON<unknown>(call, 'google hotel', PLACES_SEARCH_URL, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-goog-api-key': gKey, 'x-goog-fieldmask': GOOGLE_FIELDS },
          body: JSON.stringify({ textQuery, includedType: 'lodging', maxResultCount: LIMIT, languageCode: lang }),
        });
        return parseGoogleHotelResults(data);
      },
    });
  }
  const geoKey = typeof env.GEOAPIFY_API_KEY === 'string' ? env.GEOAPIFY_API_KEY.trim() : '';
  if (geoKey) {
    providers.push({
      id: 'geoapify',
      search: async () => {
        await ticket();
        const headers = { 'x-api-key': geoKey };
        const base = { text: textQuery, format: 'json', limit: String(LIMIT), lang, apiKey: geoKey };
        const amenityParams = new URLSearchParams({ ...base, type: 'amenity' });
        const amenityHits = parseGeoapifyHotelResults(
          await getJSON<unknown>(call, 'geoapify hotel', `${GEOAPIFY_AUTOCOMPLETE_URL}?${amenityParams}`, { headers }),
        );
        if (amenityHits.length > 0) return amenityHits;
        const broadParams = new URLSearchParams(base);
        return parseGeoapifyHotelResults(
          await getJSON<unknown>(call, 'geoapify hotel broad', `${GEOAPIFY_AUTOCOMPLETE_URL}?${broadParams}`, { headers }),
        );
      },
    });
  }
  if (providers.length === 0 && dev) {
    providers.push({
      id: 'osm',
      search: async () => {
        const params = new URLSearchParams({ format: 'jsonv2', addressdetails: '1', extratags: '1', limit: String(LIMIT), q: textQuery });
        const data = await getJSON<unknown>(call, 'nominatim hotel', `${NOMINATIM_URL}?${params}`, {
          headers: { 'user-agent': NOMINATIM_UA, 'accept-language': lang },
        });
        return parseNominatimHotelResults(data);
      },
    });
  }

  for (const p of providers) {
    try {
      const items = dedupeHotels(await cached(cache, ['hotel', p.id, textQuery.toLowerCase(), lang], GOOGLE_TTL, p.search), LIMIT);
      if (items.length) return jsonNoStore({ items });
    } catch (err) {
      const msg = (err instanceof Error ? err.message : String(err)).replace(/apiKey=[^&\s]+/gi, 'apiKey=[redacted]').slice(0, 200);
      console.warn('[maps] hotel lookup failed:', p.id, msg);
    }
  }
  return jsonNoStore({ items: [] });
};
