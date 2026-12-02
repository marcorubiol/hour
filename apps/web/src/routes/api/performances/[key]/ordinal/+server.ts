/**
 * GET /api/performances/:id/ordinal — the number of the performance (tarea 212).
 *
 * `n`: its place among its show's confirmed performances by day (1 is the
 * premiere), null when it is not confirmed itself. `seasonLast`: it is the
 * space's last confirmed performance of its season, said only in the
 * season's last stretch (`$lib/performance-ordinal`). Two counts, no
 * migration; RLS reads as the caller, so a count is of what they may see.
 *
 * Auth: Bearer JWT required.
 */

import type { RequestHandler } from './$types';
import { extractAccessToken } from '$lib/auth';
import { pgGet, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { json } from '$lib/server/http';
import { isUuid } from '$lib/server/performance-bundle';
import { COUNTED_STATUSES, seasonTail, type PerformanceOrdinal } from '$lib/performance-ordinal';
import { normalizeStartMonth } from '$lib/season-year';

type Row = { id: string; project_id: string; workspace_id: string; performed_at: string; status: string; workspace: { season_start_month: number | null } | null };

export const GET: RequestHandler = async ({ request, params, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;
  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);
  if (!isUuid(params.key)) return json({ error: 'invalid_id' }, 400);
  try {
    const { data } = await pgGet<Row>(env, 'performance', jwt, {
      search: new URLSearchParams({
        select: 'id,project_id,workspace_id,performed_at,status,workspace:workspace_id(season_start_month)',
        id: `eq.${params.key}`,
        deleted_at: 'is.null',
      }),
    });
    const p = data[0];
    if (!p) return json({ error: 'not_found' }, 404);
    const counted = `in.(${COUNTED_STATUSES.join(',')})`;
    const day = p.performed_at.slice(0, 10);
    if (!(COUNTED_STATUSES as readonly string[]).includes(p.status)) return json({ ordinal: { n: null, seasonLast: false } satisfies PerformanceOrdinal });
    const count = async (filters: [string, string][]) => {
      const search = new URLSearchParams([['select', 'id'], ['deleted_at', 'is.null'], ['status', counted], ['limit', '1'], ...filters]);
      const { total } = await pgGet(env, 'performance', jwt, { search, exactCount: true });
      return total ?? 0;
    };
    const tail = seasonTail(day, normalizeStartMonth(p.workspace?.season_start_month));
    const [before, after] = await Promise.all([
      count([['project_id', `eq.${p.project_id}`], ['performed_at', `lt.${day}`]]),
      tail.near
        ? count([['workspace_id', `eq.${p.workspace_id}`], ['performed_at', `gt.${day}`], ['and', `(performed_at.lte.${tail.end})`]])
        : Promise.resolve(-1),
    ]);
    return json({ ordinal: { n: before + 1, seasonLast: after === 0 } satisfies PerformanceOrdinal });
  } catch (err) {
    return pgErrorResponse(err, { route: 'GET /api/performances/[key]/ordinal', requestId: locals.requestId }, { passUpstream: [401, 403] });
  }
};
