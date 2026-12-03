/**
 * EL MES EN TIRA (ADR-332 § 3), pure and tested: what one week's lane draws.
 * The tours and what is no tour's come from `planTours` ($lib/tour-strip):
 * this only cuts them by week and packs them into rows.
 * - A ficha per city, over its days in a row (one even with two things or two
 *   shows a day). A trip to that city on one of its days rides inside its
 *   ficha, in its day (one piece, as the Agenda says it); any other trip is an
 *   arrow of its own in its day.
 * - A tour is a sunk tray behind its days, cut open where it goes on into the
 *   week before or after (it leaves open by Sunday and enters open by Monday).
 *   The week a tour starts in has a head row: the tray says «gira» there once,
 *   whether it opens with a trip or with a ficha.
 * - The company closed is a hatch over its days; a hole is named on the day it
 *   starts in that week, «hasta» its end when it goes on past the week.
 * Columns are 0-based (Monday is 0); `span` counts days.
 */
import { addDaysIso } from '$lib/planner';
import { cityKey, type PlanEntry, type PlanTour, type PlanTours, type TourLeg, type TourStop } from './tour-strip';
import { tourKey } from './agenda-tramos';

/** Where a span falls in a week: its first column, how many days, and whether it goes on before / after. */
export interface WeekCut {
  col: number;
  span: number;
  cutLeft: boolean;
  cutRight: boolean;
}

export type StripPiece = WeekCut & {
  key: string;
  /** The tour it is part of (`tourKey`), or null for a loose thing. */
  tour: string | null;
  /** The row it packs into, 0-based. */
  lane: number;
} & (
    | {
        t: 'stop';
        stop: TourStop;
        /** The days of the stop in this week. */
        days: string[];
        /** The trips to its city on its days this week, each drawn inside, in its day, before that day's hour. */
        trips: TourLeg[];
        /** Only days off: a quiet word, not a ficha. */
        off: boolean;
      }
    | { t: 'leg'; leg: TourLeg }
    | { t: 'free'; from: string; nights: number; /** The first day that is not free, when the hole goes on past this week. */ until: string | null }
  );

export type StripTray = WeekCut & { key: string; tour: PlanTour };
export type StripClosed = WeekCut & { key: string; tentative: boolean; note: string | null };

export interface WeekStrip {
  trays: StripTray[];
  pieces: StripPiece[];
  closed: StripClosed[];
  /** Rows the lane needs (at least one, so a quiet week keeps its line). */
  lanes: number;
  /** A tour starts this week: the lane opens with a head row where its tray says «gira». */
  head: boolean;
}

export interface Closure {
  id?: string;
  from: string;
  to: string;
  tentative: boolean;
  note?: string | null;
  /** Whose: two companies closed at once are two hatches. */
  workspaceId?: string;
  subject?: string;
}

/** Where [from, to] falls in the week, or null when it misses it. */
export function weekCut(week: readonly string[], from: string, to: string): WeekCut | null {
  const first = week[0];
  const last = week[week.length - 1];
  if (to < first || from > last) return null;
  const a = week.indexOf(from < first ? first : from);
  const b = week.indexOf(to > last ? last : to);
  if (a < 0 || b < 0) return null;
  return { col: a, span: b - a + 1, cutLeft: from < first, cutRight: to > last };
}

/**
 * ONE CLOSURE, NOT FIVE. A company that wrote down «maintenance», «a workshop»
 * and «a festival» over the same fortnight is closed over that fortnight:
 * overlapping or touching closures of one company are one hatch, and the
 * note keeps every reason. «Not sure» only if every closure in it is.
 */
export function mergeClosures<C extends Closure>(list: readonly C[]): C[] {
  const sorted = [...list].sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
  const out: C[] = [];
  const whose = (o: Closure) => o.workspaceId ?? o.subject ?? '';
  for (const c of sorted) {
    const prev = out.findLast((o) => whose(o) === whose(c));
    if (prev && c.from <= addDaysIso(prev.to, 1)) {
      if (c.to > prev.to) prev.to = c.to;
      prev.tentative = prev.tentative && c.tentative;
      prev.note = [prev.note, c.note].filter(Boolean).join(' · ') || null;
    } else out.push({ ...c });
  }
  return out;
}

const inSpan = (day: string, spans: readonly { from: string; to: string }[]) => spans.some((s) => s.from <= day && day <= s.to);

/**
 * The week's lane: trays, pieces packed into rows, the company closed.
 * `closures` already merged (`mergeClosures`); `gaps` are the holes the page
 * names (`closedGapWindows`: `nights` free days from `from` to `to`).
 */
export function weekStrip(
  week: readonly string[],
  plan: PlanTours,
  opts: { closures?: readonly Closure[]; gaps?: readonly { from: string; to: string; nights: number }[] } = {},
): WeekStrip {
  const closures = opts.closures ?? [];
  const gaps = opts.gaps ?? [];
  const trays: StripTray[] = [];
  const pieces: StripPiece[] = [];
  const closed: StripClosed[] = [];

  const placeEntry = (e: PlanEntry, tour: PlanTour | null) => {
    const owner = tour ? tourKey(tour) : null;
    if (e.t === 'tour') return;
    if (e.t === 'leg') {
      const c = weekCut(week, e.day, e.day);
      if (!c) return;
      pieces.push({ ...c, key: `l:${e.day}:${e.to ?? ''}:${e.marks[0]?.ref?.id ?? ''}`, tour: owner, lane: 0, t: 'leg', leg: e });
      return;
    }
    const c = weekCut(week, e.first, e.last);
    if (!c) return;
    const off = e.marks.length > 0 && e.marks.every((m) => m.kind === 'off');
    // A loose day off inside a named hole or a closure: the hole or the hatch says it.
    if (off && !tour && (inSpan(e.first, gaps) || inSpan(e.first, closures))) return;
    pieces.push({
      ...c,
      key: `s:${e.first}:${cityKey(e.city)}:${e.marks[0]?.ref?.id ?? ''}:${week[0]}`,
      tour: owner,
      lane: 0,
      t: 'stop',
      stop: e,
      days: week.slice(c.col, c.col + c.span),
      // A loose ficha brings its own (`planTours` folds them in, 225).
      trips: (e.trips ?? []).filter((l) => week.includes(l.day)),
      off,
    });
  };

  for (const e of plan.entries) {
    if (e.t !== 'tour') {
      placeEntry(e, null);
      continue;
    }
    const c = weekCut(week, e.first, e.last);
    if (!c) continue;
    trays.push({ ...c, key: `${tourKey(e)}:${week[0]}`, tour: e });
    for (const p of e.parts) placeEntry(p, e);
  }

  // In a tour, the trip of a city's first day, to that city, rides inside its ficha.
  const legs = pieces.filter((p): p is Extract<StripPiece, { t: 'leg' }> => p.t === 'leg');
  for (const leg of legs) {
    const host = pieces.find(
      (p): p is Extract<StripPiece, { t: 'stop' }> =>
        p.t === 'stop' && !p.off && p.trips.length === 0 && p.tour === leg.tour && p.days[0] === leg.leg.day && p.stop.first === leg.leg.day && Boolean(leg.leg.to) && cityKey(leg.leg.to) === cityKey(p.stop.city),
    );
    if (!host) continue;
    host.trips = [leg.leg];
    pieces.splice(pieces.indexOf(leg), 1);
  }

  for (const g of gaps) {
    if (g.from < week[0] || g.from > week[week.length - 1]) continue;
    const c = weekCut(week, g.from, g.to)!;
    pieces.push({ ...c, key: `f:${g.from}`, tour: null, lane: 0, t: 'free', from: g.from, nights: g.nights, until: c.cutRight ? addDaysIso(g.to, 1) : null });
  }

  closures.forEach((cl, i) => {
    const c = weekCut(week, cl.from, cl.to);
    if (c) closed.push({ ...c, key: `c:${cl.id ?? i}:${week[0]}`, tentative: cl.tentative, note: cl.note ?? null });
  });

  // Rows are packed, not stacked: two pieces that share no day share a row.
  // By column; in one column a ficha before a loose arrow (the city is the
  // reading, the trip its margin), else the order lived.
  const order = new Map(pieces.map((p, i) => [p, i]));
  const weight = (p: StripPiece) => (p.t === 'stop' && !p.off ? 0 : 1);
  const sorted = [...pieces].sort((a, b) => a.col - b.col || weight(a) - weight(b) || order.get(a)! - order.get(b)!);
  const rows: Array<Array<[number, number]>> = [];
  for (const p of sorted) {
    const [a, z] = [p.col, p.col + p.span];
    let lane = rows.findIndex((r) => r.every(([x, y]) => z <= x || a >= y));
    if (lane === -1) lane = rows.push([]) - 1;
    rows[lane].push([a, z]);
    p.lane = lane;
  }
  return { trays, pieces: sorted, closed, lanes: Math.max(1, rows.length), head: trays.some((t) => !t.cutLeft) };
}
