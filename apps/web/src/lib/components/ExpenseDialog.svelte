<script lang="ts">
  /**
   * The one «+ Gasto» (ADR-170): Cuentas, the line's Money module, the bolo's
   * record and Hoy open this dialog, each with its anchors. A record that
   * knows its bolo passes that one and `lockAnchor`.
   *
   * K6 (ADR-272): from the phone, in the venue, three things and the camera
   * first: the ticket's photo, the amount, a big category, and «lo pagué yo /
   * la compañía». The rest (what it was, the day, where it hangs, the
   * currency, who was paid, notes, somebody else who paid) is folded. It
   * opens on today's bolo (`expenseAnchors`, PR #81).
   *
   * «Lo pagó» (79): somebody of the team who advanced it, a person with a
   * dossier in the anchor's space (the base refuses anyone else, 23514).
   * Empty means the company paid. The picker offers the team of that space and,
   * as you type, anybody in its directory; a name that is nobody yet is
   * created there (ADR-107), so the guard always finds the dossier.
   */
  import { createMutation, createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { untrack } from 'svelte';
  import { fetchJSON, mutateJSON } from '$lib/api';
  import Button from '$lib/components/Button.svelte';
  import Dialog from '$lib/components/Dialog.svelte';
  import Fold from '$lib/components/Fold.svelte';
  import Input from '$lib/components/Input.svelte';
  import PersonPicker from '$lib/components/PersonPicker.svelte';
  import Segmented from '$lib/components/Segmented.svelte';
  import Select from '$lib/components/Select.svelte';
  import { addToast } from '$lib/components/Toast.svelte';
  import { toastCreated } from '$lib/created';
  import { localDayISO } from '$lib/datetime';
  import { categoryLabel, EXPENSE_CATEGORIES, parseAmountInput, QUICK_CATEGORIES, type ExpenseAnchor } from '$lib/expense';
  import { FormErrors } from '$lib/form-errors.svelte';
  import { appLocale, t } from '$lib/i18n';
  import { meQueryOptions, teamQueryOptions } from '$lib/nav-queries';
  import { PRIVATE_FILE_ACCEPT, uploadPrivateFile } from '$lib/upload';
  import type { PaletteSearchResult } from '$lib/palette-search';
  import type { PersonOption } from '$lib/persons';

  interface Props {
    open: boolean;
    anchors: ExpenseAnchor[];
    /** The anchor it opens on; the first one if none: today's or the nearest bolo (`expenseAnchors`). */
    anchor?: string;
    /** The anchor is the host's (a bolo's record): it is shown, not chosen. */
    lockAnchor?: boolean;
    currency?: string;
    /** Typed in ⌘K: what it was (163). */
    description?: string;
  }

  let { open = $bindable(false), anchors, anchor, lockAnchor = false, currency = 'EUR', description = '' }: Props = $props();

  const locale = appLocale();
  const queryClient = useQueryClient();
  const formErrors = new FormErrors();
  const uid = $props.id();

  let eAmount = $state('');
  let eCurrency = $state('EUR');
  let eDescription = $state('');
  let eCategory = $state<string>('other');
  let eIncurredOn = $state('');
  let eCounterparty = $state('');
  let eNotes = $state('');
  let eAnchor = $state('');
  let payerText = $state('');
  let payer = $state<PersonOption | null>(null);
  /** «Lo pagué yo» or «La compañía»; «other» is somebody picked in the fold. */
  let paidBy = $state<'company' | 'me' | 'other'>('company');
  let moreOpen = $state(false);
  // The ticket: chosen, shown, uploaded at once (the venue's network is slow;
  // by the time the amount is typed it is up).
  let receiptFile = $state<File | null>(null);
  let receiptPreview = $state<string | null>(null);
  let receiptUrl = $state<string | null>(null);
  let receiptBusy = $state(false);
  let receiptError = $state(false);

  // Each opening starts clean, on the host's anchor. Only the opening: a feed
  // that answers again does not wipe what is being typed.
  $effect(() => {
    if (!open) return;
    untrack(() => {
      eAmount = '';
      eCurrency = currency;
      eDescription = description;
      eCategory = 'other';
      eIncurredOn = localDayISO();
      eCounterparty = '';
      eNotes = '';
      eAnchor = '';
      payerText = '';
      payer = null;
      paidBy = 'company';
      moreOpen = false;
      clearReceipt();
      formErrors.clear();
    });
  });
  // The anchors may answer after the dialog opened (the shell's, 163).
  $effect(() => {
    if (open && !anchors.some((a) => a.value === eAnchor)) {
      eAnchor = untrack(() => (anchor && anchors.some((a) => a.value === anchor) ? anchor : (anchors[0]?.value ?? '')));
    }
  });

  let workspaceId = $derived(anchors.find((a) => a.value === eAnchor)?.workspaceId ?? '');
  // Another space, another directory: who paid has to be of this one.
  let payerSpace = '';
  $effect(() => {
    if (workspaceId !== payerSpace) {
      payerSpace = workspaceId;
      payer = null;
      payerText = '';
    }
  });
  // Typing over a chosen name un-chooses it: an empty field is the company.
  $effect(() => {
    if (payer && payerText !== payer.full_name) payer = null;
  });

  // «Lo pagué yo»: my own dossier in the anchor's space (/api/me). Without one
  // (a login not linked to a person there), the choice is not offered.
  const meQuery = createQuery(ownedStore(() => ({ ...meQueryOptions(), enabled: open })));
  let myPersonId = $derived(
    $meQuery.data?.person_id && $meQuery.data.dossiers.some((d) => d.workspace_id === workspaceId) ? $meQuery.data.person_id : null,
  );
  let paidByOptions = $derived([
    { value: 'company' as const, label: t('expense.paid_company', locale) },
    ...(myPersonId ? [{ value: 'me' as const, label: t('expense.paid_me', locale) }] : []),
  ]);
  /** Who advanced it, as the base stores it. */
  let paidByPersonId = $derived(paidBy === 'me' ? myPersonId : paidBy === 'other' ? (payer?.person_id ?? null) : null);
  // Picking somebody in the fold is «other»; clearing it goes back to the company.
  $effect(() => {
    if (payer) paidBy = 'other';
    else if (paidBy === 'other') paidBy = 'company';
  });

  function clearReceipt() {
    receiptFile = null;
    receiptPreview = null;
    receiptUrl = null;
    receiptBusy = false;
    receiptError = false;
  }

  async function pickReceipt(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || !workspaceId) return;
    clearReceipt();
    receiptFile = file;
    // A data URL, not a blob one: the app's CSP admits `data:` images only.
    if (file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = () => {
        if (receiptFile === file && typeof reader.result === 'string') receiptPreview = reader.result;
      };
      reader.readAsDataURL(file);
    }
    receiptBusy = true;
    try {
      const url = await uploadPrivateFile(workspaceId, 'receipt', file);
      if (receiptFile === file) receiptUrl = url;
    } catch {
      if (receiptFile === file) receiptError = true;
    } finally {
      if (receiptFile === file) receiptBusy = false;
    }
    document.getElementById(amountId)?.focus();
  }

  const teamQuery = createQuery(
    ownedStore(() => teamQueryOptions(workspaceId ? [workspaceId] : [], { enabled: open && Boolean(workspaceId) })),
  );
  let found = $state<PersonOption[]>([]);
  let timer: ReturnType<typeof setTimeout> | undefined;
  $effect(() => {
    const q = payerText.trim();
    clearTimeout(timer);
    if (!open || !workspaceId || q.length < 2 || q === payer?.full_name) return;
    const ws = workspaceId;
    timer = setTimeout(async () => {
      try {
        const r = await fetchJSON<PaletteSearchResult>(
          `/api/search?q=${encodeURIComponent(q)}&workspace_ids=${encodeURIComponent(ws)}`,
        );
        found = r.persons.filter((p) => p.workspace_id === ws).map((p) => ({ person_id: p.person_id, full_name: p.full_name }));
      } catch {
        found = [];
      }
    }, 200);
    return () => clearTimeout(timer);
  });
  let payerOptions = $derived.by(() => {
    const seen = new Map<string, PersonOption>();
    for (const m of $teamQuery.data?.items ?? []) {
      if (m.workspace_id === workspaceId) seen.set(m.person_id, { person_id: m.person_id, full_name: m.full_name });
    }
    for (const p of found) if (!seen.has(p.person_id)) seen.set(p.person_id, p);
    return [...seen.values()].sort((a, b) => a.full_name.localeCompare(b.full_name));
  });

  const categoryOptions = EXPENSE_CATEGORIES.map((c) => ({ value: c, label: categoryLabel(c, locale) }));
  /** The big ones first; the rest of the vocabulary in the fold's select. */
  let otherCategory = $derived(!(QUICK_CATEGORIES as readonly string[]).includes(eCategory));

  /** Every read of expenses: Cuentas', the bolo's and the line's. */
  function refresh() {
    return Promise.all([
      queryClient.invalidateQueries({ queryKey: ['expenses'] }),
      queryClient.invalidateQueries({ queryKey: ['line-expenses'] }),
    ]);
  }

  const createExpense = createMutation({
    mutationFn: async () => {
      const amount = parseAmountInput(eAmount) ?? NaN;
      const [kind, id] = eAnchor.split(':');
      const anchorField =
        kind === 'bolo'
          ? { bolo_id: id }
          : kind === 'performance'
            ? { performance_id: id }
            : kind === 'project'
              ? { project_id: id }
              : { line_id: id };
      const body = await mutateJSON<{ expense?: { id?: string } }>('POST', '/api/expenses', {
        ...anchorField,
        category: eCategory,
        description: eDescription.trim() || categoryLabel(eCategory, locale),
        amount: Number(amount.toFixed(2)),
        currency: eCurrency.trim().toUpperCase(),
        incurred_on: eIncurredOn || null,
        counterparty: eCounterparty.trim() || null,
        notes: eNotes.trim() || null,
        paid_by_person_id: paidByPersonId,
        receipt_url: receiptUrl,
      });
      if (!body?.expense) throw new Error(t('books.unexpected_response', locale));
      return body.expense;
    },
    onSuccess: (expense) => {
      open = false;
      void refresh();
      const id = expense.id;
      toastCreated({
        locale,
        message: t('books.expense_added', locale),
        undo: id
          ? async () => {
              await mutateJSON('DELETE', `/api/expenses/${id}`);
              await refresh();
            }
          : undefined,
      });
    },
    onError: (err) =>
      addToast({
        tone: 'danger',
        title: t('books.expense_not_added', locale),
        message: err instanceof Error ? err.message : t('perf.unexpected', locale),
      }),
  });

  const amountId = `exp-amount-${uid}`;
  const currencyId = `exp-currency-${uid}`;
  const anchorId = `exp-anchor-${uid}`;

  function submit() {
    if ($createExpense.isPending) return;
    formErrors.clear();
    const amount = parseAmountInput(eAmount);
    if (amount === null || amount <= 0) {
      formErrors.set(amountId, t('books.amount_gt_zero', locale));
    }
    if (!/^[A-Z]{3}$/.test(eCurrency.trim().toUpperCase())) formErrors.set(currencyId, t('books.currency_code', locale));
    if (!eAnchor) formErrors.set(anchorId, t('books.pick_anchor', locale));
    if (formErrors.any) {
      // A field that lives in the fold opens it first, so the focus lands.
      if (formErrors.of(currencyId) || formErrors.of(anchorId)) moreOpen = true;
      return void formErrors.focusFirst();
    }
    $createExpense.mutate();
  }
</script>

<Dialog bind:open title={t('books.add_expense', locale)} size="s">
  <form
    class="expense-form"
    novalidate
    oninput={formErrors.onedit}
    onchange={formErrors.onedit}
    onsubmit={(e) => {
      e.preventDefault();
      submit();
    }}
  >
    <!-- The camera first (K6): one big tile; on a phone it opens the camera. -->
    <label class="expense-photo" class:expense-photo--done={receiptFile}>
      <!-- No `capture`: the phone offers the camera, the library or a file (a PDF ticket) (M6). -->
      <input type="file" accept={PRIVATE_FILE_ACCEPT} onchange={pickReceipt} disabled={!workspaceId} />
      {#if receiptPreview}
        <img src={receiptPreview} alt={t('expense.photo_alt', locale)} />
      {/if}
      <span class="expense-photo__word">
        {#if receiptBusy}{t('expense.photo_uploading', locale)}
        {:else if receiptError}{t('expense.photo_failed', locale)}
        {:else if receiptFile}{receiptPreview ? t('expense.photo_change', locale) : receiptFile.name}
        {:else}{t('expense.photo', locale)}{/if}
      </span>
    </label>

    <Input
      id={amountId}
      label={t('books.amount_cur', locale, { currency: eCurrency || 'EUR' })}
      inputmode="decimal"
      autocomplete="off"
      bind:value={eAmount}
      required
      error={formErrors.of(amountId)}
    />

    <fieldset class="expense-cats">
      <legend>{t('books.category', locale)}</legend>
      {#each QUICK_CATEGORIES as c (c)}
        <button type="button" class="expense-cat" aria-pressed={eCategory === c} onclick={() => (eCategory = c)}>{categoryLabel(c, locale)}</button>
      {/each}
      <button type="button" class="expense-cat" aria-pressed={otherCategory} onclick={() => { if (!otherCategory) eCategory = 'other'; moreOpen = true; }}>
        {otherCategory && eCategory !== 'other' ? categoryLabel(eCategory, locale) : t('expense.cat_more', locale)}
      </button>
    </fieldset>

    {#if paidByOptions.length > 1}
      <Segmented
        ariaLabel={t('books.paid_by', locale)}
        options={paidByOptions}
        value={paidBy === 'other' ? undefined : paidBy}
        onchange={(v) => {
          paidBy = v;
          payer = null;
          payerText = '';
        }}
      />
    {/if}

    <Fold word={t('expense.more', locale)} bind:open={moreOpen}>
      <Input label={t('books.description', locale)} bind:value={eDescription} placeholder={categoryLabel(eCategory, locale)} />
      <Input label={t('perf.date', locale)} type="date" bind:value={eIncurredOn} />
      <Select label={t('books.category', locale)} bind:value={eCategory} options={categoryOptions} />
      <Select
        id={anchorId}
        label={t('books.anchor', locale)}
        bind:value={eAnchor}
        options={anchors.map((a) => ({ value: a.value, label: a.label }))}
        disabled={lockAnchor}
        required
        error={formErrors.of(anchorId)}
      />
      <Input id={currencyId} label={t('books.currency', locale)} bind:value={eCurrency} placeholder="EUR" error={formErrors.of(currencyId)} />
      {#if workspaceId}
        <PersonPicker
          options={payerOptions}
          {workspaceId}
          label={t('expense.paid_other', locale)}
          placeholder={t('books.paid_by_ph', locale)}
          helper={payer ? t('books.paid_by_owed', locale, { name: payer.full_name }) : t('books.paid_by_company', locale)}
          {locale}
          bind:text={payerText}
          onpick={(p) => (payer = p)}
        />
      {/if}
      <Input label={t('books.counterparty_paid', locale)} bind:value={eCounterparty} placeholder={t('books.ph_counterparty', locale)} />
      <Input label={t('books.notes', locale)} bind:value={eNotes} />
    </Fold>
    <button type="submit" hidden aria-hidden="true"></button>
  </form>
  {#snippet actions()}
    <Button variant="quiet" onclick={() => (open = false)}>{t('create.cancel', locale)}</Button>
    <Button onclick={submit} loading={$createExpense.isPending} disabled={receiptBusy}>{t('composer.add', locale)}</Button>
  {/snippet}
</Dialog>

<style>
  @layer components {
    /* The dialog's fields are rows, one under the other (ADR-139 p4). */
    .expense-form {
      display: flex;
      flex-direction: column;
      gap: var(--field-gap);
      margin-block-start: var(--space-s);
    }

    /* The fold sits in the form's column, not inset like a page section. */
    .expense-form :global(.fold) {
      padding: 0;
    }

    /* The ticket's tile: the biggest target on the sheet (K6). */
    .expense-photo {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: var(--space-s);
      min-block-size: var(--expense-photo-height);
      padding: var(--space-s);
      border: var(--line-thin) dashed var(--border-color-dark);
      border-radius: var(--radius-l);
      background: var(--bg-ultra-light);
      color: var(--text-color);
      font-weight: 500;
      cursor: pointer;
    }
    .expense-photo:focus-within {
      outline: var(--focus-width) solid var(--focus-color);
      outline-offset: var(--focus-offset);
    }
    .expense-photo input {
      position: absolute;
      inset: 0;
      opacity: 0;
      cursor: pointer;
    }
    .expense-photo--done {
      justify-content: flex-start;
      border-style: solid;
    }
    .expense-photo img {
      inline-size: var(--expense-photo-thumb);
      block-size: var(--expense-photo-thumb);
      object-fit: cover;
      border-radius: var(--radius-m);
    }

    .expense-cats {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--space-xs);
      margin: 0;
      padding: 0;
      border: 0;
    }
    .expense-cats legend {
      margin-block-end: var(--space-xs);
      font-size: var(--text-s);
      color: var(--text-muted);
    }
    .expense-cat {
      min-block-size: var(--expense-cat-height);
      padding-inline: var(--space-s);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--btn-border-radius);
      background: var(--bg);
      color: var(--text-color);
      font-size: var(--text-m);
      cursor: pointer;
    }
    .expense-cat[aria-pressed='true'] {
      color: var(--heading-color);
      font-weight: 500;
      background: var(--bg-light);
      border-color: var(--border-color-dark);
      box-shadow: inset 0 0 0 var(--line-hairline) var(--border-color-dark);
    }
  }
</style>
