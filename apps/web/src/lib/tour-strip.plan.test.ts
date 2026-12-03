/**
 * 218 · La gira en el Planificador (ADR-332 § 1 y § 2): the same rule as
 * Hoy's strip over a whole period and what the scope shows. A tour line's
 * days (rows without a line join inside, never lengthen it), else the
 * project's; a performance and two days with something; one ficha per city.
 */
import { describe, expect, test } from 'vitest';
import { partFirst, planTours, tourMarks, type PlanTour, type TourLine, type TourStop } from './tour-strip';
import type { DateEvent, PerformanceEvent } from './month-events';

const TZ = 'Europe/Madrid';
const VR = { id: 'pr-vr', name: 'Vol Ras', workspace_id: 'ws-a' } as PerformanceEvent['project'];
const FP = { id: 'pr-fp', name: 'Fil de Pluja', workspace_id: 'ws-a' } as PerformanceEvent['project'];
const WINTER: TourLine = { id: 'ln-winter', name: "Gira d'hivern", projectId: 'pr-vr' };

let seq = 0;
function perf(day: string, city: string, over: Partial<PerformanceEvent> = {}): PerformanceEvent {
  seq += 1;
  return {
    id: `p${seq}`,
    slug: `p${seq}`,
    performed_at: day,
    status: 'confirmed',
    start_at: `${day}T19:00:00Z`,
    venue_name: `Teatre ${city}`,
    city,
    country: null,
    line_id: 'ln-winter',
    project: VR,
    venue: { timezone: TZ } as PerformanceEvent['venue'],
    ...over,
  };
}
function trip(day: string, to: string, over: Partial<DateEvent> = {}): DateEvent {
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
    city: to,
    destination_city: to,
    line_id: 'ln-winter',
    project: VR as DateEvent['project'],
    venue: null,
    ...over,
  } as DateEvent;
}
function date(day: string, kind: string, city: string | null, over: Partial<DateEvent> = {}): DateEvent {
  return trip(day, city as string, { kind: kind as DateEvent['kind'], destination_city: null, city, ...over });
}

function plan(performances: PerformanceEvent[], dates: DateEvent[] = [], tourLines: TourLine[] = [WINTER]) {
  const { marks, names } = tourMarks({ performances, dates, viewerTz: TZ, me: null }, { tourLines, everyone: true });
  return planTours(marks, names);
}
const stops = (t: PlanTour) => t.parts.filter((p): p is TourStop => p.t === 'stop');
const shape = (t: PlanTour) => t.parts.map((p) => (p.t === 'leg' ? `→${p.to}@${p.day.slice(8)}` : `${p.city}:${p.first.slice(8)}-${p.last.slice(8)}`));

describe('planTours: the tours of a period', () => {
  test('a winter of Cia Demo is three tours, not one: the rows without a line do not chain it', () => {
    const p = plan(
      [
        perf('2026-12-05', 'València'),
        perf('2026-12-06', 'València'),
        perf('2026-12-07', 'Alacant'),
        perf('2026-12-10', 'Barcelona', { line_id: null }),
        perf('2026-12-12', 'Manresa', { status: 'hold_1' }),
        perf('2026-12-13', 'Girona'),
        perf('2026-12-18', 'Balma', { status: 'hold_2' }),
        perf('2026-12-19', 'Balma'),
        perf('2026-12-20', 'Balma'),
      ],
      [
        trip('2026-12-04', 'València'),
        trip('2026-12-07', 'Alacant'),
        trip('2026-12-08', 'Barcelona', { line_id: null }),
        trip('2026-12-17', 'Toulouse'),
        trip('2026-12-21', 'Barcelona'),
        date('2026-12-22', 'other', 'Barcelona', { line_id: null, title: 'Reunió' }),
      ],
    );
    expect(p.tours.map((t) => [t.first, t.last, t.cities.join(' y ')])).toEqual([
      ['2026-12-04', '2026-12-08', 'València y Alacant'],
      ['2026-12-12', '2026-12-13', 'Manresa y Girona'],
      ['2026-12-17', '2026-12-21', 'Balma'],
    ]);
    expect(p.tours[0].name).toBe("Gira d'hivern");
    expect(shape(p.tours[0])).toEqual(['→València@04', 'València:05-06', '→Alacant@07', 'Alacant:07-07', '→Barcelona@08']);
    // The trip home has no line: it joins as the morning after, Apolo and the meeting stay loose.
    expect(p.loose.map((x) => [x.t, partFirst(x)])).toEqual([
      ['stop', '2026-12-10'],
      ['stop', '2026-12-22'],
    ]);
    expect(p.entries.map((e) => partFirst(e))).toEqual(['2026-12-04', '2026-12-10', '2026-12-12', '2026-12-17', '2026-12-22']);
  });

  test('a city with two shows a day, or two shows on two days, is one ficha', () => {
    const p = plan([perf('2026-12-05', 'València'), perf('2026-12-05', 'Valencia'), perf('2026-12-06', 'València')]);
    expect(p.tours).toHaveLength(1);
    expect(stops(p.tours[0])).toHaveLength(1);
    expect(stops(p.tours[0])[0].marks).toHaveLength(3);
  });

  test('a day in a city goes in, the show, and back: the order it is lived', () => {
    const p = plan(
      [perf('2026-12-12', 'Manresa'), perf('2026-12-13', 'Girona')],
      [trip('2026-12-13', 'Girona'), trip('2026-12-13', 'Barcelona')],
    );
    expect(shape(p.tours[0])).toEqual(['Manresa:12-12', '→Girona@13', 'Girona:13-13', '→Barcelona@13']);
  });

  test('the city you are in comes before the trip of that day', () => {
    const p = plan(
      [perf('2026-12-06', 'València'), perf('2026-12-07', 'València'), perf('2026-12-07', 'Alacant')],
      [trip('2026-12-07', 'Alacant')],
    );
    expect(shape(p.tours[0])).toEqual(['València:06-07', '→Alacant@07', 'Alacant:07-07']);
  });

  test('a day off keeps the tour together inside, never as its first or last day', () => {
    const p = plan(
      [perf('2026-12-12', 'Girona'), perf('2026-12-14', 'Girona')],
      [date('2026-12-13', 'day_off', null), date('2026-12-15', 'day_off', null)],
    );
    expect(p.tours.map((t) => [t.first, t.last])).toEqual([['2026-12-12', '2026-12-14']]);
    expect(stops(p.tours[0])[0].marks.map((m) => m.kind)).toEqual(['performance', 'off', 'performance']);
    expect(p.loose.map((x) => x.t === 'stop' && x.marks[0].kind)).toEqual(['off']);
  });

  test('no performance, no tour: two rehearsals at home are two loose days of one stop', () => {
    const p = plan(
      [],
      [
        date('2026-12-02', 'rehearsal', 'Barcelona', { project: FP as DateEvent['project'], line_id: null }),
        date('2026-12-03', 'rehearsal', 'Barcelona', { project: FP as DateEvent['project'], line_id: null }),
      ],
    );
    expect(p.tours).toEqual([]);
    expect(p.loose).toHaveLength(1);
    expect(p.loose[0]).toMatchObject({ t: 'stop', city: 'Barcelona', first: '2026-12-02', last: '2026-12-03' });
  });

  test('loose, two projects in one city the same day are one ficha', () => {
    const p = plan([perf('2026-12-10', 'Barcelona', { line_id: null })], [date('2026-12-10', 'press', 'Barcelona', { project: FP as DateEvent['project'], line_id: null })]);
    expect(p.loose).toHaveLength(1);
    expect(p.loose[0]).toMatchObject({ t: 'stop', city: 'Barcelona' });
    expect((p.loose[0] as TourStop).marks).toHaveLength(2);
  });

  test('with no tour line, the project is a tour only when it goes to two cities', () => {
    const p = plan(
      [
        perf('2027-07-10', 'Barcelona', { project: FP, line_id: null }),
        perf('2027-07-11', 'Barcelona', { project: FP, line_id: null }),
        perf('2027-03-14', 'Sevilla', { project: FP, line_id: null }),
        perf('2027-03-15', 'Córdoba', { project: FP, line_id: null }),
        perf('2027-05-02', 'Bilbao', { project: FP, line_id: null }),
      ],
      [],
      [],
    );
    expect(p.tours.map((t) => [t.key, t.name, t.first, t.last])).toEqual([['project:pr-fp', 'Fil de Pluja', '2027-03-14', '2027-03-15']]);
    // The Grec, two days in one city with no tour line: a ficha of two days, no tray.
    expect(p.loose.map((x) => [x.t, partFirst(x), x.t === 'stop' ? x.last : null])).toEqual([
      ['stop', '2027-05-02', '2027-05-02'],
      ['stop', '2027-07-10', '2027-07-11'],
    ]);
  });

  test('a tour line is a tour in one city too', () => {
    const p = plan([perf('2026-12-18', 'Balma'), perf('2026-12-19', 'Balma')]);
    expect(p.tours.map((t) => t.cities)).toEqual([['Balma']]);
  });

  test('a city the tour comes back to is said again', () => {
    const p = plan([perf('2027-03-15', 'Barcelona'), perf('2027-03-16', 'Zaragoza'), perf('2027-03-17', 'Barcelona')]);
    expect(p.tours[0].cities).toEqual(['Barcelona', 'Zaragoza', 'Barcelona']);
  });

  test('with every hour known, the hours order the day', () => {
    const p = plan(
      [
        perf('2026-12-06', 'València'),
        perf('2026-12-07', 'València', { start_at: '2026-12-07T22:00:00Z' }),
        perf('2026-12-07', 'Alacant', { start_at: '2026-12-07T17:00:00Z' }),
      ],
      [trip('2026-12-07', 'Alacant', { stages: [{ depart_at: '2026-12-07T07:30:00Z', arrive_at: '2026-12-07T10:00:00Z' }] } as unknown as Partial<DateEvent>)],
    );
    expect(shape(p.tours[0])).toEqual(['València:06-06', '→Alacant@07', 'Alacant:07-07', 'València:07-07']);
  });

  test('two empty days break a tour; one does not', () => {
    const p = plan([perf('2026-12-01', 'Vic'), perf('2026-12-03', 'Vic'), perf('2026-12-06', 'Olot'), perf('2026-12-07', 'Olot')]);
    expect(p.tours.map((t) => [t.first, t.last])).toEqual([
      ['2026-12-01', '2026-12-03'],
      ['2026-12-06', '2026-12-07'],
    ]);
  });

  test('two projects on tour at once are two tours', () => {
    const p = plan(
      [
        perf('2026-12-05', 'Lyon', { project: FP, line_id: null }),
        perf('2026-12-06', 'Grenoble', { project: FP, line_id: null }),
        perf('2026-12-05', 'Girona'),
        perf('2026-12-06', 'Girona'),
      ],
      [],
    );
    expect(p.tours.map((t) => t.key).sort()).toEqual(['line:ln-winter', 'project:pr-fp']);
  });

  test('the Planner reads the trips of others too (Hoy reads only yours)', () => {
    const others = trip('2026-12-04', 'València', { commitments: [{ person_id: 'p-me', state: 'not_going' }] } as unknown as Partial<DateEvent>);
    const shows = [perf('2026-12-05', 'València'), perf('2026-12-06', 'València')];
    const mine = tourMarks({ performances: shows, dates: [others], viewerTz: TZ, me: 'p-me' }, { tourLines: [WINTER] }).marks;
    const all = tourMarks({ performances: shows, dates: [others], viewerTz: TZ, me: 'p-me' }, { tourLines: [WINTER], everyone: true }).marks;
    expect(mine.some((m) => m.kind === 'travel')).toBe(false);
    expect(all.some((m) => m.kind === 'travel')).toBe(true);
  });
});

describe('planTours: a trip into a loose ficha of its city (225)', () => {
  const GI = { project: FP as DateEvent['project'], line_id: null };
  const residency = Array.from({ length: 13 }, (_, i) => date(`2027-01-${String(10 + i).padStart(2, '0')}`, 'rehearsal', 'Girona', GI));

  test('a trip to Girona on a day of the Girona ficha is a row of that day, not a piece behind it', () => {
    const p = plan([], [...residency, trip('2027-01-11', 'Girona', GI)]);
    expect(p.loose).toHaveLength(1);
    const st = p.loose[0] as TourStop;
    expect(st).toMatchObject({ t: 'stop', city: 'Girona', first: '2027-01-10', last: '2027-01-22' });
    expect(st.trips?.map((l) => `${l.day}:${l.to}`)).toEqual(['2027-01-11:Girona']);
    expect(p.entries).toHaveLength(1);
  });

  test('on the ficha\'s first day too; a trip elsewhere, or the day before, stays a trip', () => {
    const p = plan([], [...residency, trip('2027-01-10', 'girona', GI), trip('2027-01-09', 'Girona', GI), trip('2027-01-15', 'Figueres', GI)]);
    expect(p.loose.map((x) => (x.t === 'leg' ? `→${x.to}@${x.day.slice(8)}` : `${x.city}:${x.trips?.length ?? 0}`))).toEqual(['→Girona@09', 'Girona:1', '→Figueres@15']);
  });
});
