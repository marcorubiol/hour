/**
 * HOY, THE THREE BLOCKS (ADR-202, ADR-203): the day, what comes («Coming up»)
 * and what waits. Pure and clock-free; the page fetches, these decide.
 *
 * - THE SCOPE NARROWS EVERYTHING (ADR-202 § 13, tarea 145): the pulse's rows
 *   too, so the day, its piece, what comes and the rail's pulse follow it.
 *   The rows are read unscoped (`createPulseFeeds`) and narrowed here, which
 *   is what lets Hoy count what of yours today stays outside (§ 14, ADR-203
 *   § 8) without a second read.
 * - WHAT COMES is a strip of day tiles: one tile per day with something, two
 *   things a tile and «+N», two weeks or ten tiles at most (§ 6); four on a
 *   phone (ADR-205), then the door to the Planner.
 * - WHAT WAITS opens with one pill per kind and its figure, and under them
 *   the rows of most weight: three on a normal day, five on a day with
 *   nothing, none on a gig day nor in calm (§ 7, ADR-203 § 5 and § 9).
 */
import { inScope, type ResolvedScope } from './nav';
import { dayMoments, perfWorkspaceId, type DateEvent, type DayMoment, type PerformanceEvent } from './month-events';
import { thingOn, type Preparation } from './preparation';
import { isUrgentMissing, isUrgentThing, manualOpenSoon, missingSoon, type PerformanceMissing } from './record-missing';
import { agendaPoints, agendaRows, type AgendaPoint, type DayAgenda } from './day-agenda';
import type { PulseInputRows, PulseNext } from './pulse';
import type { DeskItem } from './desk-feed';
import { boloMoney, type BoloMoney, type MoneyBolo, type MoneyContext } from './money';
import { localeDayMonthNear, localeWeekdayLong, localeWeekdayShort, formatDay, tzOffsetMs } from './datetime';
import { COUNTED_STATUSES } from './performance-ordinal';
import { NIGHT_ENDS_HOUR } from './stay';
import { t, type Locale } from './i18n';

/** Does a pulse row fall inside the scope (container pins only, `inScope`)? */
export function pulseRowInScope(scope: ResolvedScope, row: PerformanceEvent | DateEvent): boolean {
  return inScope(scope, { workspaceId: perfWorkspaceId(row), lineId: row.line_id ?? null, projectId: row.project?.id ?? null });
}

/** The pulse's rows narrowed to the scope; unscoped, the same object. */
export function scopePulseInput<T extends Pick<PulseInputRows, 'performances' | 'dates'>>(input: T, scope: ResolvedScope): T {
  if (scope.isEmpty) return input;
  return {
    ...input,
    performances: input.performances.filter((p) => pulseRowInScope(scope, p)),
    dates: input.dates.filter((d) => pulseRowInScope(scope, d)),
  };
}

/**
 * «1 más hoy fuera de MaMeMi» (ADR-202 § 14): today's rows of yours that the
 * scope leaves out. Yours is the person axis's word (`attribution` other than
 * `no`, ADR-147), not the space's «todo» (ADR-151), which would count the
 * whole company. Each row once, gone by or not: it is still today's.
 */
export function outsideToday(input: PulseInputRows, scope: ResolvedScope, today: string): number {
  if (scope.isEmpty) return 0;
  return agendaRows(agendaPoints(input, today)).filter((ref) => ref.attribution !== 'no' && !pulseRowInScope(scope, ref.row))
    .length;
}

/**
 * Do the day's rows inside the piece say their city? Only when the day goes
 * through more than one: with one city, the piece's line under the title
 * already says it, and at 390 «qué · sala · ciudad» broke in two. `cities`
 * are the rows' own cities (a leg is a route, not a city: it does not count);
 * empty ones are left out, and «Girona» and «girona » are one city.
 */
export function rowsSayCity(cities: readonly (string | null | undefined)[]): boolean {
  const seen = new Set(cities.map((c) => (c ?? '').trim().toLocaleLowerCase()).filter(Boolean));
  return seen.size > 1;
}

/**
 * TWO OR MORE PERFORMANCES TODAY (ADR-207): the piece picks none of them.
 * `shows` are each performance at its own hour, in time order; `oneProject`,
 * whether they all belong to one (the headline names it, else counts them);
 * `hours`, what the headline draws on the right: every hour with two, the
 * first and the last with more. `on` is the performance you are in, at its
 * own hour (its load-in or soundcheck is not «on»); `ahead`, the next
 * performance to start; `begun`, whether any already did («first in» or
 * «next in»). Dates do not count: a rehearsal beside two
 * shows leaves them two. Null with fewer than two.
 */
export interface ShowsDay {
  shows: AgendaPoint[];
  oneProject: boolean;
  hours: AgendaPoint[];
  on: AgendaPoint | null;
  ahead: AgendaPoint | null;
  begun: boolean;
}

export function showsDay(a: DayAgenda): ShowsDay | null {
  const shows = a.points.filter((p) => p.own);
  if (shows.length < 2) return null;
  const projects = new Set(shows.map((p) => p.ref.row.project?.id ?? null));
  const timed = shows.filter((p) => p.at !== null);
  // Only the performance itself is on: its load-in or soundcheck is not (Marco, 14-11).
  const cur = a.current !== null ? a.points[a.current] : null;
  const on = cur?.own ? cur : null;
  const begun = shows.some((p) => p === on || a.past[a.points.indexOf(p)]);
  return {
    shows,
    oneProject: projects.size === 1 && !projects.has(null),
    hours: timed.length > 2 ? [timed[0], timed[timed.length - 1]] : timed,
    on,
    ahead: shows.find((p) => !a.past[a.points.indexOf(p)] && p !== on) ?? null,
    begun,
  };
}

/**
 * MANY THINGS IN A DAY (ADR-237): up to three, each is drawn whole; from the
 * fourth, lines. `DRAWN_WHOLE` is that cut, the same on Hoy's piece and on
 * the tiles of «Coming up».
 */
export const DRAWN_WHOLE = 3;

/**
 * A day of more than three performances (ADR-237): the piece counts the day
 * («15 funciones · 3 en marcha · 9 ciudades») and below it, only what is
 * left of today, in lines; what is done goes. `on` counts the performances
 * that have started and are not over; `left`, every point (performances and
 * dates) not past yet. Null with three or fewer.
 */
export interface ManyDay {
  count: number;
  on: number;
  left: AgendaPoint[];
}

export function manyDay(a: DayAgenda, now: Date): ManyDay | null {
  const shows = a.points.filter((p) => p.own);
  if (shows.length <= DRAWN_WHOLE) return null;
  const t = now.getTime();
  const on = shows.filter((p) => !a.past[a.points.indexOf(p)] && p.at !== null && Date.parse(p.at) <= t).length;
  return { count: shows.length, on, left: a.points.filter((_, i) => !a.past[i]) };
}

/**
 * The performance the piece's actions (Map, Sheet, the facts, the board) are
 * about. One today: the focus when it is one, else the day's main event.
 * Several (ADR-207): the one on now or the next to start, else the last.
 */
export function piecePerformance(a: DayAgenda): AgendaPoint | null {
  const shows = a.points.filter((p) => p.own);
  if (shows.length > 1) {
    const alive = new Set(a.points.filter((p, i) => !a.past[i] && p.ref.of === 'performance').map((p) => p.ref.id));
    return shows.find((p) => alive.has(p.ref.id)) ?? shows[shows.length - 1];
  }
  const focus = a.focus !== null ? a.points[a.focus] : null;
  return focus?.ref.of === 'performance' ? focus : (a.points.find((p) => p.main) ?? null);
}

/** How far «Coming up» reaches, and how much it draws (ADR-202 § 6). */
export const COMING_DAYS = 14;
export const COMING_TILES = 10;
/** On a wide desktop, a 3×2 calendar grid keeps the urgent line and «Te espera» above the fold. */
export const COMING_TILES_WIDE = 6;
/** Where «Coming up» is drawn: the phone's strip, the wide desktop's grid, or
    the one column between them. */
export type ComingView = 'phone' | 'wide' | 'column';
/** How many day tiles «Coming up» draws (ADR-298). On a phone, a strip that
    slides sideways: ten, the whole two weeks, and the Planner door after them
    takes no day's place. On a wide desktop, a 3×2 grid whose last cell is the
    Planner card (ADR-250): five. Between them, ten in a column. */
export function comingLimit(view: ComingView, plannerCard: boolean): number {
  if (view === 'wide') return plannerCard ? COMING_TILES_WIDE - 1 : COMING_TILES_WIDE;
  return COMING_TILES;
}
export const COMING_PER_TILE = 2;
/** How many things the count of what is open reads (ADR-227): the two weeks
    of someone with fifteen companies, not the 40 the strip reads. */
export const COMING_COUNT_CAP = 300;

export interface ComingTile {
  day: string;
  /** Everything of the day, in the pulse's order: what a tile of many counts (ADR-237). */
  all: PulseNext[];
  /** At most `COMING_PER_TILE`, in the pulse's order. */
  items: PulseNext[];
  /** What the tile does not draw: its «+N». */
  more: number;
  /** Some performance of the day still has something open (ADR-211 § 3,
      amended by the lista de preparación): `open` counts them, hidden items
      too; `missing` is `open > 0`. */
  missing: boolean;
  open: number;
  /** How many performances of the day have something open (ADR-227): what
      «N funciones más con cosas por cerrar» counts. */
  openShows: number;
  /** The nearest open thing with hurry (a hold's deadline, or a thing inside
      the days its project gave it), the only thing the tile paints in amber;
      null says none. `day` is the one to count to: the hold's deadline, else
      the performance's. */
  urgent: TileUrgent | null;
}

export interface TileUrgent {
  what: 'hold' | 'roadsheet' | 'hours' | 'team' | 'hand';
  day: string;
  /** The project's own thing, by its name. */
  name?: string;
  /** The performance it belongs to: its place titles the amber line and its
      pase is the line's door (ADR-227). */
  item?: PulseNext;
}

const URGENT_WHAT = {
  hold_deadline: 'hold',
  roadsheet_unshared: 'roadsheet',
  no_time: 'hours',
  nobody_going: 'team',
} as const;

const dayDiff = (day: string, today: string) =>
  Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);

/**
 * The tiles of «Coming up»: the days after today with something, within two
 * weeks, `max` at most (`comingLimit`, ADR-298). What
 * falls past `max` is not lost: the strip's last tile, «Planner →», is its
 * door. `coming` is the pulse's own order (`upcoming`), so a tile, the piece
 * and the rail never disagree about what comes first.
 */
export function comingTiles(
  coming: readonly PulseNext[],
  today: string,
  max = COMING_TILES,
  /** The preparation list of a project (ADR-221); none says «everything». */
  listOf?: (projectId: string) => Preparation | undefined,
): ComingTile[] {
  const tiles: ComingTile[] = [];
  const byDay = new Map<string, PulseNext[]>();
  for (const x of coming) {
    const n = dayDiff(x.day, today);
    if (n < 1 || n > COMING_DAYS) continue;
    const list = byDay.get(x.day);
    if (list) list.push(x);
    else byDay.set(x.day, [x]);
  }
  for (const day of [...byDay.keys()].sort()) {
    if (tiles.length >= max) break;
    const all = byDay.get(day)!;
    const gaps: PerformanceMissing[] = [];
    const urgents: TileUrgent[] = [];
    let handOpen = 0;
    let openShows = 0;
    for (const x of all) {
      if (x.ref.of !== 'performance') continue;
      const before = gaps.length + handOpen;
      const row = x.ref.row as PerformanceEvent;
      const list = row.project?.id ? listOf?.(row.project.id) : undefined;
      const perfDay = row.performed_at.slice(0, 10);
      for (const m of missingSoon(row, today, list)) {
        gaps.push(m);
        if (m.kind !== 'no_bolo' && isUrgentMissing(m, { day: perfDay, today, list })) {
          urgents.push({ what: URGENT_WHAT[m.kind], day: m.kind === 'hold_deadline' ? m.day : perfDay, item: x });
        }
      }
      for (const m of manualOpenSoon(row, today, list)) {
        handOpen += 1;
        if (isUrgentThing(m.id, perfDay, today, list)) urgents.push({ what: 'hand', day: perfDay, name: m.name, item: x });
      }
      if (gaps.length + handOpen > before) openShows += 1;
    }
    tiles.push({
      day,
      all,
      items: all.slice(0, COMING_PER_TILE),
      more: Math.max(0, all.length - COMING_PER_TILE),
      missing: gaps.length + handOpen > 0,
      open: gaps.length + handOpen,
      openShows,
      urgent: urgents.sort((a, b) => a.day.localeCompare(b.day))[0] ?? null,
    });
  }
  return tiles;
}

/**
 * ONE AMBER A SCREEN (ADR-227, amends ADR-211 § 3 and ADR-221 § 8): of all
 * the tiles, only the thing that falls due first is named, on its own tile
 * and in one line under the strip; every other performance with something
 * open is a figure in grey («N funciones más con cosas por cerrar»). `tiles`
 * are all the tiles of the two weeks, not only the drawn ones, so the grey
 * figure is the same on a phone and on a desktop. `urgentDay` is the tile
 * that carries the amber; `rest`, the performances open besides the urgent
 * one (all of them when nothing has hurry).
 */
export interface ComingOpen {
  urgent: TileUrgent | null;
  urgentDay: string | null;
  rest: number;
}

export function comingOpen(tiles: readonly ComingTile[]): ComingOpen {
  let best: ComingTile | null = null;
  for (const tile of tiles) {
    if (tile.urgent && (!best || tile.urgent.day < best.urgent!.day)) best = tile;
  }
  const shows = tiles.reduce((n, tile) => n + tile.openShows, 0);
  return { urgent: best?.urgent ?? null, urgentDay: best?.day ?? null, rest: Math.max(0, shows - (best ? 1 : 0)) };
}

/**
 * The tiles drawn on screen, capped at `limit` while guaranteeing the one
 * urgent day (`urgentDay`, ADR-227) is never clipped off-screen when present.
 */
export function visibleComingTiles(
  allTiles: readonly ComingTile[],
  limit: number,
  urgentDay: string | null = null,
): ComingTile[] {
  const head = allTiles.slice(0, limit);
  if (!urgentDay || limit <= 0 || head.some((t) => t.day === urgentDay)) return head;
  const urgentTile = allTiles.find((t) => t.day === urgentDay);
  if (!urgentTile) return head;
  return [...head.slice(0, Math.max(0, limit - 1)), urgentTile];
}

/**
 * The title of a thing inside a «Coming up» tile: its city (else its name).
 * A trip is already named by its ends («Barcelona → Zaragoza», ADR-257); one
 * that only knows where it goes reads «to Donostia».
 */
export function comingPlace(sl: { lead: string | null; name: string; city: string | null }, toWord: string): string {
  return sl.lead ? `${toWord} ${sl.name}` : sl.city || sl.name;
}

/** The first thing after today, however far: what the hollow piece names (ADR-202 § 3). */
export function nextAfterToday(coming: readonly PulseNext[], today: string): PulseNext | null {
  return coming.find((x) => x.day > today) ?? null;
}

/**
 * THE HOLLOW PIECE COUNTS THE DAYS (tarea 208). With nothing today, the piece
 * says how far the next thing is («9 días hasta Girona», tomorrow without a
 * figure) and, under it, what is still open of that day («Antes: hoja de
 * ruta sin compartir · 2 sin decir «voy»»). That line is grey; it is the
 * screen's one amber only when the day it speaks of is the one `comingOpen`
 * already picked as urgent (`urgentDay`), and then «Lo que viene» does not
 * say it again. Past two weeks the figure stays and nothing is said before
 * (`missingSoon` reads two weeks).
 */
export type BeforeWhat = 'hold' | 'hours' | 'roadsheet' | 'team' | 'unanswered' | 'hand';
export interface BeforeItem {
  what: BeforeWhat;
  /** Performances it holds for; people without an answer for «unanswered». */
  n: number;
  /** A hand thing's own name. */
  name?: string;
}
export interface HollowCount {
  /** Whole days to the next thing: 1 is tomorrow. */
  days: number;
  /** What is open of its day, at most `BEFORE_MAX`, the urgent kind first. */
  before: BeforeItem[];
  /** The line is the screen's one amber (its day is `urgentDay`). */
  urgent: boolean;
  /** Days to what the amber counts to (a hold's deadline, else the day), for `urgentClaim`; null without. */
  rank: number | null;
  /** «Antes» is a door to the performance it speaks of (review of 02-12):
      the urgent one, else the first with something open; a trip that day
      is what the count opens, not what is missing. */
  door: PulseNext | null;
}
export const BEFORE_MAX = 2;
const BEFORE_ORDER: readonly BeforeWhat[] = ['hold', 'hours', 'roadsheet', 'team', 'unanswered', 'hand'];
const BEFORE_OF = { hold_deadline: 'hold', no_time: 'hours', roadsheet_unshared: 'roadsheet', nobody_going: 'team' } as const;

export function hollowCount(
  next: PulseNext,
  today: string,
  tiles: readonly ComingTile[],
  o: {
    /** `comingOpen(...).urgentDay` when amber may show (not in calm, not at night); else null. */
    urgentDay?: string | null;
    /** Say what is open (not in calm nor at night: `coming_missing`). */
    open?: boolean;
    listOf?: (projectId: string) => Preparation | undefined;
  } = {},
): HollowCount {
  const days = dayDiff(next.day, today);
  const tile = o.open === false ? undefined : tiles.find((tl) => tl.day === next.day);
  const found = new Map<string, BeforeItem>();
  let firstOpen: PulseNext | null = null;
  const add = (x: PulseNext, what: BeforeWhat, n: number, name?: string) => {
    firstOpen ??= x;
    const key = what === 'hand' ? `hand:${name}` : what;
    const had = found.get(key);
    if (had) had.n += n;
    else found.set(key, { what, n, ...(name ? { name } : {}) });
  };
  for (const x of tile?.all ?? []) {
    if (x.ref.of !== 'performance') continue;
    const row = x.ref.row as PerformanceEvent;
    for (const b of beforeOf(row, today, row.project?.id ? o.listOf?.(row.project.id) : undefined)) add(x, b.what, b.n, b.name);
  }
  const u = tile?.urgent && o.urgentDay === next.day ? tile.urgent : null;
  // The urgent thing goes first; a hand thing is matched by its name, so a
  // fourth hand thing never pushes the urgent one out of the two said.
  const isUrgent = (b: BeforeItem) => Boolean(u && b.what === u.what && (u.what !== 'hand' || b.name === u.name));
  const rank = (b: BeforeItem) => (isUrgent(b) ? -1 : BEFORE_ORDER.indexOf(b.what));
  const before = [...found.values()].sort((a, b) => rank(a) - rank(b)).slice(0, BEFORE_MAX);
  const amber = Boolean(u && before.some(isUrgent));
  return {
    days,
    before,
    urgent: amber,
    rank: amber ? dayDiff(u!.day, today) : null,
    door: before.length === 0 ? null : (amber ? u!.item : null) ?? firstOpen,
  };
}

/**
 * What is still open of one performance, in the kinds «Antes» says, most
 * urgent kind first: the one rule (`missingSoon`, ADR-211 § 3), its hand
 * things, and who is on the list without a «voy» nor a «no voy» (ADR-256)
 * when the project's list asks for the team. «Sin bolo» is the money's, said
 * in Cuentas. The hollow piece counts it for the next day (`hollowCount`);
 * the day said aloud names the first one of today (`$lib/day-voice`).
 */
export function beforeOf(row: PerformanceEvent, today: string, list: Preparation | undefined): BeforeItem[] {
  const out: BeforeItem[] = [];
  for (const m of missingSoon(row, today, list)) if (m.kind !== 'no_bolo') out.push({ what: BEFORE_OF[m.kind], n: 1 });
  for (const m of manualOpenSoon(row, today, list)) out.push({ what: 'hand', n: 1, name: m.name });
  if (row.status === 'confirmed' && thingOn(list, 'team')) {
    const answered = new Set((row.commitments ?? []).map((c) => c.person_id));
    const open = new Set((row.person_ids ?? []).filter((id) => !answered.has(id))).size;
    if (open > 0) out.push({ what: 'unanswered', n: open });
  }
  return out.sort((a, b) => BEFORE_ORDER.indexOf(a.what) - BEFORE_ORDER.indexOf(b.what));
}

/**
 * When the hollow piece's next thing is: «mañana», «martes» within the week,
 * «jue 19 nov» further, and the year when it is not near (`localeDayMonthNear`).
 */
export function nextWhen(day: string, today: string, locale: Locale): string {
  const days = Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
  if (days <= 1) return t('desk.next_tomorrow', locale);
  if (days < 7) return localeWeekdayLong(day, locale);
  return `${formatDay(day, { locale: locale, today: today })}`;
}

/** The kinds «Te espera» counts in its pills, in the order they are drawn. */
export type WaitingKind = 'calls' | 'replies' | 'tasks' | 'money' | 'decisions';
const KIND_ORDER: readonly WaitingKind[] = ['calls', 'replies', 'tasks', 'money', 'decisions'];

export function waitingKind(i: Pick<DeskItem, 'concern' | 'verbKey'>): WaitingKind {
  if (i.concern === 'conversation') return i.verbKey === 'reply' ? 'replies' : 'calls';
  if (i.concern === 'task') return 'tasks';
  if (i.concern === 'money') return 'money';
  return 'decisions';
}

/** One pill per kind with something, and its figure (ADR-202 § 7). */
export function waitingPills(items: readonly Pick<DeskItem, 'concern' | 'verbKey'>[]): { kind: WaitingKind; n: number }[] {
  const counts = new Map<WaitingKind, number>();
  for (const i of items) {
    const k = waitingKind(i);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return KIND_ORDER.filter((k) => counts.has(k)).map((kind) => ({ kind, n: counts.get(kind)! }));
}

/**
 * Does «Te espera» draw its pills (ADR-229)? With three things or fewer and
 * every one of them drawn as a row, the pills and the rows said the same
 * twice: only the rows. With rows folded (calm, a gig day) or more than three
 * things, the pills stay: they are the only count of what is not drawn.
 */
export const WAITING_PILLS_FROM = 4;
export function waitingDrawsPills(total: number, rows: number): boolean {
  return total >= WAITING_PILLS_FROM || rows < total;
}

/**
 * How many rows «Te espera» draws under its pills: none in calm (ADR-203
 * § 5) nor on a gig day (§ 9), five on a day with nothing, three otherwise.
 */
export function waitingRowCount(day: { calm: boolean; empty: boolean }): number {
  // A gig day draws its rows too (Marco, 20-11, ADR-238): only calm hides them.
  if (day.calm) return 0;
  return day.empty ? 5 : 3;
}

/**
 * «TU HORA» (revisión TDAH, fase 6; ADR-234): when the list of who goes names
 * you, the hour that matters is the first stop of the performance's day, the
 * same for everyone who goes (Marco, 19-11: «la primera parada del día»).
 * Named = your «voy», or the roster when the feed brings it. Not named, or a
 * day with no hours: null, and the piece speaks as before.
 */
export function yourStop(
  p: Pick<PerformanceEvent, 'commitments' | 'person_ids'> & Parameters<typeof dayMoments>[0],
  me: string | null | undefined,
): DayMoment | null {
  if (!me) return null;
  const named =
    (p.commitments ?? []).some((c) => c.person_id === me && c.state === 'going') || (p.person_ids ?? []).includes(me);
  if (!named) return null;
  const timed = dayMoments(p).filter((m) => Boolean(m.at));
  if (timed.length === 0) return null;
  return timed.reduce((a, b) => (Date.parse(b.at) < Date.parse(a.at) ? b : a));
}

/**
 * WHO GOES, ONE SOURCE (ADR-256): who said «voy», and who is on the list
 * without an answer, each person once, by name (unknown ids drop out).
 */
export function whoGoes(
  p: Pick<PerformanceEvent, 'person_ids' | 'commitments'>,
  names: ReadonlyMap<string, string>,
): { said: string[]; open: string[] } {
  const words = p.commitments ?? [];
  const said = new Set(words.filter((c) => c.state === 'going').map((c) => c.person_id));
  const answered = new Set(words.map((c) => c.person_id));
  const open = new Set((p.person_ids ?? []).filter((id) => !answered.has(id)));
  const say = (ids: Set<string>) => [...ids].flatMap((id) => names.get(id) ?? []);
  return { said: say(said), open: say(open) };
}

/**
 * WHERE «+» OF «TE ESPERA» WRITES (ADR-256): the first pick that is one of
 * the spaces a task can go to (the one in scope, today's performance's, the
 * last used), else the first space.
 */
export function composerSpace(spaces: readonly { id: string }[], picks: readonly (string | null | undefined)[]): string {
  return picks.find((id): id is string => Boolean(id) && spaces.some((w) => w.id === id)) ?? spaces[0]?.id ?? '';
}

/**
 * «MAÑANA» INSIDE THE PIECE (H5, ADR-270; ADR-234 § 3): what comes is
 * tomorrow and nothing of today is still ahead (or today has no hours), so
 * the piece prepares tomorrow (leaving the hotel, the first hour, tomorrow's
 * hotel) and tomorrow's tile of «Lo que viene» is not drawn a second time.
 */
export function tomorrowInPiece(agenda: Pick<DayAgenda, 'next' | 'points'> | null, next: Pick<PulseNext, 'day'> | null, today: string): boolean {
  const tomorrow = new Date(Date.parse(`${today}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  if (!next || next.day !== tomorrow) return false;
  if (!agenda) return true;
  return !(agenda.next !== null && agenda.points.some((p) => p.at));
}

/** Work notices keep quiet at night (H5): from 22h to 8h on the viewer's clock. */
export const QUIET_FROM = 22;
export const QUIET_TO = 8;
export function workQuiet(now: Date, tz: string): boolean {
  const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', hourCycle: 'h23' }).format(now));
  return h >= QUIET_FROM || h < QUIET_TO;
}

/**
 * DE NOCHE, MAÑANA EN GRANDE (tarea 209). At night (from `QUIET_FROM` to the
 * end of the operative night, `NIGHT_ENDS_HOUR`), once the day's show is
 * done, the piece's big line is the next day's first stop. `done` is the day
 * whose show it was (today before midnight, yesterday after it: the night
 * that began with the show), `next` the day after it.
 *
 * DONE (review of 02-12): every performance of the day confirmed (the
 * `confirmed` family) and with its hour, and every timed point of the day
 * over: a written end gone by; without one, two hours after it began or once
 * a later point of the day began. A get-out at 23h without an end is what
 * you are in until 1h. And nothing of `next` has begun.
 *
 * `shows`, the day's performances (what the line above says is done);
 * `first`, `next`'s first timed point still ahead; `then` the ones after it
 * (`NIGHT_THEN` at most). Null otherwise, and the piece speaks as before.
 */
export interface NightTurn {
  shows: AgendaPoint[];
  first: AgendaPoint;
  then: AgendaPoint[];
}
export const NIGHT_THEN = 2;
/** Without a written end, a point counts as over this long after it began. */
export const NIGHT_SOFT_END_MS = 2 * 3_600_000;

/**
 * A timed point of the day is OVER (review of 02-12): its written end gone by;
 * without one, two hours after it began or once a later point of the day
 * began. `timed`, the day's points with their hour.
 */
export function pointOver(p: AgendaPoint, timed: readonly AgendaPoint[], t: number): boolean {
  return p.endsAt
    ? p.to <= t
    : (p.hard && p.to <= t) || t - p.from >= NIGHT_SOFT_END_MS || timed.some((q) => q.from > p.from && q.from <= t);
}

/**
 * Is anything of the day still LEFT (216, review 2 and 12)? A timed point
 * not over (`pointOver`, the night's idea of a day done), or something of
 * its own still without its hour: a performance with no hour on file, a
 * trip «sin hora». An all-day date (a day off) does not hold the day.
 */
export function dayLeft(points: readonly AgendaPoint[], t: number): boolean {
  const timed = points.filter((p) => p.at && !p.pending);
  if (timed.some((p) => !pointOver(p, timed, t))) return true;
  return points.some((p) => p.pending || (!p.at && p.ref.of === 'performance'));
}

export function nightTurn(done: Pick<DayAgenda, 'points'> | null, next: Pick<DayAgenda, 'points'> | null, now: Date, tz: string): NightTurn | null {
  if (!done || !next) return null;
  const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', hourCycle: 'h23' }).format(now));
  if (h < QUIET_FROM && h >= NIGHT_ENDS_HOUR) return null;
  const t = now.getTime();
  const shows = done.points.filter((p) => p.own);
  if (shows.length === 0) return null;
  if (!shows.every((p) => p.at && (COUNTED_STATUSES as readonly string[]).includes((p.ref.row as PerformanceEvent).status))) return null;
  const timed = done.points.filter((p) => p.at && !p.pending);
  if (!timed.every((p) => pointOver(p, timed, t))) return null;
  const ahead = next.points.filter((p) => p.at && !p.pending);
  if (ahead.some((p) => p.from <= t)) return null;
  if (ahead.length === 0) return null;
  return { shows, first: ahead[0]!, then: ahead.slice(1, 1 + NIGHT_THEN) };
}

/**
 * THE SENTENCE ON CHANGING ZONE (tarea 211). A day of travel that crosses
 * into another zone (Barcelona to Lisboa): once a leg that changes zone has
 * arrived, or on its way (Marco, 03-12), the piece says how far the clock moved («En Lisboa es una hora
 * menos») and the hour of today's performance there. The leg is the LAST
 * one landed that changes zone (a return the same day says the way back);
 * its origin is its departure zone, else the zone of the one who looks; its
 * destination, its arrival zone, else the performance's. `minutes` is the
 * destination's offset minus the origin's at `now` (negative: less);
 * `show`, today's one performance still to start (with two or more, none:
 * the sentence names no hour). Read on the whole day (`dayAgenda` of today),
 * also when it is only a trip. A zone the browser does not know says
 * nothing. Null on any other day.
 */
export interface ZoneShift {
  minutes: number;
  tz: string;
  city: string | null;
  /** Where the leg left from: its zone and its city, so the sentence says both hours (Marco, 03-12). */
  fromTz: string;
  fromCity: string | null;
  show: AgendaPoint | null;
}

/** Minutes a zone is ahead of UTC at an instant; null for a zone the browser does not know. */
export function zoneOffset(tz: string, at: Date): number | null {
  try {
    return Math.round(tzOffsetMs(at.getTime(), tz) / 60_000);
  } catch {
    return null;
  }
}

export function zoneShift(a: Pick<DayAgenda, 'points'>, now: Date, viewerTz: string): ZoneShift | null {
  const t = now.getTime();
  const shows = a.points.filter((p) => p.own);
  const show = shows.length === 1 ? shows[0]! : null;
  const legs = a.points.flatMap((p) => (p.what.of === 'stage' ? [{ stage: p.what.stage, tz: p.tz }] : []));
  // The day of the trip says it before landing too (Marco, 03-12: «siempre la hora de allí, y las dos»): the
  // last leg landed that changes zone, else the first still to land.
  const order = [...legs.keys()].reverse().filter((i) => legs[i]!.stage.arrive_at && Date.parse(legs[i]!.stage.arrive_at!) <= t);
  const ahead = [...legs.keys()].filter((i) => !order.includes(i));
  for (const i of [...order, ...ahead]) {
    const { stage, tz } = legs[i]!;
    const from = stage.depart_tz ?? tz ?? viewerTz;
    const to = stage.arrive_tz ?? (i === legs.length - 1 ? (show?.tz ?? null) : null);
    if (!to || from === to) continue;
    const a0 = zoneOffset(from, now);
    const a1 = zoneOffset(to, now);
    if (a0 === null || a1 === null || a1 === a0) continue;
    const next = show && show.at && show.from > t ? show : null;
    const city = stage.to_city || (show && show.tz === to ? (show.ref.row as PerformanceEvent).city : null) || null;
    return { minutes: a1 - a0, tz: to, city, fromTz: from, fromCity: stage.from_city || null, show: next };
  }
  return null;
}

/**
 * «CERRAR EL BOLO» (G6, ADR-270): the day after its last performance, and
 * for three days, a bolo still to invoice asks once in Hoy («Zaragoza
 * terminado: ¿emitimos la factura…?»). What forgetting costs most is money.
 * The latest one first; Hoy draws one.
 */
export const CLOSE_BOLO_DAYS = 3;
export function bolosToClose(bolos: readonly MoneyBolo[], ctx: MoneyContext, today: string): { bolo: MoneyBolo; money: BoloMoney }[] {
  const from = new Date(Date.parse(`${today}T00:00:00Z`) - CLOSE_BOLO_DAYS * 86_400_000).toISOString().slice(0, 10);
  return bolos
    .filter((b) => {
      const last = b.last_performed_at?.slice(0, 10);
      return Boolean(last && last >= from && last < today);
    })
    .map((bolo) => ({ bolo, money: boloMoney(bolo, ctx) }))
    .filter((x) => x.money.toInvoice)
    .sort((a, b) => (b.bolo.last_performed_at ?? '').localeCompare(a.bolo.last_performed_at ?? ''));
}
