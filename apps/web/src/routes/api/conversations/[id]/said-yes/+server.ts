/**
 * POST /api/conversations/:id/said-yes (C4, ADR-262): «Dijo que sí». El bolo
 * de la conversación y una función por fecha en una transacción
 * (`public.said_yes`): o todo, o nada; reintentar tras un fallo no duplica.
 * Con las puertas de `create_bolo` (`edit:money`) y `create_performance`.
 *
 * Body: `{ venue_name, city?, status, days?, fee_amount? }` → `{ bolo_id, performances }`.
 */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { json, UUID_RE } from '$lib/server/http';
import { SaidYesSchema } from '$lib/said-yes';

export const POST: RequestHandler = async ({ request, params, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;
  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);
  if (!UUID_RE.test(params.id)) return json({ error: 'invalid_id' }, 400);
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return json({ error: 'invalid_body' }, 400);
  }
  const parsed = v.safeParse(SaidYesSchema, raw);
  if (!parsed.success) return json({ error: 'invalid_body' }, 400);
  const b = parsed.output;
  try {
    const { data } = await pgPostRpc<{ bolo_id: string; performances: number }>(env, 'said_yes', jwt, {
      p_conversation_id: params.id,
      p_venue_name: b.venue_name,
      p_city: b.city ?? null,
      p_status: b.status,
      p_days: b.days,
      p_fee_amount: b.fee_amount ?? null,
    });
    return json(data[0] ?? { bolo_id: null, performances: 0 }, 201);
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'POST /api/conversations/[id]/said-yes', requestId: locals.requestId },
      { codes: { '22023': { status: 400, error: 'invalid_input' }, '42501': { status: 403, error: 'forbidden' } } },
    );
  }
};
