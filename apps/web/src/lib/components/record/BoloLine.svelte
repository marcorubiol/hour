<script lang="ts">
  /**
   * El bolo en una línea (ADR-270 § 5, pieza «dinero» de la ficha, ADR-307):
   * «Bolo 2 funciones · cobrado en parte · 5.200 € ›», que abre el bolo. Solo
   * para quien lee dinero: el enlace función↔bolo se lee por la puerta de
   * `read:money`, y sin fila la línea calla («no te toca» y «sin bolo» se ven
   * igual). Las mismas claves que la función: una sola respuesta.
   */
  import { createQuery } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { performanceBoloQueryOptions, projectBolosQueryOptions } from '$lib/bolo-queries';
  import { boloLineText, booksHref, type BooksHere } from '$lib/bolo-pick';
  import { lensOn } from '$lib/lenses.svelte';
  import { t, type Locale } from '$lib/i18n';

  interface Props {
    performanceId: string;
    projectId: string;
    here?: BooksHere;
    locale: Locale;
  }

  let { performanceId, projectId, here, locale }: Props = $props();

  const link = createQuery(ownedStore(() => performanceBoloQueryOptions(performanceId)));
  let boloId = $derived($link.data?.readable ? $link.data.bolo_id : null);
  const bolos = createQuery(ownedStore(() => projectBolosQueryOptions(projectId, Boolean(boloId))));
  let bolo = $derived(($bolos.data?.items ?? []).find((b) => b.id === boloId) ?? null);
  let href = $derived(bolo && lensOn('books') ? booksHref(projectId, { boloId: bolo.id, here }) : null);
</script>

{#if bolo}
  <p class="bolo-line" data-testid="perf-bolo-head">
    <span class="bolo-line__eye">{t('perf.bolo', locale)}</span>{' '}
    {#if href}<a href={href} data-testid="perf-bolo-money">{boloLineText(bolo, locale)} ›</a>{:else}<span>{boloLineText(bolo, locale)}</span>{/if}
  </p>
{/if}

<style>
  @layer components {
    .bolo-line {
      margin: 0;
      font-size: var(--text-s);
    }
    .bolo-line__eye {
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      letter-spacing: var(--mono-letter-spacing);
      text-transform: uppercase;
      color: var(--text-faint);
    }
  }
</style>
