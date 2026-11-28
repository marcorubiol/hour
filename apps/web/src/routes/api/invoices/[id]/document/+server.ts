/**
 * GET /api/invoices/:id/document — one invoice as a document to print
 * (ADR-162, ADR-271): a proforma, a factura or a rectificativa, draft or
 * issued. Everything is read with the caller's JWT, so RLS is the gate: an
 * invoice row only comes back with `read:money` on its project (or as a
 * workspace admin), and a fiscal record only to who may read it. Nothing is
 * read as service role. The Facturae and UBL exports read the same document
 * (`loadInvoiceDocument`).
 *
 * The issuer is the one `issue_invoice` would freeze: the workspace override,
 * else the account default; an issued invoice prints its snapshot instead.
 */

import type { RequestHandler } from './$types';
import { json } from '$lib/server/http';
import { invoiceDocumentRoute } from '$lib/server/invoice-document';

export const GET: RequestHandler = (event) =>
  invoiceDocumentRoute(event, async (document) => json({ document }));

