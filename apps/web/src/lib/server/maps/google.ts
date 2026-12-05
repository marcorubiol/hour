/**
 * GOOGLE, AS ONE MORE PROVIDER (ADR-276, ADR-277; optional since ADR-294).
 * The only file that reads `GOOGLE_MAPS_SERVER_KEY` (a Wrangler secret,
 * never public): Routes API (`computeRoutes`, with traffic) and Places API
 * (New) (Text Search, near a point or along a route; Place Details for a
 * kept place's fresh name).
 *
 * Google's terms shape what is kept: nothing of Google's is written to the
 * database but a place's id; answers are cached in the Worker at most 30
 * minutes (`GOOGLE_TTL`; coordinates, which the terms allow for 30 days, a
 * week); only the fields drawn are asked (Google bills the dearest field).
 *
 * Every call takes its `fetch` (in `MapsCall`), so the tests answer with
 * the documented shapes (`fixtures/google.ts`) and no network.
 */

import { parseDuration } from '$lib/leave';
import type { OpeningPeriod } from '$lib/eat';
import { decodePolyline } from '$lib/maps/geo';
import { getJSON } from './call';
import { GEO_TTL, ticket, type AlongQuery, type MapsCall, type MapsKind, type NearQuery, type PlaceHit, type Point, type RouteHit, type RouteProvider, type RouteQuery, type SearchProvider } from './types';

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

/** The longest any answer of Places or Routes is kept (seconds). */
export const GOOGLE_TTL = 30 * 60;

/** The key, or null. */
export function googleKey(env: unknown): string | null {
  const k = (env as { GOOGLE_MAPS_SERVER_KEY?: string } | undefined)?.GOOGLE_MAPS_SERVER_KEY;
  return typeof k === 'string' && k.trim() ? k.trim() : null;
}

/** A place as Places Text Search answers it (the fields Zerø Tour asks). */
export interface GooglePlace {
  id: string;
  displayName?: { text?: string } | null;
  formattedAddress?: string | null;
  rating?: number | null;
  userRatingCount?: number | null;
  googleMapsUri?: string | null;
  servesVegetarianFood?: boolean | null;
  utcOffsetMinutes?: number | null;
  regularOpeningHours?: { periods?: OpeningPeriod[] | null } | null;
  location?: { latitude?: number; longitude?: number } | null;
}

/** Google's `routingSummaries[i]`: one leg (from the origin) or two (along a route). */
export interface RoutingSummary {
  legs?: Array<{ duration?: string | null; distanceMeters?: number | null }> | null;
}

export interface SearchAnswer {
  places: GooglePlace[];
  routingSummaries: RoutingSummary[];
}

async function post<T>(call: MapsCall, key: string, kind: MapsKind, url: string, fields: string, body: unknown): Promise<T> {
  await ticket(call, kind);
  return getJSON<T>(call, `google ${kind}`, url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': key, 'x-goog-fieldmask': fields },
    body: JSON.stringify(body),
  });
}

/** Google's places in Zerø Tour's words; the routing summaries give the minutes. */
export function googleHits(found: SearchAnswer, near: 'near' | 'route', routeSec?: number | null): PlaceHit[] {
  return found.places.map((p, i) => {
    const legs = found.routingSummaries[i]?.legs ?? [];
    const toIt = parseDuration(legs[0]?.duration ?? undefined);
    const fromIt = parseDuration(legs[1]?.duration ?? undefined);
    let minutes: number | null = null;
    if (near === 'route') {
      if (toIt !== null && fromIt !== null && routeSec) minutes = Math.max(0, Math.round((toIt + fromIt - routeSec) / 60));
    } else if (toIt !== null) minutes = Math.max(1, Math.round(toIt / 60));
    return {
      provider: 'google',
      ref: p.id,
      name: p.displayName?.text?.trim() || '',
      address: p.formattedAddress ?? null,
      point: null,
      rating: p.rating ?? null,
      ratings: p.userRatingCount ?? null,
      veg: p.servesVegetarianFood ?? null,
      periods: p.regularOpeningHours?.periods ?? null,
      utcOffsetMinutes: p.utcOffsetMinutes ?? null,
      minutes,
      toIt: near === 'route' ? toIt : null,
      mapsUri: p.googleMapsUri ?? null,
    };
  });
}

/** ONE ROUTE, by car, with traffic for that departure (`TRAFFIC_AWARE`; the departure must be in the future). */
async function computeRoute(call: MapsCall, key: string, q: RouteQuery): Promise<RouteHit | null> {
  const fields = ['routes.duration', 'routes.staticDuration', 'routes.distanceMeters', ...(q.line ? ['routes.polyline.encodedPolyline'] : [])].join(',');
  const data = await post<{ routes?: Array<{ duration?: string; staticDuration?: string; distanceMeters?: number; polyline?: { encodedPolyline?: string } }> }>(
    call,
    key,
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
  const polyline = r.polyline?.encodedPolyline ?? null;
  return { seconds, static_seconds: parseDuration(r.staticDuration), meters: r.distanceMeters ?? null, line: polyline ? decodePolyline(polyline) : null, polyline };
}

export function googleRoute(key: string): RouteProvider {
  return { id: 'google', traffic: true, ttl: GOOGLE_TTL, needsPoints: false, route: (call, q) => computeRoute(call, key, q) };
}

export function googleSearch(key: string): SearchProvider {
  const search = (call: MapsCall, body: Record<string, unknown>, lang: string) =>
    post<Partial<SearchAnswer>>(call, key, 'places', PLACES_SEARCH_URL, EAT_FIELDS, {
      textQuery: lang === 'es' ? 'restaurante' : 'restaurant',
      includedType: 'restaurant',
      languageCode: lang,
      minRating: 4,
      pageSize: 20,
      ...body,
    }).then((d) => ({ places: d.places ?? [], routingSummaries: d.routingSummaries ?? [] }));
  return {
    id: 'google',
    attribution: [{ text: 'Google Maps', href: null }],
    // Its along-route search takes only Google's own polyline.
    road: googleRoute(key),
    geoTtl: GEO_TTL,
    ttl: GOOGLE_TTL,
    vegFilter: false,
    strictVeg: true,
    /** «restaurante» around a point, nearest first, with the minutes on foot from it. */
    async near(call: MapsCall, q: NearQuery) {
      const center = { latitude: q.point.lat, longitude: q.point.lng };
      const found = await search(call, { rankPreference: 'DISTANCE', locationBias: { circle: { center, radius: q.radius } }, routingParameters: { origin: center, travelMode: 'WALK' } }, q.lang);
      return googleHits(found, 'near');
    },
    /** «restaurante» along the leg's polyline: the routing summaries give the way to and from each place. */
    async along(call: MapsCall, q: AlongQuery) {
      if (!q.polyline) return [];
      const found = await search(call, { searchAlongRouteParameters: { polyline: { encodedPolyline: q.polyline } }, routingParameters: { travelMode: 'DRIVE' } }, q.lang);
      return googleHits(found, 'route', q.routeSec);
    },
    /** Where an address is (Text Search Pro, the location only). */
    async geocode(call: MapsCall, q: { address: string; lang: string }): Promise<Point | null> {
      await ticket(call, 'geocode');
      const data = await getJSON<{ places?: GooglePlace[] }>(call, 'google geocode', PLACES_SEARCH_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key, 'x-goog-fieldmask': 'places.location' },
        body: JSON.stringify({ textQuery: q.address, languageCode: q.lang, pageSize: 1 }),
      });
      const loc = data.places?.[0]?.location;
      return typeof loc?.latitude === 'number' && typeof loc.longitude === 'number' ? { lat: loc.latitude, lng: loc.longitude } : null;
    },
  };
}

/** A kept place's name, address and link, asked fresh (Place Details Pro). */
export async function placeDetails(call: MapsCall, key: string, id: string, lang: string): Promise<{ name: string | null; address: string | null; maps_uri: string | null } | null> {
  await ticket(call, 'details');
  const fetchFn = call.fetch;
  const res = await fetchFn(`${PLACES_DETAILS_URL}${encodeURIComponent(id)}?languageCode=${encodeURIComponent(lang)}`, {
    headers: { 'x-goog-api-key': key, 'x-goog-fieldmask': 'displayName,formattedAddress,googleMapsUri' },
  });
  if (!res.ok) return null;
  const p = (await res.json()) as GooglePlace;
  return { name: p.displayName?.text ?? null, address: p.formattedAddress ?? null, maps_uri: p.googleMapsUri ?? null };
}
