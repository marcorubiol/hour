/**
 * GET /api/performances/:id/ordinal — the number of the performance (tarea 212).
 *
 * `n`: its place among its show's confirmed performances by day (1 is the
 * premiere), null when it is not confirmed itself. `seasonLast`: it is the
 * space's last confirmed performance of its season, said only in the
 * season's last stretch (`$lib/performance-ordinal`). No migration.
 *
 * WHO HEARS IT (`ordinalAccess`, review of 02-12): RLS reads as the caller,
 * so a count is of what they see. The figure is answered only to whoever
 * reads the whole show (`has_permission(project, 'read:performance')`), the
 * season's last only to the space's owner or an admin; the others get
 * `n: null, seasonLast: false`, and nothing is counted for them.
 *
 * Auth: Bearer JWT required.
 */

import type { RequestHandler } from './$types';
import { extractAccessToken } from '$lib/auth';
import { pgGet, pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { decodeJwtPayload } from '$lib/server/auth';
import { pgErrorResponse } from '$lib/server/errors';
import { json } from '$lib/server/http';
import { isUuid } from '$lib/server/performance-bundle';
import { COUNTED_STATUSES, ordinalAccess, seasonTail, type PerformanceOrdinal } from '$lib/performance-ordinal';
import { normalizeStartMonth } from '$lib/season-year';

type Row = { id: string; project_id: string; workspace_id: string; performed_at: string; status: string; workspace: { season_start_month: number | null } | null };

const NONE: PerformanceOrdinal = { n: null, seasonLast: false };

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
    if (!(COUNTED_STATUSES as readonly string[]).includes(p.status)) return json({ ordinal: NONE });

    const sub = decodeJwtPayload(jwt)?.sub;
    const [reads, mine] = await Promise.all([
      pgPostRpc<boolean>(env, 'has_permission', jwt, { p_project_id: p.project_id, p_perm: 'read:performance' }),
      typeof sub === 'string'
        ? pgGet<{ workspace_role: string | null }>(env, 'membership', jwt, {
            search: new URLSearchParams({
              select: 'workspace_role',
              level: 'eq.workspace',
              accepted_at: 'not.is.null',
              workspace_id: `eq.${p.workspace_id}`,
              user_id: `eq.${sub}`,
              limit: '1',
            }),
          })
        : Promise.resolve({ data: [] as { workspace_role: string | null }[] }),
    ]);
    const may = ordinalAccess({ readsProject: reads.data[0] === true, workspaceRole: mine.data[0]?.workspace_role });
    if (!may.count) return json({ ordinal: NONE });

    const counted = `in.(${COUNTED_STATUSES.join(',')})`;
    const day = p.performed_at.slice(0, 10);
    const tail = seasonTail(day, normalizeStartMonth(p.workspace?.season_start_month));
    const rows = (filters: [string, string][]) =>
      new URLSearchParams([['select', 'id'], ['deleted_at', 'is.null'], ['status', counted], ['limit', '1'], ...filters]);
    const [before, after] = await Promise.all([
      // The figure needs the whole count; the season's last, only whether one comes after.
      pgGet(env, 'performance', jwt, { search: rows([['project_id', `eq.${p.project_id}`], ['performed_at', `lt.${day}`]]), exactCount: true }),
      may.season && tail.near
        ? pgGet(env, 'performance', jwt, { search: rows([['workspace_id', `eq.${p.workspace_id}`], ['performed_at', `gt.${day}`], ['and', `(performed_at.lte.${tail.end})`]]) })
        : Promise.resolve(null),
    ]);
    return json({ ordinal: { n: (before.total ?? 0) + 1, seasonLast: after !== null && after.data.length === 0 } satisfies PerformanceOrdinal });
  } catch (err) {
    return pgErrorResponse(err, { route: 'GET /api/performances/[key]/ordinal', requestId: locals.requestId }, { passUpstream: [401, 403] });
  }
};
