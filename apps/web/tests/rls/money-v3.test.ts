/**
 * Money v3 (ADR-086) RLS + behaviour — fiscal identities, invoicing_mode,
 * anchored payments (collected-vs-fee) and the issue/numbering path. Additive
 * to the money v2 contract in payment.test.ts, which still holds unchanged.
 * Self-cleaning: every row it creates is removed in afterAll.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  envReady,
  limitedEnvReady,
  login,
  pgGet,
  pgPatch,
  pgPost,
  pgRpc,
  requireEnv,
  requireLimitedEnv,
  serviceDelete,
} from './_helpers';
import { recordHash } from '../../src/lib/einvoice/verifactu';

const RUN = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

interface FiscalRow {
  id: string;
  kind: string;
  legal_name: string;
  workspace_id: string | null;
  account_id: string | null;
}
interface InvoiceRow {
  id: string;
  status: string;
  number: string | null;
  doc_type: string;
  issuer_snapshot: unknown;
  payer_snapshot: unknown;
}
interface MoneyBolo {
  id: string;
  collected: number;
  fee_amount: number | null;
  project?: { slug?: string } | null;
}

describe.skipIf(!envReady())('money v3 — fiscal identity, invoicing mode, anchored payments, issue', () => {
  let jwt: string;
  let wsId: string;
  let accountId: string;
  let boloId: string;

  const fiscalIds: string[] = [];
  const invoiceIds: string[] = [];
  const paymentIds: string[] = [];

  beforeAll(async () => {
    const env = requireEnv();
    jwt = await login(env.email, env.password);

    const ws = await pgGet<{ id: string; account_id: string }>(
      'workspace?slug=eq.playwright&select=id,account_id',
      jwt,
    );
    expect(ws.status).toBe(200);
    wsId = ws.rows[0]!.id;
    accountId = ws.rows[0]!.account_id;

    const perfs = await pgRpc<MoneyBolo[]>('list_money_bolos', jwt, {
      p_project_ids: null,
      p_workspace_ids: null,
      p_line_ids: null,
      p_from: null,
      p_to: null,
      p_limit: 500,
    });
    expect(perfs.status).toBe(200);
    const perf = (perfs.data ?? []).find((p) => p.project?.slug === 'zzz-e2e-collab');
    if (!perf) throw new Error('Missing ZZZ e2e collab fixture performance');
    boloId = perf.id;

    // money.spec.ts (E2E) clears this bolo's fee as its last step, and
    // create_invoice_from_bolo refuses a feeless bolo (22023) — so E2E-then-RLS
    // failed here for reasons unrelated to the contract under test. Seed it.
    if (perf.fee_amount === null) {
      const seeded = await pgRpc('update_bolo_fee', jwt, {
        p_bolo_id: boloId,
        p_fee_amount: 1000,
        p_fee_currency: 'EUR',
      });
      expect(seeded.status).toBe(200);
    }
  });

  afterAll(async () => {
    for (const id of paymentIds) await pgRpc('delete_payment', jwt, { p_payment_id: id });
    for (const id of invoiceIds) {
      // Reset to draft through the RPC: direct UPDATE on invoice was revoked in
      // the 2026-07-24 hardening pass, so a pgPatch here would silently 403 and
      // leave issued invoices that delete_invoice (drafts only) can never remove.
      await pgRpc('update_invoice', jwt, { p_invoice_id: id, p_patch: { status: 'draft' } });
      await pgRpc('delete_invoice', jwt, { p_invoice_id: id });
    }
    // An issued factura is final (K2, 20261128170000): neither draft nor
    // delete_invoice takes it back. Only the service role removes the test row.
    if (invoiceIds.length > 0) {
      await serviceDelete('invoice', new URLSearchParams({ id: `in.(${invoiceIds.join(',')})` }));
    }
    // Detach the workspace override before deleting the identity it points at.
    await pgRpc('update_workspace', jwt, { p_workspace_id: wsId, p_patch: { fiscal_identity_id: '', invoicing_mode: '' } });
    for (const id of fiscalIds) {
      await pgPatch('fiscal_identity', jwt, { deleted_at: new Date().toISOString() }, new URLSearchParams({ id: `eq.${id}` }));
    }
  });

  it('fiscal_identity: admin inserts a workspace receiver; anon blocked; soft-owner + kind enforced', async () => {
    // anon cannot read the table
    const anon = await pgGet<FiscalRow>('fiscal_identity?select=id', null);
    expect([200, 401, 403]).toContain(anon.status);
    if (anon.status === 200) expect(anon.rows.length).toBe(0);

    // admin inserts a workspace-owned receiver
    const ins = await pgPost<FiscalRow>('fiscal_identity', jwt, {
      workspace_id: wsId,
      kind: 'receiver',
      legal_name: `Teatre ${RUN}`,
      tax_id: 'P1700000A',
      city: 'Girona',
      country: 'Espanya',
    });
    expect(ins.status).toBe(201);
    expect(ins.rows[0]!.kind).toBe('receiver');
    fiscalIds.push(ins.rows[0]!.id);

    // and can read it back
    const read = await pgGet<FiscalRow>(
      `fiscal_identity?select=id,legal_name&id=eq.${ins.rows[0]!.id}`,
      jwt,
    );
    expect(read.status).toBe(200);
    expect(read.rows[0]!.legal_name).toBe(`Teatre ${RUN}`);

    // soft-owner: exactly one of account_id / workspace_id
    const both = await pgPost('fiscal_identity', jwt, {
      workspace_id: wsId,
      account_id: accountId,
      kind: 'issuer',
      legal_name: `Both ${RUN}`,
    });
    expect(both.status).toBeGreaterThanOrEqual(400);

    // kind must be issuer | receiver
    const badKind = await pgPost('fiscal_identity', jwt, {
      workspace_id: wsId,
      kind: 'nonsense',
      legal_name: `Bad ${RUN}`,
    });
    expect(badKind.status).toBeGreaterThanOrEqual(400);
  });

  it.skipIf(!limitedEnvReady())('fiscal_identity: a non-admin member cannot write', async () => {
    const lim = requireLimitedEnv();
    const limJwt = await login(lim.email, lim.password);
    const ins = await pgPost('fiscal_identity', limJwt, {
      workspace_id: wsId,
      kind: 'receiver',
      legal_name: `Sneaky ${RUN}`,
    });
    expect([401, 403]).toContain(ins.status);
  });

  it('invoicing_mode: valid values set, invalid rejected, empty clears', async () => {
    const set = await pgRpc('update_workspace', jwt, { p_workspace_id: wsId, p_patch: { invoicing_mode: 'legal' } });
    expect(set.status).toBe(200);
    let read = await pgGet<{ invoicing_mode: string | null }>(
      `workspace?select=invoicing_mode:settings->>invoicing_mode&id=eq.${wsId}`,
      jwt,
    );
    expect(read.rows[0]!.invoicing_mode).toBe('legal');

    const bad = await pgRpc('update_workspace', jwt, { p_workspace_id: wsId, p_patch: { invoicing_mode: 'bogus' } });
    expect(bad.status).toBeGreaterThanOrEqual(400);

    const clear = await pgRpc('update_workspace', jwt, { p_workspace_id: wsId, p_patch: { invoicing_mode: '' } });
    expect(clear.status).toBe(200);
    read = await pgGet<{ invoicing_mode: string | null }>(
      `workspace?select=invoicing_mode:settings->>invoicing_mode&id=eq.${wsId}`,
      jwt,
    );
    expect(read.rows[0]!.invoicing_mode ?? null).toBeNull();
  });

  it('payment anchored to a gig counts as collected against the fee; no-attachment rejected', async () => {
    // anon denied
    const anon = await pgRpc('create_payment', null, { p_amount: 100, p_bolo_id: boloId });
    expect([401, 403, 404]).toContain(anon.status);

    // collected before
    const before = await pgRpc<MoneyBolo[]>('list_money_bolos', jwt, {
      p_project_ids: null, p_workspace_ids: null, p_line_ids: null, p_from: null, p_to: null, p_limit: 500,
    });
    const collBefore = (before.data ?? []).find((p) => p.id === boloId)!.collected;

    // anchored payment, no invoice
    const pay = await pgRpc<{ id: string; bolo_id: string; invoice_id: string | null }>(
      'create_payment', jwt,
      { p_amount: 250, p_bolo_id: boloId, p_counterparty: `Teatre ${RUN}`, p_category: 'Caixet' },
    );
    expect(pay.status).toBe(200);
    expect(pay.data!.bolo_id).toBe(boloId);
    expect(pay.data!.invoice_id).toBeNull();
    paymentIds.push(pay.data!.id);

    // collected reflects it
    const after = await pgRpc<MoneyBolo[]>('list_money_bolos', jwt, {
      p_project_ids: null, p_workspace_ids: null, p_line_ids: null, p_from: null, p_to: null, p_limit: 500,
    });
    const collAfter = (after.data ?? []).find((p) => p.id === boloId)!.collected;
    expect(Number(collAfter)).toBeCloseTo(Number(collBefore) + 250, 2);

    // a payment with neither invoice nor anchor is rejected
    const orphan = await pgRpc('create_payment', jwt, { p_amount: 50 });
    expect(orphan.status).toBeGreaterThanOrEqual(400);
  });

  it.skipIf(!limitedEnvReady())('payment: a performer without edit:money cannot anchor a payment', async () => {
    const lim = requireLimitedEnv();
    const limJwt = await login(lim.email, lim.password);
    const pay = await pgRpc('create_payment', limJwt, { p_amount: 100, p_bolo_id: boloId });
    expect([401, 403]).toContain(pay.status);
  });

  it('issue_invoice: proforma numbers PRO; a factura needs an issuer identity; wired factura numbers FAC + freezes snapshots', async () => {
    // proforma: create a draft and issue it → PRO number, no identities needed
    const pro = await pgRpc<InvoiceRow>('create_invoice_from_bolo', jwt, {
      p_bolo_id: boloId, p_number: null, p_doc_type: 'proforma',
    });
    expect(pro.status).toBe(200);
    expect(pro.data!.doc_type).toBe('proforma');
    invoiceIds.push(pro.data!.id);

    const proIssued = await pgRpc<InvoiceRow>('issue_invoice', jwt, { p_invoice_id: pro.data!.id });
    expect(proIssued.status).toBe(200);
    expect(proIssued.data!.status).toBe('issued');
    expect(proIssued.data!.number).toMatch(/^PRO \d{4}-\d{4}$/);

    // factura without a fiscal identity → refused
    const facBare = await pgRpc<InvoiceRow>('create_invoice_from_bolo', jwt, {
      p_bolo_id: boloId, p_doc_type: 'factura',
    });
    expect(facBare.status).toBe(200);
    invoiceIds.push(facBare.data!.id);
    const facBareIssue = await pgRpc('issue_invoice', jwt, { p_invoice_id: facBare.data!.id });
    expect(facBareIssue.status).toBeGreaterThanOrEqual(400);

    // wire an issuer (workspace override) + a receiver, then issue a factura
    const issuer = await pgPost<FiscalRow>('fiscal_identity', jwt, {
      workspace_id: wsId, kind: 'issuer', legal_name: `MüK ${RUN}`, tax_id: 'ESB99999999',
      address_line_1: 'Carrer Test 1', postal_code: '08001', city: 'Barcelona', country: 'Espanya',
      iban: 'ES9121000418450200051332', swift_bic: 'CAIXESBBXXX',
    });
    expect(issuer.status).toBe(201);
    fiscalIds.push(issuer.rows[0]!.id);

    const receiver = await pgPost<FiscalRow>('fiscal_identity', jwt, {
      workspace_id: wsId, kind: 'receiver', legal_name: `Teatre R ${RUN}`, tax_id: 'P1700001B',
      address_line_1: 'Plaça 1', postal_code: '17004', city: 'Girona', country: 'Espanya',
    });
    expect(receiver.status).toBe(201);
    fiscalIds.push(receiver.rows[0]!.id);

    const wire = await pgRpc('update_workspace', jwt, {
      p_workspace_id: wsId, p_patch: { fiscal_identity_id: issuer.rows[0]!.id },
    });
    expect(wire.status).toBe(200);

    const fac = await pgRpc<InvoiceRow>('create_invoice_from_bolo', jwt, {
      p_bolo_id: boloId, p_doc_type: 'factura', p_payer_fiscal_identity_id: receiver.rows[0]!.id,
    });
    expect(fac.status).toBe(200);
    invoiceIds.push(fac.data!.id);

    const facIssued = await pgRpc<InvoiceRow>('issue_invoice', jwt, { p_invoice_id: fac.data!.id });
    expect(facIssued.status).toBe(200);
    expect(facIssued.data!.status).toBe('issued');
    expect(facIssued.data!.number).toMatch(/^FAC \d{4}-\d{4}$/);
    expect(facIssued.data!.issuer_snapshot).toBeTruthy();
    expect(facIssued.data!.payer_snapshot).toBeTruthy();

    // K2: an issued factura is final. It neither goes back to draft nor is
    // cancelled, its printed fields do not change, and its taxes cannot be
    // written straight through PostgREST. Only the expected date moves.
    const facId = fac.data!.id;
    for (const patch of [{ status: 'draft' }, { status: 'cancelled' }, { notes: 'x' }, { payment_condition: 'x' }]) {
      const res = await pgRpc('update_invoice', jwt, { p_invoice_id: facId, p_patch: patch });
      expect(res.status, JSON.stringify(patch)).toBeGreaterThanOrEqual(400);
    }
    const expected = await pgRpc<InvoiceRow & { expected_on: string }>('update_invoice', jwt, {
      p_invoice_id: facId, p_patch: { expected_on: '2099-01-15' },
    });
    expect(expected.status).toBe(200);
    expect(expected.data!.status).toBe('issued');
    const taxWrite = await pgPatch('invoice_tax_line', jwt, { amount: 0 }, new URLSearchParams({ invoice_id: `eq.${facId}` }));
    expect([401, 403]).toContain(taxWrite.status);
    const gone = await pgRpc('delete_invoice', jwt, { p_invoice_id: facId });
    expect(gone.status).toBeGreaterThanOrEqual(400);

    // Issuing wrote its Verifactu record (20261128172000), whose hash is the
    // SHA-256 of the text it keeps, as `$lib/einvoice/verifactu` computes it.
    // Test data: the fictitious NIF ESB99999999 in the E2E account's own chain;
    // append-only, so it stays (to clean it by hand: ADR-271, «Registros de prueba»).
    const records = await pgGet<{ hash_input: string; hash: string; invoice_type: string; invoice_number: string }>(
      `invoice_record?invoice_id=eq.${facId}&select=hash_input,hash,invoice_type,invoice_number`,
      jwt,
    );
    expect(records.status).toBe(200);
    expect(records.rows).toHaveLength(1);
    expect(records.rows[0]!.invoice_type).toBe('F1');
    expect(records.rows[0]!.invoice_number).toBe(facIssued.data!.number);
    expect(await recordHash(records.rows[0]!.hash_input)).toBe(records.rows[0]!.hash);

    // …and is corrected with a rectificativa (20261128171000): by difference
    // it carries only what changes, with the original's taxes, and takes its
    // own correlative series once issued.
    const rect = await pgRpc<InvoiceRow & { subtotal: number; rectifies_invoice_id: string }>('create_rectificativa', jwt, {
      p_invoice_id: facId, p_mode: 'difference', p_code: 'R1', p_subject: '16', p_reason: `RLS ${RUN}`, p_subtotal: 0,
    });
    expect(rect.status, rect.error).toBe(200);
    invoiceIds.unshift(rect.data!.id);
    expect(rect.data!.doc_type).toBe('rectificativa');
    expect(rect.data!.rectifies_invoice_id).toBe(facId);
    expect(Number(rect.data!.subtotal)).toBeLessThan(0);
    const recIssued = await pgRpc<InvoiceRow>('issue_invoice', jwt, { p_invoice_id: rect.data!.id });
    expect(recIssued.status, recIssued.error).toBe(200);
    expect(recIssued.data!.number).toMatch(/^REC \d{4}-\d{4}$/);
    // What stands is now 0 (the base subtracts the issued ones): «era 0» again
    // is a difference of nothing, refused.
    const none = await pgRpc('create_rectificativa', jwt, {
      p_invoice_id: facId, p_mode: 'difference', p_code: 'R1', p_subject: '16', p_reason: 'x', p_subtotal: 0,
    });
    expect(none.status).toBeGreaterThanOrEqual(400);
  });

  it('create_payment rejects an invoice + a scope anchor together (no anchor smuggling)', async () => {
    const draft = await pgRpc<InvoiceRow>('create_invoice_from_bolo', jwt, {
      p_bolo_id: boloId,
      p_doc_type: 'proforma',
    });
    expect(draft.status).toBe(200);
    invoiceIds.push(draft.data!.id);
    const issued = await pgRpc<InvoiceRow>('issue_invoice', jwt, { p_invoice_id: draft.data!.id });
    expect(issued.status).toBe(200);

    // an issued invoice takes an invoice-only payment…
    const ok = await pgRpc<{ id: string }>('create_payment', jwt, {
      p_invoice_id: draft.data!.id,
      p_amount: 10,
    });
    expect(ok.status).toBe(200);
    if (ok.data?.id) paymentIds.push(ok.data.id);

    // …but a payment carrying BOTH an invoice and a scope anchor is rejected:
    // the SECURITY DEFINER RPC would otherwise write the anchor without an
    // edit:money check on it (cross-project money escalation).
    const smuggled = await pgRpc('create_payment', jwt, {
      p_invoice_id: draft.data!.id,
      p_amount: 10,
      p_bolo_id: boloId,
    });
    expect(smuggled.status).toBeGreaterThanOrEqual(400);
  });
});
