/**
 * MET Norway's Locationforecast 2.0, from the Worker only (216, ADR-335).
 * The browser never calls it and never sends where it is: the point is the
 * venue's (or a leg's end), rounded to two decimals (about a kilometre),
 * which is also the cache's key, so every company playing the same square
 * shares one forecast.
 *
 * Terms (read 2026-12-03; https://docs.api.met.no/doc/TermsOfService,
 * https://docs.api.met.no/doc/FAQ,
 * https://api.met.no/weatherapi/locationforecast/2.0/documentation):
 * free for any use, commercial too, under CC BY 4.0 (and NLOD 2.0); an
 * identifying User-Agent with the app's site or a contact, else 403; never
 * repeat a request before its `Expires`, and ask again with
 * `If-Modified-Since` (a 304 keeps what we have); identical requests no more
 * often than every 30 min in the Nordic area and every 3 h elsewhere; at most
 * 4 decimals; a 429 means slow down at once; a 203 means the version is
 * deprecated. The line credits MET Norway and links its licence.
 */
import { DEFAULT_APP_ORIGIN } from '../app-origin';
import type { WeatherHour } from '$lib/weather';

export const MET_FORECAST = 'https://api.met.no/weatherapi/locationforecast/2.0/complete';
/** Who asks (their TOS): the app and its site; a contact when the Worker has one (`MET_NORWAY_CONTACT`). */
export const metAgent = (contact?: string | null, origin = DEFAULT_APP_ORIGIN) => `ZeroTour/1.0 ${origin}${contact?.trim() ? ` ${contact.trim()}` : ''}`;

const MIN = 60_000;
const HOUR = 60 * MIN;
/** Their floor between identical requests: the Nordic model updates hourly, the world's every six hours. */
export const MET_FLOOR_NORDIC = 30 * MIN;
export const MET_FLOOR_WORLD = 3 * HOUR;
/** After a failure (a 429, a 5xx, a timeout) nobody asks again for this long. */
export const FAIL_PAUSE = 3 * MIN;
/** How long an answer waits for MET Norway. */
export const MET_TIMEOUT = 4_000;
/** The Workers cache keeps an answer this long, for `If-Modified-Since` and to serve it while a new one fails. */
const KEEP_S = 12 * 60 * 60;

export interface Point {
  lat: number;
  lng: number;
}

/** About a kilometre: the weather does not change in less, and the place is told no finer. */
export const roundPoint = (p: Point): Point => ({ lat: Math.round(p.lat * 100) / 100, lng: Math.round(p.lng * 100) / 100 });

export const forecastUrl = (p: Point) => `${MET_FORECAST}?lat=${p.lat.toFixed(2)}&lon=${p.lng.toFixed(2)}`;

type Num = number | null | undefined;
type Raw = {
  properties?: {
    timeseries?: {
      time: string;
      data?: {
        instant?: { details?: { air_temperature?: Num; wind_speed?: Num; wind_speed_of_gust?: Num } };
        next_1_hours?: { summary?: { symbol_code?: string }; details?: { precipitation_amount?: Num; probability_of_precipitation?: Num } };
      };
    }[];
  };
};

const num = (x: Num) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
/** m/s to km/h, one decimal. */
const kmh = (x: Num) => (num(x) === null ? null : Math.round((x as number) * 36) / 10);

/**
 * What the symbol says (https://github.com/metno/weathericons): a storm when
 * it thunders, snow when it snows. Sleet is neither (its rain and the ice
 * rule speak for it); there is no freezing rain among the symbols.
 */
export function skyOf(symbol: string | null | undefined): WeatherHour['sky'] {
  if (!symbol) return null;
  if (symbol.includes('thunder')) return 'storm';
  if (symbol.includes('snow')) return 'snow';
  return null;
}

/**
 * MET Norway's timeseries as our hours. Each `t` is a step's time: its
 * INSTANT numbers are that step's (`air_temperature`, `wind_speed`); its
 * INTERVAL numbers, the hour before it, are the previous step's
 * `next_1_hours` (precipitation, its probability, the symbol), only where
 * steps are hourly. A gust is an instant there: the hour's is the stronger
 * of its two ends. What a zone does not give (gusts and the probability
 * outside the Nordic area) stays null, and that warning is not said there.
 */
export function parseForecast(raw: Raw): WeatherHour[] {
  const steps = raw.properties?.timeseries ?? [];
  const byTime = new Map(steps.map((s) => [Date.parse(s.time), s.data]));
  const out: WeatherHour[] = [];
  for (const s of steps) {
    const t = Date.parse(s.time);
    if (!Number.isFinite(t)) continue;
    const now = s.data?.instant?.details;
    const before = byTime.get(t - HOUR);
    const hour = before?.next_1_hours;
    const gusts = [kmh(now?.wind_speed_of_gust), hour ? kmh(before?.instant?.details?.wind_speed_of_gust) : null].filter((g): g is number => g !== null);
    out.push({
      t,
      temp: num(now?.air_temperature),
      wind: kmh(now?.wind_speed),
      rain: num(hour?.details?.precipitation_amount),
      prob: num(hour?.details?.probability_of_precipitation),
      gust: gusts.length > 0 ? Math.max(...gusts) : null,
      sky: hour ? skyOf(hour.summary?.symbol_code) : null,
    });
  }
  return out;
}

/** The Nordic model gives the probability hour by hour; the world's does not. */
const nordic = (hours: readonly WeatherHour[]) => hours.some((h) => h.prob !== null);

/** When to ask again: never before `Expires`, nor before their floor. */
export function nextAsk(expires: string | null, nowMs: number, isNordic: boolean): number {
  const e = expires ? Date.parse(expires) : NaN;
  return Math.max(Number.isFinite(e) ? e : 0, nowMs + (isNordic ? MET_FLOOR_NORDIC : MET_FLOOR_WORLD));
}

/** What the Workers cache keeps per point. */
export interface Kept {
  hours: WeatherHour[] | null;
  lastModified: string | null;
  /** Not asked again before this (ms). */
  nextAt: number;
}

const keyOf = (p: Point) => new Request(`https://weather-cache.zerotour.internal/met/${p.lat.toFixed(2)}/${p.lng.toFixed(2)}`);

async function read(cache: Cache | null, req: Request): Promise<Kept | null> {
  if (!cache) return null;
  try {
    const hit = await cache.match(req);
    return hit ? ((await hit.json()) as Kept) : null;
  } catch {
    return null;
  }
}

async function keep(cache: Cache | null, req: Request, k: Kept): Promise<void> {
  if (!cache) return;
  try {
    await cache.put(req, new Response(JSON.stringify(k), { headers: { 'content-type': 'application/json', 'cache-control': `max-age=${KEEP_S}` } }));
  } catch {
    // Not kept: the next open asks again, within their floor only if the cache works.
  }
}

/**
 * The hours from the last one on at a point. Through the Workers cache:
 * within `nextAt` nobody asks; after it, MET Norway is asked with
 * `If-Modified-Since` (a 304 keeps the hours). A failure (429, 5xx, a
 * timeout) pauses the point `FAIL_PAUSE` and serves what was kept, or null:
 * the line says nothing rather than something wrong. The log says the
 * status only, never the point.
 */
export async function forecast(o: { fetch: typeof fetch; cache: Cache | null; contact?: string | null; origin?: string }, point: Point, nowMs: number): Promise<WeatherHour[] | null> {
  const p = roundPoint(point);
  const req = keyOf(p);
  const kept = await read(o.cache, req);
  const from = (hours: WeatherHour[] | null) => hours?.filter((h) => h.t > nowMs - HOUR) ?? null;
  if (kept && nowMs < kept.nextAt) return from(kept.hours);
  // Unbound on purpose: in a Worker, `obj.fetch(...)` throws «Illegal invocation».
  const fetchFn = o.fetch;
  try {
    const res = await fetchFn(forecastUrl(p), {
      headers: { 'user-agent': metAgent(o.contact, o.origin), accept: 'application/json', ...(kept?.lastModified ? { 'if-modified-since': kept.lastModified } : {}) },
      signal: AbortSignal.timeout(MET_TIMEOUT),
    });
    if (res.status === 304 && kept) {
      const next: Kept = { ...kept, nextAt: nextAsk(res.headers.get('expires'), nowMs, nordic(kept.hours ?? [])) };
      await keep(o.cache, req, next);
      return from(next.hours);
    }
    if (!res.ok) throw new Error(`met.no ${res.status}`);
    if (res.status === 203) console.warn('[weather] met.no 203: this version of Locationforecast is deprecated');
    const hours = parseForecast((await res.json()) as Raw);
    await keep(o.cache, req, { hours, lastModified: res.headers.get('last-modified'), nextAt: nextAsk(res.headers.get('expires'), nowMs, nordic(hours)) });
    return from(hours);
  } catch (err) {
    // Our own words only («met.no 429», a timeout): never a message that could repeat the URL, and so the point.
    console.warn('[weather]', err instanceof Error && err.message.startsWith('met.no') ? err.message : `met.no ${err instanceof Error ? err.name : 'failed'}`);
    await keep(o.cache, req, { hours: kept?.hours ?? null, lastModified: kept?.lastModified ?? null, nextAt: nowMs + FAIL_PAUSE });
    return from(kept?.hours ?? null);
  }
}
