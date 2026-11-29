/**
 * The options of a query die with their component (the audit of 29-11:
 * leaving Hoy wrote ten `derived_inert` in the console). svelte-query's
 * `createQuery` subscribes to its options store and never lets go, so a
 * `toStore` getter (its own `effect_root`, owned by nobody) keeps reading a
 * dead component's deriveds every time what they read changes. `ownedStore`
 * is the same store, held by the component's own effect.
 */
import { QueryClient } from '@tanstack/svelte-query';
import { render } from '@testing-library/svelte';
import { flushSync } from 'svelte';
import { toStore } from 'svelte/store';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Host from './owned-store-fixture/Host.svelte';
import { clock, probe } from './owned-store-fixture/clock.svelte';
import { ownedStore } from './owned-store.svelte';

async function leaveAndTick(makeStore: <T>(get: () => T) => import('svelte/store').Readable<T>) {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  probe.makeStore = makeStore;
  clock.now = 1;
  clock.shown = true;
  const client = new QueryClient();
  render(Host, { context: new Map([['$$_queryClient', client]]) });
  flushSync();
  // The lens is left; what its deriveds read goes on changing.
  clock.shown = false;
  flushSync();
  clock.now = 2;
  flushSync();
  const inert = warn.mock.calls.filter((c) => String(c[0]).includes('derived_inert'));
  warn.mockRestore();
  return inert.length;
}

describe('ownedStore: the options of a query die with their component', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });
  // This order on purpose: `toStore`'s root is never let go, so after its
  // case it would go on warning in every case that follows.
  it('ownedStore does not read a component after it is gone', async () => {
    expect(await leaveAndTick(ownedStore)).toBe(0);
  });
  it('toStore does (why ownedStore exists)', async () => {
    expect(await leaveAndTick(toStore)).toBeGreaterThan(0);
  });
});
