/**
 * RLS: la auditoría no guarda lo de las suites y caduca a los 90 días
 * (ADR-316, `20261130200000_audit_log_retention`). Rojo hasta aplicarla.
 *
 * 1. Una escritura auditada en `playwright` (espacio exento) no deja fila en
 *    `audit_log`. El usuario de las suites lee sus propias filas (política
 *    `audit_log_select`: `actor_id = auth.uid()`), así que antes de la
 *    migración el mismo cambio dejaba dos (ida y vuelta).
 *    Sin control positivo a propósito: los fixtures solo escriben en espacios
 *    exentos, y probar que un espacio real se sigue auditando sería escribir
 *    en `muk-cia` o `testing`. Eso lo cubre la prueba local de la migración
 *    (PR) y la propia función, que solo descarta lo de la lista.
 * 2. `audit_log_purge_expired` es de máquina: anon 401, una persona 403.
 * 3. Con la clave de servicio: devuelve cuántas borró (como mucho `p_limit`)
 *    y rechaza un límite fuera de rango (22023 → 400). Borra de verdad hasta
 *    una fila de más de 90 días, que es lo que haría el cron esa noche.
 */

import { beforeAll, describe, expect, test } from 'vitest';
import { envReady, login, pgGet, pgPatch, pgRpc, requireEnv } from './_helpers';

const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

async function serviceRpc<T>(fn: string, args: Record<string, unknown>) {
  const { url, anon } = requireEnv();
  const key = SERVICE_KEY!;
  const res = await fetch(new URL(`/rest/v1/rpc/${fn}`, url), {
    method: 'POST',
    headers: {
      apikey: key.startsWith('eyJ') ? anon : key,
      Authorization: `Bearer ${key}`,
      'content-type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(args),
  });
  const text = await res.text();
  return { status: res.status, data: res.ok && text ? (JSON.parse(text) as T) : null, error: res.ok ? undefined : text };
}

type Row = { id: string; next_action_note: string | null };

describe.skipIf(!envReady())('RLS: retención de la auditoría (ADR-316)', () => {
  let jwt: string;

  beforeAll(async () => {
    const { email, password } = requireEnv();
    jwt = await login(email, password);
  });

  test('1 · un cambio en playwright no deja fila en audit_log', async () => {
    const picked = await pgGet<Row & { workspace: { slug: string } }>(
      'conversation',
      jwt,
      new URLSearchParams({
        select: 'id,next_action_note,workspace!inner(slug)',
        'workspace.slug': 'eq.playwright',
        deleted_at: 'is.null',
        order: 'id.asc',
        limit: '1',
      }),
    );
    expect(picked.rows.length).toBe(1);
    const { id, next_action_note: original } = picked.rows[0];
    const since = new Date(Date.now() - 5_000).toISOString();

    const params = new URLSearchParams({ id: `eq.${id}`, deleted_at: 'is.null', select: 'id,next_action_note' });
    const changed = await pgPatch<Row>('conversation', jwt, { next_action_note: `audit-retention ${Date.now()}` }, params);
    expect(changed.status).toBe(200);
    const restored = await pgPatch<Row>('conversation', jwt, { next_action_note: original }, params);
    expect(restored.status).toBe(200);
    expect(restored.rows[0]?.next_action_note).toBe(original);

    const audit = await pgGet<{ id: string }>(
      'audit_log',
      jwt,
      new URLSearchParams({ select: 'id', entity_id: `eq.${id}`, created_at: `gte.${since}` }),
    );
    expect(audit.status).toBe(200);
    expect(audit.rows).toHaveLength(0);
  });

  test('2 · la purga no es de una persona ni de anon', async () => {
    const asAnon = await pgRpc('audit_log_purge_expired', null, { p_limit: 1 });
    expect(asAnon.status, asAnon.error).toBe(401);
    const asUser = await pgRpc('audit_log_purge_expired', jwt, { p_limit: 1 });
    expect(asUser.status, asUser.error).toBe(403);
  });

  test.skipIf(!SERVICE_KEY)('3 · con la clave de servicio: cuántas borró, y el límite acotado', async () => {
    const ok = await serviceRpc<number>('audit_log_purge_expired', { p_limit: 1 });
    expect(ok.status, ok.error).toBe(200);
    expect(ok.data).toBeGreaterThanOrEqual(0);
    expect(ok.data).toBeLessThanOrEqual(1);

    const zero = await serviceRpc<number>('audit_log_purge_expired', { p_limit: 0 });
    expect(zero.status, zero.error).toBe(400);
  });
});
