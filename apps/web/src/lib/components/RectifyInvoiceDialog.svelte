<script lang="ts">
  /**
   * «Rectificar» (K2, ADR-271): an issued invoice is corrected with another
   * invoice that says which it corrects. The person says what happened, in
   * their words; `$lib/rectify` turns it into the law (mode, Verifactu code,
   * Facturae subject). The draft then goes through the same «Emitir» sheet.
   */

  import { createMutation, useQueryClient } from '@tanstack/svelte-query';
  import { ApiError, mutateJSON } from '$lib/api';
  import { appLocale, t } from '$lib/i18n';
  import { fmtFee, type MoneyInvoiceItem } from '$lib/money';
  import { parseAmountInput } from '$lib/expense';
  import { RECTIFY_INTENTS, rectifyBase, type RectifyIntent } from '$lib/rectify';
  import Button from './Button.svelte';
  import Dialog from './Dialog.svelte';
  import Input from './Input.svelte';
  import Radio from './Radio.svelte';
  import { addToast } from './Toast.svelte';

  interface Props {
    open?: boolean;
    invoice: MoneyInvoiceItem | null;
    /** The draft rectificativa, to issue next. */
    oncreated?: (id: string) => void;
  }

  let { open = $bindable(false), invoice, oncreated }: Props = $props();

  const locale = appLocale();
  const queryClient = useQueryClient();
  const INTENTS = Object.keys(RECTIFY_INTENTS) as RectifyIntent[];

  let intent = $state<string | null>('amount');
  /** A number input binds a number once typed; read it through `String`. */
  let amount = $state<string | number>('');
  let reason = $state('');
  let reasonTouched = false;

  // Opening on an invoice starts from its standing base and the intent's words.
  $effect(() => {
    if (!open || !invoice) return;
    intent = 'amount';
    amount = String(invoice.subtotal);
    reason = t('rectify.reason_amount', locale);
    reasonTouched = false;
  });

  function pick(next: RectifyIntent) {
    if (!reasonTouched) reason = t(`rectify.reason_${next}`, locale);
  }

  let plan = $derived(RECTIFY_INTENTS[(intent ?? 'amount') as RectifyIntent]);
  let base = $derived(
    rectifyBase((intent ?? 'amount') as RectifyIntent, parseAmountInput(amount)),
  );

  const create = createMutation({
    mutationFn: async () => {
      const body = await mutateJSON<{ invoice?: { id: string } }>('POST', `/api/invoices/${invoice!.id}/rectificativa`, {
        intent,
        subtotal: base === 'invalid' ? null : base,
        reason: reason.trim(),
      });
      if (!body?.invoice) throw new Error(t('books.unexpected_response', locale));
      return body.invoice;
    },
    onSuccess: (draft) => {
      void queryClient.invalidateQueries({ queryKey: ['invoices'] });
      open = false;
      oncreated?.(draft.id);
    },
    onError: (err) => {
      const code = err instanceof ApiError ? (err.body?.error as string | undefined) : undefined;
      addToast({
        tone: 'danger',
        title: t('rectify.not_created', locale),
        message: code && ['draft_exists', 'no_difference'].includes(code) ? t(`rectify.err_${code}`, locale) : err instanceof Error ? err.message : t('perf.unexpected', locale),
      });
    },
  });

  /**
   * M9: what the rectificativa will carry, said while typing: by difference,
   * the corrected base less what stands (`invoice.subtotal`, folded).
   */
  let difference = $derived(
    invoice && plan.mode === 'difference' && typeof base === 'number' ? Math.round((base - Number(invoice.subtotal)) * 100) / 100 : null,
  );

  let ready = $derived(!!invoice && base !== 'invalid' && reason.trim().length > 0);
</script>

<Dialog bind:open title={t('rectify.title', locale)} size="m" description={invoice ? `${invoice.number ?? ''} · ${fmtFee(invoice.total, invoice.currency)}` : ''}>
  {#if invoice}
    <form class="rect" novalidate onsubmit={(e) => { e.preventDefault(); if (ready) $create.mutate(); }}>
      <fieldset class="rect__intents">
        <legend>{t('rectify.what', locale)}</legend>
        {#each INTENTS as key (key)}
          <Radio name="rect-intent" value={key} bind:group={intent} label={t(`rectify.intent_${key}`, locale)} onchange={() => pick(key)} />
        {/each}
      </fieldset>
      {#if plan.asksAmount}
        <Input
          id="rect-amount"
          inputmode="decimal"
          autocomplete="off"
          label={t('rectify.amount', locale, { currency: invoice.currency })}
          bind:value={amount}
          error={base === 'invalid' ? t('rectify.amount_invalid', locale) : undefined}
        />
      {/if}
      {#if difference !== null}
        <p class="rect__diff" aria-live="polite">
          {difference === 0
            ? t('rectify.diff_none', locale)
            : t('rectify.diff', locale, { amount: fmtFee(difference, invoice.currency), from: fmtFee(Number(invoice.subtotal), invoice.currency) })}
        </p>
      {/if}
      <Input id="rect-reason" label={t('rectify.reason', locale)} bind:value={reason} oninput={() => (reasonTouched = true)} />
      <p class="rect__note">{t(`rectify.explain_${plan.mode}`, locale)}</p>
      <button type="submit" hidden aria-hidden="true"></button>
    </form>
  {/if}
  {#snippet actions()}
    <Button variant="quiet" onclick={() => (open = false)}>{t('create.cancel', locale)}</Button>
    <Button disabled={!ready} loading={$create.isPending} onclick={() => $create.mutate()}>{t('rectify.make_draft', locale)}</Button>
  {/snippet}
</Dialog>

<style>
  @layer components {
    .rect {
      display: flex;
      flex-direction: column;
      gap: var(--space-m);
    }

    .rect__intents {
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
      margin: 0;
      padding: 0;
      border: 0;
    }

    .rect__intents legend {
      margin-block-end: var(--space-xs);
      font-size: var(--text-s);
      font-weight: 500;
    }

    .rect__diff {
      font-size: var(--text-s);
      font-variant-numeric: tabular-nums;
    }

    .rect__note {
      font-size: var(--text-xs);
      color: var(--text-muted);
    }
  }
</style>
