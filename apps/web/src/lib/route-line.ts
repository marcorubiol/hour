/**
 * LA RUTA (ADR-332 § 5): the Agenda folded. One geometry for the row and the
 * line, pure and tested, so the Board (228) can lay several lines side by
 * side on the same rows (one per show or per person) without a second one.
 *
 * - THE TIME IS DISTANCE: a day per row, every row the same height, the empty
 *   days too (`routeFrame`).
 * - A LINE IS A LANE OF SPANS (`packSpans`): each thing is a span of rows; a
 *   run is drawn once, from its head row, `rows` tall. Spans that overlap take
 *   a lane each (two absences at once are two rules, not one).
 * - WHAT OPENS IN PLACE BREAKS THE RUNS (`breaks`): a piece drawn after a row
 *   cuts every run crossing it, so nothing drawn from a head runs under it.
 * - ONE PLAN, ONE LINE (`routeLine`): the stops and trips of `planTours`, the
 *   tray of each tour behind its days, the company closed. Which tour is which
 *   is `$lib/tour-strip`'s, never decided here.
 * - NOTHING IS LOST IN SILENCE: a day holds one mark on its lane; what else
 *   it holds is counted (`extra`, the «+1») or, a trip that arrives at the
 *   stop drawn, said with the arrow (`arrive`).
 */
import { type PlanEntry, type PlanTour, type PlanTours, type TourLeg, type TourStop } from './tour-strip';

const DAY = 86_400_000;
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const weekday = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();

/** One row of the route: a day, whatever it holds. */
export interface RouteFrameRow {
  day: string;
  /** Monday: a thin rule over it (the week turns). */
  monday: boolean;
  /** Saturday and Sunday: the number takes one step of weight. */
  weekend: boolean;
  past: boolean;
  today: boolean;
  /** The 1st of a month past the route's first week: the month is named (the title names the first). */
  monthTurn: boolean;
}

export function routeFrame(days: readonly string[], today: string): RouteFrameRow[] {
  return days.map((day, i) => {
    const w = weekday(day);
    return { day, monday: w === 1, weekend: w === 0 || w === 6, past: day < today, today: day === today, monthTurn: i >= 7 && day.endsWith('-01') };
  });
}

/**
 * Where the folded route starts: the Monday of the week that holds the 1st of
 * today's month, so the month is whole on the screen with its past dimmed.
 */
export function routeStart(today: string): string {
  const first = `${today.slice(0, 7)}-01`;
  return addDays(first, -((weekday(first) + 6) % 7));
}

/**
 * Where the runs break, besides the pieces open in place: around today (its
 * row is its own door, never under a tramo's) and before each month named
 * (a run starts again under the month's name, and an absence says who again).
 */
export function routeBreaks(frame: readonly RouteFrameRow[], opens: Iterable<string> = []): Set<string> {
  const out = new Set(opens);
  for (const f of frame) {
    if (f.today) out.add(addDays(f.day, -1)).add(f.day);
    if (f.monthTurn) out.add(addDays(f.day, -1));
  }
  return out;
}

/** A thing of the line: its days, inclusive. */
export interface RouteSpan<T> {
  key: string;
  first: string;
  last: string;
  item: T;
}

/** A span on one row. */
export interface RouteCell<T> {
  key: string;
  item: T;
  day: string;
  /** The span's own first and last day are on this row (a cut span has no cap there). */
  start: boolean;
  end: boolean;
  /** The first row of a run: the run is drawn (and touched) from here, `rows` tall. */
  head: boolean;
  /** Rows of the run from its head; 0 off the head. */
  rows: number;
}

/**
 * Spans over rows, in lanes: per lane, a cell per row or null. A span takes
 * the first lane free all its days; runs break at the range's edges and after
 * each day in `breaks`.
 */
export function packSpans<T>(days: readonly string[], spans: readonly RouteSpan<T>[], breaks: ReadonlySet<string> = new Set()): (RouteCell<T> | null)[][] {
  const lanes: (RouteCell<T> | null)[][] = [];
  const index = new Map(days.map((d, i) => [d, i]));
  const sorted = [...spans].sort((a, b) => (a.first < b.first ? -1 : a.first > b.first ? 1 : a.last < b.last ? 1 : -1));
  for (const s of sorted) {
    if (s.last < s.first || s.last < (days[0] ?? '') || s.first > (days[days.length - 1] ?? '')) continue;
    const from = index.get(s.first < days[0]! ? days[0]! : s.first)!;
    const to = index.get(s.last > days[days.length - 1]! ? days[days.length - 1]! : s.last)!;
    let lane = lanes.find((l) => l.slice(from, to + 1).every((c) => c === null));
    if (!lane) {
      lane = days.map(() => null);
      lanes.push(lane);
    }
    let head = from;
    for (let i = from; i <= to; i++) {
      const day = days[i]!;
      if (i === head) {
        let end = i;
        while (end < to && !breaks.has(days[end]!)) end++;
        lane[i] = { key: s.key, item: s.item, day, start: day === s.first, end: day === s.last, head: true, rows: end - i + 1 };
        if (end < to) head = end + 1;
      } else {
        lane[i] = { key: s.key, item: s.item, day, start: false, end: day === s.last, head: false, rows: 0 };
      }
    }
  }
  return lanes;
}

/**
 * SEVERAL ABSENCES ON ONE LINE'S DAY (ADR-338: a group's line carries all its
 * people's): the packed lanes read as one rule, so no day of any of them is
 * lost. Firm if one is firm, cutting if one cuts; a cap only where every one
 * has its cap; `many` when more than one is on that day.
 */
export function stackedOn<T extends { tentative?: boolean; hit?: boolean }>(
  lanes: readonly (readonly (RouteCell<T> | null)[])[],
  i: number,
): { start: boolean; end: boolean; tentative: boolean; hit: boolean; many: boolean } | null {
  const on = lanes.flatMap((l) => (l[i] ? [l[i]!] : []));
  if (on.length === 0) return null;
  return {
    start: on.every((c) => c.start),
    end: on.every((c) => c.end),
    tentative: on.every((c) => Boolean(c.item.tentative)),
    hit: on.some((c) => Boolean(c.item.hit)),
    many: on.length > 1,
  };
}

/** What one line draws, and the tramo a touch opens. */
export type RouteMark =
  | { t: 'stop'; stop: TourStop; tour: PlanTour | null }
  | { t: 'leg'; leg: TourLeg; tour: PlanTour | null };

/** A closure of the company, drawn as the hatch on the line. */
export interface RouteClosure {
  id: string;
  from: string;
  to: string;
}

export interface RouteLine {
  /** The stops and trips: one lane (a trip on a stop's first day is the stop's). */
  marks: (RouteCell<RouteMark> | null)[];
  /** The tour's tray behind its days. */
  trays: (RouteCell<PlanTour> | null)[];
  /** The company closed. */
  closed: (RouteCell<RouteClosure> | null)[];
  /** Per day, the trips that arrive at the stop drawn there (said with the arrow). */
  arrive: number[];
  /** Per day, what it holds that its lane does not draw: a second stop, a trip elsewhere (the «+1»). */
  extra: RouteMark[][];
}

/** The key a stop or a trip has on the line; a tour's is its own (`tourKey`). */
export const markKey = (e: TourStop | TourLeg): string => (e.t === 'leg' ? `l:${e.day}:${e.to ?? ''}` : `s:${e.first}:${e.city ?? ''}`);

/** The tramo a mark opens: its tour when it has one (the tour is the tramo, ADR-332 § 1), else itself. */
export const markOpens = (m: RouteMark): PlanEntry => m.tour ?? (m.t === 'stop' ? m.stop : m.leg);

export function routeLine(
  days: readonly string[],
  plan: PlanTours,
  { closures = [], breaks = new Set<string>() }: { closures?: readonly RouteClosure[]; breaks?: ReadonlySet<string> } = {},
): RouteLine {
  const stops: RouteSpan<RouteMark>[] = [];
  const legs: RouteSpan<RouteMark>[] = [];
  const add = (p: TourStop | TourLeg, tour: PlanTour | null) => {
    if (p.t === 'stop') stops.push({ key: markKey(p), first: p.first, last: p.last, item: { t: 'stop', stop: p, tour } });
    else legs.push({ key: markKey(p), first: p.day, last: p.day, item: { t: 'leg', leg: p, tour } });
  };
  for (const e of plan.entries) {
    if (e.t === 'tour') for (const p of e.parts) add(p, e);
    else add(e, null);
  }
  /* ONE LANE PER LINE: a day holds one mark. A trip on a day a stop holds is
     that stop's (it arrives there); two stops on one day, the one with the
     day's main thing (a firm performance, then any, the Agenda's rule), then
     the first. */
  const weight = (m: RouteMark, day: string) => {
    const ms = m.t === 'stop' ? m.stop.marks.filter((x) => x.day === day) : [];
    return ms.some((x) => x.kind === 'performance' && x.confirmed) ? 0 : ms.some((x) => x.kind === 'performance') ? 1 : 2;
  };
  const held = new Set<string>();
  const one: RouteSpan<RouteMark>[] = [];
  for (const s of [...stops].sort((a, b) => (a.first !== b.first ? (a.first < b.first ? -1 : 1) : weight(a.item, a.first) - weight(b.item, b.first)))) {
    let first = s.first;
    while (first <= s.last && held.has(first)) first = addDays(first, 1);
    if (first > s.last) continue;
    for (let d = first; d <= s.last; d = addDays(d, 1)) held.add(d);
    one.push(first === s.first ? s : { ...s, first });
  }
  for (const l of legs) if (!held.has(l.first)) {
    held.add(l.first);
    one.push(l);
  }
  /* WHAT THE LANE DOES NOT DRAW: a trip that lands on the stop drawn that day
     (the tour's next stop, or a loose stop's own trip) is its arrow; anything
     else that day is counted. */
  const index = new Map(days.map((d, i) => [d, i]));
  const drawn = new Map<string, RouteMark>();
  for (const s of one) for (let d = s.first; d <= s.last; d = addDays(d, 1)) drawn.set(d, s.item);
  const arrive = days.map(() => 0);
  const extra: RouteMark[][] = days.map(() => []);
  for (const s of stops) {
    for (let d = s.first; d <= s.last; d = addDays(d, 1)) {
      const i = index.get(d);
      if (i === undefined || s.item.t !== 'stop') continue;
      if (drawn.get(d) !== s.item) extra[i]!.push(s.item);
      else arrive[i]! += s.item.stop.trips?.filter((x) => x.day === d).length ?? 0;
    }
  }
  for (const l of legs) {
    const i = index.get(l.first);
    if (i === undefined || l.item.t !== 'leg' || drawn.get(l.first) === l.item) continue;
    const at = drawn.get(l.first);
    const parts = l.item.tour?.parts ?? [];
    const k = parts.indexOf(l.item.leg);
    const next = k >= 0 ? parts[k + 1] : undefined;
    if (at?.t === 'stop' && next === at.stop) arrive[i]! += 1;
    else extra[i]!.push(l.item);
  }
  const lane = (lanes: (RouteCell<RouteMark> | null)[][]) => lanes[0] ?? days.map(() => null);
  return {
    arrive,
    extra,
    marks: lane(packSpans(days, one, breaks)),
    trays: packSpans(days, plan.tours.map((t) => ({ key: `${t.key}:${t.first}`, first: t.first, last: t.last, item: t })), breaks)[0] ?? days.map(() => null),
    closed: packSpans(days, closures.map((c) => ({ key: c.id, first: c.from, last: c.to, item: c })), breaks)[0] ?? days.map(() => null),
  };
}
