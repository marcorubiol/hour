/**
 * RLS regression: historial de cambios de estado de bolos (`bolo_status_change`,
 * ADR-133; migración 20261202150000_bolo_status_change.sql).
 *
 * Comprueba:
 *   - crear un bolo no genera transiciones;
 *   - cambiar `bolo.status` (proposed -> hold -> confirmed) inserta dos filas
 *     automáticamente con `from_status`, `to_status` y `changed_by`;
 *   - actualizar otros campos del bolo (p. ej. `venue_name`) no duplica filas;
 *   - quien lee dinero (`admin`) las lee; quien no (`limited`) ve 0 filas;
 *   - nadie puede insertar directamente en `bolo_status_change` (solo el trigger);
 *   - `anon` no lee nada.
 */

import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import {
  decodeJwt,
  envReady,
  limitedEnvReady,
  login,
  pgGet,
  pgRpc,
  requireEnv,
  requireLimitedEnv,
} from './_helpers';

const RUN = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const one = <T>(d: T | T[] | null): T | undefined => (Array.isArray(d) ? d[0] : (d ?? undefined));

interface ChangeRow {
  id: string;
  bolo_id: string;
  from_status: string;
  to_status: string;
  changed_by: string | null;
  changed_at: string;
}

describe.skipIf(!envReady() || !limitedEnvReady())('RLS: bolo_status_change (ADR-133)', () => {
  let adminJwt: string;
  let adminUserId: string;
  let limitedJwt: string;
  let projectId: string;
  let workspaceId: string;
  let boloId = '';

  beforeAll(async () => {
    const admin = requireEnv();
    adminJwt = await login(admin.email, admin.password);
    adminUserId = String(decodeJwt(adminJwt).sub);
    const limited = requireLimitedEnv();
    limitedJwt = await login(limited.email, limited.password);

    const proj = await pgGet<{ id: string; workspace_id: string }>(
      'project',
      adminJwt,
      new URLSearchParams({ slug: 'eq.zzz-rls-foreign-project', select: 'id,workspace_id' }),
    );
    projectId = proj.rows[0]!.id;
    workspaceId = proj.rows[0]!.workspace_id;

    const bolo = await pgRpc<{ id: string }>('create_bolo', adminJwt, {
      p_project_id: projectId,
      p_venue_name: `RLS BoloStatus ${RUN}`,
      p_fee_amount: 1200,
      p_status: 'proposed',
    });
    expect(bolo.status, bolo.error).toBe(200);
    boloId = one(bolo.data)!.id;
  });

  afterAll(async () => {
    if (boloId) {
      await pgRpc('delete_bolo', adminJwt, { p_bolo_id: boloId });
    }
  });

  test('registra transiciones de status, ignora otras ediciones, respeta read:money y bloquea INSERT directo', async () => {
    const initial = await pgGet<ChangeRow>(
      'bolo_status_change',
      adminJwt,
      new URLSearchParams({ bolo_id: `eq.${boloId}`, order: 'changed_at.asc' }),
    );
    expect(initial.status).toBe(200);
    expect(initial.rows).toHaveLength(0);

    // proposed -> hold
    const toHold = await pgRpc('update_bolo_status', adminJwt, {
      p_bolo_id: boloId,
      p_status: 'hold',
    });
    expect(toHold.status, toHold.error).toBe(200);

    // editar otro campo (caché) no añade fila
    const changeFee = await pgRpc('update_bolo_fee', adminJwt, {
      p_bolo_id: boloId,
      p_fee_amount: 1500,
      p_fee_currency: 'EUR',
    });
    expect(changeFee.status, changeFee.error).toBe(200);

    // hold -> confirmed
    const toConfirmed = await pgRpc('update_bolo_status', adminJwt, {
      p_bolo_id: boloId,
      p_status: 'confirmed',
    });
    expect(toConfirmed.status, toConfirmed.error).toBe(200);

    const rows = await pgGet<ChangeRow>(
      'bolo_status_change',
      adminJwt,
      new URLSearchParams({ bolo_id: `eq.${boloId}`, order: 'changed_at.asc' }),
    );
    expect(rows.status).toBe(200);
    expect(rows.rows).toHaveLength(2);
    expect(rows.rows[0]).toMatchObject({ from_status: 'proposed', to_status: 'hold', changed_by: adminUserId });
    expect(rows.rows[1]).toMatchObject({ from_status: 'hold', to_status: 'confirmed', changed_by: adminUserId });

    // Usuario sin read:money en el proyecto no ve nada
    const denied = await pgGet<ChangeRow>(
      'bolo_status_change',
      limitedJwt,
      new URLSearchParams({ bolo_id: `eq.${boloId}` }),
    );
    expect(denied.status).toBe(200);
    expect(denied.rows).toHaveLength(0);

    // anon no lee nada
    const anon = await pgGet<ChangeRow>(
      'bolo_status_change',
      null,
      new URLSearchParams({ bolo_id: `eq.${boloId}` }),
    );
    expect(anon.status).toBeGreaterThanOrEqual(400);

    // INSERT directo denegado (solo el trigger escribe)
    const baseUrl = process.env.PUBLIC_SUPABASE_URL!;
    const anonKey = process.env.PUBLIC_SUPABASE_ANON_KEY!;
    const forged = await fetch(`${baseUrl}/rest/v1/bolo_status_change`, {
      method: 'POST',
      headers: {
        apikey: anonKey,
        authorization: `Bearer ${adminJwt}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        workspace_id: workspaceId,
        project_id: projectId,
        bolo_id: boloId,
        from_status: 'confirmed',
        to_status: 'cancelled',
      }),
    });
    expect(forged.status).toBe(403);
  });
});
