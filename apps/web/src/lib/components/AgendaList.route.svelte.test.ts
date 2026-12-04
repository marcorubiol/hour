/**
 * 220 · La Ruta, la Agenda plegada (ADR-332 § 5):
 * - una fila por día, también los vacíos; la gira, fondo hundido tras sus días;
 * - una opción, tramo discontinuo; el choque se ve con «Quién falta» apagado;
 * - la ausencia, una raya junto a la línea solo con «Quién falta» encendido;
 * - tocar el tramo abre en su sitio la bandeja de la Agenda; otra vez, la pliega.
 */
import { QueryClient } from '@tanstack/svelte-query';
import { fireEvent, render } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createRawSnippet, tick } from 'svelte';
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
    props: { performances: [] as PerformanceEvent[], dates: [] as DateEvent[], workspaceSlug: 'cia', locale: 'es-ES', folded: true, ...props } as never,
    context: new Map([['$$_queryClient', client]]),
  });
}
const q = (c: HTMLElement, id: string) => c.querySelectorAll(`[data-testid="${id}"]`);
const row = (c: HTMLElement, day: string) => c.querySelector<HTMLElement>(`[data-testid="route-row"][data-row="${day}"]`)!;

describe('AgendaList plegada: la Ruta', () => {
  const realMatch = window.matchMedia;
  beforeEach(() => {
    window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
  });
  afterEach(() => {
    window.matchMedia = realMatch;
  });

  const TODAY = '2026-12-03';
  const tourA = [perf('2026-12-05', 'València'), perf('2026-12-06', 'València'), perf('2026-12-07', 'Alacant')];
  const tourB = [perf('2026-12-18', 'Balma', { status: 'hold_2' }), perf('2026-12-19', 'Balma'), perf('2026-12-20', 'Balma')];
  const base = {
    days: span('2026-11-30', 32),
    todayIso: TODAY,
    performances: [...tourA, ...tourB],
    tourLines: [{ id: 'ln-w', name: "Gira d'hivern", projectId: 'pr-vr' }],
  };
  const clash: ClashVM = { severity: 'blackout', event_ids: [tourB[1].id], title: '', body: '', rows: [], who: 'Pau Serra' };
  const pau: BlackoutBandVM = { id: 'b1', from: '2026-12-15', to: '2026-12-19', company: false, tentative: false, label: 'Pau Serra · no disponible', subject: 'Pau Serra' };

  it('una fila por día, también los vacíos; ni bloques ni fichas de la Agenda abierta', () => {
    const { container } = mount(base);
    expect(q(container, 'route-row')).toHaveLength(32);
    expect(q(container, 'agenda-next')).toHaveLength(0);
    expect(q(container, 'agenda-stop')).toHaveLength(0);
    expect(row(container, '2026-12-10').querySelector('[data-testid="route-seg"]')).toBeNull();
    expect(row(container, TODAY).classList.contains('rt__row--today')).toBe(true);
    expect(row(container, '2026-12-01').classList.contains('rt__row--past')).toBe(true);
  });

  it('la frase donde empieza la parada, la hora de cada día, la gira como fondo y la opción discontinua', () => {
    const { container } = mount(base);
    expect(row(container, '2026-12-05').textContent).toContain('València · Teatre València');
    expect(row(container, '2026-12-06').querySelector('.rt__where')).toBeNull();
    expect(row(container, '2026-12-06').querySelector('.rt__hh')?.textContent).toMatch(/\d+h/);
    expect(row(container, '2026-12-05').querySelector('.rt__bg--tray')).not.toBeNull();
    expect(row(container, '2026-12-12').querySelector('.rt__bg--tray')).toBeNull();
    expect(row(container, '2026-12-18').querySelector('.rt__seg--held')).not.toBeNull();
    expect(row(container, '2026-12-19').querySelector('.rt__seg--held')).toBeNull();
  });

  it('el choque se ve con «Quién falta» apagado; la ausencia no', () => {
    const { container } = mount({ ...base, clashesByDay: new Map([['2026-12-19', [clash]]]), blackouts: [pau], showAbsences: false });
    const r = row(container, '2026-12-19');
    expect(r.querySelector('.rt__seg--clash')).not.toBeNull();
    expect(r.querySelector('[data-testid="route-clash"]')?.textContent).toContain('Pau Serra');
    expect(q(container, 'route-away')).toHaveLength(0);
  });

  it('con el día abierto, su fila calla la frase del choque y guarda el cerco: el choque, una vez (revisión 234, B3)', () => {
    const dayBody = createRawSnippet((day: () => string) => ({ render: () => `<p>${day()}</p>` }));
    const { container } = mount({ ...base, clashesByDay: new Map([['2026-12-19', [clash]]]), openDay: '2026-12-19', onDayOpen: () => {}, dayBody });
    const r = row(container, '2026-12-19');
    expect(r.querySelector('.rt__seg--clash')).not.toBeNull();
    expect(r.querySelector('[data-testid="route-clash"]')).toBeNull();
  });

  it('con «Quién falta», la raya junto a la línea sus días y el nombre donde empieza, sin cara (regla 7)', () => {
    const { container } = mount({ ...base, blackouts: [pau], showAbsences: true });
    expect(q(container, 'route-away')).toHaveLength(5);
    expect(row(container, '2026-12-15').querySelector('[data-testid="route-away-name"]')?.textContent).toContain('Pau Serra');
    expect(q(container, 'route-away-name')).toHaveLength(1);
    expect(container.querySelector('[data-testid="agenda-route"] .avatar, [data-testid="agenda-route"] img')).toBeNull();
  });

  it('una ausencia que cruza de mes repite el nombre al empezar el mes (revisión 220, M8)', () => {
    const julia: BlackoutBandVM = { id: 'b2', from: '2026-12-26', to: '2027-01-02', company: false, tentative: true, label: 'Júlia Mas', subject: 'Júlia Mas' };
    const { container } = mount({ ...base, days: span('2026-11-30', 40), blackouts: [julia], showAbsences: true });
    expect(row(container, '2026-12-26').querySelector('[data-testid="route-away-name"]')?.textContent).toContain('Júlia Mas');
    expect(row(container, '2027-01-01').querySelector('[data-testid="route-away-name"]')?.textContent).toContain('Júlia Mas');
  });

  it('tocar el tramo abre la bandeja en su sitio, tras su último día; otra vez, la pliega', async () => {
    const { container } = mount(base);
    const tramo = row(container, '2026-12-05').querySelector<HTMLButtonElement>('[data-testid="route-tramo"]')!;
    expect(tramo.getAttribute('aria-expanded')).toBe('false');
    await fireEvent.click(tramo);
    await tick();
    const tray = container.querySelector('[data-testid="agenda-tour"]');
    expect(tray).not.toBeNull();
    expect(tray!.querySelectorAll('[data-testid="agenda-stop"]')).toHaveLength(2);
    // In place: the piece comes after the tour's last row and before the next day.
    const order = [...container.querySelectorAll('[data-testid="route-row"], [data-testid="agenda-tour"]')].map((e) => e.getAttribute('data-row') ?? 'tray');
    expect(order.indexOf('tray')).toBe(order.indexOf('2026-12-07') + 1);
    await fireEvent.click(row(container, '2026-12-05').querySelector('[data-testid="route-tramo"]')!);
    await tick();
    expect(container.querySelector('[data-testid="agenda-tour"]')).toBeNull();
  });

  it('el cerrado: el rayado en la línea y la frase donde empieza', () => {
    const closed: BlackoutBandVM = { id: 'c1', from: '2026-12-24', to: '2026-12-29', company: true, tentative: false, label: 'cia' };
    const { container } = mount({ ...base, blackouts: [closed] });
    expect(row(container, '2026-12-24').querySelector('.rt__rail--closed')).not.toBeNull();
    expect(row(container, '2026-12-24').textContent).toMatch(/29/);
    expect(row(container, '2026-12-30').querySelector('.rt__rail--closed')).toBeNull();
  });

  // ── Segunda vuelta (revisión de Neon, 03-12) ──
  const FP = { id: 'pr-fp', name: 'Fil de Pluja', initials: 'FP', slug: 'fil-de-pluja', workspace_id: 'ws-a' } as PerformanceEvent['project'];
  function date(day: string, kind: string, over: Partial<DateEvent> = {}): DateEvent {
    seq += 1;
    return {
      id: `d${seq}`,
      kind,
      status: 'confirmed',
      title: null,
      starts_at: `${day}T11:00:00Z`,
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

  it('la fila es una sola cosa: la barra, la frase y la hora de la función firme, y «+1» por la prensa en duda (A1, A4)', () => {
    const apolo = perf('2026-12-10', 'Barcelona', { line_id: null, venue_name: 'Sala Apolo', start_at: '2026-12-10T20:30:00Z' });
    const press = date('2026-12-10', 'press', { status: 'tentative' });
    const { container } = mount({ ...base, performances: [...tourA, apolo], dates: [press] });
    const r = row(container, '2026-12-10');
    expect(r.querySelector('.rt__where')?.textContent).toContain('Sala Apolo');
    expect(r.querySelector('.rt__hh')?.textContent).toMatch(/21h30/);
    expect(r.querySelector('.rt__hh')?.textContent).not.toMatch(/12h/);
    expect(r.querySelector('.rt__hh .guess')).toBeNull();
    expect(r.querySelector('[data-testid="route-seg"]')?.getAttribute('style')).toContain('--accent');
    expect(r.querySelector('[data-testid="route-seg"]')?.getAttribute('style')).toBe(
      row(container, '2026-12-05').querySelector('[data-testid="route-seg"]')?.getAttribute('style'),
    );
    expect(r.querySelector('[data-testid="route-more"]')?.textContent).toBe('+1');
  });

  it('una opción sin hora dice «opción?», como el Mes (M6)', () => {
    const bilbao = perf('2027-01-16', 'Bilbao', { line_id: null, status: 'proposed', start_at: null });
    const { container } = mount({ ...base, days: span('2027-01-11', 14), performances: [bilbao] });
    // The Month's word for an option, with its «?» (the test locale may print the key's own word).
    expect(row(container, '2027-01-16').querySelector('.rt__hh')?.textContent).toMatch(/^\S+\?$/);
    expect(row(container, '2027-01-16').querySelector('.rt__hh .guess')).not.toBeNull();
  });

  it('el viaje dice el nombre de la parada a la que va (M3)', () => {
    const balma = [perf('2026-12-18', 'Balma'), perf('2026-12-19', 'Balma')];
    const toulouse = date('2026-12-17', 'travel_day', { all_day: true, starts_at: '2026-12-17T00:00:00Z', city: 'Toulouse', destination_city: 'Toulouse', line_id: 'ln-w', project: VR as DateEvent['project'] } as Partial<DateEvent>);
    const { container } = mount({ ...base, performances: balma, dates: [toulouse] });
    const say = row(container, '2026-12-17').querySelector('.rt__where')?.textContent ?? '';
    expect(say).toContain('Balma');
    expect(say).not.toContain('Toulouse');
  });

  it('hoy sin nada por delante: la pieza hueca, sin barra, y toda la fila es su puerta (A2, A5)', async () => {
    let opened = '';
    const { container } = mount({ ...base, onDayOpen: (d: string) => (opened = d) });
    const r = row(container, TODAY);
    expect(r.classList.contains('rt__row--full')).toBe(false);
    expect(r.querySelector('[data-testid="route-seg"]')).toBeNull();
    expect(r.querySelector('[data-testid="route-tramo"]')).toBeNull();
    await fireEvent.click(r.querySelector('[data-testid="route-today"]')!);
    expect(opened).toBe(TODAY);
  });

  it('el tramo es la puerta de toda su fila, no solo de la línea (A2)', () => {
    const { container } = mount(base);
    const tramo = row(container, '2026-12-05').querySelector<HTMLElement>('[data-testid="route-tramo"]')!;
    expect(tramo.classList.contains('hit')).toBe(false);
    expect(tramo.style.getPropertyValue('--rows')).toBe('2');
  });
});
