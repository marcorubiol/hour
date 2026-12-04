<script lang="ts">
  /**
   * THE REFRESH'S MARK, the frame's (ADR-340 § 2). Touching the lens on
   * screen refreshes it (`$lib/lens-refresh`); this draws the ring that comes
   * down from under the top bar while the answers are on their way (never
   * longer than `MARK_CAP_MS`) and says what happened. A failed answer shows
   * where each screen already shows one; here it is only said aloud. Mounted
   * once by the /h layout, which also starts the quiet refresh on coming
   * back to the app.
   */
  import { onMount } from 'svelte';
  import { useQueryClient } from '@tanstack/svelte-query';
  import type { Locale } from '$lib/i18n';
  import { refreshMark, watchReturn } from '$lib/lens-refresh.svelte';

  interface Props {
    locale: Locale;
  }
  let { locale }: Props = $props();

  const queryClient = useQueryClient();
  onMount(() => watchReturn(queryClient, locale));
</script>

<!-- Nothing to focus, nothing read but the line that says what happened. -->
<div class="refresh" class:refresh--on={refreshMark.on} aria-hidden="true">
  <span class="refresh__mark"></span>
</div>
<p class="visually-hidden" aria-live="polite">{refreshMark.said}</p>

<style>
  .refresh {
    position: absolute;
    inset-block-start: 0;
    inset-inline: 0;
    z-index: calc(var(--z-sticky) - 1);
    display: flex;
    justify-content: center;
    pointer-events: none;
    /* Hidden under the top bar at rest; it comes down while refreshing. */
    transform: translateY(-100%);
    opacity: 0;
    transition:
      transform var(--duration-slow) var(--ease-snappy),
      opacity var(--duration-slow) var(--ease-snappy);
  }
  .refresh--on {
    transform: none;
    opacity: 1;
  }
  .refresh__mark {
    display: block;
    box-sizing: content-box;
    inline-size: var(--refresh-mark);
    block-size: var(--refresh-mark);
    padding: var(--space-xs);
    margin-block-start: var(--space-s);
    border: var(--line-hairline) solid var(--border-color-light);
    border-radius: var(--radius-circle);
    background: var(--bg);
    box-shadow: var(--box-shadow-2);
    /* The ring is drawn by its pseudo, like the button's spinner. */
    position: relative;
  }
  .refresh__mark::before {
    content: '';
    position: absolute;
    inset: var(--space-xs);
    border: var(--line-hairline) solid var(--text-muted);
    border-block-start-color: transparent;
    border-radius: var(--radius-circle);
  }
  .refresh--on .refresh__mark::before {
    animation: btn-spin var(--duration-spin) linear infinite;
  }
  /* Reduced motion: no spin; the ring's arrival is the only sign. */
  @media (prefers-reduced-motion: reduce) {
    .refresh--on .refresh__mark::before {
      animation: none;
    }
  }
</style>
