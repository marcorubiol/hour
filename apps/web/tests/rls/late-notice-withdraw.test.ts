/**
 * RLS: «Retirar aviso» in «Llego tarde» (181, `20261202100000_late_notice_withdraw`).
 *
 * Verifies:
 *   - reporter withdraws their own app-sent notice via `withdraw_roadsheet_late`:
 *     it vanishes from `late_state.last` and `roadsheet_late_notices()`, and
 *     `roadsheet_late_move_plan` refuses it (22023);
 *   - another user cannot withdraw someone else's notice (42501);
 *   - a personal roadsheet token withdraws its notice via `withdraw_public_roadsheet_late`,
 *     clearing `get_public_roadsheet.late.last` and `roadsheet_late_notices()`;
 *   - invalid token is refused (42501).
 */

import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { envReady, limitedEnvReady, login, pgGet, pgRpc, requireEnv, requireLimitedEnv } from './_helpers';

const RUN = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const one = <T>(data: T | T[] | null): T | undefined => (Array.isArray(data) ? data[0] : (data ?? undefined));

function dayIn(tz: string): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: tz });
}

describe.skipIf(!envReady())('RLS: withdraw late notice (181)', () => {
  let jwt: string;
  let workspaceId: string;
  let projectId: string;
  let perfId = '';
  let personId: string | null = null;
  let crewId: string | null = null;
  let shareToken: string | null = null;
  let appNoticeId = '';

  beforeAll(async () => {
    const env = requireEnv();
    jwt = await login(env.email, env.password);

    const p = await pgGet<{ id: string; workspace_id: string; workspace: { timezone: string } }>(
      'project',
      jwt,
      new URLSearchParams({
        select: 'id,workspace_id,workspace:workspace_id!inner(slug,timezone)',
        'workspace.slug': 'eq.playwright',
        slug: 'eq.zzz-e2e-collab',
        deleted_at: 'is.null',
        limit: '1',
      }),
    );
    expect(p.rows.length).toBe(1);
    projectId = p.rows[0]!.id;
    workspaceId = p.rows[0]!.workspace_id;
    const today = dayIn(p.rows[0]!.workspace.timezone || 'UTC');

    const created = await pgRpc<{ id: string }>('create_performance', jwt, {
      p_project_id: projectId,
      p_performed_at: today,
      p_status: 'confirmed',
      p_venue_name: `ZZZ Withdraw ${RUN}`,
    });
    expect(created.status, created.error).toBe(200);
    perfId = one(created.data)!.id;

    const slot = await pgRpc('create_schedule_slot', jwt, {
      p_target_table: 'performance',
      p_target_id: perfId,
      p_kind: 'load_in',
      p_at: new Date(Date.now() + 2 * 3_600_000).toISOString(),
    });
    expect(slot.status, slot.error).toBe(200);

    // Grab an existing workspace person to test personal roadsheet link withdrawal too.
    const wp = await pgGet<{ person_id: string }>(
      'workspace_person',
      jwt,
      new URLSearchParams({
        select: 'person_id',
        workspace_id: `eq.${workspaceId}`,
        deleted_at: 'is.null',
        limit: '1',
      }),
    );
    if (wp.rows.length > 0) {
      personId = wp.rows[0]!.person_id;
      const crew = await pgRpc<{ id: string }>('add_crew_assignment', jwt, {
        p_performance_id: perfId,
        p_person_id: personId,
        p_role: 'Sonido',
      });
      if (crew.status === 200) {
        crewId = one(crew.data)?.id ?? null;
        const share = await pgRpc<{ token: string }>('create_roadsheet_share_for_person', jwt, {
          p_performance_id: perfId,
          p_person_id: personId,
        });
        if (share.status === 200) shareToken = one(share.data)?.token ?? null;
      }
    }
  });

  afterAll(async () => {
    if (!jwt) return;
    if (crewId) await pgRpc('remove_crew_assignment', jwt, { p_assignment_id: crewId });
    if (perfId) await pgRpc('delete_performance', jwt, { p_performance_id: perfId });
  });

  test('reporter sends app notice, another user cannot withdraw it, reporter withdraws it', async () => {
    const sent = await pgRpc<{ id: string }>('report_late', jwt, {
      p_performance_id: perfId,
      p_minutes: 20,
      p_note: `ZZZ traffic ${RUN}`,
    });
    expect(sent.status, sent.error).toBe(200);
    appNoticeId = one(sent.data)!.id;
    expect(appNoticeId).toBeTruthy();

    const beforeState = await pgRpc<{ last: { id: string } | null }>('late_state', jwt, { p_performance_id: perfId });
    expect(beforeState.status).toBe(200);
    expect(one(beforeState.data)?.last?.id).toBe(appNoticeId);

    if (limitedEnvReady()) {
      const lim = requireLimitedEnv();
      const limJwt = await login(lim.email, lim.password);
      const otherAttempt = await pgRpc('withdraw_roadsheet_late', limJwt, { p_notice_id: appNoticeId });
      expect(otherAttempt.status).toBe(403);
    }

    const anonAttempt = await pgRpc('withdraw_roadsheet_late', null, { p_notice_id: appNoticeId });
    expect([401, 403]).toContain(anonAttempt.status);

    const withdrawn = await pgRpc('withdraw_roadsheet_late', jwt, { p_notice_id: appNoticeId });
    expect([200, 204]).toContain(withdrawn.status);

    const afterState = await pgRpc<{ last: { id: string } | null }>('late_state', jwt, { p_performance_id: perfId });
    expect(afterState.status).toBe(200);
    expect(one(afterState.data)?.last).toBeNull();

    const movePlan = await pgRpc('roadsheet_late_move_plan', jwt, { p_notice_id: appNoticeId });
    expect(movePlan.status).toBe(400);
  });

  test('public personal roadsheet token can withdraw its notice; bad token is refused', async () => {
    const bad = await pgRpc('withdraw_public_roadsheet_late', null, { p_token: 'not-a-valid-token' });
    expect([401, 403]).toContain(bad.status);

    if (!shareToken) return;

    const rep = await pgRpc<{ id: string }>('report_roadsheet_late', null, {
      p_token: shareToken,
      p_minutes: 10,
      p_note: `ZZZ van ${RUN}`,
    });
    expect(rep.status, rep.error).toBe(200);
    const pubNoticeId = one(rep.data)!.id;

    const noticesBefore = await pgRpc<{ id: string }[]>('roadsheet_late_notices', jwt, {});
    expect(noticesBefore.status).toBe(200);
    const listBefore = Array.isArray(noticesBefore.data) ? noticesBefore.data : [];
    expect(listBefore.some((n) => n.id === pubNoticeId)).toBe(true);

    const w = await pgRpc('withdraw_public_roadsheet_late', null, { p_token: shareToken });
    expect([200, 204]).toContain(w.status);

    const sheet = await pgRpc<{ late?: { last: unknown } }>('get_public_roadsheet', null, { p_token: shareToken });
    expect(sheet.status).toBe(200);
    expect(one(sheet.data)?.late?.last).toBeNull();

    const noticesAfter = await pgRpc<{ id: string }[]>('roadsheet_late_notices', jwt, {});
    expect(noticesAfter.status).toBe(200);
    const listAfter = Array.isArray(noticesAfter.data) ? noticesAfter.data : [];
    expect(listAfter.some((n) => n.id === pubNoticeId)).toBe(false);
  });
});
