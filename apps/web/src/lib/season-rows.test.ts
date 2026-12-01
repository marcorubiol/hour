import { describe, expect, test } from 'vitest';
import { buildSeasonRows } from './season-rows';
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

describe('buildSeasonRows (162)', () => {
  test('builds 12 months starting in September by default, marking weekends and today', () => {
    const model = buildSeasonRows({
      year: 2026,
      todayIso: '2026-12-01',
      viewerTz: 'Europe/Madrid',
      workspaces: [WS_A, WS_B],
      performances: [],
      dates: [],
    });

    expect(model.label).toBe('26-27');
    expect(model.start).toBe('2026-09-01');
    expect(model.end).toBe('2027-08-31');
    expect(model.months.length).toBe(12);
    expect(model.months[0]!.ym).toBe('2026-09');
    expect(model.months[11]!.ym).toBe('2027-08');

    const dec = model.months.find((m) => m.ym === '2026-12')!;
    expect(dec.daysCount).toBe(31);
    expect(dec.days[0]!.isToday).toBe(true);
    expect(dec.days[0]!.showOnPhone).toBe(true);
    // 2026-12-05 is Saturday
    expect(dec.days[4]!.isWeekend).toBe(true);
    expect(dec.days[4]!.showOnPhone).toBe(true);
    // 2026-12-02 is Wednesday
    expect(dec.days[1]!.isWeekend).toBe(false);
    expect(dec.days[1]!.showOnPhone).toBe(false);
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
});
