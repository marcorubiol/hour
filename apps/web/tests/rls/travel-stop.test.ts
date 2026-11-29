/**
 * RLS (repaso 29-11, ADR-293): the stops picked in «Comer» (`travel_stop`),
 * `20261129100000_travel_stop`.
 *
 * Fixes (in `playwright`, a private stop of the day: the fixture login goes
 * on no leg; the leg and performance paths are checked in
 * `supabase/tests/travel_stop.sql` against the local seed):
 *   - picking without a leg nor a show leaves a private stop of the day, with
 *     the picker's person as who put it; its owner reads it;
 *   - of a Google place only the id is kept (a name sent with it is dropped);
 *     an OpenStreetMap place keeps its name, address and point;
 *   - a reference without its provider, or with a path in it (`..`), is refused;
 *   - the table is read-only: a direct insert or update is refused;
 *   - the note is changed and the stop removed only through their RPCs, by
 *     who put it; anon does neither and reads nothing;
 *   - a login of another space (without a person) reads none, cannot pick
 *     into the space, and changes and removes none of ours.
 *
 * What it creates it removes.
 */

import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { envReady, externalEnvReady, login, pgGet, pgPatch, pgPost, pgRpc, requireEnv, requireExternalEnv } from './_helpers';

const RUN = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const DAY = new Date().toISOString().slice(0, 10);
const AT = new Date().toISOString();

type Stop = { id: string; place_provider: string | null; place_ref: string | null; name: string | null; address: string | null; lat: number | null; lng: number | null; note: string | null; added_by: string | null; stage_id: string | null; day: string | null };
const SELECT = 'id,place_provider,place_ref,name,address,lat,lng,note,added_by,stage_id,day';

describe.skipIf(!envReady())('RLS: stops picked in «Comer» (ADR-293)', () => {
  let jwt: string;
  let workspaceId: string;
  let myPerson: string | null = null;
  const made: string[] = [];

  const pick = (token: string | null, args: Record<string, unknown>) =>
    pgRpc<{ stop: string; stop_id: string }>('pick_company_place', token, { p_workspace_id: workspaceId, p_day: DAY, p_visit_at: AT, ...args });
  const read = async (id: string, token: string | null = jwt) =>
    (await pgGet<Stop>('travel_stop', token, new URLSearchParams({ select: SELECT, id: `eq.${id}` }))).rows[0] ?? null;
  const stopId = (r: { data: { stop_id?: string } | null }) => r.data?.stop_id ?? '';

  beforeAll(async () => {
    const env = requireEnv();
    jwt = await login(env.email, env.password);
    const w = await pgGet<{ id: string }>('workspace', jwt, new URLSearchParams({ select: 'id', slug: 'eq.playwright', limit: '1' }));
    if (w.rows.length === 0) throw new Error('playwright space missing');
    workspaceId = w.rows[0]!.id;
    const me = await pgGet<{ person_id: string | null }>('user_profile', jwt, new URLSearchParams({ select: 'person_id', limit: '1' }));
    myPerson = me.rows[0]?.person_id ?? null;
  });

  afterAll(async () => {
    for (const id of made) await pgRpc('remove_travel_stop', jwt, { p_stop_id: id });
  });

  test('a stop by name, without a leg nor a show: private, of the day, who put it filled', async () => {
    const r = await pick(jwt, { p_name: `Zzz Bar ${RUN}`, p_address: 'Plaza 2', p_note: 'abre a las 7' });
    expect(r.status).toBe(200);
    const id = stopId(r);
    made.push(id);
    const row = await read(id);
    expect(row?.name).toBe(`Zzz Bar ${RUN}`);
    expect(row?.stage_id).toBeNull();
    expect(row?.day).toBe(DAY);
    expect(row?.note).toBe('abre a las 7');
    if (myPerson) expect(row?.added_by).toBe(myPerson);
  });

  test('of Google only the id; OpenStreetMap keeps its words and point', async () => {
    const g = await pick(jwt, { p_place_provider: 'google', p_place_ref: `zzz${RUN.replace(/[^A-Za-z0-9]/g, '')}`, p_name: 'Casa Pepe', p_address: 'Calle 1', p_lat: 41.6, p_lng: -0.9 });
    expect(g.status).toBe(200);
    made.push(stopId(g));
    const gr = await read(stopId(g));
    expect(gr?.place_provider).toBe('google');
    expect([gr?.name, gr?.address, gr?.lat, gr?.lng]).toEqual([null, null, null, null]);

    const o = await pick(jwt, { p_place_provider: 'osm', p_place_ref: `node/${Date.now()}`, p_name: 'El Ventorrillo', p_address: 'N-II', p_lat: 41.52, p_lng: 0.35 });
    expect(o.status).toBe(200);
    made.push(stopId(o));
    const or = await read(stopId(o));
    expect([or?.name, or?.lat, or?.lng]).toEqual(['El Ventorrillo', 41.52, 0.35]);
  });

  test('a reference without its provider, or with a path, is refused', async () => {
    expect((await pick(jwt, { p_place_ref: 'node/1' })).status).toBe(400);
    expect((await pick(jwt, { p_place_provider: 'osm', p_place_ref: 'node/../1' })).status).toBe(400);
  });

  test('the table is read-only: no direct insert nor update', async () => {
    expect((await pgPost('travel_stop', jwt, { workspace_id: workspaceId, day: DAY, name: 'Zzz' })).status).toBeGreaterThanOrEqual(400);
    const p = await pgPatch('travel_stop', jwt, { note: 'x' }, new URLSearchParams({ id: `eq.${made[0]}` }));
    expect(p.status).toBeGreaterThanOrEqual(400);
  });

  test('the note through its RPC, by who put it; anon neither changes nor reads', async () => {
    const id = made[0]!;
    expect((await pgRpc('set_travel_stop_note', jwt, { p_stop_id: id, p_note: ' mejor la terraza ' })).status).toBe(200);
    expect((await read(id))?.note).toBe('mejor la terraza');
    expect((await pgRpc('set_travel_stop_note', null, { p_stop_id: id, p_note: 'x' })).status).toBeGreaterThanOrEqual(400);
    expect((await pgRpc('remove_travel_stop', null, { p_stop_id: id })).status).toBeGreaterThanOrEqual(400);
    expect(await read(id, null)).toBeNull();
  });

  test('who put it removes it', async () => {
    const r = await pick(jwt, { p_name: `Zzz Quitar ${RUN}` });
    const id = stopId(r);
    expect((await pgRpc('remove_travel_stop', jwt, { p_stop_id: id })).status).toBeLessThan(300);
    expect(await read(id)).toBeNull();
  });

  describe.skipIf(!externalEnvReady())('a login of another space', () => {
    let ext: string;
    beforeAll(async () => {
      const e = requireExternalEnv();
      ext = await login(e.email, e.password);
    });

    // The external login has no person: `my_person_id()` is NULL, and before
    // 20261129140000 a NULL permission let it change and remove our stops.
    test('reads none of ours, picks nothing into the space, changes and removes nothing', async () => {
      const id = made[0]!;
      const before = await read(id);
      expect(before).not.toBeNull();
      expect(await read(id, ext)).toBeNull();
      expect((await pick(ext, { p_name: 'Zzz' })).status).toBeGreaterThanOrEqual(400);
      expect((await pgRpc('set_travel_stop_note', ext, { p_stop_id: id, p_note: 'x' })).status).toBeGreaterThanOrEqual(400);
      expect((await pgRpc('remove_travel_stop', ext, { p_stop_id: id })).status).toBeGreaterThanOrEqual(400);
      expect((await read(id))?.note).toBe(before?.note);
    });
  });
});
