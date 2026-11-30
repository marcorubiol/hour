/**
 * Ficha abierta v4 (`20261201100000_ficha_stay_driver_expenses`):
 *   1. `stay.rooms` and `stay.paid_by` round-trip and trim.
 *   2. `travel_stage.driver_person_id` + `driver_name` round-trip via
 *      `create_travel_stage` / `update_travel_stage`, rejecting foreign person ids.
 *   3. `create_expense` accepts `p_performance_id` and `p_project_id`, and
 *      `list_expenses_for_scope` filters by `p_performance_ids` with parity;
 *      a team member with `read:performance` (without `read:money`) can view
 *      and add expenses and delete their own.
 *   4. `create_asset_version` accepts `p_performance_id` (both outbound and
 *      inbound) while keeping line scope behavior intact.
 */

import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import {
  decodeJwt,
  envReady,
  grantPreset,
  limitedEnvReady,
  login,
  pgGet,
  pgPost,
  pgRpc,
  requireEnv,
  requireLimitedEnv,
  restoreProjectAccess,
  serviceDelete,
} from './_helpers';

const RUN = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const one = <T>(data: T | T[] | null): T | undefined => (Array.isArray(data) ? data[0] : (data ?? undefined));

describe.skipIf(!envReady())('RLS — ficha stay/driver/expenses/assets (20261201100000)', () => {
  let jwt: string;
  let workspaceId: string;
  let projectId: string;
  let personId: string;
  let perfId: string;
  let dateId: string;
  const stayIds: string[] = [];
  const expenseIds: string[] = [];
  const assetIds: string[] = [];

  beforeAll(async () => {
    const env = requireEnv();
    jwt = await login(env.email, env.password);
    const p = await pgGet<{ id: string; workspace_id: string }>(
      'project',
      jwt,
      new URLSearchParams({
        select: 'id,workspace_id,workspace:workspace_id!inner(slug)',
        'workspace.slug': 'eq.playwright',
        slug: 'eq.zzz-e2e-collab',
        deleted_at: 'is.null',
        limit: '1',
      }),
    );
    if (p.rows.length === 0) throw new Error('zzz-e2e-collab missing in playwright');
    projectId = p.rows[0]!.id;
    workspaceId = p.rows[0]!.workspace_id;

    const d = await pgRpc<{ person_id: string }>('create_workspace_person', jwt, {
      p_workspace_id: workspaceId,
      p_full_name: `Zzz Driver ${RUN}`,
    });
    expect(d.status, d.error).toBe(200);
    personId = one(d.data)!.person_id;

    const pf = await pgRpc<{ id: string }>('create_performance', jwt, {
      p_project_id: projectId,
      p_performed_at: '2026-12-15',
      p_venue_name: `ZZZ Ficha Venue ${RUN}`,
      p_city: 'Zaragoza',
    });
    expect(pf.status, pf.error).toBe(200);
    perfId = one(pf.data)!.id;

    const dt = await pgRpc<{ id: string }>('create_date', jwt, {
      p_project_id: projectId,
      p_kind: 'travel_day',
      p_starts_at: '2026-12-15T00:00:00Z',
      p_all_day: true,
      p_origin_city: 'Barcelona',
      p_destination_city: 'Zaragoza',
    });
    expect(dt.status, dt.error).toBe(200);
    dateId = one(dt.data)!.id;
  });

  afterAll(async () => {
    if (!jwt) return;
    for (const id of assetIds) await pgRpc('delete_asset_version', jwt, { p_asset_id: id });
    for (const id of expenseIds) await pgRpc('delete_expense', jwt, { p_expense_id: id });
    for (const id of stayIds) await serviceDelete('stay', new URLSearchParams({ id: `eq.${id}` }));
    if (dateId) await pgRpc('delete_date', jwt, { p_date_id: dateId });
    if (perfId) await pgRpc('delete_performance', jwt, { p_performance_id: perfId });
    if (personId) await pgRpc('delete_workspace_person', jwt, { p_workspace_id: workspaceId, p_person_id: personId });
  });

  test('stay stores and trims rooms and paid_by', async () => {
    const ins = await pgPost<{ id: string; rooms: string | null; paid_by: string | null }>('stay', jwt, {
      project_id: projectId,
      performance_id: perfId,
      name: `Hotel Zzz ${RUN}`,
      check_in: '2026-12-15',
      check_out: '2026-12-16',
      rooms: '  2 dobles + 1 individual  ',
      paid_by: '  La sala  ',
    });
    expect(ins.status).toBeLessThan(300);
    const row = ins.rows[0]!;
    stayIds.push(row.id);
    expect(row.rooms).toBe('2 dobles + 1 individual');
    expect(row.paid_by).toBe('La sala');
  });

  test('travel_stage accepts driver_person_id and driver_name, rejecting foreign person ids', async () => {
    const ok = await pgRpc<{ id: string; driver_person_id: string | null; driver_name: string | null }>(
      'create_travel_stage',
      jwt,
      {
        p_date_id: dateId,
        p_mode: 'car',
        p_from_city: 'Barcelona',
        p_to_city: 'Zaragoza',
        p_driver_person_id: personId,
        p_driver_name: '  Bernat  ',
      },
    );
    expect(ok.status, ok.error).toBe(200);
    const stage = one(ok.data)!;
    expect(stage.driver_person_id).toBe(personId);
    expect(stage.driver_name).toBe('Bernat');

    const bad = await pgRpc('update_travel_stage', jwt, {
      p_stage_id: stage.id,
      p_mode: 'car',
      p_driver_person_id: crypto.randomUUID(),
    });
    expect(bad.status).toBe(400);

    const upd = await pgRpc<{ driver_person_id: string | null; driver_name: string | null }>('update_travel_stage', jwt, {
      p_stage_id: stage.id,
      p_mode: 'car',
      p_driver_person_id: null,
      p_driver_name: 'Conductor externo',
    });
    expect(upd.status, upd.error).toBe(200);
    expect(one(upd.data)!.driver_person_id).toBeNull();
    expect(one(upd.data)!.driver_name).toBe('Conductor externo');
  });

  test('create_expense and list_expenses_for_scope work via p_performance_id', async () => {
    const res = await pgRpc<{ id: string; description: string }>('create_expense', jwt, {
      p_performance_id: perfId,
      p_category: 'fuel',
      p_description: `Zzz Gasolina ${RUN}`,
      p_amount: 64.2,
    });
    expect(res.status, res.error).toBe(200);
    const exp = one(res.data)!;
    expenseIds.push(exp.id);

    const listed = await pgRpc<Array<{ id: string }>>('list_expenses_for_scope', jwt, {
      p_performance_ids: [perfId],
    });
    expect(listed.status, listed.error).toBe(200);
    const rows = Array.isArray(listed.data) ? listed.data : [];
    expect(rows.some((r) => r.id === exp.id)).toBe(true);
  });

  test.skipIf(!limitedEnvReady())('crew with read:performance (no read:money) can view and add expenses', async () => {
    const lim = requireLimitedEnv();
    const limitedJwt = await login(lim.email, lim.password);
    const limitedUid = String(decodeJwt(limitedJwt).sub);

    await grantPreset(jwt, 'project', projectId, limitedUid, 'equip');
    try {
      // Can see existing expenses on the performance
      const see = await pgRpc<Array<{ id: string }>>('list_expenses_for_scope', limitedJwt, {
        p_performance_ids: [perfId],
      });
      expect(see.status, see.error).toBe(200);
      expect((Array.isArray(see.data) ? see.data : []).some((r) => r.id === expenseIds[0])).toBe(true);

      // Can upload a receipt in this workspace
      const canUp = await pgRpc<boolean>('can_add_workspace_expense', limitedJwt, {
        p_workspace_id: workspaceId,
      });
      expect(canUp.status, canUp.error).toBe(200);
      expect(one(canUp.data)).toBe(true);

      // Can create an expense on the performance and delete their own
      const add = await pgRpc<{ id: string }>('create_expense', limitedJwt, {
        p_performance_id: perfId,
        p_category: 'tolls',
        p_description: `Zzz Peaje equipo ${RUN}`,
        p_amount: 14.5,
      });
      expect(add.status, add.error).toBe(200);
      const mine = one(add.data)!;
      expenseIds.push(mine.id);

      // Cannot mark reimbursed (stays edit:money)
      const reimb = await pgRpc('set_expense_reimbursed', limitedJwt, {
        p_expense_id: mine.id,
        p_reimbursed: true,
      });
      expect(reimb.status).toBe(403);

      // Can undo/delete their own expense
      const del = await pgRpc('delete_expense', limitedJwt, { p_expense_id: mine.id });
      expect(del.status, del.error).toBeLessThan(300);
    } finally {
      await restoreProjectAccess(jwt, projectId, limitedUid);
    }
  });

  test('create_asset_version attaches outbound and inbound technical sheets to a performance', async () => {
    const out = await pgRpc<{ id: string; direction: string }>('create_asset_version', jwt, {
      p_performance_id: perfId,
      p_kind: 'tech_sheet',
      p_direction: 'outbound',
      p_url: 'https://example.test/ficha-tecnica-enviada.pdf',
      p_notes: 'Enviada al teatro',
    });
    expect(out.status, out.error).toBe(200);
    assetIds.push(one(out.data)!.id);
    expect(one(out.data)!.direction).toBe('outbound');

    const inbound = await pgRpc<{ id: string; direction: string }>('create_asset_version', jwt, {
      p_performance_id: perfId,
      p_kind: 'stage_plot',
      p_direction: 'inbound',
      p_url: 'https://example.test/plano-teatro.pdf',
      p_notes: 'Plano recibido del teatro',
    });
    expect(inbound.status, inbound.error).toBe(200);
    assetIds.push(one(inbound.data)!.id);
    expect(one(inbound.data)!.direction).toBe('inbound');
  });
});
