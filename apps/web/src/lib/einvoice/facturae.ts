/**
 * Facturae 3.2.2 (resolución de 25-7-2017): la factura electrónica que piden
 * FACe y los puntos de las comunidades (e-FACT en Cataluña) a quien factura a
 * una administración, un teatro o un festival públicos. ADR-271.
 *
 * Zerø Tour genera el fichero sin firmar: FACe pide firma XAdES, que se pone con
 * AutoFirma (o, más adelante, el proveedor). Cuando el comprador guarda sus
 * códigos DIR3 (oficina contable 01, órgano gestor 02, unidad tramitadora 03),
 * se escriben en `AdministrativeCentres` del `BuyerParty` según el XSD 3.2.2.
 *
 * Validado contra el XSD oficial (`facturae.test.ts` comprueba la estructura;
 * la validación con xmllint está en el fichero del carril).
 */

import { dec, eInvoice, iso3, splitNumber, xmlEscape as x, type EInvoice, type EParty } from './common';
import type { ProformaDocument } from '$lib/proforma';

const NS = 'http://www.facturae.gob.es/formato/Versiones/Facturaev3_2_2.xml';

/** The closed list Facturae pairs with each reason code (ReasonDescriptionType). */
export const FACTURAE_REASONS: Record<string, string> = {
  '01': 'Número de la factura',
  '02': 'Serie de la factura',
  '03': 'Fecha expedición',
  '04': 'Nombre y apellidos/Razón Social-Emisor',
  '05': 'Nombre y apellidos/Razón Social-Receptor',
  '06': 'Identificación fiscal Emisor/obligado',
  '07': 'Identificación fiscal Receptor',
  '08': 'Domicilio Emisor/Obligado',
  '09': 'Domicilio Receptor',
  '10': 'Detalle Operación',
  '11': 'Porcentaje impositivo a aplicar',
  '12': 'Cuota tributaria a aplicar',
  '13': 'Fecha/Periodo a aplicar',
  '14': 'Clase de factura',
  '15': 'Literales legales',
  '16': 'Base imponible',
  '80': 'Cálculo de cuotas repercutidas',
  '81': 'Cálculo de cuotas retenidas',
  '82': 'Base imponible modificada por devolución de envases / embalajes',
  '83': 'Base imponible modificada por descuentos y bonificaciones',
  '84': 'Base imponible modificada por resolución firme, judicial o administrativa',
  '85': 'Base imponible modificada cuotas repercutidas no satisfechas. Auto de declaración de concurso',
};

/**
 * A legal person (company, association, public body: a CIF starts with a
 * letter other than X, Y, Z) or an individual (DNI or NIE). Abroad, a legal
 * person unless it reads like a Spanish DNI/NIE.
 */
export function personType(taxId: string): 'J' | 'F' {
  const id = taxId.replace(/^ES/, '');
  return /^(\d{8}[A-Z]|[XYZKLM]\d{7}[A-Z])$/.test(id) ? 'F' : 'J';
}

function residence(country: string): 'R' | 'U' | 'E' {
  if (country === 'ES') return 'R';
  return ['AT', 'BE', 'BG', 'CY', 'CZ', 'DE', 'DK', 'EE', 'FI', 'FR', 'GR', 'HR', 'HU', 'IE', 'IT', 'LT', 'LU', 'LV', 'MT', 'NL', 'PL', 'PT', 'RO', 'SE', 'SI', 'SK'].includes(country) ? 'U' : 'E';
}

/**
 * The tax id as Facturae writes it: a Spanish resident (`R`) bare
 * («B12345678»: FACe and e-FACT check it against the census without the
 * prefix); anybody else with their country's («FR40303265045»).
 */
export function facturaeTaxId(p: Pick<EParty, 'taxId' | 'country'>): string {
  if (p.country === 'ES') return p.taxId.replace(/^ES(?=[0-9A-Z]{9}$)/, '');
  const prefix = p.country === 'GR' ? 'EL' : p.country;
  return p.taxId.startsWith(prefix) ? p.taxId : `${prefix}${p.taxId}`;
}
const prefixedId = facturaeTaxId;

function address(p: EParty): string {
  const code = iso3(p.country) ?? 'ESP';
  if (p.country === 'ES') {
    return `<AddressInSpain><Address>${x(p.address)}</Address><PostCode>${x(p.postalCode)}</PostCode><Town>${x(p.city)}</Town><Province>${x(p.region ?? p.city)}</Province><CountryCode>${code}</CountryCode></AddressInSpain>`;
  }
  return `<OverseasAddress><Address>${x(p.address)}</Address><PostCodeAndTown>${x(`${p.postalCode} ${p.city}`.trim())}</PostCodeAndTown><Province>${x(p.region ?? p.city)}</Province><CountryCode>${code}</CountryCode></OverseasAddress>`;
}

function administrativeCentres(p: EParty): string {
  if (!p.dir3) return '';
  const entries: [string, string, string][] = [];
  if (p.dir3.accountingOffice) entries.push([p.dir3.accountingOffice, '01', 'Oficina Contable']);
  if (p.dir3.managingBody) entries.push([p.dir3.managingBody, '02', 'Órgano Gestor']);
  if (p.dir3.processingUnit) entries.push([p.dir3.processingUnit, '03', 'Unidad Tramitadora']);
  if (entries.length === 0) return '';
  const addr = address(p);
  return `<AdministrativeCentres>${entries
    .map(
      ([code, role, desc]) =>
        `<AdministrativeCentre><CentreCode>${x(code)}</CentreCode><RoleTypeCode>${role}</RoleTypeCode>${addr}<CentreDescription>${x(desc)}</CentreDescription></AdministrativeCentre>`,
    )
    .join('')}</AdministrativeCentres>`;
}

function partyXml(tag: 'SellerParty' | 'BuyerParty', p: EParty): string {
  const type = personType(p.taxId);
  const tax = `<TaxIdentification><PersonTypeCode>${type}</PersonTypeCode><ResidenceTypeCode>${residence(p.country)}</ResidenceTypeCode><TaxIdentificationNumber>${x(prefixedId(p))}</TaxIdentificationNumber></TaxIdentification>`;
  const centres = tag === 'BuyerParty' ? administrativeCentres(p) : '';
  if (type === 'J') {
    return `<${tag}>${tax}${centres}<LegalEntity><CorporateName>${x(p.name)}</CorporateName>${address(p)}</LegalEntity></${tag}>`;
  }
  // An individual: Zerø Tour keeps one name; the first word is the name, the rest the surnames.
  const [first, ...rest] = p.name.split(/\s+/);
  return `<${tag}>${tax}${centres}<Individual><Name>${x(first ?? p.name)}</Name><FirstSurname>${x(rest.join(' ') || first || p.name)}</FirstSurname>${address(p)}</Individual></${tag}>`;
}

function taxesOutputs(e: EInvoice, base: number): string {
  const lines = e.taxes.vat.length > 0 ? e.taxes.vat : [{ rate: 0, base, amount: 0, exemptReason: null }];
  return `<TaxesOutputs>${lines
    .map(
      (t) =>
        `<Tax><TaxTypeCode>01</TaxTypeCode><TaxRate>${dec(t.rate)}</TaxRate><TaxableBase><TotalAmount>${dec(base)}</TotalAmount></TaxableBase><TaxAmount><TotalAmount>${dec((t.amount * base) / (t.base || base || 1))}</TotalAmount></TaxAmount></Tax>`,
    )
    .join('')}</TaxesOutputs>`;
}

function taxesWithheld(e: EInvoice, base: number): string {
  if (e.taxes.withheld.length === 0) return '';
  return `<TaxesWithheld>${e.taxes.withheld
    .map(
      (t) =>
        `<Tax><TaxTypeCode>04</TaxTypeCode><TaxRate>${dec(t.rate)}</TaxRate><TaxableBase><TotalAmount>${dec(base)}</TotalAmount></TaxableBase><TaxAmount><TotalAmount>${dec((t.amount * base) / (t.base || base || 1))}</TotalAmount></TaxAmount></Tax>`,
    )
    .join('')}</TaxesWithheld>`;
}

function corrective(doc: ProformaDocument): string {
  const r = doc.rectifies;
  if (!r) return '';
  const orig = splitNumber(r.number ?? '');
  const method = r.mode === 'substitution' ? '01' : '02';
  const methodText = r.mode === 'substitution' ? 'Rectificación íntegra' : 'Rectificación por diferencias';
  const code = FACTURAE_REASONS[r.subject] ? r.subject : '16';
  return `<Corrective><InvoiceNumber>${x(orig.seq)}</InvoiceNumber>${orig.series ? `<InvoiceSeriesCode>${x(orig.series)}</InvoiceSeriesCode>` : ''}<ReasonCode>${code}</ReasonCode><ReasonDescription>${x(FACTURAE_REASONS[code]!)}</ReasonDescription><TaxPeriod><StartDate>${r.issued_on}</StartDate><EndDate>${r.issued_on}</EndDate></TaxPeriod><CorrectionMethod>${method}</CorrectionMethod><CorrectionMethodDescription>${methodText}</CorrectionMethodDescription><AdditionalReasonDescription>${x(r.reason.slice(0, 2500))}</AdditionalReasonDescription><InvoiceIssueDate>${r.issued_on}</InvoiceIssueDate></Corrective>`;
}

export type FacturaeResult = { ok: true; xml: string; filename: string } | { ok: false; reason: 'draft' | 'proforma' | 'seller' | 'buyer' };

/** The Facturae file of an issued factura or rectificativa. */
export function buildFacturae(doc: ProformaDocument): FacturaeResult {
  const e = eInvoice(doc);
  if (typeof e === 'string') return { ok: false, reason: e };
  const { series, seq } = splitNumber(e.number);
  const t = e.taxes;
  const cur = x(doc.currency);
  const total = dec(t.payable);
  const lines = doc.lines
    .map((l) => {
      return `<InvoiceLine><ItemDescription>${x(l.description.slice(0, 2500))}</ItemDescription><Quantity>${l.quantity}</Quantity><UnitOfMeasure>01</UnitOfMeasure><UnitPriceWithoutTax>${dec(l.unit_amount)}</UnitPriceWithoutTax><TotalCost>${dec(l.line_total)}</TotalCost><GrossAmount>${dec(l.line_total)}</GrossAmount>${taxesWithheld(e, l.line_total)}${taxesOutputs(e, l.line_total)}</InvoiceLine>`;
    })
    .join('');
  const iban = doc.issuer.fiscal?.iban?.replace(/\s+/g, '');
  // A credit note gives back: no instalment to pay into the issuer's account.
  const payment = iban && t.payable > 0
    ? `<PaymentDetails><Installment><InstallmentDueDate>${doc.due_on ?? doc.issued_on}</InstallmentDueDate><InstallmentAmount>${total}</InstallmentAmount><PaymentMeans>04</PaymentMeans><AccountToBeCredited><IBAN>${x(iban)}</IBAN></AccountToBeCredited></Installment></PaymentDetails>`
    : '';
  const literals = t.vat.filter((v) => v.exemptReason).map((v) => `<LegalReference>${x(v.exemptReason!)}</LegalReference>`);
  const legal = literals.length > 0 ? `<LegalLiterals>${literals.join('')}</LegalLiterals>` : '';
  const operation = doc.operation_date && doc.operation_date !== doc.issued_on ? `<OperationDate>${doc.operation_date}</OperationDate>` : '';

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<fe:Facturae xmlns:fe="${NS}" xmlns:ds="http://www.w3.org/2000/09/xmldsig#"><FileHeader><SchemaVersion>3.2.2</SchemaVersion><Modality>I</Modality><InvoiceIssuerType>EM</InvoiceIssuerType><Batch><BatchIdentifier>${x(`${prefixedId(e.seller)}${e.number}`.replace(/\s+/g, '').slice(0, 70))}</BatchIdentifier><InvoicesCount>1</InvoicesCount><TotalInvoicesAmount><TotalAmount>${total}</TotalAmount></TotalInvoicesAmount><TotalOutstandingAmount><TotalAmount>${total}</TotalAmount></TotalOutstandingAmount><TotalExecutableAmount><TotalAmount>${total}</TotalAmount></TotalExecutableAmount><InvoiceCurrencyCode>${cur}</InvoiceCurrencyCode></Batch></FileHeader><Parties>${partyXml('SellerParty', e.seller)}${partyXml('BuyerParty', e.buyer)}</Parties><Invoices><Invoice><InvoiceHeader><InvoiceNumber>${x(seq)}</InvoiceNumber>${series ? `<InvoiceSeriesCode>${x(series)}</InvoiceSeriesCode>` : ''}<InvoiceDocumentType>FC</InvoiceDocumentType><InvoiceClass>${doc.doc_type === 'rectificativa' ? 'OR' : 'OO'}</InvoiceClass>${corrective(doc)}</InvoiceHeader><InvoiceIssueData><IssueDate>${doc.issued_on}</IssueDate>${operation}<InvoiceCurrencyCode>${cur}</InvoiceCurrencyCode><TaxCurrencyCode>${cur}</TaxCurrencyCode><LanguageName>es</LanguageName></InvoiceIssueData>${taxesOutputs(e, t.base)}${taxesWithheld(e, t.base)}<InvoiceTotals><TotalGrossAmount>${dec(t.base)}</TotalGrossAmount><TotalGrossAmountBeforeTaxes>${dec(t.base)}</TotalGrossAmountBeforeTaxes><TotalTaxOutputs>${dec(t.vatTotal)}</TotalTaxOutputs><TotalTaxesWithheld>${dec(t.withheldTotal)}</TotalTaxesWithheld><InvoiceTotal>${total}</InvoiceTotal><TotalOutstandingAmount>${total}</TotalOutstandingAmount><TotalExecutableAmount>${total}</TotalExecutableAmount></InvoiceTotals><Items>${lines}</Items>${payment}${legal}</Invoice></Invoices></fe:Facturae>
`;
  return { ok: true, xml, filename: `${e.number.replace(/[^0-9A-Za-z-]+/g, '_')}-facturae.xml` };
}
