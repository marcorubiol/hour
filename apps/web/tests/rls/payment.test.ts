import { beforeAll, describe, expect, test } from 'vitest';
import {
  envReady,
  limitedEnvReady,
  login,
  pgGet,
  pgPatch,
  pgRpc,
  requireEnv,
  requireLimitedEnv,
} from './_helpers';

const RUN_TAG = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

type MoneyBolo = {
  id: string;
  fee_amount: number | null;
  fee_currency: string | null;
  project: { name: string; slug: string } | null;
};

type InvoiceRow = {
  id: string;
  status: string;
  total: number;
};

type PaymentRow = {
  id: string;
  invoice_id: string;
  amount: number;
};

describe.skipIf(!envReady())('payment RLS + derived invoice status', () => {
  let jwt = '';

  beforeAll(async () => {
    const env = requireEnv();
    jwt = await login(env.email, env.password);
  });

  test('anon cannot execute payment mutation RPCs', async () => {
    const create = await pgRpc('create_payment', null, {
      p_invoice_id: '00000000-0000-0000-0000-000000000001',
      p_amount: 1,
    });
    const remove = await pgRpc('delete_payment', null, {
      p_payment_id: '00000000-0000-0000-0000-000000000001',
    });

    expect([401, 403, 404]).toContain(create.status);
    expect([401, 403, 404]).toContain(remove.status);
  });

  test('payments derive paid, soft-delete derives issued, and a non-editor is denied', async () => {
    const listed = await pgRpc<MoneyBolo[]>('list_money_bolos', jwt, {
      p_project_ids: null,
      p_workspace_ids: null,
      p_line_ids: null,
      p_from: null,
      p_to: null,
      p_limit: 500,
    });
    expect(listed.status).toBe(200);
    const bolo = listed.data?.find(
      (item) => item.project?.slug === 'zzz-e2e-collab',
    );
    expect(bolo).toBeTruthy();
    if (!bolo) throw new Error('Missing ZZZ e2e collab fixture bolo');

    const originalFee = bolo.fee_amount;
    let invoice: InvoiceRow | null = null;
    const paymentIds: string[] = [];
    try {
      if (originalFee === null) {
        const prepared = await pgRpc<MoneyBolo>('update_bolo_fee', jwt, {
          p_bolo_id: bolo.id,
          p_fee_amount: 100,
          p_fee_currency: bolo.fee_currency ?? 'EUR',
        });
        expect(prepared.status).toBe(200);
      }

      const createdInvoice = await pgRpc<InvoiceRow>('create_invoice_from_bolo', jwt, {
        p_bolo_id: bolo.id,
        p_tax_lines: [],
        // No free-text number: a correlative comes from the series via
        // issue_invoice (hardening 2026-07-24), and a draft carrying a
        // hand-written number can never be issued (immutability trigger).
        p_number: null,
        // Proforma so it is issuable here: with invoicing_mode unset the RPC
        // derives 'factura', which needs issuer + payer fiscal identities.
        // Factura issuance is money-v3.test.ts's job; this test only needs an
        // issued invoice so payments are allowed against it.
        p_doc_type: 'proforma',
        p_due_on: null,
        p_notes: null,
        p_expected_on: null,
        p_payment_condition: null,
        // Sin `p_payer_person_id`: ADR-102 fase 4 (20261013100000) lo retiró.
      });
      expect(createdInvoice.status).toBe(200);
      invoice = createdInvoice.data;
      expect(invoice?.id).toBeTruthy();
      if (!invoice) throw new Error('Invoice RPC returned no row');

      const draftPayment = await pgRpc('create_payment', jwt, {
        p_invoice_id: invoice.id,
        p_amount: 1,
        p_received_on: new Date().toISOString().slice(0, 10),
        p_method: 'transfer',
      });
      expect(draftPayment.status).toBe(400);

      // Issue through the RPC: direct UPDATE on invoice was revoked in the
      // 2026-07-24 hardening pass, so this is now the only path — and the one
      // that assigns a real correlative and freezes the fiscal snapshots.
      const issued = await pgRpc<InvoiceRow>('issue_invoice', jwt, {
        p_invoice_id: invoice.id,
      });
      expect(issued.status).toBe(200);
      expect(issued.data?.status).toBe('issued');

      // `paid` stays derived from payments — update_invoice refuses to set it
      // by hand, and the direct PATCH that used to be checked here is gone.
      const manualPaid = await pgRpc('update_invoice', jwt, {
        p_invoice_id: invoice.id,
        p_patch: { status: 'paid' },
      });
      expect(manualPaid.status).toBeGreaterThanOrEqual(400);

      const directPaid = await pgPatch<InvoiceRow>(
        'invoice',
        jwt,
        { status: 'paid' },
        new URLSearchParams({ id: `eq.${invoice.id}`, select: 'id,status,total' }),
      );
      expect([401, 403]).toContain(directPaid.status);

      if (limitedEnvReady()) {
        const limited = requireLimitedEnv();
        const limitedJwt = await login(limited.email, limited.password);
        const denied = await pgRpc('create_payment', limitedJwt, {
          p_invoice_id: invoice.id,
          p_amount: 1,
          p_received_on: new Date().toISOString().slice(0, 10),
          p_method: 'transfer',
        });
        expect(denied.status).toBe(403);
      }

      const half = Number(invoice.total) / 2;
      const first = await pgRpc<PaymentRow>('create_payment', jwt, {
        p_invoice_id: invoice.id,
        p_amount: half,
        p_received_on: new Date().toISOString().slice(0, 10),
        p_method: 'transfer',
        p_reference: `advance-${RUN_TAG}`,
        p_notes: null,
      });
      expect(first.status).toBe(200);
      expect(first.data?.id).toBeTruthy();
      if (first.data) paymentIds.push(first.data.id);

      let status = await pgGet<InvoiceRow>(
        'invoice',
        jwt,
        new URLSearchParams({ id: `eq.${invoice.id}`, select: 'id,status,total' }),
      );
      expect(status.rows[0]?.status).toBe('issued');

      const second = await pgRpc<PaymentRow>('create_payment', jwt, {
        p_invoice_id: invoice.id,
        p_amount: Number(invoice.total) - half,
        p_received_on: new Date().toISOString().slice(0, 10),
        p_method: 'transfer',
        p_reference: `rest-${RUN_TAG}`,
        p_notes: null,
      });
      expect(second.status).toBe(200);
      expect(second.data?.id).toBeTruthy();
      if (second.data) paymentIds.push(second.data.id);

      status = await pgGet<InvoiceRow>(
        'invoice',
        jwt,
        new URLSearchParams({ id: `eq.${invoice.id}`, select: 'id,status,total' }),
      );
      expect(status.rows[0]?.status).toBe('paid');

      const removed = await pgRpc('delete_payment', jwt, { p_payment_id: paymentIds.pop() });
      expect(removed.status).toBeLessThan(300);
      status = await pgGet<InvoiceRow>(
        'invoice',
        jwt,
        new URLSearchParams({ id: `eq.${invoice.id}`, select: 'id,status,total' }),
      );
      expect(status.rows[0]?.status).toBe('issued');
    } finally {
      for (const paymentId of paymentIds) {
        await pgRpc('delete_payment', jwt, { p_payment_id: paymentId });
      }
      if (invoice) {
        // Via the RPC — a direct PATCH here would 403 since the 2026-07-24
        // hardening pass and silently leave an issued invoice that
        // delete_invoice (drafts only) can never remove.
        await pgRpc('update_invoice', jwt, {
          p_invoice_id: invoice.id,
          p_patch: { status: 'draft' },
        });
        await pgRpc('delete_invoice', jwt, { p_invoice_id: invoice.id });
      }
      if (originalFee === null) {
        await pgRpc('update_bolo_fee', jwt, {
          p_bolo_id: bolo.id,
          p_fee_amount: null,
          p_fee_currency: bolo.fee_currency ?? 'EUR',
        });
      }
    }
  }, 30_000);

  // Revisión de Cuentas 28-11, B1 (20261128140000): the advance at signing goes
  // against the bolo; the invoice turns paid when its payments PLUS that
  // advance cover its total, and back to issued when the advance goes.
  test('an advance on the bolo counts for its invoice being paid', async () => {
    const listed = await pgRpc<MoneyBolo[]>('list_money_bolos', jwt, {
      p_project_ids: null,
      p_workspace_ids: null,
      p_line_ids: null,
      p_from: null,
      p_to: null,
      p_limit: 500,
    });
    const bolo = listed.data?.find((item) => item.project?.slug === 'zzz-e2e-collab');
    if (!bolo) throw new Error('Missing ZZZ e2e collab fixture bolo');
    const originalFee = bolo.fee_amount;
    let invoice: InvoiceRow | null = null;
    const paymentIds: string[] = [];
    const statusOf = async () =>
      (await pgGet<InvoiceRow>('invoice', jwt, new URLSearchParams({ id: `eq.${invoice!.id}`, select: 'id,status,total' })))
        .rows[0]?.status;
    try {
      if (originalFee === null) {
        await pgRpc('update_bolo_fee', jwt, { p_bolo_id: bolo.id, p_fee_amount: 100, p_fee_currency: bolo.fee_currency ?? 'EUR' });
      }
      const created = await pgRpc<InvoiceRow>('create_invoice_from_bolo', jwt, {
        p_bolo_id: bolo.id,
        p_tax_lines: [],
        p_number: null,
        p_doc_type: 'proforma',
        p_due_on: null,
        p_notes: null,
        p_expected_on: null,
        p_payment_condition: null,
      });
      expect(created.status).toBe(200);
      invoice = created.data;
      if (!invoice) throw new Error('Invoice RPC returned no row');
      const issued = await pgRpc<InvoiceRow>('issue_invoice', jwt, { p_invoice_id: invoice.id });
      expect(issued.status).toBe(200);

      // What other runs left anchored to the bolo already counts as its advance.
      const anchored = await pgGet<{ amount: number }>(
        'payment',
        jwt,
        new URLSearchParams({ bolo_id: `eq.${bolo.id}`, invoice_id: 'is.null', deleted_at: 'is.null', select: 'amount' }),
      );
      const before = anchored.rows.reduce((sum, row) => sum + Number(row.amount), 0);
      const total = Number(invoice.total);
      const advanceAmount = Math.round((total / 3) * 100) / 100;
      const rest = Math.round((total - advanceAmount - before) * 100) / 100;
      if (rest <= 0) return;

      const advance = await pgRpc<PaymentRow>('create_payment', jwt, {
        p_bolo_id: bolo.id,
        p_amount: advanceAmount,
        p_received_on: new Date().toISOString().slice(0, 10),
        p_method: 'transfer',
        p_reference: `bolo-advance-${RUN_TAG}`,
      });
      expect(advance.status).toBe(200);
      if (advance.data) paymentIds.push(advance.data.id);
      expect(await statusOf()).toBe('issued');

      const last = await pgRpc<PaymentRow>('create_payment', jwt, {
        p_invoice_id: invoice.id,
        p_amount: rest,
        p_received_on: new Date().toISOString().slice(0, 10),
        p_method: 'transfer',
        p_reference: `bolo-rest-${RUN_TAG}`,
      });
      expect(last.status).toBe(200);
      if (last.data) paymentIds.push(last.data.id);
      expect(await statusOf()).toBe('paid');

      // The advance goes: the invoice is owed again.
      const removed = await pgRpc('delete_payment', jwt, { p_payment_id: paymentIds.shift() });
      expect(removed.status).toBeLessThan(300);
      expect(await statusOf()).toBe('issued');
    } finally {
      for (const paymentId of paymentIds) await pgRpc('delete_payment', jwt, { p_payment_id: paymentId });
      if (invoice) {
        await pgRpc('update_invoice', jwt, { p_invoice_id: invoice.id, p_patch: { status: 'draft' } });
        await pgRpc('delete_invoice', jwt, { p_invoice_id: invoice.id });
      }
      if (originalFee === null) {
        await pgRpc('update_bolo_fee', jwt, { p_bolo_id: bolo.id, p_fee_amount: null, p_fee_currency: bolo.fee_currency ?? 'EUR' });
      }
    }
  }, 30_000);
});
