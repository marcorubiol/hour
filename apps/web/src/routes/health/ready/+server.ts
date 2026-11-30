import type { RequestHandler } from './$types';
import { authHealth, type SessionEnv } from '$lib/server/auth';

/**
 * Readiness probe (Phase 0.9) — "can this Worker serve real traffic".
 * Checks the one hard dependency: Supabase (Auth health endpoint — cheap,
 * unauthenticated, same infrastructure as PostgREST). 503 tells an uptime
 * monitor the app is degraded even though the Worker itself is alive.
 */
export const GET: RequestHandler = async ({ platform }) => {
  const json = (body: unknown, status: number) =>
    new Response(JSON.stringify(body), {
      status,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
      },
    });

  if (!platform?.env) return json({ ok: false, checks: { platform: 'unavailable' } }, 503);
  const env = platform.env as unknown as SessionEnv;

  const health = await authHealth(env);
  return json({ ok: health === 'ok', checks: { supabase: health } }, health === 'ok' ? 200 : 503);
};
