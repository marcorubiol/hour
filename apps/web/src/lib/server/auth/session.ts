/**
 * Server-side session management — the httpOnly-cookie half of auth
 * (Phase 0.9 hardening gate, replaces the localStorage JWT).
 *
 * The browser never holds the durable session: login/refresh happen
 * Worker-side against the auth provider (`./supabase.ts`) and land as two
 * httpOnly cookies, so XSS can never exfiltrate the refresh token. The short-lived access token
 * IS handed to JS on request via /api/auth/token — Supabase Realtime and
 * the has_permission RPC are cross-origin and need the raw JWT — which
 * caps an XSS steal at ≤1 h instead of a permanent session.
 *
 * Cookie contract:
 *   hour_at — access token. Path=/, Max-Age = the token's own expiry, so
 *             an expired session reads as "no cookie" and every consumer
 *             converges on the same 401 → refresh → retry path.
 *   hour_rt — refresh token. Path=/api/auth (only the auth endpoints ever
 *             see it on the wire), 60-day window, rotated on every refresh.
 * Both: HttpOnly, SameSite=Strict, Secure outside vite dev.
 */

import type { Cookies } from '@sveltejs/kit';
import { dev } from '$app/environment';
import { refreshGrant, userFromClaims } from './supabase';
import { decodeJwtPayload } from './token';
import type { SessionEnv, SessionUser, TokenGrant } from './types';

export const ACCESS_COOKIE = 'hour_at';
const REFRESH_COOKIE = 'hour_rt';
const REFRESH_COOKIE_PATH = '/api/auth';
const REFRESH_MAX_AGE = 60 * 60 * 24 * 60; // 60 days

/**
 * A grant built from the tokens the default recovery mail leaves in the
 * link's fragment (`#access_token=…&refresh_token=…`), for a project whose
 * mail template has not been switched to the token hash. Its expiry is the
 * access token's own.
 */
export function grantFromTokens(accessToken: string, refreshToken: string): TokenGrant | null {
  const exp = decodeJwtPayload(accessToken)?.exp;
  if (typeof exp !== 'number') return null;
  const expiresIn = Math.floor(exp - Date.now() / 1000);
  if (expiresIn <= 0) return null;
  return { access_token: accessToken, refresh_token: refreshToken, expires_in: expiresIn };
}

export function setSessionCookies(cookies: Cookies, grant: TokenGrant): void {
  cookies.set(ACCESS_COOKIE, grant.access_token, {
    path: '/',
    httpOnly: true,
    secure: !dev,
    sameSite: 'strict',
    maxAge: grant.expires_in,
  });
  cookies.set(REFRESH_COOKIE, grant.refresh_token, {
    path: REFRESH_COOKIE_PATH,
    httpOnly: true,
    secure: !dev,
    sameSite: 'strict',
    maxAge: REFRESH_MAX_AGE,
  });
}

export function clearSessionCookies(cookies: Cookies): void {
  cookies.delete(ACCESS_COOKIE, { path: '/' });
  cookies.delete(REFRESH_COOKIE, { path: REFRESH_COOKIE_PATH });
}

export interface FreshSession {
  jwt: string;
  expiresAt: number; // epoch ms
  user: SessionUser;
}

/**
 * Fast path: read the access cookie if it still has more than 30 s left.
 * Zero network calls, zero KV calls — callers only hit the rate limiter and
 * the auth provider when this returns null and a refresh is actually needed.
 */
export function readValidAccessSession(cookies: Cookies, now = Date.now()): FreshSession | null {
  const at = cookies.get(ACCESS_COOKIE);
  if (!at) return null;
  const claims = decodeJwtPayload(at);
  const exp = typeof claims?.exp === 'number' ? claims.exp * 1000 : 0;
  // 30 s of slack so a token that's about to die doesn't get handed out.
  if (!claims || exp <= now + 30_000) return null;
  const user = userFromClaims(claims);
  if (!user) return null;
  return { jwt: at, expiresAt: exp, user };
}

/**
 * Refresh the session using the httpOnly refresh cookie, rotating both
 * cookies on success. Null = no refresh cookie or grant failed.
 * Only callable from routes under /api/auth.
 */
export async function refreshFreshSession(
  cookies: Cookies,
  env: SessionEnv,
): Promise<FreshSession | null> {
  const rt = cookies.get(REFRESH_COOKIE);
  if (!rt) return null;

  const result = await refreshGrant(env, rt);
  if (!result.ok) {
    // A dead refresh token (revoked, rotated elsewhere) means the session
    // is over — clear the cookies so the client stops retrying.
    if (result.reason === 'invalid_grant') clearSessionCookies(cookies);
    return null;
  }

  setSessionCookies(cookies, result.grant);
  const claims = decodeJwtPayload(result.grant.access_token);
  const user = result.grant.user ?? (claims ? userFromClaims(claims) : null);
  if (!user) return null;
  return {
    jwt: result.grant.access_token,
    expiresAt: Date.now() + result.grant.expires_in * 1000,
    user,
  };
}

/**
 * Return a valid session from the request cookies, transparently refreshing
 * (and rotating the cookies) when the access token is expired or about to
 * expire. Null = no session; the caller answers 401.
 *
 * Only callable from routes under /api/auth — the refresh cookie's Path
 * doesn't travel anywhere else.
 */
export async function ensureFreshSession(
  cookies: Cookies,
  env: SessionEnv,
): Promise<FreshSession | null> {
  return readValidAccessSession(cookies) ?? (await refreshFreshSession(cookies, env));
}
