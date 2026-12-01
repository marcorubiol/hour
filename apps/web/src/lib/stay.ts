/**
 * THE HOTEL AS DATA (H2, ADR-270): a stay is a row of `stay`, hung from the
 * project and its days (check-in to check-out; the nights are the
 * difference), and from the trip or the performance it was written from.
 * It replaces the free `logistics.hotel` line and its bridge (ADR-256 § 5).
 *
 * Pure: the rules Hoy, the performance's record and the trip read. Clock
 * free (`day` is a parameter), no words.
 */

import * as v from 'valibot';

export interface Stay {
  id: string;
  workspace_id: string;
  project_id: string;
  date_id: string | null;
  performance_id: string | null;
  name: string;
  address: string | null;
  city: string | null;
  country: string | null;
  lat: number | null;
  lng: number | null;
  phone: string | null;
  /** YYYY-MM-DD, the night you sleep there first. */
  check_in: string;
  /** YYYY-MM-DD, the morning you leave. Always after `check_in`. */
  check_out: string;
  /** HH:MM:SS or null. */
  check_in_time: string | null;
  check_out_time: string | null;
  rooms: string | null;
  paid_by: string | null;
  notes: string | null;
}

/** What a road sheet carries of a stay (the public one too): what it draws, no ids nor coordinates. */
export type RoadsheetStay = Pick<
  Stay,
  'name' | 'address' | 'city' | 'phone' | 'check_in' | 'check_out' | 'check_in_time' | 'check_out_time' | 'rooms' | 'paid_by' | 'notes'
>;
export function roadsheetStay(s: RoadsheetStay): RoadsheetStay {
  const { name, address, city, phone, check_in, check_out, check_in_time, check_out_time, rooms, paid_by, notes } = s;
  return { name, address, city, phone, check_in, check_out, check_in_time, check_out_time, rooms, paid_by, notes };
}

export const STAY_SELECT =
  'id,workspace_id,project_id,date_id,performance_id,name,address,city,country,lat,lng,phone,check_in,check_out,check_in_time,check_out_time,rooms,paid_by,notes';

const day = v.pipe(v.string(), v.isoDate());
const clock = v.nullable(v.pipe(v.string(), v.regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/)));
const text = (max: number) => v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(max)));

const fields = {
  name: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(200)),
  address: text(300),
  city: text(120),
  country: v.nullable(v.pipe(v.string(), v.regex(/^[A-Za-z]{2}$/), v.toUpperCase())),
  phone: text(40),
  rooms: text(300),
  paid_by: text(200),
  notes: text(1000),
  check_in: day,
  check_out: day,
  check_in_time: clock,
  check_out_time: clock,
  lat: v.nullable(v.pipe(v.number(), v.minValue(-90), v.maxValue(90))),
  lng: v.nullable(v.pipe(v.number(), v.minValue(-180), v.maxValue(180))),
};

const nightsAfter = (s: { check_in?: string; check_out?: string }) => !s.check_in || !s.check_out || s.check_out > s.check_in;

export const StayCreateSchema = v.pipe(
  v.object({
    project_id: v.pipe(v.string(), v.uuid()),
    date_id: v.optional(v.nullable(v.pipe(v.string(), v.uuid()))),
    performance_id: v.optional(v.nullable(v.pipe(v.string(), v.uuid()))),
    name: fields.name,
    address: v.optional(fields.address),
    city: v.optional(fields.city),
    country: v.optional(fields.country),
    phone: v.optional(fields.phone),
    rooms: v.optional(fields.rooms),
    paid_by: v.optional(fields.paid_by),
    notes: v.optional(fields.notes),
    check_in: fields.check_in,
    check_out: fields.check_out,
    check_in_time: v.optional(fields.check_in_time),
    check_out_time: v.optional(fields.check_out_time),
    lat: v.optional(fields.lat),
    lng: v.optional(fields.lng),
  }),
  v.check((s) => nightsAfter(s), 'check_out must be after check_in'),
);

export const StayPatchSchema = v.pipe(
  v.partial(v.object(fields)),
  v.check((s) => Object.keys(s).length > 0, 'nothing to change'),
);

/** How many nights a stay books. */
export function stayNights(s: Pick<Stay, 'check_in' | 'check_out'>): number {
  return Math.round((Date.parse(`${s.check_out}T00:00:00Z`) - Date.parse(`${s.check_in}T00:00:00Z`)) / 86_400_000);
}

/** YYYY-MM-DD plus n days. */
export function stayDayPlus(iso: string, n: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

export interface StayToday {
  /** Where you sleep tonight (check-in ≤ day < check-out). */
  tonight: Stay | null;
  /** A stay you leave today, when it is not tonight's: «Salida del hotel 11h». */
  leaving: Stay | null;
  /** Tonight's night of the stay, 1-based, and how many it books. */
  night: { n: number; of: number } | null;
}

/**
 * THE HOTEL OF A DAY (H2): tonight's, and the one you leave in the morning
 * when it is another. It does not vanish at midnight nor on the second day
 * of several nights: it hangs from the days, not from a performance. With
 * two stays tonight (a mistake, or two groups), the one that began latest.
 */
export function stayOn(stays: readonly Stay[], dayIso: string): StayToday {
  const tonight =
    stays
      .filter((s) => s.check_in <= dayIso && dayIso < s.check_out)
      .sort((a, b) => b.check_in.localeCompare(a.check_in))[0] ?? null;
  const leaving = stays.find((s) => s.check_out === dayIso && s.id !== tonight?.id && (!tonight || s.name !== tonight.name)) ?? null;
  return {
    tonight,
    leaving,
    night: tonight ? { n: stayNights({ check_in: tonight.check_in, check_out: dayIso }) + 1, of: stayNights(tonight) } : null,
  };
}

/** What «Mapa · hotel» searches: its name and where it is. */
export function stayMapParts(s: Pick<Stay, 'name' | 'address' | 'city'>): string[] {
  return [s.name, s.address, s.address && s.city && s.address.includes(s.city) ? null : s.city].filter((x): x is string => Boolean(x));
}

/** «11:00:00» → «11:00»; null stays null. */
export function stayClock(t: string | null | undefined): string | null {
  return t ? t.slice(0, 5) : null;
}

/** The night is not over at midnight: until this hour, the day is still yesterday's (ADR-270). */
export const NIGHT_ENDS_HOUR = 5;

/**
 * THE DAY YOU ARE LIVING (ADR-270, review of 28-11): at 00:30 after the
 * show you sleep the night that began yesterday, so the hotel and «Mañana»
 * read the day of `now − 5 h` on the viewer's clock, not the calendar's.
 */
export function operativeDay(now: Date, tz: string): string {
  return new Date(now.getTime() - NIGHT_ENDS_HOUR * 3_600_000).toLocaleDateString('en-CA', { timeZone: tz });
}

export interface StayRoomsBreakdown {
  single: number;
  double: number;
  triple: number;
  other: string;
}

export interface StayRoomLabels {
  singleOne: string;
  singleMany: string;
  doubleOne: string;
  doubleMany: string;
  tripleOne: string;
  tripleMany: string;
}

const SINGLE_RE = /^(\d+)\s*(?:individual(?:es|s)?|individuelle?s?|single?s?)$/i;
const DOUBLE_RE = /^(\d+)\s*(?:dobles?|doubles?)$/i;
const TRIPLE_RE = /^(\d+)\s*(?:triples?)$/i;

/**
 * Lossless parser for `stay.rooms` text (e.g. «2 dobles · 1 individual»,
 * «2 dobles + 1 individual, camas separadas») into structured steppers +
 * optional free text. Works across ES / EN / CA / FR with zero schema change.
 */
export function parseStayRooms(raw: string | null | undefined): StayRoomsBreakdown {
  const out: StayRoomsBreakdown = { single: 0, double: 0, triple: 0, other: '' };
  if (!raw?.trim()) return out;
  const extras: string[] = [];
  for (const part of raw.split(/[·+,]/).map((s) => s.trim()).filter(Boolean)) {
    const mSingle = SINGLE_RE.exec(part);
    if (mSingle) {
      out.single = Math.min(40, out.single + Number(mSingle[1]));
      continue;
    }
    const mDouble = DOUBLE_RE.exec(part);
    if (mDouble) {
      out.double = Math.min(40, out.double + Number(mDouble[1]));
      continue;
    }
    const mTriple = TRIPLE_RE.exec(part);
    if (mTriple) {
      out.triple = Math.min(40, out.triple + Number(mTriple[1]));
      continue;
    }
    extras.push(part);
  }
  out.other = extras.join(' · ');
  return out;
}

/** Formats structured room steppers + optional text into a single calm line. */
export function formatStayRooms(r: StayRoomsBreakdown, labels: StayRoomLabels): string {
  const parts: string[] = [];
  if (r.double > 0) parts.push(`${r.double} ${r.double === 1 ? labels.doubleOne : labels.doubleMany}`);
  if (r.single > 0) parts.push(`${r.single} ${r.single === 1 ? labels.singleOne : labels.singleMany}`);
  if (r.triple > 0) parts.push(`${r.triple} ${r.triple === 1 ? labels.tripleOne : labels.tripleMany}`);
  if (r.other.trim()) parts.push(r.other.trim());
  return parts.join(' · ');
}
