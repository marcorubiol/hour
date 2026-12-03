/**
 * EL TIEMPO CUANDO CAMBIA ALGO (216, ADR-332). One line in Hoy's piece, and
 * only when the weather acts on something of the day: the load-in or the
 * show of a performance «al aire libre» (`$lib/outdoor`), or a road leg.
 * «Lluvia a las 14h en la carga · Viento fuerte a las 21h en la función».
 * When nothing crosses a threshold, nothing is said.
 *
 * Pure and clock-free: the Worker asks Open-Meteo (`$lib/server/weather`),
 * the piece hands the hours here. The thresholds live in ONE place,
 * `WEATHER_LIMITS`; the order of what weighs more, in `WEATHER_ORDER`.
 */
import { dayMoments, type PerformanceEvent } from './month-events';
import { isRoad, urbanTaxi } from './leave';
import { sunDay } from './sun';
import { QUIET_FROM } from './hoy';
import { NIGHT_ENDS_HOUR } from './stay';
import { t, type Locale, type Voice } from './i18n';
import type { AgendaPoint } from './day-agenda';

/** One hour of forecast. `t`: the instant (ms) the hour ENDS; rain and gusts
    are the hour before it (Open-Meteo's `precipitation` and `wind_gusts_10m`). */
export interface WeatherHour {
  t: number;
  /** °C at `t`. */
  temp: number | null;
  /** mm in the hour before `t`. */
  rain: number | null;
  /** % chance of more than 0.1 mm in that hour. */
  prob: number | null;
  /** km/h at `t`. */
  wind: number | null;
  /** Strongest gust in the hour before `t`, km/h. */
  gust: number | null;
  /** WMO weather code. */
  code: number | null;
}

/**
 * THE THRESHOLDS, the one place (216). Above them the weather changes what a
 * company does: covering the load, tying down the set, a coat for the
 * audience, chains or another hour on the road.
 * - Rain: 0.5 mm in an hour (it wets a stage) when the chance is 50 % or
 *   more; heavy from 4 mm.
 * - Wind: gusts of 50 km/h or a steady 35 km/h outdoors (light structures,
 *   backdrops, a mast); on the road only gusts of 70 km/h (a high van).
 * - Heat from 32 °C, cold from 5 °C down (outdoors; the road never says it).
 * - Ice: 1 °C or less with any precipitation (0.1 mm), or freezing rain.
 */
export const WEATHER_LIMITS = {
  rainMm: 0.5,
  rainProb: 50,
  heavyMm: 4,
  gustKmh: 50,
  windKmh: 35,
  roadGustKmh: 70,
  heatC: 32,
  coldC: 5,
  iceC: 1,
  iceMm: 0.1,
} as const;

/** WMO codes: thunderstorm, snow, freezing drizzle or rain. */
const STORM = new Set([95, 96, 99]);
const SNOW = new Set([71, 73, 75, 77, 85, 86]);
const FREEZING = new Set([56, 57, 66, 67]);

export type WeatherWhat = 'storm' | 'snow' | 'ice' | 'wind' | 'rain_heavy' | 'rain' | 'heat' | 'cold';
/** What weighs more first; the sunset after all of them. */
export const WEATHER_ORDER: readonly WeatherWhat[] = ['storm', 'snow', 'ice', 'wind', 'rain_heavy', 'rain', 'heat', 'cold'];

export type SpotKind = 'load' | 'show' | 'road';

/** `GET /api/performances/:id/weather`: null hours when not outdoor, far, or unplaced. */
export type PerformanceWeather = { outdoor: boolean; hours: WeatherHour[] | null; point: { lat: number; lng: number } | null };
/** `GET /api/travel-stages/:id/weather`: each end's hours, null when not known. */
export type StageWeather = { from: WeatherHour[] | null; to: WeatherHour[] | null };

/** What an hour says to a spot of the day, the weightiest; null when nothing acts. */
export function weatherSays(h: WeatherHour, kind: SpotKind): WeatherWhat | null {
  const L = WEATHER_LIMITS;
  const road = kind === 'road';
  const code = h.code ?? -1;
  const rain = h.rain ?? 0;
  if (STORM.has(code)) return 'storm';
  if (SNOW.has(code)) return 'snow';
  if (FREEZING.has(code) || (h.temp !== null && h.temp <= L.iceC && rain >= L.iceMm)) return 'ice';
  const gust = h.gust ?? 0;
  if (road ? gust >= L.roadGustKmh : gust >= L.gustKmh || (h.wind ?? 0) >= L.windKmh) return 'wind';
  const likely = h.prob === null || h.prob >= L.rainProb;
  if (rain >= L.heavyMm && likely) return 'rain_heavy';
  if (road) return null;
  if (rain >= L.rainMm && likely) return 'rain';
  if (h.temp !== null && h.temp >= L.heatC) return 'heat';
  if (h.temp !== null && h.temp <= L.coldC) return 'cold';
  return null;
}

/** A stretch of the day the weather may act on. `ref`: the performance's or the leg's id. */
export interface WeatherSpot {
  kind: SpotKind;
  ref: string;
  /** A leg's end: its departure's weather or its arrival's. */
  end?: 'from' | 'to';
  from: number;
  to: number;
  tz: string | null;
  /** A performance's day (`YYYY-MM-DD`), for its sunset. */
  day?: string;
}

const HOUR = 3_600_000;
/** A load-in runs until the next moment of the running order, this long at most. */
export const LOAD_SPAN = 3 * HOUR;
/** A show without a later moment is taken as this long. */
export const SHOW_SPAN = 2 * HOUR;
/** Of a leg, the weather of each end is read this long from it. */
export const LEG_END_SPAN = 2 * HOUR;

/**
 * The load-in and the show of a performance, from its running order: the
 * load-in until the next moment (`LOAD_SPAN` at most), the show from its
 * hour until its written end or the next moment (`SHOW_SPAN` without one).
 */
export function performanceSpots(p: PerformanceEvent, tz: string | null): WeatherSpot[] {
  const ms = dayMoments(p)
    .map((m) => ({ ...m, ms: Date.parse(m.at), endMs: m.ends ? Date.parse(m.ends) : NaN }))
    .filter((m) => Number.isFinite(m.ms))
    .sort((a, b) => a.ms - b.ms);
  const after = (at: number) => ms.find((m) => m.ms > at)?.ms ?? null;
  const out: WeatherSpot[] = [];
  const load = ms.find((m) => m.key === 'load_in');
  if (load) out.push({ kind: 'load', ref: p.id, from: load.ms, to: Math.min(after(load.ms) ?? load.ms + LOAD_SPAN, load.ms + LOAD_SPAN), tz, day: p.performed_at });
  const startMs = ms.find((m) => m.key === 'start') ?? (p.start_at ? { ms: Date.parse(p.start_at), endMs: NaN } : null);
  if (startMs && Number.isFinite(startMs.ms)) {
    const s = startMs.ms;
    const end = Number.isFinite(startMs.endMs) && startMs.endMs > s ? startMs.endMs : Math.min(after(s) ?? s + SHOW_SPAN, s + 2 * SHOW_SPAN);
    out.push({ kind: 'show', ref: p.id, from: s, to: end, tz, day: p.performed_at });
  }
  return out;
}

export interface WeatherLeg {
  id?: string | null;
  mode: string;
  from_city: string | null;
  to_city: string | null;
  depart_at: string | null;
  arrive_at: string | null;
  depart_tz?: string | null;
  arrive_tz?: string | null;
}

/**
 * A road leg (a car, a taxi between cities): its departure's weather from
 * leaving, its arrival's up to arriving, `LEG_END_SPAN` each. Nothing for a
 * train, a plane or a taxi across town: the weather does not change them.
 */
export function legSpots(leg: WeatherLeg, tz: string | null): WeatherSpot[] {
  if (!leg.id || !isRoad(leg.mode) || urbanTaxi(leg) || !leg.depart_at) return [];
  const d = Date.parse(leg.depart_at);
  if (!Number.isFinite(d)) return [];
  const a = leg.arrive_at ? Date.parse(leg.arrive_at) : NaN;
  const out: WeatherSpot[] = [{ kind: 'road', ref: leg.id, end: 'from', from: d, to: Number.isFinite(a) ? Math.min(a, d + LEG_END_SPAN) : d + LEG_END_SPAN, tz: leg.depart_tz ?? tz }];
  if (Number.isFinite(a) && a > d) out.push({ kind: 'road', ref: leg.id, end: 'to', from: Math.max(d, a - LEG_END_SPAN), to: a, tz: leg.arrive_tz ?? tz });
  return out;
}

/**
 * The spots of a day still ahead: each performance's load-in and show once
 * (whether it is outdoors is the server's to say), each road leg's ends.
 */
export function daySpots(points: readonly AgendaPoint[], nowMs: number): WeatherSpot[] {
  const out: WeatherSpot[] = [];
  const seen = new Set<string>();
  for (const p of points) {
    if (p.ref.of === 'performance') {
      const row = p.ref.row as PerformanceEvent;
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      out.push(...performanceSpots(row, p.tz));
    } else if (p.what.of === 'stage') {
      out.push(...legSpots(p.what.stage, p.tz));
    }
  }
  return out.filter((s) => s.to > nowMs);
}

/** What acts on a spot: the weightiest thing, at the first hour it begins. */
export interface WeatherFind {
  what: WeatherWhat | 'sunset';
  kind: SpotKind;
  /** The hour it begins (ms). */
  at: number;
  tz: string | null;
  /** °C, for heat and cold. */
  temp?: number;
}

/**
 * The weightiest thing an hour of the spot says. An hour's rain and gusts
 * are the hour before its `t`: the hour [t − 1 h, t) is read when it
 * overlaps the spot, and said at its beginning (the rain «a las 14h»).
 * Spots already over are not read (`nowMs`).
 */
export function spotFind(spot: WeatherSpot, hours: readonly WeatherHour[] | null | undefined, nowMs: number): WeatherFind | null {
  if (!hours || spot.to <= nowMs) return null;
  let best: WeatherFind | null = null;
  let rank = Infinity;
  for (const h of hours) {
    const begins = h.t - HOUR;
    if (h.t <= spot.from || begins >= spot.to || h.t <= nowMs) continue;
    const what = weatherSays(h, spot.kind);
    if (!what) continue;
    const r = WEATHER_ORDER.indexOf(what);
    if (r < rank) {
      rank = r;
      best = { what, kind: spot.kind, at: Math.max(begins, Math.floor(spot.from / HOUR) * HOUR), tz: spot.tz, ...(h.temp !== null && (what === 'heat' || what === 'cold') ? { temp: Math.round(h.temp) } : {}) };
    }
  }
  return best;
}

/**
 * THE SUNSET, only when it changes the show (216): an outdoor show that
 * begins in daylight and ends in the dark (the sun sets more than a quarter
 * of an hour after it begins and before it ends) needs its light by the end.
 * A show already in the dark, or over in daylight, has nothing to add: the
 * sun view of the ficha (217) says the rest.
 */
export function sunsetFind(spot: WeatherSpot, point: { lat: number; lng: number } | null, nowMs: number): WeatherFind | null {
  if (spot.kind !== 'show' || !spot.day || !point || spot.to <= nowMs) return null;
  const set = sunDay(spot.day, point.lat, point.lng).set;
  if (set === null || set <= spot.from + HOUR / 4 || set >= spot.to) return null;
  return { what: 'sunset', kind: 'show', at: set, tz: spot.tz };
}

/**
 * Everything the answers say to the spots: the weather of each (an indoor
 * performance says nothing) and the sunset of an outdoor show.
 */
export function weatherFinds(
  spots: readonly WeatherSpot[],
  answers: { perfs: Record<string, PerformanceWeather | null>; legs: Record<string, StageWeather | null> },
  nowMs: number,
): (WeatherFind | null)[] {
  return spots.flatMap((s) => {
    if (s.kind === 'road') {
      const a = answers.legs[s.ref];
      return [spotFind(s, s.end === 'to' ? a?.to : a?.from, nowMs)];
    }
    const a = answers.perfs[s.ref];
    if (!a?.outdoor) return [];
    return [spotFind(s, a.hours, nowMs), sunsetFind(s, a.point, nowMs)];
  });
}

/** At most this many things in the line. */
export const WEATHER_PARTS = 2;

/**
 * What the line says: one thing per kind of weather (the rain once, at its
 * first spot), the weightiest first, `WEATHER_PARTS` at most, said in the
 * order of the day.
 */
export function weatherPick(finds: readonly (WeatherFind | null)[]): WeatherFind[] {
  const weight = (f: WeatherFind) => (f.what === 'sunset' ? WEATHER_ORDER.length : WEATHER_ORDER.indexOf(f.what));
  const seen = new Set<string>();
  return finds
    .filter((f): f is WeatherFind => f !== null)
    .sort((a, b) => weight(a) - weight(b) || a.at - b.at)
    .filter((f) => (seen.has(f.what) ? false : (seen.add(f.what), true)))
    .slice(0, WEATHER_PARTS)
    .sort((a, b) => a.at - b.at);
}

/** Within this long of now, a heavy thing today is the screen's hurry (the one amber). */
export const WEATHER_HURRY_MS = 3 * HOUR;
const HURRIES: ReadonlySet<string> = new Set<WeatherWhat>(['storm', 'snow', 'ice', 'wind', 'rain_heavy', 'rain']);

/** Does the line claim the screen's amber? Only today's, soon, and never heat, cold nor the sunset. */
export function weatherHurries(picks: readonly WeatherFind[], nowMs: number, tomorrow: boolean): boolean {
  return !tomorrow && picks.some((f) => HURRIES.has(f.what) && f.at - nowMs <= WEATHER_HURRY_MS);
}

/**
 * NIGHT SPEAKS OF TOMORROW (H5, tarea 209): from `QUIET_FROM` until the end
 * of the operative night (`NIGHT_ENDS_HOUR`), the line reads the next day;
 * from then on (a 7h load-in), today.
 */
export function weatherSpeaksTomorrow(now: Date, tz: string): boolean {
  const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', hourCycle: 'h23' }).format(now));
  return h >= QUIET_FROM || h < NIGHT_ENDS_HOUR;
}

/**
 * The line, in words: «Lluvia a las 14h en la carga · Viento fuerte a las
 * 21h en la función»; tomorrow, «Mañana: lluvia a las 14h en la carga».
 * `hour` writes an instant in the piece's register («14h», «21h30»).
 */
export function weatherWords(picks: readonly WeatherFind[], o: { locale: Locale; hour: (ms: number, tz: string | null) => string; voice?: Voice; tomorrow?: boolean }): string {
  if (picks.length === 0) return '';
  const { locale, voice } = o;
  const parts = picks.map((f) => {
    const time = o.hour(f.at, f.tz);
    if (f.what === 'sunset') return t('tiempo.sunset_mid', locale, { time }, voice);
    const what = t(`tiempo.what_${f.what}`, locale, f.temp !== undefined ? { deg: f.temp } : undefined);
    return t('tiempo.line', locale, { what, time, where: t(`tiempo.in_${f.kind}`, locale, undefined, voice) });
  });
  // Each thing a sentence of its own, as the piece's lines («Check-out 11h · Tren 11h12»).
  const line = parts.map((x) => x[0]!.toLocaleUpperCase() + x.slice(1)).join(' · ');
  return o.tomorrow ? t('tiempo.tomorrow', locale, { line: line[0]!.toLocaleLowerCase() + line.slice(1) }) : line;
}
