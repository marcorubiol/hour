/**
 * GOOGLE MAPS FROM THE WORKER (G1, G2, G3; ADR-276, ADR-277). The only file
 * that reads `GOOGLE_MAPS_SERVER_KEY` (a Wrangler secret, never public):
 * Routes API (`computeRoutes`, with traffic) and Places API (New) (Text
 * Search, near a point or along a route; Place Details for a kept place's
 * fresh name).
 *
 * Three guards against spending:
 * - QUOTA: before each paid call, a ticket from `maps_take` (per space and
 *   day, the limits live in SQL). No ticket, no call: the screen degrades as
 *   without the key.
 * - CACHE: the Workers Cache API, per data centre, at most 30 minutes for
 *   anything of Places or Routes (`MAPS_TTL`; coordinates, which the terms
 *   allow for 30 days, a week). Temporary caching for cost, never a store:
 *   nothing of Google's is written to the database.
 * - FIELD MASKS: only the fields drawn (Google bills the dearest field).
 *
 * Every call takes its `fetch`, so the tests answer with the documented
 * shapes (`google-maps.test.ts`) and no network.
 */

import type { SupabaseEnv } from '$lib/supabase';
import { parseDuration } from '$lib/leave';
import type { GooglePlace, RoutingSummary } from '$lib/eat';

export const ROUTES_URL = 'https://routes.googleapis.com/directions/v2:computeRoutes';
export const PLACES_SEARCH_URL = 'https://places.googleapis.com/v1/places:searchText';
export const PLACES_DETAILS_URL = 'https://places.googleapis.com/v1/places/';

/** The fields «Comer» draws: Text Search Enterprise + Atmosphere (vegetarian, routing summaries). */
export const EAT_FIELDS = [
  'places.id',
  'places.displayName',
  'places.formattedAddress',
  'places.rating',
  'places.userRatingCount',
  'places.googleMapsUri',
  'places.servesVegetarianFood',
  'places.utcOffsetMinutes',
  'places.regularOpeningHours',
  'routingSummaries',
].join(',');

export type MapsKind = 'route' | 'places' | 'details';

/** The longest any answer of Places or Routes is kept (seconds). */
export const MAPS_TTL = 30 * 60;
/** Coordinates: Google's terms allow 30 days; a week is plenty. */
export const GEO_TTL = 7 * 86_400;

export interface MapsDeps {
  key: string;
  fetch: typeof fetch;
  /** The Workers cache (`caches.default`); absent in tests and in dev. */
  cache?: Cache | null;
  /** Asks a quota ticket; false = spent for today. */
  take: (kind: MapsKind) => Promise<boolean>;
}

/** The key, or null: without it every caller degrades. */
export function mapsKey(env: unknown): string | null {
  const k = (env as { GOOGLE_MAPS_SERVER_KEY?: string } | undefined)?.GOOGLE_MAPS_SERVER_KEY;
  return typeof k === 'string' && k.trim() ? k.trim() : null;
}

/** The Workers cache when the runtime has one. */
export function workerCache(platform: unknown): Cache | null {
  const c = (platform as { caches?: { default?: Cache } } | undefined)?.caches?.default;
  return c ?? null;
}

/**
 * A quota ticket for a space. `maps_take` is the service role's only (a
 * member cannot spend the company's quota through PostgREST): the Worker
 * asks it with `SUPABASE_SERVICE_ROLE_KEY` for the user whose JWT already
 * read the leg or the places, and the RPC checks that user's membership.
 * Without the service key, no ticket: the screen degrades as without Google.
 */
export function quotaTaker(env: SupabaseEnv & { SUPABASE_SERVICE_ROLE_KEY?: string }, userId: string | null, workspaceId: string, fetchFn: typeof fetch = fetch) {
  return async (kind: MapsKind): Promise<boolean> => {
    const key = env.SUPABASE_SERVICE_ROLE_KEY;
    if (!key || !userId) return false;
    try {
      const res = await fetchFn(new URL('/rest/v1/rpc/maps_take', env.PUBLIC_SUPABASE_URL).toString(), {
        method: 'POST',
        headers: { apikey: key, 'content-type': 'application/json', ...(key.startsWith('eyJ') ? { authorization: `Bearer ${key}` } : {}) },
        body: JSON.stringify({ p_workspace_id: workspaceId, p_kind: kind, p_user_id: userId }),
      });
      if (!res.ok) {
        console.warn('[google-maps] quota refused:', res.status);
        return false;
      }
      return (await res.json()) === true;
    } catch (err) {
      console.warn('[google-maps] quota refused:', err);
      return false;
    }
  };
}

export class QuotaSpent extends Error {
  constructor() {
    super('maps quota spent');
  }
}

async function digest(input: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Read through the cache: `fn` runs only on a miss, its answer kept `ttl` seconds. */
export async function cached<T>(cache: Cache | null | undefined, parts: readonly unknown[], ttl: number, fn: () => Promise<T>): Promise<T> {
  if (!cache) return fn();
  const req = new Request(`https://maps-cache.hour.internal/${await digest(JSON.stringify(parts))}`);
  try {
    const hit = await cache.match(req);
    if (hit) return (await hit.json()) as T;
  } catch {
    // A cache that fails is a miss.
  }
  const value = await fn();
  if (value !== null && value !== undefined) {
    try {
      await cache.put(req, new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json', 'cache-control': `max-age=${ttl}` } }));
    } catch {
      // Not kept: the next ask calls again.
    }
  }
  return value;
}

async function post<T>(deps: MapsDeps, kind: MapsKind, url: string, fields: string, body: unknown): Promise<T> {
  if (!(await deps.take(kind))) throw new QuotaSpent();
  const res = await deps.fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': deps.key, 'x-goog-fieldmask': fields },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`google ${kind} ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return (await res.json()) as T;
}

export interface RouteAnswer {
  seconds: number;
  static_seconds: number | null;
  meters: number | null;
  polyline: string | null;
}

/**
 * ONE ROUTE, by car, with traffic for that departure (`TRAFFIC_AWARE`; the
 * departure must be in the future). Ends are addresses: Google geocodes
 * them, Hour stores no coordinates.
 */
export async function computeRoute(
  deps: MapsDeps,
  q: { origin: string; destination: string; departMs: number; polyline?: boolean },
): Promise<RouteAnswer | null> {
  const fields = ['routes.duration', 'routes.staticDuration', 'routes.distanceMeters', ...(q.polyline ? ['routes.polyline.encodedPolyline'] : [])].join(',');
  const data = await post<{ routes?: Array<{ duration?: string; staticDuration?: string; distanceMeters?: number; polyline?: { encodedPolyline?: string } }> }>(
    deps,
    'route',
    ROUTES_URL,
    fields,
    {
      origin: { address: q.origin },
      destination: { address: q.destination },
      travelMode: 'DRIVE',
      routingPreference: 'TRAFFIC_AWARE',
      departureTime: new Date(q.departMs).toISOString(),
    },
  );
  const r = data.routes?.[0];
  const seconds = parseDuration(r?.duration);
  if (!r || seconds === null) return null;
  return { seconds, static_seconds: parseDuration(r.staticDuration), meters: r.distanceMeters ?? null, polyline: r.polyline?.encodedPolyline ?? null };
}

export interface SearchAnswer {
  places: GooglePlace[];
  routingSummaries: RoutingSummary[];
}

/** «restaurante» along a leg's polyline: the routing summaries give the way to and from each place. */
export async function searchAlongRoute(deps: MapsDeps, q: { word: string; polyline: string; lang: string }): Promise<SearchAnswer> {
  const data = await post<Partial<SearchAnswer>>(deps, 'places', PLACES_SEARCH_URL, EAT_FIELDS, {
    textQuery: q.word,
    includedType: 'restaurant',
    languageCode: q.lang,
    minRating: 4,
    pageSize: 20,
    searchAlongRouteParameters: { polyline: { encodedPolyline: q.polyline } },
    routingParameters: { travelMode: 'DRIVE' },
  });
  return { places: data.places ?? [], routingSummaries: data.routingSummaries ?? [] };
}

/** «restaurante» around a point, nearest first, with the minutes on foot from it. */
export async function searchNear(
  deps: MapsDeps,
  q: { word: string; lat: number; lng: number; lang: string; radius?: number },
): Promise<SearchAnswer> {
  const center = { latitude: q.lat, longitude: q.lng };
  const data = await post<Partial<SearchAnswer>>(deps, 'places', PLACES_SEARCH_URL, EAT_FIELDS, {
    textQuery: q.word,
    includedType: 'restaurant',
    languageCode: q.lang,
    minRating: 4,
    pageSize: 20,
    rankPreference: 'DISTANCE',
    locationBias: { circle: { center, radius: q.radius ?? 1500 } },
    routingParameters: { origin: center, travelMode: 'WALK' },
  });
  return { places: data.places ?? [], routingSummaries: data.routingSummaries ?? [] };
}

/**
 * Where an address is (Text Search Pro, the location only). Used within the
 * request and cached at most 30 days, as Google's terms allow coordinates;
 * never written to the database.
 */
export async function geocode(deps: MapsDeps, address: string, lang: string): Promise<{ lat: number; lng: number } | null> {
  const data = await post<{ places?: Array<{ location?: { latitude?: number; longitude?: number } }> }>(deps, 'places', PLACES_SEARCH_URL, 'places.location', {
    textQuery: address,
    languageCode: lang,
    pageSize: 1,
  });
  const loc = data.places?.[0]?.location;
  return typeof loc?.latitude === 'number' && typeof loc.longitude === 'number' ? { lat: loc.latitude, lng: loc.longitude } : null;
}

/** A kept place's name, address and link, asked fresh (Place Details Pro). */
export async function placeDetails(deps: MapsDeps, id: string, lang: string): Promise<{ name: string | null; address: string | null; maps_uri: string | null } | null> {
  if (!(await deps.take('details'))) throw new QuotaSpent();
  const res = await deps.fetch(`${PLACES_DETAILS_URL}${encodeURIComponent(id)}?languageCode=${encodeURIComponent(lang)}`, {
    headers: { 'x-goog-api-key': deps.key, 'x-goog-fieldmask': 'displayName,formattedAddress,googleMapsUri' },
  });
  if (!res.ok) return null;
  const p = (await res.json()) as GooglePlace;
  return { name: p.displayName?.text ?? null, address: p.formattedAddress ?? null, maps_uri: p.googleMapsUri ?? null };
}
