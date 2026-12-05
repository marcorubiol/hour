import { describe, expect, it } from 'vitest';
import * as v from 'valibot';
import { buildFacturae, facturaeTaxId, personType } from './facturae';
import { buildUbl } from './ubl';
import { parsePeppolEndpoint, resolveFrenchCompanyId, resolvePeppolEndpoint, splitNumber } from './common';
import { countryCode, euVatId } from './country';
import { isIntraEu, needsReverseCharge } from '$lib/proforma';
import { IssuerFiscalSchema, ReceiverFiscalSchema } from '$lib/server/fiscal';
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

  it('splits a Zerø Tour number into series and number', () => {
    expect(splitNumber('FAC 2026-0014')).toEqual({ series: 'FAC 2026', seq: '0014' });
  });

  it('writes a domestic invoice with VAT, IRPF and the bank account', () => {
    const r = buildFacturae(sampleDoc());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.xml).toContain('<SchemaVersion>3.2.2</SchemaVersion>');
    expect(r.xml).toContain('<ResidenceTypeCode>R</ResidenceTypeCode><TaxIdentificationNumber>B12345678</TaxIdentificationNumber>');
    expect(r.xml).not.toContain('ESB12345678');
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

describe('review B7 and M7', () => {
  it('Facturae: a Spanish resident bare, anybody else with the prefix', () => {
    expect(facturaeTaxId({ taxId: 'ESB12345678', country: 'ES' })).toBe('B12345678');
    expect(facturaeTaxId({ taxId: 'B12345678', country: 'ES' })).toBe('B12345678');
    expect(facturaeTaxId({ taxId: '40303265045', country: 'FR' })).toBe('FR40303265045');
  });

  it('UBL: a domestic exempt line is E with its reason, never VATEX-EU-O', () => {
    const r = buildUbl(
      sampleDoc({ total: 2400, tax_lines: [{ id: 't1', label: 'IVA', kind: 'exempt', rate_pct: 0, base_amount: 2400, amount: 0, exempt_reason: 'Exenta art. 20.Uno.14 LIVA', ordinal: 0 }] }),
    );
    expect(r.ok && r.xml).toContain('<cbc:ID>E</cbc:ID>');
    expect(r.ok && r.xml).not.toContain('VATEX-EU-O');
  });

  it('a credit note pays into nobody: no account, no instalment, and the IRPF note positive', () => {
    const u = buildUbl(creditDoc());
    expect(u.ok && u.xml).not.toContain('PayeeFinancialAccount');
    expect(u.ok && u.xml).toContain('IRPF retenido: 360.00 EUR');
    const f = buildFacturae(creditDoc());
    expect(f.ok && f.xml).not.toContain('<PaymentDetails>');
  });
});

describe('ADR-271: DIR3 (FACe) and SIREN / EndpointID (Peppol France)', () => {
  it('Facturae emits AdministrativeCentres (01, 02, 03) on BuyerParty before LegalEntity', () => {
    const r = buildFacturae(
      sampleDoc({
        payer: {
          state: 'ok',
          name: 'Ajuntament de Girona',
          fiscal: {
            ...theatre,
            dir3_accounting_office: 'L01170792',
            dir3_managing_body: 'LA0003121',
            dir3_processing_unit: 'LA0003122',
          },
        },
      }),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.xml).toContain(
      '<AdministrativeCentres><AdministrativeCentre><CentreCode>L01170792</CentreCode><RoleTypeCode>01</RoleTypeCode><AddressInSpain>',
    );
    expect(r.xml).toContain('<CentreCode>LA0003121</CentreCode><RoleTypeCode>02</RoleTypeCode>');
    expect(r.xml).toContain('<CentreCode>LA0003122</CentreCode><RoleTypeCode>03</RoleTypeCode>');
    const buyerXml = r.xml.slice(r.xml.indexOf('<BuyerParty>'), r.xml.indexOf('</BuyerParty>'));
    expect(buyerXml.indexOf('<AdministrativeCentres>')).toBeGreaterThan(buyerXml.indexOf('</TaxIdentification>'));
    expect(buyerXml.indexOf('<AdministrativeCentres>')).toBeLessThan(buyerXml.indexOf('<LegalEntity>'));
  });

  it('Facturae omits AdministrativeCentres when no DIR3 codes are stored', () => {
    const r = buildFacturae(sampleDoc());
    expect(r.ok && r.xml).not.toContain('<AdministrativeCentres>');
  });

  it('UBL emits EndpointID (9920 for ES, 0002/0009 for FR SIREN/SIRET, or explicit Peppol override)', () => {
    // French VAT FR40303265045 automatically yields SIREN 303265045 (scheme 0002) and Spanish seller gets 9920
    const fr = buildUbl(frenchDoc());
    expect(fr.ok).toBe(true);
    if (!fr.ok) return;
    expect(fr.xml).toContain('<cbc:EndpointID schemeID="9920">ESB12345678</cbc:EndpointID>');
    expect(fr.xml).toContain('<cbc:EndpointID schemeID="0002">303265045</cbc:EndpointID>');
    expect(fr.xml).toContain('<cac:PartyLegalEntity><cbc:RegistrationName>Théâtre de la Ville</cbc:RegistrationName><cbc:CompanyID schemeID="0002">303265045</cbc:CompanyID></cac:PartyLegalEntity>');

    // Explicit SIRET (14 digits -> 0009) and explicit Peppol override win
    const base = frenchDoc();
    const withSiret = buildUbl({
      ...base,
      payer: {
        ...base.payer,
        fiscal: { ...base.payer.fiscal!, siren: '30326504500018', peppol_endpoint: '0225:303265045_00001' },
      },
    });
    expect(withSiret.ok).toBe(true);
    if (!withSiret.ok) return;
    expect(withSiret.xml).toContain('<cbc:EndpointID schemeID="0225">303265045_00001</cbc:EndpointID>');
    expect(withSiret.xml).toContain('<cbc:CompanyID schemeID="0009">30326504500018</cbc:CompanyID>');
  });

  it('parses Peppol endpoints and resolves French company IDs cleanly', () => {
    expect(parsePeppolEndpoint('0002:403032650')).toEqual({ scheme: '0002', value: '403032650' });
    expect(parsePeppolEndpoint('bad')).toBeNull();
    expect(resolveFrenchCompanyId({ siren: '403032650', taxId: 'FR40303265045', country: 'FR' })).toEqual({
      scheme: '0002',
      value: '403032650',
    });
    expect(resolvePeppolEndpoint({ peppolEndpoint: null, siren: null, taxId: 'B12345678', country: 'ES' })).toEqual({
      scheme: '9920',
      value: 'ESB12345678',
    });
  });

  it('fiscal schemas validate and normalize SIREN, Peppol endpoint, and DIR3 codes', () => {
    const ok = v.safeParse(ReceiverFiscalSchema, {
      legal_name: 'Ayuntamiento',
      siren: '403 032 650-00018',
      peppol_endpoint: ' 0009:40303265000018 ',
      dir3_accounting_office: ' l01080193 ',
      dir3_managing_body: '',
      dir3_processing_unit: null,
    });
    expect(ok.success).toBe(true);
    if (ok.success) {
      expect(ok.output.siren).toBe('40303265000018');
      expect(ok.output.peppol_endpoint).toBe('0009:40303265000018');
      expect(ok.output.dir3_accounting_office).toBe('L01080193');
    }

    expect(v.safeParse(ReceiverFiscalSchema, { legal_name: 'X', siren: '12345' }).success).toBe(false);
    expect(v.safeParse(ReceiverFiscalSchema, { legal_name: 'X', peppol_endpoint: 'no-scheme' }).success).toBe(false);
    expect(v.safeParse(ReceiverFiscalSchema, { legal_name: 'X', dir3_accounting_office: 'L01-BAD!' }).success).toBe(false);
    expect(v.safeParse(IssuerFiscalSchema, { legal_name: 'Cia', siren: '403032650', peppol_endpoint: '0002:403032650' }).success).toBe(true);
  });
});

