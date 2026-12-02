/**
 * POST   /api/polls/:id/link — generates or rotates the signed public link
 *                              (returns the raw token once, `no-store`).
 * DELETE /api/polls/:id/link — revokes the public link immediately.
 */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { json, jsonNoStore } from '$lib/server/http';

const IdSchema = v.pipe(v.string(), v.uuid());

export const POST: RequestHandler = async ({ request, params, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;

  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);

  const idParsed = v.safeParse(IdSchema, params.id);
  if (!idParsed.success) return json({ error: 'invalid_id' }, 400);

  try {
    const { data } = await pgPostRpc<{ public_token: string; expires_at: string }>(
      env,
      'rotate_date_poll_link',
      jwt,
      { p_poll_id: idParsed.output },
    );
    const link = data[0];
    if (!link) return json({ error: 'rotate_failed' }, 502);
    return jsonNoStore(link, 201);
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'POST /api/polls/[id]/link', requestId: locals.requestId },
      { codes: { '42501': { status: 403, error: 'forbidden' } } },
    );
  }
};

export const DELETE: RequestHandler = async ({ request, params, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;

  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);

  const idParsed = v.safeParse(IdSchema, params.id);
  if (!idParsed.success) return json({ error: 'invalid_id' }, 400);

  try {
    await pgPostRpc(env, 'revoke_date_poll_link', jwt, { p_poll_id: idParsed.output });
    return json({ revoked: true });
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'DELETE /api/polls/[id]/link', requestId: locals.requestId },
      { codes: { '42501': { status: 403, error: 'forbidden' } } },
    );
  }
};
