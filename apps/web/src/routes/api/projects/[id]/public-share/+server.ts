/**
 * The public show sheet's link (tarea 199, `project_public_share`):
 *   GET    — the active link, or null (whoever reads the show's performances).
 *   POST   — create it, or update its public texts; `rotate: true` kills the
 *            old token and issues a new one (`edit:performance`).
 *   DELETE — revoke it: the public page answers 404 on its next request.
 * Every write goes through a SECURITY DEFINER RPC; the table itself is deny-all.
 * The token is a bearer capability: every answer that carries it is no-store.
 */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { json, UUID_RE } from '$lib/server/http';
import { NO_STORE, parseBody, RIDER_ERROR_CODES, shareOut, type PublicShareOut } from '$lib/server/rider';

const Text = (max: number) => v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(max))));

const UpsertSchema = v.object({
  headline: Text(200),
  public_notes: Text(4000),
  contact_email: v.optional(
    v.nullable(v.union([v.literal(''), v.pipe(v.string(), v.trim(), v.maxLength(254), v.email())])),
  ),
  rotate: v.optional(v.boolean()),
});

type Row = PublicShareOut & Record<string, unknown>;

/** The caller's env, token and project id, or the answer that stops here. */
function guard(
  request: Request,
  id: string | undefined,
  platform: App.Platform | undefined,
): Response | { env: SupabaseEnv; jwt: string; id: string } {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);
  if (!id || !UUID_RE.test(id)) return json({ error: 'invalid_id' }, 400);
  return { env: platform.env as unknown as SupabaseEnv, jwt, id };
}

export const GET: RequestHandler = async ({ request, params, platform, locals }) => {
  const g = guard(request, params.id, platform);
  if (g instanceof Response) return g;
  try {
    const { data } = await pgPostRpc<Row>(g.env, 'get_project_public_share', g.jwt, { p_project_id: g.id });
    return json({ share: shareOut(data[0]) }, 200, NO_STORE);
  } catch (err) {
    return pgErrorResponse(err, { route: 'GET /api/projects/[id]/public-share', requestId: locals.requestId });
  }
};

export const POST: RequestHandler = async ({ request, params, platform, locals }) => {
  const g = guard(request, params.id, platform);
  if (g instanceof Response) return g;
  const body = await parseBody(request, UpsertSchema);
  if (!body.ok) return body.response;
  const input = body.value;
  try {
    const { data } = await pgPostRpc<Row>(g.env, 'upsert_project_public_share', g.jwt, {
      p_project_id: g.id,
      p_headline: input.headline || null,
      p_public_notes: input.public_notes || null,
      p_contact_email: input.contact_email || null,
      p_rotate: input.rotate ?? false,
    });
    const share = shareOut(data[0]);
    if (!share) return json({ error: 'rpc_empty_result' }, 502);
    return json({ share }, 200, NO_STORE);
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'POST /api/projects/[id]/public-share', requestId: locals.requestId },
      { codes: RIDER_ERROR_CODES },
    );
  }
};

export const DELETE: RequestHandler = async ({ request, params, platform, locals }) => {
  const g = guard(request, params.id, platform);
  if (g instanceof Response) return g;
  try {
    await pgPostRpc(g.env, 'revoke_project_public_share', g.jwt, { p_project_id: g.id });
    return json({ share: null });
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'DELETE /api/projects/[id]/public-share', requestId: locals.requestId },
      { codes: RIDER_ERROR_CODES },
    );
  }
};
