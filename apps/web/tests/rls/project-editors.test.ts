import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  decodeJwt,
  envReady,
  grantPreset,
  limitedEnvReady,
  login,
  pgGet,
  pgPost,
  pgRpc,
  requireEnv,
  requireLimitedEnv,
  resetWorkspaceRole,
} from './_helpers';

/**
 * 227 (ADR-334): quién edita un espectáculo (`20261203200000_project_editors`).
 *
 * Fija:
 * - editan el espectáculo (`update_project`, `create_line`) quien tiene
 *   Coordinació o Direcció en él y el owner/admin del espacio; un `member` del
 *   espacio con Equip o sin membresía, no (antes, cualquier member);
 * - quien crea un espectáculo sin ser admin empieza con Direcció, y con ella
 *   da y quita el derecho;
 * - `set_project_editor` da Coordinació y la quita (baja a Equip, sigue
 *   viendo); Coordinació no lo da; a un invitado (`guest`) nunca;
 * - `project_editors` dice quién edita y si quien mira puede editar o conceder;
 * - `create_task` y `create_note` (y su INSERT directo) no cuelgan nada de un
 *   espectáculo que quien escribe no ve;
 * - el invitado de un bolo no edita el espectáculo.
 *
 * Fixtures: `playwright@hour.test` es owner de `playwright`; el limitado es
 * `member`. Cada bloque crea su espectáculo ZZZ y lo borra (blando) al final;
 * el rol del limitado vuelve a `member`.
 */
const RUN = Date.now().toString(36);
const WS_SLUG = 'playwright';

const one = <T>(data: T | T[] | null): T | undefined => (Array.isArray(data) ? data[0] : (data ?? undefined));

interface Editors {
  project_id: string;
  can_edit: boolean;
  can_grant: boolean;
  editors: { user_id: string; via: 'space' | 'show'; preset: string | null; is_me: boolean; can_remove: boolean }[];
  candidates: { user_id: string; preset: string | null }[];
}

describe.skipIf(!envReady() || !limitedEnvReady())('quién edita un espectáculo (227, ADR-334)', () => {
  let admin: string;
  let adminId: string;
  let limited: string;
  let limitedId: string;
  let workspaceId: string;
  let roleMembershipId: string;
  let projectId = '';
  let ownProjectId = '';
  let boloProjectId = '';
  let boloId = '';
  const lines: string[] = [];
  const hiddenIds: string[] = [];

  /** The limited fixture's memberships in a show (project, and the bolo's), revoked by the admin. */
  const revokeLimited = async (id: string) => {
    const m = await pgGet<{ id: string }>(
      'membership',
      admin,
      new URLSearchParams({ project_id: `eq.${id}`, user_id: `eq.${limitedId}`, select: 'id' }),
    );
    const rows = [...m.rows];
    if (boloId && id === boloProjectId) {
      const b = await pgGet<{ id: string }>('membership', admin, new URLSearchParams({ bolo_id: `eq.${boloId}`, user_id: `eq.${limitedId}`, select: 'id' }));
      rows.push(...b.rows);
    }
    for (const r of rows) await pgRpc('revoke_membership', admin, { p_membership_id: r.id });
  };
  /** Soft delete with the service key (a PATCH as a user cannot return a row it no longer reads). */
  const softDelete = async (table: 'project' | 'line', id: string) => {
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!key) return;
    const { url, anon } = requireEnv();
    await fetch(new URL(`/rest/v1/${table}?id=eq.${id}`, url), {
      method: 'PATCH',
      headers: {
        apikey: key.startsWith('eyJ') ? anon : key,
        Authorization: `Bearer ${key}`,
        'content-type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({ deleted_at: new Date().toISOString() }),
    });
  };

  const rename = (jwt: string, id: string, name: string) =>
    pgRpc<{ name: string }>('update_project', jwt, { p_project_id: id, p_patch: { name } });
  const nameOf = async (id: string) =>
    (await pgGet<{ name: string }>('project', admin, new URLSearchParams({ id: `eq.${id}`, select: 'name' }))).rows[0]?.name;
  const addLine = async (jwt: string, id: string) => {
    const r = await pgRpc<{ id: string }>('create_line', jwt, { p_project_id: id, p_name: `ZZZ RLS Editors line ${RUN}` });
    const lineId = one(r.data)?.id;
    if (lineId) lines.push(lineId);
    return r;
  };
  const editorsAs = (jwt: string, id: string) => pgRpc<Editors>('project_editors', jwt, { p_project_id: id });
  const setEditor = (jwt: string, id: string, user: string, preset: string) =>
    pgRpc<string>('set_project_editor', jwt, { p_project_id: id, p_user_id: user, p_preset: preset });
  const newProject = async (jwt: string, label: string) => {
    const r = await pgRpc<{ id: string }>('create_project', jwt, {
      p_workspace_id: workspaceId,
      p_name: `ZZZ RLS Editors ${label} ${RUN}`,
    });
    expect(r.status, r.error).toBe(200);
    return one(r.data)!.id;
  };

  beforeAll(async () => {
    admin = await login(requireEnv().email, requireEnv().password);
    adminId = String(decodeJwt(admin).sub);
    const l = requireLimitedEnv();
    limited = await login(l.email, l.password);
    limitedId = String(decodeJwt(limited).sub);
    const ws = await pgGet<{ id: string }>('workspace', admin, new URLSearchParams({ slug: `eq.${WS_SLUG}`, select: 'id' }));
    workspaceId = ws.rows[0]!.id;
    const m = await pgGet<{ id: string; workspace_role: string }>(
      'membership',
      admin,
      new URLSearchParams({ level: 'eq.workspace', workspace_id: `eq.${workspaceId}`, user_id: `eq.${limitedId}`, select: 'id,workspace_role' }),
    );
    roleMembershipId = m.rows[0]!.id;
    expect(m.rows[0]!.workspace_role).toBe('member');
    projectId = await newProject(admin, 'shared');
  }, 60_000);

  afterAll(async () => {
    if (!admin) return;
    if (roleMembershipId) await resetWorkspaceRole(admin, roleMembershipId).catch(() => undefined);
    // What matters to the other files: the limited fixture keeps no membership in these shows.
    for (const id of [projectId, ownProjectId, boloProjectId, ...hiddenIds]) if (id) await revokeLimited(id);
    if (boloId) await pgRpc('delete_bolo', admin, { p_bolo_id: boloId });
    for (const id of lines) await softDelete('line', id);
    for (const id of [projectId, ownProjectId, boloProjectId, ...hiddenIds]) if (id) await softDelete('project', id);
  });

  it('a member of the space without membership neither edits nor sees the show (the old hole)', async () => {
    const r = await rename(limited, projectId, 'hijacked');
    expect(r.status).toBe(403);
    expect((await addLine(limited, projectId)).status).toBe(403);
    expect((await editorsAs(limited, projectId)).status).toBe(403);
    expect(await nameOf(projectId)).toBe(`ZZZ RLS Editors shared ${RUN}`);
  });

  it('the admin edits, and project_editors says so', async () => {
    expect((await rename(admin, projectId, `ZZZ RLS Editors shared ${RUN}`)).status).toBe(200);
    expect((await addLine(admin, projectId)).status).toBe(200);
    const e = await editorsAs(admin, projectId);
    expect(e.status, e.error).toBe(200);
    expect(e.data).toMatchObject({ can_edit: true, can_grant: true });
    // Owner of the space: edits by the space, not by a package here (no row added at creation).
    expect(e.data!.editors.find((x) => x.user_id === adminId)).toMatchObject({ via: 'space', preset: null, can_remove: false });
    expect(e.data!.candidates.some((c) => c.user_id === limitedId)).toBe(true);
  });

  it('with Equip a member reads the show and edits nothing of it', async () => {
    await grantPreset(admin, 'project', projectId, limitedId, 'equip');
    const e = await editorsAs(limited, projectId);
    expect(e.status, e.error).toBe(200);
    expect(e.data).toMatchObject({ can_edit: false, can_grant: false, candidates: [] });
    expect((await rename(limited, projectId, 'hijacked')).status).toBe(403);
    expect((await addLine(limited, projectId)).status).toBe(403);
    // Equip cannot grant itself (or anyone) editing.
    expect((await setEditor(limited, projectId, limitedId, 'coordinacio')).status).toBe(403);
  });

  it('given Coordinació a member edits; it does not grant; taken away it reads again', async () => {
    const g = await setEditor(admin, projectId, limitedId, 'coordinacio');
    expect(g.status, g.error).toBe(200);
    expect((await rename(limited, projectId, `ZZZ RLS Editors shared ${RUN}`)).status).toBe(200);
    expect((await addLine(limited, projectId)).status).toBe(200);
    const e = await editorsAs(limited, projectId);
    expect(e.data).toMatchObject({ can_edit: true, can_grant: false });
    expect(e.data!.editors.find((x) => x.user_id === limitedId)).toMatchObject({ via: 'show', preset: 'coordinacio', is_me: true, can_remove: false });
    // Coordinació is not who grants (ADR-334): neither up nor down.
    expect((await setEditor(limited, projectId, limitedId, 'direccio')).status).toBe(403);
    expect((await setEditor(limited, projectId, limitedId, 'equip')).status).toBe(403);
    // The admin sees them as removable.
    const a = await editorsAs(admin, projectId);
    expect(a.data!.editors.find((x) => x.user_id === limitedId)?.can_remove).toBe(true);

    const off = await setEditor(admin, projectId, limitedId, 'equip');
    expect(off.status, off.error).toBe(200);
    expect((await rename(limited, projectId, 'hijacked')).status).toBe(403);
    const after = await editorsAs(limited, projectId);
    expect(after.status).toBe(200);
    expect(after.data!.can_edit).toBe(false);
    // Removing someone who is not an editor is a mistake, not a grant of Equip.
    expect((await setEditor(admin, projectId, limitedId, 'equip')).status).toBe(400);
  });

  it('an owner or admin is not a candidate: they already edit everything', async () => {
    expect((await setEditor(admin, projectId, adminId, 'coordinacio')).status).toBe(400);
    expect((await setEditor(admin, projectId, limitedId, 'minim')).status).toBe(400);
  });

  it('who creates a show as a member starts with Direcció, sees it, edits it and grants', async () => {
    ownProjectId = await newProject(limited, 'own');
    const seen = await pgGet<{ id: string }>('project', limited, new URLSearchParams({ id: `eq.${ownProjectId}`, select: 'id' }));
    expect(seen.rows).toHaveLength(1);
    expect((await rename(limited, ownProjectId, `ZZZ RLS Editors own ${RUN}`)).status).toBe(200);
    const e = await editorsAs(limited, ownProjectId);
    expect(e.data).toMatchObject({ can_edit: true, can_grant: true });
    expect(e.data!.editors.find((x) => x.user_id === limitedId)).toMatchObject({ via: 'show', preset: 'direccio', is_me: true });
    // The admin still edits it, by the space.
    expect((await rename(admin, ownProjectId, `ZZZ RLS Editors own ${RUN}`)).status).toBe(200);
  });

  it('a guest of the space is never given editing', async () => {
    const r = await pgRpc('update_workspace_member_role', admin, { p_membership_id: roleMembershipId, p_role: 'guest' });
    expect(r.status, r.error).toBe(204);
    try {
      expect((await setEditor(admin, projectId, limitedId, 'coordinacio')).status).toBe(403);
    } finally {
      await resetWorkspaceRole(admin, roleMembershipId);
    }
  });

  it('the guest of one bolo does not edit its show', async () => {
    boloProjectId = await newProject(admin, 'bolo');
    const b = await pgRpc<{ id: string }>('create_bolo', admin, {
      p_project_id: boloProjectId,
      p_venue_name: `ZZZ RLS Editors bolo ${RUN}`,
      p_status: 'proposed',
    });
    expect(b.status, b.error).toBe(200);
    boloId = one(b.data)!.id;
    await grantPreset(admin, 'bolo', boloId, limitedId, 'equip');
    expect((await rename(limited, boloProjectId, 'hijacked')).status).toBe(403);
    expect((await addLine(limited, boloProjectId)).status).toBe(403);
    expect(await nameOf(boloProjectId)).toBe(`ZZZ RLS Editors bolo ${RUN}`);
  });

  it('nobody hangs a task or a note on a show they do not see, by RPC or by INSERT', async () => {
    const hidden = await newProject(admin, 'hidden');
    hiddenIds.push(hidden);
    const t = await pgRpc('create_task', limited, { p_title: `ZZZ RLS task ${RUN}`, p_project_id: hidden });
    expect(t.status).toBe(403);
    const n = await pgRpc('create_note', limited, { p_body: `ZZZ RLS note ${RUN}`, p_on_day: '2031-07-12', p_project_id: hidden });
    expect(n.status).toBe(403);
    const ti = await pgPost('task', limited, { workspace_id: workspaceId, project_id: hidden, title: `ZZZ RLS task ${RUN}`, created_by: limitedId });
    expect(ti.status).toBe(403);
    const ni = await pgPost('note', limited, { workspace_id: workspaceId, project_id: hidden, body: `ZZZ RLS note ${RUN}`, author_id: limitedId, on_day: '2031-07-12' });
    expect(ni.status).toBe(403);

    // On a show they see, both still work.
    const ok = await pgRpc<{ id: string }>('create_note', limited, { p_body: `ZZZ RLS note ${RUN}`, p_on_day: '2031-07-12', p_project_id: projectId });
    expect(ok.status, ok.error).toBe(200);
    await pgRpc('delete_note', limited, { p_note_id: one(ok.data)!.id });
    const okTask = await pgRpc<{ id: string }>('create_task', limited, { p_title: `ZZZ RLS task ${RUN}`, p_project_id: projectId });
    expect(okTask.status, okTask.error).toBe(200);
    await pgRpc('delete_task', limited, { p_task_id: one(okTask.data)!.id });
  });
});
