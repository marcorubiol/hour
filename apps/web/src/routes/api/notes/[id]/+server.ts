/**
 * DELETE /api/notes/:id — soft-delete a post-it via the `delete_note` RPC
 * (author-only, enforced in the RPC). Direct PATCH soft-deletes are
 * impossible by construction: the updated row must stay SELECT-visible to
 * the updater, and `deleted_at IS NOT NULL` fails the SELECT policy
 * (re-confirmed 2026-07-31 while building `note` — see the migration
 * header). No PATCH here: nothing edits a note in place — the post-it's
 * grammar is delete and rewrite, same as its anchor.
 */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { json } from '$lib/server/http';

const IdSchema = v.pipe(v.string(), v.uuid());

const PatchSchema = v.object({
  on_day: v.pipe(v.string(), v.isoDate()),
});

export const PATCH: RequestHandler = async ({ request, params, platform, locals }) => {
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
  const parsed = v.safeParse(PatchSchema, raw);
  if (!parsed.success) return json({ error: 'invalid_body' }, 400);

  try {
    const { data } = await pgPostRpc(env, 'place_note', jwt, {
      p_note_id: idParsed.output,
      p_on_day: parsed.output.on_day,
    });
    if (data.length === 0) return json({ error: 'forbidden_or_not_found' }, 403);
    return json({ note: data[0] });
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'PATCH /api/notes/[id]', requestId: locals.requestId },
      {
        codes: {
          '22023': { status: 400, error: 'invalid_input' },
          '42501': { status: 403, error: 'forbidden_or_not_found' },
        },
      },
    );
  }
};

export const DELETE: RequestHandler = async ({ request, params, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;

  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);

  const idParsed = v.safeParse(IdSchema, params.id);
  if (!idParsed.success) return json({ error: 'invalid_id' }, 400);

  try {
    await pgPostRpc(env, 'delete_note', jwt, { p_note_id: idParsed.output });
    return new Response(null, { status: 204 });
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'DELETE /api/notes/[id]', requestId: locals.requestId },
      {
        // RPC raises 42501 for both "not found" and "not yours" — by design.
        codes: {
          '42501': { status: 403, error: 'forbidden_or_not_found' },
        },
      },
    );
  }
};
