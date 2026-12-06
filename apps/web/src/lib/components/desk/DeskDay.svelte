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
   * the hour's place that opens Zerø Tour's three hours, and the big action is
   * Zerø Tour's proposal. No state by colour alone (ADHD): «Ahora» is a step of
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
  import { createQuery, keepPreviousData, useQueryClient } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import Button from '$lib/components/Button.svelte';
  import { lazy } from '$lib/lazy.svelte';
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
  import type { TripLead } from '$lib/components/TripDeparture.svelte';
  import { piece, pieceInfoFor, pieceVenueFor } from '$lib/piece.svelte';
  import { here } from '$lib/here.svelte';
  import { legTakesTicket } from '$lib/tickets';
  import { deviceCacheActive } from '$lib/offline/query-cache';
  import { fetchJSON, mutateJSON } from '$lib/api';
  import { floorFive, leaveAlert, leaveRefresh, leaveWritten, legEnd, nextRoadLeg, type Leave } from '$lib/leave';
  import { askLiked, placeHref, placeName, placesFor, type CompanyPlace, fromOsm } from '$lib/company-place';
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
  import { nowMark, type AgendaPoint, type DayAgenda } from '$lib/day-agenda';
  import { beforeOf, manyDay, nextWhen, nightTurn, zoneShift, piecePerformance, rowsSayCity, showsDay, tomorrowInPiece, whoGoes, workQuiet, yourStop, type HollowCount } from '$lib/hoy';
  import { beforeWord, countPlace, dayVoice } from '$lib/day-voice';
  import { heard } from '$lib/day-voice-speak.svelte';
  import { useCalm } from '$lib/stores/calm.svelte';
  import type { Preparation } from '$lib/preparation';
  import { dayHead, dayWords, nightHead, zoneWords } from '$lib/day-head';
  import { peekHref } from '$lib/peek';
  import { holdPast, soleThing } from '$lib/day-things';
  import Phrase from '$lib/components/Phrase.svelte';
  import { addToast } from '$lib/components/Toast.svelte';
  import { closeLocalSheet, localSheetOpen, openLocalSheet } from '$lib/peek.svelte';
  import { cardPrefsKey, resolveCardPrefs, type CardPrefsResponse } from '$lib/card-prefs';
  import { spaceName } from '$lib/utils/identity';
  import { page } from '$app/state';
  import { lensOn } from '$lib/lenses.svelte';
  import { useCreation } from '$lib/stores/creation.svelte';
  import { plusDays } from '$lib/set-aside';
  import { countdownParts, freshnessShown, isCallMoment, logisticsLines, mapsHref, minutesTo, preCallAlert, telHref, venueCall } from '$lib/ahora';
  import { RANK_NOW, urgentClaim } from '$lib/signal.svelte';
  import type { GoingPerson } from '$lib/bolo-access';
  import { operativeDay, stayClock, stayMapParts, stayOn, type Stay } from '$lib/stay';
  import { contextualNotes, type ContextualNote } from '$lib/moment-notes';
  import { ahoraRoadsheetQuery, roleFor, type AhoraRoadsheet } from '$lib/ahora-feeds.svelte';
  import { teamQueryOptions } from '$lib/nav-queries';
  import type { NavWorkspace } from '$lib/nav';
  import { pulseSlip } from '$lib/pulse-feeds.svelte';
  import { accentVarFor } from '$lib/utils/accent';
  import { COUNTED_STATUSES, ordinalMark, tourLastDay, type PerformanceOrdinal } from '$lib/performance-ordinal';
  import { daySpots, weatherClaim, weatherDay, weatherFinds, weatherPick, weatherWords, type PerformanceWeather, type StageWeather } from '$lib/weather';

  interface Props {
    /** Today in order, with its focus (`dayAgenda`); null with nothing left of today. */
    agenda: DayAgenda | null;
    /** Today had something, all of it gone by: «Hoy, nada más en la agenda». */
    todayHad?: boolean;
    /** The first thing after today, however far: what the hollow piece names. */
    next?: PulseNext | null;
    /** How far it is and what is open before it (`hollowCount`, tarea 208). */
    count?: HollowCount | null;
    /** Today whole, gone by or not: what the sentence on changing zone reads
        (tarea 211), also on a day that is only a trip. */
    todayAll?: DayAgenda | null;
    /** The night's two days (tarea 209): the day whose show may be done
        (today, or yesterday until the operative night ends) and the day after
        it, whose first stop is the big line once that show is done. */
    nightDone?: DayAgenda | null;
    nightNext?: DayAgenda | null;
    /** Tomorrow's calendar day whole (216): the weather reads it once today is
        done. Not `nightNext`: after midnight that is today again. */
    tomorrowAll?: DayAgenda | null;
    /** The tour strip's days (`tour.days`), for «Última de la gira» (tarea 212). */
    tourDays?: readonly { iso: string; kind: string }[] | null;
    /** «1 más hoy fuera de MaMeMi» (ADR-202 § 14), or null. */
    outside?: string | null;
    /** The line is a door: it takes the scope off (the frame's field), so
        what it counts comes into view. Without it, the line is only said. */
    onclearscope?: () => void;
    settled: boolean;
    errored: boolean;
    onretry: () => void;
    today: string;
    /** The day the piece shows (a tour day picked in the strip, task 184), when
        not today: the day's stops and «Comer» read it; the clock stays `today`. */
    day?: string;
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
    /** The hotels in scope that touch today or tomorrow (H2, ADR-270). */
    stays?: readonly Stay[];
    /** A project's preparation list: what is still open of today's performance, said aloud (tarea 215). */
    listOf?: (projectId: string) => Preparation | undefined;
    locale: Locale;
  }

  let {
    agenda,
    todayHad = false,
    next = null,
    count = null,
    todayAll = null,
    nightDone = null,
    nightNext = null,
    tomorrowAll = null,
    tourDays = null,
    outside = null,
    onclearscope,
    settled,
    errored,
    onretry,
    today,
    day,
    viewerTz,
    now,
    updatedAt = null,
    boardNew = 0,
    slipCtx,
    workspaces,
    me = null,
    also = [],
    stays = [],
    listOf,
    locale,
  }: Props = $props();

  let viewingToday = $derived(!day || day === today);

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
  /* One venue for all non-stage stops of the day: said once (in the head or on
     the arrival row) so show rows never repeat «· Théâtre Garonne» five times. */
  let rowsName = $derived.by(() => {
    const a = agenda;
    if (!a) return null;
    const nonStage = a.points.filter((p) => p.what.of !== 'stage');
    if (nonStage.length < 2) return null;
    const names = new Set(nonStage.map((p) => pulseSlip(p.ref, a.day, slipCtx).name || ''));
    const [only] = [...names];
    return names.size === 1 && only ? only : null;
  });
  const rowPlace = (p: AgendaPoint) => {
    // A named meal («Cena · Le Bibent») is a restaurant, never inside the venue.
    if (p.what.of === 'moment' && (p.what.key === 'lunch' || p.what.key === 'dinner') && p.what.label) return '';
    return placeParts(p, rowsCity)
      .filter((x) => x !== rowsName)
      .join(' · ');
  };
  /* SCROLLABLE TIMELINE (Marco, 30-11): every item of the day lives in one
     contiguous vertical timeline (no fold buttons). Normal days (<= 5 rows) fit
     with no scroll; packed days scroll smoothly inside `--piece-day-max` with
     edge fades where content continues, auto-anchored on the active row. */
  let agendaEl = $state<HTMLOListElement | null>(null);
  const FREE_GAP_MIN = 60;
  let shownIndices = $derived(
    agenda ? agenda.points.map((_, i) => i).filter((i) => !many || !agenda.past[i]) : [],
  );
  $effect(() => {
    const el = agendaEl;
    // Track day, active row and item count so clock changes re-anchor the rail.
    const _day = agenda?.day;
    const _focus = agenda?.focus;
    const _len = shownIndices.length;
    const _now = nowAt?.index;
    void _day;
    void _focus;
    void _len;
    void _now;
    if (!el) return;

    // The row the line of now crosses first (tarea 210): it sits above the
    // next stop, and a fade over it would hide the line.
    const active = el.querySelector<HTMLElement>('.piece__now')?.closest<HTMLElement>('.piece__row') ?? el.querySelector<HTMLElement>('.piece__row--on');
    if (!active || el.scrollHeight <= el.clientHeight + 1) {
      el.scrollTop = 0;
    } else if (active === el.firstElementChild) {
      el.scrollTop = 0;
    } else if (active === el.lastElementChild) {
      el.scrollTop = el.scrollHeight - el.clientHeight;
    } else {
      const fade = parseFloat(getComputedStyle(el).scrollPaddingTop) || 0;
      el.scrollTop = Math.max(0, active.offsetTop - fade);
    }

    // Fallback for browsers without CSS scroll-driven animations: toggle edge fade classes via IntersectionObserver.
    if (typeof CSS === 'undefined' || !CSS.supports('animation-timeline', 'scroll()')) {
      const first = el.firstElementChild;
      const last = el.lastElementChild;
      if (!first || !last) return;
      const observer = new IntersectionObserver(
        (entries) => {
          for (const { target, intersectionRatio } of entries) {
            el.classList.toggle(target === first ? 'more-start' : 'more-end', intersectionRatio < 1);
          }
        },
        { root: el, threshold: 1, rootMargin: '1px' },
      );
      observer.observe(first);
      observer.observe(last);
      return () => {
        observer.disconnect();
        el.classList.remove('more-start', 'more-end');
      };
    }
  });
  /* THE LINE OF NOW (tarea 210): 1 px of ink between the row you are in and
     the next, or inside it in proportion to its time gone; with the page's
     minute, never the second. Only today: another day has no now. */
  let nowAt = $derived(viewingToday && agenda ? nowMark(agenda, now) : null);
  function freeAfter(i: number, pos: number): { at: string; tz: string | null; past: boolean } | null {
    if (!agenda) return null;
    const p = agenda.points[i];
    const nextIdx = shownIndices[pos + 1];
    if (!p?.endsAt || nextIdx === undefined || nextIdx !== i + 1) return null;
    const nextP = agenda.points[nextIdx];
    if (!nextP?.at) return null;
    const endMs = Date.parse(p.endsAt);
    const nextMs = Date.parse(nextP.at);
    if (!Number.isFinite(endMs) || !Number.isFinite(nextMs) || nextMs - endMs < FREE_GAP_MIN * 60_000) return null;
    return { at: p.endsAt, tz: p.tz, past: nextMs <= now.getTime() };
  }
  /* The piece's actions and facts are the performance's (`piecePerformance`):
     the focus when it is one, else the day's main event (on the train, the
     venue is where you are going); with several, the one on or next. */
  /* DE NOCHE (tarea 209): with the show done, the piece's acts stay that
     show's (its sheet, its chat, tonight's hotel) whether or not anything of
     today is still on the clock, and after midnight too. */
  let turn = $derived(viewingToday ? nightTurn(nightDone, nightNext, now, viewerTz) : null);
  let actAgenda = $derived(turn ? nightDone : agenda);
  let actionPoint = $derived(actAgenda ? piecePerformance(actAgenda) : null);
  let actionPerf = $derived(actionPoint ? (actionPoint.ref.row as PerformanceEvent) : null);
  let actionSlip = $derived(actionPoint && actAgenda ? pulseSlip(actionPoint.ref, actAgenda.day, slipCtx) : null);
  /** A gig day: the day has a performance (its main event). */
  let gig = $derived(Boolean(actAgenda?.points.some((p) => p.main)));
  /* K6 (ADR-272): «+ Gasto» on a gig day, for whoever has Cuentas. The quick
     expense opens on today's bolo by itself (`expenseAnchors`): the
     performance feed does not carry its bolo (the read:money frontier). */
  const creation = useCreation();
  let expenseOn = $derived(gig && lensOn('books'));
  // The road sheet the /app frame preloads for today and tomorrow (ADR-146 § 3): one cache, no new read.
  const sheetQuery = createQuery(
    ownedStore(() => ({
      ...ahoraRoadsheetQuery(actionPerf?.id ?? '', actionPerf ? roleFor(actionPerf, workspaces) : 'full'),
      enabled: Boolean(actionPerf),
    })),
  );
  let sheet = $derived(actionPerf ? (($sheetQuery.data as AhoraRoadsheet | undefined)?.roadsheet ?? null) : null);
  let call = $derived(venueCall(sheet?.venue?.contacts));
  let lines = $derived(logisticsLines(sheet?.logistics));
  /* THE FOLDED FICHA (ADR-307) AND WHAT A COMPANY CHOOSES FOR IT (task
     183): the company's standard («el hotel nunca»), then the bolo's own,
     over the card as it always was (`$lib/card-prefs`). The company is the
     day's main thing's; the bolo, its performance's (read through it: the
     bolo id is money's door). */
  let cardSpace = $derived(
    (actionPerf ? perfWorkspaceId(actionPerf) : null) ?? focus?.ref.row.project?.workspace_id ?? stays[0]?.workspace_id ?? workspaces[0]?.id ?? null,
  );
  let cardPerf = $derived(gig ? (actionPerf?.id ?? null) : null);
  const cardPrefsQ = createQuery(
    ownedStore(() => ({
      queryKey: cardPrefsKey(cardSpace ?? '', cardPerf),
      enabled: settled && Boolean(cardSpace),
      staleTime: 5 * 60_000,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<CardPrefsResponse>(`/api/card-prefs?workspaceId=${cardSpace}${cardPerf ? `&performanceId=${cardPerf}` : ''}`, signal),
    })),
  );
  let cardPrefs = $derived(($cardPrefsQ.data as CardPrefsResponse | undefined) ?? null);
  let show = $derived(cardPrefs?.effective ?? resolveCardPrefs());
  let canTune = $derived(Boolean(cardPrefs && (cardPrefs.canEditWorkspace || (cardPrefs.canEditBolo && cardPrefs.boloId))));
  let cardSpaceName = $derived(spaceName(workspaces.find((w) => w.id === cardSpace)?.name));
  let PrefsDialog = $state<typeof import('$lib/components/desk/CardPrefsDialog.svelte').default | null>(null);
  let prefsOpen = $state(false);
  async function openPrefs() {
    if (!PrefsDialog) PrefsDialog = (await import('$lib/components/desk/CardPrefsDialog.svelte')).default;
    prefsOpen = true;
  }
  /* THE NOTE OF THE MOMENT (task 197): what somebody wrote on a moment, said
     one step ahead («Entrar por C/ Bailén» while still on the road), then
     tonight's hotel and the sheet's note for everyone. Two lines at most. */
  let dayNotes = $derived(
    show.notes
      ? contextualNotes({ agenda, stays, now, tz: viewerTz, loadAccess: lines.load_access ?? null, sharedNote: sheet?.shared_note ?? null }).filter(
          (n) => show.hotel || n.source !== 'stay',
        )
      : [],
  );
  function noteTag(n: ContextualNote): string {
    if (n.source === 'stay') return n.stayName ?? t('pass.stop_hotel', locale);
    if (n.source === 'pinned') return t('desk.note_important', locale);
    const p = agenda && n.pointIndex !== null ? agenda.points[n.pointIndex] : null;
    if (!p) return '';
    return p.at ? `${word(p)} ${hour(p.at, p.tz)}` : word(p);
  }
  /* THE HOTEL AS DATA (H2, ADR-270): tonight's, from the days and not from
     a performance, so it is there at midnight and on the second of several
     nights; and the one you leave this morning, until you have left it. */
  /** At 00:30 the night is yesterday's (`operativeDay`): «noche 1 de 2», not 2. */
  let night = $derived(viewingToday ? operativeDay(now, viewerTz) : (day ?? operativeDay(now, viewerTz)));
  let stay = $derived(stayOn(stays, night));
  let leaving = $derived.by(() => {
    const s = stay.leaving;
    if (!s) return null;
    if (!viewingToday) return s;
    // Once a leg of today has left, you have left the hotel too (M4).
    if (agenda?.points.some((p) => p.what.of === 'stage' && p.at && Date.parse(p.at) <= now.getTime())) return null;
    const by = stayClock(s.check_out_time) ?? '12:00';
    const clock = new Intl.DateTimeFormat('en-GB', { timeZone: viewerTz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now);
    return clock < by ? s : null;
  });
  let stayFacts = $derived(
    [
      show.hotel && stay.tonight
        ? {
            k: t('ahora.hotel', locale),
            v: [stay.tonight.name, stay.night && stay.night.of > 1 ? t('stay.night_of', locale, stay.night) : null].filter(Boolean).join(' · '),
            map: stayMapParts(stay.tonight),
          }
        : null,
      show.hotel && leaving
        ? {
            k: t('stay.leaving', locale),
            v: [leaving.name, leaving.check_out_time ? hourMark(leaving.check_out_time) : null].filter(Boolean).join(' · '),
            map: null,
          }
        : null,
    ].filter((f): f is { k: string; v: string; map: string[] | null } => f !== null),
  );
  /** «Mapa · hotel»: tonight's, else the one you are leaving. */
  let stayMap = $derived(!show.hotel ? null : stay.tonight ? stayMapParts(stay.tonight) : leaving ? stayMapParts(leaving) : null);
  /* «LLEGO TARDE» (H3, ADR-270): on the performance's day, for who goes or
     produces; the base says whether (`late_state`). A notice is for now:
     never from a device's old copy. */
  const lateQuery = createQuery(
    ownedStore(() => ({
      queryKey: ['late-state', actionPerf?.id ?? ''] as const,
      enabled: viewingToday && Boolean(gig && actionPerf),
      staleTime: 30_000,
      meta: { persist: false },
      queryFn: ({ signal }: { signal: AbortSignal }) => fetchJSON<{ late: AppLate }>(`/api/performances/${actionPerf!.id}/late`, signal),
    })),
  );
  let late = $derived(gig && actionPerf ? ($lateQuery.data?.late ?? null) : null);
  /* THE NUMBER OF THE PERFORMANCE (tarea 212): on its day, the line above
     says «Estreno», «Función 50», «Última de la temporada» or «Última de la
     gira» when it means something; the count is the server's (the whole
     history, not the pulse's two weeks). Not with several shows a day, not
     for an option (nothing to count), and only while the piece speaks of
     that performance: the focus is one of its points (review of 02-12). */
  let oneShow = $derived(
    gig &&
      Boolean(actionPerf) &&
      !shows &&
      (COUNTED_STATUSES as readonly string[]).includes(actionPerf!.status) &&
      focus?.ref.of === 'performance' &&
      focus.ref.id === actionPerf!.id,
  );
  const ordinalQuery = createQuery(
    ownedStore(() => ({
      queryKey: ['performance-ordinal', actionPerf?.id ?? ''] as const,
      enabled: settled && oneShow,
      staleTime: 60 * 60_000,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<{ ordinal: PerformanceOrdinal }>(`/api/performances/${actionPerf!.id}/ordinal`, signal),
    })),
  );
  let perfMark = $derived(
    oneShow && agenda ? ordinalMark({ ordinal: $ordinalQuery.data?.ordinal ?? null, tourLast: tourLastDay(tourDays, agenda.day) }) : null,
  );
  let markWord = $derived.by(() => {
    if (!perfMark || !actionPerf) return '';
    const voice = tradeFor(perfWorkspaceId(actionPerf));
    if (perfMark.kind === 'number') return t('pieza.mark_number', locale, { n: perfMark.n }, voice);
    return t(`pieza.mark_${perfMark.kind}`, locale, undefined, voice);
  });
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
    ...(gig && show.venue
      ? some([
          call ? { k: t('ahora.venue', locale), v: [call.name, t(`ahora.contact_${call.by}`, locale)].filter(Boolean).join(', ') } : null,
          lines.load_access ? { k: t('ahora.load_access', locale), v: lines.load_access } : null,
        ])
      : []),
    // ADR-307: folded card keeps <dl> hidden by default (`venue`/`crew` off); `show.hotel`
    // controls «Cómo llegar · hotel», hotel notes, tomorrow rows, hollow card, and joins `<dl>` when details are on.
    ...(show.venue || show.crew ? stayFacts : []),
    ...(gig && show.crew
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
  /** The headline's door (ADR-309, amends ADR-307 § 4): a day of one thing
      opens that thing's ficha, which edits in its place (its state, its day,
      its place); a day of two or more opens the day's, and each row its own. */
  let sole = $derived(agenda ? soleThing(agenda.points) : null);
  let headHref = $derived(
    agenda && focus ? ((sole ? pulseSlip(sole.ref, agenda.day, slipCtx).href : null) ?? peekHref({ kind: 'day', day: agenda.day }, page.url)) : undefined,
  );
  /* TEAM CHAT (Marco + Opus, 30-11): always anchored at the right end of the
     card's action row on every gig day, whether unread count is 0 or > 0. */
  let boardHref = $derived(actionSlip?.href ? `${actionSlip.href}#board` : null);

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
  /* THE SENTENCE ON CHANGING ZONE (tarea 211): landed in another zone, once,
     under the line of what else and where. */
  /* Read on today whole (review of 02-12): landed, a day that is only the
     trip has no agenda left, and the hollow piece says it too. */
  let zoneLine = $derived.by(() => {
    if (!viewingToday || !todayAll) return '';
    const shift = zoneShift(todayAll, now, viewerTz);
    return shift ? zoneWords(shift, { locale, viewerTz, slipCtx, day: todayAll.day }) : '';
  });

  /* DE NOCHE, MAÑANA EN GRANDE (tarea 209): the show done (`nightTurn`),
     the big line is the next day's first stop and the line above says, in
     the past, what is done. The line opens that first stop. */
  let nightPiece = $derived.by(() => {
    if (!turn || !nightDone || !nightNext) return null;
    const out = show.hotel && stay.tonight?.check_out === nightNext.day ? stay.tonight.check_out_time : null;
    return {
      ...nightHead(turn, { locale, viewerTz, slipCtx, today: nightDone.day, tomorrow: nightNext.day, checkout: out }),
      href: pulseSlip(turn.first.ref, nightNext.day, slipCtx).href ?? undefined,
    };
  });

  /* OÍR EL DÍA (tarea 215): the day in three sentences, heard and not drawn
     (they would repeat the piece), for the mark beside Calm. Today only;
     calm and the night say nothing open, and at night it says tomorrow. */
  const calm = useCalm();
  let voiceLines = $derived.by(() => {
    if (!viewingToday || !settled || errored) return null;
    const checkout = (o: Stay | null) => (show.hotel && o ? stayClock(o.check_out_time) : null);
    const perf = actionPerf && actionPerf.performed_at.slice(0, 10) === today ? actionPerf : null;
    return dayVoice({
      locale,
      viewerTz,
      slipCtx,
      day: agenda?.day ?? today,
      today,
      now,
      me,
      agenda,
      night: turn && nightDone && nightNext ? { turn, done: nightDone.day, next: nightNext.day, checkout: stay.tonight?.check_out === nightNext.day ? checkout(stay.tonight) : null } : null,
      todayHad,
      next,
      count,
      countPlace: nextPlace.text,
      checkout: checkout(leaving),
      holdPast: Boolean(pastHold),
      open: perf ? beforeOf(perf, today, perf.project?.id ? listOf?.(perf.project.id) : undefined) : [],
      quiet: calm.on || workQuiet(now, viewerTz),
    });
  });
  $effect(() => {
    heard.lines = voiceLines;
    heard.locale = locale;
  });
  $effect(() => () => {
    heard.lines = null;
  });

  /* «MAÑANA» INSIDE THE PIECE (H5, ADR-270; ADR-234 § 3): once nothing of
     today is still ahead, what is decided before sleeping, in the day's own
     rows: leaving the hotel, the first hour (yours when the list names you)
     and tomorrow's hotel when it is another. Tomorrow's tile is not drawn
     again (the page asks `tomorrowInPiece` too). */
  type TomorrowRow = { key: string; h: string; what: string; href?: string; map?: string[] | null; held?: boolean };
  /* The rows are the next thing's day (not the calendar's tomorrow): at 00:30
     with nothing on the 29th, the hotel you leave on the 30th is the 30th's,
     and the eyebrow says «lunes», not «mañana» (review of 28-11). */
  let tomorrowRows = $derived.by((): TomorrowRow[] => {
    if (!next || !tomorrowInPiece(agenda, next, today)) return [];
    const rows: TomorrowRow[] = [];
    const out = show.hotel && stay.tonight && stay.tonight.check_out === next.day ? stay.tonight : null;
    if (out) rows.push({ key: 'out', h: out.check_out_time ? hourMark(out.check_out_time) : '', what: `${t('stay.leaving', locale)} · ${out.name}` });
    // The count already says «Mañana, Manresa?»: the row does not say the place again.
    rows.push({ key: 'first', ...firstTomorrow(next, Boolean(count && count.days === 1)), href: nextHref });
    const sleep = stayOn(stays, next.day).tonight;
    if (show.hotel && sleep && sleep.id !== stay.tonight?.id) rows.push({ key: 'sleep', h: '', what: `${t('ahora.hotel', locale)} · ${sleep.name}`, map: stayMapParts(sleep) });
    return rows;
  });
  /** Tomorrow's first thing, as a row: a train at its hour, your call, or what it is and where. */
  function firstTomorrow(n: PulseNext, named = false): { h: string; what: string; held: boolean } {
    const sl = pulseSlip(n.ref, n.day, slipCtx);
    const leans = sl.cert === 'hold' || sl.cert === 'proposed';
    const held = leans ? '?' : '';
    const leg = n.ref.of === 'date' ? timedStages(n.ref.row as DateEvent)[0] : undefined;
    const legTo = leg ? stagePlace(leg.to_city, leg.to_place) : null;
    if (leg?.depart_at)
      return {
        held: leans,
        h: hour(leg.depart_at, leg.depart_tz ?? n.ref.tz),
        what: [`${cap(t(`planner.mode_${leg.mode}`, locale))}${held}`, legTo ? `${t('planner.slip_to', locale)} ${legTo}` : null].filter(Boolean).join(' '),
      };
    const where = named ? '' : sl.city || sl.name;
    if (n.ref.of === 'performance') {
      const row = n.ref.row as PerformanceEvent;
      const st = yourStop(row, me);
      if (st && (st.label || st.key)) {
        const w = cap(st.label || t(momentWordKey(st.key!), locale, undefined, tradeFor(perfWorkspaceId(row))));
        return { held: leans, h: hour(st.at, n.ref.tz), what: [`${w}${held}`, where].filter(Boolean).join(' · ') };
      }
    }
    return {
      held: leans,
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

  /* THE WEATHER WHEN IT CHANGES SOMETHING (216, ADR-335): one line, only
     when rain, wind, heat or cold cross `WEATHER_LIMITS` at the load-in or
     the show of a performance «al aire libre», or on a road leg; nothing
     otherwise. Today's still ahead; at night (and on a day with nothing of
     its own ahead) tomorrow's. The Worker asks MET Norway and says whether
     a performance is outdoors (`$lib/outdoor`); the browser never sends
     where it is. A forecast is for now: not kept on the device. */
  let wxRead = $derived(viewingToday ? weatherDay(todayAll ?? agenda, tomorrowAll, now.getTime()) : null);
  let wxTomorrow = $derived(Boolean(wxRead?.tomorrow));
  let wxSpots = $derived(wxRead ? daySpots(wxRead.day?.points ?? [], now.getTime()) : []);
  let wxPerfIds = $derived([...new Set(wxSpots.filter((s) => s.kind !== 'road').map((s) => s.ref))].sort());
  let wxLegIds = $derived([...new Set(wxSpots.filter((s) => s.kind === 'road').map((s) => s.ref))].sort());
  /* One answer per performance and per leg, kept half an hour on its own
     key (review 11): a leg that ends, or a performance added, asks only what
     is new, and the line keeps what it said meanwhile (no flicker). Any edit
     of a performance, a show or a trip invalidates `hoy-weather`
     (`PERF_FEEDS`, `DATE_FEED_KEYS`). */
  const wxClient = useQueryClient();
  const WX_STALE = 30 * 60_000;
  /** MET Norway's licence page: the credit links it (CC BY 4.0). */
  const WX_LICENCE = 'https://docs.api.met.no/doc/License';
  const wxOne = <T,>(key: readonly unknown[], url: string): Promise<T | null> =>
    wxClient
      .fetchQuery({ queryKey: ['hoy-weather', ...key, locale], staleTime: WX_STALE, retry: false, meta: { persist: false }, queryFn: ({ signal }) => fetchJSON<T>(url, signal) })
      .catch(() => null);
  const wxQuery = createQuery(
    ownedStore(() => ({
      queryKey: ['hoy-weather', wxPerfIds.join(','), wxLegIds.join(',')] as const,
      enabled: settled && online && wxPerfIds.length + wxLegIds.length > 0,
      staleTime: WX_STALE,
      refetchInterval: 60 * 60_000,
      retry: false,
      placeholderData: keepPreviousData,
      meta: { persist: false },
      queryFn: async () => {
        const [perfs, legs] = await Promise.all([
          Promise.all(wxPerfIds.map((id) => wxOne<PerformanceWeather>(['performance', id], `/api/performances/${id}/weather?lang=${locale}`))),
          Promise.all(wxLegIds.map((id) => wxOne<StageWeather>(['stage', id], `/api/travel-stages/${id}/weather?lang=${locale}`))),
        ]);
        return {
          perfs: Object.fromEntries(wxPerfIds.map((id, i) => [id, perfs[i] ?? null])),
          legs: Object.fromEntries(wxLegIds.map((id, i) => [id, legs[i] ?? null])),
        };
      },
    })),
  );
  let wxPicks = $derived($wxQuery.data ? weatherPick(weatherFinds(wxSpots, $wxQuery.data, now.getTime())) : []);
  /* Each find in its own performance's voice (review 13): the concert says «concierto». */
  const wxVoiceOf = (ref: string): Voice | undefined => {
    const p = wxRead?.day?.points.find((q) => q.ref.of === 'performance' && (q.ref.row as PerformanceEvent).id === ref);
    return p ? tradeFor(perfWorkspaceId(p.ref.row)) : undefined;
  };
  let wxLine = $derived(weatherWords(wxPicks, { locale, hour: (ms, tz) => hour(new Date(ms).toISOString(), tz), voiceOf: wxVoiceOf, tomorrow: wxTomorrow }));
  /* Grey, unless it is the screen's hurry: rain or wind today within three
     hours, never in calm (`$lib/signal`, one amber per screen), and only on
     a piece that loaded. Behind «Llego tarde» and «Salid en…» (review 9),
     before anything overdue: a storm in forty minutes is now. */
  let wxRank = $derived(weatherClaim(wxPicks, now.getTime(), { tomorrow: wxTomorrow, loaded: settled && !errored, calm: calm.on }));
  const wxClaim = urgentClaim(() => wxRank);
  let wxAmber = $derived(wxRank !== null && wxClaim.holds);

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
    actAgenda
      ? actAgenda.points.flatMap((p) => (p.what.of === 'stage' ? [{ ...p.what.stage, tz: p.tz, workspaceId: (p.ref.row as DateEvent).project?.workspace_id ?? null }] : []))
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
      // Only while the line can show on today's card: future tour days never poll traffic.
      enabled: viewingToday && Boolean(road?.id) && online && !(road?.depart_at && Date.parse(road.depart_at) <= now.getTime()),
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
  let leaveOn = $derived(Boolean(viewingToday && leave && road && now.getTime() < leaveUntil));
  /* The active notice (Neon on G3): in the half hour before, and «sal ya». */
  let leaveNow = $derived(leave && leaveOn ? leaveAlert(leaveMs, Date.parse(leave.arrive_at), now.getTime()) : null);
  let leaveNotice = $derived(leaveNow ? (leaveNow.kind === 'now' ? t('leave.now', locale) : t('leave.soon', locale, { m: leaveNow.minutes })) : '');
  /* ONE VOICE FOR TIME (ADR-319): the countdown to leave is the line above,
     in amber and a step of weight («Salid en 20 min»), the screen's one
     hurry; no pill, no «Salís a las…» under it: the hour is beside the
     phrase, and with traffic the countdown already counts to its hour.
     When no departure hurry is active on today's card, a scheduled call
     within 30 min takes the same single hurry slot (ADR-146 v2). */
  let nextCallAlert = $derived.by(() => {
    if (!viewingToday || !agenda || leaveNotice) return null;
    for (let i = 0; i < agenda.points.length; i++) {
      if (agenda.past[i]) continue;
      const p = agenda.points[i]!;
      const isYourStop = Boolean(
        me && p.ref.of === 'performance' && p.at && yourStop(p.ref.row as PerformanceEvent, me)?.at === p.at,
      );
      if (!isCallMoment(p.what, { own: p.own, isYourStop })) continue;
      const hit = preCallAlert(p.at, now);
      if (hit) return { key: p.key, label: cap(word(p)), minutes: hit.minutes };
    }
    return null;
  });
  let callNotice = $derived(
    nextCallAlert ? t('ahora.call_soon', locale, { what: nextCallAlert.label, m: nextCallAlert.minutes }) : '',
  );
  $effect(() => {
    if (!nextCallAlert || typeof window === 'undefined' || !('Notification' in window)) return;
    // Only notify via the OS when the tab is backgrounded; while visible the hurry line is already on screen.
    if (document.visibilityState === 'visible' || Notification.permission !== 'granted') return;
    const storageKey = `zerotour_precall:${today}:${nextCallAlert.key}`;
    try {
      if (sessionStorage.getItem(storageKey)) return;
      sessionStorage.setItem(storageKey, '1');
      new Notification(t('ahora.call_soon', locale, { what: nextCallAlert.label, m: nextCallAlert.minutes }));
    } catch {
      // Browser blocked local notification — the visual hurry line stays active.
    }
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
  let locAskShown = $derived(viewingToday && here.askable && dayTrips.some((d) => locAsk[d.trip.id]));
  const slideActComp = lazy(() => import('$lib/components/SlideAct.svelte'));
  const tripDepartureComp = lazy(() => import('$lib/components/TripDeparture.svelte'));
  const tripTicketsComp = lazy(() => import('$lib/components/TripTickets.svelte'));
  const tripStopsComp = lazy(() => import('$lib/components/TripStops.svelte'));
  const roadsheetLateComp = lazy(() => import('$lib/components/RoadsheetLate.svelte'));
  const holdDecideComp = lazy(() => import('$lib/components/HoldDecide.svelte'));
  let hasStagePoint = $derived(Boolean(agenda?.points.some((p) => p.what.of === 'stage' && p.what.stage.id)));
  $effect(() => {
    if (tripLead) void slideActComp.load();
  });
  $effect(() => {
    if (viewingToday && dayTrips.length > 0) void tripDepartureComp.load();
  });
  $effect(() => {
    if (show.travel && hasStagePoint) void tripTicketsComp.load();
  });
  $effect(() => {
    if (show.travel && (todayStops.length > 0 || hasStagePoint)) void tripStopsComp.load();
  });
  $effect(() => {
    if (viewingToday && lateShown && late && actionPerf) void roadsheetLateComp.load();
  });
  $effect(() => {
    if (pastHold) void holdDecideComp.load();
  });
  let Eat = $state<typeof import('$lib/components/EatSheet.svelte').default | null>(null);
  /* «COMER» IN THE SHEET (ADR-307): the same surface as a ficha, grown from
     the button, closed by a swipe, the ×, Esc or Back. */
  let eatOpen = $derived(localSheetOpen('eat'));
  async function openEat(from: EventTarget | null) {
    if (!Eat) Eat = (await import('$lib/components/EatSheet.svelte')).default;
    openLocalSheet('eat', from instanceof Element ? from : null);
  }
  /* TEAM CHAT SHEET OVER HOY (Task 201): 1 tap opens `TeamChatSheet`
     (unified WhatsApp/Telegram BoloGroup sheet) right over Hoy without
     leaving Today. Snapshot target on open so clock rollovers never swap the
     open conversation mid-message, and pass `going` so Info › Invite works. */
  let ChatSheet = $state<typeof import('$lib/components/TeamChatSheet.svelte').default | null>(null);
  let boardOpen = $state(false);
  let boardTarget = $state<{ id: string; slug: string; tz: string; workspaceTz: string; going: GoingPerson[] } | null>(null);
  let boardSpace = $derived(actionPerf ? (workspaces.find((w) => w.id === perfWorkspaceId(actionPerf)) ?? null) : null);
  let boardSlug = $derived(boardSpace?.slug ?? slipCtx.workspaceSlug ?? '');
  let canOpenBoard = $derived(Boolean(actionPerf && boardSlug));
  function goingFor(perf: PerformanceEvent): GoingPerson[] {
    const ids = new Set<string>(perf.person_ids ?? []);
    for (const c of perf.commitments ?? []) {
      if (c.state === 'going') ids.add(c.person_id);
      else if (c.state === 'not_going') ids.delete(c.person_id);
    }
    const out: GoingPerson[] = [];
    for (const id of ids) {
      const name = teamNames.get(id);
      if (name) out.push({ person_id: id, name });
    }
    return out;
  }
  async function openBoard() {
    if (!actionPerf || !boardSlug) return;
    boardTarget = {
      id: actionPerf.id,
      slug: boardSlug,
      tz: actionPerf.venue?.timezone ?? boardSpace?.timezone ?? viewerTz,
      workspaceTz: boardSpace?.timezone ?? viewerTz,
      going: goingFor(actionPerf),
    };
    if (!ChatSheet) ChatSheet = (await import('$lib/components/TeamChatSheet.svelte')).default;
    boardOpen = true;
  }

  const queryClient = useQueryClient();
  /* THE DAY'S STOPS WITHOUT A LEG (ADR-293): today's show's and your own. */
  /** The day on the card: a tour day picked in the strip, else today. */
  let shownDay = $derived(day ?? agenda?.day ?? today);
  const dayStopsQ = createQuery(ownedStore(() => dayStopsQuery(workspaces.map((w) => w.id), { day: shownDay }, settled)));
  let todayStops = $derived(dayStops($dayStopsQ.data?.items ?? [], [gig ? actionPerf?.id : null]));
  /** What «Comer» shows as already put, from the data (Neon B3): the legs' stops and the day's. */
  let eatStops = $derived([
    ...dayLegs.flatMap((l) => (l.stops ?? []).map((s) => ({ ...s, where: 'leg' as const }))),
    ...todayStops.map((s) => ({ ...s, where: s.performance_id ? ('day' as const) : ('mine' as const) })),
  ]);
  let placesCtx = $derived({
    venueIds: [gig ? actionPerf?.venue?.id : null],
    cities: [gig ? (sheet?.venue?.city ?? actionPerf?.city) : null, stay.tonight?.city, ...dayLegs.map((l) => l.to_city)],
    routes: dayLegs.map((l) => ({ from: l.from_city, to: l.to_city })),
  });
  let agreedMealPlaceIds = $derived(
    (agenda?.points ?? []).map((p) => p.placeId).filter((id): id is string => Boolean(id)),
  );
  /* Without a place of today, only for a visit to ask about or an agreed meal place (30-11). */
  let placesWanted = $derived(hasPlaceContext(placesCtx) || agreedMealPlaceIds.length > 0 || visitToAsk(now.getTime()));
  const placesQuery = createQuery(
    ownedStore(() => companyPlacesQuery(workspaces.map((w) => w.id), locale, placesCtx, settled && placesWanted)),
  );
  let companyPlaces = $derived(($placesQuery.data?.items ?? []) as CompanyPlace[]);

  /** Upcoming agreed meal place today (from today's schedule moments or stops):
      line 1 says the constant verb («Cómo llegar») and line 2 names the meal
      and restaurant («Cena · Le Bibent» / «Comida · Chez Carmen»). */
  let nextMealPlace = $derived.by((): { sub: string; parts: (string | null | undefined)[]; aria: string } | null => {
    const city = gig ? (sheet?.venue?.city ?? actionPerf?.city ?? null) : (stay.tonight?.city ?? road?.to_city ?? null);
    if (agenda) {
      for (let i = 0; i < agenda.points.length; i++) {
        if (agenda.past[i]) continue;
        const p = agenda.points[i]!;
        if (p.what.of === 'moment' && (p.what.key === 'lunch' || p.what.key === 'dinner')) {
          const cp = p.placeId ? companyPlaces.find((x) => x.id === p.placeId) : null;
          const cpName = cp ? placeName(cp, seenNames.map) : null;
          const name = cpName?.trim() || p.address?.trim() || p.what.label?.trim() || '';
          if (!name) continue;
          const mealWord = cap(t(momentWordKey(p.what.key), locale));
          return {
            sub: `${mealWord} · ${name}`,
            parts: [cp?.address?.trim() || p.address?.trim() || name, cp?.city?.trim() || city],
            aria: t('stops.map_aria', locale, { name }),
          };
        }
      }
    }
    const stop = eatStops.find((s) => s.name?.trim());
    if (stop?.name) {
      const name = stop.name.trim();
      return {
        sub: name,
        parts: [stop.address?.trim() || name, city],
        aria: t('stops.map_aria', locale, { name }),
      };
    }
    return null;
  });
  /** «Dónde comer» (or «Ir a …» when a meal is agreed): active whenever a target, location, or agreed meal exists. */
  let eatOn = $derived(eatTargets.length > 0 || here.on || Boolean(nextMealPlace));
  /* The company's places are where to eat: they live in «Comer», not in the
     card's places (Marco, 30-11). Here they only ask «¿Os gustó?». */
  const placeLabel = (p: CompanyPlace) => placeName(p, seenNames.map) ?? t('places.google_place', locale);
  /* «¿OS GUSTÓ X?» an hour after the meal (Neon on G2): one touch keeps it. */
  /* Never «¿Os gustó Sitio de Google Maps?»: without a name, no question (review B3). */
  let liked = $derived(
    viewingToday ? (askLiked(companyPlaces, session.user?.sub ?? null, now.getTime()).find((p) => placeName(p, seenNames.map)) ?? null) : null,
  );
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
  /* THE HOLLOW PIECE COUNTS THE DAYS (tarea 208): «9 días hasta Girona»,
     tomorrow without a figure, and under it what is open of that day, in
     grey; amber only when that day carries the screen's urgency, and then
     «Lo que viene» does not say it again (the page's `urgentSaid`). */
  let nextPlace = $derived(next ? countPlace(next, next.day, slipCtx, (k) => cap(kindLabel(k as SlipKind))) : { text: '', held: false });
  /** The count's words around its place: «días hasta » + place + «». */
  let countWords = $derived.by(() => {
    if (!count) return ['', ''];
    const cut = '\u0000';
    const [pre = '', post = ''] = t(count.days > 1 ? 'pieza.count_days' : 'pieza.count_tomorrow', locale, { place: cut }).split(cut);
    return [pre, post];
  });
  let beforeLine = $derived(count && count.before.length > 0 ? t('pieza.before', locale, { list: count.before.map((b) => beforeWord(b, locale)).filter(Boolean).join(' · ') }) : '');
  // «Lo que viene» does not claim it when the piece says it (`urgentSaid`).
  const beforeClaim = urgentClaim(() => (!agenda && count?.urgent && count.rank !== null ? count.rank : null));
  let beforeAmber = $derived(Boolean(beforeLine && count?.urgent) && beforeClaim.holds);
  /* «Antes» is a door to the performance it speaks of (review of 02-12):
     with a trip and the show the same day, the count opens the trip. */
  let beforeHref = $derived(count?.door ? (pulseSlip(count.door.ref, count.door.day, slipCtx).href ?? undefined) : undefined);
  /** What comes names you: «estás a las 16h» instead of its own hour (ADR-234). */
  let nextStop = $derived(next && next.ref.of === 'performance' ? yourStop(next.ref.row as PerformanceEvent, me) : null);

  /** S7 (ADR-286): the rows carry their project's mark only when the day mixes
      projects; one project, and the head already says whose. */
  let rowMarks = $derived(agenda ? marksInform(agenda.points.map((p) => p.ref.row.project?.id)) : false);
  /** A row's own address: its record, else the day in the Planner. */
  const rowHref = (p: AgendaPoint) => pulseSlip(p.ref, agenda!.day, slipCtx).href ?? undefined;


  /** «Salimos ahora» of each trip (`onlead`). */
  let tdepLead = $state<Record<string, TripLead | null>>({});
  let tripLead = $derived(Object.values(tdepLead).find((l): l is TripLead => Boolean(l)) ?? null);

  /* CONTEXTUAL FOOTER ACTS (Marco + Opus, 30-11):
     - Bottom protagonist bar (`SlideAct`) is reserved strictly for team state
       changes («Salimos ahora»). No big call button filling the space.
     - Folded card shows AT MOST 2 light icon links chosen dynamically for RIGHT
       NOW (before venue: map + call, or eat first if meal is next; once at the
       venue: eat + hotel; after the show: hotel first).
     - Team chat icon is fixed at the right edge of the action row on every gig
       day (does not consume the 2-link budget).
     - Open sheet keeps every available link, including call and «Add expense». */
  type ActKey = 'call' | 'map' | 'stay' | 'eat' | 'expense';
  let dayOff = $derived(focus?.ref.of === 'date' && (focus.ref.row as DateEvent).kind === 'day_off');
  let gigPhase = $derived.by((): 'before' | 'at' | 'after' => {
    // At night with the show done (tarea 209): after, before and after midnight.
    if (turn) return 'after';
    if (!agenda || !gig) return 'before';
    const ownShows = agenda.points.filter((p) => p.own);
    if (ownShows.length > 0 && ownShows.every((p) => agenda.past[agenda.points.indexOf(p)])) return 'after';
    const tNow = now.getTime();
    const atVenue = agenda.points.some(
      (p) => p.ref.of === 'performance' && !(p.what.of === 'moment' && (p.what.key === 'lunch' || p.what.key === 'dinner')) && p.from <= tNow,
    );
    return atVenue ? 'at' : 'before';
  });
  let nextIsMeal = $derived(Boolean(focus?.what.of === 'moment' && (focus.what.key === 'lunch' || focus.what.key === 'dinner')));
  /** Today already had a dinner moment that is past: after the show, skip generic eat. */
  let hadDinner = $derived(Boolean(actAgenda?.points.some((p, i) => p.what.of === 'moment' && p.what.key === 'dinner' && actAgenda.past[i])));
  let availableActs = $derived<Record<ActKey, boolean>>({
    call: Boolean(call?.phone),
    map,
    stay: Boolean(stayMap),
    eat: eatOn,
    expense: expenseOn,
  });
  let cardSmallKeys = $derived.by((): ActKey[] => {
    const order: ActKey[] = gig
      ? gigPhase === 'after'
        ? hadDinner
          ? ['stay']
          : ['stay', 'eat']
        : gigPhase === 'at'
          ? ['eat', 'stay', 'map', 'call']
          : nextIsMeal
            ? ['eat', 'map', 'call', 'stay']
            : ['map', 'call', 'eat', 'stay']
      : dayOff
        ? ['eat', 'stay', 'map']
        : ['map', 'eat', 'stay'];
    return order.filter((k) => availableActs[k]).slice(0, 2);
  });
  let sheetSmallKeys = $derived.by((): ActKey[] => {
    const order: ActKey[] = gig ? ['call', 'map', 'eat', 'stay', 'expense'] : dayOff ? ['eat', 'stay', 'map'] : ['map', 'eat', 'stay'];
    return order.filter((k) => availableActs[k]);
  });
  let callRole = $derived(call ? (call.role || t(`ahora.contact_${call.by}`, locale)) : '');
  let mapSub = $derived(
    actionPerf
      ? (sheet?.venue?.name ?? actionPerf.venue?.name ?? actionPerf.venue_name ?? null)
      : (placedDate?.venue_name ?? (focus?.what.of === 'stage' ? focus.what.stage.to_place || focus.what.stage.to_city : null) ?? tripEnd?.word ?? null),
  );
  /** The whole destination name for screen readers on the Directions button. */
  let mapAria = $derived(mapSub ? t('stops.map_aria', locale, { name: mapSub }) : undefined);
  let staySub = $derived(stay.tonight?.name ?? t('stay.name', locale));
  let eatSearchLabel = $derived(t(gig && gigPhase === 'after' ? 'eat.open_now' : 'eat.act', locale));
  /** Real scope subtitle for «Dónde comer» / «Qué hay abierto» («En ruta», «Cerca del teatro», «Cerca del hotel»). */
  let eatSearchSub = $derived.by(() => {
    const near = eatTargets[0]?.near;
    if (near === 'route') return t('eat.near_route', locale);
    if (near === 'venue') return t('eat.near_venue', locale);
    if (near === 'hotel') return t('eat.near_hotel', locale);
    return here.on ? t('eat.near_here', locale) : null;
  });

  /* THE LINE ABOVE (30-11): left = monogram + state label (`eyeLabel`);
     right = ALWAYS the countdown / time remaining (`eyeTime`, carrying the
     urgent amber for «Salid en 20 min»), stacked directly above the big hour.
     Participates in the screen's single-amber registry (`urgentClaim`) right
     behind `LateNoticeBand` (`RANK_NOW`) so unmounting releases the claim. */
  let hurryNotice = $derived(leaveNotice || callNotice);
  const urgent = urgentClaim(() => (hurryNotice ? RANK_NOW + 1 : null));
  let eyeUrgent = $derived(Boolean(hurryNotice) && urgent.holds);
  let eyeLabel = $derived(hurryNotice ? '' : headEye);
  let eyeTime = $derived(hurryNotice || headRest);
  let eyeText = $derived([eyeLabel, eyeTime].filter(Boolean).join(' · '));
  let eyeNow = $derived(!hurryNotice && Boolean(head?.eyeNow));
  let hasActs = $derived(Boolean(tripLead || cardSmallKeys.length > 0 || sheetSmallKeys.length > 0 || canOpenBoard || boardHref));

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
    };
    piece.current = shared;
    return () => {
      if (piece.current === shared) piece.current = null;
    };
  });

</script>

<!-- WHOSE IT IS, at a glance: the project's monogram, glyph first (identity
     norms). Over the filled piece it retints through IdentityMark's own
     contract (`--identity-tint-base`, set on `.piece`). -->
{#snippet mark(project: ProjectLite | null | undefined, head = false)}
  {#if project}<span class="piece__mark"
      >{#if head}<IdentityMark size="var(--mark-head)" accent={accentVarFor(project)} name={project.name} initials={project.initials} />{:else}<IdentityMark mini accent={accentVarFor(project)} name={project.name} initials={project.initials} />{/if}</span
    >{/if}
{/snippet}

<!-- G4: a leg's tickets under its line, at one touch («Tu billete» marked). -->
{#snippet legTickets(p: AgendaPoint)}
  {#if p.what.of === 'stage' && p.what.stage.id}
    {@const d = p.ref.row as DateEvent}
    {@const goers = peopleOf({ commitments: d.commitments }).personIds}
    {@const ws = d.project?.workspace_id ?? null}
    {#if tripTicketsComp.component}
    <tripTicketsComp.component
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
    {/if}
    <!-- ADR-293: its stops, under its tickets: «Parada: Casa Pepe · la puso Anouk». -->
    {#if tripStopsComp.component}
    <tripStopsComp.component stops={p.what.stage.stops} workspaceId={ws} names={teamNames} {me} edits={producesIn(ws)} tz={p.tz} {viewerTz} city={p.what.stage.to_city} {locale} />
    {/if}
  {/if}
{/snippet}

<!-- ONE ICON PER ACTION, BY CODE: an action keeps the same icon regardless of
     which slot it sits in (Marco, 30-11). -->
{#snippet actIcon(key: ActKey | 'board')}
  {#if key === 'call'}<svg class="piece__icon" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"
      ><path d="M3.5 2.5h3l1.2 3-1.8 1.2a8 8 0 0 0 3.4 3.4l1.2-1.8 3 1.2v3a1.5 1.5 0 0 1-1.6 1.5A11.5 11.5 0 0 1 2 4.1 1.5 1.5 0 0 1 3.5 2.5Z" /></svg
    >{:else if key === 'map'}<svg class="piece__icon" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
      ><path d="M8.7 1.8a1 1 0 0 0-1.4 0L1.8 7.3a1 1 0 0 0 0 1.4l5.5 5.5a1 1 0 0 0 1.4 0l5.5-5.5a1 1 0 0 0 0-1.4L8.7 1.8Z" /><path d="M6.2 9.8V7.5h3.5M8.3 6l1.5 1.5L8.3 9" /></svg
    >{:else if key === 'stay'}<svg class="piece__icon" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"
      ><path d="M2.5 13.5v-9h11v9M2.5 9.5h11M5.5 9.5V7h3v2.5" /></svg
    >{:else if key === 'eat'}<svg class="piece__icon" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"
      ><path d="M4 2v5a2 2 0 0 0 4 0V2M6 2v12M11.5 14V2c-1.5 0-2.5 2-2.5 4.5S10 9 11.5 9" /></svg
    >{:else if key === 'board'}<svg class="piece__icon piece__icon--chat" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
      ><path d="M13.5 7.75a5.5 5.5 0 0 1-8.25 4.76L2.25 13.5l.99-3A5.5 5.5 0 1 1 13.5 7.75Z" /></svg
    >{:else if key === 'expense'}<svg class="piece__icon" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
      ><path d="M4 2.5h8v11l-2-1.2-2 1.2-2-1.2-2 1.2v-11ZM6.5 6h3M6.5 8.5h3" /></svg
    >{/if}
{/snippet}

<!-- ONE ACT (Marco + Opus, 30-11): two-line constant-verb / variable-datum
     grammar — line 1 always says the fixed action («Cómo llegar», «Llamar»,
     «Dónde comer»), line 2 names today's concrete place or person («Théâtre
     Garonne», «Julien · Régie», «Cena · Le Bibent», «En ruta»). -->
{#snippet act(key: ActKey)}
  {#if key === 'call' && call?.phone}
    {@const firstName = call.name ? call.name.split(' ')[0] : ''}
    {@const callWho = [firstName, callRole].filter(Boolean).join(' · ')}
    <a class="piece__act" href={telHref(call.phone)} aria-label={call.name ? t('ahora.call_aria', locale, { name: call.name }) : t('ahora.call', locale)}
      >{@render actIcon('call')}<span class="piece__act-stack"
        ><span class="piece__big-word">{t('ahora.call', locale)}</span>{#if callWho}<span class="piece__act-sub">{callWho}</span>{/if}</span
      ></a
    >{:else if key === 'map'}<MapLink class="piece__act" parts={mapParts} route changeIn="settings" ariaLabel={mapAria}
      >{@render actIcon('map')}<span class="piece__act-stack"
        ><span class="piece__big-word">{t('ahora.directions', locale)}</span>{#if mapSub}<span class="piece__act-sub">{mapSub}</span>{/if}</span
      ></MapLink
    >{:else if key === 'stay' && stayMap}<MapLink class="piece__act" parts={stayMap} route changeIn="settings" testid="desk-stay-map"
      >{@render actIcon('stay')}<span class="piece__act-stack"
        ><span class="piece__big-word">{t('ahora.directions', locale)}</span><span class="piece__act-sub">{staySub}</span></span
      ></MapLink
    >{:else if key === 'eat'}{#if nextMealPlace}<MapLink class="piece__act" parts={nextMealPlace.parts} route changeIn="settings" ariaLabel={nextMealPlace.aria} testid="desk-eat-go"
      >{@render actIcon('eat')}<span class="piece__act-stack"
        ><span class="piece__big-word">{t('ahora.directions', locale)}</span><span class="piece__act-sub">{nextMealPlace.sub}</span></span
      ></MapLink
    >{:else}<button type="button" class="piece__act" data-testid="desk-eat" aria-haspopup="dialog" onclick={(e) => void openEat(e.currentTarget)}
      >{@render actIcon('eat')}<span class="piece__act-stack"
        ><span class="piece__big-word">{eatSearchLabel}</span>{#if eatSearchSub}<span class="piece__act-sub">{eatSearchSub}</span>{/if}</span
      ></button
    >{/if}{:else if key === 'expense'}<button type="button" class="piece__act" data-testid="desk-add-expense" onclick={() => creation.openExpense()}
      >{@render actIcon('expense')}<span class="piece__act-stack"><span class="piece__big-word">{t('today.add_expense', locale)}</span></span></button
    >{/if}
{/snippet}

<!-- Two acts, the tune and the chat do not fit a phone's card nor the desk's
     column (review of 02-12): with two acts the tune leaves the folded row
     for the sheet's. -->
<!-- THE PIECE'S ACTS: max 2 contextual two-line links on the left + fixed team
     chat button on the right (opening `BoloBoard` directly over Hoy); bottom
     slide bar strictly for team state changes («Salimos ahora»). -->
{#snippet pieceActs(at: 'card' | 'sheet')}
  {@const shownSmall = cardSmallKeys}
  {@const showChat = canOpenBoard || Boolean(boardHref)}
  {@const tune = canTune && (at === 'card' ? shownSmall.length < 2 : shownSmall.length >= 2)}
  {#if shownSmall.length > 0 || showChat || tune}
    <nav class="piece__acts piece__acts--stacked piece__acts--card" aria-label={t('ahora.actions', locale)} data-testid={at === 'card' ? 'desk-acts' : 'sheet-acts'}>
      {#each shownSmall as k (k)}{@render act(k)}{/each}
      {#if tune || showChat}
      <!-- Tune and chat travel as one right-aligned pair: their 44px hit
           areas sit side by side, never over each other. -->
      <span class="piece__end">
      {#if tune}
        <!-- Task 183: what this card shows, for whoever may choose it. -->
        <button
          type="button"
          class="piece__tune"
          aria-haspopup="dialog"
          aria-label={t('card_prefs.open', locale)}
          title={t('card_prefs.open', locale)}
          data-testid="desk-card-prefs"
          onclick={() => void openPrefs()}
          ><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"
            ><path d="M2.5 4.5h6M11.5 4.5h2M2.5 11.5h2M7.5 11.5h6" /><circle cx="10" cy="4.5" r="1.5" /><circle cx="6" cy="11.5" r="1.5" /></svg
          ></button
        >
      {/if}
      {#if showChat}
        {#if canOpenBoard}
          <button
            type="button"
            class="piece__chat"
            class:piece__chat--unread={boardNew > 0}
            aria-haspopup="dialog"
            aria-label={boardNew > 0 ? t('pass.talk_new', locale, { n: boardNew }) : t('pass.talk', locale)}
            data-testid="desk-next-board"
            onclick={() => void openBoard()}
          >{@render actIcon('board')}{#if boardNew > 0}<span class="piece__chat-n">{boardNew}</span>{/if}</button>
        {:else if boardHref}
          <a
            class="piece__chat"
            class:piece__chat--unread={boardNew > 0}
            href={boardHref}
            aria-label={boardNew > 0 ? t('pass.talk_new', locale, { n: boardNew }) : t('pass.talk', locale)}
            data-testid="desk-next-board"
          >{@render actIcon('board')}{#if boardNew > 0}<span class="piece__chat-n">{boardNew}</span>{/if}</a>
        {/if}
      {/if}
      </span>
      {/if}
    </nav>
  {/if}
  {#if tripLead && slideActComp.component}
    <div class="piece__lead-act" data-testid={at === 'card' ? 'desk-lead' : 'sheet-lead'}>
      <slideActComp.component label={tripLead.word} hint={tripLead.hint} disabled={tripLead.busy} onconfirm={tripLead.run} testid={at === 'card' ? 'trip-departure-now' : 'sheet-departure-now'} />
    </div>
  {/if}
{/snippet}
{#snippet sheetActs()}{@render pieceActs('sheet')}{/snippet}

<!-- 216: the weather when it changes something, one sentence; its credit
     inside it, a link to the licence (CC BY 4.0: MET Norway's terms ask the
     credit, the licence and that the line says it is drawn from their data). -->
{#snippet weather()}
  {#if wxLine}
    <p class="piece__wx" class:piece__wx--urgent={wxAmber} role={wxAmber ? 'status' : undefined} data-testid="desk-weather">
      {wxLine} · <a class="piece__wx-src" href={WX_LICENCE} target="_blank" rel="noopener noreferrer" data-testid="desk-weather-credit">{t('tiempo.source', locale)}</a>
    </p>
  {/if}
{/snippet}

<!-- «Mañana» inside the piece (H5): the day's own rows, under its eyebrow. -->
{#snippet tomorrow(said = false)}
  {#if tomorrowRows.length > 0}
    <div class="piece__tomorrow" data-testid="desk-tomorrow">
      {#if !said}<span class="piece__tomorrow-eye">{next ? nextWhen(next.day, night, locale) : t('desk.next_tomorrow', locale)}</span>{/if}
      <ol class="piece__day piece__day--tomorrow">
        {#each tomorrowRows as r (r.key)}
          <li class="piece__row">
            <span class="piece__h">{r.h}</span>
            {#if r.map}<MapLink class="piece__rowwhat piece__factlink" parts={r.map} changeIn="settings">{r.what}</MapLink
              >{:else}<svelte:element this={r.href ? 'a' : 'span'} href={r.href} class="piece__rowwhat" class:guess={r.held}>{r.what}</svelte:element>{/if}
          </li>
        {/each}
      </ol>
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
  {:else if nightPiece}
    <!-- Tarea 209: at night, tomorrow in big; in the past and one line above. -->
    <div class="piece on-focus" data-testid="desk-night">
      <div class="piece__head">
        <span class="piece__eye">{@render mark(nightPiece.project, true)}<span class="piece__rel">{nightPiece.eye}</span></span>
        <div class="piece__lead" class:piece__lead--long={nightPiece.lead.length > 24} aria-live="polite">
          <svelte:element this={nightPiece.href ? 'a' : 'span'} href={nightPiece.href} class="piece__what" data-testid="desk-night-first">{nightPiece.lead}</svelte:element>
        </div>
        {#if nightPiece.sub}<div class="piece__sub"><span>{nightPiece.sub}</span></div>{/if}
        {@render weather()}
      </div>
      {@render pieceActs('card')}
    </div>
  {:else if agenda && focus}
    {@const hasSchedule = agenda.points.length > 1 && (!many || many.left.length > 0)}
    {@const sub = hasSchedule && focus.ref.of === 'date' && (focus.ref.row as DateEvent).kind === 'travel_day' ? '' : headSub}
    {@const leans = !shows && focus.ref.tentative}
    {@const longPhrase = Boolean(head && head.what.length > 18)}
    <div
      class="piece on-focus"
      class:piece--gig={gig}
      class:piece--door={Boolean(headHref)}
      class:grain={leans}
      class:piece--hold={leans}
      data-testid="desk-next"
      data-peek-from
      data-peek-day={agenda.day}
    >
      <!-- Block 1 · Header: left = who/what, right = ALWAYS when (countdown
           stacked directly above the big hour). -->
      <div class="piece__head">
        <span class="piece__eye" data-testid={yours ? 'desk-you-at' : undefined}
          >{#if markWord}<span class="piece__rel piece__ordinal" data-testid="desk-ordinal">{markWord}</span>{/if}{@render mark(
            head?.eyeProject,
            true,
          )}{#if eyeLabel}<span class="piece__rel" class:piece__rel--now={eyeNow}>{eyeLabel}</span>{/if}{#if eyeTime}<span
              class="piece__left"
              class:piece__rel--urgent={eyeUrgent}
              role={eyeUrgent ? 'status' : undefined}
              data-testid={leaveNotice ? 'desk-leave-now' : callNotice ? 'desk-call-soon' : undefined}>{eyeTime}</span
            >{/if}</span
        >
        <div class="piece__lead" class:piece__lead--long={longPhrase} aria-live="polite" data-testid="desk-next-now">
          <svelte:element this={headHref ? 'a' : 'span'} href={headHref} class="piece__what" data-testid="desk-next-what"
            ><Phrase phrase={headPhrase} {leans} /></svelte:element
          >
          {#if head?.atParts && head.atParts.length > 1}<span class="piece__at"
              >{#each head.atParts as part, idx (idx)}{#if idx > 0}<span class="piece__at-sep" aria-hidden="true"> · </span>{/if}<span
                  class:piece__at-past={part.past}>{part.text}</span
                >{/each}</span
            >{:else if headAt}<span class="piece__at">{headAt}</span>{/if}
        </div>
        <!-- The place's hour leads; the viewer's, beside it when it is another (Marco, 03-12). Landed, the zone
             sentence says both, so this keeps quiet. -->
        {#if head?.atHome && headAt && !zoneLine && !(head.atParts && head.atParts.length > 1)}<p class="piece__home" data-testid="desk-at-home">{t('pieza.at_home', locale, { time: head.atHome })}</p>{/if}
        {#if sub}
          <div class="piece__sub">
            <span class:guess={leans}>{sub}</span>
          </div>
        {/if}
        {#if zoneLine}<p class="piece__sub piece__zone" data-testid="desk-zone">{zoneLine}</p>{/if}
        {@render weather()}
        {#if fresh}<span class="piece__fresh" data-testid="desk-fresh">{fresh}</span
          >{:else if pocketed}<span class="piece__fresh piece__pocket" data-testid="desk-pocket">{t('pocket.saved', locale)}</span>{/if}
      </div>
      {#if many}
        <!-- More than three (ADR-237): only what is left of today, in lines;
             what is done goes. The whole day is the Day's. -->
        <p class="piece__left-head" data-testid="desk-left-head">
          <span>{t('desk.left_today', locale, { n: many.left.length })}</span>
          {#if dayDoor}<a href={dayDoor} data-testid="desk-see-all">{t('desk.see_all_n', locale, { n: many.count })} →</a>{/if}
        </p>
      {/if}
      <!-- UNIFIED VERTICAL SCHEDULE (30-11): one consistent left hour column
           for single-event and tour days alike, each fact said once. Real >= 1h
           gaps after a written end time show as a quiet «15h15 Libre» row. -->
      {#if hasSchedule}
        <div class="piece__day-wrap">
          <ol bind:this={agendaEl} class="piece__day piece__day--timeline" class:piece__day--many={many} data-testid="desk-agenda">
            {#each shownIndices as i, pos (agenda.points[i]!.key)}
              {@const p = agenda.points[i]!}
              {@const href = rowHref(p)}
              {@const isMealRow = p.what.of === 'moment' && (p.what.key === 'lunch' || p.what.key === 'dinner')}
              {@const peekFocus = p.what.of === 'moment' && !isMealRow ? `slot:${p.what.key}` : undefined}
              {@const w = rowPlace(p)}
              {@const leg = p.what.of === 'stage' ? p.what.stage : null}
              {@const legFrom = leg ? (leg.from_place?.trim() || leg.from_city?.trim() || '') : ''}
              {@const legDest = leg ? (leg.to_place?.trim() || leg.to_city?.trim() || '') : ''}
              {@const splitStage = Boolean(leg && leg.arrive_at && legFrom)}
              {@const stageMode = leg ? cap(t(`planner.mode_${leg.mode}`, locale)) : ''}
              {@const freeGap = splitStage ? null : freeAfter(i, pos)}
              <!-- Several projects' shows (ADR-207): a show's own row says whose, not «Show». -->
              {@const rawLabel = shows && !shows.oneProject && p.own && p.ref.row.project ? p.ref.row.project.name : cap(word(p))}
              {@const sep = rawLabel.indexOf(' · ')}
              {@const rowMain = sep >= 0 ? rawLabel.slice(0, sep) : rawLabel}
              <!-- Show «· hasta Xh» on the last event of the day when it has a written end time
                   (answering «when do I finish today?»), skipping if `piece__until` already says it. -->
              {@const isLast = i === agenda.points.length - 1}
              {@const hasUntilInline = !shows && i === agenda.current && Boolean(agenda.until)}
              {@const endTail = isLast && !hasUntilInline && p.endsAt ? t('desk.until', locale, { time: hour(p.endsAt, p.tz) }) : null}
              {@const rowSub = [sep >= 0 ? rawLabel.slice(sep + 3) : null, w || null, endTail].filter(Boolean).join(' · ')}
              <li
                class="piece__row"
                class:piece__row--past={agenda.past[i]}
                class:piece__row--on={!shows && i === agenda.focus}
                aria-current={!shows && i === agenda.focus ? 'time' : undefined}
                data-testid={p.main ? 'desk-agenda-main' : undefined}
              >
                <span class="piece__rail" aria-hidden="true"
                  >{#if nowAt?.index === i}<span
                      class="piece__now"
                      style:--now-at={agenda.current === i ? 0.5 + nowAt.at / 2 : 0}
                      data-testid="desk-now-line"
                    ></span>{/if}</span
                >
                <span class="piece__h">{p.at ? hour(p.at, p.tz) : t(p.pending ? 'departure.no_hour' : 'planner.all_day', locale)}</span>
                {#if isMealRow && eatOn}
                  <button type="button" class="piece__rowwhat piece__rowwhat--btn" aria-haspopup="dialog" onclick={(e) => void openEat(e.currentTarget)}>
                    {#if rowMarks}{@render mark(p.ref.row.project)}{/if}<span class:guess={p.ref.tentative}
                      ><span class="piece__row-main">{rowMain}{p.ref.tentative ? '?' : ''}</span>{#if rowSub}{' '}<span class="piece__row-sub">· {rowSub}</span>{/if}</span
                    >{#if !shows && i === agenda.current && agenda.until}<span class="piece__until"
                        >{t('desk.until', locale, { time: hour(agenda.until, p.tz) })}</span
                      >{/if}
                  </button>
                {:else}
                  <svelte:element this={href ? 'a' : 'span'} {href} data-peek-focus={peekFocus} class="piece__rowwhat">
                    {#if rowMarks}{@render mark(p.ref.row.project)}{/if}{#if splitStage && leg}<span class:guess={p.ref.tentative}
                        ><span class="piece__row-main">{stageMode}</span>{' '}<span class="piece__row-sub">· {legFrom}</span></span
                      >{:else if leg}<span class:guess={p.ref.tentative}
                        ><TripLeg {leg} tz={p.tz} {viewerTz} {locale} time={false} /></span
                      >{:else}<span class:guess={p.ref.tentative}
                        ><span class="piece__row-main">{rowMain}{p.ref.tentative ? '?' : ''}</span>{#if rowSub}{' '}<span class="piece__row-sub">· {rowSub}</span>{/if}</span
                    >{/if}{#if !shows && i === agenda.current && agenda.until}<span class="piece__until"
                        >{t('desk.until', locale, { time: hour(agenda.until, p.tz) })}</span
                      >{/if}
                  </svelte:element>
                {/if}
                {#if show.travel && leg && !agenda.past[i]}<div class="piece__tickets">{@render legTickets(p)}</div>{/if}
              </li>
              {#if splitStage && leg?.arrive_at}
                {@const arrEst = Boolean((leg as { arrive_estimated?: boolean }).arrive_estimated)}
                <li class="piece__row" class:piece__row--past={agenda.past[i]}>
                  <span class="piece__rail" aria-hidden="true"></span>
                  <span class="piece__h">{hour(leg.arrive_at, leg.arrive_tz ?? p.tz)}</span>
                  <svelte:element this={href ? 'a' : 'span'} {href} class="piece__rowwhat">
                    <span class:guess={p.ref.tentative}><span class="piece__row-main">{t(arrEst ? 'desk.arrive_about' : 'desk.arrive', locale)}</span>{#if legDest}{' '}<span class="piece__row-sub">· {legDest}</span>{/if}</span>
                  </svelte:element>
                </li>
              {/if}
              {#if freeGap}
                <li class="piece__row piece__row--free" class:piece__row--past={freeGap.past}>
                  <span class="piece__rail" aria-hidden="true"></span>
                  <span class="piece__h">{hour(freeGap.at, freeGap.tz)}</span>
                  <span class="piece__rowwhat">{t('desk.free', locale)}</span>
                </li>
              {/if}
            {/each}
          </ol>
        </div>
      {/if}
      {#if dayNotes.length > 0}
        <!-- Task 197: the note of the moment, one step ahead; at most two lines. -->
        <ul class="piece__notes" data-testid="desk-notes">
          {#each dayNotes as n (n.id)}
            <li class="piece__note" data-source={n.source}>
              <span class="piece__note-tag">{noteTag(n)}</span>
              <span class="piece__note-text">{n.text}</span>
            </li>
          {/each}
        </ul>
      {/if}
      {@render tomorrow()}

      <!-- 2 · What touches now: an option past its deadline, decided here;
           «Sales a las…», «¿A qué hora salís?» / «Salimos ahora», «Llego tarde». -->
      {#if pastHold && holdDecideComp.component}
        {#key pastHold.id}<holdDecideComp.component id={pastHold.id} status={pastHold.status} {locale} variant="piece" onsaved={holdSaved} onfailed={holdFailed} />{/key}
      {/if}
      {#if viewingToday}
      {#if tripDepartureComp.component}
      {#each dayTrips as d (d.trip.id)}
        <tripDepartureComp.component
          trip={d.trip}
          tz={d.tz}
          {viewerTz}
          {now}
          {locale}
          variant="piece"
          onlead={(lead) => {
            if (tdepLead[d.trip.id] !== lead) tdepLead = { ...tdepLead, [d.trip.id]: lead };
          }}
          onasklocation={(asks) => {
            if (locAsk[d.trip.id] !== asks) locAsk = { ...locAsk, [d.trip.id]: asks };
          }}
        />
      {/each}
      {/if}
      {#if lateShown && late && actionPerf && roadsheetLateComp.component}
        <!-- H3: «Llego tarde», the sheet's own piece, for who goes. A «+ Gasto»
             of the day (another lane) sits in the actions row above. -->
        <div class="piece__late" data-testid="desk-late">
          <roadsheetLateComp.component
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
      {/if}

      <!-- 3 · ONE BIG ACTION AND TWO SMALL (ADR-310), at the thumb (rule 13):
           the big one is what touches now; the small ones, equal. The same
           three at the foot of the sheet (ADR-319). -->
      {@render pieceActs('card')}

      <!-- 4 and 5 · Who and the detail: in the ficha; here only when the
           company or the bolo turns them on (`$lib/card-prefs`, task 183). -->
      {#if show.travel}
      {#if focus.what.of === 'stage' && agenda.points.length <= 1}<div class="piece__tickets piece__tickets--lead">{@render legTickets(focus)}</div>{/if}
      {#if todayStops.length > 0 && tripStopsComp.component}
        <!-- ADR-293: the day's stops without a leg (the show's, your own). -->
        <div class="piece__tickets piece__tickets--lead" data-testid="desk-day-stops">
          <tripStopsComp.component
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
      {#if facts.length > 0}
        <dl class="piece__facts" data-testid="desk-facts">
          {#each facts as f (f.k)}<dt>{f.k}</dt><dd
              >{#if f.map}<MapLink class="piece__factlink" parts={f.map} changeIn="settings">{f.v}</MapLink>{:else}{f.v}{/if}</dd
            >{/each}
        </dl>
      {/if}
    </div>
  {:else}
    <!-- TODAY IS ALWAYS THE BIG PIECE (ADR-202 § 3): hollow, in its place. -->
    <div class="piece piece--hollow" data-testid="desk-hollow">
      <span class="piece__eye"
        >{next && count ? t('pieza.count_eye', locale) : cap(t('desk.next_today', locale))}{#if next && count && count.days > 1}<span class="piece__left">{formatDay(next.day, { locale, today })}</span>{/if}</span
      >
      {#if next && count}
        <div class="piece__lead">
          <svelte:element
            this={nextHref ? 'a' : 'span'}
            href={nextHref}
            class="piece__what piece__count"
            data-testid="desk-count"
            aria-label={count.days > 1 ? t('pieza.count_aria', locale, { n: count.days, place: nextPlace.text, day: formatDay(next.day, { locale, today }) }) : undefined}
            >{#if count.days > 1}<span class="piece__figure">{count.days}</span>{' '}{/if}{countWords[0]}<span class:guess={nextPlace.held}>{nextPlace.text}</span
            >{countWords[1]}</svelte:element
          >
        </div>
        {#if beforeLine}
          <!-- Its ring always (rule 23); amber only with hurry. -->
          <p class="piece__before" class:piece__before--urgent={beforeAmber} role={beforeAmber ? 'status' : undefined} data-testid="desk-before">
            <span class="missing-dot missing-dot--s" class:missing-dot--urgent={beforeAmber} aria-hidden="true"></span>{#if beforeHref}<a
                class="piece__before-door"
                href={beforeHref}>{beforeLine}</a
              >{:else}{beforeLine}{/if}
          </p>
        {/if}
        {#if zoneLine}<p class="piece__sub piece__zone" data-testid="desk-zone">{zoneLine}</p>{/if}
        {@render weather()}
      {:else}
        <div class="piece__lead"><span class="piece__what">{t(todayHad ? 'desk.piece_done' : 'desk.piece_none', locale)}</span></div>
      {/if}
      <!-- The pocket's word in the hollow piece too (Neon M3): the hotel and tomorrow are kept. -->
      {#if (stayFacts.length > 0 || tomorrowRows.length > 0) && fresh}<span class="piece__fresh" data-testid="desk-fresh">{fresh}</span
        >{:else if pocketed}<span class="piece__fresh piece__pocket" data-testid="desk-pocket">{t('pocket.saved', locale)}</span>{/if}
      {#if next && !count && tomorrowRows.length === 0}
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
        </dl>
      {/if}
      {#if dayNotes.length > 0}
        <ul class="piece__notes piece__notes--hollow" data-testid="desk-notes">
          {#each dayNotes as n (n.id)}
            <li class="piece__note" data-source={n.source}>
              <span class="piece__note-tag">{noteTag(n)}</span>
              <span class="piece__note-text">{n.text}</span>
            </li>
          {/each}
        </ul>
      {/if}
      {#if (stayFacts.length > 0 && stayMap) || (canTune && (!show.hotel || !show.notes || Boolean(stay.tonight || leaving)))}
          <nav class="piece__acts" class:piece__acts--single={!eatOn && !canTune} aria-label={t('ahora.actions', locale)}>
            {#if stayFacts.length > 0 && stayMap}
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
            {/if}
            {#if canTune}
              <span class="piece__end">
                <button
                  type="button"
                  class="piece__tune"
                  aria-haspopup="dialog"
                  aria-label={t('card_prefs.open', locale)}
                  title={t('card_prefs.open', locale)}
                  data-testid="desk-card-prefs"
                  onclick={() => void openPrefs()}
                  ><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"
                    ><path d="M2.5 4.5h6M11.5 4.5h2M2.5 11.5h2M7.5 11.5h6" /><circle cx="10" cy="4.5" r="1.5" /><circle cx="6" cy="11.5" r="1.5" /></svg
                  ></button
                >
              </span>
            {/if}
          </nav>
      {/if}
      {@render tomorrow(Boolean(count && count.days === 1))}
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
      day={shownDay}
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

  {#if ChatSheet && boardTarget}
    <ChatSheet
      bind:open={boardOpen}
      performanceId={boardTarget.id}
      workspaceSlug={boardTarget.slug}
      tz={boardTarget.tz}
      workspaceTz={boardTarget.workspaceTz}
      going={boardTarget.going}
      info={pieceInfoFor(boardTarget.id)}
      venue={pieceVenueFor(boardTarget.id)}
      {locale}
    />
  {/if}

  {#if PrefsDialog && cardPrefs && canTune}
    <PrefsDialog bind:open={prefsOpen} prefs={cardPrefs} workspaceName={cardSpaceName} {locale} />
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
  /* Three breathing blocks inside the piece (header · schedule · actions)
     separated by `--space-m`; header internals stay tight (`--space-2xs`). */
  .piece {
    position: relative;
    display: grid;
    gap: var(--space-m);
    padding: var(--space-m);
    border-radius: var(--radius-xl);
  }
  /* Eyebrow → title uses 2× the gap of title → subline (Opus + Marco, 30-11). */
  .piece__head {
    display: grid;
    gap: var(--space-xs);
  }
  .piece--door {
    cursor: pointer;
  }
  /* An option leans and wears the house doubt material: fading dots (`.grain`)
     and a dashed edge, matching Planner slips (Marco, 30-11). */
  .piece--hold {
    border: var(--line-hairline) dashed var(--surface-focus-muted);
  }
  /* NO WASH OVER THE WHOLE CARD (Marco, 29 and 30-11): under the pointer the
     card keeps its colour; each thing that can be touched says so on its
     own, quietly (the title, a row, an act). */
  .piece a:not(.piece__act):not(.piece__chat):not(.piece__wx-src) {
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
    flex-wrap: wrap; /* the ordinal and a countdown can outgrow a phone (tarea 212) */
    align-items: center;
    gap: var(--space-2xs) var(--space-xs);
    margin-block-end: var(--space-xs);
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    letter-spacing: var(--mono-letter-spacing-loose);
    text-transform: uppercase;
    color: var(--surface-focus-muted);
  }
  .piece__eye .piece__mark {
    margin-inline-end: 0;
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
    line-height: 1.15;
  }
  .piece__lead--long {
    font-size: var(--display-piece-long) /* headline: long phrase scales calmly on narrow mobile */;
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
    margin-inline-start: auto;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .piece__at-sep,
  .piece__at-past {
    color: var(--surface-focus-faint);
  }
  .piece__home {
    margin: 0;
    text-align: end;
    font-size: var(--text-s);
    font-variant-numeric: tabular-nums;
    color: var(--surface-focus-muted);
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
  /* «9 días hasta Girona» (tarea 208, rule 24): one step, the hollow
     headline's; the figure says itself with weight, not with size. */
  .piece__figure {
    font-weight: var(--lead-weight);
    font-variant-numeric: tabular-nums;
  }
  .piece__before-door {
    color: inherit;
  }
  .piece__zone {
    margin: 0;
  }
  /* 216: the weather's line, in the sub's grey; its credit a link inside the
     sentence (review 4), fainter, never amber, above the card's door. */
  .piece__wx {
    margin: 0;
    font-size: var(--text-s);
    line-height: 1.4;
    color: var(--surface-focus-muted);
  }
  .piece--hollow .piece__wx {
    color: var(--text-muted);
  }
  .piece__wx--urgent,
  .piece--hollow .piece__wx--urgent {
    color: var(--signal-urgent);
    font-weight: var(--signal-urgent-weight);
  }
  .piece .piece__wx-src {
    position: relative;
    z-index: 1;
    font-weight: normal;
    color: var(--surface-focus-faint);
  }
  .piece--hollow .piece__wx-src {
    color: var(--text-faint);
  }
  .piece .piece__wx-src:hover {
    color: var(--surface-focus-muted);
  }
  .piece--hollow .piece__wx-src:hover {
    color: var(--text-muted);
  }
  /* The ordinal is a word of its own, before the monogram (tarea 212,
     review of 02-12): never glued to «Estás a las» by a dot. */
  .piece__ordinal {
    margin-inline-end: var(--space-xs);
  }
  .piece__before {
    margin: 0;
    font-size: var(--text-s);
    line-height: 1.4;
    color: var(--text-muted);
  }
  /* The screen's one amber (`$lib/signal`): amber, a step of weight and the ring. */
  .piece__before--urgent {
    color: var(--signal-urgent);
    font-weight: var(--signal-urgent-weight);
  }
  .piece__before .missing-dot {
    margin-inline-end: var(--space-2xs);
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
    font-size: var(--text-s);
    line-height: 1.4;
    color: var(--surface-focus-muted);
  }
  .piece--hollow .piece__sub {
    color: var(--text-muted);
  }
  .piece__left {
    margin-inline-start: auto;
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
  /* THE NOTE OF THE MOMENT (task 197): a quiet mono tag and the note, in the
     piece's ink, no box nor rule; two lines each at most. */
  .piece__notes {
    display: grid;
    gap: var(--space-xs);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .piece__note {
    display: grid;
    gap: var(--space-2xs);
    min-width: 0;
  }
  .piece__note-tag {
    font-family: var(--font-mono);
    font-size: var(--text-2xs);
    letter-spacing: var(--mono-letter-spacing-loose);
    text-transform: uppercase;
    color: var(--surface-focus-muted);
  }
  .piece__note-text {
    display: -webkit-box;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    font-size: var(--text-s);
    line-height: var(--text-line-height);
    color: var(--surface-focus-ink);
    overflow-wrap: anywhere;
  }
  .piece__notes--hollow .piece__note-tag {
    color: var(--text-faint);
  }
  .piece__notes--hollow .piece__note-text {
    color: var(--heading-color);
  }
  /* A leg's tickets (G4), under its line in the day's column, in the piece's ink. */
  /* Over the piece's door and the row's link (Neon B1): a tap on a ticket
     opens the ticket, on a desktop too. */
  .piece__tickets {
    position: relative;
    z-index: 3;
    grid-column: 3;
    --tk-ink: var(--surface-focus-ink);
    --tk-faint: var(--surface-focus-muted);
    --stop-ink: var(--surface-focus-ink);
    --stop-faint: var(--surface-focus-muted);
  }
  .piece__tickets--lead {
    grid-column: auto;
  }

  /* THE DAY inside the piece: timeline rail · start hour · what. */
  .piece__day-wrap {
    padding-block-start: var(--space-m);
    border-block-start: var(--line-hairline) solid var(--surface-focus-rule);
  }
  .piece__day,
  .piece__facts {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: var(--space-xs) var(--space-s);
    margin: 0;
    padding: var(--space-m) 0 0;
    list-style: none;
    border-block-start: var(--line-hairline) solid var(--surface-focus-rule);
    font-size: var(--piece-text);
  }
  /* SCROLLABLE VERTICAL TIMELINE (Marco, 30-11):
     - Sits inside `.piece__day-wrap` so the hairline separator never scrolls or fades.
     - Scroll-driven edge mask fades only the end(s) that have more content off-screen;
       when content fits (<= 5 rows), the scroll timeline is inactive and there is no fade.
     - Standard `scrollbar-width` / `scrollbar-color` with a `@supports not` WebKit fallback. */
  .piece__day--timeline {
    position: relative;
    z-index: 1;
    grid-template-columns: var(--dot-m) auto minmax(0, 1fr);
    align-content: start;
    padding: 0;
    border-block-start: 0;
    margin-inline: calc(-1 * var(--space-xs));
    max-block-size: var(--piece-day-max);
    overflow-y: auto;
    overscroll-behavior-y: auto;
    --fade-size: var(--space-l);
    scroll-padding-block: var(--fade-size);
    --scrollbar-thumb: var(--surface-focus-muted);
    --scrollbar-track: transparent;
    scrollbar-width: thin;
    scrollbar-color: var(--scrollbar-thumb) var(--scrollbar-track);
    mask:
      linear-gradient(black, black) no-clip subtract,
      linear-gradient(to bottom, black, transparent) 0 0 / 100% var(--fade-start) no-repeat no-clip,
      linear-gradient(to bottom, transparent, black) 0 100% / 100% var(--fade-end) no-repeat no-clip;
    animation:
      reveal-fade-start linear both,
      hide-fade-end linear both;
    animation-timeline: scroll(self block);
    animation-range:
      0 var(--fade-size),
      calc(100% - var(--fade-size)) 100%;
  }
  @keyframes reveal-fade-start {
    to {
      --fade-start: var(--fade-size);
    }
  }
  @keyframes hide-fade-end {
    from {
      --fade-end: var(--fade-size);
    }
  }
  @supports not (animation-timeline: scroll()) {
    .piece__day--timeline {
      transition:
        --fade-start var(--duration-fast) var(--transition-timing),
        --fade-end var(--duration-fast) var(--transition-timing);
    }
    .piece__day--timeline:global(.more-start) {
      --fade-start: var(--fade-size);
    }
    .piece__day--timeline:global(.more-end) {
      --fade-end: var(--fade-size);
    }
  }
  @supports not (scrollbar-color: auto) {
    .piece__day--timeline {
      scrollbar-width: auto;
    }
    .piece__day--timeline::-webkit-scrollbar {
      width: var(--space-xs);
      height: var(--space-xs);
    }
    .piece__day--timeline::-webkit-scrollbar-thumb {
      background: var(--scrollbar-thumb);
      border-radius: var(--radius-s);
    }
    .piece__day--timeline::-webkit-scrollbar-track {
      background: var(--scrollbar-track);
    }
  }
  .piece__day--timeline .piece__row {
    margin-inline: 0;
  }
  /* VERTICAL TIMELINE RAIL (Marco, 30-11): a hairline vertical thread down
     the left edge, a bright solid dot on the active/next row, quiet dots on
     other rows, bare thread through «Libre». First/last rows cap the thread
     at their dot; off-screen rows fade smoothly into the edge mask. */
  .piece__rail {
    position: relative;
    align-self: stretch;
  }
  .piece__rail::before {
    content: '';
    position: absolute;
    inset-inline-start: 50%;
    inset-block: calc(-1 * (var(--space-xs) + var(--space-2xs)));
    inline-size: var(--line-hairline);
    background: var(--surface-focus-rule);
    transform: translateX(-50%);
  }
  .piece__row:first-child .piece__rail::before {
    inset-block-start: 50%;
  }
  .piece__row:last-child .piece__rail::before {
    inset-block-end: 50%;
  }
  .piece__row:only-child .piece__rail::before {
    display: none;
  }
  .piece__rail::after {
    content: '';
    position: absolute;
    inset-inline-start: 50%;
    inset-block-start: 50%;
    inline-size: var(--dot-s);
    block-size: var(--dot-s);
    border-radius: var(--radius-50);
    background: var(--surface-focus-muted);
    transform: translate(-50%, -50%);
  }
  .piece__row--on .piece__rail::after {
    inline-size: var(--dot-m);
    block-size: var(--dot-m);
    background: var(--surface-focus-ink);
  }
  .piece__row--past .piece__rail::after {
    background: var(--surface-focus-faint);
  }
  .piece__row--free .piece__rail::after {
    display: none;
  }
  /* Quiet gap row («15h15 Libre») between real written end and next start. */
  .piece__row--free {
    color: var(--surface-focus-faint);
  }
  .piece__row--free .piece__h {
    color: var(--surface-focus-faint);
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
  /* THE LINE OF NOW (tarea 210, review of 02-12): a short mark of ink on
     the rail, never across the words. In the row you are in it goes down
     from its dot (50 %) to the row's foot in proportion to the time gone;
     free between two rows, on the top edge of the next one. No new colour;
     it jumps with the minute (the token's transition, none with reduced
     motion). */
  .piece__now {
    position: absolute;
    z-index: 1;
    inset-inline-start: 50%;
    inset-block-start: calc(var(--now-at) * 100%);
    inline-size: var(--dot-l);
    block-size: var(--line-thin);
    background: var(--surface-focus-ink);
    transform: translate(-50%, -50%);
    pointer-events: none;
    transition: inset-block-start var(--transition);
  }
  .piece__row--past {
    color: var(--surface-focus-faint);
    --leg-faint: var(--surface-focus-faint);
  }
  .piece__row--past .piece__h {
    color: var(--surface-focus-faint);
  }
  /* THREE-STEP INK SCALE, NO DOT, NO BAR, NO FILL (Marco + Opus, 30-11):
     When a schedule has an active/next row (`--on`), that row carries full
     100 % ink (`--surface-focus-ink`), other upcoming rows step down to muted
     72 % (`--surface-focus-muted`), and past / Libre rows sit at faint 55 %. */
  .piece__day:has(.piece__row--on) .piece__row:not(.piece__row--on):not(.piece__row--past):not(.piece__row--free) {
    color: var(--surface-focus-muted);
  }
  .piece__day:has(.piece__row--on) .piece__row:not(.piece__row--on) .piece__row-sub {
    color: var(--surface-focus-faint);
  }
  .piece__row--on,
  .piece__row--on .piece__h {
    color: var(--surface-focus-ink);
  }
  .piece__h,
  .piece__facts dt {
    font-family: var(--font-mono);
    font-size: var(--text-s);
    letter-spacing: var(--mono-letter-spacing);
    font-variant-numeric: tabular-nums;
    color: var(--surface-focus-muted);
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
  /* A grid item's least is its content's: a long hotel name under «Cómo
     llegar» beside the tune and the chat widened the whole piece past a
     phone. The row may shrink and never breaks (review of 02-12): the small
     line of an act («Hotel Ilunion Aqua 4») ends in an ellipsis, its verb
     is never cut, and the pair keeps the right edge. */
  .piece__acts {
    min-inline-size: 0;
  }
  /* The verb is never cut: an act shrinks down to its icon and verb, and
     only its small line gives way (an ellipsis). */
  .piece__acts--card :global(.piece__act) {
    min-inline-size: min-content;
  }
  .piece__acts--card :global(.piece__act-stack) {
    display: grid;
    justify-items: start;
  }
  .piece__acts--card :global(.piece__act-sub) {
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  .piece--hollow .piece__acts :global(.piece__act) {
    color: var(--text-muted);
  }
  .piece--hollow .piece__acts :global(.piece__act:hover) {
    background: var(--bg-hover);
    color: var(--heading-color);
  }
  /* The right end of the acts row: «qué enseña» and the team chat as a pair.
     The gap is what each 44px hit area overhangs its 32px icon, so the two
     touch targets meet edge to edge without overlapping; on a desk
     (no touch target) a micro-gap. */
  .piece__end {
    flex: none;
    margin-inline-start: auto;
    display: inline-flex;
    align-items: center;
    gap: max(var(--space-2xs), calc(var(--touch-target) - var(--control-size-s)));
  }
  .piece__end :global(.piece__chat) {
    margin-inline-start: 0;
  }
  /* «Qué enseña esta tarjeta» (task 183): the quietest thing on the card, an
     icon at the right of the acts row, before the team chat; 44px to touch. */
  .piece__tune {
    position: relative;
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: var(--control-size-s);
    block-size: var(--control-size-s);
    padding: 0;
    border: 0;
    border-radius: var(--radius-circle);
    background: transparent;
    color: var(--surface-focus-faint);
    cursor: pointer;
    transition:
      background var(--transition),
      color var(--transition);
  }
  .piece__tune::after {
    content: '';
    position: absolute;
    /* Centred, never smaller than the touch target (each axis against its
       own side of the box: a wide unread capsule keeps its width). */
    inset: min(0px, calc((100% - var(--touch-target)) / 2));
  }
  .piece__tune:hover {
    background: var(--surface-focus-act);
    color: var(--surface-focus-ink);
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
    text-decoration: none;
  }
  .piece__facts :global(.piece__factlink:hover) {
    color: inherit;
  }
  /* «hasta 19h»: the stop you are in says until when (amended rule 6). */
  .piece__until {
    margin-inline-start: var(--space-xs);
    font-size: var(--text-s);
    color: var(--text-muted);
  }
  .piece__rowwhat {
    min-inline-size: 0;
    text-decoration: none;
  }
  button.piece__rowwhat--btn {
    appearance: none;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    text-align: start;
    cursor: pointer;
  }
  /* Schedule row hierarchy (matching «Llamar a Julien · Régie»): the what
     stands in medium weight, the place/detail steps back in muted regular. */
  .piece__row-main {
    font-weight: var(--piece-act-weight);
  }
  .piece__row-sub {
    font-weight: 400;
    color: var(--surface-focus-muted);
  }
  .piece__row--past .piece__row-sub {
    color: inherit;
  }
  /* Only a row with its own door stands over the card's: a row that opens
     nothing lets the touch through to the card (revisión 30-11). */
  a.piece__rowwhat,
  button.piece__rowwhat,
  .piece__day :global(a.piece__rowwhat) {
    position: relative;
    z-index: 2;
  }
  /* A row that opens the map (tomorrow's hotel) is MapLink's own anchor: it
     takes the piece's ink, never the page's link blue on the dark surface. */
  .piece__day :global(a.piece__factlink) {
    color: inherit;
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
    .piece__row:has(a.piece__rowwhat:hover),
    .piece__row:has(button.piece__rowwhat:hover) {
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
  .piece__left-head + .piece__day-wrap {
    padding-block-start: 0;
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
    text-decoration: none;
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
    border-radius: var(--btn-border-radius);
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
    border-radius: var(--btn-border-radius);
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
