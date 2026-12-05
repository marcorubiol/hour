import { afterEach, describe, expect, test, vi } from 'vitest';
import { FAIL_PAUSE, forecast, forecastUrl, MET_FLOOR_NORDIC, MET_FLOOR_WORLD, MET_FORECAST, metAgent, nextAsk, parseForecast, roundPoint, skyOf } from './weather';

const H = 3_600_000;
const T0 = Date.UTC(2026, 7, 14, 12);
const iso = (ms: number) => new Date(ms).toISOString().replace('.000', '');

/** Three hourly steps of `complete`, as MET Norway answers (wind in m/s). */
const raw = (o: { prob?: boolean } = {}) => ({
  properties: {
    timeseries: [
      {
        time: iso(T0),
        data: {
          instant: { details: { air_temperature: 21.4, wind_speed: 2.5, wind_speed_of_gust: 5 } },
          next_1_hours: { summary: { symbol_code: 'rainshowersandthunder_day' }, details: { precipitation_amount: 1.6, ...(o.prob ? { probability_of_precipitation: 85 } : {}) } },
        },
      },
      {
        time: iso(T0 + H),
        data: {
          instant: { details: { air_temperature: 20.1, wind_speed: 10, wind_speed_of_gust: 15 } },
          next_1_hours: { summary: { symbol_code: 'heavysnow' }, details: { precipitation_amount: 0.4 } },
        },
      },
      { time: iso(T0 + 2 * H), data: { instant: { details: { air_temperature: 19 } } } },
      // Then six-hour steps: instants only.
      ...[3, 6].map((k) => ({ time: iso(T0 + k * H), data: { instant: { details: { air_temperature: 18 } } } })),
    ],
  },
});

/** A Workers cache in memory. */
function memCache() {
  const m = new Map<string, string>();
  return {
    m,
    cache: {
      match: async (r: Request) => (m.has(r.url) ? new Response(m.get(r.url)) : undefined),
      put: async (r: Request, res: Response) => void m.set(r.url, await res.text()),
    } as unknown as Cache,
  };
}

afterEach(() => vi.restoreAllMocks());

describe('MET Norway from the Worker (216, ADR-335)', () => {
  test('the complete endpoint, two decimals (their limit is four), and an identifying User-Agent', () => {
    const url = new URL(forecastUrl(roundPoint({ lat: 41.98234, lng: 2.82411 })));
    expect(`${url.origin}${url.pathname}`).toBe(MET_FORECAST);
    expect(url.searchParams.get('lat')).toBe('41.98');
    expect(url.searchParams.get('lon')).toBe('2.82');
    expect(metAgent()).toBe('ZeroTour/1.0 https://app.zerotour.studio');
    expect(metAgent(' weather@zerotour.example ')).toBe('ZeroTour/1.0 https://app.zerotour.studio weather@zerotour.example');
  });

  test('each step: its instant numbers at t, the previous step\'s hour before it; m/s as km/h', () => {
    const hours = parseForecast(raw({ prob: true }));
    expect(hours[0]).toEqual({ t: T0, temp: 21.4, wind: 9, rain: null, prob: null, gust: 18, sky: null });
    expect(hours[1]).toEqual({ t: T0 + H, temp: 20.1, wind: 36, rain: 1.6, prob: 85, gust: 54, sky: 'storm' });
    expect(hours[2]).toMatchObject({ t: T0 + 2 * H, temp: 19, rain: 0.4, prob: null, sky: 'snow' });
    expect(hours[3]).toMatchObject({ t: T0 + 3 * H, temp: 18, rain: null, sky: null });
    expect(parseForecast({})).toEqual([]);
  });

  test('what a zone does not give stays null: no probability outside the Nordic area', () => {
    expect(parseForecast(raw())[1]!.prob).toBeNull();
  });

  test('the symbols: thunder is a storm, snow is snow, sleet and rain say nothing by themselves', () => {
    expect(skyOf('heavyrainandthunder')).toBe('storm');
    expect(skyOf('lightssnowshowersandthunder_night')).toBe('storm');
    expect(skyOf('snowshowers_polartwilight')).toBe('snow');
    expect(skyOf('sleet')).toBeNull();
    expect(skyOf('rain')).toBeNull();
    expect(skyOf(undefined)).toBeNull();
  });

  test('never before Expires, nor before their floor: 30 min in the Nordic area, 3 h elsewhere', () => {
    const now = T0;
    expect(nextAsk(new Date(now + 5 * H).toUTCString(), now, false)).toBe(now + 5 * H);
    expect(nextAsk(new Date(now + 10 * 60_000).toUTCString(), now, false)).toBe(now + MET_FLOOR_WORLD);
    expect(nextAsk(new Date(now + 10 * 60_000).toUTCString(), now, true)).toBe(now + MET_FLOOR_NORDIC);
    expect(nextAsk(null, now, true)).toBe(now + MET_FLOOR_NORDIC);
  });

  test('a kept answer is served until its time; then asked again with If-Modified-Since, and a 304 keeps it', async () => {
    const { cache } = memCache();
    const calls: RequestInit[] = [];
    let answer = () =>
      Response.json(raw(), { headers: { expires: new Date(T0 + 4 * H).toUTCString(), 'last-modified': 'Fri, 14 Aug 2026 11:00:00 GMT' } });
    const fetchFn = vi.fn(async (_u: string, init: RequestInit) => (calls.push(init), answer())) as unknown as typeof fetch;
    const first = await forecast({ fetch: fetchFn, cache }, { lat: 41.98, lng: 2.82 }, T0);
    expect(first).toHaveLength(5);
    expect(new Headers(calls[0]!.headers).get('user-agent')).toMatch(/^ZeroTour\/1\.0 https:\/\/app\.zerotour\.studio/);
    expect(calls[0]!.signal).toBeInstanceOf(AbortSignal);
    await forecast({ fetch: fetchFn, cache }, { lat: 41.98, lng: 2.82 }, T0 + 3 * H);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    answer = () => new Response(null, { status: 304, headers: { expires: new Date(T0 + 8 * H).toUTCString() } });
    const again = await forecast({ fetch: fetchFn, cache }, { lat: 41.98, lng: 2.82 }, T0 + 4 * H + 1);
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(new Headers(calls[1]!.headers).get('if-modified-since')).toBe('Fri, 14 Aug 2026 11:00:00 GMT');
    expect(again?.map((h) => h.t)).toEqual([T0 + 6 * H]);
  });

  test('a 429 says nothing (null), never throws, logs no point, and pauses the point three minutes', async () => {
    const { cache } = memCache();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetchFn = vi.fn(async () => new Response('slow down', { status: 429 })) as unknown as typeof fetch;
    expect(await forecast({ fetch: fetchFn, cache }, { lat: 41.98, lng: 2.82 }, T0)).toBeNull();
    expect(warn.mock.calls.flat().join(' ')).toBe('[weather] met.no 429');
    expect(await forecast({ fetch: fetchFn, cache }, { lat: 41.98, lng: 2.82 }, T0 + FAIL_PAUSE - 1)).toBeNull();
    expect(fetchFn).toHaveBeenCalledTimes(1);
    await forecast({ fetch: fetchFn, cache }, { lat: 41.98, lng: 2.82 }, T0 + FAIL_PAUSE);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  test('a timeout or a network error that names the URL: the log says neither the URL nor the point', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetchFn = vi.fn(async (u: string) => {
      throw new TypeError(`fetch failed: ${u}`);
    }) as unknown as typeof fetch;
    expect(await forecast({ fetch: fetchFn, cache: null }, { lat: 41.98, lng: 2.82 }, T0)).toBeNull();
    expect(warn.mock.calls.flat().join(' ')).toBe('[weather] met.no TypeError');
  });

  test('a failure after a good answer serves what was kept', async () => {
    const { cache } = memCache();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    let ok = true;
    const fetchFn = vi.fn(async () => (ok ? Response.json(raw()) : new Response('', { status: 503 }))) as unknown as typeof fetch;
    await forecast({ fetch: fetchFn, cache }, { lat: 41.98, lng: 2.82 }, T0);
    ok = false;
    expect(await forecast({ fetch: fetchFn, cache }, { lat: 41.98, lng: 2.82 }, T0 + 3 * H + 1)).toHaveLength(2);
  });
});
