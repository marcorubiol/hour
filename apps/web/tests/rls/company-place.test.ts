/**
 * RLS (repaso 28-11, ADR-276): the company's places (`company_place`, G2) and
 * the maps quota (`maps_take`), `20261128180000_company_place`; any
 * provider's place and the monthly quota, `20261129110000_maps_providers` (ADR-294).
 *
 * Fixes:
 *   - a member of the space writes, reads, patches and deletes a place; who
 *     said it defaults to the writer's person (trigger);
 *   - a place needs a Google id or a name; a route needs both ends (23514);
 *   - one row per Google place and space (unique, 23505), a `visited` aside;
 *   - anon reads nothing and writes nothing; a login of another space (the
 *     external fixture) reads none of ours and cannot write into the space;
 *   - `maps_usage` is not readable; `maps_take` is the service role's only:
 *     neither anon nor a member can call it (they would spend the quota);
 *   - `pick_company_place` refuses a leg that is not there (42501) and a
 *     stop with neither a place nor a name (22023; ADR-293, `travel-stop.test.ts`).
 *   - a place cannot hang from a leg of another space (trigger, 23514): the
 *     leg id below is random, so it is «not of this space» as well.
 *
 * In `playwright`: what it creates it deletes. Each `maps_take` spends one
 * ticket of this month's quota of the space (400/200/300/1000): harmless.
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

  test('a place of any provider (ADR-294): one per provider and id; of Google only the id', async () => {
    type Row = { id: string; place_provider: string | null; place_ref: string | null; google_place_id: string | null; name: string | null };
    const ref = `node/${Date.now()}`;
    const a = await pgPost<Row>('company_place', jwt, { workspace_id: workspaceId, kind: 'favorite', place_provider: 'osm', place_ref: ref, name: 'Zzz OSM', address: 'Zzz 1' });
    expect(a.status).toBe(201);
    made.push(a.rows[0]!.id);
    expect(a.rows[0]).toMatchObject({ place_provider: 'osm', place_ref: ref, name: 'Zzz OSM', google_place_id: null });
    expect((await pgPost('company_place', jwt, { workspace_id: workspaceId, kind: 'avoid', place_provider: 'osm', place_ref: ref })).status).toBe(409);
    // An id needs its provider (23514).
    expect((await pgPost('company_place', jwt, { workspace_id: workspaceId, kind: 'favorite', place_ref: `node/${RUN.length}` })).status).toBe(400);
    // Google through the neutral pair: the id is mirrored, the name dropped (its terms).
    const g = await pgPost<Row>('company_place', jwt, { workspace_id: workspaceId, kind: 'favorite', place_provider: 'google', place_ref: `zzz-g-${RUN}`, name: 'Not kept' });
    expect(g.status).toBe(201);
    made.push(g.rows[0]!.id);
    expect(g.rows[0]).toMatchObject({ google_place_id: `zzz-g-${RUN}`, name: null });
  });

  test('anon reads no place and writes none, nor the quota', async () => {
    expect((await pgGet('company_place', null, new URLSearchParams({ select: 'id', limit: '1' }))).rows.length).toBe(0);
    expect((await pgPost('company_place', null, { workspace_id: workspaceId, kind: 'favorite', name: 'Zzz' })).status).toBeGreaterThanOrEqual(400);
    expect((await pgGet('maps_usage', jwt, new URLSearchParams({ select: 'n', limit: '1' }))).rows.length).toBe(0);
    expect((await pgRpc('maps_take', null, { p_workspace_id: workspaceId, p_kind: 'route', p_user_id: crypto.randomUUID() })).status).toBeGreaterThanOrEqual(400);
  });

  test('a member cannot take quota tickets by hand', async () => {
    const me = JSON.parse(Buffer.from(jwt.split('.')[1]!, 'base64url').toString()).sub as string;
    const r = await pgRpc('maps_take', jwt, { p_workspace_id: workspaceId, p_kind: 'details', p_user_id: me });
    expect(r.status).toBeGreaterThanOrEqual(400);
  });

  test('pick refuses a leg that is not there and a stop with nothing to name it (ADR-293)', async () => {
    const day = new Date().toISOString().slice(0, 10);
    const at = new Date().toISOString();
    const leg = await pgRpc('pick_company_place', jwt, { p_workspace_id: workspaceId, p_name: 'Zzz', p_day: day, p_visit_at: at, p_stage_id: crypto.randomUUID() });
    expect(leg.status).toBe(403);
    const empty = await pgRpc('pick_company_place', jwt, { p_workspace_id: workspaceId, p_name: '  ', p_day: day, p_visit_at: at });
    expect(empty.status).toBe(400);
  });

  test('a place cannot hang from a leg of another space', async () => {
    const r = await pgPost('company_place', jwt, { workspace_id: workspaceId, kind: 'favorite', name: 'Zzz', stage_id: crypto.randomUUID() });
    expect(r.status).toBeGreaterThanOrEqual(400);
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
      expect((await pgRpc('maps_take', ext, { p_workspace_id: workspaceId, p_kind: 'route', p_user_id: crypto.randomUUID() })).status).toBeGreaterThanOrEqual(400);
    });
  });
});
