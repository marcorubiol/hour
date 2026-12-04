<script lang="ts" module>
  export type DossierSectionKey = 'roadsheet' | 'venue' | 'papers' | 'money';

  export interface DossierPill {
    label: string;
    ariaLabel?: string;
    accent?: boolean;
    href?: string;
    onclick?: () => void;
    testid?: string;
  }

  export interface DossierCell {
    key: DossierSectionKey;
    title: string;
    subtitle: string;
    quiet?: boolean;
    pill?: DossierPill | null;
    /** Its short name as a door (ADR-344 § 8: «Hoja»); the title otherwise. */
    door?: string;
  }
</script>

<script lang="ts">
  /**
   * FichaDossier — matriz 2×2 unificada («Dossier Sereno», 5++, Marco 01-12).
   *
   * En escritorio (≥48rem), los 4 módulos de la ficha (`Hoja de ruta`, `Sala`,
   * `Papeles`, `Dinero`) viven en UNA sola superficie elevada dividida por
   * filetes de 1 px (cero tarjetas sueltas, cero bordes punteados, cero
   * avisos tintados dentro de la matriz). En móvil cae a lista de 1 columna.
   *
   * Contrato de interacción (Opus + Marco, 01-12):
   *   - Tocar el cuerpo de un cuadrante (`title ›`) empuja en sitio a su vista
   *     de detalle de 1 nivel dentro de la columna derecha (`‹ Ficha · ...`),
   *     dejando fija la columna oscura del día a la izquierda.
   *   - Tocar la píldora de acción directa (`+ Subir`, `+ Gasto`, `Llamar`)
   *     ejecuta la acción de 1 paso directamente sin abrir el panel intermedio.
   *   - Accesibilidad: el botón de la celda y la píldora son hermanos (patrón
   *     stretched-link), nunca un botón dentro de otro.
   */
  import type { Snippet } from 'svelte';
  import { t, type Locale } from '$lib/i18n';

  interface Props {
    cells: readonly DossierCell[];
    activeSection?: DossierSectionKey | null;
    detailTitle?: string;
    detailAct?: Snippet;
    detail?: Snippet;
    /** ADR-344 § 8: the four as doors in one row (the phone's dock in a today
        ficha); a door opens its detail through `ondoor`. */
    doors?: boolean;
    ondoor?: (key: DossierSectionKey) => void;
    locale: Locale;
  }

  let {
    cells,
    activeSection = $bindable<DossierSectionKey | null>(null),
    detailTitle = '',
    detailAct,
    detail,
    doors = false,
    ondoor,
    locale,
  }: Props = $props();
</script>

{#snippet cellIcon(key: DossierSectionKey)}
  {#if key === 'roadsheet'}
    <svg class="dossier__ico" viewBox="0 0 24 24" aria-hidden="true">
      <path class="dossier__duo" d="M21 3L10 14" />
      <path class="dossier__duo" d="M21 3l-7 18-4-7-7-4 18-7z" />
    </svg>
  {:else if key === 'venue'}
    <svg class="dossier__ico" viewBox="0 0 24 24" aria-hidden="true">
      <path class="dossier__duo" d="M4 20V8l8-4 8 4v12" />
      <path d="M2 20h20M9 20v-6a3 3 0 0 1 6 0v6" />
    </svg>
  {:else if key === 'papers'}
    <svg class="dossier__ico" viewBox="0 0 24 24" aria-hidden="true">
      <path class="dossier__duo" d="M6 3h9l5 5v13a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z" />
      <path d="M15 3v5h5M9 13h6M9 17h4" />
    </svg>
  {:else}
    <svg class="dossier__ico" viewBox="0 0 24 24" aria-hidden="true">
      <rect class="dossier__duo" x="3" y="6" width="18" height="12" rx="2.5" />
      <path d="M3 10.5h18M7 14.5h3" />
    </svg>
  {/if}
{/snippet}

{#if doors}
  <nav class="dossier__doors" aria-label={t('ficha.doors', locale)} data-testid="ficha-doors">
    {#each cells as cell (cell.key)}
      <button
        type="button"
        class="dossier__door"
        aria-pressed={activeSection === cell.key}
        data-testid={`ficha-door-${cell.key}`}
        onclick={() => ondoor?.(cell.key)}
      >
        {@render cellIcon(cell.key)}<span>{cell.door ?? cell.title}</span>
      </button>
    {/each}
  </nav>
{:else if activeSection && detail}
  <div class="dossier__drill" data-testid={`ficha-drill-${activeSection}`}>
    <div class="dossier__drill-head">
      <button
        type="button"
        class="dossier__back hit"
        data-testid="ficha-drill-back"
        onclick={() => (activeSection = null)}
      >
        <span aria-hidden="true">‹</span>
        <span class="dossier__back-root">{t('ficha.back_to_sheet', locale)} ·</span>
        <span>{detailTitle}</span>
      </button>
      {#if detailAct}
        <span class="dossier__drill-act">{@render detailAct()}</span>
      {/if}
    </div>
    <div class="dossier__drill-body">
      {@render detail()}
    </div>
  </div>
{:else}
  <div class="dossier__grid" data-testid="ficha-dossier">
    {#each cells as cell (cell.key)}
      <div class="dossier__cell" data-testid={`ficha-cell-${cell.key}`}>
        <div class="dossier__head">
          <button
            type="button"
            class="dossier__open"
            class:dossier__open--quiet={cell.quiet}
            data-testid={`ficha-open-${cell.key}`}
            onclick={() => (activeSection = cell.key)}
          >
            {@render cellIcon(cell.key)}
            <span class="dossier__title">{cell.title}</span>
            <span class="dossier__chev" aria-hidden="true">›</span>
          </button>
          {#if cell.pill}
            {#if cell.pill.href}
              <a
                class="dossier__pill"
                class:dossier__pill--accent={cell.pill.accent}
                href={cell.pill.href}
                aria-label={cell.pill.ariaLabel}
                data-testid={cell.pill.testid}
              >{cell.pill.label}</a>
            {:else if cell.pill.onclick}
              <button
                type="button"
                class="dossier__pill"
                class:dossier__pill--accent={cell.pill.accent}
                aria-label={cell.pill.ariaLabel}
                data-testid={cell.pill.testid}
                onclick={cell.pill.onclick}
              >{cell.pill.label}</button>
            {/if}
          {/if}
        </div>
        <p class="dossier__sub" class:dossier__sub--quiet={cell.quiet}>{cell.subtitle}</p>
      </div>
    {/each}
  </div>
{/if}

<style>
  @layer components {
    /* The doors (ADR-344 § 8): one row on the card's own surface, each a
       full finger high, the icon a step quieter than its word. */
    .dossier__doors {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: var(--space-2xs);
    }
    .dossier__door {
      appearance: none;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: var(--space-2xs);
      min-inline-size: 0;
      min-block-size: var(--touch-target, 2.75rem);
      padding: 0 var(--space-2xs);
      border: 0;
      border-radius: var(--radius-m);
      background: none;
      color: var(--surface-focus-ink);
      font: inherit;
      font-size: var(--text-s);
      white-space: nowrap;
      cursor: pointer;
    }
    .dossier__door[aria-pressed='true'] {
      background: var(--surface-focus-act);
    }
    .dossier__door .dossier__ico {
      color: var(--surface-focus-muted);
    }
    .dossier__grid {
      display: grid;
      grid-template-columns: 1fr;
      gap: var(--line-hairline);
      background: var(--border-color-light);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-l);
      overflow: hidden;
    }
    @media (min-width: 48rem) {
      .dossier__grid {
        grid-template-columns: 1fr 1fr;
      }
    }
    .dossier__cell {
      position: relative;
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
      padding: var(--space-s) var(--space-m);
      background: var(--bg-ultra-light);
      min-inline-size: 0;
      transition: background var(--transition);
    }
    @media (hover: hover) {
      .dossier__cell:has(.dossier__open:hover) {
        background: var(--bg-box);
      }
    }
    .dossier__head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-xs);
      min-block-size: var(--control-size-s);
    }
    .dossier__open {
      appearance: none;
      display: inline-flex;
      align-items: center;
      gap: var(--space-2xs);
      padding: 0;
      border: 0;
      background: none;
      font: inherit;
      font-size: var(--text-s);
      font-weight: 600;
      color: var(--heading-color);
      text-align: start;
      cursor: pointer;
      min-inline-size: 0;
    }
    .dossier__open::after {
      content: '';
      position: absolute;
      inset: 0;
      z-index: 1;
    }
    .dossier__open:focus-visible {
      outline: var(--focus-width) solid var(--focus-color);
      outline-offset: var(--focus-offset);
      border-radius: var(--radius-s);
    }
    .dossier__open--quiet {
      color: var(--text-muted);
      font-weight: 500;
    }
    .dossier__title {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .dossier__chev {
      color: var(--text-faint);
      font-weight: 400;
    }
    .dossier__ico {
      inline-size: 0.95rem;
      block-size: 0.95rem;
      flex: none;
      stroke: currentColor;
      fill: none;
      stroke-width: 1.55;
      stroke-linecap: round;
      stroke-linejoin: round;
      color: var(--text-muted);
    }
    .dossier__duo {
      fill: currentColor;
      fill-opacity: 0.14;
    }
    /* Calm 500 muted direct-action pill (same serene voice as «+ Añadir»). */
    .dossier__pill {
      position: relative;
      z-index: 2;
      appearance: none;
      display: inline-flex;
      align-items: center;
      min-block-size: 1.65rem;
      padding: 0 var(--space-s);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-circle);
      background: var(--bg);
      color: var(--text-muted);
      font: inherit;
      font-size: var(--text-xs);
      font-weight: 500;
      white-space: nowrap;
      text-decoration: none;
      cursor: pointer;
      transition: background var(--transition), color var(--transition), border-color var(--transition);
    }
    @media (hover: hover) {
      .dossier__pill:hover {
        background: var(--bg-box-hover);
        border-color: var(--border-color-dark);
        color: var(--heading-color);
        text-decoration: none;
      }
    }
    .dossier__pill--accent {
      background: var(--bg-box);
      border-color: var(--border-color-dark);
      color: var(--heading-color);
    }
    @media (hover: hover) {
      .dossier__pill--accent:hover {
        background: var(--bg-box-hover);
        color: var(--heading-color);
      }
    }
    .dossier__sub {
      margin: 0;
      font-size: var(--text-xs);
      color: var(--text-muted);
      line-height: 1.38;
      overflow-wrap: anywhere;
    }
    .dossier__sub--quiet {
      color: var(--text-faint);
    }

    /* 1-level in-place detail card inside right column */
    .dossier__drill {
      background: var(--bg-ultra-light);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-l);
      overflow: hidden;
    }
    .dossier__drill-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-s);
      padding: var(--space-s) var(--space-m);
      border-block-end: var(--line-hairline) solid var(--border-color-light);
      background: color-mix(in oklch, var(--bg) 55%, var(--bg-ultra-light));
    }
    .dossier__drill-act {
      display: inline-flex;
      align-items: center;
      gap: var(--space-s);
      font-size: var(--text-xs);
      color: var(--text-muted);
      flex: none;
    }
    .dossier__back {
      appearance: none;
      display: inline-flex;
      align-items: center;
      gap: var(--space-2xs);
      padding: 0;
      border: 0;
      background: none;
      font: inherit;
      font-size: var(--text-s);
      font-weight: 600;
      color: var(--heading-color);
      cursor: pointer;
    }
    .dossier__back-root {
      color: var(--text-muted);
      font-weight: 400;
    }
    .dossier__drill-body {
      padding: var(--space-s) var(--space-m) var(--space-m);
    }
    .dossier__drill-body :global(.ficha-kv:first-child),
    .dossier__drill-body :global(.ficha-section > .ficha-kv:first-child) {
      border-block-start: 0;
      padding-block-start: 0;
    }
  }
</style>
