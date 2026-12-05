/**
 * The pulse's feeds (ADR-096), out of the rail so the Desk's «lo siguiente»
 * (ADR-117) reads the SAME rows from the SAME cache: one truth about what
 * comes next, drawn twice, never fetched twice.
 *
 * Today forward for performances (with rosters: the person axis needs them),
 * dates from two weeks back (a residency that began last week is still on),
 * and the person axis (the team feed: whose project a row is) only for a
 * login that IS a person. Call it synchronously from component init; `today` is a getter so
 * the keys follow the clock across midnight.
 *
 * `ready` holds the reads until the session is known (the /app frame's
 * `authChecked`): asked from the frame's init they left before the session
 * probe and the device cache, and came back 401 to be asked again alongside
 * `/api/bootstrap` (Neon, 30-11). Inside the frame's children it is true.
 */
import { createQuery, useQueryClient } from '@tanstack/svelte-query';
import { page } from '$app/state';
import { fromStore } from 'svelte/store';
import { ownedStore } from '$lib/owned-store.svelte';
import { fetchJSON } from '$lib/api';
import { newestUnder } from '$lib/offline/query-cache';
import { bookingModeOf } from '$lib/booking-mode';
import { dualTime } from '$lib/datetime';
import { peekHref } from '$lib/peek';
import {
  dateSlip,
  performanceSlip,
  type DateEvent,
  type PerformanceEvent,
  type Slip,
  type SlipContext,
  type SlipKind,
} from '$lib/month-events';
import { meQueryOptions, teamQueryOptions, workspacesQueryOptions } from '$lib/nav-queries';
import { buildPersonAttribution } from '$lib/people';
import { viewScopeIndex } from '$lib/view-scope';
import { plannerDayHref } from '$lib/planner';
import { lensOn } from '$lib/lenses.svelte';
import type { PulseRef } from '$lib/pulse';
import type { NavWorkspace } from '$lib/nav';

const DAY_MS = 86_400_000;

/** A failed side feed reads as empty; only a lost session propagates. */
async function soft<T>(load: () => Promise<{ items: T[] }>): Promise<{ items: T[] }> {
  try {
    return await load();
  } catch (err) {
    if (err instanceof Error && err.message === 'Unauthorized') throw err;
    return { items: [] };
  }
}

export function createPulseFeeds(today: () => string, ready: () => boolean = () => true) {
  /** `/api/dates` filters on the row's START, so the window reaches back:
      two weeks covers a residency or a tour leg. */
  const datesFrom = () =>
    new Date(Date.parse(`${today()}T00:00:00Z`) - 14 * DAY_MS).toISOString().slice(0, 10);

  const client = useQueryClient();
  const me = fromStore(createQuery(ownedStore(() => ({ ...meQueryOptions(), enabled: ready() }))));
  const ws = fromStore(createQuery(ownedStore(() => ({ ...workspacesQueryOptions(), enabled: ready() }))));
  const personId = $derived(me.current.data?.person_id ?? null);
  const workspaces = $derived<NavWorkspace[]>(ws.current.data?.items ?? []);

  // Its own key: the Desk shares `['today-performances']` without rosters,
  // and widening that URL would make every surface pay for the axis.
  const perf = fromStore(
    createQuery(
      ownedStore(() => ({
        queryKey: ['pulse-performances', today()] as const,
        enabled: ready(),
        staleTime: 5 * 60_000,
        // A new day is a new key: the last answer shows until today's lands
        // (`newestUnder`); the pulse filters by the clock, so yesterday's
        // rows already past draw nothing.
        placeholderData: (prev: { items: PerformanceEvent[] } | undefined) =>
          prev ?? newestUnder<{ items: PerformanceEvent[] }>(client, ['pulse-performances']),
        queryFn: ({ signal }: { signal: AbortSignal }) =>
          fetchJSON<{ items: PerformanceEvent[] }>(
            `/api/performances?status=any&from=${today()}&limit=200&rosters=1&notice=1&missing=1`,
            signal,
          ),
      })),
    ),
  );
  const dates = fromStore(
    createQuery(
      ownedStore(() => ({
        queryKey: ['pulse-dates', datesFrom()] as const,
        enabled: ready(),
        staleTime: 5 * 60_000,
        placeholderData: (prev: { items: DateEvent[] } | undefined) =>
          prev ?? newestUnder<{ items: DateEvent[] }>(client, ['pulse-dates']),
        // With each trip's stages (ADR-146): the pulse, «Lo siguiente» and
        // Ahora name the train at 9h12, not «viaje».
        queryFn: ({ signal }: { signal: AbortSignal }) =>
          soft(() =>
            fetchJSON<{ items: DateEvent[] }>(`/api/dates?from=${datesFrom()}&limit=200&stages=1`, signal),
          ),
      })),
    ),
  );
  const team = fromStore(
    createQuery(
      ownedStore(() =>
        teamQueryOptions(
          workspaces.map((w) => w.id),
          { enabled: Boolean(personId) },
        ),
      ),
    ),
  );
  // Each space's «lo mío / todo» (ADR-151): the pulse, Hoy and Ahora are the
  // person's own surfaces, so they read it.
  const axis = $derived(
    buildPersonAttribution({
      pinnedPersonIds: personId ? [personId] : [],
      team: team.current.data?.items ?? [],
      viewScope: viewScopeIndex(workspaces),
    }),
  );

  return {
    get personId() {
      return personId;
    },
    get workspaces() {
      return workspaces;
    },
    get performances(): PerformanceEvent[] {
      return perf.current.data?.items ?? [];
    },
    get dates(): DateEvent[] {
      return dates.current.data?.items ?? [];
    },
    get axis() {
      return axis;
    },
    /** Nothing has landed yet: draw the frame, claim nothing. */
    get settled() {
      return perf.current.isSuccess && dates.current.isSuccess;
    },
    get errored() {
      return perf.current.isError;
    },
    /** When the older of the two feeds last answered (ms; 0 = never). */
    get updatedAt() {
      return Math.min(perf.current.dataUpdatedAt || 0, dates.current.dataUpdatedAt || 0);
    },
    /** The axis has its inputs: until then it is inactive and would let every
        show speak, so a surface that names YOUR shows waits for this. */
    get axisSettled() {
      return !personId || team.current.isSuccess;
    },
  };
}

/** The slip context every pulse drawing uses: the planner's clock, venue-first. */
export function pulseSlipContext(
  workspaces: readonly NavWorkspace[],
  viewerTz: string,
  kindLabel: (kind: SlipKind) => string,
): SlipContext {
  return {
    workspaceSlug: workspaces[0]?.slug ?? '',
    workspaceSlugById: new Map(workspaces.map((w) => [w.id, w.slug])),
    workspaceTzById: new Map(workspaces.map((w) => [w.id, w.timezone])),
    workspaceModeById: new Map(workspaces.map((w) => [w.id, bookingModeOf(w)])),
    viewerTz,
    kindLabel,
    dualTime,
  };
}

/**
 * The slip of a pulse row.
 *
 * A DATE HAS NO PAGE, BUT IT HAS A PASE (ADR-223, «tocas una cosa, se abre su
 * pase»): `dateSlip` returns `href: null` correctly (on the month and the
 * diary a date opens its edit dialog, and those views own that dialog). The
 * rail and the Desk do not, so a date opens its vistazo over the page you are
 * on (`?peek=date/<id>`), with or without the Planner lens: the feed only
 * carries the dates the person can read. Without a current address (a render
 * outside the app) it falls back to the day in the Planner, as before.
 */
export function pulseSlip(ref: PulseRef, day: string, ctx: SlipContext): Slip {
  if (ref.of === 'performance') return performanceSlip(ref.row as PerformanceEvent, ctx);
  const slip = dateSlip(ref.row as DateEvent, ctx);
  let here: URL | null = null;
  try {
    here = page.url;
  } catch {
    here = null;
  }
  if (here) return { ...slip, href: peekHref({ kind: 'date', id: ref.row.id }, here) };
  return { ...slip, href: lensOn('planner') ? plannerDayHref('day', day) : null };
}
