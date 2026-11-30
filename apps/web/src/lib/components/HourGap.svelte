<script lang="ts">
  /**
   * EL HUECO DE LA HORA (ADR-310): lo que falta va en su sitio. Un viaje sin
   * hora no dice «sin hora» en grande: en el sitio de la hora hay un hueco,
   * «◌ Salida --:-- Ponla», que se toca y abre el elegidor (las tres horas
   * que propone Hour y «Otra hora», `TripDeparture`) encima de lo tocado.
   *
   * No depende del color (TDAH): el aro de «falta» (`.missing-dot`, el que ya
   * usa Hoy) y la caja de raya continua dicen que falta; el ámbar y su paso de
   * peso, solo si es la prisa de la pantalla. Quien no puede ponerla ve el
   * hueco sin verbo y sin puerta.
   */
  import { t, type Locale } from '$lib/i18n';

  interface Props {
    /** El id del elegidor (un `popover`) que abre; null si no se puede poner. */
    chooser?: string | null;
    /** La prisa de la pantalla (una vez por pantalla, ADR-284). */
    urgent?: boolean;
    locale: Locale;
    testid?: string;
  }

  let { chooser = null, urgent = false, locale, testid = 'hour-gap' }: Props = $props();
</script>

{#if chooser}
  <button
    type="button"
    class="gap"
    data-urgent={urgent || undefined}
    popovertarget={chooser}
    style:anchor-name={`--${chooser}`}
    aria-label={t('gap.departure_aria', locale)}
    data-testid={testid}
    ><span class="missing-dot" class:missing-dot--urgent={urgent} aria-hidden="true"></span><span class="gap__word">{t('gap.departure', locale)}</span
    ><span class="gap__hour" aria-hidden="true">--:--</span><span class="gap__verb">{t('gap.put', locale)}</span></button
  >
{:else}
  <span class="gap gap--still" data-testid={testid}
    ><span class="missing-dot" aria-hidden="true"></span><span class="gap__word">{t('gap.departure', locale)}</span
    ><span class="gap__hour" aria-label={t('departure.no_hour', locale)}>--:--</span></span
  >
{/if}

<style>
  @layer components {
    .gap {
      position: relative;
      z-index: 2;
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
      min-block-size: max(var(--control-size-m), var(--touch-target));
      padding: 0 var(--space-s);
      border: var(--line-thin) solid currentColor;
      border-radius: var(--radius-m);
      background: none;
      color: var(--text-muted);
      font-family: var(--font-sans);
      font-size: var(--text-l);
      font-weight: 400;
      line-height: 1.2;
      white-space: nowrap;
      cursor: pointer;
    }
    .gap--still {
      cursor: default;
    }
    .gap__hour {
      font-family: var(--font-mono);
      letter-spacing: var(--mono-letter-spacing);
      color: var(--text-color);
    }
    .gap__verb {
      color: var(--text-color);
      text-decoration: underline;
      text-decoration-thickness: var(--line-hairline);
      text-underline-offset: var(--link-underline-offset);
    }
    .gap[data-urgent] {
      color: var(--signal-urgent);
      font-weight: var(--signal-urgent-weight);
    }
    .gap[data-urgent] .gap__verb {
      color: inherit;
    }
    @media (hover: hover) {
      button.gap:hover {
        background: color-mix(in oklch, currentColor 12%, transparent);
      }
    }
    button.gap:focus-visible {
      outline: var(--focus-width) solid var(--focus-color);
      outline-offset: var(--focus-offset);
    }
  }
</style>
