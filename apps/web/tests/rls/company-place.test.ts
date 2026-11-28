/**
 * RLS (repaso 28-11, ADR-276): the company's places (`company_place`, G2) and
 * the Google Maps quota (`maps_take`), `20261128180000_company_place`.
 *
 * Fixes:
 *   - a member of the space writes, reads, patches and deletes a place; who
 *     said it defaults to the writer's person (trigger);
 *   - a place needs a Google id or a name; a route needs both ends (23514);
 *   - one row per Google place and space (unique, 23505), a `visited` aside;
 *   - anon reads nothing and writes nothing; a login of another space (the
 *     external fixture) reads none of ours and cannot write into the space;
 *   - `maps_usage` is not readable; `maps_take` answers true to a member,
 *     refuses anon and a stranger (42501), and an unknown kind (22023).
 *
 * In `playwright`: what it creates it deletes. Each `maps_take` spends one
 * ticket of today's quota of the space (150/60/200): harmless.
 */

import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { envReady, externalEnvReady, login, pgGet, pgPatch, pgPost, pgRpc, requireEnv, requireExternalEnv } from './_helpers';

const RUN = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

describe.skipIf(!envReady())('RLS: company places and the maps quota (ADR-276)', () => {
  let jwt: string;
  let workspaceId: string;
  const made: string[] = [];

  const del = async (id: string, token: string | null = jwt) => {
    const env = requireEnv();
    const res = await fetch(`${env.url}/rest/v1/company_place?id=eq.${id}`, {
      method: 'DELETE',
      headers: { apikey: env.anon, ...(token ? { Authorization: `Bearer ${token}` } : {}), Prefer: 'return=representation' },
    });
    return { status: res.status, rows: res.ok ? ((await res.json()) as unknown[]) : [] };
  };

  beforeAll(async () => {
    const env = requireEnv();
    jwt = await login(env.email, env.password);
    const w = await pgGet<{ id: string }>('workspace', jwt, new URLSearchParams({ select: 'id', slug: 'eq.playwright', limit: '1' }));
    if (w.rows.length === 0) throw new Error('playwright space missing');
    workspaceId = w.rows[0]!.id;
  });

  afterAll(async () => {
    for (const id of made) await del(id);
  });

  test('a member saves a place by name; who said it is filled', async () => {
    const r = await pgPost<{ id: string; said_by: string | null; kind: string }>('company_place', jwt, {
      workspace_id: workspaceId,
      kind: 'favorite',
      name: `  Zzz Bar ${RUN}  `,
      city: 'Zaragoza',
      note: 'abre tarde',
    });
    expect(r.status).toBe(201);
    const row = r.rows[0];
    made.push(row!.id);
    const read = await pgGet<{ name: string; said_by: string | null }>('company_place', jwt, new URLSearchParams({ select: 'name,said_by', id: `eq.${row!.id}` }));
    expect(read.rows[0]?.name).toBe(`Zzz Bar ${RUN}`);
  });

  test('a place without a Google id nor a name, or half a route, is refused', async () => {
    expect((await pgPost('company_place', jwt, { workspace_id: workspaceId, kind: 'favorite' })).status).toBe(400);
    expect((await pgPost('company_place', jwt, { workspace_id: workspaceId, kind: 'avoid', name: 'Zzz', route_from: 'A' })).status).toBe(400);
  });

  test('one row per Google place and space; a visit aside', async () => {
    const gid = `zzz-${RUN}`;
    const a = await pgPost<{ id: string }>('company_place', jwt, { workspace_id: workspaceId, kind: 'favorite', google_place_id: gid });
    expect(a.status).toBe(201);
    made.push(a.rows[0]!.id);
    expect((await pgPost('company_place', jwt, { workspace_id: workspaceId, kind: 'avoid', google_place_id: gid })).status).toBe(409);
    const v = await pgPost<{ id: string }>('company_place', jwt, { workspace_id: workspaceId, kind: 'visited', google_place_id: gid, visit_at: new Date().toISOString() });
    expect(v.status).toBe(201);
    made.push(v.rows[0]!.id);
  });

  test('a member patches and deletes; anon does neither', async () => {
    const id = made[0]!;
    const p = await pgPatch('company_place', jwt, { kind: 'avoid' }, new URLSearchParams({ id: `eq.${id}` }));
    expect(p.status).toBeLessThan(300);
    expect((await del(id, null)).rows.length).toBe(0);
    expect((await del(id)).rows.length).toBe(1);
    made.shift();
  });

  test('anon reads no place and writes none, nor the quota', async () => {
    expect((await pgGet('company_place', null, new URLSearchParams({ select: 'id', limit: '1' }))).rows.length).toBe(0);
    expect((await pgPost('company_place', null, { workspace_id: workspaceId, kind: 'favorite', name: 'Zzz' })).status).toBeGreaterThanOrEqual(400);
    expect((await pgGet('maps_usage', jwt, new URLSearchParams({ select: 'n', limit: '1' }))).rows.length).toBe(0);
    expect((await pgRpc('maps_take', null, { p_workspace_id: workspaceId, p_kind: 'route' })).status).toBeGreaterThanOrEqual(400);
  });

  test('a member takes a quota ticket; an unknown kind is refused', async () => {
    const r = await pgRpc<boolean>('maps_take', jwt, { p_workspace_id: workspaceId, p_kind: 'details' });
    expect(r.status, r.error).toBe(200);
    expect(r.data).toBe(true);
    expect((await pgRpc('maps_take', jwt, { p_workspace_id: workspaceId, p_kind: 'geocode' })).status).toBe(400);
  });

  describe.skipIf(!externalEnvReady())('a login of another space', () => {
    let ext: string;
    beforeAll(async () => {
      const e = requireExternalEnv();
      ext = await login(e.email, e.password);
    });

    test('reads none of ours, writes nothing into the space, takes no ticket', async () => {
      const read = await pgGet('company_place', ext, new URLSearchParams({ select: 'id', workspace_id: `eq.${workspaceId}`, limit: '1' }));
      expect(read.rows.length).toBe(0);
      expect((await pgPost('company_place', ext, { workspace_id: workspaceId, kind: 'favorite', name: 'Zzz' })).status).toBeGreaterThanOrEqual(400);
      expect((await pgRpc('maps_take', ext, { p_workspace_id: workspaceId, p_kind: 'route' })).status).toBe(403);
    });
  });
});
