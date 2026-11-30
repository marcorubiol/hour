/**
 * POST /api/performances/:key/materials — register a technical sheet, rider,
 * stage plot or document directly on a performance (outbound sent to the
 * theatre, or inbound received from it). Uses `create_asset_version` with
 * `p_performance_id`.
 */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { PerformanceMaterialCreateSchema, type MaterialItem } from '$lib/material';
import { pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { resolvePerformanceId } from '$lib/server/performance-bundle';
import { pgErrorResponse } from '$lib/server/errors';
import { json } from '$lib/server/http';

export const POST: RequestHandler = async ({ request, params, url, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;

  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);

  const perfId = await resolvePerformanceId(env, jwt, params.key, url.searchParams.get('ws'));
  if (!perfId) return json({ error: 'not_found' }, 404);

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return json({ error: 'invalid_body' }, 400);
  }
  const parsed = v.safeParse(PerformanceMaterialCreateSchema, raw);
  if (!parsed.success) {
    return json(
      {
        error: 'invalid_body',
        issues: parsed.issues.map((i) => ({
          path: i.path?.map((p) => p.key).join('.'),
          message: i.message,
        })),
      },
      400,
    );
  }
  const input = parsed.output;

  try {
    const { data } = await pgPostRpc<MaterialItem>(env, 'create_asset_version', jwt, {
      p_performance_id: perfId,
      p_kind: input.kind,
      p_direction: input.direction,
      p_url: input.url,
      p_notes: input.notes ?? null,
    });
    if (data.length === 0 || !data[0]) return json({ error: 'create_failed' }, 502);
    return json({ material: data[0] }, 201);
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'POST /api/performances/[key]/materials', requestId: locals.requestId },
      {
        codes: {
          '22023': { status: 400, error: 'invalid_input' },
          '42501': { status: 404, error: 'not_found' },
        },
      },
    );
  }
};
