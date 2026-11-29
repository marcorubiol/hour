/**
 * La búsqueda (⌘K, ADR-178), lo que la auditoría del 29-11 encontró:
 * Esc tiene que devolver el foco a lo que la abrió, y una búsqueda sin nada
 * tiene que decirlo, aunque haya filas de «Crear». (Los `derived_inert` que
 * se le achacaban salían al dejar Hoy: `$lib/owned-store.svelte`.)
 */
import { QueryClient } from '@tanstack/svelte-query';
import { fireEvent, render, waitFor } from '@testing-library/svelte';
import { flushSync } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('$app/navigation', () => ({ goto: vi.fn(), pushState: vi.fn(), replaceState: vi.fn() }));
vi.mock('$lib/peek.svelte', () => ({ openPeek: vi.fn() }));
vi.mock('$lib/stores/pins.svelte', async (orig) => ({
  ...(await orig<typeof import('$lib/stores/pins.svelte')>()),
  usePins: () => ({ pins: [] }),
}));
vi.mock('$lib/stores/scopes.svelte', async (orig) => ({
  ...(await orig<typeof import('$lib/stores/scopes.svelte')>()),
  useScopes: () => ({ recent: [], saved: [] }),
}));

import CommandPalette from './CommandPalette.svelte';

const WS = { id: 'w1', slug: 'playwright', name: 'playwright', role: 'owner' };
const EMPTY = { persons: [], organizations: [], conversations: [], venues: [], performances: [], bolos: [] };
const MIRROR = {
  ...EMPTY,
  organizations: [{ workspace_id: 'w1', id: 'o1', slug: 'mirror-sala', name: 'Mirror Sala' }],
  conversations: [{ workspace_id: 'w1', id: 'c1', title: 'Mirror Sala · Girona', project_name: 'ZZZ' }],
  bolos: [{ workspace_id: 'w1', id: 'b1', project_id: 'p1', venue_name: 'Mirror Sala', city: 'Girona', project_name: 'ZZZ' }],
};

function respond(url: string): unknown {
  if (url.startsWith('/api/workspaces')) return { items: [WS] };
  if (url.startsWith('/api/search')) return /q=Mir/i.test(url) ? MIRROR : EMPTY;
  return { items: [] };
}

function mount(open = true) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(CommandPalette, {
    props: { open, mode: 'search', onApplyScope: vi.fn(), onPickAction: vi.fn(), onCreate: vi.fn() },
    context: new Map([['$$_queryClient', client]]),
  });
}

describe('CommandPalette: la búsqueda', () => {
  // A desk, not a phone: the palette asks (ADR-305: on a phone it opens at the foot).
  const realMatch = window.matchMedia;
  // jsdom has no top layer: the palette's <dialog> (ADR-305) just opens, and,
  // as the browser's focusing steps do, takes the focus to its first control.
  // Without that the stub hid the red of 29-11: the opener was read after
  // `showModal` had already moved the focus, and Esc left it on <body>.
  const proto = HTMLDialogElement.prototype as { showModal?: () => void };
  const realShowModal = proto.showModal;
  beforeEach(() => {
    proto.showModal = function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
      this.querySelector<HTMLElement>('input, button, [tabindex]')?.focus();
    };
    window.matchMedia = ((q: string) => ({
      matches: false,
      media: q,
      addEventListener: () => {},
      removeEventListener: () => {},
    })) as unknown as typeof window.matchMedia;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.pathname + input.search : input.url;
        return new Response(JSON.stringify(respond(url)), { status: 200, headers: { 'content-type': 'application/json' } });
      }),
    );
  });
  afterEach(() => {
    window.matchMedia = realMatch;
    proto.showModal = realShowModal;
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
  });

  async function type(input: HTMLInputElement, text: string) {
    for (let i = 1; i <= text.length; i++) {
      await fireEvent.input(input, { target: { value: text.slice(0, i) } });
      await new Promise((r) => setTimeout(r, 40));
    }
  }

  it('sin resultados lo dice, aunque se pueda crear con lo escrito', async () => {
    const { container } = mount();
    const input = container.querySelector<HTMLInputElement>('.cmdk input')!;
    await waitFor(() => expect(fetch).toHaveBeenCalledWith(expect.stringContaining('/api/workspaces'), expect.anything()));
    await type(input, 'qqqxxyy');
    await waitFor(() => expect(container.querySelector('.cmdk__empty')).not.toBeNull(), { timeout: 3000 });
    // «Crear» stays, after the line that says nothing exists.
    expect(container.textContent).toMatch(/qqqxxyy/);
  });

  it('con resultados no dice que no hay', async () => {
    const { container } = mount();
    const input = container.querySelector<HTMLInputElement>('.cmdk input')!;
    await waitFor(() => expect(fetch).toHaveBeenCalledWith(expect.stringContaining('/api/workspaces'), expect.anything()));
    await type(input, 'Mirror');
    await waitFor(() => expect(container.textContent).toContain('Mirror Sala · Girona'), { timeout: 3000 });
    expect(container.querySelector('.cmdk__empty')).toBeNull();
  });

  it('Esc devuelve el foco a lo que la abrió', async () => {
    const opener = document.createElement('button');
    opener.textContent = 'Buscar';
    document.body.appendChild(opener);
    opener.focus();
    const r = mount(false);
    await r.rerender({ open: true });
    await waitFor(() => expect(document.activeElement?.closest('.cmdk')).not.toBeNull());
    await fireEvent.keyDown(window, { key: 'Escape' });
    flushSync();
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });
});
