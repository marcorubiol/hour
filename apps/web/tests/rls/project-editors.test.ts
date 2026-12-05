import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  decodeJwt,
  envReady,
  grantPreset,
  limitedEnvReady,
  login,
  pgGet,
  pgPatch,
  pgPost,
  pgRpc,
  projectAccess,
  requireEnv,
  requireLimitedEnv,
  resetWorkspaceRole,
  setFacets,
} from './_helpers';

/**
 * 229 (ADR-334): quién edita un espectáculo (`20261203200000_project_editors`).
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
 * Y la revisión de Neon (03-12): la capa de abajo (`grant_container_preset`,
 * `revoke_membership`, invitaciones) no salta lo anterior; un `guest` con fila
 * de editor no edita y se le quita; el último con Direcció no se baja; quitar
 * borra los ajustes que dan más que Equip; dar permiso mira el techo efectivo;
 * tareas y notas, sólo de anclas del espacio que se ven (conversación
 * incluida), también al editar o borrar una tarea; `create_line` responde lo
 * mismo si no existe que si no se puede; sin INSERT ni UPDATE directos de
 * `project`.
 *
 * Fixtures: `playwright@zerotour.test` es owner de `playwright`; el limitado es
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
  editors: {
    user_id: string;
    via: 'space' | 'show';
    preset: string | null;
    edits: boolean;
    grants: boolean;
    is_me: boolean;
    can_remove: boolean;
  }[];
  candidates: { user_id: string; preset: string | null }[];
}

describe.skipIf(!envReady() || !limitedEnvReady())('quién edita un espectáculo (229, ADR-334)', () => {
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
  const conversations: string[] = [];
  const foreignProjects: string[] = [];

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
  const softDelete = async (table: 'project' | 'line' | 'conversation', id: string) => {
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
    for (const id of conversations) await softDelete('conversation', id);
    for (const id of foreignProjects) await softDelete('project', id);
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

  /** The limited fixture's project membership row in a show. */
  const rowOf = async (id: string, user = limitedId) =>
    (await pgGet<{ id: string }>('membership', admin, new URLSearchParams({ level: 'eq.project', project_id: `eq.${id}`, user_id: `eq.${user}`, select: 'id' }))).rows[0]?.id;
  const grantRaw = (jwt: string, id: string, user: string, preset: string) =>
    pgRpc<string>('grant_container_preset', jwt, { p_level: 'project', p_container_id: id, p_user_id: user, p_preset: preset });

  it('Coordinació does not grant, nor revoke an editor, through the layer below (Neon 1)', async () => {
    expect((await setEditor(admin, projectId, limitedId, 'coordinacio')).status).toBe(200);
    try {
      expect((await grantRaw(limited, projectId, adminId, 'coordinacio')).status).toBe(403);
      // An editor row for the admin (they edit by the space anyway), so there is someone to revoke.
      const adminRow = await grantRaw(admin, projectId, adminId, 'coordinacio');
      expect(adminRow.status, adminRow.error).toBe(200);
      try {
        expect((await pgRpc('revoke_membership', limited, { p_membership_id: adminRow.data })).status).toBe(403);
        expect(await rowOf(projectId, adminId)).toBe(adminRow.data);
        // Nor their own row: Coordinació does not take editing away, not even from itself.
        expect((await pgRpc('revoke_membership', limited, { p_membership_id: await rowOf(projectId) })).status).toBe(403);
      } finally {
        const r = await pgRpc('revoke_membership', admin, { p_membership_id: adminRow.data });
        expect(r.status, r.error).toBeLessThan(300);
      }
    } finally {
      expect((await setEditor(admin, projectId, limitedId, 'equip')).status).toBe(200);
    }
  });

  it('a guest is not given editing by the layer below, nor invited with it (Neon 1)', async () => {
    const r = await pgRpc('update_workspace_member_role', admin, { p_membership_id: roleMembershipId, p_role: 'guest' });
    expect(r.status, r.error).toBe(204);
    try {
      expect((await grantRaw(admin, projectId, limitedId, 'coordinacio')).status).toBe(403);
      expect((await grantRaw(admin, projectId, limitedId, 'direccio')).status).toBe(403);
    } finally {
      await resetWorkspaceRole(admin, roleMembershipId);
    }
    const inv = await pgRpc('create_workspace_invitation', admin, {
      p_workspace_id: workspaceId,
      p_email: `zzz-rls-editors-${RUN}@zerotour.test`,
      p_role: 'guest',
      p_project_id: projectId,
      p_project_role_code: 'performer',
      p_expires_days: 1,
      p_project_preset: 'coordinacio',
    });
    expect(inv.status).toBe(400);
  });

  it('an editor turned guest edits nothing, grants nothing, and can be taken off (Neon 2)', async () => {
    expect((await setEditor(admin, projectId, limitedId, 'coordinacio')).status).toBe(200);
    const r = await pgRpc('update_workspace_member_role', admin, { p_membership_id: roleMembershipId, p_role: 'guest' });
    expect(r.status, r.error).toBe(204);
    try {
      expect((await rename(limited, projectId, 'hijacked')).status).toBe(403);
      expect((await addLine(limited, projectId)).status).toBe(403);
      expect((await grantRaw(limited, projectId, adminId, 'equip')).status).toBe(403);
      const mine = await editorsAs(limited, projectId);
      expect(mine.data).toMatchObject({ can_edit: false, can_grant: false });
      const a = await editorsAs(admin, projectId);
      expect(a.data!.editors.find((x) => x.user_id === limitedId)).toMatchObject({ edits: false, can_remove: true });
      // Taking it off works on a guest; giving it back does not.
      expect((await setEditor(admin, projectId, limitedId, 'equip')).status).toBe(200);
      expect((await setEditor(admin, projectId, limitedId, 'coordinacio')).status).toBe(403);
    } finally {
      await resetWorkspaceRole(admin, roleMembershipId);
    }
    expect(await nameOf(projectId)).toBe(`ZZZ RLS Editors shared ${RUN}`);
  });

  it('the last Direcció does not step down nor take themself off (Neon 4)', async () => {
    expect(ownProjectId).not.toBe('');
    const e = await editorsAs(limited, ownProjectId);
    expect(e.data!.editors.find((x) => x.is_me)).toMatchObject({ preset: 'direccio', grants: true, can_remove: false });
    expect((await setEditor(limited, ownProjectId, limitedId, 'equip')).status).toBe(403);
    expect((await setEditor(limited, ownProjectId, limitedId, 'coordinacio')).status).toBe(403);
    expect((await grantRaw(limited, ownProjectId, limitedId, 'coordinacio')).status).toBe(403);
    expect((await pgRpc('revoke_membership', limited, { p_membership_id: await rowOf(ownProjectId) })).status).toBe(403);
    expect((await editorsAs(limited, ownProjectId)).data!.can_grant).toBe(true);
  });

  it('taking editing away also drops hand-set facets above Equip (Neon 5)', async () => {
    expect((await setEditor(admin, projectId, limitedId, 'coordinacio')).status).toBe(200);
    const row = (await rowOf(projectId))!;
    await setFacets(admin, row, { diners: 'edit', converses: 'edit', tecnica: 'view' });
    expect((await setEditor(admin, projectId, limitedId, 'equip')).status).toBe(200);
    const after = await projectAccess(admin, projectId, limitedId);
    expect(after.preset).toBe('equip');
    expect(after.containerVerb).toBe('view');
    expect(after.facets.diners).toBeUndefined();
    expect(after.facets.converses).toBeUndefined();
    expect(Object.values(after.facets).every((v) => v === 'view')).toBe(true);
  });

  it('who grants is decided by the effective ceiling, not the package label (Neon 9)', async () => {
    const row = (await rowOf(ownProjectId))!;
    await setFacets(admin, row, { diners: 'view' });
    expect((await projectAccess(admin, ownProjectId, limitedId)).preset).toBe('direccio');
    const e = await editorsAs(limited, ownProjectId);
    expect(e.data).toMatchObject({ can_edit: true, can_grant: false, candidates: [] });
    expect((await setEditor(limited, ownProjectId, limitedId, 'direccio')).status).toBe(403);
  });

  it('tasks: no conversation one does not see, no anchor from another space, no edit or delete of a hidden one (Neon 3, 10)', async () => {
    // A conversation of a show the member reads with Equip: no Converses facet.
    const c = await pgRpc<{ id: string }>('create_conversation', admin, { p_project_id: projectId, p_organization_name: `ZZZ RLS Editors ${RUN}` });
    expect(c.status, c.error).toBe(200);
    const convId = one(c.data)!.id;
    conversations.push(convId);
    expect((await pgRpc('create_task', limited, { p_title: `ZZZ RLS task ${RUN}`, p_conversation_id: convId })).status).toBe(403);
    expect((await pgPost('task', limited, { workspace_id: workspaceId, conversation_id: convId, title: `ZZZ RLS task ${RUN}`, created_by: limitedId })).status).toBe(403);

    // Control: a direct INSERT on a show they see, in this space, works.
    const ok = await pgPost<{ id: string }>('task', limited, { workspace_id: workspaceId, project_id: projectId, title: `ZZZ RLS task ${RUN}`, created_by: limitedId });
    expect(ok.status).toBe(201);
    await pgRpc('delete_task', limited, { p_task_id: ok.rows[0]!.id });

    // A show of another space (the member's own), hung on a task of this one.
    const spaces = await pgGet<{ id: string }>('workspace', limited, new URLSearchParams({ select: 'id', id: `neq.${workspaceId}` }));
    const other = spaces.rows[0]?.id;
    if (other) {
      const p = await pgRpc<{ id: string }>('create_project', limited, { p_workspace_id: other, p_name: `ZZZ RLS Editors foreign ${RUN}` });
      expect(p.status, p.error).toBe(200);
      const foreign = one(p.data)!.id;
      foreignProjects.push(foreign);
      expect((await pgPost('task', limited, { workspace_id: workspaceId, project_id: foreign, title: `ZZZ RLS task ${RUN}`, created_by: limitedId })).status).toBe(403);
      expect((await pgPost('note', limited, { workspace_id: workspaceId, project_id: foreign, body: `ZZZ RLS note ${RUN}`, author_id: limitedId, on_day: '2031-07-12' })).status).toBe(403);
    }

    // A task of a show the member does not see: no edit, no delete.
    const hidden = hiddenIds[0]!;
    const t = await pgRpc<{ id: string }>('create_task', admin, { p_title: `ZZZ RLS hidden task ${RUN}`, p_project_id: hidden });
    expect(t.status, t.error).toBe(200);
    const taskId = one(t.data)!.id;
    try {
      const patched = await pgPatch('task', limited, { title: 'hijacked' }, new URLSearchParams({ id: `eq.${taskId}` }));
      expect(patched.rows).toHaveLength(0);
      expect((await pgRpc('delete_task', limited, { p_task_id: taskId })).status).toBe(403);
      const still = await pgGet<{ title: string }>('task', admin, new URLSearchParams({ id: `eq.${taskId}`, select: 'title' }));
      expect(still.rows[0]?.title).toBe(`ZZZ RLS hidden task ${RUN}`);
    } finally {
      await pgRpc('delete_task', admin, { p_task_id: taskId });
    }
  });

  it('create_line says the same for a show that does not exist and one you cannot edit (Neon 12)', async () => {
    const hidden = await addLine(limited, hiddenIds[0]!);
    const missing = await addLine(limited, '00000000-0000-7000-8000-000000000000');
    expect(hidden.status).toBe(403);
    expect(missing.status).toBe(403);
    expect(hidden.error).toBe(missing.error);
  });

  it('no direct INSERT or UPDATE of a show: status and slug stay out of reach (Neon 14 and the PATCH)', async () => {
    expect((await setEditor(admin, projectId, limitedId, 'coordinacio')).status).toBe(200);
    try {
      const before = (await pgGet<{ status: string; slug: string }>('project', admin, new URLSearchParams({ id: `eq.${projectId}`, select: 'status,slug' }))).rows[0]!;
      const patched = await pgPatch('project', limited, { status: 'archived', slug: `zzz-hijacked-${RUN}` }, new URLSearchParams({ id: `eq.${projectId}` }));
      expect(patched.status).toBe(403);
      const after = (await pgGet<{ status: string; slug: string }>('project', admin, new URLSearchParams({ id: `eq.${projectId}`, select: 'status,slug' }))).rows[0]!;
      expect(after).toEqual(before);
      const inserted = await pgPost('project', limited, { workspace_id: workspaceId, slug: `zzz-direct-${RUN}`, name: `ZZZ RLS direct ${RUN}`, status: 'active' });
      expect(inserted.status).toBe(403);
    } finally {
      expect((await setEditor(admin, projectId, limitedId, 'equip')).status).toBe(200);
    }
  });
});
