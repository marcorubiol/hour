/**
 * GET /api/public/poll/:token — anonymous read of a candidate-dates poll via
 * its signed revocable capability token. Rate-limited per IP; opaque 404 on
 * unknown, revoked or expired token; `no-store`.
 */

import type { RequestHandler } from './$types';
import { pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { jsonNoStore } from '$lib/server/http';
import { allowRequest, clientIp } from '$lib/server/rate-limit';
import { POLL_TOKEN_RE, type PublicDatePoll } from '$lib/date-poll';

const IP_READ_RULE = { limit: 60, windowSec: 3600 };

export const GET: RequestHandler = async ({ params, request, platform, locals }) => {
  if (!platform?.env) return jsonNoStore({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv & { RATE_LIMIT?: KVNamespace };

  if (!(await allowRequest(env.RATE_LIMIT, `poll-read:${clientIp(request)}`, IP_READ_RULE))) {
    return jsonNoStore({ error: 'rate_limited' }, 429);
  }
  if (!POLL_TOKEN_RE.test(params.token)) {
    return jsonNoStore({ error: 'not_found' }, 404);
  }

  try {
    const { data } = await pgPostRpc<PublicDatePoll | null>(env, 'read_public_date_poll', null, {
      p_token: params.token.toLowerCase(),
    });
    const poll = data[0];
    if (!poll) return jsonNoStore({ error: 'not_found' }, 404);
    return jsonNoStore({ poll });
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'GET /api/public/poll/[token]', requestId: locals.requestId },
      { passUpstream: [] },
    );
  }
};
