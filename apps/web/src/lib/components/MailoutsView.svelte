<script lang="ts">
  /**
   * La vista Envíos de Conversaciones (ADR-176): lo que sale a muchos salas y
   * programadores. Arriba la temporada de Difusión (SeasonBand); debajo, los
   * envíos de difusión, lo que va a salir y lo último arriba, con a quién y sus
   * cifras (`GET /api/mailout?list=1&tipo=difusion`, de 20 en 20). El público
   * (sus listas y sus invitaciones) vive en la ficha de su espectáculo desde
   * C9 (ADR-269): Conversaciones queda para salas y programadores. Las
   * respuestas de un envío se leen en Conversaciones (`?envio=`).
   */
  import { createInfiniteQuery, createQuery } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { fetchJSON } from '$lib/api';
  import { t, type Locale } from '$lib/i18n';
  import { dayMonth } from '$lib/datetime';
  import { retryLoad } from '$lib/load-fail';
  import type { Stage } from '$lib/conversation-stage';
  import { audienceListQueryOptions } from '$lib/audience-query';
  import {
    MAILOUT_PAGE,
    type MailoutListResponse,
    type MailoutRow,
    type MailoutType,
  } from '$lib/mailout-list';
  import type { NavWorkspace } from '$lib/nav';
  import AudiencePanel from '$lib/components/AudiencePanel.svelte';
  import Button from '$lib/components/Button.svelte';
  import EmptyLine from '$lib/components/EmptyLine.svelte';
  import SeasonBand from '$lib/components/SeasonBand.svelte';

  interface Props {
    filters: { projectIds: string[]; workspaceIds: string[]; lineIds: string[]; enabled: boolean };
    /** The spaces on screen: the audience lists are per space. */
    scopeWorkspaceIds: string[];
    workspaces: NavWorkspace[];
    workspaceSlugById: Map<string, string>;
    locale: Locale;
    /** Who reads conversations sees the mailouts. */
    canRead: boolean;
    /**
     * Spaces on screen without any show: their audience has no «Público» to
     * live in (ADR-269), so their lists stay here, only if they have any.
     */
    audienceOnlyWorkspaceIds?: string[];
    /** A link into the Conversaciones view, with these filters (`envio=…&r=respuestas`). */
    conversationsHref: (qs: string) => string;
    onstage: (stage: Stage, linea?: string) => void;
    online: (linea: string) => void;
  }

  let {
    filters,
    scopeWorkspaceIds,
    workspaces,
    workspaceSlugById,
    locale,
    canRead,
    audienceOnlyWorkspaceIds = [],
    conversationsHref,
    onstage,
    online,
  }: Props = $props();

  // Only outreach (ADR-269): the invitations go with their show's audience.
  const shownType: MailoutType = 'difusion';

  // «Ver más» asks for the next page of 20 (`offset`): each request has a
  // fixed number of reads (Workers Free), and the pages already read stay.
  const query = createInfiniteQuery(
    ownedStore(() => ({
      queryKey: ['mailout-list', filters.projectIds, filters.workspaceIds, scopeWorkspaceIds, shownType] as const,
      enabled: filters.enabled && canRead,
      retry: retryLoad,
      initialPageParam: 0,
      getNextPageParam: (last: MailoutListResponse, all: MailoutListResponse[]) => {
        const read = all.reduce((n, p) => n + p.items.length, 0);
        return read < last.total && last.items.length === MAILOUT_PAGE ? read : undefined;
      },
      queryFn: ({ signal, pageParam }: { signal: AbortSignal; pageParam: number }) => {
        const p = new URLSearchParams({ list: '1', tipo: shownType, offset: String(pageParam) });
        if (filters.projectIds.length > 0) p.set('project_ids', filters.projectIds.join(','));
        if (filters.workspaceIds.length > 0) p.set('workspace_ids', filters.workspaceIds.join(','));
        if (scopeWorkspaceIds.length > 0) p.set('audience_workspace_ids', scopeWorkspaceIds.join(','));
        return fetchJSON<MailoutListResponse>(`/api/mailout?${p}`, signal);
      },
    })),
  );
  let data = $derived(
    $query.data
      ? { items: $query.data.pages.flatMap((p) => p.items), total: $query.data.pages[0]?.total ?? 0 }
      : null,
  );

  // The list names of the invitations: the same read as the panel beside it.
  const audienceQuery = createQuery(ownedStore(() => audienceListQueryOptions(scopeWorkspaceIds)));
  let listName = $derived(new Map(($audienceQuery.data?.items ?? []).map((a) => [a.id, a.name])));
  let orphanLists = $derived(
    audienceOnlyWorkspaceIds.filter((w) => ($audienceQuery.data?.items ?? []).some((a) => a.workspace_id === w)),
  );

  /** What has yet to go out (diseño 2026-11-05): its own section, on top. */
  const PENDING = new Set(['draft', 'review', 'queued', 'paused']);
  /** States the section already says: the row does not repeat them. */
  const QUIET_STATUS = new Set(['done', 'draft']);


  function href(m: MailoutRow): string | undefined {
    const ws = workspaceSlugById.get(m.workspace_id);
    return ws ? `/h/${ws}/mailout/${m.id}` : undefined;
  }

  /** A quién: N destinatarios, o la lista y sus profesionales. */
  function who(m: MailoutRow): string {
    const list = m.audience_id ? listName.get(m.audience_id) : null;
    const pros = m.professionals > 0 ? t('envios.professionals', locale, { n: m.professionals }) : null;
    if (m.kind === 'invitation') {
      return [list ? t('envios.list', locale, { list }) : null, pros].filter(Boolean).join(' · ') || t('envios.nobody', locale);
    }
    return t('overview.recipients', locale, { n: m.professionals });
  }
</script>

<div class="envios">
  {#if canRead}
    <SeasonBand {filters} {locale} allHref={conversationsHref('etiqueta=sales&temporada=actual')} {onstage} {online} />
  {/if}

  <div class="envios__body" class:envios__body--solo={orphanLists.length === 0}>
    {#if canRead}
      <section class="envios__main" aria-labelledby="envios-list" data-testid="mailout-list">
        <h2 class="visually-hidden" id="envios-list">{t('envios.list_title', locale)}</h2>
        <p class="envios__audience">{t('envios.audience_moved', locale)}</p>

        {#if $query.isPending}
          <EmptyLine text={t('envios.loading', locale)} busy />
        {:else if $query.isError}
          <p class="load-fail" role="alert">
            <span>{t('envios.load_error', locale)}</span>
            <Button size="xs" variant="secondary" onclick={() => void $query.refetch()}>{t('ui.retry', locale)}</Button>
          </p>
        {:else if data && data.items.length === 0}
          <EmptyLine text={t('envios.empty_type', locale)} />
        {:else if data}
          {@const pending = data.items.filter((m) => PENDING.has(m.status))}
          {@const gone = data.items.filter((m) => !PENDING.has(m.status))}
          {#each [{ key: 'pending', items: pending }, { key: 'sent', items: gone }] as s (s.key)}
            {#if s.items.length > 0}
              <h3 class="block-title block-title--s envios__head" data-section={s.key}>
                <span class="envios__head-word">{t(s.key === 'pending' ? 'envios.section_pending' : 'envios.section_sent', locale)}</span>{#if s.key === 'pending' || !$query.hasNextPage}{' '}· {s.items.length}{/if}
              </h3>
              <ul class="envios__rows">
                {#each s.items as m (m.id)}
                  {@const f = m.figures}
                  <li class="mrow" data-kind={m.kind} data-status={m.status}>
                    <a class="mrow__subject" href={href(m)}>{m.subject || t('mailout.untitled', locale)}</a>
                    <span class="mrow__when" class:is-ink={!m.queued_at}>{m.queued_at ? dayMonth(m.queued_at) : t(`mailout.s_${m.status}`, locale)}</span>
                    <span class="mrow__meta">
                      <span>{t(m.kind === 'invitation' ? 'envios.kind_invitation' : 'envios.kind_outreach', locale)}</span>
                      {#if who(m)}<span>{who(m)}</span>{/if}
                      {#if m.queued_at && !QUIET_STATUS.has(m.status)}<span>{t(`mailout.s_${m.status}`, locale)}</span>{/if}
                      {#if f && f.replies > 0 && canRead}
                        <!-- Who replied, in Conversaciones: a mailout is of Difusión; an invitation's professionals, of any tag. -->
                        <a href={conversationsHref(`${m.kind === 'outreach' ? 'etiqueta=sales&' : ''}envio=${m.id}&r=respuestas`)}
                          >{t(f.replies === 1 ? 'envios.replies_one' : 'envios.replies', locale, { n: f.replies })}</a
                        >
                      {/if}
                      {#if f && f.unsubscribed > 0}
                        <span>{t(f.unsubscribed === 1 ? 'envios.unsub_one' : 'envios.unsub', locale, { n: f.unsubscribed })}</span>
                      {/if}
                      {#if f && f.bounced > 0}
                        <span class="mrow__warn">{t(f.bounced === 1 ? 'envios.bounced_one' : 'envios.bounced', locale, { n: f.bounced })}</span>
                      {/if}
                    </span>
                  </li>
                {/each}
              </ul>
            {/if}
          {/each}
          {#if $query.hasNextPage}
            <div class="envios__more">
              <Button size="s" variant="secondary" loading={$query.isFetchingNextPage} onclick={() => void $query.fetchNextPage()}
                >{t('envios.more', locale, { n: data.total - data.items.length })}</Button
              >
            </div>
          {/if}
        {/if}
      </section>
    {/if}
    {#if orphanLists.length > 0}
      <aside class="envios__aside">
        <AudiencePanel workspaceIds={orphanLists} {workspaces} {locale} />
      </aside>
    {/if}
  </div>
</div>

<style>
  @layer components {
    .envios {
      display: flex;
      flex-direction: column;
      gap: var(--space-l);
      container-type: inline-size;
    }
    .envios__body {
      display: grid;
      grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
      gap: var(--space-l) var(--space-xl);
      align-items: start;
    }
    .envios__body--solo {
      grid-template-columns: minmax(0, 1fr);
    }
    @container (max-width: 48rem) {
      .envios__body {
        grid-template-columns: minmax(0, 1fr);
      }
    }
    .envios__audience {
      margin: 0;
      color: var(--text-faint);
      font-size: var(--text-xs);
    }
    .envios__main {
      display: flex;
      flex-direction: column;
      gap: var(--space-s);
      min-inline-size: 0;
    }
    /* Two sections, Por salir and Enviados: the head is the one mono word. */
    .envios__head {
      display: block;
      margin: var(--space-s) 0 0;
    }
    .envios__head-word {
      color: var(--text-color);
    }
    .envios__rows {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    /* Two lines: the subject and when (or, before it goes out, its state);
       under it, in one quiet line, what it is, to whom, and its figures. */
    .mrow {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      grid-template-areas:
        'subject when'
        'meta meta';
      align-items: baseline;
      gap: var(--space-2xs) var(--space-m);
      padding-block: var(--space-s);
      border-block-start: var(--border);
    }
    .mrow__subject {
      grid-area: subject;
      min-inline-size: 0;
      overflow: hidden;
      color: var(--text-color);
      text-decoration: none;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .mrow__subject:hover {
      text-decoration: underline;
      text-decoration-color: var(--border-color-dark);
      text-underline-offset: 0.25em;
    }
    .mrow__when {
      grid-area: when;
      font-size: var(--text-xs);
      color: var(--text-faint);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .mrow__when.is-ink {
      color: var(--text-color);
    }
    .mrow__meta {
      grid-area: meta;
      min-inline-size: 0;
      font-size: var(--text-s);
      color: var(--text-muted);
    }
    .mrow__meta > :not(:last-child)::after {
      content: '·';
      margin-inline: var(--space-xs);
      color: var(--text-faint);
    }
    .mrow__meta a {
      color: inherit;
      text-decoration: underline;
      text-decoration-color: var(--border-color-dark);
      text-underline-offset: 0.25em;
    }
    .mrow__meta a:hover {
      color: var(--text-color);
    }
    .mrow__warn {
      color: var(--signal-urgent-strong);
    }
    .envios__aside {
      min-inline-size: 0;
    }
    .envios__more {
      padding-block-start: var(--space-xs);
    }
  }
</style>
