/**
 * Open-Meteo, from the Worker only (216, ADR-330). The browser never calls
 * it and never sends where it is: the point is the venue's (or a leg's end),
 * rounded to two decimals (about a kilometre), which is also the cache's key
 * with the hour, so every company playing the same square that hour shares
 * one call.
 *
 * Terms (https://open-meteo.com/en/terms, read 2026-12-03): the free API is
 * for non-commercial use only; a subscription gives a key for
 * `customer-api.open-meteo.com`, the same syntax plus `&apikey=`. With
 * `OPEN_METEO_API_KEY` (a Wrangler secret, never in git) the Worker uses the
 * customer endpoint; without it, the free one (development, Phase 0). The
 * data are CC BY 4.0: the line links to Open-Meteo where it is shown.
 */
import type { WeatherHour } from '$lib/weather';
import { cached } from '$lib/server/maps/call';

export const OPEN_METEO_FREE = 'https://api.open-meteo.com/v1/forecast';
export const OPEN_METEO_CUSTOMER = 'https://customer-api.open-meteo.com/v1/forecast';

const HOURLY = 'temperature_2m,precipitation,precipitation_probability,wind_speed_10m,wind_gusts_10m,weather_code';
/** Today, tomorrow and the day after in GMT: tomorrow's night anywhere fits. */
const DAYS = 3;
/** Seconds a forecast is kept: the key changes every hour anyway. */
export const WEATHER_TTL = 60 * 60;

export interface Point {
  lat: number;
  lng: number;
}

/** About a kilometre: the weather does not change in less, and the place is told no finer. */
export const roundPoint = (p: Point): Point => ({ lat: Math.round(p.lat * 100) / 100, lng: Math.round(p.lng * 100) / 100 });

export function forecastUrl(p: Point, key?: string | null): string {
  const q = new URLSearchParams({
    latitude: p.lat.toFixed(2),
    longitude: p.lng.toFixed(2),
    hourly: HOURLY,
    timeformat: 'unixtime',
    timezone: 'GMT',
    forecast_days: String(DAYS),
  });
  if (key) q.set('apikey', key);
  return `${key ? OPEN_METEO_CUSTOMER : OPEN_METEO_FREE}?${q}`;
}

type Raw = {
  hourly?: {
    time?: number[];
    temperature_2m?: (number | null)[];
    precipitation?: (number | null)[];
    precipitation_probability?: (number | null)[];
    wind_speed_10m?: (number | null)[];
    wind_gusts_10m?: (number | null)[];
    weather_code?: (number | null)[];
  };
};

/** Open-Meteo's parallel arrays as hours; `time` in unix seconds (`timeformat=unixtime`). */
export function parseForecast(raw: Raw): WeatherHour[] {
  const h = raw.hourly;
  if (!h?.time) return [];
  const at = (xs: (number | null)[] | undefined, i: number) => (typeof xs?.[i] === 'number' ? xs[i] : null);
  return h.time.map((s, i) => ({
    t: s * 1000,
    temp: at(h.temperature_2m, i),
    rain: at(h.precipitation, i),
    prob: at(h.precipitation_probability, i),
    wind: at(h.wind_speed_10m, i),
    gust: at(h.wind_gusts_10m, i),
    code: at(h.weather_code, i),
  }));
}

/**
 * The hours from now on at a point, through the Workers cache (per point and
 * hour). Null when Open-Meteo fails: the line says nothing rather than
 * something wrong.
 */
export async function forecast(
  o: { fetch: typeof fetch; cache: Cache | null; key?: string | null },
  point: Point,
  nowMs: number,
): Promise<WeatherHour[] | null> {
  const p = roundPoint(point);
  const hourKey = Math.floor(nowMs / 3_600_000);
  const fetchFn = o.fetch;
  try {
    const hours = await cached<WeatherHour[]>(o.cache, ['weather', p.lat, p.lng, hourKey], WEATHER_TTL, async () => {
      const res = await fetchFn(forecastUrl(p, o.key));
      if (!res.ok) throw new Error(`open-meteo ${res.status}: ${(await res.text()).slice(0, 200)}`);
      return parseForecast((await res.json()) as Raw);
    });
    return hours.filter((h) => h.t > nowMs - 3_600_000);
  } catch (err) {
    console.warn('[weather]', err instanceof Error ? err.message : err);
    return null;
  }
}
