/**
 * RLS regression — the intentionally limited fixture identity.
 *
 * `limited@zerotour.test` is a plain member of the `playwright` workspace and a
 * `performer` in `zzz-e2e-collab`. The JWT is issued once, before any mutation,
 * so the grant/revoke test also proves that effective project permissions are
 * evaluated from current database state rather than cached in the token.
 *
 * Since phase 3 of the facet model (20261013200000) access is written only
 * through the new model's RPCs (`set_membership_facet`, `grant_container_preset`,
 * `revoke_membership`); the old tables are a projection, closed to the API.
 */

import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import {
  FIXTURE_WORKSPACE_ROLE,
  decodeJwt,
  envReady,
  grantPreset,
  limitedEnvReady,
  login,
  pgGet,
  pgRpc,
  requireEnv,
  requireLimitedEnv,
  resetProjectAccess,
  restoreProjectAccess,
  setFacets,
  resetWorkspaceRole,
  type ProjectAccess,
} from './_helpers';

interface BoloRow {
  id: string;
  fee_amount: number | null;
  fee_currency: string | null;
}

interface WorkspaceMembershipRow {
  id: string;
  workspace_role: 'owner' | 'admin' | 'member' | 'viewer' | 'guest';
}

interface NoteRow {
  id: string;
  body: string;
  visibility: string;
}

describe.skipIf(!envReady() || !limitedEnvReady())('RLS — limited performer fixture', () => {
  let adminJwt: string;
  let limitedJwt: string;
  let workspaceId: string;
  let projectId: string;
  let foreignProjectId: string;
  let limitedUserId: string;
  let membership: ProjectAccess;
  let workspaceMembership: WorkspaceMembershipRow;
  let bolo: BoloRow;
  let performanceId: string;
  let personId: string;
  let noteId: string | null = null;

  async function restoreMembership() {
    if (!membership) return;
    await restoreProjectAccess(adminJwt, projectId, limitedUserId);
  }

  /** Quita la membresía de la fixture en el proyecto ajeno, si la hay. */
  async function revokeForeignMembership() {
    if (!foreignProjectId) return;
    const rows = await pgGet<{ id: string }>(
      'membership',
      adminJwt,
      new URLSearchParams({
        level: 'eq.project',
        project_id: `eq.${foreignProjectId}`,
        user_id: `eq.${limitedUserId}`,
        select: 'id',
      }),
    );
    for (const row of rows.rows) {
      await pgRpc('revoke_membership', adminJwt, { p_membership_id: row.id });
    }
  }

  async function restoreBoloFee() {
    if (!bolo) return;
    await pgRpc(
      'update_bolo_fee',
      adminJwt,
      {
        p_bolo_id: bolo.id,
        p_fee_amount: bolo.fee_amount,
        p_fee_currency: bolo.fee_currency,
      },
    );
  }

  async function restoreWorkspaceMembership() {
    if (!workspaceMembership) return;
    await resetWorkspaceRole(adminJwt, workspaceMembership.id);
  }

  async function deleteFixtureNote() {
    if (!noteId) return;
    await pgRpc('delete_note', adminJwt, { p_note_id: noteId });
    noteId = null;
  }

  beforeAll(async () => {
    const admin = requireEnv();
    const limited = requireLimitedEnv();
    adminJwt = await login(admin.email, admin.password);
    limitedJwt = await login(limited.email, limited.password);
    const sub = decodeJwt(limitedJwt).sub;
    if (typeof sub !== 'string') throw new Error('Limited JWT has no subject');
    limitedUserId = sub;

    const workspaces = await pgGet<{ id: string }>(
      'workspace',
      adminJwt,
      new URLSearchParams({ slug: 'eq.playwright', select: 'id' }),
    );
    expect(workspaces.rows).toHaveLength(1);
    workspaceId = workspaces.rows[0].id;

    const workspaceMemberships = await pgGet<WorkspaceMembershipRow>(
      'membership',
      adminJwt,
      new URLSearchParams({
        level: 'eq.workspace',
        workspace_id: `eq.${workspaceId}`,
        user_id: `eq.${limitedUserId}`,
        select: 'id,workspace_role',
      }),
    );
    expect(workspaceMemberships.rows).toHaveLength(1);
    workspaceMembership = workspaceMemberships.rows[0];
    if (workspaceMembership.workspace_role !== FIXTURE_WORKSPACE_ROLE) {
      await resetWorkspaceRole(adminJwt, workspaceMembership.id);
      workspaceMembership = { ...workspaceMembership, workspace_role: FIXTURE_WORKSPACE_ROLE };
    }

    const projects = await pgGet<{ id: string }>(
      'project',
      adminJwt,
      new URLSearchParams({
        workspace_id: `eq.${workspaceId}`,
        slug: 'eq.zzz-e2e-collab',
        deleted_at: 'is.null',
        select: 'id',
      }),
    );
    expect(projects.rows).toHaveLength(1);
    projectId = projects.rows[0].id;

    membership = await resetProjectAccess(adminJwt, projectId, limitedUserId);

    const foreign = await pgGet<{ id: string }>(
      'project',
      adminJwt,
      new URLSearchParams({
        workspace_id: `eq.${workspaceId}`,
        slug: 'eq.zzz-rls-foreign-project',
        deleted_at: 'is.null',
        select: 'id',
      }),
    );
    expect(foreign.rows).toHaveLength(1);
    foreignProjectId = foreign.rows[0].id;

    const performances = await pgGet<{ id: string }>(
      'performance',
      adminJwt,
      new URLSearchParams({
        project_id: `eq.${projectId}`,
        deleted_at: 'is.null',
        select: 'id',
        limit: '1',
      }),
    );
    expect(performances.rows).toHaveLength(1);
    performanceId = performances.rows[0].id;
    const money = await pgRpc<BoloRow[]>('list_money_bolos', adminJwt, {
      p_project_ids: [projectId],
      p_limit: 1,
    });
    expect(money.status).toBe(200);
    expect(money.data).toHaveLength(1);
    bolo = money.data![0];

    const people = await pgGet<{ person_id: string }>(
      'workspace_person',
      adminJwt,
      new URLSearchParams({
        workspace_id: `eq.${workspaceId}`,
        select: 'person_id',
        limit: '1',
      }),
    );
    expect(people.rows).toHaveLength(1);
    personId = people.rows[0].person_id;
  });

  afterAll(async () => {
    await deleteFixtureNote();
    await revokeForeignMembership();
    await restoreMembership();
    await restoreWorkspaceMembership();
    await restoreBoloFee();
  });

  test('a facet override applies immediately and removing it wins', async () => {
    try {
      await setFacets(adminJwt, membership.membershipId, { diners: 'view' });
      expect(
        await pgRpc<boolean>('has_permission', limitedJwt, {
          p_project_id: projectId,
          p_perm: 'read:money',
        }),
      ).toMatchObject({ status: 200, data: true });

      await setFacets(adminJwt, membership.membershipId, { diners: null });
      expect(
        await pgRpc<boolean>('has_permission', limitedJwt, {
          p_project_id: projectId,
          p_perm: 'read:money',
        }),
      ).toMatchObject({ status: 200, data: false });
    } finally {
      await restoreMembership();
    }
  });

  test('performer reads production but cannot select or list fees', async () => {
    try {
      const production = await pgGet<{ id: string }>(
        'performance',
        limitedJwt,
        new URLSearchParams({ id: `eq.${performanceId}`, select: 'id' }),
      );
      expect(production).toMatchObject({ status: 200 });
      expect(production.rows).toHaveLength(1);

      // The fee lives on the bolo now (ADR-087); without read:money the whole
      // deal row is hidden by RLS — not a masked column, an invisible row.
      const directFees = await pgGet<BoloRow>(
        'bolo',
        limitedJwt,
        new URLSearchParams({ id: `eq.${bolo.id}`, select: 'id,fee_amount,fee_currency' }),
      );
      expect(directFees.status).toBe(200);
      expect(directFees.rows).toHaveLength(0);

      const money = await pgRpc<BoloRow[]>('list_money_bolos', limitedJwt, {
        p_project_ids: [projectId],
        p_limit: 10,
      });
      expect(money).toMatchObject({ status: 200, data: [] });

      const adminMoney = await pgRpc<BoloRow[]>('list_money_bolos', adminJwt, {
        p_project_ids: [projectId],
        p_limit: 10,
      });
      expect(adminMoney.status).toBe(200);
      expect(adminMoney.data?.[0]).toMatchObject({
        id: bolo.id,
        fee_amount: bolo.fee_amount,
      });
    } finally {
      await restoreMembership();
      await restoreBoloFee();
    }
  });

  test('project visibility is assignment-bound for a non-admin', async () => {
    const { rows } = await pgGet<{ slug: string }>(
      'project',
      limitedJwt,
      new URLSearchParams({
        workspace_id: `eq.${workspaceId}`,
        select: 'slug',
        deleted_at: 'is.null',
      }),
    );
    expect(rows.map((row) => row.slug)).toEqual(['zzz-e2e-collab']);
    expect(rows.map((row) => row.slug)).not.toContain('zzz-rls-foreign-project');
  });

  // Fase 3: no hay miembro sin acceso al contenedor (ADR-100 §2); perder la
  // producción es perder la membresía. Se prueba en el proyecto ajeno para no
  // tocar la fila de la fixture (su etiqueta performer no se puede reponer).
  test('an already-issued JWT loses project access after a live revoke', async () => {
    const visible = () =>
      pgGet<{ id: string }>(
        'project',
        limitedJwt,
        new URLSearchParams({ id: `eq.${foreignProjectId}`, select: 'id' }),
      );
    try {
      const granted = await grantPreset(adminJwt, 'project', foreignProjectId, limitedUserId, 'minim');
      expect((await visible()).rows).toHaveLength(1);

      const revoked = await pgRpc('revoke_membership', adminJwt, { p_membership_id: granted });
      expect(revoked.status, revoked.error).toBe(204);
      expect(await visible()).toMatchObject({ status: 200, rows: [] });
    } finally {
      await revokeForeignMembership();
    }
  });

  test('guest keeps assigned production but loses workspace directories', async () => {
    try {
      const changed = await pgRpc('update_workspace_member_role', adminJwt, {
        p_membership_id: workspaceMembership.id,
        p_role: 'guest',
      });
      expect(changed).toMatchObject({ status: 204 });

      const production = await pgGet<{ id: string }>(
        'performance',
        limitedJwt,
        new URLSearchParams({ id: `eq.${performanceId}`, select: 'id' }),
      );
      const directory = await pgGet<{ person_id: string }>(
        'workspace_person',
        limitedJwt,
        new URLSearchParams({ workspace_id: `eq.${workspaceId}`, select: 'person_id' }),
      );
      const tasks = await pgGet<{ id: string }>(
        'task',
        limitedJwt,
        new URLSearchParams({ workspace_id: `eq.${workspaceId}`, select: 'id' }),
      );

      expect(production.rows).toHaveLength(1);
      expect(directory.rows).toHaveLength(0);
      expect(tasks.rows).toHaveLength(0);
    } finally {
      await restoreWorkspaceMembership();
    }
  });

  // Re-pointed at `note` (ADR-093): `person_note` and its two RPCs died into
  // it on 2026-08-10, and this was the last spec still asking the old table
  // for a person's note. The assertion is UNCHANGED and now stronger — a note
  // is private full stop, so «another author's» is the only case there is.
  test('another author private note stays invisible', async () => {
    try {
      const created = await pgRpc<NoteRow>('create_note', adminJwt, {
        p_body: 'ZZZ limited-role private note',
        p_on_day: new Date().toISOString().slice(0, 10),
        p_workspace_id: workspaceId,
        p_person_id: personId,
      });
      expect(created.status).toBe(200);
      expect(created.data).not.toBeNull();
      noteId = created.data?.id ?? null;
      expect(noteId).not.toBeNull();

      const visibleToAuthor = await pgGet<NoteRow>(
        'note',
        adminJwt,
        new URLSearchParams({ id: `eq.${noteId}`, select: 'id,body,visibility' }),
      );
      const hiddenFromLimited = await pgGet<NoteRow>(
        'note',
        limitedJwt,
        new URLSearchParams({ id: `eq.${noteId}`, select: 'id,body,visibility' }),
      );

      expect(visibleToAuthor.rows).toHaveLength(1);
      expect(hiddenFromLimited.rows).toHaveLength(0);
    } finally {
      await deleteFixtureNote();
    }
  });
});
