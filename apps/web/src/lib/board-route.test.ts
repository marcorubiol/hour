import { describe, expect, it } from 'vitest';
import { boardAxis, boardLines, normalizeLaneAxis, pageLines, rankLines, showCount, type BoardRow } from './board-route';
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

describe('rankLines and pageLines (revisión 228, H1 and H2)', () => {
  const many: BoardRow[] = [
    { id: 'a', day: '2026-12-05', project: VR, kind: 'perf', roster: ['anouk', 'pau', 'marc'] },
    { id: 'b', day: '2026-12-06', project: VR, kind: 'perf', roster: ['anouk', 'marc'] },
    { id: 'c', day: '2026-12-06', project: FP, kind: 'date', commitments: [{ person_id: 'ona', state: 'going' }, { person_id: 'anouk', state: 'going' }] },
    { id: 'd', day: '2026-12-08', project: FP, kind: 'date', commitments: [{ person_id: 'ona', state: 'going' }, { person_id: 'marc2', state: 'going' }] },
    { id: 'e', day: '2026-12-09', project: VR, kind: 'date' },
  ];
  const lines = boardLines('person', many, { team, noCast: 'sin reparto' });
  const keys = (ls: readonly { key: string }[]) => ls.map((l) => l.key);
  it('a clash or an absence first; then who stands apart (misses one, doubles); then the rest; nothing loaded last', () => {
    // Pau misses the 6th; Anouk doubles (VR and FP on the 6th); Marc2 misses the FP date of the 6th; Ona and Marc go to all.
    expect(keys(rankLines(lines, many, { marked: new Set(['person:marc']) }))).toEqual([
      'person:marc',
      'person:anouk',
      'person:pau',
      'person:marc2',
      'person:ona',
      'nocast',
      'person:lluc',
    ].filter((k) => lines.some((l) => l.key === k)));
  });
  it('two performances on one day are a double, of one show too', () => {
    const two: BoardRow[] = [
      { id: 'x', day: '2026-12-07', project: VR, kind: 'perf', roster: ['pau', 'marc'] },
      { id: 'y', day: '2026-12-07', project: VR, kind: 'perf', roster: ['pau', 'marc'] },
      { id: 'z', day: '2026-12-08', project: VR, kind: 'perf', roster: ['anouk'] },
    ];
    const ls = boardLines('person', two, { team });
    expect(keys(rankLines(ls, two)).slice(0, 3)).toEqual(['person:anouk', 'person:pau', 'person:marc']);
    const one = two.slice(0, 1).concat([{ ...two[2]!, roster: ['pau', 'marc'] }]);
    expect(rankLines(boardLines('person', one, { team }), one).map((l) => l.ids.size > 0)).toEqual([true, true, false]);
  });
  it('within the room every line is drawn, in its order', () => {
    expect(pageLines(lines, rankLines(lines, many), 10, 0)).toEqual({ shown: lines, folded: [] });
  });
  it('past it, the first of the rank in the Board’s order; «+N» shows the next ones, round again; never more than fit', () => {
    const ranked = rankLines(lines, many, { marked: new Set(['person:marc']) });
    const first = pageLines(lines, ranked, 3, 0);
    expect(keys(first.shown)).toEqual(['person:anouk', 'person:pau', 'person:marc']);
    expect(first.folded).toHaveLength(lines.length - 3);
    const next = pageLines(lines, ranked, 3, 1);
    expect(keys(next.shown)).toEqual(keys(lines.filter((l) => !first.shown.includes(l))).slice(0, 3));
    expect(pageLines(lines, ranked, 3, Math.ceil(lines.length / 3))).toEqual(first);
    expect(pageLines(lines, ranked, 0.5, 0).shown).toHaveLength(1);
  });
});
