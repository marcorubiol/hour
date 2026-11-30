/**
 * The tickets of a leg (G4, ADR-291).
 *
 * GET → { role }: what the session is for this leg's tickets, 'production'
 * (edits the trip: picks whose a ticket is), 'traveller' (goes: hangs their
 * own) or null. The screen asks when it picks a file and does not know.
 *
 * POST { url, person_id? } → { ticket }: hangs a ticket already uploaded
 * (`POST /api/files/ws/<espacio>/ticket?stage=`) through `add_travel_ticket`:
 * whoever edits the trip, for anyone or for the whole group (`person_id`
 * null); whoever goes on it, their own. The file must be one the session
 * uploaded (R2's `uploaded_by`): hanging someone else's address on a leg of
 * yours would be a way to read it (R1 of the review). And a ticket of the
 * leg's space (the table's CHECK).
 */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { privateFileFromUrl } from '$lib/server/files';
import { json } from '$lib/server/http';
import { jwtSubject } from '$lib/server/auth';
import type { TravelTicket } from '$lib/travel-stage';

const Id = v.pipe(v.string(), v.uuid());
const BodySchema = v.object({
  url: v.pipe(v.string(), v.regex(/^\/api\/files\/ws\/[0-9a-f-]{36}\/ticket\/[0-9a-f]{32}\.(jpg|png|pdf)$/)),
  person_id: v.optional(v.nullable(Id)),
});

export const GET: RequestHandler = async ({ request, params, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);
  if (!v.is(Id, params.stageId)) return json({ error: 'invalid_id' }, 400);
  try {
    const { data } = await pgPostRpc<string | null>(platform.env as unknown as SupabaseEnv, 'travel_ticket_role', jwt, {
      p_stage_id: params.stageId,
    });
    const role = data[0] ?? null;
    return json({ role: role === 'production' || role === 'traveller' ? role : null });
  } catch (err) {
    return pgErrorResponse(err, { route: 'GET /api/travel-stages/[stageId]/tickets', requestId: locals.requestId });
  }
};

export const POST: RequestHandler = async ({ request, params, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const jwt = extractAccessToken(request);
  const sub = jwt ? jwtSubject(jwt) : null;
  if (!jwt || !sub) return json({ error: 'missing_authorization' }, 401);
  if (!v.is(Id, params.stageId)) return json({ error: 'invalid_id' }, 400);
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return json({ error: 'invalid_body' }, 400);
  }
  const body = v.safeParse(BodySchema, raw);
  if (!body.success) return json({ error: 'invalid_body' }, 400);
  // Only a file this session put in R2.
  const file = privateFileFromUrl(body.output.url);
  const object = file && platform.env.MEDIA ? await platform.env.MEDIA.head(file.key) : null;
  if (!object || object.customMetadata?.uploaded_by !== sub) return json({ error: 'not_found' }, 404);
  try {
    const { data } = await pgPostRpc<TravelTicket & Record<string, unknown>>(platform.env as unknown as SupabaseEnv, 'add_travel_ticket', jwt, {
      p_stage_id: params.stageId,
      p_file_url: body.output.url,
      p_person_id: body.output.person_id ?? null,
    });
    const row = data[0];
    if (!row) return json({ error: 'not_found' }, 404);
    const ticket: TravelTicket = { id: row.id, person_id: row.person_id, file_url: row.file_url, created_by: row.created_by };
    return json({ ticket }, 201);
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'POST /api/travel-stages/[stageId]/tickets', requestId: locals.requestId },
      {
        codes: {
          '42501': { status: 404, error: 'not_found' },
          '23514': { status: 400, error: 'constraint_violation' },
        },
      },
    );
  }
};
