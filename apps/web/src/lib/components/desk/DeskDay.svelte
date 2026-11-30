<script lang="ts">
  /**
   * THE DAY, Hoy's first block (ADR-202 § 2 to § 5, ADR-203 § 2 and § 4): the
   * one filled surface of the screen, with the day's agenda inside it.
   *
   *   ┌ MdF AHORA ────────────────────────────┐  whose (the monogram) and when, from now
   *   │ Función en Théâtre Garonne        21h │  THE PHRASE and the event's hour (ADR-310)
   *   │ Toulouse                en 2 h 40 min │  what else and where; the countdown
   *   │ ───────────────────────────────────── │
   *   │ 18h   Prueba de sonido  hasta 19h     │  the stop you are in, the next, the show
   *   │ 19h15 Cena · 21h Función · 3 más      │  (a day of tour: a strip, Viaje · Función)
   *   │ [        Llamar a Julien        ]     │  one big action…
   *   │ [ Mapa · teatro ] [ Comer ]           │  …and two small
   *   │ FALTA ◌ Hoja de ruta sin compartir    │  what is missing, one line, one touch
   *   └───────────────────────────────────────┘
   *
   * The phrase says what it is and where («Viaje a Palma»), the kind light
   * and the place with weight; the project is the monogram, never the
   * headline (ADR-310, amends rule 19). A trip without its hour has a gap in
   * the hour's place that opens Hour's three hours, and the big action is
   * Hour's proposal. No state by colour alone (ADHD): «Ahora» is a step of
   * weight, «falta» a ring, hurry amber and weight, once per screen.
   *
   * TWO OR MORE PERFORMANCES TODAY, none weighs more (ADR-207): the phrase
   * is «2 funciones», every hour on the right at one size («12h · 21h»), and
   * under it when the first starts.
   *
   * Doing something, the big hour is still the event's and the stop you are
   * in says «hasta 19h» (amended rule 6).

   * TODAY IS ALWAYS THE BIG PIECE (§ 3): with nothing left of it, the piece
   * stays in its place, hollow, says so and names what comes next, even when
   * that is also a tile of «Coming up».
   *
   * The truth is `$lib/day-agenda` (the pulse's rows, Ahora's headline rule);
   * this file words and draws. It follows the scope (§ 13): the page hands it
   * the scoped rows, and the line under it counts what of yours stays out.
   */
  import { createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import Button from '$lib/components/Button.svelte';
  import IdentityMark from '$lib/components/IdentityMark.svelte';
  import { marksInform } from '$lib/utils/identity';
  import MapLink from '$lib/components/MapLink.svelte';
  import { dualTime, hourMark, localeDayMonth, localeWeekdayShort, formatDay } from '$lib/datetime';
  import { LOCALE_TAG, t, tradeFor, type Locale, type Voice } from '$lib/i18n';
  import { holdDeadlineLabel } from '$lib/performance';
  import { dayKeyInTz, plannerDayHref, statusWord } from '$lib/planner';
  import { momentWordKey, perfWorkspaceId, type DateEvent, type PerformanceEvent, type ProjectLite, type SlipContext, type SlipKind } from '$lib/month-events';
  import { legRoute, primaryTripMode, stagePlace } from '$lib/travel-stage';
  import TripLeg from '$lib/components/TripLeg.svelte';
  import TripDeparture, { type TripLead } from '$lib/components/TripDeparture.svelte';
  import { piece } from '$lib/piece.svelte';
  import { here } from '$lib/here.svelte';
  import TripTickets from '$lib/components/TripTickets.svelte';
  import { legTakesTicket } from '$lib/tickets';
  import { deviceCacheActive } from '$lib/offline/query-cache';
  import RoadsheetLate from '$lib/components/RoadsheetLate.svelte';
  import { fetchJSON, mutateJSON } from '$lib/api';
  import { floorFive, leaveAlert, leaveRefresh, leaveWritten, legEnd, nextRoadLeg, type Leave } from '$lib/leave';
  import { askLiked, placeHref, placeName, placesFor, type CompanyPlace, fromOsm } from '$lib/company-place';
  import TripStops from '$lib/components/TripStops.svelte';
  import { dayStops } from '$lib/travel-stop';
  import { dayStopsQuery } from '$lib/travel-stop-feed';
  import { seenNames } from '$lib/place-names.svelte';
  import { companyPlacesQuery, hasPlaceContext, visitToAsk } from '$lib/company-place-feed';
  import { mapsPref } from '$lib/maps-app.svelte';
  import { session } from '$lib/session.svelte';
  import type { EatTarget } from '$lib/components/EatSheet.svelte';
  import type { AppLate } from '$lib/roadsheet-late';
  import { peopleOf } from '$lib/people';
  import { timedStages, type PulseNext } from '$lib/pulse';
  import type { AgendaPoint, DayAgenda } from '$lib/day-agenda';
  import { manyDay, nextWhen, piecePerformance, rowsSayCity, showsDay, tomorrowInPiece, whoGoes, yourStop } from '$lib/hoy';
  import { dayHead, dayWords } from '$lib/day-head';
  import { peekHref } from '$lib/peek';
  import { dayParts, holdPast, partKey, soleThing } from '$lib/day-things';
  import Phrase from '$lib/components/Phrase.svelte';
  import { shortVenue } from '$lib/phrase';
  import HourGap from '$lib/components/HourGap.svelte';
  import CardFalta, { type FaltaItem } from '$lib/components/desk/CardFalta.svelte';
  import { urgentClaim } from '$lib/signal.svelte';
  import { daysTo } from '$lib/agenda-missing';
  import { dateReadiness, isUrgentMissing, missingSoon } from '$lib/record-missing';
  import { setCommitment } from '$lib/commitments';
  import { invalidateDateFeeds } from '$lib/date';
  import { savedMark } from '$lib/saved-mark.svelte';
  import HoldDecide from '$lib/components/HoldDecide.svelte';
  import { addToast } from '$lib/components/Toast.svelte';
  import { closeLocalSheet, localSheetOpen, openLocalSheet } from '$lib/peek.svelte';
  import { fichaPieces } from '$lib/ficha';
  import { page } from '$app/state';
  import { lensOn } from '$lib/lenses.svelte';
  import { useCreation } from '$lib/stores/creation.svelte';
  import { plusDays } from '$lib/set-aside';
  import { countdownParts, freshnessShown, logisticsLines, mapsHref, minutesTo, telHref, venueCall } from '$lib/ahora';
  import { operativeDay, stayClock, stayMapParts, stayOn, type Stay } from '$lib/stay';
  import { ahoraRoadsheetQuery, roleFor, type AhoraRoadsheet } from '$lib/ahora-feeds.svelte';
  import { teamQueryOptions } from '$lib/nav-queries';
  import type { NavWorkspace } from '$lib/nav';
  import { pulseSlip } from '$lib/pulse-feeds.svelte';
  import { accentVarFor } from '$lib/utils/accent';

  interface Props {
    /** Today in order, with its focus (`dayAgenda`); null with nothing left of today. */
    agenda: DayAgenda | null;
    /** Today had something, all of it gone by: «Hoy, nada más en la agenda». */
    todayHad?: boolean;
    /** The first thing after today, however far: what the hollow piece names. */
    next?: PulseNext | null;
    /** «1 más hoy fuera de MaMeMi» (ADR-202 § 14), or null. */
    outside?: string | null;
    /** The line is a door: it takes the scope off (the frame's field), so
        what it counts comes into view. Without it, the line is only said. */
    onclearscope?: () => void;
    settled: boolean;
    errored: boolean;
    onretry: () => void;
    today: string;
    viewerTz: string;
    /** The viewer's clock (the page's minute tick). */
    now: Date;
    /** When the pulse's feeds last answered (ms), for the freshness line. */
    updatedAt?: number | null;
    /** New messages on the board of the piece's performance, 0 without. */
    boardNew?: number;
    slipCtx: SlipContext;
    /** For the road sheet's role (the preloaded cut, ADR-146 § 6). */
    workspaces: readonly NavWorkspace[];
    /** The viewer's person (`/api/me`): «tu hora» when the list names them (ADR-234). */
    me?: string | null;
    /** Today's trips that are not yours (`theirTrips`, ADR-256): one quiet line. */
    also?: readonly DateEvent[];
    /** Tomorrow's trips still without their hour: «Mañana» asks it at night (ADR-297). */
    tomorrowTrips?: readonly DateEvent[];
    /** The hotels in scope that touch today or tomorrow (H2, ADR-270). */
    stays?: readonly Stay[];
    /** Out: the card holds the screen's one amber («Sal ya», «Sal en 15 min»), so the page quiets the others. */
    hurry?: boolean;
    locale: Locale;
  }

  let {
    agenda,
    todayHad = false,
    next = null,
    outside = null,
    onclearscope,
    settled,
    errored,
    onretry,
    today,
    viewerTz,
    now,
    updatedAt = null,
    boardNew = 0,
    slipCtx,
    workspaces,
    me = null,
    also = [],
    tomorrowTrips = [],
    stays = [],
    hurry = $bindable(false),
    locale,
  }: Props = $props();

  /* THE DAY'S WORDS AND ITS HEAD live in `$lib/day-head` (ADR-307): the
     ficha of the day says the same title from the same source. */
  let words = $derived(dayWords({ locale, viewerTz, slipCtx, day: agenda?.day ?? today }));
  const kindLabel = (kind: SlipKind, voice?: Voice) => words.kindLabel(kind, voice);
  const cap = (s: string) => words.cap(s);
  const hour = (iso: string, tz: string | null) => words.hour(iso, tz);
  const duration = (minutes: number) => words.duration(minutes);
  const word = (p: AgendaPoint) => words.word(p);
  const placeParts = (p: AgendaPoint, city = true) => words.placeParts(p, city);

  let focus = $derived(agenda && agenda.focus !== null ? agenda.points[agenda.focus] : null);
  let doing = $derived(agenda?.headline === 'doing');
  /** Two or more performances today (ADR-207), else null: the focus speaks. */
  let shows = $derived(agenda ? showsDay(agenda) : null);
  /** More than three (ADR-237): the piece counts the day, the rows are what is left. */
  let many = $derived(agenda ? manyDay(agenda, now) : null);
  let dayDoor = $derived(agenda && lensOn('planner') ? plannerDayHref('day', agenda.day) : null);
  /* The rows say their city only when the day goes through more than one:
     with one, the line under the title already says it. A leg is a route. */
  let rowsCity = $derived.by(() => {
    const a = agenda;
    if (!a) return false;
    return rowsSayCity(a.points.filter((p) => p.what.of !== 'stage').map((p) => pulseSlip(p.ref, a.day, slipCtx).city));
  });
  /* One place for the whole day (every stop at the same venue, no leg): the
     line under the title says it once and the rows only say what changes. */
  let rowsName = $derived.by(() => {
    const a = agenda;
    if (!a || a.points.length < 2 || a.points.some((p) => p.what.of === 'stage')) return null;
    const names = new Set(a.points.map((p) => pulseSlip(p.ref, a.day, slipCtx).name || ''));
    const [only] = [...names];
    return names.size === 1 && only ? only : null;
  });
  const rowPlace = (p: AgendaPoint) =>
    placeParts(p, rowsCity)
      .filter((x) => x !== rowsName)
      .join(' · ');
  /* FOLDED, WHAT TOUCHES NOW (ADR-307 § 1, ADR-310): the stop you are in
     («hasta 19h»), the next and the day's main event; what has gone by and
     the rest live in the open ficha, counted («5 cosas más», a door to it);
     one more is just drawn. */
  const FOLD_AHEAD = 2;
  let rowsShown = $derived.by(() => {
    const a = agenda;
    if (!a) return new Set<number>();
    const ahead = a.points.map((_, i) => i).filter((i) => !a.past[i] || i === a.focus);
    if (ahead.length <= FOLD_AHEAD + 1) return new Set(ahead);
    const keep = new Set(ahead.slice(0, FOLD_AHEAD));
    const main = a.points.findIndex((p) => p.main);
    if (main >= 0 && !a.past[main]) keep.add(main);
    if (ahead.length - keep.size < 2) return new Set(ahead);
    return keep;
  });
  let rowsMore = $derived(agenda ? agenda.points.length - rowsShown.size : 0);
  /* The piece's actions and facts are the performance's (`piecePerformance`):
     the focus when it is one, else the day's main event (on the train, the
     venue is where you are going); with several, the one on or next. */
  let actionPoint = $derived(agenda ? piecePerformance(agenda) : null);
  let actionPerf = $derived(actionPoint ? (actionPoint.ref.row as PerformanceEvent) : null);
  let actionSlip = $derived(actionPoint && agenda ? pulseSlip(actionPoint.ref, agenda.day, slipCtx) : null);
  /** A gig day: the day has a performance (its main event). */
  let gig = $derived(Boolean(agenda?.points.some((p) => p.main)));
  /* K6 (ADR-272): «+ Gasto» on a gig day, for whoever has Cuentas. The quick
     expense opens on today's bolo by itself (`expenseAnchors`): the
     performance feed does not carry its bolo (the read:money frontier). */
  const creation = useCreation();
  let expenseOn = $derived(gig && lensOn('books'));
  // The road sheet the /h frame preloads for today and tomorrow (ADR-146 § 3): one cache, no new read.
  const sheetQuery = createQuery(
    ownedStore(() => ({
      ...ahoraRoadsheetQuery(actionPerf?.id ?? '', actionPerf ? roleFor(actionPerf, workspaces) : 'full'),
      enabled: Boolean(actionPerf),
    })),
  );
  let sheet = $derived(actionPerf ? (($sheetQuery.data as AhoraRoadsheet | undefined)?.roadsheet ?? null) : null);
  let call = $derived(venueCall(sheet?.venue?.contacts));
  let lines = $derived(logisticsLines(sheet?.logistics));
  /* THE HOTEL AS DATA (H2, ADR-270): tonight's, from the days and not from
     a performance, so it is there at midnight and on the second of several
     nights; and the one you leave this morning, until you have left it. */
  /** At 00:30 the night is yesterday's (`operativeDay`): «noche 1 de 2», not 2. */
  let night = $derived(operativeDay(now, viewerTz));
  let stay = $derived(stayOn(stays, night));
  let leaving = $derived.by(() => {
    const s = stay.leaving;
    if (!s) return null;
    // Once a leg of today has left, you have left the hotel too (M4).
    if (agenda?.points.some((p) => p.what.of === 'stage' && p.at && Date.parse(p.at) <= now.getTime())) return null;
    const by = stayClock(s.check_out_time) ?? '12:00';
    const clock = new Intl.DateTimeFormat('en-GB', { timeZone: viewerTz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now);
    return clock < by ? s : null;
  });
  let stayFacts = $derived(
    [
      stay.tonight
        ? {
            k: t('ahora.hotel', locale),
            v: [stay.tonight.name, stay.night && stay.night.of > 1 ? t('stay.night_of', locale, stay.night) : null].filter(Boolean).join(' · '),
            map: stayMapParts(stay.tonight),
          }
        : null,
      leaving
        ? {
            k: t('stay.leaving', locale),
            v: [leaving.name, leaving.check_out_time ? hourMark(leaving.check_out_time) : null].filter(Boolean).join(' · '),
            map: null,
          }
        : null,
    ].filter((f): f is { k: string; v: string; map: string[] | null } => f !== null),
  );
  /** «Mapa · hotel»: tonight's, else the one you are leaving. */
  let stayMap = $derived(stay.tonight ? stayMapParts(stay.tonight) : leaving ? stayMapParts(leaving) : null);
  /* «LLEGO TARDE» (H3, ADR-270): on the performance's day, for who goes or
     produces; the base says whether (`late_state`). A notice is for now:
     never from a device's old copy. */
  const lateQuery = createQuery(
    ownedStore(() => ({
      queryKey: ['late-state', actionPerf?.id ?? ''] as const,
      enabled: Boolean(gig && actionPerf),
      staleTime: 30_000,
      meta: { persist: false },
      queryFn: ({ signal }: { signal: AbortSignal }) => fetchJSON<{ late: AppLate }>(`/api/performances/${actionPerf!.id}/late`, signal),
    })),
  );
  let late = $derived(gig && actionPerf ? ($lateQuery.data?.late ?? null) : null);
  let lateShown = $derived(Boolean(late && (late.open || late.last)));

  // Who goes, by name: the team feed (one cache with the pulse), else the sheet's people.
  const teamQuery = createQuery(
    ownedStore(() =>
      teamQueryOptions(
        workspaces.map((w) => w.id),
        { enabled: gig || also.length > 0 || Boolean(agenda?.points.some((p) => p.what.of === 'stage')) },
      ),
    ),
  );
  /** Person id → full name: who a ticket is for (G4). */
  let teamNames = $derived(new Map(($teamQuery.data?.items ?? []).map((m) => [m.person_id, m.full_name] as [string, string])));
  /** Owns or runs the trip's space: production for sure. Otherwise not known
      here (a project's editor is production too): the tickets ask the server
      when a file is picked (review B2). */
  const producesIn = (wsId: string | null | undefined) => ['owner', 'admin'].includes(workspaces.find((w) => w.id === wsId)?.my_role ?? '');
  /** «También hoy: furgoneta (Bernat) · tren (4)» (ADR-256): the trips of the day that are not yours. */
  let alsoLine = $derived.by(() => {
    if (also.length === 0) return '';
    const names = new Map(($teamQuery.data?.items ?? []).map((m) => [m.person_id, m.full_name]));
    const list = also.map((d) => {
      // The mode that carries it, not the metro to the station (review B3).
      const mode = primaryTripMode(d.stages ?? []);
      const way = mode ? t(`planner.mode_${mode}`, locale) : kindLabel('travel_day');
      const going = peopleOf({ commitments: d.commitments }).personIds;
      const who = going.length === 1 ? names.get(going[0])?.split(' ')[0] : going.length > 1 ? String(going.length) : null;
      return who ? `${way} (${who})` : way;
    });
    return t('desk.also_today', locale, { list: list.join(' · ') });
  });
  /* WHO GOES, ONE SOURCE (ADR-256): «Confirmados» said «voy»; «Sin
     contestar» is the list without an answer; each person once. Without a
     list on file, the sheet's people are «En la lista». */
  let going = $derived.by(() => {
    const none = { said: '', open: '', listed: '' };
    if (!gig || !actionPerf) return none;
    const names = new Map(($teamQuery.data?.items ?? []).map((m) => [m.person_id, m.full_name]));
    const who = whoGoes(actionPerf, names);
    if (who.said.length > 0 || who.open.length > 0) return { ...none, said: who.said.join(' · '), open: who.open.join(' · ') };
    const listed = new Set([...(sheet?.crew ?? []), ...(sheet?.cast ?? [])].map((c) => c.person?.full_name).filter(Boolean));
    return { ...none, listed: [...listed].join(' · ') };
  });
  type Fact = { k: string; v: string; map?: string[] | null };
  const some = (xs: (Fact | null)[]) => xs.filter((f): f is Fact => f !== null);
  /* The venue, then where you sleep, then who goes (H2: the hotel is a fact
     of any day, not only a gig's). */
  let facts = $derived([
    ...(gig
      ? some([
          call ? { k: t('ahora.venue', locale), v: [call.name, t(`ahora.contact_${call.by}`, locale)].filter(Boolean).join(', ') } : null,
          lines.load_access ? { k: t('ahora.load_access', locale), v: lines.load_access } : null,
        ])
      : []),
    ...stayFacts,
    ...(gig
      ? some([
          going.said ? { k: t('ahora.going', locale), v: going.said } : null,
          going.open ? { k: t('ahora.unanswered', locale), v: going.open } : null,
          going.listed ? { k: t('ahora.on_list', locale), v: going.listed } : null,
        ])
      : []),
  ]);
  /** The focus when it is a date (not a trip) that says where it is. */
  let placedDate = $derived.by(() => {
    if (focus?.ref.of !== 'date') return null;
    const d = focus.ref.row as DateEvent;
    return d.kind !== 'travel_day' && (d.venue_name || d.city) ? d : null;
  });
  /* A TRIP STILL WITHOUT ITS HOUR (ADR-319): its gap is the question, so its
     big action is the next useful thing, the map: where its first leg leaves
     from (where you meet), else where it goes. */
  let tripEnd = $derived.by((): { parts: (string | null | undefined)[]; word: string } | null => {
    if (focus?.ref.of !== 'date') return null;
    const d = focus.ref.row as DateEvent;
    if (d.kind !== 'travel_day') return null;
    const first = (d.stages ?? [])[0];
    if (first && (first.from_place || first.from_city)) return { parts: [first.from_place, first.from_city], word: first.from_place || first.from_city || '' };
    const to = d.destination_city ?? d.city;
    return to ? { parts: [to, d.country], word: to } : null;
  });
  /** Where «Mapa» goes; the link picks the app (ADR-206): the venue of the
      day's show, else the end of the leg the piece is on. */
  let mapParts = $derived.by(() => {
    if (sheet) {
      const v = sheet.venue;
      return v?.address ? [v.address, v.city ?? sheet.city] : [v?.name ?? sheet.venue_name, v?.city ?? sheet.city];
    }
    if (actionPerf) return [actionPerf.venue_name, actionPerf.city];
    if (focus?.what.of === 'stage') return [stagePlace(focus.what.stage.to_city, focus.what.stage.to_place)];
    // A rehearsal, a press call, another date with its place: its map, as a show's.
    const d = placedDate;
    if (d) return [d.venue_name, d.city];
    if (tripEnd) return tripEnd.parts;
    return [];
  });
  let map = $derived(mapsHref(mapParts) !== null);
  /* «MAPA · TEATRO», NEVER «MAPA · DESTINO» (Marco, 30-11): the act names
     what it opens, from the start, before the road sheet lands: the show's
     venue in its trade's word («teatro», «sala»), else the trip's end by its
     city («Mapa · Zaragoza»). «Mapa · hotel» stays beside it. */
  let venueMapWord = $derived.by(() => {
    if (actionPerf) return t('stay.venue_map', locale, undefined, tradeFor(perfWorkspaceId(actionPerf)));
    if (focus?.what.of === 'stage') {
      const city = focus.what.stage.to_city || stagePlace(focus.what.stage.to_city, focus.what.stage.to_place);
      if (city) return t('stay.city_map', locale, { city });
    }
    // «Mapa · Nau Ivanow»: what it opens, by its name; a long one by its
    // short name (ADR-311), else by what it is («Mapa · ensayo», 30-11).
    const word = placedDate ? placeWord(placedDate) : tripEnd && tripEnd.word.length <= MAP_FIT ? tripEnd.word : null;
    return word ? t('stay.city_map', locale, { city: word }) : t('ahora.map', locale);
  });
  /** A small act holds about twelve letters after «Mapa · » at 390 px. */
  const MAP_FIT = 12;
  function placeWord(d: DateEvent): string | null {
    const name = d.venue_name || d.city || '';
    const short = d.venue_name ? (shortVenue(d.venue_name, d.city) ?? d.venue_name) : name;
    if (short.length <= MAP_FIT) return short;
    if (d.kind !== 'other') return t(`perf.date_kind_${d.kind}`, locale);
    return d.city && d.city.length <= MAP_FIT ? d.city : null;
  }
  /** The whole name for who does not see the button, when it says less. */
  let mapAria = $derived(
    placedDate && !actionPerf && focus?.what.of !== 'stage' && placedDate.venue_name && placeWord(placedDate) !== placedDate.venue_name
      ? t('stops.map_aria', locale, { name: placedDate.venue_name })
      : undefined,
  );
  /** The headline's door (ADR-309, amends ADR-307 § 4): a day of one thing
      opens that thing's ficha, which edits in its place (its state, its day,
      its place); a day of two or more opens the day's, and each row its own. */
  let sole = $derived(agenda ? soleThing(agenda.points) : null);
  let headHref = $derived(
    agenda && focus ? ((sole ? pulseSlip(sole.ref, agenda.day, slipCtx).href : null) ?? peekHref({ kind: 'day', day: agenda.day }, page.url)) : undefined,
  );
  /* «Tablón · 3 nuevos» (plan 2026-10-22 § 3.3): only when it has news. */
  let boardHref = $derived(actionSlip?.href && boardNew > 0 ? `${actionSlip.href}#board` : null);

  /* «OPCIÓN · PLAZO PASADO» (revisión 30-11): what the card says it lets you
     decide, with one touch; «Deshacer» in a toast, as «Liberar» on Hoy. */
  let pastHold = $derived.by(() => {
    if (!agenda || !focus || showsDay(agenda) || focus.ref.of !== 'performance') return null;
    const sl = pulseSlip(focus.ref, agenda.day, slipCtx);
    return sl.cert === 'hold' && holdPast(sl.hold, today) ? (focus.ref.row as PerformanceEvent) : null;
  });
  function holdSaved(next: 'confirmed' | 'cancelled', undo: () => Promise<void>) {
    addToast({
      tone: 'success',
      message: t(next === 'confirmed' ? 'desk.hold_confirmed' : 'desk.hold_released', locale),
      duration: 8000,
      action: {
        label: t('ui.undo', locale),
        run: () =>
          void undo().then(
            () => addToast({ tone: 'info', message: t('ui.undone', locale) }),
            (err: unknown) => addToast({ tone: 'danger', title: t('ui.not_undone', locale), message: err instanceof Error ? err.message : t('perf.unexpected', locale) }),
          ),
      },
    });
  }
  const holdFailed = (message: string) => addToast({ tone: 'danger', title: t('desk.toast_change_failed', locale), message });

  /* THE HEAD (ADR-202 § 4, ADR-207, ADR-234, ADR-256): whose and its hour,
     the line under it and how long; with several shows the day's; your
     first stop when the list names you. `$lib/day-head` writes it, for this
     card and for the ficha it grows into (ADR-307). */
  let head = $derived(agenda && focus ? dayHead(agenda, { locale, viewerTz, slipCtx, day: agenda.day, now, me, today }) : null);
  let headEye = $derived(head?.eye ?? '');
  let headPhrase = $derived(head?.phrase ?? { kind: '', place: null });
  let headAt = $derived(head?.at ?? '');
  let headSub = $derived(head?.sub ?? '');
  let headRest = $derived(head?.rest ?? '');
  let yours = $derived(head?.yours ?? false);

  /* «MAÑANA» INSIDE THE PIECE (H5, ADR-270; ADR-234 § 3): once nothing of
     today is still ahead, what is decided before sleeping, in the day's own
     rows: leaving the hotel, the first hour (yours when the list names you)
     and tomorrow's hotel when it is another. Tomorrow's tile is not drawn
     again (the page asks `tomorrowInPiece` too). */
  type TomorrowRow = { key: string; h: string; what: string; href?: string; map?: string[] | null };
  /* The rows are the next thing's day (not the calendar's tomorrow): at 00:30
     with nothing on the 29th, the hotel you leave on the 30th is the 30th's,
     and the eyebrow says «lunes», not «mañana» (review of 28-11). */
  let tomorrowRows = $derived.by((): TomorrowRow[] => {
    if (!next || !tomorrowInPiece(agenda, next, today)) return [];
    const rows: TomorrowRow[] = [];
    const out = stay.tonight && stay.tonight.check_out === next.day ? stay.tonight : null;
    if (out) rows.push({ key: 'out', h: out.check_out_time ? hourMark(out.check_out_time) : '', what: `${t('stay.leaving', locale)} · ${out.name}` });
    rows.push({ key: 'first', ...firstTomorrow(next), href: nextHref });
    const sleep = stayOn(stays, next.day).tonight;
    if (sleep && sleep.id !== stay.tonight?.id) rows.push({ key: 'sleep', h: '', what: `${t('ahora.hotel', locale)} · ${sleep.name}`, map: stayMapParts(sleep) });
    return rows;
  });
  /** Tomorrow's first thing, as a row: a train at its hour, your call, or what it is and where. */
  function firstTomorrow(n: PulseNext): { h: string; what: string } {
    const sl = pulseSlip(n.ref, n.day, slipCtx);
    const held = sl.cert === 'hold' || sl.cert === 'proposed' ? '?' : '';
    const leg = n.ref.of === 'date' ? timedStages(n.ref.row as DateEvent)[0] : undefined;
    const legTo = leg ? stagePlace(leg.to_city, leg.to_place) : null;
    if (leg?.depart_at)
      return {
        h: hour(leg.depart_at, leg.depart_tz ?? n.ref.tz),
        what: [`${cap(t(`planner.mode_${leg.mode}`, locale))}${held}`, legTo ? `${t('planner.slip_to', locale)} ${legTo}` : null].filter(Boolean).join(' '),
      };
    const where = sl.city || sl.name;
    if (n.ref.of === 'performance') {
      const row = n.ref.row as PerformanceEvent;
      const st = yourStop(row, me);
      if (st && (st.label || st.key)) {
        const w = cap(st.label || t(momentWordKey(st.key!), locale, undefined, tradeFor(perfWorkspaceId(row))));
        return { h: hour(st.at, n.ref.tz), what: [`${w}${held}`, where].filter(Boolean).join(' · ') };
      }
    }
    return {
      h: n.at ? hour(n.at, n.ref.tz) : t('planner.all_day', locale),
      what: [`${cap(kindLabel(sl.kind, tradeFor(perfWorkspaceId(n.ref.row))))}${held}`, where].filter(Boolean).join(' · '),
    };
  }

  // ── Freshness (ADR-146 § 3): one line, only without a network or with
  //    what is on screen over an hour old.
  let online = $state(typeof navigator === 'undefined' ? true : navigator.onLine);
  $effect(() => {
    const on = () => (online = true);
    const off = () => (online = false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  });
  let oldest = $derived.by(() => {
    const ats = [updatedAt, actionPerf ? $sheetQuery.dataUpdatedAt || null : null].filter((n): n is number => !!n);
    return ats.length ? Math.min(...ats) : null;
  });
  /* Without a network it says so calmly (G5, ADR-292): «Sin red · lo
     guardado a las 9h40», never an alarm; the piece is what was kept. */
  let fresh = $derived.by(() => {
    if (!oldest || !freshnessShown(oldest, now.getTime(), online)) return '';
    const iso = new Date(oldest).toISOString();
    const time = hourMark(dualTime(iso, null, viewerTz).primary);
    const d = dayKeyInTz(iso, viewerTz);
    const day = formatDay(d, { locale });
    if (!online) return d === today ? t('pocket.offline', locale, { time }) : t('pocket.offline_day', locale, { day, time });
    return d === today ? t('ahora.fresh', locale, { time }) : t('ahora.fresh_day', locale, { day, time });
  });
  /* «Guardado para sin red» (G5): on a day of travel, a gig or a hotel, once
     the day is kept on the device. One quiet word, where the freshness goes. */
  let pocketed = $derived(
    online && !fresh && deviceCacheActive() && Boolean(gig || stay.tonight || tomorrowRows.length > 0 || agenda?.points.some((p) => p.what.of === 'stage')),
  );

  // ── «¿A qué hora salís?» / «Salimos ahora» (ADR-297) ──────────────────
  /* Today's trips in the card (yours, or nobody's answered: ADR-256 § 2),
     each once, with their clock. */
  let dayTrips = $derived.by(() => {
    const out: { trip: DateEvent; tz: string }[] = [];
    const seen = new Set<string>();
    for (const p of agenda?.points ?? []) {
      if (p.ref.of !== 'date') continue;
      const row = p.ref.row as DateEvent;
      if (row.kind !== 'travel_day' || seen.has(row.id)) continue;
      seen.add(row.id);
      out.push({ trip: row, tz: p.ref.tz || viewerTz });
    }
    return out;
  });

  // ── «Sales a las 9h10 para llegar a las 11h40» (G3, ADR-277) ──────────
  /* Today's legs of your trips, with their clock; the next road leg (a car
     or a taxi) not yet arrived is the one the card answers for. */
  let dayLegs = $derived(
    agenda
      ? agenda.points.flatMap((p) => (p.what.of === 'stage' ? [{ ...p.what.stage, tz: p.tz, workspaceId: (p.ref.row as DateEvent).project?.workspace_id ?? null }] : []))
      : [],
  );
  let road = $derived(nextRoadLeg(dayLegs, now.getTime()));
  /* With a route provider with traffic (TomTom, Google; ADR-294) the Worker
     answers for that day and hour, asked again the same morning; without it,
     the leg as written, «sin tráfico». Never from a device's old copy. */
  /** Google's last trip time for the leg (not reactive: only the next ask reads it). */
  let knownLeave: { id: string; seconds: number } | null = null;
  const leaveQuery = createQuery(
    ownedStore(() => ({
      queryKey: ['maps-leave', road?.id ?? '', road?.depart_at ?? '', road?.arrive_at ?? ''] as const,
      // Only while the line can show: after the written departure nobody asks (review 1).
      enabled: Boolean(road?.id) && online && !(road?.depart_at && Date.parse(road.depart_at) <= now.getTime()),
      staleTime: 10 * 60_000,
      // Every two hours while the leg is far, every quarter in the three before (`leaveRefresh`).
      refetchInterval: () => leaveRefresh(road?.depart_at ? Date.parse(road.depart_at) : Date.now(), Date.now()),
      retry: false,
      meta: { persist: false },
      queryFn: async ({ signal }: { signal: AbortSignal }) => {
        // Google's last answer: a refresh that agrees with it is one call (review 8).
        const known = knownLeave && knownLeave.id === road!.id ? `&known=${knownLeave.seconds}` : '';
        const r = await fetchJSON<{ leave: Leave | null; degraded?: string }>(`/api/maps/leave?stage=${road!.id}${known}`, signal);
        knownLeave = r.leave?.traffic ? { id: road!.id, seconds: r.leave.seconds } : null;
        return r;
      },
    })),
  );
  let leave = $derived(road ? ($leaveQuery.data?.leave ?? leaveWritten(road)) : null);
  /** Google's time is said to the five minutes down; a written hour as written. */
  let leaveMs = $derived(leave ? (leave.traffic ? floorFive(Date.parse(leave.leave_at)) : Date.parse(leave.leave_at)) : NaN);
  /* Once the leg is under way (its written departure, or ten minutes after
     Google's hour when that is later), the agenda says you are driving: the
     line and its notice go, so «sal ya» never nags whoever already left. */
  let leaveUntil = $derived(road?.depart_at ? Math.max(Date.parse(road.depart_at), leaveMs + 10 * 60_000) : leaveMs + 10 * 60_000);
  /* «Salís a las…» only when it adds to the head, which already says the
     leg's hour and arrival: the traffic, or the notice to go (revisión 30-11). */
  let leaveOn = $derived(Boolean(leave && road && now.getTime() < leaveUntil));
  /* The active notice (Neon on G3): in the half hour before, and «sal ya». */
  let leaveNow = $derived(leave && leaveOn ? leaveAlert(leaveMs, Date.parse(leave.arrive_at), now.getTime()) : null);
  let leaveNotice = $derived(leaveNow ? (leaveNow.kind === 'now' ? t('leave.now', locale) : t('leave.soon', locale, { m: leaveNow.minutes })) : '');
  /* ONE VOICE FOR TIME (ADR-319): the countdown to leave is the line above,
     in amber and a step of weight («Salid en 20 min»), the screen's one
     hurry; no pill, no «Salís a las…» under it: the hour is beside the
     phrase, and with traffic the countdown already counts to its hour. */
  $effect(() => {
    hurry = Boolean(leaveNotice);
  });

  // ── «Comer» (G1, ADR-276) and the company's places (G2) ────────────────
  /** Where «Comer» can look: the road ahead, the venue of a gig, tonight's hotel. */
  let eatTargets = $derived.by((): EatTarget[] => {
    const out: EatTarget[] = [];
    if (road)
      out.push({
        near: 'route',
        stage: {
          id: road.id,
          from: stagePlace(road.from_city, road.from_place),
          to: stagePlace(road.to_city, road.to_place),
          // The ends a map app can find: place, city, country (review M1).
          from_addr: legEnd(road.from_place, road.from_city, road.from_country),
          to_addr: legEnd(road.to_place, road.to_city, road.to_country),
          from_city: road.from_city,
          to_city: road.to_city,
          depart_at: road.depart_at,
        },
      });
    if (gig && actionPerf && mapParts.some(Boolean)) {
      // «Calle Delicias 23, 50017 Zaragoza» already says Zaragoza: not twice (review M1).
      const [addr, city] = mapParts;
      const where = addr && city && addr.toLocaleLowerCase().includes(city.toLocaleLowerCase()) ? [addr] : mapParts;
      out.push({ near: 'venue', where, venueId: actionPerf.venue?.id ?? null, city: sheet?.venue?.city ?? actionPerf.city });
    }
    if (stay.tonight) out.push({ near: 'hotel', where: stayMapParts(stay.tonight), city: stay.tonight.city });
    return out;
  });
  /** «Comer» also with only «Cerca de aquí» (the yes to the location, ADR-297). */
  let eatOn = $derived(eatTargets.length > 0 || here.on);
  let eatSpace = $derived((actionPerf ? perfWorkspaceId(actionPerf) : null) ?? stay.tonight?.workspace_id ?? road?.workspaceId ?? workspaces[0]?.id ?? '');
  /* Where «Quedamos aquí» puts the meal (ADR-308): the day's running order,
     its show's, else its rehearsal's (or any day that is not a trip). */
  let eatOrder = $derived.by((): { target: 'performance' | 'date'; id: string } | null => {
    if (gig && actionPerf) return { target: 'performance', id: actionPerf.id };
    const d = agenda?.points.find((p) => p.ref.of === 'date' && (p.ref.row as DateEvent).kind !== 'travel_day');
    return d ? { target: 'date', id: d.ref.row.id } : null;
  });
  /** Which of the day's trips asks the location now (`TripDeparture`). */
  let locAsk = $state<Record<string, boolean>>({});
  let locAskShown = $derived(here.askable && dayTrips.some((d) => locAsk[d.trip.id]));
  let Eat = $state<typeof import('$lib/components/EatSheet.svelte').default | null>(null);
  /* «COMER» IN THE SHEET (ADR-307): the same surface as a ficha, grown from
     the button, closed by a swipe, the ×, Esc or Back. */
  let eatOpen = $derived(localSheetOpen('eat'));
  async function openEat(from: EventTarget | null) {
    if (!Eat) Eat = (await import('$lib/components/EatSheet.svelte')).default;
    openLocalSheet('eat', from instanceof Element ? from : null);
  }

  const queryClient = useQueryClient();
  /* THE DAY'S STOPS WITHOUT A LEG (ADR-293): today's show's and your own. */
  const dayStopsQ = createQuery(ownedStore(() => dayStopsQuery(workspaces.map((w) => w.id), { day: today }, settled)));
  let todayStops = $derived(dayStops($dayStopsQ.data?.items ?? [], [gig ? actionPerf?.id : null]));
  /** What «Comer» shows as already put, from the data (Neon B3): the legs' stops and the day's. */
  let eatStops = $derived([
    ...dayLegs.flatMap((l) => (l.stops ?? []).map((s) => ({ ...s, where: 'leg' as const }))),
    ...todayStops.map((s) => ({ ...s, where: s.performance_id ? ('day' as const) : ('mine' as const) })),
  ]);
  /* THEY COME BACK ON THEIR OWN (G2): the places of today's venue, of the
     cities you sleep in, play or arrive at, and of today's roads. The read
     asks only for these (and my visits to ask about). */
  let placesCtx = $derived({
    venueIds: [gig ? actionPerf?.venue?.id : null],
    cities: [gig ? (sheet?.venue?.city ?? actionPerf?.city) : null, stay.tonight?.city, ...dayLegs.map((l) => l.to_city)],
    routes: dayLegs.map((l) => ({ from: l.from_city, to: l.to_city })),
  });
  /* Without a place of today, only for a visit to ask about (30-11). */
  let placesWanted = $derived(hasPlaceContext(placesCtx) || visitToAsk(now.getTime()));
  const placesQuery = createQuery(
    ownedStore(() => companyPlacesQuery(workspaces.map((w) => w.id), locale, placesCtx, settled && placesWanted)),
  );
  let companyPlaces = $derived(($placesQuery.data?.items ?? []) as CompanyPlace[]);
  /* The company's places are where to eat: they live in «Comer», not in the
     card's places (Marco, 30-11). Here they only ask «¿Os gustó?». */
  const placeLabel = (p: CompanyPlace) => placeName(p, seenNames.map) ?? t('places.google_place', locale);
  /* «¿OS GUSTÓ X?» an hour after the meal (Neon on G2): one touch keeps it. */
  /* Never «¿Os gustó Sitio de Google Maps?»: without a name, no question (review B3). */
  let liked = $derived(askLiked(companyPlaces, session.user?.sub ?? null, now.getTime()).find((p) => placeName(p, seenNames.map)) ?? null);
  let likedBusy = $state(false);
  async function answerLiked(p: CompanyPlace, verdict: 'favorite' | 'avoid' | 'meh') {
    likedBusy = true;
    try {
      if (verdict === 'meh') await mutateJSON('DELETE', `/api/company-places/${p.id}`);
      else await mutateJSON('PATCH', `/api/company-places/${p.id}`, { kind: verdict });
      await queryClient.invalidateQueries({ queryKey: ['company-places'] });
    } finally {
      likedBusy = false;
    }
  }

  // ── The hollow piece: «Hoy, nada en la agenda» and «Lo siguiente: …» (ADR-203 § 2) ──
  /** «mañana, tren a Girona», «martes, función? en Vic», «jue 19 nov, ensayo». */
  function nextWords(n: PulseNext, tomorrow = false): string {
    const when = nextWhen(n.day, today, locale);
    const sl = pulseSlip(n.ref, n.day, slipCtx);
    const held = sl.cert === 'hold' || sl.cert === 'proposed' ? '?' : '';
    const to = (p: string) => `${t('planner.slip_to', locale)} ${p}`;
    /* «Mañana · …» inside the piece (ADR-234) says its hour; the hollow piece
       draws it on the right. */
    const said = (what: string, where?: string) => {
      if (!tomorrow) return where ? t('desk.day_next_at', locale, { when, what, where }) : t('desk.day_next', locale, { when, what });
      const line = where ? t('desk.tomorrow_at', locale, { what, where }) : t('desk.tomorrow', locale, { what });
      return n.at ? `${line} · ${hour(n.at, n.ref.tz)}` : line;
    };
    // A trip says how it goes and where to when it has its legs: «tren a Girona».
    const leg = n.ref.of === 'date' ? timedStages(n.ref.row as DateEvent)[0] : undefined;
    const legTo = leg ? stagePlace(leg.to_city, leg.to_place) : null;
    if (leg && tomorrow && legTo && leg.depart_at)
      return `${t('desk.tomorrow_leaves', locale, { time: hour(leg.depart_at, leg.depart_tz ?? n.ref.tz), to: legTo })}${held}`;
    if (leg) return said([`${t(`planner.mode_${leg.mode}`, locale)}${held}`, legTo ? to(legTo) : null].filter(Boolean).join(' '));
    const kind = `${kindLabel(sl.kind, tradeFor(perfWorkspaceId(n.ref.row)))}${held}`;
    if (sl.lead) return said(`${kind} ${to(sl.name)}`);
    const w = sl.city || sl.name;
    return w ? said(kind, w) : said(kind);
  }
  let nextHref = $derived(next ? (pulseSlip(next.ref, next.day, slipCtx).href ?? undefined) : undefined);
  /** What comes names you: «estás a las 16h» instead of its own hour (ADR-234). */
  let nextStop = $derived(next && next.ref.of === 'performance' ? yourStop(next.ref.row as PerformanceEvent, me) : null);

  /** S7 (ADR-286): the rows carry their project's mark only when the day mixes
      projects; one project, and the head already says whose. */
  let rowMarks = $derived(agenda ? marksInform(agenda.points.map((p) => p.ref.row.project?.id)) : false);
  /** A row's own address: its record, else the day in the Planner. */
  const rowHref = (p: AgendaPoint) => pulseSlip(p.ref, agenda!.day, slipCtx).href ?? undefined;

  /* THE FOLDED FICHA (ADR-307): what this card shows, in the anatomy's
     order: what and when, what touches now, where. Who and the detail are
     the open ficha's, until a company chooses otherwise (`chosen`). */
  const pieces = fichaPieces('folded');

  /* THE DAY OF TOUR IN A STRIP (ADR-310): with two or more things (a trip
     and a show), the card speaks of the one you live now and a strip says
     the rest of the day («Viaje · Función · Hotel»), what is now in ink,
     with its thick rule and its word. One thing with its stops keeps them. */
  let parts = $derived(agenda && !shows && !many ? dayParts(agenda.points) : []);
  let focusKey = $derived(focus ? partKey(focus) : '');
  let strip = $derived.by(() => {
    if (parts.length < 2) return [];
    const cells = parts.map((pt) => ({
      key: pt.key,
      word: cap(kindLabel((['show', 'rehearsal', 'residency', 'travel_day', 'press', 'day_off'].includes(pt.kind) ? pt.kind : 'other') as SlipKind, tradeFor(perfWorkspaceId(pt.point.ref.row)))),
      h: pt.at ? hour(pt.at, pt.point.tz) : '',
      href: rowHref(pt.point),
      now: pt.key === focusKey,
    }));
    const sleep = stay.tonight;
    if (sleep) cells.push({ key: 'hotel', word: t('ahora.hotel', locale), h: sleep.check_in === night && sleep.check_in_time ? hourMark(sleep.check_in_time) : '', href: undefined, now: false });
    return cells;
  });

  /* THE TRIP WHOSE HOUR IS A GAP (ADR-310): the focus, while nobody has said
     when it leaves. Its chooser lives in its `TripDeparture`. */
  let gapTrip = $derived(head?.gap && focus?.ref.of === 'date' ? (focus.ref.row as DateEvent) : null);
  const chooserOf = (id: string) => `card-hour-${id}`;
  /** «Salimos ahora» of each trip (`onlead`), and which trips ask their hour now (`onask`). */
  let tdepLead = $state<Record<string, TripLead | null>>({});
  let tdepAsk = $state<Record<string, boolean>>({});
  let tripLead = $derived(Object.values(tdepLead).find((l): l is TripLead => Boolean(l)) ?? null);
  let gapLive = $derived(Boolean(gapTrip && tdepAsk[gapTrip.id]));

  /* ONE BIG ACTION AND TWO SMALL (ADR-310): what touches now is big (a
     call to the venue on a gig day, the map to a rehearsal, where to eat on
     a day off); «Salimos ahora», when it is time, is the big one. While the
     trip's hour is a gap, the gap is the only question (ADR-319): the big
     action never repeats Hour's proposal, it is the next useful thing. */
  type ActKey = 'call' | 'map' | 'stay' | 'eat' | 'board' | 'expense';
  let dayOff = $derived(focus?.ref.of === 'date' && (focus.ref.row as DateEvent).kind === 'day_off');
  let actKeys = $derived.by((): ActKey[] => {
    const has: Record<ActKey, boolean> = { call: Boolean(call?.phone), map, stay: Boolean(stayMap), eat: eatOn, board: Boolean(boardHref), expense: expenseOn };
    const order: ActKey[] = gig ? ['call', 'map', 'eat', 'board', 'stay', 'expense'] : dayOff ? ['eat', 'stay', 'map', 'board'] : ['map', 'board', 'eat', 'stay'];
    return order.filter((k) => has[k]);
  });
  let leadKey = $derived(tripLead ? null : (actKeys[0] ?? null));
  let smallKeys = $derived(actKeys.filter((k) => k !== leadKey).slice(0, 2));
  /* THE BIG ACTION'S SECOND LINE ONLY WHEN IT ADDS (ADR-319): the phone under
     «Llamar a Julien», the address under «Mapa · teatro»; never «Bilbao»
     under «Mapa · Bilbao». */
  let leadSub = $derived.by(() => {
    if (leadKey === 'call') return call?.phone ?? '';
    if (leadKey === 'map') return addsTo(venueMapWord, mapParts.filter(Boolean).join(', '));
    return '';
  });
  /** `sub` unless every part of it is already said by `word`. */
  function addsTo(word: string, sub: string): string {
    const w = word.toLocaleLowerCase();
    // A country code («ES») adds nothing a person reads.
    const parts = sub.split(/,\s*/).filter((x) => x && !/^[A-Z]{2}$/.test(x));
    return parts.length > 0 && parts.every((x) => w.includes(x.toLocaleLowerCase())) ? '' : sub;
  }

  /* «FALTA» AT THE FOOT (ADR-310, amends ADR-307 § 1): the first thing that
     is missing, with its verb, and «+n»; a touch settles it (say you go,
     confirm) or takes you to its place in the ficha. */
  const faltaSaved = savedMark();
  let faltaBusy = $state(false);
  async function faltaDo(run: () => Promise<void>, undo: () => Promise<void>) {
    if (faltaBusy) return;
    faltaBusy = true;
    try {
      await run();
      faltaSaved.mark(() => void undo());
    } catch (err) {
      addToast({ tone: 'danger', title: t('desk.toast_change_failed', locale), message: err instanceof Error ? err.message : t('perf.unexpected', locale) });
    } finally {
      faltaBusy = false;
    }
  }
  const goingVerb = (target: 'performance' | 'date', id: string, href: string | undefined): FaltaItem['verb'] =>
    me
      ? { label: t('desk.verb_going', locale), busy: faltaBusy, onclick: () => void faltaDo(() => setCommitment(queryClient, target, id, me!, 'going'), () => setCommitment(queryClient, target, id, me!, null)) }
      : { label: t('record.verb_open', locale), href: href ? `${href}#who-goes` : undefined };
  async function dateStatus(id: string, status: string) {
    await mutateJSON('PATCH', `/api/dates/${encodeURIComponent(id)}`, { status });
    invalidateDateFeeds(queryClient);
    await queryClient.invalidateQueries({ queryKey: ['pulse-dates'] });
  }
  let faltaHref = $derived(headHref);
  let faltaDay = $derived(gig && actionPerf ? actionPerf.performed_at.slice(0, 10) : (agenda?.day ?? today));
  let falta = $derived.by((): FaltaItem[] => {
    if (!agenda || !focus || shows || many) return [];
    const out: FaltaItem[] = [];
    if (gig && actionPerf) {
      const href = actionSlip?.href ?? undefined;
      for (const m of missingSoon(actionPerf, today)) {
        if (m.kind === 'no_time' || (m.kind === 'hold_deadline' && pastHold)) continue;
        const urgent = isUrgentMissing(m, { day: faltaDay, today });
        if (m.kind === 'nobody_going') out.push({ id: m.kind, text: t('record.missing_nobody_going', locale), urgent, verb: goingVerb('performance', actionPerf.id, href) });
        else if (m.kind === 'roadsheet_unshared') out.push({ id: m.kind, text: t('record.missing_roadsheet', locale), urgent, verb: { label: t('record.verb_share', locale), href } });
        else if (m.kind === 'no_bolo') out.push({ id: m.kind, text: t('record.missing_no_bolo', locale), urgent, verb: { label: t('record.verb_open', locale), href } });
        else if (m.kind === 'hold_deadline') out.push({ id: m.kind, text: t('record.missing_hold', locale), urgent, verb: { label: t('record.verb_open', locale), href } });
      }
      return out;
    }
    if (focus.ref.of !== 'date') return out;
    const d = focus.ref.row as DateEvent;
    const href = rowHref(focus);
    if (d.status === 'tentative' && d.kind !== 'travel_day') {
      out.push({ id: 'tentative', text: t('record.missing_date_tentative', locale), urgent: false, verb: { label: t('record.verb_confirm', locale), busy: faltaBusy, onclick: () => void faltaDo(() => dateStatus(d.id, 'confirmed'), () => dateStatus(d.id, 'tentative')) } });
    }
    const boxes = dateReadiness(
      {
        kind: d.kind,
        status: d.status,
        day: agenda.day,
        timed: !d.all_day,
        stages: d.kind === 'travel_day' && d.stages ? d.stages.length : null,
        going: d.project ? (d.commitments ?? []).some((c) => c.state === 'going') : null,
        place: Boolean(d.venue_name || d.city || d.destination_city),
      },
      today,
    );
    for (const b of boxes) {
      if (b.done || b.id === 'hours') continue;
      // The gap already asks the trip's hour, and the ficha's route says it is empty (ADR-319).
      if (b.id === 'stages' && !gapTrip) out.push({ id: b.id, text: t('record.missing_trip_no_stages', locale), urgent: false, verb: { label: t('record.verb_add', locale), href } });
      if (b.id === 'team') out.push({ id: b.id, text: t('record.missing_nobody_going', locale), urgent: false, verb: goingVerb('date', d.id, href) });
      if (b.id === 'place') out.push({ id: b.id, text: t('pass.line_no_place', locale), urgent: false, verb: { label: t('record.verb_open', locale), href } });
    }
    return out;
  });

  /* THE LINE ABOVE (ADR-319): the head's «when», or the countdown to leave
     when that is the screen's hurry. The card and its sheet say the same. */
  let eyeUrgent = $derived(Boolean(leaveNotice));
  let eyeText = $derived(leaveNotice || headEye);
  let eyeNow = $derived(!leaveNotice && Boolean(head?.eyeNow));
  let hasActs = $derived(Boolean(tripLead || leadKey || smallKeys.length > 0));

  /* THE CARD IN THE SHEET (ADR-319): the ficha this card opens (its day, or
     its one thing) says the same line above, marks the same stop and keeps
     these same three acts fixed at its foot. The card stays mounted under
     the sheet, so this is the one source. */
  $effect(() => {
    if (!agenda || !focus) return;
    const shared = {
      day: agenda.day,
      thing: sole ? sole.ref.row.id : null,
      eye: eyeText,
      eyeNow,
      urgent: eyeUrgent,
      next: focus.at,
      acts: hasActs ? sheetActs : null,
      falta,
    };
    piece.current = shared;
    return () => {
      if (piece.current === shared) piece.current = null;
    };
  });

  /* ONE AMBER PER SCREEN (ADR-284): the card claims it for the gap of a
     trip leaving today, else for the first thing missing with hurry; never
     while it already says «Sal ya» (that is the page's `hurry`). */
  const cardAmber = urgentClaim(() => {
    if (leaveNotice || !agenda) return null;
    if (gapTrip && agenda.day === today) return 0;
    return falta[0]?.urgent ? daysTo(faltaDay, today) : null;
  });

</script>

<!-- WHOSE IT IS, at a glance: the project's monogram, glyph first (identity
     norms). Over the filled piece it retints through IdentityMark's own
     contract (`--identity-tint-base`, set on `.piece`). -->
{#snippet mark(project: ProjectLite | null | undefined)}
  {#if project}<span class="piece__mark"
      ><IdentityMark mini accent={accentVarFor(project)} name={project.name} initials={project.initials} /></span
    >{/if}
{/snippet}

<!-- G4: a leg's tickets under its line, at one touch («Tu billete» marked). -->
{#snippet legTickets(p: AgendaPoint)}
  {#if p.what.of === 'stage' && p.what.stage.id}
    {@const d = p.ref.row as DateEvent}
    {@const goers = peopleOf({ commitments: d.commitments }).personIds}
    {@const ws = d.project?.workspace_id ?? null}
    <TripTickets
      stageId={p.what.stage.id}
      tickets={p.what.stage.tickets}
      {me}
      names={teamNames}
      workspaceId={ws}
      day={agenda?.day ?? today}
      canAdd={legTakesTicket(p.what.stage.mode) && (Boolean(me && goers.includes(me)) || producesIn(ws))}
      production={producesIn(ws) ? true : null}
      going={goers}
      removable="own"
      {locale}
    />
    <!-- ADR-293: its stops, under its tickets: «Parada: Casa Pepe · la puso Anouk». -->
    <TripStops stops={p.what.stage.stops} workspaceId={ws} names={teamNames} {me} edits={producesIn(ws)} tz={p.tz} {viewerTz} city={p.what.stage.to_city} {locale} />
  {/if}
{/snippet}

<!-- ONE ACT (ADR-310): the big one (`big`, a step of fill and of weight,
     with a line under its word) or a small one. One drawing per act. -->
{#snippet act(key: ActKey, big: boolean)}
  {@const cls = big ? 'piece__big' : 'piece__act'}
  {#if key === 'call' && call?.phone}<a class={cls} href={telHref(call.phone)} aria-label={t('ahora.call_aria', locale, { name: call.name })}
      >{#if !big}<svg class="piece__icon" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"
        ><path d="M3.5 2.5h3l1.2 3-1.8 1.2a8 8 0 0 0 3.4 3.4l1.2-1.8 3 1.2v3a1.5 1.5 0 0 1-1.6 1.5A11.5 11.5 0 0 1 2 4.1 1.5 1.5 0 0 1 3.5 2.5Z" /></svg
      >{/if}<span class="piece__big-word">{call.name ? t('ahora.call_aria', locale, { name: call.name.split(' ')[0] }) : t('ahora.call', locale)}</span
      >{#if big && leadSub}<span class="piece__big-sub">{leadSub}</span>{/if}</a
    >{:else if key === 'map'}<MapLink class={cls} parts={mapParts} changeIn="settings" ariaLabel={mapAria}
      >{#if !big}<svg class="piece__icon" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"
        ><path d="M8 14s4.5-4.2 4.5-7.8a4.5 4.5 0 1 0-9 0C3.5 9.8 8 14 8 14Z" /><circle cx="8" cy="6.2" r="1.4" /></svg
      >{/if}<span class="piece__big-word">{venueMapWord}</span>{#if big && leadSub}<span class="piece__big-sub">{leadSub}</span>{/if}</MapLink
    >{:else if key === 'stay' && stayMap}<MapLink class={cls} parts={stayMap} changeIn="settings" testid="desk-stay-map"
      >{#if !big}<svg class="piece__icon" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"
        ><path d="M2.5 13.5v-9h11v9M2.5 9.5h11M5.5 9.5V7h3v2.5" /></svg
      >{/if}<span class="piece__big-word">{t('stay.map', locale)}</span></MapLink
    >{:else if key === 'eat'}<button type="button" class={cls} data-testid="desk-eat" aria-haspopup="dialog" onclick={(e) => void openEat(e.currentTarget)}
      >{#if !big}<svg class="piece__icon" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"
        ><path d="M4 2v5a2 2 0 0 0 4 0V2M6 2v12M11.5 14V2c-1.5 0-2.5 2-2.5 4.5S10 9 11.5 9" /></svg
      >{/if}<span class="piece__big-word">{t('eat.act', locale)}</span></button
    >{:else if key === 'board' && boardHref}<a class={cls} href={boardHref} data-testid="desk-next-board"
      ><span class="piece__big-word">{boardNew === 1 ? t('desk.next_board_one', locale) : t('desk.next_board', locale, { n: boardNew })}</span></a
    >{:else if key === 'expense'}<button type="button" class={cls} data-testid="desk-add-expense" onclick={() => creation.openExpense()}
      ><span class="piece__big-word">{t('today.add_expense', locale)}</span></button
    >{/if}
{/snippet}

<!-- THE PIECE'S ACTS (ADR-310, ADR-319): the big one and two small, the same
     three at the card's foot and fixed at the sheet's. «Salimos ahora» is the
     trip's (`TripDeparture` runs it); the rest, `act`. -->
{#snippet pieceActs(at: 'card' | 'sheet')}
  {#if tripLead}
    <div class="piece__lead-act" data-testid={at === 'card' ? 'desk-lead' : 'sheet-lead'}>
      <button type="button" class="piece__big" disabled={tripLead.busy} onclick={tripLead.run} data-testid={at === 'card' ? 'trip-departure-now' : 'sheet-departure-now'}
        ><span class="piece__big-word">{tripLead.word}</span>{#if tripLead.hint}<span class="piece__big-sub">{tripLead.hint}</span>{/if}</button
      >
    </div>
  {:else if leadKey}<div class="piece__lead-act" data-testid={at === 'card' ? 'desk-lead' : 'sheet-lead'}>{@render act(leadKey, true)}</div>{/if}
  {#if smallKeys.length > 0}
    <nav class="piece__acts" aria-label={t('ahora.actions', locale)} data-testid={at === 'card' ? 'desk-acts' : 'sheet-acts'}>
      {#each smallKeys as k (k)}{@render act(k, false)}{/each}
    </nav>
  {/if}
{/snippet}
{#snippet sheetActs()}{@render pieceActs('sheet')}{/snippet}

<!-- «Mañana» inside the piece (H5): the day's own rows, under its eyebrow. -->
{#snippet tomorrow()}
  {#if tomorrowRows.length > 0}
    <div class="piece__tomorrow" data-testid="desk-tomorrow">
      <span class="piece__tomorrow-eye">{next ? nextWhen(next.day, night, locale) : t('desk.next_tomorrow', locale)}</span>
      <ol class="piece__day piece__day--tomorrow">
        {#each tomorrowRows as r (r.key)}
          <li class="piece__row">
            <span class="piece__h">{r.h}</span>
            {#if r.map}<MapLink class="piece__rowwhat piece__factlink" parts={r.map} changeIn="settings">{r.what}</MapLink
              >{:else}<svelte:element this={r.href ? 'a' : 'span'} href={r.href} class="piece__rowwhat">{r.what}</svelte:element>{/if}
          </li>
        {/each}
      </ol>
      {#each tomorrowTrips as d (d.id)}<TripDeparture trip={d} tz={d.venue?.timezone || viewerTz} {viewerTz} {now} {locale} />{/each}
    </div>
  {/if}
{/snippet}

<section class="dband day" aria-labelledby="desk-day-h">
  <h2 id="desk-day-h" class="visually-hidden">{cap(t('desk.next_today', locale))}</h2>

  {#if errored}
    <p class="load-fail" role="alert"><span>{t('desk.next_error', locale)}</span><Button size="xs" variant="secondary" onclick={onretry}>{t('ui.retry', locale)}</Button></p>
  {:else if !settled}
    <!-- The wait holds the piece's place: the blocks under it do not move. -->
    <div class="piece piece--hollow piece--wait" aria-hidden="true">
      <span class="piece__eye"><span class="ghost-line" style:inline-size="30%">&nbsp;</span></span>
      <span class="piece__lead"><span class="ghost-line" style:inline-size="60%">&nbsp;</span></span>
      <span class="piece__sub"><span class="ghost-line" style:inline-size="40%">&nbsp;</span></span>
    </div>
  {:else if agenda && focus}
    {@const sub = headSub}
    {@const rest = headRest}
    {@const leans = !shows && focus.ref.tentative}
    <div
      class="piece on-focus"
      class:piece--gig={gig}
      class:piece--door={Boolean(headHref)}
      data-testid="desk-next"
      data-peek-from
      data-peek-day={agenda.day}
    >
      <!-- ONE FICHA, TWO SIZES (ADR-307): this card is the day's ficha folded;
           tapping it opens the same pieces in the sheet, in the same order.
           1 · What it is and when: the head (the same title as the ficha,
           `$lib/day-head`) and the day's running order. -->
      <!-- Whose (the monogram) and when, from now: «Ahora» with a step of
           weight, «En 1 h 20 min», «Hoy» (ADR-310). -->
      <span class="piece__eye" data-testid={yours ? 'desk-you-at' : undefined}
        >{@render mark(head?.eyeProject)}<span
          class="piece__rel"
          class:piece__rel--now={eyeNow}
          class:piece__rel--urgent={eyeUrgent}
          role={eyeUrgent ? 'status' : undefined}
          data-testid={eyeUrgent ? 'desk-leave-now' : undefined}>{eyeText}</span
        ></span
      >
      <!-- THE PHRASE AND ITS HOUR (ADR-310): «Viaje a Palma» and the event's
           hour at its size; a trip without its hour has a gap in its place.
           Read again when the minute ticks: polite, never twice a minute.
           An option leans, the phrase and the line under it (rule 18). -->
      <div class="piece__lead" aria-live="polite" data-testid="desk-next-now">
        <svelte:element this={headHref ? 'a' : 'span'} href={headHref} class="piece__what" data-testid="desk-next-what"
          ><Phrase phrase={headPhrase} {leans} /></svelte:element
        >
        {#if !gapTrip && headAt}<span class="piece__at">{headAt}</span>{/if}
      </div>
      <!-- The gap of a missing hour, a line of text under the phrase (30-11):
           the phrase keeps its whole line, here and in the sheet's head. -->
      {#if gapTrip}<HourGap chooser={gapLive ? chooserOf(gapTrip.id) : null} urgent={gapLive && cardAmber.holds} {locale} testid="desk-hour-gap" />{/if}
      {#if sub || rest}
        <div class="piece__sub">
          <span class:guess={leans}>{sub}</span>
          {#if rest}<span class="piece__left">{rest}</span>{/if}
        </div>
      {/if}
      {#if fresh}<span class="piece__fresh" data-testid="desk-fresh">{fresh}</span
        >{:else if pocketed}<span class="piece__fresh piece__pocket" data-testid="desk-pocket">{t('pocket.saved', locale)}</span>{/if}
      {#if many}
        <!-- More than three (ADR-237): only what is left of today, in lines;
             what is done goes. The whole day is the Day's. -->
        <p class="piece__left-head" data-testid="desk-left-head">
          <span>{t('desk.left_today', locale, { n: many.left.length })}</span>
          {#if dayDoor}<a href={dayDoor} data-testid="desk-see-all">{t('desk.see_all_n', locale, { n: many.count })} →</a>{/if}
        </p>
      {/if}
      {#if strip.length > 0}
        <!-- A DAY OF TOUR (ADR-310): the day in parts; what is now in ink, its
             thick rule and its word, never by colour alone. -->
        <ol class="piece__strip" aria-label={t('desk.strip_aria', locale)} data-testid="desk-strip">
          {#each strip as c (c.key)}
            <li>
              <svelte:element this={c.href ? 'a' : 'span'} href={c.href} class="piece__cell" aria-current={c.now ? 'time' : undefined}
                ><span>{c.now && doing ? t('desk.strip_now', locale, { what: c.word }) : c.word}</span><span class="piece__cell-h">{c.h}</span></svelte:element
              >
            </li>
          {/each}
        </ol>
      {:else if agenda.points.length > 1 && (!many || many.left.length > 0)}
        <ol class="piece__day" class:piece__day--many={many} data-testid="desk-agenda">
          {#each agenda.points as p, i (p.key)}
            {#if (!many || !agenda.past[i]) && rowsShown.has(i)}
            {@const href = rowHref(p)}
            {@const w = rowPlace(p)}
            <!-- Several projects' shows (ADR-207): a show's own row says whose, not «Show». -->
            {@const label = shows && !shows.oneProject && p.own && p.ref.row.project ? p.ref.row.project.name : cap(word(p))}
            <li
              class="piece__row"
              class:piece__row--past={agenda.past[i]}
              class:piece__row--on={!shows && i === agenda.focus}
              aria-current={!shows && i === agenda.focus ? 'time' : undefined}
              data-testid={p.main ? 'desk-agenda-main' : undefined}
            >
              <span class="piece__h">{p.at ? hour(p.at, p.tz) : t(p.pending ? 'departure.no_hour' : 'planner.all_day', locale)}</span>
              <svelte:element this={href ? 'a' : 'span'} {href} class="piece__rowwhat">
                <!-- A leg is the one shape of a leg (S3): mode, «sitio → sitio», «llega». -->
                {#if rowMarks}{@render mark(p.ref.row.project)}{/if}{#if p.what.of === 'stage'}<span class:guess={p.ref.tentative}
                    ><TripLeg leg={p.what.stage} tz={p.tz} {viewerTz} {locale} time={false} /></span
                  >{:else}<span class:guess={p.ref.tentative}
                  >{label}{p.ref.tentative ? '?' : ''}{#if w}{' · '}{w}{/if}</span
                >{/if}{#if !shows && i === agenda.current && agenda.until}<span class="piece__until"
                    >{t('desk.until', locale, { time: hour(agenda.until, p.tz) })}</span
                  >{/if}
              </svelte:element>
              {#if pieces.has('detail') && p.what.of === 'stage' && !agenda.past[i]}<div class="piece__tickets">{@render legTickets(p)}</div>{/if}
            </li>
            {/if}
          {/each}
          {#if rowsMore > 0}
            <li class="piece__row piece__more" data-testid="desk-agenda-more">
              <span class="piece__h"></span>
              <svelte:element this={headHref ? 'a' : 'span'} href={headHref} class="piece__rowwhat"
                >{t('desk.more_n', locale, { n: rowsMore })}</svelte:element
              >
            </li>
          {/if}
        </ol>
      {/if}
      {@render tomorrow()}

      <!-- 2 · What touches now: an option past its deadline, decided here;
           «Sales a las…», «¿A qué hora salís?» / «Salimos ahora», «Llego tarde». -->
      {#if pastHold}
        {#key pastHold.id}<HoldDecide id={pastHold.id} status={pastHold.status} {locale} variant="piece" onsaved={holdSaved} onfailed={holdFailed} />{/key}
      {/if}
      {#each dayTrips as d (d.trip.id)}
        <TripDeparture
          trip={d.trip}
          tz={d.tz}
          {viewerTz}
          {now}
          {locale}
          variant="piece"
          chooser={gapTrip?.id === d.trip.id ? chooserOf(d.trip.id) : null}
          onask={(live) => {
            if (tdepAsk[d.trip.id] !== live) tdepAsk = { ...tdepAsk, [d.trip.id]: live };
          }}
          onlead={(lead) => {
            if (tdepLead[d.trip.id] !== lead) tdepLead = { ...tdepLead, [d.trip.id]: lead };
          }}
          onasklocation={(asks) => {
            if (locAsk[d.trip.id] !== asks) locAsk = { ...locAsk, [d.trip.id]: asks };
          }}
        />
      {/each}
      {#if lateShown && late && actionPerf}
        <!-- H3: «Llego tarde», the sheet's own piece, for who goes. A «+ Gasto»
             of the day (another lane) sits in the actions row above. -->
        <div class="piece__late" data-testid="desk-late">
          <RoadsheetLate
            performanceId={actionPerf.id}
            {late}
            moments={sheet?.schedule?.moments ?? []}
            venueTz={actionPoint?.tz ?? null}
            {locale}
            {now}
            onsent={() => void $lateQuery.refetch()}
          />
        </div>
      {/if}

      <!-- 3 · ONE BIG ACTION AND TWO SMALL (ADR-310), at the thumb (rule 13):
           the big one is what touches now; the small ones, equal. The same
           three at the foot of the sheet (ADR-319). -->
      {@render pieceActs('card')}

      <!-- 6 · What is missing, one line at the foot (ADR-310). -->
      <CardFalta items={falta} moreHref={faltaHref} holds={cardAmber.holds && !gapTrip} saved={faltaSaved} {locale} />

      <!-- 4 and 5 · Who and the detail: in the ficha; here only when the
           company turns them on (`$lib/ficha`, a later migration). -->
      {#if pieces.has('detail')}
      {#if focus.what.of === 'stage' && agenda.points.length <= 1}<div class="piece__tickets piece__tickets--lead">{@render legTickets(focus)}</div>{/if}
      {#if todayStops.length > 0}
        <!-- ADR-293: the day's stops without a leg (the show's, your own). -->
        <div class="piece__tickets piece__tickets--lead" data-testid="desk-day-stops">
          <TripStops
            stops={todayStops}
            workspaceId={eatSpace}
            names={teamNames}
            {me}
            edits={producesIn(eatSpace)}
            tz={actionPoint?.tz ?? viewerTz}
            {viewerTz}
            city={gig ? (sheet?.venue?.city ?? actionPerf?.city ?? null) : (stay.tonight?.city ?? null)}
            {locale}
          />
        </div>
      {/if}
      {#if alsoLine}<p class="piece__fresh" data-testid="desk-also">{alsoLine}</p>{/if}
      {/if}
      {#if pieces.has('who') || pieces.has('detail')}
      {#if facts.length > 0}
        <dl class="piece__facts" data-testid="desk-facts">
          {#each facts as f (f.k)}<dt>{f.k}</dt><dd
              >{#if f.map}<MapLink class="piece__factlink" parts={f.map} changeIn="settings">{f.v}</MapLink>{:else}{f.v}{/if}</dd
            >{/each}
        </dl>
      {/if}
      {/if}
    </div>
  {:else}
    <!-- TODAY IS ALWAYS THE BIG PIECE (ADR-202 § 3): hollow, in its place. -->
    <div class="piece piece--hollow" data-testid="desk-hollow">
      <span class="piece__eye">{cap(t('desk.next_today', locale))}</span>
      <div class="piece__lead"><span class="piece__what">{t(todayHad ? 'desk.piece_done' : 'desk.piece_none', locale)}</span></div>
      <!-- The pocket's word in the hollow piece too (Neon M3): the hotel and tomorrow are kept. -->
      {#if (stayFacts.length > 0 || tomorrowRows.length > 0) && fresh}<span class="piece__fresh" data-testid="desk-fresh">{fresh}</span
        >{:else if pocketed}<span class="piece__fresh piece__pocket" data-testid="desk-pocket">{t('pocket.saved', locale)}</span>{/if}
      {#if next && tomorrowRows.length === 0}
        <div class="piece__sub">
          {#if nextHref}<a class="piece__next" href={nextHref}>{t('desk.piece_next', locale, { next: nextWords(next) })}</a
            >{:else}<span>{t('desk.piece_next', locale, { next: nextWords(next) })}</span>{/if}
          {#if nextStop}<span class="piece__left">{t('desk.you_at', locale, { time: hour(nextStop.at, next.ref.tz) })}</span
            >{:else if next.at}<span class="piece__left">{hour(next.at, next.ref.tz)}</span>{/if}
        </div>
      {/if}
      <!-- The day is over: the trips of others are not news any more (M5). -->

      {#if stayFacts.length > 0}
        <!-- H2: the hotel does not vanish when the day is over. -->
        <dl class="piece__facts piece__facts--hollow" data-testid="desk-facts">
          {#each stayFacts as f (f.k)}<dt>{f.k}</dt><dd>{f.v}</dd>{/each}
          <!-- At night, where you sleep: «abre hasta la 1» is news now (review M8). -->
        </dl>
        {#if stayMap}
          <nav class="piece__acts" class:piece__acts--single={!eatOn} aria-label={t('ahora.actions', locale)}>
            <MapLink class="piece__act" parts={stayMap} changeIn="settings" testid="desk-stay-map"
              ><svg class="piece__icon" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"
                ><path d="M2.5 13.5v-9h11v9M2.5 9.5h11M5.5 9.5V7h3v2.5" /></svg
              >{t('stay.map', locale)}</MapLink
            >
            {#if eatOn}<button type="button" class="piece__act" data-testid="desk-eat" aria-haspopup="dialog" onclick={(e) => void openEat(e.currentTarget)}
                ><svg class="piece__icon" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"
                  ><path d="M4 2v5a2 2 0 0 0 4 0V2M6 2v12M11.5 14V2c-1.5 0-2.5 2-2.5 4.5S10 9 11.5 9" /></svg
                >{t('eat.act', locale)}</button
              >{/if}
          </nav>
        {/if}
      {/if}
      {@render tomorrow()}
    </div>
  {/if}

  {#if locAskShown}
    <!-- THE ONE QUESTION ABOUT THE LOCATION (ADR-297 § 5), under the card in a
         quiet line, never inside it: it doubled the card's height and pushed
         «Mapa» down (revisión 30-11). Still explained, still asked once. -->
    <div class="day__loc" data-testid="trip-departure-location">
      <p class="day__loc-q">
        <span>{t('departure.loc_q', locale)}</span>
        <button type="button" class="day__loc-act hit" onclick={() => void here.allow()}>{t('departure.loc_yes', locale)}</button>
        <button type="button" class="day__loc-act hit" onclick={() => here.answer('no')}>{t('departure.loc_no', locale)}</button>
      </p>
      <p class="day__loc-why">{t('departure.loc_why', locale)}</p>
    </div>
  {/if}

  {#if liked}
    <!-- G2, one touch after eating (Neon): «¿Os gustó Casa Pepe?». -->
    <div class="day__liked" data-testid="desk-liked">
      <p class="day__liked-q">{t('places.liked_q', locale, { name: placeLabel(liked) })}</p>
      <div class="day__liked-acts">
        <button type="button" class="day__liked-btn" disabled={likedBusy} onclick={() => void answerLiked(liked!, 'favorite')}>{t('places.liked_yes', locale)}</button>
        <button type="button" class="day__liked-btn" disabled={likedBusy} onclick={() => void answerLiked(liked!, 'avoid')}>{t('places.liked_no', locale)}</button>
        <button type="button" class="day__liked-btn" disabled={likedBusy} onclick={() => void answerLiked(liked!, 'meh')}>{t('places.liked_meh', locale)}</button>
      </div>
    </div>
  {/if}

  {#if Eat && eatOn}
    <Eat
      open={eatOpen}
      onclose={() => closeLocalSheet('eat')}
      targets={eatTargets}
      workspaceId={eatSpace}
      workspaceIds={workspaces.map((w) => w.id)}
      day={today}
      performanceId={gig ? (actionPerf?.id ?? null) : null}
      meal={eatOrder}
      stops={eatStops}
      names={teamNames}
      {me}
      tz={actionPoint?.tz ?? road?.tz ?? viewerTz}
      {viewerTz}
      {now}
      {locale}
    />
  {/if}

  {#if outside && settled && !errored}
    {#if onclearscope}
      <p class="day__outside" data-testid="desk-outside">
        <button type="button" class="day__outside-door" onclick={onclearscope}
          >{outside}<span class="visually-hidden">. {t('desk.outside_clear', locale)}</span></button
        >
      </p>
    {:else}
      <p class="day__outside" data-testid="desk-outside">{outside}</p>
    {/if}
  {/if}
</section>

<style>
  .day {
    display: grid;
    gap: var(--space-s);
  }

  /* THE FILLED PIECE (design-system rules 1 and 2): the one surface of the
     screen with a fill, its own ink; what sits on it reads that ink. */
  /* Its fill, ink and the contracts of what sits on it: `.on-focus`
     (base.css), shared with the head of the ficha it grows into. */
  .piece {
    position: relative;
    display: grid;
    gap: var(--space-s);
    padding: var(--space-m);
    border-radius: var(--radius-xl);
  }
  .piece--door {
    cursor: pointer;
  }
  /* NO WASH OVER THE WHOLE CARD (Marco, 29 and 30-11): under the pointer the
     card keeps its colour; each thing that can be touched says so on its
     own, quietly (the title, a row, an act). */
  .piece a {
    color: inherit;
    text-decoration: none;
  }
  .piece a:hover {
    text-decoration: none;
  }
  /* The same piece with nothing in it: no fill, its edge (rule 4). */
  .piece--hollow {
    background: transparent;
    color: var(--text-color);
    border: var(--line-hairline) solid var(--surface-hollow-edge);
    --identity-tint-base: var(--bg);
  }
  .piece--wait {
    color: var(--text-faint);
  }
  .piece__mark {
    display: inline-flex;
    flex: none;
    vertical-align: baseline;
    margin-inline-end: var(--space-xs);
  }
  .piece__eye {
    display: flex;
    align-items: center;
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    letter-spacing: var(--mono-letter-spacing-loose);
    text-transform: uppercase;
    color: var(--surface-focus-muted);
  }
  /* «Ahora» says so with a step of weight and the full ink, never by colour alone. */
  .piece__rel--now {
    color: var(--text-color);
    font-weight: var(--today-weight);
  }
  /* The screen's hurry (ADR-319): amber and a step of weight, never colour alone. */
  .piece__rel--urgent {
    color: var(--signal-urgent);
    font-weight: var(--signal-urgent-weight);
  }
  .piece--hollow .piece__eye {
    color: var(--text-faint);
  }
  /* The phrase and its hour, one size (rule 6, ADR-310): the one headline
     of the card. The gap of a missing hour goes under it, at text size. */
  .piece__lead {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-xs) var(--space-s);
    font-family: var(--font-display);
    font-size: var(--display-piece);
    line-height: 1.02;
  }
  .piece__what {
    flex: 1 1 10rem; /* the phrase's least before its hour drops under it */
    min-inline-size: 0;
    text-wrap: balance;
  }
  /* The whole piece is a door (desktop and mobile): clicking/tapping anywhere
     on the card opens the headline's pase; nested links and action buttons sit
     above this overlay so their own targets still win. */
  a.piece__what {
    text-decoration: none;
  }
  a.piece__what::after {
    content: '';
    position: absolute;
    inset: 0;
    z-index: 0;
    border-radius: inherit;
  }
  a.piece__what:focus-visible {
    text-decoration: none;
  }
  /* The whole card opens (revisión 30-11): the title is the one control and
     the card its area (`::after`); under the pointer neither underlines nor
     washes. Only the buttons and the rows, above it, have their own door. */
  a.piece__what:focus-visible {
    outline: none;
  }
  a.piece__what:focus-visible::after {
    outline: var(--focus-width) solid var(--focus-color);
    outline-offset: var(--focus-offset);
  }
  .piece__at {
    flex: none;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  /* NOTHING TODAY, A SMALLER PIECE (ADR-234, amending ADR-202 § 3): still in
     its place and hollow, but what waits and what comes lead the screen. */
  .piece--hollow .piece__lead {
    color: var(--heading-color);
    font-size: var(--text-xl) /* headline: the hollow piece, never beside the full one */;
  }
  .piece--hollow {
    gap: var(--space-xs);
    padding-block: var(--space-s);
  }
  .piece__tomorrow {
    display: grid;
    gap: var(--space-2xs);
    padding-block-start: var(--space-s);
    border-block-start: var(--line-hairline) solid var(--surface-focus-rule);
  }
  .piece__tomorrow-eye {
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    letter-spacing: var(--mono-letter-spacing-loose);
    text-transform: uppercase;
    color: var(--surface-focus-muted);
  }
  .piece__day--tomorrow {
    padding-block-start: 0;
    border-block-start: 0;
  }
  .piece--hollow .piece__tomorrow {
    border-block-start-color: var(--surface-hollow-edge);
  }
  .piece--hollow .piece__tomorrow-eye,
  .piece--hollow .piece__h {
    color: var(--text-faint);
  }
  .piece--hollow .piece__rowwhat {
    color: var(--text-color);
  }
  .piece__sub {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: var(--space-s);
    font-size: var(--text-m);
    color: var(--surface-focus-muted);
  }
  .piece--hollow .piece__sub {
    color: var(--text-muted);
  }
  .piece__left {
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    font-variant-numeric: tabular-nums;
    letter-spacing: var(--mono-letter-spacing);
    white-space: nowrap;
  }
  .piece__next {
    padding: var(--space-2xs) var(--space-xs);
    margin-block: calc(-1 * var(--space-2xs));
    margin-inline: calc(-1 * var(--space-xs));
    border-radius: var(--radius-m);
    text-decoration: none;
    transition:
      background var(--transition),
      color var(--transition);
  }
  .piece__next:hover {
    background: color-mix(in oklch, var(--text-color) 4%, transparent);
    color: var(--heading-color);
    text-decoration: none;
  }
  .piece__fresh {
    font-size: var(--text-xs);
    color: var(--surface-focus-faint);
  }
  /* A leg's tickets (G4), under its line in the day's column, in the piece's ink. */
  /* Over the piece's door and the row's link (Neon B1): a tap on a ticket
     opens the ticket, on a desktop too. */
  .piece__tickets {
    position: relative;
    z-index: 3;
    grid-column: 2;
    --tk-ink: var(--surface-focus-ink);
    --tk-faint: var(--surface-focus-muted);
    --stop-ink: var(--surface-focus-ink);
    --stop-faint: var(--surface-focus-muted);
  }
  .piece__tickets--lead {
    grid-column: auto;
  }

  /* THE DAY inside the piece: hour · what, the hours in one column. */
  .piece__day,
  .piece__facts {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: var(--space-xs) var(--space-s);
    margin: 0;
    padding: var(--space-s) 0 0;
    list-style: none;
    border-block-start: var(--line-hairline) solid var(--surface-focus-rule);
    font-size: var(--text-s);
  }
  .piece__row {
    display: grid;
    grid-column: 1 / -1;
    grid-template-columns: subgrid;
    align-items: baseline;
    padding-block: var(--space-2xs);
    padding-inline: var(--space-xs);
    margin-inline: calc(-1 * var(--space-xs));
    border-radius: var(--radius-s);
    transition: background var(--transition);
  }
  .piece__row {
    --leg-faint: var(--surface-focus-muted);
  }
  .piece__row--past {
    color: var(--surface-focus-faint);
    --leg-faint: var(--surface-focus-faint);
  }
  /* WHAT IS NEXT, WITHOUT A BLOCK (Marco, 29 and 30-11): no fill, no bar,
     no bold. Its hour in the piece's full ink (the others are faint) and a
     dot hung in the margin before it, so the column of hours stays exact.
     Ink, never amber: amber is the screen's one hurry (ADR-284). */
  .piece__row--on .piece__h {
    position: relative;
    color: var(--surface-focus-ink);
  }
  .piece__row--on .piece__h::before {
    content: '';
    position: absolute;
    inset-inline-end: calc(100% + var(--space-2xs));
    inset-block-start: 50%;
    inline-size: var(--dot-s);
    block-size: var(--dot-s);
    border-radius: var(--radius-50);
    background: currentColor;
    transform: translateY(-50%);
  }
  .piece__h,
  .piece__facts dt {
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    letter-spacing: var(--mono-letter-spacing);
    font-variant-numeric: tabular-nums;
    color: var(--surface-focus-faint);
  }
    .piece__facts dt {
    text-transform: uppercase;
  }
  .piece--hollow .piece__facts {
    border-block-start-color: var(--surface-hollow-edge);
  }
  .piece--hollow .piece__facts dt {
    color: var(--text-faint);
  }
  .piece--hollow .piece__acts :global(.piece__act) {
    background: var(--bg-hover);
  }
  .piece__facts dd {
    margin: 0;
    min-inline-size: 0;
  }
  /* The hotel with an address opens the map (ADR-256): a link, so it says so. */
  .piece__facts :global(.piece__factlink) {
    display: inline-flex;
    align-items: center;
    min-block-size: var(--touch-target);
    position: relative;
    z-index: 2;
    color: inherit;
    text-decoration: underline;
    text-decoration-color: var(--surface-focus-muted);
    text-underline-offset: 0.2em;
  }
  .piece__facts :global(.piece__factlink:hover) {
    color: inherit;
    text-decoration-color: currentColor;
  }
  /* «hasta 19h»: the stop you are in says until when (amended rule 6). */
  .piece__until {
    margin-inline-start: var(--space-xs);
    font-size: var(--text-s);
    color: var(--text-muted);
  }
  /* THE STRIP of a day of tour (ADR-310): equal cells; now is ink, a thick rule, its word. */
  .piece__strip {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: 1fr;
    gap: var(--space-xs);
    margin: 0;
    padding: var(--space-s) 0 0;
    list-style: none;
    border-block-start: var(--line-hairline) solid var(--border-color-light);
  }
  .piece__cell {
    position: relative;
    z-index: 2;
    display: grid;
    gap: var(--space-2xs);
    align-content: start;
    min-block-size: var(--touch-target);
    padding-block-start: var(--space-xs);
    border-block-start: var(--line) solid var(--border-color-light);
    font-size: var(--text-s);
    line-height: 1.3;
    color: var(--text-muted);
    text-decoration: none;
  }
  .piece__cell[aria-current] {
    border-block-start-color: var(--text-color);
    color: var(--text-color);
    font-weight: var(--today-weight);
  }
  .piece__cell-h {
    font-family: var(--font-mono);
    letter-spacing: var(--mono-letter-spacing);
    font-variant-numeric: tabular-nums;
  }
  .piece__rowwhat {
    min-inline-size: 0;
    text-decoration: none;
  }
  /* Only a row with its own door stands over the card's: a row that opens
     nothing lets the touch through to the card (revisión 30-11). */
  a.piece__rowwhat,
  button.piece__rowwhat,
  .piece__day :global(a.piece__rowwhat) {
    position: relative;
    z-index: 2;
  }
  /* 44 px to the thumb without spacing the day out (review M8): the row's
     link reaches up and down to the touch target, invisibly. */
  a.piece__rowwhat::after {
    content: '';
    position: absolute;
    inset-block: min(0px, calc((100% - var(--touch-target)) / 2));
    inset-inline: 0;
  }
  /* A row opens its own ficha: the whole row lights quietly, as before
     ADR-307 § 8 (Marco, 30-11); its words never underline. */
  @media (hover: hover) and (pointer: fine) {
    .piece__row:has(a.piece__rowwhat:hover) {
      background: var(--surface-focus-row-hover);
    }
  }
  .piece__left-head {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: var(--space-xs) var(--space-m);
    margin: 0;
    padding-block-start: var(--space-s);
    border-block-start: var(--line-hairline) solid var(--surface-focus-rule);
    font-size: var(--text-s);
  }
  .piece__left-head a {
    position: relative;
    z-index: 2;
    padding: var(--space-2xs) var(--space-xs);
    margin-block: calc(-1 * var(--space-2xs));
    margin-inline: calc(-1 * var(--space-xs));
    border-radius: var(--radius-m);
    color: var(--surface-focus-muted);
    text-decoration: none;
    transition:
      background var(--transition),
      color var(--transition);
  }
  .piece__left-head a:hover {
    background: var(--surface-focus-act);
    color: var(--surface-focus-ink);
    text-decoration: none;
  }
  .piece__left-head + .piece__day--many {
    border-block-start: 0;
  }
  .piece__late {
    position: relative;
    z-index: 2;
    display: grid;
  }
  /* The location's question: a quiet line under the card (revisión 30-11). */
  .day__loc {
    display: grid;
    gap: var(--space-2xs);
    margin-block-start: var(--space-xs);
    font-size: var(--text-s);
  }
  .day__loc-q {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--space-2xs) var(--space-s);
    margin: 0;
    color: var(--text-color);
  }
  .day__loc-act {
    appearance: none;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    font-weight: 500;
    text-decoration: underline;
    text-decoration-thickness: var(--line-hairline);
    text-underline-offset: var(--link-underline-offset);
    cursor: pointer;
  }
  .day__loc-why {
    margin: 0;
    color: var(--text-muted);
  }
  .day__liked {
    display: grid;
    gap: var(--space-xs);
    padding: var(--space-s) var(--space-m);
    border: var(--line-hairline) solid var(--border-color-dark);
    border-radius: var(--radius);
  }
  .day__liked-q {
    margin: 0;
    font-weight: 500;
    color: var(--heading-color);
  }
  .day__liked-acts {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, var(--piece-act-min)), 1fr));
    gap: var(--space-xs);
  }
  .day__liked-btn {
    min-block-size: var(--field-size);
    padding-inline: var(--space-s);
    border: var(--line-hairline) solid var(--border-color-dark);
    border-radius: var(--radius-m);
    background: none;
    color: var(--heading-color);
    font: inherit;
    font-size: var(--text-s);
    cursor: pointer;
  }
  .day__liked-btn:first-child {
    border-color: var(--heading-color);
    font-weight: 500;
  }
  .day__liked-btn:disabled {
    opacity: 0.5;
  }
  .day__outside {
    margin: 0;
    padding-inline: var(--space-xs);
    font-size: var(--text-s);
    color: var(--text-muted);
  }
  /* A door that reads as the line it was: the muted text, underlined on
     hover, as `.link-arrow` does. */
  .day__outside-door {
    padding: var(--space-2xs) var(--space-xs);
    margin-block: calc(-1 * var(--space-2xs));
    margin-inline: calc(-1 * var(--space-xs));
    border: 0;
    border-radius: var(--radius-m);
    background: none;
    color: inherit;
    font: inherit;
    text-align: start;
    cursor: pointer;
    transition:
      background var(--transition),
      color var(--transition);
  }
  @media (hover: hover) {
    .day__outside-door:hover {
      background: color-mix(in oklch, var(--text-color) 4%, transparent);
      color: var(--text-color);
      text-decoration: none;
    }
  }
</style>
