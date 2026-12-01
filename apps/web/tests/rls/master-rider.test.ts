/**
 * RLS regression: master rider versions, the public show sheet and the
 * per-performance rider history (`20261201210000_master_rider_versions.sql`,
 * tarea 199).
 *
 * - An editor publishes two versions; they number themselves (next = max + 1),
 *   even when published at the same time. A member reads them; an outsider
 *   reads nothing and cannot publish. Nobody updates a version.
 * - The public link is created, read, rotated and revoked through its RPCs;
 *   `get_public_show(token)` answers anon with the current version and the
 *   history and only the public keys, and NULL once revoked.
 * - `sent` and `adaptation` events: the server picks the version; an outsider
 *   neither reads nor writes them.
 * - A private file: `get_public_show` (anon, straight through PostgREST) never
 *   returns its path or the space id, only `has_private_file`; the path comes
 *   from `get_public_show_file`, service_role only. A file another show holds
 *   (as rider or material) cannot be hung here, and the path must have the
 *   exact lowercase shape the Worker serves.
 */
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import {
  envReady,
  externalEnvReady,
  login,
  pgGet,
  pgPatch,
  pgRpc,
  requireEnv,
  requireExternalEnv,
  serviceDelete,
} from './_helpers';

const RUN = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const one = <T>(data: T | T[] | null): T | undefined => (Array.isArray(data) ? data[0] : (data ?? undefined));

interface Version {
  id: string;
  version: number;
  title: string;
}
interface Share {
  id: string;
  token: string;
  headline: string | null;
  revoked_at: string | null;
}
interface RiderEvent {
  id: string;
  kind: 'sent' | 'adaptation';
  version_number: number | null;
  note: string | null;
}

describe.skipIf(!envReady() || !externalEnvReady())('RLS — master rider (tarea 199)', () => {
  let jwt = '';
  let extJwt = '';
  let projectId = '';
  let workspaceId = '';
  let foreignProjectId = '';
  let foreignPerfId = '';
  let foreignAssetId = '';
  const foreignVersionIds: string[] = [];
  let perfId = '';
  const versionIds: string[] = [];
  let base = 0;

  beforeAll(async () => {
    const env = requireEnv();
    const ext = requireExternalEnv();
    jwt = await login(env.email, env.password);
    extJwt = await login(ext.email, ext.password);

    const p = await pgGet<{ id: string; slug: string; workspace_id: string }>(
      'project',
      jwt,
      new URLSearchParams({
        select: 'id,slug,workspace_id,workspace:workspace_id!inner(slug)',
        'workspace.slug': 'eq.playwright',
        slug: 'in.(zzz-e2e-collab,zzz-rls-foreign-project)',
        deleted_at: 'is.null',
      }),
    );
    const collab = p.rows.find((r) => r.slug === 'zzz-e2e-collab');
    if (!collab) throw new Error('zzz-e2e-collab missing in playwright');
    projectId = collab.id;
    workspaceId = collab.workspace_id;
    foreignProjectId = p.rows.find((r) => r.slug === 'zzz-rls-foreign-project')?.id ?? '';

    const existing = await pgGet<Version>(
      'project_rider_version',
      jwt,
      new URLSearchParams({ select: 'id,version,title', project_id: `eq.${projectId}`, order: 'version.desc', limit: '1' }),
    );
    base = existing.rows[0]?.version ?? 0;

    const pf = await pgRpc<{ id: string }>('create_performance', jwt, {
      p_project_id: projectId,
      p_performed_at: '2026-12-20',
      p_venue_name: `ZZZ Rider Venue ${RUN}`,
      p_city: 'Girona',
    });
    expect(pf.status, pf.error).toBe(200);
    perfId = one(pf.data)!.id;
  }, 60_000);

  afterAll(async () => {
    if (!jwt) return;
    if (projectId) await pgRpc('revoke_project_public_share', jwt, { p_project_id: projectId }).catch(() => {});
    if (perfId) await pgRpc('delete_performance', jwt, { p_performance_id: perfId }).catch(() => {});
    if (foreignPerfId) await pgRpc('delete_performance', jwt, { p_performance_id: foreignPerfId }).catch(() => {});
    if (foreignAssetId) await serviceDelete('asset_version', new URLSearchParams({ id: `eq.${foreignAssetId}` })).catch(() => {});
    for (const id of foreignVersionIds) await serviceDelete('project_rider_version', new URLSearchParams({ id: `eq.${id}` })).catch(() => {});
    // Versions are immutable for the app: only the service key clears them.
    for (const id of versionIds) await serviceDelete('project_rider_version', new URLSearchParams({ id: `eq.${id}` })).catch(() => {});
    if (projectId) {
      await serviceDelete('project_public_share', new URLSearchParams({ project_id: `eq.${projectId}` })).catch(() => {});
    }
  });

  test('an editor publishes v(n+1) and v(n+2); a member reads both', async () => {
    const v1 = await pgRpc<Version>('publish_project_rider_version', jwt, {
      p_project_id: projectId,
      p_title: `  Rider técnico ${RUN}  `,
      p_summary: 'Escenario 8x6, negro',
      p_file_url: 'https://example.org/rider-v1.pdf',
      p_change_note: 'Primera versión',
    });
    expect(v1.status, v1.error).toBe(200);
    expect(one(v1.data)?.version).toBe(base + 1);
    expect(one(v1.data)?.title).toBe(`Rider técnico ${RUN}`);
    versionIds.push(one(v1.data)!.id);

    const v2 = await pgRpc<Version>('publish_project_rider_version', jwt, {
      p_project_id: projectId,
      p_title: `Rider técnico v2 ${RUN}`,
      p_change_note: 'Dos focos más',
    });
    expect(v2.status, v2.error).toBe(200);
    expect(one(v2.data)?.version).toBe(base + 2);
    versionIds.push(one(v2.data)!.id);

    const read = await pgGet<Version>(
      'project_rider_version',
      jwt,
      new URLSearchParams({ select: 'id,version,title', project_id: `eq.${projectId}`, version: `gt.${base}` }),
    );
    expect(read.rows.map((r) => r.version).sort()).toEqual([base + 1, base + 2]);
  });

  test('two publishes at once never take the same number', async () => {
    const before = base + 2;
    const [a, b] = await Promise.all(
      ['A', 'B'].map((x) =>
        pgRpc<Version>('publish_project_rider_version', jwt, { p_project_id: projectId, p_title: `Rider ${x} ${RUN}` }),
      ),
    );
    expect(a.status, a.error).toBe(200);
    expect(b.status, b.error).toBe(200);
    const got = [one(a.data)!.version, one(b.data)!.version].sort();
    expect(got).toEqual([before + 1, before + 2]);
    versionIds.push(one(a.data)!.id, one(b.data)!.id);
  });

  test('a version is never rewritten, and a bad file link is refused', async () => {
    const patched = await pgPatch<Version>('project_rider_version', jwt, { title: 'hacked' }, new URLSearchParams({ id: `eq.${versionIds[0]}` }));
    expect(patched.status).toBeGreaterThanOrEqual(400);

    const bad = await pgRpc('publish_project_rider_version', jwt, {
      p_project_id: projectId,
      p_title: 'Malo',
      p_file_url: 'javascript:alert(1)',
    });
    expect(bad.status).toBe(400);
  });

  test('an outsider reads no version and cannot publish', async () => {
    const read = await pgGet<Version>(
      'project_rider_version',
      extJwt,
      new URLSearchParams({ select: 'id', project_id: `eq.${projectId}` }),
    );
    expect(read.status).toBe(200);
    expect(read.rows).toEqual([]);

    const pub = await pgRpc('publish_project_rider_version', extJwt, { p_project_id: projectId, p_title: 'Intruso' });
    expect(pub.status).toBe(403);

    const anon = await pgGet('project_rider_version', null, new URLSearchParams({ select: 'id' }));
    expect(anon.status).toBeGreaterThanOrEqual(400);
  });

  test('public share: create, read anonymously, rotate, revoke', async () => {
    const created = await pgRpc<Share>('upsert_project_public_share', jwt, {
      p_project_id: projectId,
      p_headline: ' Danza · 55 min ',
      p_public_notes: 'Suelo de danza negro',
      p_contact_email: 'tecnica@example.org',
    });
    expect(created.status, created.error).toBe(200);
    const share = one(created.data)!;
    expect(share.headline).toBe('Danza · 55 min');
    expect(share.token).toMatch(/^[A-Za-z0-9_-]{32}$/);

    const mine = await pgRpc<Share[]>('get_project_public_share', jwt, { p_project_id: projectId });
    expect(one(mine.data as Share[] | null)?.token).toBe(share.token);

    // The table itself is deny-all, even for the team.
    const direct = await pgGet('project_public_share', jwt, new URLSearchParams({ select: 'id' }));
    expect(direct.status).toBeGreaterThanOrEqual(400);

    const pub = await pgRpc<Record<string, unknown>>('get_public_show', null, { p_token: share.token });
    expect(pub.status, pub.error).toBe(200);
    const body = pub.data!;
    expect(Object.keys(body).sort()).toEqual(
      ['contact_email', 'current_rider', 'headline', 'history', 'project_name', 'public_notes', 'workspace_name'].sort(),
    );
    const current = body.current_rider as { version: number };
    expect(current.version).toBe(base + 4);
    const history = body.history as Array<{ version: number }>;
    expect(history.map((h) => h.version).slice(0, 4)).toEqual([base + 4, base + 3, base + 2, base + 1]);
    expect(Object.keys(history[0]!).sort()).toEqual(['change_note', 'created_at', 'title', 'version']);
    expect(Object.keys(body.current_rider as object).sort()).toEqual(
      ['change_note', 'created_at', 'file_url', 'has_private_file', 'summary', 'title', 'version'].sort(),
    );

    // An outsider can neither see nor write the link.
    const extRead = await pgRpc<Share[]>('get_project_public_share', extJwt, { p_project_id: projectId });
    expect(extRead.status).toBe(200);
    expect(extRead.data).toEqual([]);
    const extWrite = await pgRpc('upsert_project_public_share', extJwt, { p_project_id: projectId, p_rotate: true });
    expect(extWrite.status).toBe(403);
    const extRevoke = await pgRpc('revoke_project_public_share', extJwt, { p_project_id: projectId });
    expect(extRevoke.status).toBe(403);

    // Rotate: the old token dies, the new one answers.
    const rotated = await pgRpc<Share>('upsert_project_public_share', jwt, { p_project_id: projectId, p_rotate: true });
    expect(rotated.status, rotated.error).toBe(200);
    const fresh = one(rotated.data)!;
    expect(fresh.token).not.toBe(share.token);
    const old = await pgRpc('get_public_show', null, { p_token: share.token });
    expect(old.data).toBeNull();

    const revoked = await pgRpc('revoke_project_public_share', jwt, { p_project_id: projectId });
    expect(revoked.status, revoked.error).toBe(204);
    const gone = await pgRpc('get_public_show', null, { p_token: fresh.token });
    expect(gone.status).toBe(200);
    expect(gone.data).toBeNull();
  });

  test('sent and adaptation events take the version from the server', async () => {
    const sent = await pgRpc<RiderEvent>('record_performance_rider_event', jwt, { p_performance_id: perfId, p_kind: 'sent' });
    expect(sent.status, sent.error).toBe(200);
    expect(one(sent.data)).toMatchObject({ kind: 'sent', version_number: base + 4 });

    const v5 = await pgRpc<Version>('publish_project_rider_version', jwt, { p_project_id: projectId, p_title: `Rider v5 ${RUN}` });
    expect(v5.status, v5.error).toBe(200);
    versionIds.push(one(v5.data)!.id);

    // The adaptation hangs from what the venue has (the sent one), not the new master.
    const adapt = await pgRpc<RiderEvent>('record_performance_rider_event', jwt, {
      p_performance_id: perfId,
      p_kind: 'adaptation',
      p_note: '  Sala sin barra motorizada: 2 focos en trípode  ',
    });
    expect(adapt.status, adapt.error).toBe(200);
    expect(one(adapt.data)).toMatchObject({
      kind: 'adaptation',
      version_number: base + 4,
      note: 'Sala sin barra motorizada: 2 focos en trípode',
    });

    const empty = await pgRpc('record_performance_rider_event', jwt, { p_performance_id: perfId, p_kind: 'adaptation' });
    expect(empty.status).toBe(400);

    const events = await pgGet<RiderEvent>(
      'performance_rider_event',
      jwt,
      new URLSearchParams({ select: 'id,kind,version_number,note', performance_id: `eq.${perfId}` }),
    );
    expect(events.rows).toHaveLength(2);
  });

  test('an outsider neither reads nor writes the venue history', async () => {
    const read = await pgGet<RiderEvent>(
      'performance_rider_event',
      extJwt,
      new URLSearchParams({ select: 'id', performance_id: `eq.${perfId}` }),
    );
    expect(read.status).toBe(200);
    expect(read.rows).toEqual([]);

    const write = await pgRpc('record_performance_rider_event', extJwt, { p_performance_id: perfId, p_kind: 'sent' });
    expect(write.status).toBe(403);

    const anon = await pgRpc('record_performance_rider_event', null, { p_performance_id: perfId, p_kind: 'sent' });
    expect(anon.status).toBeGreaterThanOrEqual(400);
  });

  test('a private file never leaves get_public_show; only the service role reads its path', async () => {
    const path = `/api/files/ws/${workspaceId}/asset/${'ab'.repeat(16)}.pdf`;
    const pub = await pgRpc<Version>('publish_project_rider_version', jwt, {
      p_project_id: projectId,
      p_title: `Rider privado ${RUN}`,
      p_file_url: path,
    });
    expect(pub.status, pub.error).toBe(200);
    versionIds.push(one(pub.data)!.id);

    const created = await pgRpc<Share>('upsert_project_public_share', jwt, { p_project_id: projectId });
    expect(created.status, created.error).toBe(200);
    const token = one(created.data)!.token;

    const sheet = await pgRpc<Record<string, unknown>>('get_public_show', null, { p_token: token });
    expect(sheet.status, sheet.error).toBe(200);
    const raw = JSON.stringify(sheet.data);
    expect(raw).not.toContain('/api/files/');
    expect(raw).not.toContain(workspaceId);
    expect(raw).not.toContain('workspace_id');
    expect(sheet.data!.current_rider).toMatchObject({ file_url: null, has_private_file: true });

    // The path itself: never anon, never a member, only the Worker's service key.
    const anon = await pgRpc('get_public_show_file', null, { p_token: token });
    expect(anon.status).toBeGreaterThanOrEqual(400);
    const member = await pgRpc('get_public_show_file', jwt, { p_token: token });
    expect(member.status).toBeGreaterThanOrEqual(400);

    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (key) {
      const { url, anon: anonKey } = requireEnv();
      const res = await fetch(new URL('/rest/v1/rpc/get_public_show_file', url).toString(), {
        method: 'POST',
        headers: {
          apikey: key.startsWith('eyJ') ? anonKey : key,
          Authorization: `Bearer ${key}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ p_token: token }),
      });
      expect(res.status).toBe(200);
      expect(await res.json()).toBe(path);
    }

    await pgRpc('revoke_project_public_share', jwt, { p_project_id: projectId });
  });

  test('a file path must have the exact shape the Worker serves', async () => {
    const upper = await pgRpc('publish_project_rider_version', jwt, {
      p_project_id: projectId,
      p_title: 'Mayúsculas',
      p_file_url: `/api/files/ws/${workspaceId.toUpperCase()}/asset/${'AB'.repeat(16)}.PDF`,
    });
    expect(upper.status).toBe(400);
    const otherWs = await pgRpc('publish_project_rider_version', jwt, {
      p_project_id: projectId,
      p_title: 'Otro espacio',
      p_file_url: `/api/files/ws/00000000-0000-4000-8000-000000000000/asset/${'ab'.repeat(16)}.pdf`,
    });
    expect(otherWs.status).toBe(400);
    const receipt = await pgRpc('publish_project_rider_version', jwt, {
      p_project_id: projectId,
      p_title: 'Un ticket',
      p_file_url: `/api/files/ws/${workspaceId}/receipt/${'ab'.repeat(16)}.pdf`,
    });
    expect(receipt.status).toBe(400);
  });

  test('a file another show holds cannot be hung on this rider', async () => {
    expect(foreignProjectId, 'fixture project zzz-rls-foreign-project').toBeTruthy();
    // Another show's rider holds it.
    const riderFile = `/api/files/ws/${workspaceId}/asset/${'cd'.repeat(16)}.pdf`;
    const theirs = await pgRpc<Version>('publish_project_rider_version', jwt, {
      p_project_id: foreignProjectId,
      p_title: `Rider ajeno ${RUN}`,
      p_file_url: riderFile,
    });
    expect(theirs.status, theirs.error).toBe(200);
    foreignVersionIds.push(one(theirs.data)!.id);
    const stolen = await pgRpc('publish_project_rider_version', jwt, {
      p_project_id: projectId,
      p_title: 'Robado',
      p_file_url: riderFile,
    });
    expect(stolen.status).toBe(403);

    // Another show's material holds it, live and then deleted.
    const assetFile = `/api/files/ws/${workspaceId}/asset/${'ef'.repeat(16)}.pdf`;
    const pf = await pgRpc<{ id: string }>('create_performance', jwt, {
      p_project_id: foreignProjectId,
      p_performed_at: '2026-12-21',
      p_venue_name: `ZZZ Rider Foreign ${RUN}`,
      p_city: 'Lleida',
    });
    expect(pf.status, pf.error).toBe(200);
    foreignPerfId = one(pf.data)!.id;
    const asset = await pgRpc<{ id: string }>('create_asset_version', jwt, {
      p_performance_id: foreignPerfId,
      p_kind: 'other',
      p_url: assetFile,
    });
    expect(asset.status, asset.error).toBe(200);
    foreignAssetId = one(asset.data)!.id;
    const fromMaterial = await pgRpc('publish_project_rider_version', jwt, {
      p_project_id: projectId,
      p_title: 'Material ajeno',
      p_file_url: assetFile,
    });
    expect(fromMaterial.status).toBe(403);

    const del = await pgRpc('delete_asset_version', jwt, { p_asset_id: foreignAssetId });
    expect(del.status, del.error).toBeLessThan(300);
    const fromDeleted = await pgRpc('publish_project_rider_version', jwt, {
      p_project_id: projectId,
      p_title: 'Material ajeno borrado',
      p_file_url: assetFile,
    });
    expect(fromDeleted.status).toBe(403);

    // The same show may re-hang its own rider file.
    const again = await pgRpc<Version>('publish_project_rider_version', jwt, {
      p_project_id: foreignProjectId,
      p_title: `Rider ajeno v2 ${RUN}`,
      p_file_url: riderFile,
    });
    expect(again.status, again.error).toBe(200);
    foreignVersionIds.push(one(again.data)!.id);
  });
});
