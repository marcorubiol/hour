/**
 * Hoy's agenda (ADR-150): the day in order, the card moves with the clock,
 * the past dims, the show stays marked.
 */
import { describe, expect, test } from 'vitest';
import { agendaDay, agendaNow, agendaPoints, agendaRows, dayAgenda, theirTrips } from './day-agenda';
import { buildPersonAttribution } from './people';
import type { DateEvent, PerformanceEvent } from './month-events';

const TZ = 'Europe/Madrid';
const DAY = '2026-08-14';
// Madrid is UTC+2 in August: local 9h12 is 07:12Z.
const at = (local: string, day = DAY) => {
  const [h, m] = local.split(':').map(Number);
  return new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)), h - 2, m));
};
const iso = (local: string, day = DAY) => at(local, day).toISOString();

function perf(over: Partial<PerformanceEvent> = {}): PerformanceEvent {
  return {
    id: 'p-show',
    slug: 'p-show',
    performed_at: DAY,
    status: 'confirmed',
    start_at: null,
    venue_name: 'Teatre de Salt',
    city: 'Girona',
    country: null,
    line_id: null,
    project: { id: 'pr-gota', name: 'Gota', workspace_id: 'ws-a' } as PerformanceEvent['project'],
    venue: { timezone: TZ } as PerformanceEvent['venue'],
    ...over,
  };
}

function date(over: Partial<DateEvent> = {}): DateEvent {
  return {
    id: 'd1',
    kind: 'rehearsal',
    status: 'confirmed',
    title: null,
    starts_at: iso('12:00'),
    ends_at: iso('14:00'),
    all_day: false,
    venue_name: null,
    city: null,
    project: { id: 'pr-other', name: 'Avi', workspace_id: 'ws-a' } as DateEvent['project'],
    venue: null,
    ...over,
  };
}

const train = date({
  id: 'd-train',
  kind: 'travel_day',
  all_day: true,
  starts_at: `${DAY}T00:00:00Z`,
  ends_at: null,
  project: { id: 'pr-gota', name: 'Gota', workspace_id: 'ws-a' } as DateEvent['project'],
  stages: [
    {
      id: 's1',
      position: 1,
      mode: 'train',
      from_city: 'Barcelona',
      from_country: null,
      from_place: 'Sants',
      to_city: 'Girona',
      to_country: null,
      to_place: null,
      depart_at: iso('09:12'),
      arrive_at: iso('10:05'),
      depart_tz: null,
      arrive_tz: null,
      from_venue_id: null,
      to_venue_id: null,
      reference: 'K7Q2PX',
      notes: null,
    },
  ] as DateEvent['stages'],
});
const rehearsal = date({ id: 'd-reh' });
const show = perf({
  load_in_at: iso('11:00'),
  soundcheck_at: iso('17:00'),
  start_at: iso('20:30'),
  wrap_at: iso('22:00'),
});
const input = { performances: [show], dates: [rehearsal, train], viewerTz: TZ };

const word = (a: ReturnType<typeof dayAgenda>, i: number | null) => {
  if (i === null) return null;
  const w = a.points[i].what;
  return w.of === 'moment' ? w.key : w.of === 'stage' ? w.mode : w.kind;
};

describe('the day in order', () => {
  test('every moment, stage and date, in time order; the show is the main one', () => {
    const points = agendaPoints(input, DAY);
    expect(points.map((p) => (p.what.of === 'moment' ? p.what.key : p.what.of === 'stage' ? p.what.mode : p.what.kind))).toEqual([
      'train',
      'load_in',
      'rehearsal',
      'soundcheck',
      'start',
      'wrap',
    ]);
    expect(points.filter((p) => p.main).map((p) => p.what.of === 'moment' && p.what.key)).toEqual(['start']);
  });

  test('a wrap closes the sheet: it is never what you are in', () => {
    const a = dayAgenda(input, DAY, at('22:30'));
    expect(a.current).toBeNull();
    expect(a.headline).toBe('done');
  });
});

describe('the card moves with the day', () => {
  test('09h: the train in 12 minutes', () => {
    const a = dayAgenda(input, DAY, at('09:00'));
    expect(a.headline).toBe('countdown');
    expect(word(a, a.focus)).toBe('train');
    expect(a.past.some(Boolean)).toBe(false);
  });

  test('08h: more than an hour ahead, the card says the hour of the train', () => {
    const a = dayAgenda(input, DAY, at('08:00'));
    expect(a.headline).toBe('at');
    expect(word(a, a.focus)).toBe('train');
  });

  test('13h: inside the rehearsal (innermost), until 14h; the train is past', () => {
    const a = dayAgenda(input, DAY, at('13:00'));
    expect(a.headline).toBe('doing');
    expect(word(a, a.focus)).toBe('rehearsal');
    expect(a.until).toBe(iso('14:00'));
    expect(a.past[0]).toBe(true);
    // The load-in is not over: the rehearsal sits inside it.
    expect(a.past[1]).toBe(false);
  });

  test('10h30: in the load-in until 17h; the rehearsal at noon is its own row, not its end', () => {
    const a = dayAgenda(input, DAY, at('10:30'));
    // 11h00 is within the hour: the card counts down to the load-in.
    expect(a.headline).toBe('countdown');
    const b = dayAgenda(input, DAY, at('11:05'));
    expect(b.headline).toBe('countdown'); // the rehearsal in 55 min
    const c = dayAgenda(input, DAY, at('10:55'));
    expect(word(c, c.focus)).toBe('load_in');
    const d = dayAgenda({ ...input, dates: [train] }, DAY, at('11:30'));
    expect(d.headline).toBe('doing');
    expect(d.until).toBe(iso('17:00'));
  });

  test('15h: back in the load-in, until the soundcheck at 17h', () => {
    const a = dayAgenda(input, DAY, at('15:00'));
    expect(a.headline).toBe('doing');
    expect(word(a, a.focus)).toBe('load_in');
    expect(a.until).toBe(iso('17:00'));
    expect(a.past[2]).toBe(true);
  });

  test('16h20: the soundcheck in 40 minutes beats the load-in', () => {
    const a = dayAgenda(input, DAY, at('16:20'));
    expect(a.headline).toBe('countdown');
    expect(word(a, a.focus)).toBe('soundcheck');
    expect(word(a, a.current)).toBe('load_in');
  });

  test('20h: the show in 30 minutes', () => {
    const a = dayAgenda(input, DAY, at('20:00'));
    expect(a.headline).toBe('countdown');
    expect(word(a, a.focus)).toBe('start');
    expect(a.points[a.focus!].main).toBe(true);
  });

  test('21h: in the show, until the wrap', () => {
    const a = dayAgenda(input, DAY, at('21:00'));
    expect(a.headline).toBe('doing');
    expect(word(a, a.focus)).toBe('start');
    expect(a.until).toBe(iso('22:00'));
  });
});

describe('the headline counts the agenda’s own rows', () => {
  test('a show, a train and a rehearsal are three things: «función en Girona y 2 cosas más»', () => {
    const rows = agendaRows(agendaPoints(input, DAY));
    expect(rows.map((r) => r.id)).toEqual(['d-train', 'p-show', 'd-reh']);
  });

  test('a trip counts on the day its legs leave, whatever day its all-day row was stored on', () => {
    const stored = { ...train, starts_at: '2026-08-13T22:00:00Z' };
    expect(agendaRows(agendaPoints({ ...input, dates: [stored] }, DAY)).map((r) => r.id)).toEqual(['d-train', 'p-show']);
  });

  test('an all-day row without legs is on its stored calendar day (the month’s rule)', () => {
    const off = date({ id: 'd-off', kind: 'day_off', all_day: true, starts_at: `${DAY}T00:00:00Z`, ends_at: null });
    expect(agendaPoints({ performances: [], dates: [off], viewerTz: 'America/New_York' }, DAY).map((p) => p.ref.id)).toEqual(['d-off']);
  });

  test('«lo mío» drops the company date from the count as from the agenda', () => {
    const axis = buildPersonAttribution({
      pinnedPersonIds: ['me'],
      team: [{ person_id: 'me', workspace_id: 'ws-a', slug: 'me', full_name: 'Me', project_ids: ['pr-gota', 'pr-other'] }],
      viewScope: () => 'mine',
    });
    const mine = { performances: [{ ...show, person_ids: ['me'] }], dates: [{ ...train, commitments: [{ person_id: 'me', state: 'going' as const }] }, rehearsal], viewerTz: TZ, axis };
    expect(agendaRows(agendaPoints(mine, DAY)).map((r) => r.id)).toEqual(['d-train', 'p-show']);
  });
});

describe('an all-day row on a later day is not the card (ADR-153; E2E bolo-guest-frame)', () => {
  // A hold with no hour on file, on a later day: all a bolo guest may have.
  const hold = perf({ id: 'p-hold', performed_at: '2026-08-18', status: 'hold_1', start_at: null });

  test('the day before, Hoy has no agenda: the hold waits in «Después»', () => {
    expect(agendaDay({ performances: [hold], dates: [], viewerTz: TZ }, at('23:30', '2026-08-17'))).toBeNull();
  });

  test('on its own day, it is the agenda, and what you are in', () => {
    const input1 = { performances: [hold], dates: [], viewerTz: TZ };
    const now = at('10:00', '2026-08-18');
    expect(agendaDay(input1, now)).toBe('2026-08-18');
    const a = dayAgenda(input1, '2026-08-18', now);
    expect(a.focus).toBe(0);
    expect(a.headline).toBe('doing');
  });

  test('before a timed day, the all-day row ahead is next only while nothing timed comes first', () => {
    const a = dayAgenda(input, DAY, at('08:00', '2026-08-13'));
    expect(word(a, a.focus)).toBe('train');
  });
});

describe('which day', () => {
  const tomorrow = perf({ id: 'p-tom', performed_at: '2026-08-15', start_at: iso('20:00', '2026-08-15') });
  // A train tomorrow at 7h, nothing left today.
  const early = date({
    id: 'd-early',
    kind: 'travel_day',
    all_day: false,
    starts_at: iso('07:00', '2026-08-15'),
    ends_at: iso('09:00', '2026-08-15'),
  });

  test('today while anything of it is still on or ahead', () => {
    expect(agendaDay({ ...input, performances: [show, tomorrow] }, at('21:00'))).toBe(DAY);
  });

  test('once today is over, no day: the card is for today (ADR-153)', () => {
    expect(agendaDay({ ...input, performances: [show, tomorrow] }, at('22:30'))).toBeNull();
  });

  test('at 23h with a train tomorrow at 7h, no card; at midnight it is today', () => {
    const night = { performances: [], dates: [early], viewerTz: TZ };
    expect(agendaDay(night, at('23:00'))).toBeNull();
    expect(agendaDay(night, at('00:00', '2026-08-15'))).toBe('2026-08-15');
    const a = dayAgenda(night, '2026-08-15', at('00:00', '2026-08-15'));
    expect(a.focus).toBe(0);
    expect(a.headline).toBe('at');
  });
});

describe('the same rows as the pulse', () => {
  test('a company date of a project you are not on is not on your day', () => {
    const axis = buildPersonAttribution({
      pinnedPersonIds: ['me'],
      team: [
        { person_id: 'me', workspace_id: 'ws-a', slug: 'me', full_name: 'Me', project_ids: ['pr-gota'] },
        { person_id: 'you', workspace_id: 'ws-a', slug: 'you', full_name: 'You', project_ids: ['pr-other'] },
      ],
    });
    const points = agendaPoints({ ...input, axis }, DAY);
    expect(points.some((p) => p.ref.id === 'd-reh')).toBe(false);
    expect(points.some((p) => p.ref.id === 'd-train')).toBe(true);
  });

  test('a cancelled row is not on the day', () => {
    expect(agendaPoints({ ...input, performances: [{ ...show, status: 'cancelled' }] }, DAY).some((p) => p.ref.id === 'p-show')).toBe(false);
  });
});

describe('one now for the rail and the card (ADR-256)', () => {
  // Carga 12–15h, Dinar 15–16h (a free moment), prueba de sonido 17h, función 20h.
  const day = perf({
    id: 'p-day',
    start_at: iso('20:00'),
    schedule: [
      { kind: 'load_in', label: null, at: iso('12:00'), ends_at: iso('15:00') },
      { kind: null, label: 'Dinar', at: iso('15:00'), ends_at: iso('16:00') },
      { kind: 'soundcheck', label: null, at: iso('17:00'), ends_at: null },
      { kind: 'start', label: null, at: iso('20:00'), ends_at: null },
    ],
  });
  const only = { performances: [day], dates: [], viewerTz: TZ };

  test('a moment lasts until its written end: Dinar until 16h, not until the soundcheck', () => {
    const a = dayAgenda(only, DAY, at('15:15'));
    expect(a.points[a.current!].what).toEqual({ of: 'moment', key: null, label: 'Dinar' });
    expect(a.until).toBe(iso('16:00'));
    const now = agendaNow(only, at('15:15'));
    expect(now.doing?.word).toEqual({ of: 'moment', label: 'Dinar' });
    expect(now.until?.at).toBe(iso('16:00'));
  });

  test('between the end and the next moment you are free until it', () => {
    const a = dayAgenda(only, DAY, at('16:15'));
    expect(a.current).toBeNull();
    expect(word(a, a.next)).toBe('soundcheck');
    const now = agendaNow(only, at('16:15'));
    expect(now.doing).toBeNull();
    expect(now.until?.at).toBe(iso('17:00'));
  });

  test('one «now» (ADR-319): the rail marks the stop the card marks', () => {
    // Dinar until 16h, the soundcheck at 17h: more than an hour away, the card is on Dinar.
    expect(agendaNow(only, at('15:15')).marks).toBe('doing');
    // At 16h05, free: the soundcheck in 55 min is the card's, and the rail's.
    expect(agendaNow(only, at('16:05')).marks).toBe('then');
  });

  test('inside a performance, what comes next is its next moment, not its first', () => {
    expect(agendaNow(only, at('15:15')).then).toMatchObject({ word: { of: 'step', key: 'soundcheck' }, at: iso('17:00') });
    expect(agendaNow(only, at('09:00')).then).toBeNull();
  });
});

describe('the card is your day (ADR-256)', () => {
  const ME = 'me';
  const trip = (id: string, commitments: { person_id: string; state: 'going' | 'not_going' }[]) =>
    date({ ...train, id, commitments } as Partial<DateEvent>);
  const mine = { performances: [show], viewerTz: TZ, me: ME };

  test('a trip you said «no puedo» to, or whose list names only others, leaves your day', () => {
    const no = trip('d-no', [{ person_id: ME, state: 'not_going' }]);
    const theirs = trip('d-theirs', [{ person_id: 'bernat', state: 'going' }]);
    const yours = trip('d-yours', [{ person_id: ME, state: 'going' }]);
    const open = trip('d-open', []);
    const ids = (dates: DateEvent[]) => new Set(agendaPoints({ ...mine, dates }, DAY).map((p) => p.ref.id));
    expect(ids([no, theirs]).has('d-no')).toBe(false);
    expect(ids([no, theirs]).has('d-theirs')).toBe(false);
    expect(ids([yours, open])).toEqual(new Set(['p-show', 'd-yours', 'd-open']));
    expect(theirTrips({ ...mine, dates: [no, theirs, yours, open] }, DAY).map((d) => d.id)).toEqual(['d-no', 'd-theirs']);
  });

  test('without a person, every trip stays', () => {
    const theirs = trip('d-theirs', [{ person_id: 'bernat', state: 'going' }]);
    expect(agendaPoints({ performances: [], dates: [theirs], viewerTz: TZ }, DAY)).toHaveLength(1);
  });
});

describe('the rail’s NEXT is the next leg of your trip (ADR-270)', () => {
  test('before the train of today, NEXT is the train, not tomorrow', () => {
    const now = agendaNow({ performances: [], dates: [train], viewerTz: TZ }, at('08:30'));
    expect(now.then).toMatchObject({ word: { of: 'stage' }, at: iso('09:12') });
  });
});

describe('a trip still without its hour, and one just gone (ADR-297)', () => {
  const van = date({
    id: 'd-van',
    kind: 'travel_day',
    all_day: true,
    starts_at: `${DAY}T00:00:00Z`,
    ends_at: null,
    project: { id: 'pr-gota', name: 'Gota', workspace_id: 'ws-a' } as DateEvent['project'],
    stages: [{ ...train.stages![0]!, id: 's-van', mode: 'car', depart_at: null, arrive_at: null }] as DateEvent['stages'],
  });
  test('it is neither what you are doing nor what comes next: the show is', () => {
    const a = dayAgenda({ performances: [show], dates: [van], viewerTz: TZ }, DAY, at('07:00'));
    const p = a.points.find((x) => x.ref.id === 'd-van')!;
    expect(p.pending).toBe(true);
    expect(a.current).toBeNull();
    expect(word(a, a.focus)).toBe('load_in');
  });
  test('alone in the day, it is the card (the question lives there)', () => {
    const a = dayAgenda({ performances: [], dates: [van], viewerTz: TZ }, DAY, at('07:00'));
    expect(a.focus).not.toBeNull();
    expect(a.until).toBeNull();
  });
  test('gone: under way at once, and only until its estimated arrival', () => {
    const gone = {
      ...van,
      all_day: false,
      starts_at: iso('07:00'),
      departed_at: iso('07:00'),
      arrive_eta: iso('10:30'),
      stages: [{ ...van.stages![0]!, depart_at: iso('07:00') }] as DateEvent['stages'],
    };
    const a = dayAgenda({ performances: [show], dates: [gone], viewerTz: TZ }, DAY, new Date(at('07:00').getTime() - 30_000));
    expect(word(a, a.current)).toBe('car');
    expect(a.until).toBe(iso('10:30'));
  });
});

describe('the line of now (tarea 210)', async () => {
  const { nowMark } = await import('./day-agenda');
  test('inside what you are in, in proportion to its time gone', () => {
    // The load-in runs 11h to the rehearsal at 12h: at 11h30, half way.
    const a = dayAgenda(input, DAY, at('11:30'));
    const m = nowMark(a, at('11:30'));
    expect(m?.index).toBe(a.current);
    expect(m?.at).toBeCloseTo(0.5, 2);
  });
  test('free between two things: on the edge of the next one', () => {
    const free = { performances: [], dates: [date({ id: 'a', starts_at: iso('10:00'), ends_at: iso('11:00') }), date({ id: 'b', starts_at: iso('13:00'), ends_at: iso('14:00') })], viewerTz: TZ };
    const a = dayAgenda(free, DAY, at('12:00'));
    expect(a.current).toBeNull();
    expect(nowMark(a, at('12:00'))).toEqual({ index: 1, at: 0 });
  });
  test('before the day starts, none', () => {
    expect(nowMark(dayAgenda(input, DAY, at('06:00')), at('06:00'))).toBeNull();
  });
});

describe('the line of now, review of 02-12 (tarea 210)', async () => {
  const { nowMark } = await import('./day-agenda');
  test('an all-day row in course: the line waits on the edge of the next timed row', () => {
    const off = { performances: [], dates: [date({ id: 'off', all_day: true, starts_at: `${DAY}T00:00:00Z`, ends_at: null }), date({ id: 'b', starts_at: iso('13:00'), ends_at: iso('14:00') })], viewerTz: TZ };
    const a = dayAgenda(off, DAY, at('10:00'));
    expect(a.points[a.current!]?.at).toBeNull();
    expect(nowMark(a, at('10:00'))).toEqual({ index: a.next, at: 0 });
  });

  test('a double show (12h + 20h30) marks every `start` slot as `own`, keeping the evening show live after the matinee', () => {
    const doubleShow = {
      ...show,
      start_at: iso('12:00'),
      schedule: [
        { kind: 'start', label: null, at: iso('12:00'), ends_at: iso('13:15') },
        { kind: 'soundcheck', label: null, at: iso('18:30'), ends_at: null },
        { kind: 'start', label: null, at: iso('20:30'), ends_at: null },
        { kind: 'loadout', label: null, at: iso('22:30'), ends_at: null },
      ],
    };
    const a = dayAgenda({ performances: [doubleShow], dates: [], viewerTz: TZ }, DAY, at('14:00'));
    const ownShows = a.points.filter((p) => p.own);
    expect(ownShows.map((p) => p.at)).toEqual([iso('12:00'), iso('20:30')]);
    expect(ownShows.every((p) => a.past[a.points.indexOf(p)])).toBe(false);
  });
});
