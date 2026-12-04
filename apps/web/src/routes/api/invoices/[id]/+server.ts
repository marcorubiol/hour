/**
 * PATCH  /api/invoices/:id — lifecycle + metadata edits (ADR-050):
 *        status (issued; draft/cancelled only before issue, or on a
 *        proforma), due_on, expected_on, payment_condition,
 *        payer_organization_id (draft only), notes, and the taxes of a draft
 *        (`tax_lines`, ADR-271: the «Emitir» sheet switches an intra-EU
 *        invoice to the reverse charge). An issued factura is final: only
 *        expected_on moves, and it is corrected with a rectificativa
 *        (POST /api/invoices/:id/rectificativa).
 *
 *        Two RPCs, no direct UPDATE (hardening audit 2026-07-24): the money
 *        tables no longer grant writes to `authenticated`, because a direct
 *        PATCH could set status:'issued' with a hand-written `number`, forging
 *        a fiscal correlative that never went through the atomic series and
 *        leaving the issuer/payer snapshots empty.
 *          · status:'issued' → `issue_invoice` (assigns the correlative through
 *            next_invoice_number and freezes the fiscal snapshots)
 *          · everything else → `update_invoice` (whitelisted metadata patch)
 * DELETE /api/invoices/:id — discard a DRAFT via the `delete_invoice`
 *        RPC (client-direct soft-deletes are impossible, ADR-048).
 */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { json } from '$lib/server/http';

const IdSchema = v.pipe(v.string(), v.uuid());

/** What the invoice functions say when they refuse (20261128170000, …171000). */
const INVOICE_HINTS = ['invoice_final', 'issuer_incomplete', 'payer_incomplete', 'issuer_changed', 'draft_exists', 'no_difference', 'no_change'] as const;

const PatchSchema = v.object({
  status: v.optional(v.picklist(['draft', 'issued', 'cancelled'])),
  due_on: v.optional(v.nullable(v.pipe(v.string(), v.isoDate()))),
  expected_on: v.optional(v.nullable(v.pipe(v.string(), v.isoDate()))),
  payment_condition: v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(2000)))),
  payer_organization_id: v.optional(v.nullable(v.pipe(v.string(), v.uuid()))),
  notes: v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(2000)))),
  tax_lines: v.optional(
    v.array(
      v.object({
        label: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(60)),
        kind: v.picklist(['add', 'withhold', 'exempt']),
        rate_pct: v.pipe(v.number(), v.minValue(0), v.maxValue(100)),
        exempt_reason: v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(200)))),
      }),
    ),
  ),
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
  const { status, tax_lines, ...metadata } = parsed.output;
  if (status === undefined && tax_lines === undefined && Object.keys(metadata).length === 0) {
    return json({ error: 'empty_patch' }, 400);
  }

  try {
    // Metadata first, so a combined patch doesn't issue an invoice and then
    // fail half-applied on a bad field.
    let invoice: Record<string, unknown> | undefined;
    if (Object.keys(metadata).length > 0) {
      const { data } = await pgPostRpc<Record<string, unknown>>(env, 'update_invoice', jwt, {
        p_invoice_id: idParsed.output,
        p_patch: metadata,
      });
      invoice = data[0];
    }
    if (tax_lines !== undefined) {
      const { data } = await pgPostRpc<Record<string, unknown>>(env, 'set_invoice_tax_lines', jwt, {
        p_invoice_id: idParsed.output,
        p_tax_lines: tax_lines,
      });
      invoice = data[0];
    }

    if (status === 'issued') {
      const { data } = await pgPostRpc<Record<string, unknown>>(env, 'issue_invoice', jwt, {
        p_invoice_id: idParsed.output,
      });
      invoice = data[0];
    } else if (status !== undefined) {
      const { data } = await pgPostRpc<Record<string, unknown>>(env, 'update_invoice', jwt, {
        p_invoice_id: idParsed.output,
        p_patch: { status },
      });
      invoice = data[0];
    }

    if (!invoice) return json({ error: 'not_found' }, 404);
    return json({ invoice });
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'PATCH /api/invoices/[id]', requestId: locals.requestId },
      {
        codes: {
          '22023': { status: 400, error: 'invalid_input' },
          '23514': { status: 400, error: 'constraint_violation' },
          '42501': { status: 403, error: 'forbidden_or_not_found' },
        },
        passUpstream: [401, 403],
        hints: INVOICE_HINTS,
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
    await pgPostRpc(env, 'delete_invoice', jwt, { p_invoice_id: idParsed.output });
    return new Response(null, { status: 204 });
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'DELETE /api/invoices/[id]', requestId: locals.requestId },
      {
        codes: {
          '22023': { status: 409, error: 'not_draft' },
          '42501': { status: 403, error: 'forbidden_or_not_found' },
        },
      },
    );
  }
};
