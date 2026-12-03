/**
 * THE DRESSING-ROOM SCREEN (214): the public road sheet's day, read from two
 * metres on a tablet left on the stand. What has gone by, what is under way,
 * what comes next and in how many minutes. The points are the sheet's own
 * (`roadsheetDay`), the countdown is Ahora's (`minutesTo`): this only says
 * which point is which. Pure and clock free; `RoadsheetWall.svelte` words and
 * draws.
 *
 * Every hour on the screen is the venue's: the clock, the rows, the filter of
 * the day and the window it is live in all read one zone (review 10).
 *
 * It lives on the public sheet: it does not reopen Ahora inside Hoy (ADR-202
 * § 5) and shows nothing the sheet does not. Its own link, the `wall` role
 * (ADR-329), carries the running order, the show and the venue and nothing
 * else.
 */

import { minutesTo } from './ahora';
import { wallClockToInstant } from './datetime';
import { addDaysIso, dayKeyInTz } from './planner';
import { roadsheetDay, type RoadsheetDayPoint } from './roadsheet-day';
import { NIGHT_ENDS_HOUR, operativeDay } from './stay';
import { shareExpired, type Roadsheet } from './roadsheet';

export interface WallView {
  /** How many points have started: the «now» line sits before `points[started]`. */
  started: number;
  /** The points under way, in order: started, and their time not over. */
  live: number[];
  /** The one the head says «Ahora» of: the latest started of `live`. */
  current: number | null;
  /** The next point still ahead, if any. */
  next: number | null;
  /** Minutes to `next`, rounded up; only on the screen's day (not days ahead). */
  minutes: number | null;
}

const EMPTY: WallView = { started: 0, live: [], current: null, next: null, minutes: null };

/** Moments that close the day at an instant: they are never «under way». */
const CLOSERS = new Set(['wrap', 'curfew']);

/** Where a point's time ends, when somebody wrote it: a moment's end, a stage's arrival. */
function endOf(p: RoadsheetDayPoint): string | null {
  if (p.of === 'moment') return p.ends_at;
  return p.stage.arrive_at ?? null;
}

/** The instant the operative day of `iso` ends on `tz`'s clock: 5h the morning after (ADR-270). */
function nightEnds(iso: string, tz: string): number {
  const morning = addDaysIso(operativeDay(new Date(iso), tz), 1);
  const at = wallClockToInstant(`${morning}T${String(NIGHT_ENDS_HOUR).padStart(2, '0')}:00`, tz);
  return at ? Date.parse(at) : Number.POSITIVE_INFINITY;
}

/**
 * Which point is which at `now`, on the venue's clock `tz`; `day` is the
 * show's day (`performed_at`).
 *
 * UNDER WAY is every point started whose time is not over, so two at the
 * same hour, or a «Prensa» inside a lunch, are both live (review 13): until
 * the end somebody wrote («Comida 14–15h»); else until the next point that
 * starts later; and never past the night's end (5h, `NIGHT_ENDS_HOUR`), so a
 * dinner without an end is not «Ahora» at 7h the morning after (review 1). A
 * wrap or a curfew is an instant, never under way.
 *
 * THE SCREEN'S WINDOW is the operative days from the show's (or the first
 * point's, if earlier) to the last point's end: a show at 0h30 counts down
 * from the evening before, a show from 23h to 0h30 is still under way at 0h10
 * (review 4). Before it nothing is past and the first point is next, with no
 * countdown (it is days away, the eyebrow says so). After it, all is past.
 */
export function wallView(points: readonly RoadsheetDayPoint[], now: Date, tz: string, day?: string): WallView {
  if (points.length === 0) return EMPTY;
  const t = now.getTime();
  const today = operativeDay(now, tz);
  const firstDay = operativeDay(new Date(points[0]!.at), tz);
  const from = day && day < firstDay ? day : firstDay;
  let to = from;
  for (const p of points) {
    const end = endOf(p);
    const d = operativeDay(new Date(end && Date.parse(end) > Date.parse(p.at) ? end : p.at), tz);
    if (d > to) to = d;
  }
  if (today < from) return { ...EMPTY, next: 0 };
  if (today > to) return { ...EMPTY, started: points.length };

  const ahead = points.findIndex((p) => Date.parse(p.at) > t);
  const started = ahead === -1 ? points.length : ahead;
  const live: number[] = [];
  for (let i = 0; i < started; i++) {
    const p = points[i]!;
    if (p.of === 'moment' && p.key !== null && CLOSERS.has(p.key)) continue;
    if (wallEnd(points, i, tz) > t) live.push(i);
  }
  const next = ahead === -1 ? null : ahead;
  return {
    started,
    live,
    current: live.length ? live[live.length - 1]! : null,
    next,
    minutes: next !== null ? minutesTo(points[next]!.at, now) : null,
  };
}

/** The instant point `i` stops being under way (see `wallView`). */
function wallEnd(points: readonly RoadsheetDayPoint[], i: number, tz: string): number {
  const p = points[i]!;
  const start = Date.parse(p.at);
  const written = endOf(p);
  if (written && Date.parse(written) > start) return Date.parse(written);
  const night = nightEnds(p.at, tz);
  const later = points.find((q) => Date.parse(q.at) > start);
  return later ? Math.min(Date.parse(later.at), night) : night;
}

/** Whether point `i` has gone by: started and no longer under way. */
export function wallPast(view: WallView, i: number): boolean {
  return i < view.started && !view.live.includes(i);
}

/**
 * THE ROWS THAT FIT (review 7): nobody scrolls a screen on a stand, so what
 * has gone by folds, all but the last of it, kept as context. What is under
 * way and what is to come always show. `folded` says how many went.
 */
export function wallRows(view: WallView, count: number): { shown: number[]; folded: number } {
  const past = Array.from({ length: count }, (_, i) => i).filter((i) => wallPast(view, i));
  const keep = past.length ? past[past.length - 1]! : -1;
  const shown = Array.from({ length: count }, (_, i) => i).filter((i) => !wallPast(view, i) || i === keep);
  return { shown, folded: count - shown.length };
}

/**
 * THE SCREEN'S DAY: the sheet's points from the show's day on, on the venue's
 * clock (its night past midnight, a return the morning after). What came the
 * days before, the trip that brought the company there, stays on the sheet:
 * on the stand it would only push the day down the screen.
 */
export function wallPoints(points: readonly RoadsheetDayPoint[], day: string, tz: string): RoadsheetDayPoint[] {
  return points.filter((p) => dayKeyInTz(p.at, tz) >= day);
}

/** The screen's points for a sheet: one rule for the door and the screen (review 12). */
export function wallDay(sheet: Pick<Roadsheet, 'schedule' | 'travel' | 'performed_at'>, tz: string): RoadsheetDayPoint[] {
  return wallPoints(roadsheetDay(sheet), sheet.performed_at.slice(0, 10), tz);
}

/** A read that says the link no longer opens: revoked or expired (404, 403, as `loadFailKind`), or gone (410). The network failing is not it. */
export function wallLinkGone(err: unknown): boolean {
  const status = (err as { status?: unknown } | null)?.status;
  return status === 404 || status === 403 || status === 410;
}

/** How long the screen waits between two reads of the sheet while it shows (review 3). */
export const WALL_REFRESH_MS = 2 * 60_000;

/** The minute the clock turns next, from `now`: the tick lands on it (review 15). */
export function msToNextMinute(now: Date): number {
  return 60_000 - (now.getTime() % 60_000);
}

/**
 * A countdown's figures held to their units, and nothing else (review 11):
 * «en 1 h 20 min» breaks only between «en» and «1 h», never inside «20 min»,
 * and «d'aquí a 50 min» still wraps where Catalan needs it to.
 */
export function glueUnits(text: string): string {
  return text.replace(/(\d+) (?=\S)/g, '$1\u00a0');
}

/** The `?pared=1` that opens the screen from a role link. */
export const WALL_PARAM = 'pared';

/** The road sheet role whose link is the screen alone (ADR-329). */
export const WALL_ROLE = 'wall';

export function isWall(params: URLSearchParams): boolean {
  return params.get(WALL_PARAM) === '1';
}

/**
 * WHICH LINKS SHOW THE SCREEN (ADR-329, review 14). The screen's own link
 * (`wall`) is always the screen, with no sheet behind it. A role link may open
 * it with `?pared=1` and go back to its sheet. A personal link never: on a
 * shared tablet it would show that person's phones, hotel and «Llego tarde».
 */
export function wallMode(role: string | null | undefined, personal: boolean, pared: boolean): 'own' | 'from-sheet' | null {
  if (role === WALL_ROLE) return 'own';
  return !personal && pared ? 'from-sheet' : null;
}

/** What the public sheet's answer says about its link, as `wallMode` reads it. */
type WallRead = { roadsheet: { role?: string | null }; holder?: unknown };

/**
 * HOW OFTEN THE PUBLIC SHEET READS AGAIN: every two minutes while it is the
 * screen, never as a sheet in a hand, and never again once the link is gone
 * (review v2 8: a withdrawn link has nothing more to say). `pared` is the
 * address's `?pared=1`, given where the query's options are made, so going
 * from the sheet to the screen renews them and starts the refresh (review v2
 * 2: read inside the callback, the change of address went unseen).
 */
export function wallRefetch(pared: boolean) {
  return (q: { state: { data?: WallRead; error?: unknown } }): number | false => {
    const d = q.state.data;
    if (!d || wallLinkGone(q.state.error)) return false;
    return wallMode(d.roadsheet.role, !!d.holder, pared) ? WALL_REFRESH_MS : false;
  };
}

/** The address a link is shared at: the screen's own carries `?pared=1`, so it is dark from the first paint. */
export function publicSheetPath(token: string, role: string): string {
  return `/public/roadsheet/${token}${role === WALL_ROLE ? `?${WALL_PARAM}=1` : ''}`;
}

/**
 * THE LINKS THAT SHARE THE SHEET (review v2 3): live ones, without the
 * screen's. A `wall` link carries no sheet, so it does not put out «Hoja sin
 * compartir» nor count as one more link; Compartir shows it on its own row.
 * The same rule as `list_roadsheet_share_counts`.
 */
export function sheetLinksLive(
  links: ReadonlyArray<{ role?: string | null; expires_at: string | null }>,
  now: Date = new Date(),
): number {
  return links.filter((l) => l.role !== WALL_ROLE && (!l.expires_at || !shareExpired(l.expires_at, now))).length;
}
