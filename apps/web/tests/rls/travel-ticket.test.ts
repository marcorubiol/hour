/**
 * RLS (repaso 28-11, ADR-291): a leg's tickets (`travel_ticket`, G4),
 * `20261128190000_travel_ticket`.
 *
 * Fixes, without touching data (the trip, its legs and who goes are covered
 * end to end by `supabase/tests/travel_ticket.sql`, local, with ROLLBACK):
 *   - the table is read-only: a direct INSERT is refused, for a member too;
 *   - anon reads no ticket, may not ask nor add;
 *   - a leg that is not there: `can_add_travel_ticket` says false and
 *     `travel_ticket_role` null,
 *     `add_travel_ticket` and `remove_travel_ticket` answer 42501 (403);
 *   - a login of another space reads none of ours.
 */

import { beforeAll, describe, expect, test } from 'vitest';
import { envReady, externalEnvReady, login, pgGet, pgPost, pgRpc, requireEnv, requireExternalEnv } from './_helpers';

describe.skipIf(!envReady())('RLS: the tickets of a leg (ADR-291)', () => {
  let jwt: string;
  let workspaceId: string;
  const url = () => `/api/files/ws/${workspaceId}/ticket/${'a'.repeat(32)}.pdf`;

  beforeAll(async () => {
    const env = requireEnv();
    jwt = await login(env.email, env.password);
    const w = await pgGet<{ id: string }>('workspace', jwt, new URLSearchParams({ select: 'id', slug: 'eq.playwright', limit: '1' }));
    if (w.rows.length === 0) throw new Error('playwright space missing');
    workspaceId = w.rows[0]!.id;
  });

  test('the table is written only through its functions', async () => {
    const r = await pgPost('travel_ticket', jwt, {
      workspace_id: workspaceId,
      project_id: crypto.randomUUID(),
      date_id: crypto.randomUUID(),
      stage_id: crypto.randomUUID(),
      file_url: url(),
    });
    expect(r.status).toBeGreaterThanOrEqual(400);
  });

  test('anon reads none, asks nothing, adds nothing', async () => {
    expect((await pgGet('travel_ticket', null, new URLSearchParams({ select: 'id', limit: '1' }))).rows.length).toBe(0);
    expect((await pgRpc('can_add_travel_ticket', null, { p_stage_id: crypto.randomUUID(), p_workspace_id: workspaceId })).status).toBeGreaterThanOrEqual(400);
    expect((await pgRpc('travel_ticket_role', null, { p_stage_id: crypto.randomUUID() })).status).toBeGreaterThanOrEqual(400);
    expect((await pgRpc('add_travel_ticket', null, { p_stage_id: crypto.randomUUID(), p_file_url: url() })).status).toBeGreaterThanOrEqual(400);
  });

  test('a leg that is not there: false, and 403 to add or remove', async () => {
    const can = await pgRpc<boolean>('can_add_travel_ticket', jwt, { p_stage_id: crypto.randomUUID(), p_workspace_id: workspaceId });
    expect(can.status).toBe(200);
    expect(can.data).toBe(false);
    const role = await pgRpc<string | null>('travel_ticket_role', jwt, { p_stage_id: crypto.randomUUID() });
    expect(role.status).toBe(200);
    expect(role.data).toBeNull();
    expect((await pgRpc('add_travel_ticket', jwt, { p_stage_id: crypto.randomUUID(), p_file_url: url() })).status).toBe(403);
    expect((await pgRpc('remove_travel_ticket', jwt, { p_ticket_id: crypto.randomUUID() })).status).toBe(403);
  });

  test.skipIf(!externalEnvReady())('a login of another space reads none of ours', async () => {
    const ext = requireExternalEnv();
    const other = await login(ext.email, ext.password);
    const r = await pgGet('travel_ticket', other, new URLSearchParams({ select: 'id', workspace_id: `eq.${workspaceId}`, limit: '1' }));
    expect(r.rows.length).toBe(0);
  });
});
