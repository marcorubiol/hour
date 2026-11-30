<script lang="ts" module>
  /** Una cosa que falta, con su verbo: un toque la resuelve (`onclick`) o lleva a su sitio en la ficha (`href`). */
  export interface FaltaItem {
    id: string;
    text: string;
    /** Tiene prisa (la tabla de señales): ámbar solo si además es la prisa de la pantalla. */
    urgent: boolean;
    verb: { label: string; onclick?: () => void; href?: string; busy?: boolean };
  }
</script>

<script lang="ts">
  /**
   * «FALTA» AL PIE DE LA TARJETA (ADR-310, enmienda ADR-307 § 1 y § 3): una
   * línea, la primera cosa con su verbo y «+n». Lo que falta se resuelve de un
   * toque sin abrir nada (decir que vas, confirmar); lo que pide un formulario
   * lleva a su sitio en la ficha. La lista entera sigue al final de la ficha
   * (`MissingBand`), en la misma voz.
   *
   * Ningún estado solo por color (TDAH): el aro de «falta» siempre; la prisa
   * es ámbar y un paso de peso, y solo una vez por pantalla (`holds`).
   */
  import SavedLine from '$lib/components/SavedLine.svelte';
  import type { SavedMark } from '$lib/saved-mark.svelte';
  import { t, type Locale } from '$lib/i18n';

  interface Props {
    items: readonly FaltaItem[];
    /** La ficha, donde está la lista entera. */
    moreHref?: string;
    /** Esta línea lleva el ámbar de la pantalla (`urgentClaim`). */
    holds?: boolean;
    saved: SavedMark;
    locale: Locale;
  }

  let { items, moreHref, holds = false, saved, locale }: Props = $props();

  let first = $derived(items[0] ?? null);
  let amber = $derived(Boolean(first?.urgent && holds));
</script>

{#if first || saved.current}
  <div class="falta" data-testid="desk-falta">
    {#if first}
      <p class="falta__line">
        <span class="falta__label">{t('record.missing', locale)}</span>
        <span class="falta__text" data-urgent={amber || undefined}
          ><span class="missing-dot" class:missing-dot--urgent={amber} aria-hidden="true"></span>{first.text}</span
        >
        <!-- The verb and «+n» hold together: the «+1» never drops alone (ADR-319). -->
        <span class="falta__end"
          >{#if first.verb.href}<a class="falta__verb hit" href={first.verb.href} data-testid="desk-falta-verb">{first.verb.label}</a
            >{:else if first.verb.onclick}<button
              type="button"
              class="falta__verb hit"
              disabled={first.verb.busy}
              onclick={first.verb.onclick}
              data-testid="desk-falta-verb">{first.verb.label}</button
            >{/if}{#if items.length > 1}{#if moreHref}<a class="falta__more hit" href={moreHref} aria-label={t('desk.falta_more', locale, { n: items.length - 1 })}
                >+{items.length - 1}</a
              >{:else}<span class="falta__more">+{items.length - 1}</span>{/if}{/if}</span
        >
      </p>
    {/if}
    <SavedLine {saved} {locale} testid="desk-falta-saved" />
  </div>
{/if}

<style>
  @layer components {
    .falta {
      position: relative;
      z-index: 2;
      display: grid;
      gap: var(--space-2xs);
      padding-block-start: var(--space-s);
      border-block-start: var(--line-hairline) solid var(--border-color-light);
    }
    .falta__line {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: var(--space-2xs) var(--space-s);
      margin: 0;
      font-size: var(--text-m);
      line-height: 1.4;
    }
    .falta__label {
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      letter-spacing: var(--mono-letter-spacing-loose);
      text-transform: uppercase;
      color: var(--text-faint);
    }
    .falta__text {
      display: inline-flex;
      align-items: baseline;
      gap: var(--space-xs);
    }
    .falta__text .missing-dot {
      align-self: center;
    }
    .falta__text[data-urgent] {
      color: var(--signal-urgent);
      font-weight: var(--signal-urgent-weight);
    }
    /* Un verbo es una palabra, no una caja (ADR-301 § 4). */
    .falta__verb {
      appearance: none;
      padding: 0;
      border: 0;
      background: none;
      color: var(--text-color);
      font: inherit;
      text-decoration: underline;
      text-decoration-thickness: var(--line-hairline);
      text-underline-offset: var(--link-underline-offset);
      white-space: nowrap;
      cursor: pointer;
    }
    .falta__verb:disabled {
      opacity: 0.6;
      cursor: default;
    }
    .falta__end {
      display: inline-flex;
      align-items: baseline;
      gap: var(--space-s);
      white-space: nowrap;
    }
    .falta__more {
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      color: var(--text-faint);
      text-decoration: none;
    }
    a.falta__more {
      text-decoration: underline;
      text-decoration-thickness: var(--line-hairline);
      text-underline-offset: var(--link-underline-offset);
    }
  }
</style>
