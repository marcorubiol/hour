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
import { STAGE_SELECT, placeStage, sameOrder, tripSpan, type TravelStageRow } from '$lib/travel-stage';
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
 * write, the trip starts when its first leg leaves and ends when its last
 * one arrives, and stops being «all day». A trip that runs over several
 * days (its end written on a later day) keeps that end. A leg without an
 * hour changes nothing. Best effort: the stage is already written, and a
 * failure here leaves the trip as it was.
 */
export async function syncTripSpan(
  env: SupabaseEnv,
  jwt: string,
  dateId: string,
  stages: readonly TravelStageRow[],
): Promise<void> {
  const span = tripSpan(stages);
  if (!span) return;
  try {
    const search = new URLSearchParams({ id: `eq.${dateId}`, deleted_at: 'is.null' });
    const read = new URLSearchParams(search);
    read.set('select', 'starts_at,ends_at,all_day');
    read.set('limit', '1');
    const { data } = await pgGet<{ starts_at: string; ends_at: string | null; all_day: boolean }>(env, 'date', jwt, {
      search: read,
    });
    const cur = data[0];
    if (!cur) return;
    const ms = (iso: string | null) => (iso ? Date.parse(iso) : null);
    const multiDay = !cur.all_day && cur.ends_at !== null && ms(cur.ends_at)! - Date.parse(span.ends_at ?? span.starts_at) > 20 * 3_600_000;
    const ends_at = multiDay ? cur.ends_at : span.ends_at;
    if (!cur.all_day && ms(cur.starts_at) === ms(span.starts_at) && ms(cur.ends_at) === ms(ends_at)) return;
    await pgPatch(env, 'date', jwt, { starts_at: span.starts_at, ends_at, all_day: false }, { search });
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
): Promise<TravelStageRow[]> {
  const stages = await stagesOf(env, jwt, dateId);
  await syncTripSpan(env, jwt, dateId, stages);
  if (!id) return stages;
  const current = stages.map((s) => s.id);
  const wanted = placeStage(stages, id);
  if (sameOrder(current, wanted)) return stages;
  const { data } = await pgPostRpc<TravelStageRow>(env, 'reorder_travel_stages', jwt, {
    p_date_id: dateId,
    p_stage_ids: wanted,
  });
  return [...data].sort((a, b) => a.position - b.position);
}
