/**
 * EL TIEMPO CUANDO CAMBIA ALGO (216, ADR-335). One line in Hoy's piece, and
 * only when the weather acts on something of the day: the load-in or the
 * show of a performance «al aire libre» (`$lib/outdoor`), or a road leg.
 * «Lluvia a las 14h en la carga · Viento fuerte a las 21h en la función».
 * When nothing crosses a threshold, nothing is said.
 *
 * Pure and clock-free: the Worker asks MET Norway (`$lib/server/weather`),
 * the piece hands the hours here. The thresholds live in ONE place,
 * `WEATHER_LIMITS`; the order of what weighs more, in `WEATHER_ORDER`.
 */
import { dayMoments, type PerformanceEvent } from './month-events';
import { isRoad, urbanTaxi } from './leave';
import { dayLeft } from './hoy';
import { RANK_NOW } from './signal.svelte';
import { t, type Locale, type Voice } from './i18n';
import type { AgendaPoint, DayAgenda } from './day-agenda';

/**
 * One hour of forecast: two kinds of number under one `t` (review 3).
 * - INSTANT, the value AT `t`: `temp`, `wind`.
 * - INTERVAL, the hour BEFORE `t`, [t − 1 h, t): `rain`, `prob`, `gust`,
 *   `sky`.
 * A number the provider does not give in a zone is null, and what it would
 * say is not said there.
 */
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
  /** What the sky did in the hour before `t`: thunder, snow, or nothing to say. */
  sky: 'storm' | 'snow' | null;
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
 * - Ice: 1 °C or less with any precipitation (0.1 mm).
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

export type WeatherWhat = 'storm' | 'snow' | 'ice' | 'wind' | 'rain_heavy' | 'rain' | 'heat' | 'cold';
/** What weighs more first. */
export const WEATHER_ORDER: readonly WeatherWhat[] = ['storm', 'snow', 'ice', 'wind', 'rain_heavy', 'rain', 'heat', 'cold'];

export type SpotKind = 'load' | 'show' | 'road';

/** `GET /api/performances/:id/weather`: null hours when not outdoor, far, unplaced, or without a forecast. */
export type PerformanceWeather = { outdoor: boolean; hours: WeatherHour[] | null };
/** `GET /api/travel-stages/:id/weather`: each end's hours, null when not known. */
export type StageWeather = { from: WeatherHour[] | null; to: WeatherHour[] | null };

/**
 * What the INTERVAL numbers of an hour say (the hour before its `t`): a
 * storm, snow, ice, gusts, rain. `cold`: the lowest °C around that hour
 * (its two instants), for ice.
 */
export function intervalSays(h: WeatherHour, kind: SpotKind, cold: number | null = h.temp): WeatherWhat | null {
  const L = WEATHER_LIMITS;
  const road = kind === 'road';
  const rain = h.rain ?? 0;
  if (h.sky === 'storm') return 'storm';
  if (h.sky === 'snow') return 'snow';
  if (cold !== null && cold <= L.iceC && rain >= L.iceMm) return 'ice';
  if ((h.gust ?? 0) >= (road ? L.roadGustKmh : L.gustKmh)) return 'wind';
  const likely = h.prob === null || h.prob >= L.rainProb;
  if (rain >= L.heavyMm && likely) return 'rain_heavy';
  if (!road && rain >= L.rainMm && likely) return 'rain';
  return null;
}

/** What the INSTANT numbers say (at `t`): a steady wind, heat, cold; outdoors only, never the road. */
export function instantSays(h: WeatherHour, kind: SpotKind): WeatherWhat | null {
  const L = WEATHER_LIMITS;
  if (kind === 'road') return null;
  if ((h.wind ?? 0) >= L.windKmh) return 'wind';
  if (h.temp !== null && h.temp >= L.heatC) return 'heat';
  if (h.temp !== null && h.temp <= L.coldC) return 'cold';
  return null;
}

/** What an hour says to a spot of the day, the weightiest of both kinds; null when nothing acts. */
export function weatherSays(h: WeatherHour, kind: SpotKind): WeatherWhat | null {
  const a = intervalSays(h, kind);
  const b = instantSays(h, kind);
  if (!a || !b) return a ?? b;
  return WEATHER_ORDER.indexOf(a) <= WEATHER_ORDER.indexOf(b) ? a : b;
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
 * load-in until its written end, else the next moment (`LOAD_SPAN` at
 * most), the show from its
 * hour until its written end or the next moment (`SHOW_SPAN` without one).
 */
export function performanceSpots(p: PerformanceEvent, tz: string | null): WeatherSpot[] {
  const ms = dayMoments(p)
    .map((m) => ({ ...m, ms: Date.parse(m.at), endMs: m.ends ? Date.parse(m.ends) : NaN }))
    .filter((m) => Number.isFinite(m.ms))
    .sort((a, b) => a.ms - b.ms);
  const after = (at: number) => ms.find((m) => m.ms > at)?.ms ?? null;
  const out: WeatherSpot[] = [];
  const loads = ms.filter((m) => m.key === 'load_in');
  for (const load of loads) {
    // Its written end when it has one (review 12); else the next moment, `LOAD_SPAN` at most.
    const to = Number.isFinite(load.endMs) && load.endMs > load.ms ? load.endMs : Math.min(after(load.ms) ?? load.ms + LOAD_SPAN, load.ms + LOAD_SPAN);
    out.push({ kind: 'load', ref: p.id, from: load.ms, to, tz });
  }
  const starts = ms.filter((m) => m.key === 'start');
  const showList = starts.length > 0 ? starts : p.start_at ? [{ ms: Date.parse(p.start_at), endMs: NaN }] : [];
  for (const startMs of showList) {
    if (Number.isFinite(startMs.ms)) {
      const s = startMs.ms;
      const end = Number.isFinite(startMs.endMs) && startMs.endMs > s ? startMs.endMs : Math.min(after(s) ?? s + SHOW_SPAN, s + 2 * SHOW_SPAN);
      out.push({ kind: 'show', ref: p.id, from: s, to: end, tz });
    }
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
 * Might the performance be outdoors (216, review 11)? Only what is known
 * indoor is left out: its own «no», or no word of its own and a show that
 * says no. Unknown (a bolo guest does not read the show; a database without
 * 217) asks: the server has the last word (`isOutdoor`).
 */
export function mayBeOutdoor(p: Pick<PerformanceEvent, 'outdoor' | 'project'>): boolean {
  if (p.outdoor === false) return false;
  if (p.outdoor == null && p.project?.outdoor === false) return false;
  return true;
}

/**
 * The spots of a day still ahead: each performance that may be outdoors,
 * its load-in and its show once; each road leg's ends.
 */
export function daySpots(points: readonly AgendaPoint[], nowMs: number): WeatherSpot[] {
  const out: WeatherSpot[] = [];
  const seen = new Set<string>();
  for (const p of points) {
    if (p.ref.of === 'performance') {
      const row = p.ref.row as PerformanceEvent;
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      if (mayBeOutdoor(row)) out.push(...performanceSpots(row, p.tz));
    } else if (p.what.of === 'stage') {
      out.push(...legSpots(p.what.stage, p.tz));
    }
  }
  return out.filter((s) => s.to > nowMs);
}

/** What acts on a spot: the weightiest thing, at the first hour it begins. */
export interface WeatherFind {
  what: WeatherWhat;
  kind: SpotKind;
  /** The performance's or the leg's id: whose voice says it (review 13). */
  ref: string;
  /** The moment it begins (ms), never before its spot does. */
  at: number;
  tz: string | null;
  /** °C, for heat and cold. */
  temp?: number;
}

/** An instant stands for the half hour on each side of it. */
const HALF = HOUR / 2;

/**
 * The weightiest thing the hours say to a spot (review 3), each kind of
 * number read for what it is:
 * - an INTERVAL hour [t − 1 h, t) is read when it overlaps the spot and has
 *   not gone by, and said at its beginning or the spot's, the later
 *   (`max(begins, spot.from)`: a show at 21h30 under rain from 21h is
 *   «a las 21h30»);
 * - an INSTANT `t` is read when it falls in the spot or half an hour before
 *   it (the nearest reading to a show at 21h30 is the one at 21h), and said
 *   at `t` or the spot's start, the later.
 * Ties of weight: the earliest. Spots already over are not read (`nowMs`).
 */
export function spotFind(spot: WeatherSpot, hours: readonly WeatherHour[] | null | undefined, nowMs: number): WeatherFind | null {
  if (!hours || spot.to <= nowMs) return null;
  let best: WeatherFind | null = null;
  let rank = Infinity;
  const take = (what: WeatherWhat | null, at: number, temp: number | null) => {
    if (!what) return;
    const r = WEATHER_ORDER.indexOf(what);
    if (r > rank || (r === rank && best && best.at <= at)) return;
    rank = r;
    best = { what, kind: spot.kind, ref: spot.ref, at, tz: spot.tz, ...(temp !== null && (what === 'heat' || what === 'cold') ? { temp: Math.round(temp) } : {}) };
  };
  hours.forEach((h, i) => {
    const begins = h.t - HOUR;
    if (h.t > spot.from && begins < spot.to && h.t > nowMs) {
      const prev = hours[i - 1];
      const before = prev && prev.t === begins ? prev.temp : null;
      const cold = h.temp === null ? before : before === null ? h.temp : Math.min(h.temp, before);
      take(intervalSays(h, spot.kind, cold), Math.max(begins, spot.from), null);
    }
    if (h.t >= spot.from - HALF && h.t < spot.to && h.t + HALF > nowMs) {
      const what = instantSays(h, spot.kind);
      take(what, Math.max(h.t, spot.from), h.temp);
    }
  });
  return best;
}

/** Everything the answers say to the spots: the weather of each; an indoor performance says nothing. */
export function weatherFinds(
  spots: readonly WeatherSpot[],
  answers: { perfs: Record<string, PerformanceWeather | null | undefined>; legs: Record<string, StageWeather | null | undefined> },
  nowMs: number,
): (WeatherFind | null)[] {
  return spots.map((s) => {
    if (s.kind === 'road') {
      const a = answers.legs[s.ref];
      return spotFind(s, s.end === 'to' ? a?.to : a?.from, nowMs);
    }
    const a = answers.perfs[s.ref];
    return a?.outdoor ? spotFind(s, a.hours, nowMs) : null;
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
  const weight = (f: WeatherFind) => WEATHER_ORDER.indexOf(f.what);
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

/** Does the line claim the screen's amber? Only today's, soon, and never heat nor cold. */
export function weatherHurries(picks: readonly WeatherFind[], nowMs: number, tomorrow: boolean): boolean {
  return !tomorrow && picks.some((f) => HURRIES.has(f.what) && f.at - nowMs <= WEATHER_HURRY_MS);
}

/** The amber's rank (review 9): behind «Llego tarde» (`RANK_NOW`) and «Salid en…» (+1), before anything overdue (−1). */
export const WEATHER_RANK = RANK_NOW + 2;

/** The line's claim on the screen's amber: a piece that loaded, not in calm, and a line that hurries; null otherwise. */
export function weatherClaim(picks: readonly WeatherFind[], nowMs: number, o: { tomorrow: boolean; loaded: boolean; calm: boolean }): number | null {
  return o.loaded && !o.calm && weatherHurries(picks, nowMs, o.tomorrow) ? WEATHER_RANK : null;
}

/**
 * WHICH DAY THE LINE READS (review 2 and 12): today while anything of today
 * is left (`dayLeft`, the night's idea of a day done: a show at 22h30 holds
 * it at 22h05, a performance without its hour holds it all day); once all
 * of it is done, or with nothing today, the next calendar day (`next`, never
 * the night's: after midnight that is today again). `tomorrow`: the day read
 * is not today.
 */
export function weatherDay<D extends Pick<DayAgenda, 'points'>>(today: D | null, next: D | null, nowMs: number): { day: D | null; tomorrow: boolean } {
  if (today && dayLeft(today.points, nowMs)) return { day: today, tomorrow: false };
  return { day: next, tomorrow: true };
}

/** «a la 1h» (es, ca): one o'clock is singular; every other hour, «a las». */
const oneOClock = (time: string) => /^0?1(?!\d)/.test(time);

/**
 * The line, in words: «Lluvia a las 14h en la carga · Viento fuerte a las
 * 21h en la función»; tomorrow, «Mañana: lluvia a las 14h en la carga».
 * `hour` writes an instant in the piece's register («14h», «21h30»);
 * `voiceOf` the voice of each find's own performance (review 13: a concert
 * and a show the same day each say their word).
 */
export function weatherWords(
  picks: readonly WeatherFind[],
  o: { locale: Locale; hour: (ms: number, tz: string | null) => string; voiceOf?: (ref: string) => Voice | undefined; tomorrow?: boolean },
): string {
  if (picks.length === 0) return '';
  const { locale } = o;
  const parts = picks.map((f) => {
    const time = o.hour(f.at, f.tz);
    const what = t(`tiempo.what_${f.what}`, locale, f.temp !== undefined ? { deg: f.temp } : undefined);
    const where = t(`tiempo.in_${f.kind}`, locale, undefined, f.kind === 'road' ? undefined : o.voiceOf?.(f.ref));
    return t(oneOClock(time) ? 'tiempo.line_one' : 'tiempo.line', locale, { what, time, where });
  });
  // Each thing a sentence of its own, as the piece's lines («Check-out 11h · Tren 11h12»).
  const line = parts.map((x) => x[0]!.toLocaleUpperCase() + x.slice(1)).join(' · ');
  return o.tomorrow ? t('tiempo.tomorrow', locale, { line: line[0]!.toLocaleLowerCase() + line.slice(1) }) : line;
}
