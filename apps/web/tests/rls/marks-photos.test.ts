/**
 * RLS — fotos y símbolo de las marcas (ADR-327, `20261202180000_marks_photos`):
 *   1. `user_profile.avatar_url`: solo tu fila, y solo la ruta de Zerø Tour de TU cara.
 *   2. `workspace_person.face_url` por `set_workspace_person_face`: quien edita el
 *      dossier y lo lee; nadie de otro espacio; un miembro que no lee el contacto
 *      (sin Converses) no la cambia; una ruta de otro espacio, rechazada.
 *   3. `workspace.mark_url`: owner/admin (`workspace_update`); un miembro, nadie
 *      de fuera ni anon la cambian; una ruta de otro espacio, rechazada.
 *
 * Fixture: el espacio `playwright` del usuario de prueba. Todo se restaura.
 */

import { afterAll, beforeAll, describe, expect, test } from 'vitest';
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
  resetProjectAccess,
  restoreProjectAccess,
  setFacets,
} from './_helpers';

const RUN = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const SHA = 'ab'.repeat(16);
const OTHER_WS = '00000000-0000-4000-8000-000000000000';
const one = <T>(data: T | T[] | null): T | undefined => (Array.isArray(data) ? data[0] : (data ?? undefined));

describe.skipIf(!envReady())('RLS — fotos y símbolo de las marcas (ADR-327)', () => {
  let admin: string;
  let adminSub: string;
  let limited: string | null = null;
  let limitedSub: string | null = null;
  let external: string | null = null;
  let workspaceId: string;
  let projectId: string;
  let convId: string | null = null;
  let personId: string;

  const face = (ws: string) => `/api/files/ws/${ws}/face/${SHA}.jpg`;
  const mark = (ws: string) => `/m/ws/${ws}/mark/${SHA}-256x256.png`;
  const setFace = (jwt: string, url: string | null, ws = workspaceId) =>
    pgRpc<{ face_url: string | null }>('set_workspace_person_face', jwt, {
      p_workspace_id: ws,
      p_person_id: personId,
      p_face_url: url,
    });
  const patchMark = (jwt: string | null, url: string | null) =>
    pgPatch<{ mark_url: string | null }>(
      'workspace',
      jwt,
      { mark_url: url },
      new URLSearchParams({ id: `eq.${workspaceId}`, select: 'mark_url' }),
    );
  const readMark = async () =>
    (
      await pgGet<{ mark_url: string | null }>(
        'workspace',
        admin,
        new URLSearchParams({ id: `eq.${workspaceId}`, select: 'mark_url' }),
      )
    ).rows[0]?.mark_url ?? null;

  beforeAll(async () => {
    const env = requireEnv();
    admin = await login(env.email, env.password);
    adminSub = String(decodeJwt(admin).sub);
    if (limitedEnvReady()) {
      const lim = requireLimitedEnv();
      limited = await login(lim.email, lim.password);
      limitedSub = String(decodeJwt(limited).sub);
    }
    if (externalEnvReady()) {
      const ext = requireExternalEnv();
      external = await login(ext.email, ext.password);
    }

    const p = await pgGet<{ id: string; workspace_id: string }>(
      'project',
      admin,
      new URLSearchParams({
        select: 'id,workspace_id,workspace:workspace_id!inner(slug)',
        'workspace.slug': 'eq.playwright',
        slug: 'eq.zzz-e2e-collab',
        deleted_at: 'is.null',
        limit: '1',
      }),
    );
    expect(p.rows.length).toBe(1);
    projectId = p.rows[0]!.id;
    workspaceId = p.rows[0]!.workspace_id;

    if (limited && limitedSub) {
      const access = await resetProjectAccess(admin, projectId, limitedSub);
      await setFacets(admin, access.membershipId, { converses: null, diners: null });
    }

    // A contact only the admin reads (a conversation `limited`, without Converses, cannot see).
    const conv = await pgRpc<{ id: string }>('create_conversation', admin, {
      p_project_id: projectId,
      p_full_name: `ZZZ Face Contact ${RUN}`,
      p_email: `zzz-face-${RUN}@zerotour.test`,
    });
    expect(conv.status, conv.error).toBe(200);
    convId = one(conv.data)!.id;
    const cc = await pgGet<{ person_id: string }>(
      'conversation_contact',
      admin,
      new URLSearchParams({ select: 'person_id', conversation_id: `eq.${convId}`, limit: '1' }),
    );
    personId = cc.rows[0]!.person_id;
  });

  afterAll(async () => {
    if (!admin) return;
    await patchMark(admin, null);
    await pgPatch('user_profile', admin, { avatar_url: null }, new URLSearchParams({ user_id: `eq.${adminSub}` }));
    if (limited && limitedSub) await restoreProjectAccess(admin, projectId, limitedSub);
    if (convId) await pgRpc('delete_conversation', admin, { p_conversation_id: convId });
  });

  // ── 1 · tu foto ──────────────────────────────────────────────────────────
  test('you set your own face, only as the Zerø Tour path of your own id', async () => {
    const mine = `/api/files/u/${adminSub}/face/${SHA}.jpg`;
    const ok = await pgPatch<{ avatar_url: string | null }>(
      'user_profile',
      admin,
      { avatar_url: mine },
      new URLSearchParams({ user_id: `eq.${adminSub}`, select: 'avatar_url' }),
    );
    expect(ok.rows).toEqual([{ avatar_url: mine }]);

    for (const bad of ['https://tracker.example/pixel.png', `/api/files/u/${OTHER_WS}/face/${SHA}.jpg`]) {
      const res = await pgPatch('user_profile', admin, { avatar_url: bad }, new URLSearchParams({ user_id: `eq.${adminSub}` }));
      expect(res.status).toBeGreaterThanOrEqual(400); // 23514
    }
  });

  test.runIf(limitedEnvReady())("nobody writes someone else's face", async () => {
    const res = await pgPatch<{ avatar_url: string | null }>(
      'user_profile',
      limited!,
      { avatar_url: `/api/files/u/${adminSub}/face/${SHA}.jpg` },
      new URLSearchParams({ user_id: `eq.${adminSub}`, select: 'avatar_url' }),
    );
    expect(res.status >= 400 || res.rows.length === 0).toBe(true);
  });

  // ── 2 · la cara de un contacto ──────────────────────────────────────────
  test('whoever edits and reads the dossier sets and clears the face', async () => {
    const set = await setFace(admin, face(workspaceId));
    expect(set.status, set.error).toBe(200);
    expect(one(set.data)?.face_url).toBe(face(workspaceId));
    const read = await pgGet<{ face_url: string | null }>(
      'workspace_person',
      admin,
      new URLSearchParams({ workspace_id: `eq.${workspaceId}`, person_id: `eq.${personId}`, select: 'face_url' }),
    );
    expect(read.rows).toEqual([{ face_url: face(workspaceId) }]);
    const clear = await setFace(admin, null);
    expect(one(clear.data)?.face_url).toBeNull();
  });

  test("a path of another space's folder is refused by the CHECK", async () => {
    const res = await setFace(admin, face(OTHER_WS));
    expect(res.status).toBeGreaterThanOrEqual(400);
  });

  test.runIf(limitedEnvReady())('a member who cannot read the contact cannot change its face', async () => {
    const res = await setFace(limited!, face(workspaceId));
    expect(res.status).toBe(403);
  });

  test.runIf(externalEnvReady())('someone from another space neither reads nor writes the face', async () => {
    await setFace(admin, face(workspaceId));
    try {
      const res = await setFace(external!, face(workspaceId));
      expect(res.status).toBe(403);
      const read = await pgGet<{ face_url: string | null }>(
        'workspace_person',
        external!,
        new URLSearchParams({ workspace_id: `eq.${workspaceId}`, person_id: `eq.${personId}`, select: 'face_url' }),
      );
      expect(read.rows).toHaveLength(0);
    } finally {
      await setFace(admin, null);
    }
  });

  // ── 3 · el símbolo de la compañía ───────────────────────────────────────
  test('owner/admin sets and clears the symbol; a foreign path is refused', async () => {
    const ok = await patchMark(admin, mark(workspaceId));
    expect(ok.rows).toEqual([{ mark_url: mark(workspaceId) }]);
    const bad = await patchMark(admin, mark(OTHER_WS));
    expect(bad.status).toBeGreaterThanOrEqual(400);
    const png = await patchMark(admin, `/m/ws/${workspaceId}/logo/${SHA}-256x256.png`);
    expect(png.status).toBeGreaterThanOrEqual(400);
    await patchMark(admin, null);
    expect(await readMark()).toBeNull();
  });

  test.runIf(limitedEnvReady())('a plain member cannot change the symbol', async () => {
    const res = await patchMark(limited!, mark(workspaceId));
    expect(res.status >= 400 || res.rows.length === 0).toBe(true);
    expect(await readMark()).toBeNull();
  });

  test.runIf(externalEnvReady())('someone from another space cannot change the symbol', async () => {
    const res = await patchMark(external!, mark(workspaceId));
    expect(res.status >= 400 || res.rows.length === 0).toBe(true);
    expect(await readMark()).toBeNull();
  });

  test('anon writes nothing', async () => {
    const res = await patchMark(null, mark(workspaceId));
    expect(res.status >= 400 || (Array.isArray(res.rows) && res.rows.length === 0)).toBe(true);
    expect(await readMark()).toBeNull();
  });
});
