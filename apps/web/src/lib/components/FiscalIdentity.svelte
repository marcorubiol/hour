<script lang="ts">
  /**
   * One party's fiscal data, read and written through `endpoint` (GET and
   * PUT, a `FiscalBlockResponse`): an organization's as payer (ADR-102 phase
   * 2b, `/api/organizations/:id/fiscal`) or the space's as issuer (ADR-168,
   * `/api/workspaces/:id/fiscal`, which adds the bank account). The caller
   * names the fields; the block draws them in that order.
   *
   * Renders nothing for someone who can neither read nor edit them. `onsaved`
   * lets the caller follow up (Books re-sets the payer of a draft so it picks
   * the new data before issuing).
   */
  import BlockHead from '$lib/components/BlockHead.svelte';
  import EmptyLine from '$lib/components/EmptyLine.svelte';
  import { createMutation, createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { fetchJSON, mutateJSON } from '$lib/api';
  import {
    EINVOICE_FISCAL_FIELD_SET,
    RECEIVER_FISCAL_FIELDS,
    receiverFiscalSummary,
    type FiscalBlockResponse,
    type FiscalField,
  } from '$lib/fiscal';
  import { appLocale, t } from '$lib/i18n';
  import Button from './Button.svelte';
  import Input from './Input.svelte';
  import { addToast } from './Toast.svelte';
  import { countryCode } from '$lib/einvoice/country';
  import { ApiError } from '$lib/api';

  interface Props {
    /** GET reads the block, PUT saves it. */
    endpoint: string;
    queryKey: readonly unknown[];
    /** What the form asks, in order. `legal_name` is always first and required. */
    fields?: readonly FiscalField[];
    /** The block's head; «Datos fiscales» by default. */
    title?: string;
    /** The line under the form: what this party's data is for. */
    hint?: string;
    /** A line under the summary (where the record comes from). */
    note?: string;
    /** Prefix for the form's ids (two blocks on one page must not collide). */
    idPrefix?: string;
    /** Open the form straight away when there is nothing yet, or when one of `required` is missing. */
    startEditing?: boolean;
    /** Open the form straight away whatever is on file (a rectificativa that corrects the client's data). */
    openAlways?: boolean;
    /**
     * Fields a document needs (the «Emitir» sheet): the form opens while one
     * is missing and stays open after a save that leaves one empty.
     */
    required?: readonly FiscalField[];
    /** Inside another sheet with its own «Cancelar»: no second one here. */
    embedded?: boolean;
    /** Inside a sheet or a step that already names it: no head of its own. */
    headless?: boolean;
    /** After a save; `complete` when no field of `required` is left empty. */
    onsaved?: (complete: boolean) => void;
    /** The head's rank where it sits: a block of the page (2) or inside one (3). */
    level?: 2 | 3;
    /** Always draw the head, with the empty line under it, as a block among
        headed blocks (Ajustes). Without it an empty block is one labelled line. */
    headed?: boolean;
    /** The block's anchor (`#fiscal`) and the class of the page it sits in. */
    id?: string;
    class?: string;
  }

  let {
    endpoint,
    queryKey,
    fields = RECEIVER_FISCAL_FIELDS,
    title,
    hint,
    note,
    idPrefix = 'fiscal',
    startEditing = false,
    openAlways = false,
    required = [],
    embedded = false,
    headless = false,
    onsaved,
    level = 3,
    headed = false,
    id,
    class: className,
  }: Props = $props();

  const locale = appLocale();
  let heading = $derived(title ?? t('fiscal.title', locale));
  const queryClient = useQueryClient();

  const query = createQuery(
    ownedStore(() => ({
      queryKey,
      queryFn: ({ signal }: { signal: AbortSignal }) => fetchJSON<FiscalBlockResponse>(endpoint, signal),
    })),
  );
  let data = $derived($query.data ?? null);
  let fiscal = $derived(data?.fiscal ?? null);
  let visible = $derived(Boolean(data && (data.can_edit || fiscal || data.hidden)));

  let editing = $state(false);
  let einvoiceOpen = $state(false);
  let draft = $state<Record<FiscalField, string>>(blank());
  let coreFields = $derived(fields.filter((f) => !EINVOICE_FISCAL_FIELD_SET.has(f)));
  let einvoiceFields = $derived(fields.filter((f) => EINVOICE_FISCAL_FIELD_SET.has(f)));

  function blank(): Record<FiscalField, string> {
    return Object.fromEntries(fields.map((k) => [k, ''])) as Record<FiscalField, string>;
  }

  function edit() {
    const next = blank();
    for (const k of fields) next[k] = fiscal?.[k] ?? '';
    draft = next;
    einvoiceOpen = einvoiceFields.some((k) => Boolean(next[k]?.trim()));
    fieldErrors = {};
    editing = true;
  }

  /** A required field still empty on file. */
  let missingRequired = $derived(required.some((k) => !(fiscal?.[k] ?? '').trim()));

  // Once: after a cancel the form stays closed.
  let autoOpened = false;
  $effect(() => {
    if (!autoOpened && data?.can_edit && (openAlways || (startEditing && (!fiscal || missingRequired)))) {
      autoOpened = true;
      edit();
    }
  });

  let fieldErrors = $state<Partial<Record<FiscalField, string>>>({});
  $effect(() => {
    void draft.country;
    void draft.siren;
    void draft.peppol_endpoint;
    void draft.dir3_accounting_office;
    void draft.dir3_managing_body;
    void draft.dir3_processing_unit;
    fieldErrors = {};
  });

  function placeholderFor(field: FiscalField): string | undefined {
    if (field === 'country') return t('fiscal.country_ph', locale);
    if (field === 'siren') return t('fiscal.siren_ph', locale);
    if (field === 'peppol_endpoint') return t('fiscal.peppol_endpoint_ph', locale);
    if (field === 'dir3_accounting_office' || field === 'dir3_managing_body' || field === 'dir3_processing_unit') {
      return t('fiscal.dir3_ph', locale);
    }
    return undefined;
  }

  function errorForIssue(path: string | undefined): { field: FiscalField; message: string } | null {
    if (path === 'country') return { field: 'country', message: t('fiscal.country_invalid', locale) };
    if (path === 'siren') return { field: 'siren', message: t('fiscal.siren_invalid', locale) };
    if (path === 'peppol_endpoint') return { field: 'peppol_endpoint', message: t('fiscal.peppol_endpoint_invalid', locale) };
    if (path === 'dir3_accounting_office' || path === 'dir3_managing_body' || path === 'dir3_processing_unit') {
      return { field: path, message: t('fiscal.dir3_invalid', locale) };
    }
    return null;
  }

  const save = createMutation({
    mutationFn: () =>
      mutateJSON('PUT', endpoint, {
        ...Object.fromEntries(fields.map((k) => [k, draft[k].trim() || null])),
        legal_name: draft.legal_name.trim(),
      }),
    onSuccess: () => {
      // Still a required field empty: the form stays where it is (M5).
      const incomplete = required.some((k) => !(draft[k] ?? '').trim());
      editing = incomplete;
      addToast({ tone: 'success', message: t('fiscal.saved', locale) });
      void queryClient.invalidateQueries({ queryKey: [...queryKey] });
      void queryClient.invalidateQueries({ queryKey: ['proforma'] });
      // «Emitir» reads the document fresh: it must not say a party lacks data just saved (ADR-295).
      void queryClient.invalidateQueries({ queryKey: ['invoice-doc'] });
      void queryClient.invalidateQueries({ queryKey: ['money-payers'] });
      void queryClient.invalidateQueries({ queryKey: ['invoices'] });
      onsaved?.(!incomplete);
    },
    onError: (err) => {
      // A refused field is said under its field, in words (B8, ADR-271).
      const issues = err instanceof ApiError ? (err.body?.issues as { path?: string }[] | undefined) : undefined;
      for (const issue of issues ?? []) {
        const hit = errorForIssue(issue.path);
        if (hit) {
          fieldErrors = { ...fieldErrors, [hit.field]: hit.message };
          if (EINVOICE_FISCAL_FIELD_SET.has(hit.field)) einvoiceOpen = true;
          document.getElementById(`${idPrefix}-${hit.field}`)?.focus();
          return;
        }
      }
      addToast({
        tone: 'danger',
        title: t('fiscal.not_saved', locale),
        message: t('fiscal.not_saved_hint', locale),
      });
    },
  });

  let legalNameError = $state<string | undefined>();
  $effect(() => {
    void draft.legal_name;
    legalNameError = undefined;
  });

  function submit(ev: SubmitEvent) {
    ev.preventDefault();
    if (!draft.legal_name.trim()) {
      // Said under the field (ADR-139 p7), never as a toast.
      legalNameError = t('fiscal.legal_name_required', locale);
      document.getElementById(`${idPrefix}-legal_name`)?.focus();
      return;
    }
    if (fields.includes('country')) {
      const raw = (draft.country ?? '').trim();
      const code = raw ? countryCode(raw) : '';
      if (code === null) {
        fieldErrors = { ...fieldErrors, country: t('fiscal.country_invalid', locale) };
        document.getElementById(`${idPrefix}-country`)?.focus();
        return;
      }
      draft.country = code;
    }
    if (!$save.isPending) $save.mutate();
  }
</script>

{#if visible}
  <section class={['org-fiscal', className]} {id} aria-label={heading}>
    {#if headless}
      <!-- The sheet or the step around it names the block. -->
    {:else if !editing && !fiscal && !headed}
      <!-- Nothing on file: the block is one line, with its way in. -->
      <EmptyLine label={heading} text={t(data?.hidden ? 'proforma.party_hidden' : 'fiscal.none', locale)}>
        {#if data?.can_edit}
          <button type="button" class="empty-line__act" onclick={edit}>{t('fiscal.add', locale)}</button>
        {/if}
      </EmptyLine>
    {:else}
      <BlockHead title={heading} {level}>
        {#if data?.can_edit && !editing}
          <button type="button" class="block-head__act" onclick={edit}>{t(fiscal ? 'fiscal.edit' : 'fiscal.add', locale)}</button>
        {/if}
      </BlockHead>
    {/if}

    {#if editing}
      <form class="org-fiscal__form" onsubmit={submit}>
        {#each coreFields as field (field)}
          <Input
            id={`${idPrefix}-${field}`}
            label={t(`fiscal.${field}`, locale)}
            bind:value={draft[field]}
            required={field === 'legal_name'}
            error={field === 'legal_name' ? legalNameError : fieldErrors[field]}
            placeholder={placeholderFor(field)}
          />
        {/each}
        {#if einvoiceFields.length > 0}
          <details class="org-fiscal__einvoice" bind:open={einvoiceOpen}>
            <summary class="org-fiscal__einvoice-head">{t('fiscal.einvoice_toggle', locale)}</summary>
            <div class="org-fiscal__einvoice-fields">
              {#each einvoiceFields as field (field)}
                <Input
                  id={`${idPrefix}-${field}`}
                  label={t(`fiscal.${field}`, locale)}
                  bind:value={draft[field]}
                  error={fieldErrors[field]}
                  placeholder={placeholderFor(field)}
                />
              {/each}
            </div>
          </details>
        {/if}
        <p class="org-fiscal__hint">{hint ?? t('fiscal.hint', locale)}</p>
        <div class="org-fiscal__actions">
          {#if !embedded}<Button size="xs" variant="quiet" onclick={() => (editing = false)}>{t('create.cancel', locale)}</Button>{/if}
          <Button size="xs" type="submit" loading={$save.isPending}>{t('fiscal.save', locale)}</Button>
        </div>
      </form>
    {:else if fiscal}
      <p class="org-fiscal__summary">{receiverFiscalSummary({ legal_name: fiscal.legal_name ?? null, tax_id: fiscal.tax_id ?? null, city: fiscal.city ?? null })}</p>
      {#if note}<p class="org-fiscal__hint">{note}</p>{/if}
    {:else if headed}
      <EmptyLine text={t(data?.hidden ? 'proforma.party_hidden' : 'fiscal.none', locale)} />
    {/if}
  </section>
{/if}

<style>
  @layer components {
    .org-fiscal {
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
    }

    .org-fiscal__actions {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-s);
    }
    .org-fiscal__actions {
      justify-content: flex-end;
    }
    /* Field rows, one under the other (ADR-139 p4). */
    .org-fiscal__form {
      display: flex;
      flex-direction: column;
    }
    .org-fiscal__summary {
      font-size: var(--text-s);
    }
    .org-fiscal__hint {
      font-size: var(--text-xs);
      color: var(--text-faint);
    }
    .org-fiscal__einvoice {
      margin-block-start: var(--space-xs);
    }
    .org-fiscal__einvoice-head {
      cursor: pointer;
      padding-block: var(--space-xs);
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      color: var(--text-muted);
    }
    .org-fiscal__einvoice-fields {
      display: flex;
      flex-direction: column;
    }
  }
</style>
