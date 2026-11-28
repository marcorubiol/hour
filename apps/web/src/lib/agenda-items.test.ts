import { describe, expect, it } from 'vitest';
import { agendaItems, byClock, quietTail } from './agenda-items';
import { addDaysIso } from './planner';

function span(from: string, n: number): string[] {
  return Array.from({ length: n }, (_, i) => addDaysIso(from, i));
}

describe('agendaItems (ADR-211 § 1)', () => {
  const days = span('2026-11-16', 30); // lunes 16 nov → 15 dic

  it('only days with something; a day with only a trip has its row (ADR-257)', () => {
    const items = agendaItems({ days, kept: (d) => ['2026-11-17', '2026-11-18'].includes(d), gaps: [] });
    expect(items.map((i) => i.key)).toEqual(['d:2026-11-17', 'd:2026-11-18']);
  });

  it('a trip is placed at its hour among the day: the 23h return after the 20h show, the all-day last', () => {
    const rows = [
      { id: 'return', sort: '23:00' },
      { id: 'allday', sort: '' },
      { id: 'show', sort: '20:00' },
      { id: 'out', sort: '09:20' },
    ];
    expect([...rows].sort(byClock).map((r) => r.id)).toEqual(['out', 'show', 'return', 'allday']);
  });

  it('the week is a rule above the first row of a new week, never on the first row', () => {
    const items = agendaItems({ days, kept: (d) => ['2026-11-20', '2026-11-22', '2026-11-25'].includes(d), gaps: [] });
    expect(items.map((i) => (i.t === 'day' ? i.weekTurn : null))).toEqual([false, false, true]);
  });

  it('the month turn is its name, and no week rule under it', () => {
    const items = agendaItems({ days, kept: (d) => ['2026-11-27', '2026-12-02'].includes(d), gaps: [] });
    expect(items.map((i) => i.key)).toEqual(['d:2026-11-27', 'm:2026-12', 'd:2026-12-02']);
    expect(items[2]).toMatchObject({ weekTurn: false });
  });

  it('a free run is one line at its first night', () => {
    const items = agendaItems({
      days,
      kept: (d) => ['2026-11-18', '2026-11-23'].includes(d),
      gaps: [{ from: '2026-11-19', nights: 4 }],
    });
    expect(items.map((i) => i.key)).toEqual(['d:2026-11-18', 'f:2026-11-19', 'd:2026-11-23']);
  });
});

describe('quietTail', () => {
  it('the last month after today with nothing stops the growth; today\'s month never does', () => {
    const days = span('2026-11-16', 46);
    expect(quietTail(days, '2026-11-16', (d) => d === '2026-11-20')).toBe(true);
    expect(quietTail(days, '2026-11-16', (d) => d === '2026-12-20')).toBe(false);
    expect(quietTail(span('2026-11-16', 10), '2026-11-16', () => false)).toBe(false);
  });
});
