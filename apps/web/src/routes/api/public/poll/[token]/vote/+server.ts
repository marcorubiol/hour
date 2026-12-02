/**
 * POST /api/public/poll/:token/vote — anonymous vote by an external participant
 * using a signed revocable poll link. Same security boundary as «Llego tarde»:
 * IP + token KV rate limiting, opaque 404 on invalid/revoked/expired token,
 * and DB-enforced cap of 60 external voters per poll.
 */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { jsonNoStore } from '$lib/server/http';
import { allowRequest, clientIp } from '$lib/server/rate-limit';
import { POLL_TOKEN_RE, PublicDatePollVoteSchema, type PublicDatePoll } from '$lib/date-poll';

const IP_VOTE_RULE = { limit: 20, windowSec: 3600 };
const TOKEN_VOTE_RULE = { limit: 60, windowSec: 3600 };

export const POST: RequestHandler = async ({ params, request, platform, locals }) => {
  if (!platform?.env) return jsonNoStore({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv & { RATE_LIMIT?: KVNamespace };

  const ip = clientIp(request);
  if (!(await allowRequest(env.RATE_LIMIT, `poll-vote:${ip}`, IP_VOTE_RULE))) {
    return jsonNoStore({ error: 'rate_limited' }, 429);
  }
  if (!POLL_TOKEN_RE.test(params.token)) {
    return jsonNoStore({ error: 'not_found' }, 404);
  }
  const token = params.token.toLowerCase();
  if (!(await allowRequest(env.RATE_LIMIT, `poll-vote-tok:${token.slice(0, 16)}`, TOKEN_VOTE_RULE))) {
    return jsonNoStore({ error: 'rate_limited' }, 429);
  }

  const parsed = v.safeParse(PublicDatePollVoteSchema, await request.json().catch(() => null));
  if (!parsed.success) return jsonNoStore({ error: 'invalid_body' }, 400);

  try {
    const { data } = await pgPostRpc<PublicDatePoll | null>(env, 'vote_public_date_poll', null, {
      p_token: token,
      p_voter_name: parsed.output.voter_name,
      p_votes: parsed.output.votes,
    });
    const poll = data[0];
    if (!poll) return jsonNoStore({ error: 'not_found' }, 404);
    return jsonNoStore({ poll });
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'POST /api/public/poll/[token]/vote', requestId: locals.requestId },
      {
        passUpstream: [],
        codes: {
          '42501': { status: 404, error: 'not_found' },
          '22023': { status: 400, error: 'poll_closed_or_invalid' },
          '53400': { status: 429, error: 'rate_limited' },
        },
      },
    );
  }
};
