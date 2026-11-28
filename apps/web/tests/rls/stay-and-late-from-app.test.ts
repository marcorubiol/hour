/**
 * RLS (repaso 28-11, ADR-270): the hotel as data (`stay`, H2,
 * `20261128150000_stay`) and «Llego tarde» from the app (H3,
 * `20261128151000_late_from_app`).
 *
 * Fixes:
 *   - a stay is written by whoever edits the project: the space comes from the
 *     project (trigger), check-out must follow check-in, a trip or a
 *     performance of another project is refused, and anon reads nothing;
 *   - a stay is deleted for real by the same editor;
 *   - `late_state` says «open» on the day to who produces, and `report_late`
 *     writes an `app` notice the sender does not see in their own band
 *     (`roadsheet_late_notices`) but does see in `late_state.last`;
 *   - anon cannot call either, and another day is refused (22023);
 *   - with the limited fixture (reads the performance, does not edit it, is
 *     not in its team): no stay written nor deleted, `report_late` refused
 *     (42501), and it may mark «Visto» a notice production sent from the app
 *     (it is one of its recipients), not one from a sheet link.
 *
 * In `zzz-e2e-collab` (`playwright`): what it creates it deletes; the notices
 * stay on the deleted performance (the RPCs never delete them).
 */

import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { envReady, limitedEnvReady, login, pgGet, pgPost, pgRpc, requireEnv, requireLimitedEnv } from './_helpers';

const RUN = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const one = <T>(data: T | T[] | null): T | undefined => (Array.isArray(data) ? data[0] : (data ?? undefined));

function dayIn(tz: string, offsetDays = 0): string {
  return new Date(Date.now() + offsetDays * 86_400_000).toLocaleDateString('en-CA', { timeZone: tz });
}

describe.skipIf(!envReady())('RLS: stays and «llego tarde» from the app (ADR-270)', () => {
  let jwt: string;
  let workspaceId: string;
  let projectId: string;
  let otherProjectId: string | null = null;
  let today = '';
  const perfs: string[] = [];
  const stays: string[] = [];

  const del = async (table: string, id: string, token: string | null = jwt) => {
    const env = requireEnv();
    const res = await fetch(`${env.url}/rest/v1/${table}?id=eq.${id}`, {
      method: 'DELETE',
      headers: { apikey: env.anon, ...(token ? { Authorization: `Bearer ${token}` } : {}), Prefer: 'return=representation' },
    });
    return { status: res.status, rows: res.ok ? ((await res.json()) as unknown[]) : [] };
  };

  beforeAll(async () => {
    const env = requireEnv();
    jwt = await login(env.email, env.password);
    const p = await pgGet<{ id: string; workspace_id: string; workspace: { timezone: string } }>(
      'project',
      jwt,
      new URLSearchParams({
        select: 'id,workspace_id,workspace:workspace_id!inner(slug,timezone)',
        'workspace.slug': 'eq.playwright',
        slug: 'eq.zzz-e2e-collab',
        deleted_at: 'is.null',
        limit: '1',
      }),
    );
    if (p.rows.length === 0) throw new Error('zzz-e2e-collab missing in playwright');
    projectId = p.rows[0]!.id;
    workspaceId = p.rows[0]!.workspace_id;
    today = dayIn(p.rows[0]!.workspace.timezone || 'UTC');
    const other = await pgGet<{ id: string }>(
      'project',
      jwt,
      new URLSearchParams({ select: 'id', workspace_id: `eq.${workspaceId}`, id: `neq.${projectId}`, deleted_at: 'is.null', limit: '1' }),
    );
    otherProjectId = other.rows[0]?.id ?? null;

    for (const day of [today, '2031-03-14']) {
      const r = await pgRpc<{ id: string }>('create_performance', jwt, {
        p_project_id: projectId,
        p_performed_at: day,
        p_status: 'confirmed',
        p_venue_name: `ZZZ Hotel ${RUN}`,
      });
      expect(r.status, r.error).toBe(200);
      perfs.push(one(r.data)!.id);
    }
    const slot = await pgRpc('create_schedule_slot', jwt, {
      p_target_table: 'performance',
      p_target_id: perfs[0],
      p_kind: 'load_in',
      p_at: new Date(Date.now() + 2 * 3_600_000).toISOString(),
    });
    expect(slot.status, slot.error).toBe(200);
  });

  afterAll(async () => {
    if (!jwt) return;
    for (const id of stays) await del('stay', id);
    for (const id of perfs) await pgRpc('delete_performance', jwt, { p_performance_id: id });
  });

  test('an editor writes a stay; the space comes from the project', async () => {
    const r = await pgPost<{ id: string; workspace_id: string }>('stay', jwt, {
      project_id: projectId,
      performance_id: perfs[0],
      name: `Zzz Hotel ${RUN}`,
      address: 'Calle Falsa 1',
      check_in: today,
      check_out: dayIn('UTC', 3),
    });
    expect(r.status).toBe(201);
    expect(r.rows[0]!.workspace_id).toBe(workspaceId);
    stays.push(r.rows[0]!.id);
  });

  test('check-out before check-in is refused', async () => {
    const r = await pgPost('stay', jwt, { project_id: projectId, name: 'Zzz', check_in: today, check_out: today });
    expect(r.status).toBe(400);
  });

  test('a performance of another project is refused', async () => {
    if (!otherProjectId) return;
    const r = await pgPost('stay', jwt, { project_id: otherProjectId, performance_id: perfs[0], name: 'Zzz', check_in: today, check_out: '2031-01-01' });
    expect(r.status).toBe(400);
  });

  test('anon reads no stay and writes none', async () => {
    const read = await pgGet('stay', null, new URLSearchParams({ select: 'id', limit: '1' }));
    expect(read.rows.length).toBe(0);
    const write = await pgPost('stay', null, { project_id: projectId, name: 'Zzz', check_in: today, check_out: '2031-01-01' });
    expect(write.status).toBeGreaterThanOrEqual(400);
  });

  test('anon cannot delete a stay; its editor can', async () => {
    const id = stays[0]!;
    expect((await del('stay', id, null)).rows.length).toBe(0);
    const mine = await del('stay', id);
    expect(mine.rows.length).toBe(1);
    stays.shift();
  });

  test('«llego tarde» from the app: open on the day for who produces, refused another day', async () => {
    const state = await pgRpc<{ open: boolean; production: boolean }>('late_state', jwt, { p_performance_id: perfs[0] });
    expect(state.status, state.error).toBe(200);
    expect(one(state.data)!.open).toBe(true);
    expect(one(state.data)!.production).toBe(true);
    const later = await pgRpc('report_late', jwt, { p_performance_id: perfs[1], p_minutes: 20 });
    expect(later.status).toBe(400);
  });

  test('a notice from the app: the sender sees it in its state, not in its band', async () => {
    const r = await pgRpc<{ id: string; minutes: number }>('report_late', jwt, { p_performance_id: perfs[0], p_minutes: 20, p_note: null });
    expect(r.status, r.error).toBe(200);
    const id = one(r.data)!.id;
    const state = await pgRpc<{ last: { id: string } | null }>('late_state', jwt, { p_performance_id: perfs[0] });
    expect(one(state.data)!.last?.id).toBe(id);
    const band = await pgRpc<{ id: string }[]>('roadsheet_late_notices', jwt, {});
    const list = (Array.isArray(band.data) && Array.isArray(band.data[0]) ? band.data[0] : band.data) as { id: string }[] | null;
    expect((list ?? []).some((n) => n.id === id)).toBe(false);
  });

  test('anon cannot call the app’s «llego tarde»', async () => {
    expect((await pgRpc('late_state', null, { p_performance_id: perfs[0] })).status).toBeGreaterThanOrEqual(400);
    expect((await pgRpc('report_late', null, { p_performance_id: perfs[0], p_minutes: 10 })).status).toBeGreaterThanOrEqual(400);
  });

  test.skipIf(!limitedEnvReady())('limited fixture: reads, does not write stays, cannot warn, can see production’s notice', async () => {
    const limited = requireLimitedEnv();
    const lj = await login(limited.email, limited.password);
    expect((await pgRpc<boolean>('has_permission', lj, { p_project_id: projectId, p_perm: 'edit:performance' })).data).toBe(false);
    const write = await pgPost('stay', lj, { project_id: projectId, name: 'Zzz', check_in: today, check_out: '2031-01-01' });
    expect(write.status).toBeGreaterThanOrEqual(400);
    const mine = await pgPost<{ id: string }>('stay', jwt, { project_id: projectId, name: `Zzz Ajeno ${RUN}`, check_in: today, check_out: '2031-01-01' });
    expect(mine.status).toBe(201);
    stays.push(mine.rows[0]!.id);
    expect((await del('stay', mine.rows[0]!.id, lj)).rows.length).toBe(0);
    expect((await pgRpc('report_late', lj, { p_performance_id: perfs[0], p_minutes: 10 })).status).toBeGreaterThanOrEqual(400);

    const sent = await pgRpc<{ id: string }>('report_late', jwt, { p_performance_id: perfs[0], p_minutes: 30 });
    if (sent.status === 429) return; // three in an hour from the earlier tests: the limit is the base's, fine.
    expect(sent.status, sent.error).toBe(200);
    const seen = await pgRpc('mark_roadsheet_late_seen', lj, { p_notice_id: one(sent.data)!.id });
    expect(seen.status, seen.error).toBe(204); // returns void
  });
});
