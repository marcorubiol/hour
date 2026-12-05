/**
 * Lo que comparten Facturae y UBL (ADR-271): una factura de Zerø Tour leída como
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

export interface PeppolEndpoint {
  scheme: string;
  value: string;
}

export interface Dir3Codes {
  accountingOffice: string | null;
  managingBody: string | null;
  processingUnit: string | null;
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
  /** SIREN (9 digits) or SIRET (14 digits), normalized to digits only. */
  siren: string | null;
  /** Explicit Peppol BIS 3.0 electronic address (`scheme:value`). */
  peppolEndpoint: PeppolEndpoint | null;
  /** FACe / e-FACT DIR3 administrative centre codes (buyer). */
  dir3: Dir3Codes | null;
}

/** Parse a `scheme:value` Peppol endpoint string (`0002:403032650`), or null. */
export function parsePeppolEndpoint(raw: string | null | undefined): PeppolEndpoint | null {
  const s = (raw ?? '').trim();
  const m = /^([0-9]{4}):([^\s]{1,120})$/.exec(s);
  return m ? { scheme: m[1]!, value: m[2]! } : null;
}

/**
 * French company identifier for EN 16931 / Peppol BIS 3.0 (BT-30 / BT-47):
 * explicit SIRET (14 digits, scheme 0009) or SIREN (9 digits, scheme 0002),
 * or derived from a French intra-EU VAT number (`FR` + 2 chars + 9-digit SIREN).
 */
export function resolveFrenchCompanyId(
  p: Pick<EParty, 'siren' | 'taxId' | 'country'>,
): { scheme: '0002' | '0009'; value: string } | null {
  if (p.siren) {
    if (/^[0-9]{14}$/.test(p.siren)) return { scheme: '0009', value: p.siren };
    if (/^[0-9]{9}$/.test(p.siren)) return { scheme: '0002', value: p.siren };
  }
  if (p.country === 'FR') {
    const m = /^(?:FR)?[0-9A-Z]{2}([0-9]{9})$/.exec(p.taxId);
    if (m) return { scheme: '0002', value: m[1]! };
  }
  return null;
}

/** EAS VAT scheme codes (Peppol BIS 3.0 / CEF EAS) by ISO-2 country. */
const EAS_VAT_SCHEME: Record<string, string> = {
  AT: '9914',
  BE: '9925',
  CH: '9927',
  DE: '9930',
  DK: '9902',
  ES: '9920',
  FI: '9937',
  FR: '9957',
  GB: '9932',
  GR: '9933',
  IE: '9928',
  IT: '9906',
  LU: '9938',
  NL: '9944',
  NO: '9908',
  PL: '9945',
  PT: '9946',
  SE: '9955',
};

/**
 * Peppol BIS 3.0 `EndpointID` (BT-34 seller / BT-49 buyer):
 *   1. Explicit `peppol_endpoint` wins (`0225:...`, `0009:...`, etc.);
 *   2. Explicit or derived French SIREN (`0002`) / SIRET (`0009`);
 *   3. Country EAS VAT scheme (`9920` for Spain `ES...`, etc.).
 */
export function resolvePeppolEndpoint(
  p: Pick<EParty, 'peppolEndpoint' | 'siren' | 'taxId' | 'country'>,
): PeppolEndpoint | null {
  if (p.peppolEndpoint) return p.peppolEndpoint;
  const fr = resolveFrenchCompanyId(p);
  if (fr) return fr;
  const scheme = EAS_VAT_SCHEME[p.country];
  if (!scheme) return null;
  const prefix = p.country === 'GR' ? 'EL' : p.country;
  const value = p.taxId.startsWith(prefix) ? p.taxId : `${prefix}${p.taxId}`;
  return { scheme, value };
}

/** «FAC 2026-0014» → series «FAC 2026», number «0014»; anything else stays whole. */
export function splitNumber(number: string): { series: string; seq: string } {
  const m = /^(.*?)[-/](\d+)$/.exec(number.trim());
  return m ? { series: m[1]!.trim(), seq: m[2]! } : { series: '', seq: number.trim() };
}

function cleanDir3(raw: string | null | undefined): string | null {
  const s = (raw ?? '').replace(/\s+/g, '').toUpperCase();
  return /^[A-Z0-9]{1,20}$/.test(s) ? s : null;
}

function party(fiscal: FiscalPrint | null, name: string | null, country: string | null): EParty | null {
  if (!fiscal || !country) return null;
  const legal = (fiscal.legal_name ?? name ?? '').trim();
  const taxId = (fiscal.tax_id ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '');
  if (!legal || !taxId) return null;
  const sirenDigits = (fiscal.siren ?? '').replace(/[\s-]+/g, '');
  const siren = /^[0-9]{9}([0-9]{5})?$/.test(sirenDigits) ? sirenDigits : null;
  const accountingOffice = cleanDir3(fiscal.dir3_accounting_office);
  const managingBody = cleanDir3(fiscal.dir3_managing_body);
  const processingUnit = cleanDir3(fiscal.dir3_processing_unit);
  const dir3 =
    accountingOffice || managingBody || processingUnit
      ? { accountingOffice, managingBody, processingUnit }
      : null;
  return {
    name: legal,
    taxId,
    country,
    address: [fiscal.address_line_1, fiscal.address_line_2].filter((x) => x && x.trim()).join(', '),
    postalCode: (fiscal.postal_code ?? '').trim(),
    city: (fiscal.city ?? '').trim(),
    region: fiscal.region?.trim() || null,
    siren,
    peppolEndpoint: parsePeppolEndpoint(fiscal.peppol_endpoint),
    dir3,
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
