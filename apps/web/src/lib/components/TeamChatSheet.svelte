<script lang="ts">
  /**
   * «Equipo» en una hoja (tarea 201): el hilo del equipo del bolo abierto
   * sobre la ficha o sobre Hoy, sin salir de donde se está, como un chat de
   * una app de mensajería. Es BoloGroup en su marco `sheet`: cabecera fija con
   * quién lo lee y que la sala no, lo fijado debajo, los mensajes y el
   * compositor abajo; Info lleva la gente y el acceso (invitar).
   *
   * Solo monta el grupo mientras está abierta: cerrada no lee nada. El título
   * del diálogo da nombre a la hoja para el lector de pantalla; a la vista
   * manda la cabecera del chat (una sola cabecera, como en un chat).
   */
  import type { Snippet } from 'svelte';
  import Dialog from '$lib/components/Dialog.svelte';
  import BoloGroup from '$lib/components/BoloGroup.svelte';
  import type { GoingPerson } from '$lib/bolo-access';
  import { t, type Locale } from '$lib/i18n';

  interface Props {
    open?: boolean;
    performanceId: string;
    workspaceSlug: string;
    /** La zona de la sala: la hora de una función se dice donde ocurre. */
    tz: string;
    /** La zona del espacio: el día en que acaba un acceso. */
    workspaceTz?: string;
    /** Quién va (reparto y «voy»), para proponer invitarle desde Info. */
    going?: readonly GoingPerson[];
    /** Abrir en este mensaje (un fijado tocado en la ficha), iluminado. */
    highlightMessageId?: string | null;
    /** Lo que la ficha deja en Info (ADR-344 § 8: el equipo de este bolo). */
    info?: Snippet;
    locale: Locale;
  }

  let {
    open = $bindable(false),
    performanceId,
    workspaceSlug,
    tz,
    workspaceTz,
    going = [],
    highlightMessageId = null,
    info,
    locale,
  }: Props = $props();
</script>

<Dialog bind:open title={t('threads.team', locale)} size="l" keepsDraft noAutoFocus>
  {#if open}
    <div class="team-chat" data-testid="team-chat-sheet">
      <BoloGroup
        frame="sheet"
        facetId={null}
        {performanceId}
        {workspaceSlug}
        {tz}
        {workspaceTz}
        {going}
        {highlightMessageId}
        infoExtra={info}
        {locale}
        onclose={() => (open = false)}
      />
    </div>
  {/if}
</Dialog>

<style>
  @layer components {
    /* The chat is the whole paper: no padding, no gap, no paper scroll (the
       stream scrolls inside); the dialog's own title stays for the screen
       reader only, the chat's head is the one in sight. */
    :global(.dialog__panel:has(> .dialog__body > .team-chat)) {
      --dialog-padding: 0;
      gap: 0;
      overflow: hidden;
      block-size: min(46rem, calc(100dvh - 2 * var(--dialog-gutter)));
    }
    :global(.dialog__panel:has(> .dialog__body > .team-chat) > .dialog__body) {
      flex: 1;
      min-block-size: 0;
      overflow: hidden;
    }
    :global(.dialog__panel:has(> .dialog__body > .team-chat) > .dialog__header) {
      position: absolute;
      inline-size: var(--line-hairline);
      block-size: var(--line-hairline);
      margin: calc(-1 * var(--line-hairline));
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
    .team-chat {
      display: flex;
      flex-direction: column;
      block-size: 100%;
      min-block-size: 0;
    }
    @media (max-width: 47.999rem) {
      :global(.dialog__panel:has(> .dialog__body > .team-chat)) {
        block-size: calc(100dvh - var(--dialog-gutter));
      }
    }
  }
</style>
