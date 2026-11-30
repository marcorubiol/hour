<script lang="ts">
  /**
   * EL HUECO DE LA HORA (ADR-310): lo que falta va en su sitio. Un viaje sin
   * hora no dice «sin hora» en grande: en el sitio de la hora hay un hueco,
   * «◌ Salida --:--», que se toca entero y abre el elegidor (las tres horas
   * que propone Hour y «Otra hora», `TripDeparture`) encima de lo tocado.
   * Sin verbo (Marco, 30-11: «Ponla» sobraba): el hueco es el botón, lo
   * dice un subrayado fino, y su nombre accesible es la acción entera
   * («Poner la hora de salida»).
   *
   * No depende del color (TDAH): el aro de «falta» (`.missing-dot`, el que ya
   * usa Hoy) y las rayas de la hora dicen que falta; el ámbar y su paso de
   * peso, solo si es la prisa de la pantalla. Quien no puede ponerla ve el
   * hueco sin subrayado y sin puerta.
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
    ><span class="missing-dot" class:missing-dot--urgent={urgent} aria-hidden="true"></span><span class="gap__face" aria-hidden="true"
      ><span class="gap__word">{t('gap.departure', locale)}</span> <span class="gap__hour">--:--</span></span
    ></button
  >
{:else}
  <span class="gap gap--still" data-testid={testid}
    ><span class="missing-dot" aria-hidden="true"></span><span class="gap__word">{t('gap.departure', locale)}</span
    ><span class="gap__hour" aria-label={t('departure.no_hour', locale)}>--:--</span></span
  >
{/if}

<style>
  @layer components {
    /* A LINE OF TEXT, NOT A BOX (Marco, 30-11): the ring and «Salida --:--»,
       at the piece's text size, under the phrase; the whole of it is the
       button, a fine underline says it is touched. It reaches 44 px on a
       touch screen without drawing them. */
    .gap {
      position: relative;
      z-index: 2;
      display: inline-flex;
      align-items: center;
      justify-self: start;
      align-self: start;
      gap: var(--space-xs);
      min-block-size: var(--touch-target);
      padding: 0;
      border: 0;
      background: none;
      color: var(--text-muted);
      font-family: var(--font-sans);
      font-size: var(--piece-text);
      font-weight: 400;
      line-height: 1.3;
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
    button.gap .gap__face {
      text-decoration: underline;
      text-decoration-thickness: var(--line-hairline);
      text-underline-offset: var(--link-underline-offset);
    }
    .gap[data-urgent] {
      color: var(--signal-urgent);
      font-weight: var(--signal-urgent-weight);
    }
    @media (hover: hover) {
      button.gap:hover .gap__face {
        text-decoration-thickness: var(--line);
      }
    }
    button.gap:focus-visible {
      outline: var(--focus-width) solid var(--focus-color);
      outline-offset: var(--focus-offset);
    }
  }
</style>
