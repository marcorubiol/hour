<script lang="ts">
  /**
   * Con quién se habla, en la ficha (ADR-307, pieza «quién»): dos accesos
   * directos, sin vista previa (Marco, 30-11): la conversación con la sala
   * (la del bolo) y el tablón del equipo del bolo (ADR-106, ADR-214).
   *
   *   Abrir la conversación con Teatro de las Esquinas ›
   *   Abrir el tablón del equipo ›
   *
   * La conversación es pantalla entera en el móvil (ADR-300 § 6): su enlace
   * es un enlace, y el anfitrión de la hoja decide (en el escritorio, la
   * segunda ficha; en el móvil, su página). El tablón lo abre quien lo
   * tiene (`onboard`), o su enlace (`boardHref`); solo sale si hay bolo
   * detrás (sin bolo no hay tablón), leído con la misma clave que la función.
   */
  import { createQuery } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { fetchJSON } from '$lib/api';
  import { t, type Locale } from '$lib/i18n';
  import { THREAD_REFRESH_MS, type BoardView } from '$lib/threads';

  interface Props {
    /** The performance whose bolo's board it opens; null: only the conversation. */
    performanceId?: string | null;
    /** La conversación con la sala: su nombre y su enlace. */
    conversation?: { name: string; href: string } | null;
    /** Abre el tablón en su hoja. */
    onboard?: (() => void) | null;
    /** O lo enlaza (la función con `#board`). */
    boardHref?: string | null;
    locale: Locale;
  }

  let { performanceId = null, conversation = null, onboard = null, boardHref = null, locale }: Props = $props();

  const board = createQuery(
    ownedStore(() => ({
      queryKey: ['bolo-board', performanceId] as const,
      enabled: Boolean(performanceId),
      staleTime: 0,
      refetchInterval: THREAD_REFRESH_MS,
      queryFn: ({ signal }: { signal: AbortSignal }) => fetchJSON<BoardView>(`/api/boards/${performanceId}`, signal),
    })),
  );
  let hasBoard = $derived(Boolean($board.data?.bolo) && Boolean(onboard || boardHref));
</script>

{#if conversation || hasBoard}
  <ul class="talk" role="list" data-testid="ficha-talk">
    {#if conversation}
      <li>
        <a class="talk__row" href={conversation.href} data-testid="ficha-talk-conversation"
          >{t('ficha.open_conversation', locale, { name: conversation.name })}<span class="talk__go" aria-hidden="true">›</span></a
        >
      </li>
    {/if}
    {#if hasBoard}
      <li>
        {#if onboard}
          <button type="button" class="talk__row" data-testid="ficha-talk-board" onclick={onboard}
            >{t('ficha.open_board', locale)}<span class="talk__go" aria-hidden="true">›</span></button
          >
        {:else if boardHref}
          <a class="talk__row" href={boardHref} data-testid="ficha-talk-board"
            >{t('ficha.open_board', locale)}<span class="talk__go" aria-hidden="true">›</span></a
          >
        {/if}
      </li>
    {/if}
  </ul>
{/if}

<style>
  @layer components {
    .talk {
      display: grid;
      gap: var(--space-2xs);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .talk__row {
      appearance: none;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-s);
      inline-size: 100%;
      min-block-size: var(--touch-target);
      padding: var(--space-xs) var(--space-s);
      border: 0;
      border-radius: var(--radius);
      background: var(--bg-box);
      color: var(--text-color);
      font: inherit;
      font-size: var(--text-s);
      text-align: start;
      text-decoration: none;
      cursor: pointer;
    }
    @media (hover: hover) {
      .talk__row:hover {
        background: var(--bg-box-hover);
        text-decoration: none;
      }
    }
    .talk__go {
      color: var(--text-faint);
    }
  }
</style>
