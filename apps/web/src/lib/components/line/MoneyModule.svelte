<script lang="ts">
  /**
   * Money module (ADR-056 + ADR-087) — the deals (bolos) + invoices of a
   * line, plus the expense rows UI. Content-only: the line shell owns the
   * page-level eyebrow; this module uses small mono sub-eyebrows per subsection.
   *
   * Fees read the bolo fee via /api/money/bolos — fee_amount is NULL both when
   * masked (no read:money) and when unset, indistinguishable by design → render
   * '—' and never present 0.00 as real when every fee is null.
   *
   * Invoices: headers carry no line linkage (join path is
   * invoice_line.bolo_id → bolo.line_id), so the module fetches the project's
   * invoices and filters client-side against this line's bolo ids. Read-only
   * here — creation lives in the Money lens / fee editor.
   */

  import EmptyLine from '$lib/components/EmptyLine.svelte';
  import LineModule from './LineModule.svelte';
  import { createMutation, createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { fetchJSON, mutateJSON } from '$lib/api';
  import ExpenseDialog from '$lib/components/ExpenseDialog.svelte';
  import Menu from '$lib/components/Menu.svelte';
  import StateBadge from '$lib/components/StateBadge.svelte';
  import { addToast } from '$lib/components/Toast.svelte';
  import { dayLabel } from '$lib/datetime';
  import {
    boloMoney,
    boloStatusLabel,
    boloStatusTone,
    fmtAmount,
    fmtFee,
    fmtMoney,
    invoicesByBolo,
    invoiceStatusLabel,
    invoiceTone,
    taxNote,
    totalsByCurrency,
    type MoneyBolo,
    type MoneyInvoiceItem,
  } from '$lib/money';
  import { moneyResult, type OtherIncome } from '$lib/books-front';
  import type { ExpenseItem } from '$lib/expense';
  import ResultSum from '$lib/components/ResultSum.svelte';
  import { booksHref } from '$lib/bolo-pick';
  import { categoryLabel, lineExpensesQuery } from '$lib/expense';
  import { appLocale, t } from '$lib/i18n';

  interface Props {
    line: {
      id: string;
      slug: string | null;
      name: string;
      kind: string;
      project_id: string;
      workspace_id: string;
    };
    workspaceSlug: string;
    title: string;
  }

  // workspaceSlug is part of the shared module contract; the deals table no
  // longer links per-function (a bolo has no route), so it is unused here.
  let { line, title }: Props = $props();

  type FeeItem = {
    id: string;
    first_performed_at: string | null;
    function_count: number;
    status: string;
    venue_name: string | null;
    city: string | null;
    fee_amount: number | null;
    fee_currency: string | null;
    collected: number;
    project_id: string;
    line_id: string | null;
  };

  type InvoiceItem = {
    id: string;
    tax_lines?: { label: string; kind: string; rate_pct: number | null }[];
    number: string | null;
    status: string;
    issued_on: string;
    due_on: string | null;
    subtotal: number;
    total: number;
    currency: string;
    payer: { name: string } | null;
    lines: { bolo_id: string | null }[];
  };

  type ExpenseRow = {
    id: string;
    category: string;
    description: string;
    amount: number;
    currency: string;
    incurred_on: string | null;
    reimbursed: boolean;
    notes: string | null;
    paid_by_person_id: string | null;
    paid_by_name?: string | null;
    /** K6: the ticket, a private file of the space. */
    receipt_url?: string | null;
  };

  const queryClient = useQueryClient();
  const locale = appLocale();

  // ── Fees ──────────────────────────────────────────────────────────────
  const feesOptions = ownedStore(() => ({
    queryKey: ['line-money-fees', line.id] as const,
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      fetchJSON<{ items: FeeItem[] }>(
        `/api/money/bolos?line_ids=${line.id}&limit=500`,
        signal,
      ),
  }));
  const feesQuery = createQuery(feesOptions);

  let fees = $derived($feesQuery.data?.items ?? []);
  // Declared BEFORE the invoices ownedStore below (TDZ rule).
  let feeIds = $derived(new Set(fees.map((f) => f.id)));

  /** True masked-or-unset across the board — totals would lie as 0.00. */
  let allFeesNull = $derived(fees.length > 0 && fees.every((f) => f.fee_amount === null));

  // ── Invoices (project-scoped fetch, line-filtered client-side) ────────
  const invoicesOptions = ownedStore(() => ({
    queryKey: ['line-money-invoices', line.project_id] as const,
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      fetchJSON<{ items: InvoiceItem[] }>(
        `/api/invoices?project_ids=${line.project_id}&limit=200`,
        signal,
      ),
  }));
  const invoicesQuery = createQuery(invoicesOptions);

  let lineInvoices = $derived(
    ($invoicesQuery.data?.items ?? []).filter((inv) =>
      inv.lines.some((l) => l.bolo_id !== null && feeIds.has(l.bolo_id)),
    ),
  );

  // ── Expenses: the line's and its bolos' (A3), once the bolos are known ──
  const expensesOptions = ownedStore(() => {
    const q = lineExpensesQuery(line.id, feeIds);
    return {
      queryKey: ['line-expenses', ...q.key] as const,
      enabled: !$feesQuery.isLoading,
      queryFn: ({ signal }: { signal: AbortSignal }) => fetchJSON<{ items: ExpenseRow[] }>(q.url, signal),
    };
  });
  const expensesQuery = createQuery(expensesOptions);

  let expenses = $derived($expensesQuery.data?.items ?? []);

  let expenseTotals = $derived(totalsByCurrency(expenses, (e) => e.currency, (e) => e.amount));

  // ── What the tour left (K3, ADR-259): collected + to collect − spent ──
  // In base, without taxes (ADR-258), over the whole line, not a season. The
  // other income hung from the line (K4) counts in collected.
  const incomesOptions = ownedStore(() => ({
    queryKey: ['payments', 'other', [line.workspace_id]] as const,
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      fetchJSON<{ items: OtherIncome[] }>(`/api/payments?other=1&limit=500&workspace_ids=${line.workspace_id}`, signal),
  }));
  const incomesQuery = createQuery(incomesOptions);
  let result = $derived.by(() => {
    const bolos = fees as unknown as MoneyBolo[];
    const ctx = {
      invoicesByBolo: invoicesByBolo(($invoicesQuery.data?.items ?? []) as unknown as MoneyInvoiceItem[]),
      termsByPayer: new Map(),
      modeOf: () => 'legal' as const,
      today: new Date(),
    };
    return moneyResult({
      bolos,
      moneyOf: (b) => boloMoney(b, ctx),
      expenses: expenses as unknown as ExpenseItem[],
      incomes: ($incomesQuery.data?.items ?? []).filter((i) => i.line_id === line.id),
      lines: new Map([[line.id, { name: line.name, projectId: line.project_id }]]),
      projects: new Map(),
      season: null,
      today: new Date(),
    }).total;
  });

  let feesError = $derived($feesQuery.error instanceof Error ? $feesQuery.error.message : '');
  let invoicesError = $derived(
    $invoicesQuery.error instanceof Error ? $invoicesQuery.error.message : '',
  );
  let expensesError = $derived(
    $expensesQuery.error instanceof Error ? $expensesQuery.error.message : '',
  );

  // ── Add expense: the shared dialog (ADR-170), on this line ───────────
  let expOpen = $state(false);
  const openExpense = () => (expOpen = true);

  // ADR-145 § 1 inside the module: bolos and invoices are only a reading, so
  // an empty group is not drawn; with nothing in any of the three, the module
  // is one line with «+ Gasto» (LineModule). One busy line while any reads.
  let reading = $derived($feesQuery.isLoading || $invoicesQuery.isLoading || $expensesQuery.isLoading);
  let nothing = $derived(
    !reading &&
      !feesError &&
      !invoicesError &&
      !expensesError &&
      fees.length === 0 &&
      result.length === 0 &&
      lineInvoices.length === 0 &&
      expenses.length === 0,
  );

  const removeExpense = createMutation({
    mutationFn: (id: string) => mutateJSON('DELETE', `/api/expenses/${id}`),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['line-expenses', line.id] }),
    onError: (err) => {
      addToast({
        tone: 'danger',
        title: t('books.expense_not_removed', locale),
        message: err instanceof Error ? err.message : t('perf.unexpected', locale),
      });
    },
  });
</script>

{#snippet action(cls: string)}
  <button type="button" class={cls} onclick={openExpense}>{t('books.add_expense_short', locale)}</button>
{/snippet}

<LineModule {title} empty={nothing} {action}>
{#if reading}
  <EmptyLine text={t('desk.loading', locale)} busy />
{:else}
<div class="lmm">
  <!-- Resultado (K3): a subtraction anyone can check. Above the fees, and
       also for a tour with no fee yet (a creation with its grant and its
       expenses, review B8): what is masked never reaches it, its feeds are
       money-gated. -->
  {#if result.length > 0}
    <div class="lmm__result" data-testid="line-result">
      {#each result as f (f.currency)}
        <p class="lmm__left"><span class="eyebrow eyebrow--sub">{t('books.res_title', locale)}</span> <span class="stat">{fmtAmount(f.left, f.currency)}</span> <span class="lmm__cell-muted">{t('books.res_line_note', locale)}</span></p>
        <ResultSum figures={f} />
      {/each}
    </div>
  {/if}
  {#if feesError || fees.length > 0}
  <section class="lmm__section" aria-label={t('books.fees', locale)}>
    <p class="eyebrow eyebrow--sub lmm__sub">{t('books.fees', locale)}</p>
    {#if feesError}
      <p class="load-fail" role="alert">{feesError}</p>
    {:else}
      {#if allFeesNull}
        <EmptyLine text={t('books.fees_hidden', locale)} />
      {/if}
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>{t('perf.date', locale)}</th>
              <th>{t('edit.status', locale)}</th>
              <th>{t('books.where', locale)}</th>
              <th>{t('books.fee', locale)}</th>
            </tr>
          </thead>
          <tbody>
            {#each fees as f (f.id)}
              <tr>
                <td class="lmm__cell-date">
                  {f.first_performed_at ? dayLabel(f.first_performed_at) : '—'}
                  {#if f.function_count > 1}<span class="lmm__fn-count">{' · '}{t('books.fn_count', locale, { n: f.function_count })}</span>{/if}
                </td>
                <td>
                  <StateBadge
                    label={boloStatusLabel(f.status, locale)}
                    tone={boloStatusTone(f.status)}
                  />
                </td>
                <!-- The bolo's one sheet (K7, review M5): its vistazo opens over the tour. -->
                <td class="lmm__cell-muted">
                  <a class="lmm__bolo hit" href={booksHref(line.project_id, { boloId: f.id })}>{[f.venue_name, f.city].filter(Boolean).join(' · ') || '—'}</a>
                </td>
                <td class="lmm__cell-amount">{fmtFee(f.fee_amount, f.fee_currency)}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
  </section>

  {/if}

  {#if invoicesError || lineInvoices.length > 0}
  <section class="lmm__section" aria-label={t('books.invoices', locale)}>
    <p class="eyebrow eyebrow--sub lmm__sub">{t('books.invoices', locale)}</p>
    {#if invoicesError}
      <p class="load-fail" role="alert">{invoicesError}</p>
    {:else}
      <ul class="lmm__invoices" role="list">
        {#each lineInvoices as inv (inv.id)}
          <li>
            <span class="lmm__inv-number">{inv.number ?? t('books.no_number', locale)}</span>
            <StateBadge label={invoiceStatusLabel(inv.status, locale)} tone={invoiceTone(inv.status)} />
            <span class="lmm__inv-total">{fmtFee(Number(inv.total), inv.currency)}{#if taxNote(inv.tax_lines ?? [], locale)}<span class="lmm__cell-muted">{` · ${taxNote(inv.tax_lines ?? [], locale)}`}</span>{/if}</span>
            <span class="lmm__cell-date">{dayLabel(inv.issued_on)}</span>
          </li>
        {/each}
      </ul>
    {/if}
  </section>

  {/if}

  {#if expensesError || expenses.length > 0}
  <section class="lmm__section" aria-label={t('books.expenses', locale)}>
    <p class="eyebrow eyebrow--sub lmm__sub">{t('books.expenses', locale)}</p>
    {#if expensesError}
      <p class="load-fail" role="alert">{expensesError}</p>
    {:else}
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>{t('perf.date', locale)}</th>
              <th>{t('books.category', locale)}</th>
              <th>{t('books.description', locale)}</th>
              <th>{t('books.amount', locale)}</th>
              <th aria-label={t('books.actions', locale)}></th>
            </tr>
          </thead>
          <tbody>
            {#each expenses as e (e.id)}
              <tr>
                <td class="lmm__cell-date">{e.incurred_on ? dayLabel(e.incurred_on) : '—'}</td>
                <td class="lmm__cell-muted">{categoryLabel(e.category, locale)}</td>
                <td
                  >{e.description}{#if e.paid_by_person_id}<span class="lmm__cell-muted"
                      >{` · ${t('books.paid_by_named', locale, { name: e.paid_by_name ?? t('books.owed_someone', locale) })}`}{#if e.reimbursed}{` · ${t('books.reimbursed', locale)}`}{/if}</span
                    >{/if}{#if e.receipt_url}<span class="lmm__cell-muted">{' · '}<a class="hit" href={e.receipt_url} target="_blank" rel="noopener">{t('expense.ticket', locale)}</a></span>{/if}</td
                >
                <td class="lmm__cell-amount">{fmtAmount(e.amount, e.currency)}</td>
                <td class="lmm__cell-actions">
                  <Menu
                    label={t('books.expense_actions', locale)}
                    align="end"
                    triggerClass="btn--secondary btn--xs"
                    items={[
                      {
                        label: t('books.remove', locale),
                        danger: true,
                        onclick: () => $removeExpense.mutate(e.id),
                      },
                    ]}
                  />
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
      <p class="lmm__exp-total">
        {t('books.total_label', locale)} {expenseTotals.map(([c, sum]) => fmtAmount(sum, c)).join(' · ')}
      </p>
    {/if}
  </section>
  {/if}
</div>
{/if}
</LineModule>

<ExpenseDialog
  bind:open={expOpen}
  anchors={[{ value: `line:${line.id}`, label: line.name, workspaceId: line.workspace_id }]}
  lockAnchor
/>

<style>
  @layer components {
    .lmm {
      display: flex;
      flex-direction: column;
      gap: var(--space-l);
    }

    .lmm__section {
      display: flex;
      flex-direction: column;
      gap: var(--space-s);
    }


    /* Sub-eyebrow typography via base.css .eyebrow--sub. */

    .lmm__result {
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
      max-inline-size: var(--calm-measure);
    }

    .lmm__bolo {
      color: inherit;
      text-decoration: none;
    }

    .lmm__bolo:hover {
      text-decoration: underline;
    }

    .lmm__left {
      display: flex;
      align-items: baseline;
      flex-wrap: wrap;
      gap: var(--space-xs) var(--space-s);
      margin: 0;
    }

    .lmm__cell-date {
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      color: var(--text-muted);
      white-space: nowrap;
    }

    .lmm__cell-muted {
      color: var(--text-dark-muted);
      font-size: var(--text-s);
    }

    .lmm__cell-amount {
      font-variant-numeric: tabular-nums;
      font-size: var(--text-s);
      text-align: end;
      white-space: nowrap;
    }

    .lmm__cell-actions {
      text-align: end;
    }

    .lmm__fn-count {
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      color: var(--text-faint);
    }

    .lmm__invoices li {
      display: flex;
      gap: var(--space-m);
      align-items: baseline;
      padding-block: var(--space-xs);
      border-block-end: var(--line-hairline) solid var(--border-color-light);
    }

    .lmm__inv-number {
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      color: var(--text-faint);
      min-inline-size: 6rem;
    }

    .lmm__inv-total {
      font-variant-numeric: tabular-nums;
      font-size: var(--text-s);
      margin-inline-start: auto;
    }

    .lmm__exp-total {
      font-size: var(--text-xs);
      color: var(--text-muted);
      font-variant-numeric: tabular-nums;
    }
  }
</style>
