/**
 * La gira en Hoy (tarea 184): a strip only inside a tour, the tour is the
 * days of one line or project with no gap of more than a day, a hotel night
 * is continuity, fourteen days at most, and the step to another day.
 */
import { describe, expect, test } from 'vitest';
import { focusTourDay, roundKm, stepTourDay, tourBolosToClose, tourDayShown, tourMarks, tourRecord, tourRecordFacts, tourStrip, tourTrace, TOUR_MAX_DAYS, type TourLine } from './tour-strip';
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
  opts: { tourLines?: TourLine[]; stays?: Stay[]; focus?: string | null; me?: string | null; living?: string } = {},
) {
  const { marks, names } = tourMarks({ performances, dates, viewerTz: TZ, me: opts.me ?? null }, opts);
  return tourStrip(marks, TODAY, opts.focus ?? null, names, opts.living);
}
const iso = (from: string, i: number) => new Date(Date.parse(`${from}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10);

describe('tourStrip: only inside a tour', () => {
  test('nothing, or one lonely day, is no tour: Hoy stays calm', () => {
    expect(strip([])).toBeNull();
    expect(strip([perf(TODAY)])).toBeNull();
  });

  test('today two days away from the next show is not inside a tour', () => {
    expect(strip([perf(TODAY), perf('2026-12-01')])).toBeNull();
  });

  test('a tour that ended yesterday stays one day more, closed; the day after, nothing', () => {
    const s = strip([perf('2026-11-26'), perf('2026-11-27')])!;
    expect(s.closed).toBe(true);
    expect(s.days.every((d) => d.past && !d.isToday)).toBe(true);
    expect([s.todayIndex, s.activeIndex]).toEqual([0, 0]);
    expect(strip([perf('2026-11-25'), perf('2026-11-26')])).toBeNull();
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

describe('a tour line needs a day of its own', () => {
  test('rows without a line never make last winter’s line a tour again', () => {
    const winter: TourLine = { id: 'ln-hivern', name: 'Gira d’hivern', projectId: 'pr-gota' };
    const s = strip(
      [perf('2026-11-27', { line_id: 'ln-otono' }), perf(TODAY, { line_id: 'ln-otono' }), perf('2026-11-29', { line_id: 'ln-otono' })],
      // A residency without a line, one day longer than the tour: it alone used to make the winter line win.
      [date('2026-11-26', { kind: 'residency' as DateEvent['kind'], ends_at: '2026-11-29T00:00:00Z', city: 'Lisboa' })],
      { tourLines: [winter, TOUR] },
    )!;
    expect(s.key).toBe('line:ln-otono');
    expect(s.name).toBe('Gira de otoño');
    // Alone, rows without a line are the project's tour, not a line's.
    const p = strip([perf('2026-11-27'), perf(TODAY)], [], { tourLines: [winter] })!;
    expect(p.key).toBe('project:pr-gota');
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

describe('213 · the tour as a trace', () => {
  const PINS: Record<string, [number, number]> = {
    Barcelona: [41.3874, 2.1686],
    Girona: [41.9794, 2.8214],
    Zaragoza: [41.6488, -0.8891],
    Bilbao: [43.263, -2.935],
  };
  const hotels = (cities: string[], from = '2026-11-26') =>
    cities.map((city, i) => {
      const day = new Date(Date.parse(`${from}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10);
      const next = new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
      return stay(day, next, { id: `h${i}`, city, lat: PINS[city][0], lng: PINS[city][1] });
    });
  const autumn = () => [
    perf('2026-11-26', { city: 'Barcelona' }),
    perf('2026-11-27', { city: 'Girona' }),
    perf('2026-11-28', { city: 'Zaragoza' }),
    perf('2026-11-29', { city: 'Zaragoza' }),
    perf('2026-11-30', { city: 'Bilbao' }),
  ];
  const CITIES = ['Barcelona', 'Girona', 'Zaragoza', 'Zaragoza', 'Bilbao'];

  test('one stop per city, in order: lived, today a ring, what is left', () => {
    const t = tourTrace(strip(autumn())!)!;
    expect(t.stops.map((s) => [s.label, s.state])).toEqual([
      ['Barcelona', 'done'],
      ['Girona', 'done'],
      ['Zaragoza', 'today'],
      ['Bilbao', 'ahead'],
    ]);
    expect(t.stops[2]).toMatchObject({ first: '2026-11-28', last: '2026-11-29' });
    // Lived legs in ink up to today's city; the leg to Bilbao is still dotted.
    expect(t.legs.map((l) => l.done)).toEqual([true, true, false]);
  });

  test('without pins: a straight line, stops evenly apart, no kilometres', () => {
    const t = tourTrace(strip(autumn())!)!;
    expect(t.geo).toBe(false);
    expect(t.stops.map((s) => s.x)).toEqual([0, 1 / 3, 2 / 3, 1]);
    expect(t.stops.every((s) => s.y === 0.5)).toBe(true);
    expect(t.km).toBeNull();
    expect(t.jump).toEqual({ from: 'Girona', to: 'Zaragoza', km: null });
  });

  test('one city without a pin is enough to keep the line straight', () => {
    const stays = hotels(CITIES).filter((h) => h.city !== 'Girona');
    const t = tourTrace(strip(autumn(), [], { stays })!)!;
    expect(t.geo).toBe(false);
    expect(t.km).toBeNull();
    // The jump knows its two pins all the same.
    expect(strip(autumn(), [], { stays, focus: '2026-11-29' })).not.toBeNull();
    expect(tourTrace(strip(autumn(), [], { stays, focus: '2026-11-29' })!)!.jump).toEqual({ from: 'Zaragoza', to: 'Bilbao', km: 250 });
  });

  test('every city pinned: on its coordinates, one scale, the jump in kilometres as the crow flies', () => {
    const t = tourTrace(strip(autumn(), [], { stays: hotels(CITIES) })!)!;
    expect(t.geo).toBe(true);
    const [bcn, gir, zgz, bil] = t.stops;
    // West is left, north is up, and nothing leaves the box.
    expect(bil.x).toBeLessThan(zgz.x);
    expect(zgz.x).toBeLessThan(bcn.x);
    expect(bcn.x).toBeLessThan(gir.x);
    expect(bil.y).toBeLessThan(bcn.y);
    for (const s of t.stops) for (const v of [s.x, s.y]) expect(v >= 0 && v <= 1).toBe(true);
    // Today arrives in Zaragoza: the jump is the one that brought it.
    expect(t.jump).toEqual({ from: 'Girona', to: 'Zaragoza', km: 310 });
    expect(t.km).toBe(640);
  });

  test('a day that stays in its city says the next jump', () => {
    const t = tourTrace(strip(autumn(), [], { stays: hotels(CITIES), focus: '2026-11-29' })!)!;
    expect(t.jump).toEqual({ from: 'Zaragoza', to: 'Bilbao', km: 250 });
  });

  test('a day off is no stop, its title no city', () => {
    const s = strip(
      [perf('2026-11-27', { city: 'Zaragoza' }), perf('2026-11-29', { city: 'València' })],
      [date(TODAY, { kind: 'day_off', title: 'Descanso tras Zaragoza' })],
    )!;
    expect(tourTrace(s)!.stops.map((x) => x.label)).toEqual(['Zaragoza', 'València']);
    expect(tourRecord(s).cities).toBe(2);
  });

  test('a single city is no line', () => {
    expect(tourTrace(strip([perf('2026-11-27'), perf(TODAY)])!)).toBeNull();
  });

  test('kilometres are an estimate: to five under a hundred, to ten above, nothing under five', () => {
    expect(roundKm(3_000)).toBeNull();
    expect(roundKm(87_400)).toBe(85);
    expect(roundKm(297_000)).toBe(300);
    expect(roundKm(1_236_000)).toBe(1240);
  });
});

describe('213 · the trace, second pass (Neon 02-12)', () => {
  const PINS: Record<string, [number, number]> = {
    Barcelona: [41.3874, 2.1686],
    Girona: [41.9794, 2.8214],
    Zaragoza: [41.6488, -0.8891],
    Valencia: [39.4699, -0.3763],
  };
  const night = (day: string, city: string, over: Partial<Stay> = {}) =>
    stay(day, iso(day, 1), { id: `n${day}`, city, lat: PINS[city.normalize('NFD').replace(/\p{M}/gu, '')]?.[0] ?? null, lng: PINS[city.normalize('NFD').replace(/\p{M}/gu, '')]?.[1] ?? null, ...over });

  test('A → B → A: one name per spot, the repeated stretch bends (Neon 8)', () => {
    const shows = [perf('2026-11-26', { city: 'Barcelona' }), perf('2026-11-27', { city: 'Zaragoza' }), perf(TODAY, { city: 'Barcelona' })];
    const stays = [night('2026-11-26', 'Barcelona'), night('2026-11-27', 'Zaragoza'), night(TODAY, 'Barcelona')];
    const t = tourTrace(strip(shows, [], { stays })!)!;
    expect(t.geo).toBe(true);
    expect(t.stops.map((s) => s.label)).toEqual(['Barcelona', 'Zaragoza', 'Barcelona']);
    // Two stops on one spot: only today's says its name.
    expect(t.stops.map((s) => s.named)).toEqual([false, false, true]);
    expect(t.legs.map((l) => l.bend)).toEqual([0, 1]);
  });

  test('names only on the first stop, the last and today’s (Neon 12)', () => {
    const shows = ['Barcelona', 'Girona', 'Zaragoza', 'Valencia'].map((city, i) => perf(iso('2026-11-26', i), { city }));
    const t = tourTrace(strip(shows)!)!;
    expect(t.stops.map((s) => [s.label, s.named])).toEqual([
      ['Barcelona', true],
      ['Girona', false],
      ['Zaragoza', true],
      ['Valencia', true],
    ]);
    // The ends hang inward; on a straight line every name goes below.
    expect(t.stops.map((s) => s.anchor)).toEqual(['start', 'middle', 'middle', 'end']);
    expect(t.stops.every((s) => !s.up)).toBe(true);
  });

  test('on the map, a name sits on the side away from its legs, not by parity (Neon 13)', () => {
    const shows = ['Valencia', 'Barcelona', 'Zaragoza'].map((city, i) => perf(iso('2026-11-27', i), { city }));
    const stays = ['Valencia', 'Barcelona', 'Zaragoza'].map((city, i) => night(iso('2026-11-27', i), city));
    const t = tourTrace(strip(shows, [], { stays })!)!;
    const [vlc, bcn, zgz] = t.stops;
    // Valencia is south of both: its leg runs above it, the name goes below;
    // Barcelona and Zaragoza have theirs running down, their names go up.
    expect(vlc.up).toBe(false);
    expect(bcn.up).toBe(true);
    expect(zgz.up).toBe(true);
  });

  test('a pin finds its city with or without the accent (Neon 13)', () => {
    const shows = [perf('2026-11-27', { city: 'Barcelona' }), perf(TODAY, { city: 'València' })];
    const stays = [night('2026-11-27', 'Barcelona'), night(TODAY, 'Valencia')];
    const s = strip(shows, [], { stays })!;
    expect(tourTrace(s)!.geo).toBe(true);
    expect(tourRecord(s).cities).toBe(2);
  });

  test('a day off lends its hotel’s pin only to a stop of its own city (Neon 10)', () => {
    // Zaragoza has no hotel; the day off sleeps in Valencia: Zaragoza stays unpinned.
    const shows = [perf('2026-11-26', { city: 'Zaragoza' }), perf(TODAY, { city: 'Barcelona' })];
    const dates = [date('2026-11-27', { kind: 'day_off', title: 'Libre' })];
    const stays = [night('2026-11-27', 'Valencia'), night(TODAY, 'Barcelona')];
    const t = tourTrace(strip(shows, dates, { stays })!)!;
    expect(t.stops.map((x) => x.label)).toEqual(['Zaragoza', 'Barcelona']);
    expect(t.stops[0].point).toBeNull();
    expect(t.geo).toBe(false);
  });

  test('a tour that opens on a day off today keeps its «hoy» (Neon 10)', () => {
    const t = tourTrace(
      strip([perf('2026-11-29', { city: 'Girona' }), perf('2026-11-30', { city: 'Lleida' })], [date(TODAY, { kind: 'day_off', title: 'Libre' })])!,
    )!;
    expect(t.stops.map((x) => [x.label, x.state])).toEqual([
      ['Girona', 'today'],
      ['Lleida', 'ahead'],
    ]);
  });

  test('a stay longer than two weeks still holds its last nights (Neon 10)', () => {
    const s = strip([perf('2026-11-27', { city: 'Avignon' }), perf('2026-11-29', { city: 'Avignon' })], [], {
      stays: [stay('2026-11-01', '2026-11-30', { city: 'Avignon' })],
    })!;
    expect(s.days.find((d) => d.isToday)?.kind).toBe('rest');
    expect(s.total).toBeGreaterThanOrEqual(3);
  });
});

describe('213b · closing the tour', () => {
  test('the day after: every leg lived, no ring, no jump; its record', () => {
    const s = strip([
      perf('2026-11-23', { city: 'Barcelona' }),
      perf('2026-11-24', { city: 'Girona' }),
      perf('2026-11-25', { city: 'Zaragoza' }),
      perf('2026-11-26', { city: 'Zaragoza' }),
      perf('2026-11-27', { city: 'Bilbao' }),
    ])!;
    expect(s.closed).toBe(true);
    expect(s.projectId).toBe('pr-gota');
    const t = tourTrace(s)!;
    expect(t.stops.every((x) => x.state === 'done')).toBe(true);
    expect(t.legs.every((l) => l.done)).toBe(true);
    expect(t.jump).toBeNull();
    expect(tourRecord(s, t)).toEqual({ days: 5, cities: 4, km: null, whole: true });
    // Closed, no day can be stepped onto.
    expect(tourDayShown(s, '2026-11-27')).toBeNull();
    expect(focusTourDay(s, '2026-11-27')).toBe(s);
  });

  test('a tour still going tomorrow (one day off between) is not closed', () => {
    const s = strip([perf('2026-11-26'), perf('2026-11-27'), perf('2026-11-29')])!;
    expect(s.closed).toBe(false);
    expect(s.todayIndex).toBe(3);
  });

  test('a long tour closes on what is read of it, two weeks at most, and says no total (Neon 9)', () => {
    const shows = Array.from({ length: 20 }, (_, i) => perf(iso('2026-11-08', i)));
    const s = strip(shows)!;
    expect(s.closed).toBe(true);
    expect(s.total).toBe(TOUR_MAX_DAYS);
    // Fourteen days back are read: the 14th day is not lost.
    expect([s.days[0].iso, s.days.at(-1)!.iso]).toEqual(['2026-11-14', '2026-11-27']);
    expect(s.whole).toBe(false);
    expect(tourRecordFacts(tourRecord(s))).toEqual([{ key: 'hoy.tour_record_days_min', n: 14 }]);
  });

  test('a tour of fourteen days starting at the edge of what is read may be longer: no total', () => {
    const s = strip(Array.from({ length: 14 }, (_, i) => perf(iso('2026-11-14', i))))!;
    expect(s.total).toBe(14);
    expect(s.whole).toBe(false);
  });

  test('a tour with an empty day and more before it, all read, is whole', () => {
    const s = strip(Array.from({ length: 12 }, (_, i) => perf(iso('2026-11-16', i), { city: i < 6 ? 'Girona' : 'Lleida' })))!;
    expect(s.whole).toBe(true);
    expect(tourRecordFacts(tourRecord(s))).toEqual([
      { key: 'hoy.tour_record_days', n: 12 },
      { key: 'hoy.tour_record_cities', n: 2 },
    ]);
  });

  test('at 1h30 after the last show the night is still yesterday: nothing closes until the morning (Neon 6)', () => {
    const shows = [perf('2026-11-25'), perf('2026-11-26'), perf('2026-11-27')];
    expect(strip(shows, [], { living: '2026-11-27' })).toBeNull();
    expect(strip(shows, [], { living: TODAY })!.closed).toBe(true);
    // A tour still going is drawn all the same.
    expect(strip([...shows, perf(TODAY)], [], { living: '2026-11-27' })!.closed).toBe(false);
  });

  test('the record says no zero: a tour without a place has no cities (Neon 14)', () => {
    expect(tourRecordFacts({ days: 3, cities: 0, km: null, whole: true })).toEqual([{ key: 'hoy.tour_record_days', n: 3 }]);
    expect(tourRecordFacts({ days: 3, cities: 1, km: 85, whole: true }).map((f) => f.key)).toEqual([
      'hoy.tour_record_days',
      'hoy.tour_record_city_one',
      'hoy.tour_record_km',
    ]);
  });
});

describe('213b · the closed tour’s door', () => {
  test('its project’s bolos whose last show fell inside it, still open', () => {
    const s = strip([perf('2026-11-25'), perf('2026-11-26'), perf('2026-11-27')])!;
    const bolos = [
      { id: 'a', project: { id: 'pr-gota' }, last_performed_at: '2026-11-26T19:00:00Z' },
      { id: 'b', project: { id: 'pr-gota' }, last_performed_at: '2026-11-27' },
      { id: 'c', project: { id: 'pr-gota' }, last_performed_at: '2026-11-20' },
      { id: 'd', project: { id: 'pr-avi' }, last_performed_at: '2026-11-26' },
      { id: 'e', project: { id: 'pr-gota' }, last_performed_at: null },
    ];
    expect(tourBolosToClose(s, bolos, () => true).map((b) => b.id)).toEqual(['a', 'b']);
    expect(tourBolosToClose(s, bolos, (b) => b.id !== 'b').map((b) => b.id)).toEqual(['a']);
  });

  test('a tour line counts its own bolos and those without a line, never another line’s (Neon 16)', () => {
    const s = strip([perf('2026-11-25', { line_id: 'ln-otono' }), perf('2026-11-26', { line_id: 'ln-otono' }), perf('2026-11-27', { line_id: 'ln-otono' })], [], {
      tourLines: [TOUR],
    })!;
    expect(s.key).toBe('line:ln-otono');
    const bolos = [
      { id: 'own', project: { id: 'pr-gota' }, line_id: 'ln-otono', last_performed_at: '2026-11-26' },
      { id: 'none', project: { id: 'pr-gota' }, line_id: null, last_performed_at: '2026-11-26' },
      { id: 'other', project: { id: 'pr-gota' }, line_id: 'ln-escolar', last_performed_at: '2026-11-26' },
    ];
    expect(tourBolosToClose(s, bolos, () => true).map((b) => b.id)).toEqual(['own', 'none']);
  });
});
