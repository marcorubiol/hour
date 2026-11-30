<script lang="ts">
  /**
   * FichaExpenses — gastos de una función, bolo o proyecto, visibles Y
   * editables para TODO el equipo (`read:performance` o `read:money`).
   *
   * Sin cajas anidadas: cabecera en `.ficha-row` (`GASTOS` | total | `+ Gasto`
   * en cápsula discontinua) y lista en filas con filete fino. Un vacío no dice
   * frase triste: la acción `+ Gasto` ya habla por sí sola.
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
  <div class="ficha-row fexp__head-row">
    <span class="ficha-row__label">{t('ficha.expenses', locale)}</span>
    <span class="fexp__total">{totals.join(' + ')}</span>
    <span class="ficha-row__act">
      <button
        type="button"
        class="ficha-add hit"
        data-testid="ficha-add-expense"
        onclick={handleAddClick}
      >{t('books.add_expense_short', locale)}</button>
    </span>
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
              {categoryLabel(e.category, locale)}{#if e.paid_by_name}{' · '}{e.paid_by_name}{/if}{#if e.reimbursed}{' · '}{t('books.reimbursed', locale)}{/if}{#if e.receipt_url}{' · '}<a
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
    .fexp__head-row {
      align-items: center;
    }
    .fexp__total {
      font-variant-numeric: tabular-nums;
      font-weight: 500;
      color: var(--heading-color);
    }
    .fexp__quick {
      display: grid;
      gap: var(--space-xs);
      padding: var(--space-s);
      border: var(--line-hairline) solid var(--border-color-dark);
      border-radius: var(--radius-m);
      background: var(--bg-ultra-light);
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
      background: var(--bg);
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
    }
    .fexp__row {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto auto;
      align-items: baseline;
      gap: var(--space-xs) var(--space-s);
      padding-block: var(--space-xs);
      border-block-end: var(--line-hairline) solid var(--border-color-light);
      font-size: var(--text-s);
    }
    .fexp__row:last-child {
      border-block-end: 0;
      padding-block-end: 0;
    }
    .fexp__main {
      display: grid;
      gap: var(--space-2xs);
      min-inline-size: 0;
    }
    .fexp__desc {
      color: var(--heading-color);
      overflow-wrap: anywhere;
    }
    .fexp__meta {
      font-size: var(--text-xs);
      color: var(--text-muted);
    }
    .fexp__ticket {
      color: var(--heading-color);
      text-decoration: none;
      font-weight: 500;
    }
    .fexp__amount {
      font-variant-numeric: tabular-nums;
      font-weight: 500;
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
    @media (hover: hover) {
      .fexp__rm {
        opacity: 0;
        transition: opacity var(--transition), background var(--transition);
      }
      .fexp__row:hover .fexp__rm,
      .fexp__row:focus-within .fexp__rm {
        opacity: 1;
      }
      .fexp__rm:hover {
        background: var(--bg-box-hover);
        color: var(--text-color);
      }
    }
  }
</style>
