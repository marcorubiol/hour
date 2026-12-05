import { beforeAll, describe, expect, test } from 'vitest';
import { decodeJwt, envReady, limitedEnvReady, login, pgRpc, requireEnv, requireLimitedEnv } from './_helpers';

/**
 * El usuario de la sesión con nombre propio de Zerø Tour, ADR-318
 * (`20261130300000_current_user_id_wrapper`).
 *
 * Fija:
 * - `current_user_id()` es el `sub` del token de quien llama, y el de cada
 *   sesión el suyo (no un valor cacheado de otra);
 * - sin sesión (anon) devuelve NULL, no «permission denied»: una política sin
 *   `TO` que la use no tumba las lecturas de anon.
 *
 * Solo lectura, sin fixture que limpiar. Va rojo en el caso anon contra un
 * origen sin `20261130300000` (antes, anon no tenía EXECUTE).
 */
describe.skipIf(!envReady())('current_user_id() is the session user (ADR-318)', () => {
  let jwt: string;

  beforeAll(async () => {
    const env = requireEnv();
    jwt = await login(env.email, env.password);
  });

  test('is the caller’s sub', async () => {
    const r = await pgRpc<string>('current_user_id', jwt);
    expect(r.status).toBe(200);
    expect(r.data).toBe(decodeJwt(jwt).sub);
  });

  test.skipIf(!limitedEnvReady())('another session gets its own', async () => {
    const limited = requireLimitedEnv();
    const other = await login(limited.email, limited.password);
    const r = await pgRpc<string>('current_user_id', other);
    expect(r.status).toBe(200);
    expect(r.data).toBe(decodeJwt(other).sub);
    expect(r.data).not.toBe(decodeJwt(jwt).sub);
  });

  test('anon gets NULL, not an error', async () => {
    const r = await pgRpc<string | null>('current_user_id', null);
    expect(r.status).toBe(200);
    expect(r.data).toBeNull();
  });
});
