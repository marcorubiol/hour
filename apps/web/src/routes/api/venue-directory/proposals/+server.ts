/**
 * Directorio global de salas (fase 2): proposals for corrections & new venues.
 *
 * GET  /api/venue-directory/proposals?directory_id=&status=pending
 * POST /api/venue-directory/proposals — submits a correction or addition with
 *      its mandatory `source_note` via `propose_directory_change`.
 */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { pgGet, pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { json } from '$lib/server/http';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CreateProposalSchema = v.object({
  workspace_id: v.pipe(v.string(), v.uuid()),
  kind: v.picklist(['correction', 'addition']),
  directory_id: v.optional(v.nullable(v.pipe(v.string(), v.uuid()))),
  source_note: v.pipe(v.string(), v.trim(), v.minLength(2), v.maxLength(500)),
  payload: v.record(v.string(), v.unknown()),
});

export interface DirectoryProposalRow {
  id: string;
  kind: 'correction' | 'addition';
  directory_id: string | null;
  proposer_workspace_id: string;
  payload: Record<string, unknown>;
  source_note: string;
  status: 'pending' | 'applied' | 'rejected' | 'withdrawn';
  applied_directory_id: string | null;
  applied_at: string | null;
  created_at: string;
  updated_at: string;
  votes?: Array<{ workspace_id: string; vote: 'confirm' | 'reject'; note: string | null }>;
  entry?: { id: string; name: string; city: string | null; country: string } | null;
}

export const GET: RequestHandler = async ({ request, url, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;

  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);

  const search = new URLSearchParams();
  search.set(
    'select',
    [
      'id,kind,directory_id,proposer_workspace_id,payload,source_note,status,applied_directory_id,applied_at,created_at,updated_at',
      'votes:venue_directory_proposal_vote(workspace_id,vote,note)',
      'entry:venue_directory!venue_directory_proposal_directory_id_fkey(id,name,city,country)',
    ].join(','),
  );
  const status = url.searchParams.get('status') ?? 'pending';
  if (status === 'pending' || status === 'applied' || status === 'rejected' || status === 'withdrawn') {
    search.set('status', `eq.${status}`);
  }
  const dirId = url.searchParams.get('directory_id');
  if (dirId && UUID.test(dirId)) {
    search.set('directory_id', `eq.${dirId}`);
  }
  search.set('order', 'created_at.desc');
  search.set('limit', '30');

  try {
    const { data } = await pgGet<DirectoryProposalRow>(env, 'venue_directory_proposal', jwt, { search });
    return json({ items: data });
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'GET /api/venue-directory/proposals', requestId: locals.requestId },
      { passUpstream: [401, 403] },
    );
  }
};

export const POST: RequestHandler = async ({ request, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;

  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);

  const parsed = v.safeParse(CreateProposalSchema, await request.json().catch(() => null));
  if (!parsed.success) return json({ error: 'invalid_body' }, 400);
  const input = parsed.output;

  try {
    const { data } = await pgPostRpc<DirectoryProposalRow>(env, 'propose_directory_change', jwt, {
      p_workspace_id: input.workspace_id,
      p_kind: input.kind,
      p_payload: input.payload,
      p_source_note: input.source_note,
      p_directory_id: input.directory_id ?? null,
    });
    return json({ proposal: data[0] ?? null }, 201);
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'POST /api/venue-directory/proposals', requestId: locals.requestId },
      {
        codes: {
          '22023': { status: 400, error: 'invalid_input' },
          '42501': { status: 403, error: 'forbidden' },
        },
      },
    );
  }
};
