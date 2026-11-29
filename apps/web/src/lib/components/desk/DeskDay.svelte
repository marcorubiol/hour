<script lang="ts">
  /**
   * THE DAY, Hoy's first block (ADR-202 § 2 to § 5, ADR-203 § 2 and § 4): the
   * one filled surface of the screen, with the day's agenda inside it.
   *
   *   ┌ MMI Lo siguiente ─────────────────────┐
   *   │ MaMeMi                            16h │  whose and its hour, one size
   *   │ Prensa · Ràdio Girona       en 2 h 10 │  what, where, and the countdown
   *   │ ───────────────────────────────────── │
   *   │ 10h   Ensayo · Sala 2                 │  the day, gone by dimmed
   *   │ 16h   Prensa · Ràdio Girona           │  the focus marked
   *   └───────────────────────────────────────┘
   *
   * TWO OR MORE PERFORMANCES TODAY, none weighs more (ADR-207): the headline
   * is their project, or «2 funciones»; every hour on the right at one size
   * («12h · 21h»), and under it when the first starts. The rows lose the
   * focus's weight and, with several projects, a show's row says whose.
   *
   * Doing something, the big hour is until when («→ 17h») and under it how
   * much is left. ON A GIG DAY it opens with what Ahora used to show
   * (ADR-146, that mode is gone): the venue's contact, the load, the hotel,
   * who goes, and Llamar, Mapa and Hoja across the whole width, for the
   * thumb. The rest of Ahora (the past of the running order, the legs with
   * their booking codes, the details, the board) is behind «Hoja».
   *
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
  import TripDeparture from '$lib/components/TripDeparture.svelte';
  import { firstLeg } from '$lib/departure';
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
  import { companyPlacesQuery } from '$lib/company-place-feed';
  import { mapsPref } from '$lib/maps-app.svelte';
  import { session } from '$lib/session.svelte';
  import type { EatTarget } from '$lib/components/EatSheet.svelte';
  import type { AppLate } from '$lib/roadsheet-late';
  import { peopleOf } from '$lib/people';
  import { timedStages, type PulseNext } from '$lib/pulse';
  import type { AgendaPoint, DayAgenda } from '$lib/day-agenda';
  import { manyDay, nextWhen, piecePerformance, rowsSayCity, showsDay, tomorrowInPiece, whoGoes, yourStop } from '$lib/hoy';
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

  const kindLabel = (kind: SlipKind, voice?: Voice) => t(`planner.kind_${kind}`, locale, undefined, voice);
  const cap = (s: string) => (s ? s[0].toLocaleUpperCase() + s.slice(1) : s);
  /** «7h30», never «07h30»: one register in the whole piece (S4, review M7). */
  const hour = (iso: string, tz: string | null) => hourMark(dualTime(iso, tz, viewerTz).primary).replace(/^0(\d)/, '$1');
  const nbsp = (s: string) => s.replace(/ /g, ' ');
  /** «1 h 20 min», one figure that never breaks. */
  function duration(minutes: number): string {
    const { h, m } = countdownParts(minutes);
    return nbsp(h === 0 ? t('desk.dur_min', locale, { m }) : m === 0 ? t('desk.dur_h', locale, { h }) : t('desk.dur_hm', locale, { h, m }));
  }
  function inWords(minutes: number): string {
    const { h, m } = countdownParts(minutes);
    return nbsp(h === 0 ? t('ahora.in_min', locale, { m }) : m === 0 ? t('ahora.in_h', locale, { h }) : t('ahora.in_hm', locale, { h, m }));
  }

  /** What a point IS, in the house words: the moment, the mode, the kind. */
  function word(p: AgendaPoint): string {
    const w = p.what;
    if (w.of === 'stage') return t(`planner.mode_${w.mode}`, locale);
    if (w.of === 'date') return w.label || kindLabel((['show', 'rehearsal', 'residency', 'travel_day', 'press', 'day_off'].includes(w.kind) ? w.kind : 'other') as SlipKind);
    if (w.label) return w.label;
    return w.key ? t(momentWordKey(w.key), locale, undefined, tradeFor(perfWorkspaceId(p.ref.row))) : '';
  }
  /** Where a point is, small: the venue and city, a stage's route, a date's place.
   *  `city: false` leaves the city out (the day's rows in one city, `rowsSayCity`). */
  function placeParts(p: AgendaPoint, city = true): string[] {
    const w = p.what;
    const some = (xs: (string | null | undefined)[]) => xs.filter((x): x is string => Boolean(x));
    if (w.of === 'stage') {
      // The places, not the cities (S3, `TripLeg`): «Poblenou → Sants».
      return some([legRoute(w.stage), w.stage.arrive_at ? t((w.stage as { arrive_estimated?: boolean }).arrive_estimated ? 'departure.arrives_about' : 'ahora.arrives', locale, { time: hour(w.stage.arrive_at, w.stage.arrive_tz ?? p.tz) }) : null]);
    }
    const sl = pulseSlip(p.ref, agenda?.day ?? today, slipCtx);
    const title = p.ref.of === 'date' ? (p.ref.row as DateEvent).title : null;
    // A trip is named by its ends and its title goes after (ADR-257).
    return some([sl.name === title && title === word(p) ? null : sl.name, title && title !== word(p) && title !== sl.name ? title : null, city && sl.city && sl.city !== sl.name ? sl.city : null]);
  }
  const place = (p: AgendaPoint, city = true) => placeParts(p, city).join(' · ');
  /* A hold says what it is in the house word («1.ª opción · vence lun»). */
  function holdLabel(p: AgendaPoint): string | null {
    const sl = pulseSlip(p.ref, agenda?.day ?? today, slipCtx);
    if (sl.cert !== 'hold' || !sl.hold) return null;
    const rank = statusWord(sl.hold.rank ? `hold_${sl.hold.rank}` : 'hold', locale);
    return sl.hold.expires ? `${rank} · ${holdDeadlineLabel(sl.hold.expires, today, locale, LOCALE_TAG[locale], true)}` : rank;
  }

  let focus = $derived(agenda && agenda.focus !== null ? agenda.points[agenda.focus] : null);
  let doing = $derived(agenda?.headline === 'doing');
  /** Two or more performances today (ADR-207), else null: the focus speaks. */
  let shows = $derived(agenda ? showsDay(agenda) : null);
  /** More than three (ADR-237): the piece counts the day, the rows are what is left. */
  let many = $derived(agenda ? manyDay(agenda, now) : null);
  /** What of today has gone by: on a phone, one fold line (ADR-256). */
  let pastN = $derived(agenda && !many ? agenda.past.filter(Boolean).length : 0);
  let pastOpen = $state(false);
  let pastFold = $derived(pastN > 1 && !pastOpen);
  let dayDoor = $derived(agenda && lensOn('planner') ? plannerDayHref('day', agenda.day) : null);
  /* THE HOUR AT THE SIZE OF THE THING (ADR-202 § 4, ADR-207): whose on the
     left (the project; without one, the venue, else the city), its hour on
     the right; doing something, until when. The word of the moment goes
     down to the second line, with its «?» and where. */
  let lead = $derived.by(() => {
    if (!focus) return { what: '', sub: [] as string[] };
    const w = cap(word(focus)) + (focus.ref.tentative ? '?' : '');
    const parts = placeParts(focus);
    const name = focus.ref.row.project?.name;
    if (name) return { what: name, sub: [w, ...parts] };
    const sl = focus.ref.of === 'performance' ? pulseSlip(focus.ref, agenda?.day ?? today, slipCtx) : null;
    const by = sl ? sl.name || sl.city || '' : '';
    return by ? { what: by, sub: [w, ...parts.filter((x) => x !== by)] } : { what: w, sub: parts };
  });
  let what = $derived(lead.what);
  let at = $derived.by(() => {
    if (!focus) return '';
    if (doing && agenda?.until) return `→ ${hour(agenda.until, focus.tz)}`;
    // A trip still without its hour says so, never «todo el día» (ADR-297).
    return focus.at ? hour(focus.at, focus.tz) : t(focus.pending ? 'departure.no_hour' : 'planner.all_day', locale);
  });
  /* The second line: what and where, and how long (the countdown, or what is left). */
  let where = $derived(focus ? [...lead.sub, holdLabel(focus)].filter(Boolean).join(' · ') : '');
  let left = $derived.by(() => {
    if (!focus) return '';
    if (doing) return agenda?.until ? t('desk.piece_left', locale, { dur: duration(minutesTo(agenda.until, now)) }) : '';
    return focus.at ? inWords(minutesTo(focus.at, now)) : '';
  });
  /* The rows say their city only when the day goes through more than one:
     with one, the line under the title already says it. A leg is a route. */
  let rowsCity = $derived.by(() => {
    const a = agenda;
    if (!a) return false;
    return rowsSayCity(a.points.filter((p) => p.what.of !== 'stage').map((p) => pulseSlip(p.ref, a.day, slipCtx).city));
  });
  /* SEVERAL SHOWS (ADR-207): the headline is the day, not one of them. */
  /** The shows speak their spaces' trade (ADR-199): one, its own; several, the neutral word. */
  let showsVoice = $derived.by((): Voice => {
    const voices = new Set((shows?.shows ?? []).map((p) => tradeFor(perfWorkspaceId(p.ref.row))));
    return voices.size === 1 ? [...voices][0] : 'mixed';
  });
  /** «2 funciones», «2 shows». */
  const showsCount = (s: NonNullable<typeof shows>) => t('desk.shows_n', locale, { n: s.shows.length }, showsVoice);
  let showsWhat = $derived(shows ? (shows.oneProject && !many ? shows.shows[0].ref.row.project!.name : showsCount(shows)) : '');
  let showsAt = $derived(
    shows ? shows.hours.map((p) => hour(p.at!, p.tz)).join(shows.shows.length > 2 ? ' … ' : ' · ') || t('planner.all_day', locale) : '',
  );
  let showsWhere = $derived.by(() => {
    const s = shows;
    if (!s || !agenda) return '';
    const cities = new Set(s.shows.map((p) => pulseSlip(p.ref, agenda.day, slipCtx).city).filter(Boolean));
    if (many) {
      // «3 en marcha · 9 ciudades» (ADR-237): counted, not listed.
      return [
        many.on > 0 ? t('desk.shows_on_n', locale, { n: many.on }) : null,
        cities.size > 1 ? t('desk.cities_n', locale, { n: cities.size }) : [...cities][0],
      ]
        .filter(Boolean)
        .join(' · ');
    }
    return [s.oneProject ? showsCount(s) : null, ...cities].filter(Boolean).join(' · ');
  });
  let showsLeft = $derived.by(() => {
    const s = shows;
    if (!s) return '';
    if (s.on) return agenda?.until ? t('desk.shows_on_until', locale, { time: hour(agenda.until, s.on.tz) }) : t('desk.shows_on', locale);
    const m = s.ahead?.at ? minutesTo(s.ahead.at, now) : 0;
    return m > 0 ? t(s.begun ? 'desk.shows_next' : 'desk.shows_first', locale, { dur: duration(m) }, showsVoice) : '';
  });
  /* BETWEEN TWO THINGS OF TODAY, you are free until the next (ADR-256): a
     written end («Dinar 15–16h») leaves a gap, and the card says so. */
  let free = $derived(agenda && agenda.current === null && agenda.next !== null && agenda.past.some(Boolean) ? agenda.points[agenda.next] : null);
  let eye = $derived(
    shows
      ? shows.on
        ? t('ahora.title', locale)
        : cap(t('desk.next_today', locale))
      : free?.at
        ? t('desk.free_until', locale, { time: hour(free.at, free.tz) })
        : focus
          ? t(doing ? 'ahora.title' : 'desk.band_next', locale)
          : '',
  );
  /** The overline's monogram: the focus's project, or the one project of the day's shows. */
  let eyeProject = $derived(shows ? (shows.oneProject ? shows.shows[0].ref.row.project : null) : focus?.ref.row.project);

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
  /** Where «Mapa» goes; the link picks the app (ADR-206). */
  let mapParts = $derived.by(() => {
    if (sheet) {
      const v = sheet.venue;
      return v?.address ? [v.address, v.city ?? sheet.city] : [v?.name ?? sheet.venue_name, v?.city ?? sheet.city];
    }
    if (focus?.what.of === 'stage') return [stagePlace(focus.what.stage.to_city, focus.what.stage.to_place)];
    if (actionPerf) return [actionPerf.venue_name, actionPerf.city];
    return [];
  });
  let map = $derived(mapsHref(mapParts) !== null);
  /** The venue's map says where it goes when the hotel's sits beside it (H2): «Mapa · teatro». */
  /* It says where it goes from the start, not once the sheet lands (M5):
     the venue, or the leg's end when the piece is a trip. */
  let venueMapWord = $derived(
    !sheet && focus?.what.of === 'stage'
      ? t('stay.dest_map', locale)
      : actionPerf
        ? t('stay.venue_map', locale, undefined, tradeFor(perfWorkspaceId(actionPerf)))
        : t('ahora.map', locale),
  );
  /** The headline's door (ADR-223): the pase of the thing that rules the piece, the
      focus when it has one, else the day's main performance. With several shows the
      headline is the day's, not one of them: no door. */
  let headHref = $derived.by(() => {
    if (!agenda || !focus || shows) return undefined;
    return pulseSlip(focus.ref, agenda.day, slipCtx).href ?? actionSlip?.href ?? undefined;
  });
  // Without its project (read through a bolo: a guest) nobody here edits «quién va».
  let whoHref = $derived(gig && actionSlip?.href && actionPerf?.project ? `${actionSlip.href}#who-goes` : null);
  /* «Tablón · 3 nuevos» (plan 2026-10-22 § 3.3): only when it has news. */
  let boardHref = $derived(actionSlip?.href && boardNew > 0 ? `${actionSlip.href}#board` : null);

  /* «TU HORA» (ADR-234): the list of who goes names you, so the big hour is the
     first stop of the day, «Estás a las», until it comes. Not with several
     shows (the headline is the day's), nor once something is under way. */
  let stop = $derived(!shows && actionPerf && actionPoint ? yourStop(actionPerf, me) : null);
  /* Only while the piece is on the performance itself: a train before it
     stays the headline (it is what you do first). */
  let onPerf = $derived(Boolean(focus && actionPerf && focus.ref.of === 'performance' && focus.ref.row.id === actionPerf.id));
  let yours = $derived(stop && onPerf && !doing && Date.parse(stop.at) > now.getTime() ? stop : null);
  let yoursWord = $derived.by(() => {
    if (!yours || !actionPerf) return '';
    // When the earliest stop IS the performance itself (no load-in/soundcheck),
    // keep the project/venue headline instead of a generic «Show» (ADR-207).
    if (yours.key === 'start' && !yours.label) return '';
    const w = cap(yours.label || (yours.key ? t(momentWordKey(yours.key), locale, undefined, tradeFor(perfWorkspaceId(actionPerf))) : ''));
    // An option still leans: its «?» stays (design-system rule 18).
    return w && focus?.ref.tentative ? `${w}?` : w;
  });

  let headEye = $derived(yours ? t('desk.you_at_eye', locale) : eye);
  let headWhat = $derived(yours ? yoursWord || what : shows ? showsWhat : what);
  let headAt = $derived(yours && actionPoint ? hour(yours.at, actionPoint.tz) : shows ? showsAt : at);
  let headSub = $derived(
    yours && yoursWord && actionPoint
      ? [place(actionPoint), holdLabel(actionPoint)].filter(Boolean).join(' · ')
      : shows
        ? showsWhere
        : where,
  );
  let headRest = $derived(yours ? inWords(minutesTo(yours.at, now)) : shows ? showsLeft : left);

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
  let leaveShown = $derived(Boolean(leave && road && now.getTime() < leaveUntil));
  const shortHour = (iso: string, tz: string | null) => hour(iso, tz).replace(/^0(\d)/, '$1');
  let leaveLine = $derived(
    leave && road
      ? t('leave.line', locale, { leave: shortHour(new Date(leaveMs).toISOString(), road.depart_tz ?? road.tz), arrive: shortHour(leave.arrive_at, road.arrive_tz ?? road.tz) })
      : '',
  );
  let leaveHow = $derived(leave ? (leave.traffic ? t('leave.traffic', locale, { dur: duration(Math.round(leave.seconds / 60)) }) : t('leave.no_traffic', locale)) : '');
  /* The active notice (Neon on G3): in the half hour before, and «sal ya». */
  let leaveNow = $derived(leave && leaveShown ? leaveAlert(leaveMs, Date.parse(leave.arrive_at), now.getTime()) : null);
  let leaveNotice = $derived(leaveNow ? (leaveNow.kind === 'now' ? t('leave.now', locale) : t('leave.soon', locale, { m: leaveNow.minutes })) : '');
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
  let acts = $derived(Boolean(call?.phone || map || stayMap || eatOn));
  let actsN = $derived([call?.phone, map, stayMap, eatOn].filter(Boolean).length);
  let eatSpace = $derived((actionPerf ? perfWorkspaceId(actionPerf) : null) ?? stay.tonight?.workspace_id ?? road?.workspaceId ?? workspaces[0]?.id ?? '');
  let Eat = $state<typeof import('$lib/components/EatSheet.svelte').default | null>(null);
  let eatOpen = $state(false);
  async function openEat() {
    if (!Eat) Eat = (await import('$lib/components/EatSheet.svelte')).default;
    eatOpen = true;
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
  const placesQuery = createQuery(ownedStore(() => companyPlacesQuery(workspaces.map((w) => w.id), locale, placesCtx, settled)));
  let companyPlaces = $derived(($placesQuery.data?.items ?? []) as CompanyPlace[]);
  let placesHere = $derived(placesFor(companyPlaces, placesCtx).slice(0, 4));
  const placeLabel = (p: CompanyPlace) => placeName(p, seenNames.map) ?? t('places.google_place', locale);
  /** Several cities today: each place says its own (review M8). */
  let placesCities = $derived(new Set(placesHere.map((p) => p.city?.trim()).filter(Boolean)).size > 1);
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
</script>

<!-- WHOSE IT IS, at a glance: the project's monogram, glyph first (identity
     norms). Over the filled piece it retints through IdentityMark's own
     contract (`--identity-tint-base`, set on `.piece`). -->
{#snippet mark(project: ProjectLite | null | undefined)}
  {#if project}<span class="piece__mark"
      ><IdentityMark mini accent={accentVarFor(project)} name={project.name} initials={project.initials} /></span
    >{/if}
{/snippet}

<!-- G2: your places of here, back on their own; one per line (review B5).
     Google's own link for a Google place, the app this device prefers for
     yours (MapLink), and no map to a place to avoid. -->
{#snippet placesRows()}
  {#if placesHere.length > 0}
    <dt>{t('places.here', locale)}</dt>
    <dd>
      <ul class="piece__places" role="list" data-testid="desk-places">
        {#each placesHere as p (p.id)}
          {@const label = `${placeLabel(p)}${placesCities && p.city ? ` (${p.city})` : ''}`}
          <li>
            {#if p.kind === 'avoid'}<span>{label}</span
              >{:else if p.google_place_id}<a class="piece__factlink" href={placeHref(p, mapsPref.app ?? 'apple')} target="_blank" rel="noopener noreferrer">{label}</a
              >{:else}<MapLink class="piece__factlink" parts={[p.name, p.address ?? p.city]} build={(app) => placeHref(p, app)} fallback="google" changeIn="settings"
                >{label}</MapLink
              >{/if}
            <span class="piece__placekind" data-kind={p.kind}>{t(`places.kind_${p.kind}`, locale).toLocaleLowerCase()}</span
            >{#if p.said?.full_name}<span class="piece__placewho" data-testid="desk-place-who">{p.said.full_name.trim().split(/\s+/)[0]}</span>{/if}
            <!-- Who said it and why (Neon B2): an «evitar» without its reason helps nobody. -->
            {#if p.note}<span class="piece__placenote" data-testid="desk-place-note">{p.note}</span>{/if}
          </li>
        {/each}
        {#if placesHere.some(fromOsm)}<li class="piece__placecredit">{t('stops.osm_credit', locale)}</li>{/if}
      </ul>
    </dd>
  {/if}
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
    <div class="piece" class:piece--gig={gig} class:piece--door={Boolean(headHref)} data-testid="desk-next">
      <span class="piece__eye" data-testid={yours ? 'desk-you-at' : undefined}>{@render mark(yours ? actionPerf?.project : eyeProject)}{headEye}</span>
      <!-- The headline is read again when the minute ticks: polite, never twice a minute.
           An option leans, the headline and the line under it (design-system
           rule 18); with several shows the headline is the day's: only a row leans. -->
      <div class="piece__lead" aria-live="polite" data-testid="desk-next-now">
        <svelte:element this={headHref ? 'a' : 'span'} href={headHref} class="piece__what" class:guess={leans} data-testid="desk-next-what"
          >{headWhat}</svelte:element
        >
        <span class="piece__at">{headAt}</span>
      </div>
      {#if sub || rest}
        <div class="piece__sub">
          <span class:guess={leans}>{sub}</span>
          {#if rest}<span class="piece__left">{rest}</span>{/if}
        </div>
      {/if}
      {#if fresh}<span class="piece__fresh" data-testid="desk-fresh">{fresh}</span
        >{:else if pocketed}<span class="piece__fresh piece__pocket" data-testid="desk-pocket">{t('pocket.saved', locale)}</span>{/if}
      {#if focus.what.of === 'stage' && agenda.points.length <= 1}<div class="piece__tickets piece__tickets--lead">{@render legTickets(focus)}</div>{/if}

      {#if leaveShown}
        <!-- G3: the morning's question, answered; with its notice on the day. -->
        <p class="piece__leave" data-testid="desk-leave">
          {#if leaveNotice}<span class="piece__leave-now" role="status" data-testid="desk-leave-now">{leaveNotice}</span>{/if}
          <span class="piece__leave-line">{leaveLine}</span>
          <span class="piece__leave-how" data-traffic={leave?.traffic ? 'yes' : 'no'}>{leaveHow}</span>
        </p>
      {/if}

      {#each dayTrips as d (d.trip.id)}
        <TripDeparture
          trip={d.trip}
          tz={d.tz}
          {viewerTz}
          {now}
          {locale}
          variant="piece"
          said={leaveShown && Boolean(road) && road?.id === firstLeg(d.trip.stages)?.id}
        />
      {/each}

      {#if many}
        <!-- More than three (ADR-237): only what is left of today, in lines;
             what is done goes. The whole day is the Day's. -->
        <p class="piece__left-head" data-testid="desk-left-head">
          <span>{t('desk.left_today', locale, { n: many.left.length })}</span>
          {#if dayDoor}<a href={dayDoor} data-testid="desk-see-all">{t('desk.see_all_n', locale, { n: many.count })} →</a>{/if}
        </p>
      {/if}
      {#if agenda.points.length > 1 && (!many || many.left.length > 0)}
        <ol class="piece__day" class:piece__day--many={many} class:piece__day--folded={pastFold} data-testid="desk-agenda">
          {#if pastN > 1}
            <!-- On a phone what has gone by folds to one line (ADR-256), so the
                 facts and Llamar/Mapa come up; on a desktop it never shows. -->
            <li class="piece__row piece__row--past piece__before">
              <span class="piece__h"></span>
              <button type="button" class="piece__rowwhat piece__before-btn" aria-expanded={!pastFold} onclick={() => (pastOpen = !pastOpen)}
                >{t(pastFold ? 'desk.before_n' : 'desk.before_hide', locale, { n: pastN })}</button
              >
            </li>
          {/if}
          {#each agenda.points as p, i (p.key)}
            {#if !many || !agenda.past[i]}
            {@const href = rowHref(p)}
            {@const w = place(p, rowsCity)}
            <!-- Several projects' shows (ADR-207): a show's own row says whose, not «Show». -->
            {@const label = shows && !shows.oneProject && p.own && p.ref.row.project ? p.ref.row.project.name : cap(word(p))}
            <li
              class="piece__row"
              class:piece__row--past={agenda.past[i]}
              class:piece__row--on={!shows && i === agenda.focus}
              data-testid={p.main ? 'desk-agenda-main' : undefined}
            >
              <span class="piece__h">{p.at ? hour(p.at, p.tz) : t(p.pending ? 'departure.no_hour' : 'planner.all_day', locale)}</span>
              <svelte:element this={href ? 'a' : 'span'} {href} class="piece__rowwhat">
                <!-- A leg is the one shape of a leg (S3): mode, «sitio → sitio», «llega». -->
                {#if rowMarks}{@render mark(p.ref.row.project)}{/if}{#if p.what.of === 'stage'}<span class:guess={p.ref.tentative}
                    ><TripLeg leg={p.what.stage} tz={p.tz} {viewerTz} {locale} time={false} /></span
                  >{:else}<span class:guess={p.ref.tentative}
                  >{label}{p.ref.tentative ? '?' : ''}{#if w}{' · '}{w}{/if}</span
                >{/if}
              </svelte:element>
              {#if p.what.of === 'stage' && !agenda.past[i]}<div class="piece__tickets">{@render legTickets(p)}</div>{/if}
            </li>
            {/if}
          {/each}
        </ol>
      {/if}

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

      {#if facts.length > 0 || placesHere.length > 0}
        <dl class="piece__facts" data-testid="desk-facts">
          {#each facts as f (f.k)}<dt>{f.k}</dt><dd
              >{#if f.map}<MapLink class="piece__factlink" parts={f.map} changeIn="settings">{f.v}</MapLink>{:else}{f.v}{/if}</dd
            >{/each}
          {@render placesRows()}
        </dl>
      {/if}


      {#if boardHref || whoHref || expenseOn || acts}
        <div class="piece__foot" class:piece__foot--paired={Boolean((boardHref || whoHref || expenseOn) && actsN === 1)}>
          {#if boardHref || whoHref || expenseOn}
            <span class="piece__links">
              {#if boardHref}<a href={boardHref} data-testid="desk-next-board"
                  >{boardNew === 1 ? t('desk.next_board_one', locale) : t('desk.next_board', locale, { n: boardNew })} →</a
                >{/if}
              {#if whoHref}<a class="hit" href={whoHref}>{t('commitment.who_goes', locale)} →</a>{/if}
              {#if expenseOn}<button type="button" class="hit" data-testid="desk-add-expense" onclick={() => creation.openExpense()}
                  >{t('today.add_expense', locale)}</button
                >{/if}
            </span>
          {/if}

          {#if acts}
            <!-- At the thumb on a phone (design-system rule 13): equal parts across the width.
                 On a desktop, a single action hugs its label instead of stretching 350px wide. -->
            <nav class="piece__acts" class:piece__acts--single={actsN === 1} aria-label={t('ahora.actions', locale)} data-testid="desk-acts">
              {#if call?.phone}<a class="piece__act" href={telHref(call.phone)} aria-label={t('ahora.call_aria', locale, { name: call.name })}
                  ><svg class="piece__icon" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"
                    ><path d="M3.5 2.5h3l1.2 3-1.8 1.2a8 8 0 0 0 3.4 3.4l1.2-1.8 3 1.2v3a1.5 1.5 0 0 1-1.6 1.5A11.5 11.5 0 0 1 2 4.1 1.5 1.5 0 0 1 3.5 2.5Z" /></svg
                  >{call.name ? t('ahora.call_aria', locale, { name: call.name.split(' ')[0] }) : t('ahora.call', locale)}</a
                >{/if}
              {#if map}<MapLink class="piece__act" parts={mapParts} changeIn="settings"
                  ><svg class="piece__icon" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"
                    ><path d="M8 14s4.5-4.2 4.5-7.8a4.5 4.5 0 1 0-9 0C3.5 9.8 8 14 8 14Z" /><circle cx="8" cy="6.2" r="1.4" /></svg
                  >{venueMapWord}</MapLink
                >{/if}
              {#if stayMap}<MapLink class="piece__act" parts={stayMap} changeIn="settings" testid="desk-stay-map"
                  ><svg class="piece__icon" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"
                    ><path d="M2.5 13.5v-9h11v9M2.5 9.5h11M5.5 9.5V7h3v2.5" /></svg
                  >{t('stay.map', locale)}</MapLink
                >{/if}
              {#if eatOn}<button type="button" class="piece__act" data-testid="desk-eat" aria-haspopup="dialog" onclick={() => void openEat()}
                  ><svg class="piece__icon" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"
                    ><path d="M4 2v5a2 2 0 0 0 4 0V2M6 2v12M11.5 14V2c-1.5 0-2.5 2-2.5 4.5S10 9 11.5 9" /></svg
                  >{t('eat.act', locale)}</button
                >{/if}
            </nav>
          {/if}
        </div>
      {/if}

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

      {@render tomorrow()}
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
          {@render placesRows()}
        </dl>
        {#if stayMap}
          <nav class="piece__acts" class:piece__acts--single={!eatOn} aria-label={t('ahora.actions', locale)}>
            <MapLink class="piece__act" parts={stayMap} changeIn="settings" testid="desk-stay-map"
              ><svg class="piece__icon" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"
                ><path d="M2.5 13.5v-9h11v9M2.5 9.5h11M5.5 9.5V7h3v2.5" /></svg
              >{t('stay.map', locale)}</MapLink
            >
            {#if eatOn}<button type="button" class="piece__act" data-testid="desk-eat" aria-haspopup="dialog" onclick={() => void openEat()}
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
      bind:open={eatOpen}
      targets={eatTargets}
      workspaceId={eatSpace}
      workspaceIds={workspaces.map((w) => w.id)}
      day={today}
      performanceId={gig ? (actionPerf?.id ?? null) : null}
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
  .piece {
    position: relative;
    display: grid;
    gap: var(--space-s);
    padding: var(--space-m);
    border-radius: var(--radius-xl);
    background: var(--surface-focus);
    color: var(--surface-focus-ink);
    --identity-tint-base: var(--surface-focus);
    --identity-tint: var(--surface-focus-mark-tint);
    --identity-ink-l: var(--surface-focus-mark-ink-l);
    transition: background var(--transition);
  }
  .piece--door {
    cursor: pointer;
  }
  /* «¿A qué hora salís?» on the dark card, also inside «Mañana» (ADR-297): its ink, rule and act. */
  .piece:not(.piece--hollow) {
    --tdep-ink: var(--surface-focus-ink);
    --tdep-faint: var(--surface-focus-muted);
    --tdep-rule: var(--surface-focus-rule);
    --tdep-act: var(--surface-focus-act);
    --tdep-act-hover: var(--surface-focus-act-hover);
    --tdep-scheme: dark;
  }
  @media (hover: hover) and (pointer: fine) {
    .piece--door:hover:not(:has(:global(.tdep:hover), .piece__acts:hover, .piece__links a:hover, .piece__links button:hover, a.piece__rowwhat:hover, .piece__tickets:hover, .piece__tomorrow .piece__rowwhat:hover, .piece__left-head a:hover)) {
      background: color-mix(in oklch, var(--surface-focus) 92%, var(--surface-focus-ink));
    }
  }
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
    border: var(--line-hairline) dashed var(--surface-hollow-edge);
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
  .piece--hollow .piece__eye {
    color: var(--text-faint);
  }
  /* What and its hour, one size (rule 6). */
  .piece__lead {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: baseline;
    gap: var(--space-s);
    font-family: var(--font-display);
    font-size: var(--display-piece);
    line-height: 1.02;
  }
  .piece__what {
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
  a.piece__what:hover,
  a.piece__what:focus-visible {
    text-decoration: none;
  }
  a.piece__what:focus-visible {
    outline: none;
  }
  a.piece__what:focus-visible::after {
    outline: var(--focus-width) solid var(--focus-color);
    outline-offset: var(--focus-offset);
  }
  .piece__at {
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  /* NOTHING TODAY, A SMALLER PIECE (ADR-234, amending ADR-202 § 3): still in
     its place and hollow, but what waits and what comes lead the screen. */
  .piece--hollow .piece__lead {
    color: var(--heading-color);
    font-size: var(--text-xl);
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
  .piece__before-btn {
    min-block-size: var(--touch-target);
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    text-align: start;
    cursor: pointer;
  }
  .piece__day--folded .piece__row--past:not(.piece__before) {
    display: none;
  }
  @media (min-width: 48rem) {
    .piece__day--folded .piece__row--past:not(.piece__before) {
      display: grid;
    }
    .piece__before {
      display: none;
    }
  }
  .piece__row--on {
    font-weight: 600;
    background: color-mix(in oklch, var(--surface-focus-ink) 8%, transparent);
    box-shadow: inset var(--line) 0 0 var(--surface-focus-ink);
  }
  @media (hover: hover) and (pointer: fine) {
    .piece__row:has(a.piece__rowwhat:hover) {
      background: color-mix(in oklch, var(--surface-focus-ink) 12%, transparent);
    }
  }
  .piece__h,
  .piece__facts dt {
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    letter-spacing: var(--mono-letter-spacing);
    font-variant-numeric: tabular-nums;
    color: var(--surface-focus-faint);
  }
  .piece__row--on .piece__h {
    color: inherit;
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
  .piece__rowwhat {
    position: relative;
    z-index: 2;
    min-inline-size: 0;
    text-decoration: none;
  }
  /* 44 px to the thumb without spacing the day out (review M8): the row's
     link reaches up and down to the touch target, invisibly. */
  a.piece__rowwhat::after {
    content: '';
    position: absolute;
    inset-block: min(0px, calc((100% - var(--touch-target)) / 2));
    inset-inline: 0;
  }
  a.piece__rowwhat:hover {
    text-decoration: none;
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
  .piece__foot {
    display: flex;
    flex-direction: column;
    gap: var(--space-s);
  }
  .piece__links {
    position: relative;
    z-index: 2;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-xs) var(--space-s);
    margin-inline-start: calc(-1 * var(--space-xs));
    font-size: var(--text-s);
  }
  .piece__links a,
  .piece__links button {
    display: inline-flex;
    align-items: center;
    min-block-size: var(--touch-target);
    gap: var(--space-2xs);
    padding: var(--space-2xs) var(--space-xs);
    border-radius: var(--radius-m);
    color: var(--surface-focus-muted);
    text-decoration: none;
    transition:
      background var(--transition),
      color var(--transition);
  }
  .piece__links button {
    border: 0;
    background: none;
    font: inherit;
    cursor: pointer;
  }
  @media (hover: hover) and (pointer: fine) {
    .piece__links a:hover,
    .piece__links button:hover {
      background: var(--surface-focus-act);
      color: var(--surface-focus-ink);
      text-decoration: none;
    }
    .piece__links a:active,
    .piece__links button:active {
      background: var(--surface-focus-act-hover);
    }
  }
  .piece__acts {
    position: relative;
    z-index: 2;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, var(--piece-act-min)), 1fr));
    gap: var(--space-s);
  }
  /* `:global`: «Mapa» is a MapLink, whose <a> this file does not own. */
  .piece__acts :global(.piece__act) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--space-xs);
    min-block-size: var(--touch-target);
    padding-block: var(--space-xs);
    padding-inline: var(--space-m);
    border-radius: var(--radius);
    background: var(--surface-focus-act);
    color: inherit;
    font-size: var(--text-s);
    font-weight: 500;
    text-decoration: none;
    white-space: nowrap;
    transition: background var(--transition);
  }
  .piece__acts :global(.piece__act:hover) {
    background: var(--surface-focus-act-hover);
  }
  .piece__icon {
    flex: none;
    opacity: 0.85;
  }
  /* Desktop: a single action (Map alone, or Call alone) hugs its label and
     pairs cleanly beside «Who goes →» instead of stretching 350px wide. */
  @media (min-width: 48rem) {
    .piece__foot--paired {
      flex-direction: row;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-m);
    }
    .piece__acts--single {
      display: flex;
      justify-content: flex-end;
    }
  }

  .piece__late {
    position: relative;
    z-index: 2;
    display: grid;
  }
  /* G3: the hour to leave, on its own line; its notice is the one amber of
     the screen (what is missing and in a hurry). */
  .piece__leave {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--space-2xs) var(--space-xs);
    margin: 0;
    padding-block-start: var(--space-s);
    border-block-start: var(--line-hairline) solid var(--surface-focus-rule);
    font-size: var(--text-s);
  }
  .piece__leave-line {
    font-weight: 500;
  }
  .piece__leave-how {
    color: var(--surface-focus-muted);
  }
  .piece__leave-now {
    display: inline-flex;
    align-items: center;
    padding-inline: var(--space-xs);
    border-radius: var(--radius-s);
    background: var(--signal-urgent-light);
    color: var(--signal-urgent-ink);
    font-weight: 600;
  }
  /* «Sitios», one per line, name and kind in one link (review B5). */
  .piece__places {
    display: grid;
    margin: 0;
    padding: 0;
    list-style: none;
    overflow-wrap: anywhere;
  }
  .piece__places li {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0 var(--space-xs);
    min-block-size: var(--touch-target);
  }
  .piece__placekind {
    color: var(--surface-focus-faint);
  }
  .piece__places li.piece__placecredit {
    min-block-size: 0;
    font-size: var(--text-2xs);
    color: var(--surface-focus-faint);
  }
  .piece__placewho {
    color: var(--surface-focus-faint);
  }
  .piece__placewho::before {
    content: '· ';
  }
  .piece__placenote {
    flex-basis: 100%;
    font-size: var(--text-xs);
    color: var(--surface-focus-muted);
  }
  .piece__placekind[data-kind='avoid'] {
    color: var(--surface-focus-muted);
    text-decoration: underline;
    text-decoration-style: dotted;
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
