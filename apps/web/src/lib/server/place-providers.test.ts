import { describe, expect, test, vi } from 'vitest';
import { lookupPlaces, placeProviders, type PlaceProvider } from './place-providers';

const ctx = (env: Record<string, string>, fetchFn?: typeof fetch) => ({
  platform: { env: { PUBLIC_SUPABASE_URL: 'http://db.test', PUBLIC_SUPABASE_ANON_KEY: 'anon', ...env } },
  userId: 'u1',
  workspaceId: '00000000-0000-4000-8000-000000000001',
  fetch: fetchFn,
});

describe('placeProviders', () => {
  test('Google keeps only the id; OSM keeps its words', () => {
    const p = placeProviders(ctx({}));
    expect(p.get('google')?.storable).toBe(false);
    expect(p.get('osm')?.storable).toBe(true);
    expect(p.get('osm')?.lookup).toBeUndefined();
  });

  test('without the key Google cannot answer: nothing asked, nothing answered', async () => {
    const f = vi.fn();
    const p = placeProviders(ctx({}, f as unknown as typeof fetch));
    expect(p.get('google')?.lookup).toBeUndefined();
    expect(await lookupPlaces(p, ['google:ChIJ1'], 'es')).toEqual({});
    expect(f).not.toHaveBeenCalled();
  });

  test('with the key: a quota ticket, then Place Details, by «provider:ref»', async () => {
    const f = vi.fn(async (url: string) => {
      if (url.includes('/rpc/maps_take')) return new Response('true');
      expect(url).toContain('places/ChIJ1?languageCode=ca');
      return new Response(JSON.stringify({ displayName: { text: 'Casa Pepe' }, formattedAddress: 'Calle 1', googleMapsUri: 'https://maps.google.com/?cid=1' }));
    });
    const p = placeProviders(ctx({ GOOGLE_MAPS_SERVER_KEY: 'k', SUPABASE_SERVICE_ROLE_KEY: 'svc' }, f as unknown as typeof fetch));
    expect(await lookupPlaces(p, ['google:ChIJ1', 'osm:node/1', 'nope'], 'ca')).toEqual({
      'google:ChIJ1': { name: 'Casa Pepe', address: 'Calle 1', maps_uri: 'https://maps.google.com/?cid=1' },
    });
    expect(f).toHaveBeenCalledTimes(2);
  });

  test('a spent quota leaves the place out, quietly', async () => {
    const f = vi.fn(async () => new Response('false'));
    const p = placeProviders(ctx({ GOOGLE_MAPS_SERVER_KEY: 'k', SUPABASE_SERVICE_ROLE_KEY: 'svc' }, f as unknown as typeof fetch));
    expect(await lookupPlaces(p, ['google:ChIJ1'], 'es')).toEqual({});
  });
});

describe('lookupPlaces', () => {
  test('each provider answers its own refs, in one ask', async () => {
    const lookup = vi.fn(async (refs: readonly string[]) => Object.fromEntries(refs.map((r) => [r, { name: r.toUpperCase(), address: null, maps_uri: null }])));
    const other: PlaceProvider = { id: 'cheap', storable: false, lookup };
    const out = await lookupPlaces(new Map([['cheap', other]]), ['cheap:a', 'cheap:b', 'osm:node/1'], 'es');
    expect(Object.keys(out)).toEqual(['cheap:a', 'cheap:b']);
    expect(lookup).toHaveBeenCalledTimes(1);
  });
});
