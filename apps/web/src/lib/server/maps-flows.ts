/**
 * The two answers the endpoints give, apart from HTTP so the tests drive
 * them with simulated Google answers: «cuándo salgo» (`leaveFor`, G3) and
 * «dónde comemos» (`eatFor`, G1). Without deps (no key) both say so and the
 * caller degrades; a spent quota or a Google error degrades the same way.
 */

import { cached, computeRoute, GEO_TTL, geocode, MAPS_TTL, QuotaSpent, searchAlongRoute, searchNear, type MapsDeps, type SearchAnswer } from './google-maps';
import { iterateDeparture, leaveBucket, leaveTtl, leaveWritten, legEnd, writtenSeconds, type Leave } from '$lib/leave';
import { pickEat, type EatNear, type EatPlace } from '$lib/eat';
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

/**
 * G3: the departure for a road leg to arrive at its hour, with traffic. The
 * written leg is the answer whenever Google cannot be asked.
 */
export async function leaveFor(
  deps: MapsDeps | null,
  s: StageForMaps,
  nowMs: number,
  /** Google's last answer for this leg (seconds), from the screen: a refresh
      that agrees with it costs one call instead of two or three. */
  known: number | null = null,
): Promise<{ leave: Leave | null; degraded?: Degraded }> {
  const written = leaveWritten(s);
  if (!deps) return { leave: written, degraded: 'no_key' };
  const arriveMs = s.arrive_at ? Date.parse(s.arrive_at) : NaN;
  if (!Number.isFinite(arriveMs) || arriveMs <= nowMs) return { leave: written, degraded: 'past' };
  const { origin, destination } = stageEnds(s);
  if (!origin || !destination) return { leave: written, degraded: 'no_route' };
  const writtenSec = writtenSeconds(s) ?? 3600;
  const guess = known ?? writtenSec;
  const departGuess = arriveMs - writtenSec * 1000;
  try {
    const got = await cached(
      deps.cache,
      ['leave', origin, destination, s.arrive_at, leaveBucket(departGuess, nowMs)],
      leaveTtl(departGuess, nowMs),
      async () => {
        const r = await iterateDeparture(arriveMs, nowMs, guess, async (departMs) => (await computeRoute(deps, { origin, destination, departMs }))?.seconds ?? null, 3, known !== null);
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
  word: string;
  avoid: ReadonlySet<string>;
  favorite: ReadonlySet<string>;
}

/** One search per place (or leg) and slot of three hours (kept at most `MAPS_TTL`). */
const slot = (ms: number) => Math.floor(ms / (3 * 3_600_000));

/**
 * G1: five places to eat. Route: the leg's polyline (Routes, with traffic,
 * leaving at its hour or now), then Places along it. Near: the address's
 * point (cached up to 30 days), then Places around it with the walk.
 */
export async function eatFor(deps: MapsDeps | null, q: EatQuery, nowMs: number): Promise<{ places: EatPlace[] | null; degraded?: Degraded }> {
  if (!deps) return { places: null, degraded: 'no_key' };
  try {
    if (q.near === 'route') {
      const s = q.stage;
      const { origin, destination } = s ? stageEnds(s) : { origin: null, destination: null };
      if (!s || !origin || !destination) return { places: null, degraded: 'no_route' };
      const departMs = Math.max(s.depart_at ? Date.parse(s.depart_at) : nowMs, nowMs + 60_000);
      const route = await cached(deps.cache, ['eat-route', origin, destination, slot(departMs)], MAPS_TTL, () =>
        computeRoute(deps, { origin, destination, departMs, polyline: true }),
      );
      if (!route?.polyline) return { places: null, degraded: 'error' };
      const found = await cached<SearchAnswer>(deps.cache, ['eat-along', origin, destination, slot(departMs), q.lang], MAPS_TTL, () =>
        searchAlongRoute(deps, { word: q.word, polyline: route.polyline!, lang: q.lang }),
      );
      return { places: pickEat(found.places, found.routingSummaries, { near: 'route', atMs: departMs, routeSec: route.seconds, veg: q.veg, avoid: q.avoid, favorite: q.favorite, tz: q.tz }) };
    }
    const where = q.where?.trim();
    if (!where) return { places: null, degraded: 'no_route' };
    const point = await cached(deps.cache, ['geo', where], GEO_TTL, () => geocode(deps, where, q.lang));
    if (!point) return { places: null, degraded: 'error' };
    const found = await cached<SearchAnswer>(deps.cache, ['eat-near', where, slot(q.atMs), q.lang], MAPS_TTL, () =>
      searchNear(deps, { word: q.word, lat: point.lat, lng: point.lng, lang: q.lang }),
    );
    return { places: pickEat(found.places, found.routingSummaries, { near: q.near, atMs: q.atMs, veg: q.veg, avoid: q.avoid, favorite: q.favorite, tz: q.tz }) };
  } catch (err) {
    if (!(err instanceof QuotaSpent)) console.warn('[maps] eat:', err);
    return { places: null, degraded: err instanceof QuotaSpent ? 'quota' : 'error' };
  }
}
