<script lang="ts">
  /**
   * «Guardado · Deshacer», en la fila que se cambió (ADR-307): lo dice diez
   * segundos (`savedMark`) y se deshace ahí mismo. Toma la tinta de su sitio
   * (la cabeza oscura de una ficha o el papel).
   */
  import type { SavedMark } from '$lib/saved-mark.svelte';
  import { t, type Locale } from '$lib/i18n';

  let { saved, locale, testid = 'saved-line' }: { saved: SavedMark; locale: Locale; testid?: string } = $props();
</script>

{#if saved.current}
  {@const undo = saved.current.undo}
  <span class="saved-line" role="status" data-testid={testid}
    >{t('pass.saved', locale)}{#if undo}{' · '}<button
        type="button"
        class="saved-line__undo hit"
        data-testid={`${testid}-undo`}
        onclick={() => {
          undo();
          saved.clear();
        }}>{t('ui.undo', locale)}</button
      >{/if}</span
  >
{/if}

<style>
  @layer components {
    .saved-line {
      font-size: var(--text-s);
      color: var(--saved-line-ink, var(--text-muted));
    }
    .saved-line__undo {
      appearance: none;
      padding: 0;
      border: 0;
      background: none;
      color: inherit;
      font: inherit;
      text-decoration: underline;
      text-decoration-thickness: var(--line-hairline);
      text-underline-offset: 0.2em;
      cursor: pointer;
    }
    @media (pointer: coarse) {
      .saved-line__undo {
        min-block-size: var(--touch-target);
      }
    }
  }
</style>
