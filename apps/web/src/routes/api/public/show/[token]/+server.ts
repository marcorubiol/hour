/**
 * GET /api/public/show/:token — the public show sheet (tarea 199). No auth:
 * the token is the capability (24 random bytes, revocable). The
 * `get_public_show` RPC runs as anon and already returns only what is public:
 * the show's and the company's names, the share's own texts, the current
 * master rider and its version history. A private file of the space comes
 * back only as `has_private_file` (the RPC never returns its path) and is
 * linked through `./file`.
 *
 * `private, no-store`: a revoked link must die on the next request, and
 * `no-referrer` keeps the token out of whatever the page links to. A per-IP
 * window bounds a script walking tokens.
 */

import type { RequestHandler } from './$types';
import { pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { json } from '$lib/server/http';
import { allowRequest, clientIp } from '$lib/server/rate-limit';
import { publicRiderFileHref } from '$lib/rider-version';
import { PUBLIC_HEADERS, PUBLIC_SHOW_RULE, SHOW_TOKEN, type PublicShow } from '$lib/server/rider';

export const GET: RequestHandler = async ({ params, request, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500, PUBLIC_HEADERS);
  const env = platform.env as unknown as SupabaseEnv;
  const waitUntil = platform.ctx?.waitUntil?.bind(platform.ctx);
  if (!(await allowRequest(platform.env.RATE_LIMIT, `pub-show:${clientIp(request)}`, PUBLIC_SHOW_RULE, waitUntil))) {
    return json({ error: 'rate_limited' }, 429, PUBLIC_HEADERS);
  }
  if (!SHOW_TOKEN.test(params.token)) return json({ error: 'not_found' }, 404, PUBLIC_HEADERS);

  try {
    const { data } = await pgPostRpc<PublicShow | null>(env, 'get_public_show', null, { p_token: params.token });
    const show = data[0];
    if (!show) return json({ error: 'not_found' }, 404, PUBLIC_HEADERS);
    const rider = show.current_rider
      ? { ...show.current_rider, file_url: publicRiderFileHref(show.current_rider, params.token) }
      : null;
    return json({ show: { ...show, current_rider: rider } }, 200, PUBLIC_HEADERS);
  } catch (err) {
    // Anonymous surface: opaque errors, details to the server log only, and
    // the same no-store / no-referrer as every other answer here.
    const res = pgErrorResponse(err, { route: 'GET /api/public/show/[token]', requestId: locals.requestId }, { passUpstream: [] });
    for (const [k, v] of Object.entries(PUBLIC_HEADERS)) res.headers.set(k, v);
    return res;
  }
};
