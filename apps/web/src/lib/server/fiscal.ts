/**
 * The body a fiscal record is written with, for a payer (an organization,
 * ADR-102 phase 2b) or the issuer (the space, ADR-168). Every field is
 * written; a blank one clears it. `legal_name` is required.
 */
import * as v from 'valibot';
import { countryCode } from '$lib/einvoice/country';

const text = (max: number) => v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(max))), null);

/** SIREN (9 digits) or SIRET (14 digits), stripped of spaces and hyphens (ADR-271). */
const sirenField = v.optional(
  v.nullable(
    v.pipe(
      v.string(),
      v.transform((s) => s.replace(/[\s-]+/g, '')),
      v.regex(/^([0-9]{9}([0-9]{5})?)?$/, 'siren'),
    ),
  ),
  null,
);

/** Explicit Peppol BIS 3.0 electronic address `scheme:value` (4-digit EAS scheme, ADR-271). */
const peppolField = v.optional(
  v.nullable(
    v.pipe(
      v.string(),
      v.trim(),
      v.regex(/^([0-9]{4}:[^\s]{1,120})?$/, 'peppol_endpoint'),
    ),
  ),
  null,
);

/** FACe / e-FACT DIR3 centre code (uppercase alphanumeric, up to 20 chars, ADR-271). */
const dir3Field = v.optional(
  v.nullable(
    v.pipe(
      v.string(),
      v.transform((s) => s.replace(/\s+/g, '').toUpperCase()),
      v.regex(/^([A-Z0-9]{1,20})?$/, 'dir3'),
    ),
  ),
  null,
);

const baseEntries = {
  legal_name: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(300)),
  tax_id: text(60),
  address_line_1: text(300),
  address_line_2: text(300),
  postal_code: text(30),
  city: text(120),
  region: text(120),
  // «France», «España», «fr»: written as people write it, kept as ISO-2
  // (Facturae, UBL and the EU VAT rule read the code). Unknown stays refused.
  country: v.optional(
    v.nullable(
      v.pipe(
        v.string(),
        v.trim(),
        v.transform((s) => (s === '' ? '' : (countryCode(s) ?? s))),
        v.regex(/^([A-Za-z]{2})?$/, 'country'),
      ),
    ),
    null,
  ),
  siren: sirenField,
  peppol_endpoint: peppolField,
};

export const ReceiverFiscalSchema = v.object({
  ...baseEntries,
  dir3_accounting_office: dir3Field,
  dir3_managing_body: dir3Field,
  dir3_processing_unit: dir3Field,
});

export const IssuerFiscalSchema = v.object({
  ...baseEntries,
  iban: text(34),
  swift_bic: text(11),
});
