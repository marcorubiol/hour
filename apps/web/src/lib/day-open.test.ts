/**
 * EL DÍA ABIERTO EN HORAS (ADR-342): qué filas lleva un día y en qué orden,
 * el choque una vez, y qué ausencias salen según la vista.
 */
import { describe, expect, test } from 'vitest';
import { dayOpen, dayStepsShown, type DayAbsenceIn, type DayOpenInput } from './day-open';
import { dualTime } from './datetime';
import { t } from './i18n';
import type { ClashVM, DateEvent, PerformanceEvent, SlipContext, SlipKind } from './month-events';
import type { PlanTour } from './tour-strip';

const TZ = 'Europe/Madrid';
const DAY = '2026-12-19';
/** A wall-clock hour of the day in Madrid (UTC+1 in December). */
const at = (hm: string) => {
  const [h, m] = hm.split(':').map(Number);
  return new Date(Date.UTC(2026, 11, 19, h - 1, m)).toISOString();
};
const slipCtx: SlipContext = {
  workspaceSlug: 'cia',
  workspaceSlugById: new Map([['ws-a', 'cia']]),
  workspaceTzById: new Map([['ws-a', TZ]]),
  workspaceModeById: new Map(),
  viewerTz: TZ,
  kindLabel: (kind: SlipKind) => t(`planner.kind_${kind}`, 'es'),
  dualTime,
};
const project = { id: 'pr-vr', name: 'Vol Ras', workspace_id: 'ws-a' } as PerformanceEvent['project'];

function show(over: Partial<PerformanceEvent> = {}): PerformanceEvent {
  return {
    id: 'p19',
    slug: 'balma-1',
    performed_at: DAY,
    status: 'confirmed',
    start_at: at('20:30'),
    venue_name: 'La Grainerie',
    city: 'Balma',
    country: null,
    line_id: null,
    project,
    venue: { name: 'La Grainerie', timezone: TZ } as PerformanceEvent['venue'],
    schedule: [
      { kind: 'load_in', label: null, at: at('10:00'), ends_at: null },
      { kind: 'start', label: null, at: at('20:30'), ends_at: null },
      { kind: 'wrap', label: null, at: at('23:00'), ends_at: null },
    ],
    ...over,
  } as PerformanceEvent;
}

function date(over: Partial<DateEvent> = {}): DateEvent {
  return {
    id: 'd1',
    kind: 'rehearsal',
    status: 'confirmed',
    title: null,
    starts_at: at('12:00'),
    ends_at: null,
    all_day: false,
    venue_name: null,
    city: 'Balma',
    project: project as DateEvent['project'],
    venue: null,
    ...over,
  } as DateEvent;
}

const pau: DayAbsenceIn = {
  key: 'b-pau',
  from: '2026-12-19',
  to: '2026-12-19',
  who: 'Pau Serra · no disponible',
  rest: 'hasta sáb 19 dic',
  tentative: false,
  company: false,
  personId: 'pe-pau',
  blackoutId: 'b-pau',
  subject: 'Pau Serra',
};
const julia: DayAbsenceIn = { ...pau, key: 'b-julia', who: 'Júlia Mas · no disponible', personId: 'pe-julia', blackoutId: 'b-julia', subject: 'Júlia Mas' };
const closed: DayAbsenceIn = { ...pau, key: 'b-closed', who: 'Cerrado', company: true, personId: null, subject: 'cia demo' };
const clashPau: ClashVM = {
  severity: 'blackout',
  event_ids: ['p19'],
  title: '',
  body: 'Pau Serra no está disponible este día.',
  rows: [],
  who: 'Pau Serra',
  person_ids: ['pe-pau'],
};

function open(over: Partial<DayOpenInput> = {}) {
  return dayOpen({
    locale: 'es',
    viewerTz: TZ,
    slipCtx,
    day: DAY,
    performances: [show()],
    dates: [],
    clashes: [],
    absences: [],
    showAbsences: false,
    tour: null,
    tourHref: null,
    shortDay: (iso) => `d${Number(iso.slice(8, 10))}`,
    dateHref: (id) => `?peek=date/${id}`,
    ...over,
  });
}

describe('dayOpen: the rows of a day and their order (ADR-342 § 1 and 3)', () => {
  test('from the load-in to the show, by hour; what comes after the show stays out', () => {
    const { rows } = open();
    expect(rows.map((r) => [r.at, r.step, r.phrase.kind, r.phrase.place])).toEqual([
      ['10h', true, 'Carga', null],
      ['20h30', false, 'Función en', 'La Grainerie'],
    ]);
  });

  test('of a long running order, only the call: the rest is in its road sheet', () => {
    const long = show({
      schedule: [
        { kind: 'load_in', label: null, at: at('10:00'), ends_at: null },
        { kind: 'soundcheck', label: null, at: at('17:30'), ends_at: null },
        { kind: 'dinner', label: null, at: at('19:00'), ends_at: null },
        { kind: 'start', label: null, at: at('20:30'), ends_at: null },
      ],
    } as Partial<PerformanceEvent>);
    expect(open({ performances: [long] }).rows.map((r) => r.at)).toEqual(['10h', '20h30']);
  });

  test('the venue is said once: on the show, never on its load-in', () => {
    const [load, perf] = open().rows;
    expect(load.sub).toBeNull();
    expect(load.project).toBeNull();
    expect(perf.phrase.place).toBe('La Grainerie');
    // One city in the day: the strip above says it, the row does not.
    expect(perf.sub).toBeNull();
  });

  test('a date takes its hour among the show\'s, and opens its own sheet', () => {
    const { rows } = open({ dates: [date({ title: 'Pasada técnica' })] });
    expect(rows.map((r) => r.at)).toEqual(['10h', '12h', '20h30']);
    const rehearsal = rows[1];
    expect(rehearsal.phrase).toEqual({ kind: 'Ensayo en', place: 'Balma' });
    expect(rehearsal.sub).toBe('Pasada técnica');
    expect(rehearsal.href).toBe('?peek=date/d1');
  });

  test('a trip is its stages: where to in the phrase, where from and when it gets there under it', () => {
    const stage = { id: 's1', position: 0, mode: 'van', from_city: 'Barcelona', from_place: 'Nau de la cia', from_country: null, to_city: 'Balma', to_place: null, to_country: null, depart_at: at('08:00'), arrive_at: at('14:30'), depart_tz: TZ, arrive_tz: TZ, from_venue_id: null, to_venue_id: null, reference: null, notes: null };
    const trip = date({ id: 't1', kind: 'travel_day', all_day: true, starts_at: `${DAY}T00:00:00Z`, stages: [stage] } as Partial<DateEvent>);
    const { rows } = open({ performances: [], dates: [trip] });
    expect(rows).toHaveLength(1);
    expect(rows[0].at).toBe('8h');
    expect(rows[0].phrase.place).toBe('Balma');
    expect(rows[0].sub).toBe('desde Nau de la cia · llega 14h30');
    expect(rows[0].href).toBe('?peek=date/t1');
  });

  test('what has no hour goes last, with its word in the hour column', () => {
    const { rows } = open({ dates: [date({ id: 'd2', all_day: true, starts_at: `${DAY}T00:00:00Z` })] });
    expect(rows[rows.length - 1].refId).toBe('d2');
    expect(rows[rows.length - 1].at).toBeNull();
    expect(rows[rows.length - 1].atWord).toBe(t('planner.all_day', 'es'));
  });

  test('an option leans and says its rank', () => {
    const { rows } = open({ performances: [show({ status: 'hold' as PerformanceEvent['status'] })] });
    const perf = rows.find((r) => !r.step)!;
    expect(perf.leans).toBe(true);
    expect(perf.sub).toMatch(/opción/i);
  });

  test('a day with two cities says the city under each show', () => {
    const second = show({ id: 'p2', slug: 'v', start_at: at('23:00'), city: 'València', venue_name: 'Teatre El Musical', venue: { name: 'Teatre El Musical', timezone: TZ } as PerformanceEvent['venue'], schedule: [] });
    const { rows, doors } = open({ performances: [show({ schedule: [] }), second] });
    expect(rows.map((r) => r.sub)).toEqual(['Balma', 'València']);
    // One road sheet per show, each named by its place.
    expect(doors.map((d) => d.sub)).toEqual(['La Grainerie', 'Teatre El Musical']);
  });

  test('a day off is a row with no hour word; an empty day has no rows', () => {
    const off = open({ performances: [], dates: [date({ kind: 'day_off', all_day: true, starts_at: `${DAY}T00:00:00Z`, city: null })] });
    expect(off.rows).toHaveLength(1);
    expect(off.rows[0].atWord).toBeNull();
    expect(off.rows[0].phrase.kind).toBe('Día libre');
    expect(open({ performances: [] }).rows).toEqual([]);
  });
});

describe('dayOpen: the clash, once (ADR-342 § 2)', () => {
  test('on the show it lands on, not on its load-in, with who and the way to fix it', () => {
    const { rows } = open({ clashes: [clashPau, { ...clashPau }] });
    const withClash = rows.filter((r) => r.clash);
    expect(withClash).toHaveLength(1);
    expect(withClash[0].step).toBe(false);
    expect(withClash[0].clash).toMatchObject({ text: 'falta Pau Serra', personIds: ['pe-pau'] });
    expect(withClash[0].clash!.fixes).toEqual([{ href: '/app/cia/performance/balma-1#who-goes', label: 'quién va' }]);
  });

  test('a maybe is not a clash: a tentative absence or an unknown roster says nothing red', () => {
    const { rows } = open({ clashes: [{ ...clashPau, severity: 'blackout-tentative' }, { ...clashPau, severity: 'possible' }] });
    expect(rows.some((r) => r.clash)).toBe(false);
  });

  test('on an option it is not said (the Month says it on firm shows only)', () => {
    const { rows } = open({ performances: [show({ status: 'hold' as PerformanceEvent['status'] })], clashes: [clashPau] });
    expect(rows.some((r) => r.clash)).toBe(false);
  });

  test('a closure that lands on a show says the company is closed, and its line is not repeated', () => {
    const vm = open({ clashes: [{ ...clashPau, company: true, who: 'cia demo', person_ids: [] }], absences: [closed] });
    expect(vm.rows.find((r) => r.clash)?.clash?.text).toBe('Compañía cerrada');
    expect(vm.aways).toEqual([]);
  });
});

describe('dayOpen: absences by view (ADR-342 § 7, ADR-339)', () => {
  test('a person\'s absence only when the view shows them', () => {
    expect(open({ performances: [], absences: [julia], showAbsences: false }).aways).toEqual([]);
    expect(open({ performances: [], absences: [julia], showAbsences: true }).aways.map((a) => a.key)).toEqual(['b-julia']);
  });

  test('the absence that clashes is not repeated as a line', () => {
    const vm = open({ clashes: [clashPau], absences: [pau, julia], showAbsences: true });
    expect(vm.aways.map((a) => a.key)).toEqual(['b-julia']);
  });

  test('the company closed is said always, as the Month\'s hatch is', () => {
    expect(open({ performances: [], absences: [closed], showAbsences: false }).aways.map((a) => a.key)).toEqual(['b-closed']);
  });

  test('an absence that does not cover the day stays out', () => {
    expect(open({ absences: [{ ...julia, from: '2026-12-20', to: '2026-12-21' }], showAbsences: true }).aways).toEqual([]);
  });
});

describe('dayOpen: the doors (ADR-342 § 4)', () => {
  test('the road sheet of the show, and the tour in the voice of content', () => {
    const tour = { t: 'tour', key: 'line:l1', name: 'Gira d\'hivern', projectId: 'pr-vr', first: '2026-12-17', last: '2026-12-21', parts: [], cities: ['Balma'], marks: [] } as PlanTour;
    const { doors } = open({ tour, tourHref: '/app/cia/project/vol-ras/line/gira' });
    // The wrap after the show is not drawn: the road sheet says it keeps it.
    expect(doors[0]).toMatchObject({ label: 'Hoja de ruta', sub: '1 momento más' });
    expect(doors[1]).toEqual({ key: 'tour:line:l1', label: 'Gira d\'hivern', sub: 'd17 a d21', href: '/app/cia/project/vol-ras/line/gira' });
  });

  test('the road sheet says how many moments of the running order the day leaves out (revisión 234, B1)', () => {
    const long = show({
      schedule: [
        { kind: 'load_in', label: null, at: at('10:00'), ends_at: null },
        { kind: 'soundcheck', label: null, at: at('17:30'), ends_at: null },
        { kind: 'dinner', label: null, at: at('19:00'), ends_at: null },
        { kind: 'start', label: null, at: at('20:30'), ends_at: null },
        { kind: 'wrap', label: null, at: at('23:00'), ends_at: null },
      ],
    } as Partial<PerformanceEvent>);
    expect(open({ performances: [long] }).doors[0].sub).toBe('3 momentos más');
    expect(open({ performances: [show({ schedule: [] })] }).doors[0].sub).toBeNull();
  });

  test('a tour that is no line is named by its cities', () => {
    const tour = { t: 'tour', key: 'project:pr-vr', name: 'Vol Ras', projectId: 'pr-vr', first: '2026-12-17', last: '2026-12-21', parts: [], cities: ['Balma'], marks: [] } as PlanTour;
    expect(open({ tour, tourHref: '/x' }).doors[1].label).toBe('Gira de Balma');
  });

  test('a double-show performance shows both show hours and only one road sheet door', () => {
    const double = show({
      schedule: [
        { kind: 'load_in', label: null, at: at('10:00'), ends_at: null },
        { kind: 'start', label: 'Función escolar', at: at('12:00'), ends_at: null },
        { kind: 'soundcheck', label: null, at: at('18:30'), ends_at: null },
        { kind: 'start', label: null, at: at('20:30'), ends_at: null },
      ],
    } as Partial<PerformanceEvent>);
    const vm = open({ performances: [double] });
    expect(vm.rows.map((r) => [r.at, r.step, r.sub])).toEqual([
      ['10h', true, null],
      ['12h', false, 'Función escolar'],
      ['20h30', false, null],
    ]);
    expect(vm.doors.filter((d) => d.key.startsWith('rs:'))).toHaveLength(1);
    expect(vm.doors[0].sub).toBe('1 momento más');
  });
});

describe('dayStepsShown: the steps of the open day never bury its note (revisión 234, B1)', () => {
  test('up to three, all of them; with more, the first two and how many wait', () => {
    expect(dayStepsShown([])).toEqual({ shown: [], more: 0 });
    expect(dayStepsShown([1, 2, 3])).toEqual({ shown: [1, 2, 3], more: 0 });
    expect(dayStepsShown([1, 2, 3, 4])).toEqual({ shown: [1, 2], more: 2 });
    expect(dayStepsShown(Array.from({ length: 17 }, (_, i) => i))).toEqual({ shown: [0, 1], more: 15 });
  });
});
