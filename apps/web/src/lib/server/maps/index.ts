/**
 * WHO SEARCHES AND WHO ROUTES (ADR-294), from the Worker's configuration.
 * Keys are Wrangler secrets, never in the client:
 *
 *   GEOAPIFY_API_KEY        search: OpenStreetMap places (default)
 *   TOMTOM_API_KEY          routes: trip time with traffic (default)
 *   GOOGLE_MAPS_SERVER_KEY  either, if a key is ever set
 *
 * `MAPS_SEARCH_PROVIDER` (`geoapify` | `google` | `none`) and
 * `MAPS_ROUTE_PROVIDER` (`tomtom` | `google` | `none`) pick one when more
 * than one key is there; without them, the first with a key in that order.
 * Without any key: nothing to search inside Zerø Tour, «Comer» opens the map app
 * and «Sales a las…» says the written hour «sin tráfico», as before.
 */

import { geoapifySearch } from './geoapify';
import { googleKey, googleRoute, googleSearch } from './google';
import { tomtomRoute } from './tomtom';
import type { Locator, MapsCall, MapsSetup, RouteProvider, SearchProvider } from './types';

export type { MapsSetup } from './types';

type MapsEnv = {
  GEOAPIFY_API_KEY?: string;
  TOMTOM_API_KEY?: string;
  GOOGLE_MAPS_SERVER_KEY?: string;
  MAPS_SEARCH_PROVIDER?: string;
  MAPS_ROUTE_PROVIDER?: string;
};

const keyOf = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);

export function searchProvider(env: unknown): SearchProvider | null {
  const e = (env ?? {}) as MapsEnv;
  const want = e.MAPS_SEARCH_PROVIDER?.trim().toLowerCase();
  const geoapify = keyOf(e.GEOAPIFY_API_KEY);
  const google = googleKey(e);
  if (want === 'none') return null;
  if (want === 'google') return google ? googleSearch(google) : null;
  if (want === 'geoapify') return geoapify ? geoapifySearch(geoapify) : null;
  return geoapify ? geoapifySearch(geoapify) : google ? googleSearch(google) : null;
}

export function routeProvider(env: unknown): RouteProvider | null {
  const e = (env ?? {}) as MapsEnv;
  const want = e.MAPS_ROUTE_PROVIDER?.trim().toLowerCase();
  const tomtom = keyOf(e.TOMTOM_API_KEY);
  const google = googleKey(e);
  if (want === 'none') return null;
  if (want === 'google') return google ? googleRoute(google) : null;
  if (want === 'tomtom') return tomtom ? tomtomRoute(tomtom) : null;
  return tomtom ? tomtomRoute(tomtom) : google ? googleRoute(google) : null;
}

/** The providers for a request, or null when there is none at all. */
export function mapsSetup(env: unknown, call: MapsCall): MapsSetup | null {
  const search = searchProvider(env);
  const route = routeProvider(env);
  if (!search && !route) return null;
  const locators: Locator[] = [...(search ? [search] : []), ...(route && 'geocode' in route ? [route as RouteProvider & Locator] : [])];
  // A Worker's fetch must not be called as a method of another object.
  const fetchFn = call.fetch;
  return { search, route, locators, call: { ...call, fetch: ((input, init) => fetchFn(input, init)) as typeof fetch } };
}

/** Is any provider configured? (Without one, «Comer» opens the map app.) */
export const mapsConfigured = (env: unknown) => Boolean(searchProvider(env));
