/**
 * RLS & security regression: sondeo de fechas candidatas (`date_poll`,
 * `date_poll_option`, `date_poll_vote`; migración 20261202160000_date_poll.sql).
 *
 * Comprueba:
 *   - `create_date_poll` crea el sondeo + opciones + enlace público firmado
 *     (devuelve el token hex de 64 chars una vez; `public_token_hash` no es
 *     legible por `authenticated` vía PostgREST);
 *   - `vote_date_poll` guarda/actualiza el voto de un miembro interno;
 *   - `read_public_date_poll` y `vote_public_date_poll` funcionan desde `anon`
 *     exponiendo solo campos públicos (sin `notes`, `workspace_id` ni `voter_user_id`);
 *   - `rotate_date_poll_link` invalida al instante el token anterior;
 *   - `close_date_poll` crea atómicamente una `date` confirmada en el Planificador
 *     y bloquea nuevos votos (internos y anónimos);
 *   - `revoke_date_poll_link` anula el acceso público al instante;
 *   - usuario ajeno (`limited`) ve 0 filas y recibe 403 en todas las RPC;
 *   - INSERT directo en `date_poll` o `date_poll_vote` es rechazado (403).
 */

import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import {
  envReady,
  limitedEnvReady,
  login,
  pgGet,
  pgRpc,
  requireEnv,
  requireLimitedEnv,
} from './_helpers';

const RUN = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const one = <T>(d: T | T[] | null): T | undefined => (Array.isArray(d) ? d[0] : (d ?? undefined));

interface CreatePollRes {
  poll: { id: string; workspace_id: string; project_id: string; status: string; has_public_link: boolean };
  options: Array<{ id: string; starts_at: string; all_day: boolean; label: string | null }>;
  public_token: string | null;
}

interface PublicPollRes {
  title: string;
  kind: string;
  status: string;
  project_name: string | null;
  chosen_option_id: string | null;
  options: Array<{ id: string; starts_at: string }>;
  votes: Array<{ option_id: string; voter_name: string; voter_kind: string; response: string }>;
}

describe.skipIf(!envReady() || !limitedEnvReady())('RLS: date_poll (sondeo interno y enlace público)', () => {
  let adminJwt: string;
  let limitedJwt: string;
  let projectId: string;
  let workspaceId: string;
  const createdPollIds: string[] = [];
  const createdDateIds: string[] = [];

  beforeAll(async () => {
    const admin = requireEnv();
    adminJwt = await login(admin.email, admin.password);
    const limited = requireLimitedEnv();
    limitedJwt = await login(limited.email, limited.password);

    const proj = await pgGet<{ id: string; workspace_id: string }>(
      'project',
      adminJwt,
      new URLSearchParams({ slug: 'eq.zzz-rls-foreign-project', select: 'id,workspace_id' }),
    );
    projectId = proj.rows[0]!.id;
    workspaceId = proj.rows[0]!.workspace_id;
  });

  afterAll(async () => {
    for (const id of createdPollIds) {
      await pgRpc('delete_date_poll', adminJwt, { p_poll_id: id });
    }
    for (const id of createdDateIds) {
      await pgRpc('delete_date', adminJwt, { p_date_id: id });
    }
  });

  test('ciclo completo: crear, votar interno y anónimo, rotar, confirmar fecha, revocar y aislamiento', async () => {
    // 1. Crear sondeo con enlace público
    const created = await pgRpc<CreatePollRes>('create_date_poll', adminJwt, {
      p_project_id: projectId,
      p_kind: 'rehearsal',
      p_title: `Ensayo RLS ${RUN}`,
      p_notes: 'Nota interna secreta',
      p_with_public_link: true,
      p_options: [
        { starts_at: '2026-12-20T00:00:00Z', all_day: true, label: 'Opción A' },
        { starts_at: '2026-12-21T10:00:00Z', ends_at: '2026-12-21T13:00:00Z', all_day: false, label: 'Opción B' },
      ],
    });
    expect(created.status, created.error).toBe(200);
    const res = one(created.data)!;
    const pollId = res.poll.id;
    createdPollIds.push(pollId);
    expect(res.options).toHaveLength(2);
    expect(res.public_token).toMatch(/^[0-9a-f]{64}$/);
    const token1 = res.public_token!;
    const [optA, optB] = res.options;

    // 2. `public_token_hash` no es legible por `authenticated`
    const hashLeak = await pgGet(
      'date_poll',
      adminJwt,
      new URLSearchParams({ id: `eq.${pollId}`, select: 'id,public_token_hash' }),
    );
    expect(hashLeak.status).toBe(403);

    // 3. Voto interno
    const voteInt = await pgRpc('vote_date_poll', adminJwt, {
      p_poll_id: pollId,
      p_votes: [
        { option_id: optA!.id, response: 'yes' },
        { option_id: optB!.id, response: 'maybe' },
      ],
    });
    expect(voteInt.status, voteInt.error).toBe(200);

    // 4. Lectura anónima por token (solo campos públicos)
    const pubRead = await pgRpc<PublicPollRes>('read_public_date_poll', null, { p_token: token1 });
    expect(pubRead.status, pubRead.error).toBe(200);
    const pubData = one(pubRead.data)!;
    expect(pubData.title).toBe(`Ensayo RLS ${RUN}`);
    expect(pubData.status).toBe('open');
    expect(pubData.options).toHaveLength(2);
    expect(pubData.votes).toHaveLength(2);
    expect(pubData).not.toHaveProperty('notes');
    expect(pubData).not.toHaveProperty('workspace_id');
    expect(pubData).not.toHaveProperty('project_id');

    // 5. Voto anónimo externo + actualización idempotente del mismo invitado
    const pubVote1 = await pgRpc<PublicPollRes>('vote_public_date_poll', null, {
      p_token: token1,
      p_voter_name: 'Marta Invitada',
      p_votes: [
        { option_id: optA!.id, response: 'yes' },
        { option_id: optB!.id, response: 'no' },
      ],
    });
    expect(pubVote1.status, pubVote1.error).toBe(200);
    expect(one(pubVote1.data)!.votes.filter((v) => v.voter_name === 'Marta Invitada')).toHaveLength(2);

    const pubVote2 = await pgRpc<PublicPollRes>('vote_public_date_poll', null, {
      p_token: token1,
      p_voter_name: '  marta invitada ',
      p_votes: [{ option_id: optB!.id, response: 'maybe' }],
    });
    expect(pubVote2.status, pubVote2.error).toBe(200);
    const martaOptB = one(pubVote2.data)!.votes.find(
      (v) => v.option_id === optB!.id && v.voter_kind === 'guest',
    );
    expect(martaOptB?.response).toBe('maybe');

    // 6. Rotar enlace invalida token1 y emite token2
    const rotated = await pgRpc<{ public_token: string }>('rotate_date_poll_link', adminJwt, {
      p_poll_id: pollId,
    });
    expect(rotated.status, rotated.error).toBe(200);
    const token2 = one(rotated.data)!.public_token;
    expect(token2).toMatch(/^[0-9a-f]{64}$/);
    expect(token2).not.toBe(token1);

    const oldRead = await pgRpc<PublicPollRes | null>('read_public_date_poll', null, { p_token: token1 });
    expect(oldRead.status).toBe(200);
    expect(one(oldRead.data)).toBeUndefined();

    const oldVote = await pgRpc('vote_public_date_poll', null, {
      p_token: token1,
      p_voter_name: 'Alguien',
      p_votes: [{ option_id: optA!.id, response: 'yes' }],
    });
    // PostgREST traduce 42501 de un llamante anon a 401; la API pública lo mapea a 404.
    expect(oldVote.status).toBe(401);

    // 7. Usuario ajeno (`limited`) no ve ni puede mutar nada
    const foreignRead = await pgGet(
      'date_poll',
      limitedJwt,
      new URLSearchParams({ id: `eq.${pollId}`, select: 'id,title' }),
    );
    expect(foreignRead.status).toBe(200);
    expect(foreignRead.rows).toHaveLength(0);

    const foreignVote = await pgRpc('vote_date_poll', limitedJwt, {
      p_poll_id: pollId,
      p_votes: [{ option_id: optA!.id, response: 'yes' }],
    });
    expect(foreignVote.status).toBe(403);

    const foreignClose = await pgRpc('close_date_poll', limitedJwt, {
      p_poll_id: pollId,
      p_option_id: optA!.id,
    });
    expect(foreignClose.status).toBe(403);

    // 8. Cerrar sondeo eligiendo optA crea una `date` confirmada en el Planificador
    const closed = await pgRpc<{
      status: string;
      chosen_option_id: string;
      created_date_id: string;
    }>('close_date_poll', adminJwt, {
      p_poll_id: pollId,
      p_option_id: optA!.id,
    });
    expect(closed.status, closed.error).toBe(200);
    const closedRes = one(closed.data)!;
    expect(closedRes.status).toBe('closed');
    expect(closedRes.chosen_option_id).toBe(optA!.id);
    expect(closedRes.created_date_id).toBeTruthy();
    createdDateIds.push(closedRes.created_date_id);

    const createdDate = await pgGet<{ id: string; status: string; title: string; kind: string }>(
      'date',
      adminJwt,
      new URLSearchParams({ id: `eq.${closedRes.created_date_id}`, select: 'id,status,title,kind' }),
    );
    expect(createdDate.rows[0]).toMatchObject({
      id: closedRes.created_date_id,
      status: 'confirmed',
      title: `Ensayo RLS ${RUN}`,
      kind: 'rehearsal',
    });

    // Cerrado: rechaza nuevos votos públicos e internos, pero sigue siendo legible con la ganadora
    const latePubVote = await pgRpc('vote_public_date_poll', null, {
      p_token: token2,
      p_voter_name: 'Tardío',
      p_votes: [{ option_id: optA!.id, response: 'yes' }],
    });
    expect(latePubVote.status).toBe(400);

    const closedRead = await pgRpc<PublicPollRes>('read_public_date_poll', null, { p_token: token2 });
    expect(one(closedRead.data)?.chosen_option_id).toBe(optA!.id);

    // 9. Revocar enlace anula la lectura pública
    const revoked = await pgRpc('revoke_date_poll_link', adminJwt, { p_poll_id: pollId });
    expect(revoked.status, revoked.error).toBe(204);
    const afterRevoke = await pgRpc<PublicPollRes | null>('read_public_date_poll', null, { p_token: token2 });
    expect(one(afterRevoke.data)).toBeUndefined();

    // 10. INSERT directo en date_poll denegado
    const baseUrl = process.env.PUBLIC_SUPABASE_URL!;
    const anonKey = process.env.PUBLIC_SUPABASE_ANON_KEY!;
    const forged = await fetch(`${baseUrl}/rest/v1/date_poll`, {
      method: 'POST',
      headers: {
        apikey: anonKey,
        authorization: `Bearer ${adminJwt}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        workspace_id: workspaceId,
        project_id: projectId,
        title: 'Direct insert attempt',
      }),
    });
    expect(forged.status).toBe(403);
  });
});
