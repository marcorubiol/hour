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
    messagesByThread,
    type BoardView,
    type ThreadMessage,
  } from '$lib/threads';

  interface Props {
    /** The performance whose bolo's team thread it opens; null: only the conversation. */
    performanceId?: string | null;
    /** The show/project of this performance, for the team's IdentityMark. */
    project?: { slug: string | null; name: string; accent: string | null; initials?: string | null } | null;
    /** Venue name for the explicit «<Sala> no lo ve» guarantee. */
    venueName?: string | null;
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

  let lastLine = $derived.by<string | null>(() => {
    const last = teamMessages[teamMessages.length - 1];
    if (!last?.body?.trim()) return null;
    const author = last.author_id ? view?.authors?.[last.author_id] : null;
    const first = author?.trim().split(/\s+/)[0] ?? null;
    const body = last.body.trim();
    return first ? `${first}: ${body}` : body;
  });

  let effectiveVenue = $derived(venueName || view?.bolo?.venue_name || null);
  let teamGuarantee = $derived(
    effectiveVenue
      ? t('ficha.talk_team_only', locale, { venue: effectiveVenue })
      : t('ficha.talk_team_only_bare', locale),
  );
</script>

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
              onclick={() => onboard()}
            >
              <IdentityMark
                size="var(--chat-mono)"
                accent={project ? accentVarFor(project) : accentVar(view?.bolo?.project_id)}
                initials={project?.initials ?? null}
                name={project?.name ?? t('threads.team', locale)}
              />
              <span class="talk__main">
                <span class="talk__title">{t('threads.team', locale)}</span>
                {#if lastLine}<span class="talk__preview">{lastLine}</span>{/if}
                <span class="talk__sub">{teamGuarantee}</span>
              </span>
              <span class="talk__end">
                {#if teamThread.unread_count > 0}<span class="talk__badge">{teamThread.unread_count}</span>{/if}
                <span class="talk__go" aria-hidden="true">›</span>
              </span>
            </button>
          {:else if boardHref}
            <a class="talk__row" href={boardHref} data-testid="ficha-talk-board">
              <IdentityMark
                size="var(--chat-mono)"
                accent={project ? accentVarFor(project) : accentVar(view?.bolo?.project_id)}
                initials={project?.initials ?? null}
                name={project?.name ?? t('threads.team', locale)}
              />
              <span class="talk__main">
                <span class="talk__title">{t('threads.team', locale)}</span>
                {#if lastLine}<span class="talk__preview">{lastLine}</span>{/if}
                <span class="talk__sub">{teamGuarantee}</span>
              </span>
              <span class="talk__end">
                {#if teamThread.unread_count > 0}<span class="talk__badge">{teamThread.unread_count}</span>{/if}
                <span class="talk__go" aria-hidden="true">›</span>
              </span>
            </a>
          {/if}
        </li>
      {/if}
      {#if conversation}
        <li>
          <a class="talk__row" href={conversation.href} data-testid="ficha-talk-conversation">
            <ChatMonogram name={conversation.name} />
            <span class="talk__main">
              <span class="talk__title">{conversation.name}</span>
              <span class="talk__sub">{t('ficha.talk_external', locale)}</span>
            </span>
            <span class="talk__end">
              <span class="talk__go" aria-hidden="true">›</span>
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
      gap: var(--space-xs);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .talk__row {
      appearance: none;
      display: flex;
      align-items: center;
      gap: var(--space-s);
      inline-size: 100%;
      min-block-size: var(--touch-target);
      padding: var(--space-s);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-m);
      background: var(--bg-ultra-light);
      color: var(--text-color);
      font: inherit;
      font-size: var(--text-s);
      text-align: start;
      text-decoration: none;
      cursor: pointer;
      transition: background var(--transition), border-color var(--transition);
    }
    .talk__row:hover {
      background: var(--bg-box);
      border-color: var(--border-color-dark);
      text-decoration: none;
    }
    .talk__main {
      display: grid;
      flex: 1;
      gap: var(--space-2xs);
      min-inline-size: 0;
    }
    .talk__title {
      font-weight: 500;
      color: var(--heading-color);
    }
    .talk__preview {
      font-size: var(--text-xs);
      color: var(--text-color);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .talk__sub {
      font-size: var(--text-xs);
      color: var(--text-faint);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .talk__end {
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
      flex: none;
    }
    .talk__badge {
      display: inline-grid;
      place-items: center;
      min-inline-size: 1.25rem;
      block-size: 1.25rem;
      padding-inline: var(--space-2xs);
      border-radius: var(--radius-circle);
      background: var(--signal-urgent);
      color: var(--bg);
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      font-weight: 600;
    }
    .talk__go {
      flex: none;
      color: var(--text-faint);
    }
  }
</style>
