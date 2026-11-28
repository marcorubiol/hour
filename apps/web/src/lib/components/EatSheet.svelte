<script lang="ts" module>
  import type { EatNear } from '$lib/eat';

  /** Where «Comer» can look today: the hotel, the venue, a road leg. */
  export interface EatTarget {
    near: EatNear;
    /** Hotel or venue: the address, for the search and the map. */
    where?: readonly (string | null | undefined)[];
    /** Route: the leg (its cities tie a place to the route). */
    stage?: { id: string; from: string | null; to: string | null; from_city: string | null; to_city: string | null; depart_at: string | null } | null;
    /** What a saved place ties to. */
    venueId?: string | null;
    city?: string | null;
  }
</script>

<script lang="ts">
  /**
   * «COMER» (G1 option B, ADR-276): one sheet with five places near the
   * hotel, near the venue or on the road, your own places first (G2).
   *
   *   [Cerca del hotel | Cerca del teatro | En ruta]
   *   Para comer a las 14h            [ ] Con opción vegetariana
   *   VUESTROS SITIOS
   *   Casa Pepe · Favorito · Bernat          [Apuntar] [Mapa]
   *   CERCA
   *   La Bodeguilla                          [Apuntar] [Mapa] [♥]
   *   4 min a pie · abierto a las 14h · 4,4 · vegetariano
   *   …                                                 Google Maps
   *   + Apuntar un sitio
   *
   * Tapping «Apuntar» makes it a stop of the trip (or a note of the day
   * without one) and, once eaten, Hoy asks «¿Os gustó?». The heart keeps it
   * as the company's favourite in one touch (Neon: nobody fills in forms).
   *
   * Without Google's key (or its quota) the sheet still keeps your places and
   * opens the person's map app already searching «restaurantes» there, or
   * the route, where the app searches along it.
   */
  import { createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { toStore } from 'svelte/store';
  import Dialog from './Dialog.svelte';
  import Button from './Button.svelte';
  import Segmented from './Segmented.svelte';
  import Switch from './Switch.svelte';
  import MapLink from './MapLink.svelte';
  import { mutateJSON } from '$lib/api';
  import { MAPS_APP_NAME } from '$lib/ahora';
  import { mapsPref } from '$lib/maps-app.svelte';
  import { dualTime, hourMark } from '$lib/datetime';
  import { LOCALE_TAG, t, type Locale } from '$lib/i18n';
  import { eatRouteHref, eatSearchHref, mealTarget, type EatPlace } from '$lib/eat';
  import { placeHref, placeName, placesFor, type CompanyPlace, type PlaceContext, type PlaceKind } from '$lib/company-place';
  import { companyPlacesQuery } from '$lib/company-place-feed';

  interface Props {
    open?: boolean;
    targets: readonly EatTarget[];
    workspaceId: string;
    /** The spaces whose places are read (Hoy's). */
    workspaceIds: readonly string[];
    day: string;
    performanceId?: string | null;
    /** The places' clock (the venue's, else the viewer's). */
    tz: string;
    viewerTz: string;
    now: Date;
    locale: Locale;
  }

  let { open = $bindable(false), targets, workspaceId, workspaceIds, day, performanceId = null, tz, viewerTz, now, locale }: Props = $props();

  const queryClient = useQueryClient();
  const NAME_KEY: Record<EatNear, string> = { hotel: 'eat.near_hotel', venue: 'eat.near_venue', route: 'eat.near_route' };

  let chosen = $state<EatNear | null>(null);
  let target = $derived(targets.find((x) => x.near === chosen) ?? targets[0]);
  let veg = $state(false);

  const hour = (iso: string) => hourMark(dualTime(iso, tz, viewerTz).primary).replace(/^0(\d)/, '$1');
  const nf = $derived(new Intl.NumberFormat(LOCALE_TAG[locale], { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
  const whereText = (x: EatTarget | undefined) => (x?.where ?? []).filter((p): p is string => Boolean(p && p.trim())).join(', ');

  /* When you eat: near, the meal (now inside one); on the road, the leg's departure. */
  let meal = $derived(mealTarget(now.getTime(), tz));
  let atIso = $derived(new Date(meal.atMs).toISOString());
  let lead = $derived.by(() => {
    if (!target) return '';
    if (target.near === 'route' && target.stage) {
      const route = [target.stage.from, target.stage.to].filter(Boolean).join(' → ');
      return target.stage.depart_at ? t('eat.route_line', locale, { route, time: hour(target.stage.depart_at) }) : route;
    }
    return meal.now ? t('eat.for_now', locale) : t('eat.for_at', locale, { time: hour(atIso) });
  });

  // ── The company's places (G2): one cache with Hoy ──────────────────────
  const ctxOf = (x: EatTarget | undefined): PlaceContext =>
    !x
      ? {}
      : x.near === 'route'
        ? { routes: x.stage ? [{ from: x.stage.from_city, to: x.stage.to_city }] : [] }
        : { venueIds: x.venueId ? [x.venueId] : [], cities: x.city ? [x.city] : [] };
  /** One read for every tab: the places of all of today's targets. */
  let allCtx = $derived.by((): PlaceContext => {
    const parts = targets.map(ctxOf);
    return { venueIds: parts.flatMap((c) => c.venueIds ?? []), cities: parts.flatMap((c) => c.cities ?? []), routes: parts.flatMap((c) => c.routes ?? []) };
  });
  const placesQuery = createQuery(toStore(() => companyPlacesQuery(workspaceIds, locale, allCtx, open)));
  let all = $derived(($placesQuery.data?.items ?? []) as CompanyPlace[]);
  let here = $derived(placesFor(all, ctxOf(target)));
  let ours = $derived(here.filter((p) => p.kind !== 'avoid'));
  let avoid = $derived(here.filter((p) => p.kind === 'avoid'));

  // ── Google, through the Worker (G1) ────────────────────────────────────
  type EatAnswer = { configured: boolean; places?: EatPlace[] | null; degraded?: string };
  const eatQuery = createQuery(
    toStore(() => ({
      queryKey: ['maps-eat', workspaceId, target?.near ?? '', target?.near === 'route' ? (target.stage?.id ?? '') : whereText(target), veg, target?.near === 'route' ? '' : atIso.slice(0, 13)] as const,
      enabled: open && Boolean(target) && (target?.near !== 'route' || Boolean(target.stage)),
      staleTime: 10 * 60_000,
      retry: false,
      meta: { persist: false },
      queryFn: async () =>
        (await mutateJSON<EatAnswer>('POST', '/api/maps/eat', {
          workspace_id: workspaceId,
          near: target!.near,
          where: target!.near === 'route' ? null : whereText(target),
          stage_id: target!.stage?.id ?? null,
          at: target!.near === 'route' ? null : atIso,
          veg,
          lang: locale,
          tz,
        })) ?? { configured: false },
    })),
  );
  let answer = $derived($eatQuery.data as EatAnswer | undefined);
  let searching = $derived($eatQuery.isPending && open);
  let found = $derived.by(() => {
    const keep = new Set(ours.map((p) => p.google_place_id).filter(Boolean));
    const list = (answer?.places ?? []).filter((p) => !keep.has(p.google_place_id));
    return list.slice(0, Math.max(2, 5 - ours.length));
  });
  /** Google cannot answer here: no key, no quota, an error. The app's map can. */
  let offline = $derived(Boolean(answer && (!answer.configured || answer.places == null)) || $eatQuery.isError);

  /** Without the key: the map app searching, or the route. */
  let mapBuild = $derived.by(() => {
    const x = target;
    if (!x) return undefined;
    if (x.near === 'route') return (app: Parameters<typeof eatRouteHref>[2]) => eatRouteHref(x.stage?.from ?? null, x.stage?.to ?? null, app);
    const word = t('eat.search_word', locale);
    return (app: Parameters<typeof eatRouteHref>[2]) => eatSearchHref(word, x.where ?? [], app);
  });
  let mapWord = $derived(
    target?.near === 'route'
      ? mapsPref.app
        ? t('eat.route_in', locale, { app: MAPS_APP_NAME[mapsPref.app] })
        : t('eat.route_map', locale)
      : mapsPref.app
        ? t('eat.search_in', locale, { app: MAPS_APP_NAME[mapsPref.app] })
        : t('eat.search_map', locale),
  );

  // ── Writing: «Apuntar», the heart, a place by hand ─────────────────────
  /** What a place ties to, from where the sheet looks. */
  const binding = (x: EatTarget) =>
    x.near === 'route'
      ? { route_from: x.stage?.from_city ?? null, route_to: x.stage?.to_city ?? null, city: null, venue_id: null }
      : { venue_id: x.near === 'venue' ? (x.venueId ?? null) : null, city: x.city ?? null, route_from: null, route_to: null };
  const routeOk = (b: ReturnType<typeof binding>) => (b.route_from && b.route_to ? b : { ...b, route_from: null, route_to: null });

  let picked = $state<Record<string, 'leg' | 'note'>>({});
  let busy = $state<string | null>(null);

  function refreshPlaces() {
    void queryClient.invalidateQueries({ queryKey: ['company-places'] });
  }

  async function pick(key: string, name: string, googleId: string | null, at: string) {
    if (!target || busy) return;
    busy = key;
    try {
      const b = routeOk(binding(target));
      const r = await mutateJSON<{ stop: 'leg' | 'note' }>('POST', '/api/company-places/pick', {
        workspace_id: workspaceId,
        name,
        label: t(target.stage ? 'eat.stop_label' : 'eat.note_label', locale),
        google_place_id: googleId,
        stage_id: target.near === 'route' ? (target.stage?.id ?? null) : null,
        performance_id: performanceId,
        day,
        visit_at: at,
        ...b,
      });
      if (r) picked = { ...picked, [key]: r.stop };
      refreshPlaces();
      if (r?.stop === 'leg') void queryClient.invalidateQueries({ queryKey: ['pulse-dates'] });
    } finally {
      busy = null;
    }
  }

  const keptRow = (id: string) => all.find((p) => p.google_place_id === id && p.kind !== 'visited');

  async function heart(p: EatPlace) {
    if (!target || busy) return;
    busy = `h:${p.google_place_id}`;
    try {
      const had = keptRow(p.google_place_id);
      if (had) await mutateJSON('DELETE', `/api/company-places/${had.id}`);
      else await mutateJSON('POST', '/api/company-places', { workspace_id: workspaceId, kind: 'favorite', google_place_id: p.google_place_id, ...routeOk(binding(target)) });
      refreshPlaces();
    } finally {
      busy = null;
    }
  }

  let adding = $state(false);
  let fName = $state('');
  let fAddress = $state('');
  let fNote = $state('');
  let fKind = $state<Exclude<PlaceKind, 'visited'>>('favorite');
  let saving = $state(false);

  async function savePlace(event: SubmitEvent) {
    event.preventDefault();
    if (!target || !fName.trim() || saving) return;
    saving = true;
    try {
      await mutateJSON('POST', '/api/company-places', {
        workspace_id: workspaceId,
        kind: fKind,
        name: fName.trim(),
        address: fAddress.trim() || null,
        note: fNote.trim() || null,
        ...routeOk(binding(target)),
      });
      fName = fAddress = fNote = '';
      adding = false;
      refreshPlaces();
    } finally {
      saving = false;
    }
  }

  const kindWord = (k: PlaceKind) => t(`places.kind_${k === 'visited' ? 'favorite' : k}`, locale);
  const saidLine = (p: CompanyPlace) => {
    const who = p.said?.full_name?.split(' ')[0];
    return who ? t('places.said', locale, { kind: kindWord(p.kind), name: who }) : kindWord(p.kind);
  };
  const ourName = (p: CompanyPlace) => placeName(p) ?? t('places.google_place', locale);
  const ourMap = (p: CompanyPlace) => placeHref({ ...p, city: p.city ?? target?.city ?? null }, mapsPref.app ?? 'apple');
  function metaOf(p: EatPlace): string {
    return [
      p.minutes !== null ? t(target?.near === 'route' ? 'eat.detour' : 'eat.walk', locale, { m: p.minutes }) : null,
      p.open === true ? t('eat.open_at', locale, { time: hour(p.at) }) : t('eat.hours_unknown', locale),
      p.rating !== null ? nf.format(p.rating) : null,
      p.veg ? t('eat.veg_tag', locale) : null,
    ]
      .filter(Boolean)
      .join(' · ');
  }
</script>

{#snippet act(key: string, name: string, googleId: string | null, at: string)}
  {#if picked[key]}
    <span class="eat__done" data-testid="eat-picked">{t(picked[key] === 'leg' ? 'eat.added_leg' : 'eat.added_note', locale)}</span>
  {:else}
    <button
      type="button"
      class="eat__btn eat__btn--add"
      disabled={busy !== null}
      aria-label={t('eat.add_aria', locale, { name })}
      data-testid="eat-add"
      onclick={() => void pick(key, name, googleId, at)}>{t('eat.add', locale)}</button
    >
  {/if}
{/snippet}

<Dialog bind:open size="s" title={t('eat.title', locale)}>
  <div class="eat" data-testid="eat-sheet">
    {#if targets.length > 1}
      <Segmented
        ariaLabel={t('eat.where_aria', locale)}
        options={targets.map((x) => ({ value: x.near, label: t(NAME_KEY[x.near], locale) }))}
        value={target?.near}
        onchange={(v) => (chosen = v)}
        optionTestid={(v) => `eat-near-${v}`}
      />
    {/if}
    <div class="eat__head">
      <span class="eat__lead">{lead}</span>
      {#if !offline}<Switch checked={veg} label={t('eat.veg', locale)} testid="eat-veg" onchange={(v) => (veg = v)} />{/if}
    </div>

    {#if ours.length > 0}
      <section class="eat__group" aria-label={t('eat.ours', locale)}>
        <h3 class="eat__eye">{t('eat.ours', locale)}</h3>
        <ul class="eat__list" role="list">
          {#each ours as p (p.id)}
            {@const name = ourName(p)}
            {@const href = ourMap(p)}
            <li class="eat__row" data-testid="eat-ours">
              <div class="eat__main">
                <span class="eat__name">{name}</span>
                <span class="eat__meta"><span class="eat__kind" data-kind={p.kind}>{saidLine(p)}</span>{#if p.note}{' · '}{p.note}{/if}</span>
              </div>
              <div class="eat__acts">
                {@render act(p.id, name, p.google_place_id, target?.near === 'route' ? (target.stage?.depart_at ?? atIso) : atIso)}
                {#if href}<a class="eat__btn" {href} target="_blank" rel="noopener noreferrer">{t('eat.map', locale)}</a>{/if}
              </div>
            </li>
          {/each}
        </ul>
      </section>
    {/if}

    {#if !offline}
      <section class="eat__group" aria-label={t('eat.found', locale)} aria-busy={searching}>
        <h3 class="eat__eye">{t('eat.found', locale)}</h3>
        {#if searching}
          <ul class="eat__list" role="list" aria-hidden="true">
            {#each [0, 1, 2] as i (i)}<li class="eat__row eat__row--wait"><span class="ghost-line" style:inline-size="60%">&nbsp;</span></li>{/each}
          </ul>
        {:else if found.length === 0}
          <p class="eat__empty">{t('eat.none', locale)}</p>
        {:else}
          <ul class="eat__list" role="list">
            {#each found as p (p.google_place_id)}
              {@const kept = keptRow(p.google_place_id)}
              <li class="eat__row" data-testid="eat-found">
                <div class="eat__main">
                  <span class="eat__name">{p.name}</span>
                  <span class="eat__meta">{metaOf(p)}</span>
                </div>
                <div class="eat__acts">
                  {@render act(p.google_place_id, p.name, p.google_place_id, p.at)}
                  {#if p.maps_uri}<a class="eat__btn" href={p.maps_uri} target="_blank" rel="noopener noreferrer">{t('eat.map', locale)}</a>{/if}
                  <button
                    type="button"
                    class="eat__btn eat__heart"
                    aria-pressed={Boolean(kept)}
                    aria-label={t(kept ? 'eat.unsave' : 'eat.save', locale, { name: p.name })}
                    disabled={busy !== null}
                    data-testid="eat-heart"
                    onclick={() => void heart(p)}
                    ><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"
                      ><path
                        d="M8 13.5S2 10 2 5.8A3 3 0 0 1 8 4.2a3 3 0 0 1 6 1.6C14 10 8 13.5 8 13.5Z"
                        fill={kept ? 'currentColor' : 'none'}
                        stroke="currentColor"
                        stroke-width="1.4"
                      /></svg
                    ></button
                  >
                </div>
              </li>
            {/each}
          </ul>
          <p class="eat__attr">Google Maps</p>
        {/if}
      </section>
    {:else if answer?.configured}
      <p class="eat__empty">{t('eat.unavailable', locale)}</p>
    {/if}

    {#if mapBuild}
      <MapLink class={offline ? 'eat__search' : 'eat__search eat__search--quiet'} parts={target?.where ?? []} build={mapBuild} changeIn="settings" testid="eat-search"
        >{mapWord}</MapLink
      >
    {/if}

    {#if avoid.length > 0}
      <p class="eat__avoid" data-testid="eat-avoid">
        <span class="eat__kind" data-kind="avoid">{t('places.kind_avoid', locale)}</span>
        {avoid.map((p) => ourName(p)).join(' · ')}
      </p>
    {/if}

    {#if adding}
      <form class="eat__form" onsubmit={savePlace} data-testid="eat-form">
        <label class="eat__field"><span>{t('eat.place_name', locale)}</span><input bind:value={fName} required maxlength="200" /></label>
        <label class="eat__field"><span>{t('eat.place_address', locale)}</span><input bind:value={fAddress} maxlength="300" /></label>
        <label class="eat__field"><span>{t('eat.place_note', locale)}</span><input bind:value={fNote} maxlength="1000" /></label>
        <Segmented
          label={t('eat.place_kind', locale)}
          options={(['favorite', 'recommended', 'avoid'] as const).map((k) => ({ value: k, label: t(`places.kind_${k}`, locale) }))}
          bind:value={fKind}
        />
        <div class="eat__form-acts">
          <Button variant="quiet" onclick={() => (adding = false)}>{t('eat.close', locale)}</Button>
          <Button type="submit" loading={saving} disabled={!fName.trim()}>{t('eat.place_save', locale)}</Button>
        </div>
      </form>
    {:else}
      <button type="button" class="eat__more" data-testid="eat-add-place" onclick={() => (adding = true)}>{t('eat.add_place', locale)}</button>
    {/if}
  </div>
</Dialog>

<style>
  @layer components {
    .eat {
      display: grid;
      gap: var(--space-m);
    }
    .eat__head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-s);
    }
    .eat__lead {
      font-weight: 500;
      color: var(--heading-color);
    }
    .eat__group {
      display: grid;
      gap: var(--space-xs);
    }
    .eat__eye {
      margin: 0;
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      font-weight: 400;
      letter-spacing: var(--tracking-xl);
      text-transform: uppercase;
      color: var(--text-faint);
    }
    .eat__list {
      display: grid;
      gap: 0;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .eat__row {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      align-items: center;
      gap: var(--space-xs) var(--space-s);
      padding-block: var(--space-s);
      border-block-end: var(--line-hairline) solid var(--border-color-light);
    }
    .eat__row:last-child {
      border-block-end: 0;
    }
    .eat__main {
      display: grid;
      gap: var(--space-2xs);
      min-inline-size: 0;
    }
    .eat__name {
      font-weight: 500;
      color: var(--heading-color);
      overflow-wrap: anywhere;
    }
    .eat__meta {
      font-size: var(--text-s);
      color: var(--text-muted);
    }
    .eat__kind {
      color: var(--text-color);
    }
    .eat__kind[data-kind='avoid'] {
      color: var(--danger);
    }
    .eat__acts {
      display: flex;
      align-items: center;
      gap: var(--space-xs);
    }
    .eat__btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-block-size: var(--field-size);
      min-inline-size: var(--field-size);
      padding-inline: var(--space-s);
      border: var(--line-hairline) solid var(--border-color-dark);
      border-radius: var(--radius-m);
      background: none;
      color: var(--heading-color);
      font: inherit;
      font-size: var(--text-s);
      text-decoration: none;
      cursor: pointer;
    }
    .eat__btn--add {
      border-color: var(--heading-color);
      font-weight: 500;
    }
    .eat__btn:disabled {
      opacity: 0.5;
      cursor: default;
    }
    .eat__heart {
      padding-inline: 0;
    }
    .eat__heart[aria-pressed='true'] {
      color: var(--danger);
    }
    @media (hover: hover) {
      .eat__btn:hover:not(:disabled) {
        border-color: var(--heading-color);
      }
    }
    .eat__done {
      font-size: var(--text-s);
      color: var(--text-muted);
      white-space: nowrap;
    }
    .eat__empty,
    .eat__avoid {
      margin: 0;
      font-size: var(--text-s);
      color: var(--text-muted);
    }
    .eat__attr {
      margin: 0;
      font-size: var(--text-2xs);
      color: var(--text-faint);
      text-align: end;
    }
    .eat :global(.eat__search) {
      display: flex;
      align-items: center;
      justify-content: center;
      min-block-size: calc(var(--field-size) + var(--space-xs));
      padding-inline: var(--space-m);
      border-radius: var(--radius-m);
      background: var(--heading-color);
      color: var(--bg);
      font-weight: 500;
      text-align: center;
      text-decoration: none;
    }
    .eat :global(.eat__search--quiet) {
      min-block-size: var(--field-size);
      background: none;
      color: var(--text-muted);
      font-weight: 400;
      text-decoration: underline;
      text-decoration-color: var(--border-color-dark);
    }
    .eat__more {
      justify-self: start;
      min-block-size: var(--field-size);
      padding: 0;
      border: 0;
      background: none;
      color: var(--text-muted);
      font: inherit;
      font-size: var(--text-s);
      cursor: pointer;
    }
    .eat__form {
      display: grid;
      gap: var(--space-s);
    }
    .eat__field {
      display: grid;
      gap: var(--space-2xs);
      font-size: var(--text-s);
      color: var(--text-muted);
    }
    .eat__field input {
      min-block-size: var(--field-size);
      padding-inline: var(--space-s);
      border: var(--line-hairline) solid var(--border-color-dark);
      border-radius: var(--radius-m);
      background: var(--bg);
      color: var(--text-color);
      font: inherit;
      font-size: var(--text-m);
    }
    .eat__form-acts {
      display: flex;
      justify-content: flex-end;
      gap: var(--space-s);
    }
    /* On a phone the actions go under the name, across the width, for the thumb. */
    @media (max-width: 47.999rem) {
      .eat__row {
        grid-template-columns: minmax(0, 1fr);
      }
      .eat__acts > :global(*) {
        flex: 1;
      }
      .eat__acts > .eat__heart {
        flex: none;
      }
      .eat__more {
        min-block-size: var(--touch-target);
      }
    }
  }
</style>
