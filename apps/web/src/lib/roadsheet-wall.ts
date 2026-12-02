/**
 * THE DRESSING-ROOM SCREEN (214): the public road sheet's day, read from two
 * metres on a tablet left on the stand. What has gone by, what is under way,
 * what comes next and in how many minutes. The points and the «now» line are
 * the sheet's own (`roadsheetDay`, `nowLineIndex`), the countdown is Ahora's
 * (`minutesTo`): this only says which point is which. Pure and clock free;
 * `RoadsheetWall.svelte` words and draws.
 *
 * It lives on the public sheet, which the whole crew already sees: it does
 * not reopen Ahora inside Hoy (ADR-202 § 5) and shows nothing the sheet does
 * not.
 */

import { minutesTo } from './ahora';
import { dayKeyInTz } from './planner';
import { nowLineIndex, type RoadsheetDayPoint } from './roadsheet-day';

export interface WallView {
  /** How many points have gone by: `points[0..past)` dim. */
  past: number;
  /** The point under way, if one is: started, and its end not come. */
  current: number | null;
  /** The next point still ahead, if any. */
  next: number | null;
  /** Minutes to `next`, rounded up; only on the sheet's day (not days ahead). */
  minutes: number | null;
}

/** Moments that close the day at an instant: they are never «under way». */
const CLOSERS = new Set(['wrap', 'curfew']);

/** Where a point's time ends, when somebody wrote it: a moment's end, a stage's arrival. */
function endOf(p: RoadsheetDayPoint): string | null {
  if (p.of === 'moment') return p.ends_at;
  return p.stage.arrive_at ?? null;
}

/**
 * Which point is which at `now`, on the venue's clock `tz`.
 *
 * UNDER WAY is the last point started, while it lasts: until the end
 * somebody wrote («Comida 14–15h»), else until the next point (the sheet's
 * rule, as the pulse reads it), and the last one until the day ends. A wrap
 * or a curfew is an instant, never under way.
 *
 * Before the sheet's day nothing is past and the first point is next, with
 * no countdown (it is days away, the eyebrow says so). After it, all is past.
 */
export function wallView(points: readonly RoadsheetDayPoint[], now: Date, tz: string): WallView {
  if (points.length === 0) return { past: 0, current: null, next: null, minutes: null };
  const line = nowLineIndex(points, now, tz);
  if (line === null) {
    const before = now.getTime() < Date.parse(points[0]!.at);
    return before
      ? { past: 0, current: null, next: 0, minutes: null }
      : { past: points.length, current: null, next: null, minutes: null };
  }
  const next = line < points.length ? line : null;
  const last = line - 1;
  let current: number | null = null;
  if (last >= 0) {
    const p = points[last]!;
    const closer = p.of === 'moment' && p.key !== null && CLOSERS.has(p.key);
    const end = endOf(p);
    const lasts = end
      ? now.getTime() < Date.parse(end)
      : next !== null || dayKeyInTz(now.toISOString(), tz) === dayKeyInTz(p.at, tz);
    if (!closer && lasts) current = last;
  }
  return {
    past: line,
    current,
    next,
    minutes: next !== null ? minutesTo(points[next]!.at, now) : null,
  };
}

/**
 * THE SCREEN'S DAY: the sheet's points from the show's day on (its night past
 * midnight, a return the morning after). What came the days before, the trip
 * that brought the company there, stays on the sheet: on the stand it would
 * only push the day down the screen.
 */
export function wallPoints(points: readonly RoadsheetDayPoint[], day: string, tz: string): RoadsheetDayPoint[] {
  return points.filter((p) => dayKeyInTz(p.at, p.of === 'stage' ? p.tz || tz : tz) >= day);
}

/** The `?pared=1` that opens the screen; shared as is, so it is the link. */
export const WALL_PARAM = 'pared';

export function isWall(params: URLSearchParams): boolean {
  return params.get(WALL_PARAM) === '1';
}
