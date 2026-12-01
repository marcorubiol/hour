/**
 * The note of the moment (task 197): said one step ahead, at most two lines.
 * Built on the real agenda, so the notes travel from the schedule as Hoy
 * receives them.
 */
import { describe, expect, test } from 'vitest';
import { dayAgenda } from './day-agenda';
import { contextualNotes } from './moment-notes';
import { scheduleOf, type ScheduleSlotRow } from './schedule-slot';
import type { DateEvent, PerformanceEvent } from './month-events';
import type { Stay } from './stay';

const TZ = 'Europe/Madrid';
const DAY = '2026-08-14';
// Madrid is UTC+2 in August.
const at = (local: string, day = DAY) => {
  const [h, m] = local.split(':').map(Number);
  return new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)), h - 2, m));
};
const iso = (local: string, day = DAY) => at(local, day).toISOString();

let sort = 0;
const slot = (kind: string | null, local: string, notes: string | null = null, label: string | null = null): ScheduleSlotRow => ({
  id: `s${++sort}`,
  kind,
  label,
  at: iso(local),
  ends_at: null,
  sort,
  notes,
});

function perf(slots: ScheduleSlotRow[]): PerformanceEvent {
  return {
    id: 'p-show',
    slug: 'p-show',
    performed_at: DAY,
    status: 'confirmed',
    start_at: null,
    venue_name: 'Teatro Real',
    city: 'Madrid',
    country: null,
    line_id: null,
    project: { id: 'pr', name: 'Gota', workspace_id: 'ws' } as PerformanceEvent['project'],
    venue: { timezone: TZ } as PerformanceEvent['venue'],
    schedule: scheduleOf(slots),
  };
}

const van: DateEvent = {
  id: 'd-van',
  kind: 'travel_day',
  status: 'confirmed',
  title: null,
  starts_at: `${DAY}T00:00:00Z`,
  ends_at: null,
  all_day: true,
  venue_name: null,
  city: null,
  project: { id: 'pr', name: 'Gota', workspace_id: 'ws' } as DateEvent['project'],
  venue: null,
  stages: [
    {
      id: 'st1',
      position: 1,
      mode: 'car',
      from_city: 'Barcelona',
      from_country: null,
      from_place: null,
      to_city: 'Madrid',
      to_country: null,
      to_place: null,
      depart_at: iso('03:00'),
      arrive_at: iso('08:45'),
      depart_tz: null,
      arrive_tz: null,
      from_venue_id: null,
      to_venue_id: null,
      reference: null,
      notes: null,
    },
  ] as DateEvent['stages'],
};

const stay = (notes: string | null): Stay => ({
  id: 'h1',
  workspace_id: 'ws',
  project_id: 'pr',
  date_id: null,
  performance_id: null,
  name: 'Hotel Atocha',
  address: null,
  city: 'Madrid',
  country: null,
  lat: null,
  lng: null,
  phone: null,
  check_in: DAY,
  check_out: '2026-08-15',
  check_in_time: null,
  check_out_time: null,
  rooms: null,
  paid_by: null,
  notes,
});

const agendaAt = (performances: PerformanceEvent[], dates: DateEvent[], local: string) =>
  dayAgenda({ performances, dates, viewerTz: TZ }, DAY, at(local));

const BAILEN = 'Entrar por C/ Bailén, puerta trasera';

describe('contextualNotes', () => {
  test('on the road, the load-in note comes one step ahead', () => {
    const show = perf([slot('load_in', '09:00', `  ${BAILEN}  `), slot('start', '20:30')]);
    const agenda = agendaAt([show], [van], '07:30');
    expect(agenda.points[agenda.current!].what.of).toBe('stage');
    const notes = contextualNotes({ agenda, stays: [], now: at('07:30'), tz: TZ });
    expect(notes).toEqual([
      expect.objectContaining({ source: 'ahead', text: BAILEN, at: iso('09:00') }),
    ]);
    expect(agenda.points[notes[0].pointIndex!].what).toMatchObject({ of: 'moment', key: 'load_in' });
  });

  test('on the road, the note shows even when the next stop is more than three hours away', () => {
    const show = perf([slot('load_in', '12:00', BAILEN), slot('start', '20:30')]);
    const agenda = agendaAt([show], [van], '04:00');
    expect(contextualNotes({ agenda, stays: [], now: at('04:00'), tz: TZ }).map((n) => n.source)).toEqual(['ahead']);
  });

  test('the moment you are in and the next one together, in that order', () => {
    const show = perf([slot('load_in', '09:00', 'Muelle 2'), slot('soundcheck', '11:00', 'Traer el DI propio'), slot('start', '20:30')]);
    const agenda = agendaAt([show], [], '10:00');
    const notes = contextualNotes({ agenda, stays: [], now: at('10:00'), tz: TZ });
    expect(notes.map((n) => [n.source, n.text])).toEqual([
      ['current', 'Muelle 2'],
      ['ahead', 'Traer el DI propio'],
    ]);
  });

  test('a far next moment with a gap before it waits', () => {
    const rehearsal: DateEvent = { ...van, id: 'd-reh', kind: 'rehearsal', all_day: false, starts_at: iso('09:00'), ends_at: iso('10:00'), stages: null };
    const show = perf([slot('start', '20:30', 'Puerta de artistas')]);
    const agenda = agendaAt([show], [rehearsal], '09:30');
    expect(contextualNotes({ agenda, stays: [], now: at('09:30'), tz: TZ })).toEqual([]);
  });

  test("the venue's load access stands in when the load-in has no note", () => {
    const show = perf([slot('load_in', '09:00'), slot('start', '20:30')]);
    const agenda = agendaAt([show], [van], '07:30');
    const notes = contextualNotes({ agenda, stays: [], now: at('07:30'), tz: TZ, loadAccess: 'Rampa por la calle de atrás' });
    expect(notes).toEqual([expect.objectContaining({ source: 'ahead', text: 'Rampa por la calle de atrás' })]);
  });

  test("the slot's own note beats the venue's load access", () => {
    const show = perf([slot('load_in', '09:00', BAILEN), slot('start', '20:30')]);
    const agenda = agendaAt([show], [van], '07:30');
    const notes = contextualNotes({ agenda, stays: [], now: at('07:30'), tz: TZ, loadAccess: 'Rampa' });
    expect(notes.map((n) => n.text)).toEqual([BAILEN]);
  });

  test('after the show, the hotel note', () => {
    const show = perf([slot('start', '20:30'), slot('wrap', '22:00')]);
    const agenda = agendaAt([show], [], '22:30');
    const notes = contextualNotes({ agenda, stays: [stay('Llave en recepción hasta las 2h')], now: at('22:30'), tz: TZ, sharedNote: 'Sin flash' });
    expect(notes).toEqual([
      expect.objectContaining({ source: 'stay', stayName: 'Hotel Atocha', text: 'Llave en recepción hasta las 2h' }),
      expect.objectContaining({ source: 'pinned', text: 'Sin flash' }),
    ]);
  });

  test('in the morning, the day-wide note goes before the hotel', () => {
    const show = perf([slot('start', '20:30')]);
    const agenda = agendaAt([show], [], '10:00');
    const notes = contextualNotes({ agenda, stays: [stay('Parking en el -2')], now: at('10:00'), tz: TZ, sharedNote: 'Sin flash' });
    expect(notes.map((n) => n.source)).toEqual(['pinned', 'stay']);
  });

  test('the same text twice is said once', () => {
    const show = perf([slot('load_in', '09:00', BAILEN), slot('soundcheck', '11:00', ` ${BAILEN.toUpperCase()} `), slot('start', '20:30')]);
    const agenda = agendaAt([show], [], '10:00');
    const notes = contextualNotes({ agenda, stays: [], now: at('10:00'), tz: TZ, sharedNote: BAILEN.toLowerCase() });
    expect(notes.map((n) => n.text)).toEqual([BAILEN]);
  });

  test('never more than two', () => {
    const show = perf([slot('load_in', '09:00', 'Muelle 2'), slot('soundcheck', '11:00', 'DI propio'), slot('start', '20:30')]);
    const agenda = agendaAt([show], [], '10:00');
    const input = { agenda, stays: [stay('Parking -2')], now: at('10:00'), tz: TZ, sharedNote: 'Sin flash' };
    expect(contextualNotes(input)).toHaveLength(2);
    expect(contextualNotes({ ...input, max: 3 }).map((n) => n.source)).toEqual(['current', 'ahead', 'pinned']);
  });

  test('nothing written, nothing said', () => {
    const show = perf([slot('load_in', '09:00', '   '), slot('start', '20:30')]);
    const agenda = agendaAt([show], [van], '07:30');
    expect(contextualNotes({ agenda, stays: [stay(null)], now: at('07:30'), tz: TZ, sharedNote: '  ', loadAccess: '' })).toEqual([]);
    expect(contextualNotes({ agenda: null, stays: [], now: at('07:30'), tz: TZ })).toEqual([]);
  });
});
