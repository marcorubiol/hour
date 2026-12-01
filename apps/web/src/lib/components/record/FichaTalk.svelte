<script lang="ts">
  /**
   * FichaTalk — «Hablar» en la ficha abierta (Task 201, Marco 01-12).
   *
   * Como máximo dos filas — nunca 7 salas vacías por faceta:
   *   1. «Equipo» (el único hilo interno vivo del bolo), con monograma del
   *      espectáculo, último mensaje, no leídos y garantía «Solo el equipo ·
   *      <Sala> no lo ve».
   *   2. «<Sala>» (la conversación externa con la sala, si existe), con
   *      `ChatMonogram` y «Con la sala · ellos lo leen».
   *
   * Arriba, si hay mensajes fijados en el hilo del equipo, aparece la franja
   * «Información importante» (máx. 2 visibles); tocar uno abre el chat en ese
   * mensaje exacto.
   */
  import { createQuery } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { fetchJSON } from '$lib/api';
  import { t, type Locale } from '$lib/i18n';
  import IdentityMark from '$lib/components/IdentityMark.svelte';
  import ChatMonogram from '$lib/components/ChatMonogram.svelte';
  import { accentVar, accentVarFor } from '$lib/utils/accent';
  import {
    THREAD_REFRESH_MS,
    filterBoloThreads,
    messageWhen,
    messagesByThread,
    type BoardView,
    type ThreadMessage,
  } from '$lib/threads';
  import { viewerTimeZone } from '$lib/datetime';

  interface Props {
    /** The performance whose bolo's team thread it opens; null: only the conversation. */
    performanceId?: string | null;
    /** The show/project of this performance, for the team's IdentityMark. */
    project?: { slug: string | null; name: string; accent: string | null; initials?: string | null } | null;
    /** Venue name for the explicit «<Sala> no lo ve» guarantee. */
    venueName?: string | null;
    /** City of this performance (anchors «Chat del equipo · {city}» inside the Ficha). */
    city?: string | null;
    /** People on this gig (renders overlapping mini-avatars instead of the project monogram inside Ficha). */
    people?: readonly { name: string }[];
    /** Show the project IdentityMark instead of team avatars/bubble (for non-Ficha lists). */
    useProjectMark?: boolean;
    /** La conversación con la sala: su nombre y su enlace. */
    conversation?: { name: string; href: string } | null;
    /** Opens TeamChatSheet in place (optionally jumping to a pinned message id). */
    onboard?: ((highlightMessageId?: string) => void) | null;
    /** Fallback link when no in-place sheet is mounted. */
    boardHref?: string | null;
    locale: Locale;
  }

  let {
    performanceId = null,
    project = null,
    venueName = null,
    city = null,
    people = [],
    useProjectMark = false,
    conversation = null,
    onboard = null,
    boardHref = null,
    locale,
  }: Props = $props();

  const board = createQuery(
    ownedStore(() => ({
      queryKey: ['bolo-board', performanceId] as const,
      enabled: Boolean(performanceId),
      staleTime: 0,
      refetchInterval: THREAD_REFRESH_MS,
      queryFn: ({ signal }: { signal: AbortSignal }) => fetchJSON<BoardView>(`/api/boards/${performanceId}`, signal),
    })),
  );
  let view = $derived($board.data ?? null);
  let teamThread = $derived(view?.bolo ? filterBoloThreads(view.threads).team : null);
  let hasTeam = $derived(Boolean(view?.bolo && teamThread && (onboard || boardHref)));
  let byThread = $derived(messagesByThread(view?.messages ?? []));
  let teamMessages = $derived<ThreadMessage[]>(
    teamThread?.thread_id ? (byThread.get(teamThread.thread_id) ?? []) : [],
  );

  let pinned = $derived.by<ThreadMessage[]>(() =>
    teamMessages
      .filter((m) => Boolean(m.pinned_at) && !m.system)
      .sort((a, b) => Date.parse(b.pinned_at!) - Date.parse(a.pinned_at!)),
  );
  let visiblePinned = $derived(pinned.slice(0, 2));
  let extraPinned = $derived(Math.max(0, pinned.length - visiblePinned.length));

  const viewerTz = viewerTimeZone();
  let lastMessage = $derived<ThreadMessage | null>(teamMessages[teamMessages.length - 1] ?? null);
  let lastLine = $derived.by<string | null>(() => {
    if (!lastMessage?.body?.trim()) return null;
    const author = lastMessage.author_id ? view?.authors?.[lastMessage.author_id] : null;
    const first = author?.trim().split(/\s+/)[0] ?? null;
    const body = lastMessage.body.trim();
    return first ? `${first}: ${body}` : body;
  });
  let lastWhen = $derived<string | null>(
    lastMessage?.created_at ? messageWhen(lastMessage.created_at, locale, viewerTz) : null,
  );

  let effectiveVenue = $derived(venueName || view?.bolo?.venue_name || null);
  let teamGuarantee = $derived(
    effectiveVenue
      ? t('ficha.talk_team_only', locale, { venue: effectiveVenue })
      : t('ficha.talk_team_only_bare', locale),
  );
  let teamChatTitle = $derived(
    city?.trim()
      ? t('ficha.talk_team_city', locale, { city: city.trim() })
      : t('ficha.talk_team_bare', locale),
  );
  function initialsOf(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '·';
    if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
    return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase();
  }
  let teamInitials = $derived(people.slice(0, 3).map((p) => initialsOf(p.name)));
</script>

{#snippet teamContent()}
  {#if useProjectMark}
    <IdentityMark
      size="var(--chat-mono)"
      accent={project ? accentVarFor(project) : accentVar(view?.bolo?.project_id)}
      initials={project?.initials ?? null}
      name={project?.name ?? t('threads.team', locale)}
    />
  {:else if teamInitials.length >= 2}
    <span class="talk__avatars" aria-hidden="true">
      {#each teamInitials as ini, idx (idx)}
        <span class="talk__av">{ini}</span>
      {/each}
    </span>
  {:else}
    <span class="talk__bubble-ico" aria-hidden="true">
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
        <path fill="currentColor" fill-opacity="0.14" d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7A2.5 2.5 0 0 1 17.5 16H10l-4.5 3.5V16H6.5A2.5 2.5 0 0 1 4 13.5v-7z" />
      </svg>
    </span>
  {/if}
  <span class="talk__body">
    <span class="talk__top">
      <span class="talk__title">
        <span>{useProjectMark ? t('threads.team', locale) : teamChatTitle}</span>
        <svg
          class="talk__lock"
          viewBox="0 0 16 16"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
          ><rect x="3.5" y="7" width="9" height="6.5" rx="1.5" /><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" /></svg
        >
      </span>
      {#if lastWhen}<span class="talk__when">{lastWhen}</span>{/if}
    </span>
    <span class="talk__bottom">
      <span class="talk__preview" class:talk__preview--empty={!lastLine}>{lastLine ?? teamGuarantee}</span>
      {#if teamThread && teamThread.unread_count > 0}
        <span class="talk__badge">{teamThread.unread_count}</span>
      {/if}
    </span>
  </span>
{/snippet}

{#if conversation || hasTeam}
  <div class="talk-wrap" data-testid="ficha-talk">
    {#if visiblePinned.length > 0}
      <div class="talk-pinned" data-testid="ficha-pinned">
        <span class="ficha-row__label">{t('ficha.pinned_title', locale)}</span>
        <ul class="talk-pinned__list" role="list">
          {#each visiblePinned as msg (msg.id)}
            <li>
              {#if onboard}
                <button type="button" class="talk-pinned__btn" onclick={() => onboard(msg.id)}>
                  <span class="talk-pinned__body">{msg.body}</span>
                </button>
              {:else}
                <span class="talk-pinned__body">{msg.body}</span>
              {/if}
            </li>
          {/each}
        </ul>
        {#if extraPinned > 0}
          <span class="talk-pinned__more">
            {extraPinned === 1
              ? t('ficha.pinned_more_one', locale)
              : t('ficha.pinned_more', locale, { n: extraPinned })}
          </span>
        {/if}
      </div>
    {/if}

    <ul class="talk" role="list">
      {#if hasTeam && teamThread}
        <li>
          {#if onboard}
            <button
              type="button"
              class="talk__row"
              data-testid="ficha-talk-board"
              title={teamGuarantee}
              onclick={() => onboard()}
            >
              {@render teamContent()}
            </button>
          {:else if boardHref}
            <a class="talk__row" href={boardHref} data-testid="ficha-talk-board" title={teamGuarantee}>
              {@render teamContent()}
            </a>
          {/if}
        </li>
      {/if}
      {#if conversation}
        <li>
          <a class="talk__row" href={conversation.href} data-testid="ficha-talk-conversation">
            <ChatMonogram name={conversation.name} />
            <span class="talk__body">
              <span class="talk__top">
                <span class="talk__title">{t('ficha.talk_with_venue', locale, { venue: conversation.name })}</span>
              </span>
              <span class="talk__bottom">
                <span class="talk__preview talk__preview--empty">{t('ficha.talk_external', locale)}</span>
              </span>
            </span>
          </a>
        </li>
      {/if}
    </ul>
  </div>
{/if}

<style>
  @layer components {
    .talk-wrap {
      display: grid;
      gap: var(--space-s);
    }
    .talk-pinned {
      display: grid;
      gap: var(--space-2xs);
      padding: var(--space-s) var(--space-m);
      border-inline-start: var(--line) solid var(--info);
      border-radius: var(--radius-s);
      background: var(--bg-light);
    }
    .talk-pinned__list {
      display: grid;
      gap: var(--space-2xs);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .talk-pinned__btn {
      appearance: none;
      display: block;
      inline-size: 100%;
      padding: 0;
      border: 0;
      background: none;
      font: inherit;
      text-align: start;
      cursor: pointer;
    }
    .talk-pinned__body {
      display: -webkit-box;
      overflow: hidden;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      line-clamp: 2;
      font-size: var(--text-s);
      color: var(--heading-color);
      overflow-wrap: anywhere;
    }
    .talk-pinned__more {
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      color: var(--text-faint);
    }
    .talk {
      display: grid;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .talk > li + li {
      border-block-start: var(--divider-light);
    }
    .talk__row {
      appearance: none;
      display: flex;
      align-items: center;
      gap: var(--space-s);
      inline-size: calc(100% + 2 * var(--space-xs));
      margin-inline: calc(-1 * var(--space-xs));
      min-block-size: var(--touch-target);
      padding: var(--space-xs);
      border: 0;
      border-radius: var(--radius-s);
      background: transparent;
      color: var(--text-color);
      font: inherit;
      font-size: var(--text-s);
      text-align: start;
      text-decoration: none;
      cursor: pointer;
      transition: background var(--transition);
    }
    .talk__row:hover {
      background: var(--bg-box);
      text-decoration: none;
    }
    .talk__body {
      display: grid;
      flex: 1;
      gap: 0.1rem;
      min-inline-size: 0;
    }
    .talk__top,
    .talk__bottom {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: var(--space-s);
      min-inline-size: 0;
    }
    .talk__title {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2xs);
      min-inline-size: 0;
      font-weight: 500;
      color: var(--heading-color);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .talk__lock {
      flex: none;
      inline-size: 0.75rem;
      block-size: 0.75rem;
      color: var(--text-faint);
    }
    .talk__when {
      flex: none;
      font-family: var(--font-sans);
      font-size: var(--text-2xs);
      font-variant-numeric: tabular-nums;
      color: var(--text-faint);
    }
    .talk__preview {
      flex: 1;
      min-inline-size: 0;
      font-size: var(--text-xs);
      color: var(--text-muted);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .talk__preview--empty {
      color: var(--text-faint);
    }
    .talk__badge {
      display: inline-grid;
      flex: none;
      place-items: center;
      min-inline-size: 1.2rem;
      block-size: 1.2rem;
      padding-inline: var(--space-2xs);
      border-radius: var(--radius-circle);
      background: var(--signal-urgent);
      color: var(--bg);
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      font-weight: 600;
    }
    .talk__bubble-ico {
      display: inline-grid;
      place-items: center;
      flex: none;
      inline-size: var(--chat-mono);
      block-size: var(--chat-mono);
      border-radius: var(--radius-m);
      border: var(--line-hairline) solid var(--border-color-light);
      background: var(--bg-box);
      color: var(--heading-color);
    }
    .talk__avatars {
      display: inline-flex;
      align-items: center;
      flex: none;
    }
    .talk__av {
      display: inline-grid;
      place-items: center;
      inline-size: 1.5rem;
      block-size: 1.5rem;
      border-radius: var(--radius-circle);
      border: var(--line) solid var(--bg-ultra-light);
      background: var(--bg-light);
      color: var(--heading-color);
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      font-weight: 600;
    }
    .talk__av + .talk__av {
      margin-inline-start: -0.5rem;
    }
  }
</style>
