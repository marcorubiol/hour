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
   * FichaPapers — «Papeles» en la ficha abierta v4:
   *   1. Hoja técnica y documentos (enviados al teatro, recibidos del teatro o
   *      del espectáculo): tarjetas táctiles a 1 toque + alta inline (PDF/imagen o enlace).
   *   2. Hoja de ruta: bloque de acción completo (sin envolver texto en columnas estrechas).
   *   3. Nota para la hoja: bloque editorial cálido editable inline con Guardado · Deshacer.
   *   4. Técnica / acogida / logística (`technical`).
   *   5. Notas privadas (`privateNotes`) en borde discontinuo de equipo (regla 20).
   */
  import type { Snippet } from 'svelte';
  import { createMutation, useQueryClient } from '@tanstack/svelte-query';
  import { mutateJSON } from '$lib/api';
  import { ASSET_KINDS, directionLabel, kindLabel } from '$lib/material';
  import { materialHost } from '$lib/roadsheet';
  import { PRIVATE_FILE_ACCEPT, uploadPrivateFile } from '$lib/upload';
  import { safeHref } from '$lib/utils/safe-url';
  import { t, type Locale } from '$lib/i18n';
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
    locale,
  }: Props = $props();

  const queryClient = useQueryClient();
  const noteSaved = savedMark();
  const matSaved = savedMark();

  // ── Shared note inline edit (saves on blur) ────────────────────────────
  let noteDraft = $state('');
  let noteEditing = $state(false);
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
      mUrl = `https://hour.local/files/${encodeURIComponent(file.name)}`;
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

  function hostTag(url: string): string {
    if (url.startsWith('/api/files/')) {
      const ext = url.split('.').pop()?.toUpperCase();
      return ext || 'PDF';
    }
    return materialHost(url);
  }
</script>

<section class="ficha-section papers" aria-label={t('ficha.papers', locale)} data-testid="ficha-papers">
  <div class="ficha-section__head">
    <h2 class="block-title block-title--s papers__heading">{t('ficha.papers', locale)}</h2>
    <SavedLine saved={matSaved} {locale} testid="ficha-mat-saved" />
  </div>

  <!-- 1 · Hoja técnica y documentos (tarjetas táctiles a 1 toque) -->
  <div class="papers__group" data-testid="ficha-tech-sheets">
    <span class="ficha-row__label">{t('ficha.tech_sheets', locale)}</span>

    {#if materials.length > 0}
      <ul class="papers__list" role="list">
        {#each materials as m (m.id)}
          {@const href = hrefOf(m.url)}
          <li class="papers__tile" data-testid="ficha-material-row">
            {#if href}
              <a class="papers__link" {href} target="_blank" rel="noopener">
                <span class="papers__icon" aria-hidden="true">
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M9.5 2H4.25A1.25 1.25 0 0 0 3 3.25v9.5A1.25 1.25 0 0 0 4.25 14h7.5A1.25 1.25 0 0 0 13 12.75V5.5L9.5 2Z" />
                    <path d="M9.5 2v3.5H13" />
                    <path d="M5.5 8.5h5M5.5 11h3.2" />
                  </svg>
                </span>
                <span class="papers__main">
                  <span class="papers__top">
                    <span class="papers__kind">{kindLabel(m.kind, locale)}</span>
                    <span class="papers__pill">{sourceTag(m)}</span>
                  </span>
                  <span class="papers__meta">{hostTag(m.url)}{#if m.notes}{' · '}{m.notes}{/if}</span>
                </span>
                <span class="papers__open" aria-hidden="true">↗</span>
              </a>
            {:else}
              <div class="papers__link">
                <span class="papers__icon" aria-hidden="true">
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M9.5 2H4.25A1.25 1.25 0 0 0 3 3.25v9.5A1.25 1.25 0 0 0 4.25 14h7.5A1.25 1.25 0 0 0 13 12.75V5.5L9.5 2Z" />
                    <path d="M9.5 2v3.5H13" />
                  </svg>
                </span>
                <span class="papers__main">
                  <span class="papers__top">
                    <span class="papers__kind">{kindLabel(m.kind, locale)}</span>
                    <span class="papers__pill">{directionLabel(m.direction, locale)}</span>
                  </span>
                  {#if m.notes}<span class="papers__meta">{m.notes}</span>{/if}
                </span>
              </div>
            {/if}
            {#if canEdit && m.scope === 'performance'}
              <button
                type="button"
                class="papers__rm"
                disabled={$removeMaterial.isPending}
                onclick={() => handleRemove(m.id)}
                aria-label={t('ficha.material_remove', locale)}
              >×</button>
            {/if}
          </li>
        {/each}
      </ul>
    {:else if !adding}
      <p class="papers__empty">{t('ficha.tech_sheets_none', locale)}</p>
    {/if}

    {#if canEdit}
      {#if adding}
        <form class="papers__form" data-testid="ficha-material-form" onsubmit={submitMaterial}>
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
      {:else}
        <button type="button" class="ficha-add hit" data-testid="ficha-add-material" onclick={() => (adding = true)}>
          {t('ficha.add_material', locale)}
        </button>
      {/if}
    {/if}
  </div>

  <!-- 2 · Hoja de ruta (bloque de acción completo, sin columnas apretadas) -->
  {#if onShare}
    <div class="papers__roadsheet" class:papers__roadsheet--unshared={roadsheetUnshared}>
      <span class="papers__icon" aria-hidden="true">
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">
          <path d="M2.5 4.2 6 2.8l4 1.4 3.5-1.4v9L10 13.2l-4-1.4-3.5 1.4v-9Z" />
          <path d="M6 2.8v9M10 4.2v9" />
        </svg>
      </span>
      <span class="papers__main">
        <span class="papers__kind">{t('roadsheet.title', locale)}</span>
        <span class="papers__meta" class:papers__missing={roadsheetUnshared}>
          {#if roadsheetUnshared}
            <span class="papers__ring" aria-hidden="true"></span>{t('record.missing_roadsheet', locale)}
          {:else}
            {t('roadsheet.hint_venue', locale)}
          {/if}
        </span>
      </span>
      <button type="button" class="papers__act hit" data-testid="pass-share" onclick={onShare}>
        {t(canEdit ? 'pass.share' : 'pass.see_sheet', locale)} ›
      </button>
    </div>
  {/if}

  <!-- 3 · Nota para la hoja (bloque editorial cálido editable inline) -->
  {#if onSaveSharedNote || sharedNote}
    <div class="papers__callout">
      <div class="papers__subhead">
        <span class="ficha-row__label">{t('ficha.shared_note', locale)}</span>
        <SavedLine saved={noteSaved} {locale} testid="ficha-shared-note-saved" />
      </div>
      {#if canEdit && onSaveSharedNote}
        <textarea
          class="papers__textarea"
          rows="2"
          placeholder={t('ficha.shared_note_ph', locale)}
          bind:value={noteDraft}
          onfocus={() => (noteEditing = true)}
          onblur={commitSharedNote}
          data-testid="ficha-shared-note"
        ></textarea>
      {:else if sharedNote}
        <p class="papers__text">{sharedNote}</p>
      {/if}
    </div>
  {/if}

  <!-- 4 · Técnica, acogida y logística -->
  {#if technical}
    <div class="papers__group">
      {@render technical()}
    </div>
  {/if}

  <!-- 5 · Notas privadas (borde discontinuo de equipo, regla 20) -->
  {#if privateNotes}
    <div class="papers__private">
      <span class="ficha-row__label">{t('ficha.private_notes', locale)}</span>
      {@render privateNotes()}
    </div>
  {/if}
</section>

<style>
  @layer components {
    .papers {
      gap: var(--space-m);
    }
    .papers__heading {
      margin: 0;
    }
    .papers__group {
      display: grid;
      gap: var(--space-xs);
    }
    .papers__subhead {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-s);
    }
    .papers__list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: var(--space-xs);
    }
    .papers__tile {
      display: flex;
      align-items: center;
      gap: var(--space-xs);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-m);
      background: var(--bg);
      transition: border-color var(--transition), background var(--transition);
    }
    @media (hover: hover) {
      .papers__tile:hover {
        border-color: var(--border-color-dark);
        background: var(--bg-box);
      }
    }
    .papers__link {
      flex: 1;
      min-inline-size: 0;
      display: flex;
      align-items: center;
      gap: var(--space-s);
      min-block-size: var(--touch-target);
      padding: var(--space-s);
      color: var(--heading-color);
      text-decoration: none;
    }
    .papers__icon {
      display: inline-grid;
      place-items: center;
      inline-size: 2rem;
      block-size: 2rem;
      border-radius: var(--radius-s);
      background: var(--bg-ultra-light);
      border: var(--line-hairline) solid var(--border-color-light);
      color: var(--text-muted);
      flex: none;
    }
    .papers__main {
      flex: 1;
      display: grid;
      gap: var(--space-2xs);
      min-inline-size: 0;
    }
    .papers__top {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-xs);
    }
    .papers__kind {
      font-size: var(--text-s);
      font-weight: 500;
      color: var(--heading-color);
    }
    .papers__pill {
      display: inline-flex;
      align-items: center;
      padding: 0 var(--space-xs);
      block-size: 1.2rem;
      border-radius: var(--radius-pill);
      background: var(--bg-ultra-light);
      border: var(--line-hairline) solid var(--border-color-light);
      font-size: var(--text-2xs);
      color: var(--text-muted);
      white-space: nowrap;
    }
    .papers__meta {
      font-size: var(--text-xs);
      color: var(--text-muted);
      overflow-wrap: anywhere;
    }
    .papers__open {
      color: var(--text-muted);
      font-size: var(--text-s);
      flex: none;
    }
    .papers__rm {
      appearance: none;
      flex: none;
      inline-size: var(--control-size-s);
      block-size: var(--control-size-s);
      margin-inline-end: var(--space-xs);
      border: 0;
      border-radius: var(--radius-circle);
      background: transparent;
      color: var(--text-faint);
      font: inherit;
      cursor: pointer;
    }
    .papers__rm:hover {
      background: var(--bg-ultra-light);
      color: var(--text-color);
    }
    .papers__empty {
      margin: 0;
      font-size: var(--text-s);
      color: var(--text-muted);
    }

    /* Roadsheet full-width action tile */
    .papers__roadsheet {
      display: flex;
      align-items: center;
      gap: var(--space-s);
      padding: var(--space-s);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-m);
      background: var(--bg);
    }
    .papers__roadsheet--unshared {
      border-style: dashed;
      border-color: var(--border-color-dark);
    }
    .papers__act {
      appearance: none;
      flex: none;
      display: inline-flex;
      align-items: center;
      min-block-size: var(--control-size-s);
      padding: 0 var(--space-s);
      border: var(--line-hairline) solid var(--border-color-dark);
      border-radius: var(--radius-pill);
      background: var(--bg-ultra-light);
      color: var(--heading-color);
      font: inherit;
      font-size: var(--text-xs);
      font-weight: 500;
      white-space: nowrap;
      cursor: pointer;
    }
    @media (hover: hover) {
      .papers__act:hover {
        background: var(--bg-box-hover);
      }
    }
    .papers__missing {
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
      color: var(--text-muted);
    }
    .papers__ring {
      display: inline-block;
      inline-size: var(--ficha-dot);
      block-size: var(--ficha-dot);
      border-radius: var(--radius-circle);
      border: var(--line-hairline) dashed var(--text-muted);
    }

    /* Shared note warm editorial callout */
    .papers__callout {
      display: grid;
      gap: var(--space-xs);
      padding: var(--space-s) var(--space-m);
      background: var(--bg-light);
      border-inline-start: calc(var(--line-hairline) * 2) solid var(--border-color-dark);
      border-start-end-radius: var(--radius-m);
      border-end-end-radius: var(--radius-m);
    }
    .papers__textarea {
      box-sizing: border-box;
      inline-size: 100%;
      padding: 0;
      border: 0;
      background: transparent;
      color: var(--heading-color);
      font: inherit;
      font-size: var(--text-s);
      line-height: 1.45;
      field-sizing: content;
      resize: none;
    }
    .papers__textarea:focus {
      outline: none;
    }
    .papers__text {
      margin: 0;
      font-size: var(--text-s);
      line-height: 1.45;
      color: var(--heading-color);
      white-space: pre-wrap;
    }

    /* Add document form */
    .papers__form {
      display: grid;
      gap: var(--space-xs);
      padding: var(--space-s);
      border: var(--line-hairline) solid var(--border-color-dark);
      border-radius: var(--radius-m);
      background: var(--bg);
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
      border: var(--line-hairline) dashed var(--border-color-dark);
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

    /* Private notes: quiet dashed team-only enclosure (Rule 20) */
    .papers__private {
      display: grid;
      gap: var(--space-xs);
      padding: var(--space-s);
      border: var(--line-hairline) dashed var(--signal-team-edge);
      border-radius: var(--radius-m);
    }
  }
</style>
