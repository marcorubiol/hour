/**
 * GET /api/money/bolos/changes — historial de transiciones de estado de bolos
 * (ADR-133). Lee `bolo_status_change` con el JWT de quien llama (RLS exige
 * `read:money` en el proyecto del bolo):
 *
 *   - `?bolo_id=<uuid>`: cambios de ese bolo (ficha `BoloRecord.svelte`), más
 *     reciente primero, tope 50.
 *   - `?workspace_ids=<csv>&since=<iso>&others=1&limit=20`: cambios recientes
 *     para «Ha cambiado» en Hoy; con `others=1` excluye los hechos por quien
 *     llama (`changed_by = sub`).
 */

import type { RequestHandler } from './$types';
import { extractAccessToken } from '$lib/auth';
import { pgGet, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { jsonNoStore, UUID_RE } from '$lib/server/http';
import { jwtSubject } from '$lib/server/auth';

export interface BoloStatusChangeRow {
  id: string;
  workspace_id: string;
  project_id: string;
  bolo_id: string;
  from_status: string;
  to_status: string;
  changed_by: string | null;
  changed_at: string;
  bolo: {
    id: string;
    venue_name: string | null;
    city: string | null;
    project_id: string;
    deleted_at: string | null;
    project: { name: string | null } | null;
  } | null;
}

const SELECT =
  'id,workspace_id,project_id,bolo_id,from_status,to_status,changed_by,changed_at,bolo:bolo_id(id,venue_name,city,project_id,deleted_at,project:project_id(name))';

export const GET: RequestHandler = async ({ request, url, platform, locals }) => {
  if (!platform?.env) return jsonNoStore({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;
  const jwt = extractAccessToken(request);
  if (!jwt) return jsonNoStore({ error: 'missing_authorization' }, 401);

  const boloId = url.searchParams.get('bolo_id');
  const wsParam = url.searchParams.get('workspace_ids');
  const since = url.searchParams.get('since');
  const others = url.searchParams.get('others') === '1';
  const rawLimit = Number(url.searchParams.get('limit') ?? '20');
  const limit = Math.min(Math.max(Number.isFinite(rawLimit) ? Math.trunc(rawLimit) : 20, 1), 50);

  const search = new URLSearchParams({
    select: SELECT,
    order: 'changed_at.desc',
    limit: String(limit),
  });

  if (boloId) {
    if (!UUID_RE.test(boloId)) return jsonNoStore({ error: 'invalid_bolo_id' }, 400);
    search.set('bolo_id', `eq.${boloId}`);
  } else if (wsParam) {
    const wsIds = wsParam
      .split(',')
      .map((s) => s.trim())
      .filter((s) => UUID_RE.test(s));
    if (wsIds.length === 0) return jsonNoStore({ items: [] });
    search.set('workspace_id', `in.(${wsIds.join(',')})`);
    if (since) {
      if (Number.isNaN(Date.parse(since))) return jsonNoStore({ error: 'invalid_since' }, 400);
      search.set('changed_at', `gt.${since}`);
    }
  } else {
    return jsonNoStore({ error: 'missing_filter' }, 400);
  }

  try {
    const { data } = await pgGet<BoloStatusChangeRow>(env, 'bolo_status_change', jwt, { search });
    const me = others ? jwtSubject(jwt) : null;
    const items = data
      .filter((r) => !r.bolo?.deleted_at)
      .filter((r) => !me || r.changed_by !== me)
      .map((r) => ({
        id: r.id,
        workspace_id: r.workspace_id,
        project_id: r.project_id,
        bolo_id: r.bolo_id,
        from_status: r.from_status,
        to_status: r.to_status,
        changed_by: r.changed_by,
        changed_at: r.changed_at,
        bolo: r.bolo
          ? {
              id: r.bolo.id,
              venue_name: r.bolo.venue_name,
              city: r.bolo.city,
              project_id: r.bolo.project_id,
              project: r.bolo.project,
            }
          : null,
      }));
    return jsonNoStore({ items });
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'GET /api/money/bolos/changes', requestId: locals.requestId },
      { passUpstream: [401, 403] },
    );
  }
};
