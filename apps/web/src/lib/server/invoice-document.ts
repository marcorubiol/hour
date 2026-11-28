/**
 * One invoice as a document (ADR-162, ADR-271), read under the caller's JWT:
 * what the printable page, the «Emitir» sheet and the Facturae and UBL
 * exports all draw from. RLS is the gate (`read:money` on the project, or a
 * workspace admin); a fiscal record comes back only to who may read it.
 */

import type { RequestEvent } from '@sveltejs/kit';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { pgGet, pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { json } from '$lib/server/http';
import { countryCode } from '$lib/einvoice/country';
import {
  FISCAL_PRINT_FIELDS,
  resolveParty,
  toFiscalPrint,
  type InvoiceDocType,
  type ProformaDocument,
  type ProformaLine,
  type ProformaTaxLine,
  type RectifiedRef,
} from '$lib/proforma';

const IdSchema = v.pipe(v.string(), v.uuid());

type InvoiceRow = {
  id: string;
  number: string | null;
  status: string;
  doc_type: InvoiceDocType;
  issued_on: string;
  operation_date: string | null;
  due_on: string | null;
  payment_condition: string | null;
  notes: string | null;
  currency: string;
  country: string | null;
  subtotal: number;
  total: number;
  workspace_id: string;
  payer_organization_id: string | null;
  payer_fiscal_identity_id: string | null;
  issuer_snapshot: unknown;
  payer_snapshot: unknown;
  rectifies_invoice_id: string | null;
  rectification_mode: RectifiedRef['mode'] | null;
  rectification_code: RectifiedRef['code'] | null;
  rectification_subject: string | null;
  rectification_reason: string | null;
  rectified: { id: string; number: string | null; issued_on: string } | null;
  project: { name: string } | null;
  payer: { name: string } | null;
  lines: (ProformaLine & { bolo_id: string | null })[];
  tax_lines: ProformaTaxLine[];
};

type FiscalRow = Record<string, unknown> & { id: string };

export async function loadInvoiceDocument(env: SupabaseEnv, jwt: string, id: string): Promise<ProformaDocument | null> {
  const { data: invoices } = await pgGet<InvoiceRow>(env, 'invoice', jwt, {
    search: {
      id: `eq.${id}`,
      deleted_at: 'is.null',
      select: [
        'id,number,status,doc_type,issued_on,operation_date,due_on,payment_condition,notes,currency,country,subtotal,total',
        'workspace_id,payer_organization_id,payer_fiscal_identity_id,issuer_snapshot,payer_snapshot',
        'rectifies_invoice_id,rectification_mode,rectification_code,rectification_subject,rectification_reason',
        'rectified:rectifies_invoice_id(id,number,issued_on)',
        'project:project_id(name)',
        'payer:workspace_organization!invoice_workspace_payer_organization_fkey(name)',
        'lines:invoice_line(description,quantity,unit_amount,line_total,bolo_id)',
        'tax_lines:invoice_tax_line(id,label,kind,rate_pct,base_amount,amount,exempt_reason,ordinal)',
      ].join(','),
      'lines.order': 'created_at.asc',
    },
  });
  const inv = invoices[0];
  if (!inv) return null;

  const { data: workspaces } = await pgGet<{
    name: string;
    slug: string;
    country: string | null;
    timezone: string | null;
    fiscal_identity_id: string | null;
    account_id: string;
  }>(env, 'workspace', jwt, {
    search: { id: `eq.${inv.workspace_id}`, select: 'name,slug,country,timezone,fiscal_identity_id,account_id' },
  });
  const ws = workspaces[0] ?? null;

  let issuerId = ws?.fiscal_identity_id ?? null;
  if (!inv.issuer_snapshot && !issuerId && ws) {
    const { data: accounts } = await pgGet<{ default_fiscal_identity_id: string | null }>(env, 'account', jwt, {
      search: { id: `eq.${ws.account_id}`, select: 'default_fiscal_identity_id' },
    });
    issuerId = accounts[0]?.default_fiscal_identity_id ?? null;
  }

  const wanted = [inv.issuer_snapshot ? null : issuerId, inv.payer_snapshot ? null : inv.payer_fiscal_identity_id].filter(
    (x): x is string => Boolean(x),
  );
  const rows = new Map<string, FiscalRow>();
  if (wanted.length > 0) {
    const { data } = await pgGet<FiscalRow>(env, 'fiscal_identity', jwt, {
      search: { id: `in.(${wanted.join(',')})`, select: ['id', ...FISCAL_PRINT_FIELDS].join(',') },
    });
    for (const row of data) rows.set(row.id, row);
  }

  // ADR-271: whether it has its Verifactu alta, and for a rectificativa what
  // stands of the invoice it corrects (`invoice_issue_context`).
  const { data: ctxRows } = await pgPostRpc<{
    has_record: boolean;
    standing_subtotal: number | null;
    standing_payer: unknown;
  } | null>(env, 'invoice_issue_context', jwt, { p_invoice_id: inv.id });
  const ctx = ctxRows[0] ?? null;

  // A draft shows the dates it will carry: issued today on the space's clock,
  // and the operation on the last function of its bolos when that is another
  // day (what issue_invoice will write).
  let issuedOn = inv.issued_on;
  let operationDate = inv.operation_date;
  if (inv.status === 'draft') {
    const tz = ws?.timezone || 'Europe/Madrid';
    const dayIn = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(d);
    issuedOn = dayIn(new Date());
    const bolos = [...new Set(inv.lines.map((l) => l.bolo_id).filter((x): x is string => Boolean(x)))];
    if (!operationDate && bolos.length > 0) {
      const { data: perfs } = await pgGet<{ performed_at: string }>(env, 'performance', jwt, {
        search: {
          bolo_id: `in.(${bolos.join(',')})`,
          deleted_at: 'is.null',
          status: 'neq.cancelled',
          select: 'performed_at',
          order: 'performed_at.desc',
          limit: '1',
        },
      });
      const last = perfs[0] ? dayIn(new Date(perfs[0].performed_at)) : null;
      operationDate = last && last !== issuedOn ? last : null;
    }
  }

  return {
    id: inv.id,
    doc_type: inv.doc_type,
    number: inv.number,
    status: inv.status,
    issued_on: issuedOn,
    operation_date: operationDate,
    has_record: ctx?.has_record ?? false,
    standing: ctx && ctx.standing_subtotal !== null && ctx.standing_subtotal !== undefined
      ? { subtotal: Number(ctx.standing_subtotal), payer: toFiscalPrint(ctx.standing_payer) }
      : null,
    country: countryCode(inv.country) ?? countryCode(ws?.country),
    rectifies:
      inv.doc_type === 'rectificativa' && inv.rectified && inv.rectification_mode && inv.rectification_code
        ? {
            id: inv.rectified.id,
            number: inv.rectified.number,
            issued_on: inv.rectified.issued_on,
            mode: inv.rectification_mode,
            code: inv.rectification_code,
            subject: inv.rectification_subject ?? '16',
            reason: inv.rectification_reason ?? '',
          }
        : null,
    due_on: inv.due_on,
    payment_condition: inv.payment_condition,
    notes: inv.notes,
    currency: inv.currency,
    subtotal: Number(inv.subtotal),
    total: Number(inv.total),
    project: inv.project,
    workspace_slug: ws?.slug ?? null,
    payer_organization_id: inv.payer_organization_id,
    issuer: resolveParty({
      snapshot: inv.issuer_snapshot,
      pointer: issuerId,
      row: issuerId ? rows.get(issuerId) : null,
      name: ws?.name,
    }),
    payer: resolveParty({
      snapshot: inv.payer_snapshot,
      pointer: inv.payer_fiscal_identity_id,
      row: inv.payer_fiscal_identity_id ? rows.get(inv.payer_fiscal_identity_id) : null,
      name: inv.payer?.name,
    }),
    lines: inv.lines.map((l) => ({
      description: l.description,
      quantity: Number(l.quantity),
      unit_amount: Number(l.unit_amount),
      line_total: Number(l.line_total),
    })),
    tax_lines: inv.tax_lines.map((tx) => ({
      ...tx,
      rate_pct: Number(tx.rate_pct),
      base_amount: Number(tx.base_amount),
      amount: Number(tx.amount),
    })),
  };
}

/** The common shell of a route that answers with one document. */
export async function invoiceDocumentRoute(
  event: Pick<RequestEvent, 'request' | 'params' | 'platform' | 'locals' | 'route'>,
  answer: (doc: ProformaDocument) => Promise<Response>,
): Promise<Response> {
  const { request, params, platform, locals, route } = event;
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;
  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);
  const idParsed = v.safeParse(IdSchema, (params as Record<string, string>).id);
  if (!idParsed.success) return json({ error: 'invalid_id' }, 400);
  try {
    const doc = await loadInvoiceDocument(env, jwt, idParsed.output);
    if (!doc) return json({ error: 'not_found' }, 404);
    return await answer(doc);
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: `GET ${route.id ?? '/api/invoices/[id]'}`, requestId: locals.requestId },
      { passUpstream: [401, 403] },
    );
  }
}
