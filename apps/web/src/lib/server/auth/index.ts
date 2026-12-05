/**
 * ZERØ TOUR'S AUTH INTERFACE (ADR-318). The app asks this module, and only this
 * module, for anything about who is signed in: the session, the user and
 * the token's subject, sign-in, sign-up, sign-out, refresh and password
 * recovery. The provider (Supabase Auth today) lives behind it in
 * `./supabase.ts`; moving to another one rewrites that file, not the routes.
 *
 * - `./types.ts`: the neutral shapes (`SessionUser`, `TokenGrant`, results).
 * - `./session.ts`: the httpOnly cookie contract and the fresh session.
 * - `./token.ts`: reading the access token (a JWT whose `sub` is the user).
 * - `./supabase.ts`: the provider, the one file that calls `/auth/v1`.
 *
 * The browser half is `$lib/session.svelte.ts`, which only speaks to
 * `/api/auth/*` and so already knows nothing of the provider.
 * `auth-guard.test.ts` keeps the provider from leaking out of here.
 */

export type {
  AuthHealth,
  GrantResult,
  SessionEnv,
  SessionUser,
  SignUpResult,
  TokenGrant,
} from './types';
export { decodeJwtPayload, jwtSubject } from './token';
export {
  ACCESS_COOKIE,
  clearSessionCookies,
  ensureFreshSession,
  grantFromTokens,
  readValidAccessSession,
  refreshFreshSession,
  setSessionCookies,
  type FreshSession,
} from './session';
export {
  authHealth,
  passwordGrant,
  requestRecovery,
  revokeSession,
  signUp,
  updatePassword,
  verifyRecovery,
} from './supabase';
