/**
 * RLS regression: pinning important messages in internal threads
 * (`20261201200000_message_pin.sql`, Task 196).
 *
 * - A participant who can read the thread pins and unpins a live message.
 * - An external user (different workspace) gets 42501 on `pin_message`.
 * - Pinning a soft-deleted or nonexistent message gets 42501.
 */
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import {
  envReady,
  externalEnvReady,
  login,
  pgGet,
  pgRpc,
  requireEnv,
  requireExternalEnv,
} from './_helpers';

const RUN = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const NOWHERE = '00000000-0000-4000-8000-000000000000';

interface MessageRow {
  id: string;
  thread_id: string;
  body: string;
  pinned_at: string | null;
  pinned_by: string | null;
}

const one = <T>(data: T | T[] | null): T | undefined => (Array.isArray(data) ? data[0] : (data ?? undefined));

describe.skipIf(!envReady() || !externalEnvReady())('RLS — message pin (Task 196)', () => {
  let jwt = '';
  let extJwt = '';
  let boloId = '';
  let msgId = '';

  beforeAll(async () => {
    const env = requireEnv();
    const ext = requireExternalEnv();
    jwt = await login(env.email, env.password);
    extJwt = await login(ext.email, ext.password);

    const projects = await pgGet<{ id: string }>(
      'project',
      jwt,
      new URLSearchParams({
        select: 'id',
        slug: 'eq.zzz-e2e-collab',
        limit: '1',
      }),
    );
    const projectId = projects.rows[0]!.id;
    const created = await pgRpc<{ id: string }>('create_bolo', jwt, {
      p_project_id: projectId,
      p_venue_name: `RLS Pin ${RUN}`,
      p_fee_amount: 1000,
      p_status: 'proposed',
    });
    expect(created.status, created.error).toBe(200);
    boloId = one(created.data)!.id;

    const posted = await pgRpc<MessageRow>('post_message', jwt, {
      p_anchor_kind: 'bolo',
      p_anchor_id: boloId,
      p_facet_id: null,
      p_body: `Entrar por C/ Bailén (${RUN})`,
      p_performance_id: null,
    });
    expect(posted.status, posted.error).toBe(200);
    msgId = one(posted.data)!.id;
  }, 60_000);

  afterAll(async () => {
    if (msgId && jwt) await pgRpc('delete_message', jwt, { p_message_id: msgId }).catch(() => {});
    if (boloId && jwt) await pgRpc('delete_bolo', jwt, { p_id: boloId }).catch(() => {});
  });

  test('member pins and unpins a message in a thread they can read', async () => {
    const pinned = await pgRpc<MessageRow>('pin_message', jwt, { p_message_id: msgId, p_pinned: true });
    expect(pinned.status, pinned.error).toBe(200);
    const pRow = one(pinned.data);
    expect(pRow?.pinned_at).toBeTruthy();
    expect(pRow?.pinned_by).toBeTruthy();

    const unpinned = await pgRpc<MessageRow>('pin_message', jwt, { p_message_id: msgId, p_pinned: false });
    expect(unpinned.status, unpinned.error).toBe(200);
    const uRow = one(unpinned.data);
    expect(uRow?.pinned_at).toBeNull();
    expect(uRow?.pinned_by).toBeNull();
  });

  test('outsider cannot pin a message in another workspace (42501)', async () => {
    const res = await pgRpc<MessageRow>('pin_message', extJwt, { p_message_id: msgId, p_pinned: true });
    expect(res.status).toBe(403);
  });

  test('nonexistent message returns 42501', async () => {
    const res = await pgRpc<MessageRow>('pin_message', jwt, { p_message_id: NOWHERE, p_pinned: true });
    expect(res.status).toBe(403);
  });

  test('soft-deleted message returns 42501', async () => {
    const posted = await pgRpc<MessageRow>('post_message', jwt, {
      p_anchor_kind: 'bolo',
      p_anchor_id: boloId,
      p_facet_id: null,
      p_body: `Borrado antes de fijar (${RUN})`,
      p_performance_id: null,
    });
    expect(posted.status, posted.error).toBe(200);
    const deadId = one(posted.data)!.id;
    const del = await pgRpc('delete_message', jwt, { p_message_id: deadId });
    expect(del.status).toBe(204);

    const res = await pgRpc<MessageRow>('pin_message', jwt, { p_message_id: deadId, p_pinned: true });
    expect(res.status).toBe(403);
  });
});
