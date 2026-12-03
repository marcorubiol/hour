/**
 * LA AGENDA EN TRES DISTANCIAS (ADR-332 § 4), pure and tested: what the
 * Agenda draws, in a fixed order, from the period's tours (`planTours`).
 * - Ahora: today's full piece (the page's, not here).
 * - «Lo siguiente»: the next tour or loose thing, open. A tour still running
 *   today is the next one: it is what comes.
 * - «Después»: one line per tour or loose thing, and the named holes between
 *   them: free runs of two days or more, the company closed, and (with
 *   «Quién falta» on) each person's absence in its place in time.
 * What ended before today waits behind «meses anteriores» (`before`).
 */
import { partFirst, partLast, type PlanEntry, type PlanTours } from './tour-strip';

export type AgendaLine =
  | { t: 'entry'; key: string; day: string; entry: PlanEntry }
  | { t: 'free'; key: string; day: string; nights: number }
  | { t: 'closed'; key: string; day: string; from: string; to: string }
  | { t: 'away'; key: string; day: string; id: string; from: string; to: string };

export interface AgendaDistances {
  /** Ended before today (only what the list has loaded of the past). */
  before: AgendaLine[];
  /** «Lo siguiente»: the next tour or loose thing; null when nothing comes. */
  next: PlanEntry | null;
  /** «Después», in time order. */
  after: AgendaLine[];
}

/** Holes named from this many free days on («3 días libres»); one day is no news. */
export const AGENDA_FREE_MIN = 2;

export interface AgendaDistanceInput {
  plan: PlanTours;
  today: string;
  /** Free runs from today on (`closedGapWindows`): `nights` free days from `from`. */
  gaps?: readonly { from: string; nights: number }[];
  /** The company closed: always said («Cerrado del 24 al 29»). */
  closures?: readonly { id: string; from: string; to: string }[];
  /** A person's absences: only with «Quién falta» on (the page passes [] when off). */
  absences?: readonly { id: string; from: string; to: string }[];
  /** The list's first day: the past it has not loaded («meses anteriores») is not said. */
  from?: string;
}

const entryKey = (e: PlanEntry): string => (e.t === 'tour' ? `t:${e.key}:${e.first}` : e.t === 'leg' ? `l:${e.day}:${e.to ?? ''}` : `s:${e.first}:${e.city ?? ''}:${e.marks[0]?.ref?.id ?? ''}`);
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** Ties in a day: what describes the time (an absence, a closure, a hole) before what fills it. */
const RANK: Record<AgendaLine['t'], number> = { away: 0, closed: 1, free: 2, entry: 3 };

export function agendaDistances({ plan, today, gaps = [], closures = [], absences = [], from: start = today }: AgendaDistanceInput): AgendaDistances {
  const before: AgendaLine[] = [];
  const future: PlanEntry[] = [];
  for (const e of plan.entries) {
    const first = partFirst(e);
    const last = partLast(e);
    // A tour that ends today is still running; a loose thing that ends today is the piece's.
    if (last > today || (e.t === 'tour' && last === today)) future.push(e);
    else if (last < today && last >= start) before.push({ t: 'entry', key: entryKey(e), day: first, entry: e });
  }
  const next = future[0] ?? null;
  const after: AgendaLine[] = future.slice(1).map((e) => ({ t: 'entry', key: entryKey(e), day: partFirst(e), entry: e }));

  const inTour = (from: string, to: string) => plan.tours.some((t) => t.first <= to && from <= t.last);
  const from = (d: string) => (d < today ? addDays(today, 1) : d);
  const people = absences.filter((a) => a.to > today);
  for (const g of gaps) {
    if (g.nights < AGENDA_FREE_MIN) continue;
    const to = addDays(g.from, g.nights - 1);
    if (inTour(g.from, to)) continue;
    // With «Quién falta» on, an absence that begins in the hole is said in its place.
    if (people.some((a) => a.from <= to && from(a.from) >= g.from)) continue;
    after.push({ t: 'free', key: `f:${g.from}`, day: g.from, nights: g.nights });
  }
  for (const c of closures) if (c.to > today) after.push({ t: 'closed', key: `c:${c.id}`, day: from(c.from), from: c.from, to: c.to });
  for (const a of people) after.push({ t: 'away', key: `a:${a.id}`, day: from(a.from), id: a.id, from: a.from, to: a.to });
  after.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : RANK[a.t] - RANK[b.t]));
  return { before, next, after };
}
