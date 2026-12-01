/**
 * POST /api/public/roadsheet/:token/late/withdraw: «Retirar aviso» from a
 * personal public road sheet link (181).
 *
 * ANONYMOUS: the token is the capability, same guards and IP rate limit as
 * POST /api/public/roadsheet/:token/late.
 */

import type { RequestHandler } from './$types';
import { pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { jsonNoStore } from '$lib/server/http';
import { allowRequest, clientIp } from '$lib/server/rate-limit';

const TOKEN = /^[0-9a-f]{40,128}$/i;
const IP_RULE = { limit: 10, windowSec: 3600 };

export const POST: RequestHandler = async ({ params, request, platform, locals }) => {
  if (!platform?.env) return jsonNoStore({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv & { RATE_LIMIT?: KVNamespace };

  if (!(await allowRequest(env.RATE_LIMIT, `late-withdraw:${clientIp(request)}`, IP_RULE))) {
    return jsonNoStore({ error: 'rate_limited' }, 429);
  }
  if (!TOKEN.test(params.token)) return jsonNoStore({ error: 'not_found' }, 404);

  try {
    await pgPostRpc(env, 'withdraw_public_roadsheet_late', null, {
      p_token: params.token.toLowerCase(),
    });
    return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'POST /api/public/roadsheet/[token]/late/withdraw', requestId: locals.requestId },
      {
        passUpstream: [],
        codes: {
          '42501': { status: 404, error: 'not_found' },
        },
      },
    );
  }
};
