import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { envReady, externalEnvReady, login, pgGet, pgPatch, pgRpc, requireEnv, requireExternalEnv } from './_helpers';

/**
 * 217 (ADR-328): «al aire libre» on the show (`project.outdoor`, not null,
 * default false) with a nullable exception per performance
 * (`performance.outdoor`), and where the audience looks
 * (`performance.audience_facing`, 0..359) (`20261202180000_outdoor_sun`).
 *
 * Fija:
 * - the two performance columns are in the column grant: a member reads them
 *   (without the grant PostgREST answers 403 for the whole select);
 * - who edits the performance writes them by PATCH; the range is the
 *   database's (360 is refused);
 * - `update_project` takes `outdoor` (a boolean only) and returns it; the
 *   default is false;
 * - anon and a session of another space neither read nor write them.
 *
 * Corre SOLO después de aplicar la migración. Autolimpiante: una función ZZZ
 * en `zzz-e2e-collab` (espacio `playwright`), borrada al final, y el
 * proyecto vuelve a `outdoor = false`.
 */
const RUN = Date.now().toString(36);

const one = <T>(data: T | T[] | null): T | undefined => (Array.isArray(data) ? data[0] : (data ?? undefined));

interface Row {
  id: string;
  outdoor: boolean | null;
  audience_facing: number | null;
}

describe.skipIf(!envReady())('al aire libre and the audience’s direction (217, ADR-328)', () => {
  let jwt: string;
  let projectId: string;
  let perfId = '';

  beforeAll(async () => {
    const env = requireEnv();
    jwt = await login(env.email, env.password);
    const p = await pgGet<{ id: string; outdoor: boolean }>('project', jwt, new URLSearchParams({ slug: 'eq.zzz-e2e-collab', select: 'id,outdoor' }));
    expect(p.status).toBe(200);
    projectId = p.rows[0]!.id;
    const perf = await pgRpc<{ id: string }>('create_performance', jwt, {
      p_project_id: projectId,
      p_performed_at: '2031-07-10',
      p_venue_name: `ZZZ RLS Sol ${RUN}`,
    });
    expect(perf.status, perf.error).toBe(200);
    perfId = one(perf.data)!.id;
  }, 60_000);

  afterAll(async () => {
    if (!jwt) return;
    if (projectId) await pgRpc('update_project', jwt, { p_project_id: projectId, p_patch: { outdoor: false } });
    if (perfId) await pgRpc('delete_performance', jwt, { p_performance_id: perfId });
  });

  const read = (token: string | null = jwt) =>
    pgGet<Row>('performance', token, new URLSearchParams({ id: `eq.${perfId}`, select: 'id,outdoor,audience_facing' }));

  it('a member reads the new columns, null by default; the show is not outdoor by default', async () => {
    const r = await read();
    expect(r.status).toBe(200);
    expect(r.rows).toEqual([{ id: perfId, outdoor: null, audience_facing: null }]);
    const p = await pgGet<{ outdoor: boolean }>('project', jwt, new URLSearchParams({ id: `eq.${projectId}`, select: 'outdoor' }));
    expect(p.rows[0]?.outdoor).toBe(false);
  });

  it('who edits the performance writes the exception and the direction', async () => {
    const r = await pgPatch<Row>('performance', jwt, { outdoor: true, audience_facing: 270 }, new URLSearchParams({ id: `eq.${perfId}`, select: 'id,outdoor,audience_facing' }));
    expect(r.status).toBe(200);
    expect(r.rows[0]).toMatchObject({ outdoor: true, audience_facing: 270 });
    const back = await pgPatch<Row>('performance', jwt, { outdoor: null }, new URLSearchParams({ id: `eq.${perfId}`, select: 'id,outdoor' }));
    expect(back.rows[0]?.outdoor).toBeNull();
  });

  it('a direction out of 0..359 is refused by the database', async () => {
    const r = await pgPatch('performance', jwt, { audience_facing: 360 }, new URLSearchParams({ id: `eq.${perfId}` }));
    expect(r.status).toBe(400);
    expect((await read()).rows[0]?.audience_facing).toBe(270);
  });

  it('update_project takes outdoor as a boolean and returns it', async () => {
    const on = await pgRpc<{ outdoor: boolean }>('update_project', jwt, { p_project_id: projectId, p_patch: { outdoor: true } });
    expect(on.status, on.error).toBe(200);
    expect(one(on.data)?.outdoor).toBe(true);
    const bad = await pgRpc('update_project', jwt, { p_project_id: projectId, p_patch: { outdoor: 'yes' } });
    expect(bad.status).toBe(400);
    const untouched = await pgRpc<{ outdoor: boolean }>('update_project', jwt, { p_project_id: projectId, p_patch: {} });
    expect(one(untouched.data)?.outdoor).toBe(true);
  });

  it('nobody outside reads or writes them: not anon, not a session of another space', async () => {
    expect((await read(null)).rows).toEqual([]);
    if (externalEnvReady()) {
      const ext = requireExternalEnv();
      const extJwt = await login(ext.email, ext.password);
      expect((await read(extJwt)).rows).toEqual([]);
      const w = await pgPatch('performance', extJwt, { audience_facing: 10 }, new URLSearchParams({ id: `eq.${perfId}` }));
      expect(w.rows).toEqual([]);
      const p = await pgRpc('update_project', extJwt, { p_project_id: projectId, p_patch: { outdoor: false } });
      expect(p.status).toBe(403);
      expect((await read()).rows[0]?.audience_facing).toBe(270);
    }
  });
});
