<script lang="ts">
  import { undoableRemovals } from '$lib/undo-remove.svelte';
  import { createMutation, useQueryClient } from '@tanstack/svelte-query';
  import { mutateJSON } from '$lib/api';
  import {
    PAYMENT_METHODS,
    agingState,
    fmtDocAmount,
    fmtDocMoney,
    invoiceStatusLabel,
    invoiceTone,
    observedPayerTermsDays,
    payerFiscalState,
    paymentMethodLabel,
    taxLineLabel,
    type MoneyInvoiceItem,
    type PaymentItem,
    type MoneyPayer,
    type PaymentMethod,
  } from '$lib/money';
  import { dayLabel, localeDayMonth } from '$lib/datetime';
  import { draftNeed, draftNeedKeys, type IssuerReadiness } from '$lib/issue-readiness';
  import { appLocale, t } from '$lib/i18n';
  import Button from './Button.svelte';
  import EmptyLine from './EmptyLine.svelte';
  import Dialog from './Dialog.svelte';
  import Field from './Field.svelte';
  import Input from './Input.svelte';
  import FiscalIdentity from './FiscalIdentity.svelte';
  import IssueInvoiceDialog from './IssueInvoiceDialog.svelte';
  import RectifyInvoiceDialog from './RectifyInvoiceDialog.svelte';
  import Select from './Select.svelte';
  import StateBadge from './StateBadge.svelte';
  import { addToast } from './Toast.svelte';
  import { toastCreated } from '$lib/created';
  import { SaveFlash } from '$lib/save-flash.svelte';

  interface Props {
    invoices: MoneyInvoiceItem[];
    /** Organizations a draft can be addressed to (ADR-102 decision 5). */
    payers?: MoneyPayer[];
    /** A document to open and bring into view (Cuentas: «complete fiscal data»). */
    focusId?: string | null;
    /** What each document carries from its bolo's advance (`boloCredits`, A2). */
    credits?: ReadonlyMap<string, number>;
    /** The company's fiscal data per space (ADR-295): a draft says when it is what is missing. */
    issuerOf?: (workspaceId: string) => IssuerReadiness | null;
  }

  let { invoices, payers = [], focusId = null, credits = new Map(), issuerOf = () => null }: Props = $props();

  const queryClient = useQueryClient();
  const today = new Date();
  const locale = appLocale();

  let allPayments = $derived(invoices.flatMap((invoice) => invoice.payments));
  let termsByPayer = $derived(observedPayerTermsDays(invoices, allPayments));
  let expandedId = $state<string | null>(null);
  $effect(() => {
    if (!focusId || !invoices.some((invoice) => invoice.id === focusId)) return;
    expandedId = focusId;
    const id = `inv-${focusId}`;
    requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: 'center' }));
  });

  function agingFor(invoice: MoneyInvoiceItem) {
    return agingState(
      {
        ...invoice,
        observed_terms_days: invoice.payer_organization_id
          ? termsByPayer.get(invoice.payer_organization_id)?.days ?? null
          : null,
      },
      invoice.payments,
      today,
      creditOf(invoice),
    );
  }

  function creditOf(invoice: MoneyInvoiceItem): number {
    return credits.get(invoice.id) ?? 0;
  }

  /** Its own payments plus the bolo's advance: what the ledger reads. */
  function collectedOf(invoice: MoneyInvoiceItem): number {
    return Number(invoice.paid_amount) + creditOf(invoice);
  }

  /** Paid in full: nothing left to chase or to note down (neon B3). */
  function settled(invoice: MoneyInvoiceItem): boolean {
    return invoice.status === 'paid' || (invoice.total > 0 && collectedOf(invoice) >= invoice.total);
  }

  function payerName(invoice: MoneyInvoiceItem): string {
    return invoice.payer?.name ?? t('books.payer_fallback', locale);
  }

  /** What a draft lacks in one word, and the verb that completes it in «Emitir» (ADR-295). */
  function needOf(invoice: MoneyInvoiceItem): { what: string | null; verb: string } {
    const issuer = issuerOf(invoice.workspace_id);
    const keys = draftNeedKeys(draftNeed(invoice, issuer) ?? 'ready', issuer);
    return { what: keys.what ? t(keys.what, locale, { payer: payerName(invoice) }) : null, verb: t(keys.verb, locale) };
  }

  function payersFor(invoice: MoneyInvoiceItem): MoneyPayer[] {
    return payers.filter((payer) => payer.workspace_id === invoice.workspace_id);
  }

  /** Setting the payer of a draft also takes its fiscal data (update_invoice). */
  function setPayer(invoice: MoneyInvoiceItem, organizationId: string | null) {
    $invoicePatch.mutate({ id: invoice.id, patch: { payer_organization_id: organizationId } });
  }

  function agingCopy(invoice: MoneyInvoiceItem): string {
    // A draft has not been issued: no days run, nothing to measure yet.
    if (invoice.status === 'draft') return '';
    const aging = agingFor(invoice);
    if (aging.state === 'paid') return t('books.collected', locale);
    if (aging.expectedDays === null) return t('books.aging_no_expect', locale, { days: aging.daysRunning });
    return t('books.aging_of', locale, { days: aging.daysRunning, expected: aging.expectedDays });
  }

  /**
   * An issued factura or rectificativa: nothing on it changes but the date I
   * expect the money (K2). A proforma is a quote and stays editable.
   */
  function final(invoice: MoneyInvoiceItem): boolean {
    return invoice.doc_type !== 'proforma' && invoice.status !== 'draft' && invoice.number !== null;
  }

  // «Emitir» and «Rectificar» (K2, ADR-271): the sheets, one per list.
  let issueOpen = $state(false);
  let issueId = $state<string | null>(null);
  function openIssue(id: string) {
    issueId = id;
    issueOpen = true;
  }
  let rectifyOpen = $state(false);
  let rectifyInvoice = $state<MoneyInvoiceItem | null>(null);
  function openRectify(invoice: MoneyInvoiceItem) {
    rectifyInvoice = invoice;
    rectifyOpen = true;
  }

  const saved = new SaveFlash();

  const invoicePatch = createMutation({
    mutationFn: async (input: { id: string; patch: Record<string, unknown> }) => {
      const body = await mutateJSON<{ invoice?: unknown }>(
        'PATCH',
        `/api/invoices/${input.id}`,
        input.patch,
      );
      if (!body?.invoice) throw new Error(t('books.unexpected_response', locale));
      return body.invoice;
    },
    // In place (ADR-139 p7): the row says «guardado» where it was written.
    onSuccess: (_body, input) => {
      saved.show(`${input.id}:${Object.keys(input.patch)[0]}`);
      void queryClient.invalidateQueries({ queryKey: ['invoices'] });
    },
    onError: (err) => {
      addToast({
        tone: 'danger',
        title: t('books.invoice_not_updated', locale),
        message: err instanceof Error ? err.message : t('perf.unexpected', locale),
      });
    },
  });

  // Descartar un borrador se deshace (tarea 134): se va al momento y el
  // DELETE espera al aviso con «Deshacer» ($lib/undo-remove).
  const draftRemovals = undoableRemovals({
    locale,
    onsettled: () => void queryClient.invalidateQueries({ queryKey: ['invoices'] }),
  });
  function discardInvoice(id: string) {
    draftRemovals.remove(id, {
      message: t('books.draft_discarded', locale),
      url: `/api/invoices/${id}`,
    });
  }
  let shown = $derived(invoices.filter((i) => !draftRemovals.hidden.has(i.id)));

  let paymentOpen = $state(false);
  let paymentInvoice = $state<MoneyInvoiceItem | null>(null);
  let pAmount = $state('');
  let pReceivedOn = $state(today.toISOString().slice(0, 10));
  let pMethod = $state<PaymentMethod>('transfer');
  let pReference = $state('');
  let pNotes = $state('');

  function openPayment(invoice: MoneyInvoiceItem) {
    paymentInvoice = invoice;
    pAmount = String(Math.max(0, Number(invoice.total) - collectedOf(invoice)).toFixed(2));
    pReceivedOn = today.toISOString().slice(0, 10);
    pMethod = 'transfer';
    pReference = '';
    pNotes = '';
    paymentOpen = true;
  }

  const createPayment = createMutation({
    mutationFn: async () => {
      if (!paymentInvoice) throw new Error(t('books.no_invoice_selected', locale));
      const body = await mutateJSON<{ payment?: unknown }>('POST', '/api/payments', {
        invoice_id: paymentInvoice.id,
        amount: Number(pAmount),
        received_on: pReceivedOn,
        method: pMethod,
        reference: pReference.trim() || null,
        notes: pNotes.trim() || null,
      });
      if (!body?.payment) throw new Error(t('books.unexpected_response', locale));
      return body.payment;
    },
    onSuccess: (payment) => {
      paymentOpen = false;
      paymentInvoice = null;
      void queryClient.invalidateQueries({ queryKey: ['invoices'] });
      void queryClient.invalidateQueries({ queryKey: ['payments'] });
      // Collected on the deal cards derives from payments (ADR-087).
      void queryClient.invalidateQueries({ queryKey: ['money-bolos'] });
      void queryClient.invalidateQueries({ queryKey: ['line-money-fees'] });
      const id = (payment as { id?: string } | null)?.id;
      toastCreated({
        locale,
        message: t('books.payment_recorded', locale),
        undo: id
          ? async () => {
              await mutateJSON('DELETE', `/api/payments/${id}`);
              for (const key of ['invoices', 'payments', 'money-bolos', 'line-money-fees']) {
                void queryClient.invalidateQueries({ queryKey: [key] });
              }
            }
          : undefined,
      });
    },
    onError: (err) => {
      addToast({
        tone: 'danger',
        title: t('books.payment_not_recorded', locale),
        message: err instanceof Error ? err.message : t('perf.unexpected', locale),
      });
    },
  });

  /** The amount's own word, under it (ADR-139 p7). */
  let amountError = $state<string | undefined>();
  $effect(() => {
    void pAmount;
    amountError = undefined;
  });
  let paymentFormEl: HTMLFormElement | undefined = $state();

  /** Runs from the form's submit, after the native constraints passed. */
  function submitPayment() {
    const amount = Number(pAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      amountError = t('books.payment_amount_gt_zero', locale);
      document.getElementById('pay-amount')?.focus();
      return;
    }
    $createPayment.mutate();
  }

  function refreshPayments() {
    void queryClient.invalidateQueries({ queryKey: ['invoices'] });
    void queryClient.invalidateQueries({ queryKey: ['payments'] });
    void queryClient.invalidateQueries({ queryKey: ['money-bolos'] });
    void queryClient.invalidateQueries({ queryKey: ['line-money-fees'] });
  }
  // Quitar un cobro se deshace (tarea 134). Se borra ya, porque lo cobrado
  // de la factura y del bolo se recalcula con él; «Deshacer» lo vuelve a
  // apuntar con los mismos datos (un cobro no tiene más que eso).
  const deletePayment = createMutation({
    mutationFn: async (payment: PaymentItem) => mutateJSON('DELETE', `/api/payments/${payment.id}`),
    onSuccess: (_data, payment) => {
      refreshPayments();
      toastCreated({
        locale,
        message: t('books.payment_removed', locale),
        undo: async () => {
          await mutateJSON('POST', '/api/payments', {
            invoice_id: payment.invoice_id,
            amount: payment.amount,
            received_on: payment.received_on,
            method: payment.method,
            reference: payment.reference,
            notes: payment.notes,
          });
          refreshPayments();
        },
      });
    },
    onError: (err) => {
      addToast({
        tone: 'danger',
        title: t('books.payment_not_removed', locale),
        message: err instanceof Error ? err.message : t('perf.unexpected', locale),
      });
    },
  });

  const createFollowUp = createMutation({
    mutationFn: async (invoice: MoneyInvoiceItem) => {
      const expectedOn = agingFor(invoice).expectedOn;
      if (!expectedOn) throw new Error(t('books.set_expected_first', locale));
      const parent = invoice.project_id
        ? { project_id: invoice.project_id }
        : { workspace_id: invoice.workspace_id };
      return mutateJSON('POST', '/api/tasks', {
        title: t('books.followup_task', locale, { payer: payerName(invoice) }),
        note: invoice.payment_condition,
        from_at: expectedOn,
        ...parent,
      });
    },
    onSuccess: (_data, invoice) => {
      void queryClient.invalidateQueries({ queryKey: ['tasks', 'open'] });
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      // The day it lands on, said (ADR-154): «Recordatorio en Hoy el 12 nov.»
      const on = agingFor(invoice).expectedOn;
      addToast({ tone: 'success', message: t('books.followup_added', locale, { day: on ? localeDayMonth(on.slice(0, 10), locale) : '' }) });
    },
    onError: (err) => {
      addToast({
        tone: 'danger',
        title: t('books.followup_not_created', locale),
        message: err instanceof Error ? err.message : t('perf.unexpected', locale),
      });
    },
  });

  function updateExpectedOn(invoice: MoneyInvoiceItem, event: Event) {
    const value = (event.currentTarget as HTMLInputElement).value || null;
    if (value === invoice.expected_on) return;
    $invoicePatch.mutate({ id: invoice.id, patch: { expected_on: value } });
  }

  function updateCondition(invoice: MoneyInvoiceItem, event: FocusEvent) {
    const value = (event.currentTarget as HTMLTextAreaElement).value.trim() || null;
    if (value === invoice.payment_condition) return;
    $invoicePatch.mutate({ id: invoice.id, patch: { payment_condition: value } });
  }
</script>

{#if shown.length === 0}
  <EmptyLine text={t('books.no_invoices', locale)} />
{:else}
  <ul class="mny__invoices" role="list">
    {#each shown as invoice (invoice.id)}
      {@const aging = agingFor(invoice)}
      {@const observed = invoice.payer_organization_id ? termsByPayer.get(invoice.payer_organization_id) : null}
      <li id={`inv-${invoice.id}`} class:expanded={expandedId === invoice.id}>
        <div class="mny-inv__row">
          <span class="mny-inv__number">{invoice.number ?? t('books.no_number', locale)}</span>
          <span class="mny-inv__main">
            {payerName(invoice)}
            {#if invoice.project}<span class="mny-inv__muted">{' · '}{invoice.project.name}</span>{/if}
            {#if invoice.status === 'draft'}{@const need = needOf(invoice)}{#if need.what}<span class="mny-inv__need" data-testid="draft-need">{' · '}{need.what}</span>{/if}{/if}
          </span>
          <span class="mny-inv__age mny-inv__age--{aging.state}">{agingCopy(invoice)}</span>
          <span class="mny-inv__total">{fmtDocAmount(invoice.total, invoice.currency)}</span>
          <span class="mny-inv__actions">
            <button
              type="button"
              class="btn--secondary btn--xs"
              aria-expanded={expandedId === invoice.id}
              onclick={() => (expandedId = expandedId === invoice.id ? null : invoice.id)}
            >
              {expandedId === invoice.id ? t('books.close', locale) : t('books.details', locale)}
            </button>
            <StateBadge label={invoiceStatusLabel(invoice.status, locale)} tone={invoiceTone(invoice.status)} />
            {#if invoice.status === 'draft'}
              <Button size="xs" onclick={() => openIssue(invoice.id)}>{needOf(invoice).verb}</Button>
            {:else}
              <!-- ADR-162, ADR-271: the document, to print or save as PDF. -->
              <a class="btn--secondary btn--xs" href={`/invoice/${invoice.id}`} target="_blank" rel="noopener">{t('issue.pdf', locale)}</a>
            {/if}
            {#if final(invoice) && invoice.status !== 'cancelled'}
              <Button size="xs" variant="secondary" onclick={() => openRectify(invoice)}>{t('rectify.verb', locale)}</Button>
            {/if}
            {#if invoice.status === 'draft'}
              <!-- In ink: a draft discarded comes back with «Deshacer» (S1, review B4). -->
              <Button
                size="xs"
                variant="quiet"
                onclick={() => discardInvoice(invoice.id)}
              >{t('books.discard', locale)}</Button>
            {/if}
          </span>
        </div>

        {#if invoice.rectifications?.length}
          <!-- ADR-271: its corrections, inside it; the total above is what stands after them. -->
          <ul class="mny-inv__rects" aria-label={t('rectify.list', locale)}>
            {#if invoice.printed_total !== undefined && invoice.printed_total !== invoice.total}
              <li class="mny-inv__muted">{t('rectify.printed', locale, { amount: fmtDocAmount(invoice.printed_total, invoice.currency) })}</li>
            {/if}
            {#each invoice.rectifications as rect (rect.id)}
              <li>
                <span class="mny-inv__number">{rect.number ?? t('books.no_number', locale)}</span>
                <span class="mny-inv__muted">{t(`invoice_doc.mode_${rect.rectification_mode ?? 'difference'}`, locale)}</span>
                <span class="mny-inv__total">{fmtDocAmount(rect.total, rect.currency)}</span>
                <StateBadge label={invoiceStatusLabel(rect.status, locale)} tone={invoiceTone(rect.status)} />
                {#if rect.status === 'draft'}
                  <Button size="xs" onclick={() => openIssue(rect.id)}>{t('issue.verb', locale)}</Button>
                  <Button size="xs" variant="quiet" onclick={() => discardInvoice(rect.id)}>{t('books.discard', locale)}</Button>
                {:else}
                  <a class="btn--secondary btn--xs" href={`/invoice/${rect.id}`} target="_blank" rel="noopener">{t('issue.pdf', locale)}</a>
                {/if}
              </li>
            {/each}
          </ul>
        {/if}

        {#if expandedId === invoice.id}
          <div class="mny-inv__detail">
            {#if invoice.status === 'draft'}
              {@const fiscalState = payerFiscalState(invoice)}
              <div class="mny-inv__payer">
                {#if payersFor(invoice).length > 0}
                  <Select
                    label={t('books.payer', locale)}
                    value={invoice.payer_organization_id ?? ''}
                    onchange={(event) => setPayer(invoice, (event.currentTarget as HTMLSelectElement).value || null)}
                  >
                    <option value="">{t('books.payer_none_option', locale)}</option>
                    {#each payersFor(invoice) as payer (payer.id)}
                      <option value={payer.id}>{payer.name}{payer.has_fiscal_identity ? '' : ` · ${t('books.payer_no_fiscal', locale)}`}</option>
                    {/each}
                  </Select>
                {/if}
                {#if invoice.doc_type === 'factura' && fiscalState === 'no_payer'}
                  <p class="mny-inv__warn">{t('books.payer_none', locale)}</p>
                {:else if invoice.doc_type === 'factura' && fiscalState === 'stale'}
                  <p class="mny-inv__warn">
                    {t('books.payer_fiscal_stale', locale, { payer: payerName(invoice) })}
                    <Button size="xs" variant="secondary" loading={$invoicePatch.isPending} onclick={() => setPayer(invoice, invoice.payer_organization_id)}>
                      {t('books.payer_fiscal_use', locale)}
                    </Button>
                  </p>
                {:else if invoice.doc_type === 'factura' && fiscalState === 'missing' && invoice.payer}
                  <p class="mny-inv__warn">{t('books.payer_fiscal_missing', locale, { payer: payerName(invoice) })}</p>
                  <FiscalIdentity
                    endpoint={`/api/organizations/${invoice.payer.id}/fiscal`}
                    queryKey={['organization-fiscal', invoice.payer.id]}
                    startEditing
                    onsaved={() => setPayer(invoice, invoice.payer_organization_id)}
                  />
                {/if}
              </div>
            {/if}
            <!-- The same rows to read and to edit (ADR-139 p4): the two fixed
                 dates read, the expected one is written in its place. -->
            <div class="mny-inv__dates">
              {#if invoice.status !== 'draft'}
                <Field id={`issued-${invoice.id}`} label={t('books.issued', locale)} group>
                  <span>{dayLabel(invoice.issued_on)}</span>
                </Field>
              {/if}
              <Field id={`due-${invoice.id}`} label={t('books.contractual_due', locale)} group>
                <span>{invoice.due_on ? dayLabel(invoice.due_on) : t('books.not_set', locale)}</span>
              </Field>
              <Field
                id={`expected-${invoice.id}`}
                label={t('books.expected_collection', locale)}
                saved={saved.is(`${invoice.id}:expected_on`)}
              >
                <input
                  id={`expected-${invoice.id}`}
                  type="date"
                  value={invoice.expected_on ?? ''}
                  aria-label={t('books.expected_aria', locale, { number: invoice.number ?? t('books.invoice_lc', locale) })}
                  onchange={(event) => updateExpectedOn(invoice, event)}
                />
              </Field>
            </div>

            {#if aging.source === 'observed' && observed}
              <p class="mny-inv__provenance">
                {t('books.usually_pays', locale, { days: Math.round(observed.days), n: observed.samples })}
                {t('books.set_date_correct', locale)}
              </p>
            {/if}

            <div class="mny-inv__condition">
              <Field
                id={`condition-${invoice.id}`}
                label={t('books.payment_condition', locale)}
                stack
                saved={saved.is(`${invoice.id}:payment_condition`)}
              >
                {#if final(invoice)}
                  <!-- Printed on the issued invoice: it stays as it went out (K2). -->
                  <span id={`condition-${invoice.id}`}>{invoice.payment_condition ?? t('books.not_set', locale)}</span>
                {:else}
                  <textarea
                    id={`condition-${invoice.id}`}
                    rows="2"
                    placeholder={t('books.ph_condition', locale)}
                    value={invoice.payment_condition ?? ''}
                    onblur={(event) => updateCondition(invoice, event)}
                  ></textarea>
                {/if}
              </Field>
              {#if !settled(invoice)}
                <Button
                  size="xs"
                  variant="secondary"
                  disabled={!aging.expectedOn}
                  loading={$createFollowUp.isPending}
                  onclick={() => $createFollowUp.mutate(invoice)}
                >{t('books.follow_up', locale)}</Button>
              {/if}
            </div>

            <div class="mny-inv__progress-head">
              <span>
                <span class="mny-inv__label">{t('books.collected_cap', locale)}</span>
                {fmtDocMoney(collectedOf(invoice))} / {fmtDocAmount(invoice.total, invoice.currency)}
              </span>
              {#if invoice.status === 'issued' && !settled(invoice)}
                <Button size="xs" variant="secondary" onclick={() => openPayment(invoice)}>
                  {t('books.record_payment', locale)}
                </Button>
              {/if}
            </div>
            <span class="mny-inv__progress" aria-hidden="true">
              <span style={`inline-size: ${Math.min(100, invoice.total > 0 ? (collectedOf(invoice) / invoice.total) * 100 : 0)}%`}></span>
            </span>

            {#if creditOf(invoice) > 0}
              <p class="mny-inv__provenance">
                {t('books.advance_on_bolo', locale, { amount: fmtDocAmount(creditOf(invoice), invoice.currency) })}
              </p>
            {/if}
            {#if invoice.payments.length > 0}
              <ul class="mny-inv__payments" aria-label={t('books.payments', locale)}>
                {#each invoice.payments as payment (payment.id)}
                  <li>
                    <span>{dayLabel(payment.received_on)}</span>
                    <span>{paymentMethodLabel(payment.method, locale)}</span>
                    <span>{payment.reference ?? '—'}</span>
                    <strong>{fmtDocAmount(payment.amount, invoice.currency)}</strong>
                    <Button
                      size="xs"
                      variant="secondary"
                      tone="warn"
                      loading={$deletePayment.isPending}
                      onclick={() => $deletePayment.mutate(payment)}
                    >{t('books.remove', locale)}</Button>
                  </li>
                {/each}
              </ul>
            {:else if creditOf(invoice) === 0}
              <EmptyLine text={t('books.no_payments', locale)} />
            {/if}

            <dl class="mny-inv__tax">
              <div><dt>{t('books.subtotal', locale)}</dt><dd>{fmtDocAmount(invoice.subtotal, invoice.currency)}</dd></div>
              {#each invoice.tax_lines as tax (tax.id)}
                <div>
                  <dt>{taxLineLabel(tax)}</dt>
                  <dd>
                    {#if tax.kind === 'exempt'}
                      {t('books.exempt', locale)}{#if tax.exempt_reason} · {tax.exempt_reason}{/if}
                    {:else}
                      {tax.kind === 'withhold' ? '−' : '+'} {fmtDocAmount(Math.abs(tax.amount), invoice.currency)}
                    {/if}
                  </dd>
                </div>
              {/each}
              <div><dt>{t('books.total', locale)}</dt><dd>{fmtDocAmount(invoice.total, invoice.currency)}</dd></div>
            </dl>
          </div>
        {/if}
      </li>
    {/each}
  </ul>
{/if}

<IssueInvoiceDialog bind:open={issueOpen} invoiceId={issueId} />
<RectifyInvoiceDialog bind:open={rectifyOpen} invoice={rectifyInvoice} oncreated={openIssue} />

<Dialog bind:open={paymentOpen} title={t('books.record_payment', locale)} size="s" onclose={() => (paymentInvoice = null)}>
  {#if paymentInvoice}
    <p class="mny-inv__dialog-who">
      {paymentInvoice.number ?? t('books.invoice', locale)} · {payerName(paymentInvoice)} ·
      {fmtDocAmount(paymentInvoice.total, paymentInvoice.currency)}
    </p>
    <form
      class="mny-inv__payment-form"
      bind:this={paymentFormEl}
      onsubmit={(e) => {
        e.preventDefault();
        submitPayment();
      }}
    >
      <Input
        id="pay-amount"
        label={t('books.amount', locale)}
        type="number"
        step="0.01"
        bind:value={pAmount}
        required
        error={amountError}
      />
      <Input label={t('books.received_on', locale)} type="date" bind:value={pReceivedOn} required />
      <Select
        label={t('books.method', locale)}
        bind:value={pMethod}
        options={PAYMENT_METHODS.map((method) => ({ value: method, label: paymentMethodLabel(method, locale) }))}
      />
      <Input label={t('books.reference', locale)} bind:value={pReference} placeholder={t('books.optional', locale)} />
      <Input label={t('books.notes', locale)} bind:value={pNotes} placeholder={t('books.optional', locale)} />
      <!-- Hidden submit lets Enter inside an input trigger submit. -->
      <button type="submit" hidden aria-hidden="true"></button>
    </form>
  {/if}
  {#snippet actions()}
    <Button variant="quiet" onclick={() => (paymentOpen = false)}>{t('create.cancel', locale)}</Button>
    <Button onclick={() => paymentFormEl?.requestSubmit()} loading={$createPayment.isPending}
      >{t('books.record', locale)}</Button
    >
  {/snippet}
</Dialog>

<style>
  @layer components {
    /* The documents as the book's rows (tarea 188): a head rule in the darker
       hairline, each document ruled in the light one, the same quiet hover
       and the open one a step deeper, never a colour of its own. */
    .mny__invoices {
      display: flex;
      flex-direction: column;
      border-block-start: var(--line-hairline) solid var(--border-color-dark);
    }

    .mny__invoices > li {
      border-block-end: var(--line-hairline) solid var(--border-color-light);
      transition: background-color var(--duration-fast) var(--transition-timing);
    }

    .mny__invoices > li:hover {
      background: var(--bg-box);
    }

    .mny__invoices > li.expanded {
      background: var(--bg-box-hover);
    }

    .mny-inv__row {
      display: grid;
      grid-template-columns: minmax(5rem, 0.55fr) minmax(10rem, 1.5fr) minmax(8rem, 0.9fr) auto auto;
      gap: var(--space-m);
      align-items: center;
      padding: var(--space-s);
    }

    .mny-inv__number,
    .mny-inv__label,
    .mny-inv__age {
      font-family: var(--font-mono);
      font-size: var(--text-xs);
    }

    .mny-inv__number,
    .mny-inv__label,
    .mny-inv__muted,
    .mny-inv__provenance {
      color: var(--text-faint);
    }

    /* Who pays in ink and a step of weight; the show after it, muted. */
    .mny-inv__main { min-inline-size: 0; font-size: var(--text-s); font-weight: 500; color: var(--text-color); overflow-wrap: anywhere; }
    .mny-inv__main .mny-inv__muted { font-weight: 400; }
    /* What a draft lacks (ADR-295): in ink and said, never a faint aside. */
    .mny-inv__need { font-weight: 500; }
    .mny-inv__total {
      font-variant-numeric: tabular-nums;
      font-size: var(--text-s);
      font-weight: 500;
      color: var(--text-color);
      text-align: end;
      white-space: nowrap;
    }
    .mny-inv__age { color: var(--text-muted); }
    /* The age in ink (S1, review B4): the screen's one amber is «Me deben». */
    .mny-inv__age--approaching { color: var(--text-muted); }
    .mny-inv__age--past-expected { color: var(--text-color); font-weight: 500; }
    .mny-inv__age--paid { color: var(--signal-done); }
    .mny-inv__warn {
      color: var(--signal-urgent-strong);
      font-size: var(--text-xs);
    }
    p.mny-inv__warn {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-s);
    }
    .mny-inv__payer {
      display: flex;
      flex-direction: column;
      gap: var(--space-s);
      max-inline-size: 32rem;
    }
    .mny-inv__actions {
      display: flex;
      gap: var(--space-xs);
      align-items: center;
    }

    .mny-inv__detail {
      display: flex;
      flex-direction: column;
      gap: var(--space-m);
      padding: var(--space-m) var(--space-m) var(--space-l);
      border-block-start: var(--line-hairline) solid var(--border-color-light);
    }

    .mny-inv__dates {
      display: flex;
      flex-direction: column;
      font-size: var(--text-s);
    }
    .mny-inv__label {
      letter-spacing: var(--tracking-m);
      text-transform: uppercase;
    }
    .mny-inv__provenance,
    .mny-inv__dialog-who {
      font-size: var(--text-xs);
    }

    .mny-inv__condition {
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
    }
    .mny-inv__condition > :global(button) {
      align-self: flex-end;
    }

    .mny-inv__progress-head {
      display: flex;
      align-items: end;
      justify-content: space-between;
      gap: var(--space-m);
      font-size: var(--text-s);
    }
    .mny-inv__progress-head > span {
      display: flex;
      flex-direction: column;
      gap: var(--space-xxs);
    }
    .mny-inv__progress {
      display: block;
      block-size: 0.3rem;
      border-radius: var(--radius-circle);
      background: var(--bg-active);
      overflow: hidden;
    }
    .mny-inv__progress > span {
      display: block;
      block-size: 100%;
      background: var(--signal-done);
      border-radius: inherit;
    }

    .mny-inv__payments {
      display: flex;
      flex-direction: column;
    }

    /* A factura's rectificativas, under its row (ADR-271). */
    .mny-inv__rects {
      display: flex;
      flex-direction: column;
      gap: var(--space-2xs);
      margin-inline-start: var(--space-l);
      padding-block-end: var(--space-xs);
      font-size: var(--text-xs);
    }
    .mny-inv__rects li {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-s);
    }
    .mny-inv__payments li {
      display: grid;
      grid-template-columns: minmax(7rem, 1fr) minmax(5rem, 0.7fr) minmax(5rem, 1fr) auto auto;
      gap: var(--space-s);
      align-items: center;
      padding-block: var(--space-xs);
      border-block-end: var(--line-hairline) solid var(--border-color-light);
      font-size: var(--text-xs);
      color: var(--text-muted);
    }
    .mny-inv__payments strong {
      color: var(--text-color);
      font-weight: 500;
      font-variant-numeric: tabular-nums;
      text-align: end;
    }

    /* The document's sum as a ledger column (the same form as «Ha quedado»,
       ResultSum): one ruled line per term, the figures to the right, the
       total under a rule in ink. At the end of the row on a desk, where an
       invoice prints it; the full width in a hand. 22 rem: the longest
       label («Retención IRPF 15 %») and a five-figure amount on one line. */
    .mny-inv__tax {
      display: grid;
      inline-size: 100%;
      max-inline-size: 22rem;
      margin: 0;
      margin-inline-start: auto;
      font-size: var(--text-xs);
    }
    .mny-inv__tax div {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: var(--space-s);
      padding-block: var(--space-xs);
      border-block-start: var(--line-hairline) solid var(--border-color-light);
    }
    .mny-inv__tax dt { color: var(--text-muted); }
    .mny-inv__tax dd { margin: 0; color: var(--text-color); font-variant-numeric: tabular-nums; text-align: end; }
    .mny-inv__tax div:last-child {
      border-block-start-color: var(--text-color);
      font-size: var(--text-s);
      font-weight: 500;
    }
    .mny-inv__tax div:last-child :is(dt, dd) { color: var(--heading-color); }

    .mny-inv__payment-form {
      display: flex;
      flex-direction: column;
      gap: var(--field-gap);
      margin-block-start: var(--space-s);
    }

    @media (max-width: 47.999rem) {
      .mny-inv__row {
        grid-template-columns: 1fr auto;
        gap: var(--space-xs) var(--space-s);
        align-items: start;
      }
      .mny-inv__main { grid-column: 1 / -1; font-size: var(--text-m); }
      .mny-inv__age { grid-column: 1; }
      .mny-inv__total { grid-column: 2; grid-row: 1; }
      .mny-inv__actions { grid-column: 1 / -1; flex-wrap: wrap; }
      .mny-inv__tax { max-inline-size: none; }
      .mny-inv__payments li {
        grid-template-columns: 1fr auto;
      }
      .mny-inv__payments strong { grid-column: 2; grid-row: 1; }
    }
  }
</style>
