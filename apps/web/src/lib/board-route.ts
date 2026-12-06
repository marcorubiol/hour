/**
 * EL TABLERO SON RUTAS EN PARALELO (ADR-336, tarea 228): the Ruta (the
 * Agenda folded, `$lib/route-line`) with a line per show or per person on
 * the same rows. This module says WHICH lines and what each one holds; the
 * rows, the tours and the words stay the Ruta's.
 *
 * - THE DIAL ONLY RELABELS THE LINES (ADR-094): «by scope» is a line per
 *   show, «by person» a line per person. Never a third axis.
 * - A PERSON IS ONE LINE (ADR-336 § 3): someone in two shows is one line,
 *   each day's tramo in the tone of the show they are in that day. What has
 *   nobody on it is a line of its own, «sin reparto» (ADR-147: nobody is
 *   guessed), last.
 * - WITH ONE SHOW, BY PERSON (§ 4): by scope would only repeat the Ruta.
 * - MORE LINES THAN FIT (§ «Límite conocido», revisión 228 H1 and H2): the
 *   phrase never goes under its minimum; the lines drawn are those that fit,
 *   the rest wait behind a «+N» that changes which are seen. Which come first
 *   is read off the whole loaded window, so the columns never move while the
 *   reader scrolls.
 * - WHO DOES THE SAME SHARES A LINE (ADR-338, tarea 231): by person, those
 *   with exactly the same rows (dates, performances, trips) over the loaded
 *   window are one line, a group; who stands apart (does not go, doubles,
 *   has a clash) keeps a line of their own the whole window.
 */
import { firmClash } from './month-events';
import { peopleOf, type Commitment, type TeamItem } from './people';

/**
 * The Board's dial: «by scope | person» (ADR-094). The URL vocabulary is
 * English and stable (ADR-095 § 9); older words are translated once on entry.
 */
export type LaneAxis = 'scope' | 'person';

const LANE_ALIASES: Record<string, LaneAxis> = {
  workspace: 'scope',
  project: 'scope',
  espai: 'scope',
  projecte: 'scope',
  persona: 'person',
};

/** A token from a URL or storage → a lane axis, or null if it is neither. */
export function normalizeLaneAxis(v: string | null | undefined): LaneAxis | null {
  if (v === 'scope' || v === 'person') return v;
  return (v && LANE_ALIASES[v]) || null;
}

/**
 * The axis the Board opens on: the one asked for (the address, or the dial
 * touched), else by person when one show is on screen (§ 4), else the one
 * this device chose last, else by scope. `shows` is null while the rows are
 * on their way: the answer is then provisional and not written anywhere.
 */
export function boardAxis(asked: string | null | undefined, stored: string | null | undefined, shows: number | null): LaneAxis {
  return normalizeLaneAxis(asked) ?? (shows === 1 ? 'person' : (normalizeLaneAxis(stored) ?? 'scope'));
}

/** A row of the plan, as the Board reads it: whose it is and who is on it. */
export interface BoardRow {
  id: string;
  day: string;
  project: { id: string; name: string; initials?: string | null; slug?: string | null; accent?: string | null } | null;
  /** A performance's roster (ADR-147: the record). */
  roster?: readonly string[] | null;
  /** Each person's «voy» / «no voy» (ADR-103). */
  commitments?: readonly Commitment[] | null;
  /** A row read through a bolo without its project: the venue names its line (ADR-100 § 1). */
  guest?: string | null;
  /** A performance or a date: two performances on one day are a double. */
  kind?: 'perf' | 'date';
}

export interface BoardLine {
  key: string;
  kind: 'show' | 'guest' | 'person' | 'nocast' | 'group';
  /** The project (show), the person; null for «sin reparto» and a guest's. */
  id: string | null;
  /** The whole name: what is heard, and the head's title. */
  name: string;
  /** The head's word: a person by their first name unless two lines share it. */
  word: string;
  project: BoardRow['project'];
  /** The rows of the plan this line draws. */
  ids: ReadonlySet<string>;
  /** Their days. */
  days: readonly string[];
  /** A group's people (ADR-338), in the Board's order: two or more. */
  members?: readonly { id: string; name: string }[];
  /** With two groups or more, a group's shows by their marks («VR FP»): what tells it from the other. */
  marks?: string;
}

/** The people a line is about: a person's one, a group's members; none for a show or «sin reparto». */
export const lineMembers = (l: Pick<BoardLine, 'kind' | 'id' | 'members'>): string[] =>
  l.kind === 'group' ? (l.members ?? []).map((m) => m.id) : l.kind === 'person' && l.id ? [l.id] : [];

const showKey = (id: string) => `show:${id}`;
const guestKey = (name: string) => `guest:${name}`;
const personKey = (id: string) => `person:${id}`;
export const NOCAST_LINE = 'nocast';

function collect(rows: readonly BoardRow[], keyOf: (r: BoardRow) => string[]) {
  const out = new Map<string, { ids: Set<string>; days: Set<string> }>();
  for (const r of rows) {
    for (const k of keyOf(r)) {
      const e = out.get(k) ?? out.set(k, { ids: new Set(), days: new Set() }).get(k)!;
      e.ids.add(r.id);
      e.days.add(r.day);
    }
  }
  return out;
}
const sortedDays = (s: Set<string> | undefined) => [...(s ?? [])].sort();

/**
 * The lines of the Board, in their order.
 * - By scope: a line per show that has rows, in the app's project order
 *   (`projects`, law 7: two scopes holding the same shows draw the same
 *   board), then a guest's lines by venue.
 * - By person: a line per person, the team's order first (who is on file for
 *   a show on screen), then anybody else a row names; «sin reparto» last,
 *   only when a row has nobody.
 */
export function boardLines(
  axis: LaneAxis,
  rows: readonly BoardRow[],
  {
    projects = [],
    team = [],
    names = new Map(),
    noCast = '',
  }: {
    /** The app's project order (the shows the scope can show). */
    projects?: readonly { id: string }[];
    team?: readonly TeamItem[];
    names?: ReadonlyMap<string, string>;
    /** «sin reparto», worded by the page. */
    noCast?: string;
  } = {},
): BoardLine[] {
  if (axis === 'scope') {
    const held = collect(rows, (r) => (r.project ? [showKey(r.project.id)] : r.guest ? [guestKey(r.guest)] : []));
    const projectOf = new Map(rows.flatMap((r) => (r.project ? [[r.project.id, r.project] as const] : [])));
    const order = [...new Set([...projects.map((p) => p.id), ...projectOf.keys()])];
    const shows: BoardLine[] = order.flatMap((id) => {
      const h = held.get(showKey(id));
      const project = projectOf.get(id);
      if (!h || !project) return [];
      return [{ key: showKey(id), kind: 'show' as const, id, name: project.name, word: project.initials ?? project.name, project, ids: h.ids, days: sortedDays(h.days) }];
    });
    const guests = [...new Set(rows.flatMap((r) => (!r.project && r.guest ? [r.guest] : [])))]
      .sort((a, b) => a.localeCompare(b))
      .map((g): BoardLine => {
        const h = held.get(guestKey(g))!;
        return { key: guestKey(g), kind: 'guest', id: null, name: g, word: g, project: null, ids: h.ids, days: sortedDays(h.days) };
      });
    return [...shows, ...guests];
  }

  const held = collect(rows, (r) => {
    const people = peopleOf({ roster: r.roster, commitments: r.commitments }).personIds;
    return people.length > 0 ? people.map(personKey) : [NOCAST_LINE];
  });
  const onScreen = new Set(rows.flatMap((r) => (r.project ? [r.project.id] : [])));
  const order: string[] = [];
  for (const m of team) if (!order.includes(m.person_id) && (m.project_ids ?? []).some((id) => onScreen.has(id))) order.push(m.person_id);
  for (const k of held.keys()) if (k !== NOCAST_LINE && !order.includes(k.slice(personKey('').length))) order.push(k.slice(personKey('').length));
  const fullName = (id: string) => names.get(id) ?? team.find((m) => m.person_id === id)?.full_name ?? id;
  const people: BoardLine[] = order.map((id) => {
    const h = held.get(personKey(id));
    return { key: personKey(id), kind: 'person', id, name: fullName(id), word: '', project: null, ids: h?.ids ?? new Set(), days: sortedDays(h?.days) };
  });
  /* A PERSON BY THEIR FIRST NAME, as a company says it, unless two lines
     share it: then both by their whole name (never an initial, Zerø Tour does
     not abbreviate; what does not fit fades). */
  const first = (n: string) => n.trim().split(/\s+/)[0] ?? n;
  const count = new Map<string, number>();
  for (const p of people) count.set(first(p.name), (count.get(first(p.name)) ?? 0) + 1);
  for (const p of people) p.word = (count.get(first(p.name)) ?? 0) > 1 ? p.name : first(p.name);
  const nobody = held.get(NOCAST_LINE);
  if (nobody) people.push({ key: NOCAST_LINE, kind: 'nocast', id: null, name: noCast, word: noCast, project: null, ids: nobody.ids, days: sortedDays(nobody.days) });
  return people;
}

/** How many shows the scope has on screen: one, and the Board opens by person (§ 4). */
export const showCount = (rows: readonly BoardRow[]) => new Set(rows.flatMap((r) => (r.project ? [r.project.id] : r.guest ? [`g:${r.guest}`] : []))).size;

/**
 * WHICH LINES ARE SEEN FIRST (revisión 228, H2), all read off the loaded
 * window: those of `marked` (a clash or an absence of theirs); then a person
 * who stands apart from the rest (does not go to everything of their shows
 * that has somebody on it, or doubles: two shows, or two performances, on one
 * day); then the others; a line with nothing loaded last. In each tier, the
 * Board's own order.
 */
export function rankLines(lines: readonly BoardLine[], rows: readonly BoardRow[], { marked = new Set() }: { marked?: ReadonlySet<string> } = {}): BoardLine[] {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const cast = rows.filter((r) => peopleOf({ roster: r.roster, commitments: r.commitments }).personIds.length > 0);
  // A GROUP COUNTS AS ITS PEOPLE (ADR-338): marked when one of them is; apart as each of them is (they hold the same rows).
  const isMarked = (l: BoardLine) => marked.has(l.key) || (l.kind === 'group' && lineMembers(l).some((id) => marked.has(personKey(id))));
  const apart = (l: BoardLine) => {
    if (l.kind !== 'person' && l.kind !== 'group') return false;
    const mine = [...l.ids].flatMap((id) => byId.get(id) ?? []);
    const shows = new Set(mine.flatMap((r) => (r.project ? [r.project.id] : [])));
    if (cast.some((r) => r.project && shows.has(r.project.id) && !l.ids.has(r.id))) return true;
    const byDay = new Map<string, BoardRow[]>();
    for (const r of mine) byDay.set(r.day, [...(byDay.get(r.day) ?? []), r]);
    return [...byDay.values()].some((d) => new Set(d.map((r) => r.project?.id ?? r.guest)).size > 1 || d.filter((r) => r.kind === 'perf').length > 1);
  };
  // Nothing of theirs in the rows read (the window): last.
  const tier = (l: BoardLine) => (![...l.ids].some((id) => byId.has(id)) ? 3 : isMarked(l) ? 0 : apart(l) ? 1 : 2);
  return lines.map((l, k) => ({ l, k, t: tier(l) })).sort((a, b) => a.t - b.t || a.k - b.k).map((x) => x.l);
}

/**
 * TAKING SOMEONE OUT MOVES NOBODY ELSE (ADR-338 § 4): the lines drawn, in
 * the order of the ranking without what was done by hand (`natural`, the
 * groups as they come). Who was taken out, and who stayed, rank where their
 * group was; every other line keeps its place. So the «+N» only gives up the
 * last line seen when the new one does not fit.
 */
export function rankAs(drawn: readonly BoardLine[], natural: readonly BoardLine[]): BoardLine[] {
  const at = new Map<string, number>();
  natural.forEach((l, k) => {
    at.set(l.key, k);
    for (const id of lineMembers(l)) at.set(personKey(id), k);
  });
  const of = (l: BoardLine) => at.get(l.key) ?? at.get(personKey(lineMembers(l)[0] ?? '')) ?? natural.length;
  return drawn.map((l, k) => ({ l, k, r: of(l) })).sort((a, b) => a.r - b.r || a.k - b.k).map((x) => x.l);
}

/**
 * MORE LINES THAN FIT (ADR-336, «Límite conocido»; revisión 228, H2): the
 * first `room` of `ranked` are drawn, in the Board's order; the rest wait
 * behind the «+N», and `page` (the «+N» touched) shows the next `room` of
 * them, round again. Nothing is added by shrinking the phrase.
 */
export function pageLines(lines: readonly BoardLine[], ranked: readonly BoardLine[], room: number, page: number): { shown: BoardLine[]; folded: BoardLine[] } {
  const fit = Math.max(1, Math.floor(room));
  if (lines.length <= fit) return { shown: [...lines], folded: [] };
  const pages = Math.ceil(ranked.length / fit);
  const at = ((page % pages) + pages) % pages;
  const on = new Set(ranked.slice(at * fit, (at + 1) * fit).map((l) => l.key));
  return { shown: lines.filter((l) => on.has(l.key)), folded: lines.filter((l) => !on.has(l.key)) };
}

/**
 * WHO HAS A CLASH in the loaded window (ADR-338 § 5): the people of every
 * clash the Board rings (`firmClash`, the Ruta's own rule: someone in two
 * places, or out over a confirmed show), between `from` and `to`. A closed
 * company is nobody's: it rings every line.
 */
export function clashedPeople<C extends { severity: string; event_ids: readonly string[]; person_ids?: readonly string[] }>(
  byDay: ReadonlyMap<string, readonly C[]>,
  from: string,
  to: string,
  confirmed: (id: string) => boolean,
): Set<string> {
  const out = new Set<string>();
  for (const [day, cs] of byDay) {
    if (day < from || day > to) continue;
    for (const c of cs) if (firmClash([c], new Set(c.event_ids), confirmed)) for (const id of c.person_ids ?? []) out.add(id);
  }
  return out;
}

export interface BoardGrouping {
  /** The lines to draw, a group where its first member was. */
  lines: BoardLine[];
  /** How many groups were made. */
  groups: number;
  /** Nobody stands apart: one group holds everyone (ADR-338 § 6). */
  alike: boolean;
  /** Who was taken out by hand and would otherwise be in a group, in the Board's order. */
  pulled: { id: string; name: string; word: string }[];
  /** «por separado» is on and there was a group to undo. */
  apart: boolean;
}

/**
 * WHO DOES THE SAME SHARES A LINE (ADR-338). By person: two people share a
 * line when they hold exactly the same rows of the loaded window (dates,
 * performances, trips: an absence that cuts nothing is no row, so it never
 * parts anybody). Who stands apart keeps their own line the whole window:
 * who does not go (other rows), who doubles (more rows), who has a clash
 * (`clashed`, even one day: the group's number is then true on every row).
 * A line with nothing loaded stays a person (a group of nothing says
 * nothing). One alike is no group: a person, with their face.
 *
 * View state only, never stored (§ 4): `pulled` (taken out by hand) and
 * `apart` («por separado») keep those out. Groups are worded `word`; with
 * two or more, each also by its shows' marks («reparto VR»), so they are
 * told apart.
 */
export function groupLines(
  lines: readonly BoardLine[],
  rows: readonly BoardRow[],
  {
    clashed = new Set(),
    pulled = new Set(),
    apart = false,
    word = '',
  }: { clashed?: ReadonlySet<string>; pulled?: ReadonlySet<string>; apart?: boolean; word?: string } = {},
): BoardGrouping {
  // What a line holds is read off `rows` (the window the Board compares, `boardWindow`), not off everything loaded.
  const read = new Set(rows.map((r) => r.id));
  const held = (l: BoardLine) => [...l.ids].filter((id) => read.has(id)).sort();
  const alone = (l: BoardLine, hand: boolean) => l.kind !== 'person' || !l.id || held(l).length === 0 || clashed.has(l.id) || (hand && (apart || pulled.has(l.id)));
  const sig = (l: BoardLine) => held(l).join('|');
  const bySig = (hand: boolean) => {
    const m = new Map<string, BoardLine[]>();
    for (const l of lines) if (!alone(l, hand)) m.set(sig(l), [...(m.get(sig(l)) ?? []), l]);
    return [...m.values()].filter((g) => g.length > 1);
  };
  const groups = bySig(true);
  // Who is out by hand only, against the grouping without it.
  const could = bySig(false).flat();
  const out = { pulled: could.filter((l) => !apart && pulled.has(l.id!)).map((l) => ({ id: l.id!, name: l.name, word: l.word })), apart: apart && could.length > 0 };
  if (groups.length === 0) return { lines: [...lines], groups: 0, alike: false, ...out };

  const projectOf = new Map(rows.map((r) => [r.id, r.project]));
  const marks = (g: BoardLine[]) => {
    const seen = new Map<string, string>();
    for (const id of g[0]!.ids) {
      const p = projectOf.get(id);
      if (p) seen.set(p.id, p.initials ?? p.name);
    }
    return [...seen.values()].join(' ');
  };
  const at = new Map<string, BoardLine>();
  for (const g of groups) {
    const first = g[0]!;
    const own = groups.length > 1 ? marks(g) : '';
    const said = own ? `${word} ${own}` : word;
    at.set(first.key, {
      // By what they share, not by who is first: taking the first out keeps the group the same group.
      key: `group:${hashOf(sig(first))}`,
      kind: 'group',
      id: null,
      name: `${said}: ${g.map((l) => l.name).join(', ')}`,
      word,
      marks: own || undefined,
      project: null,
      ids: first.ids,
      days: first.days,
      members: g.map((l) => ({ id: l.id!, name: l.name })),
    });
  }
  const inGroup = new Set(groups.flat().map((l) => l.key));
  const drawn = lines.flatMap((l) => (at.has(l.key) ? [at.get(l.key)!] : inGroup.has(l.key) ? [] : [l]));
  const alike = groups.length === 1 && drawn.every((l) => l.kind === 'group' || l.kind === 'nocast');
  return { lines: drawn, groups: groups.length, alike, ...out };
}

/** A short stable name for a long key (a group's rows): FNV-1a, base 36. */
function hashOf(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

/** The days the Board compares (ADR-338, amended): `from`…`to`, ISO days. */
export interface BoardWindow {
  from: string;
  to: string;
}

/**
 * THE WINDOW THE BOARD COMPARES (ADR-338 § 2, amended by the coordinator on
 * 03-12): who does the same, who has a clash and which lines come first are
 * read off this window, never off everything loaded (the quiet look-ahead
 * loads the next month before the reader is near it, and the columns must not
 * jump for a month nobody sees). It is the window loaded when the Board opens
 * or the scope changes: while the reader has not moved (`moved` false) it is
 * what is loaded, the opening's own look-ahead included. Once they move it
 * grows only to the end of the furthest month they have really reached
 * (`seen`: the month on screen, as the earlier months asked for or a date
 * gone to are), and back to where the loaded window starts when earlier
 * months come. It never shrinks while the scope stays. So a group parts only
 * when the month where its people differ is in front of the reader, and what
 * is seen is always true.
 */
export function boardWindow(prev: BoardWindow | null, loaded: BoardWindow, { seen = null, moved = false }: { seen?: string | null; moved?: boolean } = {}): BoardWindow {
  if (!prev) return { ...loaded };
  const max = (a: string, b: string) => (a > b ? a : b);
  const end = moved ? (seen ? monthEnd(seen) : prev.to) : loaded.to;
  return { from: loaded.from < prev.from ? loaded.from : prev.from, to: max(end, prev.to) };
}
const monthEnd = (iso: string) => {
  const [y, m] = iso.split('-').map(Number);
  return new Date(Date.UTC(y!, m!, 0)).toISOString().slice(0, 10);
};
