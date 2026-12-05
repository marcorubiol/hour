<script lang="ts">
  import { env as publicEnv } from '$env/dynamic/public';
  import { appOrigin } from '$lib/app-origin';
  /**
   * Calendar feed links (ADR-054) — the ICS feed-shares dialog behind the
   * planner toolbar's "⋯" menu. Owns its workspace pick, the shares query
   * and the create/revoke mutations; the page only holds the open flag.
   */
  import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
  import { createMutation, createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { ApiError, fetchJSON, mutateJSON } from '$lib/api';
  import Badge from '$lib/components/Badge.svelte';
  import Button from '$lib/components/Button.svelte';
  import Dialog from '$lib/components/Dialog.svelte';
  import Select from '$lib/components/Select.svelte';
  import { addToast } from '$lib/components/Toast.svelte';
  import { copyText } from '$lib/clipboard';
  import { spaceName } from '$lib/utils/identity';
  import { appLocale, t } from '$lib/i18n';
  import type { CalendarShare, CalendarShareScope } from '$lib/calendar-share';

  const locale = appLocale();

  type FeedShare = CalendarShare;

  interface Props {
    open: boolean;
    /** Workspaces for the Select — the first one is the default pick. */
    workspaces: Array<{ id: string; name: string; trade?: string | null }>;
  }

  let { open = $bindable(), workspaces }: Props = $props();

  const queryClient = useQueryClient();

  // The user's explicit pick; until there is one, the default (first)
  // workspace applies — the same default the page used to set on open.
  let chosenWs = $state<string | null>(null);
  let feedWs = $derived(chosenWs ?? workspaces[0]?.id ?? '');

  /** What the next link shows (90): the whole space, or only what is yours. */
  let feedScope = $state<CalendarShareScope>('all');
  const feedScopeOptions = [
    { value: 'all', label: t('planner.feed_scope_all', locale) },
    { value: 'mine', label: t('planner.feed_scope_mine', locale) },
  ];

  let feedWsOptions = $derived(
    workspaces.map((w) => ({ value: w.id, label: spaceName(w.name) })),
  );

  const feedSharesOptions = ownedStore(() => {
    const ws = feedWs;
    return {
      queryKey: ['calendar-shares', ws] as const,
      enabled: open && Boolean(ws),
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<{ items: FeedShare[] }>(
          `/api/calendar-shares?workspace_id=${encodeURIComponent(ws)}`,
          signal,
        ),
    };
  });
  const feedSharesQuery = createQuery(feedSharesOptions);
  let feedShares = $derived($feedSharesQuery.data?.items ?? []);

  /**
   * The link speaks the language of whoever copies it, and the space's trade
   * (ADR-162): a calendar app sends no language of its own, and the space has
   * none to read.
   */
  function feedUrl(token: string): string {
    const trade = workspaces.find((w) => w.id === feedWs)?.trade;
    const query = new URLSearchParams({ lang: locale });
    if (trade && trade !== 'stage') query.set('trade', trade);
    return `${appOrigin(publicEnv)}/api/public/calendar/${token}?${query}`;
  }

  async function copyFeedUrl(token: string, scheme: 'https' | 'webcal') {
    const url =
      scheme === 'webcal' ? feedUrl(token).replace(/^https?:/, 'webcal:') : feedUrl(token);
    addToast(
      (await copyText(url))
        ? {
            tone: 'success',
            message: t('planner.feed_copied', locale, { scheme: scheme === 'webcal' ? 'webcal' : 'https' }),
          }
        : { tone: 'danger', message: t('planner.feed_copy_error', locale) },
    );
  }

  const createFeed = createMutation({
    mutationFn: () =>
      mutateJSON<{ share: FeedShare }>('POST', '/api/calendar-shares', {
        workspace_id: feedWs,
        scope: feedScope,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['calendar-shares'] });
      addToast({ tone: 'success', message: t('planner.feed_created', locale) });
    },
    onError: (err) => {
      addToast({
        tone: 'danger',
        title: t('planner.feed_not_created', locale),
        message:
          err instanceof ApiError && err.body?.error === 'not_a_person'
            ? t('planner.feed_mine_needs_person', locale)
            : err instanceof Error
              ? err.message
              : t('perf.unexpected', locale),
      });
    },
  });

  // Revocar un enlace corta a quien lo tiene suscrito y no se deshace: se
  // confirma (tarea 134).
  let revokingId = $state<string | null>(null);
  const revokeFeed = createMutation({
    mutationFn: (id: string) => mutateJSON('DELETE', `/api/calendar-shares/${id}`),
    onSuccess: () => {
      revokingId = null;
      void queryClient.invalidateQueries({ queryKey: ['calendar-shares'] });
      addToast({ tone: 'success', message: t('planner.feed_revoked', locale) });
    },
    onError: (err) => {
      addToast({
        tone: 'danger',
        title: t('planner.feed_not_revoked', locale),
        message: err instanceof Error ? err.message : t('perf.unexpected', locale),
      });
    },
  });
</script>

<Dialog bind:open title={t('planner.feed_title', locale)} size="m">
  <p class="cal__feed-hint">
    {t('planner.feed_hint', locale)}
  </p>
  <Select label={t('planner.feed_workspace', locale)} options={feedWsOptions} bind:value={() => feedWs, (v) => (chosenWs = v)} />
  <Select
    label={t('planner.feed_scope', locale)}
    options={feedScopeOptions}
    bind:value={() => feedScope, (v) => (feedScope = v === 'mine' ? 'mine' : 'all')}
  />
  {#if $feedSharesQuery.isPending && feedWs}
    <p class="cal__feed-hint">{t('desk.loading', locale)}</p>
  {:else if feedShares.length === 0}
    <p class="cal__feed-hint">{t('planner.feed_empty', locale)}</p>
  {:else}
    <ul class="cal__feed-list" role="list">
      {#each feedShares as share (share.id)}
        <li class="cal__feed-row">
          <span class="cal__feed-token">
            <code>…{share.token.slice(-8)}</code>
            {#if share.scope === 'mine'}<Badge size="xs">{t('planner.feed_badge_mine', locale)}</Badge>{/if}
          </span>
          <Button variant="secondary" size="xs" onclick={() => copyFeedUrl(share.token, 'https')}>
            {t('planner.feed_copy_link', locale)}
          </Button>
          <Button variant="secondary" size="xs" onclick={() => copyFeedUrl(share.token, 'webcal')}>
            {t('planner.feed_copy_webcal', locale)}
          </Button>
          <Button
            variant="secondary"
            tone="warn"
            size="xs"
            onclick={() => (revokingId = share.id)}
          >
            {t('planner.feed_revoke', locale)}
          </Button>
        </li>
      {/each}
    </ul>
  {/if}
  {#snippet actions()}
    <Button variant="quiet" onclick={() => (open = false)}>{t('planner.feed_close', locale)}</Button>
    <Button
      onclick={() => $createFeed.mutate()}
      loading={$createFeed.isPending}
      disabled={!feedWs}
    >
      {t('planner.feed_new', locale)}
    </Button>
  {/snippet}
</Dialog>

<ConfirmDialog
  bind:open={() => revokingId !== null, (v) => { if (!v) revokingId = null; }}
  title={t('planner.feed_revoke_title', locale)}
  body={t('planner.feed_revoke_confirm', locale)}
  confirm={t('planner.feed_revoke', locale)}
  busy={$revokeFeed.isPending}
  {locale}
  onconfirm={() => revokingId && $revokeFeed.mutate(revokingId)}
/>

<style>
  @layer components {
    .cal__feed-hint {
      font-size: var(--text-xs);
      color: var(--text-faint);
    }

    .cal__feed-list {
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
      margin-block-start: var(--space-s);
    }

    .cal__feed-row {
      display: flex;
      align-items: center;
      gap: var(--space-s);
      padding-block: var(--space-xs);
      border-block-end: var(--line-hairline) solid var(--border-color-light);
    }

    .cal__feed-token {
      display: flex;
      align-items: center;
      gap: var(--space-xs);
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      color: var(--text-muted);
      flex: 1;
    }
  }
</style>
