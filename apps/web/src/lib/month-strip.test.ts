/**
 * 219 · El Mes en tira (ADR-332 § 3): one week's lane out of `planTours`.
 * A ficha per city over its days, the trip of its first day inside it, a
 * tour's tray cut open where it goes on, the closure hatched, a hole named
 * where it starts, and pieces packed into rows.
 */
import { describe, expect, test } from 'vitest';
import { planTours, tourMarks, type TourLine } from './tour-strip';
import { mergeClosures, weekCut, weekStrip, type StripPiece } from './month-strip';
import type { DateEvent, PerformanceEvent } from './month-events';

const TZ = 'Europe/Madrid';
const VR = { id: 'pr-vr', name: 'Vol Ras', workspace_id: 'ws-a' } as PerformanceEvent['project'];
const WINTER: TourLine = { id: 'ln-winter', name: "Gira d'hivern", projectId: 'pr-vr' };
const days = (from: string, n: number) =>
  Array.from({ length: n }, (_, i) => new Date(Date.parse(`${from}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10));
/** Mon 30 Nov 2026 and Mon 7 Dec 2026. */
const W1 = days('2026-11-30', 7);
const W2 = days('2026-12-07', 7);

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
function plan(performances: PerformanceEvent[], dates: DateEvent[] = []) {
  const { marks, names } = tourMarks({ performances, dates, viewerTz: TZ, me: null }, { tourLines: [WINTER], everyone: true });
  return planTours(marks, names);
}
const stops = (ps: StripPiece[]) => ps.filter((p): p is Extract<StripPiece, { t: 'stop' }> => p.t === 'stop');

describe('weekCut', () => {
  test('clips a span to the week and says where it goes on', () => {
    expect(weekCut(W1, '2026-12-04', '2026-12-09')).toEqual({ col: 4, span: 3, cutLeft: false, cutRight: true });
    expect(weekCut(W2, '2026-12-04', '2026-12-09')).toEqual({ col: 0, span: 3, cutLeft: true, cutRight: false });
    expect(weekCut(W2, '2026-11-01', '2026-11-03')).toBeNull();
  });
});

describe('weekStrip', () => {
  // Tren vie 4 → València sáb 5 y dom 6 → coche lun 7 → Alacant lun 7 → tren mar 8 a Barcelona.
  const tour = plan(
    [perf('2026-12-05', 'València'), perf('2026-12-06', 'València'), perf('2026-12-07', 'Alacant')],
    [trip('2026-12-04', 'València'), trip('2026-12-07', 'Alacant'), trip('2026-12-08', 'Barcelona', { status: 'tentative' })],
  );

  test('a tour is a tray, open by Sunday and by Monday where it goes on', () => {
    const a = weekStrip(W1, tour);
    const b = weekStrip(W2, tour);
    expect(a.trays.map(({ col, span, cutLeft, cutRight }) => ({ col, span, cutLeft, cutRight }))).toEqual([{ col: 4, span: 3, cutLeft: false, cutRight: true }]);
    expect(b.trays.map(({ col, span, cutLeft, cutRight }) => ({ col, span, cutLeft, cutRight }))).toEqual([{ col: 0, span: 2, cutLeft: true, cutRight: false }]);
  });

  test('one ficha per city over its days; the trip of a first day rides inside its ficha', () => {
    const a = weekStrip(W1, tour);
    const legA = a.pieces.find((p) => p.t === 'leg');
    expect(legA).toMatchObject({ col: 4, span: 1 });
    // The tour starts this week: its head row says «gira» (with a trip or a ficha first).
    expect(a.head).toBe(true);
    expect(stops(a.pieces).map((p) => [p.stop.city, p.col, p.span, p.days.length])).toEqual([['València', 5, 2, 2]]);
    // vie 4's trip arrives the day before València: an arrow of its own.
    expect(stops(a.pieces)[0].trips).toEqual([]);

    const b = weekStrip(W2, tour);
    const alacant = stops(b.pieces).find((p) => p.stop.city === 'Alacant')!;
    expect(alacant.trips.map((l) => l.to)).toEqual(['Alacant']);
    // The last trip (to Barcelona, no ficha after it) stays an arrow; the tour goes on from last week: no head.
    expect(b.pieces.filter((p) => p.t === 'leg').map((p) => (p.t === 'leg' ? [p.leg.to, p.col] : null))).toEqual([['Barcelona', 1]]);
    expect(b.head).toBe(false);
    expect(b.pieces.every((p) => p.t === 'free' || p.tour !== null)).toBe(true);
  });

  test('a loose show is a ficha with no tray', () => {
    const s = weekStrip(W2, plan([perf('2026-12-10', 'Barcelona', { line_id: null })]));
    expect(s.trays).toEqual([]);
    expect(stops(s.pieces).map((p) => [p.stop.city, p.col, p.tour])).toEqual([['Barcelona', 3, null]]);
  });

  test('a stop across Sunday is cut in two fichas, open where it goes on', () => {
    const p = plan([perf('2026-12-06', 'Girona', { line_id: null }), perf('2026-12-07', 'Girona', { line_id: null })]);
    const a = stops(weekStrip(W1, p).pieces)[0];
    const b = stops(weekStrip(W2, p).pieces)[0];
    expect([a.col, a.span, a.cutRight, b.col, b.span, b.cutLeft]).toEqual([6, 1, true, 0, 1, true]);
  });

  test('two things on one day pack into two rows; what shares no day shares a row', () => {
    const p = plan([perf('2026-12-07', 'Alacant', { line_id: null }), perf('2026-12-07', 'València', { line_id: null }), perf('2026-12-09', 'Murcia', { line_id: null })]);
    const s = weekStrip(W2, p);
    expect(s.lanes).toBe(2);
    expect(stops(s.pieces).map((x) => [x.stop.city, x.lane])).toEqual([
      ['Alacant', 0],
      ['València', 1],
      ['Murcia', 0],
    ]);
  });

  test('a hole is named in the week it starts, «hasta» its end when it goes on', () => {
    const empty = plan([]);
    const gaps = [{ from: '2026-12-02', to: '2026-12-09', nights: 8 }];
    const a = weekStrip(W1, empty, { gaps });
    expect(a.pieces).toMatchObject([{ t: 'free', col: 2, span: 5, nights: 8, until: '2026-12-10' }]);
    expect(weekStrip(W2, empty, { gaps }).pieces).toEqual([]);
    const inside = weekStrip(W1, empty, { gaps: [{ from: '2026-12-01', to: '2026-12-03', nights: 3 }] });
    expect(inside.pieces).toMatchObject([{ t: 'free', until: null }]);
  });

  test('a loose day off inside a hole or a closure is said by them, not drawn twice', () => {
    const off = trip('2026-12-03', '', { kind: 'day_off', city: null, destination_city: null, line_id: null, title: 'Descans' });
    const p = plan([], [off]);
    expect(stops(weekStrip(W1, p).pieces)).toMatchObject([{ off: true }]);
    expect(stops(weekStrip(W1, p, { gaps: [{ from: '2026-12-02', to: '2026-12-04', nights: 3 }] }).pieces)).toEqual([]);
    expect(stops(weekStrip(W1, p, { closures: [{ from: '2026-12-03', to: '2026-12-03', tentative: false }] }).pieces)).toEqual([]);
  });

  test('the company closed is a hatch over its days', () => {
    const s = weekStrip(W1, plan([]), { closures: [{ id: 'c', from: '2026-12-04', to: '2026-12-12', tentative: true }] });
    expect(s.closed).toMatchObject([{ col: 4, span: 3, cutRight: true, tentative: true }]);
    expect(s.lanes).toBe(1);
  });
});

describe('mergeClosures', () => {
  test('touching closures of one company are one; another company is its own', () => {
    const out = mergeClosures([
      { id: 'a', from: '2026-12-24', to: '2026-12-26', tentative: false, note: 'mantenimiento', workspaceId: 'w1' },
      { id: 'b', from: '2026-12-27', to: '2026-12-29', tentative: true, note: 'taller', workspaceId: 'w1' },
      { id: 'c', from: '2026-12-25', to: '2026-12-25', tentative: false, workspaceId: 'w2' },
    ]);
    expect(out.map((c) => [c.id, c.from, c.to, c.tentative, c.note ?? null])).toEqual([
      ['a', '2026-12-24', '2026-12-29', false, 'mantenimiento · taller'],
      ['c', '2026-12-25', '2026-12-25', false, null],
    ]);
  });
});

describe('a loose ficha and its trips', () => {
  test('a trip to a loose city on one of its days rides inside its ficha, in its day (225)', () => {
    const p = plan([perf('2026-12-10', 'Lisboa', { line_id: null })], [trip('2026-12-10', 'Lisboa', { line_id: null })]);
    const s = weekStrip(W2, p);
    expect(s.pieces.filter((x) => x.t === 'leg')).toEqual([]);
    expect(stops(s.pieces).map((x) => [x.stop.city, x.trips.map((l) => l.day)])).toEqual([['Lisboa', ['2026-12-10']]]);
    expect(s.head).toBe(false);
  });
});
