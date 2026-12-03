/**
 * 220 · La Ruta (ADR-332 § 5): a day per row whatever it holds, a line of
 * spans drawn from their head, lanes for what overlaps, and runs cut where a
 * piece opens in place.
 */
import { describe, expect, test } from 'vitest';
import { markKey, markOpens, packSpans, routeBreaks, routeFrame, routeLine, routeStart, stackedOn } from './route-line';
import { planTours, tourMarks, type TourLine } from './tour-strip';
import type { DateEvent, PerformanceEvent } from './month-events';

const TZ = 'Europe/Madrid';
const VR = { id: 'pr-vr', name: 'Vol Ras', workspace_id: 'ws-a' } as PerformanceEvent['project'];
const WINTER: TourLine = { id: 'ln-w', name: 'Gira', projectId: 'pr-vr' };
const span = (from: string, n: number) => Array.from({ length: n }, (_, i) => new Date(Date.parse(`${from}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10));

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
    line_id: 'ln-w',
    project: VR,
    venue: { timezone: TZ } as PerformanceEvent['venue'],
    ...over,
  };
}
function trip(day: string, to: string): DateEvent {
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
    line_id: 'ln-w',
    project: VR as DateEvent['project'],
    venue: null,
  } as DateEvent;
}
function plan(performances: PerformanceEvent[], dates: DateEvent[] = []) {
  const { marks, names } = tourMarks({ performances, dates, viewerTz: TZ, me: null }, { tourLines: [WINTER], everyone: true });
  return planTours(marks, names);
}

describe('routeFrame: the time is distance', () => {
  test('a row per day, empty ones too; Monday, weekend, past, today and the month turn after the first week', () => {
    const rows = routeFrame(span('2026-11-30', 4), '2026-12-02');
    expect(rows.map((r) => r.day)).toEqual(['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03']);
    expect(rows[0]).toMatchObject({ monday: true, past: true, monthTurn: false });
    expect(rows[1]).toMatchObject({ monday: false, past: true, monthTurn: false });
    expect(rows[2]).toMatchObject({ today: true, past: false });
    expect(routeFrame(['2026-12-05', '2026-12-06'], '2026-12-01').map((r) => r.weekend)).toEqual([true, true]);
    // The first month is the title's; the next one is named on its 1st.
    expect(routeFrame(span('2026-11-30', 40), '2026-12-02').filter((r) => r.monthTurn).map((r) => r.day)).toEqual(['2027-01-01']);
  });

  test('the folded route starts on the Monday of the week of the 1st', () => {
    expect(routeStart('2026-12-03')).toBe('2026-11-30');
    expect(routeStart('2027-02-14')).toBe('2027-02-01');
    expect(routeStart('2026-11-20')).toBe('2026-10-26');
  });
});

describe('packSpans: lanes of runs', () => {
  const days = span('2026-12-01', 10);
  test('a span is drawn once, from its head, as tall as its rows', () => {
    const [lane] = packSpans(days, [{ key: 'a', first: '2026-12-02', last: '2026-12-04', item: 1 }]);
    expect(lane!.map((c) => (c ? (c.head ? `H${c.rows}` : '.') : '_')).join('')).toBe('_H3..______');
    expect(lane![1]).toMatchObject({ start: true, end: false });
    expect(lane![3]).toMatchObject({ start: false, end: true });
  });

  test('two spans that overlap take a lane each; the next one free reuses the first', () => {
    const lanes = packSpans(days, [
      { key: 'a', first: '2026-12-02', last: '2026-12-04', item: 'a' },
      { key: 'b', first: '2026-12-03', last: '2026-12-05', item: 'b' },
      { key: 'c', first: '2026-12-06', last: '2026-12-06', item: 'c' },
    ]);
    expect(lanes).toHaveLength(2);
    expect(lanes[0]![5]?.key).toBe('c');
    expect(lanes[1]![2]?.key).toBe('b');
  });

  test('a span cut by the range has no cap there; a piece opened after a row cuts the run', () => {
    const [lane] = packSpans(days, [{ key: 'a', first: '2026-11-28', last: '2026-12-04', item: 1 }], new Set(['2026-12-02']));
    expect(lane![0]).toMatchObject({ head: true, start: false, rows: 2 });
    expect(lane![2]).toMatchObject({ head: true, start: false, rows: 2, end: false });
    expect(lane![3]).toMatchObject({ end: true });
  });

  test('a span out of the range is not drawn', () => {
    expect(packSpans(days, [{ key: 'a', first: '2027-01-01', last: '2027-01-02', item: 1 }])).toEqual([]);
  });
});

describe('routeLine: one plan, one line', () => {
  const p = plan(
    [perf('2026-12-05', 'València'), perf('2026-12-06', 'València'), perf('2026-12-07', 'Alacant'), perf('2026-12-10', 'Barcelona', { line_id: null })],
    [trip('2026-12-04', 'València'), trip('2026-12-07', 'Alacant'), trip('2026-12-08', 'Barcelona')],
  );
  const days = span('2026-12-01', 12);

  test('stops and trips on one lane, the tour as a tray behind its days, a loose stop with none', () => {
    const line = routeLine(days, p);
    const at = (d: string) => days.indexOf(d);
    expect(line.marks[at('2026-12-04')]).toMatchObject({ head: true, item: { t: 'leg' } });
    expect(line.marks[at('2026-12-05')]).toMatchObject({ head: true, rows: 2, item: { t: 'stop' } });
    // The trip to Alacant lands on Alacant's own day: the stop's.
    expect(line.marks[at('2026-12-07')]?.item.t).toBe('stop');
    expect(line.trays[at('2026-12-04')]).toMatchObject({ head: true, start: true });
    expect(line.trays[at('2026-12-08')]).toMatchObject({ end: true });
    expect(line.trays[at('2026-12-10')]).toBeNull();
    expect(line.marks[at('2026-12-10')]?.item.tour).toBeNull();
    expect(line.marks[at('2026-12-02')]).toBeNull();
  });

  test('inside a tour, any tramo opens the tour; a loose one opens itself', () => {
    const line = routeLine(days, p);
    const inTour = line.marks[days.indexOf('2026-12-05')]!.item;
    expect(markOpens(inTour).t).toBe('tour');
    const loose = line.marks[days.indexOf('2026-12-10')]!.item;
    expect(markOpens(loose)).toMatchObject({ t: 'stop', city: 'Barcelona' });
    expect(markKey(loose.t === 'stop' ? loose.stop : loose.leg)).toBe('s:2026-12-10:Barcelona');
  });

  test('the company closed is its own span, drawn as the hatch', () => {
    const line = routeLine(days, p, { closures: [{ id: 'c1', from: '2026-12-11', to: '2026-12-20' }] });
    expect(line.closed[days.indexOf('2026-12-11')]).toMatchObject({ head: true, start: true, rows: 2, end: false });
  });
});

describe('nothing is lost in silence (revisión 220, A4)', () => {
  const days = span('2026-12-01', 12);
  test('a trip that lands on the stop drawn is its arrow, not a mark of its own', () => {
    const p = plan([perf('2026-12-05', 'València'), perf('2026-12-07', 'Alacant')], [trip('2026-12-07', 'Alacant')]);
    const line = routeLine(days, p);
    const i = days.indexOf('2026-12-07');
    expect(line.marks[i]?.item.t).toBe('stop');
    expect(line.arrive[i]).toBe(1);
    expect(line.extra[i]).toEqual([]);
  });

  test('a second city the same day is counted, never dropped', () => {
    const p = plan([perf('2026-12-07', 'Alacant', { start_at: '2026-12-07T17:00:00Z' }), perf('2026-12-07', 'València', { start_at: '2026-12-07T22:00:00Z' })]);
    const line = routeLine(days, p);
    const i = days.indexOf('2026-12-07');
    expect(line.marks[i]?.item.t).toBe('stop');
    expect(line.extra[i]).toHaveLength(1);
    expect(line.extra[i]![0]!.t).toBe('stop');
  });

  test('two cities the same day: the lane draws the one with the firm performance', () => {
    const p = plan([perf('2026-12-07', 'Alacant', { status: 'hold_1', start_at: '2026-12-07T10:00:00Z' }), perf('2026-12-07', 'València', { start_at: '2026-12-07T22:00:00Z' })]);
    const line = routeLine(days, p);
    const m = line.marks[days.indexOf('2026-12-07')]!.item;
    expect(m.t === 'stop' && m.stop.city).toBe('València');
  });

  test('the runs break around today and before each month named', () => {
    const frame = routeFrame(span('2026-11-30', 40), '2026-12-03');
    const b = routeBreaks(frame, ['2026-12-20']);
    expect([...b].sort()).toEqual(['2026-12-02', '2026-12-03', '2026-12-20', '2026-12-31']);
  });
});

describe('stackedOn: several absences on one line, no day and no state lost (ADR-338)', () => {
  const days = ['2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28'];
  const lanes = packSpans(days, [
    { key: 'julia', first: '2026-12-25', last: '2026-12-27', item: { tentative: true, hit: false } },
    { key: 'laia', first: '2026-12-26', last: '2026-12-28', item: { tentative: false, hit: true } },
  ]);
  test('two people out on one day: one rule, doubled, firm and cutting if one of them is', () => {
    expect(lanes).toHaveLength(2);
    expect(stackedOn(lanes, 0)).toBeNull();
    expect(stackedOn(lanes, 1)).toEqual({ start: true, end: false, tentative: true, hit: false, many: false });
    expect(stackedOn(lanes, 2)).toEqual({ start: false, end: false, tentative: false, hit: true, many: true });
    expect(stackedOn(lanes, 3)).toEqual({ start: false, end: false, tentative: false, hit: true, many: true });
    expect(stackedOn(lanes, 4)).toEqual({ start: false, end: true, tentative: false, hit: true, many: false });
  });
});
