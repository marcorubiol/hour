/**
 * THE MAPS PROVIDERS, AS ZERØ TOUR SEES THEM (ADR-294). Two jobs, each behind
 * its own small interface so the configuration picks who does it:
 *
 * - SEARCH (`SearchProvider`): places to eat near a point, or along a road,
 *   and where an address is. OpenStreetMap through Geoapify by default;
 *   Google Places if a key is ever set.
 * - ROUTES (`RouteProvider`): a car's trip time for a departure, with
 *   traffic. TomTom by default; Google Routes if a key is ever set.
 *
 * A provider answers in Zerø Tour's words (`PlaceHit`, `RouteHit`); what it
 * costs is guarded outside it, the same for all: a quota ticket per call
 * (`take`, monthly per space in SQL) and the Worker's cache.
 *
 * Opening a place is not a provider's: the sheet opens the person's map app
 * with a link (Google Maps by default), which costs nothing.
 */

import type { PlaceHit } from '$lib/eat';
import type { Point } from '$lib/maps/geo';

export type { Point };

/** Where an address is: a week in the Worker's cache (Google's terms allow 30 days; OpenStreetMap's data is ours to keep). */
export const GEO_TTL = 7 * 86_400;

export type MapsKind = 'route' | 'places' | 'details' | 'geocode';

/** What every paid call goes through: the network, the cache, a ticket. */
export interface MapsCall {
  fetch: typeof fetch;
  /** The Workers cache (`caches.default`); absent in tests and in dev. */
  cache?: Cache | null;
  /** A quota ticket; false = this month's is spent. */
  take: (kind: MapsKind) => Promise<boolean>;
}

/** A credit shown with the results, as each provider's terms ask. */
export interface Attribution {
  text: string;
  href: string | null;
}

export type { PlaceHit };

export interface NearQuery {
  point: Point;
  lang: string;
  /** Metres. */
  radius: number;
  veg: boolean;
}

export interface AlongQuery {
  line: Point[];
  /** Google's polyline, when the route came from Google (its along-route search takes it). */
  polyline?: string | null;
  lang: string;
  veg: boolean;
  /** Where on the road to look (0..1 of the way): the meal's point. */
  share: number;
  /** The road's own trip time (seconds), for the detour and the hour you pass. */
  routeSec: number;
}

export interface SearchProvider {
  id: string;
  attribution: Attribution[];
  /** How long its answers may be kept in the Worker (seconds): its terms and its data. */
  ttl: number;
  /** How long a located address may be kept (seconds). */
  geoTtl: number;
  /** It filters vegetarian places itself (else Zerø Tour filters what came, and the switch costs no call). */
  vegFilter: boolean;
  /** Its «vegetarian» field is well filled: asked, only the ones that say so (Google). */
  strictVeg: boolean;
  /** Its own road for «Comer en ruta», when its along-route search takes only its own (Google). */
  road?: RouteProvider;
  near(call: MapsCall, q: NearQuery): Promise<PlaceHit[]>;
  along(call: MapsCall, q: AlongQuery): Promise<PlaceHit[]>;
  geocode(call: MapsCall, q: { address: string; lang: string }): Promise<Point | null>;
}

export interface RouteHit {
  /** Trip time for that departure (with traffic when the provider has it). */
  seconds: number;
  /** Without traffic, when the provider says. */
  static_seconds: number | null;
  meters: number | null;
  /** The road, when asked (for «Comer en ruta»). */
  line: Point[] | null;
  /** Google's encoded polyline, kept for Google's along-route search. */
  polyline?: string | null;
}

export interface RouteQuery {
  /** The ends as addresses (Google geocodes them itself). */
  origin: string;
  destination: string;
  /** The ends as points, for a provider that needs them (`needsPoints`). */
  from?: Point | null;
  to?: Point | null;
  departMs: number;
  line?: boolean;
  lang: string;
}

export interface RouteProvider {
  id: string;
  /** Its times include traffic for the departure: only then «Sales a las…» uses it. */
  traffic: boolean;
  ttl: number;
  /** Takes points, not addresses: the flow locates the ends first (cached a week). */
  needsPoints: boolean;
  route(call: MapsCall, q: RouteQuery): Promise<RouteHit | null>;
  /**
   * Computes backwards from an arrival hour (TomTom's `arriveAt`): one call
   * per leg instead of the two or three of `iterateDeparture`. Points only.
   */
  arriveBy?(call: MapsCall, q: { from: Point; to: Point; arriveMs: number; lang: string }): Promise<{ departMs: number; seconds: number } | null>;
}

/** Who says where an address is. */
export interface Locator {
  id: string;
  /** How long a located address may be kept in the Worker (0: never, as TomTom's terms say). */
  geoTtl: number;
  geocode(call: MapsCall, q: { address: string; lang: string }): Promise<Point | null>;
}

/** The providers the configuration picked, and the call they share. */
export interface MapsSetup {
  search: SearchProvider | null;
  route: RouteProvider | null;
  /** Who can say where an address is: the search provider, and the route provider when it geocodes (`locatorFor` picks). */
  locators: Locator[];
  call: MapsCall;
}

export class QuotaSpent extends Error {
  constructor() {
    super('maps quota spent');
  }
}

/** A ticket, or the call does not happen. */
export async function ticket(call: MapsCall, kind: MapsKind): Promise<void> {
  if (!(await call.take(kind))) throw new QuotaSpent();
}
