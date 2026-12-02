/**
 * POST /api/polls/:id/close — closes a poll. With `option_id`, confirms that
 * candidate option and creates a real `confirmed` row in `public.date`. Without
 * `option_id`, cancels the poll.
 */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { DatePollCloseSchema } from '$lib/date-poll';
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

  const parsed = v.safeParse(DatePollCloseSchema, await request.json().catch(() => ({})));
  if (!parsed.success) return json({ error: 'invalid_body' }, 400);

  try {
    const { data } = await pgPostRpc<{
      poll_id: string;
      status: string;
      chosen_option_id: string | null;
      created_date_id: string | null;
      date?: Record<string, unknown>;
    }>(env, 'close_date_poll', jwt, {
      p_poll_id: idParsed.output,
      p_option_id: parsed.output.option_id ?? null,
    });
    return json({ result: data[0] ?? null });
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'POST /api/polls/[id]/close', requestId: locals.requestId },
      {
        codes: {
          '22023': { status: 400, error: 'invalid_input' },
          '42501': { status: 403, error: 'forbidden' },
        },
      },
    );
  }
};
