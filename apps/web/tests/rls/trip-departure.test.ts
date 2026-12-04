/**
 * RLS (repaso 29-11, ADR-297): «¿A qué hora salís?» y «Salimos ahora»,
 * `20261129120000_trip_departure`.
 *
 * Fixes (in `playwright`, project `zzz-e2e-collab`; the goer-who-does-not-edit
 * path, the bolo board line and the «no voy» rule are checked in
 * `supabase/tests/trip_departure.sql` against the local seed):
 *   - who edits sets the planned hour of a trip today «todo el día»: it stops
 *     being all day, with the estimate; «Deshacer» brings it back, once;
 *   - «salimos ahora» by who edits: the real departure; a departure tomorrow
 *     or 13 h ago is refused; an arrival before the departure too; once it
 *     left, a second one changes nothing (`already`, the first one stands);
 *   - the rights the screen reads; anon gets nothing and changes nothing;
 *   - a login of another space reads no rights and sets no hour;
 *   - the bookkeeping table is not reachable through the API.
 *
 * What it creates it removes.
 */

import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { envReady, externalEnvReady, login, pgGet, pgRpc, requireEnv, requireExternalEnv } from './_helpers';

const RUN = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const TODAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date());
const one = <T>(data: T | T[] | null): T | undefined => (Array.isArray(data) ? data[0] : (data ?? undefined));

type Trip = { id: string; all_day: boolean; starts_at: string; ends_at: string | null; departed_at: string | null; arrive_eta: string | null };

describe.skipIf(!envReady())('RLS: trip departure (ADR-297)', () => {
  let jwt: string;
  let projectId: string;
  let tripId: string;
  const made: string[] = [];

  const read = async (token: string | null = jwt) =>
    (await pgGet<Trip>('date', token, new URLSearchParams({ select: 'id,all_day,starts_at,ends_at,departed_at,arrive_eta', id: `eq.${tripId}` }))).rows[0] ?? null;

  beforeAll(async () => {
    const env = requireEnv();
    jwt = await login(env.email, env.password);
    const p = await pgGet<{ id: string }>('project', jwt, new URLSearchParams({ select: 'id', slug: 'eq.zzz-e2e-collab', deleted_at: 'is.null', limit: '1' }));
    projectId = p.rows[0]!.id;
    const r = await pgRpc<{ id: string }>('create_date', jwt, {
      p_project_id: projectId,
      p_status: 'confirmed',
      p_kind: 'travel_day',
      p_starts_at: `${TODAY}T00:00:00Z`,
      p_all_day: true,
      p_title: `ZZZ Salida ${RUN}`,
    });
    expect(r.status).toBe(200);
    tripId = one(r.data)!.id;
    made.push(tripId);
  });

  afterAll(async () => {
    for (const id of made) await pgRpc('delete_date', jwt, { p_date_id: id });
  });

  test('the rights: who edits plans and may say it left', async () => {
    const r = await pgRpc<{ edit: boolean; go: boolean; day: string }>('trip_departure_rights', jwt, { p_date_id: tripId });
    expect(r.status).toBe(200);
    expect(r.data).toMatchObject({ edit: true, go: true, day: TODAY });
  });

  test('the planned hour: no longer all day, with the estimate; undone once', async () => {
    const at = new Date(Date.now() + 2 * 3_600_000);
    if (new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(at) !== TODAY) return; // late at night: nothing to plan today
    const eta = new Date(at.getTime() + 3 * 3_600_000).toISOString();
    const set = await pgRpc('trip_departure', jwt, { p_date_id: tripId, p_at: at.toISOString(), p_eta: eta });
    expect(set.status).toBe(200);
    const row = await read();
    expect(row?.all_day).toBe(false);
    expect(Date.parse(row!.starts_at)).toBe(Date.parse(at.toISOString()));
    expect(Date.parse(row!.arrive_eta!)).toBe(Date.parse(eta));
    expect(row?.departed_at).toBeNull();
    expect((await pgRpc('trip_departure_undo', jwt, { p_date_id: tripId })).status).toBe(200);
    expect((await read())?.all_day).toBe(true);
    expect((await pgRpc('trip_departure_undo', jwt, { p_date_id: tripId })).status).toBe(400);
  });

  test('«salimos ahora»: the real departure, only now or a little before; the first one stands', async () => {
    // The window, on a trip that has not left yet.
    const now = new Date().toISOString();
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString();
    expect((await pgRpc('trip_departure', jwt, { p_date_id: tripId, p_at: tomorrow, p_real: true })).status).toBe(400);
    const old = new Date(Date.now() - 13 * 3_600_000).toISOString();
    expect((await pgRpc('trip_departure', jwt, { p_date_id: tripId, p_at: old, p_real: true })).status).toBe(400);
    const before = new Date(Date.now() - 3_600_000).toISOString();
    expect((await pgRpc('trip_departure', jwt, { p_date_id: tripId, p_at: now, p_eta: before, p_real: true })).status).toBe(400);
    expect((await read())?.departed_at).toBeNull();

    expect((await pgRpc('trip_departure', jwt, { p_date_id: tripId, p_at: now, p_real: true })).status).toBe(200);
    const departed = (await read())?.departed_at;
    expect(departed).not.toBeNull();
    // Twice (another phone, the detection): nothing moves, it says so.
    const again = await pgRpc<{ posted: boolean; already: boolean }>('trip_departure', jwt, { p_date_id: tripId, p_at: tomorrow, p_real: true });
    expect(again.status).toBe(200);
    expect(again.data).toMatchObject({ posted: false, already: true });
    expect(Date.parse((await read())!.departed_at!)).toBe(Date.parse(departed!));
    expect((await pgRpc('trip_departure_undo', jwt, { p_date_id: tripId })).status).toBe(200);
  });

  test('allows post-midnight (00:00–05:59 +1) planned departure and «salimos ahora» on a multi-day trip', async () => {
    const [y, m, d] = TODAY.split('-').map(Number);
    const nextDay = new Date(Date.UTC(y!, m! - 1, d! + 1)).toISOString().slice(0, 10);
    const prevDay = new Date(Date.UTC(y!, m! - 1, d! - 1)).toISOString().slice(0, 10);
    const nightAt = `${nextDay}T01:30:00Z`;
    const nightEta = `${nextDay}T04:00:00Z`;
    const night = await pgRpc('trip_departure', jwt, { p_date_id: tripId, p_at: nightAt, p_eta: nightEta });
    expect(night.status, night.error).toBe(200);
    expect((await pgRpc('trip_departure_undo', jwt, { p_date_id: tripId })).status).toBe(200);

    const multi = await pgRpc<{ id: string }>('create_date', jwt, {
      p_project_id: projectId,
      p_status: 'confirmed',
      p_kind: 'travel_day',
      p_starts_at: `${prevDay}T00:00:00Z`,
      p_ends_at: `${nextDay}T00:00:00Z`,
      p_all_day: true,
      p_title: `ZZZ Tramo Multi ${RUN}`,
    });
    expect(multi.status, multi.error).toBe(200);
    const multiId = one(multi.data)!.id;
    made.push(multiId);

    const real = await pgRpc('trip_departure', jwt, { p_date_id: multiId, p_at: new Date().toISOString(), p_real: true });
    expect(real.status, real.error).toBe(200);
  });

  test('anon: no rights, no hour, no undo', async () => {
    expect((await pgRpc('trip_departure_rights', null, { p_date_id: tripId })).status).toBeGreaterThanOrEqual(400);
    expect((await pgRpc('trip_departure', null, { p_date_id: tripId, p_at: new Date().toISOString(), p_real: true })).status).toBeGreaterThanOrEqual(400);
    expect((await pgRpc('trip_departure_undo', null, { p_date_id: tripId })).status).toBeGreaterThanOrEqual(400);
  });

  test('the undo bookkeeping is not an API table', async () => {
    expect((await pgGet('trip_departure_undo', jwt, new URLSearchParams({ select: '*' }))).status).toBeGreaterThanOrEqual(400);
  });

  describe.skipIf(!externalEnvReady())('a login of another space', () => {
    let ext: string;
    beforeAll(async () => {
      const e = requireExternalEnv();
      ext = await login(e.email, e.password);
    });
    test('reads no rights and sets no hour', async () => {
      const r = await pgRpc('trip_departure_rights', ext, { p_date_id: tripId });
      expect(r.data).toBeNull();
      expect((await pgRpc('trip_departure', ext, { p_date_id: tripId, p_at: new Date().toISOString(), p_real: true })).status).toBe(403);
      expect((await pgRpc('trip_departure_undo', ext, { p_date_id: tripId })).status).toBe(403);
    });
  });
});
