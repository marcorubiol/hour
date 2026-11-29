/**
 * GET /api/performances/:key/trips
 *
 * ADR-242 + ADR-243: trips serving a performance (bound to its bolo, bound to
 * its line without a bolo, or suggested by day + eve when none are bound).
 *
 * Resolves via `trips_for_performance` RPC in Postgres so every team member
 * with `read:performance` (and bolo guests for bolo-bound trips) sees the
 * bound trips without needing `read:money` and without exposing `bolo_id` or
 * `travel_stage.notes`.
 */

import type { RequestHandler } from './$types';
import { extractAccessToken } from '$lib/auth';
import type { RoadsheetTrip } from '$lib/roadsheet';
import { isUuid } from '$lib/server/performance-bundle';
import { pgGet, pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { json } from '$lib/server/http';
import { TICKET_SELECT, type TravelTicket } from '$lib/travel-stage';
import { hangTickets } from '$lib/tickets';
import { STOP_SELECT, type TravelStop } from '$lib/travel-stop';

/**
 * THE TICKETS OF EACH LEG (G4, ADR-291). The RPC draws the legs as a sheet
 * does (no ids, nothing private); the tickets are read here, under the
 * viewer's own RLS, and hung on the leg with the same mode and hours
 * (`hangTickets`: a key two legs share hangs nothing). And who said «voy»,
 * by id (`going_ids`): the sheet's `going` are names. Best effort: without
 * them the trips still answer.
 */
async function withTickets(env: SupabaseEnv, jwt: string, trips: RoadsheetTrip[]): Promise<RoadsheetTrip[]> {
  if (trips.length === 0) return trips;
  const ids = trips.map((t) => t.id).join(',');
  try {
    const [stages, going] = await Promise.all([
      pgGet<{ id: string; date_id: string; mode: string; depart_at: string | null; arrive_at: string | null; tickets: TravelTicket[]; stops: TravelStop[] }>(
        env,
        'travel_stage',
        jwt,
        { search: { select: `id,date_id,mode,depart_at,arrive_at,tickets:travel_ticket(${TICKET_SELECT}),stops:travel_stop(${STOP_SELECT})`, date_id: `in.(${ids})` } },
      ),
      pgGet<{ date_id: string; person_id: string }>(env, 'commitment_person', jwt, {
        search: { select: 'date_id,person_id', date_id: `in.(${ids})`, state: 'eq.going' },
      }),
    ]);
    return trips.map((t) => ({
      ...t,
      stages: hangTickets(t.stages, stages.data.filter((s) => s.date_id === t.id)),
      going_ids: [...new Set(going.data.filter((g) => g.date_id === t.id).map((g) => g.person_id))],
    }));
  } catch {
    return trips;
  }
}

export const GET: RequestHandler = async ({ request, params, url, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;

  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);

  const key = params.key;
  const ws = url.searchParams.get('ws');
  if (!isUuid(key) && !ws) {
    return json(
      { error: 'invalid_key', hint: 'Pass a uuid, or a slug with ?ws=<workspace-slug>.' },
      400,
    );
  }

  try {
    let perfId = key;
    if (!isUuid(key)) {
      const search = new URLSearchParams({
        select: 'id,workspace:workspace_id!inner(slug)',
        slug: `eq.${key}`,
        'workspace.slug': `eq.${ws}`,
        deleted_at: 'is.null',
        limit: '1',
      });
      const { data } = await pgGet<{ id: string }>(env, 'performance', jwt, { search });
      if (data.length === 0) return json({ error: 'not_found' }, 404);
      perfId = data[0].id;
    }

    const { data } = await pgPostRpc<RoadsheetTrip[] | null>(env, 'trips_for_performance', jwt, {
      p_performance_id: perfId,
    });
    const raw = Array.isArray(data) && data.length === 1 && Array.isArray(data[0]) ? data[0] : data;
    const items = Array.isArray(raw) ? (raw as RoadsheetTrip[]) : [];
    return json({ items: await withTickets(env, jwt, items) });
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'GET /api/performances/[key]/trips', requestId: locals.requestId },
      { passUpstream: [401, 403] },
    );
  }
};
