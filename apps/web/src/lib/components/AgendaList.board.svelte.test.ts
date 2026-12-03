/**
 * 228 · El Tablero son rutas en paralelo (ADR-336):
 * - las filas de la Ruta (una por día), y una línea por espectáculo o por persona;
 * - por persona, una sola línea por persona, el tramo en el tono del espectáculo, «sin reparto» aparte;
 * - el choque se ve siempre: la frase en la fila y el cerco en la línea de quien falta;
 * - «Quién falta» pone la ausencia en la línea de su persona (por persona) o aparte (por espectáculo);
 * - la cara solo en la cabecera (regla 7); tocar un tramo de una línea abre la pieza en su sitio.
 */
import { QueryClient } from '@tanstack/svelte-query';
import { fireEvent, render } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { tick } from 'svelte';
import AgendaList from './AgendaList.svelte';
import { boardLines, type BoardRow, type LaneAxis } from '$lib/board-route';
import type { BlackoutBandVM, ClashVM, DateEvent, PerformanceEvent } from '$lib/month-events';

const TZ = 'Europe/Madrid';
const VR = { id: 'pr-vr', name: 'Vol Ras', initials: 'VR', slug: 'vol-ras', workspace_id: 'ws-a' } as PerformanceEvent['project'];
const FP = { id: 'pr-fp', name: 'Fil de Pluja', initials: 'FP', slug: 'fil-de-pluja', workspace_id: 'ws-a' } as PerformanceEvent['project'];
const span = (from: string, n: number) => Array.from({ length: n }, (_, i) => new Date(Date.parse(`${from}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10));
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
    line_id: null,
    project: VR,
    venue: { timezone: TZ } as PerformanceEvent['venue'],
    person_ids: ['anouk', 'pau'],
    ...over,
  };
}
function date(day: string, kind: string, over: Partial<DateEvent> = {}): DateEvent {
  seq += 1;
  return {
    id: `d${seq}`,
    kind,
    status: 'confirmed',
    title: null,
    starts_at: `${day}T09:00:00Z`,
    ends_at: null,
    all_day: false,
    venue_name: null,
    city: 'Barcelona',
    line_id: null,
    project: FP as DateEvent['project'],
    venue: null,
    ...over,
  } as DateEvent;
}

const TODAY = '2026-12-03';
const tourVR = [perf('2026-12-05', 'València'), perf('2026-12-06', 'València'), perf('2026-12-07', 'Alacant')];
const balma = [perf('2026-12-18', 'Balma'), perf('2026-12-19', 'Balma'), perf('2026-12-20', 'Balma')];
const ensayo = date('2026-12-10', 'rehearsal', { commitments: [{ person_id: 'anouk', state: 'going' }] });
const reunion = date('2026-12-22', 'meeting');
const performances = [...tourVR, ...balma];
const dates = [ensayo, reunion];
const rowsOf = (): BoardRow[] => [
  ...performances.map((p) => ({ id: p.id, day: p.performed_at, project: p.project, roster: p.person_ids })),
  ...dates.map((d) => ({ id: d.id, day: d.starts_at.slice(0, 10), project: d.project, commitments: d.commitments })),
];
const team = [
  { person_id: 'anouk', full_name: 'Anouk Vidal', project_ids: ['pr-vr', 'pr-fp'], workspace_id: 'ws-a', slug: 'anouk' },
  { person_id: 'pau', full_name: 'Pau Serra', project_ids: ['pr-vr'], workspace_id: 'ws-a', slug: 'pau' },
];
const clash: ClashVM = { severity: 'blackout', event_ids: [balma[1].id], title: '', body: '', rows: [], who: 'Pau Serra', person_ids: ['pau'] };
const pauOut: BlackoutBandVM = { id: 'b1', from: '2026-12-19', to: '2026-12-20', company: false, tentative: false, label: 'Pau Serra', subject: 'Pau Serra', personId: 'pau', hit: true };

function mount(axis: LaneAxis, props: Record<string, unknown> = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } });
  const lines = boardLines(axis, rowsOf(), { projects: [VR!, FP!], team, noCast: 'sin reparto' });
  return render(AgendaList, {
    props: {
      performances,
      dates,
      workspaceSlug: 'cia',
      locale: 'es-ES',
      days: span('2026-11-30', 32),
      todayIso: TODAY,
      clashesByDay: new Map([['2026-12-19', [clash]]]),
      blackouts: [pauOut],
      board: { axis, lines, label: axis },
      ...props,
    } as never,
    context: new Map([['$$_queryClient', client]]),
  });
}
const q = (c: HTMLElement, id: string) => c.querySelectorAll(`[data-testid="${id}"]`);
const row = (c: HTMLElement, day: string) => c.querySelector<HTMLElement>(`[data-testid="route-row"][data-row="${day}"]`)!;
const cells = (c: HTMLElement, day: string) => [...row(c, day).querySelectorAll<HTMLElement>('[data-testid="board-cell"]')];

describe('El Tablero: rutas en paralelo (ADR-336)', () => {
  const realMatch = window.matchMedia;
  beforeEach(() => {
    window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
  });
  afterEach(() => {
    window.matchMedia = realMatch;
  });

  it('por espectáculo: las filas de la Ruta y una línea por espectáculo, con su marca en la cabecera', () => {
    const { container } = mount('scope');
    expect(q(container, 'route-row')).toHaveLength(32);
    expect(q(container, 'board-head')).toHaveLength(2);
    expect(container.querySelector('[data-testid="board-heads"] .mark')).not.toBeNull();
    // València is VR's: a bar in VR's line, none in FP's.
    const [vr, fp] = cells(container, '2026-12-05');
    expect(vr!.querySelector('[data-testid="route-seg"]')).not.toBeNull();
    expect(fp!.querySelector('[data-testid="route-seg"]')).toBeNull();
    // The rehearsal is FP's.
    const [vr10, fp10] = cells(container, '2026-12-10');
    expect(vr10!.querySelector('[data-testid="route-seg"]')).toBeNull();
    expect(fp10!.querySelector('[data-testid="route-seg"]')).not.toBeNull();
    // The words are the whole Ruta's, once per row; no one line drawn beside the lines.
    expect(row(container, '2026-12-05').textContent).toContain('València');
    expect(row(container, '2026-12-05').querySelectorAll('.rt__rail')).toHaveLength(2);
  });

  it('la gira es el fondo hundido de su línea, no de la fila', () => {
    const { container } = mount('scope');
    const [vr] = cells(container, '2026-12-06');
    expect(vr!.classList.contains('rt__rail--tray')).toBe(true);
    expect(row(container, '2026-12-06').querySelector('.rt__bg--tray')).toBeNull();
  });

  it('por persona: cada persona una línea, con su cara arriba y nunca en una fila (regla 7); «sin reparto» aparte', () => {
    const { container } = mount('person');
    const heads = [...q(container, 'board-head')].map((h) => h.textContent ?? '');
    expect(heads).toHaveLength(3);
    expect(heads[0]).toContain('Anouk');
    expect(heads[2]).toContain('sin reparto');
    expect(container.querySelectorAll('[data-testid="board-heads"] .avatar')).toHaveLength(2);
    expect(container.querySelectorAll('[data-testid="route-row"] .avatar')).toHaveLength(0);
    // Anouk is in two shows, on one line: València (VR) and the rehearsal (FP), each in its show's tone.
    const anouk5 = cells(container, '2026-12-05')[0]!.querySelector('[data-testid="route-seg"]')!;
    const anouk10 = cells(container, '2026-12-10')[0]!.querySelector('[data-testid="route-seg"]')!;
    expect(anouk5.getAttribute('style')).toContain('--accent');
    expect(anouk5.getAttribute('style')).not.toBe(anouk10.getAttribute('style'));
    // Pau is not at the rehearsal; nobody is at the meeting: «sin reparto».
    expect(cells(container, '2026-12-10')[1]!.querySelector('[data-testid="route-seg"]')).toBeNull();
    expect(cells(container, '2026-12-22')[2]!.querySelector('[data-testid="route-seg"]')).not.toBeNull();
  });

  it('el choque se ve siempre: la frase en la fila y, por persona, el cerco solo en la línea de quien falta', () => {
    const { container } = mount('person', { showAbsences: false });
    const r = row(container, '2026-12-19');
    expect(r.querySelector('[data-testid="route-clash"]')?.textContent).toContain('Pau Serra');
    const [anouk, pau] = cells(container, '2026-12-19');
    expect(pau!.querySelector('.rt__seg--clash')).not.toBeNull();
    expect(anouk!.querySelector('.rt__seg--clash')).toBeNull();
    expect(q(container, 'route-away')).toHaveLength(0);
  });

  it('por espectáculo, el choque rodea la línea del espectáculo', () => {
    const { container } = mount('scope', { showAbsences: false });
    const [vr] = cells(container, '2026-12-19');
    expect(vr!.querySelector('.rt__seg--clash')).not.toBeNull();
  });

  it('«Quién falta»: por persona, la ausencia baja por su línea; por espectáculo, aparte y con su raya', () => {
    const person = mount('person', { showAbsences: true }).container;
    const pau20 = cells(person, '2026-12-20')[1]!;
    expect(pau20.querySelector('[data-testid="route-away"]')).not.toBeNull();
    expect(cells(person, '2026-12-20')[0]!.querySelector('[data-testid="route-away"]')).toBeNull();
    expect(person.querySelectorAll('.rt__away')).toHaveLength(0);
    const scope = mount('scope', { showAbsences: true }).container;
    expect(scope.querySelectorAll('.rt__away')).toHaveLength(2);
  });

  it('tocar el tramo de una línea abre en su sitio la misma pieza que la Ruta; otra vez, la pliega', async () => {
    const { container } = mount('person');
    const tramo = cells(container, '2026-12-05')[0]!.closest('[data-testid="route-row"]')!.querySelector<HTMLButtonElement>('[data-testid="board-tramo"]')!;
    expect(tramo.getAttribute('aria-label')).toContain('Anouk Vidal');
    await fireEvent.click(tramo);
    await tick();
    expect(container.querySelector('[data-testid="agenda-tour"], [data-testid="agenda-stop"]')).not.toBeNull();
    await fireEvent.click(tramo);
    await tick();
    expect(container.querySelector('[data-testid="agenda-tour"], [data-testid="agenda-stop"]')).toBeNull();
  });

  it('el cerrado raya la fila entera, a través de todas las líneas', () => {
    const closed: BlackoutBandVM = { id: 'c1', from: '2026-12-24', to: '2026-12-29', company: true, tentative: false, label: 'cia' };
    const { container } = mount('scope', { blackouts: [closed] });
    expect(row(container, '2026-12-24').querySelector('.rt__bg--closed')).not.toBeNull();
    expect(row(container, '2026-12-30').querySelector('.rt__bg--closed')).toBeNull();
  });
});
