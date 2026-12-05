/**
 * «¿A QUÉ HORA SALÍS?» Y «SALIMOS AHORA» (repaso 29-11, ADR-297).
 *
 * Marco, de gira: «Mi viaje sale como "todo el día", pero no es verdad: lo
 * único que no había decidido es a qué hora salimos.» A trip without its
 * hour asks it in one touch (three hours and «Otra»); on the day, «Salimos
 * ahora» says the real departure; and with the person's explicit leave, Hoy
 * notices the phone has gone more than ~2 km from where the trip starts and
 * proposes it («Parece que habéis salido a las 9h05»).
 *
 * Pure: no clock (`nowMs` is a parameter), no network, no words. The
 * position is compared here, on the device, and never kept.
 */

import { instantToWallClock, wallClockToInstant } from './datetime';
import { dayKeyInTz } from './planner';
import { floorFive } from './leave';
import { metres, type Point } from './maps/geo';
import type { TravelStageRow } from './travel-stage';

type Leg = Pick<TravelStageRow, 'position' | 'depart_at' | 'arrive_at'>;

export interface TripLike {
  kind: string;
  all_day: boolean;
  starts_at: string;
  ends_at?: string | null;
  departed_at?: string | null;
  arrive_eta?: string | null;
  destination_city?: string | null;
  stages?: ReadonlyArray<Leg> | null;
}

const ms = (iso: string | null | undefined) => (iso ? Date.parse(iso) : NaN);

/** The trip's first leg, by its place in the list (the RPC's: the one that leaves). */
export function firstLeg<L extends Leg>(stages: ReadonlyArray<L> | null | undefined): L | null {
  if (!stages?.length) return null;
  return [...stages].sort((a, b) => (a.position ?? 0) - (b.position ?? 0))[0] ?? null;
}

/** The trip's day in its clock: the stored one when «todo el día». */
export function tripDay(t: Pick<TripLike, 'all_day' | 'starts_at'>, tz: string): string {
  return t.all_day ? t.starts_at.slice(0, 10) : dayKeyInTz(t.starts_at, tz);
}

/** Over several days: its end falls on a later day than its start. */
export function multiDay(t: Pick<TripLike, 'all_day' | 'starts_at' | 'ends_at'>, tz: string): boolean {
  if (!t.ends_at) return false;
  const end = t.all_day ? t.ends_at.slice(0, 10) : dayKeyInTz(t.ends_at, tz);
  return end > tripDay(t, tz);
}

/**
 * DOES THE TRIP ASK ITS HOUR? A trip not yet gone whose first leg has no
 * hour, or (without legs) one day marked «todo el día». A trip over several
 * days without legs takes its hour from a leg (the RPC refuses it).
 */
export function needsHour(t: TripLike, tz: string): boolean {
  if (t.kind !== 'travel_day' || t.departed_at) return false;
  const leg = firstLeg(t.stages);
  if (leg) return !leg.depart_at;
  return t.all_day && !multiDay(t, tz);
}

/** When it is meant to leave (ms): the first leg's hour, else the trip's own; NaN without one. */
export function plannedMs(t: TripLike): number {
  const leg = firstLeg(t.stages);
  if (leg) return ms(leg.depart_at);
  return t.all_day ? NaN : ms(t.starts_at);
}

/**
 * «SALIMOS AHORA», WHEN. The day of the trip, not yet gone: all day long
 * when it has no hour; from three hours before its hour to two after (a
 * van leaves late more often than early, and that is when the others want
 * to know).
 */
export function nowButtonShown(t: TripLike, tz: string, nowMs: number): boolean {
  if (t.kind !== 'travel_day' || t.departed_at) return false;
  const planned = plannedMs(t);
  if (Number.isFinite(planned)) {
    return nowMs >= planned - 3 * 3_600_000 && nowMs <= planned + 2 * 3_600_000;
  }
  return tripDay(t, tz) === dayKeyInTz(new Date(nowMs).toISOString(), tz);
}

/**
 * THE COMPANY'S USUAL HOUR: the median departure hour of its trips with
 * one (the hour on the trip's clock, to the nearest hour). Null with fewer
 * than three: then nine, the house's guess.
 */
export function usualHour(starts: readonly string[], tz: string): number | null {
  const hours = starts
    .filter((s) => Number.isFinite(Date.parse(s)))
    .map((s) => {
      const wall = instantToWallClock(s, tz);
      const h = Number(wall.slice(11, 13));
      const m = Number(wall.slice(14, 16));
      return Math.round(h + m / 60);
    })
    .filter((h) => h >= 4 && h <= 23)
    .sort((a, b) => a - b);
  if (hours.length < 3) return null;
  const mid = Math.floor(hours.length / 2);
  return hours.length % 2 ? hours[mid]! : Math.round((hours[mid - 1]! + hours[mid]!) / 2);
}

export const DEFAULT_HOUR = 9;
/** Earliest and latest hour proposed: nobody wants a chip at 3h. */
const FIRST_HOUR = 5;
const LAST_HOUR = 22;
/** The margin before the destination's first call: parking, unloading. */
export const ARRIVE_MARGIN_MIN = 15;

/** Margin in minutes for stops & arrival buffer based on road duration. */
export function stopMarginMin(tripSec: number): number {
  if (tripSec >= 4 * 3600) return 45;
  if (tripSec >= 2 * 3600) return 30;
  return ARRIVE_MARGIN_MIN;
}

export interface RecommendedDeparture {
  /** ISO instant of the recommended departure (rounded down to 15 min). */
  at: string;
  /** Road duration in whole minutes. */
  durationMin: number;
  /** Margin included (minutes). */
  marginMin: number;
  /** True when the drive is long enough (>= 2h) that the margin accounts for stops. */
  withStops: boolean;
}

/**
 * ONE HONEST RECOMMENDED DEPARTURE (Marco, 30-11): only when Zerø Tour knows both a
 * real arrival deadline (`arriveByMs`) and a real road duration (`tripSec`).
 * Adds a realistic buffer for stops on longer drives and rounds down to a
 * quarter-hour (`14h30`, never `14h23`). Returns `null` when unknown or past.
 */
export function recommendedDeparture(p: ProposeInput): RecommendedDeparture | null {
  if (!(p.arriveByMs && p.tripSec && p.tripSec > 0)) return null;
  const marginMin = stopMarginMin(p.tripSec);
  const raw = p.arriveByMs - p.tripSec * 1000 - marginMin * 60_000;
  const quarter = 15 * 60_000;
  let at = Math.floor(raw / quarter) * quarter;
  const dawn = hourAt(p.day, FIRST_HOUR, p.tz);
  if (Number.isFinite(dawn) && at < dawn) at = dawn;
  const today = dayKeyInTz(new Date(p.nowMs).toISOString(), p.tz) === p.day;
  if (today && at <= p.nowMs) return null;
  return {
    at: new Date(at).toISOString(),
    durationMin: Math.round(p.tripSec / 60),
    marginMin,
    withStops: p.tripSec >= 2 * 3600,
  };
}

export interface ProposeInput {
  /** The trip's day (YYYY-MM-DD) and clock. */
  day: string;
  tz: string;
  nowMs: number;
  /** The company's usual hour (`usualHour`), or null. */
  usual?: number | null;
  /** The destination's first call (ms): the leg's written arrival, the load-in. */
  arriveByMs?: number | null;
  /** How long the road takes (s): the route's, else the leg's written duration. */
  tripSec?: number | null;
}

const hourAt = (day: string, h: number, tz: string): number => ms(wallClockToInstant(`${day}T${String(h).padStart(2, '0')}:00`, tz));

/**
 * REAL PROPOSED HOURS ONLY (Marco, 30-11): if Zerø Tour does not know both a real
 * arrival deadline (`arriveByMs`) and a real road duration (`tripSec`), it
 * never invents hours — returns `[]`. When it DOES know both, it proposes the
 * last full hour that arrives on time with a margin and the two before it.
 */
export function proposedHours(p: ProposeInput): string[] {
  if (!(p.arriveByMs && p.tripSec && p.tripSec > 0)) return [];
  const latest = p.arriveByMs - p.tripSec * 1000 - ARRIVE_MARGIN_MIN * 60_000;
  const wall = instantToWallClock(new Date(latest).toISOString(), p.tz);
  const base = wall.slice(0, 10) === p.day ? Number(wall.slice(11, 13)) : wall.slice(0, 10) < p.day ? FIRST_HOUR : LAST_HOUR;
  const hours = [...new Set([base - 2, base - 1, base].map((h) => Math.min(LAST_HOUR, Math.max(FIRST_HOUR, h))))].sort((a, b) => a - b);
  let out = hours.map((h) => hourAt(p.day, h, p.tz)).filter((t) => Number.isFinite(t));
  const today = dayKeyInTz(new Date(p.nowMs).toISOString(), p.tz) === p.day;
  if (today) out = out.filter((t) => t > p.nowMs);
  return out.slice(0, 3).map((t) => new Date(t).toISOString());
}

/** Typed hour («9», «9h», «9:10», «9.10», «9,10», «9h10», «910», «0910», «21 15») on the trip's day, as an instant; null when invalid. */
export function typedHour(day: string, typed: string, tz: string): string | null {
  const s = typed.trim();
  const m = /^(\d{1,2})\s*[:.,hH]?\s*(\d{2})?$/.exec(s);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2] ?? '0');
  if (h > 23 || min > 59) return null;
  return wallClockToInstant(`${day}T${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`, tz);
}

// ── Detecting it (with the person's leave) ─────────────────────────────

/** Where the trip may start: the leg's origin, the hotel you leave, the trip's origin city; `radius` in metres. */
export interface Origin {
  point: Point;
  /** How far counts as gone: ~2 km from an address, 10 km from a city's centre. */
  radius: number;
  /** `leg`: the first leg's origin; `city`: the trip's origin city; `stay`: the hotel left that day. */
  kind: 'leg' | 'city' | 'stay';
}

/**
 * IS THERE A START TO WATCH? The leg's origin or the trip's origin city:
 * the hotel alone is not where the trip starts (from the theatre or a
 * lunch two kilometres away the phone would look «gone»).
 */
export const watchable = (origins: readonly Origin[]) => origins.some((o) => o.kind !== 'stay');

/** The phone is at the start: inside the radius of one of them, its error counted in its favour. */
export function nearStart(fix: Fix, origins: readonly Origin[]): boolean {
  const acc = fix.accuracy ?? 0;
  if (!Number.isFinite(fix.lat) || !Number.isFinite(fix.lng) || acc > MAX_ACCURACY) return false;
  return origins.some((o) => metres(fix, o.point) + acc <= o.radius);
}

export const AWAY_METRES = 2000;
export const CITY_AWAY_METRES = 10_000;
/** A fix vaguer than this says nothing (a phone indoors, a cell tower). */
export const MAX_ACCURACY = 1000;
/** On the way out of town: the speed the estimate assumes, km/h. */
const OUT_KMH = 50;

export interface Fix extends Point {
  /** Metres (the browser's `coords.accuracy`). */
  accuracy?: number | null;
}

/**
 * HAVE YOU LEFT? Only a change seen on this phone: it was seen at the start
 * earlier that day (`sawNear`, in memory: `nearStart`), and now it is
 * clearly away from EVERY place the trip may start from (its own error
 * added: a vague fix never triggers). Who lives three kilometres from the
 * warehouse, or is already at the destination, is never told «habéis salido».
 * The hour proposed is now less the time to cover that distance out of
 * town (×1.3 for streets), down to the five minutes; the planned hour when
 * it falls within twenty minutes of it («habéis salido a las 9h»). Never
 * before five in the morning of the day.
 */
export function detectDeparture(
  fix: Fix,
  origins: readonly Origin[],
  nowMs: number,
  opts: { plannedMs?: number | null; day: string; tz: string; sawNear: boolean },
): { atMs: number; metres: number } | null {
  if (!opts.sawNear || !watchable(origins)) return null;
  const acc = fix.accuracy ?? 0;
  if (!Number.isFinite(fix.lat) || !Number.isFinite(fix.lng) || acc > MAX_ACCURACY) return null;
  let nearest = Infinity;
  for (const o of origins) {
    const d = metres(fix, o.point);
    if (d - acc <= o.radius) return null;
    nearest = Math.min(nearest, d);
  }
  const travelMs = ((nearest * 1.3) / ((OUT_KMH * 1000) / 3_600_000));
  let at = floorFive(nowMs - travelMs);
  const planned = opts.plannedMs;
  if (planned && Number.isFinite(planned) && Math.abs(at - planned) <= 20 * 60_000 && planned <= nowMs) at = planned;
  const dawn = hourAt(opts.day, FIRST_HOUR, opts.tz);
  if (Number.isFinite(dawn)) at = Math.max(at, dawn);
  return { atMs: Math.min(at, nowMs), metres: Math.round(nearest) };
}

/** Without an hour, a departure is looked for in the morning: from 6h to 14h. */
const WATCH_FROM_HOUR = 6;
const WATCH_TO_HOUR = 14;

/**
 * IS THE TRIP ONE HOY WATCHES FOR? Its day, not gone, the person said yes
 * to the location, and near its departure: from an hour before its hour to
 * three after; without an hour, in the morning (6h to 14h). Never hours
 * before (a phone at home at 6h25 with the van at 11h has not «left»).
 */
export function watchesDeparture(t: TripLike, tz: string, nowMs: number, consent: Consent): boolean {
  if (consent !== 'yes' || t.kind !== 'travel_day' || t.departed_at) return false;
  const day = tripDay(t, tz);
  if (day !== dayKeyInTz(new Date(nowMs).toISOString(), tz)) return false;
  const planned = plannedMs(t);
  if (Number.isFinite(planned)) return nowMs >= planned - 3_600_000 && nowMs <= planned + 3 * 3_600_000;
  return nowMs >= hourAt(day, WATCH_FROM_HOUR, tz) && nowMs <= hourAt(day, WATCH_TO_HOUR, tz);
}

/**
 * THE FIRST LEG WITH ITS ESTIMATED ARRIVAL (ADR-297): a leg whose hour was
 * set here has no written arrival; the trip's estimate stands in for it
 * (`arrive_estimated`), so the day does not stretch the drive to midnight,
 * «Sales a las…» and «Comer en ruta» find it, and the row says «hacia».
 */
export function legsWithEta<L extends Leg>(t: { arrive_eta?: string | null; stages?: ReadonlyArray<L> | null }): Array<L & { arrive_estimated?: boolean }> {
  const legs = [...(t.stages ?? [])];
  const first = firstLeg(legs);
  if (!first || first.arrive_at || !t.arrive_eta || !first.depart_at || Date.parse(t.arrive_eta) <= Date.parse(first.depart_at)) return legs;
  return legs.map((l) => (l === first ? { ...l, arrive_at: t.arrive_eta!, arrive_estimated: true } : l));
}

/** Where the trip goes, for «¿A qué hora salís hacia Zaragoza?»: its destination, else its last leg's. */
export function tripTo(t: { destination_city?: string | null; stages?: ReadonlyArray<Leg & { to_city?: string | null }> | null }): string | null {
  if (t.destination_city?.trim()) return t.destination_city.trim();
  const legs = [...(t.stages ?? [])].sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  return legs.at(-1)?.to_city?.trim() || null;
}

// ── The one question about the location ────────────────────────────────

/** What the person answered to «¿Miramos dónde estáis?»: once, for everything (departure and «Comer»). */
export type Consent = 'unknown' | 'yes' | 'no';

export const CONSENT_KEY = 'zerotour.location';

export function consentFrom(raw: string | null | undefined): Consent {
  return raw === 'yes' || raw === 'no' ? raw : 'unknown';
}

/**
 * MAY ZERØ TOUR ASK? Only once: an answer, either one, closes it; a browser that
 * refused (`denied`) or has no location closes it too. Without it the
 * button stays («Salimos ahora») and nothing asks again.
 */
export function mayAsk(consent: Consent, opts: { api: boolean; denied: boolean }): boolean {
  return consent === 'unknown' && opts.api && !opts.denied;
}

/** What the browser itself says about location for Zerø Tour; null where it cannot tell (no Permissions API). */
export type Permission = 'granted' | 'denied' | 'prompt' | null;

export function permissionFrom(raw: unknown): Permission {
  return raw === 'granted' || raw === 'denied' || raw === 'prompt' ? raw : null;
}

/**
 * THE ANSWER, WITH THE BROWSER'S (ADR-314). A browser that already lets Zerø Tour
 * know where it is answers the question for it: nothing to ask, it is a yes.
 * An explicit «No» said in Zerø Tour stays a no; a refusal is the browser's.
 */
export function consentWith(consent: Consent, perm: Permission): Consent {
  return consent === 'unknown' && perm === 'granted' ? 'yes' : consent;
}

type PermissionStatusLike = { state: string; onchange: unknown };
type PermissionsLike = { query(d: { name: 'geolocation' }): Promise<PermissionStatusLike> };

/**
 * FOLLOW THE BROWSER'S PERMISSION (ADR-314): reads it once and on every
 * change while Zerø Tour is open (`onchange`). Without the Permissions API, or
 * when it throws (older Safari), nothing is set and Zerø Tour asks as before.
 */
export async function followPermission(perms: PermissionsLike | undefined | null, set: (p: Permission) => void): Promise<void> {
  if (!perms || typeof perms.query !== 'function') return;
  try {
    const status = await perms.query({ name: 'geolocation' });
    const read = () => {
      const p = permissionFrom(status.state);
      if (p) set(p);
    };
    read();
    status.onchange = read;
  } catch {
    /* no answer from the browser: Zerø Tour keeps asking its own question */
  }
}

/** A position sent to the Worker for «Comer»: numbers on the planet, rounded to ~10 m. */
export function sanePoint(p: { lat?: unknown; lng?: unknown } | null | undefined): Point | null {
  const lat = Number(p?.lat);
  const lng = Number(p?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  if (lat === 0 && lng === 0) return null;
  return { lat: Math.round(lat * 10_000) / 10_000, lng: Math.round(lng * 10_000) / 10_000 };
}

// ── The board line, in the reader's language ───────────────────────────

/** What the RPC writes on the bolo's board (in Spanish, like «Llego tarde»): «Salimos a las 9h05 · llegamos hacia las 12h40 (Barcelona → Zaragoza)». */
const BOARD_LINE = /^Salimos a las (\d{1,2}h(?:\d{2})?)(?: · llegamos hacia las (\d{1,2}h(?:\d{2})?))?(?: \((.+)\))?$/;

/**
 * The board line said again in the reader's language (`lateLineText`'s
 * way): the hours and the route as written, the words translated. Any
 * other message comes back as it is.
 */
export function departLineText(body: string, say: (key: string, vars: Record<string, string>) => string): string {
  const m = BOARD_LINE.exec(body.trim());
  if (!m) return body;
  const head = m[2] ? say('departure.board_eta', { time: m[1]!, eta: m[2] }) : say('departure.board', { time: m[1]! });
  return m[3] ? `${head} (${m[3]})` : head;
}
