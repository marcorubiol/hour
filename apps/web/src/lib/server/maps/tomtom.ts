/**
 * TOMTOM: A CAR'S TRIP TIME WITH TRAFFIC (ADR-294), the default for «Sales
 * a las…» and the road of «Comer en ruta». The only file that reads
 * `TOMTOM_API_KEY` (a Wrangler secret, never public; TomTom takes it only
 * as the `key` parameter, so no URL of these is ever logged).
 *
 * - «Sales a las…»: `GET /routing/1/calculateRoute/{from}:{to}/json` with
 *   `traffic=true` and `arriveAt`: TomTom computes backwards from the hour
 *   the leg must arrive, so one call answers when to leave (`arriveBy`;
 *   Google needs two or three, `iterateDeparture`).
 * - The road for «Comer en ruta»: the same with `departAt` and
 *   `routeRepresentation=encodedPolyline`.
 *
 * TomTom's terms (developer portal, clause 11.4) forbid caching results to
 * serve several users: nothing of TomTom's goes in the Worker's cache
 * (`ttl` 0). The monthly quota per space is what bounds the calls; the
 * addresses are located by the search provider (OpenStreetMap, ours to
 * keep) whenever there is one.
 * - Where an address is (only without a search provider that does it):
 *   `GET /search/2/geocode/{query}.json`, the first result.
 *
 * Shapes: developer.tomtom.com (Routing API, Calculate Route; Search API,
 * Geocode), read 29-11-2026; the tests answer with them (`fixtures/tomtom.ts`).
 */

import { decodePolyline } from '$lib/maps/geo';
import { getJSON } from './call';
import { ticket, type Locator, type MapsCall, type Point, type RouteHit, type RouteProvider, type RouteQuery } from './types';

export const TOMTOM_ROUTE_URL = 'https://api.tomtom.com/routing/1/calculateRoute/';
export const TOMTOM_GEOCODE_URL = 'https://api.tomtom.com/search/2/geocode/';

/** Never cached between users (clause 11.4). */
export const TOMTOM_TTL = 0;

export interface TomTomRouteAnswer {
  routes?: Array<{
    summary?: {
      lengthInMeters?: number;
      travelTimeInSeconds?: number;
      trafficDelayInSeconds?: number;
      noTrafficTravelTimeInSeconds?: number;
      departureTime?: string;
      arrivalTime?: string;
    };
    legs?: Array<{ points?: Array<{ latitude?: number; longitude?: number }>; encodedPolyline?: string; encodedPolylinePrecision?: number }>;
  }>;
}

const LANG: Record<string, string> = { es: 'es-ES', ca: 'ca-ES', en: 'en-GB', fr: 'fr-FR' };
const ll = (p: Point) => `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`;

/** The road out of a route's legs: TomTom's encoded polyline, or its points. */
export function tomtomLine(r: NonNullable<TomTomRouteAnswer['routes']>[number]): Point[] {
  return (r.legs ?? []).flatMap((leg) =>
    leg.encodedPolyline
      ? decodePolyline(leg.encodedPolyline, leg.encodedPolylinePrecision ?? 5)
      : (leg.points ?? []).flatMap((p) => (typeof p.latitude === 'number' && typeof p.longitude === 'number' ? [{ lat: p.latitude, lng: p.longitude }] : [])),
  );
}

/** TomTom's dateTime: RFC 3339 without the milliseconds. */
const stamp = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');

export function tomtomRoute(key: string): RouteProvider & Locator {
  const ask = (call: MapsCall, from: Point, to: Point, extra: Record<string, string>) =>
    getJSON<TomTomRouteAnswer>(
      call,
      'tomtom route',
      `${TOMTOM_ROUTE_URL}${ll(from)}:${ll(to)}/json?${new URLSearchParams({ key, traffic: 'true', travelMode: 'car', computeTravelTimeFor: 'all', ...extra })}`,
    );
  return {
    id: 'tomtom',
    traffic: true,
    ttl: TOMTOM_TTL,
    geoTtl: TOMTOM_TTL,
    needsPoints: true,
    async route(call: MapsCall, q: RouteQuery): Promise<RouteHit | null> {
      if (!q.from || !q.to) return null;
      await ticket(call, 'route');
      // In the future, as TomTom asks: the flows never ask before now plus a minute.
      const data = await ask(call, q.from, q.to, { departAt: stamp(q.departMs), routeRepresentation: q.line ? 'encodedPolyline' : 'summaryOnly' });
      const r = data.routes?.[0];
      const seconds = r?.summary?.travelTimeInSeconds;
      if (!r || typeof seconds !== 'number') return null;
      const line = q.line ? tomtomLine(r) : [];
      return { seconds, static_seconds: r.summary?.noTrafficTravelTimeInSeconds ?? null, meters: r.summary?.lengthInMeters ?? null, line: line.length ? line : null };
    },
    async arriveBy(call: MapsCall, q: { from: Point; to: Point; arriveMs: number }) {
      await ticket(call, 'route');
      const data = await ask(call, q.from, q.to, { arriveAt: stamp(q.arriveMs), routeRepresentation: 'summaryOnly' });
      const sum = data.routes?.[0]?.summary;
      const seconds = sum?.travelTimeInSeconds;
      if (typeof seconds !== 'number') return null;
      const depart = sum?.departureTime ? Date.parse(sum.departureTime) : NaN;
      return { departMs: Number.isFinite(depart) ? depart : q.arriveMs - seconds * 1000, seconds };
    },
    async geocode(call: MapsCall, q: { address: string; lang: string }): Promise<Point | null> {
      await ticket(call, 'geocode');
      const search = new URLSearchParams({ key, limit: '1', language: LANG[q.lang] ?? 'en-GB' });
      const data = await getJSON<{ results?: Array<{ position?: { lat?: number; lon?: number } }> }>(
        call,
        'tomtom geocode',
        `${TOMTOM_GEOCODE_URL}${encodeURIComponent(q.address)}.json?${search}`,
      );
      const p = data.results?.[0]?.position;
      return typeof p?.lat === 'number' && typeof p.lon === 'number' ? { lat: p.lat, lng: p.lon } : null;
    },
  };
}
