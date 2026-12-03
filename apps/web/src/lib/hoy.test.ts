import { addManualThing, readPreparation } from './preparation';
import { describe, expect, it } from 'vitest';
import {
  yourStop,
  manyDay,
  DRAWN_WHOLE,
  COMING_TILES,
  COMING_TILES_WIDE,
  comingLimit,
  comingOpen,
  comingPlace,
  comingTiles,
  nextAfterToday,
  nextWhen,
  outsideToday,
  piecePerformance,
  pulseRowInScope,
  rowsSayCity,
  scopePulseInput,
  showsDay,
  visibleComingTiles,
  waitingDrawsPills,
  waitingPills,
  waitingRowCount,
  whoGoes,
  composerSpace,
  hollowCount,
} from './hoy';
import { resolveScope, type NavLine, type NavProject, type NavWorkspace } from './nav';
import { upcoming } from './pulse';
import { dayAgenda } from './day-agenda';
import type { DateEvent, PerformanceEvent } from './month-events';
import type { DeskItem } from './desk-feed';

const TZ = 'Europe/Madrid';
const NOW = new Date('2026-11-13T12:50:00Z'); // Friday 13, 13h50 in Madrid
const TODAY = '2026-11-13';

const mamemi = { id: 'p-mmi', slug: 'mamemi', name: 'MaMeMi', workspace_id: 'ws-muk' };
const avi = { id: 'p-avi', slug: 'avi', name: 'Avi', workspace_id: 'ws-avi' };

function perf(id: string, day: string, project = mamemi, o: Partial<PerformanceEvent> = {}): PerformanceEvent {
  return {
    id,
    slug: id,
    performed_at: day,
    status: 'confirmed',
    start_at: `${day}T18:00:00Z`,
    venue_name: 'Kursaal',
    city: 'Manresa',
    country: 'ES',
    line_id: null,
    project,
    venue: { name: 'Kursaal', city: 'Manresa', timezone: TZ },
    ...o,
  };
}
function date(id: string, startsAt: string, project = avi, o: Partial<DateEvent> = {}): DateEvent {
  return {
    id,
    kind: 'rehearsal',
    status: 'confirmed',
    title: null,
    starts_at: startsAt,
    ends_at: null,
    all_day: false,
    venue_name: 'Sala 2',
    city: null,
    project,
    venue: null,
    ...o,
  };
}

const workspaces = [
  { id: 'ws-muk', slug: 'muk-cia', name: 'MüK Cia' },
  { id: 'ws-avi', slug: 'avi', name: 'Avi' },
] as unknown as NavWorkspace[];
const projects = [
  { id: 'p-mmi', slug: 'mamemi', name: 'MaMeMi', workspaceId: 'ws-muk' },
  { id: 'p-avi', slug: 'avi', name: 'Avi', workspaceId: 'ws-avi' },
] as unknown as NavProject[];
const scopedTo = (pins: string[]) => resolveScope(pins, workspaces, [] as NavLine[], projects);
const everything = scopedTo([]);
const onMamemi = scopedTo(['p:p-mmi']);

describe('the scope narrows the pulse (ADR-202 § 13, tarea 145)', () => {
  const rows = { performances: [perf('show', '2026-11-19')], dates: [date('reh', '2026-11-13T09:00:00Z')], viewerTz: TZ };

  it('unscoped, every row stays, the same object', () => {
    expect(scopePulseInput(rows, everything)).toBe(rows);
  });

  it('scoped to a project, only its rows stay', () => {
    const scoped = scopePulseInput(rows, onMamemi);
    expect(scoped.performances.map((p) => p.id)).toEqual(['show']);
    expect(scoped.dates).toEqual([]);
    expect(pulseRowInScope(onMamemi, rows.dates[0])).toBe(false);
  });

  it('a space pin keeps the rows of its projects', () => {
    expect(scopePulseInput(rows, scopedTo(['s:avi'])).dates.map((d) => d.id)).toEqual(['reh']);
  });
});

describe('«1 más hoy fuera de…» (ADR-202 § 14, ADR-203 § 8)', () => {
  const rows = {
    performances: [perf('press', TODAY, mamemi, { start_at: `${TODAY}T15:00:00Z` })],
    dates: [date('reh', `${TODAY}T09:00:00Z`), date('later', '2026-11-20T09:00:00Z')],
    viewerTz: TZ,
  };

  it('counts today\'s rows the scope leaves out, the gone-by included, never another day\'s', () => {
    expect(outsideToday(rows, onMamemi, TODAY)).toBe(1);
  });

  it('unscoped, nothing is outside', () => {
    expect(outsideToday(rows, everything, TODAY)).toBe(0);
  });
});

describe('«Coming up»: one tile per day (ADR-202 § 6)', () => {
  it('groups by day after today, two a tile and «+N», within two weeks', () => {
    const rows = {
      performances: [
        perf('a', '2026-11-14', mamemi, { start_at: '2026-11-14T19:30:00Z' }),
        perf('b', '2026-11-19'),
        perf('far', '2026-12-12'),
      ],
      dates: [
        date('t1', '2026-11-14T08:12:00Z'),
        date('t2', '2026-11-14T10:00:00Z'),
        date('today', `${TODAY}T15:00:00Z`),
      ],
      viewerTz: TZ,
    };
    const tiles = comingTiles(upcoming(rows, NOW, 40), TODAY);
    expect(tiles.map((t) => t.day)).toEqual(['2026-11-14', '2026-11-19']);
    expect(tiles[0].items.map((x) => x.ref.id)).toEqual(['t1', 't2']);
    expect(tiles[0].more).toBe(1);
  });

  it('the dot: some performance of the day still needs something, by the record\'s rule (ADR-211 § 3)', () => {
    const performances = [
      perf('ok', '2026-11-14', mamemi, { person_ids: ['p'], has_bolo: true }),
      perf('nobolo', '2026-11-15', mamemi, { has_bolo: false }),
      perf('nohour', '2026-11-16', mamemi, { start_at: null }),
      perf('hold', '2026-11-17', mamemi, { status: 'hold', start_at: null, hold_notice_days: 0 }),
    ];
    const dates = [date('trip', '2026-11-18T08:00:00Z', avi, { kind: 'travel_day' })];
    const tiles = comingTiles(upcoming({ performances, dates, viewerTz: TZ }, NOW, 40), TODAY);
    expect(tiles.map((t) => [t.day, t.missing, t.open])).toEqual([
      ['2026-11-14', false, 0],
      ['2026-11-15', true, 1],
      ['2026-11-16', true, 1],
      ['2026-11-17', false, 0],
      ['2026-11-18', false, 0],
    ]);
    // Open is neutral: none of these has hurry (hold deadline, unshared sheet).
    expect(tiles.every((t) => t.urgent === null)).toBe(true);
  });

  it('the tile follows its project\'s preparation list (ADR-221): what is off does not count', () => {
    const performances = [perf('nohour', '2026-11-16', mamemi, { start_at: null })];
    const coming = upcoming({ performances, dates: [], viewerTz: TZ }, NOW, 40);
    const off = readPreparation({ items: [{ id: 'hours', on: false }] });
    expect(comingTiles(coming, TODAY).map((t) => t.open)).toEqual([1]);
    expect(comingTiles(coming, TODAY, 10, () => off).map((t) => [t.missing, t.open])).toEqual([[false, 0]]);
  });

  it('the project\'s own open things count in the tile (ADR-221, fase 3), and a closed one does not', () => {
    const list = addManualThing(readPreparation(null), 'Rider', 'm_rider001');
    const performances = [
      perf('open', '2026-11-16', mamemi, { prep: null }),
      perf('done', '2026-11-17', mamemi, { prep: { m_rider001: { estado: 'hecho' } } }),
    ];
    const coming = upcoming({ performances, dates: [], viewerTz: TZ }, NOW, 40);
    expect(comingTiles(coming, TODAY, 10, () => list).map((t) => [t.day, t.open])).toEqual([
      ['2026-11-16', 1],
      ['2026-11-17', 0],
    ]);
  });

  it('the tile is amber only for a thing inside its days, and says which and when (ADR-221, fase 4)', () => {
    const performances = [perf('nohour', '2026-11-16', mamemi, { start_at: null })];
    const coming = upcoming({ performances, dates: [], viewerTz: TZ }, NOW, 40);
    const never = comingTiles(coming, TODAY, 10, () => readPreparation(null));
    expect(never[0].urgent).toBeNull();
    const hurry = comingTiles(coming, TODAY, 10, () => readPreparation({ items: [{ id: 'hours', on: true, days: 10 }] }));
    expect(hurry[0].urgent).toMatchObject({ what: 'hours', day: '2026-11-16' });
    expect(hurry[0].urgent?.item?.ref.id).toBe('nohour');
  });

  it('one amber a screen (ADR-227): only what falls due first; the rest, a grey figure of performances', () => {
    const list = readPreparation({ items: [{ id: 'hours', on: true, days: 10 }] });
    const performances = [
      perf('a', '2026-11-16', mamemi, { start_at: null }),
      perf('b', '2026-11-15', mamemi, { start_at: null }),
      perf('c', '2026-11-26', mamemi, { start_at: null }),
      perf('ok', '2026-11-17', mamemi, { person_ids: ['p'], has_bolo: true }),
    ];
    const coming = upcoming({ performances, dates: [], viewerTz: TZ }, NOW, 40);
    const tiles = comingTiles(coming, TODAY, Infinity, () => list);
    expect(tiles.map((t) => [t.day, t.openShows])).toEqual([
      ['2026-11-15', 1],
      ['2026-11-16', 1],
      ['2026-11-17', 0],
      ['2026-11-26', 1],
    ]);
    const open = comingOpen(tiles);
    expect(open.urgentDay).toBe('2026-11-15');
    expect(open.urgent?.item?.ref.id).toBe('b');
    expect(open.rest).toBe(2);
    // Nothing with hurry: no amber, and the figure counts them all.
    const calm = comingOpen(comingTiles(coming, TODAY, Infinity, () => readPreparation(null)));
    expect(calm).toEqual({ urgent: null, urgentDay: null, rest: 3 });
    expect(comingOpen([])).toEqual({ urgent: null, urgentDay: null, rest: 0 });
  });

  it('«Te espera» without pills when three things or fewer are all rows (ADR-229)', () => {
    expect(waitingDrawsPills(2, 3)).toBe(false);
    expect(waitingDrawsPills(3, 3)).toBe(false);
    expect(waitingDrawsPills(3, 5)).toBe(false);
    expect(waitingDrawsPills(4, 5)).toBe(true);
    // Rows folded (calm, a gig day): the pills are the only count.
    expect(waitingDrawsPills(2, 0)).toBe(true);
  });

  it('ten tiles at most', () => {
    const performances = Array.from({ length: 13 }, (_, i) => perf(`p${i}`, `2026-11-${String(14 + i).padStart(2, '0')}`));
    const tiles = comingTiles(upcoming({ performances, dates: [], viewerTz: TZ }, NOW, 40), TODAY);
    expect(tiles).toHaveLength(COMING_TILES);
  });

  it('the phone draws the whole two weeks, ten days at most, each whole (ADR-298)', () => {
    const performances = Array.from({ length: 6 }, (_, i) => perf(`p${i}`, `2026-11-${String(14 + i * 2).padStart(2, '0')}`));
    const dates = [date('d1', '2026-11-14T08:00:00Z'), date('d2', '2026-11-14T09:00:00Z')];
    const coming = upcoming({ performances, dates, viewerTz: TZ }, NOW, 40);
    const tiles = comingTiles(coming, TODAY, comingLimit('phone', true));
    expect(tiles.map((t) => t.day)).toEqual(['2026-11-14', '2026-11-16', '2026-11-18', '2026-11-20', '2026-11-22', '2026-11-24']);
    // A day keeps its «+N»: the strip cuts whole days, never things inside a tile.
    expect(tiles[0].more).toBe(1);
  });

  it('the phone strip stops at ten days and at two weeks (ADR-298)', () => {
    const daily = Array.from({ length: 16 }, (_, i) => perf(`p${i}`, `2026-11-${String(14 + i).padStart(2, '0')}`));
    expect(comingTiles(upcoming({ performances: daily, dates: [], viewerTz: TZ }, NOW, 40), TODAY, comingLimit('phone', true))).toHaveLength(10);
    const sparse = [perf('a', '2026-11-15'), perf('b', '2026-11-27'), perf('c', '2026-11-28')];
    expect(comingTiles(upcoming({ performances: sparse, dates: [], viewerTz: TZ }, NOW, 40), TODAY, comingLimit('phone', true)).map((t) => t.day)).toEqual([
      '2026-11-15',
      '2026-11-27',
    ]);
  });

  it('the hollow piece names the first thing after today, however far', () => {
    const coming = upcoming({ performances: [perf('far', '2026-12-12')], dates: [], viewerTz: TZ }, NOW, 40);
    expect(comingTiles(coming, TODAY)).toEqual([]);
    expect(nextAfterToday(coming, TODAY)?.ref.id).toBe('far');
  });

  it('the hollow piece says the year of a next thing that is not near, in the four languages', () => {
    const today = '2026-11-14';
    expect(nextWhen('2026-11-15', today, 'es')).toBe('mañana');
    expect(nextWhen('2026-11-26', today, 'en')).toBe('Thu 26 Nov');
    expect(nextWhen('2031-01-15', today, 'es')).toBe('mié 15 ene 2031');
    expect(nextWhen('2031-01-15', today, 'ca')).toBe('dc 15 gen 2031');
    expect(nextWhen('2031-01-15', today, 'en')).toBe('Wed 15 Jan 2031');
    expect(nextWhen('2031-01-15', today, 'fr')).toBe('mer 15 janv 2031');
  });
});

describe('«Te espera»: pills and rows (ADR-202 § 7, ADR-203 § 5 and § 9)', () => {
  const item = (concern: DeskItem['concern'], verbKey: string | null = null) => ({ concern, verbKey });

  it('one pill per kind with its figure, in a fixed order', () => {
    expect(
      waitingPills([item('task'), item('conversation', 'reply'), item('conversation', 'chase'), item('task'), item('money')]),
    ).toEqual([
      { kind: 'calls', n: 1 },
      { kind: 'replies', n: 1 },
      { kind: 'tasks', n: 2 },
      { kind: 'money', n: 1 },
    ]);
  });

  it('three rows a normal day or a gig day (ADR-238), five a day with nothing, none in calm', () => {
    expect(waitingRowCount({ calm: false, empty: false })).toBe(3);
    expect(waitingRowCount({ calm: false, empty: true })).toBe(5);
    expect(waitingRowCount({ calm: true, empty: true })).toBe(0);
  });
});

describe('the day\'s rows say their city only across cities', () => {
  it('one city, the rows keep quiet: the piece already says it', () => {
    expect(rowsSayCity(['Girona', 'Girona', null, 'girona '])).toBe(false);
  });
  it('more than one city, every row says it', () => {
    expect(rowsSayCity(['Barcelona', 'Girona'])).toBe(true);
  });
  it('rows without a city do not count', () => {
    expect(rowsSayCity([null, undefined, '', 'Girona'])).toBe(false);
    expect(rowsSayCity([])).toBe(false);
  });
});

describe('two or more performances today: none weighs more (ADR-207)', () => {
  const at = (h: string) => `${TODAY}T${h}:00:00Z`;
  const day = (performances: PerformanceEvent[], now: string, dates: DateEvent[] = []) =>
    dayAgenda({ performances, dates, viewerTz: TZ }, TODAY, new Date(now));
  const noon = perf('noon', TODAY, mamemi, { start_at: at('11') });
  const night = perf('night', TODAY, mamemi, { start_at: at('20') });

  it('one performance, the focus speaks; a rehearsal beside it does not count', () => {
    expect(showsDay(day([night], at('09'), [date('reh', at('10'))]))).toBeNull();
  });

  it('two of one project: their hours, the first ahead, nothing begun', () => {
    const s = showsDay(day([night, noon], at('09')))!;
    expect(s.shows.map((p) => p.ref.id)).toEqual(['noon', 'night']);
    expect(s.oneProject).toBe(true);
    expect(s.hours.map((p) => p.ref.id)).toEqual(['noon', 'night']);
    expect([s.on, s.ahead?.ref.id, s.begun]).toEqual([null, 'noon', false]);
  });

  it('two projects: not one project', () => {
    expect(showsDay(day([noon, perf('other', TODAY, avi, { start_at: at('20') })], at('09')))!.oneProject).toBe(false);
  });

  it('three or more: the first and the last hour', () => {
    const s = showsDay(day([noon, night, perf('mid', TODAY, mamemi, { start_at: at('16') })], at('09')))!;
    expect(s.shows).toHaveLength(3);
    expect(s.hours.map((p) => p.ref.id)).toEqual(['noon', 'night']);
  });

  it('while one is on: it is the one on, it has begun, and the actions follow it', () => {
    const a = day([noon, night], at('12'));
    const s = showsDay(a)!;
    expect([s.on?.ref.id, s.begun]).toEqual(['noon', true]);
    expect(piecePerformance(a)?.ref.id).toBe('noon');
  });

  it('during its load-in a performance is not on: the first is still ahead', () => {
    const loadIn = (id: string, h: string, start: string) =>
      perf(id, TODAY, mamemi, {
        start_at: at(start),
        schedule: [
          { kind: 'load_in', label: null, at: at(h), ends_at: null },
          { kind: 'start', label: null, at: at(start), ends_at: null },
        ],
      });
    const s = showsDay(day([loadIn('noon', '09', '11'), night], at('10')))!;
    expect([s.on, s.ahead?.ref.id, s.begun]).toEqual([null, 'noon', false]);
  });

  it('the actions go to the next to start, not to what the focus is', () => {
    const a = day([noon, night], at('09'), [date('reh', at('08'), avi, { ends_at: at('10') })]);
    expect(a.points[a.focus!].ref.of).toBe('date');
    expect(piecePerformance(a)?.ref.id).toBe('noon');
  });
});

describe('«tu hora»: the first stop of the day when the list names you (ADR-234)', () => {
  const perf = (over: Record<string, unknown> = {}) =>
    ({
      id: 'p',
      performed_at: '2026-11-21T19:00:00Z',
      start_at: '2026-11-21T19:00:00Z',
      load_in_at: '2026-11-21T15:00:00Z',
      soundcheck_at: '2026-11-21T17:30:00Z',
      commitments: [{ person_id: 'me', state: 'going' }],
      ...over,
    }) as unknown as Parameters<typeof yourStop>[0];

  it('named by your «voy»: the earliest hour of the running order', () => {
    expect(yourStop(perf(), 'me')?.at).toBe('2026-11-21T15:00:00Z');
  });
  it('named by the roster too', () => {
    expect(yourStop(perf({ commitments: [], person_ids: ['me'] }), 'me')?.at).toBe('2026-11-21T15:00:00Z');
  });
  it('not named, «no voy», nobody, or no hours: nothing', () => {
    expect(yourStop(perf(), 'other')).toBeNull();
    expect(yourStop(perf({ commitments: [{ person_id: 'me', state: 'not_going' }] }), 'me')).toBeNull();
    expect(yourStop(perf(), null)).toBeNull();
    expect(yourStop(perf({ start_at: null, load_in_at: null, soundcheck_at: null }), 'me')).toBeNull();
  });
});

describe('many things in a day: from the fourth, lines (ADR-237)', () => {
  const at = (h: string) => `${TODAY}T${h}:00:00Z`;
  const day = (performances: PerformanceEvent[], now: string) => dayAgenda({ performances, dates: [], viewerTz: TZ }, TODAY, new Date(now));
  const four = ['10', '12', '16', '20'].map((h) => perf(`p${h}`, TODAY, mamemi, { start_at: at(h) }));

  it('three are drawn whole: no count', () => {
    expect(DRAWN_WHOLE).toBe(3);
    expect(manyDay(day(four.slice(0, 3), at('09')), new Date(at('09')))).toBeNull();
  });

  it('four: counted, with what is on and only what is left of today', () => {
    const now = at('13');
    const m = manyDay(day(four, now), new Date(now))!;
    expect(m.count).toBe(4);
    expect(m.on).toBe(1);
    expect(m.left.map((p) => p.ref.id)).toEqual(['p12', 'p16', 'p20']);
  });

  it('the tiles of «Coming up» keep everything of the day to count it', () => {
    const tiles = comingTiles(
      four.map((p) => ({ day: '2026-11-14', at: p.start_at, ref: { of: 'performance', id: p.id, row: p, tz: null, tentative: false } }) as never),
      TODAY,
    );
    expect(tiles[0].all).toHaveLength(4);
    expect(tiles[0].items).toHaveLength(2);
  });
});

describe('visibleComingTiles and comingPlace (Hoy desktop 3×2)', () => {
  it('slices to COMING_TILES_WIDE (6) and preserves an urgent day beyond the cap', () => {
    const tiles = Array.from({ length: 8 }, (_, i) => ({ day: `2026-11-${String(14 + i).padStart(2, '0')}` })) as never[];
    expect(COMING_TILES_WIDE).toBe(6);
    expect(visibleComingTiles(tiles, COMING_TILES_WIDE, '2026-11-15').map((t) => t.day)).toHaveLength(6);
    const withLateUrgent = visibleComingTiles(tiles, COMING_TILES_WIDE, '2026-11-21');
    expect(withLateUrgent).toHaveLength(6);
    expect(withLateUrgent.at(-1)?.day).toBe('2026-11-21');
  });

  it('a trip named by its ends reads as is; one that knows only where it goes reads «to …» (ADR-257)', () => {
    expect(comingPlace({ lead: 'to', name: 'Donostia', city: null }, 'to')).toBe('to Donostia');
    expect(comingPlace({ lead: null, name: 'Zaragoza → Barcelona', city: null }, 'a')).toBe('Zaragoza → Barcelona');
    expect(comingPlace({ lead: null, name: 'Kursaal', city: 'Manresa' }, 'to')).toBe('Manresa');
  });
});

describe('comingLimit (ADR-250, ADR-298)', () => {
  it('the wide grid leaves its last cell to the Planner card; the phone strip and the column draw ten', () => {
    expect(comingLimit('wide', true)).toBe(COMING_TILES_WIDE - 1);
    expect(comingLimit('wide', false)).toBe(COMING_TILES_WIDE);
    expect(comingLimit('phone', true)).toBe(COMING_TILES);
    expect(comingLimit('phone', false)).toBe(COMING_TILES);
    expect(comingLimit('column', true)).toBe(COMING_TILES);
  });
});

describe('whoGoes: one source, each person once (ADR-256)', () => {
  const names = new Map([['a', 'Anouk'], ['b', 'Bernat'], ['m', 'Marco']]);
  it('«voy» is confirmed, the list without an answer is open, nobody twice', () => {
    const p = {
      person_ids: ['a', 'b', 'm', 'b'],
      commitments: [
        { person_id: 'a', state: 'going' as const },
        { person_id: 'a', state: 'going' as const },
        { person_id: 'm', state: 'not_going' as const },
      ],
    };
    expect(whoGoes(p, names)).toEqual({ said: ['Anouk'], open: ['Bernat'] });
  });
});

describe('composerSpace: «+» writes where today is (ADR-256)', () => {
  const spaces = [{ id: 'personal' }, { id: 'cia' }, { id: 'other' }];
  it('the space in scope, else today’s performance’s, else the last used, else the first', () => {
    expect(composerSpace(spaces, ['other', 'cia', null])).toBe('other');
    expect(composerSpace(spaces, [null, 'cia', 'other'])).toBe('cia');
    expect(composerSpace(spaces, [null, 'gone', 'other'])).toBe('other');
    expect(composerSpace(spaces, [null, null, null])).toBe('personal');
  });
});

describe('«Mañana» inside the piece and the quiet night (H5, ADR-270)', async () => {
  const { tomorrowInPiece, workQuiet } = await import('./hoy');
  const at = (x: string | null) => ({ at: x });
  it('nothing of today left: tomorrow goes in the piece', () => {
    expect(tomorrowInPiece(null, { day: '2026-11-29' }, '2026-11-28')).toBe(true);
    expect(tomorrowInPiece({ next: null, points: [at('2026-11-28T20:00:00Z')] } as never, { day: '2026-11-29' }, '2026-11-28')).toBe(true);
  });
  it('something of today still ahead, or what comes is not tomorrow: no', () => {
    expect(tomorrowInPiece({ next: 0, points: [at('2026-11-28T20:00:00Z')] } as never, { day: '2026-11-29' }, '2026-11-28')).toBe(false);
    expect(tomorrowInPiece(null, { day: '2026-11-30' }, '2026-11-28')).toBe(false);
    expect(tomorrowInPiece(null, null, '2026-11-28')).toBe(false);
  });
  it('a day of no hours lets tomorrow in', () => {
    expect(tomorrowInPiece({ next: 0, points: [at(null)] } as never, { day: '2026-11-29' }, '2026-11-28')).toBe(true);
  });
  it('work keeps quiet from 22h to 8h on the viewer clock', () => {
    expect(workQuiet(new Date('2026-11-28T22:55:00Z'), 'Europe/Madrid')).toBe(true); // 23:55
    expect(workQuiet(new Date('2026-11-28T06:59:00Z'), 'Europe/Madrid')).toBe(true); // 7:59
    expect(workQuiet(new Date('2026-11-28T07:00:00Z'), 'Europe/Madrid')).toBe(false); // 8:00
    expect(workQuiet(new Date('2026-11-28T20:59:00Z'), 'Europe/Madrid')).toBe(false); // 21:59
  });
});

describe('«Cerrar el bolo» the day after (G6, ADR-270)', async () => {
  const { bolosToClose } = await import('./hoy');
  const bolo = (over: Record<string, unknown>) =>
    ({
      id: 'b1', project_id: 'p', line_id: null, conversation_id: null, venue_name: 'Teatro de las Esquinas', city: 'Zaragoza', country: 'ES',
      fee_amount: 5512, fee_currency: 'EUR', status: 'confirmed', collected: 0, function_count: 2,
      first_performed_at: '2026-11-28', last_performed_at: '2026-11-29', project: null, ...over,
    }) as never;
  const ctx = { invoicesByBolo: new Map(), termsByPayer: new Map(), modeOf: () => 'legal' as const, today: new Date('2026-11-30T09:00:00Z') };
  it('the day after its last performance, a bolo to invoice asks', () => {
    expect(bolosToClose([bolo({})], ctx, '2026-11-30').map((x) => x.bolo.id)).toEqual(['b1']);
  });
  it('not on the day, not after three days, not without a fee', () => {
    expect(bolosToClose([bolo({})], { ...ctx, today: new Date('2026-11-29T20:00:00Z') }, '2026-11-29')).toEqual([]);
    expect(bolosToClose([bolo({})], { ...ctx, today: new Date('2026-12-03T09:00:00Z') }, '2026-12-03')).toEqual([]);
    expect(bolosToClose([bolo({ fee_amount: null })], ctx, '2026-11-30')).toEqual([]);
  });
});

describe('the hollow piece counts the days (tarea 208)', () => {
  const rows = (performances: PerformanceEvent[]) => upcoming({ performances, dates: [], viewerTz: TZ }, NOW, 40);
  it('says how many days and what is open of that day, at most two, in grey', () => {
    const performances = [
      perf('g', '2026-11-22', mamemi, { roadsheet_links: 0, person_ids: ['a', 'b', 'c'], commitments: [{ person_id: 'a', state: 'going' }] as PerformanceEvent['commitments'] }),
    ];
    const coming = rows(performances);
    const tiles = comingTiles(coming, TODAY);
    const c = hollowCount(nextAfterToday(coming, TODAY)!, TODAY, tiles, { urgentDay: null });
    expect(c.days).toBe(9);
    expect(c.before).toEqual([
      { what: 'roadsheet', n: 1 },
      { what: 'unanswered', n: 2 },
    ]);
    expect(c.urgent).toBe(false);
  });

  it('is the screen\'s amber only when its day is the urgent one, and the urgent kind goes first', () => {
    const performances = [perf('g', '2026-11-16', mamemi, { roadsheet_links: 0, start_at: null })];
    const coming = rows(performances);
    const tiles = comingTiles(coming, TODAY);
    const open = comingOpen(tiles);
    expect(open.urgentDay).toBe('2026-11-16');
    const c = hollowCount(coming[0]!, TODAY, tiles, { urgentDay: open.urgentDay });
    expect(c.urgent).toBe(true);
    expect(c.before[0]!.what).toBe(open.urgent!.what);
    // In calm or at night the page passes no urgent day and nothing open.
    const quiet = hollowCount(coming[0]!, TODAY, tiles, { urgentDay: null, open: false });
    expect(quiet).toEqual({ days: 3, before: [], urgent: false, rank: null, door: null });
    expect(c.rank).toBe(3);
  });

  it('past two weeks the figure stays and nothing is said before', () => {
    const coming = rows([perf('far', '2026-12-06', mamemi, { roadsheet_links: 0, start_at: null })]);
    const c = hollowCount(coming[0]!, TODAY, comingTiles(coming, TODAY), { urgentDay: null });
    expect(c).toEqual({ days: 23, before: [], urgent: false, rank: null, door: null });
  });

  it('a hand thing with hurry is said first by its name, however many hand things are open (review of 02-12)', () => {
    // Three hand things open; only the third has hurry (days: 5).
    const list = readPreparation({
      items: [
        { id: 'm_aaaaaa01', name: 'Rider', on: true },
        { id: 'm_aaaaaa02', name: 'Catering', on: true },
        { id: 'm_aaaaaa03', name: 'Acreditaciones', on: true, days: 5 },
      ],
    });
    const coming = rows([perf('g', '2026-11-16', mamemi, { prep: null, roadsheet_links: 1, person_ids: [] , commitments: [{ person_id: 'a', state: 'going' }] as PerformanceEvent['commitments'] })]);
    const tiles = comingTiles(coming, TODAY, 10, () => list);
    const open = comingOpen(tiles);
    expect(open.urgent).toMatchObject({ what: 'hand', name: 'Acreditaciones' });
    const c = hollowCount(coming[0]!, TODAY, tiles, { urgentDay: open.urgentDay, listOf: () => list });
    expect(c.before[0]).toEqual({ what: 'hand', n: 1, name: 'Acreditaciones' });
    expect(c.urgent).toBe(true);
  });

  it('«sin decir voy» is not said when the project\'s list leaves the team off', () => {
    const off = readPreparation({ items: [{ id: 'team', on: false }] });
    const coming = rows([perf('t', '2026-11-14', mamemi, { person_ids: ['a'] })]);
    const c = hollowCount(coming[0]!, TODAY, comingTiles(coming, TODAY, 10, () => off), { listOf: () => off });
    expect(c.before.some((b) => b.what === 'unanswered')).toBe(false);
  });

  it('«Antes» opens the performance it speaks of, not the trip the count opens (review of 02-12)', () => {
    const trip = date('trip', '2026-11-16T07:00:00Z', mamemi, { kind: 'travel_day', title: null, venue_name: null });
    const show = perf('g', '2026-11-16', mamemi, { roadsheet_links: 0, start_at: null });
    const coming = upcoming({ performances: [show], dates: [trip], viewerTz: TZ }, NOW, 40);
    const next = nextAfterToday(coming, TODAY)!;
    expect(next.ref.id).toBe('trip');
    const tiles = comingTiles(coming, TODAY);
    const open = comingOpen(tiles);
    const c = hollowCount(next, TODAY, tiles, { urgentDay: open.urgentDay });
    expect(c.urgent).toBe(true);
    expect(c.door?.ref.id).toBe('g');
  });

  it('tomorrow is one day, and «sin bolo» is not said before a trip', () => {
    const coming = rows([perf('t', '2026-11-14', mamemi, { has_bolo: false, person_ids: ['a'] })]);
    const c = hollowCount(coming[0]!, TODAY, comingTiles(coming, TODAY));
    expect(c.days).toBe(1);
    expect(c.before).toEqual([{ what: 'unanswered', n: 1 }]);
  });
});
