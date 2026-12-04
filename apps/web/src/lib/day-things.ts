/**
 * What a day holds, read from its agenda (ADR-307): its trips, its shows and
 * its other dates, each once (a show has a point per moment, a trip one per
 * leg). One reading for Hoy's card (which ficha it opens) and the day's
 * ficha (what it edits and who may).
 */
import type { AgendaPoint } from '$lib/day-agenda';
import type { DateEvent, PerformanceEvent } from '$lib/month-events';

export interface DayHolds {
  trips: DateEvent[];
  /** The dates that are not a trip: rehearsal, press, day off, other. */
  others: DateEvent[];
  /** The main show first. */
  perfs: PerformanceEvent[];
  main: PerformanceEvent | null;
}

function unique<T extends { id: string }>(rows: T[]): T[] {
  const seen = new Set<string>();
  return rows.filter((r) => (seen.has(r.id) ? false : (seen.add(r.id), true)));
}

export function dayHolds(points: readonly AgendaPoint[]): DayHolds {
  const dates = unique(points.filter((p) => p.ref.of === 'date').map((p) => p.ref.row as DateEvent));
  const perfs = unique(
    [...points]
      .sort((a, b) => Number(b.main) - Number(a.main))
      .filter((p) => p.ref.of === 'performance')
      .map((p) => p.ref.row as PerformanceEvent),
  );
  return {
    trips: dates.filter((d) => d.kind === 'travel_day'),
    others: dates.filter((d) => d.kind !== 'travel_day'),
    perfs,
    main: perfs[0] ?? null,
  };
}

/**
 * WHAT THE DAY EDITS: its show; else its trip, else its other date, with a
 * project. The hotel and «quién va» hang from it, and the right to write
 * them is the server's for that thing (`edit:performance` on its project).
 */
export function editHostOf(h: DayHolds): { target: 'performance'; row: PerformanceEvent } | { target: 'date'; row: DateEvent } | null {
  if (h.main) return { target: 'performance', row: h.main };
  const d = h.trips.find((x) => x.project) ?? h.others.find((x) => x.project) ?? null;
  return d ? { target: 'date', row: d } : null;
}

/**
 * THE ONE THING OF THE DAY: with a single show, trip or date, its first
 * point, so the card opens that thing's ficha, which edits in its place
 * (its state, its day, its place); with two or more, null, and the card
 * opens the day's ficha, from which each opens its own (ADR-300 § 3).
 */
export function soleThing(points: readonly AgendaPoint[]): AgendaPoint | null {
  const ids = new Set(points.map((p) => `${p.ref.of}:${p.ref.row.id}`));
  return ids.size === 1 ? points[0]! : null;
}

/**
 * AN OPTION WHOSE DEADLINE HAS GONE BY («opción · plazo pasado»): the card
 * says it, so the card and the day's ficha let you decide it (confirm or
 * release, `HoldDecide`). `expires` is the slip's (`performanceSlip`).
 */
export function holdPast(hold: { expires: string | null } | null | undefined, today: string): boolean {
  return Boolean(hold?.expires && hold.expires < today);
}

/** One part of a day of tour (ADR-310): a trip, a show or another date, once. */
export interface DayPart {
  /** `performance:id` or `date:id`: the same thing has the same key. */
  key: string;
  /** Its first point (what its strip cell opens). */
  point: AgendaPoint;
  /** A show's own hour, a trip's first departure, a date's start; null without one. */
  at: string | null;
  /** The kind it is said by: `show`, or the date's kind. */
  kind: string;
}

/** The key of the thing a point belongs to. */
export const partKey = (p: AgendaPoint) => `${p.ref.of}:${p.ref.row.id}`;

/**
 * THE DAY IN PARTS, in their order: the strip of a day of tour («Viaje ·
 * Función · Hotel»), each thing once with its own hour. A show's hour is
 * its own (not its load-in); a trip's, its first leg that has one.
 */
export function dayParts(points: readonly AgendaPoint[]): DayPart[] {
  const parts = new Map<string, DayPart>();
  for (const p of points) {
    const key = partKey(p);
    let part = parts.get(key);
    if (!part) {
      part = { key, point: p, at: null, kind: p.ref.of === 'performance' ? 'show' : (p.ref.row as DateEvent).kind };
      parts.set(key, part);
    }
    if (p.ref.of === 'performance' ? p.own && part.at === null && p.at : part.at === null && p.at) part.at = p.at;
  }
  return [...parts.values()];
}
