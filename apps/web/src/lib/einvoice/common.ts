/**
 * Lo que comparten Facturae y UBL (ADR-261): una factura de Hour leída como
 * factura electrónica. Las dos son serializaciones del mismo documento
 * (`ProformaDocument`); aquí, las cifras y las partes ya resueltas.
 */

import type { FiscalPrint, ProformaDocument } from '$lib/proforma';
import { isIntraEu, partyCountry } from '$lib/proforma';

/** ISO 3166-1 alfa-3, para Facturae (los países con los que trabaja una compañía). */
const ISO3: Record<string, string> = {
  AD: 'AND', AR: 'ARG', AT: 'AUT', BE: 'BEL', BG: 'BGR', CH: 'CHE', CL: 'CHL', CO: 'COL', CY: 'CYP', CZ: 'CZE',
  DE: 'DEU', DK: 'DNK', EE: 'EST', ES: 'ESP', FI: 'FIN', FR: 'FRA', GB: 'GBR', GR: 'GRC', HR: 'HRV', HU: 'HUN',
  IE: 'IRL', IT: 'ITA', LT: 'LTU', LU: 'LUX', LV: 'LVA', MA: 'MAR', MT: 'MLT', MX: 'MEX', NL: 'NLD', NO: 'NOR',
  PL: 'POL', PT: 'PRT', RO: 'ROU', SE: 'SWE', SI: 'SVN', SK: 'SVK', US: 'USA',
};

export function iso3(code: string | null): string | null {
  return code ? (ISO3[code] ?? null) : null;
}

export function xmlEscape(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

/** Two decimals, dot, a minus when negative: what both formats read. */
export function dec(n: number): string {
  const r = Math.round(n * 100) / 100;
  return (Object.is(r, -0) ? 0 : r).toFixed(2);
}

export interface EParty {
  name: string;
  taxId: string;
  /** ISO-2. */
  country: string;
  address: string;
  postalCode: string;
  city: string;
  region: string | null;
}

/** «FAC 2026-0014» → series «FAC 2026», number «0014»; anything else stays whole. */
export function splitNumber(number: string): { series: string; seq: string } {
  const m = /^(.*?)[-/](\d+)$/.exec(number.trim());
  return m ? { series: m[1]!.trim(), seq: m[2]! } : { series: '', seq: number.trim() };
}

function party(fiscal: FiscalPrint | null, name: string | null, country: string | null): EParty | null {
  if (!fiscal || !country) return null;
  const legal = (fiscal.legal_name ?? name ?? '').trim();
  const taxId = (fiscal.tax_id ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '');
  if (!legal || !taxId) return null;
  return {
    name: legal,
    taxId,
    country,
    address: [fiscal.address_line_1, fiscal.address_line_2].filter((x) => x && x.trim()).join(', '),
    postalCode: (fiscal.postal_code ?? '').trim(),
    city: (fiscal.city ?? '').trim(),
    region: fiscal.region?.trim() || null,
  };
}

export interface ETaxes {
  base: number;
  /** IVA lines (add) and exempt ones, by rate. */
  vat: { rate: number; base: number; amount: number; exemptReason: string | null }[];
  /** IRPF (withhold), amounts positive. */
  withheld: { rate: number; base: number; amount: number }[];
  vatTotal: number;
  withheldTotal: number;
  /** Base + VAT: the invoice total for tax purposes. */
  grossTotal: number;
  /** What is paid: base + VAT − withholding (the document's total). */
  payable: number;
}

export function eTaxes(doc: ProformaDocument): ETaxes {
  const vat = doc.tax_lines
    .filter((x) => x.kind !== 'withhold')
    .map((x) => ({ rate: x.kind === 'exempt' ? 0 : x.rate_pct, base: x.base_amount, amount: x.amount, exemptReason: x.kind === 'exempt' ? x.exempt_reason : null }));
  const withheld = doc.tax_lines
    .filter((x) => x.kind === 'withhold')
    .map((x) => ({ rate: x.rate_pct, base: x.base_amount, amount: -x.amount }));
  const vatTotal = vat.reduce((s, x) => s + x.amount, 0);
  const withheldTotal = withheld.reduce((s, x) => s + x.amount, 0);
  return {
    base: doc.subtotal,
    vat,
    withheld,
    vatTotal,
    withheldTotal,
    grossTotal: doc.subtotal + vatTotal,
    payable: doc.subtotal + vatTotal - withheldTotal,
  };
}

export interface EInvoice {
  doc: ProformaDocument;
  number: string;
  seller: EParty;
  buyer: EParty;
  taxes: ETaxes;
  intraEu: boolean;
}

/** Why a document cannot be exported, or the parts it is made of. */
export function eInvoice(doc: ProformaDocument): EInvoice | 'draft' | 'proforma' | 'seller' | 'buyer' {
  if (doc.doc_type === 'proforma') return 'proforma';
  if (doc.status === 'draft' || !doc.number) return 'draft';
  const seller = party(doc.issuer.fiscal, doc.issuer.name, partyCountry(doc.issuer, doc.country));
  if (!seller) return 'seller';
  const buyer = party(doc.payer.fiscal, doc.payer.name, partyCountry(doc.payer, doc.country));
  if (!buyer) return 'buyer';
  return { doc, number: doc.number, seller, buyer, taxes: eTaxes(doc), intraEu: isIntraEu(doc) };
}
