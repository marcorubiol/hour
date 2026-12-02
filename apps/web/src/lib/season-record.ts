/**
 * 213b · EL ACTA DE LA TEMPORADA. The week after the season's last
 * performance, «La temporada» says in one line what it was («Temporada
 * 2026-27: 38 funciones, 14 ciudades, 6 países»). A record, not a prize: no
 * colour, no cheer. The season is `$lib/season-year`'s (twelve months from
 * the space's start month); a performance counts once it is confirmed or
 * later (done, invoiced, paid). Pure: `today` and the rows are parameters.
 */
import { addDaysIso } from './planner';
import { seasonOf, type Season } from './season-year';

/** How long the record is said after the last performance. */
export const SEASON_RECORD_DAYS = 7;

const COUNTED = new Set(['confirmed', 'done', 'invoiced', 'paid']);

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

/**
 * The record of `season`, or null unless its last counted performance was
 * one to seven days ago (nothing of it today or later). `rows` are the
 * season's performances; anything outside it is not counted.
 */
export function seasonRecord(rows: readonly SeasonRecordRow[], season: Season, today: string): SeasonRecord | null {
  const counted = rows.filter((r) => {
    const day = r.performed_at.slice(0, 10);
    return COUNTED.has(r.status) && day >= season.start && day <= season.end;
  });
  if (counted.length === 0) return null;
  const last = counted.reduce((a, r) => (r.performed_at.slice(0, 10) > a ? r.performed_at.slice(0, 10) : a), '');
  if (last >= today || last < addDaysIso(today, -SEASON_RECORD_DAYS)) return null;
  const key = (s: string | null | undefined) => (s ?? '').trim().toLocaleLowerCase() || null;
  const cities = new Set(counted.map((r) => key(r.city) ?? key(r.venue?.city)).filter(Boolean));
  const countries = new Set(counted.map((r) => key(r.country) ?? key(r.venue?.country)).filter(Boolean));
  return { season, last, performances: counted.length, cities: cities.size, countries: countries.size };
}
