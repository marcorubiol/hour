/**
 * Rectificativas en Cuentas (ADR-271). Una factura emitida no se toca: se
 * corrige con otra factura que dice a cuál corrige. Dos piezas:
 *
 *   · `RECTIFY_INTENTS`: lo que la persona elige («ha cambiado el importe»,
 *     «no se hizo», «datos del cliente», «otro error») y cómo se traduce a la
 *     ley: el modo (por diferencias o por sustitución), el código de
 *     Verifactu (R1, R4) y qué se corrige en Facturae (16 la base, 07 el NIF
 *     del receptor, 10 el detalle).
 *   · `foldRectifications`: la lista de facturas con cada rectificativa dentro
 *     de su original, y la original con lo que queda después de las
 *     rectificativas emitidas. Así Cuentas cuenta una vez: por cobrar, el
 *     cobro y el bolo leen la original con su cifra viva.
 */

import type { InvoiceTaxLine, MoneyInvoiceItem } from '$lib/money';

export type RectifyIntent = 'amount' | 'cancel' | 'client' | 'other';

export interface RectifyPlan {
  mode: 'difference' | 'substitution';
  code: 'R1' | 'R4';
  subject: string;
  /** The intent asks for the corrected base («el caché era»); else it is fixed. */
  asksAmount: boolean;
}

export const RECTIFY_INTENTS: Record<RectifyIntent, RectifyPlan> = {
  // The price changed after the fact (a discount, a fee agreed lower): art. 80.Dos LIVA.
  amount: { mode: 'difference', code: 'R1', subject: '16', asksAmount: true },
  // The function did not happen: everything back, by difference.
  cancel: { mode: 'difference', code: 'R1', subject: '16', asksAmount: false },
  // A wrong NIF, name or address of the client: the whole invoice again, corrected.
  client: { mode: 'substitution', code: 'R1', subject: '07', asksAmount: false },
  // Anything else: substitute, with the base it should have had.
  other: { mode: 'substitution', code: 'R4', subject: '10', asksAmount: true },
};

/**
 * The base sent to `create_rectificativa`: what the invoice should say. The
 * base computes the difference against what stands (the original and the
 * rectificativas already issued), so the screen never subtracts. `null` for a
 * data correction keeps what stands; `'invalid'` when the typed amount is not
 * one.
 */
export function rectifyBase(intent: RectifyIntent, typed: number | null): number | null | 'invalid' {
  if (intent === 'cancel') return 0;
  if (intent === 'client') return null;
  return typed === null || !Number.isFinite(typed) || typed < 0 ? 'invalid' : typed;
}

const LIVE = new Set(['issued', 'paid']);

function sumTaxes(a: readonly InvoiceTaxLine[], b: readonly InvoiceTaxLine[]): InvoiceTaxLine[] {
  const out = a.map((t) => ({ ...t }));
  for (const t of b) {
    const same = out.find((x) => x.kind === t.kind && x.rate_pct === t.rate_pct && x.label === t.label);
    if (same) {
      same.amount = Math.round((same.amount + t.amount) * 100) / 100;
      same.base_amount = Math.round((same.base_amount + t.base_amount) * 100) / 100;
    } else out.push({ ...t });
  }
  return out;
}

/**
 * Each rectificativa inside the invoice it corrects (following a chain to the
 * first invoice), and that invoice with what stands: a substitution replaces
 * its figures, a difference adds to them. Only issued rectificativas count; a
 * draft one is listed but changes nothing yet. An invoice left at nothing and
 * never collected reads as cancelled (the bolo is to invoice again); one
 * whose collected payments cover what stands reads as paid. A rectificativa
 * whose original is not in the list stays on its own.
 */
export function foldRectifications(items: readonly MoneyInvoiceItem[]): MoneyInvoiceItem[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  const rootOf = (inv: MoneyInvoiceItem): MoneyInvoiceItem | null => {
    let cur = inv;
    for (let hops = 0; hops < 20 && cur.doc_type === 'rectificativa' && cur.rectifies_invoice_id; hops++) {
      const up = byId.get(cur.rectifies_invoice_id);
      if (!up) return null;
      cur = up;
    }
    return cur.doc_type === 'rectificativa' ? null : cur;
  };

  const children = new Map<string, MoneyInvoiceItem[]>();
  const orphans: MoneyInvoiceItem[] = [];
  for (const inv of items) {
    if (inv.doc_type !== 'rectificativa') continue;
    const root = rootOf(inv);
    if (!root) {
      orphans.push(inv);
      continue;
    }
    children.set(root.id, [...(children.get(root.id) ?? []), inv]);
  }

  const out: MoneyInvoiceItem[] = [];
  for (const inv of items) {
    if (inv.doc_type === 'rectificativa') continue;
    const rects = (children.get(inv.id) ?? []).sort(
      (a, b) => (a.issued_on ?? '').localeCompare(b.issued_on ?? '') || (a.number ?? '').localeCompare(b.number ?? ''),
    );
    if (rects.length === 0) {
      out.push(inv);
      continue;
    }
    let subtotal = Number(inv.subtotal);
    let total = Number(inv.total);
    let taxes = inv.tax_lines;
    for (const r of rects) {
      if (!LIVE.has(r.status)) continue;
      if (r.rectification_mode === 'substitution') {
        subtotal = Number(r.subtotal);
        total = Number(r.total);
        taxes = r.tax_lines;
      } else {
        subtotal = Math.round((subtotal + Number(r.subtotal)) * 100) / 100;
        total = Math.round((total + Number(r.total)) * 100) / 100;
        taxes = sumTaxes(taxes, r.tax_lines);
      }
    }
    const paid = Number(inv.paid_amount);
    let status = inv.status;
    if (LIVE.has(inv.status)) {
      if (total === 0 && paid === 0) status = 'cancelled';
      else if (paid >= total) status = 'paid';
      else status = 'issued';
    }
    out.push({
      ...inv,
      status,
      printed_subtotal: Number(inv.subtotal),
      printed_total: Number(inv.total),
      subtotal,
      total,
      tax_lines: taxes,
      rectifications: rects,
    });
  }
  return [...out, ...orphans];
}
