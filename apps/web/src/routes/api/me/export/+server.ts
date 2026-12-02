/**
 * GET /api/me/export — GDPR Art. 20 personal data portability export.
 *
 * Reads ONLY through PostgREST with the caller's own Bearer JWT (RLS-enforced)
 * and strips any secret/token/hash keys defensively via `stripExportSecrets`.
 * Responds as a downloadable JSON attachment with `Cache-Control: no-store`.
 */

import type { RequestHandler } from './$types';
import { extractAccessToken } from '$lib/auth';
import { decodeJwtPayload } from '$lib/server/auth';
import { pgGet, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { jsonNoStore } from '$lib/server/http';
import { gdprExportFilename, stripExportSecrets, type GdprExportPayload } from '$lib/gdpr-export';

async function safeGet(
  env: SupabaseEnv,
  table: string,
  jwt: string,
  params: Record<string, string>,
): Promise<Array<Record<string, unknown>>> {
  try {
    const { data } = await pgGet<Record<string, unknown>>(env, table, jwt, {
      search: new URLSearchParams(params),
    });
    return data;
  } catch {
    return [];
  }
}

export const GET: RequestHandler = async ({ request, platform, locals }) => {
  if (!platform?.env) return jsonNoStore({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;

  const jwt = extractAccessToken(request);
  if (!jwt) return jsonNoStore({ error: 'missing_authorization' }, 401);

  const claims = decodeJwtPayload(jwt);
  const sub = typeof claims?.sub === 'string' ? claims.sub : null;
  const email = typeof claims?.email === 'string' ? claims.email : null;
  if (!sub) return jsonNoStore({ error: 'invalid_token' }, 401);

  try {
    const { data: profiles } = await pgGet<Record<string, unknown>>(env, 'user_profile', jwt, {
      search: new URLSearchParams({
        user_id: `eq.${sub}`,
        select: 'user_id,full_name,first_name,person_id,locale,theme,created_at,updated_at',
        limit: '1',
      }),
    });
    const profile = profiles[0] ?? null;
    const personId = typeof profile?.person_id === 'string' ? profile.person_id : null;

    const [memberships, notes, tasks, pollVotes, mailAccounts, calendarConnections, dossiers, blocks, commitments] =
      await Promise.all([
        safeGet(env, 'membership', jwt, {
          user_id: `eq.${sub}`,
          select: 'id,workspace_id,level,workspace_role,preset,view_scope,calendar_scope,accepted_at,created_at',
          limit: '200',
        }),
        safeGet(env, 'note', jwt, {
          created_by: `eq.${sub}`,
          deleted_at: 'is.null',
          select: 'id,workspace_id,project_id,performance_id,date_id,on_day,body,created_at,updated_at',
          order: 'created_at.desc',
          limit: '1000',
        }),
        safeGet(env, 'task', jwt, {
          or: `(created_by.eq.${sub},assigned_to.eq.${sub})`,
          deleted_at: 'is.null',
          select: 'id,workspace_id,project_id,title,status,due_at,origin,created_at,updated_at',
          order: 'created_at.desc',
          limit: '1000',
        }),
        safeGet(env, 'date_poll_vote', jwt, {
          voter_user_id: `eq.${sub}`,
          select: 'id,poll_id,option_id,voter_name,response,note,updated_at',
          limit: '500',
        }),
        safeGet(env, 'mail_account', jwt, {
          select: 'id,workspace_id,provider,email,status,created_at',
          limit: '50',
        }),
        safeGet(env, 'calendar_connection', jwt, {
          user_id: `eq.${sub}`,
          select: 'id,provider,account_label,sync_enabled,created_at,updated_at',
          limit: '50',
        }),
        personId
          ? safeGet(env, 'workspace_person', jwt, {
              person_id: `eq.${personId}`,
              deleted_at: 'is.null',
              select: 'id,workspace_id,full_name,email,phone,role,profile_sync_enabled,profile_shared_fields,created_at',
              limit: '200',
            })
          : Promise.resolve([]),
        personId
          ? safeGet(env, 'availability_block', jwt, {
              person_id: `eq.${personId}`,
              deleted_at: 'is.null',
              select: 'id,workspace_id,starts_on,ends_on,certainty,note,created_at',
              order: 'starts_on.desc',
              limit: '500',
            })
          : Promise.resolve([]),
        personId
          ? safeGet(env, 'commitment_person', jwt, {
              person_id: `eq.${personId}`,
              select: 'id,performance_id,date_id,state,note,updated_at',
              limit: '500',
            })
          : Promise.resolve([]),
      ]);

    const payload: GdprExportPayload = stripExportSecrets({
      schema_version: 1,
      exported_at: new Date().toISOString(),
      account: {
        user_id: sub,
        email,
        profile,
      },
      memberships,
      dossiers,
      notes,
      tasks,
      availability_blocks: blocks,
      commitments,
      poll_votes: pollVotes,
      connected_accounts: {
        mail: mailAccounts,
        calendars: calendarConnections,
      },
    });

    return new Response(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'content-disposition': `attachment; filename="${gdprExportFilename()}"`,
        'cache-control': 'no-store',
      },
    });
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'GET /api/me/export', requestId: locals.requestId },
      { passUpstream: [401, 403] },
    );
  }
};
