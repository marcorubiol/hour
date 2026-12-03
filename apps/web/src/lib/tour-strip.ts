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
import { pulseRows, timedStages, type PulseInputRows } from './pulse';
import { notYourTrip } from './day-agenda';
import { addDaysIso, dayKeyInTz } from './planner';
import type { Stay } from './stay';
import { performanceStatusFamily } from './performance';
import { metres, type Point } from './maps/geo';

/** At most this many days are drawn; a longer tour is windowed around today. */
export const TOUR_MAX_DAYS = 14;
/** Empty days allowed between two days of one tour (a day off on the road). */
export const TOUR_GAP_MAX = 1;
/** How far from today the run is looked for: the feeds read two weeks back (`today − 14`). */
export const TOUR_REACH = TOUR_MAX_DAYS;
/** A guard against a bogus row: a stay or a whole-day date spans at most a year of nights. */
const SPAN_GUARD = 366;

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
  /** Where it is, when the row knows it (a hotel's pin, ADR-270): never guessed. */
  point?: Point | null;
  /** The tour line the row itself names (`line:<id>`); a row without one joins its project's lines without owning them. */
  line?: string | null;
  /** The row it reads (218): the Planner draws the row, not the mark. A hotel night has none. */
  ref?: { of: 'performance' | 'date'; id: string };
  /** The city only, never a title (218): a trip's destination, a show's city; null when no row says it. */
  city?: string | null;
  /** When it starts (epoch ms): a show's start, a timed date's, a trip's first leg; none for a whole day. */
  at?: number | null;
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
  /** The day's place on the map, from a hotel of that city; null when no row says it. */
  point: Point | null;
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
  /**
   * 213b: the tour ended yesterday. The strip stays one more day, every day
   * lived, no day shown (`todayIndex` and `activeIndex` are 0), and says its
   * record instead of «día 3 de 5».
   */
  closed: boolean;
  /** The tour's project (its money lives there). */
  projectId: string | null;
  /**
   * The whole tour is in view: not windowed, and its first day far enough
   * inside what is read that nothing before it could still belong to it.
   * Only then does the record (213b) say totals.
   */
  whole: boolean;
}

/** A tour line, as the page knows it from the lines already read. */
export interface TourLine {
  id: string;
  name: string;
  projectId: string;
}

const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000);
const clean = (s: string | null | undefined) => (s ?? '').trim() || null;
const clock = (iso: string | null | undefined): number | null => {
  const ms = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(ms) ? ms : null;
};
/** A city's name to compare: case and accents folded («València» is «Valencia»). */
export const cityKey = (s: string | null | undefined): string =>
  (s ?? '').trim().normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase();
const same = (a: string | null, b: string | null) => Boolean(a && b && cityKey(a) === cityKey(b));
/** A pin a person wrote: finite, on the globe, and not the empty 0,0. */
function pin(lat: number | null | undefined, lng: number | null | undefined): Point | null {
  if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) return null;
  return { lat, lng };
}

/**
 * Every thing of yours in the rows, by day and by tour. `tourLines` are the
 * lines of kind `tour`; `stays`, the hotel nights read for Hoy.
 */
export function tourMarks(
  input: PulseInputRows,
  opts: {
    tourLines?: readonly TourLine[];
    stays?: readonly Stay[];
    /** 218: the Planner reads what the scope shows, the trips of others too (Hoy reads only yours). */
    everyone?: boolean;
  } = {},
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

  const own = (lineId: string | null | undefined) => (lineId && lineById.has(lineId) ? `line:${lineId}` : null);
  const marks: TourMark[] = [];
  for (const r of pulseRows(input)) {
    const project = r.row.project;
    if (project?.id && project.name && !names.has(`project:${project.id}`)) names.set(`project:${project.id}`, project.name);
    if (r.of === 'performance') {
      const p = r.row;
      const keys = keysOf(p.line_id, project?.id);
      if (keys.length === 0) continue;
      const city = clean(p.city) ?? clean(p.venue?.city);
      marks.push({
        day: p.performed_at.slice(0, 10),
        keys,
        kind: 'performance',
        label: city ?? clean(p.venue_name),
        city,
        ref: { of: 'performance', id: p.id },
        line: own(p.line_id),
        confirmed: performanceStatusFamily(p.status) === 'confirmed',
        at: clock(p.start_at),
      });
      continue;
    }
    const d = r.row;
    if (!opts.everyone && notYourTrip(d, input.me)) continue;
    const keys = keysOf(d.line_id, project?.id);
    if (keys.length === 0) continue;
    const travel = d.kind === 'travel_day' || Boolean(d.stages?.length);
    const kind: TourMark['kind'] = travel ? 'travel' : d.kind === 'day_off' ? 'off' : 'date';
    const city = travel ? (clean(d.destination_city) ?? clean(d.city)) : clean(d.city);
    const label = travel ? city : (city ?? clean(d.title) ?? clean(d.venue_name));
    const ref = { of: 'date' as const, id: d.id };
    const at = d.all_day ? (travel ? clock(timedStages(d)[0]?.depart_at) : null) : clock(d.starts_at);
    const days = dateDays(d, d.venue?.timezone || input.viewerTz);
    for (const day of days) marks.push({ day, keys, kind, label, city, ref, line: own(d.line_id), at: day === days[0] ? at : null });
  }
  for (const s of opts.stays ?? []) {
    const keys = keysOf(null, s.project_id);
    // Each night you sleep there: check-in ≤ day < check-out (a long stay
    // keeps its last nights too: the strip keeps only those near today).
    for (let day = s.check_in, n = 0; day < s.check_out && n < SPAN_GUARD; day = addDaysIso(day, 1), n++) {
      marks.push({ day, keys, kind: 'stay', label: clean(s.city), point: pin(s.lat, s.lng) });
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
  for (let day = first; day <= (last < first ? first : last) && out.length < SPAN_GUARD; day = addDaysIso(day, 1)) out.push(day);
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
  /**
   * The day being lived (`operativeDay`, ADR-270): until 5h it is still
   * yesterday's night, and a tour whose last show was last night is not
   * closed yet. Then, no strip: the closed one waits for the morning.
   */
  living: string = today,
): TourStrip | null {
  const near = marks.filter((m) => Math.abs(dayDiff(m.day, today)) <= TOUR_REACH);
  const byKey = new Map<string, Set<string>>();
  for (const m of near) for (const k of m.keys) byKey.set(k, (byKey.get(k) ?? new Set()).add(m.day));
  // A tour line is a tour only with a day of its own: rows without a line
  // join every tour line of their project, and alone they would make an
  // old line (last winter's) a tour again.
  const owned = new Map<string, Set<string>>();
  for (const m of near) if (m.line) owned.set(m.line, (owned.get(m.line) ?? new Set()).add(m.day));


  // Inside a tour today; else (213b) one that ended yesterday, one day more.
  const yesterday = addDaysIso(today, -1);
  let closed = false;
  let best = bestRun(byKey, owned, today);
  if (!best) {
    if (living < today) return null;
    best = bestRun(byKey, owned, yesterday, true);
    closed = true;
  }
  if (!best) return null;
  const anchor = closed ? yesterday : today;

  // Windowed to TOUR_MAX_DAYS, today in view, leaning forward (what comes).
  let first = best.first;
  let last = best.last;
  // Nothing before the first day could still be the tour: the gap a tour
  // allows, and one day more, all inside what is read.
  const readFrom = addDaysIso(today, -TOUR_REACH);
  let whole = dayDiff(first, readFrom) > TOUR_GAP_MAX;
  if (dayDiff(last, first) >= TOUR_MAX_DAYS) {
    whole = false;
    const back = addDaysIso(anchor, closed ? -(TOUR_MAX_DAYS - 1) : -3);
    first = back > first ? back : first;
    const end = addDaysIso(first, TOUR_MAX_DAYS - 1);
    last = end < last ? end : last;
    const start = addDaysIso(last, -(TOUR_MAX_DAYS - 1));
    if (start < first && start >= best.first) first = start;
  }

  const total = dayDiff(last, first) + 1;
  const key = best.key;
  const mine = near.filter((m) => m.keys.includes(key));
  // A city's pin: a hotel of that city, that night first, else another night.
  const pinned = mine.filter((m) => m.point);
  const pointOf = (day: string, label: string | null): Point | null =>
    (pinned.find((m) => m.day === day && same(m.label, label)) ?? pinned.find((m) => same(m.label, label)))?.point ?? null;
  const days: TourStripDay[] = [];
  for (let i = 0, day = first; i < total; i++, day = addDaysIso(day, 1)) {
    const own = mine.filter((m) => m.day === day);
    const top = own.reduce<TourMark | null>((a, m) => (!a || KIND_WEIGHT[m.kind] > KIND_WEIGHT[a.kind] ? m : a), null);
    const label = top?.label ?? own.find((m) => m.label)?.label ?? null;
    days.push({
      iso: day,
      index: i + 1,
      total,
      label,
      kind: top ? dayKind(top.kind) : 'rest',
      isToday: day === today,
      past: day < today,
      point: pointOf(day, label),
      ...(own.some((m) => m.confirmed) ? { confirmed: true } : {}),
    });
  }
  const todayIndex = days.findIndex((d) => d.isToday) + 1;
  const projectKey = mine.flatMap((m) => m.keys).find((k) => k.startsWith('project:'));
  // Does the run go on after the last day drawn? Read on every mark, not
  // only the near ones: a tour of three weeks is not over on day 14.
  const beyond = marks.some((m) => m.keys.includes(key) && m.day > last && dayDiff(m.day, last) <= TOUR_GAP_MAX + 1);
  const strip: TourStrip = {
    key,
    name: names.get(key) ?? null,
    days,
    total,
    todayIndex,
    activeIndex: todayIndex,
    closed,
    projectId: projectKey ? projectKey.slice('project:'.length) : null,
    whole,
    ...(beyond ? { beyond } : {}),
  };
  return focusTourDay(strip, focus);
}

/**
 * The longest run of two marked days or more holding `day` (or, `ending`,
 * ending on it). A line's run needs one day of its own (`owned`).
 */
function bestRun(byKey: ReadonlyMap<string, Set<string>>, owned: ReadonlyMap<string, Set<string>>, day: string, ending = false) {
  let best: { key: string; first: string; last: string; marked: number } | null = null;
  for (const [key, set] of byKey) {
    const run = runAround([...set].sort(), day);
    if (!run || run.marked < 2 || (ending && run.last !== day)) continue;
    if (key.startsWith('line:') && ![...(owned.get(key) ?? [])].some((d) => d >= run.first && d <= run.last)) continue;
    const span = dayDiff(run.last, run.first);
    const bestSpan = best ? dayDiff(best.last, best.first) : -1;
    const better =
      !best ||
      span > bestSpan ||
      (span === bestSpan && run.marked > best.marked) ||
      (span === bestSpan && run.marked === best.marked && key.startsWith('line:') && !best.key.startsWith('line:'));
    if (better) best = { key, ...run };
  }
  return best;
}

/** The strip with `iso` as the day the piece shows; a day outside it is today. */
export function focusTourDay(strip: TourStrip, iso: string | null): TourStrip {
  if (strip.closed) return strip;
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
  if (strip.closed) return null;
  const day = strip.days.find((d) => d.iso === selected);
  return day && !day.isToday && !day.past ? day.iso : null;
}

/** The day `delta` steps from the active one, clamped to the strip (arrow keys). */
export function stepTourDay(strip: TourStrip, delta: number): string {
  const i = Math.min(strip.total, Math.max(1, strip.activeIndex + delta));
  return strip.days[i - 1].iso;
}

/* ── 213 · LA GIRA COMO TRAZO ──────────────────────────────────────────────
   A metro line over the strip: the cities in order, lived in full ink, what
   is left dotted, today a ring. With every city pinned (a hotel's lat/lng),
   they sit where they are, normalised into the line's box; one city without
   a pin and the line is straight, its stops evenly apart: in order rather
   than invented. Distances are as the crow flies (haversine), so always said
   as an estimate («unos 300 km»). */

/** The trace's box is this many times wider than tall (the CSS draws it so). */
export const TRACE_ASPECT = 6;

export type TraceStopState = 'done' | 'today' | 'ahead';

export interface TraceStop {
  label: string;
  /** Its first and last day on the strip (a stop runs until the next one starts). */
  first: string;
  last: string;
  point: Point | null;
  state: TraceStopState;
  /** Where to draw it, 0..1 across and down the box. */
  x: number;
  y: number;
  /**
   * Its name is drawn: the first stop, the last and today's (the pills say
   * the rest), one name per spot (a city the tour comes back to).
   */
  named: boolean;
  /** The name hangs from the dot inward: at the left edge it starts there, at the right it ends there. */
  anchor: 'start' | 'middle' | 'end';
  /** The name above the dot (its legs run below it), else below. */
  up: boolean;
}

export interface TourJump {
  from: string;
  to: string;
  /** Kilometres, rounded as an estimate; null without both pins. */
  km: number | null;
}

export interface TourTrace {
  stops: TraceStop[];
  /** True when the stops sit on their coordinates; false, a straight line. */
  geo: boolean;
  /**
   * Between stop i and i+1: lived (full ink) or still to come (dotted), and
   * how many times that same stretch was already drawn (A → B → A): each
   * time again, a slight curve to one side, so it never hides the other.
   */
  legs: { done: boolean; bend: number }[];
  /** The day shown's jump: the one it arrives by, else the next one. */
  jump: TourJump | null;
  /** The whole tour, only when every city is pinned. */
  km: number | null;
}

/** «unos 300 km»: to five under a hundred, to ten above; under five, nothing worth saying. */
export function roundKm(m: number): number | null {
  const km = m / 1000;
  if (km < 5) return null;
  const step = km < 100 ? 5 : 10;
  return Math.round(km / step) * step;
}

/** The trace of a strip, or null with fewer than two places to join. */
export function tourTrace(strip: TourStrip): TourTrace | null {
  const raw: Omit<TraceStop, 'state' | 'x' | 'y' | 'named' | 'anchor' | 'up'>[] = [];
  /** Rest days before the first place: they belong to it (a tour that opens on a day off). */
  let lead: string | null = null;
  for (const d of strip.days) {
    const prev = raw[raw.length - 1];
    // A rest day is no place of its own (a day off's label is its title);
    // it stays where the last place was, and lends it a pin only of that city.
    if (prev && (!d.label || d.kind === 'rest' || same(prev.label, d.label))) {
      prev.last = d.iso;
      if (same(prev.label, d.label)) prev.point ??= d.point;
      continue;
    }
    if (!d.label || d.kind === 'rest') {
      lead ??= d.iso;
      continue;
    }
    raw.push({ label: d.label, first: lead ?? d.iso, last: d.iso, point: d.point });
    lead = null;
  }
  if (raw.length < 2) return null;

  const today = strip.closed ? null : (strip.days[strip.todayIndex - 1]?.iso ?? null);
  const state = (s: { first: string; last: string }): TraceStopState =>
    !today || s.last < today ? 'done' : s.first <= today ? 'today' : 'ahead';

  const points = raw.map((s) => s.point);
  const pinnedAll = points.every((p): p is Point => p !== null);
  const at = pinnedAll ? placeOnBox(points as Point[]) : null;
  const stops: TraceStop[] = raw.map((s, i) => ({
    ...s,
    state: state(s),
    x: at ? at[i].x : i / (raw.length - 1),
    y: at ? at[i].y : 0.5,
    named: false,
    anchor: 'middle',
    up: false,
  }));

  // One name per spot, first and last and today's: today first, then what
  // is left, then what was lived.
  const spot = (s: TraceStop) => `${Math.round(s.x * 100)}:${Math.round(s.y * 100)}`;
  const rank: Record<TraceStopState, number> = { today: 0, ahead: 1, done: 2 };
  const wanted = stops.filter((s, i) => i === 0 || i === stops.length - 1 || s.state === 'today');
  const taken = new Set<string>();
  for (const s of [...wanted].sort((a, b) => rank[a.state] - rank[b.state])) {
    if (taken.has(spot(s))) continue;
    taken.add(spot(s));
    s.named = true;
  }
  stops.forEach((s, i) => {
    s.anchor = s.x <= 0.1 ? 'start' : s.x >= 0.9 ? 'end' : 'middle';
    // Up when its legs run below it; level or above, the name goes below.
    const near = [stops[i - 1], stops[i + 1]].filter((n): n is TraceStop => Boolean(n));
    const below = near.reduce((sum, n) => sum + (n.y - s.y), 0);
    s.up = below > 0.05;
  });

  const seen = new Map<string, number>();
  const legs = stops.slice(1).map((s, i) => {
    const a = spot(stops[i]);
    const b = spot(s);
    const pair = a < b ? `${a}|${b}` : `${b}|${a}`;
    const bend = seen.get(pair) ?? 0;
    seen.set(pair, bend + 1);
    return { done: strip.closed || (today !== null && s.first <= today), bend };
  });
  const leg = (a: TraceStop, b: TraceStop) => (a.point && b.point ? metres(a.point, b.point) : null);

  let jump: TourJump | null = null;
  const shown = strip.closed ? null : strip.days[strip.activeIndex - 1]?.iso;
  const k = shown ? stops.findIndex((s) => s.first <= shown && shown <= s.last) : -1;
  if (k >= 0) {
    const [a, b] = stops[k].first === shown && k > 0 ? [stops[k - 1], stops[k]] : k < stops.length - 1 ? [stops[k], stops[k + 1]] : [null, null];
    if (a && b) {
      const m = leg(a, b);
      jump = { from: a.label, to: b.label, km: m === null ? null : roundKm(m) };
    }
  }
  const total = pinnedAll ? stops.slice(1).reduce((sum, s, i) => sum + (leg(stops[i], s) ?? 0), 0) : null;
  return { stops, geo: at !== null, legs, jump, km: total === null ? null : roundKm(total) };
}

/**
 * Pins into the box, one scale for both axes (the shape is the real one),
 * centred; null when they all sit on one spot. Longitude is narrowed by the
 * cosine of the mean latitude, so a degree east is as long as one north.
 */
function placeOnBox(points: readonly Point[]): { x: number; y: number }[] | null {
  const lat0 = (points.reduce((s, p) => s + p.lat, 0) / points.length) * (Math.PI / 180);
  const xy = points.map((p) => ({ x: p.lng * Math.cos(lat0), y: -p.lat }));
  const xs = xy.map((p) => p.x);
  const ys = xy.map((p) => p.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const span = Math.max((x1 - x0) / TRACE_ASPECT, y1 - y0);
  if (span < 1e-6) return null;
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const unit = (v: number) => Math.min(1, Math.max(0, v));
  return xy.map((p) => ({ x: unit(0.5 + (p.x - cx) / (span * TRACE_ASPECT)), y: unit(0.5 + (p.y - cy) / span) }));
}

/**
 * 213b · the tour's record, said the day after: days, cities, and the
 * kilometres when every city is pinned. A tour longer than what is read
 * (`whole` false) says only that it lasted at least that long: no total it
 * cannot vouch for.
 */
export interface TourRecord {
  days: number;
  cities: number;
  km: number | null;
  whole: boolean;
}

export function tourRecord(strip: TourStrip, trace: TourTrace | null = tourTrace(strip)): TourRecord {
  const cities = new Set(strip.days.filter((d) => d.kind !== 'rest' && d.label).map((d) => cityKey(d.label)));
  return { days: strip.total, cities: cities.size, km: trace?.km ?? null, whole: strip.whole };
}

/** One fact of the record, for the page to say: an i18n key and its number. */
export type TourRecordFact = { key: 'hoy.tour_record_days' | 'hoy.tour_record_days_min' | 'hoy.tour_record_city_one' | 'hoy.tour_record_cities' | 'hoy.tour_record_km'; n: number };

/** «5 días, 4 ciudades, unos 640 km»; nothing of what is zero, and only the days when the tour is longer than what is read. */
export function tourRecordFacts(r: TourRecord): TourRecordFact[] {
  if (!r.whole) return [{ key: 'hoy.tour_record_days_min', n: r.days }];
  const out: TourRecordFact[] = [{ key: 'hoy.tour_record_days', n: r.days }];
  if (r.cities > 0) out.push({ key: r.cities === 1 ? 'hoy.tour_record_city_one' : 'hoy.tour_record_cities', n: r.cities });
  if (r.km !== null) out.push({ key: 'hoy.tour_record_km', n: r.km });
  return out;
}

/**
 * 213b · the closed tour's door: its bolos still to close (`open`, the
 * money's own rule), those of its project whose last performance fell on
 * one of its days; a tour line counts only its own bolos and those without
 * a line (the trip of a tour rarely carries it).
 */
export function tourBolosToClose<B extends { project?: { id: string } | null; line_id?: string | null; last_performed_at?: string | null }>(
  strip: TourStrip,
  bolos: readonly B[],
  open: (b: B) => boolean,
): B[] {
  if (!strip.projectId) return [];
  const line = strip.key.startsWith('line:') ? strip.key.slice('line:'.length) : null;
  const first = strip.days[0]?.iso ?? '';
  const last = strip.days[strip.days.length - 1]?.iso ?? '';
  return bolos.filter((b) => {
    const day = b.last_performed_at?.slice(0, 10);
    if (line && b.line_id && b.line_id !== line) return false;
    return b.project?.id === strip.projectId && Boolean(day && day >= first && day <= last) && open(b);
  });
}

/* ── 218 · LA GIRA EN EL PLANIFICADOR (ADR-332 § 1 y § 2) ─────────────────
   The same rule, over a whole period and over what the scope shows (the
   page reads `tourMarks(…, { everyone: true })` with no person axis): a
   tour line's days, else its project's, with at most `TOUR_GAP_MAX` empty
   days between them. Read over a season instead of around today, three
   things tighten, so the season does not chain into one tour:
   - A ROW WITHOUT A LINE joins a tour line's run only inside its days (and
     the trip of the eve or of the morning after); it never lengthens it.
     Over a season, the rows without a line (a meeting at home, a show of
     its own) chained a whole winter into one tour.
   - A TOUR HAS A PERFORMANCE and two days with something (a trip, a show, a
     date); a day off or a hotel night is continuity, never its first or
     last day. Rehearsals at home or a residency are no tour.
   - WITHOUT A TOUR LINE, TWO CITIES (the coordinator, 03-12): two days of one
     show in one city (the Grec, 10 and 11 July) are a ficha of two days, not
     a tour; a run of the project is a tour only when it goes somewhere else.
   - ONE TOUR PER ROW: a line's run takes its rows first; the project's run
     (no tour line, or rows no line run took) only what is left.
   Inside, a stop is a city (`cityKey`): the days in a row there, one ficha
   even with two things or two shows a day; between stops, the trips. */

/** The trips of one day to one place (two vans to Zaragoza are one leg). */
export interface TourLeg {
  t: 'leg';
  day: string;
  /** Where to; null when no row says it. */
  to: string | null;
  marks: TourMark[];
}

/** A city: the days in a row there (`first`…`last`), one ficha whatever they hold. */
export interface TourStop {
  t: 'stop';
  /** The city; null when no row says it (a day off before any city). */
  city: string | null;
  first: string;
  last: string;
  /** What it holds, by day; no trips (those are legs). */
  marks: TourMark[];
  /** A loose ficha only (225): the trips to this very city on one of its days, a row of their day, not a piece behind it. */
  trips?: TourLeg[];
}

export type TourPart = TourStop | TourLeg;

export interface PlanTour {
  t: 'tour';
  /** `line:<id>` or `project:<id>`. */
  key: string;
  /** The tour line's name, else the project's. */
  name: string | null;
  projectId: string | null;
  first: string;
  last: string;
  /** Stops and legs in the order they are lived. */
  parts: TourPart[];
  /** The cities of its stops, in order, each once per visit (a city it comes back to is said again). */
  cities: string[];
  marks: TourMark[];
}

/** One thing of the period: a tour, or a stop or a trip of no tour. */
export type PlanEntry = PlanTour | TourPart;

export interface PlanTours {
  tours: PlanTour[];
  /** What is no tour's: stops (one city, its days in a row, one project) and trips. */
  loose: TourPart[];
  /** Tours and loose parts together, by their first day. */
  entries: PlanEntry[];
}

const ACTIVE: ReadonlySet<TourMark['kind']> = new Set(['performance', 'travel', 'date']);
const projectKeyOf = (m: TourMark) => m.keys.find((k) => k.startsWith('project:')) ?? null;
const sortedDays = (ms: readonly TourMark[]) => [...new Set(ms.map((m) => m.day))].sort();

/** Sorted days split where more than `TOUR_GAP_MAX` empty days fall between two. */
function splitRuns(days: readonly string[]): string[][] {
  const runs: string[][] = [];
  for (const d of days) {
    const run = runs[runs.length - 1];
    if (run && dayDiff(d, run[run.length - 1]) <= TOUR_GAP_MAX + 1) run.push(d);
    else runs.push([d]);
  }
  return runs;
}

/** The run's span with its continuity trimmed off its ends, or null when it is no tour. */
function tourSpan(ms: readonly TourMark[]): { first: string; last: string } | null {
  const active = ms.filter((m) => ACTIVE.has(m.kind));
  const days = sortedDays(active);
  if (days.length < 2 || !active.some((m) => m.kind === 'performance')) return null;
  return { first: days[0], last: days[days.length - 1] };
}

/** The first day a part holds. */
export const partFirst = (p: PlanEntry): string => (p.t === 'leg' ? p.day : p.first);
/** The last day a part holds. */
export const partLast = (p: PlanEntry): string => (p.t === 'leg' ? p.day : p.last);

/** Stops and legs of a run of marks, in the order they are lived. */
function tourParts(ms: readonly TourMark[]): TourPart[] {
  const parts: TourPart[] = [];
  let here: string | null = null;
  const toStop = (city: string | null, day: string, marks: TourMark[]) => {
    const last = parts[parts.length - 1];
    if (last?.t === 'stop' && cityKey(last.city) === cityKey(city)) {
      last.last = day;
      last.marks.push(...marks);
    } else parts.push({ t: 'stop', city, first: day, last: day, marks: [...marks] });
    here = city ?? here;
  };
  type Step = { leg: boolean; city: string | null; marks: TourMark[]; at: number | null };
  const earliest = (marks: readonly TourMark[]) => marks.reduce<number | null>((a, m) => (m.at == null ? a : a == null ? m.at : Math.min(a, m.at)), null);
  for (const day of sortedDays(ms)) {
    const today = ms.filter((m) => m.day === day);
    const byCity = new Map<string, TourMark[]>();
    for (const m of today.filter((x) => x.kind !== 'travel')) {
      const k = cityKey(m.city ?? here);
      byCity.set(k, [...(byCity.get(k) ?? []), m]);
    }
    const cityOf = (k: string) => byCity.get(k)?.find((m) => m.city)?.city ?? here;
    const stopStep = (k: string): Step => {
      const marks = byCity.get(k)!;
      const city = cityOf(k);
      byCity.delete(k);
      return { leg: false, city, marks, at: earliest(marks) };
    };
    // Without hours: where you already are first (the last show before the
    // trip), then each trip, those arriving where something happens that
    // day first, what happens there after its trip; a city reached with no
    // trip written, last.
    const steps: Step[] = [];
    const hereKey = cityKey(here);
    if (byCity.has(hereKey)) steps.push(stopStep(hereKey));
    const legs = new Map<string, TourMark[]>();
    for (const m of today.filter((x) => x.kind === 'travel')) legs.set(cityKey(m.city), [...(legs.get(cityKey(m.city)) ?? []), m]);
    const order = [...legs.keys()].sort((a, b) => Number(byCity.has(b)) - Number(byCity.has(a)));
    for (const k of order) {
      const marks = legs.get(k)!;
      const leg: Step = { leg: true, city: marks.find((m) => m.city)?.city ?? null, marks, at: earliest(marks) };
      steps.push(leg);
      if (byCity.has(k)) {
        const stop = stopStep(k);
        // What happens where a trip arrives comes after that trip.
        steps.push({ ...stop, at: stop.at != null && leg.at != null ? Math.max(stop.at, leg.at) : stop.at });
      }
    }
    for (const k of [...byCity.keys()]) steps.push(stopStep(k));
    // With every hour known, the hours order the day (a morning trip before
    // the evening show of the city you left); ties keep the order above.
    if (steps.length > 1 && steps.every((x) => x.at != null)) steps.sort((a, b) => a.at! - b.at!);
    for (const x of steps) {
      if (!x.leg) toStop(x.city, day, x.marks);
      else {
        parts.push({ t: 'leg', day, to: x.city, marks: x.marks });
        here = x.city ?? here;
      }
    }
  }
  return parts;
}

/**
 * What no tour took: a stop per city and day (two shows of two projects in
 * one city, one ficha), its days in a row while it is one project's; a trip
 * per day and place.
 */
function looseParts(ms: readonly TourMark[]): TourPart[] {
  const parts: TourPart[] = [];
  const open = new Map<string, { stop: TourStop; project: string | null }>();
  for (const day of sortedDays(ms)) {
    const today = ms.filter((m) => m.day === day);
    const legs = new Map<string, TourMark[]>();
    for (const m of today.filter((x) => x.kind === 'travel')) legs.set(cityKey(m.city), [...(legs.get(cityKey(m.city)) ?? []), m]);
    for (const marks of legs.values()) parts.push({ t: 'leg', day, to: marks.find((m) => m.city)?.city ?? null, marks });
    const byCity = new Map<string, TourMark[]>();
    for (const m of today.filter((x) => x.kind !== 'travel')) {
      const k = cityKey(m.city ?? m.label);
      byCity.set(k, [...(byCity.get(k) ?? []), m]);
    }
    for (const [k, marks] of byCity) {
      const projects = new Set(marks.map(projectKeyOf));
      const project = projects.size === 1 ? [...projects][0]! : null;
      const prev = open.get(k);
      if (prev && project && prev.project === project && dayDiff(day, prev.stop.last) === 1) {
        prev.stop.last = day;
        prev.stop.marks.push(...marks);
        continue;
      }
      const stop: TourStop = { t: 'stop', city: marks.find((m) => m.city)?.city ?? null, first: day, last: day, marks: [...marks] };
      open.set(k, { stop, project });
      parts.push(stop);
    }
  }
  return absorbTrips(parts);
}

/** A trip to the city of a loose ficha, on one of its days, is a row of that ficha (225): one ficha per city, nothing behind it. */
function absorbTrips(parts: TourPart[]): TourPart[] {
  return parts.filter((p) => {
    if (p.t !== 'leg') return true;
    const host = parts.find((s): s is TourStop => s.t === 'stop' && same(s.city, p.to) && s.first <= p.day && p.day <= s.last);
    if (!host) return true;
    host.trips = [...(host.trips ?? []), p];
    return false;
  });
}

/**
 * The tours of a period and what is no tour's (ADR-332 § 1): the Agenda's
 * three distances, the Month's strip, the Route and the Season read this.
 * `marks` are `tourMarks(…, { everyone: true })` of the rows on screen;
 * hotel nights are left out (continuity only, and the Planner reads none).
 */
export function planTours(marks: readonly TourMark[], names: ReadonlyMap<string, string> = new Map()): PlanTours {
  const pool = marks.filter((m) => m.kind !== 'stay');
  const claimed = new Set<TourMark>();
  const tours: PlanTour[] = [];
  const make = (key: string, ms: TourMark[]) => {
    for (const m of ms) claimed.add(m);
    const days = sortedDays(ms);
    const parts = tourParts(ms);
    const cities: string[] = [];
    // A city once per visit: Barcelona, Zaragoza and Barcelona again is a round trip, said so.
    for (const p of parts) if (p.t === 'stop' && p.city && cityKey(cities[cities.length - 1]) !== cityKey(p.city)) cities.push(p.city);
    const project = ms.map(projectKeyOf).find(Boolean) ?? null;
    tours.push({
      t: 'tour',
      key,
      name: names.get(key) ?? null,
      projectId: project ? project.slice('project:'.length) : null,
      first: days[0],
      last: days[days.length - 1],
      parts,
      cities,
      marks: ms,
    });
  };

  // 1 · The tour lines, on their own days; the rows without a line join inside.
  const byLine = new Map<string, TourMark[]>();
  for (const m of pool) if (m.line) byLine.set(m.line, [...(byLine.get(m.line) ?? []), m]);
  const lineRuns: { key: string; first: string; last: string; own: TourMark[] }[] = [];
  for (const [key, own] of byLine) {
    for (const run of splitRuns(sortedDays(own))) {
      const inRun = own.filter((m) => m.day >= run[0] && m.day <= run[run.length - 1]);
      const span = tourSpan(inRun);
      if (span) lineRuns.push({ key, ...span, own: inRun.filter((m) => m.day >= span.first && m.day <= span.last) });
    }
  }
  lineRuns.sort((a, b) => (a.first < b.first ? -1 : a.first > b.first ? 1 : 0));
  for (const r of lineRuns) {
    const eve = addDaysIso(r.first, -1);
    const after = addDaysIso(r.last, 1);
    const joined = pool.filter(
      (m) =>
        !m.line &&
        !claimed.has(m) &&
        m.keys.includes(r.key) &&
        ((m.day >= r.first && m.day <= r.last) || (m.kind === 'travel' && (m.day === eve || m.day === after))),
    );
    make(r.key, [...r.own.filter((m) => !claimed.has(m)), ...joined]);
  }

  // 2 · The project, with what no line took.
  const byProject = new Map<string, TourMark[]>();
  for (const m of pool) {
    const k = projectKeyOf(m);
    if (k && !claimed.has(m)) byProject.set(k, [...(byProject.get(k) ?? []), m]);
  }
  for (const [key, ms] of byProject) {
    for (const run of splitRuns(sortedDays(ms))) {
      const inRun = ms.filter((m) => m.day >= run[0] && m.day <= run[run.length - 1]);
      const span = tourSpan(inRun);
      if (!span) continue;
      const inSpan = inRun.filter((m) => m.day >= span.first && m.day <= span.last);
      const cities = new Set(inSpan.filter((m) => m.kind !== 'travel' && m.city).map((m) => cityKey(m.city)));
      if (cities.size >= 2) make(key, inSpan);
    }
  }

  tours.sort((a, b) => (a.first < b.first ? -1 : a.first > b.first ? 1 : 0));
  const loose = looseParts(pool.filter((m) => !claimed.has(m)));
  const entries: PlanEntry[] = [...tours, ...loose].sort((a, b) => {
    const [x, y] = [partFirst(a), partFirst(b)];
    return x < y ? -1 : x > y ? 1 : 0;
  });
  return { tours, loose, entries };
}
