/**
 * Dual-timezone display (D-PRE-10): every timestamptz renders in the
 * venue's timezone first, with the viewer's local wall time alongside
 * when it differs. Pure functions — the caller supplies both zones.
 */

import * as v from 'valibot';
import { appLocaleTag } from '$lib/i18n';
import { zoneDay, zoneFormatter } from '$lib/zone-format';

/**
 * The date-only API contract: "YYYY-MM-DD that is a real calendar day".
 * isoDate is regex-only (2026-02-31 passes it), so the round-trip check
 * keeps impossible dates from reaching Postgres as a 5xx. One home —
 * conversation.next_action_at, performance day fields and task.due_at all
 * consume it. (Valibot runs later pipe actions even when isoDate already
 * failed, so the Invalid-Date guard sits before toISOString().)
 */
export const realIsoDate = v.pipe(
  v.string(),
  v.isoDate(),
  v.check((s) => {
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
  }, 'Not a real calendar date'),
);

/**
 * The timestamp API contract: "a string Date can actually parse". One home
 * for every timestamptz write field (date.starts_at/ends_at consume it;
 * the performance timeslots predate it with a module-local copy).
 */
export const realIsoInstant = v.pipe(
  v.string(),
  v.check((s) => !Number.isNaN(new Date(s).getTime()), 'Not a valid timestamp'),
);

interface DualTime {
  /** Wall time in the primary (venue) zone, HH:mm. */
  primary: string;
  /** ISO day the instant falls on in the primary zone. */
  primaryDay: string;
  /** Viewer wall time when it differs from primary, else null. */
  secondary: string | null;
  /** ISO day in the viewer zone (only when secondary is set). */
  secondaryDay: string | null;
}

/**
 * Human day label from an ISO date (or timestamp — only the date part is
 * read). UTC-anchored: a plain date must never shift a day through the
 * viewer's zone.
 */
export function dayLabel(
  iso: string,
  style: 'short' | 'long' = 'short',
  locale: string = appLocaleTag(),
): string {
  if (style === 'short') return formatDay(iso, { locale });
  return new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString(locale, {
    weekday: style,
    day: '2-digit',
    month: style,
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/**
 * The day in the pieces the pass draws, UTC-anchored like dayLabel and never
 * with a year: «sáb 21 nov» (`short`), «Sáb 21» (`big`) and «Noviembre»
 * (`month`). A pass is read within days of its day; the year is never news.
 */
export function dayParts(
  iso: string,
  locale: string = appLocaleTag(),
): { short: string; big: string; month: string } {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  const fmt = (o: Intl.DateTimeFormatOptions) => d.toLocaleDateString(locale, { ...o, timeZone: 'UTC' });
  const up = (s: string) => s.charAt(0).toLocaleUpperCase(locale) + s.slice(1);
  const strip = (s: string) => s.replace(/\.$/, '').replace(/\.,/, ',');
  return {
    short: formatDay(iso, { locale }),
    big: up(`${strip(fmt({ weekday: 'short' }))} ${fmt({ day: 'numeric' })}`),
    month: up(fmt({ month: 'long' })),
  };
}

/**
 * "09 Jul" — day + month, no weekday/year. Same UTC-anchored contract as
 * dayLabel. For tight metadata columns (next-action dates, agenda rows).
 */
export function dayMonth(iso: string, locale: string = appLocaleTag()): string {
  return formatDay(iso, { locale });
}

/**
 * "14 de noviembre" / "14 November" — the day as it is SAID, for a control's
 * spoken name (a cell's «+»: «Añadir el 14 de noviembre»). Same UTC-anchored
 * contract as dayLabel.
 */
export function dayMonthLong(iso: string, locale: string = appLocaleTag()): string {
  return new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString(locale, {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
}

/**
 * "09 Jul 2026" — no weekday. Same UTC-anchored contract as dayLabel.
 */
export function dayMonthYear(iso: string, locale: string = appLocaleTag()): string {
  return formatDay(iso, { locale });
}

/**
 * "09 Jul 2026" from a full TIMESTAMP, in the VIEWER's zone. The wall-clock
 * counterpart to the UTC-anchored dayMonthYear above: a timestamptz names a
 * moment (note/share created_at), so the viewer's own day is the honest one
 * — never feed it a plain date, which must not shift through the viewer's
 * zone.
 */
export function dayMonthYearTs(iso: string, locale: string = appLocaleTag()): string {
  return formatDay(localDayISO(new Date(iso)), { locale });
}

/** The viewer's IANA time zone, as the browser reports it. One call for the
 *  sixteen places that used to spell the Intl incantation themselves. */
export function viewerTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/**
 * The viewer's calendar day for `now`, as YYYY-MM-DD. VIEWER-zone by
 * design: "today" for date-input seeds and calendar-day comparisons follows
 * the viewer's clock — a UTC read (toISOString) is a day off around
 * midnight for anyone off the meridian.
 */
export function localDayISO(now: Date = new Date()): string {
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${m}-${d}`;
}

/**
 * Wall-clock parts of an instant in a zone ("2026-07-17", "20:30:00").
 * en-CA date order + h23 keep the parts locale-stable.
 */
function wallParts(atMs: number, timeZone: string): Record<string, string> {
  const parts = zoneFormatter('parts', timeZone).formatToParts(atMs);
  const bag: Record<string, string> = {};
  for (const p of parts) if (p.type !== 'literal') bag[p.type] = p.value;
  return bag;
}

/** Zone's UTC offset at an instant, in ms (CEST → +7 200 000). */
export function tzOffsetMs(atMs: number, timeZone: string): number {
  const base = Math.floor(atMs / 1000) * 1000; // parts are second-precise
  const w = wallParts(base, timeZone);
  const asUtc = Date.UTC(
    Number(w.year),
    Number(w.month) - 1,
    Number(w.day),
    Number(w.hour),
    Number(w.minute),
    Number(w.second),
  );
  return asUtc - base;
}

/**
 * "YYYY-MM-DDTHH:mm" typed as wall time IN `timeZone` → ISO instant.
 * The timezone-rule entry contract (screen-data-spec § Timezone rule):
 * contracts speak venue-local, so a datetime-local value must be
 * interpreted in the venue's zone, never the browser's.
 *
 * Guess-and-refine: the offset depends on the instant and the instant on
 * the offset; two passes converge everywhere except across a DST jump,
 * where the result is still deterministic and roundtrip-safe. The pick
 * follows the offset sampled at the wall string read as a UTC instant:
 * zones EAST of UTC (Madrid, London) resolve a nonexistent wall time
 * forward and an ambiguous one to the LATER occurrence; zones WEST of
 * UTC (the Americas) resolve the other way (backward / earlier). Both
 * directions are pinned in datetime.test.ts.
 */
export function wallClockToInstant(wallClock: string, timeZone: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(wallClock);
  if (!m) return null;
  const wallUtc = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? '0'));
  if (Number.isNaN(wallUtc)) return null;
  // Date.UTC rolls impossible components over (month 13, day 32, 25:00 …)
  // instead of failing — same guard style as realIsoDate: the parts must
  // survive the round-trip untouched.
  const chk = new Date(wallUtc);
  if (
    chk.getUTCFullYear() !== +m[1] ||
    chk.getUTCMonth() + 1 !== +m[2] ||
    chk.getUTCDate() !== +m[3] ||
    chk.getUTCHours() !== +m[4] ||
    chk.getUTCMinutes() !== +m[5]
  ) {
    return null;
  }
  let t = wallUtc - tzOffsetMs(wallUtc, timeZone);
  t = wallUtc - tzOffsetMs(t, timeZone);
  return new Date(t).toISOString();
}

/**
 * ISO instant → "YYYY-MM-DDTHH:mm" wall time in `timeZone`, the value an
 * <input type="datetime-local"> shows. Inverse of wallClockToInstant —
 * the roundtrip is drift-free for every wall time that exists.
 */
export function instantToWallClock(iso: string | null, timeZone: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const w = wallParts(d.getTime(), timeZone);
  return `${w.year}-${w.month}-${w.day}T${w.hour}:${w.minute}`;
}

export function timeInTz(iso: string, timeZone: string): string {
  return zoneFormatter('time', timeZone).format(new Date(iso));
}

/** The day (YYYY-MM-DD) an instant falls on in `timeZone`. */
export function dayInTz(iso: string, timeZone: string): string {
  return zoneDay(new Date(iso), timeZone);
}

/**
 * THE PLANNER'S CLOCK — `20:30` → `20h30`, `16:00` → `16h`.
 *
 * A round hour drops its zeroes, and the unit rides ON the number instead of
 * a colon holding two fields apart. Two reasons it is not cosmetic:
 *
 * 1. `16h` is 3 characters where `16:00` is 5, in the tightest text in the
 *    app — a month cell gives the hour about 30px beside a pack that never
 *    yields. That is the difference between the end hour surviving and being
 *    dropped by the container query.
 * 2. `16:00` reads as a *precise instant*; nine gigs in ten are called at a
 *    round hour and the two trailing zeroes are noise pretending to be data.
 *
 * It is the PLANNER's clock and not the app's: a road sheet and an invoice are
 * documents an outsider reads, and they keep `HH:MM`. Idempotent, so a string
 * that already carries an `h` passes through untouched.
 */
export function hourMark(t: string | null | undefined): string {
  const s = String(t ?? '').trim();
  if (!s) return '';
  // ONLY A CLOCK IS RE-CLOCKED. Splitting on `:` and appending `h` to
  // whatever came back turned every non-time string into nonsense — `all
  // day` became `all dayh`. Caught by its own test, 2026-07-31: this
  // function is exported, so «the caller only ever passes times» is a
  // promise the function cannot keep.
  const m = /^(\d{1,2}):([0-5]\d)(?::\d\d)?$/.exec(s);
  if (m) return formatHourParts(m[1], m[2]);
  // An `h` form already: only the zero in front goes («07h30» → «7h30», S4).
  const h = /^0(\d)h(\d\d)?$/.exec(s);
  return h ? `${h[1]}h${h[2] ?? ''}` : s;
}

/** «20h», «9h20»: the hour without a zero in front, the minutes only if any (S4). */
function formatHourParts(hh: string, mm: string): string {
  const h = String(Number(hh));
  return mm === '00' ? `${h}h` : `${h}h${mm}`;
}

/**
 * Venue-first dual time. `venueTz` falls back to `viewerTz` when the venue
 * has no timezone on record (then there is nothing to contrast and
 * `secondary` is null).
 */
export function dualTime(
  iso: string,
  venueTz: string | null | undefined,
  viewerTz: string,
): DualTime {
  const primaryTz = venueTz || viewerTz;
  const primary = timeInTz(iso, primaryTz);
  const primaryDay = dayInTz(iso, primaryTz);

  if (primaryTz === viewerTz) {
    return { primary, primaryDay, secondary: null, secondaryDay: null };
  }

  const secondary = timeInTz(iso, viewerTz);
  const secondaryDay = dayInTz(iso, viewerTz);
  if (secondary === primary && secondaryDay === primaryDay) {
    return { primary, primaryDay, secondary: null, secondaryDay: null };
  }
  return { primary, primaryDay, secondary, secondaryDay };
}

/**
 * One formatter per locale and part for the three below: they run per row of
 * every list, and building the formatter is the expensive half ($lib/zone-format).
 */
const utcPartFormatters = new Map<string, Intl.DateTimeFormat>();
function utcPartFormatter(locale: string, part: 'month' | 'weekday', width: 'short' | 'long'): Intl.DateTimeFormat {
  const key = `${locale}|${part}|${width}`;
  let fmt = utcPartFormatters.get(key);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(locale, { [part]: width, timeZone: 'UTC' });
    utcPartFormatters.set(key, fmt);
  }
  return fmt;
}

/**
 * Locale-aware short month for an ISO date ("jul"). Same UTC-anchored
 * contract as dayLabel; the trailing abbreviation dot some locales add
 * ("jul.") is stripped, the weekdayLabels idiom.
 */
export function localeMonthShort(iso: string, locale: string): string {
  return utcPartFormatter(locale, 'month', 'short')
    .format(new Date(`${iso.slice(0, 10)}T00:00:00Z`))
    .replace(/\.+$/, '');
}

/** Locale-aware short weekday ("thu", "dj") — same contract as localeMonthShort. */
export function localeWeekdayShort(iso: string, locale: string): string {
  return utcPartFormatter(locale, 'weekday', 'short')
    .format(new Date(`${iso.slice(0, 10)}T00:00:00Z`))
    .replace(/\.+$/, '');
}

/** Locale-aware long weekday ("martes", "dimarts"), same contract. */
export function localeWeekdayLong(iso: string, locale: string): string {
  return utcPartFormatter(locale, 'weekday', 'long').format(new Date(`${iso.slice(0, 10)}T00:00:00Z`));
}

/** The day number and the short month, bare («28 nov»): the core of `formatDay`. */
function bareDayMonth(iso: string, locale: string): string {
  return `${Number(iso.slice(8, 10))} ${localeMonthShort(iso, locale)}`;
}

/**
 * THE ONE DAY FORMAT (S4, ADR-288): «sáb 28 nov», and the year only when it is
 * not this year nor within the next twelve months («mié 15 ene 2031»). No comma, no zero in front, no dot. Every
 * date the app writes for a person goes through here; the helpers below keep
 * their names for their callers and say the same.
 */
export function formatDay(
  iso: string,
  opts: { locale?: string; today?: string; weekday?: boolean } = {},
): string {
  const locale = opts.locale ?? appLocaleTag();
  const day = iso.slice(0, 10);
  const weekday = opts.weekday === false ? '' : `${localeWeekdayShort(day, locale)} `;
  // The year only when it is news: not this year, nor the next twelve months
  // ahead (in December, «lun 4 ene» is next month, not a riddle).
  const today = opts.today ?? localDayISO();
  const horizon = `${Number(today.slice(0, 4)) + 1}${today.slice(4, 10)}`;
  const near = day.slice(0, 4) === today.slice(0, 4) || (day >= today && day < horizon);
  const year = near ? '' : ` ${day.slice(0, 4)}`;
  return `${weekday}${bareDayMonth(day, locale)}${year}`;
}

/** The same day, said with its weekday (S4): kept for its callers. */
export function localeDayMonth(iso: string, locale: string): string {
  return formatDay(iso, { locale });
}

/**
 * "17 jul", and "15 ene 2031" when the day is not in the twelve months from
 * `today` (nor this calendar year). Without the year a date three years out
 * reads as three months out (revisión del Planner, 2026-10-18: the rail said
 * «15 ene» for January 2031).
 */
export function localeDayMonthNear(iso: string, today: string, locale: string): string {
  return formatDay(iso, { locale, today });
}

/**
 * Monday-first short weekday labels in the given locale ("mon", "dl").
 *
 * Lives here rather than in the month grid because it is pure locale/date
 * formatting with two consumers now (the grid's header and the block form's
 * weekday rule chips) — hardcoding a second English array in the form would
 * have been the same words written twice, wrong in every other language.
 */
export function weekdayLabels(locale: string = appLocaleTag()): string[] {
  const fmt = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' });
  // 2026-06-29 is a Monday.
  return Array.from({ length: 7 }, (_, i) =>
    fmt
      .format(new Date(Date.UTC(2026, 5, 29 + i)))
      .replace(/\.+$/, '')
      .toLowerCase(),
  );
}

/**
 * THE END RIDES WITH THE START: moving a start from `was` to `now` moves
 * `end` by the same amount, so the length is kept (`10:00–12:00` moved to
 * 11:00 is `11:00–13:00`) and «ends before it starts» cannot happen by
 * moving the start alone. Works on a form's own strings, a day
 * (`YYYY-MM-DD`) or a wall clock (`YYYY-MM-DDTHH:MM`), never an instant;
 * returns `end` untouched when any of the three does not read.
 */
export function keepSpan(was: string, now: string, end: string): string {
  const ms = (s: string) => Date.parse(s.length === 10 ? `${s}T00:00Z` : `${s}Z`);
  const [a, b, e] = [ms(was), ms(now), ms(end)];
  if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(e) || e < a) return end;
  return new Date(b + (e - a)).toISOString().slice(0, end.length);
}

/**
 * The rest of the date's family (S4, ADR-288), so no screen builds its own
 * formatter: a month's name («noviembre», «nov»), a day as a title («sábado,
 * 28 de noviembre»: the Day's own heading, spelled out), and the clock
 * («21:05»: a clock is a clock, the one place a colon stays).
 */
export function formatMonth(iso: string, locale: string = appLocaleTag(), width: 'long' | 'short' = 'long'): string {
  return width === 'short' ? localeMonthShort(iso, locale) : utcPartFormatter(locale, 'month', 'long').format(new Date(`${iso.slice(0, 10)}T00:00:00Z`));
}

const longDayFormatters = new Map<string, Intl.DateTimeFormat>();
export function formatDayLong(iso: string, locale: string = appLocaleTag()): string {
  let fmt = longDayFormatters.get(locale);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
    longDayFormatters.set(locale, fmt);
  }
  return fmt.format(new Date(`${iso.slice(0, 10)}T00:00:00Z`));
}

/** The clock «21:05», on this device's zone or on `timeZone`'s (the dressing-room screen reads the venue's). */
export function formatClock(now: Date, locale: string = appLocaleTag(), timeZone?: string): string {
  return new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone }).format(now);
}

/** A moment's day and hour where it is read: «sáb 21 nov, 15h25». */
export function formatMoment(iso: string, timeZone: string, locale: string = appLocaleTag()): string {
  return `${formatDay(dayInTz(iso, timeZone), { locale })}, ${hourMark(timeInTz(iso, timeZone))}`;
}

/**
 * A DOCUMENT'S DATE (review B2): «28 nov 2026», the year always. An invoice is
 * read by someone else, later, and its date of issue must stand on its own; it
 * is not the app's «sáb 28 nov».
 */
export function formatDocDay(iso: string, locale: string = appLocaleTag()): string {
  return `${bareDayMonth(iso.slice(0, 10), locale)} ${iso.slice(0, 4)}`;
}
