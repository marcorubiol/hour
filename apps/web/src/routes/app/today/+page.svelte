<script module lang="ts">
  // Module-level pending delete timers so navigating away from Hoy never fires
  // DELETE before the 5s «Deshacer» toast window expires (P1-6 / P1-7).
  const pendingTaskRemovals = new Map<string, ReturnType<typeof setTimeout>>();
  const pendingNoteRemovals = new Map<string, ReturnType<typeof setTimeout>>();
</script>

<script lang="ts">
  /**
   * HOY (ADR-117; redrawn by ADR-202 and ADR-203, tareas 144 y 145): three
   * blocks in a fixed order, the same on every width.
   *
   *   1 · El día        the one filled piece, the agenda inside it ($lib/day-agenda)
   *   2 · Lo que viene  day tiles, two weeks or ten at most; a strip on a phone ($lib/hoy comingTiles)
   *   3 · Te espera     one pill per kind, the rows of most weight ($lib/desk-feed rankWaiting)
   *
   * On a desktop «Ha cambiado» (since your last visit, $lib/desk-bands) and
   * «La temporada» (one door per lens) stay (ADR-202 § 15); on a phone they
   * leave (§ 1). Ahora is no longer a screen: on a gig day the piece opens
   * with what it showed (§ 5), and `?mode=ahora` lands here.
   *
   * Calm (ADR-139 § 5, ADR-203 § 5, `$lib/calm`) keeps the day, what comes
   * and the pills, without rows. Each block loads and fails on its own.
   *
   * EVERYTHING FOLLOWS THE SCOPE (ADR-202 § 13), the day and what comes too;
   * a notice never does (§ 14). The math is pure and tested in $lib; this
   * file fetches, scopes and hands down. Queries share their keys with the
   * lenses they summarise (Books, Conversations, the thread feed, the rail):
   * one cache.
   */
  import { docTitle } from '$lib/doc-title';
  import { createMutation, createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { tick } from 'svelte';
  import { fetchJSON, mutateJSON, ApiError } from '$lib/api';
  import { addToast } from '$lib/components/Toast.svelte';
  import { lazy } from '$lib/lazy.svelte';
  import { scopeDoor } from '$lib/scope-door';
  import LensHeader from '$lib/components/LensHeader.svelte';
  import FirstVisitCard from '$lib/components/FirstVisitCard.svelte';
  import StartList from '$lib/components/desk/StartList.svelte';
  import { startTarget, type StartPhase } from '$lib/first-day';
  import DeskDay from '$lib/components/desk/DeskDay.svelte';
  import { TOUR_REACH, tourBolosToClose, tourDayShown, tourMarks, tourStrip, type TourLine, type TourStripDay } from '$lib/tour-strip';
  import { seasonRecord, seasonRecordDue, seasonToRecord } from '$lib/season-record';
  import { peekHref } from '$lib/peek';
  import DeskComing from '$lib/components/desk/DeskComing.svelte';
  import DeskWaiting from '$lib/components/desk/DeskWaiting.svelte';
  import type { UnplacedNote } from '$lib/components/desk/DeskUnplaced.svelte';
  import LateNoticeBand from '$lib/components/desk/LateNoticeBand.svelte';
  import { booksHref } from '$lib/bolo-pick';
  import { COMING_COUNT_CAP, comingLimit, comingOpen, comingTiles, composerSpace, hollowCount, nextAfterToday, outsideToday, piecePerformance, scopePulseInput, bolosToClose, CLOSE_BOLO_DAYS, tomorrowInPiece, visibleComingTiles, waitingRowCount, workQuiet } from '$lib/hoy';
  import { MediaQuery } from 'svelte/reactivity';
  import { MOBILE_QUERY, WIDE_QUERY } from '$lib/breakpoints';
  import { goto } from '$app/navigation';
  import { accentVarFor } from '$lib/utils/accent';
  import { spaceName } from '$lib/utils/identity';
  import { appLocale, LOCALE_TAG, t, tradeFor } from '$lib/i18n';
  import { dualTime, hourMark, localeDayMonth, localeWeekdayShort, viewerTimeZone, formatDay, formatMoment } from '$lib/datetime';
  import { setCommitment } from '$lib/commitments';
  import { plusDays } from '$lib/set-aside';
  import { operativeDay, type Stay } from '$lib/stay';
  import { dayKeyInTz, plannerDayHref } from '$lib/planner';
  import { page } from '$app/state';
  import { usePins } from '$lib/stores/pins.svelte';
  import { useCalm } from '$lib/stores/calm.svelte';
  import { buildLineIndex, buildProjectIndex, resolveScope, workspacesOnScreen, type NavWorkspace, type RawLine } from '$lib/nav';
  import { readPreparation } from '$lib/preparation';
  import { workspacesQueryOptions, activeProjectsQueryOptions, allLinesQueryOptions, meQueryOptions } from '$lib/nav-queries';
  import { moneyAccessAnyQueryOptions, scopeBolosQueryOptions } from '$lib/bolo-queries';
  import { conversationAccessQueryOptions } from '$lib/conversation-access';
  import { TEAM, chipHref, otherTagsName, scopeTags } from '$lib/conversation-tags';
  import { chatLine } from '$lib/chat-row';
  import type { ConversationItem } from '$lib/conversation';
  import { conversationTagsQueryOptions } from '$lib/conversation-tags-query';
  import { lensOn } from '$lib/lenses.svelte';
  import { taskWorkspaces } from '$lib/workspace-role';
  import type { Relation } from '$lib/conversation-relation';
  import { taskProjectId, type TaskItem, type TasksCache, type TaskTarget } from '$lib/task';
  import {
    buildDeskFeed,
    chaseHrefs,
    laterSummary,
    overviewReplies,
    rankWaiting,
    type DeskCalendarAlertInput,
    type DeskCalendarProposalInput,
    type DeskConvInput,
    type DeskConvocationInput,
    type DeskDecisionInput,
    type DeskItem,
    type DeskOption,
  } from '$lib/desk-feed';
  import { homeWorkspace } from '$lib/workspace-role';
  import { clockText, dayOf } from '$lib/running-order';
  import { dueOption, type Decision } from '$lib/planner';
  import { invalidatePerformanceFeeds } from '$lib/plan-create';
  import {
    changedBandLoading,
    changesSince,
    elapsedSince,
    paymentNews,
    paymentsSinceEarlier,
    plannerDoor,
    sinceInstant,
    type RecordedPayment,
  } from '$lib/desk-bands';
  import { shows } from '$lib/calm';
  import CalmLine from '$lib/components/CalmLine.svelte';
  import { blockDrawn } from '$lib/dashboard-blocks';
  import { daysAgoLabel } from '$lib/conversation';
  import { upcoming } from '$lib/pulse';
  import { asideUntil, splitWaiting } from '$lib/set-aside';
  import { ensureSetAside, putAside, setAside } from '$lib/set-aside.svelte';
  import { agendaDay, agendaPoints, dayAgenda, theirTrips } from '$lib/day-agenda';
  import { createPulseFeeds, pulseSlipContext } from '$lib/pulse-feeds.svelte';
  import { perfDayKey, perfWorkspaceId, type DateEvent, type PerformanceEvent, type SlipKind } from '$lib/month-events';
  import { clashesInSeason, seasonWindow } from '$lib/season';
  import { createPlannerEngine } from '$lib/planner-engine.svelte';
  import { seasonAvailabilityQueryOptions } from '$lib/planner-feeds.svelte';
  import { currentSeason, seasonLabel as seasonLabelLong } from '$lib/season-year';
  import { screenSeasonStart, seasonStarts } from '$lib/season-start.svelte';
  import {
    conversationOverviewQueryOptions,
    lastMailoutQueryOptions,
    waitingConversationsQueryOptions,
    waitingTasksQueryOptions,
  } from '$lib/waiting-feeds';
  import { boardUnread, type BoardView, type ThreadFeedView } from '$lib/threads';
  import { restoredFromDevice } from '$lib/offline';
  import { queueableMutateJSON } from '$lib/offline';
  import { bootDone } from '$lib/boot';
  import { markHoyContent } from '$lib/vitals';
  import {
    boloCredits,
    boloMoney,
    invoicesByBolo,
    fmtCurrency,
    isContracted,
    moneyPosition,
    observedPayerTermsDays,
    type InvoicingMode,
    type MoneyContext,
    type MoneyInvoiceItem,
  } from '$lib/money';

  type Conversation = {
    id: string;
    workspace_id: string;
    relation: Relation;
    next_action_at: string | null;
    next_action_note: string | null;
    custom_fields: Record<string, unknown> | null;
    person: { full_name: string | null; organization_name: string | null; slug: string | null } | null;
    project: { id: string; slug: string; name: string } | null;
  };

  const pins = usePins();
  const calm = useCalm();
  const queryClient = useQueryClient();
  // «Reintentar» on any band: read again exactly what failed, nothing else.
  const retryFailed = () => void queryClient.refetchQueries({ predicate: (q) => q.state.status === 'error' });
  const locale = appLocale();
  const viewerTz = viewerTimeZone();

  // Tick on the minute so buckets roll over at midnight (shell-clock idiom).
  let clockNow = $state(new Date());
  $effect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const step = () => {
      timer = setTimeout(() => {
        clockNow = new Date();
        step();
      }, 60_000 - (Date.now() % 60_000));
    };
    step();
    return () => clearTimeout(timer);
  });
  let today = $derived(dayKeyInTz(clockNow.toISOString(), viewerTz));

  const money = (n: number, cur: string | null) => fmtCurrency(n, cur, locale);

  // ── «Since your last visit»: per device, in this browser (Phase 0: one
  //    device is enough). Read once on arrival; written on the way out, so a
  //    reload does not wipe what you have not looked at yet. ──────────────
  const VISIT_KEY = 'zerotour.desk.last-visit';
  function readVisit(): string | null {
    try {
      return localStorage.getItem(VISIT_KEY);
    } catch {
      return null;
    }
  }
  const lastVisit = readVisit();
  const since = sinceInstant(lastVisit, new Date());
  // A visit counts once «Ha cambiado» has finished loading on desktop (even if
  // 0 changes arrived): on mobile, in calm mode, or while loading/errored,
  // leaving keeps the previous last-visit timestamp so nothing unseen is lost.
  let shown = false;
  $effect(() => {
    if (!phone.current && shows('desk', 'changed', calm.on) && !changedLoading && !changedErrored) shown = true;
  });
  $effect(() => {
    const save = () => {
      if (!shown) return;
      try {
        localStorage.setItem(VISIT_KEY, new Date().toISOString());
      } catch {
        /* private window: «since» falls back to a week */
      }
    };
    const onHide = () => {
      if (document.visibilityState === 'hidden') save();
    };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      save();
    };
  });
  const sinceLabel = formatMoment(new Date(since).toISOString(), viewerTimeZone(), LOCALE_TAG[locale]);

  // ── Containers and scope ──────────────────────────────────────────────
  const workspacesQuery = createQuery(workspacesQueryOptions());
  const projectsQuery = createQuery(activeProjectsQueryOptions());
  const linesQuery = createQuery(allLinesQueryOptions());
  let workspaces = $derived<NavWorkspace[]>($workspacesQuery.data?.items ?? []);
  let workspaceSlug = $derived(workspaces[0]?.slug ?? '');
  let workspaceSlugById = $derived(new Map(workspaces.map((w) => [w.id, w.slug])));
  let projectIndex = $derived(buildProjectIndex(workspaces, $projectsQuery.data?.items ?? []));
  let lineIndex = $derived(buildLineIndex(workspaces, ($linesQuery.data?.items as RawLine[]) ?? []));
  let scope = $derived(resolveScope(pins.pins, workspaces, lineIndex, projectIndex));
  let scopedProjectIds = $derived(new Set(scope.projectIds));
  let scopeUnresolved = $derived(
    (pins.lineIds().length > 0 && scope.lines.length !== pins.lineIds().length) ||
      (pins.projectIds().length > 0 && scope.projects.length !== pins.projectIds().length),
  );
  let filterIds = $derived({ projectIds: scope.projectIds, workspaceIds: scope.workspaceIds });
  let lineIds = $derived(scope.lines.map((l) => l.id));
  const byProject = (pid: string | null | undefined, wsId?: string | null) => {
    if (scope.isEmpty) return true;
    if (wsId && scope.workspaceIds.includes(wsId)) return true;
    return !!pid && scopedProjectIds.has(pid);
  };
  function feedParams(k: { projectIds: string[]; workspaceIds: string[] }, extra: Record<string, string> = {}): string {
    const p = new URLSearchParams(extra);
    if (k.projectIds.length > 0) p.set('project_ids', k.projectIds.join(','));
    if (k.workspaceIds.length > 0) p.set('workspace_ids', k.workspaceIds.join(','));
    return p.toString();
  }

  // ── The day and what comes: the rail's feeds, the rail's answer ────────
  const feeds = createPulseFeeds(() => today);
  /**
   * THE SCOPE NARROWS THE DAY TOO (ADR-202 § 13, tarea 145; it did not,
   * ADR-096 § 5): the pulse's rows are read unscoped and narrowed here, so
   * the line under the piece counts what of yours today stays out (§ 14,
   * ADR-203 § 8) from the difference, with no second read.
   */
  let rawPulseInput = $derived({ performances: feeds.performances, dates: feeds.dates, viewerTz, axis: feeds.axis, me: feeds.personId });
  let pulseInput = $derived(scopeUnresolved ? { ...rawPulseInput, performances: [], dates: [] } : scopePulseInput(rawPulseInput, scope));
  /**
   * The day as an agenda inside the piece, what is on now opened as its
   * headline (ADR-150): today while anything of it is on or ahead, and only
   * today (ADR-153). Then «Coming up», the days after it (ADR-202 § 6). The
   * pulse's own rows and order (`upcoming`), so the piece, the tiles and the
   * rail never disagree. An option to decide keeps its tile and its «?» even
   * when «Te espera» asks it too (ADR-203 § 10, amends ADR-154 § 4). On a
   * phone, three tiles and the Planner card; on a wide desktop, five and the
   * card (ADR-250); the narrower desktop column keeps ten (ADR-205).
   */
  let coming = $derived(upcoming(pulseInput, clockNow, 40));
  // `phone` is declared further down: read it inside the closure.
  /** Each project's preparation list (ADR-221), from the projects already read. */
  let preparationByProject = $derived(
    new Map(($projectsQuery.data?.items ?? []).map((p) => [p.id, readPreparation(p.preparation)] as const)),
  );
  const listOf = (projectId: string) => preparationByProject.get(projectId);
  // Every tile of the two weeks counts what is open (ADR-227), however many
  // things they hold (`coming` stops at 40, a day of fifteen shows passes it).
  // The pulse's order is not the days' (zones, a trip sorted by a later
  // stage), so the walk cannot stop at a day: a wide cap, and `comingTiles`
  // keeps the window. Ten are drawn, five beside the Planner card on a wide
  // desktop (`comingLimit`, ADR-298). `phone`/`wide` are declared further down.
  let allTiles = $derived.by(() => comingTiles(upcoming(pulseInput, clockNow, COMING_COUNT_CAP), today, Infinity, listOf));
  let tilesOpen = $derived(comingOpen(allTiles));
  /* H5 (ADR-270): when today's piece already says «Mañana» (not when stepping
     onto a future tour day), tomorrow's tile is not drawn a second time. */
  let tiles = $derived.by(() => {
    const inPiece = !shownDay && tomorrowInPiece(agenda, nextThing, today);
    const shown = visibleComingTiles(
      allTiles.filter((tl) => !(inPiece && tl.day === plusDays(today, 1))),
      comingLimit(phone.current ? 'phone' : wide.current ? 'wide' : 'column', lensOn('planner')),
      phone.current || wide.current ? tilesOpen.urgentDay : null,
    );
    return shown;
  });
  // «Tu hora» (ADR-234): whose the viewer is, to know when a list names them.
  const meQuery = createQuery(meQueryOptions());
  let me = $derived($meQuery.data?.person_id ?? null);
  let nextThing = $derived(nextAfterToday(coming, today));
  /* THE HOLLOW PIECE COUNTS THE DAYS (tarea 208): what is open before the
     next thing, said in the piece; amber only as «Lo que viene» would be. */
  let comingDots = $derived(shows('desk', 'coming_missing', calm.on) && !workQuiet(clockNow, viewerTz));
  let hollow = $derived(
    nextThing ? hollowCount(nextThing, today, allTiles, { urgentDay: comingDots ? tilesOpen.urgentDay : null, open: comingDots, listOf }) : null,
  );
  // Nothing within two weeks: one sentence names what comes (ADR-149).
  // Checked against `allTiles` so suppressing tomorrow's tile never falsely claims «Nada hasta…».
  let farNext = $derived(allTiles.length === 0 ? nextThing : null);
  let agendaOn = $derived(agendaDay(pulseInput, clockNow));
  let agenda = $derived(agendaOn ? dayAgenda(pulseInput, agendaOn, clockNow) : null);
  let todayPoints = $derived(agendaPoints(pulseInput, today));
  /* Today whole, gone by or not: the sentence on changing zone reads it
     (tarea 211), also on a day that is only the trip. */
  let todayAll = $derived(todayPoints.length > 0 ? dayAgenda(pulseInput, today, clockNow) : null);
  /* DE NOCHE, MAÑANA EN GRANDE (tarea 209): the night lasts the operative
     night (review of 02-12): until 5h it is still the day of the show. The
     pulse reads performances from today, so after midnight yesterday's are
     read on their own (a small read, only between 0h and 5h). */
  let nightDay = $derived(operativeDay(clockNow, viewerTz));
  let pastMidnight = $derived(nightDay !== today);
  const nightBeforeQuery = createQuery(
    ownedStore(() => ({
      queryKey: ['night-before-performances', nightDay] as const,
      enabled: pastMidnight && !scopeUnresolved,
      staleTime: 30 * 60_000,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<{ items: PerformanceEvent[] }>(`/api/performances?status=any&from=${nightDay}&to=${nightDay}&limit=50&rosters=1`, signal),
    })),
  );
  let nightDone = $derived.by(() => {
    if (!pastMidnight) return todayAll;
    const before = scopePulseInput({ ...rawPulseInput, performances: $nightBeforeQuery.data?.items ?? [] }, scope).performances;
    const input = { ...pulseInput, performances: [...before, ...pulseInput.performances] };
    return agendaPoints(input, nightDay).length > 0 ? dayAgenda(input, nightDay, clockNow) : null;
  });
  let nightNext = $derived(dayAgenda(pulseInput, plusDays(nightDay, 1), clockNow));
  /** Tomorrow's calendar day, for the weather once today is done (216): after midnight `nightNext` is today. */
  let tomorrowAll = $derived(pastMidnight ? dayAgenda(pulseInput, plusDays(today, 1), clockNow) : nightNext);
  /** Today's trips that are not yours (ADR-256): one quiet line in the piece. */
  let alsoToday = $derived(theirTrips(pulseInput, today));
  /* THE HOTEL AS DATA (H2, ADR-270): stays across the tour window (14 days back
     and ahead) so both today's card and any tour day stepped onto in TourStrip
     show their hotel and keep tour continuity. */
  const staysQuery = createQuery(
    ownedStore(() => ({
      queryKey: ['stays', 'hoy', today, workspaces.map((w) => w.id).join(',')] as const,
      enabled: workspaces.length > 0,
      staleTime: 5 * 60_000,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<{ items: Stay[] }>(
          `/api/stays?workspace_ids=${workspaces.map((w) => w.id).join(',')}&from=${plusDays(today, -13)}&to=${plusDays(today, 14)}`,
          signal,
        ),
    })),
  );
  let hoyStays = $derived.by(() => {
    const notMine = new Set(alsoToday.map((d) => d.id));
    return ($staysQuery.data?.items ?? []).filter(
      (s) => (!s.date_id || !notMine.has(s.date_id)) && (scope.isEmpty || scopedProjectIds.has(s.project_id) || scope.workspaceIds.includes(s.workspace_id)),
    );
  });

  // 163 fase 3 · «Sin colocar»: loose private notes saved with on_day = null.
  const unplacedQuery = createQuery(
    ownedStore(() => ({
      queryKey: ['notes', 'unplaced'] as const,
      enabled: lensOn('planner'),
      staleTime: 60_000,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<{ items: UnplacedNote[] }>('/api/notes?unplaced=1', signal).catch(() => ({ items: [] })),
    })),
  );
  let removingNotes = $state(new Set<string>(pendingNoteRemovals.keys()));
  let placedNotes = $state(new Set<string>());
  let unplacedNotes = $derived(
    ($unplacedQuery.data?.items ?? []).filter(
      (n) => !removingNotes.has(n.id) && !placedNotes.has(n.id) && byProject(n.project_id, n.workspace_id),
    ),
  );
  let unplacedBusyId = $state<string | null>(null);
  let workspaceNameById = $derived(new Map(workspaces.map((w) => [w.id, spaceName(w.name)])));
  const unplacedSpaceLabel = (wsId: string) => (scope.isEmpty && workspaces.length > 1 ? (workspaceNameById.get(wsId) ?? null) : null);

  async function placeUnplacedNote(id: string, day: string) {
    unplacedBusyId = id;
    try {
      const res = await queueableMutateJSON('PATCH', `/api/notes/${encodeURIComponent(id)}`, { on_day: day });
      if (res.queued) {
        placedNotes = new Set(placedNotes).add(id);
        addToast({ tone: 'info', message: t('offline.queued_toast', locale) });
        return;
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['notes', 'unplaced'] }),
        queryClient.invalidateQueries({ queryKey: ['planner-agenda-notes'] }),
        queryClient.invalidateQueries({ queryKey: ['planner-day-notes'] }),
      ]);
      addToast({
        tone: 'success',
        message: t('desk.unplaced_placed', locale),
        action: { label: t('ui.open', locale), run: () => void goto(plannerDayHref('day', day)) },
      });
    } catch (err) {
      addToast({ tone: 'danger', message: err instanceof Error ? err.message : t('planner.note_save_error', locale) });
    } finally {
      unplacedBusyId = null;
    }
  }

  function removeUnplacedNote(id: string) {
    removingNotes = new Set(removingNotes).add(id);
    pendingNoteRemovals.set(
      id,
      setTimeout(() => {
        pendingNoteRemovals.delete(id);
        void mutateJSON('DELETE', `/api/notes/${encodeURIComponent(id)}`)
          .then(() => {
            void queryClient.invalidateQueries({ queryKey: ['notes', 'unplaced'] });
          })
          .catch((err) => {
            addToast({
              tone: 'danger',
              message: err instanceof Error ? err.message : t('planner.note_save_error', locale),
            });
            void queryClient.invalidateQueries({ queryKey: ['notes', 'unplaced'] });
          })
          .finally(() => {
            removingNotes.delete(id);
            removingNotes = new Set(removingNotes);
          });
      }, UNDO_MS),
    );
    addToast({
      tone: 'info',
      message: t('desk.unplaced_deleted', locale),
      duration: UNDO_MS,
      action: {
        label: t('desk.undo', locale),
        run: () => {
          clearTimeout(pendingNoteRemovals.get(id));
          pendingNoteRemovals.delete(id);
          removingNotes.delete(id);
          removingNotes = new Set(removingNotes);
          void queryClient.invalidateQueries({ queryKey: ['notes', 'unplaced'] });
        },
      },
    });
  }
  /* LA GIRA EN HOY (tarea 184): inside a tour, a strip of its days above the
     piece («día 3 de 5») and a step onto a day to come; outside one, null and
     nothing drawn. The pulse reads performances from today on (its dates
     already reach two weeks back), so the performances already lived of the
     tour are read two weeks back (`today − 14`, TOUR_REACH) when today or
     tomorrow has something, and once the feeds settle otherwise: the day
     after a tour (213b) has nothing of its own, and only the days lived say
     a tour ended yesterday. With rosters: the person axis needs them. */
  let tourNear = $derived(todayPoints.length > 0 || agendaPoints(pulseInput, plusDays(today, 1)).length > 0);
  const tourPastQuery = createQuery(
    ownedStore(() => ({
      queryKey: ['tour-past-performances', today] as const,
      enabled: (tourNear || feeds.settled) && !scopeUnresolved,
      staleTime: 30 * 60_000,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<{ items: PerformanceEvent[] }>(
          `/api/performances?status=any&from=${plusDays(today, -TOUR_REACH)}&to=${plusDays(today, -1)}&limit=200&rosters=1`,
          signal,
        ),
    })),
  );
  let tourLines = $derived<TourLine[]>(lineIndex.filter((l) => l.kind === 'tour').map((l) => ({ id: l.id, name: l.name, projectId: l.projectId })));
  /** The day of the tour the piece shows instead of today; null is today. */
  let selectedTourDay = $state<string | null>(null);
  let tour = $derived.by(() => {
    if (scopeUnresolved || !feeds.settled) return null;
    const pastScoped = scopePulseInput({ ...rawPulseInput, performances: $tourPastQuery.data?.items ?? [], dates: [] }, scope);
    const { marks, names } = tourMarks(
      { ...pulseInput, performances: [...pastScoped.performances, ...pulseInput.performances] },
      { tourLines, stays: hoyStays },
    );
    // Until 5h the night is yesterday's: a tour does not close at midnight.
    return tourStrip(marks, today, selectedTourDay, names, operativeDay(clockNow, viewerTz));
  });
  /* «Última de la gira» (tarea 212): a tour that goes on past what the
     strip draws has no last day among them. */
  let tourLastDays = $derived(tour && !tour.beyond ? tour.days : null);
  /** A day to come steps the piece when it has something to draw; else its day sheet opens. */
  const tourSteps = (d: TourStripDay) => d.isToday || (!d.past && agendaPoints(pulseInput, d.iso).length > 0);
  let shownDay = $derived.by(() => {
    const d = tourDayShown(tour, selectedTourDay);
    return d && agendaPoints(pulseInput, d).length > 0 ? d : null;
  });
  // Reset stale tour day selection if scope changes or the picked day leaves the tour.
  $effect(() => {
    if (feeds.settled && !scopeUnresolved && selectedTourDay && !shownDay) {
      selectedTourDay = null;
    }
  });
  /* The day shown, drawn by the same piece: its agenda on the viewer's real
     clock (what comes is counted from now), its own trips that are not
     yours, and its own hotel and board unread badge. */
  let shownAgenda = $derived(shownDay ? dayAgenda(pulseInput, shownDay, clockNow) : null);
  let shownAlso = $derived(shownDay ? theirTrips(pulseInput, shownDay) : []);
  /* The hollow piece is drawn and names what comes: «Lo que viene» does not
     name it again (17) nor say its amber twice. */
  let hollowSays = $derived(!shownDay && !agenda && Boolean(hollow));
  // The line of what the scope leaves out takes the scope off (ADR-202 § 14):
  // the frame's field owns clearing it, the line borrows its door.
  const door = scopeDoor();
  /** «1 más hoy fuera de MaMeMi»: what of yours today the scope leaves out. */
  let outsideLine = $derived.by(() => {
    if (scope.isEmpty || scopeUnresolved || !feeds.axisSettled) return null;
    const n = outsideToday(rawPulseInput, scope, today);
    if (n === 0) return null;
    const names = [
      ...workspaces.filter((w) => scope.workspaceIds.includes(w.id)).map((w) => spaceName(w.name)),
      ...scope.projects.map((p) => p.name),
      ...scope.lines.map((l) => l.name),
    ];
    return t(n === 1 ? 'desk.outside_one' : 'desk.outside_many', locale, { n, scope: names.join(', ') });
  });
  /** The performance the active card's actions are about (today or stepped tour day). */
  let activeAgenda = $derived(shownAgenda ?? agenda);
  let cardPerformanceId = $derived(activeAgenda ? (piecePerformance(activeAgenda)?.ref.id ?? '') : '');
  const kindLabel = (kind: SlipKind) => t(`planner.kind_${kind}`, locale);
  let slipCtx = $derived(pulseSlipContext(feeds.workspaces, viewerTz, kindLabel));

  // ── Ahora is no longer a screen (ADR-202 § 5, ADR-203 § 7): a link or a
  //    bookmark with `?mode=ahora` lands on Hoy, whose piece is that day.
  $effect(() => {
    if (page.url.searchParams.get('mode') !== 'ahora') return;
    const u = new URL(page.url);
    u.searchParams.delete('mode');
    void goto(`${u.pathname}${u.search}`, { replaceState: true, noScroll: true, keepFocus: true });
  });

  // Phone: Hoy is three blocks; «Ha cambiado» and «La temporada» stay on a
  // desktop only (ADR-202 § 1 and § 15), so their code loads only off mobile.
  const phone = new MediaQuery(MOBILE_QUERY, false);
  const deskChangedComp = lazy(() => import('$lib/components/desk/DeskChanged.svelte'));
  const deskSeasonComp = lazy(() => import('$lib/components/desk/DeskSeason.svelte'));
  const tourStripComp = lazy(() => import('$lib/components/desk/TourStrip.svelte'));
  const closeBoloComp = lazy(() => import('$lib/components/desk/DeskCloseBolo.svelte'));
  const unplacedComp = lazy(() => import('$lib/components/desk/DeskUnplaced.svelte'));
  $effect(() => {
    if (!phone.current) {
      void deskChangedComp.load();
      void deskSeasonComp.load();
    }
  });
  $effect(() => {
    if (tour) void tourStripComp.load();
  });
  $effect(() => {
    if (closeBolo?.bolo.project && closeBolo.money.fee !== null) void closeBoloComp.load();
  });
  $effect(() => {
    if (!calm.on && unplacedNotes.length > 0) void unplacedComp.load();
  });
  /** From 64rem the Desk is the pass's grid: the day at the left, the reading column at the right. */
  const wide = new MediaQuery(WIDE_QUERY, false);
  // What changed and the season sit under the pass only beside it (wide, not calm).
  let besidePass = $derived(wide.current && !calm.on);
  // «Tablón · N nuevos» (plan 2026-10-22 § 3.3): the card's performance's
  // board, under the record's own key, so opening it costs nothing more.
  // The signal that was missing on the day of the show; no mail, no push.
  let nextPerformanceId = $derived(cardPerformanceId);
  const nextBoardQuery = createQuery(
    ownedStore(() => ({
      queryKey: ['bolo-board', nextPerformanceId] as const,
      enabled: Boolean(nextPerformanceId),
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<BoardView>(`/api/boards/${nextPerformanceId}`, signal),
    })),
  );
  let nextBoardNew = $derived(nextPerformanceId ? boardUnread($nextBoardQuery.data) : 0);

  // ── Band 2 · Te espera ─────────────────────────────────────────────────
  // The reads of «Te espera», shared with the Planner's margin (ADR-138 § 6).
  const conversationsQuery = createQuery(waitingConversationsQueryOptions());
  const tasksQuery = createQuery(waitingTasksQueryOptions());

  // Money: the Books keys and URLs, so the Desk and Cuentas share one cache.
  // Only an explicit «yes» to read:money opens it: without it, no trace. A
  // space that does not use Cuentas (ADR-132) leaves no trace either.
  const accessQuery = createQuery(moneyAccessAnyQueryOptions());
  let readMoney = $derived($accessQuery.data?.read_money === true && lensOn('books'));
  const invoicesQuery = createQuery(
    ownedStore(() => ({
      queryKey: ['invoices', { p: filterIds.projectIds, w: filterIds.workspaceIds }] as const,
      enabled: readMoney && !scopeUnresolved,
      retry: false,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        // Same URL as Cuentas (`limit=200`): one cache key, one answer.
        fetchJSON<{ items: MoneyInvoiceItem[] }>(`/api/invoices?${feedParams(filterIds, { limit: '200' })}`, signal),
    })),
  );
  const bolosQuery = createQuery(
    ownedStore(() => ({ ...scopeBolosQueryOptions(filterIds, readMoney && !scopeUnresolved), retry: false })),
  );

  let conversations = $derived(($conversationsQuery.data?.items ?? []) as Conversation[]);
  let tasks = $derived<TaskItem[]>($tasksQuery.data?.items ?? []);
  let invoices = $derived<MoneyInvoiceItem[]>(readMoney ? ($invoicesQuery.data?.items ?? []) : []);
  let scopedConversations = $derived(conversations.filter((e) => byProject(e.project?.id, e.workspace_id)));
  let scopedTasks = $derived(
    tasks.filter((tk) => !removing.has(tk.id) && byProject(taskProjectId(tk), tk.workspace_id)),
  );
  let scopedPerfs = $derived(feeds.performances.filter((p) => byProject(p.project?.id, perfWorkspaceId(p) ?? undefined)));
  let scopedDates = $derived(feeds.dates.filter((d) => byProject(d.project?.id, d.project?.workspace_id)));

  // The Conversations overview: its «te toca» replies wait in band 2, its
  // «caliente» feeds band 3 and its figures the door (one cache with the lens).
  // Conversations exists for whoever reads them somewhere (ADR-124), the
  // LensSwitcher's own flag: only an explicit «no» hides the door.
  const convAccessQuery = createQuery(conversationAccessQueryOptions());
  // And only where the space uses the lens (ADR-132): off, its calls, replies,
  // movement and door leave the Desk with it.
  let readConversations = $derived($convAccessQuery.data?.read !== false && lensOn('conversations'));
  // ONE COUNT (S12, Neon B1): the phone reads the overview too. Deriving
  // «te toca» from the lean list missed its bolos, so a deal already closed
  // or paid came back as a reply owed (8 on the phone, 6 on the desktop).
  // «Ha cambiado» and «La temporada» stay hidden on a phone.
  const overviewQuery = createQuery(
    ownedStore(() => conversationOverviewQueryOptions(filterIds, lineIds, !scopeUnresolved && readConversations)),
  );
  let overview = $derived(readConversations && !phone.current ? ($overviewQuery.data ?? null) : null);
  // The last mailout, its own read (2026-10-24): a band with other news does
  // not wait for it (it joins them when it lands); one with none stays busy
  // until it answers, never «nothing new» before (`changedBandLoading`).
  const lastMailoutQuery = createQuery(
    ownedStore(() => lastMailoutQueryOptions(filterIds, !scopeUnresolved && readConversations && !phone.current)),
  );
  // Subscribed now (see `waitingLoading`): its readers sit behind `readConversations`.
  void $lastMailoutQuery;
  let lastMailout = $derived(readConversations ? ($lastMailoutQuery.data?.last_mailout ?? null) : null);
  let projectNameById = $derived(new Map(projectIndex.map((p) => [p.id, p.name])));
  // A reply from the press waits as one from a venue (ADR-138 fase 3); the
  // row says its tag when it is not Difusión.
  const tagsQuery = createQuery(ownedStore(() => conversationTagsQueryOptions(readConversations)));
  let tagNames = $derived(
    $tagsQuery.data
      ? scopeTags(
          $tagsQuery.data,
          // The spaces on screen, as the lens's chips speak for them.
          scope.isEmpty
            ? workspaces.map((w) => w.id)
            : [...new Set([...scope.workspaceIds, ...scope.projects.map((p) => p.workspaceId), ...scope.lines.map((l) => l.workspaceId)])],
        )
      : [],
  );
  // ONE COUNT (S12, `$lib/ours-to-answer`): every reply we owe, uncut, as
  // Conversations counts it; the panel's block of five was the third figure.
  let dueRowsForReplies = $derived(readConversations ? ($overviewQuery.data?.due.ours ?? []) : []);
  let replies = $derived(
    overviewReplies(dueRowsForReplies, workspaceSlugById, projectNameById, (keys) => otherTagsName(keys, tagNames, locale)),
  );

  // A document of a deal not yet confirmed is a quote, not a debt (ADR-123):
  // «te espera» leaves it out, as Cuentas and this page's own door do.
  let debtInvoices = $derived.by(() => {
    const statusById = new Map(($bolosQuery.data?.items ?? []).map((b) => [b.id, b.status]));
    return invoices.filter((inv) =>
      inv.lines.every((l) => !l.bolo_id || !statusById.has(l.bolo_id) || isContracted(statusById.get(l.bolo_id)!)),
    );
  });

  // ADR-241 Fases 2 & 4: paused external calendars + remote date-change proposals in «Te espera».
  type CalendarWaitingRes = {
    paused: Array<{ id: string; provider: 'icloud' | 'google'; account_email: string }>;
    proposals: Array<{
      id: string;
      date_id: string;
      proposed_starts_at: string;
      proposed_all_day: boolean;
      date_kind: string;
      date_title: string | null;
      workspace_id: string;
      project_id: string | null;
      project_name: string | null;
      workspace_timezone: string | null;
    }>;
  };
  const calendarWaitingQuery = createQuery({
    queryKey: ['calendar-waiting'] as const,
    retry: false,
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      fetchJSON<CalendarWaitingRes>('/api/calendar/waiting', signal).catch(() => ({ paused: [], proposals: [] })),
  });
  let calendarAlerts = $derived.by((): DeskCalendarAlertInput[] => {
    const paused = $calendarWaitingQuery.data?.paused ?? [];
    if (paused.length === 0) return [];
    const home = homeWorkspace(workspaces);
    const href = home ? `/app/${home.slug}/settings?section=calendar` : '/app/today';
    return [
      {
        id: paused[0].id,
        subject: t('calendar.paused_waiting', locale),
        href,
      },
    ];
  });
  let calendarProposals = $derived.by((): DeskCalendarProposalInput[] => {
    if (!lensOn('planner')) return [];
    return ($calendarWaitingQuery.data?.proposals ?? [])
      .filter((p) => byProject(p.project_id, p.workspace_id))
      .map((p) => {
        const tz = p.workspace_timezone || viewerTz;
        const day = p.proposed_all_day ? p.proposed_starts_at.slice(0, 10) : dayOf(p.proposed_starts_at, tz);
        const when = p.proposed_all_day
          ? localeDayMonth(day, LOCALE_TAG[locale])
          : `${localeDayMonth(day, LOCALE_TAG[locale])}, ${clockText(p.proposed_starts_at, tz)}`;
        const title = p.date_title || t(`perf.date_kind_${p.date_kind}`, locale);
        return {
          id: p.id,
          subject: t('calendar.proposal_subject', locale, { title, when }),
          projectId: p.project_id,
          projectName: p.project_name ?? '',
          workspaceId: p.workspace_id,
          href: plannerDayHref('day', day),
        };
      });
  });

  async function handleCalendarProposal(proposalId: string, action: 'apply' | 'dismiss') {
    try {
      await mutateJSON('POST', `/api/calendar/proposals/${proposalId}/${action}`);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['calendar-waiting'] }),
        queryClient.invalidateQueries({ queryKey: ['pulse-dates'] }),
        queryClient.invalidateQueries({ queryKey: ['planner-dates'] }),
      ]);
      addToast({
        tone: 'success',
        message: t(action === 'apply' ? 'calendar.proposal_applied' : 'calendar.proposal_dismissed', locale),
      });
    } catch (err) {
      addToast({
        tone: 'danger',
        title: t('desk.toast_change_failed', locale),
        message: err instanceof ApiError ? err.message : t('perf.unexpected', locale),
      });
    }
  }

  // «Ahora no» and the old (ADR-232): what the viewer set aside, and what has
  // waited more than a month, leave the feed before anything counts it.
  void ensureSetAside();
  let fullFeed = $derived(
    buildDeskFeed(
      {
        conversations: (readConversations ? scopedConversations : []) as DeskConvInput[],
        tasks: scopedTasks,
        invoices: readMoney && $invoicesQuery.isSuccess && $bolosQuery.isSuccess ? debtInvoices : undefined,
        invoiceCredits: boloCredits($bolosQuery.data?.items ?? [], invoicesByBolo(invoices)),
        chaseHrefs: chaseHrefs(invoices, $bolosQuery.data?.items ?? [], workspaceSlugById),
        showToday: scopedPerfs.some((p) => p.status !== 'cancelled' && perfDayKey(p) === today),
        replies,
        decisions: lensOn('planner') ? deskDecisions() : [],
        convocations: convocations(),
        calendarAlerts,
        calendarProposals,
      },
      clockNow,
      locale,
    ),
  );
  let split = $derived(splitWaiting(fullFeed, setAside.items, today));
  let feed = $derived(split.feed);
  let later = $derived(laterSummary(feed));

  async function setRowAside(item: DeskItem, until: string | null) {
    try {
      await putAside(item.id, until);
    } catch (err) {
      addToast({ tone: 'danger', title: t('desk.toast_change_failed', locale), message: err instanceof ApiError ? err.message : t('perf.unexpected', locale) });
      return;
    }
    if (!until) return;
    addToast({
      tone: 'info',
      message: t('desk.aside_done', locale, { name: item.subject }),
      duration: UNDO_MS,
      action: { label: t('desk.undo', locale), run: () => void setRowAside(item, null) },
    });
  }

  // Everything that waits, ranked: the pills count it all, the rows draw
  // its head (ADR-202 § 7): none in calm (ADR-203 § 5), five on a day with
  // nothing, three otherwise, a gig day included (ADR-238).
  let waiting = $derived(rankWaiting(feed, clockNow, { limit: Infinity }));
  let waitingRows = $derived(
    waitingRowCount({
      // From 22h to 8h the work folds as in calm (H5, review of 28-11): the
      // figures stay, a word opens them.
      calm: calm.on || workQuiet(clockNow, viewerTz),
      empty: todayPoints.length === 0,
    }),
  );

  // Every store read before any `||`: a `$query` only read past a pending one
  // is not subscribed yet, and a query nobody subscribes to does not fetch.
  // Short-circuited, `tasks` waited for `conversations` to come back (measured
  // 2026-10-24: 1.8 s later on every open).
  // HOY DOES NOT WAIT FOR «NOS TOCA» (30-11, ADR-315): the overview is the
  // slowest read of the open (1.2 to 1.4 s on a phone, the last of the
  // cascade). «Te espera» draws what it has and keeps the replies' place
  // (`repliesPending`, ghost rows) until they land.
  let waitingLoading = $derived.by(() => {
    const pending = [
      $conversationsQuery.isPending,
      $tasksQuery.isPending,
      $workspacesQuery.isPending,
      $accessQuery.isPending,
    ];
    return pending[0] || pending[1] || pending[2] || pending[3];
  });
  /* Only while it is really on its way: a read that is not running (off, or
     paused without a network) never keeps a ghost word in the head (the
     «3 decisiones · ▭» that did not go, 30-11). */
  let repliesPending = $derived.by(() => {
    const pending = $overviewQuery.isPending && $overviewQuery.fetchStatus === 'fetching';
    return readConversations && pending && !$overviewQuery.isError;
  });
  let waitingErrored = $derived($conversationsQuery.isError || $tasksQuery.isError);

  // ── Band 3 · Ha cambiado, and the Conversations door ───────────────────
  // The team's threads are the Equipo view of Conversations (ADR-134): with
  // the lens off, the Desk does not read them either (ADR-132 § 3). Not gated
  // by Converses: a thread is read by its own rule (ADR-106).
  let readTeam = $derived(lensOn('conversations'));
  const threadsQuery = createQuery(
    ownedStore(() => ({
      queryKey: ['thread-feed', filterIds.projectIds, filterIds.workspaceIds] as const,
      enabled: !scopeUnresolved && readTeam,
      staleTime: 0,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<ThreadFeedView>(`/api/threads?${feedParams(filterIds)}`, signal),
    })),
  );
  // On mobile «Ha cambiado» stays off-screen, so unread team threads surface as one quiet link.
  let mobileUnreadThreads = $derived(
    phone.current && readTeam ? ($threadsQuery.data?.threads ?? []).filter((th) => th.unread_count > 0).length : 0,
  );
  // «Cobrado»: payments someone else recorded since the last visit (ADR-133),
  // named by the deal through the Books feeds already in cache. Scoped like
  // them: a payment whose deal and invoice are both out of scope is not news here.
  const paymentsQuery = createQuery(
    ownedStore(() => ({
      queryKey: ['desk-payments', since, workspaces.map((w) => w.id)] as const,
      enabled: readMoney && workspaces.length > 0 && !phone.current,
      retry: false,
      placeholderData: () =>
        paymentsSinceEarlier(
          queryClient.getQueriesData<{ items: RecordedPayment[] }>({ queryKey: ['desk-payments'] }),
          since,
          workspaces.map((w) => w.id),
        ),
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<{ items: RecordedPayment[] }>(
          `/api/payments?${new URLSearchParams({ workspace_ids: workspaces.map((w) => w.id).join(','), recorded_since: since, others: '1', limit: '50' })}`,
          signal,
        ),
    })),
  );
  let projectWorkspaceById = $derived(new Map(projectIndex.map((p) => [p.id, p.workspaceId])));
  const inBoloScope = (b: { project?: { id: string; workspace_id: string } | null; line_id?: string | null }) => {
    if (scope.isEmpty) return true;
    if (b.project?.workspace_id && scope.workspaceIds.includes(b.project.workspace_id)) return true;
    if (b.project?.id && scope.projects.some((p) => p.id === b.project!.id)) return true;
    return Boolean(b.line_id && scope.lineIds.includes(b.line_id));
  };
  let scopedBolos = $derived(($bolosQuery.data?.items ?? []).filter(inBoloScope));
  let boloById = $derived(new Map(scopedBolos.map((b) => [b.id, b])));
  let paymentsNews = $derived.by(() => {
    if (!readMoney || !$paymentsQuery.isSuccess || !$bolosQuery.isSuccess || !$invoicesQuery.isSuccess) return [];
    const invoiceById = new Map(invoices.map((i) => [i.id, i]));
    const scoped = ($paymentsQuery.data?.items ?? []).filter(
      (p) => scope.isEmpty || (p.invoice_id && invoiceById.has(p.invoice_id)) || (p.bolo_id && boloById.has(p.bolo_id)),
    );
    return paymentNews(scoped, boloById, invoiceById);
  });
  // Bolo status transitions since last visit by someone else (ADR-133).
  type BoloChangeApiRow = {
    id: string;
    bolo_id: string;
    project_id: string;
    from_status: string;
    to_status: string;
    changed_at: string;
    bolo: { id: string; venue_name: string | null; city: string | null; project_id: string; project: { name: string | null } | null } | null;
  };
  const boloChangesQuery = createQuery(
    ownedStore(() => ({
      queryKey: ['desk-bolo-changes', since, workspaces.map((w) => w.id)] as const,
      enabled: readMoney && workspaces.length > 0 && !phone.current,
      retry: false,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<{ items: BoloChangeApiRow[] }>(
          `/api/money/bolos/changes?${new URLSearchParams({ workspace_ids: workspaces.map((w) => w.id).join(','), since, others: '1', limit: '20' })}`,
          signal,
        ),
    })),
  );
  let boloChangesNews = $derived.by(() => {
    if (!readMoney || !$boloChangesQuery.isSuccess) return [];
    return ($boloChangesQuery.data?.items ?? [])
      .filter(
        (r) =>
          scope.isEmpty ||
          boloById.has(r.bolo_id) ||
          (scope.lineIds.length === 0 && byProject(r.project_id, projectWorkspaceById.get(r.project_id))),
      )
      .map((r) => ({
        id: r.id,
        bolo_id: r.bolo_id,
        project_id: r.project_id,
        from_status: r.from_status,
        to_status: r.to_status,
        at: r.changed_at,
        venue_name: r.bolo?.venue_name ?? null,
        city: r.bolo?.city ?? null,
        project_name: r.bolo?.project?.name ?? null,
      }));
  });
  let changes = $derived(
    changesSince(
      {
        threads: readTeam ? ($threadsQuery.data?.threads ?? []) : [],
        hot: overview?.hot.rows ?? [],
        lastMailout,
        payments: paymentsNews,
        boloChanges: boloChangesNews,
      },
      since,
      clockNow,
      new Set(replies.map((r) => r.id)),
    ),
  );
  let changedErrored = $derived(
    (readConversations && ($overviewQuery.isError || $lastMailoutQuery.isError)) ||
      (readTeam && $threadsQuery.isError) ||
      (readMoney && ($paymentsQuery.isError || $boloChangesQuery.isError)),
  );
  let changedLoading = $derived.by(() => {
    // Read up front, as `waitingLoading` does: a store read only behind `||` is not subscribed.
    const overviewPending = $overviewQuery.isPending;
    const mailoutPending = $lastMailoutQuery.isPending;
    const threadsPending = $threadsQuery.isPending;
    const paymentsPending = $paymentsQuery.isPending;
    const boloChangesPending = $boloChangesQuery.isPending;
    return changedBandLoading({
      errored: changedErrored,
      pending: [
        readConversations && overviewPending,
        readTeam && threadsPending,
        readMoney && (paymentsPending || boloChangesPending),
      ],
      mailoutPending: readConversations && mailoutPending,
      hasChanges: changes.length > 0,
    });
  });
  // A band with nothing in it is not drawn (ADR-145 § 1). «Te espera» is
  // there while anything waits, or while its head carries Hoy's «+»
  // (ADR-203 § 1): then it says «Todo al día.» itself.
  let waitsState = $derived({
    count: feed.reduce((n, b) => n + b.runs.reduce((m, r) => m + r.items.length, 0), 0),
    loading: waitingLoading,
    errored: waitingErrored,
  });
  let changedState = $derived({ count: changes.length, loading: changedLoading, errored: changedErrored });
  // «Todo al día.» would lie while the start list lives (tarea 137, StartList).
  let startPhase = $state<StartPhase>('none');
  let startHolding = $state(false);
  let drawChanged = $derived(!phone.current && shows('desk', 'changed', calm.on) && blockDrawn(changedState));
  let quietLabel = $derived.by(() => {
    if (!lastVisit) return t('desk.changed_none_first', locale);
    const e = elapsedSince(since, clockNow);
    // Under an hour the minutes are noise: you were just here.
    if (e.unit === 'min') return t('desk.changed_none_recent', locale);
    const ago = e.unit === 'h' ? t('desk.ago_hours', locale, { n: e.n }) : daysAgoLabel(e.n, locale);
    return t('desk.changed_none', locale, { ago });
  });

  // ── Band 4 · La temporada ──────────────────────────────────────────────
  // The Planner's own engine over the pulse's rows: its census and its
  // «Choques» (`clashesInSeason`), the Season's rule, never a second one.
  // Its blocks are the Season's feed (same key): an absence clashes here
  // as it does there. Like the Season, nothing before today counts.
  let season = $derived(seasonWindow(today));
  const seasonBlocksQuery = createQuery(
    ownedStore(() => seasonAvailabilityQueryOptions(season.weeks[0][0], season.to, lensOn('planner') && !phone.current)),
  );
  let seasonBlocks = $derived($seasonBlocksQuery.data?.items ?? []);
  const engine = createPlannerEngine({
    scopedPerfs: () => scopedPerfs,
    scopedDates: () => scopedDates,
    rawPerfs: () => feeds.performances,
    rawDates: () => feeds.dates,
    allBlackouts: () => seasonBlocks,
    visibleBlackouts: () => [],
    window: () => ({ first: season.from, last: season.to, days: season.days }),
    decisionPerfs: () => scopedPerfs,
    viewerTz,
    // The engine reads its day once, as on the Planner (a reload rolls it).
    todayIso: dayKeyInTz(new Date().toISOString(), viewerTz),
  });
  // «Te espera» asks for the Planner's decisions too (ADR-149): two options on
  // one day, or one to let go. The same queue the Season lists, one engine.
  const sideName = (s: Decision['a']) => s.venue || s.city || s.project;
  const isOption = (status: string) => status !== 'confirmed';
  /** A performance's own page, which a lens opens as its vistazo (ADR-139 p1). */
  function performancePage(id: string): string | null {
    const p = scopedPerfs.find((x) => x.id === id);
    const ws = p && workspaceSlugById.get(perfWorkspaceId(p) ?? '');
    return p?.slug && ws ? `/app/${ws}/performance/${p.slug}` : null;
  }
  /**
   * «Te han convocado» (ADR-235): the next two weeks' performances whose list
   * of who goes names you, and you have not said «voy» nor «no puedo».
   */
  /* On the day of the performance it is no longer a question (ADR-256):
     today's calls are not asked, here nor in the piece. */
  function convocations(): DeskConvocationInput[] {
    if (!me) return [];
    const until = plusDays(today, 14);
    return scopedPerfs
      .filter((p) => {
        const day = perfDayKey(p);
        return (
          p.status !== 'cancelled' &&
          day > today &&
          day <= until &&
          (p.person_ids ?? []).includes(me!) &&
          !(p.commitments ?? []).some((c) => c.person_id === me)
        );
      })
      .map((p) => {
        const day = perfDayKey(p);
        const at = p.start_at ? hourMark(dualTime(p.start_at, p.venue?.timezone ?? null, viewerTz).primary) : null;
        const when = `${formatDay(day, { locale: locale })}${at ? `, ${at}` : ''}`;
        return {
          id: p.id,
          subject: `${p.city || p.venue_name || p.project?.name || ''} · ${when}`,
          projectId: p.project?.id ?? null,
          projectName: p.project?.name ?? '',
          workspaceId: perfWorkspaceId(p) ?? null,
          href: performancePage(p.id),
        };
      });
  }
  async function answer(item: DeskItem, state: 'going' | 'not_going') {
    if (!item.convocation || !me) return;
    try {
      await setCommitment(queryClient, 'performance', item.convocation, me, state);
    } catch (err) {
      addToast({ tone: 'danger', title: t('desk.toast_change_failed', locale), message: err instanceof ApiError ? err.message : t('perf.unexpected', locale) });
    }
  }
  function deskDecisions(): DeskDecisionInput[] {
    const notice = new Map(scopedPerfs.map((p) => [p.id, p.hold_notice_days]));
    return engine.decisionQueue.decisions.map((d) => {
      // A release: `loose` is the open option, `kept` the confirmed one.
      const flip = d.kind === 'release' && isOption(d.a.status);
      const kept = flip ? d.b : d.a;
      const loose = flip ? d.a : d.b;
      return {
        id: d.id,
        day: d.day,
        decideBy: d.decideBy,
        kind: d.kind,
        a: sideName(kept),
        b: sideName(loose),
        projectName: d.a.project === d.b.project ? d.a.project : `${d.a.project} · ${d.b.project}`,
        // «decidir»: the option that falls due first, in its vistazo; «liberar»
        // is answered on the row, the Planner its fallback (ADR-165).
        href:
          (d.kind === 'choose' ? performancePage(dueOption(d, (id) => notice.get(id)).id) : null) ??
          plannerDayHref('day', d.day),
        option: d.kind === 'release' ? { id: loose.id, status: loose.status } : null,
      };
    });
  }

  // ── «Liberar» on a release row (ADR-165 § 1; only that verb, ADR-167 § 1):
  //    the record's own write (a status PATCH), with «Deshacer» instead of a
  //    question, as the bulk actions. The undo puts back the status it had.
  let deciding = $state<string | null>(null);
  async function setOptionStatus(id: string, status: string) {
    await mutateJSON('PATCH', `/api/performances/${id}`, { status });
    await Promise.all([invalidatePerformanceFeeds(queryClient), queryClient.invalidateQueries({ queryKey: ['performance'] })]);
  }
  async function decide(item: DeskItem) {
    const option: DeskOption | null = item.option;
    if (!option || deciding) return;
    deciding = item.id;
    try {
      await setOptionStatus(option.id, 'cancelled');
      addToast({
        tone: 'success',
        message: t('desk.decision_released', locale, { name: item.subject }),
        // Time to read it and reach «Deshacer».
        duration: 8000,
        action: {
          label: t('ui.undo', locale),
          run: () =>
            void setOptionStatus(option.id, option.status).then(
              () => addToast({ tone: 'info', message: t('ui.undone', locale) }),
              (err: unknown) =>
                addToast({ tone: 'danger', title: t('ui.not_undone', locale), message: err instanceof ApiError ? err.message : t('perf.unexpected', locale) }),
            ),
        },
      });
    } catch (err) {
      addToast({ tone: 'danger', title: t('desk.toast_change_failed', locale), message: err instanceof ApiError ? err.message : t('perf.unexpected', locale) });
    } finally {
      deciding = null;
    }
  }
  let plannerFig = $derived(
    feeds.settled && !$seasonBlocksQuery.isPending
      ? plannerDoor(
          {
            confirmed: engine.stats.confirmed,
            holds: engine.stats.holds,
            clashes: clashesInSeason(engine.conflicts, engine.eventDayById, engine.decisionQueue.decisions, season)
              .length,
          },
          { dates: scopedDates, viewerTz },
          season,
        )
      : null,
  );
  let convFig = $derived(
    overview ? { holds: overview.season.bolos.option, live: overview.live, due: overview.due.count } : null,
  );
  let moneyFig = $derived.by(() => {
    if (!$bolosQuery.isSuccess || !$invoicesQuery.isSuccess) return null;
    const bolos = scopedBolos;
    const modeById = new Map(
      workspaces.map((w) => [w.id, ((w as NavWorkspace & { invoicing_mode?: string }).invoicing_mode ?? 'legal') as InvoicingMode]),
    );
    const positions = moneyPosition(
      bolos,
      {
        invoicesByBolo: invoicesByBolo(invoices),
        termsByPayer: observedPayerTermsDays(invoices, invoices.flatMap((i) => i.payments)),
        modeOf: (b) => modeById.get(b.project?.workspace_id ?? '') ?? 'legal',
        today: clockNow,
        seasonStarts: seasonStarts(),
      },
      currentSeason(clockNow, screenSeasonStart()).year,
    );
    const pos = positions.find((p) => p.currency === 'EUR') ?? positions[0];
    if (!pos) return { owed: money(0, 'EUR'), overdue: money(0, 'EUR'), overdueCount: 0, nothingOwed: true };
    // Other currencies ride behind the main one («60 € + 3.000 US$»): never summed, never hidden.
    const others = positions.filter((p) => p !== pos);
    const withOthers = (main: number, pick: (p: (typeof positions)[number]) => number) =>
      [money(main, pos.currency), ...others.filter((p) => pick(p) > 0).map((p) => money(pick(p), p.currency))].join(' + ');
    return {
      owed: withOthers(pos.owed, (p) => p.owed),
      overdue: withOthers(pos.overdue, (p) => p.overdue),
      overdueCount: positions.reduce((n, p) => n + p.overdueCount, 0),
      nothingOwed: positions.every((p) => p.owed === 0),
    };
  });
  /* «CERRAR EL BOLO» (G6, ADR-270): the day after, the latest bolo still to
     invoice, with its expenses counted (one more read, only then). Quiet in
     calm mode and after-hours (`workQuiet`), and never without `readMoney`. */
  let closeCtx = $derived.by((): MoneyContext => {
    const modeById = new Map(
      workspaces.map((w) => [w.id, ((w as NavWorkspace & { invoicing_mode?: string }).invoicing_mode ?? 'legal') as InvoicingMode]),
    );
    return {
      invoicesByBolo: invoicesByBolo(invoices),
      termsByPayer: observedPayerTermsDays(invoices, invoices.flatMap((i) => i.payments)),
      modeOf: (b) => modeById.get(b.project?.workspace_id ?? '') ?? 'legal',
      today: clockNow,
      seasonStarts: seasonStarts(),
    };
  });
  /* 213b · a closed tour's door: its bolos still to invoice, in Cuentas.
     Quiet like «cerrar el bolo»: in calm mode and after hours, nothing. */
  let tourDoor = $derived.by(() => {
    if (!tour?.closed || !tour.projectId || !readMoney || calm.on || workQuiet(clockNow, viewerTz)) return null;
    if (!$bolosQuery.isSuccess || !$invoicesQuery.isSuccess) return null;
    const bolos = tourBolosToClose(tour, scopedBolos, (b) => boloMoney(b, closeCtx).toInvoice);
    return bolos.length > 0 ? { href: booksHref(tour.projectId), n: bolos.length, ids: new Set(bolos.map((b) => b.id)) } : null;
  });
  /* One door for one thing: a bolo the closed tour's door already counts
     is not asked about again below it. */
  let closeBolo = $derived.by(() => {
    if (!readMoney || calm.on || workQuiet(clockNow, viewerTz) || !$bolosQuery.isSuccess || !$invoicesQuery.isSuccess) return null;
    return (
      bolosToClose(scopedBolos, closeCtx, today).find(
        (x) => !tourDoor?.ids.has(x.bolo.id) && !asideUntil(setAside.items, `closebolo-${x.bolo.id}`, today),
      ) ?? null
    );
  });
  async function asideCloseBolo(boloId: string, place: string) {
    const key = `closebolo-${boloId}`;
    try {
      await putAside(key, plusDays(today, CLOSE_BOLO_DAYS + 1));
    } catch (err) {
      addToast({
        tone: 'danger',
        title: t('desk.toast_change_failed', locale),
        message: err instanceof ApiError ? err.message : t('perf.unexpected', locale),
      });
      return;
    }
    addToast({
      tone: 'info',
      message: t('desk.aside_done', locale, { name: place }),
      duration: UNDO_MS,
      action: {
        label: t('desk.undo', locale),
        run: () =>
          void putAside(key, null).catch((err) =>
            addToast({
              tone: 'danger',
              title: t('desk.toast_change_failed', locale),
              message: err instanceof ApiError ? err.message : t('perf.unexpected', locale),
            }),
          ),
      },
    });
  }
  const closeExpensesQuery = createQuery(
    ownedStore(() => ({
      queryKey: ['expenses', 'bolo', closeBolo?.bolo.id ?? ''] as const,
      enabled: Boolean(closeBolo),
      retry: false,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<{ items: unknown[] }>(`/api/expenses?bolo_ids=${closeBolo!.bolo.id}`, signal),
    })),
  );
  let seasonLabel = $derived(t('overview.season_of', locale, { season: currentSeason(clockNow, screenSeasonStart()).label }));
  /* 213b · EL ACTA DE LA TEMPORADA: the week after its last performance,
     «La temporada» (desktop only, like the band) says what it was. Only in
     the season's last three months and when nothing of it ahead, in what
     the pulse already read, is confirmed or on hold: only then one read of
     the season's performances (no cancelled ones), kept for hours. */
  let recordSeason = $derived(seasonToRecord(today, screenSeasonStart()));
  let recordDue = $derived(feeds.settled && !scopeUnresolved && seasonRecordDue(pulseInput.performances, recordSeason, today));
  const seasonRecordQuery = createQuery(
    ownedStore(() => ({
      queryKey: ['season-record-performances', recordSeason.start, recordSeason.end] as const,
      enabled: !phone.current && lensOn('planner') && recordDue,
      staleTime: 6 * 60 * 60_000,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<{ items: PerformanceEvent[] }>(
          `/api/performances?status=not_cancelled&from=${recordSeason.start}&to=${recordSeason.end}&limit=200`,
          signal,
        ),
    })),
  );
  let seasonActa = $derived.by(() => {
    const rows = $seasonRecordQuery.data?.items;
    if (!rows || !recordDue) return null;
    const r = seasonRecord(scopePulseInput({ performances: rows, dates: [] }, scope).performances, recordSeason, today);
    if (!r) return null;
    const label = seasonLabelLong(r.season.year, screenSeasonStart(), true);
    const facts = [
      r.performances === 1 ? t('desk.season_record_perf_one', locale) : t('desk.season_record_perfs', locale, { n: r.performances }),
      r.cities === 0 ? null : r.cities === 1 ? t('desk.season_record_city_one', locale) : t('desk.season_record_cities', locale, { n: r.cities }),
      r.countries === 0 ? null : r.countries === 1 ? t('desk.season_record_country_one', locale) : t('desk.season_record_countries', locale, { n: r.countries }),
    ].filter(Boolean);
    return t('desk.season_record', locale, { season: label, facts: facts.join(', ') });
  });

  // aria-busy: the containers the pins resolve against and the lists the
  // Desk folds. Read by the E2E (`tests/loaded.ts`) as «the lens has loaded».
  let busy = $derived(
    waitingLoading || $projectsQuery.isPending || $linesQuery.isPending || !feeds.settled,
  );
  // The first time it has drawn its data, a real phone's timing (ADR-157).
  $effect(() => {
    if (!busy) markHoyContent(restoredFromDevice());
  });
  // The open's skeleton (app.html, $lib/boot) gives way as soon as the top
  // blocks («El día» and «Lo que viene») have data, without waiting on the
  // slower «Te espera» reads below the fold.
  $effect(() => {
    if (feeds.settled && $workspacesQuery.isSuccess) bootDone();
  });

  // ── Header: the piece says the day (ADR-202 § 3, ADR-203 § 1) ─────────
  // The lens's title went with the header of the sketch: what it said
  // (ADR-148 § 1, ADR-153 § 2) the piece says now. The heading stays for a
  // screen reader; the frame's new header is another lane (tarea 146).
  let hadToday = $derived(todayPoints.length > 0);
  // ── Task + proposal mutations (TaskBoard contract; optimistic toggle). ──
  // One PATCH for the check (status) and for accepting a proposal (origin).
  const patchTask = createMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Partial<Pick<TaskItem, 'status' | 'origin'>> }) =>
      queueableMutateJSON<{ task: TaskItem }>('PATCH', `/api/tasks/${id}`, patch),
    onMutate: async ({ id, patch }) => {
      await queryClient.cancelQueries({ queryKey: ['tasks'] });
      const snapshots = queryClient.getQueriesData<TasksCache>({ queryKey: ['tasks'] });
      for (const [key, data] of snapshots) {
        if (!data) continue;
        queryClient.setQueryData(key, { ...data, items: data.items.map((tk) => (tk.id === id ? { ...tk, ...patch } : tk)) });
      }
      return { snapshots };
    },
    onSuccess: (res) => {
      if (res?.queued) addToast({ tone: 'info', message: t('offline.queued_toast', locale) });
    },
    onError: (err, _v, ctx) => {
      for (const [key, data] of ctx?.snapshots ?? []) queryClient.setQueryData(key, data);
      addToast({ tone: 'danger', title: t('desk.toast_change_failed', locale), message: err instanceof ApiError ? err.message : t('perf.unexpected', locale) });
    },
    onSettled: (res) => {
      // Keep the optimistic task state while queued offline; syncing flushes and invalidates ['tasks'].
      if (!res?.queued) void queryClient.invalidateQueries({ queryKey: ['tasks'] });
    },
  });

  // Removing a task is a toast with «Deshacer»: the row leaves at once and
  // the DELETE waits out the 5s toast in module scope, so navigating away
  // keeps «Deshacer» working for the full window.
  const UNDO_MS = 5000;
  let removing = $state(new Set<string>(pendingTaskRemovals.keys()));
  function removeWithUndo(id: string) {
    const title = tasks.find((tk) => tk.id === id)?.title ?? '';
    removing = new Set(removing).add(id);
    pendingTaskRemovals.set(
      id,
      setTimeout(() => {
        pendingTaskRemovals.delete(id);
        void mutateJSON('DELETE', `/api/tasks/${id}`)
          .then(() => {
            void queryClient.invalidateQueries({ queryKey: ['tasks'] });
          })
          .catch((err) => {
            addToast({
              tone: 'danger',
              title: t('desk.toast_remove_failed', locale),
              message: err instanceof ApiError ? err.message : t('perf.unexpected', locale),
            });
            void queryClient.invalidateQueries({ queryKey: ['tasks'] });
          })
          .finally(() => {
            removing.delete(id);
            removing = new Set(removing);
          });
      }, UNDO_MS),
    );
    addToast({
      tone: 'info',
      message: t('desk.toast_removed', locale, { title }),
      duration: UNDO_MS,
      action: {
        label: t('desk.undo', locale),
        run: () => {
          clearTimeout(pendingTaskRemovals.get(id));
          pendingTaskRemovals.delete(id);
          removing.delete(id);
          removing = new Set(removing);
          void queryClient.invalidateQueries({ queryKey: ['tasks'] });
        },
      },
    });
  }

  // AI consent inbox (ADR-069, ADR-131): «Añadir» makes the proposal a normal
  // task (origin → manual, persisted); «Descartar» removes it, with «Deshacer».
  const isGhost = (i: DeskItem) => i.concern === 'task' && i.isProposal && i.taskId != null;

  // ── «+ Tarea»: the composer is an occasional gesture, so it waits behind
  //    a button. TaskComposer owns the POST + cache; the default target
  //    follows the pins; the picker attaches to a show or a conversation. ──
  let composerOpen = $state(false);
  let composerEl = $state<HTMLDivElement | null>(null);
  let addBtn = $state<HTMLButtonElement | null>(null);
  // Escape folds the composer back behind its button, focus included.
  $effect(() => {
    if (!composerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      composerOpen = false;
      addBtn?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });
  // Its code arrives with the first «+», not with Hoy ($lib/lazy, ADR-157).
  const composer = lazy(() => import('$lib/components/TaskComposer.svelte'));
  async function openComposer() {
    composerOpen = !composerOpen;
    if (!composerOpen) return;
    await composer.load();
    await tick();
    composerEl?.querySelector<HTMLElement>('input, textarea')?.focus();
  }
  // A task is written where the person may write one (`$lib/workspace-role`):
  // never into a space they are a guest of (a bolo invitation), which would
  // answer 403. Among the spaces on screen (the scope's, or all of them);
  // with none, the button is not drawn.
  let spacesOnScreen = $derived(workspacesOnScreen('', pins.pins, workspaces, lineIndex, projectIndex));
  let taskSpaces = $derived(taskWorkspaces(spacesOnScreen));
  // «Te espera» is drawn while anything waits, or for the «+» in its head.
  // What is set aside or old keeps the block (its folds are the way back), without counting (ADR-232).
  let drawWaits = $derived(
    blockDrawn(waitsState) ||
      (!waitingLoading && repliesPending) ||
      (taskSpaces.length > 0 && startPhase === 'none') ||
      split.aside.length > 0 ||
      split.old.length > 0,
  );
  // Primer día (tarea 137): the start list of the space just made, in the
  // welcome's place while it lives; never two cards at once.
  let startSpace = $derived(startTarget(spacesOnScreen));

  /* Where «+» writes (ADR-256): the one space in scope, else today's
     performance's, else the last one used, never the personal one by default. */
  const LAST_SPACE = 'zerotour.composer.space';
  let lastWsId = $state<string | null>(null);
  $effect(() => {
    try {
      lastWsId = localStorage.getItem(LAST_SPACE);
    } catch {
      lastWsId = null;
    }
  });
  let todayWsId = $derived.by(() => {
    const p = scopedPerfs.find((x) => x.id === cardPerformanceId);
    return p ? perfWorkspaceId(p) : null;
  });
  let defaultWsId = $derived(
    composerSpace(taskSpaces, [scope.workspaceIds.length === 1 ? scope.workspaceIds[0] : null, todayWsId, lastWsId]),
  );
  let composerTarget = $derived.by<TaskTarget>(() => {
    const ws = taskSpaces.find((w) => w.id === defaultWsId) ?? taskSpaces[0];
    return ws
      ? { kind: 'space', id: ws.id, name: spaceName(ws.name), accent: accentVarFor(ws) }
      : { kind: 'space', id: '', name: '', accent: 'var(--text-faint)' };
  });
  let composerPerformances = $derived(
    feeds.performances.map((p) => ({
      id: p.id,
      workspaceId: perfWorkspaceId(p),
      name: [p.venue?.name || p.venue_name || p.project?.name || t('desk.fallback_show', locale, undefined, tradeFor(perfWorkspaceId(p))), p.city]
        .filter(Boolean)
        .join(' · '),
    })),
  );
  let composerConversations = $derived(
    conversations.map((c) => ({
      id: c.id,
      name:
        c.person?.full_name ||
        c.person?.organization_name ||
        c.next_action_note ||
        c.project?.name ||
        t('desk.fallback_conversation', locale),
    })),
  );
  function onTaskCreated(task: TaskItem) {
    try {
      if (task.workspace_id) localStorage.setItem(LAST_SPACE, task.workspace_id);
    } catch {
      /* a private window keeps no last space */
    }
    lastWsId = task.workspace_id ?? lastWsId;
    if (byProject(taskProjectId(task), task.workspace_id)) return;
    const space = workspaces.find((w) => w.id === task.workspace_id);
    addToast({
      tone: 'info',
      title: t('composer.outside_scope_title', locale),
      message: t('composer.outside_scope_msg', locale, {
        space: space ? spaceName(space.name) : t('composer.outside_scope_fallback', locale),
      }),
    });
  }

  // On the cross-space (Everything) view, prepend the space so rows from
  // different spaces don't blur. Only the space segment may be lowercased.
  let spaceNameByProjectId = $derived(new Map(projectIndex.map((p) => [p.id, spaceName(p.workspaceName)])));
  const contextPath = (i: DeskItem) => {
    const space = scope.isEmpty && i.projectId ? spaceNameByProjectId.get(i.projectId) : null;
    return [space, i.projectName, i.lineName, i.tagName].filter((x) => x && x !== '—').join(' · ');
  };
  // «Te espera», the chat row (mesa, punto 6; ADR-177 § 8: only this row
  // changes): with whom in words and the last thing said, from the same read
  // as the calls (`waitingConversationsQueryOptions`, its rows carry the turn).
  let conversationById = $derived(
    new Map((($conversationsQuery.data?.items ?? []) as unknown as ConversationItem[]).map((c) => [c.id, c])),
  );
  const deskChat = (i: DeskItem) => {
    const c = i.conversationId ? conversationById.get(i.conversationId) : undefined;
    return c ? chatLine(c, clockNow, locale) : null;
  };
  const conversationHref = (i: DeskItem) => {
    const ws = (i.workspaceId && workspaceSlugById.get(i.workspaceId)) || workspaceSlug;
    return i.conversationId && ws ? `/app/${ws}/conversation/${i.conversationId}` : null;
  };
</script>

<svelte:head><title>{docTitle(t('lens.desk', locale))}</title></svelte:head>

<div class="desk" class:desk--calm={calm.on} aria-busy={busy}>
  <!-- The lens heading, heard and not seen: the piece says the day (ADR-203 § 1). -->
  {#snippet title()}{t('lens.desk', locale)}{/snippet}
  <LensHeader help="desk" heard {title} />

  <!-- 121 B (ADR-183): a late technician comes first, while nobody marked
       «Visto». A notice is never scoped (ADR-202 § 14). -->
  <LateNoticeBand {locale} />

  <StartList workspace={startSpace} bind:phase={startPhase} bind:holding={startHolding} />
  {#if startPhase === 'none' && !startHolding}
    <FirstVisitCard section="desk" steps={['desk-next', 'desk-coming', 'desk-waits']} />
  {/if}

  <!-- «+»: a task is an occasional gesture; it lives in the head of «Te
       espera», where what it makes appears (ADR-203 § 1), on both desktop and
       mobile. Without a space to write one in, no «+». -->
  {#snippet addTask()}
    {#if wide.current}
      <button
        type="button"
        class="block-head__act desk__addwide"
        bind:this={addBtn}
        aria-expanded={composerOpen}
        onclick={openComposer}><span aria-hidden="true">+</span> {t('desk.add_short', locale)}</button
      >
    {:else}
      <button
        type="button"
        class="lenshead__act desk__add"
        bind:this={addBtn}
        aria-label={t('desk.add_task', locale)}
        title={t('desk.add_task', locale)}
        aria-expanded={composerOpen}
        onclick={openComposer}><span aria-hidden="true">+</span></button
      >
    {/if}
  {/snippet}
  {#snippet composerSlot()}
    {#if composerOpen && taskSpaces.length > 0 && composer.component}
      <div class="desk__composer" bind:this={composerEl}>
        <composer.component
          {locale}
          target={composerTarget}
          performances={composerPerformances}
          conversations={composerConversations}
          onCreated={onTaskCreated}
        />
      </div>
    {/if}
  {/snippet}

  <!-- What changed: under the pass on a wide desktop; on a phone, a tablet
       and in calm, after «Te espera», so the DOM order (the tab's and the
       screen reader's) is the order the eye reads (móvil #2). -->
  {#snippet sideBlocks()}
      {#if drawChanged && deskChangedComp.component}
      <div class="slot slot--changed" data-slot="changed">
        <deskChangedComp.component
          {changes}
          loading={changedLoading}
          errored={changedErrored}
          onretry={retryFailed}
          {quietLabel}
          {sinceLabel}
          {workspaceSlugById}
          {tagNames}
          folded={wide.current}
          {locale}
        />
      </div>
      {/if}
  {/snippet}

  <!-- THREE BLOCKS, IN A FIXED ORDER (ADR-202 § 1): the day, what comes,
       what waits. On a wide desktop the sticky pass (with what changed folded
       under it) sits at the left, the 3×2 coming-up grid and «Te espera» in
       the reading column; «La temporada» closes below at full grid width. -->
  <div class="desk__grid">
    <div class="desk__col desk__col--pass">
      <div class="slot slot--next" data-slot="day" data-help-step="desk-next">
        {#if tour && tourStripComp.component}
          <tourStripComp.component
            strip={tour}
            onselect={(iso) => (selectedTourDay = iso)}
            steps={tourSteps}
            dayHref={(iso) => peekHref({ kind: 'day', day: iso }, page.url)}
            door={tourDoor}
            {today}
            {locale}
          />
        {/if}
        {#if shownDay && shownAgenda}
          <DeskDay
            agenda={shownAgenda}
            day={shownDay}
            now={clockNow}
            workspaces={feeds.workspaces}
            settled={feeds.settled && !scopeUnresolved}
            errored={feeds.errored}
            onretry={retryFailed}
            {today}
            {viewerTz}
            updatedAt={feeds.updatedAt || null}
            boardNew={nextBoardNew}
            {slipCtx}
            {me}
            also={shownAlso}
            stays={hoyStays}
            tourDays={tourLastDays}
            {listOf}
            {locale}
          />
        {:else}
        <DeskDay
          {agenda}
          todayHad={hadToday}
          next={nextThing}
          count={hollow}
          {todayAll}
          {nightDone}
          {nightNext}
          {tomorrowAll}
          tourDays={tourLastDays}
          outside={outsideLine}
          onclearscope={door?.clear}
          now={clockNow}
          workspaces={feeds.workspaces}
          settled={feeds.settled && !scopeUnresolved}
          errored={feeds.errored}
          onretry={retryFailed}
          {today}
          {viewerTz}
          updatedAt={feeds.updatedAt || null}
          boardNew={nextBoardNew}
          {slipCtx}
          {me}
          also={alsoToday}
          stays={hoyStays}
          {listOf}
          {locale}
        />
        {/if}
      </div>
      {#if closeBolo?.bolo.project && closeBolo.money.fee !== null && closeBoloComp.component}
        {@const closePlace = closeBolo.bolo.city || closeBolo.bolo.venue_name || closeBolo.bolo.project.name}
        <div class="desk__slot" data-slot="day">
        <closeBoloComp.component
          place={closePlace}
          amount={fmtCurrency(
            closeBolo.money.doc?.status === 'draft' ? Number(closeBolo.money.doc.total) : closeBolo.money.fee,
            closeBolo.money.currency,
            locale,
          )}
          onlater={setAside.ready ? () => void asideCloseBolo(closeBolo!.bolo.id, closePlace) : undefined}
          expenses={$closeExpensesQuery.data ? $closeExpensesQuery.data.items.length : null}
          href={booksHref(closeBolo.bolo.project.id, { boloId: closeBolo.bolo.id })}
          {locale}
        />
        </div>
      {/if}
      {#if besidePass}{@render sideBlocks()}{/if}
    </div>
    <div class="desk__col desk__col--read">
      <div class="desk__slot" data-slot="coming">
      <DeskComing
        {tiles}
        open={tilesOpen}
        far={hollowSays ? null : farNext}
        settled={feeds.settled && !scopeUnresolved}
        errored={feeds.errored}
        onretry={retryFailed}
        {today}
        {viewerTz}
        {slipCtx}
        {me}
        {locale}
        dots={comingDots}
        urgentSaid={hollowSays && Boolean(hollow?.urgent)}
        wide={wide.current}
      />
      </div>
      {#if calm.on}
        <!-- S8 (ADR-283): calm is the block of now; what waits is said, never denied. -->
        <div class="desk__slot" data-slot="waits">
          <CalmLine text={t('desk.calm_rest', locale)} action={t('calm.see_all', locale)} onclick={() => calm.set(false)} />
        </div>
      {:else if drawWaits}
      <div class="slot slot--waits" data-slot="waits" data-help-step="desk-waits">
        <DeskWaiting
          {waiting}
          rows={waitingRows}
          {today}
          add={taskSpaces.length > 0 ? addTask : undefined}
          composer={composerSlot}
          {feed}
          {later}
          loading={waitingLoading}
          {repliesPending}
          errored={waitingErrored}
          onretry={retryFailed}
          {locale}
          {contextPath}
          {conversationHref}
          chat={deskChat}
          {money}
          {isGhost}
          ontoggle={(id, done) => $patchTask.mutate({ id, patch: { status: done ? 'done' : 'open' } })}
          onremove={removeWithUndo}
          onaccept={(id) => $patchTask.mutate({ id, patch: { origin: 'manual' } })}
          {deciding}
          ondecide={decide}
          aside={split.aside}
          old={split.old}
          onaside={setAside.ready ? setRowAside : undefined}
          onanswer={answer}
          oncalendarproposal={handleCalendarProposal}
        />
      </div>
      {/if}
      {#if !calm.on && unplacedNotes.length > 0 && unplacedComp.component}
        <div class="desk__slot" data-slot="unplaced">
          <unplacedComp.component
            items={unplacedNotes}
            {today}
            spaceLabel={unplacedSpaceLabel}
            onplace={placeUnplacedNote}
            onremove={removeUnplacedNote}
            busyId={unplacedBusyId}
            {locale}
          />
        </div>
      {/if}
      {#if phone.current && !calm.on && mobileUnreadThreads > 0}
        <div class="desk__slot" data-slot="team">
          <a class="desk__mobile-team" href={chipHref(TEAM, new URLSearchParams())} data-testid="desk-mobile-team">
            <span class="desk__mobile-team-dot" aria-hidden="true"></span>
            <span class="desk__mobile-team-text"
              >{t(mobileUnreadThreads === 1 ? 'desk.mobile_unread_one' : 'desk.mobile_unread_many', locale, { n: mobileUnreadThreads })}</span
            >
            <span class="desk__mobile-team-go">{t('conversations.view_team', locale)} <span aria-hidden="true">→</span></span>
          </a>
        </div>
      {/if}
      {#if !besidePass}{@render sideBlocks()}{/if}
    </div>
  </div>

  {#if !phone.current && shows('desk', 'season', calm.on) && deskSeasonComp.component}
    <div class="slot slot--season" data-slot="season">
      <deskSeasonComp.component
        planner={lensOn('planner') ? { value: plannerFig, errored: feeds.errored } : null}
        conversations={readConversations ? { value: convFig, errored: $overviewQuery.isError } : null}
        money={readMoney ? { value: moneyFig, errored: $invoicesQuery.isError || $bolosQuery.isError } : null}
        {seasonLabel}
        record={seasonActa}
        horizontal={wide.current && !calm.on}
        {locale}
      />
    </div>
  {/if}
</div>

<style>
  @layer components {
    .desk {
      display: flex;
      flex-direction: column;
      gap: var(--space-l);
    }
    .desk__composer {
      margin-block-end: var(--space-s);
    }
    /* The tour's strip (tarea 184) sits right above the piece; alone, the piece. */
    .slot--next {
      display: flex;
      flex-direction: column;
      gap: var(--space-s);
      min-inline-size: 0;
    }
    .desk--calm .desk__composer {
      max-inline-size: var(--calm-measure);
    }

    /* The pass's grid (the same as the record's `.pass-grid`, ADR-218): the
       day's piece at the size of a phone's, then the reading column, aligned
       left and never wider than --pass-grid-max (1.120 px, Marco 21-11). */
    .desk__grid {
      display: grid;
      grid-template-columns: var(--pass-width) minmax(0, 1fr);
      column-gap: var(--pass-gap);
      row-gap: var(--space-l);
      max-inline-size: var(--pass-grid-max);
      align-items: start;
    }
    .desk__col {
      display: flex;
      flex-direction: column;
      gap: var(--space-l);
      min-inline-size: 0;
    }
    @media (min-width: 64rem) {
      .desk:not(.desk--calm) .desk__col--pass {
        position: sticky;
        inset-block-start: calc(var(--header-height) + var(--space-l));
      }
    }
    /* Calm (S8, ADR-283): one column at a reading measure, CENTRED in the
       page, the same in every lens: the block of now, and air around it. */
    .desk--calm .desk__grid {
      grid-template-columns: minmax(0, 1fr);
      max-inline-size: var(--calm-measure);
      inline-size: 100%;
      margin-inline: auto;
    }
    .slot--season {
      max-inline-size: var(--pass-grid-max);
      padding-block-start: var(--space-s);
    }
    .desk--calm .slot--season,
    .desk--calm .desk__composer {
      max-inline-size: var(--calm-measure);
      margin-inline: auto;
    }

    /* The two columns are one in the order of the eye (day, what comes, what
       waits, what changed, the season): the DOM groups them by column, so
       the order is said here, for the phone's one column and for calm. */
    .desk [data-slot='day'] {
      order: 1;
    }
    .desk [data-slot='coming'] {
      order: 2;
    }
    .desk [data-slot='waits'] {
      order: 3;
    }
    .desk [data-slot='unplaced'] {
      order: 3;
    }
    .desk [data-slot='team'] {
      order: 4;
    }
    .desk [data-slot='changed'] {
      order: 4;
    }
    .desk [data-slot='season'] {
      order: 5;
    }
    .desk__mobile-team {
      display: flex;
      align-items: center;
      gap: var(--space-xs);
      padding-block: var(--space-xs);
      border-block-start: var(--line-hairline) solid var(--border-color-light);
      font-size: var(--text-s);
      color: var(--text-color);
      text-decoration: none;
    }
    .desk__mobile-team-dot {
      flex: none;
      inline-size: 0.4rem;
      block-size: 0.4rem;
      border-radius: 50%;
      background: var(--brand);
    }
    .desk__mobile-team-text {
      flex: 1;
      min-inline-size: 0;
    }
    .desk__mobile-team-go {
      flex: none;
      font-size: var(--text-xs);
      color: var(--text-muted);
    }
    .desk--calm .desk__col {
      display: contents;
    }

    /* The chrome every band shares: the eyebrow, its count or door, the
       empty and error lines. One treatment, here. */
    /* A band is a section, and a top-level section carries page padding
       and a flex gap in the defaults layer: a band is not a page. */
    .desk :global(.dband) {
      display: block;
      padding: 0;
    }
    /* Each band's head is the dashboards' one (BlockHead); here only its place. */
    .desk :global(.dband > .block-head) {
      margin-block-end: var(--space-s);
    }
    /* A failure is base.css's `.load-fail`, the one voice of the dashboards;
       an empty band is EmptyLine, the one voice of every block. */

    /* Wide, the rail's cut (64rem, $lib/breakpoints). Phone and tablet: one column, in DOM order (1, 2, 4, 3): no `order`,
       so the tab and the screen reader go where the eye goes (móvil #2).
       Beside the rail, under 64 rem, two columns left the season's doors
       and the waiting list a word wide (20-10); from 64 rem up, two. */
    @media (max-width: 63.999rem) {
      .desk__grid {
        display: flex;
        flex-direction: column;
        align-items: stretch;
        max-inline-size: none;
      }
      .desk__col {
        display: contents;
      }
    }
  }
</style>
