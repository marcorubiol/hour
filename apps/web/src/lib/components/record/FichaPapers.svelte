<script lang="ts" module>
  export interface FichaMaterial {
    id: string;
    kind: string;
    direction: string;
    url: string;
    notes: string | null;
    uploaded_at: string | null;
    scope: 'performance' | 'line' | 'project';
  }
</script>

<script lang="ts">
  /**
   * FichaPapers — «Papeles» en la ficha abierta («Libro de gira»): una sola
   * tabla editorial de líneas clave-valor (`.ficha-kv`, en Ficha), con
   * `+ Documento` discreto en la cabecera y, para lo vacío, una línea fina con
   * su verbo («Documentos · + Añadir», «Nota para la hoja · + Escribir»),
   * nunca una cápsula discontinua.
   *   1. Documentos (enviados al teatro, recibidos del teatro o del
   *      espectáculo): una línea por papel, abrir a 1 toque + alta inline (PDF/imagen o enlace).
   *   1b. Rider (tarea 199): qué versión del rider maestro tiene esta sala, el
   *      aviso azul (--suggest-*) cuando el maestro tiene una más nueva con
   *      «Marcar vN enviado» a 1 toque, y las adaptaciones de sala con su historial.
   *   2. Hoja de ruta: bloque de acción completo (sin envolver texto en columnas estrechas).
   *   3. Nota para la hoja: bloque editorial cálido editable inline con Guardado · Deshacer.
   *   4. Técnica / acogida / logística (`technical`).
   *   5. Notas privadas (`privateNotes`) en borde discontinuo de equipo (regla 20).
   */
  import { tick, type Snippet } from 'svelte';
  import { createMutation, createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { fetchJSON, mutateJSON } from '$lib/api';
  import { ownedStore } from '$lib/owned-store.svelte';
  import type { RiderDiff, RiderVersion } from '$lib/rider-version';
  import { localDayISO, localeDayMonthNear } from '$lib/datetime';
  import { ASSET_KINDS, directionLabel, kindLabel } from '$lib/material';
  import { materialHost } from '$lib/roadsheet';
  import { PRIVATE_FILE_ACCEPT, uploadPrivateFile } from '$lib/upload';
  import { safeHref } from '$lib/utils/safe-url';
  import { LOCALE_TAG, t, type Locale } from '$lib/i18n';
  import Button from '$lib/components/Button.svelte';
  import SavedLine from '$lib/components/SavedLine.svelte';
  import { savedMark } from '$lib/saved-mark.svelte';
  import { addToast } from '$lib/components/Toast.svelte';

  interface Props {
    performanceId: string;
    workspaceId: string;
    materials: readonly FichaMaterial[];
    canEdit: boolean;
    /** Roadsheet action (opens RoadsheetShare sheet). */
    onShare?: (() => void) | null;
    roadsheetUnshared?: boolean;
    /** Shared note written onto every shared roadsheet (`performance.shared_note`). */
    sharedNote?: string | null;
    onSaveSharedNote?: ((next: string | null) => Promise<void>) | null;
    /** Optional local handlers for workbench / offline fixture interactivity. */
    onAddMaterial?: ((input: { kind: string; direction: 'outbound' | 'inbound'; url: string; notes: string | null }) => void) | null;
    onRemoveMaterial?: ((assetId: string) => void) | null;
    /** Technical / hospitality / logistics block (`ProductionStub`). */
    technical?: Snippet;
    /** Private internal notes (`YNotes`). */
    privateNotes?: Snippet;
    /** Which sub-slice to show (default 'all'; Ficha 5++ drill-in splits 'papers' vs 'roadsheet'). */
    section?: 'all' | 'papers' | 'roadsheet';
    /** Omit the top h2 when the parent drill-in bar already carries the title. */
    hideHeading?: boolean;
    /** Open the upload/link form immediately on mount (direct `+ Subir` pill). */
    autoAdd?: boolean;
    locale: Locale;
  }

  let {
    performanceId,
    workspaceId,
    materials,
    canEdit,
    onShare = null,
    roadsheetUnshared = false,
    sharedNote = null,
    onSaveSharedNote = null,
    onAddMaterial = null,
    onRemoveMaterial = null,
    technical,
    privateNotes,
    section = 'all',
    hideHeading = false,
    autoAdd = false,
    locale,
  }: Props = $props();

  const queryClient = useQueryClient();
  const noteSaved = savedMark();
  const matSaved = savedMark();

  // ── Shared note inline edit (saves on blur) ────────────────────────────
  let noteDraft = $state('');
  let noteEditing = $state(false);
  let noteEl = $state<HTMLTextAreaElement | null>(null);
  $effect(() => {
    if (!noteEditing) noteDraft = sharedNote ?? '';
  });

  async function commitSharedNote() {
    noteEditing = false;
    if (!onSaveSharedNote) return;
    const prev = sharedNote ?? null;
    const next = noteDraft.trim() || null;
    if (next === prev) return;
    try {
      await onSaveSharedNote(next);
      noteSaved.mark(() => void onSaveSharedNote(prev));
    } catch (err) {
      noteDraft = prev ?? '';
      addToast({ tone: 'danger', message: err instanceof Error ? err.message : t('perf.unexpected', locale) });
    }
  }

  // ── Add technical sheet / document (upload PDF or paste link) ──────────
  let adding = $state(false);
  let mKind = $state<(typeof ASSET_KINDS)[number]>('tech_sheet');
  let mDirection = $state<'outbound' | 'inbound'>('outbound');
  let mUrl = $state('');
  let mNotes = $state('');
  let uploading = $state(false);
  let uploadedName = $state('');

  let formEl = $state<HTMLFormElement | null>(null);
  let didAutoAdd = false;
  $effect(() => {
    if (autoAdd && canEdit && !didAutoAdd) {
      didAutoAdd = true;
      void openAdd();
    }
  });

  /** Both doors (the head's «+ Documento», the empty line's «+ Añadir») open the same form. */
  async function openAdd() {
    adding = true;
    await tick();
    formEl?.querySelector<HTMLElement>('select')?.focus();
  }

  function resetAdd() {
    mKind = 'tech_sheet';
    mDirection = 'outbound';
    mUrl = '';
    mNotes = '';
    uploading = false;
    uploadedName = '';
  }

  async function pickAssetFile(ev: Event) {
    const input = ev.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || !workspaceId) return;
    if (onAddMaterial) {
      mUrl = `https://zerotour.local/files/${encodeURIComponent(file.name)}`;
      uploadedName = file.name;
      if (!mNotes.trim()) mNotes = file.name.replace(/\.[^.]+$/, '');
      return;
    }
    uploading = true;
    try {
      const url = await uploadPrivateFile(workspaceId, 'asset', file);
      mUrl = url;
      uploadedName = file.name;
      if (!mNotes.trim()) mNotes = file.name.replace(/\.[^.]+$/, '');
    } catch (err) {
      addToast({ tone: 'danger', message: err instanceof Error ? err.message : t('perf.unexpected', locale) });
    } finally {
      uploading = false;
    }
  }

  const refreshPerf = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['performance'] }),
      queryClient.invalidateQueries({ queryKey: ['ahora-roadsheet'] }),
    ]);

  const addMaterial = createMutation({
    mutationFn: () =>
      mutateJSON<{ material?: { id: string } }>('POST', `/api/performances/${encodeURIComponent(performanceId)}/materials`, {
        kind: mKind,
        direction: mDirection,
        url: mUrl.trim(),
        notes: mNotes.trim() || null,
      }),
    onSuccess: (res) => {
      void refreshPerf();
      const id = res?.material?.id;
      adding = false;
      resetAdd();
      matSaved.mark(
        id
          ? () =>
              void mutateJSON('DELETE', `/api/performances/${encodeURIComponent(performanceId)}/materials/${encodeURIComponent(id)}`).then(
                () => void refreshPerf(),
              )
          : undefined,
      );
    },
    onError: (err) => addToast({ tone: 'danger', message: err instanceof Error ? err.message : t('perf.unexpected', locale) }),
  });

  const removeMaterial = createMutation({
    mutationFn: (assetId: string) =>
      mutateJSON('DELETE', `/api/performances/${encodeURIComponent(performanceId)}/materials/${encodeURIComponent(assetId)}`),
    onSuccess: () => void refreshPerf(),
    onError: (err) => addToast({ tone: 'danger', message: err instanceof Error ? err.message : t('perf.unexpected', locale) }),
  });

  function submitMaterial(e: Event) {
    e.preventDefault();
    if (!mUrl.trim()) return;
    if (onAddMaterial) {
      onAddMaterial({ kind: mKind, direction: mDirection, url: mUrl.trim(), notes: mNotes.trim() || null });
      adding = false;
      resetAdd();
      matSaved.mark();
      return;
    }
    $addMaterial.mutate();
  }

  function handleRemove(assetId: string) {
    if (onRemoveMaterial) {
      onRemoveMaterial(assetId);
      return;
    }
    $removeMaterial.mutate(assetId);
  }

  function hrefOf(url: string): string | null {
    if (url.startsWith('/api/files/')) return url;
    return safeHref(url) ?? null;
  }

  function sourceTag(m: FichaMaterial): string {
    if (m.scope === 'performance') {
      return m.direction === 'inbound' ? t('ficha.material_received', locale) : t('ficha.material_sent', locale);
    }
    return t('ficha.material_from_show', locale);
  }

  // ── Rider (tarea 199): what this venue has of the master ──────────────
  interface PerformanceRider {
    latest: RiderVersion | null;
    diff: RiderDiff;
    can_edit: boolean;
  }
  const riderQuery = createQuery(
    ownedStore(() => ({
      queryKey: ['performance-rider', performanceId] as const,
      // A workbench fixture (local handlers) has no API to ask.
      enabled: Boolean(performanceId) && !onAddMaterial,
      retry: false,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<PerformanceRider>(`/api/performances/${encodeURIComponent(performanceId)}/rider`, signal),
    })),
  );
  let rider = $derived($riderQuery.data ?? null);
  let riderEdit = $derived(canEdit && (rider?.can_edit ?? false));
  const riderToday = localDayISO();
  const riderDay = (iso: string) => localeDayMonthNear(localDayISO(new Date(iso)), riderToday, LOCALE_TAG[locale]);
  const riderV = (n: number | null) => (n == null ? '' : t('rider.version', locale, { n }));

  let adaptOpen = $state(false);
  let adaptNote = $state('');
  let adaptEl = $state<HTMLInputElement | null>(null);

  // Another performance in the same ficha: its venue starts with no half-typed adaptation.
  $effect(() => {
    void performanceId;
    adaptOpen = false;
    adaptNote = '';
  });

  const riderEvent = createMutation({
    mutationFn: (body: { kind: 'sent' } | { kind: 'adaptation'; note: string }) =>
      mutateJSON('POST', `/api/performances/${encodeURIComponent(performanceId)}/rider`, body),
    onSuccess: (_res, body) => {
      if (body.kind === 'adaptation') {
        adaptNote = '';
        adaptOpen = false;
      }
      matSaved.mark();
      void queryClient.invalidateQueries({ queryKey: ['performance-rider', performanceId] });
    },
    onError: (err) => addToast({ tone: 'danger', message: err instanceof Error ? err.message : t('perf.unexpected', locale) }),
  });

  function submitAdaptation(e: Event) {
    e.preventDefault();
    const note = adaptNote.trim();
    // Enter submits too: one adaptation at a time, never the same note twice.
    if (!note || $riderEvent.isPending) return;
    $riderEvent.mutate({ kind: 'adaptation', note });
  }

  function hostTag(url: string): string {
    if (url.startsWith('/api/files/')) {
      const ext = url.split('.').pop()?.toUpperCase();
      return ext || 'PDF';
    }
    return materialHost(url);
  }
</script>

<section class="ficha-section papers" aria-label={t(section === 'roadsheet' ? 'roadsheet.title' : 'ficha.papers', locale)} data-testid="ficha-papers">
  {#if !hideHeading}
    <div class="ficha-section__head papers__head">
      <h2 class="block-title block-title--s papers__heading">{t(section === 'roadsheet' ? 'roadsheet.title' : 'ficha.papers', locale)}</h2>
      <span class="ficha-section__acts">
        <SavedLine saved={matSaved} {locale} testid="ficha-mat-saved" />
        {#if section !== 'roadsheet' && canEdit && materials.length > 0 && !adding}
          <button
            type="button"
            class="fact-act hit"
            aria-label={t('ficha.add_material', locale).replace(/^\+\s*/, '')}
            data-testid="ficha-add-material"
            onclick={openAdd}>+ {t('books.col_doc', locale)}</button
          >
        {/if}
      </span>
    </div>
  {:else if section !== 'roadsheet' && canEdit && materials.length > 0 && !adding}
    <div class="ficha-section__head papers__head">
      <SavedLine saved={matSaved} {locale} testid="ficha-mat-saved" />
      <span class="ficha-section__acts">
        <button
          type="button"
          class="fact-act hit"
          aria-label={t('ficha.add_material', locale).replace(/^\+\s*/, '')}
          data-testid="ficha-add-material"
          onclick={openAdd}>+ {t('books.col_doc', locale)}</button
        >
      </span>
    </div>
  {/if}

  <!-- 1 · Documentos: una línea por papel, abrir a 1 toque -->
  {#if section !== 'roadsheet'}
  <div class="papers__group" data-testid="ficha-tech-sheets">
    {#if materials.length > 0}
      <ul class="papers__list" role="list" aria-label={t('books.documents', locale)}>
        {#each materials as m (m.id)}
          {@const href = hrefOf(m.url)}
          <li class="ficha-kv papers__file" data-testid="ficha-material-row">
            {#if href}
              <a class="ficha-kv__key papers__kind" {href} target="_blank" rel="noopener"
                >{kindLabel(m.kind, locale)} <span class="papers__open" aria-hidden="true">↗</span></a
              >
              <span class="ficha-kv__val ficha-kv__val--quiet papers__file-meta"
                >{sourceTag(m)} · {hostTag(m.url)}{#if m.notes}{' · '}{m.notes}{/if}</span
              >
            {:else}
              <span class="ficha-kv__key papers__kind">{kindLabel(m.kind, locale)}</span>
              <span class="ficha-kv__val ficha-kv__val--quiet papers__file-meta"
                >{directionLabel(m.direction, locale)}{#if m.notes}{' · '}{m.notes}{/if}</span
              >
            {/if}
            <span class="ficha-kv__act"
              >{#if canEdit && m.scope === 'performance'}<button
                  type="button"
                  class="papers__rm hit"
                  disabled={$removeMaterial.isPending}
                  onclick={() => handleRemove(m.id)}
                  aria-label={t('ficha.material_remove', locale)}
                >×</button
                >{/if}</span
            >
          </li>
        {/each}
      </ul>
    {:else if !adding}
      <p class="ficha-kv">
        <span class="ficha-kv__key">{t('books.documents', locale)}</span>
        {#if canEdit}
          <span class="ficha-kv__val"></span>
          <span class="ficha-kv__act">
            <button
              type="button"
              class="fact-act hit"
              aria-label={t('ficha.add_material', locale).replace(/^\+\s*/, '')}
              data-testid="ficha-add-material"
              onclick={openAdd}>+ {t('prep.add', locale)}</button
            >
          </span>
        {:else}
          <span class="ficha-kv__val ficha-kv__val--quiet papers__empty">{t('ficha.tech_sheets_none', locale)}</span>
        {/if}
      </p>
    {/if}

    {#if canEdit && adding}
      <form class="papers__form" data-testid="ficha-material-form" bind:this={formEl} onsubmit={submitMaterial}>
        <div class="papers__form-row">
          <select class="papers__in" aria-label={t('perf.assets', locale)} bind:value={mKind}>
            {#each ASSET_KINDS as k (k)}<option value={k}>{kindLabel(k, locale)}</option>{/each}
          </select>
          <select class="papers__in" aria-label={t('ficha.material_sent', locale)} bind:value={mDirection}>
            <option value="outbound">{t('ficha.material_sent', locale)}</option>
            <option value="inbound">{t('ficha.material_received', locale)}</option>
          </select>
        </div>
        <label class="papers__upload">
          <input type="file" accept={PRIVATE_FILE_ACCEPT} onchange={pickAssetFile} disabled={uploading} />
          <span>{uploading ? t('expense.photo_uploading', locale) : uploadedName || t('ficha.material_upload', locale)}</span>
        </label>
        <input
          type="text"
          class="papers__in"
          aria-label={t('ficha.material_or_link', locale)}
          placeholder={t('ficha.material_or_link', locale)}
          bind:value={mUrl}
          required
        />
        <input
          type="text"
          class="papers__in"
          aria-label={t('stay.notes', locale)}
          placeholder={t('stay.notes', locale)}
          bind:value={mNotes}
          maxlength="500"
        />
        <div class="papers__form-acts">
          <Button type="submit" size="xs" disabled={!mUrl.trim() || uploading} loading={$addMaterial.isPending}>{t('ui.save', locale)}</Button>
          <button type="button" class="papers__cancel" onclick={() => { adding = false; resetAdd(); }}>{t('create.cancel', locale)}</button>
        </div>
      </form>
    {/if}
  </div>

  <!-- 1b · Rider: la versión que tiene esta sala, el aviso si hay una nueva y las adaptaciones -->
  {#if rider}
    {@const d = rider.diff}
    <div class="papers__group" data-testid="ficha-rider">
      <p class="ficha-kv">
        <span class="ficha-kv__key">{t('rider.title', locale)}</span>
        <span class="ficha-kv__val" class:ficha-kv__val--quiet={d.status === 'none'} data-testid="ficha-rider-status">
          {#if d.status === 'none'}
            {t('rider.none_short', locale)}
          {:else if d.status === 'unsent'}
            {t('rider.unsent', locale)} · {t('rider.latest_is', locale, { v: riderV(d.latestVersion) })}
          {:else if d.sentAt}
            {t('rider.sent_on', locale, { v: riderV(d.sentVersion), date: riderDay(d.sentAt) })}
          {/if}
        </span>
        <span class="ficha-kv__act"
          >{#if riderEdit && d.status === 'unsent'}<button
              type="button"
              class="fact-act hit"
              data-testid="ficha-rider-mark-sent"
              disabled={$riderEvent.isPending}
              onclick={() => $riderEvent.mutate({ kind: 'sent' })}
            >{t('rider.mark_sent', locale, { v: riderV(d.latestVersion) })}</button
            >{/if}</span
        >
      </p>

      {#if d.status === 'outdated'}
        <div class="papers__suggest" role="status" data-testid="ficha-rider-outdated">
          <span class="papers__suggest-text">
            {t('rider.outdated', locale, { latest: riderV(d.latestVersion), sent: riderV(d.sentVersion) })}
          </span>
          {#if riderEdit}
            <Button
              variant="secondary"
              size="xs"
              loading={$riderEvent.isPending}
              onclick={() => $riderEvent.mutate({ kind: 'sent' })}
            >{t('rider.mark_sent', locale, { v: riderV(d.latestVersion) })}</Button>
          {/if}
        </div>
      {/if}

      {#if d.adaptations.length > 0 || (riderEdit && d.status !== 'none')}
        <div class="papers__tuck">
          {#if d.adaptations.length > 0}
            <details class="papers__adapts" open={d.adaptations.length <= 2}>
              <summary class="papers__adapts-sum hit">{t('rider.adaptations', locale)} · {d.adaptations.length}</summary>
              <ul class="papers__adapt-list" role="list">
                {#each d.adaptations as a (a.id)}
                  <li class="papers__adapt">
                    <span class="papers__adapt-note">{a.note}</span>
                    <span class="papers__meta">
                      {#if a.version_number != null}{riderV(a.version_number)} · {/if}{riderDay(a.created_at)}
                    </span>
                  </li>
                {/each}
              </ul>
            </details>
          {/if}

          {#if riderEdit && d.status !== 'none'}
            {#if adaptOpen}
              <form class="papers__adapt-form" onsubmit={submitAdaptation}>
                <input
                  type="text"
                  class="papers__in"
                  bind:this={adaptEl}
                  bind:value={adaptNote}
                  maxlength="1000"
                  aria-label={t('rider.adaptations', locale)}
                  placeholder={t('rider.adaptation_ph', locale)}
                  data-testid="ficha-rider-adaptation"
                />
                <Button type="submit" size="xs" disabled={!adaptNote.trim()} loading={$riderEvent.isPending}>{t('ui.save', locale)}</Button>
                <button type="button" class="papers__cancel" onclick={() => { adaptOpen = false; adaptNote = ''; }}>{t('create.cancel', locale)}</button>
              </form>
            {:else}
              <button
                type="button"
                class="fact-act hit papers__tuck-act"
                data-testid="ficha-rider-add-adaptation"
                onclick={async () => {
                  adaptOpen = true;
                  await tick();
                  adaptEl?.focus();
                }}
              >+ {t('rider.add_adaptation', locale)}</button>
            {/if}
          {/if}
        </div>
      {/if}
    </div>
  {/if}
  {/if}

  <!-- 2 · Hoja de ruta -->
  {#if section !== 'papers' && onShare}
    <p class="ficha-kv">
      <span class="ficha-kv__key">{t(section === 'roadsheet' ? 'ficha.roadsheet_status' : 'roadsheet.title', locale)}</span>
      <span class="ficha-kv__val ficha-kv__val--quiet" class:papers__missing={roadsheetUnshared}>
        {#if roadsheetUnshared}
          <span class="papers__ring" aria-hidden="true"></span>{t(section === 'roadsheet' ? 'ficha.roadsheet_unshared_short' : 'record.missing_roadsheet', locale)}
        {:else}
          {t('roadsheet.hint_venue', locale)}
        {/if}
      </span>
      <span class="ficha-kv__act">
        <button type="button" class="fact-act hit" data-testid="pass-share" onclick={onShare}>
          {t(canEdit ? 'pass.share' : 'pass.see_sheet', locale)} ›
        </button>
      </span>
    </p>
  {/if}

  <!-- 3 · Nota para la hoja: el texto cálido si lo hay; si no, una línea que lo abre en 1 toque -->
  {#if section !== 'papers'}
  {#if sharedNote || noteEditing}
    <div class="papers__note">
      <div class="papers__subhead">
        <span class="ficha-kv__key">{t('ficha.shared_note', locale)}</span>
        <SavedLine saved={noteSaved} {locale} testid="ficha-shared-note-saved" />
      </div>
      {#if canEdit && onSaveSharedNote}
        <textarea
          class="papers__textarea"
          rows="2"
          aria-label={t('ficha.shared_note', locale)}
          placeholder={t('ficha.shared_note_ph', locale)}
          bind:this={noteEl}
          bind:value={noteDraft}
          onfocus={() => (noteEditing = true)}
          onblur={commitSharedNote}
          data-testid="ficha-shared-note"
        ></textarea>
      {:else if sharedNote}
        <p class="papers__text">{sharedNote}</p>
      {/if}
    </div>
  {:else if canEdit && onSaveSharedNote}
    <p class="ficha-kv">
      <span class="ficha-kv__key">{t('ficha.shared_note', locale)}</span>
      <span class="ficha-kv__val"></span>
      <span class="ficha-kv__act">
        <button
          type="button"
          class="fact-act hit"
          data-testid="ficha-add-shared-note"
          onclick={async () => {
            noteEditing = true;
            await tick();
            noteEl?.focus();
          }}
        >+ {t('mailout.tab_write', locale)}</button>
      </span>
    </p>
  {/if}
  {/if}

  <!-- 4 · Técnica, acogida y logística -->
  {#if section !== 'roadsheet' && technical}
    <div class="papers__group papers__group--extra">
      {@render technical()}
    </div>
  {/if}

  <!-- 5 · Notas privadas (envueltas con FichaNote por el padre) -->
  {#if section !== 'roadsheet' && privateNotes}
    <div class="papers__group--extra">{@render privateNotes()}</div>
  {/if}
</section>

<style>
  @layer components {
    .papers {
      gap: 0;
    }
    .papers__head {
      flex-wrap: wrap;
      padding-block-end: var(--space-xs);
    }
    .papers__heading {
      margin: 0;
    }
    .papers__group {
      display: grid;
      gap: 0;
      min-inline-size: 0;
    }
    .papers__group--extra {
      margin-block-start: var(--space-m);
    }
    .papers__subhead {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: var(--space-s);
      font-size: var(--text-s);
    }
    .papers__list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
    }

    /* One line per document: the kind in ink opens it, where it came from at the end. */
    .papers__file .papers__kind {
      color: var(--heading-color);
      text-decoration: none;
    }
    @media (hover: hover) {
      .papers__file a.papers__kind:hover {
        color: var(--text-color);
      }
      .papers__file a.papers__kind:hover .papers__open {
        color: var(--heading-color);
      }
    }
    .papers__open {
      color: var(--text-faint);
      font-size: var(--text-xs);
    }
    .papers__file-meta {
      font-size: var(--text-xs);
    }
    .papers__meta {
      font-size: var(--text-xs);
      color: var(--text-muted);
      overflow-wrap: anywhere;
    }
    .papers__rm {
      appearance: none;
      padding: 0 var(--space-2xs);
      border: 0;
      background: none;
      color: var(--text-faint);
      font: inherit;
      font-size: var(--text-m);
      line-height: 1;
      cursor: pointer;
    }
    .papers__rm:hover {
      color: var(--text-color);
    }
    .papers__empty {
      font-size: var(--text-s);
    }
    .papers__missing {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: var(--space-xs);
    }
    .papers__ring {
      display: inline-block;
      flex: none;
      inline-size: var(--dot-s);
      block-size: var(--dot-s);
      border-radius: var(--radius-circle);
      background: var(--signal-urgent);
    }

    /* Rider (tarea 199): the blue proposal when the master moved on */
    .papers__suggest {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-xs) var(--space-s);
      margin-block-end: var(--space-xs);
      padding: var(--space-xs) var(--space-s);
      border: var(--line-hairline) solid var(--suggest-edge);
      border-radius: var(--radius-m);
      background: var(--suggest-wash);
      color: var(--suggest-ink);
    }
    .papers__suggest-text {
      font-size: var(--text-s);
      font-weight: 500;
      color: var(--suggest-ink);
    }
    /* The venue's adaptations, tucked under the rider's line. */
    .papers__tuck {
      display: grid;
      justify-items: start;
      gap: var(--space-2xs);
      padding-block-end: var(--space-xs);
    }
    .papers__adapts {
      justify-self: stretch;
    }
    .papers__adapts-sum {
      font-size: var(--text-xs);
      color: var(--text-muted);
      cursor: pointer;
    }
    .papers__adapt-list {
      list-style: none;
      margin: var(--space-2xs) 0 0;
      padding: 0;
      display: grid;
    }
    .papers__adapt {
      display: grid;
      gap: var(--space-2xs);
      padding-block: var(--space-xs);
      border-block-end: var(--divider-light);
    }
    .papers__adapt:last-child {
      border-block-end: 0;
    }
    .papers__adapt-note {
      font-size: var(--text-s);
      line-height: 1.45;
      color: var(--heading-color);
      white-space: pre-wrap;
    }
    .papers__tuck-act {
      font-size: var(--text-xs);
    }
    .papers__adapt-form {
      justify-self: stretch;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-xs);
    }
    .papers__adapt-form .papers__in {
      flex: 1 1 14rem;
      inline-size: auto;
    }

    /* Shared note: its line, then the warm text itself, editable in place */
    .papers__note {
      display: grid;
      gap: var(--space-xs);
      padding-block: var(--space-xs);
      border-block-start: var(--divider-light);
    }
    .papers__textarea,
    .papers__text {
      box-sizing: border-box;
      inline-size: 100%;
      margin: 0;
      padding: var(--space-xs) var(--space-s);
      border: 0;
      border-inline-start: calc(var(--line-hairline) * 2) solid var(--border-color-dark);
      background: var(--bg-light);
      color: var(--heading-color);
      font: inherit;
      font-size: var(--text-s);
      line-height: 1.45;
    }
    .papers__textarea {
      field-sizing: content;
      resize: none;
    }
    .papers__textarea:focus {
      outline: none;
      border-inline-start-color: var(--text-muted);
    }
    .papers__text {
      white-space: pre-wrap;
    }

    /* Add document form: under its line, no box of its own */
    .papers__form {
      display: grid;
      gap: var(--space-xs);
      margin-block-start: var(--space-xs);
      padding-block: var(--space-s) var(--space-xs);
      border-block-start: var(--divider-light);
    }
    .papers__form-row {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--space-xs);
    }
    .papers__in {
      box-sizing: border-box;
      inline-size: 100%;
      min-block-size: var(--control-size-s);
      padding: var(--space-2xs) var(--space-xs);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--btn-border-radius);
      background: var(--bg-ultra-light);
      color: var(--text-color);
      font: inherit;
      font-size: var(--text-s);
    }
    .papers__upload {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      min-block-size: var(--touch-target);
      padding: var(--space-xs) var(--space-s);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--btn-border-radius);
      background: var(--bg-ultra-light);
      color: var(--text-color);
      font-size: var(--text-s);
      cursor: pointer;
    }
    .papers__upload input {
      position: absolute;
      inset: 0;
      opacity: 0;
      cursor: pointer;
    }
    .papers__form-acts {
      display: flex;
      align-items: center;
      gap: var(--space-s);
    }
    .papers__cancel {
      appearance: none;
      padding: 0;
      border: 0;
      background: transparent;
      color: var(--text-muted);
      font: inherit;
      font-size: var(--text-xs);
      cursor: pointer;
    }
  }
</style>
