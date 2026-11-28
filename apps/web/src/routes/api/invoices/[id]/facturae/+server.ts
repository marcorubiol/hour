/**
 * GET /api/invoices/:id/facturae → the Facturae 3.2.2 file of an issued
 * factura or rectificativa (ADR-261), to sign with AutoFirma and upload to
 * FACe or e-FACT. Read under the caller's RLS like the printable document.
 * 409 for a draft or a proforma, 422 when a party lacks its fiscal data.
 */

import type { RequestHandler } from './$types';
import { json } from '$lib/server/http';
import { invoiceDocumentRoute } from '$lib/server/invoice-document';
import { buildFacturae } from '$lib/einvoice/facturae';
import { xmlDownload } from '$lib/server/xml-download';

export const GET: RequestHandler = (event) =>
  invoiceDocumentRoute(event, async (doc) => {
    const r = buildFacturae(doc);
    if (!r.ok) return json({ error: r.reason }, r.reason === 'draft' || r.reason === 'proforma' ? 409 : 422);
    return xmlDownload(r.xml, r.filename);
  });
