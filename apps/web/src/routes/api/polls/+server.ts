/**
 * GET  /api/polls — lists candidate-date polls visible to the caller via RLS,
 *                   including embedded options, votes, and project identity.
 * POST /api/polls — creates a poll with 2..20 candidate options (and optional
 *                   signed public link) via `create_date_poll` RPC.
 */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { DatePollCreateSchema, type DatePoll } from '$lib/date-poll';
import { pgGet, pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { json, jsonNoStore } from '$lib/server/http';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function parseUuids(raw: string | null): string[] {
  if (!raw) return [];
  return [...new Set(raw.split(',').map((s) => s.trim()).filter((s) => UUID.test(s)))];
}

const POLL_SELECT = [
  'id',
  'workspace_id',
  'project_id',
  'line_id',
  'kind',
  'title',
  'notes',
  'status',
  'chosen_option_id',
  'created_date_id',
  'has_public_link',
  'public_token_expires_at',
  'public_token_revoked_at',
  'created_by',
  'created_at',
  'updated_at',
  'project:project(id,name,accent,initials)',
  'options:date_poll_option!date_poll_option_poll_id_fkey(id,poll_id,starts_at,ends_at,all_day,label,position)',
  'votes:date_poll_vote!date_poll_vote_poll_id_fkey(id,poll_id,option_id,voter_user_id,voter_name,voter_key,response,note,updated_at)',
].join(',');

export const GET: RequestHandler = async ({ request, url, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;

  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);

  const projectIds = parseUuids(url.searchParams.get('project_ids'));
  const workspaceIds = parseUuids(url.searchParams.get('workspace_ids'));
  const status = url.searchParams.get('status') ?? 'open';

  const search = new URLSearchParams();
  search.set('select', POLL_SELECT);
  search.set('deleted_at', 'is.null');
  search.set('order', 'created_at.desc');
  search.set('options.order', 'position.asc,starts_at.asc');
  search.set('limit', '50');

  if (status === 'open' || status === 'closed' || status === 'cancelled') {
    search.set('status', `eq.${status}`);
  }
  if (projectIds.length > 0 && workspaceIds.length > 0) {
    search.set('or', `(project_id.in.(${projectIds.join(',')}),workspace_id.in.(${workspaceIds.join(',')}))`);
  } else if (projectIds.length > 0) {
    search.set('project_id', `in.(${projectIds.join(',')})`);
  } else if (workspaceIds.length > 0) {
    search.set('workspace_id', `in.(${workspaceIds.join(',')})`);
  }

  try {
    const { data } = await pgGet<DatePoll>(env, 'date_poll', jwt, { search });
    return json({ items: data });
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'GET /api/polls', requestId: locals.requestId },
      { passUpstream: [401, 403] },
    );
  }
};

export const POST: RequestHandler = async ({ request, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;

  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);

  const parsed = v.safeParse(DatePollCreateSchema, await request.json().catch(() => null));
  if (!parsed.success) {
    return json(
      {
        error: 'invalid_body',
        issues: parsed.issues.map((i) => ({
          path: i.path?.map((p) => p.key).join('.'),
          message: i.message,
        })),
      },
      400,
    );
  }
  const input = parsed.output;

  try {
    const { data } = await pgPostRpc<{
      poll: DatePoll;
      options: DatePoll['options'];
      public_token: string | null;
    }>(env, 'create_date_poll', jwt, {
      p_project_id: input.project_id,
      p_title: input.title,
      p_options: input.options,
      p_kind: input.kind ?? 'rehearsal',
      p_line_id: input.line_id ?? null,
      p_notes: input.notes ?? null,
      p_with_public_link: input.with_public_link ?? false,
    });
    const created = data[0];
    if (!created) return json({ error: 'create_failed' }, 502);
    return jsonNoStore(created, 201);
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'POST /api/polls', requestId: locals.requestId },
      {
        codes: {
          '22023': { status: 400, error: 'invalid_input' },
          '42501': { status: 403, error: 'forbidden' },
        },
      },
    );
  }
};
