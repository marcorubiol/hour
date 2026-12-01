<script lang="ts">
  /**
   * ThreadBlock: un hilo interno (ADR-106) tal como se lee y se escribe en su
   * contenedor. Cabecera (nombre, recuento, nuevos), la línea de audiencia sin
   * plegar (ADR-083, enmienda §6), los mensajes de arriba abajo y el
   * compositor de texto plano. Lo propio se corrige o se borra desde su menú.
   *
   * No lee mensajes: se los da quien lo embebe (el tablón los trae todos de
   * una vez, `lib/server/threads.ts`). Sí lee su audiencia, que cambia poco.
   * Sin realtime: tras escribir, `onchange` pide al dueño que recargue.
   *
   * Lo usa el tablón del bolo. Con `look="group"` (punto 110) es el hilo de un
   * bolo abierto como grupo de una app de mensajería: cada mensaje en su globo
   * y en su lado, e Intro envía (Mayús+Intro, salto de línea). El hilo del
   * equipo de una conversación ya no pasa por aquí: va intercalado en el hilo
   * de fuera y se escribe en el campo único de la ficha.
   */

  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { fetchJSON, mutateJSON } from '$lib/api';
  import Badge from '$lib/components/Badge.svelte';
  import BlockHead from '$lib/components/BlockHead.svelte';
  import EmptyLine from '$lib/components/EmptyLine.svelte';
  import Button from '$lib/components/Button.svelte';
  import MessageItem, { messageFailed, sendOnModEnter } from '$lib/components/MessageItem.svelte';
  import { type Locale, tHere, voiceHere } from '$lib/i18n';
  /* The voice of where this sits: its record's space, or the screen's (tarea 142). */
  const voice = voiceHere();
  import {
    MESSAGE_MAX,
    audienceLine,
    facetName,
    firstUnreadId,
    performanceOptions,
    performanceTag,
    type AnchorKind,
    type BoardPerformance,
    type BoardThread,
    type MessageCreate,
    type ThreadAudience,
    type ThreadMessage,
  } from '$lib/threads';

  interface Props {
    thread: BoardThread;
    anchorKind: AnchorKind;
    anchorId: string;
    messages: ThreadMessage[];
    authors: Record<string, string>;
    me: string;
    /** Hasta dónde había leído al abrir la pantalla: la raya de «nuevos» no se mueve mientras se lee. */
    newSince: string | null;
    /** Las funciones del bolo, para etiquetar y para el selector «de qué función». */
    performances?: BoardPerformance[];
    /** La zona de la sala: la hora de una función se dice donde ocurre. */
    tz: string;
    /** Abierto desde su línea plegada: el compositor llega con el foco. */
    autofocus?: boolean;
    /** El nombre del hilo cuando no es el de su faceta (el del equipo de una conversación). */
    title?: string;
    /** false: los mensajes se pintan fuera (la vista «hilo» los mezcla con el registro). */
    list?: boolean;
    /**
     * La voz de la cabecera: `name` (el tablón, un hilo entre hilos) o
     * `eyebrow` (la ficha de una conversación, donde es una sección más del
     * lateral, como Datos fiscales o Buzones; revisión de diseño B8).
     */
    heading?: 'name' | 'eyebrow';
    /** `board`: un hilo entre los del tablón; `group`: el hilo solo, como un grupo. */
    look?: 'board' | 'group';
    /** En un grupo, la sala que no lo lee (ADR-177 § 6); null, «la sala». */
    venue?: string | null;
    /** Archivo de solo lectura (un hilo de faceta anterior, tarea 201): sin compositor ni menú. */
    readonly?: boolean;
    /** El mensaje al que se acaba de llegar (un fijado, un enlace): se ilumina un momento. */
    highlightMessageId?: string | null;
    /** En un grupo, la cabecera ya dice quién lo lee (siempre a la vista): la línea del pie queda solo para el lector de pantalla. */
    readsInHead?: boolean;
    locale: Locale;
    onchange: () => void;
  }

  let {
    thread,
    anchorKind,
    anchorId,
    messages,
    authors,
    me,
    newSince,
    performances = [],
    tz,
    autofocus = false,
    title,
    list = true,
    heading = 'name',
    look = 'board',
    venue = null,
    readonly = false,
    highlightMessageId = null,
    readsInHead = false,
    locale,
    onchange,
  }: Props = $props();
  const t = tHere();

  let name = $derived(title ?? facetName(thread, locale));
  let headingId = $derived(`thread-${anchorId}-${thread.facet_id ?? 'general'}`);

  // ── audiencia ──────────────────────────────────────────────────────────
  const audienceQuery = createQuery(
    ownedStore(() => ({
      queryKey: ['thread-audience', anchorKind, anchorId, thread.facet_id ?? ''] as const,
      staleTime: 5 * 60_000,
      retry: false,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<ThreadAudience>(
          `/api/threads/audience?anchor_kind=${anchorKind}&anchor_id=${anchorId}&facet_id=${thread.facet_id ?? ''}`,
          signal,
        ),
    })),
  );
  let audience = $derived($audienceQuery.data ?? null);
  let audienceNames = $derived(
    audience?.people
      .map((p) => p.name)
      .filter(Boolean)
      .join(', ') ?? '',
  );

  // ── mensajes ───────────────────────────────────────────────────────────
  let perfById = $derived(new Map(performances.map((p) => [p.id, p])));
  let dividerId = $derived(firstUnreadId(messages, me, newSince));

  // ── escribir ───────────────────────────────────────────────────────────
  let body = $state('');
  let composer = $state<HTMLTextAreaElement>();
  $effect(() => {
    if (autofocus) composer?.focus();
  });
  let aboutPerf = $state('');
  let perfOptions = $derived(performanceOptions(performances, locale, tz));

  const postMutation = createMutation({
    mutationFn: (input: MessageCreate) => mutateJSON<{ message: ThreadMessage }>('POST', '/api/messages', input),
    onSuccess: () => {
      body = '';
      aboutPerf = '';
      onchange();
    },
    onError: (err) => messageFailed(err, 'threads.not_sent', locale),
  });

  /**
   * En un grupo, como en una app de mensajería: con teclado, Intro envía y
   * Mayús+Intro salta de línea; en una pantalla táctil Intro salta de línea y
   * envía el botón. En el tablón, ⌘/Ctrl+Intro.
   */
  let isTouch = $derived(typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches);

  function onKey(e: KeyboardEvent) {
    if (look === 'group' && !isTouch && e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      send();
      return;
    }
    sendOnModEnter(e, () => send());
  }

  function send(event?: SubmitEvent) {
    event?.preventDefault();
    const text = body.trim();
    if (!text || $postMutation.isPending) return;
    $postMutation.mutate({
      anchor_kind: anchorKind,
      anchor_id: anchorId,
      facet_id: thread.facet_id,
      performance_id: aboutPerf || null,
      body: text,
    });
  }
</script>

<article class="thread thread--{look}" aria-labelledby={headingId} data-facet={thread.facet_key ?? 'general'}>
  {#snippet unread()}
    {#if thread.unread_count > 0}
      <Badge tone="neutral" size="xs">{t(thread.unread_count === 1 ? 'threads.unread_one' : 'threads.unread', locale, { n: thread.unread_count })}</Badge>
    {/if}
  {/snippet}
  {#if look === 'group'}
    <!-- A group's name is its screen's head: here only its audience line. -->
    <h2 class="visually-hidden" id={headingId}>{name}</h2>
  {:else if heading === 'eyebrow'}
    <!-- In the conversation's column (`list`) the thread is a block of the page;
         in the mixed flow it sits under the flow's own head. -->
    <BlockHead level={list ? 2 : 3} title={name} count={thread.message_count} id={headingId}>{@render unread()}</BlockHead>
  {:else}
    <header class="thread__head">
      <h3 class="thread__name" id={headingId}>{name}</h3>
      <span class="thread__count">{thread.message_count}</span>
      {@render unread()}
    </header>
  {/if}
  <!-- La línea de audiencia no se pliega nunca (ADR-083, enmienda §6). En un
       grupo la dice su cabecera, con los nombres (ADR-177 § 6). -->
  {#if look !== 'group'}
    <p class="thread__audience" title={audienceNames || undefined}>
      {#if audience}
        {audienceLine(audience, locale, voice())}
      {:else if $audienceQuery.isError}
        {t('threads.audience_unknown', locale)}
      {:else}
        &nbsp;
      {/if}
    </p>
  {/if}

  {#if !list}
    <!-- Los mensajes van mezclados con el registro, fuera de este bloque. -->
  {:else if messages.length === 0}
    <EmptyLine text={t('threads.empty', locale)} />
  {:else}
    <ol class="thread__list">
      {#each messages as m (m.id)}
        {@const perf = m.performance_id ? perfById.get(m.performance_id) : undefined}
        <MessageItem
          message={m}
          author={(m.author_id && authors[m.author_id]) || ''}
          mine={m.author_id === me}
          about={performances.length > 1 && perf ? performanceTag(perf, locale, tz) : undefined}
          newBefore={m.id === dividerId}
          look={look === 'group' ? 'bubble' : 'row'}
          {readonly}
          highlighted={highlightMessageId === m.id}
          {locale}
          {onchange}
        />
      {/each}
    </ol>
  {/if}

  {#if readonly}
    <!-- An archive is read, not written (tarea 201). -->
  {:else if look === 'group'}
    <form class="thread__compose thread__compose--bar" onsubmit={send}>
      <!-- Quién lo lee, antes de escribir (ADR-177 § 6). -->
      <p class="thread__reads" class:visually-hidden={readsInHead} id={`${headingId}-reads`} data-testid="group-reads">
        {#if audience}{audience.count === 1
            ? t('thread.group_reads_one', locale)
            : t('thread.group_reads', locale, { n: audience.count })}{' '}{/if}<strong
          >{venue ? t('thread.group_venue_off', locale, { venue }) : t('thread.group_venue_off_none', locale)}</strong
        >
      </p>
      {#if perfOptions.length > 0 && performances.length > 1}
        <label class="thread__about">
          <span class="visually-hidden">{t('threads.about_label', locale)}</span>
          <select bind:value={aboutPerf} aria-label={t('threads.about_label', locale)}>
            {#each perfOptions as o (o.value)}
              <option value={o.value}>{o.label}</option>
            {/each}
          </select>
        </label>
      {/if}
      <div class="thread__bar">
        <textarea
          rows="1"
          maxlength={MESSAGE_MAX}
          placeholder={t('thread.team_placeholder', locale)}
          aria-label={t('thread.team_placeholder', locale)}
          aria-describedby={`${headingId}-reads`}
          enterkeyhint={isTouch ? 'enter' : 'send'}
          bind:value={body}
          bind:this={composer}
          onkeydown={onKey}
        ></textarea>
        <button
          type="submit"
          class="btn--primary thread__send"
          aria-label={t('thread.group_send', locale)}
          title={t('thread.group_send', locale)}
          aria-busy={$postMutation.isPending || undefined}
          disabled={!body.trim() || $postMutation.isPending}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"
            ><path d="M12 19V5" /><path d="m5 12 7-7 7 7" /></svg
          >
        </button>
      </div>
    </form>
  {:else}
    <form class="thread__compose" class:thread__compose--filled={body.trim() !== ''} onsubmit={send}>
      <textarea
        rows="1"
        maxlength={MESSAGE_MAX}
        placeholder={t('threads.write_in', locale, { name })}
        aria-label={t('threads.write_in', locale, { name })}
        bind:value={body}
        bind:this={composer}
        onkeydown={onKey}
      ></textarea>
      <div class="thread__compose-row">
        {#if perfOptions.length > 0}
          <select bind:value={aboutPerf} aria-label={t('threads.about_label', locale)}>
            {#each perfOptions as o (o.value)}
              <option value={o.value}>{o.label}</option>
            {/each}
          </select>
        {/if}
        <Button type="submit" size="xs" loading={$postMutation.isPending} disabled={!body.trim()}>
          {t('threads.send', locale)}
        </Button>
      </div>
    </form>
  {/if}
</article>

<style>
  @layer components {
    .thread {
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
      padding-block-start: var(--space-m);
      border-block-start: var(--divider-light);
    }

    .thread__head {
      display: flex;
      align-items: baseline;
      gap: var(--space-xs);
    }
    .thread__head h3 {
      margin: 0;
    }
    .thread__name {
      color: var(--heading-color);
      font-family: var(--font-sans);
      font-size: var(--text-s);
      font-weight: 500;
      letter-spacing: normal;
    }
    .thread__count {
      color: var(--text-faint);
      font-family: var(--font-mono);
      font-size: var(--text-xs);
    }

    .thread__audience {
      margin: 0;
      color: var(--text-muted);
      font-size: var(--text-xs);
    }

    .thread__list {
      display: flex;
      flex-direction: column;
      gap: var(--space-s);
      margin: var(--space-xs) 0 0;
      padding: 0;
      list-style: none;
    }

    /* A group: the thread alone, its composer kept at hand at the foot. */
    .thread--group {
      padding-block-start: 0;
      border-block-start: 0;
    }
    .thread__reads {
      margin: 0;
      color: var(--text-muted);
      font-size: var(--text-s);
    }
    .thread__reads strong {
      color: var(--heading-color);
      font-weight: 500;
    }
    /* The group's composer: a messaging app's bar pinned at the foot, the
       field growing up to five lines and the round send button beside it. */
    .thread--group .thread__compose {
      margin-block-start: auto;
      position: sticky;
      inset-block-end: var(--group-compose-foot, var(--shell-foot));
      z-index: 1;
      gap: var(--space-2xs);
      padding-block: var(--space-xs) var(--group-compose-pad-end, var(--space-s));
      background: var(--group-canvas, var(--bg));
    }
    .thread__reads {
      font-size: var(--text-xs);
    }
    .thread__about select {
      inline-size: auto;
      max-inline-size: 100%;
      padding-block: var(--space-2xs);
      padding-inline: var(--space-s);
      border-radius: var(--radius-circle);
      font-size: var(--text-xs);
    }
    .thread__bar {
      display: flex;
      align-items: flex-end;
      gap: var(--space-xs);
    }
    .thread--group .thread__bar textarea {
      flex: 1;
      min-inline-size: 0;
      min-block-size: var(--field-size);
      max-block-size: calc(5lh + 2 * var(--space-xs));
      padding-block: var(--space-xs);
      padding-inline: var(--space-m);
      overflow-y: auto;
      border-radius: calc(var(--field-size) / 2);
      field-sizing: content;
      resize: none;
    }
    .thread__send {
      display: inline-grid;
      flex: none;
      place-items: center;
      inline-size: var(--field-size);
      block-size: var(--field-size);
      padding: 0;
      border-radius: var(--radius-circle);
    }
    .thread__send svg {
      inline-size: 55%;
      block-size: 55%;
    }
    .thread__send:disabled {
      opacity: 0.35;
    }
    .thread__compose {
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
      margin-block-start: var(--space-xs);
    }
    .thread__compose textarea {
      field-sizing: content;
      min-block-size: 2.5rem;
      max-block-size: 12rem;
      resize: vertical;
    }
    /* Ocho hilos son ocho compositores: en reposo, solo la caja. La función y
       el botón salen al escribir (foco dentro o texto a medias). El grupo es un
       solo compositor: su botón se ve siempre. */
    .thread--board .thread__compose:not(:focus-within, .thread__compose--filled) .thread__compose-row {
      display: none;
    }
    .thread__compose-row {
      display: flex;
      justify-content: flex-end;
      align-items: center;
      gap: var(--space-xs);
    }
    .thread__compose-row select {
      inline-size: auto;
      max-inline-size: 100%;
      padding-block: var(--space-2xs);
      font-size: var(--text-xs);
    }
  }
</style>
