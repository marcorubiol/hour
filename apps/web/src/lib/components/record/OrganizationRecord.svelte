<script lang="ts">
  /**
   * Organization detail (ADR-159): the venue or whoever programs it, the one
   * a sales conversation is with (ADR-102). «Todo lo que tenemos con ella»
   * (ADR-177 § 4): one row per project with its colour, each the chat with
   * it, its bolos with their fee under it; its contacts with role and phone;
   * its fiscal data. The project's page is its mirror (`MirrorRows`). In the
   * shape of every record (ADR-139 p2): head, «Falta», blocks, Detalles.
   *
   * One record, two frames (ADR-139 p1 A): the page and the vistazo draw
   * this component. One column on purpose: the vistazo is narrow.
   */

  import { docTitle } from '$lib/doc-title';
  import { createMutation, createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { tick } from 'svelte';
  import { ApiError, fetchJSON, mutateJSON } from '$lib/api';
  import { retryLoad } from '$lib/load-fail';
  import { refreshAfterWrite } from '$lib/query-refresh';
  import { CREATED_TOAST_MS, toastCreated } from '$lib/created';
  import { addToast } from '$lib/components/Toast.svelte';
  import RecordState from '$lib/components/RecordState.svelte';
  import RecordHead from '$lib/components/RecordHead.svelte';
  import BlockHead from '$lib/components/BlockHead.svelte';
  import EmptyLine from '$lib/components/EmptyLine.svelte';
  import Fold from '$lib/components/Fold.svelte';
  import Button from '$lib/components/Button.svelte';
  import Dialog from '$lib/components/Dialog.svelte';
  import Select from '$lib/components/Select.svelte';
  import Input from '$lib/components/Input.svelte';
  import MissingBand, { type MissingItem } from '$lib/components/MissingBand.svelte';
  import MirrorRows, { type MirrorRow } from '$lib/components/MirrorRows.svelte';
  import FiscalIdentity from '$lib/components/FiscalIdentity.svelte';
  import OrganizationMergeDialog, { type OrgMergeResult } from '$lib/components/OrganizationMergeDialog.svelte';
  import { undoOpen } from '$lib/organization-merge';
  import { goto } from '$app/navigation';
  import { openPeek } from '$lib/peek.svelte';
  import type { OrganizationFiscalResponse } from '$lib/fiscal';
  import { ORGANIZATION_KINDS, kindFromOrgName, needsKind, orgBolos, orgContacts, orgMissing, type OrganizationFile } from '$lib/organization-record';
  import { relativeContactDate } from '$lib/conversation';
  import { boloLine } from '$lib/sheet-mirror';
  import { relationLabel, type Relation } from '$lib/conversation-relation';
  import { chatLine } from '$lib/chat-row';
  import { accentVarFor } from '$lib/utils/accent';
  import { dayMonthYear, dayMonthYearTs, localDayISO } from '$lib/datetime';
  import { spaceCrumb } from '$lib/record-crumbs';
  import { safeHref } from '$lib/utils/safe-url';
  import { usePins } from '$lib/stores/pins.svelte';
  import { buildLineIndex, buildProjectIndex, projectsInScope, resolveScope } from '$lib/nav';
  import { activeProjectsQueryOptions, allLinesQueryOptions, workspacesQueryOptions } from '$lib/nav-queries';
  import { appLocale, tHere, setRecordSpace, tradeFor } from '$lib/i18n';

  interface Props {
    workspaceSlug: string;
    slug: string;
    /** Drawn in the vistazo (ADR-139 p1): no document title. */
    inPeek?: boolean;
  }

  let { workspaceSlug, slug, inPeek = false }: Props = $props();
  setRecordSpace(() => workspaceSlug);
  const t = tHere();

  const locale = appLocale();
  const queryClient = useQueryClient();
  const workspacesQuery = createQuery(workspacesQueryOptions());

  let workspace = $derived(($workspacesQuery.data?.items ?? []).find((w) => w.slug === workspaceSlug) ?? null);
  let workspaceId = $derived(workspace?.id ?? '');

  const query = createQuery(
    ownedStore(() => ({
      queryKey: ['organization', workspaceId, slug] as const,
      enabled: Boolean(slug && workspaceId),
      // A 404 is the answer: no retries.
      retry: retryLoad,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<OrganizationFile>(
          `/api/organizations/${encodeURIComponent(slug)}?workspace_id=${encodeURIComponent(workspaceId)}`,
          signal,
        ),
    })),
  );

  let file = $derived($query.data ?? null);
  let loading = $derived($query.isPending);
  let org = $derived(file?.organization ?? null);

  // The fiscal block reads the same query (one request): «Falta» needs to
  // know whether there is any, and whether whoever looks may write it.
  const fiscalQuery = createQuery(
    ownedStore(() => ({
      queryKey: ['organization-fiscal', org?.id ?? ''] as const,
      enabled: Boolean(org?.id),
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<OrganizationFiscalResponse>(`/api/organizations/${org!.id}/fiscal`, signal),
    })),
  );
  let fiscalVisible = $derived(Boolean($fiscalQuery.data && ($fiscalQuery.data.can_edit || $fiscalQuery.data.fiscal)));

  let crumbs = $derived([spaceCrumb(workspace?.name, workspaceSlug), { label: t('organization.eyebrow', locale) }]);

  let today = localDayISO();
  let contacts = $derived(file ? orgContacts(file.contacts, file.staff, today) : []);
  let bolos = $derived(file ? orgBolos(file.bolos, today) : []);
  let projectOf = $derived(new Map((file?.conversations ?? []).map((c) => [c.id, c.project])));

  // One row per project (its conversation with this organization, ADR-102 § 3),
  // the one with the nearest live bolo first; each row is the chat, and under
  // it its bolos with their fee.
  let projectRows = $derived.by<MirrorRow[]>(() => {
    if (!file || !org) return [];
    const orgName = org.name;
    const organization = { name: org.name, kind: org.kind, city: org.city };
    const nearest = new Map<string, number>();
    bolos.forEach((b, i) => {
      if (!nearest.has(b.conversation_id)) nearest.set(b.conversation_id, i);
    });
    const now = new Date();
    return [...file.conversations]
      .sort((a, b) => (nearest.get(a.id) ?? Infinity) - (nearest.get(b.id) ?? Infinity))
      .map((c) => {
        const relation = c.relation as Relation;
        // The chat row (mesa, punto 6): the organization is this record, so the
        // row says the project, the last thing said and the turn in words.
        const chat = chatLine(
          { ...c, relation, organization, person: c.person ? { full_name: c.person } : null },
          now,
          locale,
        );
        return {
          key: c.id,
          href: `/h/${workspaceSlug}/conversation/${c.id}`,
          title: c.project?.name ?? t('conversations.conversation', locale),
          mark: c.project
            ? { kind: 'project' as const, accent: accentVarFor(c.project), initials: c.project.initials }
            : { kind: 'organization' as const, orgKind: organization?.kind ?? null },
          lead: chat.lead,
          last: chat.last,
          // The turn in words; without one, the relation in words.
          context: [chat.turn ?? { text: relationLabel(relation, locale) }],
          bolos: bolos
            .filter((b) => b.conversation_id === c.id)
            .map((b) =>
              boloLine(
                { ...b, id: b.bolo_id },
                {
                  locale,
                  voice: tradeFor(workspaceSlug),
                  href: b.performance_slug ? `/h/${workspaceSlug}/performance/${b.performance_slug}` : null,
                  // The room, when it is not the organization's own name.
                  where: b.venue_name && b.venue_name !== orgName ? b.venue_name : null,
                },
              ),
            ),
        };
      });
  });

  let placeLine = $derived(org ? [org.city, org.country].filter(Boolean).join(', ') : '');
  let kindWord = $derived(org?.kind && org.kind !== 'other' ? t(`organization.kind_${org.kind}`, locale) : '');
  // Sin tipo, el que sugiere el nombre (205, ADR-325), en la voz de propuesta: un toque lo guarda.
  let kindGuess = $derived(org && needsKind(org) ? kindFromOrgName(org.name) : null);
  const applyKind = createMutation({
    mutationFn: (kind: string) =>
      mutateJSON('PATCH', `/api/organizations/${org!.id}`, { name: org!.name, kind, city: org!.city, email: org!.email }),
    onSuccess: async () => {
      for (const key of ['conversation', 'conversations', 'conversation-feed']) void refreshAfterWrite(queryClient, [key]);
      await refreshOrg();
    },
    onError: (err) => {
      addToast({ tone: 'danger', title: t('organization.not_saved', locale), message: err instanceof Error ? err.message : t('perf.unexpected', locale) });
    },
  });

  // ── «Falta» (ADR-139 p2) ────────────────────────────────────────────
  let fiscalEl = $state<HTMLElement | undefined>();
  let fiscalStart = $state(false);

  async function addFiscal() {
    fiscalStart = true;
    await tick();
    fiscalEl?.scrollIntoView({ block: 'center' });
  }

  let missingItems = $derived.by<MissingItem[]>(() => {
    if (!file) return [];
    const f = $fiscalQuery.data;
    return orgMissing({
      conversations: file.conversations,
      bolos: file.bolos,
      fiscal: f ? { has: Boolean(f.fiscal), canEdit: f.can_edit } : null,
      today,
    }).map((m) => {
      if (m.kind === 'fiscal') {
        return {
          id: 'fiscal',
          text: t('organization.missing_fiscal', locale),
          verbs: [{ label: t('fiscal.add', locale), onclick: () => void addFiscal() }],
        };
      }
      const project = projectOf.get(m.conversationId)?.name ?? '';
      return {
        id: `step_${m.conversationId}`,
        text: project
          ? t('organization.missing_step_due_in', locale, { project })
          : t('record.missing_step_due', locale),
        meta: relativeContactDate(m.day, locale),
        verbs: [{ label: t('record.verb_open', locale), href: `/h/${workspaceSlug}/conversation/${m.conversationId}` }],
      };
    });
  });

  // ── Add to a project: a new conversation with this organization ──────
  // The projects of the current scope (as the person's file), in this space,
  // without one already (ADR-102 § 3: one per organization and project).
  const pins = usePins();
  const projectsQuery = createQuery(activeProjectsQueryOptions());
  const linesQuery = createQuery(allLinesQueryOptions());
  let scope = $derived.by(() => {
    const workspaces = $workspacesQuery.data?.items ?? [];
    return resolveScope(
      pins.pins,
      workspaces,
      buildLineIndex(workspaces, $linesQuery.data?.items ?? []),
      buildProjectIndex(workspaces, $projectsQuery.data?.items ?? []),
    );
  });

  let addOpen = $state(false);
  let aProject = $state('');
  let projectError = $state<string | undefined>();
  $effect(() => {
    void aProject;
    projectError = undefined;
  });

  let projectOptions = $derived.by(() => {
    const taken = new Set((file?.conversations ?? []).map((c) => c.project?.id));
    return projectsInScope(scope, $projectsQuery.data?.items ?? [])
      .filter((p) => p.workspace_id === workspaceId && !taken.has(p.id))
      .map((p) => ({ value: p.id, label: p.name ?? p.slug }));
  });

  async function refreshOrg() {
    await queryClient.invalidateQueries({ queryKey: ['organization', workspaceId, slug] });
    await refreshAfterWrite(queryClient, ['conversations']);
  }

  const addConversation = createMutation({
    mutationFn: () =>
      mutateJSON<{ conversation: unknown }>('POST', '/api/conversations', {
        project_id: aProject,
        organization_id: org!.id,
      }),
    onSuccess: (body) => {
      addOpen = false;
      aProject = '';
      void refreshOrg();
      const id = (body?.conversation as { id?: string } | undefined)?.id;
      toastCreated({
        locale,
        message: t('person.added_to_project', locale),
        undo: id
          ? async () => {
              await mutateJSON('DELETE', `/api/conversations/${id}`);
              await refreshOrg();
            }
          : undefined,
      });
    },
    onError: (err) => {
      addToast({
        tone: 'danger',
        title: t('person.not_added', locale),
        message: err instanceof Error ? err.message : t('perf.unexpected', locale),
      });
    },
  });

  function submitAdd() {
    if (!aProject) {
      projectError = t('create.pick_project', locale);
      document.getElementById('org-add-project')?.focus();
      return;
    }
    $addConversation.mutate();
  }

  // ── Edit what the head shows: name, kind, city, email (§ 64) ─────────
  // The shape of the person's file: every field travels, empty clears it.
  let editOpen = $state(false);
  let eName = $state('');
  let eKind = $state('other');
  let eCity = $state('');
  let eEmail = $state('');

  let kindOptions = $derived(ORGANIZATION_KINDS.map((k) => ({ value: k, label: t(`organization.kind_${k}`, locale) })));

  function openEdit() {
    if (!org) return;
    eName = org.name;
    eKind = org.kind ?? 'other';
    eCity = org.city ?? '';
    eEmail = org.email ?? '';
    editOpen = true;
  }

  const saveDetails = createMutation({
    mutationFn: () =>
      mutateJSON('PATCH', `/api/organizations/${org!.id}`, {
        name: eName,
        kind: eKind,
        city: eCity.trim() || null,
        email: eEmail.trim() || null,
      }),
    onSuccess: () => {
      editOpen = false;
      void refreshOrg();
      addToast({ tone: 'success', message: t('organization.saved', locale) });
    },
    onError: (err) => {
      addToast({
        tone: 'danger',
        title: t('organization.not_saved', locale),
        message:
          err instanceof ApiError && err.status === 409
            ? t('organization.name_taken', locale)
            : err instanceof Error
              ? err.message
              : t('perf.unexpected', locale),
      });
    },
  });

  // ── Merge with another organization (84, ADR-171) ────────────────────
  let mergeOpen = $state(false);

  /** Everything that names organizations, after a merge or its undo. */
  async function refreshOrgs() {
    await Promise.all(
      [['organization'], ['organizations'], ['conversations'], ['organization-merges'], ['person']].map((queryKey) =>
        queryClient.invalidateQueries({ queryKey }),
      ),
    );
  }

  /** Where an organization opens: the page, or the vistazo it was in. */
  function showOrg(orgSlug: string) {
    if (orgSlug === slug) return;
    if (inPeek) openPeek({ kind: 'organization', ws: workspaceSlug, slug: orgSlug });
    else void goto(`/h/${workspaceSlug}/organization/${encodeURIComponent(orgSlug)}`, { replaceState: true });
  }

  async function undoMerge(mergeId: string, name: string) {
    try {
      const body = await mutateJSON<{ undo: { skipped?: number; drop_slug: string | null } }>(
        'DELETE',
        `/api/organization-merges/${mergeId}`,
      );
      await refreshOrgs();
      const skipped = body?.undo.skipped ?? 0;
      addToast({
        tone: 'info',
        message: t('person.merge_undone', locale, { name }),
        ...(skipped > 0 ? { title: t('person.merge_undone_skipped', locale, { n: skipped }) } : {}),
      });
    } catch (err) {
      const code = err instanceof ApiError ? String(err.body?.error ?? '') : '';
      addToast({
        tone: 'danger',
        title: t('person.merge_undo_failed', locale),
        message:
          code === 'undo_expired'
            ? t('person.merge_err_expired', locale)
            : code === 'already_undone'
              ? t('person.merge_err_undone', locale)
              : code === 'later_merge'
                ? t('organization.merge_err_later', locale)
                : code === 'name_taken'
                  ? t('organization.merge_err_name_taken', locale)
                  : err instanceof ApiError && err.status === 404
                    ? t('organization.merge_err_not_found', locale)
                    : err instanceof Error
                      ? err.message
                      : t('perf.unexpected', locale),
      });
    }
  }

  async function onMerged(m: OrgMergeResult) {
    await refreshOrgs();
    if (m.keep_slug) showOrg(m.keep_slug);
    addToast({
      tone: 'success',
      message: t('organization.merge_done', locale),
      duration: CREATED_TOAST_MS,
      action: { label: t('ui.undo', locale), run: () => void undoMerge(m.merge_id, m.drop_name) },
    });
  }

  // The slug of an organization merged into this one opens this one
  // (`previous_slugs`): the address says where you are.
  $effect(() => {
    const now = org?.slug;
    if (now && now !== slug && !inPeek) showOrg(now);
  });

  let detailsKeeps = $derived(org ? [org.address, org.phone].filter(Boolean).join(' · ') : '');
</script>

<svelte:head>
  {#if !inPeek}<title>{docTitle(org?.name ?? slug)}</title>{/if}
</svelte:head>

<article class="record organization" aria-busy={loading} data-testid="organization-record">
  {#if loading || ($query.isError && !file)}
    <RecordState
      {loading}
      error={$query.error}
      missingText={t('organization.not_found', locale)}
      failedText={t('organization.load_error', locale)}
      onretry={() => void $query.refetch()}
      {locale}
    />
  {:else if file && org}
    <RecordHead
      {crumbs}
      title={org.name}
      tools={[
        { label: t('person.edit', locale), onclick: openEdit },
        ...(file.can_merge ? [{ label: t('organization.merge', locale), onclick: () => (mergeOpen = true) }] : []),
      ]}
    >
      {#snippet facts()}
        {#if kindWord}<span>{kindWord}</span>{:else if kindGuess && !$applyKind.isPending}
          {@const word = t(`organization.kind_${kindGuess}`, locale)}
          <span class="kind-guess" data-testid="organization-kind-guess"
            >{t('organization.kind_suggest', locale, { kind: word })}<button
              type="button"
              class="kind-guess__apply hit"
              aria-label={t('organization.kind_apply_aria', locale, { kind: word, name: org!.name })}
              onclick={() => $applyKind.mutate(kindGuess!)}>{t('organization.kind_apply', locale)}</button
            ></span
          >
        {/if}
        {#if placeLine}<span>{placeLine}</span>{/if}
        {#if org!.email}<a href={`mailto:${org!.email}`}>{org!.email}</a>{/if}
        {#if org!.website}<a href={safeHref(org!.website)} target="_blank" rel="noopener noreferrer">{org!.website}</a>{/if}
      {/snippet}
      {#snippet band()}
        <MissingBand items={missingItems} {locale} />
      {/snippet}
    </RecordHead>

    {#each file.merges ?? [] as m (m.id)}
      <p class="merged-line" data-testid="organization-merged">
        {t('person.merge_line', locale, { name: m.drop_name ?? '?', date: dayMonthYearTs(m.merged_at) })}
        {#if undoOpen(m.merged_at)}
          <button type="button" class="merged-line__undo" onclick={() => undoMerge(m.id, m.drop_name ?? '')}
            >{t('person.merge_line_undo', locale)}</button
          >
        {/if}
      </p>
    {/each}

    <!-- Todo lo que tenemos con ella (ADR-177 § 4): una fila por proyecto con su
         color, que lleva a su conversación, y debajo sus bolos con importe. -->
    <section class="organization__section" aria-label={t('organization.projects', locale)} data-testid="organization-projects">
      {#if projectRows.length > 0}
        <BlockHead title={t('organization.projects', locale)} count={projectRows.length}>
          <button type="button" class="block-head__act" onclick={() => (addOpen = true)}>{t('person.add_to_project', locale)}</button>
        </BlockHead>
        <MirrorRows rows={projectRows} />
      {:else}
        <EmptyLine label={t('organization.projects', locale)} text={t('organization.no_conversations', locale)}>
          <button type="button" class="empty-line__act" onclick={() => (addOpen = true)}>{t('person.add_to_project', locale)}</button>
        </EmptyLine>
      {/if}
    </section>

    {#if file.venues?.length}
      <!-- The rooms it programs (92, ADR-170): each venue says it, here they meet. -->
      <section class="organization__section" aria-label={t('organization.venues', locale)} data-testid="organization-venues">
        <BlockHead title={t('organization.venues', locale)} count={file.venues.length} />
        <ul class="organization__rows" role="list">
          {#each file.venues as v (v.id)}
            <li>
              <a class="organization__row-name" href={`/h/${workspaceSlug}/venue/${encodeURIComponent(v.slug ?? v.id)}`}>{v.name}</a>
              <span class="organization__row-main">{v.city ?? ''}</span>
            </li>
          {/each}
        </ul>
      </section>
    {/if}

    <section class="organization__section" aria-label={t('organization.contacts', locale)}>
      {#if contacts.length > 0}
        <BlockHead title={t('organization.contacts', locale)} count={contacts.length} />
        <ul class="organization__rows" role="list" data-testid="organization-contacts">
          {#each contacts as c (c.personId)}
            <li class:organization__gone={c.until !== null}>
              <a class="organization__row-name" href={`/h/${workspaceSlug}/person/${encodeURIComponent(c.slug)}`}>{c.name}</a>
              <span class="organization__row-main">
                {c.role ?? ''}{#if c.until}{c.role ? ' · ' : ''}{t('organization.contact_until', locale, { date: dayMonthYear(c.until) })}{/if}
              </span>
              {#if c.until === null}
                {#if c.phone}<a class="organization__row-meta" href={`tel:${c.phone}`}>{c.phone}</a>{/if}
                {#if c.email}<a class="organization__row-meta" href={`mailto:${c.email}`}>{c.email}</a>{/if}
              {/if}
            </li>
          {/each}
        </ul>
      {:else}
        <EmptyLine label={t('organization.contacts', locale)} text={t('organization.no_contacts', locale)} />
      {/if}
    </section>

    {#if org.notes?.trim()}
      <!-- The team's note (138, Marco 18-11): kept where the import put it
           (`workspace_organization.notes`) and, until now, drawn nowhere. -->
      <section class="organization__section" aria-label={t('organization.notes', locale)} data-testid="organization-notes">
        <BlockHead title={t('organization.notes', locale)} />
        <p class="organization__note">{org.notes}</p>
      </section>
    {/if}

    <div class="organization__section" bind:this={fiscalEl} id="fiscal">
      {#key fiscalStart}
        <FiscalIdentity
          endpoint={`/api/organizations/${org.id}/fiscal`}
          queryKey={['organization-fiscal', org.id]}
          level={2}
          startEditing={fiscalStart}
        />
      {/key}
    </div>

    {#if detailsKeeps}
      <Fold word={t('record.details', locale)} keeps={detailsKeeps} id="details" testid="record-details">
        <ul class="organization__details" role="list">
          {#if org.address}<li>{org.address}</li>{/if}
          {#if org.phone}<li><a href={`tel:${org.phone}`}>{org.phone}</a></li>{/if}
        </ul>
      </Fold>
    {/if}
  {/if}
</article>

{#if file?.can_merge && org}
  <OrganizationMergeDialog
    bind:open={mergeOpen}
    {workspaceId}
    {workspaceSlug}
    organization={{ id: org.id, name: org.name }}
    {locale}
    onmerged={onMerged}
  />
{/if}

<Dialog bind:open={addOpen} title={t('person.add_to_project', locale)} size="s">
  <div class="organization__add-grid">
    <Select
      id="org-add-project"
      label={t('create.project', locale)}
      options={projectOptions}
      bind:value={aProject}
      error={projectError}
      placeholder={projectOptions.length === 0 ? t('person.in_every_project', locale) : undefined}
      required
    />
  </div>
  {#snippet actions()}
    <Button variant="quiet" onclick={() => (addOpen = false)}>{t('create.cancel', locale)}</Button>
    <Button onclick={submitAdd} loading={$addConversation.isPending} disabled={projectOptions.length === 0}>
      {t('composer.add', locale)}
    </Button>
  {/snippet}
</Dialog>

<Dialog bind:open={editOpen} title={t('organization.edit_title', locale, { name: org?.name ?? '' })} size="s">
  <div class="organization__add-grid">
    <Input label={t('organization.field_name', locale)} bind:value={eName} required />
    <Select id="org-edit-kind" label={t('organization.field_kind', locale)} options={kindOptions} bind:value={eKind} />
    <Input label={t('organization.field_city', locale)} bind:value={eCity} />
    <Input label={t('organization.field_email', locale)} type="email" bind:value={eEmail} />
  </div>
  {#snippet actions()}
    <Button variant="quiet" onclick={() => (editOpen = false)}>{t('create.cancel', locale)}</Button>
    <Button onclick={() => $saveDetails.mutate()} loading={$saveDetails.isPending} disabled={!eName.trim()}>
      {t('edit.save', locale)}
    </Button>
  {/snippet}
</Dialog>

<style>
  @layer components {
    /* The type the name suggests (205, ADR-325): Hour's proposal voice. */
    .kind-guess {
      display: inline-flex;
      align-items: baseline;
      gap: var(--space-xs);
      padding: 0 var(--space-xs);
      color: var(--suggest-ink);
      background: var(--suggest-wash);
      border: var(--line-hairline) solid var(--suggest-edge);
      border-radius: var(--radius-s);
    }
    .kind-guess__apply {
      padding: 0;
      color: var(--suggest-ink);
      background: none;
      border: 0;
      font: inherit;
      font-weight: 600;
      cursor: pointer;
    }
    .organization__section {
      display: flex;
      flex-direction: column;
      gap: var(--space-s);
    }

    /* The dialog's fields are rows, one under the other (ADR-139 p4). */
    .organization__add-grid {
      display: flex;
      flex-direction: column;
      gap: var(--field-gap);
      margin-block-start: var(--space-s);
    }

    .organization__rows li {
      display: flex;
      gap: var(--space-m);
      align-items: baseline;
      padding-block: var(--space-xs);
      border-block-end: var(--line-hairline) solid var(--border-color-light);
    }

    .organization__row-name {
      min-inline-size: var(--record-label-inline);
      font-size: var(--text-s);
      color: var(--text-color);
      text-decoration: none;
    }

    .organization__row-main {
      flex: 1;
      font-size: var(--text-s);
      color: var(--text-color);
    }

    .organization__row-name:hover,
    .organization__row-name:focus-visible {
      opacity: 0.75;
    }

    .organization__row-meta {
      font-size: var(--text-xs);
      color: var(--text-muted);
    }

    /* Who left: still a link to their file, in the quiet ink. */
    .organization__gone,
    .organization__gone .organization__row-name,
    .organization__gone .organization__row-main {
      color: var(--text-muted);
    }

    .organization__note {
      margin: 0;
      font-size: var(--text-s);
      white-space: pre-line;
      overflow-wrap: anywhere;
    }

    .organization__details li {
      padding-block: var(--space-2xs);
      font-size: var(--text-s);
    }

    /* Narrow (the phone, the vistazo): a row is a card of lines, as the conversation row. */
    @container record (max-width: 47.999rem) {
      .organization__rows li {
        flex-wrap: wrap;
        gap: 0 var(--space-s);
      }

      .organization__row-main {
        flex-basis: 100%;
        order: 2;
      }

      .organization__row-meta {
        order: 3;
      }
    }
  }
</style>
