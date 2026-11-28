/**
 * «Llego tarde» from the app (H3, ADR-267; the sheet's own is 121 B, ADR-183).
 *
 * GET  /api/performances/:id/late — `late_state`: whether the caller may warn
 *      today (who goes, or who produces, on the performance's day), who will
 *      see it (production; the rest of who goes when production warns), whom
 *      to call or write, and the caller's last notice of today with its «visto».
 * POST /api/performances/:id/late — `report_late`: minutes (10, 20, 30, 45 or
 *      null for «No sé») and an optional line. It never moves a time.
 *
 * Auth: Bearer JWT required.
 */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { json, jsonNoStore } from '$lib/server/http';
import { isUuid } from '$lib/server/performance-bundle';
import { LATE_MINUTES, LATE_NOTE_MAX, type AppLate, type PublicLateNotice } from '$lib/roadsheet-late';

const BodySchema = v.object({
  minutes: v.nullable(v.picklist(LATE_MINUTES)),
  note: v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(LATE_NOTE_MAX)))),
});

export const GET: RequestHandler = async ({ request, params, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;
  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);
  if (!isUuid(params.key)) return json({ error: 'invalid_id' }, 400);
  try {
    const { data } = await pgPostRpc<AppLate | null>(env, 'late_state', jwt, { p_performance_id: params.key });
    if (!data[0]) return json({ error: 'not_found' }, 404);
    return jsonNoStore({ late: data[0] });
  } catch (err) {
    return pgErrorResponse(err, { route: 'GET /api/performances/[key]/late', requestId: locals.requestId }, { passUpstream: [401, 403] });
  }
};

export const POST: RequestHandler = async ({ request, params, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;
  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);
  if (!isUuid(params.key)) return json({ error: 'invalid_id' }, 400);
  const parsed = v.safeParse(BodySchema, await request.json().catch(() => null));
  if (!parsed.success) return json({ error: 'invalid_body' }, 400);
  try {
    const { data } = await pgPostRpc<PublicLateNotice>(env, 'report_late', jwt, {
      p_performance_id: params.key,
      p_minutes: parsed.output.minutes,
      p_note: parsed.output.note || null,
    });
    if (!data[0]) return json({ error: 'not_found' }, 404);
    return json({ notice: data[0] }, 201);
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'POST /api/performances/[key]/late', requestId: locals.requestId },
      {
        passUpstream: [401],
        codes: {
          '42501': { status: 403, error: 'forbidden' },
          '22023': { status: 400, error: 'not_today_or_invalid' },
          '53400': { status: 429, error: 'rate_limited' },
        },
      },
    );
  }
};
