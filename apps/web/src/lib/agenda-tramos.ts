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
import { cityKey, partFirst, partLast, type PlanEntry, type PlanTour, type PlanTours, type TourLeg, type TourStop } from './tour-strip';

export type AgendaLine =
  /** `trip`: the trip of that same day to that same city, said on the city's line (one line, not two of one day). */
  | { t: 'entry'; key: string; day: string; entry: PlanEntry; trip?: TourLeg }
  | { t: 'free'; key: string; day: string; nights: number }
  | { t: 'closed'; key: string; day: string; from: string; to: string }
  | { t: 'away'; key: string; day: string; id: string; from: string; to: string };

export type AwayLine = Extract<AgendaLine, { t: 'away' }>;

export interface AgendaDistances {
  /** Ended before today (only what the list has loaded of the past). */
  before: AgendaLine[];
  /** «Lo siguiente»: the next tour or loose thing; null when nothing comes. */
  next: PlanEntry | null;
  /** The trip of the next thing's own day to its city, drawn before it. */
  nextTrip: TourLeg | null;
  /** «Después», in time order. */
  after: AgendaLine[];
  /** The absences inside a tour's days, said inside it (by `tourKey`), not as a line of their own. */
  tourAways: Map<string, AwayLine[]>;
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

/** A tour's own key in the Agenda: what opens it in place and what its absences hang on. */
export const tourKey = (t: PlanTour): string => `${t.key}:${t.first}`;
const entryKey = (e: PlanEntry): string => (e.t === 'tour' ? `t:${e.key}:${e.first}` : e.t === 'leg' ? `l:${e.day}:${e.to ?? ''}` : `s:${e.first}:${e.city ?? ''}:${e.marks[0]?.ref?.id ?? ''}`);
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** Ties in a day: what describes the time (an absence, a closure, a hole) before what fills it. */
const RANK: Record<AgendaLine['t'], number> = { away: 0, closed: 1, free: 2, entry: 3 };

/** A loose trip and the loose city it reaches that same day are one line: the city's, with its trip. */
function withTrips(entries: readonly PlanEntry[]): { entry: PlanEntry; trip?: TourLeg }[] {
  const out: { entry: PlanEntry; trip?: TourLeg }[] = [];
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    const n = entries[i + 1];
    if (e.t === 'leg' && n?.t === 'stop' && n.first === e.day && e.to && cityKey(e.to) === cityKey(n.city)) {
      out.push({ entry: n, trip: e });
      i++;
    } else out.push({ entry: e });
  }
  return out;
}

export function agendaDistances({ plan, today, gaps = [], closures = [], absences = [], from: start = today }: AgendaDistanceInput): AgendaDistances {
  const before: AgendaLine[] = [];
  const future: { entry: PlanEntry; trip?: TourLeg }[] = [];
  const line = (x: { entry: PlanEntry; trip?: TourLeg }): AgendaLine => ({ t: 'entry', key: entryKey(x.entry), day: partFirst(x.entry), entry: x.entry, ...(x.trip ? { trip: x.trip } : {}) });
  for (const x of withTrips(plan.entries)) {
    const e = x.entry;
    const first = partFirst(e);
    const last = partLast(e);
    // A tour that ends today is still running; a loose thing that ends today is the piece's,
    // and its days before today are yesterday's (a rehearsal of yesterday and today).
    if (last > today || (e.t === 'tour' && last === today)) future.push(x);
    else if (last < today && last >= start) before.push(line(x));
    else if (e.t === 'stop' && first < today && last === today) {
      const y = addDays(today, -1);
      if (y >= start) before.push(line({ entry: { ...e, last: y, marks: e.marks.filter((m) => m.day < today) } as TourStop, trip: x.trip }));
    }
  }
  const next = future[0]?.entry ?? null;
  const after: AgendaLine[] = future.slice(1).map(line);

  const inTour = (from: string, to: string) => plan.tours.some((t) => t.first <= to && from <= t.last);
  const from = (d: string) => (d < today ? addDays(today, 1) : d);
  const people = absences.filter((a) => a.to > today);
  // A hole is the days nobody is missing in it: an absence takes its days, what is left of two days or more is named.
  for (const g of gaps) {
    if (g.nights < AGENDA_FREE_MIN) continue;
    const to = addDays(g.from, g.nights - 1);
    if (inTour(g.from, to)) continue;
    let run: string[] = [];
    const flush = () => {
      if (run.length >= AGENDA_FREE_MIN) after.push({ t: 'free', key: `f:${run[0]}`, day: run[0], nights: run.length });
      run = [];
    };
    for (let d = g.from; d <= to; d = addDays(d, 1)) {
      if (people.some((a) => a.from <= d && d <= a.to)) flush();
      else run.push(d);
    }
    flush();
  }
  for (const c of closures) if (c.to > today) after.push({ t: 'closed', key: `c:${c.id}`, day: from(c.from), from: c.from, to: c.to });
  const tourAways = new Map<string, AwayLine[]>();
  for (const a of people) {
    const away: AwayLine = { t: 'away', key: `a:${a.id}`, day: from(a.from), id: a.id, from: a.from, to: a.to };
    // Inside a tour's days, the tour says it (its clash folded, its line open); never a line out of time after it.
    const host = plan.tours.find((t) => t.first <= away.day && a.to <= t.last);
    if (host) tourAways.set(tourKey(host), [...(tourAways.get(tourKey(host)) ?? []), away]);
    else after.push(away);
  }
  after.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : RANK[a.t] - RANK[b.t]));
  return { before, next, nextTrip: future[0]?.trip ?? null, after, tourAways };
}
