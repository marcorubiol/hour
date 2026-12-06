/**
 * The shapes of Zerø Tour's auth interface (ADR-318). Nothing here names the
 * provider: a route sees a `SessionUser` and a `TokenGrant`, never the
 * provider's own user object (Supabase's `user_metadata` stays in
 * `./supabase.ts`).
 */

import type { SupabaseEnv } from '$lib/supabase';

/** Env surface the auth endpoints need. Rate-limit bindings are optional so
 * local Vite development keeps working (see $lib/server/rate-limit.ts). */
export interface SessionEnv extends SupabaseEnv {
  RATE_LIMIT?: KVNamespace;
  LOGIN_RATE_LIMIT?: RateLimit;
}

export interface SessionUser {
  sub: string;
  email: string | null;
  name: string | null;
}

/** An access and a refresh token with the access token's lifetime (OAuth names). */
export interface TokenGrant {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  user?: SessionUser;
}

export type GrantResult =
  | { ok: true; grant: TokenGrant }
  | { ok: false; reason: 'invalid_grant' | 'upstream' };

export type SignUpResult =
  | { ok: true; grant: TokenGrant | null; user: SessionUser | null }
  | { ok: false; reason: 'invalid_signup' | 'upstream' };

export type RecoveryResult = { ok: true } | { ok: false; reason: 'rate_limited' | 'upstream' };

export type UpdatePasswordResult =
  | { ok: true; user: SessionUser | null }
  | { ok: false; reason: 'rejected' | 'expired' | 'upstream' };

/** What the readiness probe reports for the auth service. */
export type AuthHealth = 'ok' | `status_${number}` | 'unreachable';
