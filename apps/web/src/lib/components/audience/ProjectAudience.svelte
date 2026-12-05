<script lang="ts">
  /**
   * «Público» en la ficha de un espectáculo (C9, ADR-269): las listas del
   * público de su espacio (con consentimiento, RGPD) y sus invitaciones, que
   * antes vivían en Envíos de Conversaciones mezcladas con la difusión. Las
   * invitaciones son las de este espectáculo y las de su espacio sin
   * espectáculo (las de antes, nacidas desde una lista). «Invitar al público»
   * crea el borrador ya con el espectáculo (`create_invitation`).
   */
  import { createMutation, createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { goto } from '$app/navigation';
  import { ApiError, fetchJSON, mutateJSON } from '$lib/api';
  import { t, type Locale } from '$lib/i18n';
  import { dayMonth } from '$lib/datetime';
  import { retryLoad } from '$lib/load-fail';
  import { audienceListQueryOptions } from '$lib/audience-query';
  import type { MailoutListResponse, MailoutRow } from '$lib/mailout-list';
  import type { NavWorkspace } from '$lib/nav';
  import AudiencePanel from '$lib/components/AudiencePanel.svelte';
  import Button from '$lib/components/Button.svelte';
  import EmptyLine from '$lib/components/EmptyLine.svelte';
  import { addToast } from '$lib/components/Toast.svelte';

  interface Props {
    project: { id: string; workspace_id: string };
    workspaceSlug: string;
    workspaces: NavWorkspace[];
    locale: Locale;
  }

  let { project, workspaceSlug, workspaces, locale }: Props = $props();
  const queryClient = useQueryClient();

  const audienceQuery = createQuery(ownedStore(() => audienceListQueryOptions([project.workspace_id])));
  let access = $derived($audienceQuery.data?.access[project.workspace_id] ?? null);
  let listName = $derived(new Map(($audienceQuery.data?.items ?? []).map((a) => [a.id, a.name])));

  const canInviteQuery = createQuery(
    ownedStore(() => ({
      queryKey: ['can-invite', project.workspace_id, project.id] as const,
      staleTime: 5 * 60_000,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<{ can_invite: boolean }>(`/api/mailout/invitation?workspace_id=${project.workspace_id}&project_id=${project.id}`, signal),
    })),
  );
  let canInvite = $derived($canInviteQuery.data?.can_invite === true);
  /** Nothing to show to who neither reads the audience nor can invite. */
  let shown = $derived(Boolean(access?.read) || canInvite);

  const invitationsQuery = createQuery(
    ownedStore(() => ({
      queryKey: ['mailout-list', 'project-audience', project.id] as const,
      enabled: shown,
      retry: retryLoad,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<MailoutListResponse>(
          `/api/mailout?list=1&tipo=invitaciones&workspace_ids=${project.workspace_id}&audience_workspace_ids=${project.workspace_id}`,
          signal,
        ),
    })),
  );
  /** This show's, and the space's without a show (born from a list). */
  let invitations = $derived(
    ($invitationsQuery.data?.items ?? []).filter((m) => m.project_id === project.id || m.project_id === null),
  );

  function who(m: MailoutRow): string {
    const list = m.audience_id ? listName.get(m.audience_id) : null;
    const pros = m.professionals > 0 ? t('envios.professionals', locale, { n: m.professionals }) : null;
    return [list ? t('envios.list', locale, { list }) : null, pros].filter(Boolean).join(' · ') || t('envios.nobody', locale);
  }

  const invite = createMutation({
    mutationFn: () =>
      mutateJSON<{ id: string; workspace_slug: string | null }>('POST', '/api/mailout/invitation', {
        workspace_id: project.workspace_id,
        project_id: project.id,
      }),
    onSuccess: (r) => {
      void queryClient.invalidateQueries({ queryKey: ['mailout-list'] });
      if (r) void goto(`/app/${r.workspace_slug ?? workspaceSlug}/mailout/${r.id}`);
    },
    onError: (err) =>
      addToast({
        tone: 'danger',
        title: t('mailout.not_created', locale),
        message:
          err instanceof ApiError && err.body?.error === 'no_audience_domain'
            ? t('audience.no_domain', locale)
            : err instanceof Error
              ? err.message
              : t('perf.unexpected', locale),
      }),
  });
</script>

{#if shown}
  <div class="paud" data-testid="project-audience">
    <div class="paud__invites">
      <div class="paud__head">
        <h3 class="block-title block-title--s">{t('envios.type_invitation', locale)}</h3>
        {#if canInvite}
          <Button size="s" variant="secondary" loading={$invite.isPending} onclick={() => $invite.mutate()}>{t('audience.invite', locale)}</Button>
        {/if}
      </div>
      {#if $invitationsQuery.isPending}
        <EmptyLine text={t('envios.loading', locale)} busy />
      {:else if invitations.length === 0}
        <EmptyLine text={t('audience.no_invitations', locale)} />
      {:else}
        <ul class="paud__rows">
          {#each invitations as m (m.id)}
            <li class="paud__row">
              <a href={`/app/${workspaceSlug}/mailout/${m.id}`}>{m.subject || t('mailout.untitled', locale)}</a>
              <span class="paud__meta"
                >{m.queued_at ? dayMonth(m.queued_at) : t(`mailout.s_${m.status}`, locale)} · {who(m)}{#if m.figures && m.figures.unsubscribed > 0}
                  · {t(m.figures.unsubscribed === 1 ? 'envios.unsub_one' : 'envios.unsub', locale, { n: m.figures.unsubscribed })}{/if}</span
              >
            </li>
          {/each}
        </ul>
      {/if}
    </div>
    {#if access?.read}
      <AudiencePanel workspaceIds={[project.workspace_id]} {workspaces} {locale} />
    {/if}
  </div>
{/if}

<style>
  @layer components {
    .paud {
      display: grid;
      grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
      gap: var(--space-l) var(--space-xl);
      align-items: start;
      container-type: inline-size;
    }
    @media (max-width: 47.999rem) {
      .paud {
        grid-template-columns: minmax(0, 1fr);
      }
    }
    .paud__head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-s);
    }
    .paud__rows {
      list-style: none;
      margin: 0;
      padding: 0;
    }
    .paud__row {
      display: flex;
      flex-direction: column;
      padding-block: var(--space-xs);
      border-block-end: var(--line-hairline) solid var(--border-color-light);
    }
    .paud__row a {
      color: var(--text-color);
    }
    .paud__meta {
      color: var(--text-muted);
      font-size: var(--text-s);
    }
  }
</style>
