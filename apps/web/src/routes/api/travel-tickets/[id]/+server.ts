/**
 * DELETE /api/travel-tickets/:id → 204
 *
 * Takes a ticket off its leg (G4, ADR-291) through `remove_travel_ticket`:
 * whoever edits the trip, whoever put it there, or its owner. The file goes
 * from R2 too, unless another ticket still points at it (the same PDF for
 * two people).
 */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { deletePrivateFile } from '$lib/server/files';
import { json } from '$lib/server/http';

const Id = v.pipe(v.string(), v.uuid());

export const DELETE: RequestHandler = async ({ request, params, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);
  if (!v.is(Id, params.id)) return json({ error: 'invalid_id' }, 400);
  try {
    const { data } = await pgPostRpc<{ file_url: string; still_used: boolean }>(
      platform.env as unknown as SupabaseEnv,
      'remove_travel_ticket',
      jwt,
      { p_ticket_id: params.id },
    );
    const gone = data[0];
    if (gone && !gone.still_used) await deletePrivateFile(platform.env.MEDIA, gone.file_url);
    return new Response(null, { status: 204 });
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'DELETE /api/travel-tickets/[id]', requestId: locals.requestId },
      { codes: { '42501': { status: 404, error: 'not_found' } } },
    );
  }
};
