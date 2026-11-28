import { describe, expect, it } from 'vitest';
import { expenseAnchors } from './expense';
import { boloInScope, type MoneyBolo } from './money';
import type { NavLine } from './nav';

const bolo = (id: string, over: Partial<MoneyBolo> = {}): MoneyBolo =>
  ({
    id,
    project_id: 'p1',
    line_id: null,
    venue_name: null,
    city: null,
    fee_currency: 'EUR',
    project: { id: 'p1', slug: 'p', name: 'MaMeMi', accent: null, workspace_id: 'w1' },
    ...over,
  }) as MoneyBolo;

type Scope = Parameters<typeof boloInScope>[0];
const empty: Scope = { isEmpty: true, workspaceIds: [], projects: [], lineIds: [] };
const scope = (s: Partial<Scope>): Scope => ({ ...empty, isEmpty: false, ...s });

describe('boloInScope (Cuentas and the shell\'s expense, 163)', () => {
  it('everything when nothing is pinned', () => {
    expect(boloInScope(empty, bolo('b'))).toBe(true);
  });
  it('its space, its project or its line pinned', () => {
    expect(boloInScope(scope({ workspaceIds: ['w1'] }), bolo('b'))).toBe(true);
    expect(boloInScope(scope({ projects: [{ id: 'p1' }] as never }), bolo('b'))).toBe(true);
    expect(boloInScope(scope({ lineIds: ['l1'] }), bolo('b', { line_id: 'l1' }))).toBe(true);
  });
  it('a pinned line narrows to its own bolos, not its project\'s', () => {
    expect(boloInScope(scope({ lineIds: ['l1'] }), bolo('b'))).toBe(false);
  });
});

describe('expenseAnchors', () => {
  const line = { id: 'l1', name: 'Gira', projectName: 'MaMeMi', workspaceId: 'w1' } as NavLine;
  const at = (day: string, last = day) => ({ first_performed_at: day, last_performed_at: last });
  it('the bolos first with their place and date, nearest to today on top, then their lines once', () => {
    const out = expenseAnchors(
      [
        bolo('far', { line_id: 'l1', venue_name: 'Azkuna', city: 'Bilbao', ...at('2027-01-16') }),
        bolo('today', { line_id: 'l1', venue_name: 'Arniches', city: 'Zaragoza', ...at('2026-11-27', '2026-11-29') }),
        bolo('past', { ...at('2026-11-20') }),
        bolo('nodate'),
      ],
      new Map([['l1', line]]),
      'es',
      { today: '2026-11-28' },
    );
    expect(out.map((a) => a.value)).toEqual(['bolo:today', 'bolo:past', 'bolo:far', 'bolo:nodate', 'line:l1']);
    expect(out[0].label).toContain('Arniches, Zaragoza');
    expect(out[0].label).toContain('27');
    expect(out[2].label).toContain('16');
    expect(out[3].label).toContain('MaMeMi');
    expect(out.every((a) => a.workspaceId === 'w1')).toBe(true);
  });
  it('offers a line with no bolo yet', () => {
    const creation = { id: 'l2', name: 'Creación', projectName: 'Fil de Pluja', workspaceId: 'w1' } as NavLine;
    expect(expenseAnchors([], new Map(), 'es', { lines: [creation] }).map((a) => a.value)).toEqual(['line:l2']);
  });
  it('nothing without bolos or lines', () => {
    expect(expenseAnchors([], new Map(), 'es')).toEqual([]);
  });
});
