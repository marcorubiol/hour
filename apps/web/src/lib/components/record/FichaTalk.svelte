<script lang="ts">
  /**
   * FichaTalk — «Hilos» en la ficha abierta v5 (Task 196, Marco 01-12).
   *
   * Sustituye las antiguas cajas de «Notas privadas» por Hilos por audiencia
   * (`Hilo del equipo`, `Hilo de producción`, `Hilo con la sala`…) más los
   * mensajes fijados como «Información importante» arriba del todo.
   */
  import { createQuery } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { fetchJSON } from '$lib/api';
  import { t, type Locale } from '$lib/i18n';
  import {
    THREAD_REFRESH_MS,
    facetName,
    messagesByThread,
    threadKey,
    type BoardThread,
    type BoardView,
    type ThreadMessage,
  } from '$lib/threads';

  interface Props {
    /** The performance whose bolo's threads it opens; null: only the conversation. */
    performanceId?: string | null;
    /** La conversación con la sala: su nombre y su enlace. */
    conversation?: { name: string; href: string } | null;
    /** Abre un hilo concreto del tablón en su hoja. */
    onboard?: ((threadKey?: string) => void) | null;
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
  let view = $derived($board.data ?? null);
  let hasBoard = $derived(Boolean(view?.bolo) && (view?.threads.length ?? 0) > 0 && Boolean(onboard || boardHref));
  let byThread = $derived(messagesByThread(view?.messages ?? []));

  /** Pinned messages across readable threads, newest pin first. */
  let pinned = $derived.by<Array<{ msg: ThreadMessage; thread: BoardThread }>>(() => {
    if (!view?.bolo) return [];
    const threadMap = new Map<string, BoardThread>();
    for (const th of view.threads) {
      if (th.thread_id) threadMap.set(th.thread_id, th);
    }
    return view.messages
      .filter((m) => Boolean(m.pinned_at) && threadMap.has(m.thread_id))
      .sort((a, b) => Date.parse(b.pinned_at!) - Date.parse(a.pinned_at!))
      .slice(0, 4)
      .map((msg) => ({ msg, thread: threadMap.get(msg.thread_id)! }));
  });

  function lastPreview(th: BoardThread): string | null {
    if (!th.thread_id) return null;
    const msgs = byThread.get(th.thread_id);
    if (!msgs || msgs.length === 0) return null;
    const last = msgs[msgs.length - 1];
    return last?.body?.trim() ? last.body.trim() : null;
  }

  function threadTitle(th: BoardThread): string {
    if (!th.facet_id) return t('ficha.thread_team', locale);
    return t('ficha.thread_of', locale, { name: facetName(th, locale) });
  }
</script>

{#if conversation || hasBoard}
  <div class="talk-wrap" data-testid="ficha-talk">
    {#if pinned.length > 0}
      <div class="talk-pinned" data-testid="ficha-pinned">
        <span class="ficha-row__label">{t('ficha.pinned_title', locale)}</span>
        <ul class="talk-pinned__list" role="list">
          {#each pinned as item (item.msg.id)}
            <li class="talk-pinned__item">
              <span class="talk-pinned__tag">{facetName(item.thread, locale)}</span>
              <span class="talk-pinned__body">{item.msg.body}</span>
            </li>
          {/each}
        </ul>
      </div>
    {/if}

    <ul class="talk" role="list">
      {#if hasBoard && view}
        {#each view.threads as th (threadKey(th))}
          {@const preview = lastPreview(th)}
          {@const k = threadKey(th)}
          <li>
            {#if onboard}
              <button
                type="button"
                class="talk__row"
                data-testid={th.facet_id ? `ficha-thread-${th.facet_key ?? k}` : 'ficha-talk-board'}
                onclick={() => onboard(k)}
              >
                <span class="talk__main">
                  <span class="talk__title">{threadTitle(th)}</span>
                  {#if preview}<span class="talk__preview">{preview}</span>{/if}
                </span>
                <span class="talk__end">
                  {#if th.unread_count > 0}<span class="talk__badge">{th.unread_count}</span>{/if}
                  <span class="talk__go" aria-hidden="true">›</span>
                </span>
              </button>
            {:else if boardHref}
              <a class="talk__row" href={boardHref} data-testid={th.facet_id ? `ficha-thread-${th.facet_key ?? k}` : 'ficha-talk-board'}>
                <span class="talk__main">
                  <span class="talk__title">{threadTitle(th)}</span>
                  {#if preview}<span class="talk__preview">{preview}</span>{/if}
                </span>
                <span class="talk__end">
                  {#if th.unread_count > 0}<span class="talk__badge">{th.unread_count}</span>{/if}
                  <span class="talk__go" aria-hidden="true">›</span>
                </span>
              </a>
            {/if}
          </li>
        {/each}
      {/if}
      {#if conversation}
        <li>
          <a class="talk__row" href={conversation.href} data-testid="ficha-talk-conversation">
            <span class="talk__main">
              <span class="talk__title">{t('ficha.open_conversation', locale, { name: conversation.name })}</span>
            </span>
            <span class="talk__go" aria-hidden="true">›</span>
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
    .talk-pinned__item {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: var(--space-xs);
      font-size: var(--text-s);
      color: var(--heading-color);
    }
    .talk-pinned__tag {
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      text-transform: uppercase;
      letter-spacing: var(--mono-letter-spacing);
      color: var(--text-faint);
      white-space: nowrap;
    }
    .talk-pinned__body {
      min-inline-size: 0;
      overflow-wrap: anywhere;
    }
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
      transition: background var(--transition);
    }
    .talk__main {
      display: grid;
      gap: var(--space-2xs);
      min-inline-size: 0;
    }
    .talk__title {
      font-weight: 500;
      color: var(--heading-color);
    }
    .talk__preview {
      font-size: var(--text-xs);
      color: var(--text-muted);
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
    .talk__row:hover {
      background: var(--bg-box-hover);
      text-decoration: none;
    }
    .talk__go {
      flex: none;
      color: var(--text-faint);
    }
  }
</style>
