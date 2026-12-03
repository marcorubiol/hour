<script lang="ts">
  /**
   * Planner lens: one door, three drawings of the same fetched rows
   * (ADR-076, ADR-209): agenda, month and board, plus the day. The drawing
   * travels in the URL (`?view=`, no /h/agenda alias, ADR-078 §10); without
   * one, the drawing this person last chose, kept on their membership
   * (ADR-192), and without that the month.
   *
   * Event sources: `performance` (performed_at, day-level truth, fetched
   * with ?rosters=1 for the conflict engine) and `date` (rehearsals,
   * travel, residencies, press, day off, other — timestamptz, bucketed
   * into the linked venue's day per the timezone rule). Calendar v2 adds
   * `availability_block` (blackouts) — fetched WITHOUT a workspace filter
   * so cross-space person blocks feed the engine (ADR-078 §5); the bands/
   * rail render only the scope's workspaces. All three new feeds follow
   * the contract's § Graceful absence: a pre-migration DB answers 502 and
   * the features simply stay off — zero errors surfaced.
   *
   * PINS are the filter (ADR-057; projects ADR-060): events come from the
   * union of pinned spaces/projects/lines, or everything RLS allows when
   * nothing is pinned. While pins exist but haven't resolved to ids yet
   * (caches loading), the feed stays disabled rather than silently
   * fetching unfiltered.
   *
   * The page owns the feeds, the pins scoping, the conflict/away engines,
   * the i18n and the Feed/ICS dialog (now behind the "⋯" overflow);
   * MonthGrid and AgendaList render. Creation is the QUICK ADD (ADR-139
   * p3 A): every "+" — toolbar, day cells, the "⋯" «unavailable» entry —
   * opens the shell's one CreateEventDialog (creation store) with the day,
   * and the page stays
   * where it was when something is added (the notice says it, with undo).
   */

  import { marksInform } from '$lib/utils/identity';
  import { undoableRemovals } from '$lib/undo-remove.svelte';
  import { docTitle } from '$lib/doc-title';
  import { bookingModeOf } from '$lib/booking-mode';
  import { createMutation, createQueries, createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { tick, untrack } from 'svelte';
  import { page } from '$app/state';
  import { goto, pushState, replaceState } from '$app/navigation';
  import { fetchJSON, mutateJSON } from '$lib/api';
  import LensHeader from '$lib/components/LensHeader.svelte';
  import FirstVisitCard from '$lib/components/FirstVisitCard.svelte';
  import ConceptHint from '$lib/components/ConceptHint.svelte';
  import LensTitle from '$lib/components/LensTitle.svelte';
  import { addToast } from '$lib/components/Toast.svelte';
  import MonthGrid from '$lib/components/MonthGrid.svelte';
  import {
    dateDayKey,
    deducedPhrase,
    expandDateSpans,
    spanSourceId,
    monthName,
    perfDayKey,
    type AwayBandVM,
    type BlackoutBandVM,
    type ClashVM,
    type DateEvent,
    type ProjectLite,
    type PerformanceEvent,
    performanceSlip,
    perfWorkspaceId,
    dateSlip,
    dayMoments,
    momentWordKey,
    type Slip as SlipVM,
  } from '$lib/month-events';
  import AgendaList, { type AgendaMissing, type NoteDraft } from '$lib/components/AgendaList.svelte';
  import { TOUR_GAP_MAX, type TourLine } from '$lib/tour-strip';
  import { routeStart } from '$lib/route-line';
  import { readPreparation } from '$lib/preparation';
  import { isUrgentMissing, isUrgentThing, manualOpenSoon, missingSoon } from '$lib/record-missing';
  import { agendaWords, daysTo, firstDue } from '$lib/agenda-missing';
  import { dayFiltersShown, dayFilterRows, hourOfClock, type DayFilter } from '$lib/day-lines';
  import { noteFallback as noteFallbackOf, noteFallbackBody } from '$lib/note';
  import DecisionBand, {
    type ConcurrenceVM,
    type DecisionOptionVM,
    type DecisionVM,
  } from '$lib/components/planner/DecisionBand.svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import { fade } from 'svelte/transition';
  import CarrilsStrip from '$lib/components/planner/CarrilsStrip.svelte';
  import {
    activeDaySet,
    boardLaneCount,
    buildColumns,
    laneEvents,
    normalizeAway,
    personGroups,
    scopeGroups,
    type AwayRun,
    type BoardClash,
    type BoardColumn,
    type BoardEventIn,
    type BoardGroup,
    type LaneTally,
    type PlacedEvent,
  } from '$lib/board-lanes';
  import { awayRest, coversDay } from '$lib/away';
  import CalToolbar from '$lib/components/planner/CalToolbar.svelte';
  import CalNav from '$lib/components/planner/CalNav.svelte';
  import Button from '$lib/components/Button.svelte';
  import CalLegend from '$lib/components/planner/CalLegend.svelte';
  import DayStrip from '$lib/components/planner/DayStrip.svelte';
  import DayFoot, { type DayNextVM } from '$lib/components/planner/DayFoot.svelte';
  import { performanceThread, dateThread, stripWindow, hourOf } from '$lib/day-strip';
  import DayBox from '$lib/components/planner/DayBox.svelte';
  import TripLeg from '$lib/components/TripLeg.svelte';
  import { attendance, goingLine, peopleOf } from '$lib/people';
  import { timedStages } from '$lib/pulse';
  import { tripGroupHead, tripGroupName } from '$lib/travel-stage';
  import { hasAppEntryBefore } from '$lib/back';
  import { stagesQuery, type StagesFeed } from '$lib/components/planner/TravelStages.svelte';
  import { ORDERED_DATE_KINDS, type RunningOrderTarget } from '$lib/running-order';
  import Dialog from '$lib/components/Dialog.svelte';
  import EditAvailabilityDialog from '$lib/components/planner/EditAvailabilityDialog.svelte';
  import FeedDialog from '$lib/components/planner/FeedDialog.svelte';
  import { lazy } from '$lib/lazy.svelte';
  import { currentPeek, openPeek, peekBack, peekSheet, setPeekWhere } from '$lib/peek.svelte';
  import { usePins } from '$lib/stores/pins.svelte';
  import { useCreation } from '$lib/stores/creation.svelte';
  import { startQueryOptions } from '$lib/first-day-query';
  import EmptyLine from '$lib/components/EmptyLine.svelte';
  import { useCalm } from '$lib/stores/calm.svelte';
  import { plannerCalmFacts, shows } from '$lib/calm';
  import { LOCALE_TAG, appLocale, t, tradeFor, voiceFor, type Voice } from '$lib/i18n';
  import {
    buildLineIndex,
    buildProjectIndex,
    resolveScope,
    workspacesOnScreen,
    type NavWorkspace,
    type RawLine,
  } from '$lib/nav';
  import { activeProjectsQueryOptions, allLinesQueryOptions, meQueryOptions } from '$lib/nav-queries';
  import {
    addDaysIso,
    addMonths,
    defaultCreateDay,
    daysCoveredBy,
    dayKeyInTz,
    monthSpanWeeks,
    resolvePlannerView,
    type PlannerEntryView,
    PLANNER_DEFAULT_VIEW,
    type PlannerView,
    type Conflict,
    type DecisionSide,
    normalizePlannerView,
    plannerYm,
    plannerEntryView,
    plannerViewWrites,
    statusWord as statusWordIn,
  } from '$lib/planner';
  import { buildPersonAttribution, goesNames, keepsRow } from '$lib/people';
  import { viewScopeIndex, type WithViewScope } from '$lib/view-scope';
  import { buildDeskFeed, overviewReplies, rankWaiting, waitingByDay, type DeskItem } from '$lib/desk-feed';
  import {
    conversationOverviewQueryOptions,
    waitingConversationsQueryOptions,
    waitingTasksQueryOptions,
  } from '$lib/waiting-feeds';
  import { conversationAccessQueryOptions } from '$lib/conversation-access';
  import { lensOn } from '$lib/lenses.svelte';
  import { taskProjectId } from '$lib/task';
  import type { StepVM } from '$lib/components/planner/PlannerSteps.svelte';
  import {
    MONTH_SPAN,
    agendaSeedWindow,
    agendaWindowEnd,
    createPlannerFeeds,
    monthSeedWindow,
    primeAgendaWindow,
    seasonAvailabilityQueryOptions,
  } from '$lib/planner-feeds.svelte';
  import { createPlannerEngine } from '$lib/planner-engine.svelte';
  import PlannerStatus from '$lib/components/planner/PlannerStatus.svelte';
  import SeasonRows from '$lib/components/planner/SeasonRows.svelte';
  import { clashesInSeason, closedGapWindows } from '$lib/season';
  import { seasonAt, seasonYearOf } from '$lib/season-year';
  import { screenSeasonStart } from '$lib/season-start.svelte';
  import { buildSeasonRows, seasonClashDays, seasonClosedDays, seasonTourDays } from '$lib/season-rows';
  import { normalizeLaneAxis, resolveLaneAxis, type LaneAxis } from '$lib/carrils';
  import type { AvailabilityItem } from '$lib/availability';
  import { dayMonthLong, hourMark, localeDayMonth, localeDayMonthNear, localeMonthShort, localeWeekdayShort, dualTime, viewerTimeZone, formatDay, formatMonth, formatDayLong } from '$lib/datetime';
  import { peekHref } from '$lib/peek';
  import {
    holdDeadlineLabel,
    isHoldStatus,
    performanceStatusFamily,
    statusFootKey,
  } from '$lib/performance';
  import { dateStatusFamily } from '$lib/date';
  import { accentVarFor } from '$lib/utils/accent';
  import { spaceName } from '$lib/utils/identity';
  import { focusedDay } from '$lib/cell-create';
  import { planAccessQueryOptions } from '$lib/plan-create';
  import { isGuestIn, spaceWriteWorkspaces } from '$lib/workspace-role';

  type WorkspaceLite = { id: string; slug: string; name: string; my_role?: NavWorkspace['my_role'] };

  const pins = usePins();
  const calm = useCalm();
  // «Reading the marks» — the grammar key, out of the sheet and into the head
  // (ADR-095 §3), so it is reachable from all four drawings and not from the
  // foot of one of them.
  let marksOpen = $state(false);
  /**
   * THE DAY the Day view is looking at. In the URL like everything else
   * (ADR-095 §9) — a day you are reading is exactly the kind of thing you send
   * somebody. Defaults to today, which is where a diary starts.
   */
  let dayIso = $state(
    (() => {
      const raw = new URL(location.href).searchParams.get('d');
      return raw && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : null;
    })(),
  );
  const locale = appLocale();
  const localeTag = LOCALE_TAG[locale];
  /** The ghost row's word: «nobody is on this» is an answer, not a hole. */
  const noCastWord = t('planner.no_cast', locale);

  const viewerTz = viewerTimeZone();
  const now = new Date();
  // The month a link names is the state from the start (see `plannerYm`).
  const ymAsked = plannerYm(new URL(location.href).searchParams.get('ym'));
  let ym = $state(ymAsked ?? { year: now.getFullYear(), month: now.getMonth() + 1 });
  let todayIso = dayKeyInTz(now.toISOString(), viewerTz);

  /* THERE IS NO DAY SCREEN (ADR-249, Marco 25-11-2026: «¿por qué necesito
     un Back cuando voy a una fecha?»; ADR-251, the same on a desktop: «es tan
     bueno que debería ser igual también en el escritorio»). A date opens IN
     PLACE, in the Month under its week and in the Agenda where its row was:
     the same open day in both. An address that asks for the Day
     (`?view=day&d=`, Hoy's «Coming up») opens the person's own drawing with
     that day open. */
  const dayAsked = new URL(location.href).searchParams.get('view') === 'day';
  /** The day opened in place, or null. */
  let openDay = $state<string | null>(
    (() => {
      if (dayAsked) return dayIso ?? todayIso;
      // Back from a pase: the drawing's address still names the open day.
      const v = new URL(location.href).searchParams.get('view');
      return v === 'agenda' || v === 'month' ? dayIso : null;
    })(),
  );
  const DAY_FADE = {
    duration:
      typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 180,
  };
  /** The drawing a day opens in: the Board holds no open day, the Agenda does. */
  const dayDrawing = (v: PlannerView | null | undefined): 'agenda' | 'month' =>
    v === 'month' ? 'month' : 'agenda';

  /* THE MONTH IS CONTINUOUS (ADR-209): `ym` is the month on screen (the
     title, the census, the address), and the paper is a run of months
     around it, `mesFrom` → `mesTo`, that grows as you scroll and never
     pages. The Day reads the same window: it drags it to its own month. */
  type Ym = { year: number; month: number };
  const ymKey = (m: Ym) => m.year * 12 + m.month;
  /** And the most it ever holds: past this the scroll stops asking. */
  const MONTH_SPAN_MAX = 24;
  // One rule with the frame's warm-up, which asks for this window before the Planner opens.
  const monthSeed = monthSeedWindow(now);
  // A month the seed does not hold opens the paper there, as the inbound effect would.
  const ymOutside =
    ymAsked !== null && (ymKey(ymAsked) < ymKey(monthSeed.mesFrom) || ymKey(ymAsked) > ymKey(monthSeed.mesTo));
  let mesFrom = $state<Ym>(ymOutside ? ymAsked! : monthSeed.mesFrom);
  let mesTo = $state<Ym>(ymOutside ? addMonths(ymAsked!.year, ymAsked!.month, MONTH_SPAN - 1) : monthSeed.mesTo);
  function openMonthsAt(m: Ym) {
    mesFrom = m;
    mesTo = addMonths(m.year, m.month, MONTH_SPAN - 1);
  }
  /* THE MONTH STARTS AT THIS WEEK (P2, revisión 28-11): the paper used to
     start at the month's first week, four weeks gone on the 28th, and no
     day ahead fitted the fold. While the paper starts at this month, the
     weeks before this one stay behind «meses anteriores» (which prepends a
     month and so shows them). A day asked for in them keeps its week. */
  const weekCutFrom = (() => {
    const from = dayIso && dayIso < todayIso && dayIso.slice(0, 7) === todayIso.slice(0, 7) ? dayIso : todayIso;
    const d = new Date(`${from}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    return d.toISOString().slice(0, 10);
  })();
  let gridWeeks = $derived.by(() => {
    const weeks = monthSpanWeeks(mesFrom, mesTo);
    if (ymKey(mesFrom) !== ymKey({ year: now.getFullYear(), month: now.getMonth() + 1 })) return weeks;
    const kept = weeks.filter((w) => w[6] >= weekCutFrom);
    return kept.length > 0 ? kept : weeks;
  });
  let gridFrom = $derived(gridWeeks[0][0]);
  let gridTo = $derived(gridWeeks[gridWeeks.length - 1][6]);

  // The visible month's own days (agenda range + masthead stats window).
  let monthFirst = $derived(`${ym.year}-${String(ym.month).padStart(2, '0')}-01`);
  let monthDays = $derived.by(() => {
    const out: string[] = [];
    let d = monthFirst;
    while (d.slice(0, 7) === monthFirst.slice(0, 7)) {
      out.push(d);
      d = addDaysIso(d, 1);
    }
    return out;
  });
  let monthLast = $derived(monthDays[monthDays.length - 1]);

  // ── Agenda span (ADR-076 continuous book) — the agenda projection is a
  // multi-month scroll, INDEPENDENT of `ym` (which stays the single-month
  // truth for Month/Carrils). Seed = today's month; every growth — scroll,
  // door, arrows — goes through the probes (jump-to-planned or honest
  // end), so no path ever mints a month the plan does not contain. The whole
  // downstream engine reads the agenda window only while view === 'agenda'
  // (the source-switch below), so nothing here perturbs the other two. ──
  function firstOfMonth(m: { year: number; month: number }): string {
    return `${m.year}-${String(m.month).padStart(2, '0')}-01`;
  }
  // The book OPENS on today (not the 1st) — a diary starts where you are.
  // "Earlier" probes down to where history begins and jumps there.
  // The seed is TODAY'S MONTH ALONE (Marco, 2026-08-03): it used to be +2,
  // and with honest ends those two months surfaced as empty chapters
  // between the last gig and «nothing more planned». The forward probe
  // pulls the future in only where it exists.
  // A link that names a day (`?view=agenda&d=`, the Desk's agenda doors)
  // opens the book AT that day instead of today: the day is the book's first
  // row, and the window reaches at least to today's month so the present
  // stays one scroll away. `Now` restores the ordinary shape.
  const agendaOpenIso = (() => {
    const params = new URL(location.href).searchParams;
    const raw = params.get('d');
    return (normalizePlannerView(params.get('view')) === 'agenda' || dayAsked) &&
      raw &&
      /^\d{4}-\d{2}-\d{2}$/.test(raw)
      ? raw
      : null;
  })();
  // One rule with the frame's warm-up, which asks for this window before the Planner opens.
  const agendaSeedEnd = agendaSeedWindow(now, todayIso).end;
  let agendaFromIso = $state(agendaOpenIso ?? todayIso);
  let agendaEnd = $state(
    agendaOpenIso && agendaOpenIso.slice(0, 7) > firstOfMonth(agendaSeedEnd).slice(0, 7)
      ? { year: Number(agendaOpenIso.slice(0, 4)), month: Number(agendaOpenIso.slice(5, 7)) }
      : agendaSeedEnd,
  );
  let agendaToIso = $derived(agendaWindowEnd(agendaEnd));
  // Every ISO day across the span — the agenda renders ALL of them (empty
  // days included), so this replaces the "days with events" rule entirely.
  let agendaDays = $derived.by(() => {
    const out: string[] = [];
    let d = agendaFromIso;
    while (d <= agendaToIso) {
      out.push(d);
      d = addDaysIso(d, 1);
    }
    return out;
  });
  // The blind one-month steppers (`extendAgendaStart`/`extendAgendaEnd`)
  // died 2026-08-03: every way the window grows now goes through the
  // probes, so the book never mints a month the plan does not contain.

  // ── Projection (ADR-117, amended by ADR-192 and ADR-209) ───────────────
  // Explicit ?view= wins; without one, the drawing this person last chose in
  // the bar in the spaces on screen (`entryView`, their membership), and
  // without that the Agenda. The stored drawing needs the workspaces feed, so
  // the first paint is the URL's (or the Agenda) and the entry effect below
  // moves it once the feed answers.
  // …unless the frame already holds that feed (it does on any arrival from
  // another section): then the first paint is the stored drawing itself.
  // Mounting as the Agenda for an instant asked for the Agenda's whole window
  // on behalf of a person who opens in the Month.
  const bootClient = useQueryClient();
  function cachedEntryView(): PlannerEntryView | null {
    const ws = (bootClient.getQueryData<{ items: NavWorkspace[] }>(['workspaces'])?.items ?? []) as NavWorkspace[];
    if (ws.length === 0) return null;
    const projects = bootClient.getQueryData<{ items: Parameters<typeof buildProjectIndex>[1] }>(activeProjectsQueryOptions().queryKey)?.items ?? [];
    const lines = bootClient.getQueryData<{ items: RawLine[] }>(allLinesQueryOptions().queryKey)?.items ?? [];
    return plannerEntryView(
      workspacesOnScreen('', pins.pins, ws, buildLineIndex(ws, lines), buildProjectIndex(ws, projects)),
    );
  }
  let view = $state<PlannerView>(
    (() => {
      const urlView = new URL(location.href).searchParams.get('view');
      // A Day asked for opens the person's drawing (ADR-249, ADR-251).
      if (dayAsked) return dayDrawing(resolvePlannerView(null, cachedEntryView()));
      return resolvePlannerView(urlView, urlView ? null : cachedEntryView());
    })(),
  );
  /** The view is a drawing that can hold an open day, and one is open (ADR-249). */
  let dayOpenHere = $derived(openDay !== null && (view === 'agenda' || view === 'month'));
  // The Board's lane axis (ADR-094, ADR-095 §9) — same persistence chain
  // as the projection: ?lanes= → localStorage → 'scope'. The dial says
  // «by scope | person» now; the entity generation (workspace/project) and
  // the Catalan one are translated once on entry by resolveLaneAxis, so a
  // stored old word in this key lands on the current vocabulary and the
  // first write replaces it.
  const GROUP_STORAGE_KEY = 'hour:calendar:group';
  function storedGroup(): string | null {
    try {
      return localStorage.getItem(GROUP_STORAGE_KEY);
    } catch {
      return null;
    }
  }
  let laneAxis = $state<LaneAxis>(
    resolveLaneAxis(
      // `group` is the previous generation of this parameter; read once.
      new URL(location.href).searchParams.get('lanes') ??
        new URL(location.href).searchParams.get('group'),
      storedGroup(),
    ),
  );

  /**
   * Rewrite the address bar (the truth) with view · lanes · the month.
   *
   * THE DIALS ARE WRITTEN ONLY BY THE VIEW THAT HAS THEM (ADR-095 §9): a URL
   * carrying `lanes=person` over the Month is a URL that lies. And the MONTH
   * goes in, which it never did — `ym` was component state, so with the title
   * about to become the date, a link you sent showed the reader a different
   * window from the one you were looking at. The agenda is exempt: it is a
   * continuous book with no single month to name.
   *
   * Legacy parameters are dropped here, never rewritten — they were already
   * translated on the way in.
   */
  /* A NEW VIEW IS A NEW PAGE OF HISTORY (revisión del Planner, 2026-10-18).
     Everything used to replace the entry, so Season → a day → back left the
     Planner altogether. Changing the drawing pushes; moving inside one (the
     Day's arrows, the board's dial) still replaces. The entry's state carries
     its own search so going back is a change `page.state` can see: shallow
     routing never moves `page.url` (see tests/scope-url.spec.ts). */
  function syncUrl(mode: 'push' | 'replace' = 'replace', from?: PlannerView) {
    const url = new URL(location.href);
    url.searchParams.set('view', view);
    if (view === 'board') url.searchParams.set('lanes', laneAxis);
    else url.searchParams.delete('lanes');
    // A horizon has no month: the book-window drawings and Season carry no ym.
    if (view === 'agenda' || view === 'board' || view === 'season') url.searchParams.delete('ym');
    else url.searchParams.set('ym', `${ym.year}-${String(ym.month).padStart(2, '0')}`);
    if (view === 'day') url.searchParams.set('d', dayIso ?? todayIso);
    // A day open in place is in the address too, except today (the Month's
    // own first pick), so a pase opened from it comes back to it.
    else if (dayOpenHere && openDay !== todayIso) url.searchParams.set('d', openDay!);
    else url.searchParams.delete('d');
    url.searchParams.delete('group');
    if (url.href === location.href) return;
    // A replace keeps the entry's `plannerFrom`: the Day's arrows move the
    // day, not where the Day was opened from.
    if (mode === 'push') pushState(url, { planner: url.search, ...(from ? { plannerFrom: from } : {}) });
    else replaceState(url, { ...page.state, planner: url.search });
  }
  function setView(v: PlannerView) {
    if (view === v) return;
    // THE DAY AND SEASON ARE ZOOMS, NOT WORDS OF THE ROW (ADR-155, task 162):
    // remember the drawing they were opened from, so × goes back there.
    const from = v === 'day' || v === 'season' ? view : undefined;
    view = v;
    syncUrl('push', from);
  }
  /** The Day's × (a phone's «‹ Back»). Opened from a drawing of this page, it
      is one step back (that drawing, as you left it); opened from another
      screen of the app, back to it. With nothing behind (⌘K, a pasted link,
      a reload): the Agenda opens at that day, the day among its neighbours. */
  function closeDay() {
    // Opened from another screen of the app (Hoy's «Coming up», a pase):
    // back goes there, not to an Agenda you never saw (ADR-248).
    if ((page.state as { plannerFrom?: PlannerView }).plannerFrom || hasAppEntryBefore()) history.back();
    else openAgendaAt(selectedDay);
  }
  function openAgendaAt(iso: string) {
    agendaFromIso = iso;
    if (iso.slice(0, 7) > agendaToIso.slice(0, 7)) {
      agendaEnd = { year: Number(iso.slice(0, 4)), month: Number(iso.slice(5, 7)) };
    }
    setView('agenda');
  }
  /** A day the drawing does not hold is brought into it (ADR-249). */
  function holdDay(iso: string) {
    if (view === 'agenda') {
      if (iso < agendaFromIso) agendaFromIso = iso;
      if (iso.slice(0, 7) > agendaToIso.slice(0, 7)) {
        agendaEnd = { year: Number(iso.slice(0, 4)), month: Number(iso.slice(5, 7)) };
      }
    } else if (view === 'month') {
      const m = { year: Number(iso.slice(0, 4)), month: Number(iso.slice(5, 7)) };
      if (ymKey(m) < ymKey(mesFrom) || ymKey(m) > ymKey(mesTo)) openMonthsAt(m);
    }
  }
  /** A date was tapped: it opens (or folds) where it is. From the Board,
      the Agenda opens with that day open (ADR-251). */
  function openDayHere(iso: string) {
    if (view === 'agenda' || view === 'month') {
      openDay = openDay === iso ? null : iso;
      if (openDay) holdDay(openDay);
      syncUrl('replace');
      return;
    }
    showDay(iso);
  }
  /** A day to show, never to fold (a clash, a decision, the Board). */
  function showDay(iso: string) {
    if (view !== 'agenda' && view !== 'month') {
      openDay = iso;
      view = 'agenda';
      holdDay(iso);
      syncUrl('push');
      return;
    }
    openDay = iso;
    holdDay(iso);
    syncUrl('replace');
  }
  function setLaneAxis(g: LaneAxis) {
    if (laneAxis === g) return;
    laneAxis = g;
    try {
      localStorage.setItem(GROUP_STORAGE_KEY, g);
    } catch {
      // Storage disabled — in-session state still works.
    }
    syncUrl();
  }
  // Inbound navigation carrying an explicit ?view=/&lanes=/&ym= (pasted link,
  // back/forward). page.url is only the trigger; location.href the truth.
  // Every legacy generation is translated HERE, once, and never written back.
  $effect(() => {
    void page.url;
    // Back/forward between the Planner's own entries moves page.state only.
    void page.state;
    const params = new URL(location.href).searchParams;
    // No `view` at all is the nav's door (ADR-117): it opens the person's
    // entry drawing (ADR-192), else the default (the Agenda, ADR-211), even
    // when you arrive from another drawing of this page.
    const doorView = untrack(() => entryView) ?? PLANNER_DEFAULT_VIEW;
    // A Day asked for: the person's drawing, that day open in it.
    if (params.get('view') === 'day') {
      const rawDay = params.get('d');
      const want = rawDay && /^\d{4}-\d{2}-\d{2}$/.test(rawDay) ? rawDay : todayIso;
      const into = untrack(() => entryView) ?? cachedEntryView() ?? PLANNER_DEFAULT_VIEW;
      view = dayDrawing(into);
      openDay = want;
      untrack(() => holdDay(want));
      if (view === 'month') ym = { year: Number(want.slice(0, 4)), month: Number(want.slice(5, 7)) };
      untrack(() => syncUrl('replace'));
      return;
    }
    const nextView = params.has('view') ? normalizePlannerView(params.get('view')) : doorView;
    if (nextView && nextView !== untrack(() => view)) view = nextView;

    const nextLanes = normalizeLaneAxis(params.get('lanes') ?? params.get('group'));
    if (nextLanes && nextLanes !== untrack(() => laneAxis)) laneAxis = nextLanes;

    /* AND THE TRANSLATION IS WRITTEN BACK, ONCE. Reading a legacy address and
       silently keeping it in the bar is half a translation: the state moved to
       `board`, the URL still said `carrils`, so copying the link handed the
       next person the old vocabulary again — forever. Rewriting here is what
       makes «translated once on entry» true.
       Caught by the ported `calAudit` law on its FIRST run (2026-07-31), which
       is exactly what that suite is for. */
    const legacy =
      (params.get('view') && params.get('view') !== nextView) ||
      params.has('group') ||
      (params.get('lanes') && params.get('lanes') !== nextLanes);

    /* AND A BOARD WITH NO `lanes` IN THE BAR IS THE SAME HALF-TRANSLATION.
       An address that names the view but not the dial hands the next reader
       their OWN axis — the value falls back to their localStorage — so the
       same link draws people-rows for you and project-rows for them. That is
       the thing ADR-094 put the dial in the URL to stop, and only a link
       arriving without it could show it: `setView` has always written it.
       Caught by the ported law on its first run against a deployed origin. */
    const boardWithoutLanes =
      (nextView ?? untrack(() => view)) === 'board' && !params.get('lanes');

    // A door that opened a stored drawing writes it: the bar says what you see.
    const doorWritten = !params.has('view') && doorView !== PLANNER_DEFAULT_VIEW;

    if (legacy || boardWithoutLanes || doorWritten) syncUrl();

    const rawD = params.get('d');
    if (rawD && /^\d{4}-\d{2}-\d{2}$/.test(rawD) && rawD !== untrack(() => dayIso)) dayIso = rawD;

    const asked = plannerYm(params.get('ym'));
    if (asked) {
      const { year, month } = asked;
      const cur = untrack(() => ym);
      if (year !== cur.year || month !== cur.month) {
        ym = { year, month };
        // A month the paper does not hold opens the paper there.
        const k = year * 12 + month;
        if (k < ymKey(untrack(() => mesFrom)) || k > ymKey(untrack(() => mesTo))) openMonthsAt({ year, month });
      }
    }
  });

  /* ── THE PLANNER HAS NO FILTER (ADR-095 §3) ───────────────────────────
     Because the app already has one and it is called scope. Both narrowed by
     project, and both lived in the same hundred pixels: the scope bar says
     WHAT YOU ARE LOOKING AT one line above, and a second machine for the same
     act right underneath teaches that this lens reasons differently from the
     rest of the tool. One grammar for narrowing, everywhere.

     What survives is CALM, and it is not a switch here: it lives in the
     shell (global, non-destructive), and the Planner says what it does in
     ONE sentence on the facts line («4 confirmed · 3 options wait outside
     calm», ADR-139 § 5; `$lib/calm` says what it keeps). A filter you cannot
     see is a filter that lies.

     TWO PREDICATES, ON PURPOSE. `vis` is the narrowing axis and governs
     COUNTING; `dvis` adds calm and governs DRAWING. So the counters keep
     saying `6 confirmed · 7 options · 12 nights free` whether or not calm is
     on — they count the WINDOW, not the drawing — and the word is what
     explains why only six are on the paper. */

  // ── Pins → scope (Adaptive Digest) ────────────────────────────────────
  const workspacesQuery = createQuery({
    queryKey: ['workspaces'],
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      fetchJSON<{ items: WorkspaceLite[] }>('/api/workspaces', signal),
  });
  const projectsQuery = createQuery(activeProjectsQueryOptions());
  const linesQuery = createQuery(allLinesQueryOptions());

  let workspaceSlugById = $derived(
    new Map(($workspacesQuery.data?.items ?? []).map((w) => [w.id, w.slug])),
  );
  let workspaceNameById = $derived(
    new Map(($workspacesQuery.data?.items ?? []).map((w) => [w.id, w.name])),
  );
  // Browsing context for link-building only (ADR-067): lens routes carry no
  // space segment; entity links borrow the default (first) workspace.
  let defaultWorkspaceSlug = $derived($workspacesQuery.data?.items[0]?.slug ?? '');
  // The two maps the slip normaliser needs: a venue-less gig reads its home
  // space's clock, and the hold convention is resolved per workspace.
  /** Each space's country: the first candidates a trip's places offer. */
  let workspaceCountryById = $derived(
    new Map(
      ($workspacesQuery.data?.items ?? []).map((w) => [w.id, (w as { country?: string | null }).country ?? null]),
    ),
  );
  let workspaceTzById = $derived(
    new Map(
      ($workspacesQuery.data?.items ?? []).map((w) => [
        w.id,
        (w as { timezone?: string }).timezone,
      ]),
    ),
  );
  let workspaceModeById = $derived(
    new Map(
      ($workspacesQuery.data?.items ?? []).map((w) => [
        w.id,
        bookingModeOf(w as { booking_mode?: string; trade?: string }),
      ]),
    ),
  );

  let projectIndex = $derived(
    buildProjectIndex(($workspacesQuery.data?.items ?? []) as NavWorkspace[], $projectsQuery.data?.items ?? []),
  );
  let lineIndex = $derived(
    buildLineIndex(($workspacesQuery.data?.items ?? []) as NavWorkspace[], ($linesQuery.data?.items as RawLine[]) ?? []),
  );
  let scope = $derived(resolveScope(pins.pins, ($workspacesQuery.data?.items ?? []) as NavWorkspace[], lineIndex, projectIndex));
  /** The tour lines: which tour is which in the Agenda (ADR-332 § 1, `planTours`). */
  let tourLines = $derived<TourLine[]>(lineIndex.filter((l) => l.kind === 'tour').map((l) => ({ id: l.id, name: l.name, projectId: l.projectId })));
  // Project and line pins scope through project ids (the endpoint filters
  // by project_ids ∪ workspace_ids); the exact-line narrowing happens
  // client-side.
  let filterIds = $derived({
    projectIds: scope.projectIds,
    workspaceIds: scope.workspaceIds,
  });
  // Hold the feed while project/line pins exist but their caches haven't
  // resolved them yet (avoids flashing the unscoped everything-view).
  let scopeUnresolved = $derived(
    (pins.lineIds().length > 0 && scope.lines.length !== pins.lineIds().length) ||
      (pins.projectIds().length > 0 && scope.projects.length !== pins.projectIds().length),
  );

  // Workspaces the scope reaches (pinned spaces ∪ homes of pinned
  // projects/lines) — what the blackout bands/rail show. null = everything.
  let scopeWorkspaceIds = $derived.by(() => {
    if (scope.isEmpty) return null;
    const ids = new Set(scope.workspaceIds);
    for (const p of scope.projects) ids.add(p.workspaceId);
    for (const l of scope.lines) ids.add(l.workspaceId);
    return ids;
  });

  // ── The drawing each person opens in (ADR-192, task 129) ─────────────
  // Stored on each workspace membership (`planner_view`, on the workspaces
  // feed); the spaces on screen are the ones it is read from and written to.
  let onScreenSpaces = $derived(
    workspacesOnScreen('', pins.pins, ($workspacesQuery.data?.items ?? []) as NavWorkspace[], lineIndex, projectIndex),
  );
  let entryView = $derived(plannerEntryView(onScreenSpaces));
  /** Entered without a drawing in the address and the feed had not answered
      yet: the stored drawing is still owed. Paid once, or dropped the moment
      the person picks a drawing themselves. */
  let entryOwed = !new URL(location.href).searchParams.has('view');
  $effect(() => {
    if (!entryOwed || !$workspacesQuery.data || scopeUnresolved) return;
    entryOwed = false;
    const v = entryView;
    const shown = untrack(() => view);
    if (v && v !== PLANNER_DEFAULT_VIEW && (shown === PLANNER_DEFAULT_VIEW || shown === v)) {
      view = v;
      syncUrl('replace');
    }
  });
  /** A drawing chosen in the bar (or with 1 to 4): show it, and remember it
      as the way in for every space on screen. The write never blocks the
      drawing: the feed's cache moves at once, the PUTs go behind, and a
      failed one only means the next visit opens where it did before. */
  // CALM IS THE AGENDA (S8, ADR-283): on, the Month or the Board give way to
  // the Agenda, without its margin of steps; off, the drawing you had comes
  // back. The address keeps your drawing, so calm never rewrites a choice.
  // It reads the view too (review M2): whatever brings the Month or the Board
  // back while calm is on (the space's saved drawing, «back», the Day's ×) is
  // turned to the Agenda again, and remembered as the drawing to return to.
  let viewBeforeCalm: PlannerView | null = null;
  // Only a switch folds the day: opening a day in calm (a tile of Hoy) keeps it.
  let wasCalm = untrack(() => !shows('planner', 'views', calm.on));
  $effect(() => {
    const on = !shows('planner', 'views', calm.on);
    const v = view;
    untrack(() => {
      // Turning calm on folds an open day too: its notes and steps are not the
      // block of now (Neon B1).
      if (on && !wasCalm) openDay = null;
      wasCalm = on;
      if (on && (v === 'month' || v === 'board')) {
        viewBeforeCalm = v;
        openDay = null;
        view = 'agenda';
      } else if (!on && viewBeforeCalm) {
        if (view === 'agenda') view = viewBeforeCalm;
        viewBeforeCalm = null;
      }
    });
  });
  function chooseView(v: PlannerView) {
    entryOwed = false;
    // Another drawing chosen in the bar starts closed (ADR-249).
    if (v !== view) openDay = null;
    setView(v);
    const writes = plannerViewWrites(onScreenSpaces, v);
    if (writes.length === 0) return;
    const next = new Map(writes.map((w) => [w.workspace_id, w.planner_view]));
    queryClient.setQueriesData<{ items: NavWorkspace[] }>({ queryKey: ['workspaces'] }, (d) =>
      d ? { ...d, items: d.items.map((w) => (next.has(w.id) ? { ...w, planner_view: next.get(w.id) ?? null } : w)) } : d,
    );
    for (const w of writes) void mutateJSON('PUT', '/api/me/planner-view', w).catch(() => {});
  }
  // The Day's day, or the day open in place (ADR-249, ADR-251). Declared
  // before the feeds: they read it while the page is being set up.
  let selectedDay = $derived(view === 'day' ? (dayIso ?? todayIso) : (openDay ?? dayIso ?? todayIso));
  // ── Event feeds — the whole query layer lives in $lib/planner-feeds
  // (grid + team + decisions window + agenda book). Reactive inputs are
  // passed as getters so the option stores keep tracking this page's
  // state; called synchronously so the query-client context resolves. ──
  // ── Season zoom (task 162): 12 months from workspace.season_start_month ──
  let seasonStartMonth = $derived(screenSeasonStart());
  let seasonYear = $state<number>(seasonYearOf(todayIso, screenSeasonStart()));
  let activeSeason = $derived(seasonAt(seasonYear, seasonStartMonth));

  const {
    perfQuery,
    datesQuery,
    availabilityQuery,
    teamQuery,
    decisionsPerfQuery,
    agendaPerfQuery,
    agendaDatesQuery,
    agendaAvailabilityQuery,
    agendaNotesQuery,
    dayNotesQuery,
    seasonPerfQuery,
    seasonDatesQuery,
  } = createPlannerFeeds({
    view: () => view,
    // A few days before the paper's first Monday: a tour that started there
    // is still a tour on that Monday (its tray), as the Agenda reads it.
    gridFrom: () => addDaysIso(gridFrom, -(TOUR_GAP_MAX + 2)),
    gridTo: () => gridTo,
    agendaFrom: () => agendaFromIso,
    agendaTo: () => agendaToIso,
    seasonFrom: () => activeSeason.start,
    seasonTo: () => activeSeason.end,
    scopeUnresolved: () => scopeUnresolved,
    filterIds: () => filterIds,
    teamWorkspaceIds: () => ($workspacesQuery.data?.items ?? []).map((w) => w.id),
    selectedDay: () => selectedDay,
    dayOpen: () => dayOpenHere,
    todayIso,
  });

  // isLoading (isPending && isFetching) — a disabled query is pending but
  // not loading, so an unresolved selection reads as empty, not stuck.
  let loading = $derived(
    view === 'season'
      ? $seasonPerfQuery.isLoading || $seasonDatesQuery.isLoading
      : view === 'agenda' || view === 'board'
        ? $agendaPerfQuery.isLoading || $agendaDatesQuery.isLoading || $agendaAvailabilityQuery.isLoading
        : $perfQuery.isLoading || $datesQuery.isLoading,
  );
  // aria-busy: wider than `loading` on purpose. Every feed the current view
  // has enabled (a disabled one is not loading), plus the indexes the pins
  // resolve against. Read by the E2E (`tests/lens.ts`) as «the lens has
  // loaded», so a spec waits for the paper, not for a guessed number.
  let busy = $derived(
    $workspacesQuery.isPending ||
      $projectsQuery.isPending ||
      $linesQuery.isPending ||
      [
        $perfQuery,
        $datesQuery,
        $availabilityQuery,
        $teamQuery,
        $decisionsPerfQuery,
        $agendaPerfQuery,
        $agendaDatesQuery,
        $agendaAvailabilityQuery,
        $agendaNotesQuery,
        $dayNotesQuery,
        $seasonPerfQuery,
        $seasonDatesQuery,
      ].some((q) => q.isLoading),
  );
  let errorMsg = $derived(
    view === 'season'
      ? $seasonPerfQuery.error instanceof Error
        ? $seasonPerfQuery.error.message
        : $seasonDatesQuery.error instanceof Error
          ? $seasonDatesQuery.error.message
          : ''
      : view === 'agenda' || view === 'board'
        ? $agendaPerfQuery.error instanceof Error
          ? $agendaPerfQuery.error.message
          : $agendaDatesQuery.error instanceof Error
            ? $agendaDatesQuery.error.message
            : ''
        : $perfQuery.error instanceof Error
          ? $perfQuery.error.message
          : $datesQuery.error instanceof Error
            ? $datesQuery.error.message
            : '',
  );

  let seasonWorkspaces = $derived.by(() => {
    const all = ($workspacesQuery.data?.items ?? []) as NavWorkspace[];
    if (scope.isEmpty) return all;
    const allowed = new Set<string>(scope.workspaceIds);
    for (const p of scope.projects) allowed.add(p.workspaceId);
    for (const l of scope.lines) allowed.add(l.workspaceId);
    return all.filter((w) => allowed.has(w.id));
  });
  // The Season's closures: the Desk's season feed (same key and shape, ADR-117),
  // over the twelve months on screen.
  const seasonBlocksQuery = createQuery(
    ownedStore(() => seasonAvailabilityQueryOptions(activeSeason.start, activeSeason.end, view === 'season')),
  );
  let seasonPerfs = $derived(($seasonPerfQuery.data?.items ?? []).filter(perfInScope));
  let seasonDates = $derived(($seasonDatesQuery.data?.items ?? []).filter(dateInScope));
  let seasonModel = $derived(
    buildSeasonRows({
      year: seasonYear,
      startMonth: seasonStartMonth,
      todayIso,
      viewerTz,
      calm: calm.on,
      workspaces: seasonWorkspaces,
      performances: seasonPerfs,
      dates: seasonDates,
      // The tray is what is drawn: calm keeps a tour of options out with them.
      tourDaysByCompany: seasonTourDays({
        performances: seasonPerfs.filter(perfDrawn),
        dates: seasonDates.filter(dateDrawn),
        viewerTz,
        tourLines,
      }),
      closedDaysByCompany: shows('planner', 'blackouts', calm.on)
        ? seasonClosedDays($seasonBlocksQuery.data?.items ?? [])
        : undefined,
      // The clash is said always (ADR-332 § 6), calm or not: the same engine
      // over the year, every block it can read, the rows the year draws.
      clashDaysByCompany: seasonClashDays({
        performances: seasonPerfs,
        dates: seasonDates,
        blocks: $seasonBlocksQuery.data?.items ?? [],
        viewerTz,
      }),
    }),
  );

  // Exact-line narrowing: the endpoint returns the whole project of a
  // pinned line, so drop performances of that project whose line isn't the
  // pinned one — unless the project itself (or its space) is also pinned,
  // which admits the whole project. Dates carry project scope, so project
  // and line pins both show their project's dates.
  let directProjectIds = $derived(new Set(scope.projects.map((p) => p.id)));
  let scopedProjectIds = $derived(new Set(scope.projectIds));
  function perfInScope(p: PerformanceEvent): boolean {
    if (scope.isEmpty) return true;
    const ws = perfWorkspaceId(p);
    if (ws && scope.workspaceIds.includes(ws)) return true;
    if (p.project && directProjectIds.has(p.project.id)) return true;
    if (p.line_id && scope.lineIds.includes(p.line_id)) return true;
    return false;
  }
  function dateInScope(d: DateEvent): boolean {
    if (scope.isEmpty) return true;
    const ws = d.project?.workspace_id;
    if (ws && scope.workspaceIds.includes(ws)) return true;
    if (d.project && scopedProjectIds.has(d.project.id)) return true;
    return false;
  }


  // ── Source-switch (ADR-076) — the agenda projection reads its OWN
  // multi-month window; Month/Carrils read the single-month grid window.
  // Only these three source arrays branch on `view`; EVERYTHING downstream
  // (scope filter, conflict/decision/away engines, VMs, stats) recomputes
  // over whichever window is active with zero duplication. The two windows
  // are byte-identical shapes, so when view !== 'agenda' the engine sees
  // exactly what it saw before this change. ─────────────────────────────
  /* THE BOARD SHARES THE BOOK'S WINDOW (plan step 4): a horizon that grows
     is the agenda's own machinery — same span state, same probes, same
     honest end — so switching between the two drawings keeps the loaded
     stretch. Month/Carrils-era single-month feeds stay for Month alone. */
  let onBookWindow = $derived(view === 'agenda' || view === 'board');
  let activePerfRows = $derived(
    onBookWindow ? ($agendaPerfQuery.data?.items ?? []) : ($perfQuery.data?.items ?? []),
  );
  /** The rows as the server sent them — the ones an edit opens. */
  let sourceDateRows = $derived(
    onBookWindow ? ($agendaDatesQuery.data?.items ?? []) : ($datesQuery.data?.items ?? []),
  );
  /* A DATE OF SEVERAL DAYS OCCUPIES ALL OF THEM (Marco, 2026-10-18): laid out
     one row per day here, once, so every drawing, the census and the gaps
     read it without a second rule. Ids of the extra days are `id#day`;
     whatever talks to the server goes through `spanSourceId`. */
  let activeDateRows = $derived(expandDateSpans(sourceDateRows, viewerTz));
  let activeBlackoutRows = $derived(
    onBookWindow ? ($agendaAvailabilityQuery.data?.items ?? []) : ($availabilityQuery.data?.items ?? []),
  );

  // ── The person axis (scope, never a display filter) ───────────────────
  // A person is not a container, so `resolveScope` only carries the ids and
  // the narrowing happens here, where a roster can actually be resolved: a
  // performance brings its own (`?rosters=1`), a date brings whoever said
  // «voy»; a date nobody is named on is the company's date of the pinned
  // person's project, kept and claimed for nobody (ADR-147).
  //
  // It sits at the SCOPE level deliberately. Scope narrows what the conflict
  // engine sees; the status filter below deliberately does not, so that
  // hiding chips can never hide a real clash. Pinning a person is the first
  // kind, not the second: you are changing what you are looking at.
  //
  // WITHOUT A PIN, EACH SPACE'S «LO MÍO / TODO» (ADR-151): the axis is the
  // viewer, and a space on «lo mío» keeps only the rows they are on (a roster
  // or their «voy»); one on «todo» keeps the whole company, as before. A
  // person pinned by hand wins: you are looking at someone, by ADR-147's rule.
  // A login with no person has no axis, and sees it all.
  const meQuery = createQuery(meQueryOptions());
  let personPinned = $derived(scope.personIds.length > 0);
  let myPersonId = $derived($meQuery.data?.person_id ?? null);
  let personScope = $derived(
    personPinned
      ? buildPersonAttribution({ pinnedPersonIds: scope.personIds, team: $teamQuery.data?.items ?? [] })
      : buildPersonAttribution({
          pinnedPersonIds: myPersonId ? [myPersonId] : [],
          team: $teamQuery.data?.items ?? [],
          viewScope: viewScopeIndex(($workspacesQuery.data?.items ?? []) as (WithViewScope & { id: string })[]),
        }),
  );
  function perfPersonVerdict(p: PerformanceEvent) {
    return personScope.attribute({
      projectId: p.project?.id ?? null,
      roster: p.person_ids,
      commitments: p.commitments,
    });
  }
  function datePersonVerdict(d: DateEvent) {
    return personScope.attribute({
      projectId: d.project?.id ?? null,
      commitments: d.commitments,
    });
  }

  let scopedPerfs = $derived(
    activePerfRows.filter((p) => perfInScope(p) && keepsRow(personScope, perfPersonVerdict(p), perfWorkspaceId(p))),
  );
  let scopedDates = $derived(
    activeDateRows.filter((d) => dateInScope(d) && keepsRow(personScope, datePersonVerdict(d), d.project?.workspace_id ?? null)),
  );

  let allBlackouts = $derived(activeBlackoutRows);
  // The bands/rail show the scope's workspaces only; the engine reads all.
  // Calm hides the blackout bands/lanes entirely — but the conflict engine reads allBlackouts, so a real
  // clash against an unavailability still surfaces.
  let visibleBlackouts = $derived(
    !shows('planner', 'blackouts', calm.on)
      ? []
      : allBlackouts.filter((b) => scopeWorkspaceIds === null || scopeWorkspaceIds.has(b.workspace_id)),
  );

  // `dvis` — the DRAWING predicate: scope, plus calm. Counting uses the
  // scoped rows directly (`vis`), which is why the numbers never move.
  function perfDrawn(p: PerformanceEvent): boolean {
    return shows('planner', 'options', calm.on) || performanceStatusFamily(p.status) === 'confirmed';
  }
  function dateDrawn(d: DateEvent): boolean {
    return shows('planner', 'options', calm.on) || dateStatusFamily(d.status) === 'confirmed';
  }
  let shownPerfs = $derived(scopedPerfs.filter(perfDrawn));
  let shownDates = $derived(scopedDates.filter(dateDrawn));

  // ── The engine (conflicts, derived tours, census, decisions queue) lives
  // in $lib/planner-engine, one answer for every drawing.
  // Over the UNFILTERED scoped rows: calm never hides a real clash. ──────
  const engine = createPlannerEngine({
    scopedPerfs: () => scopedPerfs,
    scopedDates: () => scopedDates,
    rawPerfs: () => activePerfRows,
    rawDates: () => activeDateRows,
    allBlackouts: () => allBlackouts,
    visibleBlackouts: () => visibleBlackouts,
    // The census counts the month on screen (ADR-209: the paper runs on).
    window: () => ({ first: monthFirst, last: monthLast, days: monthDays }),
    decisionPerfs: () => decisionPerfs,
    companyClosures: () =>
      allBlackouts.filter(
        (b) =>
          b.person_id === null &&
          b.certainty !== 'tentative' &&
          (scopeWorkspaceIds === null || scopeWorkspaceIds.has(b.workspace_id)),
      ),
    viewerTz,
    todayIso,
  });
  let conflicts = $derived(engine.conflicts);
  let eventDayById = $derived(engine.eventDayById);
  let aways = $derived(engine.aways);

  // ── Names for labels/cards ────────────────────────────────────────────
  /** A gig's people as a line says them: its roster, else whoever said «voy» (ADR-154). */
  const goesOf = (p: PerformanceEvent) =>
    goesNames({ roster: p.person_ids, commitments: p.commitments }, personNames, myPersonId, {
      one: t('planner.cast_you_one', locale),
      many: t('planner.cast_you', locale),
    });
  const goingWords = {
    going: (n: number) => t('planner.cast_going', locale, { n }),
    missing: (names: string, n: number) => t(n === 1 ? 'planner.cast_missing_one' : 'planner.cast_missing_n', locale, { names }),
    maybe: (names: string) => t('planner.cast_maybe', locale, { names }),
    open: (names: string) => t('planner.cast_open', locale, { names }),
  };
  /** «van 5 · falta Marco» (P7): the cast counted, who of it is out named
      (a «no voy», or an absence of theirs over the day). [] is «sin reparto». */
  function goingOf(p: PerformanceEvent): string[] {
    const day = perfDayKey(p);
    const ws = perfWorkspaceId(p);
    const absent = new Map<string, { tentative: boolean }>();
    for (const b of allBlackouts) {
      if (!b.person_id || b.workspace_id !== ws || day < b.starts_on || day > b.ends_on) continue;
      if (!absent.has(b.person_id) || absent.get(b.person_id)!.tentative) absent.set(b.person_id, { tentative: b.certainty === 'tentative' });
    }
    const line = goingLine(attendance({ roster: p.person_ids, commitments: p.commitments }, absent), personNames, goingWords);
    return line ? [line] : [];
  }
  let personNames = $derived.by(() => {
    const m = new Map<string, string>();
    for (const item of $teamQuery.data?.items ?? []) m.set(item.person_id, item.full_name);
    for (const b of allBlackouts) if (b.person) m.set(b.person.id, b.person.full_name);
    return m;
  });
  let projectNameById = $derived.by(() => {
    const m = new Map<string, string>();
    for (const p of $projectsQuery.data?.items ?? []) m.set(p.id, p.name);
    for (const p of scopedPerfs) if (p.project) m.set(p.project.id, p.project.name);
    for (const d of scopedDates) if (d.project) m.set(d.project.id, d.project.name);
    return m;
  });

  function statusWord(status: string): string {
    return statusWordIn(status, locale);
  }

  const KIND_KEYS = new Set(['show', 'rehearsal', 'residency', 'travel_day', 'press', 'other', 'day_off']);
  function kindLabel(kind: string, voice?: Voice): string {
    return KIND_KEYS.has(kind) ? t(`planner.kind_${kind}`, locale, undefined, voice) : kind.replace(/_/g, ' ');
  }

  /* WHO IS OUT AND HAD A SHOW (tarea 165, Marco «Sí, en rojo», 16-11): a
     firm absence of a PERSON over a confirmed gig they were booked on. The
     engine already found the collision; the absence's bar goes red (the
     show's own hour says it on its ficha, ADR-332 § 6). */
  let absenceHits = $derived.by(() => {
    const confirmedPerf = new Set(
      scopedPerfs.filter((p) => performanceStatusFamily(p.status) === 'confirmed').map((p) => p.id),
    );
    const blocks = new Set<string>();
    for (const c of conflicts) {
      if (c.severity !== 'blackout' || c.person_ids.length === 0 || !c.availability_block_id) continue;
      if (c.event_ids.some((id) => confirmedPerf.has(id))) blocks.add(c.availability_block_id);
    }
    return { blocks };
  });

  // ── View models for the two projections ──────────────────────────────
  let blackoutVMs = $derived.by((): BlackoutBandVM[] =>
    visibleBlackouts.map((b) => {
      const company = b.person_id === null;
      const personName = b.person?.full_name ?? (b.person_id ? personNames.get(b.person_id) : null);
      return {
        id: b.id,
        from: b.starts_on,
        to: b.ends_on,
        company,
        tentative: b.certainty === 'tentative',
        // The one place a company absence is named: month band, its tooltip
        // and the agenda's away line all read from here.
        label: company
          ? spaceName(workspaceNameById.get(b.workspace_id) ?? '—')
          : // A provisional absence asks, in every sentence that names it.
            t(b.certainty === 'tentative' ? 'planner.band_person_t' : 'planner.band_person', locale, {
              person: personName ?? '—',
            }),
        subject: company
          ? spaceName(workspaceNameById.get(b.workspace_id) ?? '—')
          : (personName ?? '—'),
        note: b.note,
        hit: absenceHits.blocks.has(b.id),
        workspaceId: b.workspace_id,
      };
    }),
  );
  /**
   * Where a tour IS. The band is inferred from a pair of travel legs, so its
   * place is the destination of the leg that opened it: the latest outbound
   * travel day for that project on or before the band's first day.
   *
   * Null is a real answer and stays null — «on tour» with an invented place
   * would be the drawing asserting something nobody wrote down, which is the
   * one thing the whole certainty grammar exists to prevent.
   */
  function tourPlaceFor(band: { from: string; project_id: string }): string | null {
    let best: { day: string; place: string } | null = null;
    for (const d of scopedDates) {
      if (d.kind !== 'travel_day' || d.status === 'cancelled') continue;
      if (d.project?.id !== band.project_id) continue;
      if (d.travel_direction !== 'outbound') continue;
      const day = d.starts_at.slice(0, 10);
      if (day > band.from) continue;
      // ADR-089: the written destination first; an old row's `city` meant it.
      const place = d.destination_city ?? d.city ?? d.venue_name ?? null;
      if (!place) continue;
      if (!best || day > best.day) best = { day, place };
    }
    return best?.place ?? null;
  }

  // The band travels with its project and its place (ADR-095): at one column
  // wide the monogram is all that survives, and «on tour» with no place cannot
  // tell London from anywhere at all. The label stays for the surfaces that
  // only have room for a sentence.
  let awayVMs = $derived.by((): AwayBandVM[] =>
    aways.map((b) => {
      const proj = projectById.get(b.project_id) ?? null;
      return {
        from: b.from,
        to: b.to,
        label: t('planner.away', locale, {
          project: projectNameById.get(b.project_id) ?? '—',
        }),
        project_id: b.project_id,
        accent: proj ? accentVarFor(proj) : null,
        initials: proj?.initials ?? null,
        projectName: proj?.name ?? null,
        place: tourPlaceFor(b),
        deduced: {
          word: t('planner.tour_inferred', locale),
          legs: t('planner.tour_legs', locale, {
            out: localeDayMonth(b.out, localeTag),
            back: localeDayMonth(b.back, localeTag),
          }),
        },
      };
    }),
  );

  let blackoutById = $derived(new Map(allBlackouts.map((b) => [b.id, b])));
  let eventSummaryById = $derived.by(() => {
    const m = new Map<string, { label: string; status: string; accent: string | null }>();
    for (const p of scopedPerfs) {
      const name = p.venue?.name ?? p.venue_name ?? p.city ?? t('create.type_performance', locale, undefined, tradeFor(perfWorkspaceId(p)));
      m.set(p.id, {
        label: p.project ? `${p.project.name} · ${name}` : name,
        status: statusWord(p.status),
        accent: p.project ? accentVarFor(p.project) : null,
      });
    }
    for (const d of scopedDates) {
      const name = d.title ?? kindLabel(d.kind);
      m.set(d.id, {
        label: d.project ? `${d.project.name} · ${name}` : name,
        status: statusWord(d.status),
        accent: d.project ? accentVarFor(d.project) : null,
      });
    }
    return m;
  });

  function clashVM(c: Conflict): ClashVM | null {
    // Status-aware severities (ADR-080 §3) have no cell mark here yet:
    // this page feeds the engine without statuses, so they cannot occur —
    // the decisions build renders them (double via the queue, concurrence
    // deliberately silent, never a mark).
    if (c.severity === 'double' || c.severity === 'concurrence') return null;
    // A roster nobody entered is a missing fact, drawn as «sin reparto» on
    // the gig, never a clash mark (ADR-147, ADR-154).
    if (c.severity === 'possible') return null;
    const rows = c.event_ids
      .map((id) => eventSummaryById.get(id))
      .filter((r): r is NonNullable<typeof r> => Boolean(r));
    if (c.severity === 'people') {
      const people = c.person_ids.map((id) => personNames.get(id) ?? '?').join(', ');
      return {
        severity: c.severity,
        title: t('planner.clash_people_title', locale),
        body: t('planner.clash_people_body', locale, { people }),
        rows,
        event_ids: c.event_ids,
        who: people,
      };
    }
    const tentative = c.severity === 'blackout-tentative';
    const block = c.availability_block_id ? blackoutById.get(c.availability_block_id) : undefined;
    const company = c.person_ids.length === 0;
    const person = company ? '' : (personNames.get(c.person_ids[0]) ?? '—');
    // Lowercase the VALUE, never the sentence it lands mid-way through.
    const workspace = spaceName(block ? (workspaceNameById.get(block.workspace_id) ?? '—') : '—');
    return {
      severity: c.severity,
      title: t(tentative ? 'planner.clash_blackout_t_title' : 'planner.clash_blackout_title', locale),
      body: company
        ? t(
            tentative
              ? 'planner.clash_blackout_t_company_body'
              : 'planner.clash_blackout_company_body',
            locale,
            { workspace },
          )
        : t(tentative ? 'planner.clash_blackout_t_body' : 'planner.clash_blackout_body', locale, {
            person,
          }),
      rows,
      event_ids: c.event_ids,
      who: company ? workspace : person,
      company,
    };
  }

  let clashesByDay = $derived.by(() => {
    const byDay = new Map<string, ClashVM[]>();
    for (const c of conflicts) {
      const day = eventDayById.get(c.event_ids[0]);
      if (!day) continue;
      const vm = clashVM(c);
      if (!vm) continue;
      (byDay.get(day) ?? byDay.set(day, []).get(day)!).push(vm);
    }
    return byDay;
  });

  type ProjectRef = {
    initials?: string | null;
    slug: string | null;
    name: string;
    accent?: string | null;
    workspace_id: string;
  };
  let projectById = $derived.by(() => {
    const m = new Map<string, ProjectRef>();
    for (const p of $projectsQuery.data?.items ?? []) m.set(p.id, p);
    for (const p of scopedPerfs) if (p.project) m.set(p.project.id, p.project);
    for (const d of scopedDates) if (d.project) m.set(d.project.id, d.project);
    return m;
  });
  function workspaceAccent(id: string): string {
    return accentVarFor({ slug: workspaceSlugById.get(id) ?? null });
  }

  // Person ↔ project attribution (roster-derived) — where a person block
  // lands under Agrupa per Projecte, and the loom's prep attribution.
  let projectRosters = $derived.by(() => {
    const m = new Map<string, Set<string>>();
    for (const p of scopedPerfs) {
      if (!p.project || !p.person_ids) continue;
      const set = m.get(p.project.id) ?? m.set(p.project.id, new Set()).get(p.project.id)!;
      for (const id of p.person_ids) set.add(id);
    }
    return m;
  });

  /* ── THE BOARD IS ONE DRAWING ON TWO AXES (ADR-094, ADR-095 §2) ────────
     `by person` is the SAME board — same columns, same cells, same slips —
     with one row per person. The page's job here is ASSEMBLY only: it owns
     the feeds, so it feeds the engine ($lib/board-lanes) and hands the
     result down. Every count, placement, fold and clash weight has ONE
     writer over there; every word is t()-backed here. The old carrilsLanes/
     carrilsConnectors builders — the interim shim that still drew the month
     ribbon — died with this block. This step keeps the board on the month
     window (`monthFirst..monthLast`); the board spans the BOOK's window (agendaFromIso..agendaToIso),
     and nothing below assumes an end date. */

  /** The scope, expanded to project ids — null = Everything. One writer
      for «what is on the sheet», shared by both axes. */
  let boardScopeProjectIds = $derived.by((): string[] | null => {
    if (scope.isEmpty) return null;
    const ids = new Set(scope.projectIds);
    for (const [id, p] of projectById) {
      if (scope.workspaceIds.includes(p.workspace_id)) ids.add(id);
    }
    return [...ids];
  });
  /** Canonical project order — the app's, never token-add order (law 7). */
  let boardProjects = $derived.by(() =>
    [...projectById.entries()].map(([id, p]) => ({
      id,
      workspace_id: p.workspace_id,
      name: p.name,
      accent: accentVarFor(p),
      initials: p.initials ?? null,
    })),
  );
  /** A person on file in MORE THAN ONE workspace is a shared identity —
      the portable person, present in two dossiers. The dossier didn't
      define the word; this derivation is the honest reading of the feed. */
  let sharedPersonIds = $derived.by(() => {
    const spaces = new Map<string, Set<string>>();
    for (const member of $teamQuery.data?.items ?? []) {
      (spaces.get(member.person_id) ?? spaces.set(member.person_id, new Set()).get(member.person_id)!).add(
        member.workspace_id,
      );
    }
    return new Set([...spaces].filter(([, ws]) => ws.size > 1).map(([id]) => id));
  });
  /** Every calendar row as the board consumes it — THE SLIP travels inside
      (ADR-095: the board renders the app's one card, never a lookalike).
      The SCOPED rows, not the drawn ones: the lane tallies count the window,
      so calm does not thin them (ADR-139 § 5); `boardDrawnCells` drops from
      the paper what calm does not draw. */
  /** A performance read through a bolo, without its project (a guest): its
      own lane, named by the venue (ADR-100 § 1). Null when the project is read. */
  function boardGuestOf(p: PerformanceEvent): BoardEventIn['guest'] {
    if (p.project) return null;
    const ws = perfWorkspaceId(p);
    if (!ws) return null;
    const name = p.venue?.name ?? p.venue_name ?? null;
    return { workspace_id: ws, venue_key: p.venue?.id ?? name ?? '', venue_name: name };
  }

  let boardEvents = $derived.by((): BoardEventIn[] => {
    if (view !== 'board') return [];
    const out: BoardEventIn[] = [];
    for (const p of scopedPerfs) {
      const day = perfDayKey(p);
      if (day < agendaFromIso || day > agendaToIso) continue;
      out.push({
        id: p.id,
        day,
        project_id: p.project?.id ?? null,
        kind: 'perf',
        cert: performanceStatusFamily(p.status),
        roster: p.person_ids ?? null,
        commitments: p.commitments ?? null,
        // This feed carries no venue id, so the tally's gig identity falls
        // back to the slip's name — the engine's own documented fallback.
        venue_id: null,
        guest: boardGuestOf(p),
        at: p.start_at ?? null,
        slip: performanceSlip(p, slipCtxPage),
      });
    }
    for (const d of scopedDates) {
      const day = dateDayKey(d, viewerTz);
      if (day < agendaFromIso || day > agendaToIso) continue;
      out.push({
        id: d.id,
        day,
        project_id: d.project?.id ?? null,
        kind: d.kind === 'travel_day' ? 'travel' : 'date',
        cert: dateStatusFamily(d.status),
        roster: null,
        commitments: d.commitments ?? null,
        venue_id: null,
        at: d.all_day ? null : d.starts_at,
        slip: dateSlip(d, slipCtxPage),
      });
    }
    return out;
  });

  /** Groups + cells in ONE call — lane-birth and placement share a writer
      (a nocast lane is born the moment an event resolves to nobody). */
  let boardBase = $derived.by(() => {
    const groups =
      view !== 'board'
        ? []
        : laneAxis === 'person'
          ? personGroups({
              projects: boardProjects,
              visibleProjectIds: new Set(boardScopeProjectIds ?? boardProjects.map((p) => p.id)),
              team: $teamQuery.data?.items ?? [],
              personNames,
              sharedPersonIds,
            })
          : scopeGroups({
              scopeProjectIds: boardScopeProjectIds,
              workspaces: ($workspacesQuery.data?.items ?? []).map((w) => ({
                id: w.id,
                name: w.name,
              })),
              projects: boardProjects,
            });
    return laneEvents({
      axis: laneAxis,
      groups,
      events: boardEvents,
      spaces: ($workspacesQuery.data?.items ?? []).map((w) => ({ id: w.id, name: w.name })),
    });
  });
  /** What the board puts on paper: every placed row outside calm, the
      confirmed ones in it (the same predicate as every other drawing). */
  let boardDrawnCells = $derived.by(() => {
    if (shows('planner', 'options', calm.on)) return boardBase.cells;
    const out = new Map<string, Map<string, PlacedEvent[]>>();
    for (const [lane, days] of boardBase.cells) {
      const kept = new Map<string, PlacedEvent[]>();
      for (const [day, placed] of days) {
        const firm = placed.filter((pl) => pl.event.cert === 'confirmed');
        if (firm.length > 0) kept.set(day, firm);
      }
      out.set(lane, kept);
    }
    return out;
  });

  /* AN ABSENCE BELONGS TO A PERSON, and each axis says so in its own rows:
     on the person axis a personal blackout rides that person's lane in
     every group that has them and a company one rides every person lane of
     its workspace; on the scope axis a person block rides the project lanes
     whose rosters name the person, a company block rides every lane of its
     workspace, and a derived tour rides its own project's lane. Lane KEYS
     are read off the built groups — the key grammar has one writer (the
     engine) and this page never re-spells it. */
  let boardAwayRuns = $derived.by((): AwayRun[] => {
    if (view !== 'board') return [];
    const runs: AwayRun[] = [];
    const inWindow = (from: string, to: string) => to >= agendaFromIso && from <= agendaToIso;
    const subject = (b: AvailabilityItem): string =>
      b.person_id === null
        ? spaceName(workspaceNameById.get(b.workspace_id) ?? '—')
        : (b.person?.full_name ?? personNames.get(b.person_id) ?? '—');
    for (const b of visibleBlackouts) {
      if (!inWindow(b.starts_on, b.ends_on)) continue;
      for (const g of boardBase.groups) {
        for (const lane of g.lanes) {
          let belongs = false;
          if (laneAxis === 'person') {
            belongs = b.person_id
              ? lane.id === b.person_id
              : lane.kind === 'person' && projectById.get(g.id)?.workspace_id === b.workspace_id;
          } else if (lane.kind === 'project' && lane.id) {
            belongs = b.person_id
              ? (projectRosters.get(lane.id)?.has(b.person_id) ?? false)
              : projectById.get(lane.id)?.workspace_id === b.workspace_id;
          }
          if (belongs) {
            runs.push(
              normalizeAway(
                {
                  starts_on: b.starts_on,
                  ends_on: b.ends_on,
                  certainty: b.certainty,
                  who: subject(b),
                },
                lane.key,
              ),
            );
          }
        }
      }
    }
    if (laneAxis === 'scope') {
      // The derived tour (two travel legs) is the project's own absence.
      for (const [i, band] of aways.entries()) {
        if (!inWindow(band.from, band.to)) continue;
        for (const g of boardBase.groups) {
          const lane = g.lanes.find((l) => l.kind === 'project' && l.id === band.project_id);
          if (lane) {
            runs.push(
              normalizeAway(
                {
                  from: band.from,
                  to: band.to,
                  who: projectNameById.get(band.project_id) ?? '—',
                  // Same words as the month's band: `awayVMs` is `aways`
                  // mapped one to one, so the index is the band.
                  deduced: awayVMs[i]?.deduced,
                },
                lane.key,
              ),
            );
          }
        }
      }
    }
    return runs;
  });

  /** The folded timeline. Today is seeded ACTIVE by this page — whether
      today may fold is the caller's claim, and this caller says never. */
  let boardColumns = $derived.by((): BoardColumn[] => {
    if (view !== 'board') return [];
    const active = activeDaySet({
      axis: laneAxis,
      cells: boardDrawnCells,
      prepDays: [],
      awayRuns: boardAwayRuns,
    });
    if (todayIso >= agendaFromIso && todayIso <= agendaToIso) active.add(todayIso);
    return buildColumns({ baseIso: agendaFromIso, endIso: agendaToIso, active, todayIso });
  });
  /** The engine's month register is unlocalised ('aug' is the fact); the
      page re-words the whole-month fold label. The italic month-start name
      goes through the `monthWord` prop instead — same writer, one word. */
  function boardMonthWord(iso: string): string {
    return formatMonth(iso, localeTag, 'short').toLowerCase();
  }
  let boardWordedColumns = $derived(
    boardColumns.map((c) => ({
      ...c,
      gapLabel:
        c.kind === 'gap' && c.gapLabel && /^[a-z]+$/.test(c.gapLabel)
          ? boardMonthWord(c.from)
          : c.gapLabel,
    })),
  );

  /** The month's clashes with their ISO day. The full by-day book, not the
      drawn cells' — the head '!' never asks the filter (law 22). */
  let boardClashes = $derived.by((): BoardClash[] => {
    if (view !== 'board') return [];
    const out: BoardClash[] = [];
    for (const [day, list] of clashesByDay) {
      if (day < agendaFromIso || day > agendaToIso) continue;
      for (const vm of list) out.push({ ...vm, day });
    }
    return out;
  });

  /** Minutes since midnight, viewer clock — the board's now line. Null
      when today is off the sheet (the mark is only drawn where it is true). */
  /** Fold state — hoisted so the meta's lane count and the rendered rows
      share one writer. Furniture: session-only, never the URL. */
  const boardShut = new SvelteSet<string>();

  let boardNowMinutes = $derived.by((): number | null => {
    void minuteTick;
    if (view !== 'board') return null;
    if (todayIso < agendaFromIso || todayIso > agendaToIso) return null;
    const d = new Date();
    return d.getHours() * 60 + d.getMinutes();
  });

  /* ── the board's words (the component is t()-free) ─────────────────── */
  function boardTallyCounts(confirmed: number, options: number, notCast: number): string {
    // A figure never parts from its word (diseño B11: «2 / OPTIONS»).
    const parts: string[] = [];
    if (confirmed > 0)
      parts.push(
        `${confirmed}\u00a0${t(confirmed === 1 ? 'planner.week_confirmed_one' : 'planner.week_confirmed', locale)}`,
      );
    if (options > 0) {
      parts.push(
        `${options}\u00a0${t(options === 1 ? 'planner.week_option_one' : 'planner.week_options', locale)}`,
      );
    }
    if (notCast > 0) parts.push(`${notCast}\u00a0${t('planner.no_cast', locale)}`);
    return parts.join(' · ');
  }
  /** The three silences are three different facts (law 9), worded here. */
  function boardLaneTallyText(ta: LaneTally): string {
    if (ta.silence === 'dash') return '—';
    if (ta.silence === 'no_data_yet') return t('planner.board_no_data', locale);
    // It counts what it draws: two rehearsals are «2 fechas», never «sin fechas».
    const others =
      ta.others > 0 ? `${ta.others}\u00a0${t(ta.others === 1 ? 'planner.board_date_one' : 'planner.board_dates', locale)}` : '';
    if (ta.silence === 'no_dates') return others || t('planner.board_no_dates', locale);
    return [boardTallyCounts(ta.confirmed, ta.options, ta.notCast), others].filter(Boolean).join(' · ');
  }
  function boardGroupTallyText(g: {
    units: number;
    confirmed: number;
    options: number;
    notCast: number;
  }): string {
    const unitKey =
      laneAxis === 'person'
        ? g.units === 1
          ? 'planner.board_person_one'
          : 'planner.board_people'
        : g.units === 1
          ? 'planner.board_project_one'
          : 'planner.board_projects';
    const counts = boardTallyCounts(g.confirmed, g.options, g.notCast);
    const head = `${g.units}\u00a0${t(unitKey, locale)}`;
    return counts ? `${head} · ${counts}` : head;
  }
  /** The slip's state line — the month's own wording, said by this caller
      too: a board is a different placing, never a different law. */
  function boardSlipState(sl: SlipVM): string | null {
    if (sl.cert === 'released') return t('planner.released', locale);
    if (sl.cert === 'hold' && sl.hold) {
      const key = statusFootKey(sl.hold.rank ? `hold_${sl.hold.rank}` : 'hold');
      const rank = key ? t(key, locale) : statusWord('hold');
      if (!sl.hold.expires) return rank;
      return `${rank} · ${holdDeadlineLabel(sl.hold.expires, todayIso, locale, localeTag, true)}`;
    }
    return null;
  }

  /* ── the board's gestures ──────────────────────────────────────────── */
  /** The '+' door already knows its day AND its lane's project — nothing
      is chosen twice (law 28). The person axis passes null: the dialog
      asks (ADR-094 §3b). `openCreate` clears the preset first, so the
      toolbar's own «+ date» never inherits a stale lane. */
  function openBoardCreate(iso: string, projectId: string | null) {
    creation.openEvent({ date: iso, projectId });
  }
  /** The head's '!' lands on that day's decision card — the same door the
      old connectors used (jumpToDecisionCard), the band as fallback. */
  function openClashDay(iso: string) {
    const d = decisionVMs.find((x) => x.day === iso);
    if (d) void jumpToDecisionCard(d.id);
    else jumpToDecisions();
  }
  /** A date slip has no page of its own — its vistazo opens here,
      exactly as it does from the month and the agenda. */
  function openBoardDate(dateId: string, from?: Element) {
    const d = shownDates.find((x) => x.id === dateId);
    if (d) openDate(d, from);
  }
  /** Connector gesture — open the band scrolled to that card (§7). */
  async function jumpToDecisionCard(pairId: string) {
    setDecisionsOpen(true);
    await tick();
    const el =
      document.getElementById(`cal-decisions-card-${pairId}`) ??
      document.getElementById('cal-decisions');
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  // ── The Loom (Agrupa per Persona — ADR-080 §8) ────────────────────────
  /** Same normaliser the month uses — one shape for both primitives. */
  let slipCtxPage = $derived({
    workspaceSlug: defaultWorkspaceSlug,
    workspaceSlugById,
    workspaceTzById,
    workspaceModeById,
    viewerTz,
    kindLabel,
    statusLabel: statusWord,
    viewerTimeLabel: (time: string) => t('planner.viewer_time', locale, { time }),
    fallbackName: (voice: Voice) => t('create.type_performance', locale, undefined, voice),
    dualTime,
  });
  /** The pair's rule for one event of the day — soft while both are
      options, hard the moment one of the two is ink. */
  function dayClashOf(
    id: string,
    confirmed: boolean,
  ): { clash: 'soft' | 'hard'; people: boolean } | null {
    const mine = (clashesByDay?.get(selectedDay) ?? []).filter((c) => c.event_ids?.includes(id));
    if (mine.length === 0) return null;
    return {
      clash: confirmed ? 'hard' : 'soft',
      people: mine.some((c) => c.severity === 'people' || c.severity === 'blackout'),
    };
  }
  /* One walk, two ledgers: the threads the strip can PLACE, and the
     asked-for dates it cannot — a hold without an hour has no position,
     but it counts and the day's card must say it (design law: «no hour»,
     at the end, implying nothing about what sits above). */
  /* THE STAGES OF THE DAY'S TRIPS (ADR-089 P2), for the strip: each stage is
     its own bar. The same cache entry the list under the strip reads, so a
     stage written there moves its bar here. Only fetched on the Day view. */
  let dayTripIds = $derived(
    view === 'day' || dayOpenHere
      ? shownDates
          .filter((d) => d.kind === 'travel_day' && dateDayKey(d, viewerTz) === selectedDay)
          .map((d) => d.id)
      : [],
  );
  const dayTripStages = createQueries({ queries: ownedStore(() => dayTripIds.map(stagesQuery)) });
  let stagesByTrip = $derived(
    new Map(
      dayTripIds.map((id, i) => [id, ($dayTripStages[i]?.data as StagesFeed | undefined)?.stages ?? []]),
    ),
  );
  let dayWalk = $derived.by(() => {
    const threads = [];
    const unplaced = [];
    for (const p of shownPerfs) {
      if (perfDayKey(p) !== selectedDay) continue;
      const sl = performanceSlip(p, slipCtxPage);
      const t = performanceThread(p, viewerTz, sl.name, sl.city, sl.cert);
      const ws = workspaceSlugById.get(perfWorkspaceId(p) ?? '');
      const cl = dayClashOf(p.id, performanceStatusFamily(p.status) === 'confirmed');
      const shared = {
        project: p.project,
        // THE CARD TRAVELS WHOLE: the label renders this very slip, so the
        // day and the agenda cannot drift again (ADR-095).
        slip: sl,
        // Data or the honest word — the project-team inference is not drawn
        // here (design law: four people affirmed at a radio at 10h).
        // One reading of who goes (Neon B7): the line, not every name.
        cast: goingOf(p),
        clash: cl?.clash ?? null,
        clashPeople: cl?.people ?? false,
      };
      if (t) threads.push({ ...t, ...shared });
      else
        unplaced.push({
          id: p.id,
          kind: sl.kind,
          cert: sl.cert,
          name: sl.name,
          city: sl.city ?? null,
          ...shared,
        });
    }
    for (const d of shownDates) {
      if (dateDayKey(d, viewerTz) !== selectedDay) continue;
      const sl = dateSlip(d, slipCtxPage);
      const t = dateThread(d, viewerTz, sl.name, sl.city, sl.cert, stagesByTrip.get(d.id));
      const cl = dayClashOf(d.id, false);
      const shared = {
        project: d.project,
        slip: sl,
        cast: null,
        clash: cl?.clash ?? null,
        clashPeople: cl?.people ?? false,
      };
      if (t) threads.push({ ...t, ...shared });
      else
        unplaced.push({
          id: d.id,
          kind: sl.kind,
          cert: sl.cert,
          name: sl.name,
          city: sl.city ?? null,
          ...shared,
        });
    }
    return { threads, unplaced };
  });
  let dayThreads = $derived(dayWalk.threads);
  let dayUnplaced = $derived(dayWalk.unplaced);
  /* THE RUNNING ORDER OF EACH THING THE DAY HOLDS (ADR-090 P3): the gigs,
     and the dates that have a day to order. In the order they start, so the
     orders read down the page the way the strip reads across it. Each one
     types its hours in ITS clock: the venue's, else its space's.
     A TRIP takes the same place with its STAGES instead (ADR-089 P2): its
     day is how it gets there, not a running order. */
  /** The venue of the day's show of a project, if it has a linked one. */
  function tonightsVenue(projectId: string | null): { venueId: string; name: string } | null {
    if (!projectId) return null;
    const p = shownPerfs.find(
      (x) => perfDayKey(x) === selectedDay && x.project?.id === projectId && x.venue?.id,
    );
    return p?.venue?.id ? { venueId: p.venue.id, name: p.venue.name } : null;
  }
  let dayOrders = $derived.by(() => {
    const out: Array<{
      target: RunningOrderTarget | 'trip';
      id: string;
      name: string;
      tz: string;
      from: string;
      origin?: string | null;
      country?: string | null;
      workspaceId?: string | null;
      suggestVenue?: { venueId: string; name: string } | null;
      /** The pase it opens (ADR-233), the hour it says and the line under it. */
      href: string | null;
      sub: string;
      eyebrow: string;
      timed: boolean;
      project: ProjectLite | null;
      guess: boolean;
      /** The performance itself, for the Day of many's filters (ADR-237). */
      perf?: PerformanceEvent;
      /** Who said «voy» (ADR-237's «Voy yo»): a performance's or a date's. */
      commitments?: PerformanceEvent['commitments'];
      /** Its slip: the kind, the state and the city the Day's box says (ADR-247). */
      slip: SlipVM;
    }> = [];
    const clockOf = (venueTz: string | null | undefined, wsId: string | undefined) =>
      venueTz || (wsId ? workspaceTzById.get(wsId) : undefined) || viewerTz;
    for (const p of shownPerfs) {
      if (perfDayKey(p) !== selectedDay) continue;
      out.push({
        target: 'performance',
        id: p.id,
        name: performanceSlip(p, slipCtxPage).name,
        tz: clockOf(p.venue?.timezone, perfWorkspaceId(p) ?? undefined),
        from: p.start_at ?? p.performed_at,
        href: performanceSlip(p, slipCtxPage).href ?? null,
        sub: performanceSlip(p, slipCtxPage).city ?? '',
        eyebrow: `${kindLabel(performanceSlip(p, slipCtxPage).kind)}${performanceSlip(p, slipCtxPage).cert === 'hold' || performanceSlip(p, slipCtxPage).cert === 'proposed' ? '?' : ''}`,
        timed: Boolean(p.start_at),
        project: p.project ?? null,
        guess: performanceSlip(p, slipCtxPage).cert === 'hold' || performanceSlip(p, slipCtxPage).cert === 'proposed',
        perf: p,
        commitments: p.commitments,
        slip: performanceSlip(p, slipCtxPage),
      });
    }
    for (const d of shownDates) {
      if (dateDayKey(d, viewerTz) !== selectedDay) continue;
      if (d.kind === 'travel_day') {
        const sl = dateSlip(d, slipCtxPage);
        out.push({
          target: 'trip',
          id: d.id,
          name: sl.lead ? `${t('planner.slip_to', locale)} ${sl.name}` : sl.name,
          tz: clockOf(d.venue?.timezone, d.project?.workspace_id),
          from: d.starts_at,
          // Only a WRITTEN origin seeds the first stage: a deduced one is a
          // guess about where you slept, and a stage stores what it is given.
          origin: d.origin_city ?? null,
          country: d.project ? (workspaceCountryById.get(d.project.workspace_id) ?? null) : null,
          workspaceId: d.project?.workspace_id ?? null,
          // THE SHOW OF THE DAY IS WHERE THE TRIP ENDS, most days: its venue
          // is OFFERED as the new stage's destination (Marco, 2026-10-10).
          suggestVenue: tonightsVenue(d.project?.id ?? null),
          href: peekHref({ kind: 'date', id: d.id }, page.url),
          sub: sl.subtitle ?? '',
          eyebrow: `${kindLabel(sl.kind)}${sl.cert === 'hold' || sl.cert === 'proposed' ? '?' : ''}`,
          timed: !d.all_day,
          project: d.project ?? null,
          guess: sl.cert === 'hold' || sl.cert === 'proposed',
          commitments: d.commitments,
          slip: sl,
        });
        continue;
      }
      if (!ORDERED_DATE_KINDS.includes(d.kind)) continue;
      out.push({
        target: 'date',
        id: spanSourceId(d.id),
        name: dateSlip(d, slipCtxPage).name,
        tz: clockOf(d.venue?.timezone, d.project?.workspace_id),
        from: d.starts_at,
        href: peekHref({ kind: 'date', id: spanSourceId(d.id) }, page.url),
        sub: d.city ?? '',
        eyebrow: `${kindLabel(dateSlip(d, slipCtxPage).kind)}${dateSlip(d, slipCtxPage).cert === 'hold' || dateSlip(d, slipCtxPage).cert === 'proposed' ? '?' : ''}`,
        timed: !d.all_day,
        project: d.project ?? null,
        guess: dateSlip(d, slipCtxPage).cert === 'hold' || dateSlip(d, slipCtxPage).cert === 'proposed',
        commitments: d.commitments,
        slip: dateSlip(d, slipCtxPage),
      });
    }
    // By hour; what has no hour goes last (ADR-247): «—» implies nothing about
    // what sits above it.
    return out.sort((a, b) => Number(!a.timed) - Number(!b.timed) || a.from.localeCompare(b.from));
  });
  /* THE DAY DRAGS ITS MONTH. The feeds are windowed by `ym`, so a Day view
     pointing at 3 August while `ym` still said July fetched a month that does
     not contain the day being drawn — the strip came up with one thread and
     silently dropped the rest. Seen on screen, 2026-07-31.
     The window follows the day, never the other way round: the day is what you
     asked for. */
  $effect(() => {
    if (view !== 'day') return;
    const y = Number(selectedDay.slice(0, 4));
    const m = Number(selectedDay.slice(5, 7));
    const cur = untrack(() => ym);
    if (y !== cur.year || m !== cur.month) ym = { year: y, month: m };
    const k = y * 12 + m;
    if (k < ymKey(untrack(() => mesFrom)) || k > ymKey(untrack(() => mesTo))) openMonthsAt({ year: y, month: m });
  });

  /** The Day's title IS its date — the whole day, spelled out. */
  let dayLabel = $derived(
    formatDayLong(selectedDay, localeTag),
  );
  let dayWin = $derived(stripWindow(dayThreads));
  /* WRITING THE RIGHT HOUR IS NEVER OPTIONAL (design law): the now mark
     follows the minute. The interval only ticks a counter; the derived
     below re-reads the clock. No ticking while the tab is hidden — the
     visibility handler catches the mark up the moment anyone looks. */
  let minuteTick = $state(0);
  $effect(() => {
    if (view !== 'day' && view !== 'board') return;
    const bump = () => {
      if (!document.hidden) minuteTick++;
    };
    const iv = setInterval(bump, 15_000);
    document.addEventListener('visibilitychange', bump);
    return () => {
      clearInterval(iv);
      document.removeEventListener('visibilitychange', bump);
    };
  });
  /* THE DAY IS ALWAYS THE SAME (ADR-247, amending ADR-237): one box per
     thing, one thing or fifteen. The filters only when the day holds more
     than one project: «Te necesitan» and «Voy yo» separate what is yours
     from another show's; with one show there is nothing to separate. */
  let dayFilter = $state<DayFilter>('all');
  /** The hour you have to be there: the first stop, when it comes before the curtain. */
  function dayCall(p: PerformanceEvent, tz: string): string | null {
    if (!p.start_at) return null;
    const timed = dayMoments(p).filter((m) => Boolean(m.at));
    if (timed.length === 0) return null;
    const first = timed.reduce((a, b) => (Date.parse(b.at) < Date.parse(a.at) ? b : a));
    if (Date.parse(first.at) >= Date.parse(p.start_at)) return null;
    const word =
      first.label || (first.key ? t(momentWordKey(first.key), locale, undefined, tradeFor(perfWorkspaceId(p))) : '');
    const hour = hourMark(dualTime(first.at, tz, viewerTz).primary);
    return word ? `${word} ${hour}` : hour;
  }
  /** What is said only when it is not closed: an option, its rank and deadline, a proposal. */
  function dayState(sl: SlipVM): string | null {
    return boardSlipState(sl) ?? (sl.cert === 'hold' || sl.cert === 'proposed' ? statusWord(sl.cert) : null);
  }
  let dayBoxRows = $derived.by(() => {
    const nowMs = Date.now();
    void minuteTick;
    const clashes = clashesByDay?.get(selectedDay) ?? [];
    return dayOrders.map((o) => {
      const clock = o.timed ? dualTime(o.from, o.tz, viewerTz).primary : null;
      const p = o.perf;
      const sl = o.slip;
      const kind = `${kindLabel(sl.kind)}${o.guess ? '?' : ''}`;
      const city = o.target === 'trip' ? null : (sl.city ?? (o.target === 'performance' ? null : o.sub || null));
      const venue = p ? (p.venue?.name ?? p.venue_name ?? null) : null;
      const place = o.target === 'performance' ? venue : o.name !== kindLabel(sl.kind) ? o.name : null;
      /* A TRIP IS A GROUP WITH A NAME AND FACES (P3): «Furgo · Bernat»,
         its route under it and its legs, one `TripLeg` each. */
      const trip =
        o.target === 'trip'
          ? (() => {
              const d = shownDates.find((x) => x.id === o.id);
              const legs = timedStages({ stages: stagesByTrip.get(o.id) ?? d?.stages ?? [] });
              const people = peopleOf({ commitments: o.commitments })
                .personIds.flatMap((id) => personNames.get(id) ?? [])
                .sort((a, b) => a.localeCompare(b, localeTag));
              const name = tripGroupName({ title: d?.title, stages: legs }, (m) => t(`planner.mode_${m}`, locale)) ?? (kindLabel('travel_day').charAt(0).toLocaleUpperCase() + kindLabel('travel_day').slice(1));
              return { head: tripGroupHead(name, people), people, legs, route: sl.name };
            })()
          : null;
      return {
        o,
        trip,
        hour: hourOfClock(clock),
        // No hour: a date with none takes the whole day (Marco 25-11: «tenemos
        // que poner all day, si no esa raya queda fatal»); a performance
        // without one still lacks it.
        // «7h30», as its legs say it (Neon M9).
        at: clock ? hourMark(clock).replace(/^0(\d)/, '$1') : o.target === 'performance' ? null : t('planner.all_day', locale),
        what: trip ? `${trip.head}${o.guess ? '?' : ''}` : o.target === 'performance' && city ? `${kind} · ${city}` : kind,
        sub:
          o.target === 'performance'
            ? (dayState(sl) ?? '')
            : trip
              ? [trip.route, dayState(sl)].filter(Boolean).join(' · ')
              : [place, o.target === 'trip' ? o.sub || null : city, dayState(sl)].filter((x, i, arr) => Boolean(x) && arr.indexOf(x) === i).join(' · '),
        // Never an empty dark band (ADR-248): with no venue or city written,
        // the name the slip goes by (the town, as the Agenda says it).
        band: o.target === 'performance' && p ? { place: venue ?? city ?? o.name ?? '', call: dayCall(p, o.tz) } : null,
        clashes: [...new Set(clashes.filter((c) => c.event_ids?.includes(o.id)).map((c) => c.body))],
        need: o.guess || (p ? agendaOpen(p).items.length > 0 || agendaOpen(p).noTime : false),
        mine: Boolean(
          myPersonId &&
            ((p?.person_ids ?? []).includes(myPersonId) ||
              (o.commitments ?? []).some((c) => c.person_id === myPersonId && c.state === 'going')),
        ),
        // Done: begun more than two hours ago (dimmed, not gone).
        done: o.timed && Date.parse(o.from) + 2 * 3_600_000 < nowMs,
      };
    });
  });
  let dayFilters = $derived(dayFiltersShown(dayOrders.map((o) => o.project?.id ?? null)));
  let dayBoxes = $derived(dayFilterRows(dayBoxRows, dayFilters ? dayFilter : 'all'));
  let dayNow = $derived.by(() => {
    void minuteTick;
    return selectedDay === todayIso ? hourOf(new Date().toISOString(), viewerTz) : null;
  });
  /**
   * «06h → 02h» — where the day's plan begins and ends, for the meta.
   *
   * THE DAY'S OWN EXTENT, NOT THE TRACK'S. It used to read `dayWin`, which is
   * the drawing's window: half an hour of margin each side and never narrower
   * than four hours. So one meeting at 12h–13h30 announced a plan from 11h to
   * 15h — a sentence stating, in numbers, hours in which nothing happens. A
   * track needs margins; a sentence does not. The margin is a drawing device,
   * and putting digits on it turns it into a false fact.
   */
  let daySpanLabel = $derived.by(() => {
    /* A DAY OFF SAYS «DAY OFF» WHERE THE HOURS GO. It has none, so the line
       used to go silent — and a line that disappears takes its own height with
       it, so `‹` and `›` moved up a notch on every day off and back down on
       the next day. Paging a week became a game of chasing the button
       (Marco, 2026-08-10).
       The word is not a spacer bought to stop the jump: a day off IS what you
       are looking at, which is exactly what this line is for. The jump stops
       because the line has something true to say, not the other way round. */
    /* Y UN DÍA VACÍO TAMBIÉN TIENE ALGO VERDADERO QUE DECIR (Marco,
       2026-08-29). El párrafo de arriba arregló el día libre y dejó fuera el
       día a secas: sin hilos y sin `day_off` la línea volvía a callarse, así
       que la banda medía UNA línea en el Día y DOS en la Agenda, y las flechas
       daban un brinco al cambiar de vista.
       La palabra es `free`, la misma que el pulse del rail usa para esto, y se
       dice SOLO con los feeds asentados: mientras cargan no se sabe si el día
       está libre o si aún no ha llegado, y nadie puede imprimir «libre» sobre
       un dato que falta. Cargando, la línea calla — y ahí el brinco es honesto,
       porque de verdad no hay respuesta todavía. */
    if (dayThreads.length === 0) {
      if (dayUnplaced.some((u) => u.kind === 'day_off')) return t('planner.kind_day_off', locale);
      /* «SIN HILOS» NO ES «SIN NADA», y confundirlos hizo que el 18 de
         septiembre dijera FREE con un bolo dentro (Marco, en pantalla, el
         mismo día que se escribió el párrafo de abajo). `dayThreads` son las
         entradas CON hora; las que no la traen viven en `dayUnplaced`. Un día
         con un bolo sin hora no está libre: lo que no tiene es horario, que es
         justo lo que esta línea mide. */
      if (dayUnplaced.length > 0) return t('planner.no_hour', locale);
      return loading ? null : t('pulse.free', locale);
    }
    const from = Math.min(...dayThreads.map((x) => x.a));
    const to = Math.max(...dayThreads.map((x) => x.b));
    const f = (h: number) => {
      const hh = String(Math.floor(((h % 24) + 24) % 24)).padStart(2, '0');
      const mm = Math.round((h % 1) * 60);
      return mm ? `${hh}h${String(mm).padStart(2, '0')}` : `${hh}h`;
    };
    // One instant is not a span. `12h → 12h` is an arrow that goes nowhere.
    return to > from ? `${f(from)} → ${f(to)}` : f(from);
  });
  /** The reason no bar can say — the pair's sentence, pre-localized in the
      clash VM. One line per pair, above the drawing. */
  /* AND THE WAY TO RESOLVE IT (uso #12): a clash about a person is fixed
     by changing who goes, which lives on the gig's page. The line links to
     that section of each gig it names. */
  let dayClashLines = $derived.by(() => {
    const seen = new Set<string>();
    const out: Array<{ key: string; body: string; fixes: Array<{ href: string; name: string }> }> = [];
    for (const c of clashesByDay?.get(selectedDay) ?? []) {
      if (seen.has(c.body)) continue; // one reason, said once
      seen.add(c.body);
      const fixes = c.event_ids.flatMap((id) => {
        const p = shownPerfs.find((x) => x.id === id);
        const ws = p ? workspaceSlugById.get(perfWorkspaceId(p) ?? '') : undefined;
        return p?.slug && ws
          ? [{ href: `/h/${ws}/performance/${p.slug}#who-goes`, name: performanceSlip(p, slipCtxPage).name }]
          : [];
      });
      out.push({ key: `c${out.length}`, body: c.body, fixes });
    }
    return out;
  });

  // ── The Day's foot: notes + next (the design's margin, risen into the
  // flow), and the absence as a line above the drawing. ─────────────────
  // Borrar una nota se deshace (tarea 134): se va al momento y el DELETE
  // espera al aviso con «Deshacer» ($lib/undo-remove).
  const noteRemovals = undoableRemovals({
    locale,
    onsettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['planner-agenda-notes'] });
      void queryClient.invalidateQueries({ queryKey: ['planner-day-notes'] });
    },
  });
  let dayNotes = $derived(($dayNotesQuery.data?.items ?? []).filter((n) => !noteRemovals.hidden.has(n.id)));
  let dayNotesAbsent = $derived(Boolean($dayNotesQuery.data?.absent));
  /** The absences covering this day, as sentences — same voice as the
      agenda's away lines: who, until when, how much is left. */
  let dayAwayLines = $derived.by(() => {
    const closedWord = t('planner.bar_closed', locale).replace(/^./, (c) => c.toLocaleUpperCase());
    const words = {
      until: t('planner.away_until', locale),
      back: t('planner.away_back', locale),
      left: t('planner.away_left', locale, { n: '{n}' }),
      leftOne: t('planner.away_left_one', locale),
    };
    const out: Array<{ key: string; who: string; rest: string; tentative: boolean; blackoutId?: string; subject?: string }> = [];
    [...blackoutVMs, ...awayVMs].forEach((it, i) => {
      if (!coversDay(selectedDay, it.from, it.to)) return;
      const raw = 'id' in it ? blackoutById.get(it.id) : undefined;
      const editableId = raw && raw.source !== 'calendar' ? raw.id : undefined;
      out.push({
        key: `${i}:${it.from}`,
        // `label`, NOT `subject`. The label is the one place an absence is
        // named and it carries the verb («Mia Serra — away»); reaching past
        // it for the bare subject printed «Mia Serra until 20 Aug», which
        // says nothing about what she is doing.
        // Its reason too (Neon M4), and a company closure says so.
        who:
          'company' in it
            ? `${it.company ? closedWord : it.label}${it.note?.trim() ? `, ${it.note.trim()}` : ''}`
            : it.label,
        // A tour says it was deduced, and from which two trips (§ 38), in the
        // same sentence as the rest: the Day is not a band and has no margin
        // voice to put it in.
        rest:
          awayRest(selectedDay, it.to, words, (iso) => localeDayMonth(iso, localeTag), todayIso) +
          ('deduced' in it ? ` · ${deducedPhrase(it.deduced)}` : ''),
        // The doubt travels with the sentence. It did not, and the Day was the
        // one view where a tentative absence read exactly like a settled one.
        tentative: 'tentative' in it ? it.tentative === true : false,
        blackoutId: editableId,
        subject: 'subject' in it ? it.subject : undefined,
      });
    });
    return out;
  });
  /** What comes after this day — the decisions window already holds every
      performance in [today, +90d], so next is a pick, not a fetch. */
  let dayNextVMs = $derived.by((): DayNextVM[] => {
    const items = ($decisionsPerfQuery.data?.items ?? [])
      .filter((p) => {
        if (perfDayKey(p) <= selectedDay) return false;
        // THE SAME ROWS AS THE PAPER (ADR-229): the decisions window is read
        // by the pins' containers only, so a line pin or the person filter
        // let «Siguiente» name gigs the month and Hoy leave out (19-11:
        // Zaragoza and Santander). The scope and the person, as `scopedPerfs`.
        if (!perfInScope(p) || !keepsRow(personScope, perfPersonVerdict(p), perfWorkspaceId(p))) return false;
        const fam = performanceStatusFamily(p.status);
        // Calm: «Después» is what is settled, like the paper above it.
        if (!shows('planner', 'options', calm.on)) return fam === 'confirmed';
        return fam === 'confirmed' || fam === 'hold' || fam === 'proposed';
      })
      .sort((a, b) => (a.performed_at < b.performed_at ? -1 : 1))
      .slice(0, 4);
    return items.map((p) => {
      const sl = performanceSlip(p, slipCtxPage);
      const fam = performanceStatusFamily(p.status);
      const held = fam !== 'confirmed';
      const ws = workspaceSlugById.get(perfWorkspaceId(p) ?? '');
      return {
        id: p.id,
        day: localeDayMonth(perfDayKey(p), localeTag),
        kind: held
          ? `${t('planner.kind_show', locale, undefined, tradeFor(perfWorkspaceId(p)))}?`
          : t('planner.kind_show', locale, undefined, tradeFor(perfWorkspaceId(p))),
        name: sl.name,
        city: sl.city ?? null,
        country: p.country ?? null,
        project: p.project,
        href: p.slug && ws ? `/h/${ws}/performance/${p.slug}` : null,
        held,
      };
    });
  });
  /* ── THE MARGIN'S NEXT STEPS (ADR-138 § 6) ─────────────────────────────
     Each lens owns one kind of thing: the Planner owns what is done (bolos
     and their performances), so a conversation never takes a slot in the
     grid. What it shows of the others is what helps decide here, with a way
     back: Day and Agenda carry in their margin the dated next steps of the
     conversations and the tasks, Month and Season only a number that opens
     the Day. The source is «Te espera» itself (`rankWaiting`, ADR-121 § 2):
     the Desk's reads and builder, bounded to the days the view shows. Its
     tasks and calls only; money is Cuentas', a «voy» is already on its card,
     and Hour's own proposals wait in the Desk. ── */
  const stepConvQuery = createQuery(waitingConversationsQueryOptions());
  const stepTaskQuery = createQuery(waitingTasksQueryOptions());
  const convAccessQuery = createQuery(conversationAccessQueryOptions());
  // As in the Desk: only an explicit «no», or a space without the lens (ADR-132), hides them.
  let readConversations = $derived($convAccessQuery.data?.read !== false && lensOn('conversations'));
  const stepOverviewQuery = createQuery(
    ownedStore(() =>
      conversationOverviewQueryOptions(
        filterIds,
        scope.lines.map((l) => l.id),
        !scopeUnresolved && readConversations,
      ),
    ),
  );
  /** The Desk's narrowing: a whole space, or the project. */
  function stepInScope(projectId: string | null | undefined, workspaceId: string | null | undefined): boolean {
    if (scope.isEmpty) return true;
    if (workspaceId && scope.workspaceIds.includes(workspaceId)) return true;
    return !!projectId && scopedProjectIds.has(projectId);
  }
  let stepTasks = $derived(
    ($stepTaskQuery.data?.items ?? []).filter((tk) => stepInScope(taskProjectId(tk), tk.workspace_id)),
  );
  let stepTaskById = $derived(new Map(stepTasks.map((tk) => [tk.id, tk])));
  let stepFeed = $derived(
    buildDeskFeed(
      {
        conversations: readConversations
          ? ($stepConvQuery.data?.items ?? []).filter((c) => stepInScope(c.project?.id, c.workspace_id))
          : [],
        tasks: stepTasks,
        replies: readConversations
          ? // ONE COUNT (S12): every reply we owe, uncut, as Hoy and Conversations count it.
            overviewReplies($stepOverviewQuery.data?.due.ours ?? $stepOverviewQuery.data?.due.rows ?? [], workspaceSlugById, projectNameById)
          : [],
      },
      now,
      locale,
    ),
  );
  /** The days the drawing shows: the margin is bounded to them. */
  let stepWindow = $derived(
    view === 'day'
      ? { from: selectedDay, to: selectedDay }
      : view === 'agenda'
        ? { from: agendaFromIso, to: agendaToIso }
        : { from: gridFrom, to: gridTo },
  );
  let stepRows = $derived(
    view === 'board'
      ? []
      : rankWaiting(stepFeed, now, { window: stepWindow, concerns: ['task', 'conversation'], proposals: false }).rows,
  );
  let stepsByDay = $derived(waitingByDay(stepRows, now));
  let stepCounts = $derived(new Map([...stepsByDay].map(([day, rows]) => [day, rows.length])));
  let rawProjectById = $derived(new Map(($projectsQuery.data?.items ?? []).map((p) => [p.id, p])));
  /** Where a step is resolved: its conversation; a task where it hangs, else the Desk. */
  function stepHref(item: DeskItem): string | null {
    if (item.href) return item.href;
    if (item.concern === 'conversation') {
      const ws = (item.workspaceId && workspaceSlugById.get(item.workspaceId)) || defaultWorkspaceSlug;
      return item.conversationId && ws ? `/h/${ws}/conversation/${item.conversationId}` : null;
    }
    const tk = item.taskId ? stepTaskById.get(item.taskId) : undefined;
    const ws = tk ? workspaceSlugById.get(tk.workspace_id) : undefined;
    if (tk?.conversation && ws && lensOn('conversations')) return `/h/${ws}/conversation/${tk.conversation.id}`;
    if (tk?.performance?.slug && ws) return `/h/${ws}/performance/${tk.performance.slug}`;
    return '/h/today';
  }
  function stepVM(item: DeskItem): StepVM {
    const project = item.projectId ? rawProjectById.get(item.projectId) : undefined;
    return {
      id: item.id,
      verb: item.concern === 'task' ? t('desk.concern_task', locale) : t(`desk.verb_${item.verbKey ?? 'look'}`, locale),
      subject: item.subject,
      late: item.overdue ? t('desk.due_overdue', locale) : null,
      href: stepHref(item),
      project: project
        ? { name: project.name, slug: project.slug, initials: project.initials ?? null, accent: project.accent ?? null }
        : null,
    };
  }
  let stepVMsByDay = $derived(new Map([...stepsByDay].map(([day, rows]) => [day, rows.map(stepVM)])));

  /** §23's anchor rule, the Day's half: exactly one calendar entry on the
      day pre-fills the anchor; anything else falls to the page's fallback. */
  async function createDayNote(body: string): Promise<boolean> {
    const perfs = shownPerfs.filter((p) => perfDayKey(p) === selectedDay);
    const dates = shownDates.filter((d) => dateDayKey(d, viewerTz) === selectedDay);
    const single = perfs.length + dates.length === 1;
    return createNote({
      body,
      on_day: selectedDay,
      ...(single && perfs.length === 1 ? { performance_id: perfs[0].id } : {}),
      ...(single && dates.length === 1 ? { date_id: dates[0].id } : {}),
    });
  }

  // ── Masthead stats — counts of the visible month ($lib/planner-engine). ──
  let stats = $derived(engine.stats);

  // ── Decisions queue (ADR-080 §1/§4) — derived, nothing stored. ───────
  let decisionsAbsent = $derived(Boolean($decisionsPerfQuery.data?.absent));
  let decisionPerfs = $derived(
    ($decisionsPerfQuery.data?.items ?? []).filter((p) => perfInScope(p)),
  );
  let decisionPerfById = $derived(engine.decisionPerfById);
  let decisionRosters = $derived(engine.decisionRosters);
  let decisionQueue = $derived(engine.decisionQueue);

  function decisionOptionVM(side: DecisionSide): DecisionOptionVM {
    const perf = decisionPerfById.get(side.id);
    return {
      id: side.id,
      project: side.project,
      accent: perf?.project ? accentVarFor(perf.project) : 'var(--accent-1)',
      initials: perf?.project?.initials ?? null,
      venue: side.venue ?? side.city ?? side.project,
      city: side.venue ? side.city : null,
      time: side.time,
      statusLabel: statusWord(side.status),
      hold: isHoldStatus(side.status),
      confirmed: performanceStatusFamily(side.status) === 'confirmed',
    };
  }
  let decisionVMs = $derived.by((): DecisionVM[] =>
    decisionQueue.decisions.map((d) => {
      return {
        id: d.id,
        day: d.day,
        level: d.level,
        kind: d.kind,
        urgent: d.urgent,
        decideBy: d.decideBy,
        people: (d.people ?? []).map((id) => personNames.get(id) ?? '—'),
        workspaceId: perfWorkspaceId(decisionPerfById.get(d.a.id) ?? {}),
        a: decisionOptionVM(d.a),
        b: decisionOptionVM(d.b),
      };
    }),
  );
  let concurrenceVMs = $derived.by((): ConcurrenceVM[] =>
    decisionQueue.concurrences.map((c) => {
      const side = (s: DecisionSide) => {
        const perf = decisionPerfById.get(s.id);
        return {
          venue: s.venue ?? s.city ?? s.project,
          project: s.project,
          accent: perf?.project ? accentVarFor(perf.project) : 'var(--accent-1)',
          initials: perf?.project?.initials ?? null,
        };
      };
      const ws = (s: DecisionSide) => perfWorkspaceId(decisionPerfById.get(s.id) ?? {});
      return { id: c.id, day: c.day, workspaceIds: [ws(c.a), ws(c.b)], a: side(c.a), b: side(c.b) };
    }),
  );
  let urgentCount = $derived(decisionVMs.filter((d) => d.urgent).length);

  /* ── THE MONTH'S HOLES AND CLASHES (ADR-209) — what «Próximas semanas»
     listed, said where it is now. Huecos: free runs of three nights or more
     (`gapWindows`, the one rule), hatched in the month from today on. A tour
     is the whole stretch between its two legs, gig days included (revisión
     del Planner, 2026-10-18), and the company's firm closures are not for
     sale either (`engine.unsellableDays`). ── */
  let monthTourDays = $derived(
    daysCoveredBy(
      engine.trips
        .filter((tr) => addDaysIso(tr.out, 1) <= addDaysIso(tr.back, -1))
        .map((tr) => ({ from: addDaysIso(tr.out, 1), to: addDaysIso(tr.back, -1) })),
    ),
  );
  /** The last day whose rows are really in: while a wider window loads, its
      new weeks have no rows yet, and a hole drawn there would be a lie. */
  let settledTo = $state('');
  $effect(() => {
    if (view !== 'month') return;
    if ($perfQuery.isSuccess && !$perfQuery.isPlaceholderData && $datesQuery.isSuccess && !$datesQuery.isPlaceholderData)
      settledTo = gridTo;
  });
  let monthGaps = $derived.by(() => {
    if (view !== 'month' || !settledTo) return [];
    const days: string[] = [];
    const last = settledTo < gridTo ? settledTo : gridTo;
    for (let d = todayIso > gridFrom ? todayIso : gridFrom; d <= last; d = addDaysIso(d, 1)) days.push(d);
    // Only holes with two ends: an open tail is the plan running out.
    return closedGapWindows(days, engine.occupiedDays, new Set([...monthTourDays, ...engine.unsellableDays]));
  });
  /** The Agenda names the same holes (ADR-211 § 1): from today, over what
      its window has loaded, by the same rule. */
  let agendaGaps = $derived.by(() => {
    if (view !== 'agenda') return [];
    return closedGapWindows(
      agendaDays.filter((d) => d >= todayIso),
      engine.occupiedDays,
      new Set([...monthTourDays, ...engine.unsellableDays]),
    );
  });
  /** «Falta», the one rule (ADR-211 § 3): the record's words beside the
      performance, the missing hour in the hour's own column. */
  /** Each project's preparation list (ADR-221), from the projects already read. */
  let preparationByProject = $derived(
    new Map(($projectsQuery.data?.items ?? []).map((p) => [p.id, readPreparation(p.preparation)] as const)),
  );
  /** What a performance has open, each with its hurry and the day it falls due. */
  function agendaOpen(p: PerformanceEvent) {
    const list = p.project?.id ? preparationByProject.get(p.project.id) : undefined;
    const day = p.performed_at.slice(0, 10);
    const open = missingSoon(p, todayIso, list);
    return {
      noTime: open.some((m) => m.kind === 'no_time'),
      items: [
        ...open
          .filter((m) => m.kind !== 'no_time')
          .map((m) => ({
            text: t(MISSING_WORD[m.kind as keyof typeof MISSING_WORD], locale),
            urgent: isUrgentMissing(m, { day, today: todayIso, list }),
            due: m.kind === 'hold_deadline' ? m.day : day,
          })),
        // The project's own things, by their name (ADR-221).
        ...manualOpenSoon(p, todayIso, list).map((m) => ({ text: m.name, urgent: isUrgentThing(m.id, day, todayIso, list), due: day })),
      ],
    };
  }
  /** One amber in the Agenda (ADR-236, `$lib/agenda-missing`). */
  let agendaFirstDue = $derived(
    view === 'agenda' ? firstDue(shownPerfs.filter((p) => p.status !== 'cancelled').map((p) => ({ id: p.id, items: agendaOpen(p).items }))) : null,
  );
  function dueWhen(due: string): string {
    const n = daysTo(due, todayIso);
    if (n < 0) return t('desk.when_overdue', locale);
    if (n === 0) return t('desk.when_today', locale);
    if (n === 1) return t('desk.when_tomorrow', locale);
    if (n === 2) return t('desk.when_after_tomorrow', locale);
    return t('desk.when_days', locale, { n });
  }
  function agendaMissing(p: PerformanceEvent): AgendaMissing {
    const open = agendaOpen(p);
    return {
      noTime: open.noTime,
      words: agendaWords(p.id, open.items, agendaFirstDue, {
        when: dueWhen,
        toClose: (n) => t('planner.to_close', locale, { n }),
        more: (n) => t('planner.to_close_more', locale, { n }),
      }),
    };
  }
  const MISSING_WORD = {
    hold_deadline: 'record.missing_hold',
    no_bolo: 'record.missing_no_bolo',
    roadsheet_unshared: 'record.missing_roadsheet',
    nobody_going: 'record.missing_nobody_going',
  } as const;
  /** «Choques»: the clashes that are not a choice between two holds (a pair
      the queue holds is said there, once), from today to the end of what the
      drawing has loaded: the Month's paper, the Agenda's and the Board's
      window (they share it). */
  let statusClashes = $derived.by(() => {
    if (view === 'day') return [];
    const to = view === 'month' ? gridTo : agendaToIso;
    return clashesInSeason(conflicts, eventDayById, decisionQueue.decisions, { from: todayIso, to }).flatMap(
      ({ day, conflict }, i) => {
        const vm = clashVM(conflict);
        if (!vm) return [];
        const what = vm.rows.map((r) => r.label).join(' · ');
        return [{ key: `${day}:${i}`, day, body: what ? `${vm.body} · ${what}` : vm.body }];
      },
    );
  });
  let clashesOpen = $state(false);

  // Agenda status foot: confirmed → "confirmat", holds → "1r/2n/3r hold"
  // (statusFootKey already maps both); anything else keeps the plain label.
  function agendaStatusLabel(status: string): string {
    const key = statusFootKey(status);
    return key ? t(key, locale) : statusWord(status);
  }

  // Prepend an earlier month with scroll-anchoring so the viewport stays
  // pixel-stable (inserting days above would otherwise shove content down).
  /* PREPENDING IS ANCHORED TO A ROW, NOT TO A HEIGHT.
     
     It measured `document.scrollHeight` before and after and scrolled by the
     difference — which is right in principle and wrong in practice: `tick()`
     resolves when Svelte has updated the DOM, not when the browser has laid
     it out, so «after» was frequently the same number as «before» and the
     correction was zero. The reader was then silently thrown up by a month,
     which left the top sentinel still in view, which asked for another month.
     That is the whole of the runaway: on 2026-08-02 the diary fetched 822
     days and two years of history before anyone had touched it.

     Pinning a REAL ROW is immune to the timing: remember which day is at the
     top of the viewport and how far down it sits, then put it back exactly
     there once the new rows have been laid out. Plus a latch (one prepend in
     flight) and a floor, because nobody plans two years backwards. */
  let prepending = false;
  const AGENDA_FLOOR = 24; // months back from today
  // The floor is a fact the UI needs too: at it, the head's «earlier» act
  // is not passed down at all, so the line and the gesture disappear
  // instead of lying.
  let agendaFloorIso = $derived(
    firstOfMonth(addMonths(Number(todayIso.slice(0, 4)), Number(todayIso.slice(5, 7)), -AGENDA_FLOOR)),
  );
  /** The anchored-growth shell both loaders share: pin the reader's row,
      mutate the window, put the row back exactly where it was. */
  async function anchoredGrow(mutate: () => void) {
    if (prepending) return;
    if (agendaFromIso <= agendaFloorIso) return;
    prepending = true;
    // The anchor may be a SHUT chapter's head (no day rows exist there) —
    // `agendaPlaceEl` pins whichever element the place actually draws.
    const anchor = visibleAgendaDay(true);
    const was = anchor ? (agendaPlaceEl(anchor)?.getBoundingClientRect().top ?? null) : null;
    mutate();
    await tick();
    await new Promise(requestAnimationFrame);
    if (anchor && was !== null) {
      const now = agendaPlaceEl(anchor)?.getBoundingClientRect().top;
      // INSTANT, AND THIS IS THE WHOLE BUG. `html` carries
      // `scroll-behavior: smooth`, so `scrollBy` ANIMATES — and an anchoring
      // correction is not a journey, it is compensation for content that
      // appeared above the reader. Animated, it had not finished before the
      // next prepend measured, so no correction ever landed: the reader stayed
      // pinned at the top, the sentinel stayed in view, and one flick of the
      // wheel walked the diary 24 months to its floor. Three wrong theories
      // (stale observer entries, short months, reach margins) died before the
      // trace showed `y: 0` on all 25 calls.
      if (now !== undefined) window.scrollBy({ top: now - was, behavior: 'instant' });
    }
    prepending = false;
  }
  /* ── THE BOOK ENDS WHERE THE PLAN ENDS, BOTH WAYS (Marco, 2026-08-03) ──
     A collapsed chapter is ~36px, so blind growth in either direction
     mills out mountains of quiet months (the forward sentinel never left
     its own 800px reach; the backward door gulped 24 months of nothing).
     Before growing past quiet, the page LOOKS once: a 1-row scoped fetch
     for the nearest planned thing in the unloaded stretch. Found → the
     window jumps straight to its month, and the nothing in between is
     never loaded. Not found → the book ends with a sentence. Deliberate
     travel (the ‹ › arrows) still walks anywhere.
     The verdicts are monotonic while the data stands still — «nothing
     beyond X» covers every later X — and reset on Now and on scope
     change; a far event created mid-session shows after either. */
  let agendaExhausted = $state(false); // forward: nothing planned ahead
  let pastExhausted = $state(false); // backward: nothing further back
  let probing = false;
  /** The probe in flight, so a pull that lands mid-probe can wait its turn. */
  let inFlight: Promise<void> | null = null;
  let agendaHorizonIso = $derived(
    addDaysIso(
      firstOfMonth(
        addMonths(Number(todayIso.slice(0, 4)), Number(todayIso.slice(5, 7)), AGENDA_FLOOR + 1),
      ),
      -1,
    ),
  );
  $effect(() => {
    void filterIds;
    agendaExhausted = false;
    pastExhausted = false;
  });
  /* PAST THE HORIZON, ONE MORE LOOK (uso #11). «Nothing more planned» was
     absolute while a gig sat four years out; now the end names its horizon
     and, if something lies beyond, says when and opens that day. */
  let farNext = $state<string | null>(null);
  $effect(() => {
    if (!agendaExhausted) {
      farNext = null;
      return;
    }
    const from = addDaysIso(agendaHorizonIso, 1);
    const to = `${Number(from.slice(0, 4)) + 20}${from.slice(4)}`;
    let alive = true;
    probePlan(from, to)
      .then((d) => {
        if (alive) farNext = d;
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  });
  /** Earliest planned day in [from, to] under the current scope, or null.
      Both feeds return ascending, so `limit=1` IS the earliest. */
  async function probePlan(from: string, to: string): Promise<string | null> {
    if (from > to) return null;
    const base = new URLSearchParams({ from, to, limit: '1' });
    if (filterIds.projectIds.length > 0) base.set('project_ids', filterIds.projectIds.join(','));
    if (filterIds.workspaceIds.length > 0)
      base.set('workspace_ids', filterIds.workspaceIds.join(','));
    const pparams = new URLSearchParams(base);
    pparams.set('status', 'any');
    const [perfs, dates] = await Promise.all([
      fetchJSON<{ items: Array<{ performed_at: string }> }>(`/api/performances?${pparams}`),
      fetchJSON<{ items: Array<{ starts_at: string }> }>(`/api/dates?${base}`),
    ]);
    const found = [perfs.items[0]?.performed_at, dates.items[0]?.starts_at]
      .filter((s): s is string => Boolean(s))
      .map((s) => s.slice(0, 10));
    return found.sort()[0] ?? null;
  }
  /** The tail went quiet (the diary's sentinel is off): look ahead once.
      The window only moves AFTER its rows are primed — an unprimed jump
      rendered the new months empty, dimmed the book, then popped the rows
      in under the reader, which read as an error (Marco, 2026-08-03). */
  function probePlanAhead(): Promise<void> | undefined {
    if (probing || agendaExhausted) return;
    probing = true;
    inFlight = lookAhead();
    return inFlight;
  }
  async function lookAhead() {
    try {
      const next = await probePlan(addDaysIso(agendaToIso, 1), agendaHorizonIso);
      if (!next) {
        agendaExhausted = true;
        return;
      }
      const y = Number(next.slice(0, 4));
      const m = Number(next.slice(5, 7));
      const newTo = addDaysIso(firstOfMonth(addMonths(y, m, 1)), -1);
      await primeAgendaWindow(queryClient, {
        newFrom: agendaFromIso,
        newTo,
        oldFrom: agendaFromIso,
        oldTo: agendaToIso,
        unresolved: scopeUnresolved,
        filterIds,
      });
      agendaEnd = { year: y, month: m };
    } catch (err) {
      // A DEAD NETWORK IS NOT A VERDICT: no growth, and above all no
      // «nothing more planned» — the sentinel simply asks again later.
      console.warn('[calendar] plan probe failed:', err);
    } finally {
      probing = false;
    }
  }
  /**
   * The past's door: open history down to where it BEGINS. It briefly
   * jumped blind to the 24-month floor — the mirror of the forward
   * treadmill, just in one gulp. Probing first means the quiet stretch
   * before the company's first-ever date is never loaded at all; nothing
   * back there → the head line becomes the fact instead of the door.
   */
  async function loadAllEarlier() {
    if (pastExhausted) return;
    // The two loads share one lock (the cache is primed between them), but a
    // pull is a person asking: if the look-ahead is still running, the pull
    // waits for it instead of vanishing. It used to `return` here, and the
    // door said «loading…» for an instant and then nothing (2026-10-10).
    while (probing && inFlight) await inFlight;
    if (probing || pastExhausted) return;
    probing = true;
    inFlight = lookBehind();
    await inFlight;
  }
  async function lookBehind() {
    try {
      const first = await probePlan(agendaFloorIso, addDaysIso(agendaFromIso, -1));
      if (!first) {
        pastExhausted = true;
        return;
      }
      const newFrom = `${first.slice(0, 7)}-01`;
      // Rows in hand BEFORE the window moves — see probePlanAhead.
      await primeAgendaWindow(queryClient, {
        newFrom,
        newTo: agendaToIso,
        oldFrom: agendaFromIso,
        oldTo: agendaToIso,
        unresolved: scopeUnresolved,
        filterIds,
      });
      await anchoredGrow(() => (agendaFromIso = newFrom));
      // The probe's answer covers this too: `first` was the EARLIEST thing
      // in the whole stretch down to the floor, so behind the month it
      // lives in there is nothing — say so with the same pull, not on a
      // second ask (Marco had to pull twice to hear it, 2026-08-03).
      pastExhausted = true;
    } catch (err) {
      // A dead network is not «nothing further back»: no verdict, no
      // uncaught rejection — the door stays and the pull can retry.
      console.warn('[calendar] earlier probe failed:', err);
    } finally {
      probing = false;
    }
  }

  // Pre-migration DB → the feed marks itself absent → the margin reads
  // empty and the writer is simply not passed down (no write UI over a
  // missing table — same convention as blackouts).
  let notesAbsent = $derived(Boolean($agendaNotesQuery.data?.absent));
  /** How many of my notes each day holds: the open ficha says «1 nota ›» (the coordinator, 03-12). */
  let noteCountByDay = $derived.by(() => {
    const m = new Map<string, number>();
    for (const n of $agendaNotesQuery.data?.items ?? []) if (!noteRemovals.hidden.has(n.id)) m.set(n.on_day, (m.get(n.on_day) ?? 0) + 1);
    return m;
  });
  /** Where an anchorless note falls (`$lib/note`): the margin writer only
      asks when the day itself offers a choice; this answers every other day. */
  let noteFallback = $derived(
    noteFallbackOf(scope, ($workspacesQuery.data?.items ?? []) as NavWorkspace[], locale),
  );
  async function createNote(draft: NoteDraft): Promise<boolean> {
    const anchored = Boolean(draft.performance_id || draft.date_id);
    try {
      await mutateJSON('POST', '/api/notes', {
        body: draft.body,
        on_day: draft.on_day,
        ...(draft.performance_id ? { performance_id: draft.performance_id } : {}),
        ...(draft.date_id ? { date_id: spanSourceId(draft.date_id) } : {}),
        ...(anchored ? {} : noteFallbackBody(noteFallback)),
      });
      void queryClient.invalidateQueries({ queryKey: ['planner-agenda-notes'] });
      void queryClient.invalidateQueries({ queryKey: ['planner-day-notes'] });
      return true;
    } catch (err) {
      addToast({
        tone: 'danger',
        message: err instanceof Error ? err.message : t('planner.note_save_error', locale),
      });
      return false;
    }
  }
  function deleteNote(id: string) {
    noteRemovals.remove(id, {
      message: t('planner.note_deleted', locale),
      url: `/api/notes/${encodeURIComponent(id)}`,
    });
  }

  // Band open/collapsed — UI state only (ADR-080 §5: "Deixa-ho obert"
  // never persists anything in the DB).
  const DECISIONS_STORAGE_KEY = 'hour:calendar:decisions';
  let decisionsOpen = $state.raw(
    (() => {
      try {
        return localStorage.getItem(DECISIONS_STORAGE_KEY) === 'open';
      } catch {
        return false;
      }
    })(),
  );
  function setDecisionsOpen(open: boolean) {
    decisionsOpen = open;
    try {
      localStorage.setItem(DECISIONS_STORAGE_KEY, open ? 'open' : 'closed');
    } catch {
      // Storage disabled — in-session state still works.
    }
  }
  /* «QUIÉN FALTA» (tarea 165): the people's absences are off the Month until
     asked for. Per device, like the decisions drawer: it is how this reader
     likes the sheet, not a fact about the company. */
  const WHO_OUT_STORAGE_KEY = 'hour:planner:who-out';
  let whoOut = $state.raw(
    (() => {
      try {
        return localStorage.getItem(WHO_OUT_STORAGE_KEY) === 'on';
      } catch {
        return false;
      }
    })(),
  );
  function toggleWhoOut() {
    whoOut = !whoOut;
    try {
      localStorage.setItem(WHO_OUT_STORAGE_KEY, whoOut ? 'on' : 'off');
    } catch {
      // Storage disabled — in-session state still works.
    }
  }
  /* LA RUTA (ADR-332 § 5): the Agenda folded is a state of the Agenda, not a
     view. Per device, like «Quién falta»: the per-person view (ADR-192) is a
     column the server checks, and a fold is how this reader likes the sheet. */
  const FOLD_STORAGE_KEY = 'hour:planner:agenda-folded';
  let agendaFolded = $state.raw(
    (() => {
      try {
        return localStorage.getItem(FOLD_STORAGE_KEY) === 'on';
      } catch {
        return false;
      }
    })(),
  );
  /* FOLDING DOES NOT MOVE THE OPEN AGENDA (revisión 220, M1): the route
     reaches back to its Monday; opened again, the Agenda starts where it
     started before the fold (today, unless months were asked for). */
  let unfoldedFrom: string | null = null;
  function toggleFolded() {
    agendaFolded = !agendaFolded;
    if (agendaFolded) unfoldedFrom = agendaFromIso;
    else {
      const from = unfoldedFrom ?? agendaOpenIso ?? todayIso;
      if (agendaFromIso < from) agendaFromIso = from;
    }
    try {
      localStorage.setItem(FOLD_STORAGE_KEY, agendaFolded ? 'on' : 'off');
    } catch {
      // Storage disabled — in-session state still works.
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }
  /* Folded, the month is whole: the route starts on the Monday of the week
     of the 1st, its past dimmed. The rows come in before the window moves,
     but only over a window already read: priming from one still on its way
     seeded the route with the few days added and called it fresh (an empty
     route, the E2E of the second round). Without it the window just moves
     and reads itself. */
  $effect(() => {
    if (view !== 'agenda' || !agendaFolded) return;
    const want = routeStart(todayIso);
    if (agendaFromIso <= want) return;
    const read = untrack(() =>
      queryClient.getQueryData(['planner-agenda-performances', { from: agendaFromIso, to: agendaToIso, unresolved: scopeUnresolved, ...filterIds }]),
    );
    if (!read || untrack(() => scopeUnresolved)) {
      agendaFromIso = want;
      return;
    }
    void primeAgendaWindow(queryClient, {
      newFrom: want,
      newTo: agendaToIso,
      oldFrom: agendaFromIso,
      oldTo: agendaToIso,
      unresolved: scopeUnresolved,
      filterIds,
    }).then(() => {
      if (agendaFromIso > want) agendaFromIso = want;
    });
  });
  function jumpToDecisions() {
    setDecisionsOpen(true);
    document.getElementById('cal-decisions')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // ── Decision actions (ADR-080 §5 — AI=UI parity, two explicit
  // gestures): Confirma → PATCH confirmed · Allibera → PATCH cancelled.
  // Optimistic over every calendar-performances cache (month + window),
  // rollback + toast on error, refetch on settle — the derived queue then
  // re-emits itself (a choose-card mutates into a release-card alone). ───
  const decideMutation = createMutation({
    mutationFn: ({ id, status }: { id: string; status: 'confirmed' | 'cancelled' }) =>
      mutateJSON('PATCH', `/api/performances/${encodeURIComponent(id)}`, { status }),
    onMutate: async ({ id, status }) => {
      await queryClient.cancelQueries({ queryKey: ['calendar-performances'] });
      const pages = queryClient
        .getQueriesData<{ items: PerformanceEvent[] }>({ queryKey: ['calendar-performances'] })
        .filter(([, d]) => d?.items.some((it) => it.id === id));
      for (const [key, data] of pages) {
        if (!data) continue;
        queryClient.setQueryData(key, {
          ...data,
          items: data.items.map((it) => (it.id === id ? { ...it, status } : it)),
        });
      }
      return { pages };
    },
    onError: (err, _vars, ctx) => {
      for (const [key, data] of ctx?.pages ?? []) {
        queryClient.setQueryData(key, data);
      }
      addToast({
        tone: 'danger',
        title: t('planner.dec_not_saved', locale),
        message: t('planner.dec_try_again', locale, {
          message: err instanceof Error ? err.message : t('perf.unexpected', locale),
        }),
      });
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['calendar-performances'] });
      void queryClient.invalidateQueries({ queryKey: ['performance'] });
    },
  });
  let decisionPendingId = $derived(
    $decideMutation.isPending ? ($decideMutation.variables?.id ?? null) : null,
  );

  // ── Stats strip (ADR-080 §6, where it is called the PULSE strip — that
  //    word now belongs to the shell rail's now/next block, ADR-096) —
  //    every figure maps to fetched rows;
  // segments whose feed is absent simply drop. ──────────────────────────
  // «Next» left the head (Marco, 2026-10-18): the rail says it, and two
  // «next» on one screen with two rules read as an error (diseño M8).
  /**
   * Rows the person filter kept WITHOUT naming the person: company dates of
   * a project the pinned person is on file for, with nobody named on them
   * (ADR-147: Hour does not guess who goes).
   *
   * It has to be said out loud. Including them is the right call (excluding
   * them would hide a person's own rehearsals), but the scope chip only says
   * WHO is pinned, not on what evidence. Drops to nothing when the axis is
   * inactive or everything matched a roster or a «voy», like every other
   * segment of this strip.
   */
  let statUnattributed = $derived.by(() => {
    // Only a pin by hand counts them: «lo mío / todo» is the viewer's own
    // reading, not a question about who goes (ADR-151).
    if (!personPinned || !personScope.active) return 0;
    let n = 0;
    for (const p of shownPerfs) if (perfPersonVerdict(p) === 'unattributed') n++;
    for (const d of shownDates) if (datePersonVerdict(d) === 'unattributed') n++;
    return n;
  });

  /* A FIGURE WITHOUT ITS ROWS IS A DASH, NEVER A ZERO (ADR-096 §6, and the
     season already did it). «0 confirmed · 30 nights free» over a month whose
     feed is still in flight, or failed, reads exactly as «nothing booked» —
     the worst sentence this strip can say about the business. */
  const DASH = '–';
  let figuresKnown = $derived(!loading && !errorMsg);
  function fig(v: number): string {
    return figuresKnown ? String(v) : DASH;
  }
  /** The plural is the safe form for a dash: «– options», never «– option». */
  function figOne(v: number): boolean {
    return figuresKnown && v === 1;
  }

  /** A day as a screen reader should say it («jue 22 oct»), never the ISO
      string it would spell out digit by digit (móvil #10). */
  function spokenDay(iso: string): string {
    return `${formatDay(iso, { locale: localeTag })}`;
  }

  /* THE TITLE IS THE MONTH, its year small beside it (ADR-209 head): the
     Month's is the month on screen, and so is the Agenda's (the row under
     the stuck title, ADR-211 § 1); the Board names the month its window
     opens at. */
  let agendaTopDay = $state<string | null>(null);
  let titleYm = $derived.by(() => {
    if (view !== 'agenda' && view !== 'board') return ym;
    const top = (view === 'agenda' && agendaTopDay) || agendaFromIso;
    // Folded, the screen holds a month of rows: it is named by the day a week
    // below the reading edge, not by the lead-in Monday of the month before.
    const at = view === 'agenda' && agendaFolded ? addDaysIso(top, 6) : top;
    return { year: Number(at.slice(0, 4)), month: Number(at.slice(5, 7)) };
  });
  $effect(() => {
    if (view !== 'agenda') return;
    void agendaDays.length;
    let raf = 0;
    const read = () => {
      raf = 0;
      agendaTopDay = visibleAgendaDay(true);
    };
    const on = () => {
      if (!raf) raf = requestAnimationFrame(read);
    };
    window.addEventListener('scroll', on, { passive: true });
    void tick().then(on);
    return () => {
      window.removeEventListener('scroll', on);
      cancelAnimationFrame(raf);
    };
  });
  let titleMonth = $derived.by(() => {
    const m = monthName(titleYm.year, titleYm.month, localeTag);
    return `${m.charAt(0).toUpperCase()}${m.slice(1)}`;
  });

  /* ON THE CONTINUOUS MONTH THE ARROWS MOVE YOU (ADR-209), as on the
     diary: ‹ › take the reader to the 1st of the month before or after the
     one on screen, and the paper grows to hold it when it has to. */
  /** Lands an element just under the Month's pinned strip, whose foot is the
      weekday axis (`scrollIntoView` reads the margin; the strip is measured,
      never guessed), so neither the 1st nor today's row lands under it. */
  function landUnderBar(el: HTMLElement) {
    const bar = document.querySelector<HTMLElement>('.cal__wkh');
    const edge = bar ? (parseFloat(getComputedStyle(bar).top) || 0) + bar.getBoundingClientRect().height : 0;
    // The whole week lands, its rule above the Monday included.
    const week = el.closest<HTMLElement>('.cal__wk') ?? el;
    week.style.scrollMarginBlockStart = `${Math.ceil(edge)}px`;
    week.scrollIntoView({ behavior: 'instant', block: 'start' });
  }
  async function showMonth(m: Ym, at?: string) {
    if (ymKey(m) < ymKey(mesFrom)) mesFrom = m;
    else if (ymKey(m) > ymKey(mesTo)) mesTo = m;
    ym = m;
    syncUrl();
    await tick();
    const key = `${m.year}-${String(m.month).padStart(2, '0')}`;
    const el =
      (at ? document.querySelector<HTMLElement>(`.cal__grid .cal__num[data-day="${at}"]`) : null) ??
      document.querySelector<HTMLElement>(`.cal__grid [data-month-start="${key}"]`);
    if (el) landUnderBar(el);
  }
  function prevMonth() {
    void showMonth(addMonths(ym.year, ym.month, -1));
  }
  function nextMonth() {
    void showMonth(addMonths(ym.year, ym.month, 1));
  }
  function thisMonth() {
    const m = { year: now.getFullYear(), month: now.getMonth() + 1 };
    if (ymKey(m) < ymKey(mesFrom) || ymKey(m) > ymKey(mesTo)) openMonthsAt(m);
    void showMonth(m, todayIso);
  }
  /** The paper reached its foot: one more month, up to the cap. */
  function growMonths() {
    if (ymKey(mesTo) - ymKey(mesFrom) + 1 >= MONTH_SPAN_MAX) return;
    mesTo = addMonths(mesTo.year, mesTo.month, 1);
  }
  /** The past's door in Month view: prepend one earlier month (sliding the cap if full) and jump to it. */
  function prependMonth() {
    const prev = addMonths(mesFrom.year, mesFrom.month, -1);
    if (ymKey(mesTo) - ymKey(prev) + 1 > MONTH_SPAN_MAX) {
      mesTo = addMonths(prev.year, prev.month, MONTH_SPAN_MAX - 1);
    }
    void showMonth(prev);
  }
  /** The month that holds the reader's eye: the title, the census, the
      address. Replaces the entry: scrolling is not a new page. */
  function onMonthShown(m: Ym) {
    if (m.year === ym.year && m.month === ym.month) return;
    ym = m;
    syncUrl();
  }
  /* MID-MONTH, THE MONTH IS STILL SAID (Marco, 16-11). In the Month the
     title row and the weekday axis stay stuck as one strip, and the rest of
     the head scrolls away. The axis sticks under the title row, whose height
     is measured, never guessed (a title can wrap, a theme can change the
     scale), and tucks a hairline under its rule: two stuck layers meeting
     edge to edge left a sub-pixel seam the weeks showed through. The title
     row tucks under the bar the same way (`--pin-top`). */
  let calEl = $state<HTMLElement>();
  $effect(() => {
    if ((view !== 'month' && view !== 'agenda') || !calEl || typeof ResizeObserver === 'undefined') return;
    const el = calEl;
    const head = el.querySelector<HTMLElement>('.lenshead');
    if (!head) return;
    const ro = new ResizeObserver(() => {
      const h = head.getBoundingClientRect().height;
      el.style.setProperty('--month-axis-top', `calc(var(--pin-top) + ${h}px - var(--line-hairline))`);
    });
    ro.observe(head);
    return () => ro.disconnect();
  });
  // Agenda "Avui" scrolls the book to today's day header instead of moving
  // the single-month window (which the agenda no longer uses).
  /**
   * `Now` HAS TO LAND. A smooth scroll across a diary is a long animation,
   * and the diary is loading while it runs — one anchoring correction landing
   * mid-flight leaves the reader thousands of pixels short of today with no
   * sign anything went wrong. Measured: 5.760px short.
   *
   * So it is asked twice: the smooth journey, and then a check a beat later
   * that finishes the job instantly if something moved under it. The second
   * pass is a no-op in the ordinary case.
   */
  /**
   * `Now` IS A JUMP, NOT A JOURNEY — and therefore instant.
   *
   * It was a smooth `scrollIntoView` plus a correction a beat later. Two ways
   * that fails, both reported: across a diary of months the animation is
   * still running when the correction lands and simply carries on over the
   * top of it; and while it runs the diary may prepend, which moves the
   * target under the animation. Months of travel is not a nice transition
   * anyway — it is a long ride through days nobody asked to see.
   *
   * If today is not rendered the diary is asked to grow towards it first.
   */
  async function scrollToToday() {
    // THE PRESENT CLOSES THE PAST (Marco, 2026-08-03). `Now` is not a
    // scroll — the book goes back to its first-load shape: opened at
    // today, loaded history released, future back to the seed. The diary
    // sees its first day JUMP FORWARD (the one move loading can never
    // make) and resets its own furniture: doors to defaults, the past's
    // line hidden again.
    // Folded, the book opens on the route's own Monday, so nothing grows above today after the jump (revisión 220, A3).
    agendaFromIso = agendaFolded ? routeStart(todayIso) : todayIso;
    agendaEnd = addMonths(now.getFullYear(), now.getMonth() + 1, 0);
    agendaExhausted = false;
    pastExhausted = false;
    await tick();
    if (agendaFolded) {
      // The month is whole from its top; today is in it, under the stuck title row.
      window.scrollTo({ top: 0, behavior: 'instant' });
      const row = document.querySelector<HTMLElement>(`[data-testid="agenda-route"] [data-day="${todayIso}"]`);
      const r = row?.getBoundingClientRect();
      if (row && r && r.bottom > window.innerHeight * 0.75) row.scrollIntoView({ behavior: 'instant', block: 'center' });
      return;
    }
    // The reset guarantees today's row: the book starts at today, and
    // today's month and week always default open.
    // Only days with something have a row: a quiet today lands on the next.
    const el = firstAgendaPlaceFrom(todayIso);
    if (!el) return;
    // `scrollIntoView`, not `scrollBy`: only it reads the day's
    // scroll-margin, and the day must land BELOW the stuck chrome.
    el.scrollIntoView({ behavior: 'instant', block: 'start' });
  }
  /** `T` — one verb, and each projection knows what "today" means for it. */
  /** The window steps by whatever the drawing's window IS. */
  /**
   * THE ARROWS BELONG TO ANY WINDOW YOU CAN STEP — all four drawings.
   *
   * The agenda carried `today` and nothing else, on the argument that a
   * control which can never fire is not drawn. That was true only while the
   * agenda ran forwards: it loads BACKWARDS too (through the probes), so
   * its start is a thing you can move, and the arrows move it exactly as
   * they move the month. The title says where the window BEGINS, and these
   * two move that beginning — which is the whole reason they belong beside
   * it. At the plan's end in either direction they answer with the end
   * line instead of minting empty months.
   */
  function stepBack(shift = false) {
    if (view === 'day') {
      if (shift) return stepDayByOne(-1);
      void stepDayToPlanned(-1);
    } else if (view === 'season') {
      seasonYear -= 1;
    } else if (view === 'agenda') scrollAgendaMonth(-1);
    else if (view === 'board') panBoard(-1);
    else prevMonth();
  }
  function stepNext(shift = false) {
    if (view === 'day') {
      if (shift) return stepDayByOne(1);
      void stepDayToPlanned(1);
    } else if (view === 'season') {
      seasonYear += 1;
    } else if (view === 'agenda') scrollAgendaMonth(1);
    else if (view === 'board') panBoard(1);
    else nextMonth();
  }
  /**
   * ON A DIARY THE ARROWS MOVE YOU, THEY DO NOT CROP THE WINDOW.
   *
   * They used to edit `agendaFromIso` — back loaded a month, forward THREW
   * ONE AWAY — so on the drawing that has no edges the one control that
   * looks like «go back» quietly deleted history, and «go forward» appeared
   * to do nothing because the reader stayed put while the data under them
   * changed. A diary's window is everything it has loaded; what you move is
   * your place in it.
   *
   * Landing on a month it has not loaded yet asks for it and tries again on
   * the next frame — the diary grows towards you rather than refusing.
   */
  /** THE DAY'S ARROWS TRAVEL TO PLAN (Marco, 2026-08-08): the next or the
      previous day that HOLDS something — never a minted empty day, the
      same law the book and the board already keep. The loaded window
      answers first; beyond it, the probes. Nothing found = the arrow
      rests: there is no more plan that way. */
  let dayPickerEl = $state<HTMLInputElement | null>(null);
  /** El picker nativo del sistema: es el que la gente ya sabe usar y el que
      llega bien a teclado y a lector. Si `showPicker` no está, el foco deja
      el campo listo para escribir la fecha. */
  function openDayPicker() {
    const el = dayPickerEl;
    if (!el) return;
    try {
      el.showPicker();
    } catch {
      el.focus();
    }
  }

  /** Un día exacto, vacío incluido. El acompañante de la ley de arriba: sin
      esto no había forma de aterrizar en un hueco para poner algo en él. */
  function stepDayByOne(step: -1 | 1) {
    dayIso = addDaysIso(selectedDay, step);
    syncUrl();
  }

  async function stepDayToPlanned(step: -1 | 1) {
    const days = [
      ...new Set([
        ...shownPerfs.map((p) => perfDayKey(p)),
        ...shownDates.map((d) => dateDayKey(d, viewerTz)),
      ]),
    ].sort();
    const inWindow =
      step > 0 ? days.find((d) => d > selectedDay) : days.findLast((d) => d < selectedDay);
    if (inWindow) {
      dayIso = inWindow;
      syncUrl();
      return;
    }
    if (step > 0) {
      // Forwards the ascending probe IS the answer: the earliest planned
      // day beyond this one, scoped, one row.
      const next = await probePlan(addDaysIso(selectedDay, 1), agendaHorizonIso);
      if (next) {
        dayIso = next;
        syncUrl();
        return;
      }
      noMorePlan();
      return;
    }
    // Backwards needs the LATEST day before this one, and the feeds only
    // speak ascending — so widen a window and walk each page's tail.
    for (const span of [45, 180, 730]) {
      const from0 = addDaysIso(selectedDay, -span);
      const from = from0 < agendaFloorIso ? agendaFloorIso : from0;
      const last = await lastPlannedDay(from, addDaysIso(selectedDay, -1));
      if (last) {
        dayIso = last;
        syncUrl();
        return;
      }
      if (from <= agendaFloorIso) break;
    }
    noMorePlan();
  }

  /**
   * NO MOVERSE ES UNA RESPUESTA, Y HAY QUE DARLA.
   *
   * El viaje a plan salía en silencio cuando no encontraba nada: ni se movía,
   * ni avisaba, ni se deshabilitaba — y un control que no responde se lee como
   * roto. No se deshabilita porque saber si hay plan delante cuesta una
   * consulta, y una barra que consulta para dibujarse es peor que una que
   * contesta cuando la pulsas.
   */
  function noMorePlan() {
    addToast({ tone: 'info', message: t('planner.no_more_plan', locale) });
  }
  /** Latest planned day in [from, to] under the current scope — ascending
      feeds cursor-walked to their tail (a capped page truncates the LATE
      end, which is exactly the end this caller wants). */
  async function lastPlannedDay(from: string, to: string): Promise<string | null> {
    if (from > to) return null;
    const mk = (extra: Record<string, string>) => {
      const q = new URLSearchParams({ from, to, limit: '200', ...extra });
      if (filterIds.projectIds.length > 0) q.set('project_ids', filterIds.projectIds.join(','));
      if (filterIds.workspaceIds.length > 0)
        q.set('workspace_ids', filterIds.workspaceIds.join(','));
      return q;
    };
    let latest: string | null = null;
    const walk = async (path: string, q: URLSearchParams, dayOf: (r: never) => string) => {
      let cursor = from;
      for (;;) {
        q.set('from', cursor);
        const batch = await fetchJSON<{ items: never[] }>(`${path}?${q}`);
        if (batch.items.length === 0) break;
        const d = dayOf(batch.items[batch.items.length - 1]);
        if (!latest || d > latest) latest = d;
        if (batch.items.length < 200 || d <= cursor) break;
        cursor = d;
      }
    };
    await walk(
      '/api/performances',
      mk({ status: 'any' }),
      (r: { performed_at: string }) => r.performed_at.slice(0, 10),
    );
    await walk('/api/dates', mk({}), (r: { starts_at: string }) => r.starts_at.slice(0, 10));
    return latest;
  }

  /** ON THE BOARD THE ARROWS PAN — a screenful at a time. The horizon has
      no pages and no month steps: growing is the scroll's job (the strip
      asks the agenda's own probe when the pan reaches the rim). */
  function panBoard(step: -1 | 1) {
    const wrap = document.querySelector<HTMLElement>('.board__wrap');
    wrap?.scrollBy({ left: step * wrap.clientWidth * 0.8, behavior: 'smooth' });
  }
  function boardToToday() {
    const wrap = document.querySelector<HTMLElement>('.board__wrap');
    const today = wrap?.querySelector<HTMLElement>('.board__head:not(.gap).today');
    if (wrap && today)
      wrap.scrollTo({
        left: Math.max(0, today.offsetLeft - wrap.clientWidth * 0.4),
        behavior: 'smooth',
      });
  }

  async function scrollAgendaMonth(step: -1 | 1) {
    const here = visibleAgendaDay() ?? todayIso;
    const target = firstOfMonth(
      addMonths(Number(here.slice(0, 4)), Number(here.slice(5, 7)), step),
    );
    for (let tries = 0; tries < 3; tries++) {
      // A collapsed month draws no day rows — its chapter head is the stop.
      const el = agendaPlaceEl(target);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
      // The target is beyond the loaded span. The arrows do not mint empty
      // months past the plan (Marco, 2026-08-03): they grow toward planned
      // content only — the probes jump the gaps for them.
      if (step < 0) await loadAllEarlier();
      else await probePlanAhead();
      await tick();
    }
    // Nothing appeared: the plan is finished that way, and the stop IS the
    // message — the press answers by showing it instead of doing nothing.
    if (step < 0 ? pastExhausted : agendaExhausted) {
      const lines = document.querySelectorAll('.ag__end');
      const line = step < 0 ? lines[0] : lines[lines.length - 1];
      line?.scrollIntoView({ behavior: 'smooth', block: step < 0 ? 'start' : 'end' });
    }
  }
  /**
   * The first day-or-chapter row at or below the viewport's top edge. A
   * shut month draws no day rows, so its chapter head has to count as a
   * place — without it the arrows lose their bearings inside a stack of
   * shut chapters (null → fell back to today → ‹ › teleported the reader
   * to the present instead of stepping from where they stood).
   */
  function visibleAgendaDay(preferDay = false): string | null {
    // The reading edge is the STUCK toolbar's underside, not the viewport's
    // 0: a row can sit behind the chrome with bottom > 0, and taking it as
    // "where the reader is" makes the next ‹ › step a no-op.
    // The Agenda's title row sticks and its toolbar scrolls away (ADR-211):
    // the edge is whichever of the two is lower.
    const edge = Math.max(
      0,
      ...['.cal__toolbar', '.cal .lenshead'].map((sel) => document.querySelector(sel)?.getBoundingClientRect().bottom ?? 0),
    );
    // A DAY ON SCREEN BEATS ITS CHAPTER HEAD. A pull that brings in earlier
    // days of the month already open inserts them under that month's head:
    // anchored to the head, the reader's own row was pushed down by every
    // day that arrived. The head is the place only when no day row shows.
    // Only the anchoring asks for it: the ‹ › step wants the true top place.
    if (preferDay) {
      for (const el of document.querySelectorAll<HTMLElement>('[data-day]')) {
        const r = el.getBoundingClientRect();
        if (r.bottom > edge && r.top < window.innerHeight) return el.dataset.day ?? null;
      }
    }
    for (const el of document.querySelectorAll<HTMLElement>('[data-day], [data-month]')) {
      if (el.getBoundingClientRect().bottom > edge) {
        return el.dataset.day ?? `${el.dataset.month}-01`;
      }
    }
    return null;
  }
  /** The element a place resolves to: its day row, or — when the month is
      shut and the row does not exist — its chapter head. */
  function agendaPlaceEl(place: string): Element | null {
    return firstAgendaPlaceFrom(place);
  }
  /** The Agenda draws only days with something (ADR-211): a place is the
      first line on or after it, a day, a trip or a free run. */
  function firstAgendaPlaceFrom(place: string): HTMLElement | null {
    for (const el of document.querySelectorAll<HTMLElement>('[data-day]')) {
      if ((el.dataset.day ?? '') >= place) return el;
    }
    return null;
  }

  function goToday() {
    if (view === 'agenda') scrollToToday();
    else if (view === 'season') seasonYear = seasonYearOf(todayIso, seasonStartMonth);
    else if (view === 'day') {
      dayIso = todayIso;
      syncUrl();
    } else if (view === 'board') boardToToday();
    else thisMonth();
  }

  /* ── THE KEYBOARD (ADR-095) ───────────────────────────────────────────
     Views by number, in the SAME ORDER AS THE WORDS ON SCREEN — that is the
     rule, not the specific digits: the Day left the row (ADR-155) and the
     coming weeks left the Planner (ADR-209), so the keys are 1 to 3 and
     `Esc` closes the Day, as its × does.

     `T` today · `← →` move the window · `N` a new date on the day you are
     looking at. `N` IS THE ONLY KEY THAT WRITES, and it goes through the same
     door as the three buttons — one call, and they cannot drift apart.

     ONE LISTENER, and the reason is written in the prototype's own scars:
     there were two global keydowns at once (one moving the selection by hand,
     the other clicking the DOM arrow), so a single `→` advanced TWO days.
     `preventDefault()` does not stop a sibling listener — deleting it does.
     The shell already owns `c` (calm) and the palette owns ⌘K; this handler
     claims only the keys above and never fires while you are typing. */
  $effect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const el = document.activeElement;
      if (
        el &&
        (el.tagName === 'INPUT' ||
          el.tagName === 'TEXTAREA' ||
          el.tagName === 'SELECT' ||
          (el as HTMLElement).isContentEditable)
      ) {
        return;
      }
      // A dialog is open: it owns the keyboard until it closes.
      if (creation.eventOpen || peekOpen || marksOpen) return;
      // Inside a drawing's days the arrows are not «move the window»: on the
      // month they changed the month under the focused day and dropped the
      // focus on <body> (móvil #3). There they are the drawing's, or nothing.
      if (
        (e.key === 'ArrowLeft' || e.key === 'ArrowRight') &&
        el instanceof HTMLElement &&
        el.closest('.cal__grid, .strip, .board__wrap')
      ) {
        return;
      }

      // The SAME order as the words on screen (CalToolbar's VIEW_ORDER).
      const views: PlannerView[] = ['agenda', 'month', 'board'];
      const n = Number(e.key);
      if (n >= 1 && n <= views.length) {
        e.preventDefault();
        chooseView(views[n - 1]);
        return;
      }
      switch (e.key) {
        case 'Escape':
          if (view !== 'day') return;
          e.preventDefault();
          closeDay();
          return;
        case 't':
        case 'T':
          e.preventDefault();
          goToday();
          return;
        case 'ArrowLeft':
          // ONE DOOR: keys go through the same verbs as the ‹ › buttons —
          // day travels to plan, agenda scrolls its month, board pans.
          //
          // SHIFT ES LA EXCEPCIÓN, Y SOLO EN EL DÍA (Marco, 2026-08-29): la
          // ley de viajar a plan es buena para RECORRER la temporada y mala
          // para COLOCAR algo en un hueco — un día vacío no era un destino
          // alcanzable. La flecha sigue significando «mover»; Shift dice
          // «literalmente, una muesca». No es otra puerta: es la misma con un
          // modificador, y fuera del Día cae al mismo verbo de siempre.
          e.preventDefault();
          if (e.shiftKey && view === 'day') stepDayByOne(-1);
          else stepBack();
          return;
        case 'ArrowRight':
          e.preventDefault();
          if (e.shiftKey && view === 'day') stepDayByOne(1);
          else stepNext();
          return;
        case 'n':
        case 'N':
          // A focused day is the day you mean (`$lib/cell-create`): the
          // month's cell, the season's square, the agenda's row, the
          // board's cell. With none, the view's day, as every other door.
          if (!canPlan) return;
          e.preventDefault();
          openCreate(focusedDay(el) ?? undefined);
          return;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // ── Creation — the unified dialog (ADR-078 §1) behind every "+". ─────
  const queryClient = useQueryClient();
  /** Ask again for whatever failed — and only that. */
  function retryFailed() {
    void queryClient.refetchQueries({ predicate: (q) => q.state.status === 'error' });
  }

  // The quick add is the shell's one dialog (creation store, ADR-056): ⌘K
  // opens the same one, with the same draft. Each door here says only what
  // it knows (a day, a lane's project, a type); the scope's project and line
  // are the shell's. While the Planner is on screen it lends the shell its
  // view's day, so a door without one (⌘K included) proposes it.
  const creation = useCreation();
  $effect(() =>
    creation.hostEvents({
      day: viewCreateDay,
      get canUnavailable() {
        return canBlackout;
      },
    }),
  );

  function openCreate(dayIso?: string) {
    creation.openEvent({ date: dayIso ?? viewCreateDay() });
  }
  /** Writes the plan somewhere (`edit:performance`). Only an explicit «no»
      takes the doors away, as in ⌘K: a guest of a bolo reads their
      performances here and makes none (comms carril 2, fase 3). */
  const planAccessQuery = createQuery(planAccessQueryOptions());
  let canPlan = $derived($planAccessQuery.data?.edit !== false);
  // «Nada en el plan todavía» (tarea 137): one space on screen, and it has no
  // performance and no date at all (its start read, the one Hoy's list uses).
  const planStartQuery = createQuery(
    ownedStore(() => startQueryOptions(onScreenSpaces.length === 1 ? onScreenSpaces[0].id : null)),
  );
  let planNeverUsed = $derived(
    onScreenSpaces.length === 1 && $planStartQuery.isSuccess && $planStartQuery.data.date === null,
  );

  /** A door without a day proposes the view's (`defaultCreateDay`). */
  function viewCreateDay(): string {
    if (view === 'day') return defaultCreateDay(todayIso, { selected: selectedDay });
    // The open day is the day the frame's «+» means (ADR-299): the cell has no «+» of its own.
    if (view === 'month') return defaultCreateDay(todayIso, { selected: openDay, shown: { from: monthFirst, to: monthLast } });
    return defaultCreateDay(todayIso, { shown: view === 'agenda' ? agendaShownDays() : boardShownDays() });
  }
  /** The agenda's days on screen: the rows (or shut chapters) between the
      stuck toolbar's underside and the viewport's foot. */
  function agendaShownDays(): { from: string; to: string } | null {
    const top = document.querySelector('.cal__toolbar')?.getBoundingClientRect().bottom ?? 0;
    const days: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>('[data-day], [data-month]')) {
      const r = el.getBoundingClientRect();
      if (r.bottom > top && r.top < window.innerHeight) days.push(el.dataset.day ?? `${el.dataset.month}-01`);
    }
    days.sort();
    return days.length ? { from: days[0], to: days[days.length - 1] } : null;
  }
  /** The board's days on screen: the cells of its first lane between the
      sticky lane labels and the strip's right edge. */
  function boardShownDays(): { from: string; to: string } | null {
    const wrap = document.querySelector<HTMLElement>('.board__wrap');
    if (!wrap) return null;
    const box = wrap.getBoundingClientRect();
    const left = wrap.querySelector('.board__corner')?.getBoundingClientRect().right ?? box.left;
    const days = new Set<string>();
    for (const el of wrap.querySelectorAll<HTMLElement>('.board__cell[data-day]')) {
      const r = el.getBoundingClientRect();
      if (r.right > left && r.left < box.right && el.dataset.day) days.add(el.dataset.day);
    }
    const sorted = [...days].sort();
    return sorted.length ? { from: sorted[0], to: sorted[sorted.length - 1] } : null;
  }

  // ── Looking at a date (ADR-139 p1) — every drawing opens its vistazo,
  // over the calendar; «Editar» there opens the edit dialog. A drawn day of
  // a date of several days stands for the date itself (`spanSourceId`).
  // While the vistazo is open it owns the keyboard, like a dialog.
  let peekOpen = $derived(currentPeek() !== null);

  function openDate(d: DateEvent, from?: Element) {
    openPeek({ kind: 'date', id: spanSourceId(d.id) }, { from: from?.closest('[data-peek-from]') ?? from });
  }

  // THE SHEET SAYS WHICH DAY IT CAME FROM (ADR-300): «Planificador · mar 1
  // dic». The day is the one of what was touched (its door, its cell, its
  // agenda day, the day opened in place); in the Day view, the day on screen.
  // Only the first ficha: one opened from inside the sheet is not of this day.
  function dayOfTouched(el: HTMLElement): string | null {
    return (
      el.closest<HTMLElement>('[data-peek-day]')?.dataset.peekDay ??
      el.closest<HTMLElement>('[data-day]')?.dataset.day ??
      (view === 'day' ? selectedDay : null)
    );
  }
  $effect(() => {
    const from = peekSheet.from;
    if (!currentPeek() || !from || peekBack()) return;
    const iso = dayOfTouched(from);
    if (!iso) return;
    setPeekWhere(
      `${t('lens.planner', locale)} · ${localeWeekdayShort(iso, localeTag)} ${Number(iso.slice(8, 10))} ${localeMonthShort(iso, localeTag)}`,
    );
  });

  // ── Unavailability (ADR-078 §4/§5) is a type of the quick add; it can be
  // written only while the availability and team feeds answer (contract
  // § Graceful absence). ──
  /** Every space on screen is one the person is a guest of (a bolo
      invitation): no availability, no calendar feed of theirs to make. */
  let onlyGuest = $derived.by(() => {
    const shown = workspacesOnScreen('', pins.pins, ($workspacesQuery.data?.items ?? []) as NavWorkspace[], lineIndex, projectIndex);
    return shown.length > 0 && shown.every((w) => isGuestIn(w));
  });
  // Off only when a feed SAID the table is missing (graceful absence). The
  // Agenda and the Board read their own window, so the Month's feed is off
  // there and its empty `data` is no evidence (finding 12: «No disponible»
  // greyed out with a team on file).
  let canBlackout = $derived(
    !$availabilityQuery.data?.absent &&
      !$agendaAvailabilityQuery.data?.absent &&
      !$teamQuery.data?.absent &&
      !onlyGuest,
  );
  let feedWorkspaces = $derived(spaceWriteWorkspaces($workspacesQuery.data?.items ?? []));
  // The space of an unavailability (the scope's one, or the only one) is
  // the shell's too (`scopeCreatePresets`): a blackout never fans out.
  let editBlackoutOpen = $state(false);
  let editingBlackoutId = $state<string | null>(null);
  let editingBlackoutSubject = $state('');
  let editingBlackout = $derived(editingBlackoutId ? (blackoutById.get(editingBlackoutId) ?? null) : null);
  function openEditBlackout(id: string, subject?: string) {
    if (!blackoutById.has(id)) return;
    editingBlackoutId = id;
    editingBlackoutSubject = subject ?? '';
    editBlackoutOpen = true;
  }

  function openBlackout() {
    creation.openEvent({ date: viewCreateDay(), type: 'unavailable' });
  }

  // ── Calendar feed links (ADR-054) — entry now lives in the "⋯" menu;
  // FeedDialog owns the workspace pick, the shares query and the
  // create/revoke mutations. The page only holds the open flag.
  let feedOpen = $state(false);

  function openFeed() {
    feedOpen = true;
  }

  // ── Candidate dates polls (Doodle/When2meet integrated + signed public link) ─
  let pollsOpen = $state(false);
  const pollsDialog = lazy(() => import('$lib/components/planner/DatePollsDialog.svelte'));
  function openPolls() {
    pollsOpen = true;
    void pollsDialog.load();
  }
  let pollWorkspaceIds = $derived(
    scope.workspaceIds.length > 0
      ? scope.workspaceIds
      : ($workspacesQuery.data?.items ?? []).map((w) => w.id),
  );
  let pollProjectIds = $derived(scope.projectIds);
  let pollProjects = $derived(
    ($projectsQuery.data?.items ?? [])
      .filter((p) => {
        if (scope.projectIds.length > 0) return scope.projectIds.includes(p.id);
        if (scope.workspaceIds.length > 0) return scope.workspaceIds.includes(p.workspace_id);
        return true;
      })
      .map((p) => ({ id: p.id, name: p.name, workspace_id: p.workspace_id })),
  );
  let pollBusyDays = $derived.by(() => {
    const busy = new Set<string>();
    for (const p of scopedPerfs) {
      if (p.status !== 'cancelled') busy.add(perfDayKey(p));
    }
    for (const d of scopedDates) {
      if (d.status === 'cancelled') continue;
      const startDay = d.all_day ? d.starts_at.slice(0, 10) : dayKeyInTz(d.starts_at, viewerTz);
      const endDay = d.ends_at
        ? d.all_day
          ? d.ends_at.slice(0, 10)
          : dayKeyInTz(d.ends_at, viewerTz)
        : startDay;
      let cur = startDay;
      let guard = 0;
      while (cur <= endDay && guard < 92) {
        busy.add(cur);
        cur = addDaysIso(cur, 1);
        guard += 1;
      }
    }
    for (const b of allBlackouts) {
      if (b.certainty !== 'unavailable') continue;
      if (myPersonId && b.person_id && b.person_id !== myPersonId) continue;
      let cur = b.starts_on;
      let guard = 0;
      while (cur <= b.ends_on && guard < 180) {
        busy.add(cur);
        cur = addDaysIso(cur, 1);
        guard += 1;
      }
    }
    return busy;
  });
</script>

<svelte:head>
  <title>{docTitle(t('lens.planner', locale))}</title>
</svelte:head>

<section
  class="cal"
  class:cal--calm={calm.on}
  class:cal--pinned={view === 'month' || view === 'agenda'}
  data-pinned-head={view === 'month' || view === 'agenda' ? '' : undefined}
  aria-busy={busy}
  bind:this={calEl}
>
  <LensHeader help="planner">
    {#snippet title()}
      {#if view === 'day'}
        <!-- LA FECHA EN LA QUE ESTÁS ES EL CONTROL (Marco, 2026-08-29).
             Las flechas viajan a plan y Shift mueve una muesca; lo que ninguna
             de las dos resuelve es el salto largo — del 10 de julio al 3 de
             octubre— ni se ve sin saberlo. Así que el título abre el día.
             No hay mueble nuevo: el objeto que ya dice DÓNDE estás es el que
             te lleva a otro sitio, y lleva el MISMO subrayado que el número
             del día en el mes, porque significa lo mismo.
             `LensTitle` no se toca: es de las cuatro lentes y solo pinta
             tipografía, así que se envuelve desde aquí. -->
        <button
          type="button"
          class="cal__daytitle"
          title={t('planner.pick_day', locale)}
          onclick={openDayPicker}><LensTitle text={dayLabel} /></button
        >
        <!-- Visible para el navegador (`showPicker()` no abre sobre algo que
             no está en el layout) e invisible para el lector. -->
        <input
          type="date"
          class="cal__daypick"
          tabindex="-1"
          aria-hidden="true"
          bind:this={dayPickerEl}
          value={selectedDay}
          onchange={(e) => {
            const v = e.currentTarget.value;
            if (!v) return;
            dayIso = v;
            syncUrl();
          }}
        />
      {:else if view === 'season'}<span class="cal__month">{t('planner.view_season', locale)}</span> <small class="cal__yr">{activeSeason.label}</small>{:else}<span class="cal__month">{titleMonth}</span> <small class="cal__yr" class:cal__yr--now={titleYm.year === Number(todayIso.slice(0, 4))}>{titleYm.year}</small>{/if}
    {/snippet}
    <!-- Day and Season keep ‹ › beside their title (CalNav). -->
    {#snippet titleAside()}
      {#if view === 'day' || view === 'season'}<CalNav {view} {locale} onStepBack={stepBack} onStepNext={stepNext} />{/if}
    {/snippet}
    <!-- The head's acts at the end of the title row, as drawn. «Temporada»
         goes here, before «Hoy». The button is `Now` in English,
         not `Today`: a view is called Today. -->
    {#snippet tools()}
      {#if (view === 'month' || view === 'agenda') && shows('planner', 'blackouts', calm.on)}
        <!-- «Quién falta» in the Month and the Agenda (ADR-332 § 6).
             Calm already takes every absence off the sheet; the button would
             switch on nothing. Off by default; dark while on, so the layer is seen to be on. -->
        <button
          type="button"
          class="cal__now cal__whoout hit"
          aria-pressed={whoOut}
          data-testid="month-who-out"
          onclick={toggleWhoOut}>{t('planner.who_out', locale)}</button
        >
      {/if}
      <button
        type="button"
        class="cal__now cal__whoout hit"
        aria-pressed={view === 'season'}
        data-testid="planner-season-toggle"
        onclick={() => (view === 'season' ? closeDay() : setView('season'))}
      >{t('planner.view_season', locale)}</button>
      <button type="button" class="cal__now hit" onclick={goToday}>{t('planner.now', locale)}</button>
    {/snippet}
  </LensHeader>

  <!-- The welcome speaks of the Agenda, where the Planner opens (ADR-211), so its tour goes there first. -->
  <FirstVisitCard
    section="planner"
    steps={['planner-agenda', 'planner-status', 'planner-views']}
    onbeforetour={() => setView('agenda')}
  />




  <!-- THE META SITS ABOVE THE ROW OF CONTROLS — the order Marco's prototype
       fixes, and he is the one who spent the hours on it.

       Top to bottom the head reads answer → report → controls: the window
       states the date, the machine reports on THAT window in 9.5px mono, and
       the controls that change it close the band. With the meta underneath,
       the line summarising July sat below the buttons that leave July. -->
  <!-- TWO LINES, BECAUSE THE STRIP DOES TWO JOBS (Marco, 2026-08-10: «en el
       mes, baja la información del mes abajo, en una segunda línea»).

       The first says WHAT NEEDS YOU — the queue and the next date. It is
       about now, it does not belong to any window, and it is the same on
       every view. The second says WHAT YOU ARE LOOKING AT — the drawing's
       window, its census when it has one, and the words that qualify it
       (calm, inferred). Run together they read as one list of nine things
       and the red figure, which is the only one that asks for an action,
       had to compete with a nights-free count.

       The second line is always there (nota a ADR-167): an empty Day keeps
       its height with nothing in it. -->
  {#snippet windowFacts()}
        <!-- CALM IS ONE SENTENCE, NOT A WORD MORE (ADR-139 § 5; it was
             «calma · solo confirmados» in front of the whole census, ADR-095
             §3). The line still says what calm hides, because a filter you
             cannot see lies: a bounded window counts what is confirmed and how
             many options wait outside; a window that grows only says that they
             do. The way back is on the line. -->
        {#if !shows('planner', 'census', calm.on)}
          {@const cf = plannerCalmFacts(
            view,
            view === 'season' ? { confirmed: seasonModel.confirmed, holds: seasonModel.options } : stats,
          )}
          {#if cf.confirmed !== null && cf.options !== null}
            <!-- Nothing confirmed is said, not counted (ADR-154). -->
            {#if figuresKnown && cf.confirmed === 0}
              <span class="cal__stat">{t('planner.calm_none_confirmed', locale)}</span>
            {:else}
              <span class="cal__stat"
                ><b>{fig(cf.confirmed)}</b>
                {t(figOne(cf.confirmed) ? 'planner.stat_confirmed_one' : 'planner.stat_confirmed', locale)}</span
              >
            {/if}
            {#if figuresKnown && cf.options > 0}
              <span class="cal__stat cal__stat--soft"
                >{t(cf.options === 1 ? 'planner.calm_options_one' : 'planner.calm_options_many', locale, {
                  n: cf.options,
                })}</span
              >
            {/if}
          {:else}
            <span class="cal__stat cal__stat--soft">{t('planner.calm_uncounted', locale)}</span>
          {/if}
          <!-- The `·` is the part's ::before: on a wrapper, so it stays out
               of the button's name. -->
          <span class="cal__stat"
            ><button type="button" class="empty-line__act" onclick={() => calm.set(false)}
              >{t('calm.see_all', locale)}&nbsp;<span aria-hidden="true">→</span></button
            ></span
          >
        {/if}
        <!-- COUNTERS FOLLOW THE GEOMETRY, NOT THE WORD (ADR-095).
             A BOUNDED drawing that announces a range has to count it; a drawing
             whose horizon grows as you scroll can NAME its horizon but must not
             count it. The agenda is a continuous book — it has no last day — so
             printing `N confirmed` there was neither the agenda's truth nor the
             month's: the numbers were July's window computed over a feed that
             starts today, so a July with nine occupied days announced `0
             confirmed · 31 nights free`. Caught on screen, 2026-07-31. -->
        <!-- THE AGENDA AND THE BOARD COUNT NOTHING (ADR-095: a window with no
             end is never counted) and no longer name their horizon: the
             line keeps por decidir, urgente and choques (ADR-209 § 8). The
             Board keeps its lanes, the one figure it draws whole. -->
        {#if view === 'board' && shows('planner', 'census', calm.on)}
          <span class="cal__stat cal__stat--soft"
            >{t('planner.board_lanes_n', locale, {
              n: String(boardLaneCount(boardBase.groups, boardShut)),
            })}</span
          >
        {/if}
        <!-- The Day names its span — where the plan begins and where it
             lets go (first call → last out). A day with nothing says nothing. -->
        {#if view === 'day' && daySpanLabel}
          <span class="cal__stat cal__stat--soft">{daySpanLabel}</span>
        {/if}
        <!-- THE CENSUS BELONGS TO THE BOUNDED WINDOWS: THE MONTH AND THE SEASON.
             (Marco, 2026-08-10: «las cifras mensuales cuando estamos en la
             vista day confunden».)

             It used to print on the Day as well, and naming the window («in
             august») stopped it LYING without stopping it confusing: you are
             reading one day and the bar is talking about a stretch you cannot
             see. So the Day stops counting. It keeps the two things that are
             its own — the queue, which is about now and not about a window,
             and its span — and the census stays whole one click away, in the
             drawing whose title IS its window.

             The rule this leaves is clean enough to check by looking: A VIEW
             COUNTS WHAT IT DRAWS, OR IT COUNTS NOTHING. The month draws a
             month and counts it. The Day draws a day, and a day does not need
             counting — the drawing is the count. The Season draws its weeks
             and counts them (2026-11-02). The agenda and the board have no
             last day, so they name where they begin and count
             nothing. -->
        {#if (view === 'month' || view === 'season') && shows('planner', 'census', calm.on)}
        {@const winConfirmed = view === 'season' ? seasonModel.confirmed : stats.confirmed}
        {@const winHolds = view === 'season' ? seasonModel.options : stats.holds}
        {@const winKnown = view === 'season' ? !$seasonPerfQuery.isLoading : figuresKnown}
        <!-- A FIGURE AT ZERO IS NOT SAID (ADR-229): «0 opciones» counted an
             absence. Unknown figures still print their dash. -->
        {#if !(winKnown && winConfirmed === 0)}
        <span class="cal__stat" data-testid="planner-stat-confirmed"
          ><b>{winKnown ? winConfirmed : '—'}</b>
          {t(winKnown && winConfirmed === 1 ? 'planner.stat_confirmed_one' : 'planner.stat_confirmed', locale)}</span
        >
        {/if}
        <!-- `1 holds` was printing on every single-hold month. The design's own
             word for this counter is `option`, and it agrees in number. -->
        {#if !(winKnown && winHolds === 0)}
        <span class="cal__stat" data-testid="planner-stat-holds"
          ><b>{winKnown ? winHolds : '—'}</b>
          {t(winKnown && winHolds === 1 ? 'planner.stat_holds_one' : 'planner.stat_holds', locale)}</span
        >
        {/if}
        {/if}
        <!-- NOT a window count: it counts the rows actually DRAWN, so it is
             true on every view, horizon or no horizon. -->
        {#if statUnattributed > 0}
          <!-- The person filter is showing company dates nobody is named on.
               Say so: kept is not claimed. -->
          <span class="cal__stat cal__stat--soft"
            >{t('planner.stat_unattributed', locale, { n: String(statUnattributed) })}</span
          >
        {/if}
  {/snippet}
  <div class="cal__facts" class:cal__facts--day={view === 'day'}>
  <!-- THE THREE DRAWINGS SAY IT IN ONE LINE (ADR-209 § 8): por decidir,
       choques and what each drawing counts. The Day keeps its two lines. -->
  {#if view !== 'day'}
    <PlannerStatus
      {locale}
      decide={!decisionsAbsent && decisionVMs.length > 0 ? { n: decisionVMs.length, urgent: urgentCount } : null}
      {decisionsOpen}
      onDecide={() => setDecisionsOpen(!decisionsOpen)}
      clashes={statusClashes.map((c) => ({ key: c.key, when: spokenDay(c.day), body: c.body, day: c.day }))}
      {clashesOpen}
      onClashes={() => (clashesOpen = !clashesOpen)}
      onClashDay={showDay}
    >
      {@render windowFacts()}
    </PlannerStatus>
  {:else}
  <p class="cal__meta cal__meta--queue">
      <!-- Stats strip (ADR-080 §6 calls it the pulse strip; the pulse is now
           the rail block, ADR-096) — every figure maps to fetched rows; a
           segment whose feed is absent (or count is zero) drops instead of
           lying. The shared .lenshead__sub inserts the · between items. -->
      <!-- CALM QUIETS VOLUME, NOT OBLIGATIONS. This control was gated on
             `!calm.on`, so the one line on the page that says «you have to
             decide something» disappeared in the mode people leave switched
             on — which is why Marco never saw the drawer and reported it as
             unbuilt. Calm already removes the counters' noise; the call to
             make is not noise. -->
        {#if !decisionsAbsent && decisionVMs.length > 0}
          <button
            type="button"
            class="cal__stat cal__stat--decide"
            aria-expanded={decisionsOpen}
            aria-controls="cal-decisions"
            onclick={() => setDecisionsOpen(!decisionsOpen)}
          >
            {t('planner.stat_decide', locale, { n: decisionVMs.length })}{#if urgentCount > 0}{' · '}{urgentCount ===
              1
                ? t('planner.stat_urgent_one', locale)
                : t('planner.stat_urgent', locale, { m: urgentCount })}{/if}<i
              class="cal__stat-chev"
              aria-hidden="true">{decisionsOpen ? '▴' : '▾'}</i
            >
          </button>
        {/if}
    </p>
  <!-- THE QUEUE LINE WITH NOTHING TO SAY IS NOT DRAWN (ADR-167 § 2). THE
       WINDOW LINE ALWAYS IS (nota a ADR-167, 2026-11-02, Marco: «al cambiar
       de vista todo salta»): every view says what its window is, so the line
       sits in the same place at the same height in Season, Agenda, Month and
       Board, and the tabs under it never move. What changes is what it says.
       A census line is there while it loads (its figures say «–»), so the
       rows landing move nothing. -->
    <p class="cal__meta cal__meta--window">
      {@render windowFacts()}
    </p>
  {/if}
  </div>
  <!-- A SPACE WITH NOTHING IN ITS PLAN SAYS SO, WITH ITS DOOR (tarea 137, the
       empties that teach): a window can be empty for a plan that is not, so
       it asks the space, not the drawing. -->
  {#if planNeverUsed}
    <EmptyLine text={t('planner.plan_empty', locale)}>
      {#if canPlan}
        <button type="button" class="empty-line__act" onclick={() => openCreate()}
          >{t('planner.plan_empty_add', locale)}&nbsp;<span aria-hidden="true">→</span></button
        >
      {/if}
    </EmptyLine>
  {/if}
  <!-- THE DRAWER OPENS UNDER THE STRIP THAT NAMES IT — the queue line says
       `3 to decide · 1 urgent`, and what it names unfolds beneath both lines,
       above the controls. Not between them: the window line is a caption of
       the drawing, and a drawer opening through the middle of a caption
       would push half of it away from what it captions. -->
  {#if !errorMsg && !decisionsAbsent}
    <DecisionBand
      decisions={decisionVMs}
      concurrences={concurrenceVMs}
      open={decisionsOpen}
      onConfirm={(id) => $decideMutation.mutate({ id, status: 'confirmed' })}
      onJump={showDay}
      pendingId={decisionPendingId}
      {locale}
      {localeTag}
      id="cal-decisions"
    />
  {/if}

  <CalToolbar
    onReadMarks={() => (marksOpen = true)}
    {view}
    {laneAxis}
    {canBlackout}
    {locale}
    views={shows('planner', 'views', calm.on)}
    onSetView={chooseView}
    onSetLaneAxis={setLaneAxis}
    onCreate={canPlan ? () => openCreate() : undefined}
    onFeed={feedWorkspaces.length > 0 ? openFeed : undefined}
    onPolls={pollProjects.length > 0 ? openPolls : undefined}
    onBlackout={openBlackout}
    onCloseDay={closeDay}
    onStepBack={stepBack}
    onStepNext={stepNext}
    aside={view === 'agenda' ? foldAct : undefined}
    asideEnd="var(--agenda-measure)"
  />
  <!-- «Plegar» / «Abrir» (ADR-332 § 5): the Agenda folds into the route. Beside the drawing's
       words, ending where its column ends, not with the title's acts: at 390 those four would not fit. -->
  {#snippet foldAct()}
    <button
      type="button"
      class="cal__fold hit"
      data-testid="agenda-fold"
      aria-label={t(agendaFolded ? 'planner.agenda_unfold_label' : 'planner.agenda_fold_label', locale)}
      onclick={toggleFolded}>{t(agendaFolded ? 'planner.agenda_unfold' : 'planner.agenda_fold', locale)}</button
    >
  {/snippet}


  <!-- THE DAY OPENED IN PLACE (ADR-249, ADR-251): the Month (under its
       week) and the Agenda (where the day's row was) draw the same card. A
       tinted card without a border, white boxes inside, one line each; the
       hour strip only when two things or more have an hour. Tapping the
       date again folds it. -->
  {#snippet dayOpenCard(iso: string)}
    <!-- Another day of the same week changes in the same card: its content
         fades in, so the change is seen (Marco 25-11: «un poco de animación»). -->
    {#key iso}
    <div class="dayopen" data-testid="day-open" data-day={iso} in:fade={DAY_FADE}>
      <div class="dayopen__main">
      <div class="dayopen__head">
        <button
          type="button"
          class="dayopen__date"
          aria-expanded="true"
          onclick={() => openDayHere(iso)}
          >{formatDayLong(iso, localeTag)}</button
        >
        {#if canPlan}
          <button
            type="button"
            class="btn--secondary btn--xs dayopen__add"
            aria-label={t('planner.new_on', locale, { day: dayMonthLong(iso, localeTag) })}
            onclick={() => openCreate(iso)}>+</button
          >
        {/if}
      </div>
      {#each dayClashLines as c (c.key)}
        <p class="cal__clashline dayopen__clash">
          {c.body}{#each c.fixes as f (f.href)}{' · '}<a class="cal__clashfix" href={f.href}
              >{t('planner.clash_fix', locale, { name: f.name })} ›</a
            >{/each}
        </p>
      {/each}
      {#if dayThreads.length >= 2}
        <!-- On a phone the strip had ~110px for a whole day and its hours
             piled up (Neon B2): the boxes under it say every hour. -->
        <div class="dayopen__strip">
        <DayStrip
          threads={dayThreads}
          win={dayWin}
          now={dayNow}
          {kindLabel}
          stateLabel={boardSlipState}
          stateUrgent={(sl) => Boolean(sl.hold?.expires && sl.hold.expires <= todayIso)}
          stepLabel={(k) => t(`desk.anchor_${k === 'load_in' ? 'loadin' : k}`, locale)}
          hourLabel={(h) => {
            const hh = Math.floor(((h % 24) + 24) % 24);
            const mm = Math.round((h % 1) * 60);
            return mm ? `${hh}h${String(mm).padStart(2, '0')}` : `${hh}h`;
          }}
          emptyLabel={t('planner.day_empty', locale)}
          axisLabel={t('planner.day_axis', locale)}
          noCastWord={(voice) => t('planner.no_cast', locale, undefined, voice)}
          unplaced={[]}
          noHourWord={t('planner.no_hour', locale)}
        />
        </div>
      {/if}
      {#if dayOrders.length > 0}
        <div class="dayopen__boxes" data-testid="day-boxes">
          {#each dayBoxRows as r (r.o.id)}
            <DayBox
              compact
              href={r.o.href}
              project={marksInform(dayBoxRows.map((x) => x.o.project?.id)) ? r.o.project : null}
              what={r.what}
              at={r.at}
              noHourWord={t('planner.no_hour', locale)}
              sub={r.sub}
              guess={r.o.guess}
              band={r.band}
              clashes={r.clashes}
              done={r.done}
              faces={r.trip?.people ?? []}
            >{#if r.trip}{#each r.trip.legs as leg, li (li)}<TripLeg {leg} tz={r.o.tz} {viewerTz} {locale} />{/each}{/if}</DayBox
            >
          {/each}
        </div>
      {:else}
        <p class="dayopen__none">{t('planner.day_empty', locale)}</p>
      {/if}
      {#each dayAwayLines as a (a.key)}
        {#if a.blackoutId}
          <button
            type="button"
            class="away-line dayopen__away cal__away-door hit"
            class:away-line--tent={a.tentative}
            data-testid="day-away-edit"
            onclick={() => openEditBlackout(a.blackoutId!, a.subject)}
          >
            <span class="away-line__who">{a.who}</span>{' '}{a.rest}
          </button>
        {:else}
          <p class="away-line dayopen__away" class:away-line--tent={a.tentative}>
            <span class="away-line__who">{a.who}</span>{' '}{a.rest}
          </p>
        {/if}
      {/each}
      </div>
      <div class="dayopen__side">
      <DayFoot
        notes={dayNotes}
        canWrite={!dayNotesAbsent}
        onCreate={createDayNote}
        onDelete={deleteNote}
        next={[]}
        steps={stepVMsByDay.get(iso) ?? []}
        stepsWord={t('planner.steps', locale)}
        notesWord={t('planner.agenda_notes', locale)}
        nextWord={t('planner.day_next', locale)}
        emptyWord={t('planner.lid_empty', locale)}
        privateWord={t('planner.note_private', locale)}
        placeholder={t('planner.note_placeholder', locale)}
        deleteLabel={t('planner.note_delete', locale)}
      />
      </div>
    </div>
    {/key}
  {/snippet}

  {#if errorMsg}
    <!-- A FAILURE SAYS WHAT FAILED, IN OUR WORDS, AND OFFERS THE WAY BACK
         (diseño M11), in the dashboards' one voice (`.load-fail`, ADR-130 § 3).
         The server's text is not copy: the detail stays in Sentry. -->
    <p class="load-fail cal__fail" role="alert">
      <span>{t('planner.load_error', locale)}</span>
      <Button variant="secondary" size="xs" onclick={retryFailed}>{t('ui.retry', locale)}</Button>
    </p>
  {:else if view === 'season'}
    <SeasonRows
      model={seasonModel}
      {loading}
      {locale}
      onMonth={(m) => {
        ym = m;
        openMonthsAt(m);
        setView('month');
      }}
      onDay={showDay}
    />
  {:else if view === 'day'}
    <!-- A CLASH IS ABOUT WHAT IS *IN* THE DAY, so it goes above the drawing:
         a rule on two rows says THAT they relate, never why — the why is a
         sentence, and it belongs with the two things it is about. -->
    {#if dayClashLines.length > 0}
      <div class="cal__aways">
        {#each dayClashLines as c (c.key)}
          <p class="cal__clashline">
            {c.body}{#each c.fixes as f (f.href)}{' · '}<a class="cal__clashfix" href={f.href}
                >{t('planner.clash_fix', locale, { name: f.name })} ›</a
              >{/each}
          </p>
        {/each}
      </div>
    {/if}
    <DayStrip
      threads={dayThreads}
      win={dayWin}
      now={dayNow}
      {kindLabel}
      stateLabel={boardSlipState}
      stateUrgent={(sl) => Boolean(sl.hold?.expires && sl.hold.expires <= todayIso)}
      stepLabel={(k) => t(`desk.anchor_${k === 'load_in' ? 'loadin' : k}`, locale)}
      hourLabel={(h) => {
        // The house register («22h30», «10h») — the day's hour must read
        // exactly as the agenda's, or the two drawings drift by a colon.
        const hh = Math.floor(((h % 24) + 24) % 24);
        const mm = Math.round((h % 1) * 60);
        return mm ? `${hh}h${String(mm).padStart(2, '0')}` : `${hh}h`;
      }}
      emptyLabel={t('planner.day_empty', locale)}
      axisLabel={t('planner.day_axis', locale)}
      noCastWord={(voice) => t('planner.no_cast', locale, undefined, voice)}
      unplaced={dayUnplaced}
      noHourWord={t('planner.no_hour', locale)}
    />
    <!-- THE DAY IN WORDS, ONE THING AT A TIME (ADR-090 P3). The strip draws
         the shape; the running order under it says the hours and lets them
         be written, on the day. A name on the lid only when the day holds
         more than one order: with one, the strip above already says whose. -->
    <!-- THE DAY IS ALWAYS THE SAME (ADR-247): one box per thing, by hour,
         that opens its pase. The detail and the editing live in the pase. -->
    {#if dayOrders.length > 0}
      <section class="dayboxes" data-testid="day-boxes" aria-label={t('planner.day_lines_aria', locale)}>
        {#if dayFilters}
          <div class="dayboxes__filters" role="group" aria-label={t('planner.day_filter_aria', locale)}>
            {#each ['all', 'need', 'mine'] as const as f (f)}
              <button
                type="button"
                class="btn--secondary btn--xs dayboxes__filter"
                aria-pressed={dayFilter === f}
                onclick={() => (dayFilter = f)}>{t(`planner.day_filter_${f}`, locale)}</button
              >
            {/each}
          </div>
        {/if}
        {#each dayBoxes as r (r.o.id)}
          <DayBox
            href={r.o.href}
            project={marksInform(dayBoxes.map((x) => x.o.project?.id)) ? r.o.project : null}
            what={r.what}
            at={r.at}
            noHourWord={t('planner.no_hour', locale)}
            sub={r.sub}
            guess={r.o.guess}
            band={r.band}
            clashes={r.clashes}
            done={r.done}
            faces={r.trip?.people ?? []}
          >{#if r.trip}{#each r.trip.legs as leg, li (li)}<TripLeg {leg} tz={r.o.tz} {viewerTz} {locale} />{/each}{/if}</DayBox
          >
        {:else}
          <p class="dayboxes__none">{t('planner.day_filter_none', locale)}</p>
        {/each}
      </section>
    {/if}
    <!-- THE ABSENCE IS THE DAY'S FOOTING (Marco, 2026-08-10). Above the
         drawing it floated on its own, far from anything, and Marco could
         not read it: «no acabamos de ver bien el mensaje, quizás ponerlo más
         cerca del título de las notas». Down here it does what it does in
         the other two views — the diary sets it on the day's floor, the
         board on the lane's — and it lands against the notes' rule, which
         gives it something to be next to. -->
    {#if dayAwayLines.length > 0}
      <div class="cal__dayaway">
        {#each dayAwayLines as a (a.key)}
          {#if a.blackoutId}
            <button
              type="button"
              class="away-line cal__away-door hit"
              class:away-line--tent={a.tentative}
              data-testid="day-away-edit"
              onclick={() => openEditBlackout(a.blackoutId!, a.subject)}
            >
              <span class="away-line__who">{a.who}</span>{' '}{a.rest}
            </button>
          {:else}
            <p class="away-line" class:away-line--tent={a.tentative}>
              <span class="away-line__who">{a.who}</span>{' '}{a.rest}
            </p>
          {/if}
        {/each}
      </div>
    {/if}
    <DayFoot
      notes={dayNotes}
      canWrite={!dayNotesAbsent}
      onCreate={createDayNote}
      onDelete={deleteNote}
      next={dayNextVMs}
      steps={stepVMsByDay.get(selectedDay) ?? []}
      stepsWord={t('planner.steps', locale)}
      notesWord={t('planner.agenda_notes', locale)}
      nextWord={t('planner.day_next', locale)}
      emptyWord={t('planner.lid_empty', locale)}
      privateWord={t('planner.note_private', locale)}
      placeholder={t('planner.note_placeholder', locale)}
      deleteLabel={t('planner.note_delete', locale)}
    />
  {:else if view === 'month'}
    <MonthGrid
      rows={gridWeeks}
      shownMonth={ym}
      gaps={monthGaps}
      onReachEnd={growMonths}
      onReachStart={prependMonth}
      earlierLabel={t('planner.agenda_earlier', locale)}
      {onMonthShown}
      performances={shownPerfs}
      dates={shownDates}
      {tourLines}
      {loading}
      onDayCreate={canPlan ? (iso) => openCreate(iso) : undefined}
      onDayOpen={openDayHere}
      dayBody={dayOpenCard}
      pick={openDay}
      onPick={(iso) => {
        if (openDay === iso) return;
        openDay = iso;
        syncUrl('replace');
      }}
      blackouts={blackoutVMs}
      {clashesByDay}
      showAbsences={whoOut}
      closedWord={t('planner.bar_closed', locale)}
      closedShortWord={t('planner.bar_closed_short', locale)}
      moreAbsentLabel={(n) => t('planner.bar_more_absent', locale, { n })}
      locale={localeTag}
      dateKindLabel={kindLabel}
      openDayLabel={(iso) => t('planner.open_day', locale, { day: spokenDay(iso) })}
      tourWord={t('planner.bar_tour', locale)}
    />
  {:else if view === 'agenda'}
    <AgendaList
      days={agendaDays}
      performances={shownPerfs}
      dates={shownDates}
      workspaceSlug={defaultWorkspaceSlug}
      {loading}
      blackouts={blackoutVMs}
      showAbsences={whoOut && shows('planner', 'blackouts', calm.on)}
      {clashesByDay}
      {tourLines}
      me={myPersonId}
      {todayIso}
      locale={localeTag}
      dateKindLabel={kindLabel}
      statusLabel={agendaStatusLabel}
      emptyLabel={t('planner.empty_month', locale)}
      noHourWord={t('planner.no_hour', locale)}
      gaps={agendaGaps}
      missingOf={agendaMissing}
      stepsFoldLabel={(n) => `${n === 1 ? t('planner.steps_one', locale) : t('planner.steps_n', locale, { n })} ›`}
      onReachEnd={probePlanAhead}
      onReachStart={agendaFromIso <= agendaFloorIso || pastExhausted ? undefined : loadAllEarlier}
      earlierLabel={t('planner.agenda_earlier', locale)}
      loadingLabel={t('planner.agenda_loading', locale)}
      noEarlierLabel={agendaFromIso <= agendaFloorIso || pastExhausted
        ? t('planner.agenda_no_earlier', locale)
        : undefined}
      onPlanEnds={probePlanAhead}
      endLabel={agendaExhausted ? t('planner.agenda_end_n', locale, { n: AGENDA_FLOOR }) : undefined}
      endBeyond={agendaExhausted && farNext
        ? {
            label: t('planner.agenda_beyond', locale, { day: localeDayMonthNear(farNext, todayIso, localeTag) }),
            onGo: () => {
              if (farNext) openDayHere(farNext);
            },
          }
        : undefined}
      onDayOpen={openDayHere}
      {openDay}
      dayBody={dayOpenCard}
      onDateOpen={openDate}
      folded={agendaFolded}
      stepsByDay={shows('planner', 'margin', calm.on) ? stepVMsByDay : undefined}
      notesByDay={shows('planner', 'margin', calm.on) ? noteCountByDay : undefined}
    />
  {:else}
    <!-- The Board (ADR-094/ADR-095) — one grid, the Slip in its cells; the
         strip scrolls sideways inside itself, never the page. -->
    <CarrilsStrip
      axis={laneAxis}
      columns={boardWordedColumns}
      groups={boardBase.groups}
      cells={boardDrawnCells}
      countCells={boardBase.cells}
      awayRuns={boardAwayRuns}
      clashes={boardClashes}
      axisWord={t(`planner.lanes_${laneAxis}`, locale)}
      todayWord={t('planner.today', locale)}
      weekdayWord={(iso) => localeWeekdayShort(iso, localeTag)}
      monthWord={boardMonthWord}
      laneTallyText={boardLaneTallyText}
      emptyLanesWord={(n, open) => t(`planner.board_empty_lanes${open ? '_hide' : ''}${n === 1 ? '_one' : ''}`, locale, { n })}
      groupTallyText={boardGroupTallyText}
      sharedWord={t('planner.board_shared', locale)}
      teamWord={t('planner.board_team', locale)}
      noCastWord={(projectId) =>
        t('planner.no_cast', locale, undefined, voiceFor(projectId ? projectById.get(projectId)?.workspace_id : null))}
      guestWord={t('planner.board_guest', locale)}
      awayWord={t('planner.band_away', locale)}
      tourWord={t('planner.band_tour', locale)}
      untilLabel={(iso) => t('planner.band_until', locale, { day: localeDayMonth(iso, localeTag) })}
      emptyLabel={t('planner.empty_month', locale)}
      createLabel={(iso) => t('planner.new_on', locale, { day: dayMonthLong(iso, localeTag) })}
      clashDayLabel={(iso) => t('planner.conn_jump', locale, { day: Number(iso.slice(8, 10)) })}
      {kindLabel}
      stateLabel={boardSlipState}
      stateUrgent={(sl) => Boolean(sl.hold?.expires && sl.hold.expires <= todayIso)}
      onDayCreate={canPlan ? openBoardCreate : undefined}
      onClashDay={openClashDay}
      onDateOpen={openBoardDate}
      nowMinutes={boardNowMinutes}
      onReachEnd={probePlanAhead}
      shut={boardShut}
      {loading}
    />
  {/if}
</section>


<FeedDialog bind:open={feedOpen} workspaces={feedWorkspaces} />
<EditAvailabilityDialog bind:open={editBlackoutOpen} block={editingBlackout} subjectLabel={editingBlackoutSubject} />
{#if pollsDialog.component}
  {@const PollsDialog = pollsDialog.component}
  <PollsDialog
    bind:open={pollsOpen}
    workspaceIds={pollWorkspaceIds}
    projectIds={pollProjectIds}
    projects={pollProjects}
    {canPlan}
    busyDays={pollBusyDays}
  />
{/if}

<style>
  /* EL TÍTULO DEL DÍA ES UNA PUERTA, y no debe parecer otra cosa que el
     título. Hereda la tipografía entera —`LensTitle` aplica sus reglas dentro—
     y solo añade el subrayado al pasar, el MISMO que el número del día en el
     mes: dos sitios, un tratamiento, un significado. */
  /* THE HEAD AS DRAWN (ADR-209, 16-11): the month upright, its year small in
     mono, and a strong rule under the row instead of the hairline. */
  .cal :global(.lenshead__titlerow) {
    border-block-end-color: var(--text-color);
  }
  /* THE MONTH'S STRIP: the title row sticks under the frame, and the
     weekday axis under it (MonthGrid, at `--month-axis-top`). Its air above
     is lent and paid back, so at rest nothing moves. The bar of views scrolls
     away here, and with no stacking of its own it passes under the strip. */
  /* Calm (S8, ADR-283): the Agenda alone, at the reading measure, centred,
     as every lens draws its block of now. */
  .cal--calm :global(.ag) {
    inline-size: 100%;
    max-inline-size: var(--calm-measure);
    margin-inline: auto;
  }
  .cal--pinned {
    /* A hairline under the bar's foot, which paints over it: edge to edge,
       the columns showed through the sub-pixel seam (Marco, 17-11). */
    --pin-top: calc(var(--header-height) - var(--line-hairline));
  }
  .cal--pinned :global(.lenshead) {
    position: sticky;
    inset-block-start: var(--pin-top);
    z-index: calc(var(--z-sticky) - 1);
    margin-block-start: calc(-1 * var(--space-s));
    padding-block-start: var(--space-s);
    background: var(--bg);
  }
  .cal--pinned :global(.cal__toolbar) {
    position: relative;
    inset-block-start: 0;
    z-index: auto;
  }
  /* The screen's title is the serif italic, here too (S6, Neon M2); the year
     beside it stays a datum, upright mono. */
  .cal__month {
    font-style: italic;
  }
  .cal__yr {
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    font-style: normal;
    letter-spacing: var(--tracking-l);
    color: var(--text-muted);
  }
  /* On a phone the year of now goes unsaid (21-11): beside «Who's out» and
     «Go to today» it fell to a second line, the head grew 28 px and the bar
     of views jumped between the Agenda and the Month. Another year is said. */
  @media (max-width: 47.999rem) {
    .cal__yr--now {
      display: none;
    }
  }
  /* «Plegar» wears the title's acts' drawing; its own class keeps `.cal__now` the one «Ir a hoy». */
  .cal__now,
  .cal__fold {
    padding: var(--space-2xs) var(--space-m);
    border: var(--line-hairline) solid var(--border-color-dark);
    border-radius: var(--btn-border-radius);
    background: none;
    color: var(--text-muted);
    font-family: var(--font-sans);
    font-size: var(--text-s);
    font-style: normal;
    line-height: 1.1;
    cursor: pointer;
  }
  .cal__now:hover,
  .cal__fold:hover {
    color: var(--text-color);
  }
  /* Three acts on a phone's title row («Quién falta» in the Month and the
     Agenda, ADR-332 § 6): narrower, so they fit at 390 (the 44 px reach is `.hit`'s). */
  @media (max-width: 47.999rem) {
    .cal__now,
    .cal__fold {
      padding-inline: var(--space-xs);
    }
    /* …and closer together, so the last ends on the rule's edge (revisión 218, 12). */
    .cal__now + .cal__now {
      margin-inline-start: calc(var(--space-xs) - var(--space-s));
    }
  }
  /* «Quién falta» on: dark, so the layer is seen to be on (the drawing). */
  .cal__whoout[aria-pressed='true'] {
    background: var(--text-color);
    border-color: var(--text-color);
    color: var(--bg);
  }
  .cal__daytitle {
    margin: 0;
    padding: 0;
    border: 0;
    background: none;
    font: inherit;
    color: inherit;
    letter-spacing: inherit;
    cursor: pointer;
    text-decoration: none;
    transition: opacity var(--duration-fast);
  }
  .cal__daytitle:hover {
    opacity: 0.72;
  }
  .cal__daytitle:focus-visible {
    outline: var(--focus-width) solid var(--focus-color);
    outline-offset: 3px;
    border-radius: var(--radius-xs);
  }
  /* En el layout (si no, `showPicker()` no tiene dónde abrirse) y fuera de la
     vista. `display:none` lo mataría; `visibility:hidden` también. */
  .cal__daypick {
    position: absolute;
    inline-size: var(--line-hairline);
    block-size: var(--line-hairline);
    padding: 0;
    border: 0;
    opacity: 0;
    pointer-events: none;
  }

  @layer components {
    .cal {
      /* ── THE REPORT'S OWN SCALE, NAMED ─────────────────────────────
         The house pattern for a drawing's own measurements is a NAMED LOCAL
         (`--eyebrow-tracking`, `--cal-wk-gutter`), not a number dropped into
         a declaration. The global tokens are for what the whole app shares —
         space, colour, the reading scale — and these four are this page's.

         The two sizes were fixed px (11 and 9.5) so the `·` grid would not
         slide with the viewport; since ADR-145 (fase 2) they are the scale's,
         because a ruler of its own was one more style on every screen: the
         queue at the label step, the window at the margin voice, and on a
         phone both meet at 11. */
      --meta-line: var(--text-xs); /* the queue — mono read as WORDS, so short tracking */
      --meta-caption: var(--text-2xs); /* the window — a field you consult, so wide */
      --meta-track-line: 0.055em;
      --meta-track-caption: 0.13em;

      display: flex;
      flex-direction: column;
      gap: var(--space-m);
    }

    /* BAND 3 · the machine. Mono in caps at the margin voice (`--text-2xs`) —
       one of the three scales the head runs on (window serif · view serif ·
       meta mono). */
    .cal__meta {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: var(--space-2xs) var(--space-s);
      margin: 0 0 var(--space-s);
      font-family: var(--font-mono);
      /* The caption size is the band's floor: the queue line steps UP from it,
         nothing steps down. Named on `.cal__facts`, which is the block both
         lines belong to. */
      font-size: var(--meta-caption);
      letter-spacing: var(--meta-track-caption);
      text-transform: uppercase;
      color: var(--text-faint);
    }
    /* ── THE FACTS ARE ONE BLOCK ──────────────────────────────────────
       `.cal` is a flex column with a `--space-m` gap, so title, queue, window
       and controls were four bands at the same interval: nothing grouped with
       anything. Wrapping the two lines makes them ONE child of that gap — the
       air between them is 7px and the whole gap goes BELOW, where it belongs,
       because the cut that matters is facts | controls and not line | line.

       The rule is what closes the block. It is the line that was missing:
       without it the pair ends in air and the controls underneath look like
       a third band of the same list. */
    .cal__facts {
      /* ── THE REPORT'S OWN SCALE, NAMED ─────────────────────────────
         The house pattern for a drawing's own measurements is a NAMED LOCAL
         (`--eyebrow-tracking`, `--cal-wk-gutter`), not a number dropped into
         a declaration. The global tokens are for what the whole app shares —
         space, colour, the reading scale — and these four are this band's. */
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
    }
    /* The Day's two lines keep the rule that closes them; the status line of
       the three drawings sits straight on the bar, as drawn. */
    .cal__facts--day {
      padding-block-end: var(--space-s);
      border-block-end: var(--line-hairline) solid var(--border-color-light);
    }
    .cal__facts .cal__meta {
      margin: 0;
    }
    /* The queue with nothing to say goes (ADR-167 § 2). The window line
       stays in every view and keeps one line of height even when it is empty
       (a Day with nothing on it), so the tabs below never move (nota a
       ADR-167, 2026-11-02). */
    .cal__facts .cal__meta--queue:not(:has(*)) {
      display: none;
    }
    .cal__meta--window {
      min-block-size: 1lh;
    }
    /* TWO LINES, TWO REGISTERS — and this is the step I claimed and did not
       make: both lines were 9.5px, 0.1em and the same faint ink, so the cut
       read as a badly-wrapped paragraph. The pair now DESCENDS with the head
       (42px serif → 11 → 9.5) instead of repeating: the queue is bigger, its
       tracking is short because it is read as words, and it is one ink up. */
    .cal__meta--queue {
      font-size: var(--meta-line);
      letter-spacing: var(--meta-track-line);
      color: var(--text-muted);
    }
    /* The window line is a CAPTION of the drawing: smallest, widest tracking,
       faintest — a field you consult, not one you read. Its numbers keep the
       one step of ink the strip gives them (`.cal__stat b`), because a census
       is scanned by its digits. */
    /* The window rule above only holds its place: the caption IS the base,
       and the queue is the one that steps up from it. */
    .cal__meta :global(.cal__stat) {
      white-space: nowrap;
    }
    /* A soft part is a PHRASE («solo lo confirmado; las opciones esperan fuera
       de calma»), not a figure and its word: at 390 it is wider than the line,
       and kept whole it pushed the page sideways. It still takes a line of its
       own first (the flex wrap); only a phrase longer than the line breaks. */
    .cal__meta :global(.cal__stat--soft) {
      white-space: normal;
      min-inline-size: 0;
      overflow-wrap: anywhere;
    }
    /* Each part is its own nowrap unit, and the `·` is inserted BETWEEN them —
       so a part that drops (no trips, no urgent) takes its separator with it. */
    .cal__meta :global(.cal__stat + .cal__stat)::before {
      content: '·';
      margin-inline-end: var(--space-s);
      color: var(--border-color-dark);
    }
    .cal__meta :global(.cal__stat b) {
      font-weight: 400;
      color: var(--text-muted);
    }

    /* The masthead (title + switcher + stats) is now the shared LensHeader
       (global .lenshead* classes). Only the stat-item styling stays here. */
    .cal__stat b {
      font-family: var(--font-mono);
      font-weight: 500;
      font-variant-numeric: tabular-nums;
      color: var(--text-color);
      margin-inline-end: var(--space-2xs);
    }
    /* The stat "per decidir" — the one red figure; a jump, not a decoration. */
    .cal__stat-chev {
      font-style: normal;
      margin-inline-start: var(--space-xs);
      font-size: var(--text-2xs);
      vertical-align: 1px;
    }
    .cal__stat--decide {
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      letter-spacing: var(--mono-letter-spacing-loose);
      text-transform: uppercase;
      color: var(--signal-urgent-strong);
      background: none;
      border: none;
      padding: 0;
      cursor: pointer;
      border-block-end: var(--line-hairline) solid color-mix(in oklch, var(--signal-urgent) 40%, transparent);
      transition: color var(--transition), border-color var(--transition);
    }
    .cal__stat--decide:hover {
      color: var(--signal-urgent-strong);
      border-color: var(--signal-urgent);
    }

    /* The absence's line is `.away-line` (styles/absence.css) and its
       sentence is $lib/away — it used to be a copy of the diary's, one that
       had already lost the italic that says «not settled» AND the verb. */
    .cal__aways {
      margin-block-end: var(--space-s);
    }
    /* THE AIR IS ALL ON ONE SIDE. Centred between the drawing and the foot
       band, the line belonged to neither and read as floating — which is
       what Marco could not see. Pushed off the drawing and set down almost
       on the NOTES rule, it becomes the band's first line. */
    /* THE DAY IS ALWAYS THE SAME (ADR-247): the boxes, 380 px, no wider. */
    /* THE OPEN DAY (ADR-249): the tinted card of «Waiting for you». */
    @media (max-width: 47.999rem) {
      .dayopen__strip {
        display: none;
      }
    }
    .dayopen {
      display: grid;
      gap: var(--space-xs);
      padding: var(--space-s);
      border-radius: var(--radius-l);
      background: var(--bg-box);
    }
    .dayopen__main,
    .dayopen__side {
      display: grid;
      gap: var(--space-xs);
      align-content: start;
      min-inline-size: 0;
    }
    @media (min-width: 48rem) {
      /* ONE CARD IN BOTH DRAWINGS: the whole width, the day's things on the
         left and its notes and steps on the right (ADR-252 in the Agenda;
         ADR-253 in the Month too, Marco 25-11: «esta misma vista de que a la
         derecha están las notas, puede servir el calendario así»). In the
         Month it sits a little in from the week's edges. */
      .dayopen {
        grid-template-columns: minmax(0, 1fr) minmax(0, 20rem);
        column-gap: var(--space-l);
        align-items: start;
      }
      :global(.cal__pick--open) .dayopen {
        margin-inline: var(--space-s);
      }
    }
    .dayopen__head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-s);
    }
    .dayopen__date {
      padding: 0;
      border: 0;
      background: none;
      color: var(--text-color);
      font-family: var(--font-display);
      font-size: var(--text-l);
      font-style: italic;
      text-align: start;
      cursor: pointer;
    }
    .dayopen__add {
      min-inline-size: var(--touch-target);
    }
    .dayopen__boxes {
      display: grid;
      gap: var(--space-xs);
    }
    .dayopen__none {
      margin: 0;
      color: var(--text-muted);
      font-size: var(--text-s);
    }
    .dayopen__clash,
    .dayopen__away {
      margin: 0;
    }
    .dayboxes {
      display: grid;
      gap: var(--space-xs);
      max-inline-size: var(--pass-width);
      margin-block-start: var(--space-m);
    }
    .dayboxes__filters {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-xs);
      margin-block-end: var(--space-2xs);
    }
    .dayboxes__filter[aria-pressed='true'] {
      --btn-border-color: var(--text-color);
      --btn-text-color: var(--text-color);
    }
    .dayboxes__none {
      margin: 0;
      color: var(--text-muted);
    }
    .cal__dayaway {
      margin-block: var(--space-l) 0;
      padding-block-end: var(--space-2xs);
      display: grid;
      justify-items: start;
      gap: var(--space-2xs);
    }
    .cal__away-door {
      appearance: none;
      padding: var(--space-2xs) var(--space-xs);
      margin-inline: calc(-1 * var(--space-xs));
      border: 0;
      border-radius: var(--btn-border-radius);
      background: none;
      font: inherit;
      text-align: start;
      cursor: pointer;
      transition: background var(--transition), color var(--transition);
    }
    .cal__away-door:hover {
      background: var(--bg-hover);
      color: var(--heading-color);
    }
    /* Red is conflict, and only conflict. */
    .cal__clashline {
      margin: 0;
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      letter-spacing: var(--tracking-m);
      color: var(--signal-clash);
    }

    .cal__clashfix {
      color: inherit;
    }
    .cal__fail {
      padding-block: var(--space-l);
    }
  }
</style>

<!-- READING THE MARKS — the grammar of all four drawings, said once, in the
     head's overflow. It used to sit at the foot of the month, which is three
     screens down: the place nobody who needs teaching ever reaches. -->
<Dialog bind:open={marksOpen} title={t('planner.read_marks', locale)} size="s">
  <CalLegend
    confirmedLabel={t('planner.marks_firm', locale)}
    holdLabel={t('planner.marks_held', locale)}
    clashLabel={t('planner.marks_clash', locale)}
  />
</Dialog>
