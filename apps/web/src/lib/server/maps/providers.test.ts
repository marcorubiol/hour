import { describe, expect, it } from 'vitest';
import { eatFor, leaveFor, locatorFor, mealShare, roadFor, type StageForMaps } from '../maps-flows';
import { mapsSetup, routeProvider, searchProvider } from './index';
import { GEOAPIFY_GEOCODE_URL, GEOAPIFY_PLACES_URL, geoapifyHits, geoapifyRef, osmVeg } from './geoapify';
import { TOMTOM_ROUTE_URL } from './tomtom';
import type { MapsCall, MapsKind } from './types';
import { geoAlongAnswer, geoGeocodeAnswer, geoNearAnswer } from './fixtures/geoapify';
import { ttGeocodeAnswer, ttRouteAnswer } from './fixtures/tomtom';

const leg: StageForMaps = {
  id: 's1',
  mode: 'car',
  from_city: 'Barcelona',
  from_country: 'ES',
  from_place: 'Nau de la cia, Poblenou',
  to_city: 'Fraga',
  to_country: 'ES',
  to_place: 'Àrea de servei de Fraga',
  depart_at: '2026-11-28T06:30:00Z',
  arrive_at: '2026-11-28T08:30:00Z',
};
const NOW = Date.parse('2026-11-28T05:00:00Z');
const KEYS = { GEOAPIFY_API_KEY: 'geo-key', TOMTOM_API_KEY: 'tt-key' };

function memoryCache(): Cache {
  const m = new Map<string, string>();
  return {
    match: async (req: Request) => (m.has(req.url) ? new Response(m.get(req.url)) : undefined),
    put: async (req: Request, res: Response) => void m.set(req.url, await res.text()),
  } as unknown as Cache;
}

type Seen = { url: string; init: RequestInit | undefined };

/** The OpenStreetMap setup (Geoapify + TomTom), answering by URL with the documented shapes. */
function osm(answer: (url: string, init?: RequestInit) => unknown, opts: { quota?: number; cache?: Cache; env?: Record<string, string> } = {}) {
  const calls: Seen[] = [];
  const taken: MapsKind[] = [];
  let left = opts.quota ?? Infinity;
  const call: MapsCall = {
    cache: opts.cache ?? null,
    take: async (k) => {
      taken.push(k);
      return left-- > 0;
    },
    fetch: (async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      const body = answer(url, init);
      return new Response(JSON.stringify(body ?? { statusCode: 500 }), { status: body ? 200 : 500 });
    }) as typeof fetch,
  };
  return { setup: mapsSetup(opts.env ?? KEYS, call)!, calls, taken };
}

const routeSeconds = { value: 8100 };
const defaultAnswer = (url: string) => {
  if (url.startsWith(GEOAPIFY_GEOCODE_URL)) return url.includes('Fraga') ? { results: [{ lat: 41.5205, lon: 0.3497 }] } : geoGeocodeAnswer;
  if (url.startsWith(GEOAPIFY_PLACES_URL)) return url.includes('filter=circle') ? geoNearAnswer : geoAlongAnswer;
  if (url.startsWith(TOMTOM_ROUTE_URL)) {
    const q = new URL(url).searchParams;
    const rep = q.get('routeRepresentation') === 'encodedPolyline' ? 'encoded' : 'none';
    return ttRouteAnswer(routeSeconds.value, 7200, rep, q.get('arriveAt') ?? undefined);
  }
  return null;
};
const params = (c: Seen) => new URL(c.url).searchParams;
const header = (c: Seen, h: string) => (c.init?.headers as Record<string, string> | undefined)?.[h];

describe('which provider (configuration, ADR-294)', () => {
  it('none without keys: the screens degrade as before', () => {
    expect(mapsSetup({}, {} as MapsCall)).toBeNull();
    expect(searchProvider({})).toBeNull();
  });

  it('Geoapify searches and TomTom routes by default; Google only if asked or alone', () => {
    const all = { ...KEYS, GOOGLE_MAPS_SERVER_KEY: 'g' };
    expect(searchProvider(all)?.id).toBe('geoapify');
    expect(routeProvider(all)?.id).toBe('tomtom');
    expect(searchProvider({ ...all, MAPS_SEARCH_PROVIDER: 'google' })?.id).toBe('google');
    expect(routeProvider({ ...all, MAPS_ROUTE_PROVIDER: 'google' })?.id).toBe('google');
    expect(searchProvider({ GOOGLE_MAPS_SERVER_KEY: 'g' })?.id).toBe('google');
    expect(searchProvider({ ...all, MAPS_SEARCH_PROVIDER: 'none' })).toBeNull();
    // Asked for one without its key: none, never another by surprise.
    expect(routeProvider({ GEOAPIFY_API_KEY: 'x', MAPS_ROUTE_PROVIDER: 'tomtom' })).toBeNull();
  });

  it('OpenStreetMap locates addresses; without it, TomTom; Google only for Google (review 2)', () => {
    const at = (env: Record<string, string>, forId: string) => locatorFor(mapsSetup(env, {} as MapsCall)!, forId)?.id ?? null;
    expect(at(KEYS, 'tomtom')).toBe('geoapify');
    expect(at({ TOMTOM_API_KEY: 't' }, 'tomtom')).toBe('tomtom');
    expect(at({ GOOGLE_MAPS_SERVER_KEY: 'g', TOMTOM_API_KEY: 't' }, 'tomtom')).toBe('tomtom');
    expect(at({ GOOGLE_MAPS_SERVER_KEY: 'g', TOMTOM_API_KEY: 't' }, 'google')).toBe('google');
    expect(at({ GOOGLE_MAPS_SERVER_KEY: 'g' }, 'tomtom')).toBeNull();
  });

  it("«Comer en ruta» takes Google's road with Google's search, never another provider's (and the reverse)", () => {
    const withGoogle = mapsSetup({ GOOGLE_MAPS_SERVER_KEY: 'g', TOMTOM_API_KEY: 't' }, {} as MapsCall)!;
    expect(roadFor(withGoogle, withGoogle.search!)?.id).toBe('google');
    const googleRoad = mapsSetup({ GEOAPIFY_API_KEY: 'x', GOOGLE_MAPS_SERVER_KEY: 'g', MAPS_ROUTE_PROVIDER: 'google' }, {} as MapsCall)!;
    expect(roadFor(googleRoad, googleRoad.search!)).toBeNull();
    const osmSetup = mapsSetup(KEYS, {} as MapsCall)!;
    expect(roadFor(osmSetup, osmSetup.search!)?.id).toBe('tomtom');
  });
});

describe('Geoapify (OpenStreetMap places)', () => {
  it("keeps OpenStreetMap's own id, so a favourite outlives the provider", () => {
    expect(geoapifyRef({ datasource: { raw: { osm_type: 'n', osm_id: 4944605516 } }, place_id: '51ab' })).toEqual({ provider: 'osm', ref: 'node/4944605516' });
    expect(geoapifyRef({ datasource: { raw: { osm_type: 'w', osm_id: -12 } } })).toEqual({ provider: 'osm', ref: 'way/12' });
    expect(geoapifyRef({ place_id: '51ab' })).toEqual({ provider: 'geoapify', ref: '51ab' });
    expect(geoapifyRef({ place_id: '../x' })).toBeNull();
  });

  it('reads diet:vegetarian (and vegan) as yes, no or unknown', () => {
    expect(osmVeg({ 'diet:vegetarian': 'yes' })).toBe(true);
    expect(osmVeg({ 'diet:vegetarian': 'limited' })).toBe(true);
    expect(osmVeg({ 'diet:vegan': 'only' })).toBe(true);
    expect(osmVeg({ 'diet:vegetarian': 'no' })).toBe(false);
    expect(osmVeg({})).toBeNull();
  });

  it('turns features into places: address after the name, the point, the hours read', () => {
    const [first] = geoapifyHits(geoNearAnswer);
    expect(first).toMatchObject({ provider: 'osm', ref: 'node/4944605516', name: 'La Bodeguilla', address: 'Calle Espoz y Mina 20, Zaragoza, España', point: { lat: 41.6522, lng: -0.8769 }, rating: null, veg: true });
    expect(first.periods?.length).toBe(14);
  });

  it('near: the EU endpoint, restaurants in a circle, nearest first', async () => {
    const { setup, calls } = osm(defaultAnswer);
    await eatFor(setup, { near: 'hotel', where: 'Calle Espoz y Mina 33, Zaragoza', atMs: Date.parse('2026-11-28T13:00:00Z'), tz: 'Europe/Madrid', veg: false, lang: 'es', avoid: new Set(), favorite: new Set() }, NOW);
    const [geo, near] = calls;
    expect(geo.url.startsWith('https://api-eu.geoapify.com/v1/geocode/search?')).toBe(true);
    expect(params(geo).get('text')).toBe('Calle Espoz y Mina 33, Zaragoza');
    expect(near.url.startsWith('https://api-eu.geoapify.com/v2/places?')).toBe(true);
    expect(params(near).get('categories')).toBe('catering.restaurant');
    expect(params(near).get('filter')).toBe('circle:-0.8773,41.6519,1500');
    expect(params(near).get('bias')).toBe('proximity:-0.8773,41.6519');
    // GETs take the documented `apiKey`; the corridor POST, the documented header.
    expect(params(near).get('apiKey')).toBe('geo-key');
    expect(params(geo).get('apiKey')).toBe('geo-key');
    expect(params(geo).get('format')).toBe('json');
  });
});

describe('eatFor through OpenStreetMap (Geoapify + TomTom)', () => {
  const base = { veg: false, lang: 'es', tz: 'Europe/Madrid', avoid: new Set<string>(), favorite: new Set<string>() };
  /** Saturday 28-11, 14h in Zaragoza. */
  const lunch = Date.parse('2026-11-28T13:00:00Z');

  it('near the hotel: open at that hour, minutes on foot from the geometry, closed ones out', async () => {
    const { setup } = osm(defaultAnswer);
    const out = await eatFor(setup, { ...base, near: 'hotel', where: 'Calle Espoz y Mina 33, Zaragoza', atMs: lunch }, NOW);
    expect(out.degraded).toBeUndefined();
    expect(out.places?.map((p) => [p.name, p.open, p.minutes])).toEqual([
      ['La Bodeguilla', true, 1],
      ['Casa sin OSM id', true, 5],
      ['Tasca sin horario', null, 8],
    ]);
    expect(out.places?.[0]).toMatchObject({ provider: 'osm', ref: 'node/4944605516', point: { lat: 41.6522, lng: -0.8769 }, maps_uri: null, rating: null });
    expect(out.places?.[1].provider).toBe('geoapify');
  });

  it('vegetarian: out only what says no, the ones that say yes first; the switch costs no call', async () => {
    const cache = memoryCache();
    const q = { ...base, near: 'venue' as const, where: 'Teatro, Zaragoza', atMs: lunch };
    const a = osm(defaultAnswer, { cache });
    await eatFor(a.setup, q, NOW);
    const b = osm(defaultAnswer, { cache });
    const out = await eatFor(b.setup, { ...q, veg: true }, NOW);
    expect(b.calls).toHaveLength(0);
    expect(out.places?.map((p) => p.name)).toEqual(['La Bodeguilla', 'Casa sin OSM id']);
  });

  it('the same address at another hour comes from the cache: the answer does not depend on it (review 4)', async () => {
    const cache = memoryCache();
    const q = { ...base, near: 'hotel' as const, where: 'Calle Espoz y Mina 33, Zaragoza', atMs: lunch };
    await eatFor(osm(defaultAnswer, { cache }).setup, q, NOW);
    const later = osm(defaultAnswer, { cache });
    const out = await eatFor(later.setup, { ...q, atMs: lunch + 7 * 3_600_000 }, NOW);
    expect(later.calls).toHaveLength(0);
    expect(out.places?.[0].name).toBe('La Bodeguilla');
  });

  it('«evitar» never comes and a favourite goes first, by provider and id', async () => {
    const { setup } = osm(defaultAnswer);
    const out = await eatFor(setup, { ...base, near: 'hotel', where: 'X', atMs: lunch, avoid: new Set(['osm:node/4944605516']), favorite: new Set(['osm:node/77']) }, NOW);
    expect(out.places?.map((p) => p.name)).toEqual(['Tasca sin horario', 'Casa sin OSM id']);
  });

  it('on the road: TomTom draws it, Geoapify searches the corridor around the meal', async () => {
    const { setup, calls, taken } = osm(defaultAnswer);
    const out = await eatFor(setup, { ...base, near: 'route', stage: leg, atMs: NOW }, NOW);
    expect(out.places?.map((p) => p.name)).toEqual(['Venta del Puente', 'Verde Fraga']);
    expect(out.places?.[1].veg).toBe(true);
    // At the end of the road: about the whole trip to get there, a detour of none.
    expect(out.places?.[0].minutes).toBe(0);
    expect(Date.parse(out.places![0].at)).toBeGreaterThan(Date.parse('2026-11-28T08:00:00Z'));
    const route = calls.find((c) => c.url.startsWith(TOMTOM_ROUTE_URL))!;
    expect(params(route).get('routeRepresentation')).toBe('encodedPolyline');
    expect(params(route).get('departAt')).toBe('2026-11-28T06:30:00Z');
    const along = calls.find((c) => c.init?.method === 'POST')!;
    const body = JSON.parse(String(along.init?.body));
    expect(body.categories).toEqual(['catering.restaurant']);
    expect(body.filter).toMatchObject({ type: 'polyline', encoding: 'polyline5', buffer: 2000 });
    expect(typeof body.filter.geometry).toBe('string');
    expect(header(along, 'x-api-key')).toBe('geo-key');
    expect(taken.sort()).toEqual(['geocode', 'geocode', 'places', 'route']);
  });

  it('without a route provider, the road tab has nothing to search', async () => {
    const { setup } = osm(defaultAnswer, { env: { GEOAPIFY_API_KEY: 'g' } });
    expect((await eatFor(setup, { ...base, near: 'route', stage: leg, atMs: NOW }, NOW)).degraded).toBe('no_key');
  });

  it('a spent quota and a provider error degrade, never a broken sheet', async () => {
    const spent = osm(defaultAnswer, { quota: 0 });
    expect((await eatFor(spent.setup, { ...base, near: 'hotel', where: 'X', atMs: lunch }, NOW)).degraded).toBe('quota');
    expect(spent.calls).toHaveLength(0);
    const broken = osm(() => null);
    expect((await eatFor(broken.setup, { ...base, near: 'hotel', where: 'X', atMs: lunch }, NOW)).degraded).toBe('error');
  });
});

describe('leaveFor through TomTom (traffic)', () => {
  it('one call from the arrival hour (arriveAt), the ends located by OpenStreetMap', async () => {
    routeSeconds.value = 8400;
    const { setup, calls, taken } = osm(defaultAnswer);
    const out = await leaveFor(setup, leg, NOW);
    expect(out.leave).toMatchObject({ arrive_at: '2026-11-28T08:30:00.000Z', leave_at: '2026-11-28T06:10:00.000Z', seconds: 8400, traffic: true });
    const routes = calls.filter((c) => c.url.startsWith(TOMTOM_ROUTE_URL));
    expect(routes).toHaveLength(1);
    const p = params(routes[0]);
    expect(p.get('traffic')).toBe('true');
    expect(p.get('travelMode')).toBe('car');
    expect(p.get('arriveAt')).toBe('2026-11-28T08:30:00Z');
    expect(p.get('departAt')).toBeNull();
    expect(p.get('routeRepresentation')).toBe('summaryOnly');
    expect(p.get('key')).toBe('tt-key');
    expect(routes[0].url).toContain('/calculateRoute/41.651900,-0.877300:41.520500,0.349700/json?');
    expect(taken.sort()).toEqual(['geocode', 'geocode', 'route']);
    routeSeconds.value = 8100;
  });

  it("TomTom's answers are never kept for another user (clause 11.4); OpenStreetMap's points are", async () => {
    const cache = memoryCache();
    await leaveFor(osm(defaultAnswer, { cache }).setup, leg, NOW);
    const again = osm(defaultAnswer, { cache });
    await leaveFor(again.setup, leg, NOW + 60_000);
    expect(again.calls.map((c) => new URL(c.url).hostname)).toEqual(['api.tomtom.com']);
  });

  it('TomTom geocodes by itself when there is no search provider', async () => {
    const { setup, calls } = osm((url) => (url.includes('/search/2/geocode/') ? ttGeocodeAnswer(41.4, 2.17) : defaultAnswer(url)), { env: { TOMTOM_API_KEY: 'tt' } });
    const out = await leaveFor(setup, leg, NOW);
    expect(out.leave?.traffic).toBe(true);
    expect(calls[0].url).toContain('https://api.tomtom.com/search/2/geocode/');
    expect(params(calls[0]).get('language')).toBe('es-ES');
  });

  it('only search configured: «Sales a las…» says the written hour, sin tráfico', async () => {
    const { setup, calls } = osm(defaultAnswer, { env: { GEOAPIFY_API_KEY: 'g' } });
    const out = await leaveFor(setup, leg, NOW);
    expect(out).toMatchObject({ degraded: 'no_key', leave: { traffic: false, seconds: 7200 } });
    expect(calls).toHaveLength(0);
  });
});

describe('mealShare: where on the road to look', () => {
  const tz = 'Europe/Madrid';
  it('a lunch during the trip, at its hour; leaving at lunch, early; else halfway', () => {
    // 11h leaving, 4 h of road: lunch (14h) is 3/4 of the way.
    expect(mealShare(Date.parse('2026-11-28T10:00:00Z'), 4 * 3600, tz)).toBeCloseTo(0.75, 2);
    expect(mealShare(Date.parse('2026-11-28T13:30:00Z'), 3 * 3600, tz)).toBe(0.15);
    expect(mealShare(Date.parse('2026-11-28T06:30:00Z'), 2 * 3600, tz)).toBe(0.5);
  });
});
