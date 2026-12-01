/**
 * RLS regression: what the folded Hoy card shows (task 183,
 * `20261201230000_card_display_prefs.sql`).
 *
 * - The workspace owner/admin sets and resets the company standard; junk keys
 *   and non-boolean values are dropped by the base.
 * - Who edits the performance sets the bolo override and resets it to NULL
 *   (inherit the company), and reads it back through the performance.
 * - A plain member with Mínim (view) reads the prefs but cannot write either
 *   scope (42501 → 403), and does not get the bolo id.
 * - A performance asked under a workspace that is not its own is 42501, the
 *   same as one that is not there.
 * - An outsider gets 42501 on read and on both writes.
 *
 * Fixture: the test user's own `playwright` workspace (owner) and project
 * `zzz-e2e-collab`. The workspace standard is restored to NULL at the end; the
 * bolo and performance are created here and deleted.
 */
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { envReady, externalEnvReady, limitedEnvReady, login, pgGet, pgRpc, requireEnv, requireExternalEnv, requireLimitedEnv } from './_helpers';

const RUN = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const NOWHERE = '00000000-0000-4000-8000-000000000000';

interface Prefs {
  workspace_id: string;
  workspace: Record<string, boolean> | null;
  bolo: Record<string, boolean> | null;
  bolo_id: string | null;
  can_edit_workspace: boolean;
  can_edit_bolo: boolean;
}

const one = <T>(data: T | T[] | null): T | undefined => (Array.isArray(data) ? data[0] : (data ?? undefined));

describe.skipIf(!envReady())('RLS — card display prefs (task 183)', () => {
  let jwt = '';
  let workspaceId = '';
  let projectId = '';
  let boloId = '';
  let perfId = '';

  beforeAll(async () => {
    const env = requireEnv();
    jwt = await login(env.email, env.password);
    const ws = await pgGet<{ id: string }>('workspace', jwt, new URLSearchParams({ slug: 'eq.playwright', select: 'id' }));
    workspaceId = ws.rows[0]!.id;
    const p = await pgGet<{ id: string }>('project', jwt, new URLSearchParams({ slug: 'eq.zzz-e2e-collab', select: 'id' }));
    projectId = p.rows[0]!.id;

    const bolo = await pgRpc<{ id: string }>('create_bolo', jwt, { p_project_id: projectId, p_venue_name: `RLS card ${RUN}`, p_status: 'proposed' });
    expect(bolo.status, bolo.error).toBe(200);
    boloId = one(bolo.data)!.id;
    const perf = await pgRpc<{ id: string }>('create_performance', jwt, {
      p_project_id: projectId,
      p_performed_at: '2027-03-01',
      p_venue_name: `RLS card ${RUN}`,
      p_bolo_id: boloId,
    });
    expect(perf.status, perf.error).toBe(200);
    perfId = one(perf.data)!.id;
  }, 60_000);

  afterAll(async () => {
    if (!jwt) return;
    if (workspaceId) await pgRpc('set_workspace_card_display_prefs', jwt, { p_workspace_id: workspaceId, p_prefs: null });
    if (perfId) await pgRpc('delete_performance', jwt, { p_performance_id: perfId });
    if (boloId) await pgRpc('delete_bolo', jwt, { p_bolo_id: boloId });
  });

  test('the owner sets the company standard; the base keeps known booleans only', async () => {
    const r = await pgRpc<Record<string, boolean>>('set_workspace_card_display_prefs', jwt, {
      p_workspace_id: workspaceId,
      p_prefs: { hotel: false, crew: true, missing: false, notes: 'no' },
    });
    expect(r.status, r.error).toBe(200);
    expect(r.data).toEqual({ hotel: false, crew: true });

    const read = await pgRpc<Prefs>('get_card_display_prefs', jwt, { p_workspace_id: workspaceId, p_performance_id: null });
    expect(read.status, read.error).toBe(200);
    expect(read.data!.workspace).toEqual({ hotel: false, crew: true });
    expect(read.data!.can_edit_workspace).toBe(true);
  });

  test('an empty standard is NULL (the app default)', async () => {
    const r = await pgRpc('set_workspace_card_display_prefs', jwt, { p_workspace_id: workspaceId, p_prefs: { foo: true } });
    expect(r.status, r.error).toBe(200);
    expect(r.data).toBeNull();
  });

  test('who edits the performance sets the bolo override and resets it to NULL', async () => {
    const set = await pgRpc('set_bolo_card_display_prefs', jwt, { p_bolo_id: boloId, p_prefs: { hotel: true, venue: true } });
    expect(set.status, set.error).toBe(200);
    expect(set.data).toEqual({ hotel: true, venue: true });

    const read = await pgRpc<Prefs>('get_card_display_prefs', jwt, { p_workspace_id: workspaceId, p_performance_id: perfId });
    expect(read.status, read.error).toBe(200);
    expect(read.data!.bolo).toEqual({ hotel: true, venue: true });
    expect(read.data!.bolo_id).toBe(boloId);
    expect(read.data!.can_edit_bolo).toBe(true);
    expect(read.data!.workspace_id).toBe(workspaceId);

    const reset = await pgRpc('set_bolo_card_display_prefs', jwt, { p_bolo_id: boloId, p_prefs: null });
    expect(reset.status, reset.error).toBe(200);
    const after = await pgRpc<Prefs>('get_card_display_prefs', jwt, { p_workspace_id: workspaceId, p_performance_id: perfId });
    expect(after.data!.bolo).toBeNull();
  });

  test('a bolo that is not there is the same answer as one you cannot edit', async () => {
    const r = await pgRpc('set_bolo_card_display_prefs', jwt, { p_bolo_id: NOWHERE, p_prefs: { hotel: false } });
    expect(r.status).toBe(403);
  });

  test('a performance asked under another workspace is the same answer as none', async () => {
    const r = await pgRpc('get_card_display_prefs', jwt, { p_workspace_id: NOWHERE, p_performance_id: perfId });
    expect(r.status).toBe(403);
    expect(r.error).toContain('42501');
  });

  test.skipIf(!limitedEnvReady())('a Mínim member reads, but writes neither scope and never sees the bolo id', async () => {
    const lim = requireLimitedEnv();
    const limJwt = await login(lim.email, lim.password);
    const read = await pgRpc<Prefs>('get_card_display_prefs', limJwt, { p_workspace_id: workspaceId, p_performance_id: perfId });
    expect(read.status, read.error).toBe(200);
    expect(read.data!.bolo_id).toBeNull();
    expect(read.data!.can_edit_bolo).toBe(false);
    expect(read.data!.can_edit_workspace).toBe(false);

    const ws = await pgRpc('set_workspace_card_display_prefs', limJwt, { p_workspace_id: workspaceId, p_prefs: { hotel: false } });
    expect(ws.status).toBe(403);
    expect(ws.error).toContain('42501');
    const bolo = await pgRpc('set_bolo_card_display_prefs', limJwt, { p_bolo_id: boloId, p_prefs: { hotel: false } });
    expect(bolo.status).toBe(403);
    expect(bolo.error).toContain('42501');
  });

  test.skipIf(!externalEnvReady())('an outsider reads nothing and writes nothing', async () => {
    const ext = requireExternalEnv();
    const extJwt = await login(ext.email, ext.password);
    for (const [fn, args] of [
      ['get_card_display_prefs', { p_workspace_id: workspaceId, p_performance_id: perfId }],
      ['get_card_display_prefs', { p_workspace_id: workspaceId, p_performance_id: null }],
      ['set_workspace_card_display_prefs', { p_workspace_id: workspaceId, p_prefs: { hotel: false } }],
      ['set_bolo_card_display_prefs', { p_bolo_id: boloId, p_prefs: { hotel: false } }],
    ] as const) {
      const r = await pgRpc(fn, extJwt, args);
      expect(r.status, fn).toBe(403);
      expect(r.error, fn).toContain('42501');
    }
  });
});
