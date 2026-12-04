/**
 * REFRESHING IS TOUCHING THE LENS YOU ARE ON (ADR-340 § 2 to 4, tarea 233).
 * The frame's pull (24-10) is gone: one way to refresh, the same in the four
 * lenses, on a phone and on a desk. Touching the lens on screen asks again
 * for what is on screen (not a reload: what is drawn stays while the answers
 * land), shows the mark from `MARK_MIN_MS` to `MARK_CAP_MS` and says what
 * happened.
 *
 * Touching it already did something, and that stays (decided in tarea 233):
 * 1. if the lens is not where its own door leaves it (another view, a day
 *    or a record open, a filter in the address), it goes back there, as it
 *    always did;
 * 2. at its door but not at the top, it goes up;
 * 3. at its door and at the top, it refreshes.
 * A touch that lands just after arriving (the second of a double tap) does
 * nothing: arriving at a lens never refreshes it.
 *
 * And the app refreshes by itself when it is looked at again (a tab, the
 * installed app on a phone), once `RETURN_MARGIN_MS` have passed since the
 * last refresh. TanStack already refetches on return what is past its
 * `staleTime` (30 s by default, `routes/+layout.svelte`); what it skips is
 * what has a longer one (5 to 30 minutes: money, pulse, places), and that is
 * what this adds.
 */
import type { QueryClient } from '@tanstack/svelte-query';
import { t, type Locale } from '$lib/i18n';

/** The longest the mark stays (19-11): Hoy's slowest read held the ring for
    seconds and the refresh felt stuck. The answers keep landing after it goes. */
export const MARK_CAP_MS = 1_200;
/** And the shortest: a touch answered in 80 ms still shows that it was heard. */
export const MARK_MIN_MS = 600;
/** Coming back to the app refreshes only this long after the last refresh. */
export const RETURN_MARGIN_MS = 60_000;
/** A touch this soon after arriving at a lens is the end of the trip, not a refresh. */
export const ARRIVAL_MS = 800;
/** Within this of the top is the top (a sub-pixel, a stuck header's tuck). */
export const TOP_SLOP_PX = 4;

export type LensTap = 'door' | 'up' | 'refresh' | 'none';

/** What a touch on the lens on screen does (the ladder above). */
export function lensTap(a: { atDoor: boolean; scrollY: number; sinceArrival: number }): LensTap {
  if (a.sinceArrival < ARRIVAL_MS) return 'none';
  if (!a.atDoor) return 'door';
  if (a.scrollY > TOP_SLOP_PX) return 'up';
  return 'refresh';
}

/** Whether coming back to the app refreshes: the margin since the last refresh has passed. */
export function refreshOnReturn(now: number, lastRefresh: number, margin = RETURN_MARGIN_MS): boolean {
  return now - lastRefresh >= margin;
}

/** What the frame draws and says (`RefreshMark.svelte`). */
export const refreshMark = $state({ on: false, said: '' });

let lastRefresh = typeof performance !== 'undefined' ? performance.now() : 0;
let running: Promise<void> | null = null;

/** Ask again for every query on screen; `loud` shows the mark and says it. */
export function refreshActive(client: QueryClient, locale: Locale, loud: boolean): Promise<void> {
  if (running) return running;
  lastRefresh = performance.now();
  running = (async () => {
    if (loud) {
      refreshMark.on = true;
      refreshMark.said = t('refresh.running', locale);
    }
    // A query already asking (TanStack's own return refetch) is not asked twice.
    const done = client.refetchQueries({ type: 'active' }, { cancelRefetch: loud });
    if (loud) {
      const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
      await Promise.race([Promise.all([done, wait(MARK_MIN_MS)]), wait(MARK_CAP_MS)]);
      refreshMark.on = false;
    }
    await done;
    if (!loud) return;
    // What happened is said once every answer is in, mark gone or not.
    const failed = client
      .getQueryCache()
      .findAll({ type: 'active' })
      .some((q) => q.state.status === 'error');
    refreshMark.said = t(failed ? 'refresh.failed' : 'refresh.done', locale);
  })().finally(() => {
    running = null;
  });
  return running;
}

/** Refresh quietly when the page is looked at again, past the margin. Returns the cleanup. */
export function watchReturn(client: QueryClient, locale: Locale): () => void {
  const onVisible = () => {
    if (document.visibilityState !== 'visible') return;
    if (refreshOnReturn(performance.now(), lastRefresh)) void refreshActive(client, locale, false);
  };
  document.addEventListener('visibilitychange', onVisible);
  return () => document.removeEventListener('visibilitychange', onVisible);
}
