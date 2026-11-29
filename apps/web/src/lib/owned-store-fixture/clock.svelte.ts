import type { Readable } from 'svelte/store';

/** A value that outlives the probe, as `page.url` or the clock outlive a lens. */
export const clock = $state({ now: 1, shown: true });

/** The store maker under test (not state: the probe reads it once, at set-up). */
export const probe: { makeStore: <T>(get: () => T) => Readable<T> } = {
  makeStore: () => {
    throw new Error('set probe.makeStore');
  },
};
