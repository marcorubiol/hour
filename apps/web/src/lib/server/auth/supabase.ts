/**
 * The provider behind Zerø Tour's auth interface: Supabase Auth (GoTrue) over its
 * REST API, `/auth/v1`. This is the only file of the app that talks to it
 * (ADR-318, guarded by `auth-guard.test.ts`); a different provider replaces
 * this file and keeps the shapes of `./types.ts`.
 *
 * The browser never talks to it: every call here runs in the Worker.
 */

import type {
  AuthHealth,
  GrantResult,
  RecoveryResult,
  SessionEnv,
  SessionUser,
  SignUpResult,
  TokenGrant,
  UpdatePasswordResult,
} from './types';

/** Supabase's user object, as far as Zerø Tour reads it. */
interface SupabaseAuthUser {
  id: string;
  email?: string | null;
  user_metadata?: Record<string, unknown>;
}

/** A grant as Supabase answers it: the user is the provider's own object. */
type SupabaseGrant = Omit<TokenGrant, 'user'> & { user?: SupabaseAuthUser | null };

function nameFromMetadata(meta: Record<string, unknown> | undefined): string | null {
  if (!meta) return null;
  for (const key of ['display_name', 'full_name', 'name']) {
    const v = meta[key];
    if (typeof v === 'string' && v.length > 0) return v;
  }
  return null;
}

function toSessionUser(user: SupabaseAuthUser): SessionUser {
  return {
    sub: user.id,
    email: user.email ?? null,
    name: nameFromMetadata(user.user_metadata),
  };
}

function toGrant(body: SupabaseGrant): TokenGrant {
  const { user, ...tokens } = body;
  return user ? { ...tokens, user: toSessionUser(user) } : tokens;
}

/** The session user carried by an access token's claims (Supabase puts the
 * profile name under `user_metadata`). */
export function userFromClaims(claims: Record<string, unknown>): SessionUser | null {
  const sub = claims.sub;
  if (typeof sub !== 'string' || !sub) return null;
  return {
    sub,
    email: typeof claims.email === 'string' ? claims.email : null,
    name: nameFromMetadata(claims.user_metadata as Record<string, unknown> | undefined),
  };
}

function headers(env: SessionEnv, accessToken?: string): Record<string, string> {
  return {
    apikey: env.PUBLIC_SUPABASE_ANON_KEY,
    'content-type': 'application/json',
    ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
  };
}

async function tokenGrant(
  env: SessionEnv,
  grantType: 'password' | 'refresh_token',
  body: Record<string, string>,
): Promise<GrantResult> {
  let res: Response;
  try {
    res = await fetch(`${env.PUBLIC_SUPABASE_URL}/auth/v1/token?grant_type=${grantType}`, {
      method: 'POST',
      headers: headers(env),
      body: JSON.stringify(body),
    });
  } catch {
    return { ok: false, reason: 'upstream' };
  }
  if (!res.ok) {
    // 4xx = the grant itself is bad (wrong password, revoked/reused refresh
    // token); anything else is Supabase being unavailable.
    return { ok: false, reason: res.status < 500 ? 'invalid_grant' : 'upstream' };
  }
  const grant = (await res.json()) as SupabaseGrant;
  if (!grant.access_token || !grant.refresh_token) return { ok: false, reason: 'upstream' };
  return { ok: true, grant: toGrant(grant) };
}

export function passwordGrant(env: SessionEnv, email: string, password: string): Promise<GrantResult> {
  return tokenGrant(env, 'password', { email, password });
}

export function refreshGrant(env: SessionEnv, refreshToken: string): Promise<GrantResult> {
  return tokenGrant(env, 'refresh_token', { refresh_token: refreshToken });
}

/** The name lands in the auth user's metadata as `full_name`, which
 * `handle_new_user` copies into `user_profile`. */
export async function signUp(
  env: SessionEnv,
  email: string,
  password: string,
  fullName: string,
): Promise<SignUpResult> {
  let response: Response;
  try {
    response = await fetch(`${env.PUBLIC_SUPABASE_URL}/auth/v1/signup`, {
      method: 'POST',
      headers: headers(env),
      body: JSON.stringify({
        email,
        password,
        data: { full_name: fullName },
      }),
    });
  } catch {
    return { ok: false, reason: 'upstream' };
  }
  if (!response.ok) {
    return {
      ok: false,
      reason: response.status < 500 ? 'invalid_signup' : 'upstream',
    };
  }

  const body = (await response.json()) as Partial<SupabaseGrant> & {
    user?: SupabaseAuthUser | null;
  };
  const grant =
    body.access_token && body.refresh_token && typeof body.expires_in === 'number'
      ? toGrant(body as SupabaseGrant)
      : null;
  return { ok: true, grant, user: body.user ? toSessionUser(body.user) : null };
}

/**
 * PASSWORD RECOVERY (tarea 132), Worker-mediated like the sign-in: the
 * browser never talks to Supabase Auth. Supabase sends the mail; its link
 * comes back to `/login?mode=reset`, and the new password is set here.
 *
 * `requestRecovery` answers only whether Supabase took the request: a known
 * and an unknown address look the same to the caller (no oracle).
 */
export async function requestRecovery(env: SessionEnv, email: string, redirectTo: string): Promise<RecoveryResult> {
  let res: Response;
  try {
    res = await fetch(`${env.PUBLIC_SUPABASE_URL}/auth/v1/recover?redirect_to=${encodeURIComponent(redirectTo)}`, {
      method: 'POST',
      headers: headers(env),
      body: JSON.stringify({ email }),
    });
  } catch {
    return { ok: false, reason: 'upstream' };
  }
  if (res.status === 429) return { ok: false, reason: 'rate_limited' };
  // A 4xx about the address itself is not said either: same answer as a send.
  if (res.status >= 500) return { ok: false, reason: 'upstream' };
  return { ok: true };
}

/**
 * The link's one-time token, traded for a session. The trade happens when
 * the person sends the new password, not when the page opens: a mail
 * scanner that follows the link does not spend it.
 */
export async function verifyRecovery(env: SessionEnv, tokenHash: string): Promise<GrantResult> {
  let res: Response;
  try {
    res = await fetch(`${env.PUBLIC_SUPABASE_URL}/auth/v1/verify`, {
      method: 'POST',
      headers: headers(env),
      body: JSON.stringify({ type: 'recovery', token_hash: tokenHash }),
    });
  } catch {
    return { ok: false, reason: 'upstream' };
  }
  if (!res.ok) return { ok: false, reason: res.status < 500 ? 'invalid_grant' : 'upstream' };
  const grant = (await res.json()) as SupabaseGrant;
  if (!grant.access_token || !grant.refresh_token) return { ok: false, reason: 'upstream' };
  return { ok: true, grant: toGrant(grant) };
}

/** The new password, under the recovery session. A 4xx is a password Supabase refuses (too weak, the same). */
export async function updatePassword(
  env: SessionEnv,
  accessToken: string,
  password: string,
): Promise<UpdatePasswordResult> {
  let res: Response;
  try {
    res = await fetch(`${env.PUBLIC_SUPABASE_URL}/auth/v1/user`, {
      method: 'PUT',
      headers: headers(env, accessToken),
      body: JSON.stringify({ password }),
    });
  } catch {
    return { ok: false, reason: 'upstream' };
  }
  if (res.status === 401 || res.status === 403) return { ok: false, reason: 'expired' };
  if (!res.ok) return { ok: false, reason: res.status < 500 ? 'rejected' : 'upstream' };
  const user = (await res.json()) as SupabaseAuthUser | null;
  return { ok: true, user: user ? toSessionUser(user) : null };
}

/** Best-effort server-side revocation on logout. Cookie clearing is the
 * real logout; this additionally invalidates the refresh token at Supabase
 * so a previously-exfiltrated copy dies too. */
export async function revokeSession(env: SessionEnv, accessToken: string): Promise<void> {
  try {
    await fetch(`${env.PUBLIC_SUPABASE_URL}/auth/v1/logout`, {
      method: 'POST',
      headers: {
        apikey: env.PUBLIC_SUPABASE_ANON_KEY,
        Authorization: `Bearer ${accessToken}`,
      },
    });
  } catch {
    /* revocation is best-effort: the cookies are cleared regardless */
  }
}

/** Readiness: Auth's health endpoint (cheap, unauthenticated, same
 * infrastructure as PostgREST). */
export async function authHealth(env: SessionEnv): Promise<AuthHealth> {
  try {
    const res = await fetch(`${env.PUBLIC_SUPABASE_URL}/auth/v1/health`, {
      headers: { apikey: env.PUBLIC_SUPABASE_ANON_KEY },
      signal: AbortSignal.timeout(3000),
    });
    return res.ok ? 'ok' : `status_${res.status}`;
  } catch {
    return 'unreachable';
  }
}
