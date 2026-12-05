<script lang="ts">
  /**
   * El hilo del equipo de un bolo, abierto como un grupo de una app de
   * mensajería (punto 110; un solo hilo vivo por bolo, tarea 201): «Equipo».
   * Mensajes por autor en su globo, cada uno en su lado; Intro envía con
   * teclado, el botón en el móvil.
   *
   * Lee lo mismo que la ficha (`bolo-board`, una clave y una forma) y escoge
   * su hilo: el del equipo (`facet_id` null). Los hilos de faceta de antes
   * que ya tenían mensajes siguen como archivo de solo lectura (tarea 201,
   * 1A + 2A): una barra discreta «Archivo · Técnica (3)» los abre, sin
   * compositor; sin archivo, no se pinta nada.
   *
   * Quién lo lee no se monta desde aquí: lo da el acceso al bolo (ADR-142) o
   * la regla de la faceta (ADR-106). La cabecera lo dice siempre, con que la
   * sala no lo ve (ADR-083 § 6, ADR-177 § 6); los nombres con su papel y el
   * acceso (invitar) viven en «Info», como la info de un grupo. Su monograma
   * es el del espectáculo: el grupo es nuestro (ADR-177 § 3).
   *
   * Lo fijado va en una barra bajo la cabecera, como en Telegram: tocarla
   * lleva al mensaje, lo ilumina y pasa al siguiente fijado.
   *
   * Sin realtime: se recarga al volver a la pestaña y cada 30 s; lo nuevo se
   * marca leído al llegar al pie.
   *
   * Una pantalla, tres marcos: su página (`/app/[workspace]/group/[performanceId]`,
   * con la cabecera de ficha de todas, `RecordHead`, tarea 132), el segundo
   * panel de la lista de chats (`peek`) y la hoja sobre la ficha o Hoy
   * (`sheet`, TeamChatSheet): cabecera fija, mensajes que corren y el
   * compositor abajo.
   */
  import RecordHead from '$lib/components/RecordHead.svelte';
  import { spaceCrumb, type Crumb } from '$lib/record-crumbs';
  import { isGuestIn } from '$lib/workspace-role';
  import type { NavWorkspace } from '$lib/nav';
  import { conversationsListHref } from '$lib/conversations-return.svelte';
  import { createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { tick, type Snippet } from 'svelte';
  import { fetchJSON } from '$lib/api';
  import { docTitle } from '$lib/doc-title';
  import { lensOn } from '$lib/lenses.svelte';
  import { appLocale, t, voiceHere, type Locale } from '$lib/i18n';
  /* The voice of where this sits: its record's space, or the screen's (tarea 142). */
  const voice = voiceHere();
  import { viewerTimeZone } from '$lib/datetime';
  import IdentityMark from '$lib/components/IdentityMark.svelte';
  import Avatar from '$lib/components/Avatar.svelte';
  import { activeProjectsQueryOptions } from '$lib/nav-queries';
  import { accentVar, accentVarFor } from '$lib/utils/accent';
  import EmptyLine from '$lib/components/EmptyLine.svelte';
  import ThreadBlock from '$lib/components/ThreadBlock.svelte';
  import BoloChatMessages from '$lib/components/BoloChatMessages.svelte';
  import BoloAccess from '$lib/components/BoloAccess.svelte';
  import type { GoingPerson } from '$lib/bolo-access';
  import { markReadWhenSeen, readAtOpen } from '$lib/thread-reading.svelte';
  import { scrollToEdge } from '$lib/conversation-thread';
  import {
    THREAD_REFRESH_MS,
    boloDays,
    boloPlace,
    facetName,
    filterBoloThreads,
    messagesByThread,
    readerLabel,
    type BoardView,
    type ThreadAudience,
  } from '$lib/threads';

  interface Props {
    workspaceSlug: string;
    /** La función que abre el hilo del bolo. */
    performanceId: string;
    /** Un hilo de faceta anterior (archivo, solo lectura); null, el del equipo. */
    facetId?: string | null;
    /** Compatibilidad: el segundo panel de la lista (= `frame="peek"`). */
    inPeek?: boolean;
    frame?: 'page' | 'peek' | 'sheet';
    /** La zona de la sala: la hora de una función se dice donde ocurre. */
    tz?: string;
    /** La zona del espacio: el día en que acaba un acceso. */
    workspaceTz?: string;
    /** Quién va (reparto y «voy»), para proponer invitarle desde Info. */
    going?: readonly GoingPerson[];
    /** Abrir directamente en este mensaje (un fijado tocado fuera), iluminado. */
    highlightMessageId?: string | null;
    locale?: Locale;
    /** En la hoja: cerrarla (la flecha de la cabecera). */
    onclose?: () => void;
    /** Lo que la ficha deja en Info, encima de quién lo lee (ADR-344 § 8: el
        equipo de este bolo, en el móvil de la ficha de hoy). */
    infoExtra?: Snippet;
  }

  let {
    workspaceSlug,
    performanceId,
    facetId = null,
    inPeek = false,
    frame: frameProp,
    tz: tzProp,
    workspaceTz,
    going = [],
    highlightMessageId = null,
    locale: localeProp,
    onclose,
    infoExtra,
  }: Props = $props();

  const appLang = appLocale();
  let locale = $derived(localeProp ?? appLang);
  let frame = $derived(frameProp ?? (inPeek ? 'peek' : 'page'));
  /** Inside a scroller of its own (the list's panel, the sheet), not the page. */
  let within = $derived(frame !== 'page');
  const viewerTz = viewerTimeZone();
  let tz = $derived(tzProp ?? viewerTz);

  const queryClient = useQueryClient();
  let queryKey = $derived(['bolo-board', performanceId] as const);

  const boardQuery = createQuery(
    ownedStore(() => ({
      queryKey,
      enabled: Boolean(performanceId),
      staleTime: 0,
      refetchInterval: THREAD_REFRESH_MS,
      queryFn: ({ signal }: { signal: AbortSignal }) => fetchJSON<BoardView>(`/api/boards/${performanceId}`, signal),
    })),
  );
  let board = $derived($boardQuery.data ?? null);

  // ── which thread ────────────────────────────────────────────────────────
  // One live thread, «Equipo»; the facet threads that already had messages,
  // an archive read in place (tarea 201). An old link to an empty facet
  // (`?hilo=`) lands on the team's: that room no longer exists.
  let split = $derived(filterBoloThreads(board?.threads ?? []));
  let team = $derived(split.team);
  let archivedThreads = $derived(split.archived);
  let viewFacet = $derived<string | null>(facetId ?? null);
  let archiveThread = $derived(viewFacet ? (archivedThreads.find((th) => th.facet_id === viewFacet) ?? null) : null);
  let thread = $derived(archiveThread ?? team);
  let readonly = $derived(Boolean(archiveThread));
  let byThread = $derived(messagesByThread(board?.messages ?? []));
  let messages = $derived(thread?.thread_id ? (byThread.get(thread.thread_id) ?? []) : []);
  let threadFacet = $derived(thread?.facet_id ?? null);

  // Quién lo lee: la misma clave que la línea de audiencia del hilo.
  const audienceQuery = createQuery(
    ownedStore(() => ({
      queryKey: ['thread-audience', 'bolo', board?.bolo?.id ?? '', threadFacet ?? ''] as const,
      enabled: Boolean(board?.bolo?.id && thread),
      staleTime: 5 * 60_000,
      retry: false,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<ThreadAudience>(
          `/api/threads/audience?anchor_kind=bolo&anchor_id=${board!.bolo!.id}&facet_id=${threadFacet ?? ''}`,
          signal,
        ),
    })),
  );
  let audience = $derived($audienceQuery.data ?? null);
  // Cada nombre con su papel en el bolo (122): «Laia (reparto), Pau (técnica)».
  let readerList = $derived(
    (audience?.people ?? []).map((p) => readerLabel(p, locale, voice())).filter((x): x is string => Boolean(x)),
  );
  let readers = $derived(readerList.join(', '));
  let peopleRows = $derived(
    (audience?.people ?? [])
      .filter((p) => Boolean(p.name))
      .map((p) => ({
        id: p.user_id,
        name: p.name!,
        roles: (p.roles ?? [])
          .map((r) => t(r === 'cast' ? 'thread.role_cast' : 'thread.role_crew', locale, undefined, voice()))
          .join(' · '),
      })),
  );

  // El espectáculo del bolo: su IdentityMark. Quien entra por el bolo no lee
  // el proyecto (ADR-142): sin él, el color que le da su id y el nombre del hilo.
  const projectsQuery = createQuery(activeProjectsQueryOptions());
  let project = $derived(($projectsQuery.data?.items ?? []).find((p) => p.id === board?.bolo?.project_id) ?? null);

  const readAt = readAtOpen();
  let since = $derived(board && thread ? readAt(thread.facet_id ?? '', thread.thread_id, board.reads) : null);

  function refresh() {
    void queryClient.invalidateQueries({ queryKey });
  }

  let name = $derived(archiveThread ? facetName(archiveThread, locale, voice()) : t('threads.team', locale));
  let place = $derived(board?.bolo ? boloPlace(board.bolo) : '');
  let venue = $derived(board?.bolo?.venue_name ?? null);
  let first = $derived(board?.performances[0] ?? null);
  let days = $derived(
    board && board.performances.length > 0
      ? boloDays(
          board.performances[0].performed_at,
          board.performances[board.performances.length - 1].performed_at,
          locale,
        )
      : '',
  );
  let title = $derived([place, name].filter(Boolean).join(' · '));
  /** A chat's head: the group's name first («Equipo · Sala»), an archive by its facet. */
  let chatTitle = $derived(archiveThread ? name : [name, place].filter(Boolean).join(' · '));
  // The function's own space (the API reads it), not the one in the address.
  let boardHref = $derived(first?.slug ? `/app/${board?.workspace_slug ?? workspaceSlug}/performance/${first.slug}` : null);
  /** Sin la barra de lentes en el móvil, siempre hay vuelta: la lista, la ficha o Hoy. */
  let back = $derived(
    lensOn('conversations')
      ? { href: conversationsListHref(), label: t('thread.back_list', locale) }
      : boardHref
        ? { href: boardHref, label: t('thread.open_bolo', locale) }
        : { href: '/app', label: t('thread.back_home', locale) },
  );

  // The record head's address (tarea 132). A guest of the space (here
  // through the bolo) has no portada of it to go back to: named, not linked.
  const workspacesQuery = createQuery({
    queryKey: ['workspaces'],
    queryFn: ({ signal }) =>
      fetchJSON<{ items: Pick<NavWorkspace, 'slug' | 'name' | 'my_role'>[] }>('/api/workspaces', signal),
  });
  let crumbs = $derived.by<Crumb[]>(() => {
    const slug = board?.workspace_slug ?? workspaceSlug;
    const ws = ($workspacesQuery.data?.items ?? []).find((w) => w.slug === slug);
    const space = spaceCrumb(ws?.name, slug);
    const out: Crumb[] = [isGuestIn(ws) ? { ...space, href: undefined } : space];
    if (project) out.push({ label: project.name, href: `/app/${slug}/project/${project.slug}/` });
    if (board?.bolo) out.push({ label: [t('peek.crumb_bolo', locale), days].filter(Boolean).join(' '), href: boardHref ?? undefined });
    out.push({ label: name });
    return out;
  });

  // ── info (who reads, with their role, and the access) ──────────────────
  let infoOpen = $state(false);
  const infoId = `group-info-${Math.random().toString(36).slice(2, 8)}`;

  // ── pinned, as Telegram: the newest pin first, a tap goes and moves on ──
  let pinned = $derived(
    readonly
      ? []
      : messages
          .filter((m) => m.pinned_at && !m.system)
          .sort((a, b) => (b.pinned_at ?? '').localeCompare(a.pinned_at ?? '')),
  );
  let pinIdx = $state(0);
  let pinShown = $derived(pinned.length > 0 ? pinned[pinIdx % pinned.length] : null);
  let pinsOpen = $state(false);
  const pinsId = `group-pins-${Math.random().toString(36).slice(2, 8)}`;

  let highlightedId = $state<string | null>(null);
  let flashTimer: ReturnType<typeof setTimeout> | undefined;
  $effect(() => () => clearTimeout(flashTimer));

  let bodyEl = $state<HTMLElement>();

  /** Go to a message and light it a moment. False when it is not drawn. */
  function jump(id: string): boolean {
    const el = document.getElementById(`msg-${id}`);
    if (!el) return false;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (within && bodyEl) {
      const box = bodyEl.getBoundingClientRect();
      const target = el.getBoundingClientRect();
      const top = bodyEl.scrollTop + (target.top - box.top) - Math.max(0, (box.height - target.height) / 2);
      bodyEl.scrollTo({ top, behavior: still ? 'auto' : 'smooth' });
    } else {
      el.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'center' });
    }
    // Off and on again: the same message twice lights twice.
    highlightedId = null;
    void tick().then(() => {
      highlightedId = id;
      clearTimeout(flashTimer);
      flashTimer = setTimeout(() => (highlightedId = null), 2600);
    });
    return true;
  }

  function nextPin() {
    if (!pinShown) return;
    jump(pinShown.id);
    pinIdx = (pinIdx + 1) % pinned.length;
  }

  function openArchive(facet: string | null) {
    viewFacet = facet;
    infoOpen = false;
    pinsOpen = false;
    placed = false;
  }

  let footEl = $state<HTMLElement>();
  markReadWhenSeen({
    target: () => footEl,
    threads: () => (thread ? [thread] : []),
    // Read here, its row in the list of chats goes off too (opened beside, ADR-176).
    onmarked: () => {
      refresh();
      void queryClient.invalidateQueries({ queryKey: ['conversation-feed'] });
    },
  });

  // Al abrir, como un chat: al final; o en el mensaje que se pidió (solo la primera vez).
  let placed = false;
  let initialConsumed = false;
  $effect(() => {
    void thread?.thread_id;
    if (placed || !thread || !footEl) return;
    placed = true;
    const target = !initialConsumed ? highlightMessageId : null;
    initialConsumed = true;
    void tick().then(() => {
      if (target && jump(target)) return;
      if (footEl) scrollToEdge(footEl, 'end', within);
    });
  });
</script>

<svelte:head>
  {#if frame === 'page' && title}<title>{docTitle(title, name)}</title>{/if}
</svelte:head>

{#snippet identity()}
  <IdentityMark
    accent={project ? accentVarFor(project) : accentVar(board?.bolo?.project_id)}
    initials={project?.initials}
    name={project?.name ?? name}
    size="var(--chat-mono)"
  />
{/snippet}

{#snippet readersLine()}
  <!-- La línea de audiencia no se pliega nunca (ADR-083, enmienda §6). -->
  <p class="group__readers" data-testid="group-readers">
    {#if audience}
      {t(audience.count === 1 ? 'thread.group_who_one' : 'thread.group_who', locale, {
        n: audience.count,
        names: readers,
      })}
    {:else if $audienceQuery.isError}
      {t('threads.audience_unknown', locale)}
    {:else}
      &nbsp;
    {/if}
  </p>
{/snippet}

{#snippet guarantee()}
  <!-- Who reads it and that the venue does not, always in sight (ADR-083 § 6). -->
  <p class="group__guarantee" data-testid="group-readers">
    {#if audience}{audience.count === 1
        ? t('thread.group_reads_one', locale)
        : t('thread.group_reads', locale, { n: audience.count })}{' '}{:else if $audienceQuery.isError}{t(
        'threads.audience_unknown',
        locale,
      )}{' '}{/if}<strong data-testid="group-outside"
      >{venue ? t('thread.group_venue_off', locale, { venue }) : t('thread.group_venue_off_none', locale)}</strong
    >
  </p>
{/snippet}

{#snippet infoButton()}
  <button
    type="button"
    class="group__info-btn"
    data-testid="group-info-toggle"
    aria-expanded={infoOpen}
    aria-controls={infoId}
    aria-label={t('thread.group_info', locale)}
    title={t('thread.group_info', locale)}
    onclick={() => (infoOpen = !infoOpen)}
  >
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"
      ><circle cx="12" cy="12" r="9" /><path d="M12 16v-4" /><path d="M12 8h.01" /></svg
    >
  </button>
{/snippet}

<section
  class="record group group--{frame}"
  data-chat-open={frame === 'page' ? '' : undefined}
  data-testid="bolo-group"
>
  {#if frame === 'page'}
    <RecordHead {crumbs} title={title || name}>
      {#snippet mark()}{@render identity()}{/snippet}
      {#snippet facts()}
        {#if thread}{@render readersLine()}{/if}
      {/snippet}
    </RecordHead>
    {#if board?.bolo}
      <p class="group__sub">
        <strong data-testid="group-outside"
          >{venue ? t('thread.group_outside', locale, { venue }) : t('thread.group_outside_none', locale)}</strong
        >
        {#if days}<span>{t('thread.bolo', locale)} {days}</span>{/if}
        {#if boardHref}<span><a href={boardHref}>{t('thread.open_bolo', locale)}</a></span>{/if}
        {#if thread && !readonly}<span>{@render infoButton()}</span>{/if}
      </p>
    {/if}
  {:else}
    <header class="group__head">
      {#if infoOpen}
        <button
          type="button"
          class="group__close"
          aria-label={t('thread.archive_back', locale)}
          onclick={() => (infoOpen = false)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"
            ><path d="m15 18-6-6 6-6" /></svg
          >
        </button>
        <div class="group__who">
          <svelte:element this={frame === 'peek' ? 'h1' : 'h2'} class="group__title"
            >{t('thread.group_info', locale)}</svelte:element
          >
        </div>
        {#if thread && !readonly}{@render infoButton()}{/if}
      {:else}
        {#if frame === 'sheet' && onclose}
          <button type="button" class="group__close" aria-label={t('peek.close', locale)} onclick={onclose}>
            <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"
              ><path d="m15 18-6-6 6-6" /></svg
            >
          </button>
        {/if}
        {@render identity()}
        <div class="group__who">
          <svelte:element this={frame === 'peek' ? 'h1' : 'h2'} class="group__title">
            {#if thread && !readonly}
              <button
                type="button"
                class="group__title-btn"
                aria-expanded={infoOpen}
                aria-controls={infoId}
                onclick={() => (infoOpen = !infoOpen)}>{chatTitle}</button
              >
            {:else}
              {chatTitle}
            {/if}
          </svelte:element>
          {#if board?.bolo && thread}{@render guarantee()}{/if}
        </div>
        {#if thread && !readonly}{@render infoButton()}{/if}
      {/if}
    </header>
  {/if}

  {#if infoOpen && board?.bolo && thread && !readonly}
    <div class="group__info" id={infoId} data-testid="group-info-panel">
      <div class="group__info-inner">
        <div class="group__info-hero">
          <IdentityMark
            accent={project ? accentVarFor(project) : accentVar(board?.bolo?.project_id)}
            initials={project?.initials}
            name={project?.name ?? name}
            size="3.25rem"
          />
          <h3 class="group__info-name">{chatTitle}</h3>
          {#if project || days || (boardHref && frame === 'peek')}
            <p class="group__info-meta">
              {#if project}<span>{project.name}</span>{/if}
              {#if days}<span>{t('thread.bolo', locale)} {days}</span>{/if}
              {#if boardHref && frame === 'peek'}<span><a href={boardHref}>{t('thread.open_bolo', locale)}</a></span>{/if}
            </p>
          {/if}
          <p class="group__info-privacy">
            <svg
              viewBox="0 0 16 16"
              aria-hidden="true"
              fill="none"
              stroke="currentColor"
              stroke-width="1.5"
              stroke-linecap="round"
              stroke-linejoin="round"
              ><rect x="3.5" y="7" width="9" height="6.5" rx="1.5" /><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" /></svg
            >
            <span
              >{venue ? t('thread.group_venue_off', locale, { venue }) : t('thread.group_venue_off_none', locale)}</span
            >
          </p>
        </div>

        {#if infoExtra}<section class="group__info-section" data-testid="group-info-extra">{@render infoExtra()}</section>{/if}
        <section class="group__info-section">
          <h4 class="group__info-label">
            {audience
              ? t(audience.count === 1 ? 'thread.group_reads_one' : 'thread.group_reads', locale, { n: audience.count })
              : t('thread.group_info', locale)}
          </h4>
          {#if peopleRows.length > 0}
            <ul class="group__people" role="list">
              {#each peopleRows as person (person.id)}
                <li class="group__person">
                  <Avatar home name={person.name} size="s" />
                  <span class="group__person-name">{person.name}</span>
                  {#if person.roles}<span class="group__person-role">{person.roles}</span>{/if}
                </li>
              {/each}
            </ul>
          {/if}
        </section>

        <div class="group__info-access">
          <BoloAccess boloId={board.bolo.id} {going} tz={workspaceTz ?? tz} {locale} />
        </div>
      </div>
    </div>
  {:else}
    {#if pinShown && !readonly}
    <div class="group__pins" data-testid="chat-pinned-bar">
      <button type="button" class="group__pin" onclick={nextPin}>
        <span class="group__pin-count"
          >{pinned.length > 1
            ? t('thread.pinned_count', locale, { i: (pinIdx % pinned.length) + 1, n: pinned.length })
            : t('threads.pinned', locale)}</span
        >
        <span class="group__pin-text">{pinShown.body}</span>
      </button>
      {#if pinned.length > 1}
        <button
          type="button"
          class="group__pin-more"
          aria-expanded={pinsOpen}
          aria-controls={pinsId}
          aria-label={t('thread.pinned_all', locale)}
          title={t('thread.pinned_all', locale)}
          onkeydown={(e) => {
            if (pinsOpen && e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              pinsOpen = false;
            }
          }}
          onclick={() => (pinsOpen = !pinsOpen)}><span aria-hidden="true">▾</span></button
        >
      {/if}
      {#if pinsOpen && pinned.length > 1}
        <ul class="group__pin-list" id={pinsId}>
          {#each pinned as p, i (p.id)}
            <li>
              <button
                type="button"
                onkeydown={(e) => {
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    e.stopPropagation();
                    pinsOpen = false;
                  }
                }}
                onclick={() => {
                  pinsOpen = false;
                  pinIdx = (i + 1) % pinned.length;
                  jump(p.id);
                }}
              >
                <span class="group__pin-by">{(p.author_id && board?.authors[p.author_id]) || t('threads.someone', locale)}</span>
                <span class="group__pin-text">{p.body}</span>
              </button>
            </li>
          {/each}
        </ul>
      {/if}
    </div>
  {/if}

  {#if readonly && archiveThread}
    <div class="group__archived" data-testid="chat-archive-view">
      <button type="button" class="group__back" onclick={() => openArchive(null)}>← {t('thread.archive_back', locale)}</button>
      <span class="tag-chip">{t('thread.archive_readonly', locale)}</span>
    </div>
  {:else if archivedThreads.length > 0}
    <nav class="group__archive" aria-label={t('thread.archive_label', locale)} data-testid="chat-archive-bar">
      <span class="group__archive-label">{t('thread.archive_label', locale)}</span>
      {#each archivedThreads as th (th.thread_id ?? th.facet_id)}
        <button type="button" class="group__archive-item" onclick={() => openArchive(th.facet_id)}
          >{facetName(th, locale, voice())} ({th.message_count})</button
        >
      {/each}
    </nav>
  {/if}

  {#if $boardQuery.isLoading}
    <EmptyLine text={t('conversations.loading', locale)} busy />
  {:else if $boardQuery.isError || !board?.bolo || !thread}
    <!-- Ausente no es denegado: lo que no lees no se anuncia (ADR-106). -->
    <EmptyLine text={t('thread.group_missing', locale)} />
    {#if frame === 'page'}<p class="group__away"><a class="link-arrow" href={back.href}>{back.label}</a></p>{/if}
  {:else}
    <div class="group__body" bind:this={bodyEl}>
      <!-- El grupo de WhatsApp atado a este bolo, en el del equipo (ADR-189). -->
      {#if !readonly}<BoloChatMessages boloId={board.bolo.id} {locale} />{/if}
      {#key thread.thread_id ?? thread.facet_id}
        <ThreadBlock
          {thread}
          anchorKind="bolo"
          anchorId={board.bolo.id}
          {messages}
          authors={board.authors}
          me={board.me}
          newSince={since}
          performances={board.performances}
          {tz}
          title={name}
          look="group"
          {venue}
          {readonly}
          highlightMessageId={highlightedId}
          readsInHead={frame !== 'page'}
          {locale}
          onchange={refresh}
        />
      {/key}
      <span class="group__end" bind:this={footEl}></span>
    </div>
  {/if}
  {/if}
</section>

<style>
  @layer components {
    .group {
      display: flex;
      flex-direction: column;
      gap: var(--space-s);
    }
    /* On its own page the group fills the screen, so the field sits at the
       foot even with three messages, as in a chat. */
    .group[data-chat-open] {
      /* What the shell leaves: its top bar (set on .shell, so read here), the
         page's own air above and under, the lens bar on a phone. */
      min-block-size: calc(100dvh - var(--header-height) - var(--space-l) - var(--space-xxl) - var(--shell-foot));
    }
    .group__body {
      display: flex;
      flex: 1;
      flex-direction: column;
    }
    .group__body > :global(.thread--group) {
      flex: 1;
    }

    /* THE SHEET: a messaging app's screen inside the dialog. The head, the
       pins and the archive stay; the stream runs between them and the
       composer, which sits at the foot of the stream's own scroll. */
    .group--sheet {
      --group-canvas: var(--dialog-paper);
      --group-compose-foot: 0;
      --group-compose-pad-end: max(var(--space-s), env(safe-area-inset-bottom));
      --thread-theirs-bg: var(--bg-light);
      gap: 0;
      block-size: 100%;
      min-block-size: 0;
    }
    .group--sheet > :not(.group__body) {
      flex: none;
    }
    .group--sheet .group__head {
      padding: var(--space-s) var(--space-m);
    }
    .group--sheet .group__body {
      min-block-size: 0;
      padding: var(--space-s) var(--space-m) 0;
      overflow-y: auto;
      overscroll-behavior: contain;
    }
    .group--sheet > :global(.empty-line),
    .group--sheet .group__info,
    .group--sheet .group__pins,
    .group--sheet .group__archive,
    .group--sheet .group__archived {
      margin-inline: var(--space-m);
    }
    .group--sheet .group__info {
      max-block-size: 50%;
      margin-block: var(--space-s) 0;
      overflow-y: auto;
    }
    .group--sheet .group__pins,
    .group--sheet .group__archive,
    .group--sheet .group__archived {
      margin-block-start: var(--space-xs);
    }
    .group--peek {
      --group-compose-foot: 0;
    }

    .group__head {
      display: flex;
      align-items: center;
      gap: var(--space-s);
      padding-block-end: var(--space-s);
      border-block-end: var(--line-hairline) solid var(--border-color-light);
    }
    .group__close {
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
    .group__close:hover {
      color: var(--heading-color);
      background: var(--bg-box-hover);
    }
    .group__close:focus:not(:focus-visible),
    .group__info-btn:focus:not(:focus-visible),
    .group__title-btn:focus:not(:focus-visible) {
      outline: none;
    }
    .group__close svg {
      inline-size: 60%;
      block-size: 60%;
    }
    .group__away {
      margin: 0;
      font-size: var(--text-s);
    }
    .group__who {
      display: flex;
      flex: 1;
      flex-direction: column;
      gap: var(--space-2xs);
      min-inline-size: 0;
    }
    .group__title {
      margin: 0;
      overflow: hidden;
      color: var(--heading-color);
      font-family: var(--font-sans);
      font-size: var(--text-l);
      font-weight: 500;
      letter-spacing: normal;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .group--sheet .group__title {
      font-size: var(--text-m);
    }
    .group__title-btn {
      max-inline-size: 100%;
      padding: 0;
      overflow: hidden;
      color: inherit;
      background: none;
      border: 0;
      font: inherit;
      text-align: start;
      text-overflow: ellipsis;
      white-space: nowrap;
      cursor: pointer;
    }
    .group__readers,
    .group__guarantee {
      margin: 0;
      color: var(--text-muted);
      font-size: var(--text-s);
    }
    .group__guarantee {
      font-size: var(--text-xs);
      line-height: 1.3;
    }
    .group__guarantee strong {
      color: var(--heading-color);
      font-weight: 500;
    }
    .group__info-btn {
      display: inline-grid;
      flex: none;
      place-items: center;
      inline-size: var(--sheet-close);
      block-size: var(--sheet-close);
      padding: 0;
      border: 0;
      border-radius: var(--radius-circle);
      background: none;
      color: var(--text-muted);
      cursor: pointer;
    }
    .group__info-btn:hover,
    .group__info-btn[aria-expanded='true'] {
      color: var(--heading-color);
      background: var(--bg-box-hover);
    }
    .group__info-btn svg {
      inline-size: 55%;
      block-size: 55%;
    }
    /* The band under the record head: who is NOT here, the bolo, Info. */
    .group__sub {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 0 var(--space-xs);
      margin: 0;
      padding: var(--space-2xs) var(--space-s);
      color: var(--text-muted);
      background: var(--bg-light);
      border-radius: var(--radius-s);
      font-size: var(--text-s);
    }
    .group__sub strong {
      color: var(--heading-color);
      font-weight: 500;
    }
    .group__sub > * + *::before {
      content: '·';
      margin-inline-end: var(--space-xs);
      color: var(--text-faint);
    }
    .group__sub a {
      color: var(--text-muted);
    }
    .group__sub .group__info-btn {
      padding-block: 0;
    }

    /* Info view (WhatsApp/Telegram style): clean full-height sheet pane with
       centered hero, participant rows with avatars, and inline access/invite. */
    .group__info {
      flex: 1;
      min-block-size: 0;
      overflow-y: auto;
      padding: var(--space-l) var(--space-m) var(--space-xl);
    }
    .group__info-inner {
      display: flex;
      flex-direction: column;
      gap: var(--space-l);
      max-inline-size: 32rem;
      margin-inline: auto;
    }
    .group__info-hero {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: var(--space-xs);
      padding-block-end: var(--space-l);
      border-block-end: var(--divider-light);
      text-align: center;
    }
    .group__info-name {
      margin: var(--space-2xs) 0 0;
      color: var(--heading-color);
      font-family: var(--font-sans);
      font-size: var(--text-m);
      font-weight: 500;
      letter-spacing: normal;
    }
    .group__info-meta {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 0 var(--space-xs);
      margin: 0;
      color: var(--text-muted);
      font-size: var(--text-xs);
    }
    .group__info-meta > * + *::before {
      content: '·';
      margin-inline-end: var(--space-xs);
      color: var(--text-faint);
    }
    .group__info-privacy {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2xs);
      margin: var(--space-2xs) 0 0;
      padding: var(--space-2xs) var(--space-s);
      border-radius: var(--radius-circle);
      background: var(--bg-light);
      color: var(--text-muted);
      font-size: var(--text-xs);
    }
    .group__info-privacy svg {
      flex: none;
      inline-size: 0.85rem;
      block-size: 0.85rem;
      color: var(--text-faint);
    }
    .group__info-section {
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
    }
    .group__info-label {
      margin: 0;
      color: var(--text-faint);
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      font-weight: 500;
      letter-spacing: var(--tracking-label);
      text-transform: uppercase;
    }
    .group__people {
      display: flex;
      flex-direction: column;
      margin: 0;
      padding: 0;
      border-block-start: var(--divider-light);
      list-style: none;
    }
    .group__person {
      display: flex;
      align-items: center;
      gap: var(--space-s);
      min-block-size: var(--touch-target);
      padding-block: var(--space-xs);
      border-block-end: var(--divider-light);
    }
    .group__person-name {
      flex: 1;
      min-inline-size: 0;
      color: var(--heading-color);
      font-size: var(--text-s);
      font-weight: 500;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .group__person-role {
      flex: none;
      color: var(--text-faint);
      font-size: var(--text-xs);
    }
    .group__info-access :global(.access) {
      gap: var(--space-s);
    }
    .group__info-access :global(.access__add) {
      margin-block-start: var(--space-2xs);
    }
    .group__info-access :global(.access__add button) {
      inline-size: 100%;
      justify-content: center;
      min-block-size: var(--touch-target);
      border-style: dashed;
    }
    .group__info-note a {
      color: var(--text-muted);
    }

    /* Pinned, as Telegram: one line under the head; tap goes, ▾ lists. */
    .group__pins {
      position: relative;
      display: flex;
      align-items: stretch;
      background: var(--suggest-wash);
      border-inline-start: var(--line) solid var(--suggest-edge);
      border-radius: var(--radius-s);
    }
    .group__pin {
      display: flex;
      flex: 1;
      flex-direction: column;
      gap: 0;
      min-inline-size: 0;
      padding: var(--space-2xs) var(--space-s);
      color: inherit;
      background: none;
      border: 0;
      font: inherit;
      text-align: start;
      cursor: pointer;
    }
    .group__pin-count {
      color: var(--info);
      font-size: var(--text-xs);
      font-weight: 500;
    }
    .group__pin-text {
      overflow: hidden;
      color: var(--text-color);
      font-size: var(--text-s);
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .group__pin-more {
      flex: none;
      inline-size: var(--control-size-s);
      padding: 0;
      color: var(--text-muted);
      background: none;
      border: 0;
      cursor: pointer;
    }
    .group__pin-more[aria-expanded='true'] span {
      display: inline-block;
      transform: rotate(180deg);
    }
    .group__pin-list {
      position: absolute;
      inset-block-start: 100%;
      inset-inline: 0;
      z-index: 2;
      display: flex;
      flex-direction: column;
      max-block-size: 50vh;
      margin: var(--space-2xs) 0 0;
      padding: var(--space-2xs);
      overflow-y: auto;
      list-style: none;
      background: var(--dialog-paper, var(--bg));
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-l);
      box-shadow: var(--box-shadow-3);
    }
    .group__pin-list button {
      display: flex;
      flex-direction: column;
      inline-size: 100%;
      padding: var(--space-xs) var(--space-s);
      color: inherit;
      background: none;
      border: 0;
      border-radius: var(--radius-s);
      font: inherit;
      text-align: start;
      cursor: pointer;
    }
    .group__pin-list button:hover {
      background: var(--bg-box-hover);
    }
    .group__pin-by {
      color: var(--text-muted);
      font-size: var(--text-xs);
    }

    /* The archive: a quiet line, never a room to write in. */
    .group__archive,
    .group__archived {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-2xs) var(--space-xs);
      color: var(--text-muted);
      font-size: var(--text-xs);
    }
    .group__archive-label {
      color: var(--text-faint);
    }
    .group__archive-item,
    .group__back {
      padding: 0;
      color: var(--text-muted);
      background: none;
      border: 0;
      font: inherit;
      cursor: pointer;
    }
    .group__archive-item::before {
      content: '·';
      margin-inline-end: var(--space-xs);
      color: var(--text-faint);
    }
    .group__archive-item:hover,
    .group__back:hover {
      color: var(--heading-color);
    }
    .group__back {
      color: var(--heading-color);
      font-size: var(--text-s);
    }

    /* What the reading watches: reaching it is having seen the last one. */
    .group__end {
      display: block;
      flex: none;
      block-size: var(--line-hairline);
    }
    @container record (max-width: 47.999rem) {
      .group__title {
        font-size: var(--text-m);
      }
    }
  }
</style>
