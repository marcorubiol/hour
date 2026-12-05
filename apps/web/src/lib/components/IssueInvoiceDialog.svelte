<script lang="ts">
  /**
   * «Emitir» (K2, ADR-271): the invoice exactly as it will go out, before it
   * does. Issuing has no way back (a factura is then corrected with a
   * rectificativa), so the sheet shows the paper, says what is missing, and
   * fixes it in place, in order (ADR-295): first the company, then the
   * client. Nothing here sends anyone to Ajustes and back.
   *   · the company's fiscal data, in a form right here for who administers
   *     the space (it creates the space's issuer if there is none); for
   *     anyone else, who can;
   *   · who pays, picked here when the draft has nobody;
   *   · the client's fiscal data, in a form right here;
   *   · an intra-EU client still charged VAT: one tap to the reverse charge.
   * «Emitir y descargar PDF» turns on as soon as nothing is missing; it
   * issues and opens the printable page, which opens the print dialog on its
   * own (save as PDF is one of its destinations).
   *
   * No «Emitir y mandar» yet: sending from a mailbox carries no attachment and
   * Zerø Tour does not make the PDF on the server (ADR-271 § Pendiente).
   */

  import { createMutation, createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { tick } from 'svelte';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { ApiError, fetchJSON, mutateJSON } from '$lib/api';
  import { appLocale, t } from '$lib/i18n';
  import { ISSUER_FISCAL_FIELDS } from '$lib/fiscal';
  import { issuerReadiness, workspaceFiscalQueryOptions } from '$lib/issue-readiness';
  import type { MoneyPayer } from '$lib/money';
  import {
    isLegal,
    issueBlockers,
    needsReverseCharge,
    REQUIRED_FISCAL,
    REVERSE_CHARGE_TAX_LINES,
    substitutionChangesNothing,
    type ProformaDocument,
  } from '$lib/proforma';
  import Button from './Button.svelte';
  import Dialog from './Dialog.svelte';
  import FiscalIdentity from './FiscalIdentity.svelte';
  import InvoiceSheet from './InvoiceSheet.svelte';
  import Select from './Select.svelte';
  import { addToast } from './Toast.svelte';

  interface Props {
    open?: boolean;
    invoiceId: string | null;
    onissued?: (invoice: { id: string; number: string | null }) => void;
  }

  let { open = $bindable(false), invoiceId, onissued }: Props = $props();

  const locale = appLocale();
  const queryClient = useQueryClient();

  const docQuery = createQuery(
    ownedStore(() => {
      const id = invoiceId ?? '';
      return {
        queryKey: ['invoice-doc', id] as const,
        enabled: open && !!invoiceId,
        // A look before an act with no way back: read fresh on opening (review M1).
        staleTime: 0,
        refetchOnMount: 'always' as const,
        queryFn: ({ signal }: { signal: AbortSignal }) =>
          fetchJSON<{ document: ProformaDocument }>(`/api/invoices/${encodeURIComponent(id)}/document`, signal),
      };
    }),
  );

  let doc = $derived($docQuery.data?.document ?? null);
  let blockers = $derived(doc ? issueBlockers(doc) : { issuer: [], payer: [] });
  /** The company lacks data (none on file, or a required field empty). */
  let issuerMissing = $derived(!!doc && isLegal(doc) && (doc.issuer.state === 'none' || blockers.issuer.length > 0));
  /** The client lacks data, or there is no client. */
  let payerMissing = $derived(!!doc && isLegal(doc) && (doc.payer.state === 'none' || blockers.payer.length > 0));
  let blocked = $derived(issuerMissing || payerMissing);

  // Who may complete the company's data: the space's owner or admins (the
  // same read and key as Ajustes › Espacio, so the save refreshes both).
  let wsId = $derived(doc?.workspace_id ?? null);
  const issuerQuery = createQuery(ownedStore(() => ({ ...workspaceFiscalQueryOptions(wsId), enabled: open && !!wsId })));
  let issuerCanEdit = $derived(issuerReadiness($issuerQuery.data)?.canEdit ?? false);
  let clientsCanEdit = $derived(issuerReadiness($issuerQuery.data)?.canEditClients ?? true);
  /** The client waits for the company, unless the company is someone else's to complete (or unreadable). */
  let payerTurn = $derived(!issuerMissing || $issuerQuery.isError || ($issuerQuery.isSuccess && !issuerCanEdit));

  // Who pays, picked here when the draft has nobody.
  let noPayer = $derived(!!doc && doc.payer.state === 'none' && !doc.payer_organization_id);
  const payersQuery = createQuery(
    ownedStore(() => ({
      queryKey: ['money-payers', { p: [] as string[], w: wsId ? [wsId] : [] }] as const,
      enabled: open && !!wsId && noPayer,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<{ items: MoneyPayer[] }>(`/api/money/payers?workspace_ids=${encodeURIComponent(wsId ?? '')}`, signal),
    })),
  );
  let payers = $derived(($payersQuery.data?.items ?? []).filter((p) => p.workspace_id === wsId));

  // «Todo listo» once something was missing in this opening and is no more.
  let wasBlocked = $state(false);
  $effect(() => {
    if (blocked) wasBlocked = true;
  });
  $effect(() => {
    if (!open) wasBlocked = false;
  });

  // The company done: on to the client, where the eye goes next.
  let issuerWasMissing = false;
  $effect(() => {
    const missing = issuerMissing;
    if (issuerWasMissing && !missing && open) {
      void tick().then(() => document.querySelector('[data-step="payer"]')?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
    }
    issuerWasMissing = missing;
  });
  let reverse = $derived(doc ? needsReverseCharge(doc) : false);
  /**
   * B3: a rectificativa that substitutes is how the client's data gets
   * corrected, so the client's form is open here; while what it would issue
   * is what already stands, it is not issued (issue_invoice says `no_change`).
   */
  let substitution = $derived(doc?.doc_type === 'rectificativa' && doc.status === 'draft' && doc.rectifies?.mode === 'substitution');
  let unchanged = $derived(doc ? substitutionChangesNothing(doc) : false);

  function fieldsText(fields: readonly string[]): string {
    return fields.map((f) => t(`proforma.field_${f}`, locale)).join(', ');
  }

  function refresh() {
    void queryClient.invalidateQueries({ queryKey: ['invoice-doc', invoiceId ?? ''] });
    void queryClient.invalidateQueries({ queryKey: ['invoices'] });
  }

  /** Setting the same payer again takes its fiscal data into the draft (update_invoice). */
  const repickPayer = createMutation({
    mutationFn: async () =>
      mutateJSON('PATCH', `/api/invoices/${invoiceId}`, { payer_organization_id: doc?.payer_organization_id ?? null }),
    onSuccess: refresh,
  });

  // A payer whose data is on file but not on the draft yet (completed in
  // its record after the draft was made): taken on opening, once.
  let repicked = $state<string | null>(null);
  $effect(() => {
    if (!doc || doc.status !== 'draft' || substitution || !doc.payer_organization_id || doc.payer.state !== 'none') return;
    if (repicked === doc.id) return;
    repicked = doc.id;
    $repickPayer.mutate();
  });

  const setPayer = createMutation({
    mutationFn: async (organizationId: string) =>
      mutateJSON('PATCH', `/api/invoices/${invoiceId}`, { payer_organization_id: organizationId }),
    onSuccess: refresh,
    onError: (err) => addToast({ tone: 'danger', title: t('issue.not_updated', locale), message: errorText(err) }),
  });

  const toReverse = createMutation({
    mutationFn: async () => mutateJSON('PATCH', `/api/invoices/${invoiceId}`, { tax_lines: REVERSE_CHARGE_TAX_LINES }),
    onSuccess: refresh,
    onError: (err) => addToast({ tone: 'danger', title: t('issue.not_updated', locale), message: errorText(err) }),
  });

  function errorText(err: unknown): string {
    const code = err instanceof ApiError ? (err.body?.error as string | undefined) : undefined;
    if (code && ['invoice_final', 'issuer_incomplete', 'payer_incomplete', 'issuer_changed', 'no_change'].includes(code)) {
      return t(`issue.err_${code}`, locale);
    }
    return err instanceof Error ? err.message : t('perf.unexpected', locale);
  }

  const issue = createMutation({
    mutationFn: async (_input: { tab: Window | null }) => {
      const body = await mutateJSON<{ invoice?: { id: string; number: string | null } }>('PATCH', `/api/invoices/${invoiceId}`, {
        status: 'issued',
      });
      if (!body?.invoice) throw new Error(t('books.unexpected_response', locale));
      return body.invoice;
    },
    onSuccess: (invoice, { tab }) => {
      if (tab) tab.location.href = `/invoice/${encodeURIComponent(invoice.id)}?print=1`;
      for (const key of ['invoices', 'money-bolos', 'line-money-fees', 'invoice-doc']) {
        void queryClient.invalidateQueries({ queryKey: [key] });
      }
      addToast({ tone: 'success', message: t('issue.issued', locale, { number: invoice.number ?? '' }) });
      open = false;
      onissued?.(invoice);
    },
    onError: (err, { tab }) => {
      tab?.close();
      addToast({ tone: 'danger', title: t('issue.not_issued', locale), message: errorText(err) });
    },
  });

  function issueAndPrint() {
    if ($issue.isPending || blocked || unchanged) return;
    // Opened inside the click, so no popup blocker stops it; it gets its page
    // once the invoice is issued, or closes if it is not.
    const tab = window.open('', '_blank');
    $issue.mutate({ tab });
  }
</script>

<Dialog bind:open title={t(doc?.doc_type === 'rectificativa' ? 'issue.title_rect' : doc?.doc_type === 'proforma' ? 'issue.title_proforma' : 'issue.title', locale)} size="l">
  {#if !doc}
    <p class="issue__state">{$docQuery.isError ? t('invoice_doc.load_error', locale) : t('issue.loading', locale)}</p>
  {:else}
    <div class="issue">
      {#if blocked}
        <!-- The one amber of the sheet: what is missing, in the order it is done. -->
        <section class="issue__todo" aria-live="polite" data-testid="issue-todo">
          <h3 class="issue__todo-title">{t('issue.missing_title', locale)}</h3>
          <ol class="issue__steps" role="list">
            <li class="issue__step" class:issue__step--done={!issuerMissing} data-step="issuer">
              <h4 class="issue__step-title">
                <span class="issue__step-n" aria-hidden="true">1</span>{t('issue.step_issuer', locale)}
                {#if !issuerMissing}<span class="issue__step-done">{t('issue.step_done', locale)}</span>{/if}
              </h4>
              {#if issuerMissing}
                <p>{t('issue.missing_fields', locale, { fields: fieldsText(blockers.issuer) })}</p>
                {#if issuerCanEdit && wsId}
                  <FiscalIdentity
                    endpoint={`/api/workspaces/${wsId}/fiscal`}
                    queryKey={workspaceFiscalQueryOptions(wsId).queryKey}
                    fields={ISSUER_FISCAL_FIELDS}
                    hint={t('issue.issuer_hint', locale)}
                    idPrefix="issue-issuer"
                    startEditing
                    required={REQUIRED_FISCAL}
                    embedded
                    headless
                    onsaved={refresh}
                  />
                {:else if $issuerQuery.isSuccess}
                  <p class="issue__who">{t('issue.issuer_admin_only', locale)}</p>
                {:else if $issuerQuery.isError}
                  <p class="issue__who" role="alert">
                    {t('issue.issuer_load_error', locale)}
                    <Button size="xs" variant="secondary" onclick={() => void $issuerQuery.refetch()}>{t('ui.retry', locale)}</Button>
                  </p>
                {/if}
              {/if}
            </li>
            <li class="issue__step" class:issue__step--done={!payerMissing} class:issue__step--wait={payerMissing && !payerTurn} data-step="payer">
              <h4 class="issue__step-title">
                <span class="issue__step-n" aria-hidden="true">2</span>{t('issue.step_payer', locale)}{#if doc.payer.name}<span class="issue__step-name">{` · ${doc.payer.name}`}</span>{/if}
                {#if !payerMissing}<span class="issue__step-done">{t('issue.step_done', locale)}</span>{/if}
              </h4>
              {#if payerMissing && !payerTurn}
                <p class="issue__who">{t('issue.payer_wait', locale)}</p>
              {:else if noPayer}
                {#if $payersQuery.isSuccess && payers.length === 0}
                  <p class="issue__who">{t('issue.no_payers', locale)}</p>
                {:else}
                  <Select
                    id="issue-payer-pick"
                    label={t('issue.pick_payer', locale)}
                    value=""
                    disabled={$setPayer.isPending || !$payersQuery.isSuccess}
                    onchange={(event) => {
                      const value = (event.currentTarget as HTMLSelectElement).value;
                      if (value) $setPayer.mutate(value);
                    }}
                  >
                    <option value="">{t('issue.pick_payer_none', locale)}</option>
                    {#each payers as payer (payer.id)}
                      <option value={payer.id}>{payer.name}{payer.has_fiscal_identity ? '' : ` · ${t('books.payer_no_fiscal', locale)}`}</option>
                    {/each}
                  </Select>
                {/if}
              {:else if payerMissing}
                <p>{t('issue.missing_fields', locale, { fields: fieldsText(blockers.payer) })}</p>
                {#if $issuerQuery.isSuccess && !clientsCanEdit}
                  <p class="issue__who">{t('issue.payer_money_only', locale)}</p>
                {:else if doc.payer_organization_id && !substitution}
                  <FiscalIdentity
                    endpoint={`/api/organizations/${doc.payer_organization_id}/fiscal`}
                    queryKey={['organization-fiscal', doc.payer_organization_id]}
                    idPrefix="issue-payer"
                    startEditing
                    required={REQUIRED_FISCAL}
                    embedded
                    headless
                    onsaved={() => $repickPayer.mutate()}
                  />
                {/if}
              {/if}
            </li>
          </ol>
        </section>
      {:else if wasBlocked}
        <p class="issue__ready" aria-live="polite">{t('issue.all_ready', locale)}</p>
      {/if}

      {#if substitution && doc.payer_organization_id}
        <section class="issue__note" aria-live="polite">
          <p>{t(unchanged ? 'issue.client_unchanged' : 'issue.client_fix', locale)}</p>
          <FiscalIdentity
            endpoint={`/api/organizations/${doc.payer_organization_id}/fiscal`}
            queryKey={['organization-fiscal', doc.payer_organization_id]}
            idPrefix="issue-client"
            level={3}
            openAlways
            required={REQUIRED_FISCAL}
            embedded
            onsaved={() => $repickPayer.mutate()}
          />
        </section>
      {/if}

      {#if reverse}
        <section class="issue__note">
          <p>{t('issue.reverse_charge', locale)}</p>
          <Button size="xs" variant="secondary" loading={$toReverse.isPending} onclick={() => $toReverse.mutate()}>
            {t('issue.reverse_charge_apply', locale)}
          </Button>
        </section>
      {/if}

      <div class="issue__paper">
        <InvoiceSheet {doc} {locale} fixLink={false} />
      </div>

      {#if isLegal(doc)}
        <p class="issue__final">{t('issue.final_note', locale)}</p>
      {/if}
    </div>
  {/if}

  {#snippet actions()}
    <Button variant="quiet" onclick={() => (open = false)}>{t('create.cancel', locale)}</Button>
    <Button disabled={!doc || blocked || unchanged} loading={$issue.isPending} onclick={issueAndPrint}>{t('issue.issue_pdf', locale)}</Button>
  {/snippet}
</Dialog>

<style>
  @layer components {
    .issue {
      display: flex;
      flex-direction: column;
      gap: var(--space-m);
    }

    .issue__state {
      color: var(--text-muted);
    }

    .issue__todo,
    .issue__note {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: var(--space-xs);
      padding: var(--space-s) var(--space-m);
      border-radius: var(--radius-m);
      background: var(--bg-ultra-light);
      font-size: var(--text-s);
    }

    .issue__todo {
      border-inline-start: var(--line-bar) solid var(--signal-urgent);
    }

    .issue__todo-title {
      font-size: var(--text-s);
      font-weight: 500;
    }

    /* The steps, in the order they are done: the company, then the client. */
    .issue__steps {
      display: flex;
      flex-direction: column;
      gap: var(--space-s);
      align-self: stretch;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .issue__step {
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
    }
    .issue__step-title {
      display: flex;
      align-items: baseline;
      gap: var(--space-xs);
      font-size: var(--text-s);
      font-weight: 500;
    }
    .issue__step-n {
      font-variant-numeric: tabular-nums;
      color: var(--text-muted);
    }
    .issue__step-name {
      font-weight: 400;
      color: var(--text-muted);
    }
    .issue__step-done {
      font-weight: 400;
      color: var(--text-muted);
    }
    .issue__step--done,
    .issue__step--wait {
      color: var(--text-muted);
    }
    .issue__who {
      color: var(--text-muted);
    }
    .issue__ready {
      font-size: var(--text-s);
    }

    .issue__paper {
      padding: var(--space-l);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-m);
      background: var(--bg);
    }

    .issue__final {
      font-size: var(--text-xs);
      color: var(--text-muted);
    }
  }
</style>
