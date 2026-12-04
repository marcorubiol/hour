import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { QueryClient } from '@tanstack/svelte-query';
import { ARRIVAL_MS, MARK_CAP_MS, MARK_MIN_MS, RETURN_MARGIN_MS, lensTap, refreshActive, refreshMark, refreshOnReturn, watchReturn } from './lens-refresh.svelte';

describe('lensTap: touching the lens on screen (ADR-340 § 2)', () => {
  const settled = { atDoor: true, scrollY: 0, sinceArrival: 5_000 };
  it('at its door and at the top, refreshes', () => expect(lensTap(settled)).toBe('refresh'));
  it('at its door, scrolled down, goes up first', () => expect(lensTap({ ...settled, scrollY: 600 })).toBe('up'));
  it('moved off its door (a view, a day, a filter), goes back there as it always did', () =>
    expect(lensTap({ ...settled, atDoor: false, scrollY: 600 })).toBe('door'));
  it('a touch just after arriving (a double tap) does nothing', () =>
    expect(lensTap({ ...settled, sinceArrival: ARRIVAL_MS - 1 })).toBe('none'));
  it('a stuck header’s sub-pixel tuck is still the top', () => expect(lensTap({ ...settled, scrollY: 2 })).toBe('refresh'));
});

describe('refreshOnReturn: the margin (ADR-340 § 4)', () => {
  it('not within the margin of the last refresh', () => expect(refreshOnReturn(RETURN_MARGIN_MS - 1, 0)).toBe(false));
  it('past it, yes', () => expect(refreshOnReturn(RETURN_MARGIN_MS, 0)).toBe(true));
});

function fakeClient(status: 'success' | 'error' = 'success', delay = 0) {
  const refetchQueries = vi.fn(() => new Promise<void>((r) => setTimeout(r, delay)));
  const client = {
    refetchQueries,
    getQueryCache: () => ({ findAll: () => [{ state: { status } }] }),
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
