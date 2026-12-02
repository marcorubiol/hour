/**
 * THE SUN OVER A SITE (217, ADR-328): where it is at an instant, when it
 * sets, its arc through a performance, and the sentence that decides where
 * the audience sits. Pure; computed on the device, nothing asked of anyone.
 *
 * Position and rise/set follow SunCalc (Vladimir Agafonkin, BSD-2-Clause,
 * after the formulas of https://aa.quae.nl/en/reken/zonpositie.html): a
 * minute or so against NOAA's tables, far better than a phone's compass.
 * Angles out are compass degrees: azimuth from north, clockwise (90 = east);
 * altitude above the horizon (negative = below).
 */

export interface SunPoint {
  /** Compass degrees from north, clockwise, 0..360. */
  azimuth: number;
  /** Degrees above the horizon. */
  altitude: number;
}

const RAD = Math.PI / 180;
const DAY_MS = 86_400_000;
const J1970 = 2_440_588;
const J2000 = 2_451_545;
const OBLIQUITY = RAD * 23.4397;
const J0 = 0.0009;
/** The sun's top touching the horizon, refraction included. */
const SUNSET_ALT = -0.833;

const toDays = (ms: number) => ms / DAY_MS - 0.5 + J1970 - J2000;
const fromJulian = (j: number) => (j + 0.5 - J1970) * DAY_MS;

function sunCoords(d: number): { dec: number; ra: number; M: number; L: number } {
  const M = RAD * (357.5291 + 0.98560028 * d);
  const C = RAD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
  const L = M + C + RAD * 102.9372 + Math.PI;
  const dec = Math.asin(Math.sin(L) * Math.sin(OBLIQUITY));
  const ra = Math.atan2(Math.sin(L) * Math.cos(OBLIQUITY), Math.cos(L));
  return { dec, ra, M, L };
}

const norm360 = (deg: number) => ((deg % 360) + 360) % 360;

/** Where the sun is at an instant, seen from a point. */
export function sunAt(atMs: number, lat: number, lng: number): SunPoint {
  const lw = RAD * -lng;
  const phi = RAD * lat;
  const d = toDays(atMs);
  const c = sunCoords(d);
  const H = RAD * (280.16 + 360.9856235 * d) - lw - c.ra;
  // SunCalc's azimuth counts from the south, westward: +180 is the compass.
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(c.dec) * Math.cos(phi));
  const alt = Math.asin(Math.sin(phi) * Math.sin(c.dec) + Math.cos(phi) * Math.cos(c.dec) * Math.cos(H));
  return { azimuth: norm360(az / RAD + 180), altitude: alt / RAD };
}

export interface SunDay {
  /** Instants (ms); null when the sun never crosses the horizon that day (polar). */
  rise: number | null;
  set: number | null;
  noon: number;
}

/**
 * Sunrise, solar noon and sunset of a calendar day (`YYYY-MM-DD`) at a
 * point. The day is the one whose solar noon falls nearest that date's noon
 * at that longitude, so a show at 23h still reads its own evening.
 */
export function sunDay(day: string, lat: number, lng: number): SunDay {
  const [y, m, dd] = day.split('-').map(Number);
  const localNoon = Date.UTC(y, m - 1, dd, 12) - (lng / 15) * 3_600_000;
  const lw = RAD * -lng;
  const phi = RAD * lat;
  const d = toDays(localNoon);
  const n = Math.round(d - J0 - lw / (2 * Math.PI));
  const ds = J0 + lw / (2 * Math.PI) + n;
  const M = RAD * (357.5291 + 0.98560028 * ds);
  const { dec, L } = sunCoords(ds);
  const jNoon = J2000 + ds + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * L);
  const cosW = (Math.sin(RAD * SUNSET_ALT) - Math.sin(phi) * Math.sin(dec)) / (Math.cos(phi) * Math.cos(dec));
  if (cosW < -1 || cosW > 1) return { rise: null, set: null, noon: fromJulian(jNoon) };
  const w = Math.acos(cosW);
  const a = J0 + (w + lw) / (2 * Math.PI) + n;
  const jSet = J2000 + a + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * L);
  const jRise = jNoon - (jSet - jNoon);
  return { rise: fromJulian(jRise), set: fromJulian(jSet), noon: fromJulian(jNoon) };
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
  /** The side ends because the sun sets (then `until` is the sunset). */
  untilSet: boolean;
}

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
}): SunRead {
  const sun = sunAt(q.atMs, q.lat, q.lng);
  const side = sunSide(sun, q.facing);
  let until: number | null = null;
  if (side && side !== 'down') {
    for (let at = q.atMs + 60_000; at <= q.untilMs; at += 60_000) {
      if (sunSide(sunAt(at, q.lat, q.lng), q.facing) !== side) {
        until = at;
        break;
      }
    }
  }
  const untilSet = until != null && q.setMs != null && Math.abs(until - q.setMs) <= 120_000;
  return { at: q.atMs, sun, wind: windOf(sun.azimuth), low: sun.altitude < LOW_ALT, side, until, untilSet };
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
