<script lang="ts">
  /**
   * Proposal: lo que Zerø Tour propone, dibujado igual en toda la app (ADR-326,
   * enmienda ADR-322 § 4; Marco, 02-12: «lo que nosotros proponemos sale en
   * azul con el logo nuestro sin la palabra aplicar»).
   *
   * Contrato:
   * - Se ve solo lo propuesto, con «/·» (`SystemMark`) delante: «/· Festival»,
   *   «/· 18h30». Nunca «Aplicar», «Usar este horario» ni otro verbo de aceptar.
   * - La propuesta entera es el botón: tocarla la aplica (`onclick`).
   * - El nombre accesible lo dice entero («Propuesta de Zerø Tour: Festival.
   *   Aplicar»): la marca `/·` es decorativa y sin el verbo un lector de pantalla no
   *   sabría qué hace. `what` es la propuesta en palabras; `children`, si hace
   *   falta, lo que se ve (una hora grande y su porqué, un hotel y su calle).
   * - `tone`: `paper` sobre papel; `focus` sobre la tarjeta oscura del día.
   *   `shape`: `chip` en línea; `block` a lo ancho, para una propuesta con
   *   dos líneas.
   * Lo que la persona escribió no es una propuesta y no usa esta pieza.
   */
  import type { Snippet } from 'svelte';
  import type { HTMLButtonAttributes } from 'svelte/elements';
  import SystemMark from '$lib/components/SystemMark.svelte';
  import { t, type Locale } from '$lib/i18n';

  interface Props extends Omit<HTMLButtonAttributes, 'children' | 'type'> {
    what: string;
    locale: Locale;
    tone?: 'paper' | 'focus';
    shape?: 'chip' | 'block';
    children?: Snippet;
  }

  let { what, locale, tone = 'paper', shape = 'chip', children, class: className = '', ...rest }: Props = $props();
</script>

<button
  type="button"
  class="proposal proposal--{tone} proposal--{shape} {className}"
  class:hit={shape === 'chip'}
  aria-label={t('proposal.aria', locale, { what })}
  {...rest}
>
  <SystemMark size={shape === 'block' ? 14 : 12} class="proposal__mark" />
  <span class="proposal__body">{#if children}{@render children()}{:else}{what}{/if}</span>
</button>

<style>
  @layer components {
    .proposal {
      appearance: none;
      display: inline-flex;
      align-items: center;
      gap: var(--space-2xs);
      min-inline-size: 0;
      max-inline-size: 100%;
      margin: 0;
      padding: 0 var(--space-xs);
      border: var(--line-hairline) solid var(--suggest-edge);
      border-radius: var(--radius-circle);
      background: var(--suggest-wash);
      color: var(--suggest-ink);
      font: inherit;
      font-weight: 500;
      line-height: 1.5;
      text-align: start;
      cursor: pointer;
      transition:
        background var(--transition),
        border-color var(--transition);
    }
    .proposal:hover:not(:disabled) {
      background: color-mix(in oklch, var(--suggest-wash), var(--suggest-ink) 7%);
      border-color: color-mix(in oklch, var(--suggest-ink) 45%, var(--border-color-light));
    }
    .proposal:focus-visible {
      outline: var(--focus-width) solid var(--focus-color);
      outline-offset: var(--focus-offset);
    }
    .proposal:disabled {
      opacity: var(--disabled-opacity);
      cursor: default;
    }
    .proposal__body {
      min-inline-size: 0;
      overflow-wrap: anywhere;
    }

    .proposal--block {
      display: flex;
      align-items: flex-start;
      gap: var(--space-xs);
      inline-size: 100%;
      min-block-size: var(--piece-control);
      padding: var(--space-s);
      border-radius: var(--btn-border-radius);
    }
    .proposal--block :global(.proposal__mark) {
      margin-block-start: 0.2em;
    }
    .proposal--block .proposal__body {
      display: grid;
      gap: var(--space-2xs);
      flex: 1;
    }

    /* Sobre la tarjeta oscura del día (ADR-322 § 4): --suggest-on-focus y borde --info. */
    .proposal--focus {
      border-color: color-mix(in oklch, var(--info) 52%, var(--surface-focus-rule));
      background: var(--suggest-on-focus);
      color: var(--surface-focus-ink);
    }
    .proposal--focus:hover:not(:disabled) {
      background: color-mix(in oklch, var(--info) 48%, var(--surface-focus));
      border-color: color-mix(in oklch, var(--info) 72%, var(--surface-focus-rule));
    }
  }
</style>
