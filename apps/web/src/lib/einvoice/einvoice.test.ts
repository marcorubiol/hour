import { describe, expect, it } from 'vitest';
import { buildFacturae, personType } from './facturae';
import { buildUbl } from './ubl';
import { splitNumber } from './common';
import { countryCode, euVatId } from './country';
import { isIntraEu, needsReverseCharge } from '$lib/proforma';
import { creditDoc, frenchDoc, sampleDoc, theatre } from './fixtures';

describe('country and VAT id', () => {
  it('reads free-text countries', () => {
    expect(countryCode('Espanya')).toBe('ES');
    expect(countryCode('España')).toBe('ES');
    expect(countryCode('France')).toBe('FR');
    expect(countryCode('fr')).toBe('FR');
    expect(countryCode('Atlantis')).toBeNull();
  });
  it('prefixes a VAT id only when it lacks one', () => {
    expect(euVatId('B12345678', 'ES')).toBe('ESB12345678');
    expect(euVatId('FR40303265045', 'FR')).toBe('FR40303265045');
    expect(euVatId('12345', 'US')).toBeNull();
  });
});

describe('intra-EU rule', () => {
  it('a French client of a Spanish company is intra-EU and a VAT draft needs the reverse charge', () => {
    const fr = frenchDoc();
    expect(isIntraEu(fr)).toBe(true);
    expect(isIntraEu(sampleDoc())).toBe(false);
    expect(needsReverseCharge({ ...sampleDoc({ payer: fr.payer }), status: 'draft' })).toBe(true);
    expect(needsReverseCharge({ ...fr, status: 'draft' })).toBe(false);
  });
});

describe('facturae', () => {
  it('a legal person and an individual', () => {
    expect(personType('B12345678')).toBe('J');
    expect(personType('ES12345678Z')).toBe('F');
    expect(personType('X1234567L')).toBe('F');
  });

  it('splits a Hour number into series and number', () => {
    expect(splitNumber('FAC 2026-0014')).toEqual({ series: 'FAC 2026', seq: '0014' });
  });

  it('writes a domestic invoice with VAT, IRPF and the bank account', () => {
    const r = buildFacturae(sampleDoc());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.xml).toContain('<SchemaVersion>3.2.2</SchemaVersion>');
    expect(r.xml).toContain('<TaxIdentificationNumber>ESB12345678</TaxIdentificationNumber>');
    expect(r.xml).toContain('<InvoiceSeriesCode>FAC 2026</InvoiceSeriesCode>');
    expect(r.xml).toContain('<TaxTypeCode>04</TaxTypeCode><TaxRate>15.00</TaxRate>');
    expect(r.xml).toContain('<InvoiceTotal>2544.00</InvoiceTotal>');
    expect(r.xml).toContain('<OperationDate>2026-11-22</OperationDate>');
    expect(r.xml).toContain('<IBAN>ES9121000418450200051332</IBAN>');
    expect(r.xml).toContain('<InvoiceClass>OO</InvoiceClass>');
  });

  it('a rectificativa carries the corrected invoice and the method', () => {
    const r = buildFacturae(creditDoc());
    expect(r.ok && r.xml).toContain('<InvoiceClass>OR</InvoiceClass><Corrective><InvoiceNumber>0012</InvoiceNumber><InvoiceSeriesCode>FAC 2026</InvoiceSeriesCode><ReasonCode>16</ReasonCode><ReasonDescription>Base imponible</ReasonDescription>');
    expect(r.ok && r.xml).toContain('<CorrectionMethod>02</CorrectionMethod>');
    expect(r.ok && r.xml).toContain('<InvoiceTotal>-2544.00</InvoiceTotal>');
  });

  it('refuses a draft, a proforma, or a party without NIF', () => {
    expect(buildFacturae(sampleDoc({ status: 'draft', number: null }))).toEqual({ ok: false, reason: 'draft' });
    expect(buildFacturae(sampleDoc({ doc_type: 'proforma' }))).toEqual({ ok: false, reason: 'proforma' });
    expect(buildFacturae(sampleDoc({ payer: { state: 'ok', name: 'X', fiscal: { ...theatre, tax_id: null } } }))).toEqual({ ok: false, reason: 'buyer' });
  });
});

describe('ubl', () => {
  it('an EN 16931 invoice with standard VAT', () => {
    const r = buildUbl(sampleDoc());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.xml).toContain('<cbc:CustomizationID>urn:cen.eu:en16931:2017</cbc:CustomizationID>');
    expect(r.xml).toContain('<cbc:InvoiceTypeCode>380</cbc:InvoiceTypeCode>');
    expect(r.xml).toContain('<cbc:TaxInclusiveAmount currencyID="EUR">2904.00</cbc:TaxInclusiveAmount>');
    expect(r.xml).toContain('<cbc:PayableAmount currencyID="EUR">2544.00</cbc:PayableAmount>');
  });

  it('a French client: reverse charge, category AE, both VAT ids', () => {
    const r = buildUbl(frenchDoc());
    expect(r.ok && r.xml).toContain('<cbc:ID>AE</cbc:ID>');
    expect(r.ok && r.xml).toContain('VATEX-EU-AE');
    expect(r.ok && r.xml).toContain('<cbc:CompanyID>FR40303265045</cbc:CompanyID>');
    expect(r.ok && r.xml).toContain('<cbc:CompanyID>ESB12345678</cbc:CompanyID>');
  });

  it('a negative rectificativa is a credit note with positive amounts and the original referenced', () => {
    const r = buildUbl(creditDoc());
    expect(r.ok && r.xml).toContain('<CreditNote xmlns="urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2"');
    expect(r.ok && r.xml).toContain('<cbc:CreditNoteTypeCode>381</cbc:CreditNoteTypeCode>');
    expect(r.ok && r.xml).toContain('<cbc:ID>FAC 2026-0012</cbc:ID><cbc:IssueDate>2026-10-30</cbc:IssueDate>');
    expect(r.ok && r.xml).toContain('<cbc:PayableAmount currencyID="EUR">2544.00</cbc:PayableAmount>');
  });
});
