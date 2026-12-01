/**
 * Fiscal identity — the editable record behind money v3's Factura / Proforma
 * (ADR-086 · design Part B). The tax details of one legal party, owned softly
 * by an account (issuer) or a workspace (receiver). The *printed* subset is
 * `FiscalParty` in $lib/invoice; this is the full record the forms edit.
 *
 * Presentational contract only — no schema. money v3's `fiscal_identity`
 * table, `invoicing_mode` and the issuer wiring are the BUILD phase; this
 * module is the design made real so the build can feed it unchanged.
 */

export type InvoicingMode = 'off' | 'interno' | 'legal';
type FiscalIdentityKind = 'issuer' | 'receiver';

interface InvoicingModeInfo {
	id: InvoicingMode;
	title: string;
	consequence: string;
}

// Loose format checks — the authoritative validation lives server-side in the
// build. Empty passes here; required-ness is enforced on save.
const TAX_ID = /^[A-Za-z]{0,2}[-\s]?[0-9A-Za-z]{7,10}$/;

/**
 * Core fields shared by every fiscal party (ADR-102 phase 2b, ADR-168).
 */
const BASE_FISCAL_FIELDS = [
	'legal_name',
	'tax_id',
	'address_line_1',
	'address_line_2',
	'postal_code',
	'city',
	'region',
	'country',
] as const;

/** Optional e-invoice routing fields (ADR-271): Peppol/France and FACe DIR3 (Spain). */
export const ISSUER_EINVOICE_FIELDS = ['siren', 'peppol_endpoint'] as const;
export const RECEIVER_EINVOICE_FIELDS = [
	...ISSUER_EINVOICE_FIELDS,
	'dir3_accounting_office',
	'dir3_managing_body',
	'dir3_processing_unit',
] as const;

/**
 * A receiver's fiscal data as `set_organization_fiscal_identity` writes it
 * (ADR-102 phase 2b, ADR-271): what a factura prints for the payer. Every
 * field is written; a blank one clears it. `legal_name` is required.
 */
export const RECEIVER_FISCAL_FIELDS = [...BASE_FISCAL_FIELDS, ...RECEIVER_EINVOICE_FIELDS] as const;
type ReceiverFiscalField = (typeof RECEIVER_FISCAL_FIELDS)[number];
export type ReceiverFiscal = Record<ReceiverFiscalField, string | null>;

/**
 * The issuer's: core fields plus the bank account a proforma prints under
 * «Forma de pago» (ADR-168) and French/Peppol identifiers (ADR-271).
 */
export const ISSUER_FISCAL_FIELDS = [...BASE_FISCAL_FIELDS, 'iban', 'swift_bic', ...ISSUER_EINVOICE_FIELDS] as const;
type IssuerFiscalField = (typeof ISSUER_FISCAL_FIELDS)[number];
export type FiscalField = ReceiverFiscalField | IssuerFiscalField;
export type IssuerFiscal = Record<IssuerFiscalField, string | null>;

/** E-invoice fields tucked under the form's optional disclosure so everyday forms stay brief. */
export const EINVOICE_FISCAL_FIELD_SET: ReadonlySet<FiscalField> = new Set<FiscalField>(RECEIVER_EINVOICE_FIELDS);

/**
 * What a fiscal block reads, whoever the party is: the record (null when
 * there is none or the caller cannot see it), whether the caller may edit it,
 * and `hidden` when a record exists that this caller cannot read.
 */
export interface FiscalBlockResponse {
	fiscal: (Partial<Record<FiscalField, string | null>> & { id: string }) | null;
	can_edit: boolean;
	hidden?: boolean;
}

/**
 * GET /api/workspaces/[id]/fiscal (ADR-168): the space's issuer, the one a
 * proforma prints. `source` says where it comes from: the space's own record,
 * the account default, or nowhere yet. Saving always writes the space's own.
 */
export interface WorkspaceFiscalResponse extends FiscalBlockResponse {
	fiscal: (IssuerFiscal & { id: string }) | null;
	source: 'workspace' | 'account' | null;
	/** May complete a client's fiscal data in this space (`can_edit_workspace_money`, ADR-295). */
	can_edit_clients?: boolean;
}

/**
 * GET /api/organizations/[id]/fiscal. `fiscal` is null when the organization
 * has none, or when the caller cannot read money (RLS on fiscal_identity).
 */
export interface OrganizationFiscalResponse {
	organization: { id: string; workspace_id: string; name: string };
	fiscal: (ReceiverFiscal & { id: string }) | null;
	can_edit: boolean;
}

/** One line for a receiver: legal name · tax id · city. */
export function receiverFiscalSummary(f: Pick<ReceiverFiscal, 'legal_name' | 'tax_id' | 'city'>): string {
	return [f.legal_name, f.tax_id, f.city].filter((x) => x && x.trim()).join(' · ');
}
