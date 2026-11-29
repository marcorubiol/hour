import { describe, expect, it, vi } from 'vitest';
import { leaveFor, eatFor, mealShare, type StageForMaps } from '../maps-flows';
import { googleRoute, googleSearch, placeDetails, PLACES_SEARCH_URL, ROUTES_URL } from './google';
import { quotaTaker } from './call';
import type { MapsCall, MapsKind, MapsSetup } from './types';
import { alongRouteAnswer, detailsAnswer, geocodeAnswer, nearAnswer, routeAnswer } from './fixtures/google';

/** A leg as the base has it: Poblenou 7h30 → Fraga 9h30 (Madrid), a car. */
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

function memoryCache(): Cache {
  const m = new Map<string, string>();
  return {
    match: async (req: Request) => (m.has(req.url) ? new Response(m.get(req.url)) : undefined),
    put: async (req: Request, res: Response) => void m.set(req.url, await res.text()),
  } as unknown as Cache;
}

/** Google as both providers, answering from `answers` in order (the path with a key). */
function deps(answers: unknown[], opts: { quota?: number; cache?: Cache } = {}) {
  const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
  let left = opts.quota ?? Infinity;
  const taken: MapsKind[] = [];
  const call: MapsCall = {
    cache: opts.cache ?? null,
    take: async (k) => {
      taken.push(k);
      return left-- > 0;
    },
    fetch: (async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      const body = answers.shift();
      return new Response(JSON.stringify(body ?? {}), { status: body ? 200 : 500 });
    }) as typeof fetch,
  };
  const search = googleSearch('test-key');
  const d: MapsSetup = { search, route: googleRoute('test-key'), locate: search, call };
  return { d, call, calls, taken };
}

const bodyOf = (c: { init: RequestInit | undefined }) => JSON.parse(String(c.init?.body));
const header = (c: { init: RequestInit | undefined }, h: string) => (c.init?.headers as Record<string, string>)[h];

describe('leaveFor (G3, with traffic) through Google', () => {
  it('without the key, the written leg says «sin tráfico»', async () => {
    const out = await leaveFor(null, leg, NOW);
    expect(out.degraded).toBe('no_key');
    expect(out.leave).toMatchObject({ leave_at: '2026-11-28T06:30:00.000Z', seconds: 7200, traffic: false });
  });

  it('searches the departure backwards until two answers agree, keeping the arrival', async () => {
    const { d, calls } = deps([routeAnswer(8100, 7200, false), routeAnswer(8400, 7200, false), routeAnswer(8400, 7200, false)]);
    const out = await leaveFor(d, leg, NOW);
    expect(out.degraded).toBeUndefined();
    expect(out.leave).toMatchObject({ arrive_at: '2026-11-28T08:30:00.000Z', seconds: 8400, traffic: true });
    expect(out.leave!.leave_at).toBe('2026-11-28T06:10:00.000Z');
    expect(calls).toHaveLength(3);
    // First guess: arrival minus the written 2 h; then minus Google's 2 h 15.
    expect(bodyOf(calls[0]).departureTime).toBe('2026-11-28T06:30:00.000Z');
    expect(bodyOf(calls[1]).departureTime).toBe('2026-11-28T06:15:00.000Z');
    expect(calls[0].url).toBe(ROUTES_URL);
    expect(header(calls[0], 'x-goog-api-key')).toBe('test-key');
    expect(header(calls[0], 'x-goog-fieldmask')).toBe('routes.duration,routes.staticDuration,routes.distanceMeters');
    expect(bodyOf(calls[0])).toMatchObject({
      origin: { address: 'Nau de la cia, Poblenou, Barcelona, ES' },
      destination: { address: 'Àrea de servei de Fraga, Fraga, ES' },
      travelMode: 'DRIVE',
      routingPreference: 'TRAFFIC_AWARE',
    });
  });

  it('a second ask in the same window comes from the cache', async () => {
    const cache = memoryCache();
    const first = deps([routeAnswer(7500, 7200, false), routeAnswer(7500, 7200, false)], { cache });
    await leaveFor(first.d, leg, NOW);
    const again = deps([], { cache });
    const out = await leaveFor(again.d, leg, NOW + 60_000);
    expect(again.calls).toHaveLength(0);
    expect(out.leave).toMatchObject({ seconds: 7500, traffic: true });
  });

  it('a refresh with Google\'s last answer is one call when it agrees', async () => {
    const { d, calls } = deps([routeAnswer(8300, 7200, false)]);
    const out = await leaveFor(d, leg, NOW, 8400);
    expect(calls).toHaveLength(1);
    expect(out.leave).toMatchObject({ seconds: 8300, traffic: true });
  });

  it('a spent quota degrades to the written leg, without calling Google', async () => {
    const { d, calls } = deps([routeAnswer(8000)], { quota: 0 });
    const out = await leaveFor(d, leg, NOW);
    expect(out.degraded).toBe('quota');
    expect(out.leave?.traffic).toBe(false);
    expect(calls).toHaveLength(0);
  });

  it('a Google error degrades too', async () => {
    const { d } = deps([]);
    const out = await leaveFor(d, leg, NOW);
    expect(out.degraded).toBe('error');
    expect(out.leave?.traffic).toBe(false);
  });

  it('late already: asks leaving now, and the hour to leave is past', async () => {
    const { d, calls } = deps([routeAnswer(7800, 7200, false)]);
    const late = Date.parse('2026-11-28T06:40:00Z');
    const out = await leaveFor(d, leg, late);
    expect(calls).toHaveLength(1);
    expect(bodyOf(calls[0]).departureTime).toBe('2026-11-28T06:41:00.000Z');
    expect(Date.parse(out.leave!.leave_at)).toBeLessThan(late);
  });
});

describe('eatFor (G1) through Google', () => {
  const base = { veg: false, lang: 'es', avoid: new Set<string>(), favorite: new Set<string>() };

  it('without the key there is nothing to search', async () => {
    expect(await eatFor(null, { ...base, near: 'route', stage: leg, atMs: NOW }, NOW)).toEqual({ places: null, degraded: 'no_key' });
  });

  it('along the leg: open when you pass, detour in minutes, closed ones out', async () => {
    const { d, calls } = deps([routeAnswer(8100), alongRouteAnswer]);
    const out = await eatFor(d, { ...base, near: 'route', stage: leg, atMs: NOW }, NOW);
    expect(out.places?.map((p) => p.name)).toEqual(['Casa Pepe', 'Verde']);
    expect(out.places?.[0]).toMatchObject({ minutes: 25, open: true, veg: true, maps_uri: 'https://maps.google.com/?cid=111' });
    expect(out.places?.[1]).toMatchObject({ minutes: 28, open: null });
    // The search goes on the leg's polyline, with the routing summaries asked.
    expect(calls[1].url).toBe(PLACES_SEARCH_URL);
    expect(bodyOf(calls[1]).searchAlongRouteParameters).toEqual({ polyline: { encodedPolyline: 'ipkcFfichVnP@j@BLoFVwM{E?' } });
    expect(header(calls[1], 'x-goog-fieldmask')).toContain('routingSummaries');
    expect(header(calls[1], 'x-goog-fieldmask')).toContain('places.servesVegetarianFood');
    expect(header(calls[0], 'x-goog-fieldmask')).toContain('routes.polyline.encodedPolyline');
  });

  it('vegetarian and «evitar» are filtered in the Worker; favourites go first', async () => {
    const { d } = deps([routeAnswer(8100), alongRouteAnswer]);
    const out = await eatFor(d, { ...base, near: 'route', stage: leg, atMs: NOW, veg: true, avoid: new Set(['google:ChIJ-casa-pepe']), favorite: new Set() }, NOW);
    expect(out.places?.map((p) => p.name)).toEqual(['Verde']);
    const fav = deps([routeAnswer(8100), alongRouteAnswer]);
    const out2 = await eatFor(fav.d, { ...base, near: 'route', stage: leg, atMs: NOW, favorite: new Set(['google:ChIJ-veg-sin-horario']) }, NOW);
    expect(out2.places?.[0].name).toBe('Verde');
  });

  it('near the hotel: geocodes the address, then the nearest open, minutes on foot', async () => {
    const { d, calls } = deps([geocodeAnswer, nearAnswer]);
    const lunch = Date.parse('2026-11-28T13:00:00Z');
    const out = await eatFor(d, { ...base, near: 'hotel', where: 'Calle Espoz y Mina 33, Zaragoza', atMs: lunch }, NOW);
    expect(out.places?.map((p) => [p.name, p.minutes])).toEqual([
      ['La Bodeguilla', 4],
      ['Tasca lejos', 15],
    ]);
    expect(header(calls[0], 'x-goog-fieldmask')).toBe('places.location');
    expect(bodyOf(calls[1])).toMatchObject({
      rankPreference: 'DISTANCE',
      locationBias: { circle: { center: { latitude: 41.6519, longitude: -0.8773 } } },
      routingParameters: { travelMode: 'WALK' },
    });
  });

  it('one search per place and slot: the same ask is cached', async () => {
    const cache = memoryCache();
    const lunch = Date.parse('2026-11-28T13:00:00Z');
    const q = { ...base, near: 'venue' as const, where: 'Teatro de las Esquinas, Zaragoza', atMs: lunch };
    const a = deps([geocodeAnswer, nearAnswer], { cache });
    await eatFor(a.d, q, NOW);
    const b = deps([], { cache });
    const out = await eatFor(b.d, { ...q, veg: true }, NOW);
    expect(b.calls).toHaveLength(0);
    expect(out.places?.map((p) => p.name)).toEqual(['La Bodeguilla']);
  });

  it('a spent quota says so', async () => {
    const { d } = deps([geocodeAnswer], { quota: 0 });
    expect((await eatFor(d, { ...base, near: 'hotel', where: 'X', atMs: NOW }, NOW)).degraded).toBe('quota');
  });
});

describe('quotaTaker (review 6: the service role, never the member)', () => {
  const env = { PUBLIC_SUPABASE_URL: 'https://x.supabase.co', PUBLIC_SUPABASE_ANON_KEY: 'anon' };

  it('asks maps_take with the service key, for the session\'s user', async () => {
    const seen: Array<{ url: string; init?: RequestInit }> = [];
    const f = (async (url: string, init?: RequestInit) => {
      seen.push({ url, init });
      return new Response('true');
    }) as typeof fetch;
    const take = quotaTaker({ ...env, SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_x' }, 'user-1', 'ws-1', f);
    expect(await take('route')).toBe(true);
    expect(seen[0].url).toBe('https://x.supabase.co/rest/v1/rpc/maps_take');
    expect((seen[0].init?.headers as Record<string, string>).apikey).toBe('sb_secret_x');
    expect(JSON.parse(String(seen[0].init?.body))).toEqual({ p_workspace_id: 'ws-1', p_kind: 'route', p_user_id: 'user-1' });
  });

  it('no ticket without the service key, the user, or on a refusal', async () => {
    const ok = (async () => new Response('true')) as typeof fetch;
    expect(await quotaTaker(env, 'u', 'w', ok)('route')).toBe(false);
    expect(await quotaTaker({ ...env, SUPABASE_SERVICE_ROLE_KEY: 'k' }, null, 'w', ok)('route')).toBe(false);
    const no = (async () => new Response('{}', { status: 403 })) as typeof fetch;
    expect(await quotaTaker({ ...env, SUPABASE_SERVICE_ROLE_KEY: 'k' }, 'u', 'w', no)('route')).toBe(false);
  });
});

describe('placeDetails (G2: the fresh name of a kept place)', () => {
  it('asks only name, address and link', async () => {
    const { call, calls } = deps([detailsAnswer]);
    expect(await placeDetails(call, 'test-key', 'ChIJ-casa-pepe', 'es')).toEqual({ name: 'Casa Pepe', address: 'Av. de Aragón 3, 22520 Fraga, Huesca', maps_uri: 'https://maps.google.com/?cid=111' });
    expect(calls[0].url).toContain('/places/ChIJ-casa-pepe?languageCode=es');
    expect(header(calls[0], 'x-goog-fieldmask')).toBe('displayName,formattedAddress,googleMapsUri');
  });

  it('takes a details ticket', async () => {
    const { call, taken } = deps([detailsAnswer]);
    await placeDetails(call, 'test-key', 'x', 'es');
    expect(taken).toEqual(['details']);
    vi.restoreAllMocks();
  });
});
