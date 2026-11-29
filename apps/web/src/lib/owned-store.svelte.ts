/**
 * A store read from a getter, held by the component that makes it: what
 * `toStore` from `svelte/store` is, except that its effect is the
 * component's and dies with it.
 *
 * WHY NOT `toStore`. Its effect is an `effect_root`, owned by nobody, that
 * lives while someone is subscribed. svelte-query's `createQuery` subscribes
 * to its options store and never lets go, so a query's `toStore` getter goes
 * on running after its component is gone, every time what it reads changes
 * (the address, the clock), and reads deriveds that died with the component:
 * Svelte's `derived_inert`, ten of them on leaving Hoy (the audit of 29-11),
 * and stale options pushed into a dead observer. Here the getter is read by
 * the component's own `$effect.pre`, which runs when `toStore`'s did (before
 * the template) and is destroyed with the rest of the component.
 *
 * Called where `toStore` is: while a component (or a factory it calls) is
 * being set up.
 */
import { untrack } from 'svelte';
import { writable, type Readable } from 'svelte/store';

export function ownedStore<T>(get: () => T): Readable<T> {
  const store = writable(untrack(get));
  $effect.pre(() => {
    store.set(get());
  });
  return { subscribe: store.subscribe };
}
