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
import { legKey } from '$lib/tickets';

/**
 * THE TICKETS OF EACH LEG (G4, ADR-291). The RPC draws the legs as a sheet
 * does (no ids, nothing private); the tickets are read here, under the
 * viewer's own RLS, and hung on the leg with the same hours and mode.
 * Best effort: without them the trips still answer.
 */
async function withTickets(env: SupabaseEnv, jwt: string, trips: RoadsheetTrip[]): Promise<RoadsheetTrip[]> {
  if (trips.length === 0) return trips;
  try {
    const { data } = await pgGet<{
      id: string;
      date_id: string;
      mode: string;
      depart_at: string | null;
      arrive_at: string | null;
      tickets: TravelTicket[];
    }>(env, 'travel_stage', jwt, {
      search: {
        select: `id,date_id,mode,depart_at,arrive_at,tickets:travel_ticket(${TICKET_SELECT})`,
        date_id: `in.(${trips.map((t) => t.id).join(',')})`,
      },
    });
    const byKey = new Map(data.map((s) => [`${s.date_id}|${legKey(s)}`, s]));
    return trips.map((t) => ({
      ...t,
      stages: t.stages.map((st) => {
        const hit = byKey.get(`${t.id}|${legKey(st)}`);
        return hit ? { ...st, id: hit.id, tickets: hit.tickets } : st;
      }),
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
