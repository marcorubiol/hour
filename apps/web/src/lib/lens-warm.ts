/**
 * THE OTHER SECTIONS' DATA IS ON THE DEVICE BEFORE THE FIRST TAP (20-11-2026).
 *
 * Opening Hoy read only what Hoy draws. The first tap on the Planner, on
 * Conversaciones or on Cuentas then asked for that section's own reads and
 * showed «cargando» while they came, every morning again for the Planner,
 * whose book is keyed by today. Now the frame asks for them itself, a moment
 * after the section on screen has painted: one read at a time, so it never
 * competes with what is on screen, and not at all on a line that asks to save
 * data or is too slow to spare it.
 *
 * NOTHING HERE HAS A KEY OF ITS OWN. Every read comes from the same builder
 * the section uses (`agendaFeedOptions`, `gridFeedOptions`, `decisionsFeedOptions`,
 * `conversationOverviewQueryOptions`, `conversationListQueryOptions`, `conversationFeedQueryOptions`,
 * `scopeExpensesQueryOptions`, `planAccessQueryOptions`), under the scope the
 * pins give: a warm-up under another key would be a request thrown away (it
 * was, from the stages of 28-11 to 30-11: the chats feed the lens no longer
 * paints, and Conversaciones opened waiting for two reads in a row). What
 * is warmed is what each section paints first; the rest still arrives when the
 * section opens. The device cache keeps the answers as any other
 * (`CACHE_SCHEMA` is untouched: same keys, same shapes).
 */
import type { QueryClient, QueryKey } from '@tanstack/svelte-query';
import { scopeExpensesQueryOptions } from './bolo-queries';
import { conversationFeedQueryOptions } from './conversation-feed-query';
import { conversationLensOpening, conversationListQueryOptions, conversationOverviewQueryOptions } from './conversation-list-query';
import type { OverviewResponse } from './conversation-overview';
import { defaultStage } from './conversation-stage';
import { TEAM } from './conversation-tags';
import { planAccessQueryOptions } from './plan-create';
import { PLANNER_DEFAULT_VIEW, type PlannerView } from './planner';
import {
  agendaFeedOptions,
  agendaSeedWindow,
  decisionsFeedOptions,
  gridFeedOptions,
  monthSeedWindow,
} from './planner-feeds.svelte';

/** An answer newer than this is not asked for again by the warm-up. */
export const WARM_FRESH_MS = 5 * 60_000;

interface WarmRead {
  queryKey: QueryKey;
  queryFn: (ctx: { signal: AbortSignal }) => Promise<unknown>;
  /** A read that depends on this one's answer (the stage the figures pick), asked right after it. */
  then?: (data: unknown) => WarmRead | null;
}

export interface LensWarmInput {
  /** The sections worth warming: on in the spaces on screen, and not the one on screen. */
  planner: boolean;
  conversations: boolean;
  /** Cuentas only on an explicit «yes» to reading money. */
  books: boolean;
  /** The scope's filter, as every section builds it from the pins. */
  filterIds: { projectIds: string[]; workspaceIds: string[] };
  /** The pinned lines, resolved (Conversaciones' figures and list carry them). */
  lineIds?: string[];
  /** The drawing the Planner opens in for this person; null is the default. */
  plannerView: PlannerView | null;
  now: Date;
  /** Today in the viewer's zone. */
  todayIso: string;
}

/** What to read, in order: the section most likely to be opened next first. */
export function lensWarmReads(input: LensWarmInput): WarmRead[] {
  const reads: WarmRead[] = [];
  if (input.planner) {
    const view = input.plannerView ?? PLANNER_DEFAULT_VIEW;
    const scope = { unresolved: false, ...input.filterIds };
    // Each drawing reads its own window: the book for the Agenda and the
    // Board, the run of months for the Month. Only the one the person opens
    // in is asked.
    if (view === 'agenda' || view === 'board') {
      const { from, to } = agendaSeedWindow(input.now, input.todayIso);
      const feeds = agendaFeedOptions({ from, to, ...scope });
      reads.push(feeds.performances, feeds.dates, feeds.availability);
      if (view === 'agenda') reads.push(feeds.notes);
    } else if (view === 'month') {
      const { from, to } = monthSeedWindow(input.now);
      const feeds = gridFeedOptions({ from, to, ...scope });
      reads.push(feeds.performances, feeds.dates, feeds.availability);
    }
    // What is pending a decision, whatever the drawing.
    reads.push(decisionsFeedOptions(scope, input.todayIso));
    reads.push(planAccessQueryOptions());
  }
  if (input.conversations) {
    // The stages (ADR-261): the figures, then the stage they open on, then
    // the Equipo tab's feed (its figure is on the bar).
    const lineIds = input.lineIds ?? [];
    const overview = conversationOverviewQueryOptions(input.filterIds, lineIds, null);
    reads.push({
      ...overview,
      then: (data) =>
        conversationListQueryOptions(
          conversationLensOpening(input.filterIds, lineIds, defaultStage((data as OverviewResponse | undefined)?.stages)),
          0,
        ),
    });
    reads.push(conversationFeedQueryOptions(input.filterIds, { tag: TEAM }));
  }
  if (input.books) reads.push(scopeExpensesQueryOptions(input.filterIds));
  return reads;
}

/** A line that asks to save data, or too slow to spare any: the warm-up stays out. */
export function lineSparesData(nav: { onLine?: boolean; connection?: { saveData?: boolean; effectiveType?: string } } | undefined): boolean {
  if (!nav) return true;
  if (nav.onLine === false) return false;
  const c = nav.connection;
  if (!c) return true;
  return !c.saveData && c.effectiveType !== 'slow-2g' && c.effectiveType !== '2g';
}

/**
 * Ask for each read in turn. A read that fails leaves nothing behind (an
 * error kept under the key would greet the section when it opens); one
 * already fresh is skipped. Stops as soon as `cancelled` says so.
 */
export async function warmLenses(client: QueryClient, reads: readonly WarmRead[], cancelled: () => boolean): Promise<void> {
  for (const first of reads) {
    let next: WarmRead | null = first;
    while (next) {
      if (cancelled()) return;
      const read: WarmRead = next;
      const had = client.getQueryState(read.queryKey)?.status === 'success';
      try {
        const data: unknown = await client.fetchQuery({ queryKey: read.queryKey, queryFn: read.queryFn, staleTime: WARM_FRESH_MS, retry: false });
        next = read.then ? read.then(data) : null;
      } catch {
        if (!had) client.removeQueries({ queryKey: read.queryKey, exact: true });
        next = null;
      }
    }
  }
}
