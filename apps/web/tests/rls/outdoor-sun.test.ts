import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  decodeJwt,
  envReady,
  externalEnvReady,
  limitedEnvReady,
  login,
  pgGet,
  pgPatch,
  pgRpc,
  requireEnv,
  requireExternalEnv,
  requireLimitedEnv,
} from './_helpers';

/**
 * 217 (ADR-328): «al aire libre» on the show (`project.outdoor`, not null,
 * default false) with a nullable exception per performance
 * (`performance.outdoor`), and where the audience looks
 * (`performance.audience_facing`, 0..359) (`20261203100000_outdoor_sun`).
 *
 * Fija:
 * - the two performance columns are in the column grant: a member reads them
 *   (without the grant PostgREST answers 403 for the whole select);
 * - who edits the performance writes them by PATCH; the range is the
 *   database's (360 is refused);
 * - `update_project` takes `outdoor` (a boolean only) and returns it; the
 *   default is false;
 * - anon and a session of another space neither read nor write them;
 * - a `viewer` of the space and a guest of one bolo read them and write
 *   neither them nor the show's (`update_project`, which since 227 asks for
 *   Coordinació or Direcció on the show: ADR-334).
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
    const r = await pgPatch('performance', jwt, { audience_facing: 360 }, new URLSearchParams({ id: `eq.${perfId}`, select: 'id' }));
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
      const w = await pgPatch('performance', extJwt, { audience_facing: 10 }, new URLSearchParams({ id: `eq.${perfId}`, select: 'id' }));
      expect(w.rows).toEqual([]);
      const p = await pgRpc('update_project', extJwt, { p_project_id: projectId, p_patch: { outdoor: false } });
      expect(p.status).toBe(403);
      expect((await read()).rows[0]?.audience_facing).toBe(270);
    }
  });
});

interface WorkspaceMembershipRow {
  id: string;
  workspace_role: 'owner' | 'admin' | 'member' | 'viewer' | 'guest';
}

/**
 * The limited fixture (`member` of `playwright`, `performer` in
 * `zzz-e2e-collab`) as a `viewer` of the space, and as the guest of one bolo
 * in `zzz-rls-foreign-project` (where it has no other membership). Its role
 * goes back in `finally`; the bolo, its performance and the membership are
 * removed at the end.
 */
describe.skipIf(!envReady() || !limitedEnvReady())('al aire libre: a viewer and a bolo guest read, never write (217)', () => {
  let adminJwt: string;
  let limitedJwt: string;
  let limitedUserId: string;
  let membership: WorkspaceMembershipRow;
  let ownProjectId: string;
  let foreignProjectId: string;
  let ownPerf = '';
  let boloId = '';
  let boloPerf = '';

  const readAs = (token: string, id: string) =>
    pgGet<Row>('performance', token, new URLSearchParams({ id: `eq.${id}`, select: 'id,outdoor,audience_facing' }));

  beforeAll(async () => {
    adminJwt = await login(requireEnv().email, requireEnv().password);
    const limited = requireLimitedEnv();
    limitedJwt = await login(limited.email, limited.password);
    limitedUserId = String(decodeJwt(limitedJwt).sub);

    const ws = await pgGet<{ id: string }>('workspace', adminJwt, new URLSearchParams({ slug: 'eq.playwright', select: 'id' }));
    const m = await pgGet<WorkspaceMembershipRow>(
      'membership',
      adminJwt,
      new URLSearchParams({ level: 'eq.workspace', workspace_id: `eq.${ws.rows[0]!.id}`, user_id: `eq.${limitedUserId}`, select: 'id,workspace_role' }),
    );
    membership = m.rows[0]!;
    // A run that fell halfway could have left the fixture as a viewer.
    expect(membership.workspace_role).toBe('member');

    const own = await pgGet<{ id: string }>('project', adminJwt, new URLSearchParams({ slug: 'eq.zzz-e2e-collab', select: 'id' }));
    ownProjectId = own.rows[0]!.id;
    const foreign = await pgGet<{ id: string }>('project', adminJwt, new URLSearchParams({ slug: 'eq.zzz-rls-foreign-project', select: 'id' }));
    foreignProjectId = foreign.rows[0]!.id;

    const perf = async (projectId: string, bolo?: string) => {
      const r = await pgRpc<{ id: string }>('create_performance', adminJwt, {
        p_project_id: projectId,
        p_performed_at: '2031-07-11',
        p_venue_name: `ZZZ RLS Sol lectores ${RUN}`,
        ...(bolo ? { p_bolo_id: bolo } : {}),
      });
      expect(r.status, r.error).toBe(200);
      return one(r.data)!.id;
    };
    ownPerf = await perf(ownProjectId);
    const b = await pgRpc<{ id: string }>('create_bolo', adminJwt, {
      p_project_id: foreignProjectId,
      p_venue_name: `ZZZ RLS Sol bolo ${RUN}`,
      p_status: 'proposed',
    });
    expect(b.status, b.error).toBe(200);
    boloId = one(b.data)!.id;
    boloPerf = await perf(foreignProjectId, boloId);
    for (const id of [ownPerf, boloPerf]) {
      const w = await pgPatch('performance', adminJwt, { outdoor: true, audience_facing: 200 }, new URLSearchParams({ id: `eq.${id}`, select: 'id' }));
      expect(w.status).toBe(200);
    }
  }, 60_000);

  afterAll(async () => {
    if (!adminJwt) return;
    if (membership && membership.workspace_role !== 'viewer') {
      await pgRpc('update_workspace_member_role', adminJwt, { p_membership_id: membership.id, p_role: membership.workspace_role });
    }
    if (boloId) {
      const access = await pgRpc<{ members: { membership_id: string; user_id: string }[] }>('bolo_access', adminJwt, { p_bolo_id: boloId });
      for (const mm of access.data?.members ?? []) {
        if (mm.user_id === limitedUserId) await pgRpc('revoke_membership', adminJwt, { p_membership_id: mm.membership_id });
      }
    }
    for (const id of [ownPerf, boloPerf]) if (id) await pgRpc('delete_performance', adminJwt, { p_performance_id: id });
    if (boloId) await pgRpc('delete_bolo', adminJwt, { p_bolo_id: boloId });
  });

  /** Neither the performance's columns nor the show's flag move. Since 227 (ADR-334) `update_project` asks for
      Coordinació or Direcció on the show, not the role in the space: the bolo guest is a `member` of the space too,
      and still cannot touch the show. */
  async function cannotWrite(token: string, perfId: string, projectId: string) {
    await pgPatch('performance', token, { outdoor: false, audience_facing: 10 }, new URLSearchParams({ id: `eq.${perfId}`, select: 'id' }));
    expect((await readAs(adminJwt, perfId)).rows[0]).toMatchObject({ outdoor: true, audience_facing: 200 });
    const p = await pgRpc('update_project', token, { p_project_id: projectId, p_patch: { outdoor: true } });
    expect(p.status).not.toBe(200);
    const flag = await pgGet<{ outdoor: boolean }>('project', adminJwt, new URLSearchParams({ id: `eq.${projectId}`, select: 'outdoor' }));
    expect(flag.rows[0]?.outdoor).toBe(false);
  }

  it('a viewer of the space reads them and writes nothing', async () => {
    const changed = await pgRpc('update_workspace_member_role', adminJwt, { p_membership_id: membership.id, p_role: 'viewer' });
    expect(changed.status, changed.error).toBe(204);
    try {
      const r = await readAs(limitedJwt, ownPerf);
      expect(r.status).toBe(200);
      expect(r.rows).toEqual([{ id: ownPerf, outdoor: true, audience_facing: 200 }]);
      await cannotWrite(limitedJwt, ownPerf, ownProjectId);
    } finally {
      await pgRpc('update_workspace_member_role', adminJwt, { p_membership_id: membership.id, p_role: membership.workspace_role });
    }
  });

  it('the guest of one bolo reads its performance’s and writes nothing', async () => {
    const g = await pgRpc<string>('grant_container_preset', adminJwt, {
      p_level: 'bolo',
      p_container_id: boloId,
      p_user_id: limitedUserId,
      p_preset: 'minim',
    });
    expect(g.status, g.error).toBe(200);
    const r = await readAs(limitedJwt, boloPerf);
    expect(r.status).toBe(200);
    expect(r.rows).toEqual([{ id: boloPerf, outdoor: true, audience_facing: 200 }]);
    await cannotWrite(limitedJwt, boloPerf, foreignProjectId);
  });

  /* 216, review 15: why the weather's Worker resolves «al aire libre» for a
     guest (`outdoorFor`): the guest reads the performance, never its show,
     so the show's flag does not reach it. */
  it('the guest of one bolo does not read its show: the project embed comes null', async () => {
    await pgPatch('performance', adminJwt, { outdoor: null }, new URLSearchParams({ id: `eq.${boloPerf}`, select: 'id' }));
    try {
      const r = await pgGet<{ id: string; outdoor: boolean | null; project_id: string; project: unknown }>(
        'performance',
        limitedJwt,
        new URLSearchParams({ id: `eq.${boloPerf}`, select: 'id,outdoor,project_id,project:project_id(outdoor)' }),
      );
      expect(r.status).toBe(200);
      expect(r.rows).toEqual([{ id: boloPerf, outdoor: null, project_id: foreignProjectId, project: null }]);
    } finally {
      await pgPatch('performance', adminJwt, { outdoor: true }, new URLSearchParams({ id: `eq.${boloPerf}`, select: 'id' }));
    }
  });
});
