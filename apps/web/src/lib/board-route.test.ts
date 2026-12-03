import { describe, expect, it } from 'vitest';
import { BOARD_ROOM, boardAxis, boardLines, foldLines, normalizeLaneAxis, showCount, type BoardRow } from './board-route';
import type { TeamItem } from './people';

const VR = { id: 'pr-vr', name: 'Vol Ras', initials: 'VR' };
const FP = { id: 'pr-fp', name: 'Fil de Pluja', initials: 'FP' };
const member = (person_id: string, full_name: string, project_ids: string[]): TeamItem => ({ person_id, full_name, project_ids, workspace_id: 'ws', slug: person_id });
const team = [
  member('anouk', 'Anouk Vidal', ['pr-vr', 'pr-fp']),
  member('pau', 'Pau Serra', ['pr-vr']),
  member('ona', 'Ona Puig', ['pr-fp']),
  member('marc', 'Marc Roig', ['pr-vr']),
  member('marc2', 'Marc Soler', ['pr-fp']),
  member('lluc', 'Lluc Bas', ['pr-other']),
];
const rows: BoardRow[] = [
  { id: 'p1', day: '2026-12-05', project: VR, roster: ['anouk', 'pau'] },
  { id: 'p2', day: '2026-12-10', project: FP, roster: ['anouk'], commitments: [{ person_id: 'ona', state: 'going' }] },
  { id: 'd1', day: '2026-12-22', project: VR },
  { id: 'g1', day: '2026-12-12', project: null, guest: 'Sala Apolo' },
];

describe('normalizeLaneAxis (ADR-094, ADR-095 § 9)', () => {
  it('reads the two words and translates the old ones once', () => {
    expect(normalizeLaneAxis('scope')).toBe('scope');
    expect(normalizeLaneAxis('person')).toBe('person');
    expect(normalizeLaneAxis('persona')).toBe('person');
    expect(normalizeLaneAxis('projecte')).toBe('scope');
    expect(normalizeLaneAxis('week')).toBeNull();
    expect(normalizeLaneAxis(null)).toBeNull();
  });
});

describe('boardAxis (ADR-336 § 4)', () => {
  it('what is asked wins; one show opens by person; then the device; then by scope', () => {
    expect(boardAxis('scope', 'person', 1)).toBe('scope');
    expect(boardAxis(null, 'scope', 1)).toBe('person');
    expect(boardAxis(null, 'person', 3)).toBe('person');
    expect(boardAxis(null, null, 3)).toBe('scope');
    expect(boardAxis(null, null, null)).toBe('scope');
  });
});

describe('boardLines by scope', () => {
  it('a line per show with rows, in the app order, then a guest by venue', () => {
    const lines = boardLines('scope', rows, { projects: [FP, VR, { id: 'pr-empty' }] });
    expect(lines.map((l) => l.key)).toEqual(['show:pr-fp', 'show:pr-vr', 'guest:Sala Apolo']);
    expect(lines[0]!.word).toBe('FP');
    expect([...lines[1]!.ids]).toEqual(['p1', 'd1']);
    expect(lines[1]!.days).toEqual(['2026-12-05', '2026-12-22']);
  });
  it('counts the shows on screen', () => {
    expect(showCount(rows)).toBe(3);
    expect(showCount(rows.filter((r) => r.project?.id === 'pr-vr'))).toBe(1);
  });
});

describe('boardLines by person (ADR-336 § 3)', () => {
  const lines = boardLines('person', rows, { team, names: new Map([['pau', 'Pau Serra']]), noCast: 'sin reparto' });
  it('each person ONE line, also in two shows; who is on file for a show on screen; «sin reparto» last', () => {
    expect(lines.map((l) => l.key)).toEqual(['person:anouk', 'person:pau', 'person:ona', 'person:marc', 'person:marc2', 'nocast']);
    expect(lines.filter((l) => l.id === 'anouk')).toHaveLength(1);
    expect([...lines[0]!.ids]).toEqual(['p1', 'p2']);
  });
  it('a «voy» puts you on the row; nobody on it is «sin reparto» (ADR-147)', () => {
    expect([...lines.find((l) => l.id === 'ona')!.ids]).toEqual(['p2']);
    const nocast = lines.find((l) => l.kind === 'nocast')!;
    expect(nocast.word).toBe('sin reparto');
    expect([...nocast.ids].sort()).toEqual(['d1', 'g1']);
  });
  it('by the first name, unless two share it: then the whole name, never an initial', () => {
    expect(lines.find((l) => l.id === 'anouk')!.word).toBe('Anouk');
    expect(lines.find((l) => l.id === 'marc')!.word).toBe('Marc Roig');
    expect(lines.find((l) => l.id === 'marc2')!.word).toBe('Marc Soler');
  });
  it('someone a row names but the team does not know still gets a line', () => {
    const more = boardLines('person', [...rows, { id: 'p9', day: '2026-12-30', project: VR, roster: ['nou'] }], { team });
    expect(more.some((l) => l.key === 'person:nou')).toBe(true);
  });
  it('no «sin reparto» while every row has somebody', () => {
    expect(boardLines('person', rows.slice(0, 2), { team }).some((l) => l.kind === 'nocast')).toBe(false);
  });
});

describe('foldLines («Límite conocido»)', () => {
  const lines = boardLines('person', rows, { team, noCast: 'sin reparto' });
  it('within the room nothing folds', () => {
    expect(foldLines(lines, '2026-12', 10).folded).toEqual([]);
  });
  it('past it, who has nothing in the month on screen folds behind «+N»; nobody else', () => {
    const { shown, folded } = foldLines(lines, '2026-12', 3);
    expect(shown.map((l) => l.key)).toEqual(['person:anouk', 'person:pau', 'person:ona', 'nocast']);
    expect(folded.map((l) => l.key)).toEqual(['person:marc', 'person:marc2']);
    expect(foldLines(lines, '2027-01', 3).shown).toEqual([]);
  });
  it('six lines on a phone', () => {
    expect(BOARD_ROOM.phone).toBe(6);
  });
});
