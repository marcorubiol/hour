/**
 * Reading Zerø Tour's access token. The token is a JWT whose `sub` is the user
 * id: true of Supabase Auth today and of any replacement, because PostgREST
 * and RLS read the same claim (ADR-318).
 */

/**
 * Decode a JWT payload without verifying the signature. Fine here: the
 * token either came from the auth provider over TLS moments ago or from a
 * cookie we set ourselves, and authorization is enforced by PostgREST/RLS on
 * every data access. This decode only feeds display identity and expiry checks.
 */
export function decodeJwtPayload(jwt: string): Record<string, unknown> | null {
  try {
    const [, payload] = jwt.split('.');
    if (!payload) return null;
    const b64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    return JSON.parse(atob(padded)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/** El `sub` del JWT (ya validado por PostgREST en cada llamada que importa). */
export function jwtSubject(jwt: string): string | null {
  const sub = decodeJwtPayload(jwt)?.sub;
  return typeof sub === 'string' && sub ? sub : null;
}
