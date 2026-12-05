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
   *
   * Con la conversación con la sala (ADR-345 § 2, la ficha de una función que
   * es hoy), arriba dos pestañas: «Equipo» y «Con <Sala>», y la vuelta pasa a
   * su fila. La de la sala es el hilo de la conversación en su marco de hoja
   * (`ConversationRecord`, `inSheet`): se monta la primera vez que se elige
   * (abrir la hoja no la marca leída) y luego se queda, escondida, con su
   * borrador y su sitio. Sin conversación, no hay pestañas.
   */
  import { untrack, type Snippet } from 'svelte';
  import Dialog from '$lib/components/Dialog.svelte';
  import BoloGroup from '$lib/components/BoloGroup.svelte';
  import type { GoingPerson } from '$lib/bolo-access';
  import { chatTabs, tabForKey, type ChatTab, type VenueChat } from '$lib/chat-tabs';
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
    /** La conversación con la sala: con ella, las pestañas (ADR-345 § 2). */
    venue?: VenueChat | null;
    /** La pestaña con la que se abre: la sala, si se entra por su fila (ADR-345 § 2). */
    startTab?: ChatTab;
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
    venue = null,
    startTab = 'team',
    locale,
  }: Props = $props();

  const uid = $props.id();
  let tabs = $derived(chatTabs(venue));
  let tab = $state<ChatTab>('team');
  /** The venue's thread is read once it has been chosen, not before. */
  let venueSeen = $state(false);
  let tabEls = $state<Record<ChatTab, HTMLButtonElement | undefined>>({ team: undefined, venue: undefined });
  // Every opening starts on the team's chat, the main one, unless it came in by the venue's row.
  $effect(() => {
    if (open) {
      if (startTab === 'venue' && venue) untrack(() => pick('venue'));
      return;
    }
    tab = 'team';
    venueSeen = false;
  });
  /** The conversation's piece, fetched the first time its tab is chosen: the ficha's bundle does not carry it. */
  let Venue = $state<typeof import('$lib/components/record/ConversationRecord.svelte').default | null>(null);
  function pick(next: ChatTab) {
    tab = next;
    if (next !== 'venue') return;
    venueSeen = true;
    if (!Venue) void import('$lib/components/record/ConversationRecord.svelte').then((m) => (Venue = m.default));
  }
  function onTabKey(e: KeyboardEvent) {
    const next = tabForKey(e.key, tabs, tab);
    if (!next) return;
    e.preventDefault();
    pick(next);
    tabEls[next]?.focus();
  }
  const close = () => (open = false);
</script>

<Dialog bind:open title={t('threads.team', locale)} size="l" keepsDraft noAutoFocus>
  {#if open}
    <div class="team-chat" data-testid="team-chat-sheet">
      {#if venue}
        <div class="team-chat__bar">
          <button type="button" class="team-chat__close" aria-label={t('peek.close', locale)} onclick={close}>
            <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"
              ><path d="m15 18-6-6 6-6" /></svg
            >
          </button>
          <div class="team-chat__tabs" role="tablist" aria-label={t('ficha.chats', locale)} data-testid="team-chat-tabs">
            {#each tabs as k (k)}
              <button
                type="button"
                role="tab"
                class="team-chat__tab"
                id="{uid}-tab-{k}"
                aria-selected={tab === k}
                aria-controls="{uid}-panel-{k}"
                tabindex={tab === k ? 0 : -1}
                data-testid="team-chat-tab-{k}"
                bind:this={tabEls[k]}
                onclick={() => pick(k)}
                onkeydown={onTabKey}
                ><span class="team-chat__tab-word"
                  >{k === 'team' ? t('threads.team', locale) : t('ficha.talk_with_venue', locale, { venue: venue.name })}</span
                ></button
              >
            {/each}
          </div>
        </div>
      {/if}
      <div
        class="team-chat__panel"
        id="{uid}-panel-team"
        role={venue ? 'tabpanel' : undefined}
        aria-labelledby={venue ? `${uid}-tab-team` : undefined}
        hidden={tab !== 'team'}
      >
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
          onclose={venue ? undefined : close}
        />
      </div>
      {#if venue && venueSeen}
        <div
          class="team-chat__panel"
          id="{uid}-panel-venue"
          role="tabpanel"
          aria-labelledby="{uid}-tab-venue"
          data-testid="team-chat-venue"
          hidden={tab !== 'venue'}
        >
          {#if Venue}<Venue {workspaceSlug} slug={venue.slug} inSheet />{/if}
        </div>
      {/if}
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
    .team-chat__panel {
      display: flex;
      flex: 1;
      flex-direction: column;
      min-block-size: 0;
    }
    .team-chat__panel[hidden] {
      display: none;
    }
    /* THE TABS (ADR-345 § 2): the way back, then the two chats as the
       system's segmented control (a sunk track, the chosen word raised on
       paper), each as wide as its words ask (the venue's name is the long
       one, it keeps the room) and a whole touch target. */
    .team-chat__bar {
      display: flex;
      flex: none;
      align-items: center;
      gap: var(--space-s);
      padding: var(--space-s) var(--space-m);
      border-block-end: var(--line-hairline) solid var(--border-color-light);
    }
    .team-chat__close {
      display: inline-grid;
      flex: none;
      place-items: center;
      inline-size: var(--sheet-close);
      block-size: var(--sheet-close);
      margin-inline-start: calc(-1 * var(--space-xs));
      padding: 0;
      color: var(--text-muted);
      background: none;
      border: 0;
      border-radius: var(--radius-circle);
      cursor: pointer;
    }
    .team-chat__close:hover {
      color: var(--heading-color);
      background: var(--bg-box-hover);
    }
    .team-chat__close svg {
      inline-size: 60%;
      block-size: 60%;
    }
    .team-chat__tabs {
      display: flex;
      flex: 1;
      gap: var(--seg-inset);
      min-inline-size: 0;
      padding: var(--seg-inset);
      background: var(--seg-track);
      border: var(--border-size) solid var(--seg-edge);
      border-radius: var(--radius);
    }
    .team-chat__tab {
      appearance: none;
      display: inline-grid;
      flex: 1 1 auto;
      place-items: center;
      min-inline-size: 0;
      min-block-size: max(var(--control-size-m), var(--touch-target));
      padding-inline: var(--space-s);
      border: 0;
      border-radius: var(--radius-s);
      background: none;
      color: var(--text-muted);
      font: inherit;
      font-size: var(--text-s);
      cursor: pointer;
      transition: background var(--transition), color var(--transition);
    }
    .team-chat__tab-word {
      max-inline-size: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .team-chat__tab[aria-selected='true'] {
      background: var(--seg-on);
      color: var(--heading-color);
      font-weight: 500;
      box-shadow: var(--box-shadow-1);
    }
    .team-chat__tab:focus:not(:focus-visible),
    .team-chat__close:focus:not(:focus-visible) {
      outline: none;
    }
    @media (hover: hover) and (pointer: fine) {
      .team-chat__tab:hover {
        color: var(--text-color);
      }
    }
    @media (max-width: 47.999rem) {
      :global(.dialog__panel:has(> .dialog__body > .team-chat)) {
        block-size: calc(100dvh - var(--dialog-gutter));
      }
    }
  }
</style>
