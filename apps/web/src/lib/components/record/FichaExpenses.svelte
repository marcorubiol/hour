<script lang="ts">
  /**
   * FichaExpenses — gastos de una función, bolo o proyecto, visibles Y
   * editables para TODO el equipo (`read:performance` o `read:money`).
   *
   * Cualquiera en gira ve lo que se ha gastado y puede tocar «+ Gasto» para
   * apuntar gasolina, peajes, comidas o hotel con foto de ticket sin necesitar
   * permiso de cuentas (`read:money`).
   */
  import { createMutation, createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { fetchJSON, mutateJSON } from '$lib/api';
  import { categoryLabel, EXPENSE_CATEGORIES, type ExpenseAnchor, type ExpenseItem } from '$lib/expense';
  import { fmtCurrency } from '$lib/money';
  import { t, type Locale } from '$lib/i18n';
  import { session } from '$lib/session.svelte';
  import ExpenseDialog from '$lib/components/ExpenseDialog.svelte';
  import Button from '$lib/components/Button.svelte';
  import { addToast } from '$lib/components/Toast.svelte';

  type ExpenseCat = (typeof EXPENSE_CATEGORIES)[number];

  interface Props {
    /** Anchor for both reading and adding expenses. */
    anchorKind: 'performance' | 'bolo' | 'line' | 'project';
    anchorId: string;
    anchorLabel: string;
    workspaceId: string;
    /** Optional pre-supplied items (for workbench / fixtures). */
    fixtureItems?: readonly ExpenseItem[] | null;
    /** Optional fixture add/remove callbacks so workbench mode is 100% interactive. */
    onAddFixture?: ((input: { description: string; amount: number; category: ExpenseCat; paidBy: string | null }) => void) | null;
    onRemoveFixture?: ((id: string) => void) | null;
    canManageMoney?: boolean;
    locale: Locale;
  }

  let {
    anchorKind,
    anchorId,
    anchorLabel,
    workspaceId,
    fixtureItems = null,
    onAddFixture = null,
    onRemoveFixture = null,
    canManageMoney = false,
    locale,
  }: Props = $props();

  const queryClient = useQueryClient();
  let dialogOpen = $state(false);
  let quickOpen = $state(false);
  let qDesc = $state('');
  let qAmount = $state('');
  let qCat = $state<ExpenseCat>('meals');
  let qPaidBy = $state('');
  let myUserId = $derived(session.user?.sub ?? null);

  let queryParam = $derived(
    anchorKind === 'performance'
      ? `performance_ids=${encodeURIComponent(anchorId)}`
      : anchorKind === 'bolo'
        ? `bolo_ids=${encodeURIComponent(anchorId)}`
        : anchorKind === 'line'
          ? `line_ids=${encodeURIComponent(anchorId)}`
          : `project_ids=${encodeURIComponent(anchorId)}`,
  );

  const expensesQuery = createQuery(
    ownedStore(() => ({
      queryKey: ['expenses', anchorKind, anchorId] as const,
      enabled: !fixtureItems && Boolean(anchorId),
      staleTime: 60_000,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<{ items: ExpenseItem[] }>(`/api/expenses?${queryParam}&limit=100`, signal),
    })),
  );

  let items = $derived<readonly ExpenseItem[]>(fixtureItems ?? $expensesQuery.data?.items ?? []);

  let anchors = $derived<ExpenseAnchor[]>([
    { value: `${anchorKind}:${anchorId}`, label: anchorLabel, workspaceId },
  ]);

  let totals = $derived.by(() => {
    const sums = new Map<string, number>();
    for (const e of items) {
      sums.set(e.currency, (sums.get(e.currency) ?? 0) + Number(e.amount));
    }
    return [...sums.entries()].map(([cur, n]) => fmtCurrency(n, cur, locale));
  });

  const removeExpense = createMutation({
    mutationFn: (id: string) => mutateJSON('DELETE', `/api/expenses/${encodeURIComponent(id)}`),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['expenses'] }),
    onError: (err) => addToast({ tone: 'danger', message: err instanceof Error ? err.message : t('perf.unexpected', locale) }),
  });

  function canRemove(e: ExpenseItem): boolean {
    if (fixtureItems) return Boolean(onRemoveFixture);
    return canManageMoney || Boolean(myUserId && e.created_by === myUserId);
  }

  function handleAddClick() {
    if (fixtureItems && onAddFixture) {
      quickOpen = !quickOpen;
      return;
    }
    dialogOpen = true;
  }

  function submitQuick(e: Event) {
    e.preventDefault();
    const num = Number(qAmount.replace(',', '.'));
    if (!qDesc.trim() || !Number.isFinite(num) || num <= 0 || !onAddFixture) return;
    onAddFixture({ description: qDesc.trim(), amount: num, category: qCat, paidBy: qPaidBy.trim() || null });
    qDesc = '';
    qAmount = '';
    qPaidBy = '';
    quickOpen = false;
  }
</script>

<div class="fexp" data-testid="ficha-expenses">
  <div class="fexp__head">
    <span class="fexp__title">
      <span class="ficha-row__label">{t('ficha.expenses', locale)}</span>
      {#if totals.length > 0}<span class="fexp__total">{totals.join(' + ')}</span>{/if}
    </span>
    <button
      type="button"
      class="fexp__add"
      data-testid="ficha-add-expense"
      onclick={handleAddClick}
    >{t('books.add_expense_short', locale)}</button>
  </div>

  {#if quickOpen && onAddFixture}
    <form class="fexp__quick" onsubmit={submitQuick}>
      <input
        type="text"
        class="fexp__in"
        placeholder={t('books.description', locale)}
        bind:value={qDesc}
        required
      />
      <div class="fexp__quick-row">
        <input
          type="text"
          inputmode="decimal"
          class="fexp__in"
          placeholder="0,00 €"
          bind:value={qAmount}
          required
        />
        <select class="fexp__in" bind:value={qCat}>
          {#each EXPENSE_CATEGORIES as c (c)}<option value={c}>{categoryLabel(c, locale)}</option>{/each}
        </select>
      </div>
      <div class="fexp__quick-acts">
        <Button type="submit" size="xs" disabled={!qDesc.trim() || !qAmount.trim()}>{t('ui.save', locale)}</Button>
        <button type="button" class="fexp__cancel" onclick={() => (quickOpen = false)}>{t('create.cancel', locale)}</button>
      </div>
    </form>
  {/if}

  {#if items.length > 0}
    <ul class="fexp__list" role="list">
      {#each items as e (e.id)}
        <li class="fexp__row" data-testid="ficha-expense-row">
          <div class="fexp__main">
            <span class="fexp__desc">{e.description}</span>
            <span class="fexp__meta">
              <span class="fexp__cat">{categoryLabel(e.category, locale)}</span>{#if e.paid_by_name}<span>{e.paid_by_name}</span>{/if}{#if e.reimbursed}<span>{t('books.reimbursed', locale)}</span>{/if}{#if e.receipt_url}<a
                  class="fexp__ticket"
                  href={e.receipt_url}
                  target="_blank"
                  rel="noopener">{t('expense.ticket', locale)} ↗</a
                >{/if}
            </span>
          </div>
          <span class="fexp__amount">{fmtCurrency(Number(e.amount), e.currency, locale)}</span>
          {#if canRemove(e)}
            <button
              type="button"
              class="fexp__rm"
              disabled={$removeExpense.isPending}
              onclick={() => (onRemoveFixture ? onRemoveFixture(e.id) : $removeExpense.mutate(e.id))}
              aria-label={t('ficha.material_remove', locale)}
            >×</button>
          {/if}
        </li>
      {/each}
    </ul>
  {:else if !$expensesQuery.isLoading}
    <p class="fexp__empty">{t('ficha.expenses_none', locale)}</p>
  {/if}
</div>

{#if !fixtureItems && workspaceId && anchorId}
  <ExpenseDialog bind:open={dialogOpen} {anchors} anchor={`${anchorKind}:${anchorId}`} lockAnchor />
{/if}

<style>
  @layer components {
    .fexp {
      display: grid;
      gap: var(--space-xs);
    }
    .fexp__head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-s);
    }
    .fexp__title {
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
    }
    .fexp__total {
      display: inline-flex;
      align-items: center;
      padding: 0 var(--space-xs);
      block-size: 1.35rem;
      border-radius: var(--radius-pill);
      background: var(--bg-light);
      color: var(--heading-color);
      font-size: var(--text-xs);
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }
    .fexp__add {
      appearance: none;
      display: inline-flex;
      align-items: center;
      min-block-size: var(--control-size-s);
      padding: 0 var(--space-s);
      border: var(--line-hairline) solid var(--border-color-dark);
      border-radius: var(--radius-pill);
      background: var(--bg);
      color: var(--heading-color);
      font: inherit;
      font-size: var(--text-xs);
      font-weight: 500;
      cursor: pointer;
    }
    .fexp__add:hover {
      background: var(--bg-box-hover);
    }
    .fexp__quick {
      display: grid;
      gap: var(--space-xs);
      padding: var(--space-s);
      border: var(--line-hairline) solid var(--border-color-dark);
      border-radius: var(--radius-m);
      background: var(--bg);
    }
    .fexp__quick-row {
      display: grid;
      grid-template-columns: minmax(0, 0.8fr) minmax(0, 1.2fr);
      gap: var(--space-xs);
    }
    .fexp__in {
      box-sizing: border-box;
      inline-size: 100%;
      min-block-size: var(--control-size-s);
      padding: var(--space-2xs) var(--space-xs);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--btn-border-radius);
      background: var(--bg-ultra-light);
      color: var(--text-color);
      font: inherit;
      font-size: var(--text-s);
    }
    .fexp__quick-acts {
      display: flex;
      align-items: center;
      gap: var(--space-s);
    }
    .fexp__cancel {
      appearance: none;
      padding: 0;
      border: 0;
      background: transparent;
      color: var(--text-muted);
      font: inherit;
      font-size: var(--text-xs);
      cursor: pointer;
    }
    .fexp__list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: var(--space-xs);
    }
    .fexp__row {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto auto;
      align-items: center;
      gap: var(--space-s);
      padding: var(--space-xs) var(--space-s);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-m);
      background: var(--bg);
      font-size: var(--text-s);
    }
    .fexp__main {
      display: grid;
      gap: var(--space-2xs);
      min-inline-size: 0;
    }
    .fexp__desc {
      color: var(--heading-color);
      font-weight: 500;
      overflow-wrap: anywhere;
    }
    .fexp__meta {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-xs);
      font-size: var(--text-xs);
      color: var(--text-muted);
    }
    .fexp__cat {
      display: inline-flex;
      align-items: center;
      padding: 0 var(--space-xs);
      block-size: 1.15rem;
      border-radius: var(--radius-pill);
      background: var(--bg-ultra-light);
      border: var(--line-hairline) solid var(--border-color-light);
      font-size: var(--text-2xs);
      color: var(--text-muted);
    }
    .fexp__ticket {
      color: var(--heading-color);
      text-decoration: none;
      font-weight: 500;
    }
    .fexp__amount {
      font-variant-numeric: tabular-nums;
      font-weight: 600;
      color: var(--heading-color);
      white-space: nowrap;
    }
    .fexp__rm {
      appearance: none;
      inline-size: var(--control-size-s);
      block-size: var(--control-size-s);
      border: 0;
      border-radius: var(--radius-circle);
      background: transparent;
      color: var(--text-faint);
      font: inherit;
      cursor: pointer;
    }
    .fexp__rm:hover {
      background: var(--bg-ultra-light);
      color: var(--text-color);
    }
    .fexp__empty {
      margin: 0;
      font-size: var(--text-s);
      color: var(--text-muted);
    }
  }
</style>
