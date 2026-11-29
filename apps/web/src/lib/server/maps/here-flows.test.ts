/**
 * ADR-297: «Cerca de aquí», «En ruta» from where you are, and the road's
 * time for «llegáis hacia las 12h40», with simulated providers.
 */
import { describe, expect, it } from 'vitest';
import { eatFor, tripSecondsFor, whereIs, type StageForMaps } from '../maps-flows';
import type { MapsCall, MapsSetup, PlaceHit, Point, RouteProvider, RouteQuery, SearchProvider } from './types';

const HERE: Point = { lat: 41.6488, lng: -0.8891 };
const NOW = Date.parse('2026-11-29T11:00:00Z');

const hit = (ref: string, point: Point): PlaceHit => ({
  provider: 'osm',
  ref,
  name: ref,
  address: null,
  point,
  rating: null,
  ratings: null,
  veg: null,
  periods: null,
});

function setup(opts: { places?: PlaceHit[]; seconds?: number } = {}) {
  const near: Array<{ point: Point }> = [];
  const routes: RouteQuery[] = [];
  const geocoded: string[] = [];
  const cachePuts: string[] = [];
  const call: MapsCall = {
    fetch: (async () => new Response('{}')) as typeof fetch,
    take: async () => true,
    cache: {
      match: async () => undefined,
      put: async (req: Request) => void cachePuts.push(req.url),
    } as unknown as Cache,
  };
  const search: SearchProvider = {
    id: 'geoapify',
    attribution: [],
    ttl: 86_400,
    geoTtl: 7 * 86_400,
    vegFilter: false,
    strictVeg: false,
    async near(_c, q) {
      near.push({ point: q.point });
      return opts.places ?? [];
    },
    async along() {
      return opts.places ?? [];
    },
    async geocode(_c, q) {
      geocoded.push(q.address);
      return { lat: 41.39, lng: 2.17 };
    },
  };
  const route: RouteProvider = {
    id: 'tomtom',
    traffic: true,
    ttl: 0,
    needsPoints: true,
    async route(_c, q) {
      routes.push(q);
      return { seconds: opts.seconds ?? 3 * 3600, static_seconds: null, meters: null, line: [q.from!, q.to!] };
    },
  };
  const d: MapsSetup = { search, route, locators: [search], call };
  return { d, near, routes, geocoded, cachePuts };
}

const leg: StageForMaps = {
  id: 's1',
  mode: 'car',
  from_city: 'Barcelona',
  from_country: 'ES',
  from_place: 'Pujades 100',
  to_city: 'Zaragoza',
  to_country: 'ES',
  to_place: 'Teatro de las Esquinas',
  depart_at: '2026-11-29T08:00:00Z',
  arrive_at: null,
};
const pick = { veg: false, lang: 'es', avoid: new Set<string>(), favorite: new Set<string>(), atMs: NOW };

describe('«Cerca de aquí»', () => {
  it('searches around the phone, nearest first, and caches nothing by the position', async () => {
    const far = hit('Lejos', { lat: 41.6588, lng: -0.8891 });
    const close = hit('Cerca', { lat: 41.6491, lng: -0.8891 });
    const { d, near, cachePuts, geocoded } = setup({ places: [far, close] });
    const out = await eatFor(d, { ...pick, near: 'here', point: HERE }, NOW);
    expect(near[0]!.point).toEqual(HERE);
    expect(out.places!.map((p) => p.name)).toEqual(['Cerca', 'Lejos']);
    expect(cachePuts).toHaveLength(0);
    expect(geocoded).toHaveLength(0);
  });

  it('without a position it says so instead of searching', async () => {
    const { d, near } = setup();
    const out = await eatFor(d, { ...pick, near: 'here', point: null }, NOW);
    expect(out).toEqual({ places: null, degraded: 'no_route' });
    expect(near).toHaveLength(0);
  });
});

describe('«En ruta» from where you are', () => {
  it('routes from the phone to the leg end, leaving now, and keeps no cache of it', async () => {
    const { d, routes, cachePuts } = setup({ places: [hit('Área', { lat: 41.5, lng: -0.5 })] });
    const out = await eatFor(d, { ...pick, near: 'route', stage: leg, point: HERE }, NOW);
    expect(out.places).toHaveLength(1);
    expect(routes[0]!.from).toEqual(HERE);
    expect(routes[0]!.origin).toBe('41.64880,-0.88910');
    expect(routes[0]!.departMs).toBe(NOW + 60_000);
    // Only the destination's address is kept (a week); neither the road nor the places from the position.
    expect(cachePuts).toHaveLength(1);
  });

  it('without a position: the written road, as before', async () => {
    const { d, routes, geocoded } = setup({ places: [] });
    await eatFor(d, { ...pick, near: 'route', stage: leg }, NOW);
    expect(routes[0]!.origin).toBe('Pujades 100, Barcelona, ES');
    expect(geocoded).toContain('Pujades 100, Barcelona, ES');
  });
});

describe('the road time for the estimate (ADR-297)', () => {
  it('a road leg: the provider time with traffic; a departure gone is asked as now', async () => {
    const { d, routes } = setup({ seconds: 3 * 3600 + 40 * 60 });
    const got = await tripSecondsFor(d, leg, NOW - 3_600_000, NOW);
    expect(got).toEqual({ seconds: 13_200, traffic: true });
    expect(routes[0]!.departMs).toBe(NOW + 60_000);
  });
  it('without a provider or an end: null', async () => {
    expect(await tripSecondsFor(null, leg, NOW, NOW)).toBeNull();
    const { d } = setup();
    expect(await tripSecondsFor(d, { ...leg, to_place: null, to_city: null, to_country: null }, NOW, NOW)).toBeNull();
  });
  it('an address located for the comparison on the device', async () => {
    const { d } = setup();
    expect(await whereIs(d, 'Calle Espoz y Mina 33, Zaragoza')).toEqual({ lat: 41.39, lng: 2.17 });
    expect(await whereIs(null, 'x')).toBeNull();
  });
});
