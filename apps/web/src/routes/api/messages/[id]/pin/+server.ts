/**
 * POST /api/messages/:id/pin: { pinned: boolean } — pin or unpin an important
 * message in an internal thread (`pin_message`, Task 196).
 */
import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import type { ThreadMessage } from '$lib/threads';
import { json } from '$lib/server/http';

const IdSchema = v.pipe(v.string(), v.uuid());
const BodySchema = v.object({ pinned: v.boolean() });

const CODES = {
  '42501': { status: 403, error: 'forbidden_or_not_found' },
};

export const POST: RequestHandler = async ({ request, params, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;

  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);

  const idParsed = v.safeParse(IdSchema, params.id);
  if (!idParsed.success) return json({ error: 'invalid_id' }, 400);

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return json({ error: 'invalid_body' }, 400);
  }
  const parsed = v.safeParse(BodySchema, raw);
  if (!parsed.success) return json({ error: 'invalid_body' }, 400);

  try {
    const { data } = await pgPostRpc<ThreadMessage>(env, 'pin_message', jwt, {
      p_message_id: idParsed.output,
      p_pinned: parsed.output.pinned,
    });
    return json({ message: data[0] ?? null });
  } catch (err) {
    return pgErrorResponse(err, { route: 'POST /api/messages/[id]/pin', requestId: locals.requestId }, { codes: CODES });
  }
};
