/**
 * «COMER» (G1, ADR-276): five places to eat near the hotel, near the venue
 * or along the road, with how far (minutes on foot, or minutes of detour),
 * open at the hour you get there, the rating and a vegetarian option, and
 * your own places first (G2, `$lib/company-place`).
 *
 * With Google's key the Worker asks Places (Text Search, along the leg's
 * polyline for the road) and this module filters and ranks what comes back:
 * open at the hour of arrival (not `openNow`: you eat later), vegetarian
 * when asked (Places has no such filter, only the field), never a place you
 * marked «evitar». Without the key the sheet opens the person's map app
 * already searching «restaurantes» there (`eatSearchHref`), or the route
 * for the road (`eatRouteHref`), where the app searches along it.
 *
 * Pure: no clock, no network, no words (the search word is a parameter).
 */

import { mapsHref, type MapsApp } from './ahora';

export type EatNear = 'hotel' | 'venue' | 'route';

/** One period of Google's `regularOpeningHours` (day 0 = Sunday). */
export interface OpeningPoint {
  day: number;
  hour: number;
  minute: number;
}
export interface OpeningPeriod {
  open: OpeningPoint;
  close?: OpeningPoint | null;
}

/** A place as Places Text Search answers it (the fields Hour asks). */
export interface GooglePlace {
  id: string;
  displayName?: { text?: string } | null;
  formattedAddress?: string | null;
  rating?: number | null;
  userRatingCount?: number | null;
  googleMapsUri?: string | null;
  servesVegetarianFood?: boolean | null;
  utcOffsetMinutes?: number | null;
  regularOpeningHours?: { periods?: OpeningPeriod[] | null } | null;
}

/** Google's `routingSummaries[i]`: one leg (from the origin) or two (along a route). */
export interface RoutingSummary {
  legs?: Array<{ duration?: string | null; distanceMeters?: number | null }> | null;
}

/** A place as the sheet draws it. */
export interface EatPlace {
  google_place_id: string;
  name: string;
  address: string | null;
  rating: number | null;
  ratings: number | null;
  maps_uri: string | null;
  /** True: serves vegetarian food. Null: Google does not say. */
  veg: boolean | null;
  /** Open at `at`: true, or null when Google has no hours. */
  open: boolean | null;
  /** Minutes on foot (near) or of detour (route). */
  minutes: number | null;
  /** When you would get there (route: the leg's departure plus the way to it). */
  at: string;
}

const WEEK = 7 * 24 * 60;

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** The minute of the week (from Sunday 00:00) of an instant in a zone. */
function weekMinuteIn(atMs: number, tz: string): number {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(atMs));
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
    return DAYS.indexOf(get('weekday')) * 24 * 60 + Number(get('hour')) * 60 + Number(get('minute'));
  } catch {
    return weekMinuteOffset(atMs, 0);
  }
}

function weekMinuteOffset(atMs: number, offsetMinutes: number): number {
  const local = new Date(atMs + offsetMinutes * 60_000);
  return local.getUTCDay() * 24 * 60 + local.getUTCHours() * 60 + local.getUTCMinutes();
}

/** A point of the week, in minutes from Sunday 00:00. */
const weekMin = (p: OpeningPoint) => p.day * 24 * 60 + p.hour * 60 + p.minute;

/**
 * OPEN AT THAT HOUR, in the place's own clock (`utcOffsetMinutes`). A
 * period without a close is open all the time (Google's 24 h). A period
 * may cross midnight or the week's end (Saturday night into Sunday). Null
 * when Google has no hours.
 */
export function openAt(
  periods: readonly OpeningPeriod[] | null | undefined,
  utcOffsetMinutes: number | null | undefined,
  atMs: number,
  /** The place's zone, when known: right across a change of time, which
      today's `utcOffsetMinutes` is not (a lunch after the last Sunday of March). */
  tz?: string | null,
): boolean | null {
  if (!periods || periods.length === 0) return null;
  const t = tz ? weekMinuteIn(atMs, tz) : weekMinuteOffset(atMs, utcOffsetMinutes ?? 0);
  for (const p of periods) {
    if (!p.close) return true;
    const a = weekMin(p.open);
    let b = weekMin(p.close);
    if (b <= a) b += WEEK;
    if ((t >= a && t < b) || (t + WEEK >= a && t + WEEK < b)) return true;
  }
  return false;
}

const seconds = (raw: string | null | undefined) => {
  const m = typeof raw === 'string' ? /^(\d+(?:\.\d+)?)s$/.exec(raw) : null;
  return m ? Number(m[1]) : null;
};

export interface PickOptions {
  near: EatNear;
  /** Near: when you eat. Route: when the leg leaves (or now, if it has). */
  atMs: number;
  /** Route: the leg's own trip time with Google (seconds), for the detour. */
  routeSec?: number | null;
  veg: boolean;
  /** `place_id`s marked «evitar»: never offered. */
  avoid: ReadonlySet<string>;
  /** `place_id`s you already keep: they go first. */
  favorite?: ReadonlySet<string>;
  limit?: number;
  /** The places' zone (the venue's, the hotel's city): `openAt` across a change of time. */
  tz?: string | null;
}

/**
 * FILTER AND RANK what Places answered. Out: closed at the hour you get
 * there, not vegetarian when asked, «evitar». First your own places, then
 * the shortest walk or detour, a better rating breaking a tie; a place
 * without hours goes after the ones known open.
 */
export function pickEat(places: readonly GooglePlace[], summaries: readonly RoutingSummary[] | null | undefined, o: PickOptions): EatPlace[] {
  const out: EatPlace[] = [];
  places.forEach((p, i) => {
    if (!p.id || o.avoid.has(p.id)) return;
    if (o.veg && p.servesVegetarianFood !== true) return;
    const legs = summaries?.[i]?.legs ?? [];
    const toIt = seconds(legs[0]?.duration);
    const fromIt = seconds(legs[1]?.duration);
    let minutes: number | null = null;
    let at = o.atMs;
    if (o.near === 'route') {
      if (toIt !== null) at = o.atMs + toIt * 1000;
      if (toIt !== null && fromIt !== null && o.routeSec) minutes = Math.max(0, Math.round((toIt + fromIt - o.routeSec) / 60));
    } else if (toIt !== null) minutes = Math.max(1, Math.round(toIt / 60));
    const open = openAt(p.regularOpeningHours?.periods, p.utcOffsetMinutes, at, o.tz);
    if (open === false) return;
    out.push({
      google_place_id: p.id,
      name: p.displayName?.text?.trim() || '',
      address: p.formattedAddress ?? null,
      rating: p.rating ?? null,
      ratings: p.userRatingCount ?? null,
      maps_uri: p.googleMapsUri ?? null,
      veg: p.servesVegetarianFood ?? null,
      open,
      minutes,
      at: new Date(at).toISOString(),
    });
  });
  const fav = o.favorite ?? new Set<string>();
  return out
    .filter((p) => p.name)
    .sort(
      (a, b) =>
        Number(fav.has(b.google_place_id)) - Number(fav.has(a.google_place_id)) ||
        Number(b.open === true) - Number(a.open === true) ||
        (a.minutes ?? 999) - (b.minutes ?? 999) ||
        (b.rating ?? 0) - (a.rating ?? 0),
    )
    .slice(0, o.limit ?? 5);
}

/**
 * WHEN YOU EAT, near the hotel or the venue: now inside a meal's window
 * (13h–16h, 20h–01h: after the show), else the next meal (14h, 21h30), in
 * the place's clock (`tz`). Returns the instant and which meal it is;
 * `tomorrow` is kept for the words («mañana a las 14h») should a window
 * ever end before the next meal of the same day.
 */
export function mealTarget(nowMs: number, tz: string): { meal: 'lunch' | 'dinner'; atMs: number; now: boolean; tomorrow: boolean } {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(nowMs));
  const h = Number(parts.find((p) => p.type === 'hour')?.value ?? 0);
  const m = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
  const t = h * 60 + m;
  const at = (hh: number, mm: number, dayPlus = 0) => nowMs + ((hh * 60 + mm - t) * 60 + dayPlus * 86_400) * 1000;
  // After the show you eat late: dinner runs to 01h (review B6).
  if (t >= 13 * 60 && t < 16 * 60) return { meal: 'lunch', atMs: nowMs, now: true, tomorrow: false };
  if (t >= 20 * 60 || t < 60) return { meal: 'dinner', atMs: nowMs, now: true, tomorrow: false };
  if (t < 13 * 60) return { meal: 'lunch', atMs: at(14, 0), now: false, tomorrow: false };
  return { meal: 'dinner', atMs: at(21, 30), now: false, tomorrow: false };
}

/** Without the key: the map app searching «restaurantes» near the address. */
export function eatSearchHref(word: string, near: readonly (string | null | undefined)[], app: MapsApp): string | null {
  const where = near.filter((p): p is string => Boolean(p && p.trim())).join(', ');
  return where ? mapsHref([`${word} ${where}`], app) : null;
}

/**
 * Without the key, on the road: the route in the map app, where «buscar en
 * la ruta» is the app's own (Google Maps and Apple Maps search along it;
 * Waze takes only the destination).
 */
export function eatRouteHref(from: string | null, to: string | null, app: MapsApp): string | null {
  if (!to) return null;
  const f = from ? encodeURIComponent(from) : null;
  const d = encodeURIComponent(to);
  if (app === 'google') return `https://www.google.com/maps/dir/?api=1${f ? `&origin=${f}` : ''}&destination=${d}&travelmode=driving`;
  if (app === 'waze') return `https://waze.com/ul?q=${d}&navigate=yes`;
  return `https://maps.apple.com/?${f ? `saddr=${f}&` : ''}daddr=${d}&dirflg=d`;
}

/** Google Maps for a place by its id: the link Google's terms ask for. */
export function placeMapsUri(placeId: string, name?: string | null): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(name || 'Google')}&query_place_id=${encodeURIComponent(placeId)}`;
}
