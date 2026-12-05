import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  decodeJwt,
  envReady,
  externalEnvReady,
  grantPreset,
  limitedEnvReady,
  login,
  pgGet,
  pgPatch,
  pgPost,
  pgRpc,
  projectAccess,
  requireEnv,
  requireExternalEnv,
  requireLimitedEnv,
  resetWorkspaceRole,
  setFacets,
  standardFacetIds,
} from './_helpers';

/**
 * 229 (ADR-334), tercera vuelta: la recomprobación de Neon de
 * `20261203200000_project_editors` (`neon-permisos-v2.md`). Cada caso falla
 * sin su arreglo.
 *
 * Dos miembros que no son admin: el limitado (`member` de `playwright`) y
 * `external@zerotour.test`, que entra como `member` por invitación al empezar y
 * sale al acabar. Cada caso deja a los dos como `member` y sin membresías en
 * el espectáculo ZZZ, su línea y su bolo.
 */
const RUN = Date.now().toString(36);
const WS_SLUG = 'playwright';
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

const one = <T>(data: T | T[] | null): T | undefined => (Array.isArray(data) ? data[0] : (data ?? undefined));

type Level = 'project' | 'line' | 'bolo';

describe.skipIf(!envReady() || !limitedEnvReady() || !externalEnvReady())('quién edita un espectáculo, tercera vuelta (229, Neon v2)', () => {
  let admin: string;
  let adminId: string;
  let limited: string;
  let limitedId: string;
  let ext: string;
  let extId: string;
  let workspaceId: string;
  let limitedRole: string;
  let extRole = '';
  let projectId = '';
  let lineId = '';
  let boloId = '';
  let facets: Record<string, string> = {};
  let ownFacetId = '';
  const deadProjects: string[] = [];

  const softDelete = async (table: 'project', id: string) => {
    if (!SERVICE_KEY) return;
    const { url, anon } = requireEnv();
    await fetch(new URL(`/rest/v1/${table}?id=eq.${id}`, url), {
      method: 'PATCH',
      headers: {
        apikey: SERVICE_KEY.startsWith('eyJ') ? anon : SERVICE_KEY,
        Authorization: `Bearer ${SERVICE_KEY}`,
        'content-type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({ deleted_at: new Date().toISOString() }),
    });
  };

  const containerOf = (level: Level) => (level === 'project' ? projectId : level === 'line' ? lineId : boloId);
  const rowOf = async (level: Level, user: string) =>
    (
      await pgGet<{ id: string }>(
        'membership',
        admin,
        new URLSearchParams({ level: `eq.${level}`, [`${level}_id`]: `eq.${containerOf(level)}`, user_id: `eq.${user}`, select: 'id' }),
      )
    ).rows[0]?.id;
  const grant = (jwt: string, level: Level, user: string, preset: string) =>
    pgRpc<string>('grant_container_preset', jwt, { p_level: level, p_container_id: containerOf(level), p_user_id: user, p_preset: preset });
  const setEditor = (jwt: string, user: string, preset: string) =>
    pgRpc<string>('set_project_editor', jwt, { p_project_id: projectId, p_user_id: user, p_preset: preset });
  const facet = (jwt: string, membership: string, facetId: string, verb: 'view' | 'edit' | null) =>
    pgRpc('set_membership_facet', jwt, { p_membership_id: membership, p_facet_id: facetId, p_verb: verb });
  const role = async (membershipId: string, r: 'guest' | 'member') => {
    const res = await pgRpc('update_workspace_member_role', admin, { p_membership_id: membershipId, p_role: r });
    expect(res.status, res.error).toBe(204);
  };

  /** Back to the fixed state: both `member`, no memberships in the show, its line or its bolo. */
  const clean = async () => {
    await resetWorkspaceRole(admin, limitedRole);
    if (extRole) await resetWorkspaceRole(admin, extRole);
    for (const level of ['bolo', 'line', 'project'] as Level[]) {
      for (const user of [limitedId, extId, adminId]) {
        const id = await rowOf(level, user);
        if (id) {
          const r = await pgRpc('revoke_membership', admin, { p_membership_id: id });
          expect(r.status, r.error).toBeLessThan(300);
        }
      }
    }
  };

  const workspaceRow = async (user: string) =>
    (
      await pgGet<{ id: string }>(
        'membership',
        admin,
        new URLSearchParams({ level: 'eq.workspace', workspace_id: `eq.${workspaceId}`, user_id: `eq.${user}`, select: 'id' }),
      )
    ).rows[0]?.id;

  beforeAll(async () => {
    admin = await login(requireEnv().email, requireEnv().password);
    adminId = String(decodeJwt(admin).sub);
    const l = requireLimitedEnv();
    limited = await login(l.email, l.password);
    limitedId = String(decodeJwt(limited).sub);
    const e = requireExternalEnv();
    ext = await login(e.email, e.password);
    extId = String(decodeJwt(ext).sub);
    const ws = await pgGet<{ id: string }>('workspace', admin, new URLSearchParams({ slug: `eq.${WS_SLUG}`, select: 'id' }));
    workspaceId = ws.rows[0]!.id;
    limitedRole = (await workspaceRow(limitedId))!;

    // external@zerotour.test enters the space as a member (left over from a cut run: out first).
    const left = await workspaceRow(extId);
    if (left) await pgRpc('revoke_workspace_member', admin, { p_membership_id: left });
    const inv = await pgRpc<{ token: string }[]>('create_workspace_invitation', admin, {
      p_workspace_id: workspaceId,
      p_email: e.email,
      p_role: 'member',
      p_expires_days: 1,
    });
    expect(inv.status, inv.error).toBe(200);
    const acc = await pgRpc('accept_workspace_invitation', ext, { p_token: inv.data![0]!.token });
    expect(acc.status, acc.error).toBe(200);
    extRole = (await workspaceRow(extId))!;

    const p = await pgRpc<{ id: string }>('create_project', admin, { p_workspace_id: workspaceId, p_name: `ZZZ RLS Editors v3 ${RUN}` });
    expect(p.status, p.error).toBe(200);
    projectId = one(p.data)!.id;
    const ln = await pgRpc<{ id: string }>('create_line', admin, { p_project_id: projectId, p_name: `ZZZ RLS Editors v3 line ${RUN}` });
    expect(ln.status, ln.error).toBe(200);
    lineId = one(ln.data)!.id;
    const b = await pgRpc<{ id: string }>('create_bolo', admin, {
      p_project_id: projectId,
      p_line_id: lineId,
      p_venue_name: `ZZZ RLS Editors v3 bolo ${RUN}`,
      p_fee_amount: 1000,
      p_status: 'proposed',
    });
    expect(b.status, b.error).toBe(200);
    boloId = one(b.data)!.id;
    facets = await standardFacetIds(admin);
  }, 60_000);

  afterAll(async () => {
    if (!admin) return;
    await clean().catch(() => undefined);
    const ws = await workspaceRow(extId).catch(() => undefined);
    if (ws) await pgRpc('revoke_workspace_member', admin, { p_membership_id: ws });
    if (boloId) await pgRpc('delete_bolo', admin, { p_bolo_id: boloId });
    for (const id of [projectId, ...deadProjects]) if (id) await softDelete('project', id);
  });

  it('facets follow the package rules: a guest touches none, Coordinació none of an editor, the last Direcció lowers none (Neon 1)', async () => {
    try {
      expect((await setEditor(admin, limitedId, 'coordinacio')).status).toBe(200);
      expect((await setEditor(admin, extId, 'coordinacio')).status).toBe(200);
      const limitedRow = (await rowOf('project', limitedId))!;
      const extRow = (await rowOf('project', extId))!;
      // Coordinació does not strip another editor's facets, nor hand out Diners.
      expect((await facet(ext, limitedRow, facets.tecnica!, null)).status).toBe(403);
      expect((await facet(ext, limitedRow, facets.diners!, null)).status).toBe(403);
      expect((await projectAccess(admin, projectId, limitedId)).facets).toMatchObject({ tecnica: 'edit', diners: 'view' });

      // The only Direcció who is not an admin does not lower a facet of the package.
      expect((await setEditor(admin, limitedId, 'direccio')).status).toBe(200);
      expect((await facet(limited, limitedRow, facets.diners!, 'view')).status).toBe(403);
      expect((await facet(limited, limitedRow, facets.converses!, null)).status).toBe(403);
      expect((await projectAccess(admin, projectId, limitedId)).facets).toMatchObject({ diners: 'edit', converses: 'edit' });
      // Direcció does give Diners to Coordinació (and back).
      expect((await facet(limited, extRow, facets.diners!, 'edit')).status).toBe(204);
      expect((await facet(limited, extRow, facets.diners!, 'view')).status).toBe(204);

      // Turned guest, that Direcció touches nothing: no Diners up for Coordinació.
      await role(limitedRole, 'guest');
      expect((await facet(limited, extRow, facets.diners!, 'edit')).status).toBe(403);
      expect((await projectAccess(admin, projectId, extId)).facets.diners).toBe('view');
    } finally {
      await clean();
    }
  });

  it('an editor turned guest keeps no money or conversations of the show (Neon 2)', async () => {
    try {
      expect((await setEditor(admin, limitedId, 'direccio')).status).toBe(200);
      const fee = { p_bolo_id: boloId, p_fee_amount: 1001, p_fee_currency: 'EUR' };
      expect((await pgRpc('update_bolo_fee', limited, fee)).status).toBe(200);
      await role(limitedRole, 'guest');
      expect((await pgRpc('update_bolo_fee', limited, { ...fee, p_fee_amount: 1002 })).status).toBe(403);
      const c = await pgRpc('create_conversation', limited, { p_project_id: projectId, p_organization_name: `ZZZ RLS v3 ${RUN}` });
      expect(c.status).toBe(403);
    } finally {
      await clean();
    }
  });

  it('below the show, editing is granted only by Direcció or the admin, never to or by a guest (Neon 3)', async () => {
    try {
      // Coordinació does not grant Coordinació on a line.
      expect((await setEditor(admin, limitedId, 'coordinacio')).status).toBe(200);
      expect((await grant(limited, 'line', extId, 'coordinacio')).status).toBe(403);
      // Direcció does, and takes it back.
      expect((await setEditor(admin, limitedId, 'direccio')).status).toBe(200);
      expect((await grant(limited, 'line', extId, 'coordinacio')).status).toBe(200);
      expect((await pgRpc('revoke_membership', limited, { p_membership_id: await rowOf('line', extId) })).status).toBeLessThan(300);
      // ...but not to a guest.
      await role(extRole, 'guest');
      expect((await grant(limited, 'line', extId, 'coordinacio')).status).toBe(403);
      await role(extRole, 'member');
      // Direcció turned guest grants nothing that edits, nor anything on the line.
      await role(limitedRole, 'guest');
      expect((await grant(limited, 'line', extId, 'coordinacio')).status).toBe(403);
      expect((await grant(limited, 'line', extId, 'equip')).status).toBe(403);
      expect(await rowOf('line', extId)).toBeUndefined();
    } finally {
      await clean();
    }
  });

  it('a guest does not move their own expiry, and the guest of a bolo still shares it (Neon 3, ADR-142)', async () => {
    try {
      await role(extRole, 'guest');
      // Equip on the line above the bolo, and the bolo itself.
      await grantPreset(admin, 'line', lineId, extId, 'equip');
      await grantPreset(admin, 'bolo', boloId, extId, 'equip');
      const own = (await rowOf('bolo', extId))!;
      // The admin still moves it.
      const soon = new Date(Date.now() + 9 * 86_400_000).toISOString();
      expect((await pgRpc('set_membership_expiry', admin, { p_membership_id: own, p_expires_at: soon })).status).toBe(204);
      // The guest neither clears nor stretches it.
      expect((await pgRpc('set_membership_expiry', ext, { p_membership_id: own, p_expires_at: null })).status).toBe(403);
      const later = new Date(Date.now() + 90 * 86_400_000).toISOString();
      expect((await pgRpc('set_membership_expiry', ext, { p_membership_id: own, p_expires_at: later })).status).toBe(403);
      const mine = await pgGet<{ expires_at: string | null }>('membership', admin, new URLSearchParams({ id: `eq.${own}`, select: 'expires_at' }));
      expect(new Date(mine.rows[0]!.expires_at!).getTime()).toBe(new Date(soon).getTime());
      // The guest of the bolo still gives and takes Equip in it (ADR-142 § 1 and § 7).
      const shared = await grant(ext, 'bolo', limitedId, 'equip');
      expect(shared.status, shared.error).toBe(200);
      expect((await pgRpc('revoke_membership', ext, { p_membership_id: shared.data })).status).toBeLessThan(300);
    } finally {
      await clean();
    }
  });

  it('taking editing away checks the ceiling first, and grant_container_preset drops what Equip does not give (Neon 4)', async () => {
    // An own facet of the space that Direcció does not hold.
    const KEY = 'zzz_rls_editors_v3';
    const found = await pgGet<{ id: string }>('facet', admin, new URLSearchParams({ workspace_id: `eq.${workspaceId}`, key: `eq.${KEY}`, select: 'id' }));
    ownFacetId = found.rows[0]?.id ?? '';
    if (!ownFacetId) {
      const made = await pgPost<{ id: string }>('facet', admin, { workspace_id: workspaceId, key: KEY, label: 'ZZZ RLS editors v3', created_by: adminId, sort: 901 });
      expect(made.status).toBe(201);
      ownFacetId = made.rows[0]!.id;
      expect((await pgPost('facet_level', admin, { facet_id: ownFacetId, level: 'project' })).status).toBe(201);
    }
    try {
      expect((await setEditor(admin, limitedId, 'direccio')).status).toBe(200);
      expect((await setEditor(admin, extId, 'coordinacio')).status).toBe(200);
      const extRow = (await rowOf('project', extId))!;
      expect((await facet(admin, extRow, ownFacetId, 'edit')).status).toBe(204);
      // Direcció cannot manage that row: it is refused before anything is dropped.
      expect((await setEditor(limited, extId, 'equip')).status).toBe(403);
      const kept = await pgGet<{ verb: string }>('membership_facet', admin, new URLSearchParams({ membership_id: `eq.${extRow}`, facet_id: `eq.${ownFacetId}`, select: 'verb' }));
      expect(kept.rows[0]?.verb).toBe('edit');
      expect((await projectAccess(admin, projectId, extId)).preset).toBe('coordinacio');

      // Without it, the layer below takes Coordinació away and the hand-set Diners with it.
      expect((await facet(admin, extRow, ownFacetId, null)).status).toBe(204);
      await setFacets(admin, extRow, { diners: 'edit' });
      expect((await grant(limited, 'project', extId, 'equip')).status).toBe(200);
      const after = await projectAccess(admin, projectId, extId);
      expect(after.preset).toBe('equip');
      expect(after.facets.diners).toBeUndefined();
      expect(Object.values(after.facets).every((v) => v === 'view')).toBe(true);
    } finally {
      await clean();
    }
  });

  it('who stays a guest does not accept an invitation that edits (Neon 5)', async () => {
    try {
      await role(extRole, 'guest');
      const inv = await pgRpc<{ id: string; token: string }[]>('create_workspace_invitation', admin, {
        p_workspace_id: workspaceId,
        p_email: requireExternalEnv().email,
        p_role: 'member',
        p_project_id: projectId,
        p_project_role_code: 'performer',
        p_expires_days: 1,
        p_project_preset: 'coordinacio',
      });
      expect(inv.status, inv.error).toBe(200);
      try {
        expect((await pgRpc('accept_workspace_invitation', ext, { p_token: inv.data![0]!.token })).status).toBe(403);
        expect(await rowOf('project', extId)).toBeUndefined();
      } finally {
        await pgRpc('revoke_workspace_invitation', admin, { p_invitation_id: inv.data![0]!.id });
      }
    } finally {
      await clean();
    }
  });

  it('an admin row does not count as another Direcció: the last one does not step down (Neon 6)', async () => {
    try {
      expect((await setEditor(admin, limitedId, 'direccio')).status).toBe(200);
      expect((await grant(admin, 'project', adminId, 'direccio')).status).toBe(200);
      const e = await pgRpc<{ editors: { is_me: boolean; can_remove: boolean }[] }>('project_editors', limited, { p_project_id: projectId });
      expect(e.data!.editors.find((x) => x.is_me)?.can_remove).toBe(false);
      expect((await setEditor(limited, limitedId, 'equip')).status).toBe(403);
      expect((await projectAccess(admin, projectId, limitedId)).preset).toBe('direccio');
    } finally {
      await clean();
    }
  });

  it('a note of a show its author no longer sees is not moved (Neon 7)', async () => {
    try {
      await grantPreset(admin, 'project', projectId, limitedId, 'equip');
      const n = await pgRpc<{ id: string }>('create_note', limited, { p_body: `ZZZ RLS v3 ${RUN}`, p_on_day: '2031-07-12', p_project_id: projectId });
      expect(n.status, n.error).toBe(200);
      const noteId = one(n.data)!.id;
      try {
        expect((await pgRpc('place_note', limited, { p_note_id: noteId, p_on_day: '2031-07-13' })).status).toBe(200);
        await pgRpc('revoke_membership', admin, { p_membership_id: await rowOf('project', limitedId) });
        expect((await pgRpc('place_note', limited, { p_note_id: noteId, p_on_day: '2031-07-14' })).status).toBe(403);
      } finally {
        await pgRpc('delete_note', limited, { p_note_id: noteId });
      }
    } finally {
      await clean();
    }
  });

  it('the guest of a bolo hangs no note on a person of the space (Neon 8)', async () => {
    const people = await pgGet<{ person_id: string }>('workspace_person', admin, new URLSearchParams({ workspace_id: `eq.${workspaceId}`, select: 'person_id', limit: '1' }));
    const personId = people.rows[0]?.person_id;
    expect(personId).toBeTruthy();
    try {
      await role(extRole, 'guest');
      await grantPreset(admin, 'bolo', boloId, extId, 'equip');
      const n = await pgRpc('create_note', ext, { p_body: `ZZZ RLS v3 ${RUN}`, p_on_day: '2031-07-12', p_workspace_id: workspaceId, p_person_id: personId });
      expect(n.status).toBe(403);
      // An internal member who sees the person still notes it.
      const ok = await pgRpc<{ id: string }>('create_note', admin, { p_body: `ZZZ RLS v3 ${RUN}`, p_on_day: '2031-07-12', p_workspace_id: workspaceId, p_person_id: personId });
      expect(ok.status, ok.error).toBe(200);
      await pgRpc('delete_note', admin, { p_note_id: one(ok.data)!.id });
    } finally {
      await clean();
    }
  });

  it.skipIf(!SERVICE_KEY)('the admin edits and deletes a task or a note of a deleted show (Neon 10)', async () => {
    const p = await pgRpc<{ id: string }>('create_project', admin, { p_workspace_id: workspaceId, p_name: `ZZZ RLS Editors v3 dead ${RUN}` });
    expect(p.status, p.error).toBe(200);
    const dead = one(p.data)!.id;
    deadProjects.push(dead);
    const t = await pgRpc<{ id: string }>('create_task', admin, { p_title: `ZZZ RLS v3 ${RUN}`, p_project_id: dead });
    expect(t.status, t.error).toBe(200);
    const n = await pgRpc<{ id: string }>('create_note', admin, { p_body: `ZZZ RLS v3 ${RUN}`, p_on_day: '2031-07-12', p_project_id: dead });
    expect(n.status, n.error).toBe(200);
    await softDelete('project', dead);
    const patched = await pgPatch('task', admin, { title: `ZZZ RLS v3 renamed ${RUN}` }, new URLSearchParams({ id: `eq.${one(t.data)!.id}` }));
    expect(patched.rows).toHaveLength(1);
    const notePatched = await pgPatch('note', admin, { body: `ZZZ RLS v3 renamed ${RUN}` }, new URLSearchParams({ id: `eq.${one(n.data)!.id}` }));
    expect(notePatched.rows).toHaveLength(1);
    expect((await pgRpc('delete_task', admin, { p_task_id: one(t.data)!.id })).status).toBe(204);
    expect((await pgRpc('delete_note', admin, { p_note_id: one(n.data)!.id })).status).toBe(204);
  });
});
