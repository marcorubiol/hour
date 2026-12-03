import { fireEvent, render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import SeasonRows from './SeasonRows.svelte';
import { buildSeasonRows, type SeasonDaysByCompany } from '$lib/season-rows';
import type { DateEvent, PerformanceEvent } from '$lib/month-events';

const WS_A = { id: 'ws-a', slug: 'cia-demo', name: 'Cia Demo', accent: null, mark_url: null };
const WS_B = { id: 'ws-b', slug: 'marco', name: 'Marco Rubiol', accent: null, mark_url: null };

function perf(
  overrides: Partial<PerformanceEvent> & {
    id: string;
    performed_at: string;
    status: string;
    workspace_id: string;
  },
): PerformanceEvent {
  return {
    slug: overrides.id,
    venue_name: null,
    city: 'Zaragoza',
    project: { id: 'p-1', name: 'Vol Ras', workspace_id: overrides.workspace_id },
    ...overrides,
  } as PerformanceEvent;
}

function dateRow(
  overrides: Partial<DateEvent> & { id: string; starts_at: string; workspace_id: string },
): DateEvent {
  return {
    kind: 'travel_day',
    status: 'confirmed',
    all_day: true,
    title: 'Viaje',
    ends_at: null,
    project: { id: 'p-1', name: 'Vol Ras', workspace_id: overrides.workspace_id },
    ...overrides,
  } as DateEvent;
}

describe('SeasonRows (221, ADR-332 § 7)', () => {
  it('renders twelve strips with a single day-number header, focus today, dimmed past and optional layers', async () => {
    const tourDaysByCompany: SeasonDaysByCompany = new Map([
      [
        'ws-a',
        new Set([
          '2026-11-29',
          '2026-11-30',
          '2026-12-01',
          '2026-12-04',
          '2026-12-05',
          '2026-12-06',
          '2026-12-18',
          '2026-12-19',
        ]),
      ],
    ]);
    const closedDaysByCompany: SeasonDaysByCompany = new Map([
      ['ws-a', new Set(['2026-12-24', '2026-12-25'])],
    ]);
    const clashDaysByCompany: SeasonDaysByCompany = new Map([
      ['ws-a', new Set(['2026-12-19', '2026-12-28'])],
    ]);

    const model = buildSeasonRows({
      year: 2026,
      todayIso: '2026-12-03',
      viewerTz: 'Europe/Madrid',
      workspaces: [WS_A],
      performances: [
        perf({ id: 'p1', performed_at: '2026-12-05', status: 'confirmed', workspace_id: 'ws-a', city: 'Zaragoza' }),
        perf({ id: 'p2', performed_at: '2026-12-18', status: 'hold', workspace_id: 'ws-a', city: 'Manresa' }),
        perf({ id: 'p3', performed_at: '2026-12-19', status: 'confirmed', workspace_id: 'ws-a', city: 'Valencia' }),
      ],
      dates: [dateRow({ id: 'd1', starts_at: '2026-12-03T00:00:00Z', workspace_id: 'ws-a' })],
      tourDaysByCompany,
      closedDaysByCompany,
      clashDaysByCompany,
    });

    const onMonth = vi.fn();
    const onDay = vi.fn();
    const { container } = render(SeasonRows, {
      props: { model, locale: 'es', onMonth, onDay },
    });

    // Single day-number header row for the whole year (31 numbers, 7 visible on phone: 1,5,10,15,20,25,30)
    expect(container.querySelectorAll('.season__days')).toHaveLength(1);
    expect(container.querySelectorAll('.season__dnum')).toHaveLength(31);
    expect(container.querySelectorAll('.season__dnum--phone')).toHaveLength(7);

    // Twelve months, single-company mode does not repeat IdentityMark
    const months = container.querySelectorAll('[data-season-month]');
    expect(months).toHaveLength(12);
    expect(container.querySelectorAll('.season__co')).toHaveLength(0);

    // Past months (sep, oct, nov) and current month (dic)
    expect(container.querySelectorAll('.season__month--past')).toHaveLength(3);
    const dec = container.querySelector('[data-season-month="2026-12"]')!;
    expect(dec.classList.contains('season__month--current')).toBe(true);
    expect(dec.querySelector('.season__counts')?.textContent).toBe('2 confirmadas · 1 opción');

    const decCells = dec.querySelectorAll<HTMLButtonElement>('button.season__cell');
    expect(decCells).toHaveLength(31);

    // Earlier days of current month are past; today (Dec 3) is focus cell with other mark
    expect(decCells[0]!.classList.contains('season__cell--past')).toBe(true);
    expect(decCells[1]!.classList.contains('season__cell--past')).toBe(true);
    expect(decCells[2]!.classList.contains('season__cell--today')).toBe(true);
    expect(decCells[2]!.classList.contains('season__cell--past')).toBe(false);
    expect(decCells[2]!.classList.contains('season__cell--other')).toBe(true);

    // Cross-month tour Nov 29..Dec 1: Nov 30 has no right cap, Dec 1 has no left cap
    const novCells = container
      .querySelector('[data-season-month="2026-11"]')!
      .querySelectorAll<HTMLButtonElement>('button.season__cell');
    expect(novCells[28]!.classList.contains('season__cell--tour-start')).toBe(true);
    expect(novCells[29]!.classList.contains('season__cell--tour')).toBe(true);
    expect(novCells[29]!.classList.contains('season__cell--tour-end')).toBe(false);
    expect(decCells[0]!.classList.contains('season__cell--tour')).toBe(true);
    expect(decCells[0]!.classList.contains('season__cell--tour-start')).toBe(false);
    expect(decCells[0]!.classList.contains('season__cell--tour-end')).toBe(true);

    // Dec 4..6 tour tray + confirmed mark on Dec 5
    expect(decCells[3]!.classList.contains('season__cell--tour-start')).toBe(true);
    expect(decCells[4]!.classList.contains('season__cell--confirmed')).toBe(true);
    expect(decCells[5]!.classList.contains('season__cell--tour-end')).toBe(true);

    // Option mark on Dec 18, clash + confirmed on Dec 19, clash on empty Dec 28 still renders a mark
    expect(decCells[17]!.classList.contains('season__cell--option')).toBe(true);
    expect(decCells[18]!.classList.contains('season__cell--clash')).toBe(true);
    expect(decCells[18]!.classList.contains('season__cell--confirmed')).toBe(true);
    expect(decCells[18]!.getAttribute('aria-label')).toContain('choque');
    expect(decCells[27]!.classList.contains('season__cell--clash')).toBe(true);
    expect(decCells[27]!.querySelector('.season__mark')).not.toBeNull();

    // Closed hatch on Dec 24 & 25
    expect(decCells[23]!.classList.contains('season__cell--closed')).toBe(true);
    expect(decCells[23]!.getAttribute('aria-label')).toContain('compañía cerrada');
    expect(decCells[24]!.classList.contains('season__cell--closed')).toBe(true);

    // Tapping month opens Month; tapping day opens that day
    await fireEvent.click(dec.querySelector<HTMLButtonElement>('.season__mbtn')!);
    expect(onMonth).toHaveBeenCalledWith({ year: 2026, month: 12 });

    await fireEvent.click(decCells[18]!);
    expect(onDay).toHaveBeenCalledWith('2026-12-19');
  });

  it('keeps one row per company with IdentityMark when several companies are shown', () => {
    const model = buildSeasonRows({
      year: 2026,
      todayIso: '2026-12-03',
      viewerTz: 'Europe/Madrid',
      workspaces: [WS_A, WS_B],
      performances: [
        perf({ id: 'p1', performed_at: '2026-12-05', status: 'confirmed', workspace_id: 'ws-a' }),
        perf({ id: 'p2', performed_at: '2027-03-05', status: 'confirmed', workspace_id: 'ws-b' }),
      ],
      dates: [],
    });

    const { container } = render(SeasonRows, {
      props: { model, locale: 'es', onMonth: vi.fn(), onDay: vi.fn() },
    });

    expect(container.querySelector('.season')?.classList.contains('season--multi')).toBe(true);
    expect(container.querySelectorAll('.season__days')).toHaveLength(1);
    expect(container.querySelectorAll('.season__row')).toHaveLength(24);
    expect(container.querySelectorAll('.season__co')).toHaveLength(24);
    expect(container.querySelectorAll('.mark__stage')).toHaveLength(24);
  });

  it('draws each company its own layers, today over a tour or a closed day, and pads February', () => {
    const model = buildSeasonRows({
      year: 2026,
      todayIso: '2026-12-03',
      viewerTz: 'Europe/Madrid',
      workspaces: [WS_A, WS_B],
      performances: [
        perf({ id: 'p1', performed_at: '2026-12-03', status: 'confirmed', workspace_id: 'ws-a' }),
        perf({ id: 'p2', performed_at: '2026-12-19', status: 'confirmed', workspace_id: 'ws-b', city: 'Lleida' }),
      ],
      dates: [],
      tourDaysByCompany: new Map([['ws-a', new Set(['2026-12-02', '2026-12-03', '2026-12-04'])]]),
      closedDaysByCompany: new Map([['ws-b', new Set(['2026-12-03', '2027-02-28'])]]),
      clashDaysByCompany: new Map([['ws-b', new Set(['2026-12-19'])]]),
    });
    const { container } = render(SeasonRows, {
      props: { model, locale: 'es', onMonth: vi.fn(), onDay: vi.fn() },
    });

    const rowsOf = (ym: string) =>
      [...container.querySelector(`[data-season-month="${ym}"]`)!.querySelectorAll('.season__row')].map((r) => ({
        cells: [...r.querySelectorAll<HTMLButtonElement>('button.season__cell')],
        pads: r.querySelectorAll('.season__cell--pad').length,
      }));
    const [a, b] = rowsOf('2026-12');

    // Today is the filled piece in both rows, and still says what lies under it.
    const todayA = a!.cells[2]!;
    expect(todayA.classList.contains('season__cell--today')).toBe(true);
    expect(todayA.classList.contains('season__cell--tour')).toBe(true);
    expect(todayA.classList.contains('season__cell--confirmed')).toBe(true);
    expect(todayA.getAttribute('aria-label')).toMatch(/gira/i);
    const todayB = b!.cells[2]!;
    expect(todayB.classList.contains('season__cell--today')).toBe(true);
    expect(todayB.classList.contains('season__cell--closed')).toBe(true);
    expect(todayB.getAttribute('aria-label')).toContain('compañía cerrada');

    // One company's layer never leaks into the other's row.
    expect(b!.cells[2]!.classList.contains('season__cell--tour')).toBe(false);
    expect(a!.cells[2]!.classList.contains('season__cell--closed')).toBe(false);
    expect(b!.cells[18]!.classList.contains('season__cell--clash')).toBe(true);
    expect(a!.cells[18]!.classList.contains('season__cell--clash')).toBe(false);

    // February: 28 days and three pads per row, the closure on its last day.
    for (const row of rowsOf('2027-02')) {
      expect(row.cells).toHaveLength(28);
      expect(row.pads).toBe(3);
    }
    expect(rowsOf('2027-02')[1]!.cells[27]!.classList.contains('season__cell--closed')).toBe(true);
  });

  it('shows the empty message when there are no companies', () => {
    const model = buildSeasonRows({
      year: 2026,
      todayIso: '2026-12-03',
      viewerTz: 'Europe/Madrid',
      workspaces: [],
      performances: [],
      dates: [],
    });

    const { container } = render(SeasonRows, {
      props: { model, locale: 'es', onMonth: vi.fn(), onDay: vi.fn() },
    });

    expect(container.querySelector('.season__empty')).not.toBeNull();
    expect(container.querySelectorAll('[data-season-month]')).toHaveLength(0);
  });
});
