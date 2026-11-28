/**
 * GET /api/invoices/:id/ubl → the UBL 2.1 / EN 16931 file of an issued
 * factura or rectificativa (ADR-261): what a French theatre or, from 2028, the
 * AEAT's public B2B solution read. 409 for a draft or a proforma, 422 when a
 * party lacks its fiscal data.
 */

import type { RequestHandler } from './$types';
import { json } from '$lib/server/http';
import { invoiceDocumentRoute } from '$lib/server/invoice-document';
import { buildUbl } from '$lib/einvoice/ubl';
import { xmlDownload } from '$lib/server/xml-download';

export const GET: RequestHandler = (event) =>
  invoiceDocumentRoute(event, async (doc) => {
    const r = buildUbl(doc);
    if (!r.ok) return json({ error: r.reason }, r.reason === 'draft' || r.reason === 'proforma' ? 409 : 422);
    return xmlDownload(r.xml, r.filename);
  });
