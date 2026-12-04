/**
 * La Agenda en tres distancias (ADR-332 § 4) y lo que no afirma:
 * - mientras una lectura sigue en camino, ningún hueco (auditoría del 29-11);
 * - hoy es siempre la pieza: hueca sin nada; «Lo siguiente» abre la próxima
 *   gira; «Después», una línea por gira;
 * - el choque se ve con «Quién falta» apagado; la ausencia, solo encendido.
 */
import { QueryClient } from '@tanstack/svelte-query';
import { render } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createRawSnippet } from 'svelte';
import AgendaList from './AgendaList.svelte';
import type { BlackoutBandVM, ClashVM, DateEvent, PerformanceEvent } from '$lib/month-events';

const TZ = 'Europe/Madrid';
const VR = { id: 'pr-vr', name: 'Vol Ras', initials: 'VR', slug: 'vol-ras', workspace_id: 'ws-a' } as PerformanceEvent['project'];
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
    line_id: 'ln-w',
    project: VR,
    venue: { timezone: TZ } as PerformanceEvent['venue'],
    ...over,
  };
}

function mount(props: Record<string, unknown>) {
  const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } });
  return render(AgendaList, {
    props: { performances: [] as PerformanceEvent[], dates: [] as DateEvent[], workspaceSlug: 'cia', locale: 'es-ES', ...props } as never,
    context: new Map([['$$_queryClient', client]]),
  });
}
const q = (c: HTMLElement, id: string) => c.querySelectorAll(`[data-testid="${id}"]`);

describe('AgendaList', () => {
  const realMatch = window.matchMedia;
  beforeEach(() => {
    window.matchMedia = ((query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })) as unknown as typeof window.matchMedia;
  });
  afterEach(() => {
    window.matchMedia = realMatch;
  });

  const holes = { days: ['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-20'], todayIso: '2026-11-29', gaps: [{ from: '2026-12-01', nights: 19 }], loadingLabel: 'cargando…' };
  it('con todo leído, el hueco se dice', () => {
    const { container } = mount({ ...holes, loading: false });
    expect(q(container, 'agenda-free')).toHaveLength(1);
    expect(container.querySelector('[role="status"]')).toBeNull();
  });
  it('mientras carga, ningún hueco, y dice que carga', () => {
    const { container } = mount({ ...holes, loading: true });
    expect(q(container, 'agenda-free')).toHaveLength(0);
    expect(container.querySelector('[role="status"]')?.textContent).toContain('cargando…');
  });
  it('con los meses anteriores a mano, la carga se dice en su línea de altura fija, no en otra que entra y sale (Neon C2)', () => {
    const { container } = mount({ ...holes, loading: true, onReachStart: () => {} });
    expect(container.querySelectorAll('[role="status"]')).toHaveLength(1);
    expect(q(container, 'agenda-past')[0]?.textContent).toContain('cargando…');
  });

  const TODAY = '2026-12-03';
  const tourA = [perf('2026-12-05', 'València'), perf('2026-12-06', 'València'), perf('2026-12-07', 'Alacant')];
  const tourB = [perf('2026-12-18', 'Balma', { status: 'hold_2' }), perf('2026-12-19', 'Balma'), perf('2026-12-20', 'Balma')];
  const base = {
    days: span('2026-12-01', 31),
    todayIso: TODAY,
    performances: [...tourA, ...tourB],
    tourLines: [{ id: 'ln-w', name: "Gira d'hivern", projectId: 'pr-vr' }],
  };

  it('nada hoy: la pieza hueca; la próxima gira abierta en «Lo siguiente»; la otra, una línea en «Después»', () => {
    const { container } = mount(base);
    const today = container.querySelector('[data-testid="agenda-today"]')!;
    expect(today.classList.contains('ag-now--hollow')).toBe(true);
    const next = container.querySelector('[data-testid="agenda-next"]')!;
    expect(next.querySelectorAll('[data-testid="agenda-stop"]')).toHaveLength(2);
    expect(next.querySelectorAll('[data-testid="agenda-row"]')).toHaveLength(3);
    const after = container.querySelector('[data-testid="agenda-after"]')!;
    expect(after.querySelectorAll('[data-testid="agenda-tour-line"]')).toHaveLength(1);
    expect(after.querySelectorAll('[data-testid="agenda-row"]')).toHaveLength(0);
  });

  it('un viaje a Girona dentro de la ficha suelta de Girona es una fila de su día, con flecha, en la ficha (225)', () => {
    const GI = { project: VR, line_id: null };
    const shows = span('2026-12-04', 5).map((d) => perf(d, 'Girona', GI));
    const trip = {
      id: 'd-trip', kind: 'travel_day', status: 'tentative', title: 'ZZZ trip', starts_at: '2026-12-05T00:00:00Z', ends_at: null, all_day: true,
      venue_name: null, city: 'Girona', destination_city: 'Girona', line_id: null, project: VR, venue: null,
    } as unknown as DateEvent;
    const { container } = mount({ days: span('2026-12-01', 31), todayIso: TODAY, performances: shows, dates: [trip] });
    const stops = q(container, 'agenda-stop');
    expect(stops).toHaveLength(1);
    const row = stops[0].querySelector('[data-testid="agenda-trip"]')!;
    expect(row.getAttribute('data-day')).toBe('2026-12-05');
    expect(row.textContent).toContain('→');
    expect(row.textContent).toContain('?');
    expect(row.textContent).not.toContain('ZZZ trip');
    expect(q(container, 'agenda-leg')).toHaveLength(0);
    expect([...q(container, 'agenda-line')].filter((l) => l.textContent?.includes('→'))).toHaveLength(0);
  });

  const clash: ClashVM = { severity: 'blackout', event_ids: [tourB[1].id], title: '', body: '', rows: [], who: 'Pau Serra' };
  const pau: BlackoutBandVM = { id: 'b1', from: '2026-12-19', to: '2026-12-19', company: false, tentative: false, label: 'Pau Serra · no disponible', subject: 'Pau Serra' };

  it('el choque se ve con «Quién falta» apagado, en la línea plegada; la ausencia no', () => {
    const { container } = mount({ ...base, clashesByDay: new Map([['2026-12-19', [clash]]]), blackouts: [pau], showAbsences: false });
    const line = container.querySelector('[data-testid="agenda-tour-line"]')!;
    expect(line.classList.contains('ag-line--clash')).toBe(true);
    expect(line.querySelector('[data-testid="agenda-clash"]')?.textContent).toContain('Pau Serra');
    expect(q(container, 'agenda-away')).toHaveLength(0);
  });

  it('con «Quién falta» encendido, la ausencia es una línea en su sitio; dentro de una gira, la dice la gira', () => {
    const outside: BlackoutBandVM = { ...pau, id: 'b2', from: '2026-12-15', to: '2026-12-16' };
    const { container } = mount({ ...base, blackouts: [pau, outside], showAbsences: true });
    expect(q(container, 'agenda-away')).toHaveLength(1);
    expect(q(container, 'agenda-away')[0].getAttribute('data-day')).toBe('2026-12-15');
    expect(q(container, 'agenda-tour-away')[0].textContent).toContain('Pau Serra');
  });

  it('la ausencia que es el choque de la gira no se repite', () => {
    const { container } = mount({ ...base, clashesByDay: new Map([['2026-12-19', [clash]]]), blackouts: [pau], showAbsences: true });
    expect(q(container, 'agenda-clash')).toHaveLength(1);
    expect(q(container, 'agenda-tour-away')).toHaveLength(0);
  });

  it('una opción se decide desde su línea, sin abrir el día; la ficha dice sus notas al pie', () => {
    const { container } = mount({ ...base, todayIso: '2026-12-16', notesByDay: new Map([['2026-12-19', 2]]) });
    const next = container.querySelector('[data-testid="agenda-next"]')!;
    expect(next.querySelectorAll('[data-testid="agenda-decide"]')).toHaveLength(1);
    expect(next.querySelector('[data-testid="agenda-notes"]')?.textContent).toMatch(/^2 \S+ ›$/);
  });

  it('un día pedido por dirección se abre aunque hoy quede fuera del libro y el día no tenga nada', () => {
    const dayBody = createRawSnippet((day: () => string) => ({ render: () => `<p>${day()}</p>` }));
    const { container } = mount({ ...base, days: span('2026-12-10', 20), openDay: '2026-12-12', onDayOpen: () => {}, dayBody });
    const open = q(container, 'agenda-day');
    expect(open).toHaveLength(1);
    expect(open[0]!.getAttribute('data-day')).toBe('2026-12-12');
  });

  it('el día abierto va bajo la fila de su día, dentro de la ficha, con su día marcado; su fila calla el choque (revisión 234, C4)', () => {
    const dayBody = createRawSnippet((day: () => string) => ({ render: () => `<p>${day()}</p>` }));
    const { container } = mount({ ...base, todayIso: '2026-12-16', clashesByDay: new Map([['2026-12-19', [clash]]]), openDay: '2026-12-19', onDayOpen: () => {}, dayBody });
    const open = q(container, 'agenda-day')[0]!;
    const li = open.closest('li')!;
    expect(li.closest('[data-testid="agenda-stop"]')).not.toBeNull();
    const before = li.previousElementSibling!;
    expect(before.getAttribute('data-day')).toBe('2026-12-19');
    expect(before.classList.contains('ag-row--open')).toBe(true);
    expect(before.querySelector('[data-testid="agenda-clash"]')).toBeNull();
  });

  it('la compañía cerrada se dice siempre', () => {
    const closed: BlackoutBandVM = { id: 'c1', from: '2026-12-24', to: '2026-12-29', company: true, tentative: false, label: 'cia' };
    const { container } = mount({ ...base, blackouts: [closed], showAbsences: false });
    expect(q(container, 'agenda-closed')).toHaveLength(1);
  });
});
