/**
 * A leg as the maps endpoints read it: with the caller's JWT (RLS decides
 * who sees it), its space for the quota, and the venues' addresses when a
 * leg starts or ends at a venue.
 */

import { pgGet, type SupabaseEnv } from '$lib/supabase';
import { STAGE_SELECT, type TravelStageRow } from '$lib/travel-stage';
import type { StageForMaps } from './maps-flows';

export type MapsStage = StageForMaps & Pick<TravelStageRow, 'notes' | 'depart_tz' | 'arrive_tz' | 'from_venue_id' | 'to_venue_id' | 'reference' | 'position'> & {
  workspace_id: string;
  date_id: string;
};

export async function readStage(env: SupabaseEnv, jwt: string, id: string): Promise<MapsStage | null> {
  const search = new URLSearchParams({
    select: `${STAGE_SELECT},workspace_id,date_id,from_venue:from_venue_id(address,city),to_venue:to_venue_id(address,city)`,
    id: `eq.${id}`,
    limit: '1',
  });
  const { data } = await pgGet<MapsStage>(env, 'travel_stage', jwt, { search });
  return data[0] ?? null;
}
