/**
 * La gira en Hoy (tarea 184): a strip only inside a tour, the tour is the
 * days of one line or project with no gap of more than a day, a hotel night
 * is continuity, fourteen days at most, and the step to another day.
 */
import { describe, expect, test } from 'vitest';
import { focusTourDay, stepTourDay, tourDayShown, tourMarks, tourStrip, TOUR_MAX_DAYS, type TourLine } from './tour-strip';
import type { DateEvent, PerformanceEvent } from './month-events';
import type { Stay } from './stay';

const TZ = 'Europe/Madrid';
const TODAY = '2026-11-28';
const GOTA = { id: 'pr-gota', name: 'Gota', workspace_id: 'ws-a' } as PerformanceEvent['project'];
const AVI = { id: 'pr-avi', name: 'Avi', workspace_id: 'ws-a' } as PerformanceEvent['project'];
const TOUR: TourLine = { id: 'ln-otono', name: 'Gira de otoño', projectId: 'pr-gota' };

let seq = 0;
function perf(day: string, over: Partial<PerformanceEvent> = {}): PerformanceEvent {
  seq += 1;
  return {
    id: `p${seq}`,
    slug: `p${seq}`,
    performed_at: day,
    status: 'confirmed',
    start_at: `${day}T19:00:00Z`,
    venue_name: 'Teatro',
    city: 'Girona',
    country: null,
    line_id: null,
    project: GOTA,
    venue: { timezone: TZ } as PerformanceEvent['venue'],
    ...over,
  };
}
function date(day: string, over: Partial<DateEvent> = {}): DateEvent {
  seq += 1;
  return {
    id: `d${seq}`,
    kind: 'travel_day',
    status: 'confirmed',
    title: null,
    starts_at: `${day}T00:00:00Z`,
    ends_at: null,
    all_day: true,
    venue_name: null,
    city: null,
    project: GOTA as DateEvent['project'],
    venue: null,
    ...over,
  };
}
function stay(check_in: string, check_out: string, over: Partial<Stay> = {}): Stay {
  return { id: `s${check_in}`, workspace_id: 'ws-a', project_id: 'pr-gota', date_id: null, performance_id: null, name: 'Hotel Sauce', address: null, city: 'Zaragoza', country: null, lat: null, lng: null, phone: null, check_in, check_out, check_in_time: null, check_out_time: null, rooms: null, ...over } as Stay;
}

function strip(
  performances: PerformanceEvent[],
  dates: DateEvent[] = [],
  opts: { tourLines?: TourLine[]; stays?: Stay[]; focus?: string | null; me?: string | null } = {},
) {
  const { marks, names } = tourMarks({ performances, dates, viewerTz: TZ, me: opts.me ?? null }, opts);
  return tourStrip(marks, TODAY, opts.focus ?? null, names);
}

describe('tourStrip: only inside a tour', () => {
  test('nothing, or one lonely day, is no tour: Hoy stays calm', () => {
    expect(strip([])).toBeNull();
    expect(strip([perf(TODAY)])).toBeNull();
  });

  test('today two days away from the next show is not inside a tour', () => {
    expect(strip([perf(TODAY), perf('2026-12-01')])).toBeNull();
  });

  test('a tour that ended yesterday leaves today out', () => {
    expect(strip([perf('2026-11-26'), perf('2026-11-27')])).toBeNull();
  });

  test('five days, today the third: «día 3 de 5», with the cities', () => {
    const s = strip([
      perf('2026-11-26', { city: 'Barcelona' }),
      perf('2026-11-27', { city: 'Girona' }),
      perf('2026-11-28', { city: 'Zaragoza' }),
      perf('2026-11-29', { city: 'Zaragoza' }),
      perf('2026-11-30', { city: 'Bilbao' }),
    ])!;
    expect(s.total).toBe(5);
    expect(s.todayIndex).toBe(3);
    expect(s.activeIndex).toBe(3);
    expect(s.days.map((d) => d.label)).toEqual(['Barcelona', 'Girona', 'Zaragoza', 'Zaragoza', 'Bilbao']);
    expect(s.days.map((d) => d.index)).toEqual([1, 2, 3, 4, 5]);
    expect(s.days.every((d) => d.total === 5)).toBe(true);
    expect(s.days.filter((d) => d.isToday).map((d) => d.iso)).toEqual([TODAY]);
    expect(s.days.filter((d) => d.past).map((d) => d.iso)).toEqual(['2026-11-26', '2026-11-27']);
    expect(s.name).toBe('Gota');
    expect(s.key).toBe('project:pr-gota');
  });

  test('one empty day between two is a day off on the road: inside, drawn as rest', () => {
    const s = strip([perf('2026-11-27'), perf('2026-11-29')])!;
    expect(s.days.map((d) => [d.iso, d.kind])).toEqual([
      ['2026-11-27', 'performance'],
      ['2026-11-28', 'rest'],
      ['2026-11-29', 'performance'],
    ]);
    expect(s.todayIndex).toBe(2);
  });

  test('two empty days cut the tour', () => {
    expect(strip([perf('2026-11-25'), perf(TODAY)])).toBeNull();
    const s = strip([perf('2026-11-25'), perf(TODAY), perf('2026-11-29')])!;
    expect(s.days.map((d) => d.iso)).toEqual([TODAY, '2026-11-29']);
  });
});

describe('what counts as the tour', () => {
  test('a trip is a tour day, named by where it goes', () => {
    const s = strip([perf('2026-11-29', { city: 'Zaragoza' })], [date(TODAY, { destination_city: 'Zaragoza', city: 'Girona' })])!;
    expect(s.days.map((d) => [d.kind, d.label])).toEqual([
      ['travel', 'Zaragoza'],
      ['performance', 'Zaragoza'],
    ]);
  });

  test('the performance outweighs the trip on the same day', () => {
    const s = strip([perf(TODAY, { city: 'Zaragoza' }), perf('2026-11-29')], [date(TODAY, { destination_city: 'Huesca' })])!;
    expect(s.days[0]).toMatchObject({ kind: 'performance', label: 'Zaragoza' });
  });

  test('a hotel night is continuity: a show, a night away, a show two days later', () => {
    const shows = [perf('2026-11-26'), perf('2026-11-29')];
    expect(strip(shows)).toBeNull();
    const s = strip(shows, [], { stays: [stay('2026-11-27', TODAY)] })!;
    expect(s.days.map((d) => d.kind)).toEqual(['performance', 'rest', 'rest', 'performance']);
    expect(s.days[1].label).toBe('Zaragoza');
  });

  test('another project the same days is not the same tour', () => {
    expect(strip([perf(TODAY), perf('2026-11-29', { project: AVI })])).toBeNull();
  });

  test('two tours touching today: the longest wins', () => {
    const s = strip([
      perf(TODAY, { project: AVI }),
      perf('2026-11-29', { project: AVI }),
      perf('2026-11-27'),
      perf(TODAY),
      perf('2026-11-29'),
    ])!;
    expect(s.key).toBe('project:pr-gota');
    expect(s.total).toBe(3);
  });

  test('a tour line names the strip, and its trip without a line still belongs', () => {
    const s = strip(
      [perf('2026-11-27', { line_id: 'ln-otono' }), perf('2026-11-29', { line_id: 'ln-otono' })],
      [date(TODAY, { destination_city: 'Zaragoza' })],
      { tourLines: [TOUR] },
    )!;
    expect(s.key).toBe('line:ln-otono');
    expect(s.name).toBe('Gira de otoño');
    expect(s.days.map((d) => d.kind)).toEqual(['performance', 'travel', 'performance']);
  });

  test('a row in another (non tour) line of the project is not the tour line', () => {
    const s = strip(
      [perf('2026-11-27', { line_id: 'ln-otono' }), perf(TODAY, { line_id: 'ln-escuelas' }), perf('2026-11-29', { line_id: 'ln-otono' })],
      [],
      { tourLines: [TOUR] },
    )!;
    // The project's run is the same length and has one more marked day: it wins.
    expect(s.key).toBe('project:pr-gota');
    expect(s.total).toBe(3);
  });

  test('a cancelled show is not a tour day', () => {
    expect(strip([perf(TODAY), perf('2026-11-29', { status: 'cancelled' })])).toBeNull();
  });

  test('a trip that is not yours leaves the tour', () => {
    const theirs = date(TODAY, { commitments: [{ person_id: 'other', state: 'going' }] as DateEvent['commitments'] });
    expect(strip([perf('2026-11-29')], [theirs], { me: 'me' })).toBeNull();
    expect(strip([perf('2026-11-29')], [theirs], { me: 'other' })).not.toBeNull();
  });

  test('a whole-day row spans its days', () => {
    const residency = date('2026-11-27', { kind: 'residency', ends_at: '2026-11-29T00:00:00Z', city: 'Toulouse' });
    const s = strip([], [residency])!;
    expect(s.days.map((d) => [d.iso, d.kind, d.label])).toEqual([
      ['2026-11-27', 'date', 'Toulouse'],
      [TODAY, 'date', 'Toulouse'],
      ['2026-11-29', 'date', 'Toulouse'],
    ]);
  });
});

describe('fourteen days at most', () => {
  test('a long tour is windowed with today in view, leaning forward', () => {
    const shows = Array.from({ length: 27 }, (_, i) => perf(new Date(Date.UTC(2026, 10, 15 + i)).toISOString().slice(0, 10)));
    const s = strip(shows)!;
    expect(s.total).toBe(TOUR_MAX_DAYS);
    expect(s.days[0].iso).toBe('2026-11-25');
    expect(s.todayIndex).toBe(4);
  });

  test('near its end, the window keeps fourteen days by reaching back', () => {
    const shows = Array.from({ length: 20 }, (_, i) => perf(new Date(Date.UTC(2026, 10, 9 + i)).toISOString().slice(0, 10)));
    const s = strip(shows)!;
    expect(s.total).toBe(TOUR_MAX_DAYS);
    expect(s.days[s.total - 1].iso).toBe(TODAY);
    expect(s.todayIndex).toBe(TOUR_MAX_DAYS);
    expect(s.beyond).toBeUndefined();
  });

  test('a tour that goes on past the window says so, and the drawn days say which are confirmed (tarea 212)', () => {
    const shows = Array.from({ length: 27 }, (_, i) => perf(new Date(Date.UTC(2026, 10, 15 + i)).toISOString().slice(0, 10)));
    expect(strip(shows)!.beyond).toBe(true);
    const held = strip([perf(TODAY), perf(new Date(Date.parse(`${TODAY}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10), { status: 'hold' } as Partial<PerformanceEvent>)])!;
    expect(held.days.map((d) => d.confirmed ?? false)).toEqual([true, false]);
  });
});

describe('stepping onto another day', () => {
  const shows = () => [perf('2026-11-27'), perf(TODAY), perf('2026-11-29'), perf('2026-11-30')];

  test('the focused day is a day of the strip; anything else is today', () => {
    expect(strip(shows(), [], { focus: '2026-11-30' })!.activeIndex).toBe(4);
    expect(strip(shows(), [], { focus: '2026-12-25' })!.activeIndex).toBe(2);
    const s = strip(shows())!;
    expect(focusTourDay(s, '2026-11-27').activeIndex).toBe(1);
    expect(focusTourDay(s, null)).toBe(s);
  });

  test('Hoy shows another day only while it is one of the strip still to come', () => {
    const s = strip(shows())!;
    expect(tourDayShown(s, '2026-11-29')).toBe('2026-11-29');
    expect(tourDayShown(s, TODAY)).toBeNull();
    // A day already lived opens its sheet, never Hoy's piece.
    expect(tourDayShown(s, '2026-11-27')).toBeNull();
    expect(tourDayShown(s, '2026-12-25')).toBeNull();
    expect(tourDayShown(null, '2026-11-29')).toBeNull();
    expect(tourDayShown(s, null)).toBeNull();
  });

  test('arrow steps are clamped to the strip', () => {
    const s = strip(shows())!;
    expect(stepTourDay(s, 1)).toBe('2026-11-29');
    expect(stepTourDay(s, -1)).toBe('2026-11-27');
    expect(stepTourDay(s, -5)).toBe('2026-11-27');
    expect(stepTourDay(focusTourDay(s, '2026-11-30'), 1)).toBe('2026-11-30');
  });
});
