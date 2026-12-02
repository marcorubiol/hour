/**
 * POST /api/venue-directory/proposals/:id/vote — confirm or reject a directory
 * proposal from another company. Auto-applies with revision history at >= 2
 * external confirmations.
 */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { json } from '$lib/server/http';

const IdSchema = v.pipe(v.string(), v.uuid());
const BodySchema = v.object({
  workspace_id: v.pipe(v.string(), v.uuid()),
  vote: v.picklist(['confirm', 'reject']),
  note: v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(300)))),
});

export const POST: RequestHandler = async ({ request, params, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;

  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);

  const idParsed = v.safeParse(IdSchema, params.id);
  if (!idParsed.success) return json({ error: 'invalid_id' }, 400);

  const parsed = v.safeParse(BodySchema, await request.json().catch(() => null));
  if (!parsed.success) return json({ error: 'invalid_body' }, 400);

  try {
    const { data } = await pgPostRpc<{
      proposal_id: string;
      status: string;
      confirms: number;
      rejects: number;
      applied_directory_id: string | null;
    }>(env, 'vote_directory_proposal', jwt, {
      p_proposal_id: idParsed.output,
      p_workspace_id: parsed.output.workspace_id,
      p_vote: parsed.output.vote,
      p_note: parsed.output.note ?? null,
    });
    return json({ result: data[0] ?? null });
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'POST /api/venue-directory/proposals/[id]/vote', requestId: locals.requestId },
      {
        codes: {
          '22023': { status: 400, error: 'invalid_input' },
          '42501': { status: 403, error: 'forbidden' },
          P0002: { status: 404, error: 'not_found' },
        },
      },
    );
  }
};
