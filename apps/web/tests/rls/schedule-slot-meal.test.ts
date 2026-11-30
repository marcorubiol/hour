import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { envReady, externalEnvReady, login, pgGet, pgPatch, pgPost, pgRpc, requireEnv, requireExternalEnv } from './_helpers';

/**
 * ADR-308: dónde hemos quedado para comer es un momento de la escaleta, de
 * tipo `lunch` o `dinner`, que apunta a un sitio: `place_id` (un sitio de la
 * compañía) o `address` (una dirección suelta)
 * (`20261130100000_meal_slot`).
 *
 * Fija:
 * - la materialización (`replace_schedule_slots`, el cuerpo común que usa
 *   también el Durable Object) lleva el sitio del doc a la fila; con los dos,
 *   gana el sitio de la compañía; la dirección se recorta;
 * - un sitio que no es de este espacio (aquí, un uuid inventado) o una
 *   dirección de dos líneas se quedan en NULL sin tumbar la escaleta;
 * - un doc sin las claves (un Durable Object de antes) no borra el sitio;
 * - borrar el sitio de la compañía deja el momento, sin sitio (ON DELETE SET NULL);
 * - la tabla sigue de solo lectura: nadie cambia el sitio por PATCH directo;
 * - anon no lee la escaleta, y una sesión de otro espacio tampoco.
 *
 * Corre SOLO después de aplicar la migración (sin las columnas, el select
 * de `place_id` da 400). Autolimpiante: un día ZZZ en `zzz-e2e-collab`
 * (espacio `playwright`) y un sitio ZZZ, borrados al final.
 */
const RUN = Date.now().toString(36);
const NOWHERE = '0190a000-0000-7000-8000-00000000dead';

interface SlotRow {
  id: string;
  kind: string | null;
  label: string | null;
  at: string;
  place_id: string | null;
  address: string | null;
}

const one = <T>(data: T | T[] | null): T | undefined => (Array.isArray(data) ? data[0] : (data ?? undefined));

describe.skipIf(!envReady())('the agreed meal is a moment with its place (ADR-308)', () => {
  let jwt: string;
  let projectId: string;
  let workspaceId: string;
  let dayId: string;
  let placeId: string;

  const delPlace = async (id: string) => {
    const env = requireEnv();
    await fetch(`${env.url}/rest/v1/company_place?id=eq.${id}`, {
      method: 'DELETE',
      headers: { apikey: env.anon, Authorization: `Bearer ${jwt}` },
    });
  };

  beforeAll(async () => {
    const env = requireEnv();
    jwt = await login(env.email, env.password);
    const p = await pgGet<{ id: string; workspace_id: string }>('project?select=id,workspace_id&slug=eq.zzz-e2e-collab', jwt);
    expect(p.status).toBe(200);
    projectId = p.rows[0]!.id;
    workspaceId = p.rows[0]!.workspace_id;
    const d = await pgRpc<{ id: string }>('create_date', jwt, {
      p_project_id: projectId,
      p_kind: 'rehearsal',
      p_starts_at: '2031-05-10T10:00:00Z',
      p_title: `ZZZ RLS Meal ${RUN}`,
    });
    expect(d.status, d.error).toBe(200);
    dayId = one(d.data)!.id;
    const place = await pgPost<{ id: string }>('company_place', jwt, { workspace_id: workspaceId, kind: 'favorite', name: `Zzz Le Bibent ${RUN}` });
    expect(place.status).toBe(201);
    placeId = place.rows[0]!.id;
  });

  afterAll(async () => {
    if (dayId) await pgRpc('delete_date', jwt, { p_date_id: dayId });
    if (placeId) await delPlace(placeId);
  });

  const slotsOf = async (token: string | null = jwt) =>
    (
      await pgGet<SlotRow>(
        'schedule_slot',
        token,
        new URLSearchParams({ date_id: `eq.${dayId}`, select: 'id,kind,label,at,place_id,address', order: 'sort' }),
      )
    ).rows;

  const replace = (slots: Record<string, unknown>[]) =>
    pgRpc<SlotRow[]>('replace_schedule_slots', jwt, { p_target_table: 'date', p_target_id: dayId, p_slots: slots });

  it('a meal carries its place to the row; with both, the company place wins; an address is trimmed', async () => {
    const r = await replace([
      { kind: 'lunch', at: '2031-05-10T12:00:00Z', address: '  Plaça Major 1  ' },
      { kind: 'dinner', at: '2031-05-10T19:00:00Z', place_id: placeId, address: 'also this' },
    ]);
    expect(r.status, r.error).toBe(200);
    expect((r.data as SlotRow[]).map((s) => [s.kind, s.place_id, s.address])).toEqual([
      ['lunch', null, 'Plaça Major 1'],
      ['dinner', placeId, null],
    ]);
  });

  it('a place of another space, or an address of two lines, stays NULL and the order is still written', async () => {
    const rows = await slotsOf();
    const r = await replace([
      { id: rows[0]!.id, kind: 'lunch', at: '2031-05-10T12:00:00Z', address: 'two\nlines' },
      { id: rows[1]!.id, kind: 'dinner', at: '2031-05-10T19:00:00Z', place_id: NOWHERE },
    ]);
    expect(r.status, r.error).toBe(200);
    expect((await slotsOf()).map((s) => [s.kind, s.place_id, s.address])).toEqual([
      ['lunch', null, null],
      ['dinner', null, null],
    ]);
  });

  it('a doc without the keys (a Durable Object from before) keeps the place', async () => {
    const rows = await slotsOf();
    const put = await replace([
      { id: rows[0]!.id, kind: 'lunch', at: '2031-05-10T12:00:00Z' },
      { id: rows[1]!.id, kind: 'dinner', at: '2031-05-10T19:00:00Z', place_id: placeId },
    ]);
    expect(put.status, put.error).toBe(200);
    const keep = await replace([
      { id: rows[0]!.id, kind: 'lunch', at: '2031-05-10T12:30:00Z' },
      { id: rows[1]!.id, kind: 'dinner', at: '2031-05-10T19:30:00Z' },
    ]);
    expect(keep.status, keep.error).toBe(200);
    expect((await slotsOf()).map((s) => [s.at, s.place_id])).toEqual([
      ['2031-05-10T12:30:00+00:00', null],
      ['2031-05-10T19:30:00+00:00', placeId],
    ]);
  });

  it('the table stays read-only: the place does not change by a direct PATCH', async () => {
    const dinner = (await slotsOf()).find((s) => s.kind === 'dinner')!;
    const r = await pgPatch('schedule_slot', jwt, { place_id: null, address: 'Zzz smuggled' }, new URLSearchParams({ id: `eq.${dinner.id}` }));
    // No UPDATE grant: 401/403, or a 2xx that touched nothing.
    expect(r.rows).toEqual([]);
    expect((await slotsOf()).find((s) => s.kind === 'dinner')?.place_id).toBe(placeId);
  });

  it('nobody outside reads the order: not anon, not a session of another space', async () => {
    expect(await slotsOf(null)).toEqual([]);
    if (externalEnvReady()) {
      const ext = requireExternalEnv();
      expect(await slotsOf(await login(ext.email, ext.password))).toEqual([]);
    }
  });

  it('deleting the company place leaves the moment, without a place', async () => {
    await delPlace(placeId);
    const dinner = (await slotsOf()).find((s) => s.kind === 'dinner');
    expect(dinner).toMatchObject({ kind: 'dinner', place_id: null, address: null });
    placeId = '';
  });
});
