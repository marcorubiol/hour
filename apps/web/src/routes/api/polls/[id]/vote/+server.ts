/**
 * POST /api/polls/:id/vote — authenticated member votes on candidate options.
 */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { DatePollVoteSchema } from '$lib/date-poll';
import { pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { json } from '$lib/server/http';

const IdSchema = v.pipe(v.string(), v.uuid());

export const POST: RequestHandler = async ({ request, params, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;

  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);

  const idParsed = v.safeParse(IdSchema, params.id);
  if (!idParsed.success) return json({ error: 'invalid_id' }, 400);

  const parsed = v.safeParse(DatePollVoteSchema, await request.json().catch(() => null));
  if (!parsed.success) return json({ error: 'invalid_body' }, 400);

  try {
    const { data } = await pgPostRpc<{ saved: number; voter_key: string; voter_name: string }>(
      env,
      'vote_date_poll',
      jwt,
      { p_poll_id: idParsed.output, p_votes: parsed.output.votes },
    );
    return json({ result: data[0] ?? null });
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'POST /api/polls/[id]/vote', requestId: locals.requestId },
      {
        codes: {
          '22023': { status: 400, error: 'invalid_input' },
          '42501': { status: 403, error: 'forbidden' },
        },
      },
    );
  }
};
