/**
 * /api/company-places/:id — one company place (G2, ADR-276).
 *
 * PATCH `{ kind?, note?, name?, address?, said_by? }` → `{ place }`: the
 * «¿Os gustó?» answer (visited → favorite / avoid), a note added later.
 * DELETE → 204: a real delete (the audit log keeps the row).
 * RLS decides: a member of the space; anything else is 404.
 */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { pgDelete, pgPatch, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { json, UUID_RE } from '$lib/server/http';
import { COMPANY_PLACE_SELECT, CompanyPlacePatchSchema, type CompanyPlace } from '$lib/company-place';

export const PATCH: RequestHandler = async ({ request, params, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;
  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);
  if (!UUID_RE.test(params.id)) return json({ error: 'invalid_id' }, 400);

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return json({ error: 'invalid_json' }, 400);
  }
  const parsed = v.safeParse(CompanyPlacePatchSchema, raw);
  if (!parsed.success) return json({ error: 'invalid_body' }, 400);

  try {
    const search = new URLSearchParams({ select: COMPANY_PLACE_SELECT, id: `eq.${params.id}` });
    const { data } = await pgPatch<CompanyPlace>(env, 'company_place', jwt, parsed.output, { search });
    if (!data[0]) return json({ error: 'not_found' }, 404);
    return json({ place: data[0] });
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'PATCH /api/company-places/[id]', requestId: locals.requestId },
      { passUpstream: [401, 403], codes: { '23505': { status: 409, error: 'duplicate' }, '23514': { status: 400, error: 'invalid_body' } } },
    );
  }
};

export const DELETE: RequestHandler = async ({ request, params, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;
  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);
  if (!UUID_RE.test(params.id)) return json({ error: 'invalid_id' }, 400);

  try {
    const { data } = await pgDelete(env, 'company_place', jwt, { search: new URLSearchParams({ id: `eq.${params.id}` }) });
    if (data.length === 0) return json({ error: 'not_found' }, 404);
    return new Response(null, { status: 204 });
  } catch (err) {
    return pgErrorResponse(err, { route: 'DELETE /api/company-places/[id]', requestId: locals.requestId }, { passUpstream: [401, 403] });
  }
};
