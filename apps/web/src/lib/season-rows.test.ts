import { describe, expect, test } from 'vitest';
import { buildSeasonRows, seasonClashDays, seasonClosedDays, seasonTourDays, type SeasonDaysByCompany } from './season-rows';
import type { DateEvent, PerformanceEvent } from './month-events';

const WS_A = { id: 'ws-a', slug: 'muk', name: 'MUK', accent: 'blue' };
const WS_B = { id: 'ws-b', slug: 'banda-sur', name: 'Banda Sur', accent: 'amber' };

function perf(overrides: Partial<PerformanceEvent> & { id: string; performed_at: string; status: string; workspace_id: string }): PerformanceEvent {
  return {
    slug: overrides.id,
    venue_name: null,
    city: 'Valencia',
    project: { id: 'p-1', name: 'Show', workspace_id: overrides.workspace_id },
    ...overrides,
  } as PerformanceEvent;
}

function dateRow(overrides: Partial<DateEvent> & { id: string; starts_at: string; workspace_id: string }): DateEvent {
  return {
    kind: 'travel_day',
    status: 'confirmed',
    all_day: true,
    title: 'Viaje',
    ends_at: null,
    project: { id: 'p-1', name: 'Show', workspace_id: overrides.workspace_id },
    ...overrides,
  } as DateEvent;
}

describe('buildSeasonRows (162, 221)', () => {
  test('builds 12 months starting in September by default, marking weekends, today and past', () => {
    const model = buildSeasonRows({
      year: 2026,
      todayIso: '2026-12-03',
      viewerTz: 'Europe/Madrid',
      workspaces: [WS_A, WS_B],
      performances: [],
      dates: [],
    });

    expect(model.label).toBe('26-27');
    expect(model.start).toBe('2026-09-01');
    expect(model.end).toBe('2027-08-31');
    expect(model.todayIso).toBe('2026-12-03');
    expect(model.months.length).toBe(12);
    expect(model.months[0]!.ym).toBe('2026-09');
    expect(model.months[11]!.ym).toBe('2027-08');

    // Past, current and future months
    expect(model.months[0]!.isPast).toBe(true);
    expect(model.months[0]!.isCurrent).toBe(false);
    expect(model.months[2]!.isPast).toBe(true); // 2026-11
    const dec = model.months.find((m) => m.ym === '2026-12')!;
    expect(dec.isPast).toBe(false);
    expect(dec.isCurrent).toBe(true);
    const jan = model.months.find((m) => m.ym === '2027-01')!;
    expect(jan.isPast).toBe(false);
    expect(jan.isCurrent).toBe(false);

    // Days in current month: earlier days are past, today is neither past nor future
    expect(dec.daysCount).toBe(31);
    expect(dec.days[0]!.isPast).toBe(true);
    expect(dec.days[1]!.isPast).toBe(true);
    expect(dec.days[2]!.isToday).toBe(true);
    expect(dec.days[2]!.isPast).toBe(false);
    expect(dec.days[3]!.isPast).toBe(false);
    // 2026-12-05 is Saturday
    expect(dec.days[4]!.isWeekend).toBe(true);
    // 2026-12-02 is Wednesday
    expect(dec.days[1]!.isWeekend).toBe(false);

    // No date in the season, no row (226)
    expect(model.companies).toEqual([]);
    expect(dec.rows).toEqual([]);
  });

  test('places confirmed, option and travel rows per company and counts confirmed vs options', () => {
    const model = buildSeasonRows({
      year: 2026,
      todayIso: '2026-12-01',
      viewerTz: 'Europe/Madrid',
      workspaces: [WS_A, WS_B],
      performances: [
        perf({ id: 'p1', performed_at: '2026-12-11', status: 'confirmed', workspace_id: 'ws-a', city: 'Chalon' }),
        perf({ id: 'p2', performed_at: '2026-12-11', status: 'hold', workspace_id: 'ws-a', city: 'Chalon 2' }),
        perf({ id: 'p3', performed_at: '2026-12-15', status: 'hold', workspace_id: 'ws-b', city: 'Lyon' }),
        perf({ id: 'p4', performed_at: '2026-12-20', status: 'cancelled', workspace_id: 'ws-a', city: 'Cancelled' }),
      ],
      dates: [
        dateRow({ id: 'd1', starts_at: '2026-12-10T00:00:00Z', workspace_id: 'ws-a' }),
      ],
    });

    expect(model.confirmed).toBe(1);
    expect(model.options).toBe(2);

    const dec = model.months.find((m) => m.ym === '2026-12')!;
    expect(dec.confirmed).toBe(1);
    expect(dec.options).toBe(2);

    const rowA = dec.rows.find((r) => r.company.id === 'ws-a')!;
    const rowB = dec.rows.find((r) => r.company.id === 'ws-b')!;
    // Confirmed takes precedence over option on same day
    expect(rowA.cells.get(11)?.kind).toBe('confirmed');
    expect(rowA.cells.get(11)?.confirmed).toBe(1);
    expect(rowA.cells.get(11)?.options).toBe(1);
    // Travel day
    expect(rowA.cells.get(10)?.kind).toBe('other');
    // Cancelled is ignored
    expect(rowA.cells.get(20)).toBeUndefined();
    // Company B option
    expect(rowB.cells.get(15)?.kind).toBe('option');
  });

  test('in calm mode hides option marks while keeping option counts for the header', () => {
    const model = buildSeasonRows({
      year: 2026,
      todayIso: '2026-12-01',
      viewerTz: 'Europe/Madrid',
      calm: true,
      workspaces: [WS_A],
      performances: [
        perf({ id: 'p1', performed_at: '2026-12-15', status: 'hold', workspace_id: 'ws-a' }),
      ],
      dates: [],
    });

    expect(model.options).toBe(1);
    const dec = model.months.find((m) => m.ym === '2026-12')!;
    expect(dec.rows[0]!.cells.get(15)).toBeUndefined();
  });

  test('respects custom startMonth (January = calendar year)', () => {
    const model = buildSeasonRows({
      year: 2026,
      startMonth: 1,
      todayIso: '2026-06-01',
      viewerTz: 'UTC',
      workspaces: [WS_A],
      performances: [],
      dates: [],
    });

    expect(model.label).toBe('2026');
    expect(model.months[0]!.ym).toBe('2026-01');
    expect(model.months[11]!.ym).toBe('2026-12');
  });

  test('marks optional tour trays per company with rounded ends and cross-month continuity', () => {
    const tourDaysByCompany: SeasonDaysByCompany = new Map([
      [
        'ws-a',
        new Set([
          // Single-month tour in December: 4..8
          '2026-12-04',
          '2026-12-05',
          '2026-12-06',
          '2026-12-07',
          '2026-12-08',
          // Cross-month tour from Nov 29 into Dec 2 (30-day month boundary)
          '2026-11-29',
          '2026-11-30',
          '2026-12-01',
          '2026-12-02',
          // Cross-year tour Dec 31 -> Jan 2
          '2026-12-31',
          '2027-01-01',
          '2027-01-02',
          // Feb 28 -> Mar 1 non-leap boundary
          '2027-02-28',
          '2027-03-01',
        ]),
      ],
      ['unknown-ws', new Set(['2026-12-10'])],
    ]);

    const model = buildSeasonRows({
      year: 2026,
      todayIso: '2026-12-03',
      viewerTz: 'Europe/Madrid',
      workspaces: [WS_A, WS_B],
      performances: [
        perf({ id: 'p1', performed_at: '2026-12-05', status: 'confirmed', workspace_id: 'ws-a' }),
        perf({ id: 'p2', performed_at: '2026-12-20', status: 'confirmed', workspace_id: 'ws-b' }),
      ],
      dates: [],
      tourDaysByCompany,
    });

    const novA = model.months.find((m) => m.ym === '2026-11')!.rows[0]!;
    const decA = model.months.find((m) => m.ym === '2026-12')!.rows[0]!;
    const decB = model.months.find((m) => m.ym === '2026-12')!.rows[1]!;
    const janA = model.months.find((m) => m.ym === '2027-01')!.rows[0]!;
    const febA = model.months.find((m) => m.ym === '2027-02')!.rows[0]!;
    const marA = model.months.find((m) => m.ym === '2027-03')!.rows[0]!;

    // Single-month tour: rounded on 4 and 8, flat in between
    expect(decA.tour.get(4)).toEqual({ start: true, end: false });
    expect(decA.tour.get(6)).toEqual({ start: false, end: false });
    expect(decA.tour.get(8)).toEqual({ start: false, end: true });
    expect(decA.tour.get(9)).toBeUndefined();

    // Cross-month Nov 29..Dec 2: Nov 30 stays open on right, Dec 1 stays open on left
    expect(novA.tour.get(29)).toEqual({ start: true, end: false });
    expect(novA.tour.get(30)).toEqual({ start: false, end: false });
    expect(decA.tour.get(1)).toEqual({ start: false, end: false });
    expect(decA.tour.get(2)).toEqual({ start: false, end: true });

    // Cross-year Dec 31 -> Jan 2
    expect(decA.tour.get(31)).toEqual({ start: true, end: false });
    expect(janA.tour.get(1)).toEqual({ start: false, end: false });
    expect(janA.tour.get(2)).toEqual({ start: false, end: true });

    // Feb 28 -> Mar 1
    expect(febA.tour.get(28)).toEqual({ start: true, end: false });
    expect(marA.tour.get(1)).toEqual({ start: false, end: true });

    // Company B unaffected
    expect(decB.tour.size).toBe(0);
  });

  test('marks optional company-closed and clash days per company, even in calm mode', () => {
    const closedDaysByCompany: SeasonDaysByCompany = new Map([
      ['ws-a', new Set(['2026-12-24', '2026-12-25', '2027-08-01', '2025-01-01'])],
    ]);
    const clashDaysByCompany: SeasonDaysByCompany = new Map([
      ['ws-a', new Set(['2026-12-19'])],
      ['ws-b', new Set(['2026-12-20'])],
    ]);

    const model = buildSeasonRows({
      year: 2026,
      todayIso: '2026-12-03',
      viewerTz: 'Europe/Madrid',
      calm: true,
      workspaces: [WS_A, WS_B],
      performances: [
        perf({ id: 'p1', performed_at: '2026-12-19', status: 'confirmed', workspace_id: 'ws-a', city: 'Zaragoza' }),
        perf({ id: 'p2', performed_at: '2026-12-20', status: 'confirmed', workspace_id: 'ws-b' }),
      ],
      dates: [],
      closedDaysByCompany,
      clashDaysByCompany,
    });

    const dec = model.months.find((m) => m.ym === '2026-12')!;
    const aug = model.months.find((m) => m.ym === '2027-08')!;
    const decA = dec.rows[0]!;
    const decB = dec.rows[1]!;

    expect([...decA.closed]).toEqual([24, 25]);
    expect([...aug.rows[0]!.closed]).toEqual([1]);
    expect(decB.closed.size).toBe(0);

    expect([...decA.clashes]).toEqual([19]);
    expect([...decB.clashes]).toEqual([20]);
  });

  describe('a company with no date in the season draws no row (226)', () => {
    const base = { year: 2026, todayIso: '2026-12-03', viewerTz: 'Europe/Madrid', workspaces: [WS_A, WS_B], dates: [] as DateEvent[] };
    const dec = (m: ReturnType<typeof buildSeasonRows>) => m.months.find((x) => x.ym === '2026-12')!;

    test('two spaces and one empty: one company, one row a month', () => {
      const model = buildSeasonRows({ ...base, performances: [perf({ id: 'p1', performed_at: '2026-12-19', status: 'confirmed', workspace_id: 'ws-a' })] });
      expect(model.companies.map((c) => c.id)).toEqual(['ws-a']);
      expect(model.months.every((m) => m.rows.length === 1 && m.rows[0]!.company.id === 'ws-a')).toBe(true);
    });

    test('every space empty: no company (the view says its usual empty)', () => {
      const model = buildSeasonRows({ ...base, performances: [] });
      expect(model.companies).toEqual([]);
      expect(model.months).toHaveLength(12);
      expect(model.months.every((m) => m.rows.length === 0)).toBe(true);
    });

    test('tour, closed or clash days without a date are not a date: no row', () => {
      const only = (iso: string): SeasonDaysByCompany => new Map([['ws-b', new Set([iso])]]);
      const model = buildSeasonRows({
        ...base,
        performances: [perf({ id: 'p1', performed_at: '2026-12-19', status: 'confirmed', workspace_id: 'ws-a' })],
        tourDaysByCompany: only('2026-12-10'),
        closedDaysByCompany: only('2026-12-24'),
        clashDaysByCompany: only('2026-12-19'),
      });
      expect(model.companies.map((c) => c.id)).toEqual(['ws-a']);
      expect(dec(model).rows.map((r) => r.company.id)).toEqual(['ws-a']);
    });

    test('a date outside the season, or released, is none; calm keeps the row of a company with only options', () => {
      const model = buildSeasonRows({
        ...base,
        performances: [
          perf({ id: 'p1', performed_at: '2026-12-19', status: 'confirmed', workspace_id: 'ws-a' }),
          perf({ id: 'p2', performed_at: '2027-09-02', status: 'confirmed', workspace_id: 'ws-b' }),
          perf({ id: 'p3', performed_at: '2026-12-20', status: 'cancelled', workspace_id: 'ws-b' }),
        ],
      });
      expect(model.companies.map((c) => c.id)).toEqual(['ws-a']);
      const calm = buildSeasonRows({
        ...base,
        calm: true,
        performances: [
          perf({ id: 'p1', performed_at: '2026-12-19', status: 'confirmed', workspace_id: 'ws-a' }),
          perf({ id: 'p2', performed_at: '2026-12-20', status: 'hold', workspace_id: 'ws-b' }),
        ],
      });
      expect(calm.companies.map((c) => c.id)).toEqual(['ws-a', 'ws-b']);
      expect(dec(calm).rows[1]!.cells.size).toBe(0);
    });
  });

  describe('seasonTourDays: the tray from the tour rule (planTours)', () => {
    const tourLines = [{ id: 'l-gira', name: 'Gira de invierno', projectId: 'p-1' }];

    test('a tour line with shows in two cities fills its company first to last, a loose show none', () => {
      const out = seasonTourDays({
        viewerTz: 'Europe/Madrid',
        tourLines,
        performances: [
          perf({ id: 't1', performed_at: '2026-12-04', status: 'confirmed', workspace_id: 'ws-a', city: 'Zaragoza', line_id: 'l-gira' }),
          perf({ id: 't2', performed_at: '2026-12-06', status: 'hold', workspace_id: 'ws-a', city: 'Huesca', line_id: 'l-gira' }),
          perf({
            id: 'solo',
            performed_at: '2026-12-20',
            status: 'confirmed',
            workspace_id: 'ws-b',
            city: 'Sevilla',
            project: { id: 'p-2', slug: 'otro', name: 'Otro', workspace_id: 'ws-b' },
          }),
        ],
        dates: [dateRow({ id: 'v1', starts_at: '2026-12-05T00:00:00Z', workspace_id: 'ws-a', destination_city: 'Huesca', line_id: 'l-gira' })],
      });
      expect([...(out.get('ws-a') ?? [])]).toEqual(['2026-12-04', '2026-12-05', '2026-12-06']);
      expect(out.has('ws-b')).toBe(false);
    });

    test('a cancelled show makes no tour', () => {
      const out = seasonTourDays({
        viewerTz: 'Europe/Madrid',
        tourLines,
        performances: [
          perf({ id: 't1', performed_at: '2026-12-04', status: 'confirmed', workspace_id: 'ws-a', city: 'Zaragoza', line_id: 'l-gira' }),
          perf({ id: 't2', performed_at: '2026-12-05', status: 'cancelled', workspace_id: 'ws-a', city: 'Huesca', line_id: 'l-gira' }),
        ],
        dates: [],
      });
      expect(out.size).toBe(0);
    });
  });

  test('seasonClosedDays: only firm company blocks, every day of them, by company', () => {
    const out = seasonClosedDays([
      { workspace_id: 'ws-a', person_id: null, starts_on: '2026-12-30', ends_on: '2027-01-01', certainty: 'unavailable' },
      { workspace_id: 'ws-a', person_id: null, starts_on: '2027-02-10', ends_on: '2027-02-10', certainty: 'tentative' },
      { workspace_id: 'ws-b', person_id: 'pau', starts_on: '2026-12-19', ends_on: '2026-12-19', certainty: 'unavailable' },
    ]);
    expect([...(out.get('ws-a') ?? [])]).toEqual(['2026-12-30', '2026-12-31', '2027-01-01']);
    expect(out.has('ws-b')).toBe(false);
  });

  describe('seasonClashDays: the firm clash of the Month, over the year (ADR-332 § 7)', () => {
    const block = (o: { id: string; workspace_id: string; person_id: string | null; day: string; certainty?: string }) => ({
      id: o.id,
      workspace_id: o.workspace_id,
      person_id: o.person_id,
      starts_on: o.day,
      ends_on: o.day,
      certainty: (o.certainty ?? 'unavailable') as 'unavailable',
    });
    const balma = perf({ id: 'balma', performed_at: '2026-12-19', status: 'confirmed', workspace_id: 'ws-a', person_ids: ['pau', 'ana'] });

    test('a person out on a confirmed show of theirs marks that company and that day', () => {
      const out = seasonClashDays({
        performances: [balma],
        dates: [],
        blocks: [block({ id: 'b1', workspace_id: 'ws-a', person_id: 'pau', day: '2026-12-19' })],
        viewerTz: 'Europe/Madrid',
      });
      expect([...(out.get('ws-a') ?? [])]).toEqual(['2026-12-19']);
    });

    test('a maybe, an option or someone not on the show is not said', () => {
      const out = seasonClashDays({
        performances: [
          balma,
          perf({ id: 'opt', performed_at: '2026-12-20', status: 'hold_1', workspace_id: 'ws-a', person_ids: ['pau'] }),
        ],
        dates: [],
        blocks: [
          block({ id: 'b1', workspace_id: 'ws-a', person_id: 'pau', day: '2026-12-19', certainty: 'tentative' }),
          block({ id: 'b2', workspace_id: 'ws-a', person_id: 'pau', day: '2026-12-20' }),
          block({ id: 'b3', workspace_id: 'ws-a', person_id: 'joan', day: '2026-12-19' }),
        ],
        viewerTz: 'Europe/Madrid',
      });
      expect(out.size).toBe(0);
    });

    test('someone in two places marks both companies; rosters nobody entered do not', () => {
      const out = seasonClashDays({
        performances: [
          balma,
          perf({ id: 'sur', performed_at: '2026-12-19', status: 'confirmed', workspace_id: 'ws-b', person_ids: ['pau'], project: { id: 'p-2', name: 'Sur', workspace_id: 'ws-b' } as PerformanceEvent['project'] }),
          perf({ id: 'x1', performed_at: '2027-01-09', status: 'confirmed', workspace_id: 'ws-a' }),
          perf({ id: 'x2', performed_at: '2027-01-09', status: 'confirmed', workspace_id: 'ws-b', project: { id: 'p-2', name: 'Sur', workspace_id: 'ws-b' } as PerformanceEvent['project'] }),
        ],
        dates: [],
        blocks: [],
        viewerTz: 'Europe/Madrid',
      });
      expect([...(out.get('ws-a') ?? [])]).toEqual(['2026-12-19']);
      expect([...(out.get('ws-b') ?? [])]).toEqual(['2026-12-19']);
    });

    test('a company closed marks only its own show; a date of several days clashes on each of them', () => {
      const out = seasonClashDays({
        performances: [
          balma,
          perf({ id: 'sur', performed_at: '2027-02-11', status: 'confirmed', workspace_id: 'ws-b', person_ids: ['joan'], project: { id: 'p-2', name: 'Sur', workspace_id: 'ws-b' } as PerformanceEvent['project'] }),
        ],
        dates: [
          dateRow({
            id: 'res',
            kind: 'rehearsal',
            starts_at: '2027-02-10T00:00:00Z',
            ends_at: '2027-02-12T00:00:00Z',
            workspace_id: 'ws-a',
            commitments: [{ person_id: 'joan', state: 'going' }] as DateEvent['commitments'],
          }),
        ],
        blocks: [block({ id: 'c1', workspace_id: 'ws-a', person_id: null, day: '2026-12-19' })],
        viewerTz: 'Europe/Madrid',
      });
      expect([...(out.get('ws-a') ?? [])]).toEqual(['2026-12-19']);
      expect([...(out.get('ws-b') ?? [])]).toEqual(['2027-02-11']);
    });
  });
});
