/**
 * RLS — the dressing-room screen's own link (`20261202214000_roadsheet_wall_share`,
 * ADR-329, review 14 of 214).
 *
 * A `wall` link is least privilege: `get_public_roadsheet` answers with the
 * running order, the show's name and the venue's name, city and zone, and
 * nothing else. No cast, crew, phones, notes, technical, logistics,
 * hospitality, materials, shared note, travel, hotels, venue address or
 * contacts, company contact, holder or «llego tarde». It is never personal
 * (CHECK), and `report_roadsheet_late` does not take it.
 *
 * In `zzz-e2e-collab` (`playwright`), on a 2031 performance it creates, with a
 * running-order moment, a shared note, the three JSON sections and a crew row
 * of the test user's own person when the login has one. Revokes and deletes
 * what it creates.
 */

import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { decodeJwt, envReady, login, pgGet, pgPatch, pgPost, pgRpc, requireEnv } from './_helpers';

const RUN = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const one = <T>(data: T | T[] | null): T | undefined => (Array.isArray(data) ? data[0] : (data ?? undefined));

type Bundle = {
  role: string;
  performance: Record<string, unknown> & { schedule: Array<{ label: string | null }> };
  project: { name: string; slug: string | null } | null;
  venue: Record<string, unknown> | null;
  cast: unknown[];
  cast_overrides: unknown[];
  crew: unknown[];
  assets: unknown[];
  materials: unknown[];
  late_moves: unknown[];
};

describe.skipIf(!envReady())('RLS — the dressing-room screen link (ADR-329)', () => {
  let jwt: string;
  let perfId: string;
  let crewId: string | null = null;
  let personId: string | null = null;
  const shares: string[] = [];

  beforeAll(async () => {
    const env = requireEnv();
    jwt = await login(env.email, env.password);
    const me = String(decodeJwt(jwt).sub);
    const p = await pgGet<{ id: string; workspace_id: string }>(
      'project',
      jwt,
      new URLSearchParams({
        select: 'id,workspace_id,workspace:workspace_id!inner(slug)',
        'workspace.slug': 'eq.playwright',
        slug: 'eq.zzz-e2e-collab',
        deleted_at: 'is.null',
        limit: '1',
      }),
    );
    if (p.rows.length === 0) throw new Error('zzz-e2e-collab missing in playwright');
    const { id: projectId, workspace_id: workspaceId } = p.rows[0]!;

    const perf = await pgRpc<{ id: string }>('create_performance', jwt, {
      p_project_id: projectId,
      p_performed_at: '2031-08-14',
      p_status: 'hold_1',
      p_venue_name: `ZZZ Wall ${RUN}`,
    });
    expect(perf.status, perf.error).toBe(200);
    perfId = one(perf.data)!.id;

    const patched = await pgPatch(
      'performance',
      jwt,
      {
        logistics: { hotel: `zzz-logistics-${RUN}` },
        hospitality: { dietas: `zzz-hospitality-${RUN}` },
        technical: { varas: `zzz-technical-${RUN}` },
        shared_note: `zzz-shared-${RUN}`,
      },
      new URLSearchParams({ id: `eq.${perfId}`, select: 'id' }),
    );
    expect(patched.status).toBeLessThan(300);

    const slot = await pgRpc('create_schedule_slot', jwt, {
      p_target_table: 'performance',
      p_target_id: perfId,
      p_at: '2031-08-14T18:00:00Z',
      p_label: `zzz-slot-${RUN}`,
    });
    expect(slot.status, slot.error).toBe(200);

    const up = await pgGet<{ person_id: string | null }>(
      'user_profile',
      jwt,
      new URLSearchParams({ select: 'person_id', user_id: `eq.${me}` }),
    );
    personId = up.rows[0]?.person_id ?? null;
    if (personId) {
      const crew = await pgPost<{ id: string }>('crew_assignment', jwt, {
        workspace_id: workspaceId,
        performance_id: perfId,
        person_id: personId,
        role: 'sound',
        notes: `zzz-crew-note-${RUN}`,
      });
      crewId = crew.rows[0]?.id ?? null;
    }
  });

  afterAll(async () => {
    if (!jwt) return;
    for (const id of shares) await pgRpc('revoke_roadsheet_share', jwt, { p_share_id: id });
    if (crewId) {
      await pgPatch('crew_assignment', jwt, { deleted_at: new Date().toISOString() }, new URLSearchParams({ id: `eq.${crewId}` }));
    }
    if (perfId) await pgRpc('delete_performance', jwt, { p_performance_id: perfId });
  });

  const wallShare = async (): Promise<{ id: string; token: string; role: string; person_id: string | null }> => {
    const s = await pgRpc<{ id: string; token: string; role: string; person_id: string | null }>('create_roadsheet_share', jwt, {
      p_performance_id: perfId,
      p_role: 'wall',
    });
    expect(s.status, s.error).toBe(200);
    const share = one(s.data)!;
    shares.push(share.id);
    return share;
  };

  test('an editor creates a wall link: a role link, never a person', async () => {
    const s = await wallShare();
    expect(s.role).toBe('wall');
    expect(s.person_id).toBeNull();
  });

  test('anon cannot create one', async () => {
    const s = await pgRpc('create_roadsheet_share', null, { p_performance_id: perfId, p_role: 'wall' });
    expect(s.status).toBeGreaterThanOrEqual(400);
  });

  test('the wall reads the running order, the show and the venue, and nothing else', async () => {
    const s = await wallShare();
    const pub = await pgRpc<Bundle>('get_public_roadsheet', null, { p_token: s.token });
    expect(pub.status, pub.error).toBe(200);
    const b = one(pub.data)!;
    const raw = JSON.stringify(b);

    expect(b.role).toBe('wall');
    expect(b.performance.schedule.map((m) => m.label)).toContain(`zzz-slot-${RUN}`);
    expect(b.venue === null || (b.venue.address === null && b.venue.contacts === null && b.venue.capacity === null)).toBe(true);
    expect(b.project?.slug ?? null).toBeNull();
    expect(b.performance.id).toBeNull();

    for (const secret of ['logistics', 'hospitality', 'technical', 'shared', 'crew-note']) {
      expect(raw).not.toContain(`zzz-${secret}-${RUN}`);
    }
    expect(b.cast).toEqual([]);
    expect(b.cast_overrides).toEqual([]);
    expect(b.crew).toEqual([]);
    expect(b.assets).toEqual([]);
    expect(b.materials).toEqual([]);
    for (const k of ['travel', 'stays', 'holder', 'late', 'company_contact']) expect(b).not.toHaveProperty(k);
    expect(raw).not.toMatch(/fee_amount|fee_currency|"email"|"phone"/);
  });

  test('«llego tarde» does not take a wall link', async () => {
    const s = await wallShare();
    const late = await pgRpc('report_roadsheet_late', null, { p_token: s.token, p_minutes: 10, p_note: null });
    expect(late.status).toBeGreaterThanOrEqual(400);
  });

  test('a revoked wall link answers nothing', async () => {
    const s = await wallShare();
    const revoked = await pgRpc('revoke_roadsheet_share', jwt, { p_share_id: s.id });
    expect(revoked.status, revoked.error).toBeLessThan(300);
    const pub = await pgRpc<Bundle | null>('get_public_roadsheet', null, { p_token: s.token });
    expect(one(pub.data) ?? null).toBeNull();
  });

  test('a personal link is never a wall (CHECK)', async () => {
    if (!personId) return;
    const personal = await pgRpc<{ id: string; role: string }>('create_roadsheet_share_for_person', jwt, {
      p_performance_id: perfId,
      p_person_id: personId,
    });
    expect(personal.status, personal.error).toBe(200);
    const share = one(personal.data)!;
    shares.push(share.id);
    expect(share.role).not.toBe('wall');
    // Turning it into a wall is refused, by the grant or by the CHECK.
    const turned = await pgPatch('roadsheet_share', jwt, { role: 'wall' }, new URLSearchParams({ id: `eq.${share.id}` }));
    const after = await pgGet<{ role: string }>('roadsheet_share', jwt, new URLSearchParams({ select: 'role', id: `eq.${share.id}` }));
    expect(turned.status >= 400 || after.rows[0]?.role !== 'wall').toBe(true);
  });
});
