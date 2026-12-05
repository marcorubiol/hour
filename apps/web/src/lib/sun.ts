/**
 * THE SUN OVER A SITE (217, ADR-328): where it is at an instant, when it
 * sets, its arc through a performance, and the sentence that decides where
 * the audience sits. Pure; computed on the device, nothing asked of anyone.
 *
 * Position follows NOAA's solar calculator (gml.noaa.gov/grad/solcalc,
 * after Meeus, «Astronomical Algorithms»): a hundredth of a degree. The
 * first pass used SunCalc's shorter series, which this decade drifts up to
 * 0.2°: a minute in Madrid, five far north, where the sun sets slantwise.
 * Sunrise and sunset are found on that position itself (`crossing`).
 * Angles out are compass degrees: azimuth from north, clockwise (90 = east);
 * altitude above the horizon (negative = below).
 */

import { instantToWallClock, wallClockToInstant } from '$lib/datetime';

export interface SunPoint {
  /** Compass degrees from north, clockwise, 0..360. */
  azimuth: number;
  /** Degrees above the horizon. */
  altitude: number;
}

const RAD = Math.PI / 180;
const DAY_MS = 86_400_000;
/**
 * The sun's top touching the horizon, refraction included: the one line
 * between up and down for everything (the sunset, the sentence, the disc,
 * the arc, the marks), so they never disagree near the sunset.
 */
export const SUNSET_ALT = -0.833;

const norm360 = (deg: number) => ((deg % 360) + 360) % 360;

/** The sun's declination (radians) and the equation of time (minutes) at an instant (NOAA's sheet). */
function solar(ms: number): { dec: number; eqTime: number } {
  const T = (ms / DAY_MS + 2_440_587.5 - 2_451_545) / 36_525;
  const L0 = norm360(280.46646 + T * (36000.76983 + T * 0.0003032)) * RAD;
  const M = (357.52911 + T * (35999.05029 - 0.0001537 * T)) * RAD;
  const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
  const C = Math.sin(M) * (1.914602 - T * (0.004817 + 0.000014 * T)) + Math.sin(2 * M) * (0.019993 - 0.000101 * T) + Math.sin(3 * M) * 0.000289;
  const omega = (125.04 - 1934.136 * T) * RAD;
  const lambda = (L0 / RAD + C - 0.00569 - 0.00478 * Math.sin(omega)) * RAD;
  const eps0 = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60;
  const eps = (eps0 + 0.00256 * Math.cos(omega)) * RAD;
  const dec = Math.asin(Math.sin(eps) * Math.sin(lambda));
  const y = Math.tan(eps / 2) ** 2;
  const eqTime =
    (4 / RAD) *
    (y * Math.sin(2 * L0) - 2 * e * Math.sin(M) + 4 * e * y * Math.sin(M) * Math.cos(2 * L0) - 0.5 * y * y * Math.sin(4 * L0) - 1.25 * e * e * Math.sin(2 * M));
  return { dec, eqTime };
}

/** Where the sun is at an instant, seen from a point (refraction left out: the sunset's −0.833° holds it). */
export function sunAt(atMs: number, lat: number, lng: number): SunPoint {
  const phi = RAD * lat;
  const { dec, eqTime } = solar(atMs);
  const minutesUtc = ((atMs / 60_000) % 1440 + 1440) % 1440;
  const H = ((minutesUtc + eqTime + 4 * lng) / 4 - 180) * RAD;
  // Counted from the south, westward: +180 is the compass.
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi));
  const alt = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H));
  return { azimuth: norm360(az / RAD + 180), altitude: alt / RAD };
}

export interface SunDay {
  /** Instants (ms); null when the sun never crosses the horizon that day (polar). */
  rise: number | null;
  set: number | null;
  noon: number;
}

const isUp = (ms: number, lat: number, lng: number) => sunAt(ms, lat, lng).altitude > SUNSET_ALT;

/**
 * The first instant from `fromMs` (forward with `dir` 1, backward with −1,
 * up to 12 h) where the sun crosses `SUNSET_ALT`, to the second; null when
 * it does not. Sampled every 5 min, then halved: SunCalc's closed formula
 * assumes the sun's declination fixed through the day, which far north
 * (Tromsø in May) misses the sunset by twenty minutes.
 *
 * The instant given is the later end of the last halving, never its middle:
 * looking forward it is the first second on the other side (at the sunset
 * the sun is already down, so nothing draws it at 0° «in the audience's
 * eyes»); looking backward, the first second still on this one (at the
 * sunrise it is already up). The day is [rise, set).
 */
function crossing(fromMs: number, dir: 1 | -1, lat: number, lng: number): number | null {
  const was = isUp(fromMs, lat, lng);
  const step = dir * 5 * 60_000;
  for (let i = 1; i <= 144; i++) {
    const at = fromMs + i * step;
    if (isUp(at, lat, lng) === was) continue;
    let [a, b] = [at - step, at];
    while (Math.abs(b - a) > 1_000) {
      const m = (a + b) / 2;
      if (isUp(m, lat, lng) === was) a = m;
      else b = m;
    }
    return Math.ceil(Math.max(a, b));
  }
  return null;
}

/**
 * Sunrise, solar noon and sunset of a calendar day (`YYYY-MM-DD`) at a
 * point. The day is the one whose solar noon falls nearest that date's noon
 * at that longitude, so a show at 23h still reads its own evening: the
 * sunrise is the last crossing before that noon, the sunset the first after.
 * The sun is up at `rise` and already down at `set`. Null when the sun does not cross the horizon within 12 h of noon (the
 * polar day, or the polar night when it is down at noon).
 */
export function sunDay(day: string, lat: number, lng: number): SunDay {
  const [y, m, dd] = day.split('-').map(Number);
  const midnight = Date.UTC(y, m - 1, dd);
  // Solar noon: 12h of the sun's own clock at that longitude, twice to settle.
  let noon = midnight + (720 - 4 * lng) * 60_000;
  for (let i = 0; i < 2; i++) noon = midnight + (720 - 4 * lng - solar(noon).eqTime) * 60_000;
  noon = Math.round(noon);
  if (!isUp(noon, lat, lng)) return { rise: null, set: null, noon };
  return { rise: crossing(noon, -1, lat, lng), set: crossing(noon, 1, lat, lng), noon };
}

export interface ArcSample extends SunPoint {
  at: number;
}

/** The sun every `stepMin` minutes from `fromMs` to `toMs` (both ends in). */
export function sunArc(fromMs: number, toMs: number, lat: number, lng: number, stepMin = 10): ArcSample[] {
  const out: ArcSample[] = [];
  if (!(toMs >= fromMs)) return out;
  const step = Math.max(1, stepMin) * 60_000;
  for (let at = fromMs; at < toMs; at += step) out.push({ at, ...sunAt(at, lat, lng) });
  out.push({ at: toMs, ...sunAt(toMs, lat, lng) });
  return out;
}

/** Smallest angle between two bearings, 0..180. */
export function bearingGap(a: number, b: number): number {
  const d = Math.abs(norm360(a) - norm360(b));
  return d > 180 ? 360 - d : d;
}

/** The eight winds, for «al oeste». */
export const WINDS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as const;
export type Wind = (typeof WINDS)[number];

export function windOf(azimuth: number): Wind {
  return WINDS[Math.round(norm360(azimuth) / 45) % 8];
}

/**
 * When the sun dazzles. Below `LOW_ALT` it shines into the eyes of whoever
 * faces it (a cap no longer shades it); higher, it heats but does not blind.
 * Inside `FACE_GAP` of where someone looks it is in their face; past
 * 180 − `FACE_GAP`, at their back (in the face of whoever looks at them).
 */
export const LOW_ALT = 25;
export const FACE_GAP = 60;

/**
 * Where the sun is for the audience, who look toward `facing`:
 * - `audience`: low and ahead of them, in their eyes;
 * - `stage`: low and behind them, in the eyes of the stage;
 * - `side`: low, to one side;
 * - `high`: up, no glare (heat);
 * - `down`: set (its top under the horizon, as `sunDay` counts it).
 */
export type SunSide = 'audience' | 'stage' | 'side' | 'high' | 'down';

export function sunSide(sun: SunPoint, facing: number | null): SunSide | null {
  // Down when the sunset says so (its top under the horizon, refraction in).
  if (sun.altitude <= SUNSET_ALT) return 'down';
  if (sun.altitude >= LOW_ALT) return 'high';
  if (facing == null) return null;
  const gap = bearingGap(sun.azimuth, facing);
  if (gap <= FACE_GAP) return 'audience';
  if (gap >= 180 - FACE_GAP) return 'stage';
  return 'side';
}

export interface SunRead {
  at: number;
  sun: SunPoint;
  wind: Wind;
  low: boolean;
  /** Null without an audience direction (and the sun up and low). */
  side: SunSide | null;
  /** Until when that side lasts, within `untilMs`; null if it lasts past it. */
  until: number | null;
  /** The side ends because the sun sets (then `until` is the sunset itself). */
  untilSet: boolean;
  /**
   * When the sun is not in anyone's eyes now but will be before `untilMs`:
   * from when, on which side, and until when (null: past `untilMs`). What
   * the sentence adds, «…y desde las 19h, de cara al público».
   */
  next: { side: 'audience' | 'stage'; from: number; until: number | null; untilSet: boolean } | null;
}

const glares = (side: SunSide | null): side is 'audience' | 'stage' => side === 'audience' || side === 'stage';

/**
 * The reading for an instant: where the sun is, how it falls on the
 * audience, and until when, looking ahead minute by minute up to `untilMs`
 * (the end of the performance, or the sunset if later). This is what the
 * sentence says: «A las 21h el sol está bajo al oeste: de cara al público
 * hasta las 21h20».
 */
export function readSun(q: {
  atMs: number;
  lat: number;
  lng: number;
  facing: number | null;
  untilMs: number;
  /** The day's sunset, to say «hasta la puesta». */
  setMs?: number | null;
  /** The day's sunrise: a glare that starts as the sun comes up starts then, not the minute after. */
  riseMs?: number | null;
}): SunRead {
  const sideAt = (at: number) => sunSide(sunAt(at, q.lat, q.lng), q.facing);
  // The end of a side from `from`: the first minute it is another, else null.
  const endOf = (side: SunSide, from: number): { until: number | null; untilSet: boolean } => {
    for (let at = from + 60_000; at <= q.untilMs; at += 60_000) {
      const then = sideAt(at);
      if (then === side) continue;
      // A side the sunset ends, ends at the sunset (the sentence names it). One that slips to
      // another side a minute before it ends at its own minute: the sun did not set on it.
      const atSet = then === 'down' && q.setMs != null && Math.abs(at - q.setMs) <= 120_000;
      return { until: atSet ? q.setMs! : at, untilSet: atSet };
    }
    return { until: null, untilSet: false };
  };
  const sun = sunAt(q.atMs, q.lat, q.lng);
  const side = sunSide(sun, q.facing);
  const { until, untilSet } = side && side !== 'down' ? endOf(side, q.atMs) : { until: null, untilSet: false };
  let next: SunRead['next'] = null;
  if (!glares(side) && q.facing != null) {
    for (let at = q.atMs + 60_000; at <= q.untilMs; at += 60_000) {
      const s = sideAt(at);
      if (!glares(s)) continue;
      // Sampled by the minute, a glare that comes with the sunrise would read «sale a las 6h27. Desde las 6h28».
      const atRise = q.riseMs != null && q.riseMs > q.atMs && Math.abs(at - q.riseMs) <= 120_000;
      next = { side: s, from: atRise ? q.riseMs! : at, ...endOf(s, at) };
      break;
    }
  }
  return { at: q.atMs, sun, wind: windOf(sun.azimuth), low: sun.altitude < LOW_ALT, side, until, untilSet, next };
}

export interface GlareSpan {
  side: 'audience' | 'stage';
  from: number;
  until: number;
  /** It ends because the sun sets (`until` is then the sunset itself). */
  untilSet: boolean;
  /** It starts as the sun comes up (`from` is then the sunrise itself). */
  fromRise: boolean;
  /** It lasts from the first minute asked to the last. */
  whole: boolean;
}

export interface ShowSun {
  /** `night`: no sun at any minute; `high`: sun, never low; `low`: low at some minute (only then can it dazzle). */
  light: 'night' | 'high' | 'low';
  /** Where the low sun stands: the middle of its bearings, and how wide they spread. */
  low: { azimuth: number; spread: number } | null;
  /** When it is in someone's eyes, in order. Empty without `facing`. */
  glare: GlareSpan[];
}

/**
 * The verdict on a span (the performance, from its start to its end, not
 * from the load-in: nobody sits there yet): is there sun, is it ever low,
 * and from when to when it is in the audience's eyes or the stage's.
 * Minute by minute, as `readSun` looks ahead.
 *
 * At the edges it says what happened, not what was sampled: a glare ends
 * «when the sun sets» only if the sun going down is what ends it; one that
 * comes with the sunrise starts at the sunrise (`riseMs`), not at the next
 * minute; and under a minute of it is nobody's (no «desde las 21h26 hasta
 * que se pone, a las 21h26»), as under a minute of sun is a night.
 */
export function showSun(q: {
  fromMs: number;
  toMs: number;
  lat: number;
  lng: number;
  facing: number | null;
  setMs?: number | null;
  riseMs?: number | null;
}): ShowSun {
  const glare: GlareSpan[] = [];
  const toMs = Math.min(q.toMs, q.fromMs + DAY_MS);
  if (!(toMs >= q.fromMs)) return { light: 'night', low: null, glare };
  let open: { side: 'audience' | 'stage'; from: number; fromRise: boolean } | null = null;
  let ups = 0;
  let before: SunSide | null | undefined;
  let [east, north] = [0, 0];
  const lowAz: number[] = [];
  for (let at = q.fromMs; ; at = Math.min(at + 60_000, toMs)) {
    const sun = sunAt(at, q.lat, q.lng);
    if (sun.altitude > SUNSET_ALT) {
      ups++;
      if (sun.altitude < LOW_ALT) {
        east += Math.sin(sun.azimuth * RAD);
        north += Math.cos(sun.azimuth * RAD);
        lowAz.push(sun.azimuth);
      }
    }
    const side = sunSide(sun, q.facing);
    const now = glares(side) ? side : null;
    if (open && open.side !== now) {
      const atSet = side === 'down' && q.setMs != null && Math.abs(at - q.setMs) <= 120_000;
      const until = atSet ? q.setMs! : at;
      if (until - open.from >= 60_000) glare.push({ ...open, until, untilSet: atSet, whole: false });
      open = null;
    }
    if (now && !open) {
      const atRise = before === 'down' && q.riseMs != null && q.riseMs <= at && at - q.riseMs <= 120_000;
      open = { side: now, from: atRise ? q.riseMs! : at, fromRise: atRise };
    }
    before = side;
    if (at >= toMs) break;
  }
  if (open && (toMs - open.from >= 60_000 || open.from === q.fromMs)) {
    glare.push({ ...open, until: toMs, untilSet: false, whole: open.from === q.fromMs });
  }
  // The sun up at one sample of a longer span is under a minute of sun: a night, for anyone sitting there.
  if (ups <= 1 && toMs - q.fromMs >= 60_000) return { light: 'night', low: null, glare: [] };
  if (!lowAz.length) return { light: ups ? 'high' : 'night', low: null, glare };
  const azimuth = norm360(Math.atan2(east, north) / RAD);
  return { light: 'low', low: { azimuth, spread: 2 * Math.max(...lowAz.map((a) => bearingGap(a, azimuth))) }, glare };
}

/**
 * What Zerø Tour proposes when the low sun is in someone's eyes: the nearest way
 * for the audience to look that keeps it at one side all through (square to
 * the middle of its bearings), to 5°. Null when the low sun sweeps too wide
 * for any side to hold it.
 */
export function sideFacing(low: { azimuth: number; spread: number }, facing: number): number | null {
  // The side is what is neither within FACE_GAP ahead nor behind: 90° ± (90 − FACE_GAP), less the rounding.
  if (low.spread / 2 > 90 - FACE_GAP - 3) return null;
  const round = (deg: number) => norm360(Math.round(deg / 5) * 5);
  const [a, b] = [round(low.azimuth + 90), round(low.azimuth - 90)];
  return bearingGap(a, facing) <= bearingGap(b, facing) ? a : b;
}

/** A turn from one bearing to another: degrees, positive clockwise (to the right of whoever looks), −180..180. */
export function turnBetween(from: number, to: number): number {
  return ((norm360(to - from) + 180) % 360) - 180;
}

export interface SideTurn {
  /** Where the audience would look. */
  to: number;
  /** The turn that takes them there: its degrees (to 5, never under 5) and its hand, as whoever sits there turns. */
  deg: number;
  hand: 'left' | 'right';
  /**
   * The new way has another wind than today's, so it can be said by its
   * name («Público mirando al norte»). Eight winds name 45° each: a turn of
   * 30° often stays in the same one, and «mirando al noreste» to an audience
   * already looking north-east proposes nothing. Then only the turn says it.
   */
  named: boolean;
}

/** `sideFacing` as something to say: where to, and the turn from where the audience looks now. */
export function sideTurn(low: { azimuth: number; spread: number }, facing: number): SideTurn | null {
  const to = sideFacing(low, facing);
  if (to == null) return null;
  const turn = turnBetween(facing, to);
  if (!turn) return null;
  return { to, deg: Math.max(5, Math.round(Math.abs(turn) / 5) * 5), hand: turn < 0 ? 'left' : 'right', named: windOf(to) !== windOf(facing) };
}

/**
 * The window the view draws: from the load-in (else the start) to the end
 * (else start + 2 h), stretched to the sunset when the sun sets within an
 * hour after the end (the light still matters at the bows).
 */
export function sunWindow(q: { loadInMs: number | null; startMs: number; endMs: number | null; setMs: number | null }): { from: number; to: number } {
  const from = Math.min(q.loadInMs ?? q.startMs, q.startMs);
  let to = q.endMs != null && q.endMs > q.startMs ? q.endMs : q.startMs + 2 * 3_600_000;
  if (q.setMs != null && q.setMs > to && q.setMs - to <= 3_600_000) to = q.setMs;
  return { from, to };
}

/**
 * What the verdict covers: the performance alone, from its start to its end
 * (else start + 2 h). Without a start time it takes 20h in the venue's
 * clock and says so (`assumed`): the verdict tells which hour it took, and
 * Zerø Tour proposes no turn on an hour nobody gave.
 */
export function showSpan(q: { day: string; tz: string; startMs: number | null; endMs: number | null }): { from: number; to: number; assumed: boolean } {
  const startMs = q.startMs ?? defaultStart(q.day, q.tz);
  return { ...sunWindow({ loadInMs: null, startMs, endMs: q.endMs, setMs: null }), assumed: q.startMs == null };
}

/**
 * The plan's polar projection: the horizon is the circle of radius `r`, the
 * zenith its centre, north up. Returns x, y from the centre (y down, as SVG).
 */
export function polar(p: SunPoint, r: number): { x: number; y: number } {
  const dist = (Math.max(0, Math.min(90, 90 - p.altitude)) / 90) * r;
  return { x: dist * Math.sin(p.azimuth * RAD), y: -dist * Math.cos(p.azimuth * RAD) };
}

/** A bearing from a point on the plan (x right, y down), for dragging the arrow. */
export function bearingFrom(dx: number, dy: number): number {
  return Math.round(norm360(Math.atan2(dx, -dy) / RAD)) % 360;
}

/**
 * Where the sun's start is read when the performance has no start time:
 * 20h on its day in the venue's clock (an evening show), not 20h UTC, which
 * opens at 22h in Barcelona and on the next day in Tokyo.
 */
export function defaultStart(day: string, tz: string): number {
  const iso = wallClockToInstant(`${day}T20:00`, tz);
  return iso ? Date.parse(iso) : Date.parse(`${day}T20:00:00Z`);
}

/**
 * The whole hours of the venue's clock from `fromMs` to `toMs` (both in):
 * the dots on the arc. Aligned to the zone, so Kolkata or Adelaide (half an
 * hour off UTC) get 19h and 20h, not 19h30 and 20h30.
 */
export function wholeHours(fromMs: number, toMs: number, tz: string): number[] {
  const out: number[] = [];
  if (!(toMs >= fromMs)) return out;
  const minute = Number(instantToWallClock(new Date(fromMs).toISOString(), tz).slice(14, 16));
  let first = Math.floor(fromMs / 60_000) * 60_000 + ((60 - minute) % 60) * 60_000;
  if (first < fromMs) first += 3_600_000;
  for (let at = first; at <= toMs; at += 3_600_000) out.push(at);
  return out;
}

export type SunMarkKey = 'load_in' | 'start' | 'load_out' | 'set';

export interface SunMark extends SunPoint {
  key: SunMarkKey;
  at: number;
  /**
   * Drawn on the plan and over the camera: the sun is up then (the sunset,
   * always). A load-out with the sun under the horizon is only in the list:
   * pinned to the horizon it would say the sun is still there.
   */
  drawn: boolean;
}

/** The moments of the performance on the sun's path, and the sunset when it is near the window. */
export function sunMarks(q: {
  lat: number;
  lng: number;
  loadInMs: number | null;
  startMs: number | null;
  loadOutMs: number | null;
  setMs: number | null;
  win: { from: number; to: number };
}): SunMark[] {
  const out: SunMark[] = [];
  const put = (key: SunMarkKey, at: number | null) => {
    if (at == null || !Number.isFinite(at)) return;
    const sun = sunAt(at, q.lat, q.lng);
    out.push({ key, at, ...sun, drawn: key === 'set' || sun.altitude > SUNSET_ALT });
  };
  put('load_in', q.loadInMs);
  put('start', q.startMs);
  put('load_out', q.loadOutMs);
  const near = 3 * 3_600_000;
  if (q.setMs != null && q.setMs >= q.win.from - near && q.setMs <= q.win.to + near) put('set', q.setMs);
  return out;
}
