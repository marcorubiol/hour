/**
 * The stops as the screens read them (ADR-293).
 *
 * `placeDisplayQuery`: the fresh words of the stops on screen whose provider
 * Zerø Tour may not keep them for (Google's),
 * for the session only (`persist: false`): Google's terms do not let Zerø Tour
 * keep them on the device. `dayStopsQuery`: the stops without a leg (a
 * performance's, your own day's); only ids and the person's words, so the
 * device may keep them.
 */

import type { QueryClient } from '@tanstack/svelte-query';
import { fetchJSON } from './api';
import { invalidateDateFeeds } from './date';
import { needsLookup, placeKey, type PlaceDisplay, type TravelStop } from './travel-stop';

export interface PlaceDisplayAnswer {
  /** By «provider:ref» (`placeKey`): only the places a provider answered. */
  items: Record<string, PlaceDisplay>;
}

/** The fresh words of the stops whose words are not kept (Google's), one ask for all of them. */
export function placeDisplayQuery(workspaceId: string | null | undefined, stops: readonly Pick<TravelStop, 'place_provider' | 'place_ref'>[], lang: string) {
  const keys = [...new Set(stops.filter(needsLookup).map((s) => placeKey(s.place_provider!, s.place_ref!)))].sort();
  const where = new URLSearchParams({ workspace_id: workspaceId ?? '', refs: keys.join(','), lang });
  return {
    queryKey: ['place-display', where.toString()] as const,
    enabled: Boolean(workspaceId) && keys.length > 0,
    staleTime: 30 * 60_000,
    retry: false,
    meta: { persist: false },
    queryFn: ({ signal }: { signal: AbortSignal }) => fetchJSON<PlaceDisplayAnswer>(`/api/maps/place?${where}`, signal),
  };
}

export function dayStopsQuery(workspaceIds: readonly string[], q: { day?: string | null; performanceId?: string | null }, enabled = true) {
  const ids = [...new Set(workspaceIds)].sort();
  const where = new URLSearchParams({ workspace_ids: ids.join(',') });
  if (q.day) where.set('day', q.day);
  if (q.performanceId) where.set('performance_id', q.performanceId);
  return {
    queryKey: ['travel-stops', where.toString()] as const,
    enabled: enabled && ids.length > 0 && Boolean(q.day || q.performanceId),
    staleTime: 60_000,
    queryFn: ({ signal }: { signal: AbortSignal }) => fetchJSON<{ items: TravelStop[] }>(`/api/travel-stops?${where}`, signal),
  };
}

/** After a stop is put, changed or taken off: every read that carries one. */
export function refreshStops(client: QueryClient): void {
  invalidateDateFeeds(client);
  void client.invalidateQueries({ queryKey: ['pulse-dates'] });
  void client.invalidateQueries({ queryKey: ['travel-stages'] });
  void client.invalidateQueries({ queryKey: ['travel-stops'] });
  void client.invalidateQueries({ queryKey: ['performance-trips'] });
}
