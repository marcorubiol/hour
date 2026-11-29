<script lang="ts">
  /**
   * One invoice as a document (ADR-162, ADR-271): a proforma, a factura or a
   * rectificativa, drawn by `InvoiceSheet` on one page that prints. No library
   * and no file: «Imprimir · guardar PDF» is the browser's print, where saving
   * the PDF is one of the destinations. Outside the shell, like the public road
   * sheet, so the paper carries only the document. `?print=1` opens the print
   * dialog once the document is drawn («Emitir y descargar PDF»).
   *
   * An issued factura also downloads as Facturae 3.2.2 (FACe, public
   * theatres) and UBL 2.1 / EN 16931 (France, the Spanish B2B to come).
   */

  import { docTitle } from '$lib/doc-title';
  import { page } from '$app/state';
  import { tick } from 'svelte';
  import { createQuery } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { fetchJSON } from '$lib/api';
  import { retryLoad } from '$lib/load-fail';
  import RecordState from '$lib/components/RecordState.svelte';
  import Button from '$lib/components/Button.svelte';
  import InvoiceSheet from '$lib/components/InvoiceSheet.svelte';
  import { appLocale, t } from '$lib/i18n';
  import { isLegal, titleKey, type ProformaDocument } from '$lib/proforma';

  const locale = appLocale();

  let id = $derived(page.params.id ?? '');

  const queryOptions = ownedStore(() => {
    const k = id;
    return {
      queryKey: ['invoice-doc', k] as const,
      retry: retryLoad,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<{ document: ProformaDocument }>(`/api/invoices/${encodeURIComponent(k)}/document`, signal),
    };
  });
  const query = createQuery(queryOptions);

  let doc = $derived($query.data?.document ?? null);
  let exports = $derived(doc && isLegal(doc) && doc.status !== 'draft');

  let printed = false;
  $effect(() => {
    if (!doc || printed || page.url.searchParams.get('print') !== '1') return;
    printed = true;
    void tick().then(() => window.print());
  });
</script>

<svelte:head>
  <title>{docTitle(doc?.number, t(doc ? titleKey(doc) : 'invoice_doc.title_factura', locale))}</title>
  <meta name="robots" content="noindex" />
</svelte:head>

<main class="pf">
  {#if !doc}
    <RecordState
      loading={$query.isPending}
      error={$query.error}
      missingText={t('invoice_doc.gone', locale)}
      failedText={t('invoice_doc.load_error', locale)}
      onretry={() => void $query.refetch()}
      {locale}
    />
  {:else}
    <div class="pf__bar">
      {#if exports}
        <a class="btn--secondary btn--s" href={`/api/invoices/${doc.id}/facturae`} download>{t('invoice_doc.facturae', locale)}</a>
        <a class="btn--secondary btn--s" href={`/api/invoices/${doc.id}/ubl`} download>{t('invoice_doc.ubl', locale)}</a>
      {/if}
      <Button size="s" onclick={() => window.print()}>{t('proforma.print', locale)}</Button>
    </div>
    <InvoiceSheet {doc} {locale} />
  {/if}
</main>

<style>
  @layer components {
    .pf {
      max-inline-size: 48rem;
      margin-inline: auto;
      padding: var(--space-l) var(--space-m) var(--space-xxl);
    }

    .pf__bar {
      display: flex;
      justify-content: flex-end;
      flex-wrap: wrap;
      gap: var(--space-xs);
      margin-block-end: var(--space-l);
    }

    @media print {
      .pf {
        max-inline-size: none;
        padding: 0;
      }

      .pf__bar {
        display: none;
      }
    }
  }
</style>
