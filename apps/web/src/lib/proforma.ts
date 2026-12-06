/**
 * The printable invoice (ADR-162, extended by ADR-271): what the page of one
 * document reads and the pure rules that turn it into paper. The server
 * (`/api/invoices/:id/document`) gathers it under the caller's RLS; the page
 * (`/invoice/:id`) draws it and the browser prints or saves the PDF; the
 * «Emitir» sheet shows the same drawing before the invoice goes out.
 *
 * A proforma, a factura and a rectificativa are the same drawing with a
 * different title and, for the two legal ones, the fiscal mentions the law
 * asks for (RD 1619/2012 art. 6): the date of the operation when it is not
 * the issue date, the invoice a rectificativa corrects, the VAT ID of an EU
 * client, the reverse-charge mention, and the Verifactu QR.
 *
 * Nothing here invents a party. A field that is not on record comes back as
 * missing, and the page says so in a discreet gap that never prints.
 */

import { countryCode, euVatId, EU } from '$lib/einvoice/country';

/** The printed subset of a fiscal identity: `fiscal_identity_snapshot`'s shape. */
export interface FiscalPrint {
  legal_name: string | null;
  tax_id: string | null;
  address_line_1: string | null;
  address_line_2: string | null;
  postal_code: string | null;
  city: string | null;
  region: string | null;
  country: string | null;
  iban: string | null;
  swift_bic: string | null;
  /** ADR-271 (Francia / Peppol): SIREN (9 dígitos) o SIRET (14 dígitos). */
  siren?: string | null;
  /** ADR-271 (Peppol BIS 3.0): dirección electrónica explícita `scheme:value`. */
  peppol_endpoint?: string | null;
  /** ADR-271 (FACe España): códigos DIR3 del comprador público. */
  dir3_accounting_office?: string | null;
  dir3_managing_body?: string | null;
  dir3_processing_unit?: string | null;
}

export const FISCAL_PRINT_FIELDS = [
  'legal_name',
  'tax_id',
  'address_line_1',
  'address_line_2',
  'postal_code',
  'city',
  'region',
  'country',
  'iban',
  'swift_bic',
  'siren',
  'peppol_endpoint',
  'dir3_accounting_office',
  'dir3_managing_body',
  'dir3_processing_unit',
] as const;

/**
 * Where a party stands: on record, not set up anywhere, or set up but not
 * readable by this person (an account's issuer is read by its admins only).
 */
export type PartyState = 'ok' | 'none' | 'hidden';

export interface ProformaParty {
  state: PartyState;
  /** The name to print when there is no fiscal record (the space, the organization). */
  name: string | null;
  fiscal: FiscalPrint | null;
}

export interface ProformaLine {
  description: string;
  quantity: number;
  unit_amount: number;
  line_total: number;
}

export interface ProformaTaxLine {
  id: string;
  label: string;
  kind: 'add' | 'withhold' | 'exempt';
  rate_pct: number;
  base_amount: number;
  amount: number;
  exempt_reason: string | null;
  ordinal: number;
}

export type InvoiceDocType = 'factura' | 'proforma' | 'rectificativa';

/** What a rectificativa says about the invoice it corrects. */
export interface RectifiedRef {
  id: string;
  number: string | null;
  issued_on: string;
  mode: 'difference' | 'substitution';
  code: 'R1' | 'R2' | 'R3' | 'R4';
  /** What is corrected, as a Facturae reason code («16» the base, «07» the client's NIF). */
  subject: string;
  reason: string;
}

export interface ProformaDocument {
  id: string;
  doc_type: InvoiceDocType;
  number: string | null;
  status: string;
  /** Fecha de la operación, when it is not the issue date (set at issue). */
  operation_date: string | null;
  /** The tax regime the document was made under (ISO-2), if known. */
  country: string | null;
  rectifies: RectifiedRef | null;
  issued_on: string;
  due_on: string | null;
  payment_condition: string | null;
  notes: string | null;
  currency: string;
  subtotal: number;
  total: number;
  project: { name: string } | null;
  /** The space that bills: where its issuer data is completed (ADR-168). */
  workspace_slug: string | null;
  /** The same space by id: «Emitir» completes its issuer in place (ADR-295). */
  workspace_id: string | null;
  /** Who pays, to complete its fiscal data from the «Emitir» sheet. */
  payer_organization_id: string | null;
  /** It has its Verifactu alta: only then does the QR print (an invoice issued before it has none). */
  has_record?: boolean;
  /**
   * A rectificativa's draft: what stands of the invoice it corrects without it.
   * The «Emitir» sheet says when it would change nothing.
   */
  standing?: { subtotal: number; payer: FiscalPrint | null } | null;
  issuer: ProformaParty;
  payer: ProformaParty;
  lines: ProformaLine[];
  tax_lines: ProformaTaxLine[];
}

/** The fields a party needs for the document to be complete. */
export const REQUIRED_FISCAL: readonly (keyof FiscalPrint)[] = [
  'legal_name',
  'tax_id',
  'address_line_1',
  'postal_code',
  'city',
];

function filled(value: string | null | undefined): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

/** The required fields this party lacks; all of them when there is no record. */
export function missingFields(party: Pick<ProformaParty, 'fiscal'>): (keyof FiscalPrint)[] {
  return REQUIRED_FISCAL.filter((field) => !filled(party.fiscal?.[field]));
}

/**
 * A party as the lines a document prints, in the order an address is read:
 * name, tax id, street, postcode and city, region and country. Blank fields
 * leave no line and no stray separator.
 */
export function partyLines(party: Pick<ProformaParty, 'name' | 'fiscal'>): string[] {
  const f = party.fiscal;
  const name = filled(f?.legal_name) ? f.legal_name : party.name;
  const join = (parts: (string | null | undefined)[], sep: string) => parts.filter(filled).join(sep);
  return [
    name,
    f?.tax_id,
    f?.address_line_1,
    f?.address_line_2,
    f ? join([f.postal_code, f.city], ' ') : null,
    f ? join([f.region, f.country], ', ') : null,
  ].filter(filled);
}

/**
 * Where to complete the issuer, when the issuer is what has the gap: the
 * space's Ajustes › Espacio, the fiscal block (ADR-168). Null when nothing is
 * missing, when the data exists but this reader cannot see it, or when the
 * proforma is issued (its snapshot is frozen: completing the space would not
 * change it).
 */
export function issuerFixHref(doc: Pick<ProformaDocument, 'issuer' | 'workspace_slug' | 'status'>): string | null {
  if (!doc.workspace_slug || doc.status !== 'draft') return null;
  if (doc.issuer.state === 'hidden') return null;
  if (doc.issuer.state === 'ok' && missingFields(doc.issuer).length === 0) return null;
  return `/app/${encodeURIComponent(doc.workspace_slug)}/settings?section=space#fiscal`;
}

/** Taxes in the order the document keeps them. */
export function orderedTaxes(lines: readonly ProformaTaxLine[]): ProformaTaxLine[] {
  return [...lines].sort((a, b) => a.ordinal - b.ordinal);
}

/** Pick the printed subset off any row (a snapshot, a fiscal_identity row). */
export function toFiscalPrint(row: unknown): FiscalPrint | null {
  if (!row || typeof row !== 'object') return null;
  const source = row as Record<string, unknown>;
  const out = {} as FiscalPrint;
  for (const field of FISCAL_PRINT_FIELDS) {
    const value = source[field];
    out[field] = typeof value === 'string' ? value : null;
  }
  return out;
}

/**
 * One party from what the server found. A frozen snapshot wins (an issued
 * proforma prints what it was issued with); then the live record; then,
 * with a pointer but no row, the record exists and this reader cannot see it.
 */
export function resolveParty(input: {
  snapshot: unknown;
  pointer: string | null | undefined;
  row: unknown;
  name: string | null | undefined;
}): ProformaParty {
  const name = input.name ?? null;
  const snapshot = toFiscalPrint(input.snapshot);
  if (snapshot) return { state: 'ok', name, fiscal: snapshot };
  const row = toFiscalPrint(input.row);
  if (row) return { state: 'ok', name, fiscal: row };
  return { state: input.pointer ? 'hidden' : 'none', name, fiscal: null };
}

/** A legal invoice (factura or rectificativa): the fiscal rules apply. */
export function isLegal(doc: Pick<ProformaDocument, 'doc_type'>): boolean {
  return doc.doc_type !== 'proforma';
}

/** The i18n key of the document's title. */
export function titleKey(doc: Pick<ProformaDocument, 'doc_type'>): string {
  return doc.doc_type === 'factura' ? 'invoice_doc.title_factura' : doc.doc_type === 'rectificativa' ? 'invoice_doc.title_rectificativa' : 'proforma.title';
}

/** A party's country as ISO-2: its own, else (for the issuer) the regime's. */
export function partyCountry(party: Pick<ProformaParty, 'fiscal'>, fallback: string | null = null): string | null {
  return countryCode(party.fiscal?.country) ?? countryCode(fallback);
}

/**
 * The client is a business in ANOTHER EU country: the invoice goes without
 * Spanish VAT and with the reverse-charge mention (art. 69.Uno.1 LIVA, art.
 * 196 Directive 2006/112/EC), and both VAT IDs print. False when either
 * country is unknown: Zerø Tour never guesses a tax regime.
 */
export function isIntraEu(doc: Pick<ProformaDocument, 'issuer' | 'payer' | 'country'>): boolean {
  const from = partyCountry(doc.issuer, doc.country);
  const to = partyCountry(doc.payer);
  return !!from && !!to && from !== to && EU.has(from) && EU.has(to);
}

/** The mention an intra-EU invoice carries instead of VAT (RD 1619/2012 art. 6.1.m). */
export const REVERSE_CHARGE_REASON = 'Inversión del sujeto pasivo. Operación no sujeta al IVA español (art. 69.Uno.1 LIVA; art. 196 Directiva 2006/112/CE)';

/** The taxes an intra-EU invoice carries: no VAT, the mention; no IRPF (a foreign payer withholds nothing). */
export const REVERSE_CHARGE_TAX_LINES = [
  { label: 'IVA', kind: 'exempt' as const, rate_pct: 0, exempt_reason: REVERSE_CHARGE_REASON },
];

/**
 * An intra-EU draft that still charges VAT or withholds IRPF: the «Emitir»
 * sheet proposes the reverse charge before it goes out.
 */
export function needsReverseCharge(doc: Pick<ProformaDocument, 'issuer' | 'payer' | 'country' | 'tax_lines' | 'status' | 'doc_type'>): boolean {
  return doc.status === 'draft' && isLegal(doc) && isIntraEu(doc) && doc.tax_lines.some((t) => t.kind !== 'exempt');
}

/** The EU VAT ID a party prints on an intra-EU invoice, null otherwise. */
export function partyVatId(doc: Pick<ProformaDocument, 'issuer' | 'payer' | 'country'>, role: 'issuer' | 'payer'): string | null {
  if (!isIntraEu(doc)) return null;
  const party = doc[role];
  return euVatId(party.fiscal?.tax_id, partyCountry(party, role === 'issuer' ? doc.country : null));
}

/** What stops a legal draft from being issued: each party's missing fields. */
export function issueBlockers(doc: Pick<ProformaDocument, 'issuer' | 'payer' | 'doc_type'>): { issuer: (keyof FiscalPrint)[]; payer: (keyof FiscalPrint)[] } {
  if (!isLegal(doc)) return { issuer: [], payer: [] };
  return {
    issuer: doc.issuer.state === 'hidden' ? [] : missingFields(doc.issuer),
    payer: doc.payer.state === 'hidden' ? [] : missingFields(doc.payer),
  };
}

/**
 * A draft substitution that would change nothing: the same base and the same
 * payer as what stands (issue_invoice refuses it, `no_change`).
 */
export function substitutionChangesNothing(doc: Pick<ProformaDocument, 'doc_type' | 'status' | 'rectifies' | 'standing' | 'subtotal' | 'payer'>): boolean {
  if (doc.doc_type !== 'rectificativa' || doc.status !== 'draft' || doc.rectifies?.mode !== 'substitution' || !doc.standing) return false;
  if (Math.round(doc.subtotal * 100) !== Math.round(doc.standing.subtotal * 100)) return false;
  const a = doc.payer.fiscal;
  const b = doc.standing.payer;
  if (!a || !b) return false;
  return FISCAL_PRINT_FIELDS.every((f) => (a[f] ?? '').trim() === (b[f] ?? '').trim());
}

/** «ES76 2077 0024 0031 0257 5766»: an IBAN in groups of four, as it is read aloud. */
export function groupIban(iban: string): string {
  return iban.replace(/\s+/g, '').toUpperCase().replace(/(.{4})(?=.)/g, '$1 ');
}
