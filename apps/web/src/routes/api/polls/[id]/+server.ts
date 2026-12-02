/**
 * DELETE /api/polls/:id — soft-deletes a date poll and revokes its public link.
 */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { json } from '$lib/server/http';

const IdSchema = v.pipe(v.string(), v.uuid());

export const DELETE: RequestHandler = async ({ request, params, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;

  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);

  const idParsed = v.safeParse(IdSchema, params.id);
  if (!idParsed.success) return json({ error: 'invalid_id' }, 400);

  try {
    await pgPostRpc(env, 'delete_date_poll', jwt, { p_poll_id: idParsed.output });
    return json({ deleted: true });
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'DELETE /api/polls/[id]', requestId: locals.requestId },
      { codes: { '42501': { status: 403, error: 'forbidden' } } },
    );
  }
};
