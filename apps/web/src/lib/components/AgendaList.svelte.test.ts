/**
 * La agenda no afirma lo que aún no sabe (auditoría del 29-11): mientras una
 * de sus lecturas sigue en camino (las fechas tardan, o reintentan tras un
 * fallo), un hueco («19 noches libres») sería falso, porque el viaje que lo
 * llena puede no haber llegado. Mientras carga, sin huecos, y lo dice.
 */
import { QueryClient } from '@tanstack/svelte-query';
import { render } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import AgendaList from './AgendaList.svelte';

function mount(loading: boolean) {
  const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } });
  return render(AgendaList, {
    props: {
      days: ['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-20'],
      performances: [],
      dates: [],
      workspaceSlug: 'muk-cia',
      todayIso: '2026-11-29',
      locale: 'es-ES',
      loading,
      gaps: [{ from: '2026-12-01', nights: 19 }],
      gapLabel: (n: number) => `${n} noches libres`,
      loadingLabel: 'cargando…',
    },
    context: new Map([['$$_queryClient', client]]),
  });
}

describe('AgendaList: mientras carga no afirma huecos', () => {
  const realMatch = window.matchMedia;
  beforeEach(() => {
    window.matchMedia = ((q: string) => ({
      matches: false,
      media: q,
      addEventListener: () => {},
      removeEventListener: () => {},
    })) as unknown as typeof window.matchMedia;
  });
  afterEach(() => {
    window.matchMedia = realMatch;
  });
  it('con todo leído, el hueco se dice', () => {
    const { container } = mount(false);
    expect(container.querySelectorAll('[data-testid="agenda-free"]')).toHaveLength(1);
    expect(container.querySelector('[role="status"]')).toBeNull();
  });
  it('mientras carga, ningún hueco, y dice que carga', () => {
    const { container } = mount(true);
    expect(container.querySelectorAll('[data-testid="agenda-free"]')).toHaveLength(0);
    expect(container.querySelector('[role="status"]')?.textContent).toContain('cargando…');
  });
});
