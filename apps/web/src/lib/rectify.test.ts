import { describe, expect, it } from 'vitest';
import { foldRectifications, rectifyBase, RECTIFY_INTENTS } from './rectify';
import type { MoneyInvoiceItem } from './money';

function inv(over: Partial<MoneyInvoiceItem>): MoneyInvoiceItem {
  return {
    id: 'a', workspace_id: 'w', project_id: 'p', payer_organization_id: null, payer_fiscal_identity_id: null,
    doc_type: 'factura', number: 'FAC 2026-0001', status: 'issued', issued_on: '2026-11-01', due_on: null,
    expected_on: null, payment_condition: null, subtotal: 1000, total: 1060, currency: 'EUR', country: 'ES',
    tax_lines: [
      { id: 'v', label: 'IVA', kind: 'add', rate_pct: 21, base_amount: 1000, amount: 210, ordinal: 0 },
      { id: 'i', label: 'IRPF', kind: 'withhold', rate_pct: 15, base_amount: 1000, amount: -150, ordinal: 1 },
    ],
    notes: null, paid_amount: 0, project: null, payer: null, lines: [{ bolo_id: 'b1' }], payments: [],
    ...over,
  };
}

const rect = (over: Partial<MoneyInvoiceItem>) =>
  inv({ id: 'r', doc_type: 'rectificativa', number: 'REC 2026-0001', rectifies_invoice_id: 'a', issued_on: '2026-11-10', lines: [{ bolo_id: 'b1' }], ...over });

describe('foldRectifications', () => {
  it('leaves an invoice without corrections as it is', () => {
    const a = inv({});
    expect(foldRectifications([a])).toEqual([a]);
  });

  it('a difference lowers what stands and the rectificativa goes inside', () => {
    const r = rect({
      rectification_mode: 'difference', subtotal: -200, total: -212,
      tax_lines: [
        { id: 'v2', label: 'IVA', kind: 'add', rate_pct: 21, base_amount: -200, amount: -42, ordinal: 0 },
        { id: 'i2', label: 'IRPF', kind: 'withhold', rate_pct: 15, base_amount: -200, amount: 30, ordinal: 1 },
      ],
    });
    const out = foldRectifications([r, inv({})]);
    expect(out).toHaveLength(1);
    expect(out[0]!.total).toBe(848);
    expect(out[0]!.subtotal).toBe(800);
    expect(out[0]!.printed_total).toBe(1060);
    expect(out[0]!.tax_lines.find((t) => t.kind === 'add')!.amount).toBe(168);
    expect(out[0]!.rectifications!.map((x) => x.id)).toEqual(['r']);
  });

  it('a cancelled function leaves nothing: the invoice reads cancelled, the bolo is to invoice again', () => {
    const r = rect({ rectification_mode: 'difference', subtotal: -1000, total: -1060, tax_lines: [] });
    expect(foldRectifications([inv({}), r])[0]!.status).toBe('cancelled');
  });

  it('a substitution replaces the figures; a draft one changes nothing yet', () => {
    const s = rect({ rectification_mode: 'substitution', subtotal: 1000, total: 1060 });
    const d = rect({ id: 'd', status: 'draft', rectification_mode: 'difference', subtotal: -1000, total: -1060 });
    const out = foldRectifications([inv({}), s, d]);
    expect(out[0]!.total).toBe(1060);
    expect(out[0]!.status).toBe('issued');
    expect(out[0]!.rectifications).toHaveLength(2);
  });

  it('collected enough for what stands reads paid', () => {
    const r = rect({ rectification_mode: 'difference', subtotal: -500, total: -530, tax_lines: [] });
    expect(foldRectifications([inv({ paid_amount: 530 }), r])[0]!.status).toBe('paid');
  });

  it('a rectificativa of a rectificativa folds into the first invoice; an orphan stays alone', () => {
    const r1 = rect({ rectification_mode: 'difference', subtotal: -100, total: -106, tax_lines: [] });
    const r2 = rect({ id: 'r2', rectifies_invoice_id: 'r', rectification_mode: 'difference', subtotal: -100, total: -106, tax_lines: [], issued_on: '2026-11-11' });
    const orphan = rect({ id: 'o', rectifies_invoice_id: 'missing' });
    const out = foldRectifications([inv({}), r1, r2, orphan]);
    expect(out.map((x) => x.id)).toEqual(['a', 'o']);
    expect(out[0]!.total).toBe(848);
  });
});

describe('rectify intents', () => {
  it('maps what the person means to the law', () => {
    expect(RECTIFY_INTENTS.cancel).toMatchObject({ mode: 'difference', code: 'R1', subject: '16' });
    expect(RECTIFY_INTENTS.client).toMatchObject({ mode: 'substitution', subject: '07' });
  });
  it('the base sent to the base: what it should say, never a difference', () => {
    expect(rectifyBase('cancel', null)).toBe(0);
    expect(rectifyBase('client', 5)).toBeNull();
    expect(rectifyBase('amount', 800)).toBe(800);
    expect(rectifyBase('amount', -1)).toBe('invalid');
    expect(rectifyBase('other', null)).toBe('invalid');
  });

  it('two rectificativas in a row read what stands, as the base computes it', () => {
    const d1 = rect({ rectification_mode: 'difference', subtotal: -500, total: -530, tax_lines: [] });
    const d2 = rect({ id: 'r2', rectification_mode: 'difference', subtotal: -500, total: -530, tax_lines: [], issued_on: '2026-11-11', number: 'REC 2026-0002' });
    // 1.000 − 500 − 500: the dialog opens on 0, and «era 0» is a cancel, not −1.000.
    expect(foldRectifications([inv({}), d1, d2])[0]!.subtotal).toBe(0);
  });
});
