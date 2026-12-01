/**
 * GET  /api/projects/:id/rider — the show's master rider: every version
 *      (newest first), the active public link and whether the caller may
 *      write (`edit:performance`). RLS scopes the read (`read:performance`).
 * POST /api/projects/:id/rider — publish the next version
 *      (`publish_project_rider_version`, which numbers it under a lock).
 *
 * Tarea 199, `20261201210000_master_rider_versions`.
 */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { pgGet, pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { json, UUID_RE } from '$lib/server/http';
import { jwtSubject } from '$lib/server/auth';
import type { RiderVersion } from '$lib/rider-version';
import {
  canEditProject,
  canUseRiderFile,
  NO_STORE,
  parseBody,
  RIDER_ERROR_CODES,
  RIDER_VERSION_COLS,
  shareOut,
  type PublicShareOut,
} from '$lib/server/rider';

const PublishSchema = v.object({
  title: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(200)),
  summary: v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(4000)))),
  file_url: v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(2048)))),
  change_note: v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(1000)))),
});

export const GET: RequestHandler = async ({ request, params, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;
  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);
  const id = params.id ?? '';
  if (!UUID_RE.test(id)) return json({ error: 'invalid_id' }, 400);

  try {
    const [versions, share, canEdit] = await Promise.all([
      pgGet<RiderVersion>(env, 'project_rider_version', jwt, {
        search: { select: RIDER_VERSION_COLS, project_id: `eq.${id}`, order: 'version.desc', limit: '100' },
      }),
      pgPostRpc<PublicShareOut & Record<string, unknown>>(env, 'get_project_public_share', jwt, { p_project_id: id }),
      canEditProject(env, jwt, id),
    ]);
    // `share.token` is a bearer capability: never in any cache.
    return json(
      {
        versions: versions.data,
        latest: versions.data[0] ?? null,
        share: shareOut(share.data[0]),
        can_edit: canEdit,
      },
      200,
      NO_STORE,
    );
  } catch (err) {
    return pgErrorResponse(err, { route: 'GET /api/projects/[id]/rider', requestId: locals.requestId });
  }
};

export const POST: RequestHandler = async ({ request, params, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;
  const jwt = extractAccessToken(request);
  const sub = jwt ? jwtSubject(jwt) : null;
  if (!jwt || !sub) return json({ error: 'missing_authorization' }, 401);
  const id = params.id ?? '';
  if (!UUID_RE.test(id)) return json({ error: 'invalid_id' }, 400);

  const body = await parseBody(request, PublishSchema);
  if (!body.ok) return body.response;
  const input = body.value;

  try {
    // A private file: the caller uploaded it or already reads it (the RPC
    // then refuses one another show holds).
    const use = await canUseRiderFile(env, jwt, sub, platform.env.MEDIA, id, input.file_url || null);
    if (use === 'missing') return json({ error: 'invalid_input' }, 400);
    if (use === 'forbidden') return json({ error: 'forbidden' }, 403);
    const { data } = await pgPostRpc<RiderVersion>(env, 'publish_project_rider_version', jwt, {
      p_project_id: id,
      p_title: input.title,
      p_summary: input.summary || null,
      p_file_url: input.file_url || null,
      p_change_note: input.change_note || null,
    });
    const row = data[0];
    if (!row) return json({ error: 'rpc_empty_result' }, 502);
    const { id: vid, version, title, summary, file_url, change_note, created_at } = row;
    return json({ version: { id: vid, version, title, summary, file_url, change_note, created_at } }, 201);
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'POST /api/projects/[id]/rider', requestId: locals.requestId },
      { codes: RIDER_ERROR_CODES },
    );
  }
};
