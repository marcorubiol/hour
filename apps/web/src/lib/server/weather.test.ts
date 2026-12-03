import { describe, expect, test, vi } from 'vitest';
import { forecast, forecastUrl, OPEN_METEO_CUSTOMER, OPEN_METEO_FREE, parseForecast, roundPoint } from './weather';

const raw = {
  hourly: {
    time: [1_786_000_000, 1_786_003_600],
    temperature_2m: [21.4, 20.1],
    precipitation: [0, 1.6],
    precipitation_probability: [10, 85],
    wind_speed_10m: [9, 31],
    wind_gusts_10m: [18, 54],
    weather_code: [1, 63],
  },
};

describe('Open-Meteo from the Worker', () => {
  test('the free endpoint without a key; the customer one, with its key, when there is one', () => {
    const p = { lat: 41.98234, lng: 2.82411 };
    const free = new URL(forecastUrl(roundPoint(p)));
    expect(`${free.origin}${free.pathname}`).toBe(OPEN_METEO_FREE);
    expect(free.searchParams.get('latitude')).toBe('41.98');
    expect(free.searchParams.get('longitude')).toBe('2.82');
    expect(free.searchParams.get('timeformat')).toBe('unixtime');
    expect(free.searchParams.get('apikey')).toBeNull();
    const paid = new URL(forecastUrl(p, 'k123'));
    expect(`${paid.origin}${paid.pathname}`).toBe(OPEN_METEO_CUSTOMER);
    expect(paid.searchParams.get('apikey')).toBe('k123');
  });

  test('the parallel arrays become hours, in ms', () => {
    expect(parseForecast(raw)).toEqual([
      { t: 1_786_000_000_000, temp: 21.4, rain: 0, prob: 10, wind: 9, gust: 18, code: 1 },
      { t: 1_786_003_600_000, temp: 20.1, rain: 1.6, prob: 85, wind: 31, gust: 54, code: 63 },
    ]);
    expect(parseForecast({})).toEqual([]);
  });

  test('a failing Open-Meteo says nothing (null), never throws', async () => {
    const fetchFn = vi.fn(async () => new Response('busy', { status: 429 })) as unknown as typeof fetch;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await forecast({ fetch: fetchFn, cache: null }, { lat: 1, lng: 2 }, 1_786_000_000_000)).toBeNull();
    warn.mockRestore();
  });

  test('only the hours from the last one on', async () => {
    const fetchFn = vi.fn(async () => Response.json(raw)) as unknown as typeof fetch;
    const hours = await forecast({ fetch: fetchFn, cache: null }, { lat: 1, lng: 2 }, 1_786_003_600_000 + 1_800_000);
    expect(hours?.map((h) => h.t)).toEqual([1_786_003_600_000]);
  });
});
