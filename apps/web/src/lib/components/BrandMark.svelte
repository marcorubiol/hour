<script lang="ts">
  /**
   * BrandMark — Hour's mark (`h·` Pulso) + Newsreader italic wordmark.
   *
   * In compact mode (collapsed sidebar) renders the `h·` mark alone.
   * If `href` is set the mark renders as a link; otherwise it's a
   * plain inline element.
   */

  import { appLocale, t } from '$lib/i18n';
  import HourMark from '$lib/components/HourMark.svelte';

  type Size = 's' | 'm' | 'l';

  interface Props {
    href?: string;
    size?: Size;
    /** Renders the `h·` mark alone — for collapsed sidebar rails. */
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
  let classes = $derived(
    ['brand', `brand--${size}`, compact && 'brand--compact']
      .filter(Boolean)
      .join(' '),
  );
</script>

{#snippet inner()}
  <HourMark size={markSize} class="brand__glyph" />
  {#if !compact}<span>hour</span>{/if}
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
    font-family: var(--font-display);
    font-style: italic;
    font-weight: 400;
    letter-spacing: var(--heading-letter-spacing);
    line-height: 1;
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
