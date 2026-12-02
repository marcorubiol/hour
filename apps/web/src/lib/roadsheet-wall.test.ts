import { describe, expect, it } from 'vitest';
import { roadsheetDay, type RoadsheetDayPoint } from './roadsheet-day';
import { isWall, wallPoints, wallView } from './roadsheet-wall';
import type { Roadsheet, RoadsheetTrip } from './roadsheet';

const TZ = 'Europe/Madrid';

/** A show day in Valencia, on the venue's clock (UTC+1 in December). */
const moments = [
  { kind: 'load_in', label: null, at: '2026-12-05T09:00:00Z', ends_at: null },
  { kind: 'lunch', label: null, at: '2026-12-05T13:00:00Z', ends_at: '2026-12-05T14:00:00Z' },
  { kind: 'soundcheck', label: null, at: '2026-12-05T16:30:00Z', ends_at: null },
  { kind: null, label: 'Calentamiento', at: '2026-12-05T17:30:00Z', ends_at: null },
  { kind: 'start', label: null, at: '2026-12-05T19:00:00Z', ends_at: '2026-12-05T20:05:00Z' },
  { kind: 'loadout', label: null, at: '2026-12-05T20:30:00Z', ends_at: null },
  { kind: 'dinner', label: null, at: '2026-12-05T21:30:00Z', ends_at: null },
];

function day(list = moments, travel: RoadsheetTrip[] = []): RoadsheetDayPoint[] {
  const sheet = {
    schedule: { load_in_at: null, soundcheck_at: null, start_at: null, loadout_at: null, wrap_at: null, moments: list },
    travel,
  } as Pick<Roadsheet, 'schedule' | 'travel'>;
  return roadsheetDay(sheet);
}

const at = (iso: string) => new Date(iso);

describe('wallView: past, under way, next and its countdown', () => {
  it('17h40: the soundcheck is under way, the warm-up is next in 50 min', () => {
    const v = wallView(day(), at('2026-12-05T16:40:00Z'), TZ);
    expect(v).toEqual({ past: 3, current: 2, next: 3, minutes: 50 });
  });

  it('20h55: in the show (written end 21h05), the load-out in 35 min', () => {
    const v = wallView(day(), at('2026-12-05T19:55:00Z'), TZ);
    expect(v).toEqual({ past: 5, current: 4, next: 5, minutes: 35 });
  });

  it('a written end that has come: nothing under way until the next point', () => {
    const v = wallView(day(), at('2026-12-05T13:30:00Z'), TZ);
    expect(v.current).toBe(1);
    const after = wallView(day(), at('2026-12-05T14:10:00Z'), TZ);
    expect(after).toEqual({ past: 2, current: null, next: 2, minutes: 140 });
  });

  it('the countdown rounds up: never «0 min» before it happens', () => {
    const v = wallView(day(), at('2026-12-05T17:29:30Z'), TZ);
    expect(v.next).toBe(3);
    expect(v.minutes).toBe(1);
  });

  it('the last point without an end runs to the day end, then all is past', () => {
    const late = wallView(day(), at('2026-12-05T22:40:00Z'), TZ);
    expect(late).toEqual({ past: 7, current: 6, next: null, minutes: null });
    const nextDay = wallView(day(), at('2026-12-06T09:00:00Z'), TZ);
    expect(nextDay).toEqual({ past: 7, current: null, next: null, minutes: null });
  });

  it('a wrap or a curfew is an instant, never under way', () => {
    const list = [...moments, { kind: 'wrap', label: null, at: '2026-12-05T22:30:00Z', ends_at: null }];
    const v = wallView(day(list), at('2026-12-05T22:40:00Z'), TZ);
    expect(v).toEqual({ past: 8, current: null, next: null, minutes: null });
  });

  it('days before: nothing past, the first point next, no countdown', () => {
    const v = wallView(day(), at('2026-12-02T10:00:00Z'), TZ);
    expect(v).toEqual({ past: 0, current: null, next: 0, minutes: null });
  });

  it('the morning of the day: the first point next, with its countdown', () => {
    const v = wallView(day(), at('2026-12-05T07:15:00Z'), TZ);
    expect(v).toEqual({ past: 0, current: null, next: 0, minutes: 105 });
  });

  it('a trip stage is under way until its arrival', () => {
    const trip: RoadsheetTrip = {
      id: 't1',
      title: null,
      starts_at: '2026-12-05T07:00:00Z',
      all_day: false,
      origin_city: 'Barcelona',
      destination_city: 'València',
      tz: TZ,
      stages: [
        {
          mode: 'train',
          from_city: 'Barcelona',
          from_place: null,
          to_city: 'València',
          to_place: null,
          depart_at: '2026-12-05T07:00:00Z',
          arrive_at: '2026-12-05T08:00:00Z',
          depart_tz: TZ,
          arrive_tz: null,
          driver_person_id: null,
          driver_name: null,
          reference: null,
        },
      ],
      going: [],
    };
    const points = day(moments, [trip]);
    expect(wallView(points, at('2026-12-05T07:30:00Z'), TZ)).toEqual({ past: 1, current: 0, next: 1, minutes: 90 });
    expect(wallView(points, at('2026-12-05T08:20:00Z'), TZ).current).toBeNull();
  });

  it('an empty day says nothing', () => {
    expect(wallView([], at('2026-12-05T10:00:00Z'), TZ)).toEqual({ past: 0, current: null, next: null, minutes: null });
  });
});

describe('wallPoints: from the show day on', () => {
  it('leaves the trip of the day before on the sheet, keeps the night past midnight', () => {
    const before: RoadsheetTrip = {
      id: 't0',
      title: null,
      starts_at: '2026-12-04T09:00:00Z',
      all_day: false,
      origin_city: 'Barcelona',
      destination_city: 'València',
      tz: TZ,
      stages: [
        {
          mode: 'train',
          from_city: 'Barcelona',
          from_place: null,
          to_city: 'València',
          to_place: null,
          depart_at: '2026-12-04T09:00:00Z',
          arrive_at: '2026-12-04T12:00:00Z',
          depart_tz: TZ,
          arrive_tz: null,
          driver_person_id: null,
          driver_name: null,
          reference: null,
        },
      ],
      going: [],
    };
    const late = [...moments, { kind: 'wrap', label: null, at: '2026-12-05T23:30:00Z', ends_at: null }];
    const points = wallPoints(day(late, [before]), '2026-12-05', TZ);
    expect(points.map((p) => p.at)).toEqual(late.map((m) => m.at));
  });
});

describe('isWall: the shared link'
, () => {
  it('opens with ?pared=1 and nothing else', () => {
    expect(isWall(new URLSearchParams('pared=1'))).toBe(true);
    expect(isWall(new URLSearchParams('pared=0'))).toBe(false);
    expect(isWall(new URLSearchParams(''))).toBe(false);
  });
});
