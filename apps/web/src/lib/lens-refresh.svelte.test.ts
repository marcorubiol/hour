import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { QueryClient } from '@tanstack/svelte-query';
import {
  ARRIVAL_MS,
  MARK_CAP_MS,
  MARK_MIN_MS,
  RETURN_MARGIN_MS,
  addressDoor,
  doorBack,
  holdDoor,
  lensTap,
  refreshActive,
  refreshMark,
  refreshOnReturn,
  watchReturn,
} from './lens-refresh.svelte';

describe('lensTap: touching the lens on screen (ADR-340 § 2)', () => {
  const settled = { atDoor: true, scrollY: 0, sinceArrival: 5_000 };
  it('at its door and at the top, refreshes', () => expect(lensTap(settled)).toBe('refresh'));
  it('at its door, scrolled down, goes up first', () => expect(lensTap({ ...settled, scrollY: 600 })).toBe('up'));
  it('something open over its door (a day, a record, Envíos), closes it first', () =>
    expect(lensTap({ ...settled, atDoor: false, scrollY: 600 })).toBe('door'));
  it('a touch just after arriving (a double tap) does nothing', () =>
    expect(lensTap({ ...settled, sinceArrival: ARRIVAL_MS - 1 })).toBe('none'));
  it('a stuck header’s sub-pixel tuck is still the top', () => expect(lensTap({ ...settled, scrollY: 2 })).toBe('refresh'));
});

describe('the door: what is open over a lens (233, second round)', () => {
  const at = (path: string) => new URL(`https://zerotour.test${path}`);
  it('a bare lens, or one under a scope, is at its door', () => {
    expect(addressDoor('desk', at('/app/today'))).toBeNull();
    expect(addressDoor('books', at('/app/books?scope=s:cia'))).toBeNull();
  });
  it('the Planner’s chosen drawing and its dials are its door: touching the lens never changes the drawing', () => {
    expect(addressDoor('planner', at('/app/planner?view=agenda'))).toBeNull();
    expect(addressDoor('planner', at('/app/planner?view=board&lanes=person&scope=s:cia'))).toBeNull();
    expect(addressDoor('planner', at('/app/planner?view=month&ym=2026-12&d=2026-12-19'))).toBeNull();
  });
  it('anything else in the address is open over the door, and the door keeps the scope', () => {
    expect(addressDoor('conversations', at('/app/conversations?view=envios&scope=s:cia'))).toBe('/app/conversations?scope=s%3Acia');
    expect(addressDoor('books', at('/app/books?peek=bolo/1'))).toBe('/app/books');
    expect(addressDoor('planner', at('/app/planner?view=agenda&peek=date/1'))).toBe('/app/planner?view=agenda');
  });
  it('what the page holds open (a day in place) closes before the address is looked at', () => {
    const back = vi.fn();
    let open = true;
    const stop = holdDoor({ away: () => open, back });
    const go = vi.fn();
    doorBack('planner', at('/app/planner?view=agenda&d=2026-12-19'), go)?.();
    expect(back).toHaveBeenCalledOnce();
    open = false;
    expect(doorBack('planner', at('/app/planner?view=agenda'), go)).toBeNull();
    stop();
    doorBack('conversations', at('/app/conversations?view=envios'), go)?.();
    expect(go).toHaveBeenCalledWith('/app/conversations');
  });
});

describe('refreshOnReturn: the margin (ADR-340 § 4)', () => {
  it('not within the margin of the last refresh', () => expect(refreshOnReturn(RETURN_MARGIN_MS - 1, 0)).toBe(false));
  it('past it, yes', () => expect(refreshOnReturn(RETURN_MARGIN_MS, 0)).toBe(true));
});

/** A client whose queries answer after `delay`; `fails` first tries fail, then
    (unless `retried`) the query ends in error once `delay` has passed. */
function fakeClient(status: 'success' | 'error' = 'success', delay = 0, { failAt = -1 }: { failAt?: number } = {}) {
  const query = { state: { status: 'success' as string, fetchFailureCount: 0 } };
  let listener = () => {};
  const refetchQueries = vi.fn(() => {
    query.state.fetchFailureCount = 0;
    if (failAt >= 0)
      setTimeout(() => {
        query.state.fetchFailureCount = 1;
        listener();
      }, failAt);
    return new Promise<void>((r) =>
      setTimeout(() => {
        query.state.status = status;
        if (status === 'success') query.state.fetchFailureCount = 0;
        r();
      }, delay),
    );
  });
  const client = {
    refetchQueries,
    getQueryCache: () => ({
      findAll: () => [query],
      subscribe: (l: () => void) => {
        listener = l;
        return () => (listener = () => {});
      },
    }),
  } as unknown as QueryClient;
  return { client, refetchQueries };
}

describe('refreshActive', () => {
  let now = 0;
  beforeEach(() => {
    vi.useFakeTimers();
    now = 1_000_000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('loud: asks every active query again, shows the mark no longer than its cap, and says it', async () => {
    const { client, refetchQueries } = fakeClient('success', 5_000);
    const p = refreshActive(client, 'es', true);
    expect(refetchQueries).toHaveBeenCalledWith({ type: 'active' }, { cancelRefetch: true });
    expect(refreshMark.on).toBe(true);
    expect(refreshMark.said).toBe('Actualizando…');
    await vi.advanceTimersByTimeAsync(MARK_CAP_MS);
    expect(refreshMark.on).toBe(false);
    await vi.advanceTimersByTimeAsync(5_000);
    await p;
    expect(refreshMark.said).toBe('Actualizado');
  });

  it('a quick answer still shows the mark for its minimum', async () => {
    const { client } = fakeClient('success', 10);
    const p = refreshActive(client, 'es', true);
    await vi.advanceTimersByTimeAsync(MARK_MIN_MS - 1);
    expect(refreshMark.on).toBe(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(refreshMark.on).toBe(false);
    await p;
  });

  it('says it failed when an answer failed', async () => {
    const { client } = fakeClient('error');
    const p = refreshActive(client, 'es', true);
    await vi.advanceTimersByTimeAsync(MARK_CAP_MS);
    await p;
    expect(refreshMark.said).toBe('No se ha podido actualizar');
  });

  it('a failure is said when it is known, not after the retries (Neon F2)', async () => {
    // The first try fails at 80 ms; TanStack's retries would end at 7 s.
    const { client } = fakeClient('error', 7_000, { failAt: 80 });
    const p = refreshActive(client, 'es', true);
    await vi.advanceTimersByTimeAsync(MARK_MIN_MS);
    expect(refreshMark.on).toBe(false);
    expect(refreshMark.said).toBe('No se ha podido actualizar');
    await vi.advanceTimersByTimeAsync(7_000);
    await p;
    expect(refreshMark.said).toBe('No se ha podido actualizar');
  });

  it('a retry that saves it has the last word', async () => {
    const { client } = fakeClient('success', 3_000, { failAt: 80 });
    const p = refreshActive(client, 'es', true);
    await vi.advanceTimersByTimeAsync(MARK_MIN_MS);
    expect(refreshMark.said).toBe('No se ha podido actualizar');
    await vi.advanceTimersByTimeAsync(3_000);
    await p;
    expect(refreshMark.said).toBe('Actualizado');
  });

  it('a second touch while one runs asks nothing more', async () => {
    const { client, refetchQueries } = fakeClient('success', 100);
    const a = refreshActive(client, 'es', true);
    const b = refreshActive(client, 'es', true);
    expect(refetchQueries).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(MARK_CAP_MS);
    await Promise.all([a, b]);
  });

  it('coming back refreshes quietly, only past the margin, and never asks twice what is already asking', async () => {
    const { client, refetchQueries } = fakeClient();
    const stop = watchReturn(client, 'es');
    const visible = () => document.dispatchEvent(new Event('visibilitychange'));
    // A refresh just happened (the tests above): within the margin, nothing.
    const first = refreshActive(client, 'es', false);
    await vi.advanceTimersByTimeAsync(0);
    await first;
    refetchQueries.mockClear();
    now += RETURN_MARGIN_MS - 1;
    visible();
    expect(refetchQueries).not.toHaveBeenCalled();
    now += 1;
    refreshMark.said = '';
    visible();
    expect(refetchQueries).toHaveBeenCalledWith({ type: 'active' }, { cancelRefetch: false });
    expect(refreshMark.on).toBe(false);
    await vi.advanceTimersByTimeAsync(0);
    expect(refreshMark.said).toBe('');
    stop();
  });
});
