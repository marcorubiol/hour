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
   * «Quitar» for who put it or whoever edits the trip (`edits`); it goes
   * after a moment, with «Deshacer» where it was (inside the trip's peek the
   * app's toasts sit under its veil), as the tickets do.
   *
   * Inline, it takes the host's ink: `--stop-ink` and `--stop-faint` (a dark
   * piece passes its own).
   */
  import { fromOsm } from '$lib/company-place';
  import { createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { toStore } from 'svelte/store';
  import { SvelteSet } from 'svelte/reactivity';
  import MapLink from './MapLink.svelte';
  import { mutateJSON } from '$lib/api';
  import { dualTime, hourMark } from '$lib/datetime';
  import { t, type Locale } from '$lib/i18n';
  import { seenNames } from '$lib/place-names.svelte';
  import { session } from '$lib/session.svelte';
  import { mayChangeStop, needsLookup, placeKey, stopHref, stopName, stopWho, type TravelStop } from '$lib/travel-stop';
  import { placeDisplayQuery, refreshStops } from '$lib/travel-stop-feed';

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
  const displayQuery = createQuery(toStore(() => placeDisplayQuery(workspaceId, stops ?? [], locale)));
  let display = $derived($displayQuery.data?.items ?? {});
  const shownOf = (s: TravelStop) => (needsLookup(s) ? (display[placeKey(s.place_provider!, s.place_ref!)] ?? null) : null);
  const nameOf = (s: TravelStop) => stopName(s, shownOf(s), seenNames.map) ?? t('stops.saved_place', locale);
  const hour = (iso: string) => hourMark(dualTime(iso, tz || viewerTz, viewerTz).primary).replace(/^0(\d)/, '$1');
  let osm = $derived((stops ?? []).some(fromOsm));

  // ── Taking one off, with «Deshacer» ───────────────────────────────────
  const UNDO_MS = 6000;
  const leaving = new SvelteSet<string>();
  const undone = new SvelteSet<string>();
  let failed = $state(false);

  function remove(s: TravelStop) {
    failed = false;
    undone.delete(s.id);
    leaving.add(s.id);
    setTimeout(async () => {
      if (undone.has(s.id)) {
        undone.delete(s.id);
        return;
      }
      try {
        await mutateJSON('DELETE', `/api/travel-stops/${s.id}`);
        refreshStops(queryClient);
      } catch {
        leaving.delete(s.id);
        failed = true;
      }
    }, UNDO_MS);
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
            onclick={() => {
              undone.add(s.id);
              leaving.delete(s.id);
            }}>{t('stops.undo', locale)}</button
          >
        </li>
      {:else}
        {@const who = stopWho(s, names, me)}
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
            {#if mayChangeStop(s, { me, uid: session.user?.sub ?? null, edits })}<button
                type="button"
                class="stop__act hit"
                aria-label={t('stops.remove_aria', locale, { name })}
                data-testid="stop-remove"
                onclick={() => remove(s)}>{t('stops.remove', locale)}</button
              >{/if}
          </span>
          {#if s.note}<span class="stop__note" data-testid="stop-note">{s.note}</span>{/if}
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
    /* The words first; «Mapa» and «Quitar» beside them, or under them when
       the line is long (a phone): never a name broken to make room. */
    .stop {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      column-gap: var(--space-s);
    }
    .stop__line {
      flex: 1 1 auto;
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
      flex-basis: 100%;
      color: var(--stop-faint, var(--text-muted));
      overflow-wrap: anywhere;
    }
    .stop__acts {
      display: inline-flex;
      margin-inline-start: auto;
      align-items: center;
      gap: var(--space-xs);
    }
    /* `:global`: «Mapa» is a MapLink, whose <a> this file does not own. */
    .stops :global(.stop__act) {
      display: inline-flex;
      align-items: center;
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
    .stop--gone {
      color: var(--stop-faint, var(--text-muted));
    }
    .stops__attr,
    .stops__fail {
      display: block;
      font-size: var(--text-2xs);
      color: var(--stop-faint, var(--text-faint));
    }
  }
</style>
