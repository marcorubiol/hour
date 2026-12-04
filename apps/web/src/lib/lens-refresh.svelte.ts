/**
 * REFRESHING IS TOUCHING THE LENS YOU ARE ON (ADR-340 § 2 to 4, tarea 233).
 * The frame's pull (24-10) is gone: one way to refresh, the same in the four
 * lenses, on a phone and on a desk. Touching the lens on screen asks again
 * for what is on screen (not a reload: what is drawn stays while the answers
 * land), marks the lens touched from `MARK_MIN_MS` to `MARK_CAP_MS` and says
 * what happened.
 *
 * Touching it already did something, and that stays (tarea 233):
 * 1. if something is open over the lens's door (a day or a record open, a
 *    filter in the address, Envíos over the chats, Season over the drawing),
 *    it closes it, which is seen;
 * 2. at its door but not at the top, it goes up;
 * 3. at its door and at the top, it refreshes.
 * The drawing chosen in the Planner (Agenda, Mes, Tablero) is its door for
 * whoever chose it: touching the lens never changes it (233, second round).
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

/** What in a lens's address is where it lives, not something open over it:
    the scope (every lens; it is the frame's), and in the Planner the drawing
    with its dials and the day open in place (the page closes that one itself,
    `holdDoor`). */
const STAYS: Record<string, readonly string[]> = { planner: ['view', 'lanes', 'ym', 'd'] };

/** The lens's door when its address has something open over it, else null. */
export function addressDoor(lens: string, url: URL): string | null {
  const keep = ['scope', ...(STAYS[lens] ?? [])];
  const door = new URL(url);
  for (const k of [...door.searchParams.keys()]) if (!keep.includes(k)) door.searchParams.delete(k);
  door.hash = '';
  return door.href === url.href ? null : door.pathname + door.search;
}

/** What a page opens over its own door without saying it in the address
    (the Planner: a day open in place, Season over the drawing). */
interface PageDoor {
  away: () => boolean;
  back: () => void;
}
let pageDoor: PageDoor | null = null;
/** The page on screen tells the lens what it holds open; returns the cleanup. */
export function holdDoor(d: PageDoor): () => void {
  pageDoor = d;
  return () => {
    if (pageDoor === d) pageDoor = null;
  };
}
/** Something open over the lens's door: how to close it, else null. */
export function doorBack(lens: string, url: URL, go: (href: string) => void): (() => void) | null {
  if (pageDoor?.away()) return pageDoor.back;
  const href = addressDoor(lens, url);
  return href ? () => go(href) : null;
}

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

/** What the lens touched draws and says (`LensSwitcher.svelte`). */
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
    if (!loud) return void (await done);
    const cache = client.getQueryCache();
    // A failure is known at its first try, not after TanStack's retries (~7 s).
    const failing = () => cache.findAll({ type: 'active' }).some((q) => q.state.fetchFailureCount > 0);
    let off = () => {};
    const failed = new Promise<void>((r) => {
      off = cache.subscribe(() => failing() && r());
    });
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    await Promise.race([Promise.all([Promise.race([done, failed]), wait(MARK_MIN_MS)]), wait(MARK_CAP_MS)]);
    off();
    refreshMark.on = false;
    if (failing()) refreshMark.said = t('refresh.failed', locale);
    await done;
    // And the last word once every answer is in: a retry may have saved it.
    const failedAtEnd = cache.findAll({ type: 'active' }).some((q) => q.state.status === 'error');
    refreshMark.said = t(failedAtEnd ? 'refresh.failed' : 'refresh.done', locale);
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
