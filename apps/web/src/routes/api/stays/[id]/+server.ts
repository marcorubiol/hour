/**
 * PATCH /api/stays/:id — change a hotel (H2, ADR-267): its name, address,
 * days, hours, phone, notes. DELETE removes it (a stay is not history: no
 * soft delete). Both RLS-gated on `edit:performance` of its project.
 *
 * Auth: Bearer JWT required.
 */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { pgDelete, pgPatch, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { json } from '$lib/server/http';
import { STAY_SELECT, StayPatchSchema, type Stay } from '$lib/stay';

const Id = v.pipe(v.string(), v.uuid());

export const PATCH: RequestHandler = async ({ request, params, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;
  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);
  if (!v.is(Id, params.id)) return json({ error: 'invalid_id' }, 400);

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return json({ error: 'invalid_json' }, 400);
  }
  const parsed = v.safeParse(StayPatchSchema, raw);
  if (!parsed.success) return json({ error: 'invalid_body' }, 400);

  try {
    const { data } = await pgPatch<Stay>(env, 'stay', jwt, parsed.output, {
      search: new URLSearchParams({ id: `eq.${params.id}`, select: STAY_SELECT }),
    });
    if (!data[0]) return json({ error: 'not_found' }, 404);
    return json({ stay: data[0] });
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'PATCH /api/stays/[id]', requestId: locals.requestId },
      { passUpstream: [401, 403], codes: { '23514': { status: 400, error: 'stay_invalid', hint: 'check_out must be after check_in' } } },
    );
  }
};

export const DELETE: RequestHandler = async ({ request, params, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;
  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);
  if (!v.is(Id, params.id)) return json({ error: 'invalid_id' }, 400);

  try {
    const { data } = await pgDelete<{ id: string }>(env, 'stay', jwt, { search: new URLSearchParams({ id: `eq.${params.id}`, select: 'id' }) });
    if (!data[0]) return json({ error: 'not_found' }, 404);
    return json({ ok: true });
  } catch (err) {
    return pgErrorResponse(err, { route: 'DELETE /api/stays/[id]', requestId: locals.requestId }, { passUpstream: [401, 403] });
  }
};
