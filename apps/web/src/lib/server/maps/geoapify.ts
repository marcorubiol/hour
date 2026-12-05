/**
 * GEOAPIFY: OPENSTREETMAP'S PLACES (ADR-294), the default search. The only
 * file that reads `GEOAPIFY_API_KEY` (a Wrangler secret, never public).
 * Geoapify documents the `x-api-key` header for its POST and the `apiKey`
 * parameter for its GETs: each goes the documented way, and no error line
 * of Zerø Tour's carries a URL.
 *
 * - Near a point: `GET /v2/places`, `catering.restaurant` in a circle,
 *   nearest first (`bias=proximity`). 1 credit per 20 results.
 * - Along a road: `POST /v2/places` with the corridor filter (`polyline`,
 *   `buffer` metres either side), on the stretch of road around the meal.
 * - Where an address is: `GET /v1/geocode/search`, the first result.
 *
 * The EU endpoint (`api-eu.geoapify.com`: processing on EU infrastructure).
 * Geoapify lets results be cached and stored without limit; the data is
 * OpenStreetMap's (ODbL): «© OpenStreetMap contributors» goes under the
 * list, and «Powered by Geoapify» while on the free plan.
 *
 * Shapes: apidocs.geoapify.com (Places API and its OpenAPI; Forward
 * Geocoding with `format=json`: `{ results: [{ lat, lon, formatted }], query }`), read 29-11-2026; the tests answer with them (`fixtures/geoapify.ts`).
 */

import { parseOpeningHours } from '$lib/maps/opening-hours';
import { encodePolyline, stretch } from '$lib/maps/geo';
import { getJSON } from './call';
import { GEO_TTL, ticket, type AlongQuery, type MapsCall, type NearQuery, type PlaceHit, type Point, type SearchProvider } from './types';

export const GEOAPIFY_BASE = 'https://api-eu.geoapify.com';
export const GEOAPIFY_PLACES_URL = `${GEOAPIFY_BASE}/v2/places`;
export const GEOAPIFY_GEOCODE_URL = `${GEOAPIFY_BASE}/v1/geocode/search`;

/** OpenStreetMap's hours change seldom: a day in the Worker (ODbL lets us keep it longer). */
export const GEOAPIFY_TTL = 24 * 3600;
/** Metres either side of the road a stop may be. */
export const CORRIDOR_BUFFER = 2000;
/** The stretch of road searched: ±15 % of the way around the meal. */
export const CORRIDOR_HALF = 0.15;

/** A feature of the Places API (the properties Zerø Tour reads). */
export interface GeoapifyFeature {
  type?: string;
  properties: {
    name?: string | null;
    formatted?: string | null;
    address_line1?: string | null;
    address_line2?: string | null;
    lat?: number;
    lon?: number;
    distance?: number | null;
    place_id?: string | null;
    opening_hours?: string | null;
    datasource?: { sourcename?: string; raw?: Record<string, unknown> | null } | null;
  };
  geometry?: { type?: string; coordinates?: number[] } | null;
}

export interface GeoapifyAnswer {
  type?: string;
  features?: GeoapifyFeature[];
}

const OSM_TYPE: Record<string, string> = { n: 'node', w: 'way', r: 'relation', node: 'node', way: 'way', relation: 'relation' };

/**
 * A place's id. OpenStreetMap's own when Geoapify gives it («osm» +
 * «node/123»): a favourite then outlives a change of OpenStreetMap provider
 * (another host, our own Overpass). Else Geoapify's `place_id`.
 */
export function geoapifyRef(p: GeoapifyFeature['properties']): { provider: string; ref: string } | null {
  const raw = p.datasource?.raw ?? {};
  const type = OSM_TYPE[String(raw.osm_type ?? '')];
  const id = raw.osm_id;
  if (type && (typeof id === 'number' || (typeof id === 'string' && /^\d+$/.test(id)))) return { provider: 'osm', ref: `${type}/${Math.abs(Number(id))}` };
  return p.place_id && /^[A-Za-z0-9_-]+$/.test(p.place_id) ? { provider: 'geoapify', ref: p.place_id } : null;
}

/** `diet:vegetarian` (or `diet:vegan`): yes, only, limited → true; no → false; absent → unknown. */
export function osmVeg(raw: Record<string, unknown> | null | undefined): boolean | null {
  const v = String(raw?.['diet:vegetarian'] ?? '').toLowerCase();
  const vegan = String(raw?.['diet:vegan'] ?? '').toLowerCase();
  if (['yes', 'only', 'limited'].includes(v) || ['yes', 'only'].includes(vegan)) return true;
  if (v === 'no') return false;
  return null;
}

export function geoapifyHits(data: GeoapifyAnswer): PlaceHit[] {
  const out: PlaceHit[] = [];
  for (const f of data.features ?? []) {
    const p = f.properties ?? {};
    const id = geoapifyRef(p);
    const name = (p.name ?? '').trim();
    if (!id || !name) continue;
    const lat = p.lat ?? f.geometry?.coordinates?.[1];
    const lng = p.lon ?? f.geometry?.coordinates?.[0];
    const raw = p.datasource?.raw ?? null;
    out.push({
      ...id,
      name,
      // The line after the name: street, town (the formatted line repeats the name).
      address: (p.address_line1 === name ? p.address_line2 : p.formatted) ?? p.formatted ?? null,
      point: typeof lat === 'number' && typeof lng === 'number' ? { lat, lng } : null,
      rating: null,
      ratings: null,
      veg: osmVeg(raw),
      periods: parseOpeningHours(p.opening_hours ?? (typeof raw?.opening_hours === 'string' ? raw.opening_hours : null)),
    });
  }
  return out;
}

export function geoapifySearch(key: string): SearchProvider {
  const headers = { 'x-api-key': key };
  return {
    id: 'geoapify',
    attribution: [
      { text: '© OpenStreetMap contributors', href: 'https://www.openstreetmap.org/copyright' },
      { text: 'Powered by Geoapify', href: 'https://www.geoapify.com/' },
    ],
    geoTtl: GEO_TTL,
    ttl: GEOAPIFY_TTL,
    // Few places in OpenStreetMap say `diet:vegetarian` (2.6 % in Spain): a
    // strict filter would leave nothing. Zerø Tour ranks them first instead.
    vegFilter: false,
    strictVeg: false,
    async near(call: MapsCall, q: NearQuery) {
      await ticket(call, 'places');
      const ll = `${q.point.lng},${q.point.lat}`;
      const search = new URLSearchParams({
        categories: 'catering.restaurant',
        filter: `circle:${ll},${Math.round(q.radius)}`,
        bias: `proximity:${ll}`,
        limit: '20',
        lang: q.lang,
        apiKey: key,
      });
      return geoapifyHits(await getJSON<GeoapifyAnswer>(call, 'geoapify places', `${GEOAPIFY_PLACES_URL}?${search}`, { headers }));
    },
    async along(call: MapsCall, q: AlongQuery) {
      const part = stretch(q.line, q.share, CORRIDOR_HALF);
      if (part.length < 2) return [];
      await ticket(call, 'places');
      const mid = part[Math.floor(part.length / 2)];
      const search = new URLSearchParams({ bias: `proximity:${mid.lng},${mid.lat}`, limit: '20', lang: q.lang });
      const body = {
        categories: ['catering.restaurant'],
        filter: { type: 'polyline', geometry: encodePolyline(part), encoding: 'polyline5', buffer: CORRIDOR_BUFFER },
      };
      return geoapifyHits(
        await getJSON<GeoapifyAnswer>(call, 'geoapify along', `${GEOAPIFY_PLACES_URL}?${search}`, {
          method: 'POST',
          headers: { ...headers, 'content-type': 'application/json' },
          body: JSON.stringify(body),
        }),
      );
    },
    async geocode(call: MapsCall, q: { address: string; lang: string }): Promise<Point | null> {
      await ticket(call, 'geocode');
      const search = new URLSearchParams({ text: q.address, limit: '1', lang: q.lang, format: 'json', apiKey: key });
      const data = await getJSON<{ results?: Array<{ lat?: number; lon?: number }> }>(call, 'geoapify geocode', `${GEOAPIFY_GEOCODE_URL}?${search}`, { headers });
      const r = data.results?.[0];
      return typeof r?.lat === 'number' && typeof r.lon === 'number' ? { lat: r.lat, lng: r.lon } : null;
    },
  };
}
