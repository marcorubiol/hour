import { describe, expect, it } from 'vitest';
import type { NavLine, NavProject, NavWorkspace } from './nav';
import { companySpaces, defaultCreateSpace, pickPins, pickedRow, pickerRows, pickerTrigger } from './scope-picker';

const ws = (id: string, name: string, kind: 'personal' | 'team' = 'personal', my_role: NavWorkspace['my_role'] = 'owner'): NavWorkspace => ({
  id,
  slug: id,
  name,
  kind,
  my_role,
});
const proj = (id: string, name: string, workspaceId: string): NavProject => ({
  id,
  slug: id,
  name,
  status: 'active',
  workspaceId,
  workspaceSlug: workspaceId,
  workspaceName: '',
  accent: `var(--accent-${id})`,
});
const line = (id: string, name: string, projectId: string, workspaceId: string, kind = 'tour'): NavLine => ({
  id,
  slug: id,
  name,
  kind,
  projectId,
  projectSlug: projectId,
  projectName: '',
  workspaceId,
  workspaceSlug: workspaceId,
  accent: 'var(--accent-x)',
});

const me = ws('me', 'Marco Rubiol');
const cia = ws('cia', 'Cia Demo');
const vr = proj('vr', 'Vol Ras', 'cia');
const fp = proj('fp', 'Fil de Pluja', 'cia');
const gira = line('gira', "Gira d'hivern 2026", 'vr', 'cia');
const season = line('t27', 'Temporada 2027', 'vr', 'cia', 'season');

describe('companySpaces', () => {
  it('a space with shows is a company even when the signup wrote it personal', () => {
    expect(companySpaces([me, cia], [vr]).map((w) => w.id)).toEqual(['cia']);
  });
  it('a space you are a member of is a company even with no show in sight (Neon B4)', () => {
    expect(companySpaces([ws('own', 'Anouk'), ws('cia', 'Cia Demo', 'personal', 'member')], []).map((w) => w.id)).toEqual(['cia']);
  });
  it('a team space is a company without shows', () => {
    expect(companySpaces([ws('t', 'T', 'team')], []).map((w) => w.id)).toEqual(['t']);
  });
});

describe('pickerRows', () => {
  it('one company: Todo, its shows with their tours, then Personal', () => {
    const rows = pickerRows([me, cia], [vr, fp], [gira, season]);
    expect(rows.map((r) => [r.kind, r.label, r.level])).toEqual([
      ['all', '', 0],
      ['project', 'Vol Ras', 1],
      ['line', "Gira d'hivern 2026", 2],
      ['project', 'Fil de Pluja', 1],
      ['personal', '', 0],
    ]);
    expect(rows[1].pins).toEqual(['p:vr']);
    expect(rows[4].pins).toEqual(['s:me']);
  });
  it('several companies each get their own row, by name in lowercase', () => {
    const other = ws('o', 'Other Co', 'team');
    const rows = pickerRows([cia, other], [vr], []);
    expect(rows.filter((r) => r.kind === 'space').map((r) => r.label)).toEqual(['cia demo', 'other co']);
  });
  it('only your own space says Personal; another space without shows says its name', () => {
    const guest = ws('g', 'Repro', 'personal', 'owner');
    const rows = pickerRows([me, guest, cia], [vr], []);
    expect(rows.filter((r) => r.kind === 'personal').map((r) => r.label)).toEqual(['', 'repro']);
  });
});

describe('pickerTrigger', () => {
  const W = [me, cia];
  const P = [vr, fp];
  const L = [gira];
  it('nothing narrowed: the company and Todo', () => {
    expect(pickerTrigger([], W, P, L, '')).toEqual({ company: 'cia demo', what: '', all: true });
  });
  it('the company pinned reads as Todo too', () => {
    expect(pickerTrigger(['s:cia'], W, P, L, '')).toEqual({ company: 'cia demo', what: '', all: true });
  });
  it('a show: its company and its name', () => {
    expect(pickerTrigger(['p:vr'], W, P, L, '')).toEqual({ company: 'cia demo', what: 'Vol Ras', all: false });
  });
  it('a tour: its company and its name', () => {
    expect(pickerTrigger(['l:gira'], W, P, L, '')).toEqual({ company: 'cia demo', what: "Gira d'hivern 2026", all: false });
  });
  it('your personal space: no company', () => {
    expect(pickerTrigger(['s:me'], W, P, L, '')).toEqual({ company: null, what: '', all: false });
  });
  it('a combination from the palette: its label, and the company when all of it is one', () => {
    expect(pickerTrigger(['p:vr', 'p:fp'], W, P, L, 'Vol Ras +1')).toEqual({ company: 'cia demo', what: 'Vol Ras +1', all: false });
    expect(pickerTrigger(['pe:x'], W, P, L, 'Pau Serra')).toEqual({ company: 'cia demo', what: 'Pau Serra', all: false });
  });
  it('a combination has no row', () => {
    expect(pickedRow(pickerRows(W, P, L), ['p:vr', 'p:fp'], W, P)).toBeNull();
  });
});

describe('defaultCreateSpace', () => {
  it('the one space in view', () => {
    expect(defaultCreateSpace(['me'], [me, cia], [vr])).toBe('me');
  });
  it('else the company, not the empty personal space listed first', () => {
    expect(defaultCreateSpace(['me', 'cia'], [me, cia], [vr])).toBe('cia');
  });
  it('without a company, the first space', () => {
    expect(defaultCreateSpace([], [me], [])).toBe('me');
  });
});

describe('pickPins (review B1)', () => {
  const W = [me, cia];
  const P = [vr, fp];
  const rows = pickerRows(W, P, []);
  const all = rows.find((r) => r.kind === 'all')!;
  const vrRow = rows.find((r) => r.key === 'p:vr')!;
  it('«Todo» clears the company pin that reads as «Todo»', () => {
    const pins = ['s:cia'];
    expect(pickedRow(rows, pins, W, P)?.kind).toBe('all');
    expect(pickPins(all, pickedRow(rows, pins, W, P), pins)).toEqual([]);
  });
  it('«Todo» with nothing pinned changes nothing', () => {
    expect(pickPins(all, all, [])).toBeNull();
  });
  it('a show already chosen changes nothing; another one writes its pin', () => {
    expect(pickPins(vrRow, vrRow, ['p:vr'])).toBeNull();
    expect(pickPins(vrRow, all, [])).toEqual(['p:vr']);
  });
});
