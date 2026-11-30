/**
 * RLS (30-11): quitar la salida, `20261130400000_trip_departure_clear`.
 *
 * Fixes (in `playwright`, project `zzz-e2e-collab`):
 *   - who edits takes the planned hour off a trip of one day with one leg: the
 *     leg has no hour again (its written arrival stays), the trip is «todo el
 *     día» again, without the estimate; «Deshacer» brings the hour back, once;
 *   - nothing to take off, said (400); the planned hour of a trip that left,
 *     not before its real departure;
 *   - the real departure taken off by who edits: `departed_at` and
 *     `departed_by` back to null, the hours stay; «Deshacer» brings it back;
 *   - the screen's `undo` says only a departure put, not one taken off;
 *   - a trip without legs goes back to «todo el día»;
 *   - anon and a login of another space take nothing off.
 * The goer-who-does-not-edit (who said it left) uses the same check as
 * `trip_departure` (`departed_by` = caller), read here by the code.
 *
 * What it creates it removes.
 */

import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { envReady, externalEnvReady, login, pgGet, pgRpc, requireEnv, requireExternalEnv } from './_helpers';

const RUN = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const TZ = 'Europe/Madrid';
const TODAY = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
const one = <T>(data: T | T[] | null): T | undefined => (Array.isArray(data) ? data[0] : (data ?? undefined));

type Trip = { id: string; all_day: boolean; starts_at: string; ends_at: string | null; departed_at: string | null; departed_by: string | null; arrive_eta: string | null };
type Leg = { id: string; depart_at: string | null; arrive_at: string | null };

describe.skipIf(!envReady())('RLS: taking the departure off (30-11)', () => {
  let jwt: string;
  let projectId: string;
  const made: string[] = [];

  const readTrip = async (id: string) =>
    (await pgGet<Trip>('date', jwt, new URLSearchParams({ select: 'id,all_day,starts_at,ends_at,departed_at,departed_by,arrive_eta', id: `eq.${id}` }))).rows[0] ?? null;
  const readLeg = async (id: string) =>
    (await pgGet<Leg>('travel_stage', jwt, new URLSearchParams({ select: 'id,depart_at,arrive_at', date_id: `eq.${id}`, order: 'position.asc' }))).rows[0] ?? null;

  async function trip(): Promise<string> {
    const r = await pgRpc<{ id: string }>('create_date', jwt, {
      p_project_id: projectId,
      p_status: 'confirmed',
      p_kind: 'travel_day',
      p_starts_at: `${TODAY}T00:00:00Z`,
      p_all_day: true,
      p_title: `ZZZ Quitar ${RUN}`,
    });
    expect(r.status).toBe(200);
    const id = one(r.data)!.id;
    made.push(id);
    return id;
  }

  /** An hour of today still to come, in the trip's clock; null late at night. */
  function later(h: number): string | null {
    const at = new Date(Date.now() + h * 3_600_000);
    return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(at) === TODAY ? at.toISOString() : null;
  }

  beforeAll(async () => {
    const env = requireEnv();
    jwt = await login(env.email, env.password);
    const p = await pgGet<{ id: string }>('project', jwt, new URLSearchParams({ select: 'id', slug: 'eq.zzz-e2e-collab', deleted_at: 'is.null', limit: '1' }));
    projectId = p.rows[0]!.id;
  });

  afterAll(async () => {
    for (const id of made) await pgRpc('delete_date', jwt, { p_date_id: id });
  });

  test('the planned hour off a trip with a leg: back to the gap; undone once', async () => {
    const at = later(1);
    const arrive = later(4);
    if (!at || !arrive) return; // late at night: nothing to plan today
    const id = await trip();
    const leg = await pgRpc('create_travel_stage', jwt, { p_date_id: id, p_mode: 'car', p_from_city: 'Barcelona', p_to_city: 'Zaragoza', p_arrive_at: arrive });
    expect(leg.status, leg.error).toBe(200);
    const legRow = await readLeg(id);
    expect(legRow, 'the leg').not.toBeNull();
    expect((await pgRpc('trip_departure', jwt, { p_date_id: id, p_at: at })).status).toBe(200);
    expect((await readTrip(id))?.all_day).toBe(false);

    const off = await pgRpc<Trip>('trip_departure_clear', jwt, { p_date_id: id, p_real: false });
    expect(off.status).toBe(200);
    const row = await readTrip(id);
    expect(row?.all_day).toBe(true);
    expect(row?.arrive_eta).toBeNull();
    expect(row?.starts_at.slice(0, 10)).toBe(TODAY);
    const l = await readLeg(id);
    expect(l?.depart_at).toBeNull();
    expect(Date.parse(l!.arrive_at!)).toBe(Date.parse(arrive));
    // The screen's «Deshacer» of a departure put: not this one.
    const rights = await pgRpc<{ undo: boolean }>('trip_departure_rights', jwt, { p_date_id: id });
    expect(one(rights.data)?.undo ?? (rights.data as unknown as { undo: boolean }).undo).toBe(false);
    // Nothing left to take off.
    expect((await pgRpc('trip_departure_clear', jwt, { p_date_id: id, p_real: false })).status).toBe(400);

    expect((await pgRpc('trip_departure_undo', jwt, { p_date_id: id })).status).toBe(200);
    expect(Date.parse((await readLeg(id))!.depart_at!)).toBe(Date.parse(at));
    expect((await readTrip(id))?.all_day).toBe(false);
    expect((await pgRpc('trip_departure_undo', jwt, { p_date_id: id })).status).toBe(400);
  });

  test('a trip without legs goes back to «todo el día»', async () => {
    const at = later(1);
    if (!at) return;
    const id = await trip();
    expect((await pgRpc('trip_departure', jwt, { p_date_id: id, p_at: at, p_eta: later(2) })).status).toBe(200);
    expect((await pgRpc('trip_departure_clear', jwt, { p_date_id: id })).status).toBe(200);
    const row = await readTrip(id);
    expect(row).toMatchObject({ all_day: true, ends_at: null, arrive_eta: null });
    expect(Date.parse(row!.starts_at)).toBe(Date.parse(`${TODAY}T00:00:00Z`));
  });

  test('the real departure: off by who edits, the hours stay; the planned hour only after it', async () => {
    const id = await trip();
    const now = new Date().toISOString();
    expect((await pgRpc('trip_departure', jwt, { p_date_id: id, p_at: now, p_real: true })).status).toBe(200);
    const gone = await readTrip(id);
    expect(gone?.departed_at).not.toBeNull();
    // Who said it may take it off: the screen reads it.
    const rights = await pgRpc<{ unset: boolean }>('trip_departure_rights', jwt, { p_date_id: id });
    expect((rights.data as unknown as { unset: boolean }).unset).toBe(true);
    // It left: its planned hour is not taken off before its departure.
    expect((await pgRpc('trip_departure_clear', jwt, { p_date_id: id, p_real: false })).status).toBe(400);

    expect((await pgRpc('trip_departure_clear', jwt, { p_date_id: id, p_real: true })).status).toBe(200);
    const row = await readTrip(id);
    expect(row?.departed_at).toBeNull();
    expect(row?.departed_by).toBeNull();
    expect(row?.starts_at).toBe(gone?.starts_at);
    // Twice: nothing to take off.
    expect((await pgRpc('trip_departure_clear', jwt, { p_date_id: id, p_real: true })).status).toBe(400);
    // «Deshacer» brings it back, with who said it.
    expect((await pgRpc('trip_departure_undo', jwt, { p_date_id: id })).status).toBe(200);
    const back = await readTrip(id);
    expect(Date.parse(back!.departed_at!)).toBe(Date.parse(gone!.departed_at!));
    expect(back?.departed_by).toBe(gone?.departed_by);
  });

  test('anon takes nothing off', async () => {
    const id = made[made.length - 1] ?? (await trip());
    expect((await pgRpc('trip_departure_clear', null, { p_date_id: id, p_real: true })).status).toBeGreaterThanOrEqual(400);
  });

  describe.skipIf(!externalEnvReady())('a login of another space', () => {
    let ext: string;
    beforeAll(async () => {
      const e = requireExternalEnv();
      ext = await login(e.email, e.password);
    });
    test('takes nothing off', async () => {
      const id = made[made.length - 1] ?? (await trip());
      expect((await pgRpc('trip_departure_clear', ext, { p_date_id: id, p_real: true })).status).toBe(403);
      expect((await pgRpc('trip_departure_clear', ext, { p_date_id: id, p_real: false })).status).toBe(403);
    });
  });
});
