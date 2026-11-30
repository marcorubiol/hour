/**
 * What a day holds (ADR-307): which thing the day's ficha edits, and so
 * whose right it asks for the hotel and «quién va».
 */
import { describe, expect, test } from 'vitest';
import { dayAgenda } from './day-agenda';
import { dayHolds, dayParts, editHostOf, holdPast, soleThing } from './day-things';
import type { DateEvent, PerformanceEvent } from './month-events';

const TZ = 'Europe/Madrid';
const DAY = '2026-08-14';
const iso = (local: string) => {
  const [h, m] = local.split(':').map(Number);
  return new Date(Date.UTC(2026, 7, 14, h - 2, m)).toISOString();
};
const project = { id: 'pr-gota', name: 'Gota', workspace_id: 'ws-a' } as DateEvent['project'];

function date(over: Partial<DateEvent> = {}): DateEvent {
  return {
    id: 'd1',
    kind: 'rehearsal',
    status: 'confirmed',
    title: null,
    starts_at: iso('10:00'),
    ends_at: iso('14:00'),
    all_day: false,
    venue_name: null,
    city: null,
    project,
    venue: null,
    ...over,
  };
}
const show: PerformanceEvent = {
  id: 'p1',
  slug: 'p1',
  performed_at: DAY,
  status: 'confirmed',
  start_at: iso('20:00'),
  venue_name: 'Teatre de Salt',
  city: 'Girona',
  country: null,
  line_id: null,
  project: project as PerformanceEvent['project'],
  venue: { timezone: TZ } as PerformanceEvent['venue'],
};
const trip = date({ id: 'd-trip', kind: 'travel_day', all_day: true, starts_at: `${DAY}T00:00:00Z`, ends_at: null });

const pointsOf = (performances: PerformanceEvent[], dates: DateEvent[]) =>
  dayAgenda({ performances, dates, viewerTz: TZ }, DAY, new Date(iso('08:00'))).points;
const holdsOf = (performances: PerformanceEvent[], dates: DateEvent[]) => dayHolds(pointsOf(performances, dates));

describe('editHostOf: what the day edits', () => {
  test('a day of a show edits through the show', () => {
    expect(editHostOf(holdsOf([show], [trip]))).toMatchObject({ target: 'performance', row: { id: 'p1' } });
  });

  test('a day with only a trip edits through the trip: its hotel and who goes are not locked', () => {
    expect(editHostOf(holdsOf([], [trip]))).toMatchObject({ target: 'date', row: { id: 'd-trip' } });
  });

  test('a rehearsal alone edits through the rehearsal', () => {
    expect(editHostOf(holdsOf([], [date()]))).toMatchObject({ target: 'date', row: { id: 'd1' } });
  });

  test('a date with no project edits nothing', () => {
    expect(editHostOf(holdsOf([], [date({ project: null })]))).toBeNull();
  });
});

describe('soleThing: which ficha the card opens', () => {
  test('a show alone, with its moments, is one thing: the card opens it', () => {
    const slotted = { ...show, load_in_at: iso('11:00'), soundcheck_at: iso('17:00') } as PerformanceEvent;
    expect(soleThing(pointsOf([slotted], []))?.ref.row.id).toBe('p1');
  });

  test('a trip alone, or a rehearsal alone, is one thing', () => {
    expect(soleThing(pointsOf([], [trip]))?.ref.row.id).toBe('d-trip');
    expect(soleThing(pointsOf([], [date()]))?.ref.row.id).toBe('d1');
  });

  test('a trip and a show are two: the card opens the day', () => {
    expect(soleThing(pointsOf([show], [trip]))).toBeNull();
  });
});

describe('holdPast: «opción · plazo pasado» is decided where it is said', () => {
  test('a deadline before today has gone by; today or later has not', () => {
    expect(holdPast({ expires: '2026-08-13' }, DAY)).toBe(true);
    expect(holdPast({ expires: DAY }, DAY)).toBe(false);
    expect(holdPast({ expires: '2026-08-20' }, DAY)).toBe(false);
  });

  test('no deadline, no hold: nothing to decide', () => {
    expect(holdPast({ expires: null }, DAY)).toBe(false);
    expect(holdPast(null, DAY)).toBe(false);
  });
});

describe('dayParts (ADR-310: the strip of a day of tour)', () => {
  test('each thing once, in order, a show by its own hour', () => {
    const withLoad = { ...show, load_in_at: iso('14:00') } as PerformanceEvent;
    const parts = dayParts(pointsOf([withLoad], [date({ id: 'd-reh', starts_at: iso('10:00'), ends_at: iso('12:00') })]));
    expect(parts.map((p) => p.kind)).toEqual(['rehearsal', 'show']);
    expect(parts[1]!.at).toBe(iso('20:00'));
    expect(parts[0]!.at).toBe(iso('10:00'));
  });

  test('a trip without its hour is a part without hour', () => {
    const parts = dayParts(pointsOf([show], [trip]));
    expect(parts.map((p) => p.kind)).toEqual(['travel_day', 'show']);
    expect(parts[0]!.at).toBeNull();
  });
});
