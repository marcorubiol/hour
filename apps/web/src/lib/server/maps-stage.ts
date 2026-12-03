/**
 * A leg as the maps endpoints read it: with the caller's JWT (RLS decides
 * who sees it), its space for the quota, and the venues' addresses when a
 * leg starts or ends at a venue.
 */

import { pgGet, type SupabaseEnv } from '$lib/supabase';
import { STAGE_SELECT, type TravelStageRow } from '$lib/travel-stage';
import type { StageForMaps } from './maps-flows';

/** A venue at an end of a leg: its address, and its point when the directory has one (216: the weather reads it as it is). */
export type VenueEnd = { address: string | null; city: string | null; directory?: { latitude: number | null; longitude: number | null } | null };

export type MapsStage = StageForMaps & Pick<TravelStageRow, 'notes' | 'depart_tz' | 'arrive_tz' | 'from_venue_id' | 'to_venue_id' | 'reference' | 'position'> & {
  workspace_id: string;
  date_id: string;
  from_venue?: VenueEnd | null;
  to_venue?: VenueEnd | null;
};

export async function readStage(env: SupabaseEnv, jwt: string, id: string): Promise<MapsStage | null> {
  const search = new URLSearchParams({
    select: `${STAGE_SELECT},workspace_id,date_id,from_venue:from_venue_id(address,city,directory:directory_id(latitude,longitude)),to_venue:to_venue_id(address,city,directory:directory_id(latitude,longitude))`,
    id: `eq.${id}`,
    limit: '1',
  });
  const { data } = await pgGet<MapsStage>(env, 'travel_stage', jwt, { search });
  return data[0] ?? null;
}
