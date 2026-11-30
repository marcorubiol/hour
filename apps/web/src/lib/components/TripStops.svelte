<script lang="ts">
  /**
   * THE STOPS OF A LEG, OR OF A DAY (ADR-293), under its line:
   *
   *   Parada: Casa Pepe · 14h · la puso Anouk       [Mapa] [Quitar]
   *   Pedir mesa fuera
   *
   * The same in Hoy, the trip's peek and the performance's page. The name of
   * a Google place is asked when shown (one ask for all the stops here,
   * `placeDisplayQuery`, for the session only); without an answer, the name
   * this session saw in «Comer», else «Sitio guardado». An OpenStreetMap
   * place or the person's own words come with the stop (with OSM's credit).
   *
   * «Quitar» for who put it or whoever edits the trip (`edits`): one touch
   * more to confirm, in place («¿Quitar Casa Pepe? Quitar · Cancelar», Marco
   * 30-11), then it goes after a moment, with «Deshacer» where it was (inside
   * the trip's peek the app's toasts sit under its veil), as the tickets do.
   *
   * Inline, it takes the host's ink: `--stop-ink` and `--stop-faint` (a dark
   * piece passes its own).
   */
  import { fromOsm } from '$lib/company-place';
  import { createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import MapLink from './MapLink.svelte';
  import { mutateJSON } from '$lib/api';
  import { dualTime, hourMark } from '$lib/datetime';
  import { t, type Locale } from '$lib/i18n';
  import { seenNames } from '$lib/place-names.svelte';
  import { session } from '$lib/session.svelte';
  import { mayChangeStop, needsLookup, placeKey, stopHref, stopName, stopWho, type TravelStop } from '$lib/travel-stop';
  import { placeDisplayQuery, refreshStops } from '$lib/travel-stop-feed';
  import { undoLater } from '$lib/undo-later';

  interface Props {
    stops?: readonly TravelStop[] | null;
    /** The space whose quota asks a Google name. */
    workspaceId: string | null;
    /** Person id → full name: «la puso Anouk». */
    names: ReadonlyMap<string, string>;
    /** The viewer's person. */
    me: string | null;
    /** Edits the trip: may take any stop off. */
    edits?: boolean;
    /** The clock of a stop's hour (the trip's or the venue's). */
    tz: string | null;
    viewerTz: string;
    /** The city a stop's map search falls back to. */
    city?: string | null;
    locale: Locale;
  }

  let { stops = [], workspaceId, names, me, edits = false, tz, viewerTz, city = null, locale }: Props = $props();

  const queryClient = useQueryClient();
  const displayQuery = createQuery(ownedStore(() => placeDisplayQuery(workspaceId, stops ?? [], locale)));
  let display = $derived($displayQuery.data?.items ?? {});
  const shownOf = (s: TravelStop) => (needsLookup(s) ? (display[placeKey(s.place_provider!, s.place_ref!)] ?? null) : null);
  const nameOf = (s: TravelStop) => stopName(s, shownOf(s), seenNames.map) ?? t('stops.saved_place', locale);
  const hour = (iso: string) => hourMark(dualTime(iso, tz || viewerTz, viewerTz).primary).replace(/^0(\d)/, '$1');
  let osm = $derived((stops ?? []).some(fromOsm));

  // ── Taking one off, with «Deshacer» (one timer per stop, cleared: Neon B1) ──
  const UNDO_MS = 6000;
  const leaving = new SvelteSet<string>();
  let failed = $state(false);
  const later = undoLater(UNDO_MS, async (id) => {
    try {
      await mutateJSON('DELETE', `/api/travel-stops/${id}`);
      refreshStops(queryClient);
    } catch {
      leaving.delete(id);
      failed = true;
    }
  });

  /** The stop whose «Quitar» waits for its confirmation. */
  let asking = $state<string | null>(null);
  function remove(s: TravelStop) {
    asking = null;
    failed = false;
    leaving.add(s.id);
    later.schedule(s.id);
  }
  function keep(s: TravelStop) {
    later.undo(s.id);
    leaving.delete(s.id);
  }

  // ── Its note, changed in place (Neon M6) ──────────────────────────────
  let editing = $state<string | null>(null);
  let draft = $state('');
  let saving = $state(false);
  function editNote(s: TravelStop) {
    editing = s.id;
    draft = s.note ?? '';
  }
  async function saveNote(e: SubmitEvent, s: TravelStop) {
    e.preventDefault();
    if (saving) return;
    saving = true;
    failed = false;
    try {
      await mutateJSON('PATCH', `/api/travel-stops/${s.id}`, { note: draft.trim() || null });
      editing = null;
      refreshStops(queryClient);
    } catch {
      failed = true;
    } finally {
      saving = false;
    }
  }
</script>

{#if (stops?.length ?? 0) > 0}
  <ul class="stops" role="list" data-testid="trip-stops">
    {#each stops ?? [] as s (s.id)}
      {@const name = nameOf(s)}
      {#if leaving.has(s.id)}
        <li class="stop stop--gone" role="status" data-testid="stop-gone">
          <span>{t('stops.removed', locale, { name })}</span>
          <button
            type="button"
            class="stop__act hit"
            data-testid="stop-undo"
            onclick={() => keep(s)}>{t('stops.undo', locale)}</button
          >
        </li>
      {:else if asking === s.id}
        <li class="stop stop--ask" role="group" aria-label={t('stops.remove_q', locale, { name })} data-testid="stop-confirm">
          <span>{t('stops.remove_q', locale, { name })}</span>
          <span class="stop__acts">
            <button type="button" class="stop__act stop__act--strong hit" data-testid="stop-remove-yes" onclick={() => remove(s)}>{t('stops.remove', locale)}</button>
            <button type="button" class="stop__act hit" data-testid="stop-remove-no" onclick={() => (asking = null)}>{t('stops.remove_no', locale)}</button>
          </span>
        </li>
      {:else}
        {@const who = stopWho(s, names, me)}
        {@const mine = mayChangeStop(s, { me, uid: session.user?.sub ?? null, edits })}
        <li class="stop" data-testid="trip-stop">
          <span class="stop__line"
            ><span class="stop__k">{t('eat.stop_label', locale)}:</span> <span class="stop__name">{name}</span
            >{#if s.at}<span class="stop__meta">{' · '}{hour(s.at)}</span>{/if}{#if who}<span class="stop__meta" data-testid="stop-who"
                >{' · '}{t('stops.by', locale, { name: who })}</span
              >{/if}</span
          >
          <span class="stop__acts">
            <MapLink
              class="stop__act hit"
              parts={[s.name, s.address ?? city]}
              build={(app) => stopHref(s, shownOf(s), app, city)}
              changeIn="settings"
              ariaLabel={t('stops.map_aria', locale, { name })}
              testid="stop-map">{t('eat.map', locale)}</MapLink
            >
            {#if mine && editing !== s.id && !s.note}<button
                type="button"
                class="stop__act hit"
                aria-label={t('stops.note_edit_aria', locale, { name })}
                data-testid="stop-note-add"
                onclick={() => editNote(s)}>{t('stops.note_add', locale)}</button
              >{/if}
            {#if mine}<button
                type="button"
                class="stop__act hit"
                aria-label={t('stops.remove_aria', locale, { name })}
                data-testid="stop-remove"
                onclick={() => (asking = s.id)}>{t('stops.remove', locale)}</button
              >{/if}
          </span>
          {#if editing === s.id}
            <form class="stop__edit" onsubmit={(e) => void saveNote(e, s)} data-testid="stop-note-form">
              <!-- svelte-ignore a11y_autofocus -->
              <input bind:value={draft} maxlength="500" aria-label={t('stops.note_edit_aria', locale, { name })} autofocus enterkeyhint="done" />
              <button type="submit" class="stop__act hit" disabled={saving}>{t('stops.note_save', locale)}</button>
              <button type="button" class="stop__act hit" onclick={() => (editing = null)}>{t('stops.note_cancel', locale)}</button>
            </form>
          {:else if s.note && mine}
            <!-- The note is the way to change it: one touch on what you read. -->
            <button type="button" class="stop__note stop__note--edit" aria-label={t('stops.note_edit_aria', locale, { name })} data-testid="stop-note" onclick={() => editNote(s)}
              >{s.note}</button
            >
          {:else if s.note}<span class="stop__note" data-testid="stop-note">{s.note}</span>{/if}
        </li>
      {/if}
    {/each}
  </ul>
  {#if osm}<span class="stops__attr">{t('stops.osm_credit', locale)}</span>{/if}
  {#if failed}<span class="stops__fail" role="status">{t('stops.remove_failed', locale)}</span>{/if}
{/if}

<style>
  @layer components {
    .stops {
      display: grid;
      gap: var(--space-2xs);
      margin: 0;
      padding: 0;
      list-style: none;
      font-size: var(--text-s);
      color: var(--stop-ink, var(--text-color));
    }
    /* The words, the note under them, «Mapa» and «Quitar» beside both; on a
       phone, under the note in their own row (Neon B5): never between the
       name and its note. Each stop is a block, apart from the next. */
    .stop {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      grid-template-areas: 'line acts' 'note acts' 'edit edit';
      align-items: start;
      column-gap: var(--space-m);
    }
    .stop + .stop {
      margin-block-start: var(--space-xs);
    }
    .stop__line {
      grid-area: line;
      align-self: center;
      min-inline-size: 0;
      overflow-wrap: anywhere;
    }
    .stop__k,
    .stop__meta {
      color: var(--stop-faint, var(--text-muted));
    }
    .stop__name {
      font-weight: 500;
    }
    .stop__note {
      grid-area: note;
      justify-self: start;
      color: var(--stop-faint, var(--text-muted));
      overflow-wrap: anywhere;
    }
    .stop__note--edit {
      padding: 0;
      border: 0;
      background: none;
      font: inherit;
      text-align: start;
      text-decoration: underline dotted;
      text-decoration-color: var(--stop-faint, var(--border-color-dark));
      cursor: text;
    }
    .stop__acts {
      grid-area: acts;
      display: inline-flex;
      align-items: center;
      gap: var(--space-m);
    }
    .stop__edit {
      grid-area: edit;
      display: flex;
      align-items: center;
      gap: var(--space-s);
    }
    .stop__edit input {
      flex: 1;
      min-inline-size: 0;
      min-block-size: var(--field-size);
      padding-inline: var(--space-s);
      border: var(--line-hairline) solid var(--border-color-dark);
      border-radius: var(--radius-m);
      background: var(--bg);
      color: var(--text-color);
      font: inherit;
    }
    /* `:global`: «Mapa» is a MapLink, whose <a> this file does not own. */
    .stops :global(.stop__act) {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      /* The box is its word; the 44 px reach is `.hit`'s, invisible (ADR-287).
         `--space-m` between them: two reaches never overlap (Neon B5). */
      min-block-size: var(--touch-target);
      padding: 0;
      border: 0;
      background: none;
      color: inherit;
      font: inherit;
      text-decoration: underline;
      text-decoration-color: var(--stop-faint, var(--border-color-dark));
      text-underline-offset: var(--link-underline-offset);
      cursor: pointer;
    }
    @media (max-width: 47.999rem) {
      .stop {
        grid-template-columns: minmax(0, 1fr);
        grid-template-areas: 'line' 'note' 'acts' 'edit';
      }
      .stop__acts {
        justify-self: start;
      }
    }
    .stop--gone {
      color: var(--stop-faint, var(--text-muted));
    }
    /* «¿Quitar Casa Pepe?»: the question in the row's place, its yes a step heavier. */
    .stop--ask {
      font-weight: 500;
    }
    .stops :global(.stop__act--strong) {
      font-weight: 600;
    }
    .stops__attr,
    .stops__fail {
      display: block;
      font-size: var(--text-2xs);
      color: var(--stop-faint, var(--text-faint));
    }
  }
</style>
