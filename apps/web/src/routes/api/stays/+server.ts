/**
 * GET /api/stays — the hotels (`stay`, H2 / ADR-259) a reader can see.
 * Filters (union of the scope ones, like /api/dates):
 *   - ?project_ids=uuid,…  ?workspace_ids=uuid,…
 *   - ?date_id=uuid        the stays written from a trip
 *   - ?performance_id=uuid the stays written from a performance
 *   - ?from=YYYY-MM-DD&to=YYYY-MM-DD   stays that touch the window
 *     (check_in ≤ to and check_out ≥ from): Hoy asks for yesterday to tomorrow.
 *
 * POST /api/stays — write one. A direct RLS insert: `edit:performance` on
 * the project; the space comes from the project (trigger `stay_fill`), which
 * also refuses a trip or a performance of another project.
 *
 * Auth: Bearer JWT required.
 */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { pgGet, pgInsert, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { json } from '$lib/server/http';
import { STAY_SELECT, StayCreateSchema, type Stay } from '$lib/stay';

const QuerySchema = v.object({
  project_ids: v.optional(v.string()),
  workspace_ids: v.optional(v.string()),
  date_id: v.optional(v.pipe(v.string(), v.uuid())),
  performance_id: v.optional(v.pipe(v.string(), v.uuid())),
  from: v.optional(v.pipe(v.string(), v.isoDate())),
  to: v.optional(v.pipe(v.string(), v.isoDate())),
});

function uuids(raw: string | undefined): string[] {
  if (!raw) return [];
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  return [...new Set(raw.split(',').map((s) => s.trim()).filter((s) => UUID.test(s)))];
}

const CODES = {
  '23514': { status: 400, error: 'stay_invalid', hint: 'check_out after check_in; the trip or performance must be of the same project' },
  '23503': { status: 400, error: 'project_not_found' },
  '42501': { status: 403, error: 'forbidden' },
} as const;

export const GET: RequestHandler = async ({ request, url, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;
  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);

  const parsed = v.safeParse(QuerySchema, Object.fromEntries(url.searchParams.entries()));
  if (!parsed.success) return json({ error: 'invalid_query' }, 400);
  const q = parsed.output;
  const projects = uuids(q.project_ids);
  const spaces = uuids(q.workspace_ids);

  const search = new URLSearchParams({ select: STAY_SELECT, order: 'check_in.asc', limit: '200' });
  if (projects.length > 0 && spaces.length > 0) {
    search.set('or', `(project_id.in.(${projects.join(',')}),workspace_id.in.(${spaces.join(',')}))`);
  } else if (projects.length > 0) search.set('project_id', `in.(${projects.join(',')})`);
  else if (spaces.length > 0) search.set('workspace_id', `in.(${spaces.join(',')})`);
  if (q.date_id) search.set('date_id', `eq.${q.date_id}`);
  if (q.performance_id) search.set('performance_id', `eq.${q.performance_id}`);
  if (q.to) search.set('check_in', `lte.${q.to}`);
  if (q.from) search.set('check_out', `gte.${q.from}`);

  try {
    const { data } = await pgGet<Stay>(env, 'stay', jwt, { search });
    return json({ items: data });
  } catch (err) {
    return pgErrorResponse(err, { route: 'GET /api/stays', requestId: locals.requestId }, { passUpstream: [401, 403] });
  }
};

export const POST: RequestHandler = async ({ request, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;
  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return json({ error: 'invalid_json' }, 400);
  }
  const parsed = v.safeParse(StayCreateSchema, raw);
  if (!parsed.success) {
    return json({ error: 'invalid_body', issues: parsed.issues.map((i) => ({ path: i.path?.map((p) => p.key).join('.'), message: i.message })) }, 400);
  }

  try {
    // `workspace_id` is the trigger's (from the project): NOT NULL is checked after it.
    const { data } = await pgInsert<Stay>(env, 'stay', jwt, parsed.output, { search: new URLSearchParams({ select: STAY_SELECT }) });
    if (!data[0]) return json({ error: 'forbidden' }, 403);
    return json({ stay: data[0] }, 201);
  } catch (err) {
    return pgErrorResponse(err, { route: 'POST /api/stays', requestId: locals.requestId }, { passUpstream: [401, 403], codes: CODES });
  }
};
