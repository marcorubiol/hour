/**
 * «COMER» (G1, ADR-276): five places to eat near the hotel, near the venue
 * or along the road, with how far (minutes on foot, or minutes of detour),
 * open at the hour you get there, the rating and a vegetarian option, and
 * your own places first (G2, `$lib/company-place`).
 *
 * With a search provider (OpenStreetMap through Geoapify, or Google; ADR-294)
 * the Worker asks it and this module filters and ranks what comes back:
 * open at the hour of arrival (not «open now»: you eat later), vegetarian
 * when asked, never a place you marked «evitar». Without one the sheet opens the person's map app
 * already searching «restaurantes» there (`eatSearchHref`), or the route
 * for the road (`eatRouteHref`), where the app searches along it.
 *
 * Pure: no clock, no network, no words (the search word is a parameter).
 */

import { mapsHref, type MapsApp } from './ahora';
import { metres } from './maps/geo';

/** `here`: around where the phone is now (ADR-297), sent only for that search. */
export type EatNear = 'here' | 'hotel' | 'venue' | 'route';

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

/** A place found by a provider, in Zerø Tour's words (`$lib/server/maps`, ADR-294). */
export interface PlaceHit {
  provider: string;
  /** The place's id at its provider (Geoapify's `place_id`, Google's). */
  ref: string;
  name: string;
  address: string | null;
  /** Where it is (OpenStreetMap: kept; Google: only used in the request). */
  point: { lat: number; lng: number } | null;
  rating: number | null;
  ratings: number | null;
  /** True: serves vegetarian food. Null: unknown. */
  veg: boolean | null;
  /** Its week, in its own clock (day 0 = Sunday); null when unknown. */
  periods: OpeningPeriod[] | null;
  /** Google's offset today, for `openAt` without a zone. */
  utcOffsetMinutes?: number | null;
  /** Minutes on foot (near) or of detour (route), measured or estimated. */
  minutes?: number | null;
  /** Route: seconds from the start of the road to the place. */
  toIt?: number | null;
  /** The provider's own link to the place (Google asks for it to be used). */
  mapsUri?: string | null;
}

/** A place as the sheet draws it. */
export interface EatPlace {
  provider: string;
  ref: string;
  name: string;
  address: string | null;
  /** Only for providers whose terms let it travel (OpenStreetMap): the link to the map app uses it. */
  point: { lat: number; lng: number } | null;
  rating: number | null;
  ratings: number | null;
  maps_uri: string | null;
  /** True: serves vegetarian food. Null: unknown. */
  veg: boolean | null;
  /** Open at `at`: true, or null when the hours are unknown. */
  open: boolean | null;
  /** Minutes on foot (near) or of detour (route). */
  minutes: number | null;
  /** When you would get there (route: the leg's departure plus the way to it). */
  at: string;
}

/** One key per place across providers: «google:ChIJ…», «geoapify:51…». */
export const placeKey = (p: { provider: string; ref: string }) => `${p.provider}:${p.ref}`;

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

export interface PickOptions {
  near: EatNear;
  /** Near: when you eat. Route: when the leg leaves (or now, if it has). */
  atMs: number;
  veg: boolean;
  /** `placeKey`s marked «evitar»: never offered. */
  avoid: ReadonlySet<string>;
  /** `placeKey`s you already keep: they go first. */
  favorite?: ReadonlySet<string>;
  limit?: number;
  /** The places' zone (the venue's, the hotel's city): `openAt` across a change of time. */
  tz?: string | null;
  /** Vegetarian means «says so» (Google, whose field is well filled). */
  strictVeg?: boolean;
  /** Where the phone is (ADR-297): the list goes by the real distance from it. */
  from?: { lat: number; lng: number } | null;
}

/**
 * FILTER AND RANK what a provider found. Out: closed at the hour you get
 * there, not vegetarian when asked (OpenStreetMap's `diet:vegetarian`,
 * Google's `servesVegetarianFood`), «evitar». First your own places, then
 * (vegetarian asked) the ones that say so, the ones known open, the shortest walk or detour, a better rating
 * breaking a tie.
 */
export function pickEat(places: readonly PlaceHit[], o: PickOptions): EatPlace[] {
  const out: EatPlace[] = [];
  const fav = o.favorite ?? new Set<string>();
  for (const p of places) {
    const key = placeKey(p);
    if (!p.ref || !p.name?.trim() || o.avoid.has(key)) continue;
    // Vegetarian asked: out only what says no. OpenStreetMap seldom says
    // (`diet:vegetarian` on 2.6 % of Spain's restaurants): the ones that say
    // yes go first, the unknown after, marked as such by the absent tag.
    if (o.veg && p.veg === false) continue;
    if (o.veg && o.strictVeg && p.veg !== true) continue;
    const at = o.near === 'route' && typeof p.toIt === 'number' ? o.atMs + p.toIt * 1000 : o.atMs;
    const open = openAt(p.periods, p.utcOffsetMinutes, at, o.tz);
    if (open === false) continue;
    out.push({
      provider: p.provider,
      ref: p.ref,
      name: p.name.trim(),
      address: p.address,
      point: p.provider === 'google' ? null : p.point,
      rating: p.rating,
      ratings: p.ratings,
      maps_uri: p.mapsUri ?? null,
      veg: p.veg,
      open,
      minutes: p.minutes ?? null,
      at: new Date(at).toISOString(),
    });
  }
  // From where you are (ADR-297): nearest first, whatever else; a place
  // without a point (Google's) goes after the ones measured.
  // Near where you are: your own first, then (vegetarian asked) what says so,
  // what is known open, then the real distance (a place without a point,
  // Google's, by its minutes on foot). On the road the detour still rules.
  if (o.from && o.near === 'here') {
    const from = o.from;
    const far = (p: EatPlace) => (p.point ? metres(from, p.point) : (p.minutes ?? 999) * 80);
    return out
      .sort(
        (a, b) =>
          Number(fav.has(placeKey(b))) - Number(fav.has(placeKey(a))) ||
          (o.veg ? Number(b.veg === true) - Number(a.veg === true) : 0) ||
          Number(b.open === true) - Number(a.open === true) ||
          far(a) - far(b) ||
          (b.rating ?? 0) - (a.rating ?? 0),
      )
      .slice(0, o.limit ?? 5);
  }
  return out
    .sort(
      (a, b) =>
        Number(fav.has(placeKey(b))) - Number(fav.has(placeKey(a))) ||
        (o.veg ? Number(b.veg === true) - Number(a.veg === true) : 0) ||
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
 * Around a point (ADR-297, «Cerca de aquí»): each app's own way of «search
 * this word near there», not the coordinates typed into the search box
 * (Apple's `sll`, Google's `@lat,lng`, Waze's `ll`).
 */
export function eatNearPointHref(word: string, p: { lat: number; lng: number } | null, app: MapsApp): string | null {
  if (!p) return null;
  const w = encodeURIComponent(word);
  const ll = `${p.lat},${p.lng}`;
  if (app === 'google') return `https://www.google.com/maps/search/${w}/@${ll},15z`;
  if (app === 'waze') return `https://waze.com/ul?q=${w}&ll=${encodeURIComponent(ll)}`;
  return `https://maps.apple.com/?q=${w}&sll=${encodeURIComponent(ll)}`;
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

/**
 * A FOUND PLACE IN THE MAP APP, with no API and no cost (ADR-294): Google
 * Maps searches its name and address (its card opens, as if typed), or
 * pins the point without an address; Apple Maps and Waze go to the point. Each is the app's universal
 * link: on a phone the app opens, elsewhere the web.
 */
export function placeAppHref(p: { name: string; address?: string | null; point?: { lat: number; lng: number } | null }, app: MapsApp): string | null {
  const ll = p.point ? `${p.point.lat.toFixed(6)},${p.point.lng.toFixed(6)}` : null;
  if (app === 'waze' && ll) return `https://waze.com/ul?ll=${ll}&navigate=yes`;
  if (app === 'apple' && ll) return `https://maps.apple.com/?q=${encodeURIComponent(p.name)}&ll=${ll}`;
  if (app === 'google' && !p.address && ll) return `https://www.google.com/maps/search/?api=1&query=${ll}`;
  return mapsHref([p.name, p.address], app);
}

/** Google Maps for a place by its id: the link Google's terms ask for. */
export function placeMapsUri(placeId: string, name?: string | null): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(name || 'Google')}&query_place_id=${encodeURIComponent(placeId)}`;
}
