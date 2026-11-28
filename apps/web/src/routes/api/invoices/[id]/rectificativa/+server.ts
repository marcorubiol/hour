/**
 * POST /api/invoices/:id/rectificativa { intent, subtotal?, reason } → the
 * draft rectificativa of an issued invoice (ADR-271), through
 * `create_rectificativa`. The intent («amount», «cancel», «client», «other»)
 * decides the mode, the Verifactu code and the Facturae subject
 * (`$lib/rectify`); the draft is then issued like any invoice, after the same
 * «Emitir» sheet.
 */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { pgGet, pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { json } from '$lib/server/http';
import { RECTIFY_INTENTS, rectifyBase, type RectifyIntent } from '$lib/rectify';

const BodySchema = v.object({
  intent: v.picklist(Object.keys(RECTIFY_INTENTS) as RectifyIntent[]),
  subtotal: v.optional(v.nullable(v.pipe(v.number(), v.minValue(0), v.maxValue(10_000_000)))),
  reason: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(500)),
});

export const POST: RequestHandler = async ({ request, params, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;
  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);
  const id = v.safeParse(v.pipe(v.string(), v.uuid()), params.id);
  if (!id.success) return json({ error: 'invalid_id' }, 400);

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return json({ error: 'invalid_body' }, 400);
  }
  const parsed = v.safeParse(BodySchema, raw);
  if (!parsed.success) return json({ error: 'invalid_body' }, 400);
  const { intent, subtotal, reason } = parsed.output;
  const plan = RECTIFY_INTENTS[intent];

  try {
    const { data: rows } = await pgGet<{ subtotal: number }>(env, 'invoice', jwt, {
      search: { id: `eq.${id.output}`, deleted_at: 'is.null', select: 'subtotal' },
    });
    if (!rows[0]) return json({ error: 'not_found' }, 404);
    const base = rectifyBase(intent, { subtotal: Number(rows[0].subtotal) }, subtotal ?? null);
    if (base === null) return json({ error: 'invalid_amount' }, 400);

    const { data } = await pgPostRpc<Record<string, unknown>>(env, 'create_rectificativa', jwt, {
      p_invoice_id: id.output,
      p_mode: plan.mode,
      p_code: plan.code,
      p_subject: plan.subject,
      p_reason: reason,
      p_subtotal: base,
    });
    if (!data[0]) return json({ error: 'create_failed' }, 502);
    return json({ invoice: data[0] }, 201);
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'POST /api/invoices/[id]/rectificativa', requestId: locals.requestId },
      {
        codes: {
          '22023': { status: 400, error: 'invalid_input' },
          '42501': { status: 403, error: 'forbidden_or_not_found' },
        },
        hints: ['draft_exists', 'no_difference', 'invoice_final'],
      },
    );
  }
};
