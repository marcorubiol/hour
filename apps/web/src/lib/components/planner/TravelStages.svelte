<script lang="ts" module>
  import { fetchJSON as fetchStages } from '$lib/api';
  import type { TravelStageRow as StageRow } from '$lib/travel-stage';

  export type StagesFeed = { stages: StageRow[]; can_edit: boolean };

  /** ONE query per trip, shared: this list and the day strip read the same
      cache entry, so a stage written here moves its bar up there. */
  export function stagesQuery(id: string) {
    return {
      queryKey: ['travel-stages', id] as const,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchStages<StagesFeed>(`/api/dates/${id}/stages`, signal),
    };
  }
</script>

<script lang="ts">
  /**
   * THE STAGES OF A TRIP · how a travel day gets from one end to the other
   * (ADR-089 P2, ADR-097).
   *
   * A travel day is `Barcelona → Sevilla` on its own row; this is what
   * happens in between, one line per stage: `8h15–10h40 TRAIN Barcelona →
   * Madrid`, `11h CAR Madrid → Sevilla`. It is optional: a trip with no
   * stages is a whole answer, and the lid says «empty» without apology.
   *
   * It is the running order's sibling, not a new thing: same place (the Day
   * view, under the strip, where a gig keeps its running order), same lid,
   * same hour column (`styles/hours.css`), same clock (`20h30`, typed and
   * read by `$lib/running-order`). A trip has no running order on purpose:
   * its day IS its stages.
   *
   * THE LEAST TYPING: a new stage asks for its hour, its mode and where it
   * goes. Where it leaves from is where the previous one arrived (or where
   * the trip starts), shown as the placeholder and stored if left alone. The
   * station, the booking reference and a note wait in the edit form.
   *
   * EACH END ITS OWN CLOCK (20261010160000): a flight leaves at 8h15 Madrid
   * time and lands at 9h40 London time, and each hour is typed and read in
   * its end's zone. The zone is said only where it is not the space's.
   *
   * THE ZONE IS KNOWN, NEVER GUESSED (Marco, 2026-10-10): each city field is
   * a `PlaceField` that offers candidates with country and zone from the
   * Worker's gazetteer (`$lib/places`), and the end takes the zone of the
   * place picked. «Valencia» is asked, not chosen. A new stage leaves in the
   * zone the stage before it arrived in (the same place, so the same clock).
   * Not picking is allowed and said: that end reads on the space's clock. A
   * place outside the gazetteer can still get its zone by hand in the edit
   * form.
   *
   * AN END CAN BE ONE OF THE SPACE'S VENUES (Marco, 2026-10-10), picked in
   * the same list, first: the stage links it (`*_venue_id`), its name is the
   * stage's place and its zone is the venue's. A hotel is a town picked for
   * the zone and its name written in the place field. When the day holds a
   * show, the new stage's destination OFFERS that show's venue on focus.
   */
  import type { Snippet } from 'svelte';
  import { createMutation, createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { mutateJSON } from '$lib/api';
  import { invalidateDateFeeds } from '$lib/date';
  import { t, type Locale } from '$lib/i18n';
  import { addToast } from '../Toast.svelte';
  import PlaceField from './PlaceField.svelte';
  import TripLeg from '../TripLeg.svelte';
  import TripStops from '../TripStops.svelte';
  import TripTickets from '../TripTickets.svelte';
  import { dayKeyInTz } from '$lib/planner';
  import { meQueryOptions, teamQueryOptions } from '$lib/nav-queries';
  import { viewerTimeZone } from '$lib/datetime';
  import { reveal } from '$lib/reveal';
  import type { PickedPlace } from '$lib/places';
  import { clockText, dayOf, endFor, instantFor, parseClock } from '$lib/running-order';
  import {
    TRANSPORT_MODES,
    chainedFrom,
    legRoute,
    storedZone,
    zoneNote,
    type StageInput,
    type TransportMode,
    type TravelStageRow,
  } from '$lib/travel-stage';

  interface Props {
    /** The travel day (`date.id`). */
    id: string;
    /** The day being looked at, `YYYY-MM-DD`: where a typed hour lands. */
    dayIso: string;
    /** The space's clock: what an end without a zone of its own means. */
    tz: string;
    locale: Locale;
    /** Where the trip starts: what the first stage leaves from. */
    origin?: string | null;
    /** The space's country (ISO-2): its places are listed first. */
    spaceCountry?: string | null;
    /** The trip's space: its venues are offered first. */
    workspaceId?: string | null;
    /** Tonight's venue, offered as where the new stage arrives. */
    suggestVenue?: { venueId: string; name: string } | null;
    /** Whose stages these are, when the day holds more than one list. */
    name?: string | null;
    /** Draw the stages, write none (the Day shows; the trip's pase writes, ADR-233). */
    readonly?: boolean;
    /** Who goes (person ids): who may hang their ticket, and whom production picks (G4). */
    going?: readonly string[];
    /** Quiet action rendered beside «+ leg» in the add row (e.g. «+ departure time»). */
    extraAdd?: Snippet;
    /** Rendered inside the dark grown card (`focus`) vs paper (`paper`). */
    surface?: 'paper' | 'focus';
  }

  let {
    id,
    dayIso,
    tz,
    locale,
    origin = null,
    spaceCountry = null,
    workspaceId = null,
    suggestVenue = null,
    name = null,
    readonly = false,
    going = [],
    extraAdd,
    surface = 'paper',
  }: Props = $props();
  let onFocus = $derived(surface === 'focus');

  const queryClient = useQueryClient();
  const queryKey = $derived(['travel-stages', id] as const);

  type Feed = StagesFeed;
  const feedStore = ownedStore(() => stagesQuery(id));
  const feed = createQuery(feedStore);

  /** Every IANA name this browser knows: the edit form's list for a zone
      typed by hand. Empty where the API is missing; the RPC still checks. */
  const ZONES: readonly string[] =
    typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [];
  const departZoneOf = (s: Pick<TravelStageRow, 'depart_tz'>) => s.depart_tz ?? tz;
  const arriveZoneOf = (s: Pick<TravelStageRow, 'arrive_tz'>) => s.arrive_tz ?? tz;

  let stages = $derived($feed.data?.stages ?? []);
  /** Tonight's venue is offered until a stage already arrives there. */
  let offer = $derived(
    suggestVenue && !stages.some((st) => st.to_venue_id === suggestVenue.venueId) ? suggestVenue : null,
  );
  /** The countries this trip already goes through: listed first among the
      candidates (an order, never a choice). */
  let prefer = $derived([
    ...new Set(
      [spaceCountry, ...stages.flatMap((s) => [s.from_country, s.to_country])]
        .map((c) => c?.toUpperCase())
        .filter((c): c is string => Boolean(c)),
    ),
  ]);
  let canEdit = $derived(!readonly && ($feed.data?.can_edit ?? false));

  /* THE TICKETS (G4, ADR-291): under each leg, whose each one is. Who goes
     hangs theirs; whoever edits the trip, anyone's (and takes any off). */
  const meQuery = createQuery(meQueryOptions());
  let me = $derived($meQuery.data?.person_id ?? null);
  const teamQuery = createQuery(ownedStore(() => teamQueryOptions(workspaceId ? [workspaceId] : [])));
  let names = $derived(new Map(($teamQuery.data?.items ?? []).map((m) => [m.person_id, m.full_name] as [string, string])));
  let production = $derived($feed.data?.can_edit ?? false);
  let ticketsAdd = $derived(!readonly && (production || Boolean(me && going.includes(me))));

  const modeWord = (m: string) => t(`planner.mode_${m}`, locale);
  const viewerTz = viewerTimeZone();

  // ── Writing: every call answers with the whole list ───────────────────
  type Write =
    | { op: 'create'; body: StageInput }
    | { op: 'update'; stageId: string; body: StageInput }
    | { op: 'delete'; stageId: string };

  const save = createMutation({
    mutationFn: (w: Write) =>
      w.op === 'create'
        ? mutateJSON<{ stages: TravelStageRow[] }>('POST', `/api/dates/${id}/stages`, w.body)
        : w.op === 'update'
          ? mutateJSON<{ stages: TravelStageRow[] }>(
              'PUT',
              `/api/dates/${id}/stages/${w.stageId}`,
              w.body,
            )
          : mutateJSON<{ stages: TravelStageRow[] }>('DELETE', `/api/dates/${id}/stages/${w.stageId}`),
    onSuccess: (res) => {
      if (res) queryClient.setQueryData<Feed>(queryKey, (prev) => ({
        stages: res.stages,
        can_edit: prev?.can_edit ?? true,
      }));
      // The pulse's feed embeds the stages (ADR-146): the rail, «Lo
      // siguiente» and Ahora read the new hour.
      void queryClient.invalidateQueries({ queryKey: ['pulse-dates'] });
      // The trip takes its hours from its legs (P6): the Planner's feeds
      // and the trip's pase read the new start and end.
      invalidateDateFeeds(queryClient);
      void queryClient.invalidateQueries({ queryKey: ['date', id] });
    },
    onError: () => {
      addToast({ tone: 'danger', message: t('planner.trip_save_error', locale) });
    },
  });
  let pending = $derived($save.isPending);

  async function write(w: Write): Promise<boolean> {
    try {
      await $save.mutateAsync(w);
      return true;
    } catch {
      return false;
    }
  }

  /** The departures already on the list: the night rule reads them. */
  let departures = $derived(
    stages.filter((s) => s.depart_at).map((s) => ({ at: s.depart_at as string })),
  );

  let open = $state(true);

  /* A TRIP WITHOUT LEGS SHOWS WHERE TO PUT THEM (Neon M8): the new trip
     opens itself, and its first leg's row comes into view instead of
     waiting under the pase's «Falta». Once, on arrival. */
  let addRow = $state<HTMLElement | null>(null);
  let broughtUp = false;
  $effect(() => {
    if (broughtUp || !addRow || !$feed.isSuccess || stages.length > 0) return;
    broughtUp = true;
    addRow.scrollIntoView({ block: 'center', behavior: 'smooth' });
  });

  // ── Adding: an hour, a mode, where it goes. ───────────────────────────
  /* BEHIND «+ TRAMO» (ADR-319): the form is not there at rest; an hour
     placeholder («8h15») read as a real one. A touch opens it. */
  let adding = $state(false);
  let aClock = $state('');
  /** The arrival, in the same row (P6): a train is typed once, whole. */
  let aArrive = $state('');
  let aMode = $state<TransportMode>('train');
  let aFrom = $state('');
  let aTo = $state('');
  let aFromPick = $state<PickedPlace | null>(null);
  let aToPick = $state<PickedPlace | null>(null);
  let aBad = $state(false);
  /** A new stage's two clocks: where it leaves is the place picked, else
      the clock the stage before it arrived in (the same place), else the
      space's; where it arrives is the place picked, else the space's. */
  function zonesOf(fromPick: PickedPlace | null, chainTz: string | null, toPick: PickedPlace | null) {
    const depart = fromPick ? (fromPick.tz ?? tz) : (chainTz ?? tz);
    return {
      depart,
      arrive: toPick?.tz ?? depart,
    };
  }

  /**
   * Where a new stage lands, what it leaves from and in which clocks. When an
   * overnight leg already arrived on a later day (`llega 6h15 +1`), an empty
   * hour takes that exact arrival instant, and a later clock typed for the
   * connection (`6h30`) stays on that arrival day instead of jumping 24h back.
   */
  function baseDayForClock(clock: { h: number; m: number }, zone: string): string {
    const last = stages.at(-1);
    if (!last?.arrive_at) return dayIso;
    const arrDay = dayOf(last.arrive_at, zone);
    if (arrDay <= dayIso) return dayIso;
    const arrClock = parseClock(clockText(last.arrive_at, zone));
    if (arrClock && clock.h * 60 + clock.m >= arrClock.h * 60 + arrClock.m) return arrDay;
    return dayIso;
  }

  function placeNew(clock: { h: number; m: number } | null, directDepartAt: string | null = null) {
    if (directDepartAt) {
      const chain = chainedFrom(stages, origin, directDepartAt);
      const zones = zonesOf(aFromPick, chain.tz, aToPick);
      return { chain, zones, depart_at: directDepartAt };
    }
    const d0 = clock ? baseDayForClock(clock, tz) : dayIso;
    let chain = chainedFrom(stages, origin, clock ? instantFor(d0, clock, tz, d0 === dayIso ? departures : []) : null);
    let zones = zonesOf(aFromPick, chain.tz, aToPick);
    const d1 = clock ? baseDayForClock(clock, zones.depart) : dayIso;
    let depart_at = clock ? instantFor(d1, clock, zones.depart, d1 === dayIso ? departures : []) : null;
    if (clock && zones.depart !== tz) {
      chain = chainedFrom(stages, origin, depart_at);
      zones = zonesOf(aFromPick, chain.tz, aToPick);
      const d2 = baseDayForClock(clock, zones.depart);
      depart_at = instantFor(d2, clock, zones.depart, d2 === dayIso ? departures : []);
    }
    return { chain, zones, depart_at };
  }

  /** The hour a new stage suggests: when the last one arrives, else the
      shape of an hour («8h15»). A suggestion only: an empty hour is stored
      as none, and the stage goes at the end. */
  let clockHint = $derived.by(() => {
    const last = stages.at(-1);
    if (last?.arrive_at) return clockText(last.arrive_at, arriveZoneOf(last));
    if (last?.depart_at) return clockText(last.depart_at, departZoneOf(last));
    return '8h15';
  });

  /** Where the new stage leaves from, following the hour being typed. */
  let chain = $derived.by(() => {
    const raw = aClock.trim();
    const c = raw ? parseClock(raw) : null;
    return placeNew(c, !raw ? (stages.at(-1)?.arrive_at ?? null) : null).chain;
  });

  async function add(e: SubmitEvent) {
    e.preventDefault();
    if (pending) return;
    // AN EMPTY HOUR TAKES THE CHAIN (P6): the stage leaves at the exact
    // instant the one before it arrives (`+1` overnight preserved).
    const rawClock = aClock.trim();
    const chainArriveAt = !rawClock ? (stages.at(-1)?.arrive_at ?? null) : null;
    const typed = rawClock || (chainArriveAt ? clockHint : '');
    const clock = typed ? parseClock(typed) : null;
    const arriveTyped = aArrive.trim();
    const arriveClock = arriveTyped ? parseClock(arriveTyped) : null;
    aBad = (typed !== '' && clock === null) || (arriveTyped !== '' && arriveClock === null);
    if (aBad) return;
    const fromTyped = aFrom.trim();
    const { chain, zones, depart_at } = placeNew(clock, chainArriveAt);
    const arrive_at = arriveClock
      ? depart_at
        ? endFor(depart_at, arriveClock, zones.arrive)
        : instantFor(dayIso, arriveClock, zones.arrive, departures)
      : null;
    if ((clock && !depart_at) || (arriveClock && !arrive_at)) {
      aBad = true;
      return;
    }
    /* A PLACE, NOT A CITY (P6): what is typed and not picked from the list
       is a station, a hotel, a door («Sants», «Hotel Sauce»), and is kept
       as the place; a town picked from the list is the city, with its
       country and its clock. */
    const toTyped = aTo.trim();
    const body: StageInput = {
      mode: aMode,
      from_city: fromTyped ? (aFromPick ? fromTyped : null) : chain.city,
      from_country: fromTyped ? (aFromPick?.country ?? null) : chain.country,
      from_place: fromTyped ? (aFromPick ? (aFromPick.place ?? null) : fromTyped) : chain.place,
      to_city: toTyped && aToPick ? toTyped : null,
      to_country: aToPick?.country ?? null,
      to_place: toTyped && !aToPick ? toTyped : (aToPick?.place ?? null),
      from_venue_id: fromTyped ? (aFromPick?.venueId ?? null) : chain.venueId,
      to_venue_id: aToPick?.venueId ?? null,
      depart_at,
      arrive_at,
      depart_tz: storedZone(zones.depart, tz),
      arrive_tz: storedZone(zones.arrive, tz),
      driver_person_id: null,
      driver_name: null,
      reference: null,
      notes: null,
    };
    if (await write({ op: 'create', body })) {
      aClock = '';
      aArrive = '';
      aFrom = '';
      aTo = '';
      aFromPick = null;
      aToPick = null;
      adding = false;
    }
  }

  // ── Editing one stage: the row becomes its form. ──────────────────────
  let editing = $state<string | null>(null);
  let e = $state({
    depart: '',
    arrive: '',
    mode: 'train' as TransportMode,
    fromCity: '',
    fromPlace: '',
    toCity: '',
    toPlace: '',
    driverPersonId: null as string | null,
    driverName: '',
    reference: '',
    notes: '',
    departTz: '',
    arriveTz: '',
  });
  let eBad = $state(false);
  let eBadZone = $state(false);
  /** What an empty zone field means: the guess, shown as its placeholder. */
  /** The places picked for the two ends of the stage being edited. */
  let eFromPick = $state<PickedPlace | null>(null);
  let eToPick = $state<PickedPlace | null>(null);

  /** An end with a country was picked: it comes back as that pick. */
  function pickOf(
    city: string | null,
    place: string | null,
    country: string | null,
    zone: string | null,
    venueId: string | null,
  ): PickedPlace | null {
    if (venueId) return { city: city ?? place ?? '', place, country, tz: zone ?? tz, venueId };
    return city && country ? { city, place, country, tz: zone ?? tz } : null;
  }

  function startEdit(s: TravelStageRow) {
    editing = s.id;
    e = {
      depart: s.depart_at ? clockText(s.depart_at, departZoneOf(s)) : '',
      arrive: s.arrive_at ? clockText(s.arrive_at, arriveZoneOf(s)) : '',
      mode: s.mode,
      fromCity: s.from_city ?? '',
      fromPlace: s.from_place ?? '',
      toCity: s.to_city ?? '',
      toPlace: s.to_place ?? '',
      driverPersonId: s.driver_person_id ?? null,
      driverName: s.driver_name ?? '',
      reference: s.reference ?? '',
      notes: s.notes ?? '',
      departTz: s.from_country || s.from_venue_id ? '' : (s.depart_tz ?? ''),
      arriveTz: s.to_country || s.to_venue_id ? '' : (s.arrive_tz ?? ''),
    };
    eFromPick = pickOf(s.from_city, s.from_place, s.from_country, s.depart_tz, s.from_venue_id);
    eToPick = pickOf(s.to_city, s.to_place, s.to_country, s.arrive_tz, s.to_venue_id);
    eBad = false;
    eBadZone = false;
  }

  function cancelEdit() {
    editing = null;
  }

  async function commitEdit(ev: SubmitEvent) {
    ev.preventDefault();
    const prev = stages.find((s) => s.id === editing);
    if (!prev || pending) return;
    const dClock = e.depart.trim() ? parseClock(e.depart) : null;
    const aClockE = e.arrive.trim() ? parseClock(e.arrive) : null;
    eBad = (e.depart.trim() !== '' && dClock === null) || (e.arrive.trim() !== '' && aClockE === null);
    // The pick says the zone; without one, a zone typed by hand; without
    // that, the space's clock.
    const dz = eFromPick ? (eFromPick.tz ?? tz) : e.departTz.trim() || tz;
    const az = eToPick ? (eToPick.tz ?? tz) : e.arriveTz.trim() || tz;
    // A zone the browser does not know is refused here, before the RPC does.
    eBadZone =
      ZONES.length > 0 && ((dz !== tz && !ZONES.includes(dz)) || (az !== tz && !ZONES.includes(az)));
    if (eBad || eBadZone) return;
    // An untouched hour in an untouched zone keeps its instant (a 0h30
    // arrival that already ran past midnight stays tomorrow); a new hour, or
    // the same hour in another clock, is placed like a new one.
    const keeps = (iso: string | null, c: { h: number; m: number } | null, was: string, now: string) => {
      if (!iso || !c || was !== now) return false;
      const w = parseClock(clockText(iso, now));
      return w !== null && w.h === c.h && w.m === c.m;
    };
    const others = departures.filter((d) => d.at !== prev.depart_at);
    const depart_at = !dClock
      ? null
      : keeps(prev.depart_at, dClock, departZoneOf(prev), dz)
        ? prev.depart_at
        : instantFor(dayIso, dClock, dz, others);
    const arrive_at = !aClockE
      ? null
      : keeps(prev.arrive_at, aClockE, arriveZoneOf(prev), az) &&
          (!depart_at || new Date(prev.arrive_at as string) >= new Date(depart_at))
        ? prev.arrive_at
        : depart_at
          ? endFor(depart_at, aClockE, az)
          : instantFor(dayIso, aClockE, az, others);
    if ((dClock && !depart_at) || (aClockE && !arrive_at)) {
      eBad = true;
      return;
    }
    const body: StageInput = {
      mode: e.mode,
      from_city: e.fromCity.trim() || null,
      from_country: eFromPick?.country ?? null,
      from_place: e.fromPlace.trim() || null,
      to_city: e.toCity.trim() || null,
      to_country: eToPick?.country ?? null,
      from_venue_id: eFromPick?.venueId ?? null,
      to_venue_id: eToPick?.venueId ?? null,
      to_place: e.toPlace.trim() || null,
      depart_at,
      arrive_at,
      depart_tz: storedZone(dz, tz),
      arrive_tz: storedZone(az, tz),
      driver_person_id: e.driverPersonId,
      driver_name: e.driverName.trim() || null,
      reference: e.reference.trim() || null,
      notes: e.notes.trim() || null,
    };
    if (await write({ op: 'update', stageId: prev.id, body })) editing = null;
  }

  async function remove() {
    if (!editing || pending) return;
    if (await write({ op: 'delete', stageId: editing })) editing = null;
  }

  function onEditKey(ev: KeyboardEvent) {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      ev.stopPropagation();
      cancelEdit();
    }
  }

  /** Esc in a leg being typed empties nothing and closes nothing (Neon B5):
      the vistazo stays, the leg stays, the focus leaves the field. */
  function onAddKey(ev: KeyboardEvent) {
    if (ev.key !== 'Escape') return;
    if (!(aClock.trim() || aArrive.trim() || aFrom.trim() || aTo.trim())) return;
    ev.preventDefault();
    ev.stopPropagation();
    (ev.target as HTMLElement | null)?.blur?.();
  }

  /** Focus the first field of a row the moment it becomes a form. */
  function focusFirst(node: HTMLElement) {
    node.querySelector<HTMLInputElement>('input')?.select();
  }

  /** The leg's own words for its edit button: the places (`legRoute`). */
  function route(s: TravelStageRow): string | null {
    return legRoute(s);
  }

  /** The faint line: the cities when the line said places and they say
      something more (two cities), the booking reference, the note. Only what
      somebody wrote. */
  function gloss(s: TravelStageRow): string | null {
    const parts: string[] = [];
    const cities = s.from_city && s.to_city && s.from_city.trim().toLowerCase() !== s.to_city.trim().toLowerCase() && (s.from_place || s.to_place) ? `${s.from_city} → ${s.to_city}` : null;
    if (cities) parts.push(cities);
    if (s.reference) parts.push(s.reference);
    if (s.notes) parts.push(s.notes);
    return parts.length ? parts.join(' · ') : null;
  }

  let zoneListId = $derived(`ts-zones-${id}`);

  let lidWord = $derived(
    name ? `${t('planner.trip_title', locale)} · ${name}` : t('planner.trip_title', locale),
  );
</script>

<!-- Empty and not yours to write: no lid (ADR-154). -->
{#if canEdit || stages.length > 0 || $feed.isPending || $feed.isError}
<section class="hours ts" class:ts--focus={onFocus} aria-busy={$feed.isPending}>
  {#if !onFocus}
  <button type="button" class="lid" aria-expanded={open} onclick={() => (open = !open)}>
    <span class="lid__w">{lidWord}</span>
    <span class="lid__n"
      >{stages.length === 0 ? t('planner.lid_empty', locale) : stages.length}<span class="lid__sign" aria-hidden="true">{open ? '▴' : '▾'}</span></span
    >
  </button>
  {/if}

  {#if open || onFocus}
    <ol class="hours__list">
      {#each stages as s (s.id)}
        {@const zn = zoneNote(s, tz)}
        {#if editing === s.id}
          <li class="hours__row hours__row--edit">
            <form class="hours__form" onsubmit={commitEdit} use:focusFirst>
              <span class="hours__at hours__at--edit">
                <input
                  class="hours__in hours__in--clock"
                  aria-label={t('planner.trip_depart', locale)}
                  aria-invalid={eBad}
                  placeholder="8h15"
                  inputmode="numeric"
                  autocomplete="off"
                  bind:value={e.depart}
                  onkeydown={onEditKey}
                  disabled={pending}
                />
                <span class="hours__dash" aria-hidden="true">–</span>
                <input
                  class="hours__in hours__in--clock"
                  aria-label={t('planner.trip_arrive', locale)}
                  placeholder={t('planner.ro_until', locale)}
                  inputmode="numeric"
                  autocomplete="off"
                  bind:value={e.arrive}
                  onkeydown={onEditKey}
                  disabled={pending}
                />
              </span>
              <span class="hours__body">
                <span class="ts__grid">
                  <select
                    class="hours__in ts__mode"
                    aria-label={t('planner.trip_mode', locale)}
                    bind:value={e.mode}
                    onkeydown={onEditKey}
                    disabled={pending}
                  >
                    {#each TRANSPORT_MODES as m (m)}<option value={m}>{modeWord(m)}</option>{/each}
                  </select>
                  <PlaceField
                    bind:value={e.fromCity}
                    bind:picked={eFromPick}
                    label={t('planner.trip_from', locale)}
                    placeholder={t('planner.trip_from_ph', locale)}
                    {prefer}
                    spaceTz={tz}
                    {locale}
                    {workspaceId}
                    onkeydown={onEditKey}
                    onpick={(p) => (e.fromPlace = p.place ?? e.fromPlace)}
                    disabled={pending}
                  />
                  <span class="hours__dash" aria-hidden="true">→</span>
                  <PlaceField
                    bind:value={e.toCity}
                    bind:picked={eToPick}
                    label={t('planner.trip_to', locale)}
                    placeholder={t('planner.trip_to_ph', locale)}
                    {prefer}
                    spaceTz={tz}
                    {locale}
                    {workspaceId}
                    onkeydown={onEditKey}
                    onpick={(p) => (e.toPlace = p.place ?? e.toPlace)}
                    disabled={pending}
                  />
                  <span class="ts__gap" aria-hidden="true"></span>
                  <input
                    class="hours__in hours__in--notes"
                    aria-label={t('planner.trip_from_place', locale)}
                    placeholder={t('planner.trip_place_ph', locale)}
                    autocomplete="off"
                    bind:value={e.fromPlace}
                    onkeydown={onEditKey}
                    disabled={pending}
                  />
                  <span class="hours__dash" aria-hidden="true">→</span>
                  <input
                    class="hours__in hours__in--notes"
                    aria-label={t('planner.trip_to_place', locale)}
                    placeholder={t('planner.trip_place_ph', locale)}
                    autocomplete="off"
                    bind:value={e.toPlace}
                    onkeydown={onEditKey}
                    disabled={pending}
                  />
                  <span class="ts__gap" aria-hidden="true"></span>
                  <input
                    class="hours__in hours__in--notes"
                    aria-label={t('planner.trip_reference', locale)}
                    placeholder={t('planner.trip_reference_ph', locale)}
                    autocomplete="off"
                    bind:value={e.reference}
                    onkeydown={onEditKey}
                    disabled={pending}
                  />
                  <span class="ts__gap" aria-hidden="true"></span>
                  <input
                    class="hours__in hours__in--notes ts__note"
                    aria-label={t('planner.ro_notes', locale)}
                    placeholder={t('planner.ro_notes_ph', locale)}
                    autocomplete="off"
                    bind:value={e.notes}
                    onkeydown={onEditKey}
                    disabled={pending}
                  />
                  <span class="ts__gap" aria-hidden="true"></span>
                  <input
                    class="hours__in hours__in--notes ts__driver"
                    aria-label={t('planner.trip_driver', locale)}
                    placeholder={t('planner.trip_driver_ph', locale)}
                    autocomplete="off"
                    bind:value={e.driverName}
                    onkeydown={onEditKey}
                    disabled={pending}
                  />
                  <!-- A ZONE BY HAND, only for an end without a picked place (a
                       village outside the gazetteer): a pick already says its
                       zone under the city. Empty = the space's clock. -->
                  {#if !eFromPick || !eToPick}
                    <span class="ts__gap" aria-hidden="true"></span>
                    {#if eFromPick}<span></span>{:else}
                      <input
                        class="hours__in hours__in--notes"
                        aria-label={t('planner.trip_depart_tz', locale)}
                        aria-invalid={eBadZone}
                        placeholder={t('planner.trip_zone_ph', locale, { zone: tz })}
                        list={zoneListId}
                        autocomplete="off"
                        bind:value={e.departTz}
                        onkeydown={onEditKey}
                        disabled={pending}
                      />
                    {/if}
                    <span class="hours__dash" aria-hidden="true">{eFromPick || eToPick ? '' : '→'}</span>
                    {#if eToPick}<span></span>{:else}
                      <input
                        class="hours__in hours__in--notes"
                        aria-label={t('planner.trip_arrive_tz', locale)}
                        aria-invalid={eBadZone}
                        placeholder={t('planner.trip_zone_ph', locale, { zone: tz })}
                        list={zoneListId}
                        autocomplete="off"
                        bind:value={e.arriveTz}
                        onkeydown={onEditKey}
                        disabled={pending}
                      />
                    {/if}
                  {/if}
                </span>
              </span>
              <span class="hours__acts">
                <button type="submit" class="hours__act" disabled={pending}>{t('planner.ro_save', locale)}</button>
                <button type="button" class="hours__act" onclick={cancelEdit} disabled={pending}
                  >{t('planner.ro_cancel', locale)}</button
                >
                <button type="button" class="hours__act hours__act--quiet" onclick={remove} disabled={pending}
                  >{t('planner.ro_remove', locale)}</button
                >
              </span>
            </form>
          </li>
        {:else}
          {@const r = route(s)}
          {@const g = gloss(s)}
          <li class="hours__row" data-mode={s.mode}>
            <svelte:element
              this={canEdit ? 'button' : 'div'}
              class="hours__line"
              {...canEdit
                ? {
                    type: 'button',
                    'aria-label': t('planner.trip_edit', locale, {
                      stage: r ?? modeWord(s.mode),
                    }),
                    onclick: () => startEdit(s),
                  }
                : {}}
            >
              <!-- The one shape of a leg (S3, `TripLeg`): the hour it leaves
                   in the column, then mode, «sitio → sitio», «llega». -->
              <span class="hours__at"
                >{#if s.depart_at}{clockText(s.depart_at, departZoneOf(s))}{/if}{#if zn}<span class="hours__n ts__zone" title={t('planner.trip_zone_note', locale)}
                    >{zn}</span
                  >{/if}</span
              >
              <span class="hours__body">
                <span class="hours__w"><TripLeg leg={s} {tz} {viewerTz} {locale} time={false} /></span>
                {#if s.driver_name || (s.driver_person_id && names.get(s.driver_person_id))}<span class="hours__n">{t('planner.trip_drives', locale, { name: s.driver_name || names.get(s.driver_person_id!) || '' })}</span>{/if}
                {#if g}<span class="hours__n">{g}</span>{/if}
              </span>
            </svelte:element>
            {#if (s.tickets?.length ?? 0) > 0 || ticketsAdd}
              <div class="ts__tickets">
                <TripTickets
                  stageId={s.id}
                  tickets={s.tickets}
                  {me}
                  {names}
                  {workspaceId}
                  day={s.depart_at ? dayKeyInTz(s.depart_at, departZoneOf(s)) : dayIso}
                  canAdd={ticketsAdd}
                  {production}
                  {going}
                  removable={!readonly}
                  {locale}
                />
              </div>
            {/if}
            {#if (s.stops?.length ?? 0) > 0}
              <!-- ADR-293: the leg's stops, «Parada: Casa Pepe · la puso Anouk». -->
              <div class="ts__tickets">
                <TripStops stops={s.stops} {workspaceId} {names} {me} edits={production && !readonly} tz={departZoneOf(s)} {viewerTz} city={s.to_city} {locale} />
              </div>
            {/if}
          </li>
        {/if}
      {/each}

      {#if canEdit}
        <li class="hours__row hours__row--add" class:ts__row--idle={!adding} bind:this={addRow}>
          {#if !adding}
          <span class="ts__add-row">
            {#if extraAdd}{@render extraAdd()}{/if}
            <button type="button" class="ts__add-open hit" onclick={() => (adding = true)} data-testid="trip-add-leg">{t('ficha.add_leg', locale)}</button>
          </span>
          {:else}
          <form class="hours__form" onsubmit={add} use:focusFirst {@attach reveal}>
            <span class="hours__at hours__at--edit">
              <input
                class="hours__in hours__in--clock"
                aria-label={t('planner.trip_depart', locale)}
                aria-invalid={aBad}
                placeholder={clockHint}
                inputmode="numeric"
                autocomplete="off"
                bind:value={aClock}
                onkeydown={onAddKey}
                disabled={pending}
              />
              <span class="hours__dash" aria-hidden="true">–</span>
              <input
                class="hours__in hours__in--clock"
                aria-label={t('planner.trip_arrive', locale)}
                aria-invalid={aBad}
                placeholder={t('planner.trip_arrive_ph', locale)}
                inputmode="numeric"
                autocomplete="off"
                bind:value={aArrive}
                onkeydown={onAddKey}
                disabled={pending}
              />
            </span>
            <span class="hours__body">
              <span class="ts__grid">
                <select
                  class="hours__in ts__mode"
                  aria-label={t('planner.trip_mode', locale)}
                  bind:value={aMode}
                  onkeydown={onAddKey}
                  disabled={pending}
                >
                  {#each TRANSPORT_MODES as m (m)}<option value={m}>{modeWord(m)}</option>{/each}
                </select>
                <!-- Empty = where the stage before it arrived (the placeholder). -->
                <PlaceField
                  bind:value={aFrom}
                  bind:picked={aFromPick}
                  onkeydown={onAddKey}
                  label={t('planner.trip_from', locale)}
                  placeholder={chain.place || chain.city || t('planner.trip_from_ph', locale)}
                  {prefer}
                  spaceTz={tz}
                  {locale}
                  {workspaceId}
                  disabled={pending}
                />
                <span class="hours__dash" aria-hidden="true">→</span>
                <PlaceField
                  bind:value={aTo}
                  bind:picked={aToPick}
                  onkeydown={onAddKey}
                  label={t('planner.trip_to', locale)}
                  placeholder={offer
                    ? t('planner.trip_to_suggest', locale, { venue: offer.name })
                    : t('planner.trip_to_ph', locale)}
                  {prefer}
                  spaceTz={tz}
                  {locale}
                  {workspaceId}
                  suggest={offer}
                  disabled={pending}
                />
              </span>
            </span>
            <span class="hours__acts">
              <button type="submit" class="hours__act" disabled={pending || !aTo.trim()}
                >{t('planner.ro_add', locale)}</button
              >
              <button
                type="button"
                class="hours__act hours__act--quiet"
                onclick={() => {
                  adding = false;
                  aBad = false;
                }}
                disabled={pending}>{t('planner.ro_cancel', locale)}</button
              >
            </span>
          </form>
          {/if}
        </li>
      {:else if stages.length === 0 && !$feed.isPending}
        <li class="hours__row hours__row--empty">{t('planner.trip_empty', locale)}</li>
      {/if}
    </ol>
    {#if aBad || eBad}<p class="hours__hint" role="status">{t('planner.ro_bad_clock', locale)}</p>{/if}
    {#if eBadZone}<p class="hours__hint" role="status">{t('planner.trip_bad_zone', locale)}</p>{/if}
    {#if editing}
      <datalist id={zoneListId}>
        {#each ZONES as z (z)}<option value={z}></option>{/each}
      </datalist>
    {/if}
  {/if}
</section>
{/if}

<style>
  @layer components {
    .ts__add-row {
      grid-column: 1 / -1;
      display: inline-flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-xs) var(--space-l);
    }
    /* «+ tramo»: the empty thing in its place, in grey (ADR-319). */
    .ts__add-open {
      appearance: none;
      padding: 0;
      border: 0;
      background: none;
      color: var(--text-muted);
      font: inherit;
      font-size: var(--text-s);
      text-align: start;
      cursor: pointer;
    }
    .ts__add-open:hover {
      color: var(--text-color);
    }
    /* A leg's tickets (G4), under its words, in the moment's column. */
    .ts__tickets {
      grid-column: 2 / -1;
      padding-block-end: var(--space-xs);
    }
    /* The list (columns, rows, fields, verbs) is `styles/hours.css`, the
       running order's. Only the route is the trip's own.
       ONE MODE WIDTH, PASSED TO BOTH: the read row's mode word takes it
       through the list's own contract (`--hours-k`), the form's select and
       empty cells take it as their column, so the cities start at the same x
       whether a line is being read or written. */
    .ts {
      --ts-mode: 4.25rem;
      --hours-k: var(--ts-mode);
    }
    /* The form's body: mode · from · arrow · to, one grid for every line of
       it (the route, the stations, the reference and the note), so each
       field sits under the one it belongs to by construction. */
    .ts__grid {
      display: grid;
      grid-template-columns: var(--ts-mode) minmax(0, 1fr) auto minmax(0, 1fr);
      column-gap: var(--space-2xs);
      row-gap: var(--space-2xs);
      align-items: baseline;
    }
    .ts__mode {
      cursor: pointer;
    }
    .ts__driver {
      grid-column: 2 / -1;
    }
    /* «9h – llega»: the two hours of a leg are two fields, apart (Neon M8). */
    .ts .hours__at--edit .hours__dash {
      margin-inline: var(--space-2xs);
    }
    /* The zone, under the hours it qualifies: only when an end is not on the
       space's clock. */
    .ts .hours__at .ts__zone {
      display: block;
      padding-inline-start: 0;
    }
    /* The faint line (stations, reference, note) starts under the cities,
       not under the mode word: it glosses the route. */
    .ts .hours__n {
      padding-inline-start: calc(var(--ts-mode) + var(--space-2xs));
    }
    /* A narrow host: the mode takes its own line and the route keeps its
       pair under it; the empty mode cells go, and the note keeps the right
       column it has on a wide screen. */
    @container (max-width: 30rem) {
      /* The list, not `.ts`: a container never matches its own query. */
      .hours__list {
        --hours-k: auto;
      }
      .ts__grid {
        grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
      }
      .ts__mode {
        grid-column: 1 / -1;
        justify-self: start;
        inline-size: var(--ts-mode);
      }
      .ts__gap {
        display: none;
      }
      .ts__note {
        grid-column: 3;
      }
      .ts__driver {
        grid-column: 1 / -1;
      }
      .ts .hours__n {
        padding-inline-start: 0;
      }
    }

    /* Dark grown-card surface (`surface="focus"`) */
    .ts--focus {
      --leg-faint: var(--surface-focus-muted);
      padding-block-start: var(--space-s);
      border-block-start: var(--line-hairline) solid var(--surface-focus-rule);
      color: var(--surface-focus-ink);
    }
    .ts--focus .hours__row {
      border-block-end-color: var(--surface-focus-rule);
    }
    .ts--focus .hours__at,
    .ts--focus .hours__n {
      color: var(--surface-focus-muted);
    }
    .ts--focus .hours__w,
    .ts--focus .hours__act {
      color: var(--surface-focus-ink);
    }
    .ts--focus .hours__act--quiet,
    .ts--focus .hours__add-btn {
      color: var(--surface-focus-muted);
    }
    .ts--focus .hours__line:hover {
      background: var(--surface-focus-row-hover);
      border-radius: var(--btn-border-radius);
    }
    .ts--focus .ts__row--idle {
      display: block;
      grid-column: 1 / -1;
      padding-block: var(--space-xs);
      border-block-start: 0;
    }
    .ts--focus .ts__add-open {
      color: var(--surface-focus-muted);
    }
    .ts--focus .ts__add-open:hover {
      color: var(--surface-focus-ink);
    }
    .ts--focus .hours__row--edit,
    .ts--focus .hours__row--add:not(.ts__row--idle) {
      display: block;
      grid-column: 1 / -1;
      margin-block: var(--space-xs);
      padding: var(--space-s) var(--space-m);
      border: var(--line-hairline) solid var(--surface-focus-rule);
      border-radius: var(--radius-m);
      background: var(--surface-focus-act);
    }
    .ts--focus .hours__row--edit .hours__form,
    .ts--focus .hours__row--add:not(.ts__row--idle) .hours__form {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-s);
      padding: 0;
    }
    .ts--focus .hours__row--edit .hours__acts,
    .ts--focus .hours__row--add:not(.ts__row--idle) .hours__acts {
      grid-column: 1 / -1;
      justify-content: flex-start;
      flex-wrap: wrap;
      gap: var(--space-s) var(--space-m);
      padding-block-start: var(--space-xs);
      border-block-start: var(--line-hairline) solid var(--surface-focus-rule);
    }
    .ts--focus .hours__in {
      color-scheme: dark;
      color: var(--surface-focus-ink);
      border-block-end-color: var(--surface-focus-rule);
    }
    .ts--focus .hours__in:focus {
      border-block-end-color: var(--surface-focus-ink);
    }
    .ts--focus .hours__in::placeholder {
      color: var(--surface-focus-faint);
    }
  }
</style>
