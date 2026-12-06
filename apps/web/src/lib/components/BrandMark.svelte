<script lang="ts">
  /**
   * BrandMark: wordmark /Tour (Outfit Regular 400 + diagonal a -45 deg en --brand)
   * e isotipo de ruta en modo compacto (rail plegado).
   */

  import { appLocale, t } from '$lib/i18n';
  import SystemMark from '$lib/components/SystemMark.svelte';

  type Size = 's' | 'm' | 'l';

  interface Props {
    href?: string;
    size?: Size;
    /** Renders the route mark alone for collapsed sidebar rails. */
    compact?: boolean;
    ariaLabel?: string;
  }

  let {
    href,
    size = 'm',
    compact = false,
    ariaLabel = t('ui.brand_home', appLocale()),
  }: Props = $props();

  let markSize = $derived(size === 'l' ? 28 : size === 'm' ? 22 : 18);
  let slashW = $derived(size === 'l' ? 16 : size === 'm' ? 13 : 11);
  let slashH = $derived(size === 'l' ? 19 : size === 'm' ? 16 : 13);
  let classes = $derived(
    ['brand', `brand--${size}`, compact && 'brand--compact']
      .filter(Boolean)
      .join(' '),
  );
</script>

{#snippet inner()}
  {#if compact}
    <SystemMark size={markSize} class="brand__glyph" />
  {:else}
    <svg
      class="brand__slash"
      width={slashW}
      height={slashH}
      viewBox="0 0 15 18"
      fill="none"
      aria-hidden="true"
    >
      <line
        x1="1.5"
        y1="15.5"
        x2="13.5"
        y2="3.5"
        stroke="currentColor"
        stroke-width="2.5"
        stroke-linecap="round"
      />
    </svg>
    <span>Tour</span>
  {/if}
{/snippet}

{#if href}
  <a class={classes} {href} aria-label={ariaLabel}>{@render inner()}</a>
{:else}
  <span class={classes} aria-label={ariaLabel}>{@render inner()}</span>
{/if}

<style>
  .brand {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2xs);
    color: var(--text-color);
    text-decoration: none;
    font-family: var(--font-brand);
    font-style: normal;
    font-weight: 400;
    letter-spacing: 0;
    line-height: 1;
  }

  .brand__slash,
  :global(.brand__glyph) {
    color: var(--brand);
    flex: none;
  }

  .brand--s {
    font-size: var(--text-l);
  }
  .brand--m {
    font-size: var(--text-xl);
  }
  .brand--l {
    font-size: var(--text-xxl) /* headline: a size of the mark, one per use */;
  }

  a.brand:hover {
    color: var(--text-muted);
  }
  a.brand:focus-visible {
    outline: var(--focus-width) solid var(--focus-color);
    outline-offset: 4px;
    border-radius: var(--radius-xs);
  }
</style>
