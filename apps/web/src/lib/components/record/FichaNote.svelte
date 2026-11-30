<script lang="ts">
  /**
   * FichaNote — la única caja del papel de la ficha abierta: borde discontinuo
   * de equipo (regla 20), candado pequeño y `YNotes` desnudo (`bare`) sin caja
   * de formulario ni tirador de redimensionado.
   */
  import type { Snippet } from 'svelte';
  import YNotes, { type CollabTarget } from '$lib/components/YNotes.svelte';
  import { t, type Locale } from '$lib/i18n';

  interface Props {
    targetTable?: CollabTarget;
    targetId?: string;
    placeholder?: string;
    rows?: number;
    locale: Locale;
    /** Optional custom content (e.g. workbench local textarea). */
    children?: Snippet;
  }

  let { targetTable, targetId, placeholder, rows = 2, locale, children }: Props = $props();
</script>

<div class="ficha-note">
  <span class="ficha-note__label">
    <svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <rect x="3.25" y="7" width="9.5" height="6.75" rx="1.5" />
      <path d="M5.5 7V5.25a2.5 2.5 0 0 1 5 0V7" />
    </svg>
    {t('ficha.private_notes', locale)}
  </span>
  {#if children}
    {@render children()}
  {:else if targetTable && targetId}
    <YNotes {targetTable} {targetId} {placeholder} {rows} bare {locale} />
  {/if}
</div>
