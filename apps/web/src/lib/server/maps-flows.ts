/**
 * The two answers the endpoints give, apart from HTTP so the tests drive
 * them with simulated provider answers: «cuándo salgo» (`leaveFor`, G3) and
 * «dónde comemos» (`eatFor`, G1). Whoever the providers are (ADR-294): the
 * setup says which (`mapsSetup`). Without one each says so and the caller
 * degrades; a spent quota or a provider's error degrades the same way.
 */

import { cached } from './maps/call';
import { QuotaSpent, type MapsSetup, type Point, type RouteHit } from './maps/types';
import { iterateDeparture, leaveBucket, leaveTtl, leaveWritten, legEnd, writtenSeconds, type Leave } from '$lib/leave';
import { mealTarget, pickEat, type EatNear, type EatPlace, type PlaceHit } from '$lib/eat';
import { detourMinutes, metres, offLine, shareNearest, walkMinutes } from '$lib/maps/geo';
import type { TravelStageRow } from '$lib/travel-stage';

export type StageForMaps = Pick<
  TravelStageRow,
  'id' | 'mode' | 'from_city' | 'from_country' | 'from_place' | 'to_city' | 'to_country' | 'to_place' | 'depart_at' | 'arrive_at'
> & {
  from_venue?: { address: string | null; city: string | null } | null;
  to_venue?: { address: string | null; city: string | null } | null;
};

export type Degraded = 'no_key' | 'quota' | 'error' | 'past' | 'no_route';

export function stageEnds(s: StageForMaps): { origin: string | null; destination: string | null } {
  return {
    origin: legEnd(s.from_place, s.from_city, s.from_country, s.from_venue),
    destination: legEnd(s.to_place, s.to_city, s.to_country, s.to_venue),
  };
}

/** An address located, through the cache: one paid call a week per address. */
async function locate(setup: MapsSetup, address: string, lang: string): Promise<Point | null> {
  const geo = setup.locate;
  if (!geo) return null;
  return cached(setup.call.cache, ['geo', geo.id, address], geo.geoTtl, () => geo.geocode(setup.call, { address, lang }));
}

/** One route through the setup's provider, locating the ends first when it needs points. */
async function routeOnce(setup: MapsSetup, q: { origin: string; destination: string; departMs: number; line?: boolean; lang: string }): Promise<RouteHit | null> {
  const r = setup.route!;
  if (!r.needsPoints) return r.route(setup.call, q);
  const [from, to] = await Promise.all([locate(setup, q.origin, q.lang), locate(setup, q.destination, q.lang)]);
  if (!from || !to) return null;
  return r.route(setup.call, { ...q, from, to });
}

/**
 * G3: the departure for a road leg to arrive at its hour, with traffic. The
 * written leg is the answer whenever no provider with traffic can be asked
 * (a route without traffic is no better than the hours the company wrote).
 */
export async function leaveFor(
  setup: MapsSetup | null,
  s: StageForMaps,
  nowMs: number,
  /** The provider's last answer for this leg (seconds), from the screen: a
      refresh that agrees with it costs one call instead of two or three. */
  known: number | null = null,
  lang = 'es',
): Promise<{ leave: Leave | null; degraded?: Degraded }> {
  const written = leaveWritten(s);
  const provider = setup?.route;
  if (!setup || !provider?.traffic) return { leave: written, degraded: 'no_key' };
  const arriveMs = s.arrive_at ? Date.parse(s.arrive_at) : NaN;
  if (!Number.isFinite(arriveMs) || arriveMs <= nowMs) return { leave: written, degraded: 'past' };
  const { origin, destination } = stageEnds(s);
  if (!origin || !destination) return { leave: written, degraded: 'no_route' };
  const writtenSec = writtenSeconds(s) ?? 3600;
  const guess = known ?? writtenSec;
  const departGuess = arriveMs - writtenSec * 1000;
  try {
    const got = await cached(
      setup.call.cache,
      ['leave', provider.id, origin, destination, s.arrive_at, leaveBucket(departGuess, nowMs)],
      Math.min(leaveTtl(departGuess, nowMs), provider.ttl),
      async () => {
        // From the arrival hour, when the provider can (one call).
        if (provider.arriveBy) {
          const [from, to] = await Promise.all([locate(setup, origin, lang), locate(setup, destination, lang)]);
          const r = from && to ? await provider.arriveBy(setup.call, { from, to, arriveMs, lang }) : null;
          return r ? { departMs: r.departMs, seconds: r.seconds, computed_at: new Date(nowMs).toISOString() } : null;
        }
        const r = await iterateDeparture(arriveMs, nowMs, guess, async (departMs) => (await routeOnce(setup, { origin, destination, departMs, lang }))?.seconds ?? null, 3, known !== null);
        return r ? { departMs: r.departMs, seconds: r.seconds, computed_at: new Date(nowMs).toISOString() } : null;
      },
    );
    if (!got) return { leave: written, degraded: 'error' };
    return {
      leave: { leave_at: new Date(got.departMs).toISOString(), arrive_at: new Date(arriveMs).toISOString(), seconds: got.seconds, traffic: true, computed_at: got.computed_at },
    };
  } catch (err) {
    if (!(err instanceof QuotaSpent)) console.warn('[maps] leave:', err);
    return { leave: written, degraded: err instanceof QuotaSpent ? 'quota' : 'error' };
  }
}

export interface EatQuery {
  near: EatNear;
  /** Hotel or venue: its address. */
  where?: string | null;
  /** Route: the leg. */
  stage?: StageForMaps | null;
  /** When you eat (near) — the route uses the leg's departure. */
  atMs: number;
  /** The places' clock (IANA), for «open at that hour» across a change of time. */
  tz?: string | null;
  veg: boolean;
  lang: string;
  /** `placeKey`s. */
  avoid: ReadonlySet<string>;
  favorite: ReadonlySet<string>;
}

/** One search per place (or leg) and slot of three hours (kept at most the provider's `ttl`). */
const slot = (ms: number) => Math.floor(ms / (3 * 3_600_000));

/** How far around the hotel or the venue (metres): a walk. */
export const NEAR_RADIUS = 1500;

/**
 * WHERE ON THE ROAD TO LOOK (0..1 of the way): where you are at the meal.
 * Leaving inside a meal's window, early on; a meal that falls during the
 * trip, at its hour; otherwise halfway, the natural stop.
 */
export function mealShare(departMs: number, routeSec: number, tz: string | null | undefined): number {
  if (routeSec <= 0) return 0.5;
  const m = mealTarget(departMs, tz || 'UTC');
  if (m.now) return 0.15;
  const share = (m.atMs - departMs) / (routeSec * 1000);
  return share > 0 && share < 1 ? Math.min(0.9, Math.max(0.1, share)) : 0.5;
}

/** Fill what a provider did not measure, from the geometry (OpenStreetMap's places carry a point). */
function measure(hits: PlaceHit[], near: { from: Point } | { line: Point[]; routeSec: number }): PlaceHit[] {
  return hits.map((h) => {
    if (!h.point) return h;
    if ('from' in near) return h.minutes != null ? h : { ...h, minutes: walkMinutes(metres(near.from, h.point)) };
    return {
      ...h,
      minutes: h.minutes ?? detourMinutes(offLine(near.line, h.point)),
      toIt: h.toIt ?? Math.round(shareNearest(near.line, h.point) * near.routeSec),
    };
  });
}

/**
 * G1: five places to eat. Route: the road (the route provider, leaving at
 * its hour or now), then the search provider at the meal's point along it.
 * Near: the address's point (cached a week), then places around it.
 */
export async function eatFor(setup: MapsSetup | null, q: EatQuery, nowMs: number): Promise<{ places: EatPlace[] | null; degraded?: Degraded }> {
  const search = setup?.search;
  if (!setup || !search) return { places: null, degraded: 'no_key' };
  const pick = { veg: q.veg, strictVeg: search.strictVeg, avoid: q.avoid, favorite: q.favorite, tz: q.tz };
  try {
    if (q.near === 'route') {
      const s = q.stage;
      const { origin, destination } = s ? stageEnds(s) : { origin: null, destination: null };
      if (!s || !origin || !destination) return { places: null, degraded: 'no_route' };
      if (!setup.route) return { places: null, degraded: 'no_key' };
      const departMs = Math.max(s.depart_at ? Date.parse(s.depart_at) : nowMs, nowMs + 60_000);
      const road = await cached(setup.call.cache, ['eat-route', setup.route.id, origin, destination, slot(departMs)], setup.route.ttl, () =>
        routeOnce(setup, { origin, destination, departMs, line: true, lang: q.lang }),
      );
      if (!road?.line?.length) return { places: null, degraded: 'error' };
      const share = mealShare(departMs, road.seconds, q.tz);
      const found = await cached<PlaceHit[]>(setup.call.cache, ['eat-along', search.id, origin, destination, slot(departMs), q.lang, q.veg && search.vegFilter], search.ttl, () =>
        search.along(setup.call, { line: road.line!, polyline: road.polyline ?? null, lang: q.lang, veg: q.veg, share, routeSec: road.seconds }),
      );
      return { places: pickEat(measure(found, { line: road.line, routeSec: road.seconds }), { ...pick, near: 'route', atMs: departMs }) };
    }
    const where = q.where?.trim();
    if (!where) return { places: null, degraded: 'no_route' };
    const point = await locate(setup, where, q.lang);
    if (!point) return { places: null, degraded: 'error' };
    const found = await cached<PlaceHit[]>(setup.call.cache, ['eat-near', search.id, where, slot(q.atMs), q.lang, q.veg && search.vegFilter], search.ttl, () =>
      search.near(setup.call, { point, lang: q.lang, radius: NEAR_RADIUS, veg: q.veg }),
    );
    return { places: pickEat(measure(found, { from: point }), { ...pick, near: q.near, atMs: q.atMs }) };
  } catch (err) {
    if (!(err instanceof QuotaSpent)) console.warn('[maps] eat:', err);
    return { places: null, degraded: err instanceof QuotaSpent ? 'quota' : 'error' };
  }
}
