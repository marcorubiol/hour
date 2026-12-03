/**
 * RLS — the dressing-room screen's own link (`20261202214000_roadsheet_wall_share`,
 * ADR-329, review 14 of 214 and review v2 6).
 *
 * A `wall` link is least privilege: `get_public_roadsheet` answers with the
 * running order, the show's name and the venue's name, city and zone, and
 * nothing else. No cast, crew, phones, notes, technical, logistics,
 * hospitality, materials, shared note, travel, hotels, venue address or
 * contacts, company contact, holder or «llego tarde». It is never personal
 * (CHECK), `report_roadsheet_late` and `withdraw_public_roadsheet_late` do not
 * take it, and only an editor (`edit:performance`) creates, lists, moves or
 * revokes one. «Hoja sin compartir» does not count it
 * (`list_roadsheet_share_counts`).
 *
 * In `zzz-e2e-collab` (`playwright`), on a 2031 performance it creates with
 * everything a sheet can carry: a running-order moment, a shared note, the
 * three JSON sections, a venue with address and contacts, a hotel, a trip
 * with a stage, an outgoing material and a crew row of the test user's own
 * person when the login has one. A `tech_manager` link proves each of those
 * reaches a sheet, so the wall's empties are not empty fixtures. Revokes and
 * deletes what it creates. The CHECK is reached with the service key (the
 * table's grant stops a client before it).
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
  pgPost,
  pgRpc,
  requireEnv,
  requireExternalEnv,
  requireLimitedEnv,
} from './_helpers';

const RUN = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const one = <T>(data: T | T[] | null): T | undefined => (Array.isArray(data) ? data[0] : (data ?? undefined));

type Share = { id: string; token: string; role: string; person_id: string | null; expires_at: string };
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

/** What the fixture puts on the sheet that a wall must never carry. */
const SECRETS = [
  'logistics',
  'hospitality',
  'technical',
  'shared',
  'crew-note',
  'address',
  'venue-contact',
  'hotel',
  'trip-ref',
  'material',
] as const;

describe.skipIf(!envReady())('RLS — the dressing-room screen link (ADR-329)', () => {
  let jwt: string;
  let me: string;
  let workspaceId: string;
  let projectId: string;
  let perfId: string;
  let crewId: string | null = null;
  let personId: string | null = null;
  let venueId: string | null = null;
  let stayId: string | null = null;
  let tripId: string | null = null;
  let assetId: string | null = null;
  const shares: string[] = [];
  const perfs: string[] = [];

  const rest = async (method: string, path: string, token: string | null) => {
    const { url, anon } = requireEnv();
    return fetch(`${url}/rest/v1/${path}`, {
      method,
      headers: { apikey: anon, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
  };

  const newPerf = async (day: string): Promise<string> => {
    const perf = await pgRpc<{ id: string }>('create_performance', jwt, {
      p_project_id: projectId,
      p_performed_at: day,
      p_status: 'hold_1',
      p_venue_name: `ZZZ Wall ${RUN}`,
    });
    expect(perf.status, perf.error).toBe(200);
    const id = one(perf.data)!.id;
    perfs.push(id);
    return id;
  };

  beforeAll(async () => {
    const env = requireEnv();
    jwt = await login(env.email, env.password);
    me = String(decodeJwt(jwt).sub);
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
    ({ id: projectId, workspace_id: workspaceId } = p.rows[0]!);

    perfId = await newPerf('2031-08-14');

    // A venue with an address and contacts, on the performance.
    const venue = await pgRpc<{ id: string }>('create_venue', jwt, {
      p_workspace_id: workspaceId,
      p_name: `ZZZ Wall Sala ${RUN}`,
      p_city: 'València',
      p_country: 'ES',
      p_address: `zzz-address-${RUN}`,
      p_capacity: 300,
      p_timezone: 'Europe/Madrid',
    });
    expect(venue.status, venue.error).toBe(200);
    venueId = one(venue.data)!.id;
    const contacts = await pgPatch(
      'venue',
      jwt,
      { contacts: [{ name: `zzz-venue-contact-${RUN}`, phone: '+34 600 000 000' }] },
      new URLSearchParams({ id: `eq.${venueId}`, select: 'id' }),
    );
    expect(contacts.status).toBeLessThan(300);

    const patched = await pgPatch(
      'performance',
      jwt,
      {
        venue_id: venueId,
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

    // A hotel, a trip with a stage and an outgoing material.
    const stay = await pgPost<{ id: string }>('stay', jwt, {
      project_id: projectId,
      performance_id: perfId,
      name: `zzz-hotel-${RUN}`,
      check_in: '2031-08-13',
      check_out: '2031-08-15',
    });
    expect(stay.status).toBe(201);
    stayId = stay.rows[0]!.id;

    const trip = await pgRpc<{ id: string }>('create_date', jwt, {
      p_project_id: projectId,
      p_kind: 'travel_day',
      p_starts_at: '2031-08-14T07:00:00Z',
      p_title: `ZZZ Wall ida ${RUN}`,
      p_performance_id: perfId,
      p_travel_direction: 'outbound',
    });
    expect(trip.status, trip.error).toBe(200);
    tripId = one(trip.data)!.id;
    const stage = await pgRpc('create_travel_stage', jwt, {
      p_date_id: tripId,
      p_mode: 'train',
      p_from_city: 'Barcelona',
      p_to_city: 'València',
      p_depart_at: '2031-08-14T07:00:00Z',
      p_reference: `zzz-trip-ref-${RUN}`,
    });
    expect(stage.status, stage.error).toBe(200);

    const asset = await pgRpc<{ id: string }>('create_asset_version', jwt, {
      p_performance_id: perfId,
      p_kind: 'rider',
      p_direction: 'outbound',
      p_url: `https://example.test/zzz-material-${RUN}.pdf`,
    });
    expect(asset.status, asset.error).toBe(200);
    assetId = one(asset.data)!.id;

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
    if (assetId) await pgRpc('delete_asset_version', jwt, { p_asset_id: assetId });
    if (tripId) await pgRpc('delete_date', jwt, { p_date_id: tripId });
    if (stayId) await rest('DELETE', `stay?id=eq.${stayId}`, jwt);
    for (const id of perfs) await pgRpc('delete_performance', jwt, { p_performance_id: id });
    if (venueId) await rest('DELETE', `venue?id=eq.${venueId}`, jwt);
  });

  const createShare = async (role: string, performanceId = perfId): Promise<Share> => {
    const s = await pgRpc<Share>('create_roadsheet_share', jwt, { p_performance_id: performanceId, p_role: role });
    expect(s.status, s.error).toBe(200);
    const share = one(s.data)!;
    shares.push(share.id);
    return share;
  };
  const wallShare = (performanceId = perfId) => createShare('wall', performanceId);
  const read = async (token: string) => {
    const pub = await pgRpc<Bundle | null>('get_public_roadsheet', null, { p_token: token });
    expect(pub.status, pub.error).toBe(200);
    return one(pub.data) ?? null;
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

  test('the fixture reaches a sheet: a tech_manager link carries every secret the wall must not', async () => {
    const s = await createShare('tech_manager');
    const raw = JSON.stringify(await read(s.token));
    for (const secret of SECRETS) {
      if (secret === 'crew-note' && !crewId) continue;
      // Hospitality reaches only the performers' sheet (get_public_roadsheet): checked there.
      if (secret === 'hospitality') continue;
      expect(raw, secret).toContain(`zzz-${secret}-${RUN}`);
    }
    const performer = await createShare('performer');
    expect(JSON.stringify(await read(performer.token)), 'hospitality').toContain(`zzz-hospitality-${RUN}`);
  });

  test('the wall reads the running order, the show and the venue, and nothing else', async () => {
    const s = await wallShare();
    const b = (await read(s.token))!;
    const raw = JSON.stringify(b);

    expect(b.role).toBe('wall');
    expect(b.performance.schedule.map((m) => m.label)).toContain(`zzz-slot-${RUN}`);
    expect(b.project?.name).toBeTruthy();
    expect(b.project?.slug ?? null).toBeNull();
    expect(b.performance.id).toBeNull();
    expect(b.performance.shared_note).toBeNull();
    // The venue says where and on which clock, never how to reach it.
    expect(b.venue).toMatchObject({ name: `ZZZ Wall Sala ${RUN}`, city: 'València', timezone: 'Europe/Madrid' });
    expect(b.venue!.address).toBeNull();
    expect(b.venue!.contacts).toBeNull();
    expect(b.venue!.capacity).toBeNull();

    for (const secret of SECRETS) expect(raw, secret).not.toContain(`zzz-${secret}-${RUN}`);
    expect(b.cast).toEqual([]);
    expect(b.cast_overrides).toEqual([]);
    expect(b.crew).toEqual([]);
    expect(b.assets).toEqual([]);
    expect(b.materials).toEqual([]);
    for (const k of ['travel', 'stays', 'holder', 'late', 'company_contact']) expect(b).not.toHaveProperty(k);
    expect(raw).not.toMatch(/fee_amount|fee_currency|"email"|"phone"/);
  });

  test('«llego tarde» does not take a wall link, nor its withdrawal', async () => {
    const s = await wallShare();
    const late = await pgRpc('report_roadsheet_late', null, { p_token: s.token, p_minutes: 10, p_note: null });
    expect(late.status).toBeGreaterThanOrEqual(400);
    const withdraw = await pgRpc('withdraw_public_roadsheet_late', null, { p_token: s.token });
    expect(withdraw.status).toBeGreaterThanOrEqual(400);
    expect(withdraw.error).toContain('42501');
  });

  test('a revoked wall link answers nothing', async () => {
    const s = await wallShare();
    const revoked = await pgRpc('revoke_roadsheet_share', jwt, { p_share_id: s.id });
    expect(revoked.status, revoked.error).toBeLessThan(300);
    expect(await read(s.token)).toBeNull();
  });

  test('an expired wall link answers nothing', async () => {
    // A performance in the past: the link is born expired (ADR-163 § 2).
    const s = await wallShare(await newPerf('2020-01-10'));
    expect(Date.parse(s.expires_at)).toBeLessThan(Date.now());
    expect(await read(s.token)).toBeNull();
  });

  test('a deleted performance takes its wall link with it', async () => {
    const id = await newPerf('2031-08-20');
    const s = await wallShare(id);
    expect(await read(s.token)).not.toBeNull();
    const del = await pgRpc('delete_performance', jwt, { p_performance_id: id });
    expect(del.status, del.error).toBeLessThan(300);
    expect(await read(s.token)).toBeNull();
  });

  test('«Hoja sin compartir» does not count a wall link (review v2 3)', async () => {
    const id = await newPerf('2031-08-21');
    await wallShare(id);
    const counts = await pgRpc<Array<{ performance_id: string; live_count: number }>>('list_roadsheet_share_counts', jwt, {
      p_performance_ids: [id],
    });
    expect(counts.status, counts.error).toBe(200);
    expect((counts.data ?? []).find((r) => r.performance_id === id)?.live_count).toBe(0);
    await createShare('venue', id);
    const after = await pgRpc<Array<{ performance_id: string; live_count: number }>>('list_roadsheet_share_counts', jwt, {
      p_performance_ids: [id],
    });
    expect((after.data ?? []).find((r) => r.performance_id === id)?.live_count).toBe(1);
  });

  test('a personal link is never a wall', async (ctx) => {
    if (!personId) ctx.skip(); // said, not passed in silence: the login has no person
    const personal = await pgRpc<Share>('create_roadsheet_share_for_person', jwt, {
      p_performance_id: perfId,
      p_person_id: personId,
    });
    expect(personal.status, personal.error).toBe(200);
    const share = one(personal.data)!;
    shares.push(share.id);
    expect(share.role).not.toBe('wall');
    // A client cannot even try to turn it: the table is not theirs to write.
    const turned = await pgPatch('roadsheet_share', jwt, { role: 'wall' }, new URLSearchParams({ id: `eq.${share.id}` }));
    expect(turned.status).toBeGreaterThanOrEqual(400);
  });

  test('the CHECK itself refuses a personal wall link', async (ctx) => {
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!key) ctx.skip(); // the base's own rule needs the service key to be reached
    const { url, anon } = requireEnv();
    const headers = {
      apikey: key!.startsWith('eyJ') ? anon : key!,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
    };
    let person = personId;
    if (!person) {
      const res = await fetch(`${url}/rest/v1/person?select=id&limit=1`, { headers });
      person = ((await res.json()) as Array<{ id: string }>)[0]?.id ?? null;
    }
    expect(person, 'a person to try with').toBeTruthy();
    const res = await fetch(`${url}/rest/v1/roadsheet_share`, {
      method: 'POST',
      headers: { ...headers, Prefer: 'return=minimal' },
      body: JSON.stringify({
        token: `${'c'.repeat(48)}${RUN.replace(/[^0-9a-f]/g, '').slice(0, 16).padEnd(16, '0')}`,
        workspace_id: workspaceId,
        performance_id: perfId,
        role: 'wall',
        person_id: person,
        created_by: me,
        expires_at: '2031-12-31T00:00:00Z',
      }),
    });
    const body = await res.text();
    expect(res.status, body).toBe(400);
    expect(body).toContain('23514');
    expect(body).toContain('roadsheet_share_wall_role_only');
  });

  describe.skipIf(!limitedEnvReady())('someone in the space who does not edit the function', () => {
    let lj: string;
    beforeAll(async () => {
      const lim = requireLimitedEnv();
      lj = await login(lim.email, lim.password);
    });

    test('cannot create, list, move or revoke a wall link; the link still opens', async () => {
      const s = await wallShare();
      const create = await pgRpc('create_roadsheet_share', lj, { p_performance_id: perfId, p_role: 'wall' });
      expect(create.status).toBe(403);
      expect(create.error).toContain('42501');
      const list = await pgRpc('list_roadsheet_shares', lj, { p_performance_id: perfId });
      expect(list.status).toBe(403);
      const move = await pgRpc('set_roadsheet_share_expiry', lj, { p_share_id: s.id, p_last_day: '2031-12-31' });
      expect(move.status).toBe(403);
      expect(move.error).toContain('42501');
      const revoke = await pgRpc('revoke_roadsheet_share', lj, { p_share_id: s.id });
      expect(revoke.status).toBe(403);
      // Nothing moved: same expiry, still open.
      const listed = await pgRpc<Share[]>('list_roadsheet_shares', jwt, { p_performance_id: perfId });
      expect((listed.data ?? []).find((x) => x.id === s.id)?.expires_at).toBe(s.expires_at);
      expect(await read(s.token)).not.toBeNull();
      // Nor do they see the counts.
      const counts = await pgRpc<Array<{ performance_id: string }>>('list_roadsheet_share_counts', lj, { p_performance_ids: [perfId] });
      expect(counts.data ?? []).toEqual([]);
    });
  });

  describe.skipIf(!externalEnvReady())('someone outside the space', () => {
    test('cannot create, list, move or revoke a wall link', async () => {
      const ext = requireExternalEnv();
      const xj = await login(ext.email, ext.password);
      const s = await wallShare();
      expect((await pgRpc('create_roadsheet_share', xj, { p_performance_id: perfId, p_role: 'wall' })).status).toBe(403);
      expect((await pgRpc('list_roadsheet_shares', xj, { p_performance_id: perfId })).status).toBe(403);
      expect((await pgRpc('set_roadsheet_share_expiry', xj, { p_share_id: s.id, p_last_day: '2031-12-31' })).status).toBe(403);
      expect((await pgRpc('revoke_roadsheet_share', xj, { p_share_id: s.id })).status).toBe(403);
      expect(await read(s.token)).not.toBeNull();
    });
  });
});
