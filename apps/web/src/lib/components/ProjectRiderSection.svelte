<script lang="ts">
  import { env as publicEnv } from '$env/dynamic/public';
  import { appOrigin } from '$lib/app-origin';
  /**
   * ProjectRiderSection — the show's master rider and its public sheet
   * (tarea 199), on the project's record:
   *   1. The current version: «v3», its title, day, summary and file.
   *   2. «Publicar nueva versión»: title, summary for venues, PDF or link and
   *      what changed. The server numbers it (v1, v2…) under a lock; a
   *      version is never edited afterwards, only superseded.
   *   3. The history, folded: every version with what it changed.
   *   4. «Ficha pública del espectáculo»: a revocable link without login
   *      (name, company, public texts, current rider). Copy, open, change
   *      the link (the old one dies) or withdraw it.
   */
  import { createMutation, createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { fetchJSON, mutateJSON } from '$lib/api';
  import { copyText } from '$lib/clipboard';
  import { PRIVATE_FILE_ACCEPT, uploadPrivateFile } from '$lib/upload';
  import { safeHref } from '$lib/utils/safe-url';
  import { localDayISO, localeDayMonthNear } from '$lib/datetime';
  import { LOCALE_TAG, t, type Locale } from '$lib/i18n';
  import type { RiderVersion } from '$lib/rider-version';
  import Button from '$lib/components/Button.svelte';
  import { addToast } from '$lib/components/Toast.svelte';

  interface Share {
    token: string;
    headline: string | null;
    public_notes: string | null;
    contact_email: string | null;
    created_at: string;
  }
  interface RiderResponse {
    versions: RiderVersion[];
    latest: RiderVersion | null;
    share: Share | null;
    can_edit: boolean;
  }

  interface Props {
    projectId: string;
    workspaceId: string;
    locale: Locale;
  }

  let { projectId, workspaceId, locale }: Props = $props();

  const queryClient = useQueryClient();
  const riderQuery = createQuery(
    ownedStore(() => ({
      queryKey: ['project-rider', projectId] as const,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<RiderResponse>(`/api/projects/${encodeURIComponent(projectId)}/rider`, signal),
    })),
  );

  let versions = $derived($riderQuery.data?.versions ?? []);
  let latest = $derived($riderQuery.data?.latest ?? null);
  let share = $derived($riderQuery.data?.share ?? null);
  let canEdit = $derived($riderQuery.data?.can_edit ?? false);
  let nextVersion = $derived((latest?.version ?? 0) + 1);

  const today = localDayISO();
  const when = (iso: string) => localeDayMonthNear(localDayISO(new Date(iso)), today, LOCALE_TAG[locale]);
  const vLabel = (n: number) => t('rider.version', locale, { n });
  const fail = (err: unknown) =>
    addToast({ tone: 'danger', message: err instanceof Error ? err.message : t('perf.unexpected', locale) });
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['project-rider', projectId] }),
      queryClient.invalidateQueries({ queryKey: ['performance-rider'] }),
    ]);

  function fileHref(url: string | null): string | null {
    if (!url) return null;
    if (url.startsWith('/api/files/')) return url;
    return safeHref(url) ?? null;
  }

  // ── Publish a new version ──────────────────────────────────────────────
  let publishing = $state(false);
  let pTitle = $state('');
  let pSummary = $state('');
  let pFile = $state('');
  let pChange = $state('');
  let uploading = $state(false);
  let uploadedName = $state('');

  function openPublish() {
    pTitle = t('rider.title_ph', locale, { n: nextVersion });
    // A new version starts from the current summary: most of a rider stays.
    pSummary = latest?.summary ?? '';
    pFile = '';
    pChange = '';
    uploadedName = '';
    publishing = true;
  }

  async function pickFile(ev: Event) {
    const input = ev.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || !workspaceId) return;
    // The upload outlives a switch of show: its path only lands on the form it was picked for.
    const forProject = projectId;
    uploading = true;
    try {
      const url = await uploadPrivateFile(workspaceId, 'asset', file);
      if (projectId !== forProject) return;
      pFile = url;
      uploadedName = file.name;
    } catch (err) {
      fail(err);
    } finally {
      uploading = false;
    }
  }

  const publish = createMutation({
    mutationFn: () =>
      mutateJSON<{ version: RiderVersion }>('POST', `/api/projects/${encodeURIComponent(projectId)}/rider`, {
        title: pTitle.trim(),
        summary: pSummary.trim() || null,
        file_url: pFile.trim() || null,
        change_note: pChange.trim() || null,
      }),
    onSuccess: (res) => {
      publishing = false;
      void refresh();
      if (res?.version) addToast({ tone: 'success', message: t('rider.published', locale, { n: res.version.version }) });
    },
    onError: fail,
  });

  function submitPublish(e: Event) {
    e.preventDefault();
    // Enter on a field submits too: one publish at a time, never v(n+1) twice.
    if (!pTitle.trim() || uploading || $publish.isPending) return;
    $publish.mutate();
  }

  // ── Public show sheet ──────────────────────────────────────────────────
  let editingShare = $state(false);
  /** Rotating or withdrawing kills the link people already have: asked first, inline. */
  let confirming = $state<'rotate' | 'revoke' | null>(null);
  let sHeadline = $state('');
  let sNotes = $state('');
  let sContact = $state('');

  let shareUrl = $derived(
    share && typeof location !== 'undefined' ? `${appOrigin(publicEnv)}/public/show/${share.token}` : '',
  );

  function openShareEdit() {
    sHeadline = share?.headline ?? '';
    sNotes = share?.public_notes ?? '';
    sContact = share?.contact_email ?? '';
    editingShare = true;
  }

  const saveShare = createMutation({
    mutationFn: (opts: { rotate?: boolean; texts?: boolean }) =>
      mutateJSON<{ share: Share }>('POST', `/api/projects/${encodeURIComponent(projectId)}/public-share`, {
        headline: opts.texts ? sHeadline.trim() || null : (share?.headline ?? null),
        public_notes: opts.texts ? sNotes.trim() || null : (share?.public_notes ?? null),
        contact_email: opts.texts ? sContact.trim() || null : (share?.contact_email ?? null),
        rotate: opts.rotate ?? false,
      }),
    onSuccess: () => {
      editingShare = false;
      void refresh();
    },
    onError: fail,
    onSettled: () => {
      confirming = null;
    },
  });

  const revokeShare = createMutation({
    mutationFn: () => mutateJSON('DELETE', `/api/projects/${encodeURIComponent(projectId)}/public-share`),
    onSuccess: () => {
      editingShare = false;
      void refresh();
      addToast({ tone: 'success', message: t('rider.share_revoked', locale) });
    },
    onError: fail,
    onSettled: () => {
      confirming = null;
    },
  });

  /** Any share write in flight: every share button waits for it. */
  let shareBusy = $derived($saveShare.isPending || $revokeShare.isPending);

  async function copyShare() {
    if (!shareUrl) return;
    const ok = await copyText(shareUrl);
    addToast({ tone: ok ? 'success' : 'danger', message: ok ? t('rider.share_copied', locale) : t('perf.unexpected', locale) });
  }

  function submitShare(e: Event) {
    e.preventDefault();
    if (shareBusy) return;
    $saveShare.mutate({ texts: true });
  }
</script>

<div class="rider" data-testid="project-rider" aria-busy={$riderQuery.isPending}>
  {#if $riderQuery.isPending}
    <p class="rider__muted">…</p>
  {:else if $riderQuery.isError}
    <p class="rider__muted">{t('perf.unexpected', locale)}</p>
  {:else}
    <!-- 1 · The current version -->
    {#if latest}
      {@const href = fileHref(latest.file_url)}
      <div class="rider__current" data-testid="project-rider-current">
        <p class="rider__line">
          <span class="rider__ver">{vLabel(latest.version)}</span>
          <span class="rider__title">{latest.title}</span>
          <span class="rider__muted">{when(latest.created_at)}</span>
        </p>
        {#if latest.summary}<p class="rider__summary">{latest.summary}</p>{/if}
        {#if href}
          <a class="link-arrow" {href} target="_blank" rel="noopener">{t('rider.open_file', locale)} ↗</a>
        {/if}
      </div>
    {:else}
      <p class="rider__muted">{t('rider.none', locale)}</p>
    {/if}

    <!-- 2 · Publish the next one -->
    {#if canEdit}
      {#if publishing}
        <form class="rider__form" data-testid="project-rider-form" onsubmit={submitPublish}>
          <label class="rider__field">
            <span class="rider__label">{t('rider.field_title', locale)}</span>
            <input class="rider__in" bind:value={pTitle} maxlength="200" required />
          </label>
          <label class="rider__field">
            <span class="rider__label">{t('rider.field_summary', locale)}</span>
            <textarea class="rider__in rider__area" rows="3" bind:value={pSummary} maxlength="4000" placeholder={t('rider.summary_ph', locale)}></textarea>
          </label>
          <div class="rider__field">
            <span class="rider__label">{t('rider.field_file', locale)}</span>
            <label class="rider__upload">
              <input type="file" accept={PRIVATE_FILE_ACCEPT} onchange={pickFile} disabled={uploading} />
              <span>{uploading ? t('expense.photo_uploading', locale) : uploadedName || t('ficha.material_upload', locale)}</span>
            </label>
            <input
              class="rider__in"
              aria-label={t('ficha.material_or_link', locale)}
              placeholder={t('ficha.material_or_link', locale)}
              bind:value={pFile}
              maxlength="2048"
            />
          </div>
          <label class="rider__field">
            <span class="rider__label">{t('rider.field_change', locale)}</span>
            <input class="rider__in" bind:value={pChange} maxlength="1000" placeholder={t('rider.change_ph', locale)} />
          </label>
          <div class="rider__acts">
            <Button type="submit" size="xs" disabled={!pTitle.trim() || uploading} loading={$publish.isPending}>
              {t('rider.publish_as', locale, { v: vLabel(nextVersion) })}
            </Button>
            <Button variant="quiet" size="xs" onclick={() => (publishing = false)}>{t('create.cancel', locale)}</Button>
          </div>
        </form>
      {:else}
        <button type="button" class="rider__add hit" data-testid="project-rider-publish" onclick={openPublish}>
          + {t(latest ? 'rider.publish' : 'rider.publish_first', locale)}
        </button>
      {/if}
    {/if}

    <!-- 3 · History -->
    {#if versions.length > 1}
      <details class="rider__history">
        <summary class="rider__history-sum hit">{t('rider.history', locale)} · {versions.length}</summary>
        <ol class="rider__versions" role="list">
          {#each versions as ver (ver.id)}
            {@const href = fileHref(ver.file_url)}
            <li class="rider__version">
              <span class="rider__ver">{vLabel(ver.version)}</span>
              <span class="rider__vmain">
                {#if href}
                  <a class="rider__vtitle" {href} target="_blank" rel="noopener">{ver.title}</a>
                {:else}
                  <span class="rider__vtitle">{ver.title}</span>
                {/if}
                {#if ver.change_note}<span class="rider__muted">{ver.change_note}</span>{/if}
              </span>
              <span class="rider__muted">{when(ver.created_at)}</span>
            </li>
          {/each}
        </ol>
      </details>
    {/if}

    <!-- 4 · Public show sheet -->
    <div class="rider__share" data-testid="project-public-share">
      <span class="rider__label">{t('rider.share_title', locale)}</span>
      {#if share}
        <p class="rider__url">{shareUrl}</p>
        <div class="rider__acts">
          <Button variant="secondary" size="xs" onclick={copyShare}>{t('rider.share_copy', locale)}</Button>
          <a class="link-arrow" href={shareUrl} target="_blank" rel="noopener noreferrer">{t('rider.share_open', locale)} ↗</a>
          {#if canEdit && !editingShare && !confirming}
            <Button variant="quiet" size="xs" disabled={shareBusy} onclick={openShareEdit}>{t('rider.share_edit', locale)}</Button>
            <Button variant="quiet" size="xs" disabled={shareBusy} onclick={() => (confirming = 'rotate')}>
              {t('rider.share_rotate', locale)}
            </Button>
            <Button variant="quiet" size="xs" tone="warn" disabled={shareBusy} onclick={() => (confirming = 'revoke')}>
              {t('rider.share_revoke', locale)}
            </Button>
          {/if}
        </div>
        {#if canEdit && confirming}
          <div class="rider__confirm" data-testid="project-public-share-confirm">
            <p class="rider__muted" aria-live="polite">
              {#if confirming === 'rotate'}
                {t('availability_share.rotate_confirm_title', locale)}
                {t('availability_share.rotate_confirm_body', locale)}
              {:else}
                {t('availability_share.revoke_confirm_title', locale)}
              {/if}
            </p>
            <div class="rider__acts">
              {#if confirming === 'rotate'}
                <Button
                  variant="secondary"
                  size="xs"
                  disabled={$revokeShare.isPending}
                  loading={$saveShare.isPending}
                  onclick={() => !shareBusy && $saveShare.mutate({ rotate: true })}
                >
                  {t('rider.share_rotate', locale)}
                </Button>
              {:else}
                <Button
                  variant="secondary"
                  size="xs"
                  tone="warn"
                  disabled={$saveShare.isPending}
                  loading={$revokeShare.isPending}
                  onclick={() => !shareBusy && $revokeShare.mutate()}
                >
                  {t('rider.share_revoke', locale)}
                </Button>
              {/if}
              <Button variant="quiet" size="xs" disabled={shareBusy} onclick={() => (confirming = null)}>
                {t('create.cancel', locale)}
              </Button>
            </div>
          </div>
        {/if}
        {#if editingShare}
          <form class="rider__form" onsubmit={submitShare}>
            <label class="rider__field">
              <span class="rider__label">{t('rider.share_headline', locale)}</span>
              <input class="rider__in" bind:value={sHeadline} maxlength="200" placeholder={t('rider.share_headline_ph', locale)} />
            </label>
            <label class="rider__field">
              <span class="rider__label">{t('rider.share_notes', locale)}</span>
              <textarea class="rider__in rider__area" rows="3" bind:value={sNotes} maxlength="4000"></textarea>
            </label>
            <label class="rider__field">
              <span class="rider__label">{t('rider.share_contact', locale)}</span>
              <input class="rider__in" type="email" bind:value={sContact} maxlength="254" />
            </label>
            <div class="rider__acts">
              <Button type="submit" size="xs" disabled={$revokeShare.isPending} loading={$saveShare.isPending}>{t('ui.save', locale)}</Button>
              <Button variant="quiet" size="xs" onclick={() => (editingShare = false)}>{t('create.cancel', locale)}</Button>
            </div>
          </form>
        {:else if share.headline || share.contact_email}
          <p class="rider__muted">{[share.headline, share.contact_email].filter(Boolean).join(' · ')}</p>
        {/if}
      {:else}
        <p class="rider__muted">{t('rider.share_hint', locale)}</p>
        {#if canEdit}
          <Button variant="secondary" size="xs" loading={$saveShare.isPending} onclick={() => !shareBusy && $saveShare.mutate({})}>
            {t('rider.share_create', locale)}
          </Button>
        {/if}
      {/if}
    </div>
  {/if}
</div>

<style>
  @layer components {
    .rider {
      display: grid;
      gap: var(--space-m);
    }
    .rider__current,
    .rider__share {
      display: grid;
      gap: var(--space-xs);
      justify-items: start;
    }
    .rider__line {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: var(--space-xs);
      margin: 0;
    }
    .rider__ver {
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      letter-spacing: var(--mono-letter-spacing);
      color: var(--text-muted);
      font-variant-numeric: tabular-nums;
    }
    .rider__title {
      font-size: var(--text-s);
      font-weight: 500;
      color: var(--heading-color);
    }
    .rider__summary {
      margin: 0;
      font-size: var(--text-s);
      line-height: 1.45;
      color: var(--text-color);
      white-space: pre-wrap;
    }
    .rider__muted {
      margin: 0;
      font-size: var(--text-xs);
      color: var(--text-muted);
      overflow-wrap: anywhere;
    }
    .rider__label {
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      letter-spacing: var(--mono-letter-spacing);
      text-transform: uppercase;
      color: var(--text-faint);
    }
    .rider__url {
      margin: 0;
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      color: var(--text-color);
      overflow-wrap: anywhere;
      user-select: all;
    }
    .rider__add {
      appearance: none;
      justify-self: start;
      min-block-size: var(--control-size-s);
      padding: 0 var(--space-s);
      border: var(--line-hairline) dashed var(--border-color-dark);
      border-radius: var(--radius-circle);
      background: transparent;
      color: var(--text-muted);
      font: inherit;
      font-size: var(--text-xs);
      font-weight: 500;
      cursor: pointer;
      transition: background var(--transition), border-color var(--transition), color var(--transition);
    }
    @media (hover: hover) {
      .rider__add:hover {
        border-style: solid;
        background: var(--bg-box);
        color: var(--text-color);
      }
    }
    .rider__confirm {
      display: grid;
      gap: var(--space-xs);
      justify-self: stretch;
    }
    .rider__acts {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-s);
    }

    .rider__form {
      display: grid;
      gap: var(--space-s);
      justify-self: stretch;
      padding: var(--space-s);
      border: var(--line-hairline) solid var(--border-color-dark);
      border-radius: var(--radius-m);
      background: var(--bg-ultra-light);
    }
    .rider__field {
      display: grid;
      gap: var(--space-2xs);
    }
    .rider__in {
      box-sizing: border-box;
      inline-size: 100%;
      min-block-size: var(--control-size-s);
      padding: var(--space-2xs) var(--space-xs);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--btn-border-radius);
      background: var(--bg);
      color: var(--text-color);
      font: inherit;
      font-size: var(--text-s);
    }
    .rider__area {
      line-height: 1.45;
      field-sizing: content;
      resize: vertical;
    }
    .rider__upload {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      min-block-size: var(--touch-target);
      padding: var(--space-xs) var(--space-s);
      border: var(--line-hairline) dashed var(--border-color-dark);
      border-radius: var(--btn-border-radius);
      background: var(--bg);
      color: var(--text-color);
      font-size: var(--text-s);
      cursor: pointer;
    }
    .rider__upload input {
      position: absolute;
      inset: 0;
      opacity: 0;
      cursor: pointer;
    }

    .rider__history-sum {
      font-size: var(--text-xs);
      color: var(--text-muted);
      cursor: pointer;
    }
    .rider__versions {
      list-style: none;
      margin: var(--space-xs) 0 0;
      padding: 0;
      display: grid;
    }
    .rider__version {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      align-items: baseline;
      gap: var(--space-s);
      padding-block: var(--space-xs);
      border-block-end: var(--line-hairline) solid var(--border-color-light);
    }
    .rider__version:last-child {
      border-block-end: 0;
    }
    .rider__vmain {
      display: grid;
      gap: var(--space-2xs);
      min-inline-size: 0;
    }
    .rider__vtitle {
      font-size: var(--text-s);
      color: var(--heading-color);
      text-decoration: none;
    }
  }
</style>
