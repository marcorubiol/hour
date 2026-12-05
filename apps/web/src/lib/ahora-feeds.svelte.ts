/**
 * Ahora's reads (ADR-146): the pulse's two feeds (shared, `createPulseFeeds`)
 * plus the road sheet of each performance in the next 48 hours, under one key
 * per performance and role. The trips' stages ride on the pulse's dates feed
 * (`?stages=1`), so they cost nothing more.
 *
 * PRELOADED ON OPEN, NOT ON ENTRY (§ 3, amends ADR-144 § 6): the device cache
 * keeps only what was asked, and in a basement with no signal «asked» has to
 * have happened before. `useAhoraPreload` runs in the /app frame and asks for
 * tomorrow's road sheet whether or not Ahora is ever opened.
 *
 * THE POCKET (G5, ADR-292): with a network, the same open also asks for the
 * day's page of each performance of today and tomorrow (the record, its
 * trips, its hotel) so it opens without a signal, and keeps the viewer's own
 * tickets of those days on the phone (`$lib/pocket.svelte`, `pocketWants`),
 * dropping what is old.
 *
 * THE POCKET WAITS FOR THE SCREEN (30-11): the pocket's reads and code (the
 * day's records, a trip's overview with its pieces, the tickets) are asked
 * two seconds after the section on screen has painted, at an idle moment,
 * never during the open. Asked at the same moment as the open's own reads, the trip's
 * overview alone pulled some 350 kB of code on a 4G phone while Hoy's last
 * reads were still arriving. A basement still finds them: a phone open for
 * three seconds has asked for them.
 */
import { useQueryClient } from '@tanstack/svelte-query';
import { preloadCode } from '$app/navigation';
import { fetchJSON } from '$lib/api';
import { addDaysIso, dayKeyInTz } from '$lib/planner';
import { viewerTimeZone } from '$lib/datetime';
import { perfWorkspaceId, type DateEvent, type PerformanceEvent } from '$lib/month-events';
import type { Roadsheet } from '$lib/roadsheet';
import type { NavWorkspace } from '$lib/nav';
import { ahoraRoadsheetRole } from '$lib/ahora';
import { createPulseFeeds } from '$lib/pulse-feeds.svelte';
import { peopleOf } from '$lib/people';
import { pocketOn, prunePocket, savePocket } from '$lib/pocket.svelte';
import { pocketWants, visibleTickets } from '$lib/tickets';

/** The pocket's preload asks a page again only when it is this old (not on every pulse). */
const POCKET_PRELOAD_STALE_MS = 10 * 60_000;

export interface AhoraRoadsheet {
  roadsheet: Roadsheet;
  venue_timezone: string | null;
}

export function ahoraRoadsheetQuery(id: string, role: 'full' | 'tech_manager') {
  return {
    queryKey: ['ahora-roadsheet', id, role] as const,
    staleTime: 5 * 60_000,
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      fetchJSON<AhoraRoadsheet>(`/api/performances/${id}/roadsheet?role=${role}`, signal),
  };
}

/** The role to ask for a performance, by the viewer's role in its space. */
export function roleFor(p: PerformanceEvent, workspaces: readonly NavWorkspace[]): 'full' | 'tech_manager' {
  const ws = workspaces.find((w) => w.id === perfWorkspaceId(p));
  return ahoraRoadsheetRole(ws?.my_role);
}

/** Today and tomorrow, viewer zone: the window Ahora can show. */
export function inAhoraWindow(day: string, today: string): boolean {
  return day >= addDaysIso(today, -1) && day <= addDaysIso(today, 1);
}

/** The performance's page (`PerformanceRecord`): one key for the page and the pocket's preload. */
export function performancePageQuery<T>(ws: string, slug: string) {
  const k = { ws, slug };
  return {
    queryKey: ['performance', k] as const,
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      fetchJSON<T>(`/api/performances/${encodeURIComponent(k.slug)}?ws=${encodeURIComponent(k.ws)}`, signal),
  };
}

/** The performance's trips (`PerformanceRecord`), with their legs' tickets. */
export function performanceTripsQuery<T>(id: string) {
  return {
    queryKey: ['performance-trips', id] as const,
    retry: false,
    queryFn: ({ signal }: { signal: AbortSignal }) => fetchJSON<T>(`/api/performances/${encodeURIComponent(id)}/trips`, signal),
  };
}

/** The performance's run of the day (`PerformanceRecord`, `RunningOrder`): its slots and whether you edit it. */
export function performanceScheduleQuery<T>(id: string) {
  return {
    queryKey: ['schedule', 'performance', id] as const,
    queryFn: ({ signal }: { signal: AbortSignal }) => fetchJSON<T>(`/api/schedule/performance/${id}`, signal),
  };
}

/** Code asked once per tab: the page's and the trip's, for a basement (Neon B3). */
let codeAsked = false;

/** The pocket starts this long after the paint (the open's last reads are still arriving)… */
const POCKET_AFTER_PAINT_MS = 2_000;
/** …and then at the first idle moment, at most this much later. */
const POCKET_IDLE_TIMEOUT_MS = 2_000;

/** `fn` a while after the paint, at an idle moment; returns its cancel. */
export function whenIdle(fn: () => void): () => void {
  const g = globalThis as {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    cancelIdleCallback?: (id: number) => void;
  };
  let idle: number | null = null;
  const timer = setTimeout(() => {
    // Safari has no requestIdleCallback: the wait alone stands in.
    if (typeof g.requestIdleCallback === 'function') idle = g.requestIdleCallback(fn, { timeout: POCKET_IDLE_TIMEOUT_MS });
    else fn();
  }, POCKET_AFTER_PAINT_MS);
  return () => {
    clearTimeout(timer);
    if (idle !== null) g.cancelIdleCallback?.(idle);
  };
}

/**
 * Call synchronously from the /app frame's init. `ready` says the session is
 * known (the feeds wait for it); `painted`, that the section on screen has
 * drawn: the pocket waits for it (and for an idle moment).
 */
export function useAhoraPreload(today: () => string, painted: () => boolean = () => true, ready: () => boolean = () => true) {
  const queryClient = useQueryClient();
  const feeds = createPulseFeeds(today, ready);
  // Ahora's road sheets (ADR-146) and the pocket (G5): after the paint, at an
  // idle moment. The road sheets went with the feeds, in the middle of the
  // open's own reads (30-11); a phone open three seconds has them all the same.
  $effect(() => {
    if (!feeds.settled || !painted()) return;
    const day = today();
    const performances = feeds.performances;
    const dates = feeds.dates;
    const workspaces = feeds.workspaces;
    const personId = feeds.personId ?? null;
    return whenIdle(() => {
      for (const p of performances) {
        if (p.status === 'cancelled' || !inAhoraWindow(p.performed_at.slice(0, 10), day)) continue;
        void queryClient.prefetchQuery(ahoraRoadsheetQuery(p.id, roleFor(p, workspaces)));
      }
      fillPocket(queryClient, { day, performances, dates, workspaces, personId });
    });
  });
}

function fillPocket(
  queryClient: ReturnType<typeof useQueryClient>,
  feeds: {
    day: string;
    performances: readonly PerformanceEvent[];
    dates: readonly DateEvent[];
    workspaces: readonly NavWorkspace[];
    personId: string | null;
  },
) {
  const day = feeds.day;
  const online = typeof navigator === 'undefined' || navigator.onLine;
  for (const p of feeds.performances) {
    if (p.status === 'cancelled' || !inAhoraWindow(p.performed_at.slice(0, 10), day)) continue;
    if (!online || p.performed_at.slice(0, 10) < day) continue;
    // The day's page, ready for a basement (G5): the record, its trips, its
    // hotel. Asked again only when ten minutes old, not on every pulse (M7).
    const fresh = { staleTime: POCKET_PRELOAD_STALE_MS };
    const ws = feeds.workspaces.find((w) => w.id === perfWorkspaceId(p))?.slug;
    if (ws && p.slug) {
      void queryClient.prefetchQuery({ ...performancePageQuery(ws, p.slug), ...fresh });
      // The page's code too: without a network a page whose code never came cannot open (Neon B3).
      void preloadCode(`/app/${ws}/performance/${p.slug}`).catch(() => {});
    }
    void queryClient.prefetchQuery({ ...performanceTripsQuery(p.id), ...fresh });
    void queryClient.prefetchQuery({ ...performanceScheduleQuery(p.id), ...fresh });
    // `staysOfDayQuery` of StayBlock (same key and address; not imported: it would bring the component into the frame).
    const pid = p.project?.id;
    const pday = p.performed_at.slice(0, 10);
    if (pid)
      void queryClient.prefetchQuery({
        queryKey: ['stays', 'day', pid, pday] as const,
        ...fresh,
        queryFn: ({ signal }: { signal: AbortSignal }) => fetchJSON(`/api/stays?project_ids=${pid}&from=${pday}&to=${pday}`, signal),
      });
  }
  // Today's and tomorrow's trips open in a peek: their answers, and its code once.
  const tripsNear = feeds.dates.filter((d) => d.kind === 'travel_day' && inAhoraWindow(dayKeyInTz(d.starts_at, viewerTimeZone()), day));
  if (online)
    for (const d of tripsNear) {
      void queryClient.prefetchQuery({
        queryKey: ['planner-dates', 'one', d.id] as const,
        staleTime: POCKET_PRELOAD_STALE_MS,
        queryFn: ({ signal }: { signal: AbortSignal }) => fetchJSON(`/api/dates/${encodeURIComponent(d.id)}`, signal),
      });
      // `stagesQuery` of TravelStages (same key and address; not imported: it would bring the component into the frame).
      void queryClient.prefetchQuery({
        queryKey: ['travel-stages', d.id] as const,
        staleTime: POCKET_PRELOAD_STALE_MS,
        queryFn: ({ signal }: { signal: AbortSignal }) => fetchJSON(`/api/dates/${d.id}/stages`, signal),
      });
    }
  // The trip's overview opens in a peek: its code, once, when a trip is near
  // (any trip in the feed brought it, 30-11).
  if (online && !codeAsked && tripsNear.length > 0) {
    codeAsked = true;
    void import('$lib/components/record/DateRecord.svelte').catch(() => (codeAsked = false));
  }
  if (!online || !pocketOn()) return;
  // Your tickets of today and tomorrow, in the pocket before the platform.
  const days = [day, addDaysIso(day, 1)];
  const trips = feeds.dates
    .filter((d) => d.kind === 'travel_day' && d.status !== 'cancelled')
    .map((d) => ({ day: dayKeyInTz(d.starts_at, viewerTimeZone()), goingIds: peopleOf({ commitments: d.commitments }).personIds, stages: d.stages ?? [] }));
  const wants = pocketWants(trips, feeds.personId, days);
  // A ticket no longer visible (taken off, or hung on the wrong person) leaves the phone (M2).
  const visible = visibleTickets(trips);
  void (async () => {
    await prunePocket(day, visible);
    for (const w of wants) await savePocket(w.url, w.day);
  })();
}
