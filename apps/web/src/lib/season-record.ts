/**
 * 213b · EL ACTA DE LA TEMPORADA. The week after the season's last
 * performance, «La temporada» says in one line what it was («Temporada
 * 2026-27: 38 funciones, 14 ciudades, 6 países»). A record, not a prize: no
 * colour, no cheer. The season is `$lib/season-year`'s (twelve months from
 * the space's start month); a performance counts once it is confirmed or
 * later (done, invoiced, paid). Said only in the season's last three months
 * and only when nothing of it is still ahead, confirmed or on hold: in
 * February «the last» is only «the last booked» (Neon, 02-12; the same rule
 * as the piece's «Última de la temporada»). Pure: `today` and the rows are
 * parameters.
 */
import { addDaysIso } from './planner';
import { seasonOf, type Season } from './season-year';

/** How long the record is said after the last performance. */
export const SEASON_RECORD_DAYS = 7;

const COUNTED = new Set(['confirmed', 'done', 'invoiced', 'paid']);
/** Still to come, it keeps the season open: counted, or an option. */
const PENDING = new Set([...COUNTED, 'hold', 'hold_1', 'hold_2', 'hold_3']);
/** How many months before its end the season's record may be said. */
export const SEASON_RECORD_TAIL_MONTHS = 3;

/** What a performance row brings here (the feed's row fits). */
export interface SeasonRecordRow {
  performed_at: string;
  status: string;
  city: string | null;
  country: string | null;
  venue?: { city?: string | null; country?: string | null } | null;
}

export interface SeasonRecord {
  season: Season;
  /** The last counted performance's day. */
  last: string;
  performances: number;
  cities: number;
  countries: number;
}

/** The season whose record could be said today: the one holding a week ago. */
export function seasonToRecord(today: string, startMonth?: number): Season {
  return seasonOf(addDaysIso(today, -SEASON_RECORD_DAYS), startMonth);
}

const dayOf = (r: Pick<SeasonRecordRow, 'performed_at'>) => r.performed_at.slice(0, 10);

/**
 * Whether the record of `season` may be said today, as far as `rows` know:
 * today is in its last three months (or the week after it), and no row of
 * it today or later is confirmed or on hold. The page asks this of what it
 * has already read before reading the season whole.
 */
export function seasonRecordDue(rows: readonly Pick<SeasonRecordRow, 'performed_at' | 'status'>[], season: Season, today: string): boolean {
  const [y, m] = season.end.split('-').map(Number);
  const tail = new Date(Date.UTC(y!, m! - SEASON_RECORD_TAIL_MONTHS, 1)).toISOString().slice(0, 10);
  if (today < tail) return false;
  return !rows.some((r) => PENDING.has(r.status) && dayOf(r) >= today && dayOf(r) <= season.end);
}

/**
 * The record of `season`, or null unless it is due (`seasonRecordDue`) and
 * its last counted performance was one to seven days ago. `rows` are the
 * season's performances; anything outside it is not counted.
 */
export function seasonRecord(rows: readonly SeasonRecordRow[], season: Season, today: string): SeasonRecord | null {
  if (!seasonRecordDue(rows, season, today)) return null;
  const counted = rows.filter((r) => {
    const day = r.performed_at.slice(0, 10);
    return COUNTED.has(r.status) && day >= season.start && day <= season.end;
  });
  if (counted.length === 0) return null;
  const last = counted.reduce((a, r) => (r.performed_at.slice(0, 10) > a ? r.performed_at.slice(0, 10) : a), '');
  if (last >= today || last < addDaysIso(today, -SEASON_RECORD_DAYS)) return null;
  const key = (s: string | null | undefined) => (s ?? '').trim().normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase() || null;
  const cities = new Set(counted.map((r) => key(r.city) ?? key(r.venue?.city)).filter(Boolean));
  const countries = new Set(counted.map((r) => key(r.country) ?? key(r.venue?.country)).filter(Boolean));
  return { season, last, performances: counted.length, cities: cities.size, countries: countries.size };
}
