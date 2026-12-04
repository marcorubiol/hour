<script lang="ts" module>
  import type { EatNear } from '$lib/eat';

  /** Where «Comer» can look today: the hotel, the venue, a road leg. */
  export interface EatTarget {
    near: EatNear;
    /** Hotel or venue: the address, for the search and the map. */
    where?: readonly (string | null | undefined)[];
    /** Route: the leg (its cities tie a place to the route). */
    stage?: {
      id: string;
      /** The ends as said («Poblenou → Fraga»). */
      from: string | null;
      to: string | null;
      /** The ends as a map app reads them (place, city, country: `legEnd`). */
      from_addr?: string | null;
      to_addr?: string | null;
      from_city: string | null;
      to_city: string | null;
      depart_at: string | null;
    } | null;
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
   *   …                       © OpenStreetMap contributors · Geoapify
   *   + Apuntar un sitio
   *
   * WHERE WE MEET TO EAT IS A MOMENT OF THE DAY (ADR-308): with a running
   * order you may write (the day's show or rehearsal), «Quedamos aquí» puts
   * the day's lunch or dinner there at the sheet's hour (it moves the one
   * already agreed), with «Deshacer»; what is agreed comes first
   * («Cena 21h · Le Bibent»). On the road, or without that order, tapping
   * «Apuntar» makes it a stop (ADR-293): on the leg, else on the
   * day's show, else on your own day; with who put it, and a note in one more
   * touch if you want one (a field under the row, never a form). Once eaten,
   * Hoy asks «¿Os gustó?». The heart keeps it
   * as the company's favourite in one touch (Neon: nobody fills in forms).
   *
   * The search is the Worker's provider (OpenStreetMap through Geoapify, or
   * Google; ADR-294); «Mapa» opens the place in the map app you chose, Google
   * Maps when none, with a link that costs nothing.
   *
   * Without a provider (or its quota) the sheet still keeps your places and
   * opens the person's map app already searching «restaurantes» there, or
   * the route, where the app searches along it.
   */
  import { createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import Peek from './peek/Peek.svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import { MOBILE_QUERY } from '$lib/breakpoints';
  import Button from './Button.svelte';
  import Segmented from './Segmented.svelte';
  import Switch from './Switch.svelte';
  import MapLink from './MapLink.svelte';
  import { mutateJSON } from '$lib/api';
  import { rememberNames, seenNames } from '$lib/place-names.svelte';
  import { MAPS_APP_NAME } from '$lib/ahora';
  import { mapsPref } from '$lib/maps-app.svelte';
  import { dualTime, hourMark, wallClockToInstant } from '$lib/datetime';
  import { LOCALE_TAG, t, type Locale } from '$lib/i18n';
  import { eatNearPointHref, eatRouteHref, eatSearchHref, mealTarget, placeAppHref, placeKey, type EatPlace } from '$lib/eat';
  import { fromOsm, keptKey, placeHref, placeName, placesFor, type CompanyPlace, type PlaceContext, type PlaceKind } from '$lib/company-place';
  import { companyPlacesQuery, noteVisit } from '$lib/company-place-feed';
  import { normPlace } from '$lib/places';
  import { stopFor, stopWho, type StopWhere, type TravelStop } from '$lib/travel-stop';
  import { refreshStops } from '$lib/travel-stop-feed';
  import { scheduleQuery } from '$lib/schedule-feed';
  import { placesByIdQuery } from '$lib/company-place-feed';
  import { mealLine, mealsOf } from '$lib/meal';
  import { dayOf, type RunningOrderTarget } from '$lib/running-order';
  import { here as phone } from '$lib/here.svelte';
  import { sanePoint } from '$lib/departure';

  interface Props {
    open?: boolean;
    /** Closed by the ×, Esc, the veil, a swipe down or Back (ADR-307): the host's sheet. */
    onclose: () => void;
    targets: readonly EatTarget[];
    workspaceId: string;
    /** The spaces whose places are read (Hoy's). */
    workspaceIds: readonly string[];
    day: string;
    performanceId?: string | null;
    /** The day's running order (its show, else its rehearsal): where «Quedamos aquí» puts the meal (ADR-308). */
    meal?: { target: RunningOrderTarget; id: string } | null;
    /** Explicit meal slot clicked from the running order (`lunch` or `dinner` + its `at` instant). */
    mealChoice?: { kind: 'lunch' | 'dinner'; at?: string | null } | null;
    /** Today's stops, and where each hangs: what is already put, from the data (Neon B3). */
    stops?: ReadonlyArray<TravelStop & { where: StopWhere }>;
    /** Person id → full name, and the viewer's person: «la puso Anouk». */
    names?: ReadonlyMap<string, string>;
    me?: string | null;
    /** The places' clock (the venue's, else the viewer's). */
    tz: string;
    viewerTz: string;
    now: Date;
    locale: Locale;
  }

  let {
    open = false,
    onclose,
    targets,
    workspaceId,
    workspaceIds,
    day,
    performanceId = null,
    meal = null,
    mealChoice = null,
    stops = [],
    names = new Map(),
    me = null,
    tz,
    viewerTz,
    now,
    locale,
  }: Props = $props();

  const queryClient = useQueryClient();
  const mobile = new MediaQuery(MOBILE_QUERY, false);
  const NAME_KEY: Record<EatNear, string> = { here: 'eat.near_here', hotel: 'eat.near_hotel', venue: 'eat.near_venue', route: 'eat.near_route' };

  /* WHERE YOU ARE (ADR-297), with the one yes about the location: «Cerca de
     aquí» goes first and «En ruta» searches the rest of the road from you.
     The position lives in memory for the search and is sent only with it;
     without a yes (or a fix) the sheet is as before, with one line to turn it on. */
  let fix = $derived(phone.on ? sanePoint(phone.fix) : null);
  $effect(() => {
    if (open && phone.on) void phone.locate();
  });
  let all_targets = $derived<readonly EatTarget[]>(phone.on ? [{ near: 'here' }, ...targets] : targets);
  let chosen = $state<EatNear | null>(null);
  /* «Cerca de aquí» opens first only with a position: without one the sheet starts where it always did. */
  let target = $derived(all_targets.find((x) => x.near === chosen) ?? (fix ? all_targets[0] : (targets[0] ?? all_targets[0])));
  /** On the road now: the leg has left and not arrived (its hour, or «Salimos ahora»). */
  const underWay = (x: EatTarget | undefined) => {
    const leaves = x?.stage?.depart_at ? Date.parse(x.stage.depart_at) : NaN;
    return Number.isFinite(leaves) && leaves <= now.getTime();
  };
  /** The point sent with this search: `here` always, `route` only on the way. */
  let sentPoint = $derived(target?.near === 'here' || (target?.near === 'route' && underWay(target)) ? fix : null);
  let veg = $state(false);

  const hour = (iso: string) => hourMark(dualTime(iso, tz, viewerTz).primary).replace(/^0(\d)/, '$1');
  const nf = $derived(new Intl.NumberFormat(LOCALE_TAG[locale], { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
  const whereText = (x: EatTarget | undefined) => (x?.where ?? []).filter((p): p is string => Boolean(p && p.trim())).join(', ');

  /* When you eat: explicit meal row if clicked, else anchored to `day` when viewing another day, else `now`. */
  let isSameDay = $derived(day === dayOf(now.toISOString(), tz));
  let meal_ = $derived.by(() => {
    if (mealChoice) {
      const fallback = wallClockToInstant(`${day}T${mealChoice.kind === 'lunch' ? '14:00' : '21:00'}`, tz);
      const chosenMs = mealChoice.at && Number.isFinite(Date.parse(mealChoice.at)) ? Date.parse(mealChoice.at) : (fallback ? Date.parse(fallback) : now.getTime());
      return { meal: mealChoice.kind, atMs: chosenMs, now: false, tomorrow: false };
    }
    if (!isSameDay) {
      const anchor = wallClockToInstant(`${day}T12:00`, tz);
      return mealTarget(anchor ? Date.parse(anchor) : now.getTime(), tz);
    }
    return mealTarget(now.getTime(), tz);
  });
  let atIso = $derived(new Date(meal_.atMs).toISOString());
  let lead = $derived.by(() => {
    if (!target) return '';
    if (target.near === 'route' && target.stage && sentPoint && target.stage.to) return t('eat.from_here', locale, { to: target.stage.to });
    if (target.near === 'route' && target.stage) {
      const route = [target.stage.from, target.stage.to].filter(Boolean).join(' → ');
      return target.stage.depart_at ? t('eat.route_line', locale, { route, time: hour(target.stage.depart_at) }) : route;
    }
    if (meal_.now) return t('eat.for_now', locale);
    return t(meal_.tomorrow ? 'eat.for_tomorrow' : 'eat.for_at', locale, { time: hour(atIso) });
  });

  // ── The company's places (G2): one cache with Hoy ──────────────────────
  const ctxOf = (x: EatTarget | undefined): PlaceContext =>
    !x
      ? {}
      : x.near === 'here'
        ? { cities: targets.flatMap((y) => [y.city ?? null, y.stage?.to_city ?? null]).filter((c): c is string => Boolean(c)) }
        : x.near === 'route'
          ? { routes: x.stage ? [{ from: x.stage.from_city, to: x.stage.to_city }] : [], cities: x.stage?.to_city ? [x.stage.to_city] : [] }
          : { venueIds: x.venueId ? [x.venueId] : [], cities: x.city ? [x.city] : [] };
  /** One read for every tab: the places of all of today's targets. */
  let allCtx = $derived.by((): PlaceContext => {
    const parts = targets.map(ctxOf);
    return { venueIds: parts.flatMap((c) => c.venueIds ?? []), cities: parts.flatMap((c) => c.cities ?? []), routes: parts.flatMap((c) => c.routes ?? []) };
  });
  const placesQuery = createQuery(ownedStore(() => companyPlacesQuery(workspaceIds, locale, allCtx, open)));
  let all = $derived(($placesQuery.data?.items ?? []) as CompanyPlace[]);
  /* «Cerca de aquí» knows where you are, not which city that is: the company's
     places of the day's other cities (300 km away) would mislead, so it shows
     only what the search found around you (review B7). */
  let here = $derived(target?.near === 'here' ? [] : placesFor(all, ctxOf(target)));
  /** «Cerca de aquí» chosen, no position yet (or none to be had): one message, nothing else. */
  let waitingFix = $derived(target?.near === 'here' && !fix);
  let avoid = $derived(here.filter((p) => p.kind === 'avoid'));

  // ── The search provider, through the Worker (G1, ADR-294) ──────────────
  type EatAnswer = { configured: boolean; places?: EatPlace[] | null; degraded?: string; attribution?: Array<{ text: string; href: string | null }> };
  const eatQuery = createQuery(
    ownedStore(() => ({
      queryKey: [
        'maps-eat',
        workspaceId,
        target?.near ?? '',
        target?.near === 'route' ? (target.stage?.id ?? '') : whereText(target),
        veg,
        target?.near === 'route' ? '' : atIso.slice(0, 13),
        // Where you are, to the ~100 m: a new search only when you have moved.
        sentPoint ? `${sentPoint.lat.toFixed(3)},${sentPoint.lng.toFixed(3)}` : '',
      ] as const,
      enabled: open && Boolean(target) && (target?.near !== 'route' || Boolean(target.stage)) && (target?.near !== 'here' || Boolean(fix)),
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
          point: sentPoint,
        })) ?? { configured: false },
    })),
  );
  let answer = $derived($eatQuery.data as EatAnswer | undefined);
  // Loading, not merely pending: «Cerca de aquí» waits for a fix without a skeleton.
  let searching = $derived($eatQuery.isLoading && open);
  /* The names Google gave stay for the session (review B3): a hearted place
     keeps its name when the fresh read cannot answer. Another provider's
     name is kept with the place itself. */
  $effect(() => {
    if (answer?.places) rememberNames(answer.places);
  });
  /** The provider's results: a place you keep stays in its row with its heart filled (a toggle, review B3). */
  let searched = $derived(answer?.places ?? []);
  /** Yours that the search did not bring: first, with their own actions. */
  let ours = $derived.by(() => {
    const shown = new Set(searched.map(placeKey));
    return here.filter((p) => {
      const k = keptKey(p);
      return p.kind !== 'avoid' && !(k && shown.has(k));
    });
  });
  /* A place you wrote by hand that the search also brought (same name): once,
     as yours, with your note. */
  let oursByName = $derived(new Set(ours.filter((p) => !keptKey(p) && p.name).map((p) => normPlace(p.name!))));
  let found = $derived(searched.filter((p) => !oursByName.has(normPlace(p.name))).slice(0, Math.max(2, 5 - ours.length)));
  /** The search cannot answer here: no provider, no quota, an error. The app's map can. */
  let offline = $derived(Boolean(answer && (!answer.configured || answer.places == null)) || $eatQuery.isError);

  /** Without the key: the map app searching, or the route. */
  let mapBuild = $derived.by(() => {
    const x = target;
    if (!x) return undefined;
    if (x.near === 'route')
      return (app: Parameters<typeof eatRouteHref>[2]) =>
        // On the way, from where you are (review M3), never from where it started.
        eatRouteHref(sentPoint ? `${sentPoint.lat},${sentPoint.lng}` : (x.stage?.from_addr ?? x.stage?.from ?? null), x.stage?.to_addr ?? x.stage?.to ?? null, app);
    const word = t('eat.search_word', locale);
    if (x.near === 'here') return (app: Parameters<typeof eatRouteHref>[2]) => eatNearPointHref(t('eat.search_plain', locale), fix, app);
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

  // ── Where we meet (ADR-308): the day's meals, from its running order ───
  const orderQuery = createQuery(ownedStore(() => scheduleQuery(meal?.target ?? 'performance', meal?.id ?? '', open && Boolean(meal))));
  let mealsAgreed = $derived(mealsOf($orderQuery.data?.slots ?? []));
  const agreedNames = createQuery(
    ownedStore(() => placesByIdQuery(mealsAgreed.map((m) => m.place_id).filter((x): x is string => Boolean(x)), locale)),
  );
  let agreedById = $derived(new Map(($agreedNames.data?.items ?? []).map((p) => [p.id, p] as const)));
  const mealWord = (kind: string | null) => {
    const w = t(kind === 'lunch' ? 'desk.anchor_lunch' : 'desk.anchor_dinner', locale);
    return w ? w[0].toLocaleUpperCase() + w.slice(1) : w;
  };
  const agreedWhere = (m: { place_id?: string | null; address?: string | null }) => {
    const p = m.place_id ? agreedById.get(m.place_id) : null;
    return p ? placeName(p, seenNames.map) : (m.address ?? null);
  };
  /* The hour it is agreed for: existing slot's hour if one already sits on the order (unless explicitly chosen), else the sheet's meal. */
  let existingSlotForKind = $derived(mealsAgreed.find((x) => x.kind === meal_.meal) ?? null);
  let meetAt = $derived(
    mealChoice?.at && Number.isFinite(Date.parse(mealChoice.at))
      ? mealChoice.at
      : existingSlotForKind?.at
        ? existingSlotForKind.at
        : meal_.now
          ? new Date(Math.ceil(now.getTime() / 900_000) * 900_000).toISOString()
          : atIso,
  );
  /** «Quedamos aquí» is offered with an order you may write, near (not on the road), for this day (post-midnight dinner before 1h included). */
  let canMeet = $derived(
    Boolean(meal && $orderQuery.data?.can_edit && target && target.near !== 'route' && (!meal_.tomorrow || Boolean(mealChoice)) && (dayOf(meetAt, tz) === day || (isSameDay && !meal_.tomorrow))),
  );
  /** The meal of this kind already agreed at this place (no button: it says so). */
  function metHere(place: { placeId?: string | null; key?: string | null }) {
    const m = mealsAgreed.find((x) => x.kind === meal_.meal);
    if (!m?.place_id) return null;
    if (place.placeId && m.place_id === place.placeId) return m;
    const p = agreedById.get(m.place_id);
    return p && place.key && keptKey(p) === place.key ? m : null;
  }
  /** What «Quedamos aquí» just did, for «Deshacer». */
  let justMet = $state<{ slot_id: string; previous: unknown } | null>(null);
  $effect(() => {
    if (open) justMet = null;
  });

  function settleOrder() {
    if (!meal) return;
    for (const key of [['schedule', meal.target, meal.id], ['today-performances'], ['pulse-performances'], ['pulse-dates'], ['planner-performances'], ['planner-dates'], ['performance']]) {
      void queryClient.invalidateQueries({ queryKey: key });
    }
  }

  /** «Quedamos aquí»: a company place (its id) or a place the search found. */
  async function meet(key: string, place: { placeId?: string | null; found?: EatPlace | null }) {
    if (!meal || !target || busy) return;
    busy = `m:${key}`;
    errorShown = false;
    try {
      const f = place.found;
      const r = await mutateJSON<{ slot_id: string; previous: unknown }>('POST', `/api/schedule/${meal.target}/${meal.id}/meal`, {
        kind: meal_.meal,
        at: meetAt,
        place_id: place.placeId ?? null,
        found: f
          ? {
              provider: f.provider,
              ref: f.ref,
              ...(f.provider === 'google' ? {} : { name: f.name, address: f.address ?? null }),
              venue_id: target.near === 'venue' ? (target.venueId ?? null) : null,
              city: target.city ?? null,
            }
          : null,
      });
      if (r?.slot_id) justMet = { slot_id: r.slot_id, previous: r.previous ?? null };
      settleOrder();
      refreshPlaces();
    } catch {
      failed();
    } finally {
      busy = null;
    }
  }

  async function undoMeet() {
    const undo = justMet;
    if (!meal || !undo) return;
    justMet = null;
    try {
      await mutateJSON('POST', `/api/schedule/${meal.target}/${meal.id}/meal`, { undo });
      settleOrder();
    } catch {
      failed();
    }
  }

  // ── Writing: «Apuntar», the heart, a place by hand ─────────────────────
  /** What a place ties to, from where the sheet looks. */
  const binding = (x: EatTarget) =>
    x.near === 'route'
      ? { route_from: x.stage?.from_city ?? null, route_to: x.stage?.to_city ?? null, city: null, venue_id: null }
      : { venue_id: x.near === 'venue' ? (x.venueId ?? null) : null, city: x.city ?? null, route_from: null, route_to: null };
  const routeOk = (b: ReturnType<typeof binding>) => (b.route_from && b.route_to ? b : { ...b, route_from: null, route_to: null });

  /** What «Apuntar» left, by row: where the stop went, and its id (for its note). */
  let picked = $state<Record<string, { where: StopWhere; id: string }>>({});
  /** The note under a picked row: what is typed, and whether it is kept. */
  let notes = $state<Record<string, { text: string; saved: boolean; busy: boolean }>>({});
  let busy = $state<string | null>(null);
  /* Each opening starts from the data, not from what the last one remembered
     (Neon B3): a stop taken off in Hoy can be put again. */
  $effect(() => {
    if (open) {
      picked = {};
      notes = {};
    }
  });

  function refreshPlaces() {
    void queryClient.invalidateQueries({ queryKey: ['company-places'] });
  }

  /* Every failure of the sheet says so, in words (review B2), inside the
     sheet: a toast would sit under the modal sheet, out of reach. */
  let errorShown = $state(false);
  function failed() {
    errorShown = true;
  }
  /** The place just taken out, with «Deshacer» in the sheet. */
  let removed = $state<CompanyPlace | null>(null);

  /** What a kept place is, to put it back as it was («Deshacer»). */
  function restoreBody(p: CompanyPlace) {
    return {
      workspace_id: p.workspace_id,
      kind: p.kind,
      google_place_id: p.google_place_id,
      place_provider: p.place_provider,
      place_ref: p.place_ref,
      name: p.name,
      address: p.address,
      note: p.note,
      venue_id: p.venue_id,
      city: p.city,
      country: p.country,
      route_from: p.route_from,
      route_to: p.route_to,
    };
  }

  /** Out of the company's places, with «Deshacer» for a slip of the thumb (review B3, M3). */
  async function removePlace(p: CompanyPlace) {
    busy = `r:${p.id}`;
    errorShown = false;
    try {
      await mutateJSON('DELETE', `/api/company-places/${p.id}`);
      refreshPlaces();
      removed = p;
    } catch {
      failed();
    } finally {
      busy = null;
    }
  }

  /**
   * A place to pick: a provider's (its id; ADR-293) or your own words. Of
   * Google only the id is kept; OpenStreetMap's name, address and point go
   * with the stop (ODbL, ADR-294).
   */
  type Pickable = { ref: { provider: string; id: string } | null; name: string; address?: string | null; point?: { lat: number; lng: number } | null };
  const pickOf = (p: EatPlace): Pickable => ({ ref: { provider: p.provider, id: p.ref }, name: p.name, address: p.address, point: p.point });
  const pickOfKept = (p: CompanyPlace, name: string): Pickable => {
    const provider = p.place_provider ?? (p.google_place_id ? 'google' : null);
    const id = p.place_ref ?? p.google_place_id;
    return { ref: provider && id ? { provider, id } : null, name, address: p.address };
  };

  async function pick(key: string, place: Pickable, at: string, offerNote = true) {
    if (!target || busy) return;
    busy = key;
    errorShown = false;
    try {
      const b = routeOk(binding(target));
      const r = await mutateJSON<{ stop: StopWhere; stop_id: string; can_note?: boolean }>('POST', '/api/company-places/pick', {
        workspace_id: workspaceId,
        place_provider: place.ref?.provider ?? null,
        place_ref: place.ref?.id ?? null,
        // Of Google only the id is kept (the RPC drops the rest); your own words and OpenStreetMap's stay.
        ...(place.ref?.provider === 'google'
          ? { name: null, address: null }
          : { name: place.name, address: place.address ?? null, lat: place.point?.lat ?? null, lng: place.point?.lng ?? null }),
        stage_id: target.near === 'route' ? (target.stage?.id ?? null) : null,
        performance_id: performanceId,
        day,
        // No hour of its own (Neon M7): the running order does not say which
        // moment is the meal, and a guessed «13h30» next to «15h Dinar» misleads.
        at: null,
        visit_at: at,
        ...b,
      });
      if (at) noteVisit(at);
      if (r?.stop && r.stop_id) {
        picked = { ...picked, [key]: { where: r.stop, id: r.stop_id } };
        // Already someone else's stop there: its note is theirs, no field (review 2).
        if (r.can_note && offerNote) {
          notes = { ...notes, [key]: { text: '', saved: false, busy: false } };
          // The field in view, above the sheet's foot (Neon M3); no keyboard forced.
          requestAnimationFrame(() => document.querySelector(`[data-note-for="${CSS.escape(key)}"]`)?.scrollIntoView({ block: 'nearest' }));
        }
      }
      refreshPlaces();
      refreshStops(queryClient);
    } catch {
      failed();
    } finally {
      busy = null;
    }
  }

  /** The note of a stop just picked: one field, Enter or «Guardar». */
  async function saveNote(event: SubmitEvent, key: string) {
    event.preventDefault();
    const n = notes[key];
    const stop = picked[key];
    if (!n || !stop || n.busy || !n.text.trim()) return;
    notes = { ...notes, [key]: { ...n, busy: true } };
    errorShown = false;
    try {
      await mutateJSON('PATCH', `/api/travel-stops/${stop.id}`, { note: n.text.trim() });
      notes = { ...notes, [key]: { ...n, saved: true, busy: false } };
      refreshStops(queryClient);
    } catch {
      notes = { ...notes, [key]: { ...n, busy: false } };
      failed();
    }
  }

  const ADDED: Record<StopWhere, string> = { leg: 'eat.added_leg', day: 'eat.added_day', mine: 'eat.added_mine' };

  const keptRow = (p: EatPlace) => all.find((x) => keptKey(x) === placeKey(p) && x.kind !== 'visited');

  async function heart(p: EatPlace) {
    if (!target || busy) return;
    busy = `h:${placeKey(p)}`;
    errorShown = false;
    try {
      const had = keptRow(p);
      if (had) await mutateJSON('DELETE', `/api/company-places/${had.id}`);
      else
        await mutateJSON('POST', '/api/company-places', {
          workspace_id: workspaceId,
          kind: 'favorite',
          place_provider: p.provider,
          place_ref: p.ref,
          // Of Google only the id (its terms); OpenStreetMap's name and address are ours to keep (ODbL).
          ...(p.provider === 'google' ? {} : { name: p.name, address: p.address }),
          ...routeOk(binding(target)),
        });
      refreshPlaces();
    } catch {
      failed();
    } finally {
      busy = null;
    }
  }

  let adding = $state(false);
  /** The kept place being edited, or null: adding a new one. */
  let editing = $state<CompanyPlace | null>(null);
  let fName = $state('');
  let fAddress = $state('');
  let fNote = $state('');
  let fKind = $state<Exclude<PlaceKind, 'visited'>>('favorite');
  let saving = $state(false);

  function startEdit(p: CompanyPlace) {
    editing = p;
    fName = p.google_place_id ? ourName(p) : (p.name ?? '');
    fAddress = p.address ?? '';
    fNote = p.note ?? '';
    fKind = p.kind === 'visited' ? 'favorite' : p.kind;
    adding = true;
  }

  async function undoRemove() {
    const p = removed;
    if (!p) return;
    removed = null;
    try {
      await mutateJSON('POST', '/api/company-places', restoreBody(p));
      refreshPlaces();
    } catch {
      failed();
    }
  }

  function removeEditing() {
    const gone = editing;
    closeForm();
    if (gone) void removePlace(gone);
  }

  function closeForm() {
    adding = false;
    editing = null;
    fName = fAddress = fNote = '';
    fKind = 'favorite';
  }

  /** «Guardar y apuntar» (Neon M1): the place you wrote, kept and put on the day in one go, with its one note. */
  let andPick = $state(false);

  async function savePlace(event: SubmitEvent) {
    event.preventDefault();
    const thenPick = andPick && !editing && fKind !== 'avoid';
    const words = { name: fName.trim(), address: fAddress.trim() || null };
    if (!target || (!editing?.google_place_id && !fName.trim()) || saving) return;
    saving = true;
    errorShown = false;
    try {
      if (editing) {
        // Google's name and address are Google's: only the kind and your note change.
        const mine = editing.google_place_id ? {} : { name: fName.trim(), address: fAddress.trim() || null };
        await mutateJSON('PATCH', `/api/company-places/${editing.id}`, { kind: fKind, note: fNote.trim() || null, ...mine });
      } else {
        await mutateJSON('POST', '/api/company-places', {
          workspace_id: workspaceId,
          kind: fKind,
          name: fName.trim(),
          address: fAddress.trim() || null,
          note: fNote.trim() || null,
          ...routeOk(binding(target)),
        });
      }
      closeForm();
      refreshPlaces();
      if (thenPick) {
        saving = false;
        await pick(`own:${words.name.toLocaleLowerCase()}`, { ref: null, ...words }, atIso, false);
      }
    } catch {
      failed();
    } finally {
      saving = false;
      andPick = false;
    }
  }

  const kindWord = (k: PlaceKind) => t(`places.kind_${k === 'visited' ? 'favorite' : k}`, locale);
  const saidLine = (p: CompanyPlace) => {
    const who = p.said?.full_name?.split(' ')[0];
    return who ? t('places.said', locale, { kind: kindWord(p.kind), name: who }) : kindWord(p.kind);
  };
  const ourName = (p: CompanyPlace) => placeName(p, seenNames.map) ?? t('places.google_place', locale);
  /** A kept place's map: Google's own link, else the app this device prefers (`MapLink`, review M2). */
  const ourMap = (p: CompanyPlace) => (app: Parameters<typeof placeHref>[1]) => placeHref({ ...p, city: p.city ?? target?.city ?? null }, app);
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

{#snippet act(key: string, place: Pickable, at: string, meetWith?: { placeId?: string | null; found?: EatPlace | null; key?: string | null })}
  {@const had = stopFor(stops, place)}
  {@const met = canMeet && meetWith ? metHere(meetWith) : null}
  {#if met}
    <span class="eat__done" data-testid="eat-met">{mealLine(mealWord(met.kind), hour(met.at), null)}</span>
  {:else if canMeet && meetWith}
    <button
      type="button"
      class="eat__btn eat__btn--add"
      disabled={busy !== null}
      aria-label={t('eat.meet_aria', locale, { name: place.name })}
      data-testid="eat-meet"
      onclick={() => void meet(key, meetWith)}>{t('eat.meet', locale)}</button
    >
  {:else if had || picked[key]}
    {@const who = had ? stopWho(had, names, me) : null}
    <span class="eat__done" data-testid="eat-picked"
      >{t(ADDED[had?.where ?? picked[key]!.where], locale)}{#if who}{' · '}{t('stops.by', locale, { name: who })}{/if}</span
    >
  {:else}
    <button
      type="button"
      class="eat__btn eat__btn--add"
      disabled={busy !== null}
      aria-label={t('eat.add_aria', locale, { name: place.name })}
      data-testid="eat-add"
      onclick={() => void pick(key, place, at)}>{t('eat.add', locale)}</button
    >
  {/if}
{/snippet}

<!-- The note of a stop just picked (ADR-293): one field under its row, optional. -->
{#snippet noteField(key: string, name: string)}
  {#if picked[key] && notes[key]}
    {#if notes[key].saved}
      <p class="eat__note-done" data-testid="eat-note-saved">{t('eat.note_saved', locale)} · {notes[key].text}</p>
    {:else}
      <form class="eat__note" onsubmit={(e) => void saveNote(e, key)} data-testid="eat-note" data-note-for={key}>
        <input
          bind:value={notes[key].text}
          maxlength="500"
          placeholder={t('eat.note_add', locale)}
          aria-label={t('eat.note_aria', locale, { name })}
          enterkeyhint="done"
        />
        {#if notes[key].text.trim()}<button type="submit" class="eat__btn" disabled={notes[key].busy}>{t('eat.note_save', locale)}</button>{/if}
      </form>
    {/if}
  {/if}
{/snippet}

<!-- THE SAME SHEET AS A FICHA (ADR-307): it grows from «Comer», closes with
     a swipe down, the ×, Esc, the veil and Back. -->
<Peek
  {open}
  label={t('eat.title', locale)}
  where={t('peek.where', locale, { lens: t('lens.desk', locale), kind: t('eat.title', locale).toLocaleLowerCase() })}
  closeLabel={t('peek.close_to', locale, { lens: t('lens.desk', locale) })}
  phone={mobile.current}
  contentKey="eat"
  testid="eat-peek"
  onclose={() => {
    closeForm();
    onclose();
  }}
>
  <h1 class="eat__title">{t('eat.title', locale)}</h1>
  <div class="eat" data-testid="eat-sheet">
    {#if errorShown}<p class="eat__error" role="alert" data-testid="eat-error">{t('eat.error', locale)}</p>{/if}
    {#if mealsAgreed.length > 0}
      <!-- WHERE WE MEET, FIRST (ADR-308): the day's meals as its running order says them. -->
      <section class="eat__agreed" aria-label={t('eat.agreed', locale)} data-testid="eat-agreed">
        {#each mealsAgreed as m (m.id)}
          <p class="eat__agreed-line">
            <span>{mealLine(mealWord(m.kind), hour(m.at), agreedWhere(m))}</span>
            {#if justMet?.slot_id === m.id}<button type="button" class="eat__btn" data-testid="eat-meet-undo" onclick={() => void undoMeet()}>{t('eat.undo', locale)}</button>{/if}
          </p>
        {/each}
      </section>
    {/if}
    {#if removed}
      <p class="eat__removed" role="status" data-testid="eat-removed">
        <span>{t('eat.removed', locale, { name: ourName(removed) })}</span>
        <button type="button" class="eat__btn" onclick={() => void undoRemove()}>{t('eat.undo', locale)}</button>
      </p>
    {/if}
    {#if all_targets.length > 1}
      <Segmented
        ariaLabel={t('eat.where_aria', locale)}
        options={all_targets.map((x) => ({ value: x.near, label: t(NAME_KEY[x.near], locale) }))}
        value={target?.near}
        onchange={(v) => (chosen = v)}
        optionTestid={(v) => `eat-near-${v}`}
      />
    {/if}
    {#if phone.denied}
      <!-- The browser refused: say where to turn it on, instead of a tap that fails in silence (review M2). -->
      <p class="eat__empty" data-testid="eat-denied">{t('eat.denied', locale)}</p>
    {:else if !phone.on && phone.api}
      <!-- ADR-297: the one yes, asked by the person here (a tap is the request). -->
      <button type="button" class="eat__locate" data-testid="eat-locate" onclick={() => void phone.allow().then((f) => f && (chosen = 'here'))}
        >{t('eat.locate_line', locale)}</button
      >
    {:else if target?.near === 'here' && !fix}
      <p class="eat__empty" data-testid="eat-no-fix">{phone.busy ? t('eat.locating', locale) : t('eat.no_fix', locale)}</p>
    {/if}
    {#if !waitingFix}
    <div class="eat__head">
      <span class="eat__lead">{lead}</span>
      {#if !offline}
        <!-- The switch says its word on screen (review B1); the word toggles it too. -->
        <span class="eat__veg">
          <Switch checked={veg} label={t('eat.veg', locale)} testid="eat-veg" onchange={(v) => (veg = v)} />
          <button type="button" class="eat__veg-word" aria-hidden="true" tabindex="-1" onclick={() => (veg = !veg)}>{t('eat.veg', locale)}</button>
        </span>
      {/if}
    </div>

    {#if ours.length > 0}
      <section class="eat__group" aria-label={t('eat.ours', locale)}>
        <h3 class="eat__eye">{t('eat.ours', locale)}</h3>
        <ul class="eat__list" role="list">
          {#each ours as p (p.id)}
            {@const name = ourName(p)}
            <li class="eat__row" data-testid="eat-ours">
              <div class="eat__main">
                <span class="eat__name">{name}</span>
                <span class="eat__meta"><span class="eat__kind" data-kind={p.kind}>{saidLine(p)}</span>{#if p.note}{' · '}{p.note}{/if}</span>
              </div>
              <div class="eat__acts">
                {@render act(p.id, pickOfKept(p, name), target?.near === 'route' ? (target.stage?.depart_at ?? atIso) : atIso, { placeId: p.id })}
                {#if p.display?.maps_uri}<a class="eat__btn" href={p.display.maps_uri} target="_blank" rel="noopener noreferrer">{t('eat.map', locale)}</a
                  >{:else}<MapLink class="eat__btn" parts={[p.name, p.address ?? p.city]} build={ourMap(p)} fallback="google" changeIn="settings">{t('eat.map', locale)}</MapLink>{/if}
                <button type="button" class="eat__btn" disabled={busy !== null} data-testid="eat-edit" onclick={() => startEdit(p)}>{t('eat.edit', locale)}</button>
              </div>
              {@render noteField(p.id, name)}
            </li>
          {/each}
        </ul>
        {#if ours.some(fromOsm) && !(found.length && answer?.attribution?.length)}<p class="eat__attr">{t('stops.osm_credit', locale)}</p>{/if}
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
            {#each found as p (placeKey(p))}
              {@const kept = keptRow(p)}
              <li class="eat__row" data-testid="eat-found">
                <div class="eat__main">
                  <span class="eat__name">{p.name}</span>
                  <span class="eat__meta">{metaOf(p)}</span>
                </div>
                <div class="eat__acts">
                  {@render act(placeKey(p), pickOf(p), p.at, { found: p, key: placeKey(p) })}
                  {#if p.maps_uri}<a class="eat__btn" href={p.maps_uri} target="_blank" rel="noopener noreferrer">{t('eat.map', locale)}</a
                    >{:else}<MapLink class="eat__btn" parts={[p.name, p.address]} build={(app) => placeAppHref(p, app)} fallback="google" changeIn="settings" testid="eat-map"
                      >{t('eat.map', locale)}</MapLink
                    >{/if}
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
                {@render noteField(placeKey(p), p.name)}
              </li>
            {/each}
          </ul>
          {#if answer?.attribution?.length}
            <p class="eat__attr" data-testid="eat-attr">
              {#each answer.attribution as a, i (a.text)}{#if i > 0}{' · '}{/if}{#if a.href}<a href={a.href} target="_blank" rel="noopener noreferrer">{a.text}</a
                  >{:else}{a.text}{/if}{/each}
            </p>
          {/if}
        {/if}
      </section>
    {:else if answer?.configured}
      <p class="eat__empty">{t('eat.unavailable', locale)}</p>
    {/if}
    {/if}

    {#if mapBuild && !adding}
      <MapLink class={offline ? 'eat__search' : 'eat__search eat__search--quiet'} parts={target?.where ?? []} build={mapBuild} changeIn="settings" testid="eat-search"
        >{mapWord}</MapLink
      >
    {/if}

    {#if avoid.length > 0}
      <!-- What to avoid: said, never a map to it (review M3); each can be edited. -->
      <ul class="eat__avoid" role="list" data-testid="eat-avoid">
        {#each avoid as p (p.id)}
          <li>
            <span><span class="eat__kind" data-kind="avoid">{saidLine(p)}</span> · {ourName(p)}{#if p.note}{' · '}{p.note}{/if}</span>
            <button type="button" class="eat__btn" disabled={busy !== null} onclick={() => startEdit(p)}>{t('eat.edit', locale)}</button>
          </li>
        {/each}
      </ul>
    {/if}

    {#if adding}
      <form class="eat__form" onsubmit={savePlace} data-testid="eat-form">
        {#if editing?.google_place_id}
          <p class="eat__name">{fName}</p>
        {:else}
          <label class="eat__field"><span>{t('eat.place_name', locale)}</span><input bind:value={fName} required maxlength="200" /></label>
          <label class="eat__field"><span>{t('eat.place_address', locale)}</span><input bind:value={fAddress} maxlength="300" /></label>
        {/if}
        <label class="eat__field"><span>{t('eat.place_note', locale)}</span><input bind:value={fNote} maxlength="1000" /></label>
        <Segmented
          label={t('eat.place_kind', locale)}
          options={(['favorite', 'recommended', 'avoid'] as const).map((k) => ({ value: k, label: t(`places.kind_${k}`, locale) }))}
          bind:value={fKind}
        />
        <div class="eat__form-acts">
          {#if editing}
            <Button variant="quiet" tone="warn" onclick={removeEditing}>{t('eat.remove', locale)}</Button>
          {/if}
          <span class="eat__form-gap"></span>
          <Button variant="quiet" onclick={closeForm}>{t('eat.cancel', locale)}</Button>
          {#if !editing && fKind !== 'avoid'}
            <Button variant="secondary" type="submit" disabled={saving || !fName.trim()} onclick={() => (andPick = false)}>{t('eat.place_save', locale)}</Button>
            <Button variant="primary" type="submit" loading={saving} disabled={!fName.trim()} onclick={() => (andPick = true)}
              >{t('eat.place_save_pick', locale)}</Button
            >
          {:else}
            <Button variant="primary" type="submit" loading={saving} disabled={!editing?.google_place_id && !fName.trim()}>{t('eat.place_save', locale)}</Button>
          {/if}
        </div>
      </form>
    {:else}
      <button type="button" class="eat__more" data-testid="eat-add-place" onclick={() => (adding = true)}>{t('eat.add_place', locale)}</button>
    {/if}
  </div>
</Peek>

<style>
  @layer components {
    .eat__agreed {
      display: grid;
      gap: var(--space-2xs);
    }
    .eat__agreed-line {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-xs);
      margin: 0;
      font-size: var(--text-m);
      color: var(--heading-color);
    }
    .eat__title {
      margin: 0;
      font-family: var(--font-display);
      font-size: var(--text-xl);
      font-weight: 400;
      color: var(--heading-color);
    }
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
    /* The name and its words across the sheet, the actions under them, on a
       phone and on a desk (Neon M3): never a name squeezed beside three buttons. */
    .eat__row {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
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
    /* «Evitar» is said, not alarmed: no red outside a clash (review B4). */
    .eat__kind[data-kind='avoid'] {
      color: var(--text-muted);
      text-decoration: none;
    }
    .eat__veg {
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
    }
    .eat__veg-word {
      min-block-size: var(--touch-target);
      padding: 0;
      border: 0;
      background: none;
      color: var(--text-color);
      font: inherit;
      font-size: var(--text-s);
      cursor: pointer;
    }
    .eat__error,
    .eat__removed {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-s);
      margin: 0;
      padding: var(--space-xs) var(--space-s);
      border-radius: var(--radius-m);
      background: var(--bg-ultra-light);
      font-size: var(--text-s);
      color: var(--text-color);
    }
    .eat__form-gap {
      flex: 1;
    }
    .eat__acts {
      display: flex;
      align-items: center;
      gap: var(--space-xs);
    }
    /* `:global`: «Mapa» may be a MapLink, whose <a> this file does not own. */
    .eat :global(.eat__btn) {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-block-size: var(--field-size);
      min-inline-size: var(--field-size);
      padding-inline: var(--space-s);
      border: var(--line-hairline) solid var(--border-color-dark);
      border-radius: var(--btn-border-radius);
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
      color: var(--heading-color);
    }
    @media (hover: hover) {
      .eat :global(.eat__btn:hover:not(:disabled)) {
        border-color: var(--heading-color);
      }
    }
    .eat__note {
      grid-column: 1 / -1;
      display: flex;
      gap: var(--space-xs);
    }
    .eat__note input {
      flex: 1;
      min-inline-size: 0;
      min-block-size: var(--field-size);
      padding-inline: var(--space-s);
      border: var(--line-hairline) solid var(--border-color-dark);
      border-radius: var(--radius-m);
      background: var(--bg);
      color: var(--text-color);
      font: inherit;
      font-size: var(--text-m);
    }
    .eat__note-done {
      grid-column: 1 / -1;
      margin: 0;
      font-size: var(--text-s);
      color: var(--text-muted);
      overflow-wrap: anywhere;
    }
    .eat__done {
      font-size: var(--text-s);
      color: var(--text-muted);
      white-space: nowrap;
    }
    .eat__avoid {
      display: grid;
      margin: 0;
      padding: 0;
      list-style: none;
      font-size: var(--text-s);
      color: var(--text-muted);
    }
    .eat__avoid li {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-s);
    }
    /* «Activa la ubicación para buscar cerca de ti» (ADR-297): one line that asks when tapped. */
    .eat__locate {
      justify-self: start;
      min-block-size: var(--touch-target);
      padding: 0;
      border: 0;
      background: none;
      color: inherit;
      font: inherit;
      font-size: var(--text-s);
      text-decoration: none;
      cursor: pointer;
    }
    /* Four places to look on a phone: one row of tabs at a field's height, scrolling if it must (review B8). */
    .eat :global(.seg) {
      flex-wrap: nowrap;
      max-inline-size: 100%;
      overflow-x: auto;
      scrollbar-width: none;
    }
    .eat :global(.seg__opt) {
      min-block-size: var(--field-size);
    }
    .eat__empty {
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
    .eat__attr a {
      color: inherit;
    }
    .eat :global(.eat__search) {
      display: flex;
      align-items: center;
      justify-content: center;
      min-block-size: calc(var(--field-size) + var(--space-xs));
      padding-inline: var(--space-m);
      border-radius: var(--btn-border-radius);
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
      text-decoration: none;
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
