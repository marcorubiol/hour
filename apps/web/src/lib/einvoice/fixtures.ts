/** Sample documents for the e-invoice tests: a domestic invoice, a French client, a credit note. */
import { REVERSE_CHARGE_REASON, type ProformaDocument } from '$lib/proforma';

const issuer = {
  legal_name: 'Cia Demo SL', tax_id: 'B12345678', address_line_1: 'Carrer Gran 1', address_line_2: null,
  postal_code: '08001', city: 'Barcelona', region: 'Barcelona', country: 'Espanya', iban: 'ES91 2100 0418 4502 0005 1332', swift_bic: null,
};
export const theatre = {
  legal_name: 'Ajuntament de Girona', tax_id: 'P1708500B', address_line_1: 'Plaça del Vi 1', address_line_2: null,
  postal_code: '17004', city: 'Girona', region: 'Girona', country: 'ES', iban: null, swift_bic: null,
};
const french = { ...theatre, legal_name: 'Théâtre de la Ville', tax_id: 'FR40303265045', address_line_1: '2 place du Châtelet', postal_code: '75004', city: 'Paris', region: null, country: 'France' };

export function sampleDoc(over: Partial<ProformaDocument> = {}): ProformaDocument {
  return {
    id: 'inv-1', doc_type: 'factura', number: 'FAC 2026-0014', status: 'issued', issued_on: '2026-11-28',
    operation_date: '2026-11-22', country: 'ES', rectifies: null, due_on: '2026-12-28', payment_condition: 'A 30 días',
    notes: null, currency: 'EUR', subtotal: 2400, total: 2544, project: { name: 'Vol Ras' }, workspace_slug: 'cia-demo', workspace_id: null,
    payer_organization_id: 'org-1',
    issuer: { state: 'ok', name: 'Cia Demo', fiscal: issuer },
    payer: { state: 'ok', name: 'Girona', fiscal: theatre },
    lines: [{ description: 'Vol Ras — Teatre Municipal, Girona — 2026-11-22', quantity: 1, unit_amount: 2400, line_total: 2400 }],
    tax_lines: [
      { id: 't1', label: 'IVA', kind: 'add', rate_pct: 21, base_amount: 2400, amount: 504, exempt_reason: null, ordinal: 0 },
      { id: 't2', label: 'IRPF', kind: 'withhold', rate_pct: 15, base_amount: 2400, amount: -360, exempt_reason: null, ordinal: 1 },
    ],
    ...over,
  };
}

export const frenchDoc = (): ProformaDocument =>
  sampleDoc({
    payer: { state: 'ok', name: 'TdV', fiscal: french },
    total: 2400,
    tax_lines: [{ id: 't1', label: 'IVA', kind: 'exempt', rate_pct: 0, base_amount: 2400, amount: 0, exempt_reason: REVERSE_CHARGE_REASON, ordinal: 0 }],
  });

export const creditDoc = (): ProformaDocument =>
  sampleDoc({
    doc_type: 'rectificativa', number: 'REC 2026-0001', subtotal: -2400, total: -2544,
    rectifies: { id: 'inv-0', number: 'FAC 2026-0012', issued_on: '2026-10-30', mode: 'difference', code: 'R1', subject: '16', reason: 'El bolo se anuló' },
    lines: [{ description: 'Vol Ras', quantity: 1, unit_amount: -2400, line_total: -2400 }],
    tax_lines: [
      { id: 't1', label: 'IVA', kind: 'add', rate_pct: 21, base_amount: -2400, amount: -504, exempt_reason: null, ordinal: 0 },
      { id: 't2', label: 'IRPF', kind: 'withhold', rate_pct: 15, base_amount: -2400, amount: 360, exempt_reason: null, ordinal: 1 },
    ],
  });

