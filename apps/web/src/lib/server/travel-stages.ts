/**
 * The server half of the stages endpoints (`/api/dates/[id]/stages`):
 * reading a trip's stages and putting one where its departure says.
 *
 * The RPCs (ADR-097) append a new stage at the end and never reorder on
 * their own. The screen's law is the running order's: a line lands where its
 * hour says. So after a write, the endpoint asks `placeStage` and, only if
 * the order changes, sends the whole list to `reorder_travel_stages`.
 */

import { pgGet, pgPatch, pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { STAGE_SELECT, placeStage, sameOrder, tripSpanPatch, type TravelStageRow } from '$lib/travel-stage';
import { dayKeyInTz } from '$lib/planner';
import { json } from '$lib/server/http';

export async function stagesOf(env: SupabaseEnv, jwt: string, dateId: string): Promise<TravelStageRow[]> {
  const search = new URLSearchParams();
  search.set('select', STAGE_SELECT);
  search.set('date_id', `eq.${dateId}`);
  search.set('order', 'position.asc');
  const { data } = await pgGet<TravelStageRow>(env, 'travel_stage', jwt, { search });
  return data;
}

/**
 * THE TRIP TAKES ITS HOURS FROM ITS LEGS (P6, revisión 28-11): after any
 * write, `tripSpanPatch` decides (a one-day trip runs from its first leg to
 * its last; one over several days is left alone; losing its last timed leg
 * makes it «all day» again). `before`: the legs before this write. Best
 * effort: the stage is already written, and a failure leaves the trip as it
 * was.
 */
export async function syncTripSpan(
  env: SupabaseEnv,
  jwt: string,
  dateId: string,
  stages: readonly TravelStageRow[],
  before: readonly TravelStageRow[] | null = null,
): Promise<void> {
  try {
    const search = new URLSearchParams({ id: `eq.${dateId}`, deleted_at: 'is.null' });
    const read = new URLSearchParams(search);
    read.set('select', 'starts_at,ends_at,all_day,venue:venue_id(timezone),workspace:workspace_id(timezone)');
    read.set('limit', '1');
    const { data } = await pgGet<{
      starts_at: string;
      ends_at: string | null;
      all_day: boolean;
      venue: { timezone: string | null } | null;
      workspace: { timezone: string | null } | null;
    }>(env, 'date', jwt, { search: read });
    const cur = data[0];
    if (!cur) return;
    const tz = cur.venue?.timezone || cur.workspace?.timezone || 'Europe/Madrid';
    const patch = tripSpanPatch(cur, stages, before, (iso) => dayKeyInTz(iso, tz));
    if (patch) await pgPatch(env, 'date', jwt, patch, { search });
  } catch (err) {
    console.warn('[travel-stages] trip span not synced:', err);
  }
}

/** Move `id` to where its departure belongs, then return the trip's stages. */
export async function placeAndList(
  env: SupabaseEnv,
  jwt: string,
  dateId: string,
  id: string | null,
  /** The legs before the write, when the caller read them. */
  before: readonly TravelStageRow[] | null = null,
): Promise<TravelStageRow[]> {
  const stages = await stagesOf(env, jwt, dateId);
  await syncTripSpan(env, jwt, dateId, stages, before ?? (id ? stages.filter((s) => s.id !== id) : null));
  if (!id) return stages;
  const current = stages.map((s) => s.id);
  const wanted = placeStage(stages, id);
  if (sameOrder(current, wanted)) return stages;
  await pgPostRpc<TravelStageRow>(env, 'reorder_travel_stages', jwt, {
    p_date_id: dateId,
    p_stage_ids: wanted,
  });
  // Read again: the RPC answers bare rows, without their tickets (ADR-291).
  return stagesOf(env, jwt, dateId);
}
