/**
 * 216, review 6 and 10: «where is it» keeps a «not found» and never a
 * failure, and keeps nothing for a provider whose terms forbid it (TomTom).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { locateFirst, MISS_TTL, weatherEnds, type StageForMaps } from '../maps-flows';
import { QuotaSpent, type Locator, type MapsSetup, type Point } from './types';

const BCN: Point = { lat: 41.39, lng: 2.17 };

/** A setup with one locator and a Workers cache in memory. */
function setup(o: { found?: Record<string, Point>; fail?: 'quota' | 'error'; geoTtl?: number } = {}) {
  const asked: string[] = [];
  const kept = new Map<string, { body: string; age: string | null }>();
  const locator: Locator = {
    id: 'geoapify',
    geoTtl: o.geoTtl ?? 7 * 86_400,
    async geocode(_c, q) {
      asked.push(q.address);
      if (o.fail === 'quota') throw new QuotaSpent();
      if (o.fail === 'error') throw new Error('geoapify 500');
      return o.found?.[q.address] ?? null;
    },
  };
  const d: MapsSetup = {
    search: { id: 'geoapify' } as MapsSetup['search'],
    route: null,
    locators: [locator],
    call: {
      fetch: (async () => new Response('{}')) as typeof fetch,
      take: async () => true,
      cache: {
        match: async (r: Request) => (kept.has(r.url) ? new Response(kept.get(r.url)!.body) : undefined),
        put: async (r: Request, res: Response) => void kept.set(r.url, { body: await res.text(), age: res.headers.get('cache-control') }),
      } as unknown as Cache,
    },
  };
  return { d, asked, kept };
}

afterEach(() => vi.restoreAllMocks());

describe('locateFirst', () => {
  it('the address first, then the city; says which one found it', async () => {
    const { d } = setup({ found: { 'Girona, ES': BCN } });
    expect(await locateFirst(d, ['Plaça del Vi 1, Girona, ES', 'Girona, ES'])).toEqual({ point: BCN, i: 1 });
  });

  it('a place nobody finds is kept half an hour: the next open asks nothing', async () => {
    const { d, asked, kept } = setup();
    expect(await locateFirst(d, ['Nowhere 1', 'Nowhere'])).toBeNull();
    expect(asked).toHaveLength(2);
    expect([...kept.values()].some((k) => k.age === `max-age=${MISS_TTL}`)).toBe(true);
    expect(await locateFirst(d, ['Nowhere 1', 'Nowhere'])).toBeNull();
    expect(asked).toHaveLength(2);
  });

  it('a spent quota or an error is never kept as «not found»: the next open asks again', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (const fail of ['quota', 'error'] as const) {
      const { d, asked, kept } = setup({ fail });
      expect(await locateFirst(d, ['Plaça del Vi 1, Girona', 'Girona'])).toBeNull();
      expect(kept.size).toBe(0);
      await locateFirst(d, ['Plaça del Vi 1, Girona', 'Girona']);
      expect(asked).toHaveLength(2);
    }
  });

  it('a provider whose terms forbid keeping (geoTtl 0, TomTom): nothing kept, a miss included', async () => {
    const { d, asked, kept } = setup({ geoTtl: 0 });
    await locateFirst(d, ['Nowhere']);
    await locateFirst(d, ['Nowhere']);
    expect(kept.size).toBe(0);
    expect(asked).toHaveLength(2);
  });

  it('without a provider or a query: null, nothing asked', async () => {
    expect(await locateFirst(null, ['Girona'])).toBeNull();
    const { d, asked } = setup();
    expect(await locateFirst(d, [null, null])).toBeNull();
    expect(asked).toHaveLength(0);
  });
});

describe('weatherEnds', () => {
  const leg: StageForMaps = {
    id: 's',
    mode: 'car',
    from_city: 'Barcelona',
    from_country: 'ES',
    from_place: null,
    to_city: 'Girona',
    to_country: 'ES',
    to_place: null,
    depart_at: '2026-08-14T07:00:00Z',
    arrive_at: '2026-08-14T08:30:00Z',
  };
  it('the departure and the arrival, as addresses', () => {
    const ends = weatherEnds(leg);
    expect(typeof ends.from).toBe('string');
    expect(typeof ends.to).toBe('string');
  });
  it('without an arrival hour, the arrival is not asked', () => {
    expect(weatherEnds({ ...leg, arrive_at: null }).to).toBeNull();
  });
  it("a venue's point in the directory is taken as it is", () => {
    const ends = weatherEnds({ ...leg, to_venue: { address: 'Plaça del Vi 1', city: 'Girona', directory: { latitude: 41.98, longitude: 2.82 } } as StageForMaps['to_venue'] });
    expect(ends.to).toEqual({ lat: 41.98, lng: 2.82 });
  });
});
