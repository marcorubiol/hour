/**
 * What a day holds (ADR-307): which thing the day's ficha edits, and so
 * whose right it asks for the hotel and «quién va».
 */
import { describe, expect, test } from 'vitest';
import { dayAgenda } from './day-agenda';
import { dayHolds, editHostOf } from './day-things';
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

const holdsOf = (performances: PerformanceEvent[], dates: DateEvent[]) =>
  dayHolds(dayAgenda({ performances, dates, viewerTz: TZ }, DAY, new Date(iso('08:00'))).points);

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
