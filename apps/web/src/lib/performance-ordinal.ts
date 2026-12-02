/**
 * THE NUMBER OF THE PERFORMANCE (tarea 212): the line above the piece says
 * the ordinal only when it means something. «Estreno», the show's first
 * confirmed performance; «Función 50», «Función 100» and every hundred;
 * «Última de la temporada», the space's last confirmed one before its next
 * season, said only in the season's last stretch (in December «the last»
 * would only be «the last booked»); «Última de la gira», the tour strip's
 * last day with a performance. Any other day, nothing.
 *
 * The count is the server's (`/api/performances/:id/ordinal`): the pulse reads
 * two weeks, the count reads the whole history. Pure; shared by both sides.
 */
import { PERFORMANCE_STATUSES, performanceStatusFamily } from './performance';
import { seasonOf } from './season-year';

/** Statuses that count as done or to be done for sure (the `confirmed` family). */
export const COUNTED_STATUSES = PERFORMANCE_STATUSES.filter((s) => performanceStatusFamily(s) === 'confirmed');

/** What the server answers: the place among the show's confirmed performances, and whether it closes the season. */
export interface PerformanceOrdinal {
  /** 1 is the premiere; null when this one is not confirmed. */
  n: number | null;
  seasonLast: boolean;
}

/** How many months before its end a season's last performance is said as such. */
export const SEASON_TAIL_MONTHS = 3;

/** The season's last day, and whether `day` is in its last stretch. */
export function seasonTail(day: string, startMonth: number): { end: string; near: boolean } {
  const { end } = seasonOf(day, startMonth);
  const [y, m] = end.split('-').map(Number);
  const from = new Date(Date.UTC(y!, m! - SEASON_TAIL_MONTHS, 1)).toISOString().slice(0, 10);
  return { end, near: day >= from };
}

export const isMilestone = (n: number) => n === 50 || (n >= 100 && n % 100 === 0);

export type OrdinalMark = { kind: 'premiere' } | { kind: 'number'; n: number } | { kind: 'season_last' } | { kind: 'tour_last' };

/** The one mark a performance's day carries, or null: the premiere first, then a round figure, then a closing. */
export function ordinalMark(o: { ordinal: PerformanceOrdinal | null; tourLast: boolean }): OrdinalMark | null {
  const n = o.ordinal?.n ?? null;
  if (n === 1) return { kind: 'premiere' };
  if (n !== null && isMilestone(n)) return { kind: 'number', n };
  if (o.ordinal?.seasonLast) return { kind: 'season_last' };
  if (o.tourLast) return { kind: 'tour_last' };
  return null;
}

/** Is `day` the tour strip's last day with a performance, in a tour of more than one? */
export function tourLastDay(days: readonly { iso: string; kind: string }[] | null | undefined, day: string): boolean {
  const shows = (days ?? []).filter((d) => d.kind === 'performance');
  return shows.length > 1 && shows[shows.length - 1]!.iso === day;
}
