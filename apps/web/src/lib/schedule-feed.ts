/**
 * The running order of a performance or a date as the screens read it
 * (`GET /api/schedule/:target/:id`): one cache key for the editor
 * (`RunningOrder`), the ficha's «Sitios» and «Comer» (ADR-308: the agreed
 * meal is one of its moments).
 */

import { fetchJSON } from './api';
import type { RunningOrderTarget } from './running-order';
import type { ScheduleSlotRow } from './schedule-slot';

export type ScheduleFeed = {
  slots: ScheduleSlotRow[];
  can_edit: boolean;
  /** The order's space, venue and city: where its meal's place is looked for (ADR-308). */
  here?: { workspace_id: string; venue_id: string | null; city: string | null };
};

export function scheduleQuery(target: RunningOrderTarget, id: string, enabled = true) {
  return {
    queryKey: ['schedule', target, id] as const,
    enabled: enabled && Boolean(id),
    queryFn: ({ signal }: { signal: AbortSignal }) => fetchJSON<ScheduleFeed>(`/api/schedule/${target}/${id}`, signal),
  };
}
