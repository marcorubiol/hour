/**
 * UBL 2.1 con el modelo semántico europeo EN 16931 (ADR-271): la sintaxis que
 * usa la solución pública de la AEAT para la factura electrónica B2B (desde el
 * 6-10-2028 para una compañía pequeña) y una de las tres que acepta la
 * plataforma francesa. Una compañía española sin establecimiento en Francia no
 * entra en la e-factura francesa (el teatro autoliquida y declara), pero un
 * teatro francés puede pedirla: este fichero es el que se le manda.
 *
 * Una factura es `Invoice` (380). Una rectificativa que resta (por diferencias,
 * en negativo) es `CreditNote` (381) con las cifras en positivo; una que suma
 * o sustituye es `Invoice` con el tipo 384 (factura corregida). Las dos llevan
 * la referencia a la original (`BillingReference`, BT-25).
 *
 * Validado contra los XSD de OASIS UBL 2.1 (xmllint, en el fichero del carril);
 * las reglas Schematron de EN 16931 no se han pasado [pendiente].
 */

import {
  dec,
  eInvoice,
  resolveFrenchCompanyId,
  resolvePeppolEndpoint,
  xmlEscape as x,
  type EInvoice,
  type EParty,
} from './common';
import type { ProformaDocument } from '$lib/proforma';

const CUSTOMIZATION = 'urn:cen.eu:en16931:2017';

/** VAT category (UNCL5305): standard, zero, exempt, reverse charge. */
function category(rate: number, exemptReason: string | null, e: EInvoice): string {
  if (exemptReason) return e.intraEu ? 'AE' : 'E';
  return rate > 0 ? 'S' : 'Z';
}

function vatId(p: EParty): string {
  const prefix = p.country === 'GR' ? 'EL' : p.country;
  return p.taxId.startsWith(prefix) ? p.taxId : `${prefix}${p.taxId}`;
}

function partyXml(tag: 'AccountingSupplierParty' | 'AccountingCustomerParty', p: EParty): string {
  const endpoint = resolvePeppolEndpoint(p);
  const endpointXml = endpoint
    ? `<cbc:EndpointID schemeID="${x(endpoint.scheme)}">${x(endpoint.value)}</cbc:EndpointID>`
    : '';
  const frId = resolveFrenchCompanyId(p);
  const legalCompanyId = frId
    ? `<cbc:CompanyID schemeID="${frId.scheme}">${x(frId.value)}</cbc:CompanyID>`
    : `<cbc:CompanyID>${x(p.taxId)}</cbc:CompanyID>`;
  return `<cac:${tag}><cac:Party>${endpointXml}<cac:PostalAddress>${p.address ? `<cbc:StreetName>${x(p.address)}</cbc:StreetName>` : ''}${p.city ? `<cbc:CityName>${x(p.city)}</cbc:CityName>` : ''}${p.postalCode ? `<cbc:PostalZone>${x(p.postalCode)}</cbc:PostalZone>` : ''}${p.region ? `<cbc:CountrySubentity>${x(p.region)}</cbc:CountrySubentity>` : ''}<cac:Country><cbc:IdentificationCode>${p.country}</cbc:IdentificationCode></cac:Country></cac:PostalAddress><cac:PartyTaxScheme><cbc:CompanyID>${x(vatId(p))}</cbc:CompanyID><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:PartyTaxScheme><cac:PartyLegalEntity><cbc:RegistrationName>${x(p.name)}</cbc:RegistrationName>${legalCompanyId}</cac:PartyLegalEntity></cac:Party></cac:${tag}>`;
}

export type UblResult = { ok: true; xml: string; filename: string } | { ok: false; reason: 'draft' | 'proforma' | 'seller' | 'buyer' };

/** The UBL file of an issued factura or rectificativa. */
export function buildUbl(doc: ProformaDocument): UblResult {
  const e = eInvoice(doc);
  if (typeof e === 'string') return { ok: false, reason: e };
  const t = e.taxes;
  const credit = doc.doc_type === 'rectificativa' && t.payable < 0;
  // A credit note states its amounts positive: the document type carries the sign.
  const k = credit ? -1 : 1;
  const root = credit ? 'CreditNote' : 'Invoice';
  const ns = credit ? 'urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2' : 'urn:oasis:names:specification:ubl:schema:xsd:Invoice-2';
  const typeCode = credit ? '381' : doc.doc_type === 'rectificativa' ? '384' : '380';
  const cur = x(doc.currency);
  const amt = (n: number) => `currencyID="${cur}">${dec(n * k)}`;

  const notes = [
    ...t.vat.filter((v) => v.exemptReason).map((v) => v.exemptReason!),
    ...(doc.rectifies ? [`${doc.rectifies.code}: ${doc.rectifies.reason}`] : []),
  ];
  const billingRef = doc.rectifies?.number
    ? `<cac:BillingReference><cac:InvoiceDocumentReference><cbc:ID>${x(doc.rectifies.number)}</cbc:ID><cbc:IssueDate>${doc.rectifies.issued_on}</cbc:IssueDate></cac:InvoiceDocumentReference></cac:BillingReference>`
    : '';
  const iban = doc.issuer.fiscal?.iban?.replace(/\s+/g, '');
  // A credit note gives back: the issuer's own account is not where it is paid.
  const payment = iban && !credit
    ? `<cac:PaymentMeans><cbc:PaymentMeansCode>58</cbc:PaymentMeansCode><cac:PayeeFinancialAccount><cbc:ID>${x(iban)}</cbc:ID></cac:PayeeFinancialAccount></cac:PaymentMeans>`
    : '';
  const terms = doc.payment_condition ? `<cac:PaymentTerms><cbc:Note>${x(doc.payment_condition)}</cbc:Note></cac:PaymentTerms>` : '';
  const delivery = doc.operation_date && doc.operation_date !== doc.issued_on
    ? `<cac:Delivery><cbc:ActualDeliveryDate>${doc.operation_date}</cbc:ActualDeliveryDate></cac:Delivery>`
    : '';

  // EN 16931 has no withholding (IRPF). An allowance would lower the VAT base,
  // which is wrong; so the withheld amount lowers what is payable through
  // PrepaidAmount (BT-113) and a note says what it is. Only Spanish invoices
  // to Spanish payers carry IRPF, and those have Facturae; the Spanish CIUS of
  // 2028 will say how it goes [pendiente].
  if (t.withheldTotal) notes.push(`IRPF retenido: ${dec(t.withheldTotal * k)} ${doc.currency}`);

  const vatLines = t.vat.length > 0 ? t.vat : [{ rate: 0, base: t.base, amount: 0, exemptReason: null }];
  const subtotals = vatLines
    .map((v) => {
      const cat = category(v.rate, v.exemptReason, e);
      // AE takes its code; an exempt line (E) says its reason in words: the
      // code VATEX-EU-O belongs to category O, never to E (EN 16931 rules).
      const reason = v.exemptReason
        ? `${e.intraEu ? '<cbc:TaxExemptionReasonCode>VATEX-EU-AE</cbc:TaxExemptionReasonCode>' : ''}<cbc:TaxExemptionReason>${x(v.exemptReason)}</cbc:TaxExemptionReason>`
        : '';
      return `<cac:TaxSubtotal><cbc:TaxableAmount ${amt(v.base)}</cbc:TaxableAmount><cbc:TaxAmount ${amt(v.amount)}</cbc:TaxAmount><cac:TaxCategory><cbc:ID>${cat}</cbc:ID><cbc:Percent>${dec(v.rate)}</cbc:Percent>${reason}<cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:TaxCategory></cac:TaxSubtotal>`;
    })
    .join('');
  const firstCat = category(vatLines[0]!.rate, vatLines[0]!.exemptReason, e);
  const qtyTag = credit ? 'CreditedQuantity' : 'InvoicedQuantity';
  const lineTag = credit ? 'CreditNoteLine' : 'InvoiceLine';
  const lines = doc.lines
    .map(
      (l, i) =>
        `<cac:${lineTag}><cbc:ID>${i + 1}</cbc:ID><cbc:${qtyTag} unitCode="C62">${l.quantity}</cbc:${qtyTag}><cbc:LineExtensionAmount ${amt(l.line_total)}</cbc:LineExtensionAmount><cac:Item><cbc:Name>${x(l.description.slice(0, 200))}</cbc:Name><cac:ClassifiedTaxCategory><cbc:ID>${firstCat}</cbc:ID><cbc:Percent>${dec(vatLines[0]!.rate)}</cbc:Percent><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:ClassifiedTaxCategory></cac:Item><cac:Price><cbc:PriceAmount ${amt(l.unit_amount)}</cbc:PriceAmount></cac:Price></cac:${lineTag}>`,
    )
    .join('');

  const typeTag = credit ? 'CreditNoteTypeCode' : 'InvoiceTypeCode';
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<${root} xmlns="${ns}" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2"><cbc:CustomizationID>${CUSTOMIZATION}</cbc:CustomizationID><cbc:ID>${x(e.number)}</cbc:ID><cbc:IssueDate>${doc.issued_on}</cbc:IssueDate>${!credit && (doc.due_on || (t.payable > 0 && !doc.payment_condition)) ? `<cbc:DueDate>${doc.due_on ?? doc.issued_on}</cbc:DueDate>` : ''}<cbc:${typeTag}>${typeCode}</cbc:${typeTag}>${notes.map((n) => `<cbc:Note>${x(n)}</cbc:Note>`).join('')}<cbc:DocumentCurrencyCode>${cur}</cbc:DocumentCurrencyCode>${billingRef}${partyXml('AccountingSupplierParty', e.seller)}${partyXml('AccountingCustomerParty', e.buyer)}${delivery}${payment}${terms}<cac:TaxTotal><cbc:TaxAmount ${amt(t.vatTotal)}</cbc:TaxAmount>${subtotals}</cac:TaxTotal><cac:LegalMonetaryTotal><cbc:LineExtensionAmount ${amt(t.base)}</cbc:LineExtensionAmount><cbc:TaxExclusiveAmount ${amt(t.base)}</cbc:TaxExclusiveAmount><cbc:TaxInclusiveAmount ${amt(t.grossTotal)}</cbc:TaxInclusiveAmount>${t.withheldTotal ? `<cbc:PrepaidAmount ${amt(t.withheldTotal)}</cbc:PrepaidAmount>` : ''}<cbc:PayableAmount ${amt(t.payable)}</cbc:PayableAmount></cac:LegalMonetaryTotal>${lines}</${root}>
`;
  return { ok: true, xml, filename: `${e.number.replace(/[^0-9A-Za-z-]+/g, '_')}-ubl.xml` };
}
