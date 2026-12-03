/**
 * LA GIRA EN HOY (tarea 184; propuesta ficha-diseno § «La gira: una tira de
 * días en Hoy»). When today sits inside a run of days of one tour, Hoy draws
 * a strip of those days above its piece («día 3 de 5») and lets you step onto
 * another one; outside a tour it draws nothing (null), and Hoy stays as calm
 * as before.
 *
 * - WHAT A TOUR IS HERE: the days around today with something of the same
 *   tour line (`line.kind = 'tour'`), else of the same project, with no gap
 *   of more than one empty day between them. A hotel night (`stay`, ADR-270
 *   § 1) is continuity: a day you sleep away counts. Two days at least, and
 *   fourteen drawn at most. No migration: a reading of rows already read.
 * - A ROW WITHOUT A LINE belongs to its project's tour lines too: the trip to
 *   the venue rarely carries the line, and it is still the tour's day.
 * - YOURS ONLY: the pulse's rows (`pulseRows`, the person axis) minus the
 *   trips that are not yours (`notYourTrip`), the same day Hoy draws.
 *
 * Pure and clock-free: `today` is a parameter; the page reads, this decides.
 */
import { pulseRows, type PulseInputRows } from './pulse';
import { notYourTrip } from './day-agenda';
import { addDaysIso, dayKeyInTz } from './planner';
import type { Stay } from './stay';
import { performanceStatusFamily } from './performance';

/** At most this many days are drawn; a longer tour is windowed around today. */
export const TOUR_MAX_DAYS = 14;
/** Empty days allowed between two days of one tour (a day off on the road). */
export const TOUR_GAP_MAX = 1;
/** How far from today the run is looked for (the feeds read two weeks back). */
const REACH = TOUR_MAX_DAYS - 1;

export type TourDayKind = 'performance' | 'travel' | 'date' | 'rest';

/** One thing of one day, as the strip reads it. */
export interface TourMark {
  day: string;
  /** The tours it belongs to: `line:<id>` and/or `project:<id>`. */
  keys: string[];
  /** A hotel night is `stay`: continuity, drawn as rest. */
  kind: Exclude<TourDayKind, 'rest'> | 'stay' | 'off';
  /** The day's place: a city, else the venue or the title. */
  label: string | null;
  /** A performance of the `confirmed` family (tarea 212: «Última de la gira» counts only those). */
  confirmed?: boolean;
}

export interface TourStripDay {
  iso: string;
  /** 1-based, within the drawn days. */
  index: number;
  total: number;
  label: string | null;
  kind: TourDayKind;
  isToday: boolean;
  /** Before today: already lived. */
  past: boolean;
  /** The day has a confirmed performance (tarea 212). */
  confirmed?: boolean;
}

export interface TourStrip {
  /** The tour's key (`line:<id>` or `project:<id>`). */
  key: string;
  /** The line's name for a tour line, the project's otherwise. */
  name: string | null;
  days: TourStripDay[];
  total: number;
  /** 1-based index of today. */
  todayIndex: number;
  /** 1-based index of the day the piece shows (today unless stepped away). */
  activeIndex: number;
  /** The tour goes on past the last day drawn (the 14-day window or the
      reach cut it): no drawn day is its last (tarea 212). */
  beyond?: boolean;
}

/** A tour line, as the page knows it from the lines already read. */
export interface TourLine {
  id: string;
  name: string;
  projectId: string;
}

const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000);
const clean = (s: string | null | undefined) => (s ?? '').trim() || null;

/**
 * Every thing of yours in the rows, by day and by tour. `tourLines` are the
 * lines of kind `tour`; `stays`, the hotel nights read for Hoy.
 */
export function tourMarks(
  input: PulseInputRows,
  opts: { tourLines?: readonly TourLine[]; stays?: readonly Stay[] } = {},
): { marks: TourMark[]; names: Map<string, string> } {
  const lines = opts.tourLines ?? [];
  const lineById = new Map(lines.map((l) => [l.id, l]));
  const linesOfProject = new Map<string, string[]>();
  for (const l of lines) linesOfProject.set(l.projectId, [...(linesOfProject.get(l.projectId) ?? []), `line:${l.id}`]);
  const names = new Map<string, string>(lines.map((l) => [`line:${l.id}`, l.name]));

  const keysOf = (lineId: string | null | undefined, projectId: string | null | undefined): string[] => {
    if (!projectId) return [];
    const project = `project:${projectId}`;
    if (lineId) return lineById.has(lineId) ? [`line:${lineId}`, project] : [project];
    return [project, ...(linesOfProject.get(projectId) ?? [])];
  };

  const marks: TourMark[] = [];
  for (const r of pulseRows(input)) {
    const project = r.row.project;
    if (project?.id && project.name && !names.has(`project:${project.id}`)) names.set(`project:${project.id}`, project.name);
    if (r.of === 'performance') {
      const p = r.row;
      const keys = keysOf(p.line_id, project?.id);
      if (keys.length === 0) continue;
      marks.push({
        day: p.performed_at.slice(0, 10),
        keys,
        kind: 'performance',
        label: clean(p.city) ?? clean(p.venue?.city) ?? clean(p.venue_name),
        confirmed: performanceStatusFamily(p.status) === 'confirmed',
      });
      continue;
    }
    const d = r.row;
    if (notYourTrip(d, input.me)) continue;
    const keys = keysOf(d.line_id, project?.id);
    if (keys.length === 0) continue;
    const travel = d.kind === 'travel_day' || Boolean(d.stages?.length);
    const kind: TourMark['kind'] = travel ? 'travel' : d.kind === 'day_off' ? 'off' : 'date';
    const label = travel ? (clean(d.destination_city) ?? clean(d.city)) : (clean(d.city) ?? clean(d.title) ?? clean(d.venue_name));
    for (const day of dateDays(d, d.venue?.timezone || input.viewerTz)) marks.push({ day, keys, kind, label });
  }
  for (const s of opts.stays ?? []) {
    const keys = keysOf(null, s.project_id);
    // Each night you sleep there: check-in ≤ day < check-out.
    for (let day = s.check_in, n = 0; day < s.check_out && n < TOUR_MAX_DAYS; day = addDaysIso(day, 1), n++) {
      marks.push({ day, keys, kind: 'stay', label: clean(s.city) });
    }
  }
  return { marks, names };
}

/** The days a date occupies: a whole-day row spans its days, a timed one is its start's day. */
function dateDays(d: { starts_at: string; ends_at?: string | null; all_day: boolean }, tz: string): string[] {
  if (!d.all_day) return [dayKeyInTz(d.starts_at, tz)];
  const first = d.starts_at.slice(0, 10);
  const last = (d.ends_at ?? d.starts_at).slice(0, 10);
  const out: string[] = [];
  for (let day = first; day <= (last < first ? first : last) && out.length < TOUR_MAX_DAYS; day = addDaysIso(day, 1)) out.push(day);
  return out;
}

/** The run of `key` that holds `today`, or null: [first, last] and how many days have something. */
function runAround(days: readonly string[], today: string): { first: string; last: string; marked: number } | null {
  let start = 0;
  for (let i = 1; i <= days.length; i++) {
    if (i < days.length && dayDiff(days[i], days[i - 1]) <= TOUR_GAP_MAX + 1) continue;
    const first = days[start];
    const last = days[i - 1];
    if (first <= today && today <= last) return { first, last, marked: i - start };
    start = i;
  }
  return null;
}

const KIND_WEIGHT: Record<TourMark['kind'], number> = { performance: 4, travel: 3, date: 2, off: 1, stay: 0 };
const dayKind = (k: TourMark['kind']): TourDayKind => (k === 'stay' || k === 'off' ? 'rest' : k);

/**
 * The strip around today, or null when today is not inside a tour of two
 * days or more. With several tours touching today, the longest wins; on a
 * tie a tour line beats a project (it has a name of its own). `focus` is the
 * day the piece shows: a day of the strip, else today.
 */
export function tourStrip(
  marks: readonly TourMark[],
  today: string,
  focus: string | null = null,
  names: ReadonlyMap<string, string> = new Map(),
): TourStrip | null {
  const near = marks.filter((m) => Math.abs(dayDiff(m.day, today)) <= REACH);
  const byKey = new Map<string, Set<string>>();
  for (const m of near) for (const k of m.keys) byKey.set(k, (byKey.get(k) ?? new Set()).add(m.day));

  let best: { key: string; first: string; last: string; marked: number } | null = null;
  for (const [key, set] of byKey) {
    const run = runAround([...set].sort(), today);
    if (!run || run.marked < 2) continue;
    const span = dayDiff(run.last, run.first);
    const bestSpan = best ? dayDiff(best.last, best.first) : -1;
    const better =
      !best ||
      span > bestSpan ||
      (span === bestSpan && run.marked > best.marked) ||
      (span === bestSpan && run.marked === best.marked && key.startsWith('line:') && !best.key.startsWith('line:'));
    if (better) best = { key, ...run };
  }
  if (!best) return null;

  // Windowed to TOUR_MAX_DAYS, today in view, leaning forward (what comes).
  let first = best.first;
  let last = best.last;
  if (dayDiff(last, first) >= TOUR_MAX_DAYS) {
    const back = addDaysIso(today, -3);
    first = back > first ? back : first;
    const end = addDaysIso(first, TOUR_MAX_DAYS - 1);
    last = end < last ? end : last;
    const start = addDaysIso(last, -(TOUR_MAX_DAYS - 1));
    if (start < first && start >= best.first) first = start;
  }

  const total = dayDiff(last, first) + 1;
  const key = best.key;
  const days: TourStripDay[] = [];
  for (let i = 0, day = first; i < total; i++, day = addDaysIso(day, 1)) {
    const own = near.filter((m) => m.day === day && m.keys.includes(key));
    const top = own.reduce<TourMark | null>((a, m) => (!a || KIND_WEIGHT[m.kind] > KIND_WEIGHT[a.kind] ? m : a), null);
    days.push({
      iso: day,
      index: i + 1,
      total,
      label: top?.label ?? own.find((m) => m.label)?.label ?? null,
      kind: top ? dayKind(top.kind) : 'rest',
      isToday: day === today,
      past: day < today,
      ...(own.some((m) => m.confirmed) ? { confirmed: true } : {}),
    });
  }
  const todayIndex = days.findIndex((d) => d.isToday) + 1;
  // Does the run go on after the last day drawn? Read on every mark, not
  // only the near ones: a tour of three weeks is not over on day 14.
  const beyond = marks.some((m) => m.keys.includes(key) && m.day > last && dayDiff(m.day, last) <= TOUR_GAP_MAX + 1);
  const strip: TourStrip = { key, name: names.get(key) ?? null, days, total, todayIndex, activeIndex: todayIndex, ...(beyond ? { beyond } : {}) };
  return focusTourDay(strip, focus);
}

/** The strip with `iso` as the day the piece shows; a day outside it is today. */
export function focusTourDay(strip: TourStrip, iso: string | null): TourStrip {
  const at = iso ? strip.days.findIndex((d) => d.iso === iso) : -1;
  const activeIndex = at >= 0 ? at + 1 : strip.todayIndex;
  return activeIndex === strip.activeIndex ? strip : { ...strip, activeIndex };
}

/**
 * The day Hoy should show instead of today: `selected` while it is a day of
 * the strip still to come, else null (today). A day already lived is not
 * drawn as Hoy's piece (its clock would count to an hour gone by): the strip
 * opens its day sheet instead. A tour that ends, or a day that rolls over,
 * gives Hoy back its today on its own.
 */
export function tourDayShown(strip: TourStrip | null, selected: string | null): string | null {
  if (!strip || !selected) return null;
  const day = strip.days.find((d) => d.iso === selected);
  return day && !day.isToday && !day.past ? day.iso : null;
}

/** The day `delta` steps from the active one, clamped to the strip (arrow keys). */
export function stepTourDay(strip: TourStrip, delta: number): string {
  const i = Math.min(strip.total, Math.max(1, strip.activeIndex + delta));
  return strip.days[i - 1].iso;
}
