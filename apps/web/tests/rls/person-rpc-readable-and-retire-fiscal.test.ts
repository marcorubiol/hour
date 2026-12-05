/**
 * RLS:
 *   1. `update_workspace_person` & `set_workspace_person_organization` require
 *      `private.workspace_person_readable_by_caller` (task 149 remainder,
 *      `20261202120000_person_rpc_readable_and_rls_initplan`).
 *   2. `retire_fiscal_identity` soft-deletes a fiscal identity and clears live
 *      pointers for money-permitted editors, refusing unauthorized users
 *      (`20261202130000_retire_fiscal_identity`).
 */

import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import {
  decodeJwt,
  envReady,
  limitedEnvReady,
  login,
  pgGet,
  pgRpc,
  requireEnv,
  requireLimitedEnv,
  resetProjectAccess,
  restoreProjectAccess,
  setFacets,
} from './_helpers';

const RUN = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const one = <T>(data: T | T[] | null): T | undefined => (Array.isArray(data) ? data[0] : (data ?? undefined));

describe.skipIf(!envReady() || !limitedEnvReady())(
  'RLS: person RPC readability (149) and retire_fiscal_identity',
  () => {
    let admin: string;
    let limited: string;
    let limitedSub: string;
    let workspaceId: string;
    let projectId: string;
    let privateConvId: string | null = null;
    let privatePersonId: string | null = null;
    let orgId: string | null = null;
    let fiscalId: string | null = null;

    beforeAll(async () => {
      const env = requireEnv();
      const lim = requireLimitedEnv();
      admin = await login(env.email, env.password);
      limited = await login(lim.email, lim.password);
      limitedSub = String(decodeJwt(limited).sub);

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

      const access = await resetProjectAccess(admin, projectId, limitedSub);
      // Give limited no converses and no diners (workspace member still passes can_write_workspace_person).
      await setFacets(admin, access.membershipId, { converses: null, diners: null });

      // Create an admin-owned conversation + contact so the person is a directory contact
      // invisible to `limited` (who has no Converses).
      const conv = await pgRpc<{ id: string }>('create_conversation', admin, {
        p_project_id: projectId,
        p_full_name: `ZZZ Private Contact ${RUN}`,
        p_email: `zzz-priv-149-${RUN}@zerotour.test`,
        p_organization_name: `ZZZ Private Org ${RUN}`,
      });
      expect(conv.status, conv.error).toBe(200);
      privateConvId = one(conv.data)!.id;
      const cc = await pgGet<{ person_id: string }>(
        'conversation_contact',
        admin,
        new URLSearchParams({ select: 'person_id', conversation_id: `eq.${privateConvId}`, limit: '1' }),
      );
      privatePersonId = cc.rows[0]?.person_id ?? null;
      expect(privatePersonId).toBeTruthy();

      // Create a standalone workspace organization for fiscal identity retirement test.
      const org = await pgRpc<{ id: string }>('create_workspace_organization', admin, {
        p_workspace_id: workspaceId,
        p_name: `ZZZ Fiscal Retire Org ${RUN}`,
      });
      expect(org.status, org.error).toBe(200);
      orgId = one(org.data)!.id;
    });

    afterAll(async () => {
      if (!admin) return;
      if (limitedSub) await restoreProjectAccess(admin, projectId, limitedSub);
      if (fiscalId) await pgRpc('retire_fiscal_identity', admin, { p_fiscal_identity_id: fiscalId });
      if (orgId) await pgRpc('delete_workspace_organization', admin, { p_organization_id: orgId });
      if (privateConvId) await pgRpc('delete_conversation', admin, { p_conversation_id: privateConvId });
    });

    test('limited member without Converses cannot update or re-org a directory contact they cannot read', async () => {
      const upd = await pgRpc('update_workspace_person', limited, {
        p_workspace_id: workspaceId,
        p_person_id: privatePersonId,
        p_full_name: `ZZZ Hijacked ${RUN}`,
        p_email: `zzz-hijack-${RUN}@zerotour.test`,
      });
      expect(upd.status).toBe(403);

      const reorg = await pgRpc('set_workspace_person_organization', limited, {
        p_workspace_id: workspaceId,
        p_person_id: privatePersonId,
        p_organization_id: orgId,
      });
      expect(reorg.status).toBe(403);

      // Admin who CAN read the contact can still update it.
      const adminUpd = await pgRpc<{ full_name: string }>('update_workspace_person', admin, {
        p_workspace_id: workspaceId,
        p_person_id: privatePersonId,
        p_full_name: `ZZZ Private Contact Updated ${RUN}`,
        p_email: `zzz-priv-149-${RUN}@zerotour.test`,
      });
      expect(adminUpd.status, adminUpd.error).toBe(200);
      expect(one(adminUpd.data)?.full_name).toBe(`ZZZ Private Contact Updated ${RUN}`);
    });

    test('retire_fiscal_identity refuses unauthorized caller and retires + unlinks for money editor', async () => {
      const setRes = await pgRpc<{ id: string }>('set_organization_fiscal_identity', admin, {
        p_organization_id: orgId,
        p_fiscal: { legal_name: `ZZZ Fiscal Legal ${RUN}`, tax_id: 'B12345678', country: 'ES' },
      });
      expect(setRes.status, setRes.error).toBe(200);
      fiscalId = one(setRes.data)!.id;
      expect(fiscalId).toBeTruthy();

      // Unauthorized user (no money permission) is refused with 403 (42501).
      const denied = await pgRpc('retire_fiscal_identity', limited, { p_fiscal_identity_id: fiscalId });
      expect(denied.status).toBe(403);

      const anonDenied = await pgRpc('retire_fiscal_identity', null, { p_fiscal_identity_id: fiscalId });
      expect([401, 403]).toContain(anonDenied.status);

      // Admin retires it cleanly.
      const retired = await pgRpc('retire_fiscal_identity', admin, { p_fiscal_identity_id: fiscalId });
      expect([200, 204]).toContain(retired.status);

      // Row is no longer visible via SELECT and organization pointer is cleared.
      const fiCheck = await pgGet<{ id: string }>(
        'fiscal_identity',
        admin,
        new URLSearchParams({ select: 'id', id: `eq.${fiscalId}` }),
      );
      expect(fiCheck.rows.length).toBe(0);

      const orgCheck = await pgGet<{ fiscal_identity_id: string | null }>(
        'workspace_organization',
        admin,
        new URLSearchParams({ select: 'fiscal_identity_id', id: `eq.${orgId}` }),
      );
      expect(orgCheck.rows[0]?.fiscal_identity_id).toBeNull();

      // Second retire on already soft-deleted row returns 403 (not found).
      const again = await pgRpc('retire_fiscal_identity', admin, { p_fiscal_identity_id: fiscalId });
      expect(again.status).toBe(403);
      fiscalId = null;
    });
  },
);
