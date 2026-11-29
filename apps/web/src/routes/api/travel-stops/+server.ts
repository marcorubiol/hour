/**
 * GET /api/travel-stops?workspace_ids=uuid,…&day=YYYY-MM-DD&performance_id=uuid
 *
 * The stops WITHOUT a leg (ADR-293): those hung from a performance (whoever
 * reads it) and your own private ones of the day. A leg's stops come with
 * the leg (`STAGE_SELECT`). RLS decides what each viewer reads. `day` or
 * `performance_id` is needed (a day's, or a performance's whatever its day).
 *
 * → `{ items: TravelStop[] }`. Nothing of Google in it (only the place id):
 * the device may keep it.
 */

import type { RequestHandler } from './$types';
import { extractAccessToken } from '$lib/auth';
import { pgGet, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { json, UUID_RE } from '$lib/server/http';
import { DAY_STOP_SELECT, type TravelStop } from '$lib/travel-stop';

export const GET: RequestHandler = async ({ request, url, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);
  const spaces = [...new Set((url.searchParams.get('workspace_ids') ?? '').split(',').map((s) => s.trim()).filter((s) => UUID_RE.test(s)))];
  const day = url.searchParams.get('day');
  const perf = url.searchParams.get('performance_id');
  if (spaces.length === 0 || (day !== null && !/^\d{4}-\d{2}-\d{2}$/.test(day)) || (perf !== null && !UUID_RE.test(perf)) || (!day && !perf))
    return json({ error: 'invalid_query' }, 400);

  const search = new URLSearchParams({ select: DAY_STOP_SELECT, workspace_id: `in.(${spaces.join(',')})`, stage_id: 'is.null', order: 'created_at.asc', limit: '200' });
  if (day) search.set('day', `eq.${day}`);
  if (perf) search.set('performance_id', `eq.${perf}`);
  try {
    const { data } = await pgGet<TravelStop>(platform.env as unknown as SupabaseEnv, 'travel_stop', jwt, { search });
    return json({ items: data });
  } catch (err) {
    return pgErrorResponse(err, { route: 'GET /api/travel-stops', requestId: locals.requestId }, { passUpstream: [401, 403] });
  }
};
