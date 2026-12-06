/**
 * What every paid maps call goes through, whoever the provider (ADR-294):
 * a quota ticket (`quotaTaker`, monthly per space, the limits in SQL) and
 * the Workers cache (`cached`, per data centre, temporary).
 */

import type { SupabaseEnv } from '$lib/supabase';
import type { MapsKind } from './types';

/** The Workers cache when the runtime has one. */
export function workerCache(platform: unknown): Cache | null {
  const c = (platform as { caches?: { default?: Cache } } | undefined)?.caches?.default;
  return c ?? null;
}

/**
 * A quota ticket for a space. `maps_take` is the service role's only (a
 * member cannot spend the company's quota through PostgREST): the Worker
 * asks it with `SUPABASE_SERVICE_ROLE_KEY` for the user whose JWT already
 * read the leg or the places, and the RPC checks that user's membership.
 * Without the service key, no ticket: the screen degrades as without a
 * provider.
 */
export function quotaTaker(env: SupabaseEnv & { SUPABASE_SERVICE_ROLE_KEY?: string }, userId: string | null, workspaceId: string, fetchFn: typeof fetch = fetch) {
  return async (kind: MapsKind): Promise<boolean> => {
    const key = env.SUPABASE_SERVICE_ROLE_KEY;
    if (!key || !userId) return false;
    try {
      const res = await fetchFn(new URL('/rest/v1/rpc/maps_take', env.PUBLIC_SUPABASE_URL).toString(), {
        method: 'POST',
        headers: { apikey: key, 'content-type': 'application/json', ...(key.startsWith('eyJ') ? { authorization: `Bearer ${key}` } : {}) },
        body: JSON.stringify({ p_workspace_id: workspaceId, p_kind: kind, p_user_id: userId }),
      });
      if (!res.ok) {
        console.warn('[maps] quota refused:', res.status);
        return false;
      }
      return (await res.json()) === true;
    } catch (err) {
      console.warn('[maps] quota refused:', err);
      return false;
    }
  };
}

async function digest(input: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Read through the cache: `fn` runs only on a miss, its answer kept `ttl`
 * seconds. A `ttl` of 0 never keeps anything: a provider whose terms forbid
 * a cache shared between users (TomTom, clause 11.4) is asked every time,
 * and the monthly quota is what bounds it.
 */
export async function cached<T>(cache: Cache | null | undefined, parts: readonly unknown[], ttl: number, fn: () => Promise<T>): Promise<T> {
  if (!cache || ttl <= 0) return fn();
  const req = new Request(`https://maps-cache.zerotour.internal/${await digest(JSON.stringify(parts))}`);
  try {
    const hit = await cache.match(req);
    if (hit) return (await hit.json()) as T;
  } catch {
    // A cache that fails is a miss.
  }
  const value = await fn();
  if (value !== null && value !== undefined) {
    try {
      await cache.put(req, new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json', 'cache-control': `max-age=${ttl}` } }));
    } catch {
      // Not kept: the next ask calls again.
    }
  }
  return value;
}

/** A GET or POST that must answer 200 with JSON; anything else is an error worth a log line. */
export async function getJSON<T>(call: { fetch: typeof fetch }, label: string, url: string, init?: RequestInit): Promise<T> {
  // Unbound on purpose: in a Worker, `obj.fetch(...)` throws «Illegal invocation».
  const fetchFn = call.fetch;
  const res = await fetchFn(url, init);
  if (!res.ok) throw new Error(`${label} ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return (await res.json()) as T;
}
