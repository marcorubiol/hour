import { describe, expect, it } from 'vitest';
import { boardAxis, boardLines, clashedPeople, groupLines, lineMembers, normalizeLaneAxis, pageLines, rankLines, showCount, type BoardRow } from './board-route';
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

describe('groupLines (ADR-338, tarea 231)', () => {
  const cast = [
    member('anouk', 'Anouk Vidal', ['pr-vr']),
    member('bernat', 'Bernat Roca', ['pr-vr']),
    member('julia', 'Júlia Mas', ['pr-vr']),
    member('laia', 'Laia Font', ['pr-vr']),
    member('pau', 'Pau Serra', ['pr-vr']),
    member('marco', 'Marco Rubiol', ['pr-vr', 'pr-fp']),
    member('ona', 'Ona Bosch', ['pr-fp']),
  ];
  const all = ['anouk', 'bernat', 'julia', 'laia', 'pau', 'marco'];
  const plan: BoardRow[] = [
    { id: 'tren', day: '2026-12-04', project: VR, kind: 'date', commitments: all.map((person_id) => ({ person_id, state: 'going' as const })) },
    { id: 'vlc', day: '2026-12-05', project: VR, kind: 'perf', roster: all },
    { id: 'apolo', day: '2026-12-10', project: VR, kind: 'perf', roster: all },
    { id: 'prensa', day: '2026-12-10', project: FP, kind: 'date', commitments: [{ person_id: 'marco', state: 'going' }, { person_id: 'ona', state: 'going' }] },
    { id: 'balma', day: '2026-12-19', project: VR, kind: 'perf', roster: all },
    { id: 'reunio', day: '2026-12-22', project: null, kind: 'date' },
  ];
  const lines = boardLines('person', plan, { team: cast, noCast: 'sin reparto' });
  const keys = (ls: readonly { key: string }[]) => ls.map((l) => l.key);
  const group = (ls: readonly { kind: string }[]) => ls.find((l) => l.kind === 'group') as ReturnType<typeof boardLines>[number] | undefined;

  it('who does exactly the same shares a line, where the first of them was; who doubles keeps their own', () => {
    const g = groupLines(lines, plan, { word: 'reparto' });
    // Marco doubles on the 10th (VR and the FP press): apart; Ona does only FP: apart.
    expect(keys(g.lines)).toEqual(['group:anouk', 'person:marco', 'person:ona', 'nocast']);
    expect(group(g.lines)!.members!.map((m) => m.id)).toEqual(['anouk', 'bernat', 'julia', 'laia', 'pau']);
    expect(group(g.lines)!.word).toBe('reparto');
    expect(group(g.lines)!.name).toBe('reparto: Anouk Vidal, Bernat Roca, Júlia Mas, Laia Font, Pau Serra');
    expect([...group(g.lines)!.ids].sort()).toEqual(['apolo', 'balma', 'tren', 'vlc']);
    expect(g).toMatchObject({ groups: 1, alike: false, pulled: [], apart: false });
  });
  it('who has a clash, even one day, keeps a line of their own the whole window (C1)', () => {
    const g = groupLines(lines, plan, { clashed: new Set(['pau']), word: 'reparto' });
    expect(keys(g.lines)).toEqual(['group:anouk', 'person:pau', 'person:marco', 'person:ona', 'nocast']);
    expect(group(g.lines)!.members).toHaveLength(4);
  });
  it('who does not go to one of them keeps their own line', () => {
    const missing = plan.map((r) => (r.id === 'balma' ? { ...r, roster: all.filter((p) => p !== 'laia') } : r));
    const g = groupLines(boardLines('person', missing, { team: cast }), missing, { word: 'reparto' });
    expect(keys(g.lines)).toEqual(['group:anouk', 'person:laia', 'person:marco', 'person:ona', 'nocast']);
  });
  it('an absence that cuts nothing is no row: it never parts anybody', () => {
    // Absences are not rows of the Board; only `clashed` (a firm clash) parts.
    expect(groupLines(lines, plan, { clashed: new Set(), word: 'reparto' }).groups).toBe(1);
  });
  it('one alike is no group: a person with their face', () => {
    const two = plan.filter((r) => r.id !== 'prensa');
    const g = groupLines(boardLines('person', two, { team: cast }), two, { clashed: new Set(['anouk', 'bernat', 'julia', 'laia', 'pau']) });
    // Marco now alone with nothing to share: nobody is grouped.
    expect(g.groups).toBe(0);
    expect(g.lines.every((l) => l.kind !== 'group')).toBe(true);
  });
  it('nobody stands apart: one line, said alike, «sin reparto» still its own', () => {
    const same = plan.filter((r) => r.id !== 'prensa');
    const g = groupLines(boardLines('person', same, { team: cast.filter((m) => m.person_id !== 'ona') }), same, { word: 'reparto' });
    expect(keys(g.lines)).toEqual(['group:anouk', 'nocast']);
    expect(g.alike).toBe(true);
    expect(group(g.lines)!.members).toHaveLength(6);
  });
  it('a line with nothing loaded stays a person', () => {
    const g = groupLines(boardLines('person', plan, { team: [...cast, member('lluc', 'Lluc Bas', ['pr-vr']), member('nil', 'Nil Pou', ['pr-vr'])] }), plan, { word: 'reparto' });
    expect(keys(g.lines)).toContain('person:lluc');
    expect(keys(g.lines)).toContain('person:nil');
    expect(g.alike).toBe(false);
  });
  it('two groups at once: each by its shows’ marks, so they are told apart', () => {
    const two: BoardRow[] = [
      { id: 'v1', day: '2026-12-05', project: VR, kind: 'perf', roster: ['anouk', 'bernat'] },
      { id: 'f1', day: '2026-12-06', project: FP, kind: 'perf', roster: ['ona', 'marco'] },
    ];
    const g = groupLines(boardLines('person', two, { team: cast }), two, { word: 'reparto' });
    expect(g.groups).toBe(2);
    expect(g.lines.filter((l) => l.kind === 'group').map((l) => l.word)).toEqual(['reparto VR', 'reparto FP']);
    expect(g.alike).toBe(false);
  });
  it('taken out by hand: their own line, said back; «por separado» undoes every group', () => {
    const g = groupLines(lines, plan, { pulled: new Set(['julia']), word: 'reparto' });
    expect(keys(g.lines)).toEqual(['group:anouk', 'person:julia', 'person:marco', 'person:ona', 'nocast']);
    expect(g.pulled).toEqual([{ id: 'julia', name: 'Júlia Mas', word: 'Júlia' }]);
    // Pulling the first: the group moves to the next of them, the person keeps their place.
    expect(keys(groupLines(lines, plan, { pulled: new Set(['anouk']) }).lines)).toEqual(['person:anouk', 'group:bernat', 'person:marco', 'person:ona', 'nocast']);
    const sep = groupLines(lines, plan, { apart: true, pulled: new Set(['julia']) });
    expect(sep.groups).toBe(0);
    expect(keys(sep.lines)).toEqual(keys(lines));
    expect(sep).toMatchObject({ apart: true, pulled: [] });
    // With nothing to group, «por separado» is nothing to undo.
    expect(groupLines(lines, plan, { apart: true, clashed: new Set(all) }).apart).toBe(false);
  });
  it('a group never stands for a person: by show nothing groups', () => {
    const byShow = boardLines('scope', plan, { projects: [VR, FP] });
    expect(groupLines(byShow, plan).lines).toEqual(byShow);
  });
  it('lineMembers: a person their one, a group its people, a show nobody', () => {
    const g = groupLines(lines, plan);
    expect(lineMembers(group(g.lines)!)).toHaveLength(5);
    expect(lineMembers(lines.find((l) => l.id === 'ona')!)).toEqual(['ona']);
    expect(lineMembers(lines.find((l) => l.kind === 'nocast')!)).toEqual([]);
  });
});

describe('clashedPeople (ADR-338 § 5)', () => {
  const byDay = new Map([
    ['2026-12-19', [{ severity: 'blackout', event_ids: ['balma'], person_ids: ['pau'] }]],
    ['2026-12-20', [{ severity: 'blackout-tentative', event_ids: ['balma2'], person_ids: ['julia'] }]],
    ['2026-12-21', [{ severity: 'people', event_ids: ['x', 'y'], person_ids: ['marco'] }]],
    ['2027-03-01', [{ severity: 'blackout', event_ids: ['far'], person_ids: ['ona'] }]],
  ]);
  it('the people of a clash the Board rings, in the loaded window; a maybe or an option rings nobody', () => {
    const ok = (id: string) => id !== 'y';
    expect([...clashedPeople(byDay, '2026-12-01', '2027-01-31', ok)].sort()).toEqual(['marco', 'pau']);
    expect([...clashedPeople(byDay, '2026-12-01', '2027-01-31', () => false)]).toEqual([]);
  });
});
