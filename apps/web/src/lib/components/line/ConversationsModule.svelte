<script lang="ts">
  /**
   * Conversations module (ADR-056): the line's conversations, in the same
   * two-line rows as the Conversations section (ADR-176, ADR-179): the ONE
   * ConversationTable in its `chat` shape, with a line_id filter (true line
   * scoping, not a project approximation).
   *
   * «+ conversación» opens the shell's one «Añadir conversación»
   * (`CreateConversationDialog`, tarea 135) with this project and this line
   * already checked, instead of a form of its own.
   *
   * Selection mode (ADR-115): «Seleccionar» enables row checkboxes and the
   * sticky action bar (bulk updates, «Invitar a N» and «Escribir a N» scoped
   * to this project and line), matching the Conversations lens.
   */

  import { goto } from '$app/navigation';
  import { createMutation, createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { untrack } from 'svelte';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { ApiError, fetchJSON, mutateJSON } from '$lib/api';
  import { refreshAfterWrite } from '$lib/query-refresh';
  import Button from '$lib/components/Button.svelte';
  import EmptyLine from '$lib/components/EmptyLine.svelte';
  import Menu from '$lib/components/Menu.svelte';
  import NextActionDialog from '$lib/components/NextActionDialog.svelte';
  import NotNowDialog from '$lib/components/NotNowDialog.svelte';
  import { addToast } from '$lib/components/Toast.svelte';
  import ConversationTable from '$lib/components/ConversationTable.svelte';
  import LineModule from './LineModule.svelte';
  import { conversationAccessQueryOptions } from '$lib/conversation-access';
  import {
    MATCHING_MAX,
    bulkBodies,
    bulkDoneTitle,
    bulkFailedLine,
    restoreBodies,
    runBulk,
    type BulkArgs,
    type BulkRequest,
    type BulkResult,
  } from '$lib/conversation-bulk';
  import type { ConversationItem } from '$lib/conversation';
  import { scopeTags, tagLabel } from '$lib/conversation-tags';
  import { conversationTagsQueryOptions } from '$lib/conversation-tags-query';
  import { ASKED_KINDS } from '$lib/organization-record';
  import { useCreation } from '$lib/stores/creation.svelte';
  import { appLocale, t } from '$lib/i18n';

  interface Props {
    line: {
      id: string;
      slug: string | null;
      name: string;
      kind: string;
      project_id: string;
      workspace_id: string;
    };
    workspaceSlug: string;
    title: string;
  }

  let { line, workspaceSlug, title }: Props = $props();

  const locale = appLocale();
  const creation = useCreation();
  const queryClient = useQueryClient();

  // ADR-124: «+ conversación» and selection only for whoever edits
  // conversations somewhere (the API still decides per project).
  const accessQuery = createQuery(conversationAccessQueryOptions());
  let canEdit = $derived($accessQuery.data?.edit !== false);

  const tagsQuery = createQuery(ownedStore(() => conversationTagsQueryOptions($accessQuery.data?.read !== false)));
  let tagNames = $derived($tagsQuery.data ? scopeTags($tagsQuery.data, [line.workspace_id]) : []);

  // Whether the line has any, for the one empty line. Under the
  // `conversations` prefix, so any write that refreshes the lists
  // (`refreshAfterWrite`) asks it again.
  const countOptions = ownedStore(() => {
    const id = line.id;
    return {
      queryKey: ['conversations', 'line-any', id] as const,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<{ total: number }>(`/api/conversations?line_id=${id}&limit=1`, signal),
    };
  });
  const countQuery = createQuery(countOptions);
  let hasAny = $derived(($countQuery.data?.total ?? 0) > 0);

  let filters = $derived({ lineId: line.id });

  function add() {
    creation.openConversation({ projectId: line.project_id, lineId: line.id });
  }

  /** After a row's «Ya está» or bulk change: the line's head and lists read again. */
  function refresh() {
    for (const key of ['conversations', 'conversation-overview', 'conversation-feed', 'line-eng-stats', 'conversation', 'organization']) {
      void refreshAfterWrite(queryClient, [key]);
    }
  }

  // ── Selection & bulk actions (ADR-115) ────────────────────────────────
  let table = $state<ReturnType<typeof ConversationTable>>();
  let picking = $state(false);
  let picked = $state<Pick<ConversationItem, 'id' | 'project_id'>[]>([]);
  let listPage = $state({ total: 0, size: 0, full: false });
  let matchCount = $derived(Math.min(listPage.total, MATCHING_MAX));
  let offerMatching = $derived(listPage.full && listPage.total > listPage.size && picked.length < matchCount);
  let matchingBusy = $state(false);

  $effect(() => {
    void line.id;
    untrack(() => {
      picking = false;
      picked = [];
    });
  });

  function togglePicking() {
    picking = !picking;
    picked = [];
  }

  function leavePicking() {
    picking = false;
    picked = [];
  }

  async function pickMatching() {
    if (!table) return;
    matchingBusy = true;
    try {
      await table.pickMatching();
    } catch {
      addToast({ tone: 'danger', message: t('conversations.load_error', locale) });
    } finally {
      matchingBusy = false;
    }
  }

  let bulkBusy = $state(false);
  let notNowOpen = $state(false);
  let nextOpen = $state(false);
  let pickedWho = $derived(t(picked.length === 1 ? 'mailout.picked_one' : 'mailout.picked_other', locale, { n: picked.length }));

  function postBulk(body: BulkRequest): Promise<BulkResult> {
    return mutateJSON<BulkResult>('POST', '/api/conversations/bulk', body).then((r) => {
      if (!r) throw new Error(t('conversations.unexpected_response', locale));
      return r;
    });
  }

  async function undoBulk(result: BulkResult) {
    const back = await runBulk(restoreBodies(result.undo), postBulk);
    refresh();
    if (back.failed.length === 0) addToast({ tone: 'success', message: t('ui.undone', locale) });
    else addToast({ tone: 'danger', title: t('ui.not_undone', locale), message: bulkFailedLine(back, locale) ?? '' });
  }

  async function bulk(args: BulkArgs) {
    if (picked.length === 0 || bulkBusy) return;
    bulkBusy = true;
    try {
      const result = await runBulk(bulkBodies(args, picked.map((p) => p.id)), postBulk);
      refresh();
      const failed = bulkFailedLine(result, locale);
      if (result.done.length === 0) {
        addToast({ tone: 'danger', title: t('conversations.change_not_saved', locale), message: failed ?? '' });
        return;
      }
      addToast({
        tone: failed ? 'warning' : 'success',
        title: bulkDoneTitle(args.action, result.done.length, locale),
        message: failed ?? '',
        duration: 8000,
        ...(result.undo.length > 0 ? { action: { label: t('ui.undo', locale), run: () => void undoBulk(result) } } : {}),
      });
    } finally {
      bulkBusy = false;
    }
  }

  let tagActions = $derived([
    ...tagNames.map((tag) => ({
      label: t('bulk.tag_add', locale, { tag: tagLabel(tag, locale) }),
      onclick: () => void bulk({ action: 'tag', key: tag.key, op: 'add' }),
    })),
    ...tagNames.map((tag) => ({
      label: t('bulk.tag_remove', locale, { tag: tagLabel(tag, locale) }),
      onclick: () => void bulk({ action: 'tag', key: tag.key, op: 'remove' }),
    })),
  ]);

  let kindActions = $derived(
    ASKED_KINDS.map((k) => ({
      label: t(`organization.kind_${k}`, locale),
      onclick: () => void bulk({ action: 'kind', kind: k }),
    })),
  );

  const inviteMutation = createMutation({
    mutationFn: () =>
      mutateJSON<{ id: string; workspace_slug: string }>('POST', '/api/mailout/invitation', {
        workspace_id: line.workspace_id,
        conversation_ids: picked.map((c) => c.id),
      }),
    onSuccess: (r) => {
      void queryClient.invalidateQueries({ queryKey: ['mailout-list'] });
      if (r) void goto(`/app/${r.workspace_slug}/mailout/${r.id}`);
    },
    onError: (err) => {
      addToast({
        tone: 'danger',
        title: t('mailout.not_created', locale),
        message: err instanceof Error ? err.message : t('perf.unexpected', locale),
      });
    },
  });

  const writeMutation = createMutation({
    mutationFn: () =>
      mutateJSON<{ id: string; workspace_slug: string; left_out?: { firm: number; not_now: number } }>('POST', '/api/mailout', {
        project_id: line.project_id,
        line_id: line.id,
        conversation_ids: picked.map((c) => c.id),
      }),
    onSuccess: (r) => {
      void queryClient.invalidateQueries({ queryKey: ['mailout-list'] });
      const n = (r?.left_out?.firm ?? 0) + (r?.left_out?.not_now ?? 0);
      if (n > 0) addToast({ tone: 'info', message: t(n === 1 ? 'mailout.left_out_one' : 'mailout.left_out', locale, { n }) });
      if (r) void goto(`/app/${r.workspace_slug}/mailout/${r.id}`);
    },
    onError: (err) => {
      addToast({
        tone: 'danger',
        title: t('mailout.not_created', locale),
        message:
          err instanceof ApiError && err.status === 409
            ? t('mailout.nobody_left', locale)
            : err instanceof Error
              ? err.message
              : t('perf.unexpected', locale),
      });
    },
  });
</script>

{#snippet action(cls: string)}
  {#if canEdit}
    <span class="conv-mod__acts">
      {#if hasAny}
        <button type="button" class={cls} onclick={togglePicking}>
          {picking ? t('mailout.pick_done', locale) : t('mailout.pick', locale)}
        </button>
      {/if}
      <button type="button" class={cls} onclick={add}>{t('line.add_conversation', locale)}</button>
    </span>
  {/if}
{/snippet}

<LineModule {title} empty={$countQuery.isSuccess && $countQuery.data?.total === 0} {action}>
  {#if $countQuery.isPending}
    <EmptyLine text={t('desk.loading', locale)} busy />
  {:else}
    <!-- The line's head already counts them (tarea 131): one «N conversaciones», not two. -->
    <ConversationTable
      bind:this={table}
      counted
      {filters}
      editable={canEdit}
      selectable={picking}
      bind:selected={picked}
      {tagNames}
      onpage={(p) => (listPage = p)}
      onexit={leavePicking}
      onchange={refresh}
      personBase={`/app/${workspaceSlug}/person`}
      conversationHref={(item) => `/app/${workspaceSlug}/conversation/${item.id}`}
    />
    {#if picking}
      <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
      <div
        class="action-bar"
        role="region"
        aria-label={t('mailout.pick_bar', locale)}
        onkeydown={(e) => {
          if (e.key === 'Escape' && !(e.target as HTMLElement).closest('[role="menu"]')) {
            e.preventDefault();
            leavePicking();
          }
        }}
      >
        <p class="action-bar__note" aria-live="polite">
          {pickedWho}
          {#if offerMatching}
            <button type="button" class="action-bar__keep" disabled={matchingBusy} onclick={pickMatching}
              >{t('bulk.pick_matching', locale, { n: matchCount })}</button
            >
          {/if}
        </p>
        <span class="action-bar__more">
          <Button size="s" variant="secondary" onclick={() => table?.togglePage()}>{t('mailout.pick_page_short', locale)}</Button>
          <Button size="s" variant="secondary" onclick={leavePicking}>{t('mailout.pick_done', locale)}</Button>
        </span>
        <div class="action-bar__acts" role="toolbar" aria-label={t('bulk.actions', locale)}>
          <Button size="s" variant="secondary" disabled={picked.length === 0 || bulkBusy} onclick={() => (notNowOpen = true)}
            >{t('conversations.relation_not_now', locale)}</Button
          >
          {#if tagActions.length > 0 && picked.length > 0 && !bulkBusy}
            <Menu items={tagActions} direction="up" align="end" label={t('bulk.tag', locale)}>
              {#snippet trigger()}{t('bulk.tag', locale)}<span class="action-bar__caret" aria-hidden="true">▾</span>{/snippet}
            </Menu>
          {:else if tagActions.length > 0}
            <Button size="s" variant="secondary" disabled>{t('bulk.tag', locale)}</Button>
          {/if}
          {#if picked.length > 0 && !bulkBusy}
            <Menu items={kindActions} direction="up" align="end" label={t('bulk.kind', locale)}>
              {#snippet trigger()}{t('bulk.kind', locale)}<span class="action-bar__caret" aria-hidden="true">▾</span>{/snippet}
            </Menu>
          {:else}
            <Button size="s" variant="secondary" disabled>{t('bulk.kind', locale)}</Button>
          {/if}
          <Button size="s" variant="secondary" disabled={picked.length === 0 || bulkBusy} onclick={() => (nextOpen = true)}
            >{t('conversations.col_next_action', locale)}</Button
          >
          <Button size="s" variant="secondary" disabled={picked.length === 0 || bulkBusy} onclick={() => void bulk({ action: 'settle' })}
            >{t('overview.settle', locale)}</Button
          >
          <Button
            size="s"
            variant="secondary"
            disabled={picked.length === 0}
            loading={$inviteMutation.isPending}
            onclick={() => $inviteMutation.mutate()}
          >
            {t('mailout.invite_selection', locale, { n: picked.length })}
          </Button>
          <Button
            size="s"
            disabled={picked.length === 0}
            loading={$writeMutation.isPending}
            onclick={() => $writeMutation.mutate()}
          >
            {t('mailout.write_to', locale, { n: picked.length })}
          </Button>
        </div>
      </div>
      <NotNowDialog bind:open={notNowOpen} {locale} who={pickedWho} onsave={(until) => void bulk({ action: 'not_now', until })} />
      <NextActionDialog
        bind:open={nextOpen}
        who={pickedWho}
        date=""
        note=""
        {locale}
        onsave={(next) => void bulk({ action: 'next_step', ...next })}
      />
    {/if}
  {/if}
</LineModule>

<style>
  @layer components {
    .conv-mod__acts {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: var(--space-m);
    }
  }
</style>
