<script module lang="ts">
  /**
   * What the margin writer hands back (ADR-093). At most one of the two
   * anchor ids is set — a day's own entry the writer chose. Neither set
   * means the note falls to the page's fallback (pinned scope → company).
   */
  export type NoteDraft = {
    body: string;
    on_day: string;
    performance_id?: string;
    date_id?: string;
  };

  /** What a performance still needs, as the row says it (ADR-211 § 3). */
  export type AgendaMissing = { noTime: boolean; words: { text: string; urgent: boolean; dot?: boolean }[] };
</script>

<script lang="ts">
  /**
   * THE AGENDA IN THREE DISTANCES (ADR-332 § 4, tarea 218). Three named
   * blocks in a fixed order, the detail spent on what is near:
   * - Today's full piece: the same phrase and hour as Hoy's card
   *   (`$lib/day-head`, `Phrase`), the screen's one filled surface, and the
   *   door to its steps. Nothing today: the hollow piece (rule 4).
   * - «Lo siguiente»: the next tour or loose thing, open. A tour is a sunk
   *   tray with a ficha per city (a row per day: day, what, «faltan», hour)
   *   and the thread of the trip between them (ADR-332 § 1 and 2).
   * - «Después»: one line per tour (folded, its thin tray, how many shows and
   *   options) or loose thing, and the holes named. A line opens in place.
   * A clash is said always, with «Quién falta» off too (ADR-332 § 6): on the
   * folded tour's line and on the day's row, in `--signal-clash` with its
   * rule's style and its sentence, never colour alone. An absence is a line
   * in its place in time only with «Quién falta» on.
   *
   * Which tour is which is `$lib/tour-strip` (`planTours`), the three
   * distances `$lib/agenda-tramos`; the page owns the feeds, this draws.
   */
  import { createQuery } from '@tanstack/svelte-query';
  import { tick, type Snippet } from 'svelte';
  import { slide } from 'svelte/transition';
  import { SvelteMap, SvelteSet } from 'svelte/reactivity';
  import { marksInform } from '$lib/utils/identity';
  import { urgentClaim } from '$lib/signal.svelte';
  import { bookingModeOf } from '$lib/booking-mode';
  import {
    dateSlip,
    firmClash,
    performanceSlip,
    perfWorkspaceId,
    travelOriginFinder,
    type BlackoutBandVM,
    type ClashVM,
    type DateEvent,
    type PerformanceEvent,
    type Slip,
  } from '$lib/month-events';
  import { dayKeyInTz, statusWord } from '$lib/planner';
  import { byClock, quietTail } from '$lib/agenda-items';
  import { agendaDistances, tourKey, type AgendaLine, type AwayLine } from '$lib/agenda-tramos';
  import { cityKey, partFirst, partLast, planTours, tourMarks, type PlanEntry, type PlanTour, type TourLeg, type TourLine, type TourMark, type TourStop } from '$lib/tour-strip';
  import { markKey, markOpens, packSpans, routeBreaks, routeFrame, routeLine, stackedOn, type RouteFrameRow, type RouteLine, type RouteMark } from '$lib/route-line';
  import { lineMembers, type BoardLine, type LaneAxis } from '$lib/board-route';
  import { mergeClosures } from '$lib/month-strip';
  import AgendaRoute, { type RouteHeadVM, type RouteLaneVM, type RouteRowVM } from '$lib/components/AgendaRoute.svelte';
  import { dayAgenda } from '$lib/day-agenda';
  import { dayHead } from '$lib/day-head';
  import { pulseSlipContext } from '$lib/pulse-feeds.svelte';
  import { dualTime, hourMark, localeDayMonth, localeWeekdayShort, viewerTimeZone, formatMonth } from '$lib/datetime';
  import { workspacesQueryOptions } from '$lib/nav-queries';
  import type { NavWorkspace } from '$lib/nav';
  import { accentVarFor } from '$lib/utils/accent';
  import IdentityMark from '$lib/components/IdentityMark.svelte';
  import Avatar from '$lib/components/Avatar.svelte';
  import BlockHead from '$lib/components/BlockHead.svelte';
  import HoldDecide from '$lib/components/HoldDecide.svelte';
  import { addToast } from '$lib/components/Toast.svelte';
  import PhraseView from '$lib/components/Phrase.svelte';
  import type { StepVM } from '$lib/components/planner/PlannerSteps.svelte';
  import { performanceStatusFamily } from '$lib/performance';
  import { timedStages } from '$lib/pulse';
  import { primaryTripMode } from '$lib/travel-stage';
  import { appLocale, appLocaleTag, t, tradeFor, type Voice } from '$lib/i18n';

  interface Props {
    /** Ordered ISO days across the whole agenda span (multi-month). */
    days: string[];
    /** Already scope-filtered rows — same feed as the month grid. */
    performances: PerformanceEvent[];
    dates: DateEvent[];
    /** Fallback slug for row hrefs when a perf's workspace isn't resolvable. */
    workspaceSlug: string;
    loading?: boolean;
    blackouts?: BlackoutBandVM[];
    /** «Quién falta» (ADR-332 § 6): the people's absences, each a line in its place. */
    showAbsences?: boolean;
    clashesByDay?: Map<string, ClashVM[]>;
    /** The lines of kind `tour`: which tour is which (`planTours`). */
    tourLines?: readonly TourLine[];
    /** Your person id: today's piece says «tu hora» as Hoy does. */
    me?: string | null;
    /** Today's day key (viewer tz). */
    todayIso?: string;
    /** BCP47/locale tag for the day and month labels. */
    locale?: string;
    dateKindLabel?: (kind: string, voice?: Voice) => string;
    statusLabel?: (status: string) => string;
    emptyLabel?: string;
    /** «sin hora» — said where the hour goes when a performance lacks it. */
    noHourWord?: string;
    /** The free runs the Month hatches (`gapWindows`), named in «Después». */
    gaps?: ReadonlyArray<{ from: string; nights: number }>;
    /** The one rule of «Falta» (ADR-211 § 3), already windowed and worded. */
    missingOf?: (perf: PerformanceEvent) => AgendaMissing;
    /** How many of my notes each day holds: the open ficha says so at its foot, which opens the day. */
    notesByDay?: Map<string, number>;
    /** The next steps that wait on each day: today's piece counts them. */
    stepsByDay?: Map<string, StepVM[]>;
    /** «14 pasos ›». */
    stepsFoldLabel?: (n: number) => string;
    /** A day opens (or folds) in place (ADR-249). */
    onDayOpen?: (isoDate: string) => void;
    /** THE DAY OPENS IN PLACE (ADR-249): the day the page has open is drawn
        by the page (`dayBody`) where it was touched. */
    openDay?: string | null;
    dayBody?: Snippet<[string]>;
    /** Scroll nears the foot → the page grows the list forward. */
    onReachEnd?: () => void;
    /** The past, on request (the head's line and the overpull). */
    onReachStart?: () => void | Promise<void>;
    earlierLabel?: string;
    loadingLabel?: string;
    noEarlierLabel?: string;
    /** The list's tail went quiet: the page looks ahead once. */
    onPlanEnds?: () => void;
    endLabel?: string;
    endBeyond?: { label: string; onGo: () => void };
    /** A date (a trip) opens its sheet, growing from what was touched (ADR-300). */
    onDateOpen?: (d: DateEvent, from?: Element) => void;
    /** LA RUTA (ADR-332 § 5): the Agenda folded, a day per row on a line. */
    folded?: boolean;
    /** EL TABLERO (ADR-336): the Ruta with a line per show or per person (`$lib/board-route`). */
    board?: {
      axis: LaneAxis;
      lines: readonly BoardLine[];
      label: string;
      aside?: Snippet;
      onRoom?: (n: number) => void;
      /** A group's head and menu (ADR-338), and the quiet line under the heads. */
      groupHead?: Snippet<[RouteHeadVM]>;
      note?: Snippet;
      /** The note holds the way back: it stays in view. */
      noteStuck?: boolean;
    } | null;
  }

  const L = appLocale();

  let {
    days,
    performances,
    dates,
    workspaceSlug,
    loading = false,
    blackouts = [],
    showAbsences = false,
    clashesByDay,
    tourLines = [],
    me = null,
    locale = appLocaleTag(),
    todayIso = dayKeyInTz(new Date().toISOString(), viewerTimeZone()),
    dateKindLabel = (kind: string) => kind.replace(/_/g, ' '),
    statusLabel = (status: string) => statusWord(status, L),
    emptyLabel = t('planner.empty_month', L),
    noHourWord = t('planner.no_hour', L),
    gaps = [],
    missingOf,
    notesByDay,
    stepsByDay,
    stepsFoldLabel = (n: number) => `${t('planner.steps_n', L, { n })} ›`,
    onDayOpen,
    openDay = null,
    dayBody,
    onReachEnd,
    onReachStart,
    earlierLabel = t('planner.agenda_earlier', L),
    loadingLabel = t('planner.agenda_loading', L),
    noEarlierLabel,
    onPlanEnds,
    endLabel,
    endBeyond,
    onDateOpen,
    folded = false,
    board = null,
  }: Props = $props();
  /** The Board is the Ruta drawn several times: it is always folded. */
  let routed = $derived(folded || board !== null);

  /* THE DAY OPENS, IT DOES NOT APPEAR (Marco, 25-11-2026): it unfolds where
     it was touched and folds back. None for a reader who asked for less. */
  const calmMotion = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const DAY_UNFOLD = { duration: calmMotion ? 0 : 220 };
  const DAY_FOLD = { duration: calmMotion ? 0 : 160 };

  const viewerTz = viewerTimeZone();
  /* Today's piece counts down as Hoy's does: a minute is its grain. */
  let now = $state(new Date());
  $effect(() => {
    const id = setInterval(() => (now = new Date()), 60_000);
    return () => clearInterval(id);
  });

  const workspacesQuery = createQuery(workspacesQueryOptions());
  let workspaces = $derived(($workspacesQuery.data?.items ?? []) as NavWorkspace[]);
  let slipCtx = $derived({
    workspaceSlug,
    workspaceSlugById: new Map(workspaces.map((w) => [w.id, w.slug])),
    workspaceTzById: new Map(workspaces.map((w) => [w.id, w.timezone])),
    workspaceModeById: new Map(workspaces.map((w) => [w.id, bookingModeOf(w)])),
    viewerTz,
    kindLabel: (k: string, voice?: Voice) => dateKindLabel(k, voice),
    statusLabel,
    viewerTimeLabel: (time: string) => t('planner.viewer_time', L, { time }),
    fallbackName: (voice: Voice) => t('create.type_performance', L, undefined, voice),
    dualTime,
    originOf: travelOriginFinder(performances, dates, viewerTz),
  });

  // ── The rule: which tour is which (ADR-332 § 1) ──────────────────────
  /* A released show or a cancelled date makes no tour and draws no row. */
  let livePerfs = $derived(performances.filter((p) => performanceStatusFamily(p.status) !== 'released'));
  let liveDates = $derived(dates.filter((d) => d.status !== 'cancelled'));
  let input = $derived({ performances: livePerfs, dates: liveDates, axis: null, viewerTz, me });
  let plan = $derived.by(() => {
    const { marks, names } = tourMarks(input, { tourLines, everyone: true });
    return planTours(marks, names);
  });
  let dist = $derived(
    agendaDistances({
      plan,
      today: todayIso,
      // A hole is a claim about every read: while one is on its way, none (audit 29-11).
      gaps: loading ? [] : gaps,
      closures: blackouts.filter((b) => b.company),
      absences: showAbsences ? blackouts.filter((b) => !b.company) : [],
      from: days[0] ?? todayIso,
    }),
  );
  let blackoutById = $derived(new Map(blackouts.map((b) => [b.id, b])));

  // ── Today's piece: Hoy's phrase and hour (ADR-310), by construction ───
  let pulseCtx = $derived(pulseSlipContext(workspaces, viewerTz, (k) => dateKindLabel(k)));
  let todayAgenda = $derived(dayAgenda(input, todayIso, now));
  let head = $derived(
    todayAgenda.focus !== null ? dayHead(todayAgenda, { locale: L, viewerTz, slipCtx: pulseCtx, day: todayIso, now, me, today: todayIso }) : null,
  );
  let todaySteps = $derived(stepsByDay?.get(todayIso)?.length ?? 0);
  let todayInView = $derived(days.includes(todayIso));

  // ── Rows: what a mark reads ──────────────────────────────────────────
  type Row =
    | { kind: 'perf'; key: string; day: string; sort: string; perf: PerformanceEvent; slip: Slip }
    | { kind: 'date'; key: string; day: string; sort: string; date: DateEvent; slip: Slip };
  let perfById = $derived(new Map(livePerfs.map((p) => [p.id, p])));
  let dateById = $derived(new Map(liveDates.map((d) => [d.id, d])));

  /* THE SORT KEY STAYS ON THE WIRE CLOCK: `9h` sorts above `20h30` by
     codepoint, so the printed hour cannot order the day. A performance says
     when it starts; a trip leaves when its first leg leaves (P6). */
  function perfSort(p: PerformanceEvent): string {
    if (!p.start_at) return '';
    const tz = p.venue?.timezone ?? slipCtx.workspaceTzById.get(perfWorkspaceId(p) ?? '') ?? null;
    return dualTime(p.start_at, tz, viewerTz).primary;
  }
  function dateSort(d: DateEvent): string {
    if (!d.all_day) return dualTime(d.starts_at, d.venue?.timezone, viewerTz).primary;
    const leg = d.kind === 'travel_day' ? timedStages(d)[0] : undefined;
    return leg?.depart_at ? dualTime(leg.depart_at, leg.depart_tz ?? d.venue?.timezone, viewerTz).primary : '';
  }
  function rowOf(m: TourMark): Row | null {
    if (!m.ref) return null;
    if (m.ref.of === 'performance') {
      const p = perfById.get(m.ref.id);
      return p ? { kind: 'perf', key: `p:${p.id}:${m.day}`, day: m.day, sort: perfSort(p), perf: p, slip: performanceSlip(p, slipCtx) } : null;
    }
    const d = dateById.get(m.ref.id);
    return d ? { kind: 'date', key: `d:${d.id}:${m.day}`, day: m.day, sort: dateSort(d), date: d, slip: dateSlip(d, slipCtx) } : null;
  }
  /** A stop's rows by day, each day in its clock order; a row once per day. */
  function rowsByDay(marks: readonly TourMark[]): { day: string; rows: Row[] }[] {
    const seen = new Set<string>();
    const out = new Map<string, Row[]>();
    for (const m of marks) {
      const r = rowOf(m);
      if (!r || seen.has(r.key)) continue;
      seen.add(r.key);
      (out.get(r.day) ?? out.set(r.day, []).get(r.day)!).push(r);
    }
    return [...out.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([day, rows]) => ({ day, rows: rows.sort(byClock) }));
  }
  const firstRow = (marks: readonly TourMark[]) => rowsByDay(marks)[0]?.rows[0] ?? null;

  // ── Words ────────────────────────────────────────────────────────────
  const cap = (s: string) => (s ? s[0]!.toLocaleUpperCase() + s.slice(1) : s);
  const dayNum = (iso: string) => String(Number(iso.slice(8, 10)));
  const wd = (iso: string) => localeWeekdayShort(iso, locale).toLocaleLowerCase();
  /** «sáb 5». */
  const shortDay = (iso: string) => `${wd(iso)} ${dayNum(iso)}`;
  /** «sáb 26 dic»: a day whose month is not the one around it. */
  const dayWithMonth = (iso: string) => localeDayMonth(iso, locale);
  const sameMonth = (a: string, b: string) => a.slice(0, 7) === b.slice(0, 7);
  /** Two days of one month by their numbers («17», «21»); across months, with theirs. */
  function bareSpan(from: string, to: string): [string, string] {
    return sameMonth(from, to) ? [dayNum(from), dayNum(to)] : [localeDayMonth(from, locale), localeDayMonth(to, locale)];
  }
  /** «17 a 21» (a line's date column); one day is «jue 10». */
  function lineDate(from: string, to: string): string {
    if (from === to) return shortDay(from);
    const [a, b] = bareSpan(from, to);
    return t('planner.agenda_range', L, { from: a, to: b });
  }
  /** «vie 4 a mar 8» (the tray's head). */
  const trayRange = (from: string, to: string) => (from === to ? shortDay(from) : t('planner.agenda_range', L, { from: shortDay(from), to: shortDay(to) }));
  const hourOf = (row: Row): string | null => (row.kind === 'date' ? (row.slip.time?.primary ?? (row.sort ? hourMark(row.sort) : null)) : row.sort ? hourMark(row.sort) : null);
  const held = (sl: Slip) => sl.cert === 'hold' || sl.cert === 'proposed';
  /** A day's main thing: a firm performance before an option or a press call, then any performance, then its first by the clock. */
  const mainOf = (rows: readonly Row[]): Row | null => rows.find((r) => r.kind === 'perf' && !held(r.slip)) ?? rows.find((r) => r.kind === 'perf') ?? rows[0] ?? null;
  /** A performance still an option: the one thing a line can decide without opening the day. */
  const isOption = (row: Row): row is Extract<Row, { kind: 'perf' }> => row.kind === 'perf' && performanceStatusFamily(row.perf.status) === 'hold';
  const voiceOf = (row: Row) => tradeFor(row.kind === 'perf' ? perfWorkspaceId(row.perf) : row.date.project?.workspace_id);
  /** What a row is, in one word or its own title: «Función», «Ensayo», «Reunió de producció». */
  function whatOf(row: Row): string {
    if (row.kind === 'perf') return cap(t('planner.kind_show', L, undefined, voiceOf(row)));
    const d = row.date;
    const kind = cap(dateKindLabel(d.kind === 'other' && d.label ? d.label : d.kind, voiceOf(row)));
    return d.title?.trim() || kind;
  }
  /** The venue a stop says under its city: one, when every row there names the same. */
  function venueOf(rows: readonly Row[]): string | null {
    const names = new Set(
      rows.flatMap((r) => (r.kind === 'perf' ? [r.perf.venue_name || r.perf.venue?.name || ''] : r.date.venue_name ? [r.date.venue_name] : [])).filter(Boolean),
    );
    return names.size === 1 ? [...names][0]! : null;
  }
  const cityOf = (stop: TourStop, rows: readonly Row[]) => stop.city ?? rows[0]?.slip.city ?? rows[0]?.slip.name ?? '';
  const list = (xs: string[]) => new Intl.ListFormat(locale, { type: 'conjunction' }).format(xs);
  function legMode(leg: TourLeg): { word: string; row: Row | null } {
    const row = firstRow(leg.marks);
    const d = row?.kind === 'date' ? row.date : null;
    const mode = d ? primaryTripMode(d.stages ?? []) : null;
    return { word: cap(mode ? t(`planner.mode_${mode}`, L) : dateKindLabel('travel_day')), row };
  }
  /** A trip leans with its «?» while it is an option or tentative. */
  const legLeans = (row: Row | null) => (row ? held(row.slip) || (row.kind === 'date' && row.date.status === 'tentative') : false);
  /** The second thing of a line's day, in its kind's short word («prensa?», «avión»): a title stays on the open ficha. */
  function alsoWordOf(row: Row): string {
    const d = row.kind === 'date' ? row.date : null;
    const mode = d && d.kind === 'travel_day' ? primaryTripMode(d.stages ?? []) : null;
    const word = mode ? t(`planner.mode_${mode}`, L) : row.kind === 'perf' ? t('planner.kind_show', L, undefined, voiceOf(row)) : dateKindLabel(d!.kind === 'other' && d!.label ? d!.label : d!.kind, voiceOf(row));
    return `${word.toLocaleLowerCase()}${held(row.slip) ? '?' : ''}`;
  }
  /** «mañana» when it is; else «lun 7». */
  const legDay = (day: string) => (day === addDays(todayIso, 1) ? t('desk.next_tomorrow', L) : shortDay(day));
  const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  function monthName(iso: string): string {
    return cap(formatMonth(iso, locale));
  }

  // ── The clash (ADR-332 § 6): said always, never colour alone ──────────
  /** «falta Pau Serra» on a firm row of that day; null without one. */
  const firmOn = (day: string, ids: ReadonlySet<string>) =>
    firmClash(clashesByDay?.get(day) ?? [], ids, (id) => performanceStatusFamily(perfById.get(id)?.status ?? '') === 'confirmed');
  function clashOn(day: string, ids: ReadonlySet<string>): string | null {
    const c = firmOn(day, ids);
    if (!c) return null;
    if (c.severity === 'people') return t('planner.agenda_clash_two', L, { who: c.who ?? '' });
    return c.company ? t('planner.bar_closed', L) : t('planner.agenda_clash_out', L, { who: c.who ?? '' });
  }
  const rowClash = (row: Row) => (row.kind === 'perf' ? clashOn(row.day, new Set([row.perf.id])) : null);
  const perfIdsOf = (tour: PlanTour) => new Set(tour.marks.flatMap((m) => (m.ref?.of === 'performance' ? [m.ref.id] : [])));
  /** A tour's absences («Quién falta» on), but those its clash already says: one day, a firm show missing them. */
  function toursAways(tour: PlanTour): AwayLine[] {
    const ids = perfIdsOf(tour);
    return (dist.tourAways.get(tourKey(tour)) ?? []).filter((a) => !(a.from === a.to && clashOn(a.from, ids)));
  }
  /** A folded tour's first clash: «sáb 19 · falta Pau Serra». */
  function tourClash(tour: PlanTour): string | null {
    const ids = perfIdsOf(tour);
    for (const day of [...new Set(tour.marks.map((m) => m.day))].sort()) {
      const c = clashOn(day, ids);
      if (c) return `${shortDay(day)} · ${c}`;
    }
    return null;
  }

  // ── Marks: only when they inform (S7, ADR-286) ───────────────────────
  let marksShown = $derived(marksInform([...livePerfs.map((p) => p.project?.id), ...liveDates.map((d) => d.project?.id)]));
  const projectsOf = (rows: readonly Row[]) => [...new Map(rows.flatMap((r) => (r.slip.project ? [[r.slip.project.id, r.slip.project] as const] : []))).values()];

  // ── One amber per screen (S1, ADR-284) ───────────────────────────────
  let urgentDay = $derived.by(() => {
    const near = dist.next ? [dist.next] : [];
    // Folded tours too: an option overdue inside one is the screen's amber (revisión 218, 1).
    for (const l of dist.after) if (l.t === 'entry' && l.entry.t !== 'leg') near.push(l.entry);
    for (const e of near) {
      if (e.t === 'leg') continue;
      for (const { day, rows } of rowsByDay(e.marks)) {
        if (rows.some((r) => r.kind === 'perf' && missingOf?.(r.perf)?.words.some((w) => w.urgent))) return day;
      }
    }
    return null;
  });
  /** A folded tour's one hurry (the screen's amber, when it is its): the word and its day. */
  function hotOf(rows: readonly Row[]): { word: AgendaMissing['words'][number]; day: string } | null {
    for (const r of rows) {
      if (r.kind !== 'perf') continue;
      const word = missingOf?.(r.perf)?.words.find((w) => w.urgent && urgent.holds);
      if (word) return { word, day: r.day };
    }
    return null;
  }
  const urgent = urgentClaim(() =>
    urgentDay ? Math.round((Date.parse(`${urgentDay}T00:00:00Z`) - Date.parse(`${todayIso}T00:00:00Z`)) / 86_400_000) : null,
  );

  // ── What opens in place ──────────────────────────────────────────────
  /** Tours of «Después» opened in their place. */
  const openTours = new SvelteSet<string>();
  const holds = (e: PlanEntry, day: string) => (e.t === 'leg' ? e.day === day : e.first <= day && day <= e.last);
  const awayHolds = (l: AgendaLine, day: string) => l.t === 'away' && l.day === day;
  /* A DAY OPENED FROM ELSEWHERE OPENS ITS TOUR (revisión 218, 2): the clash
     of the status line, an absence inside it. The day is drawn where it
     lives, never under today out of its place. */
  $effect(() => {
    const day = openDay;
    if (!day) return;
    for (const l of [...dist.before, ...dist.after]) {
      if (l.t === 'entry' && l.entry.t === 'tour' && holds(l.entry, day)) openTours.add(tourKey(l.entry));
    }
  });
  /** The open day is drawn where it was touched; a day drawn nowhere opens under today (or first, when today is out of the book). */
  let openAnchored = $derived.by(() => {
    if (!openDay) return true;
    if (openDay === todayIso) return true;
    if (dist.next && holds(dist.next, openDay)) return true;
    return [...dist.before, ...dist.after].some(
      (l) => awayHolds(l, openDay!) || (l.t === 'entry' && l.entry.t !== 'leg' && holds(l.entry, openDay!) && (l.entry.t === 'stop' || openTours.has(tourKey(l.entry)))),
    );
  });
  /* WHAT OPENS IS SEEN: a day opened below the fold (a phone, a ficha of three
     days) comes into view once it has unfolded; one already in view stays. */
  let lastOpen: string | null = null;
  $effect(() => {
    const day = openDay;
    if (!day || day === lastOpen) {
      lastOpen = day;
      return;
    }
    lastOpen = day;
    const id = setTimeout(async () => {
      await tick();
      const el = document.querySelector<HTMLElement>(`.ag__open[data-day="${day}"]`);
      const r = el?.getBoundingClientRect();
      if (el && r && (r.top < 0 || r.bottom > window.innerHeight)) el.scrollIntoView({ block: 'nearest', behavior: calmMotion ? 'auto' : 'smooth' });
    }, DAY_UNFOLD.duration + 20);
    return () => clearTimeout(id);
  });

  // ── Deciding an option from its line (the coordinator, 03-12) ─────────
  /** The option whose «Confirmar · Soltar» is open under its line. */
  let deciding = $state<string | null>(null);
  function holdSaved(next: 'confirmed' | 'cancelled', undo: () => Promise<void>) {
    deciding = null;
    addToast({
      tone: 'success',
      message: t(next === 'confirmed' ? 'desk.hold_confirmed' : 'desk.hold_released', L),
      duration: 8000,
      action: {
        label: t('ui.undo', L),
        run: () =>
          void undo().then(
            () => addToast({ tone: 'info', message: t('ui.undone', L) }),
            (err: unknown) => addToast({ tone: 'danger', title: t('ui.not_undone', L), message: err instanceof Error ? err.message : t('perf.unexpected', L) }),
          ),
      },
    });
  }
  const holdFailed = (message: string) => addToast({ tone: 'danger', title: t('planner.dec_not_saved', L), message });

  /** «1 nota», over a ficha's days; the first day with one is the door. */
  function notesOf(days: readonly string[]): { n: number; day: string } | null {
    let n = 0;
    let first: string | null = null;
    for (const d of days) {
      const k = notesByDay?.get(d) ?? 0;
      if (k > 0 && !first) first = d;
      n += k;
    }
    return first ? { n, day: first } : null;
  }

  /* THE LIST STOPS GROWING WHERE THE PLAN STOPS: a quiet last month turns
     the sentinel off and the page looks ahead once. */
  let busyDays = $derived(new Set(plan.entries.flatMap((e) => (e.t === 'leg' ? [e.day] : e.marks.map((m) => m.day)))));
  let endStop = $derived(quietTail(days, todayIso, (d) => busyDays.has(d)));
  $effect(() => {
    void days.length;
    if (endStop) onPlanEnds?.();
  });

  /** Month turns inside a block: a line's month heading when it changes. */
  function withMonths(lines: readonly AgendaLine[], from: string): { line: AgendaLine; month: string | null }[] {
    let month = from.slice(0, 7); // '' titles the block's first month
    return lines.map((line) => {
      const m = line.day.slice(0, 7);
      const turned = m !== month;
      month = m;
      return { line, month: turned ? line.day : null };
    });
  }

  /* `Now` RESETS THE LIST: the page snaps the span's start forward to today
     (loading only ever moves it back), and the past's line hides again. */
  let prevStart = '';
  $effect(() => {
    const start = days[0] ?? '';
    if (prevStart && start > prevStart) earlierRevealed = false;
    prevStart = start;
  });

  /* ── THE LIST LOADS FORWARDS BY ITSELF, AND BACKWARDS ON PURPOSE ──────
     One sentinel below the last line asks for another month 800px early.
     Backwards is an ACT (ADR of 2026-08-02): the quiet line at the head, or
     the overpull — already at the very top, a second deliberate pull. */
  let endSentinel = $state<HTMLElement>();
  const REACH_END = 800;
  function watch(el: HTMLElement | undefined, fire: (() => void) | undefined, reach: number) {
    if (!el || !fire) return;
    const io = new IntersectionObserver(
      () => {
        const r = el.getBoundingClientRect();
        if (r.bottom > -reach && r.top < window.innerHeight + reach) fire();
      },
      { rootMargin: `${reach}px 0px` },
    );
    io.observe(el);
    return () => io.disconnect();
  }
  $effect(() => {
    void days.length;
    return watch(endSentinel, onReachEnd, REACH_END);
  });

  /* THE OVERPULL: the flick that arrives at the top does not count (its
     momentum tail keeps emitting); a new gesture after a quiet gap arms it,
     and the load fires when the wheel goes quiet — a wheel has no mouseup. */
  const OVERPULL_PX = 120;
  const GESTURE_GAP_MS = 160;
  const RELEASE_QUIET_MS = 400;
  let pullArmed = false;
  let pullAcc = 0;
  let lastPullAt = 0;
  let pullTimer: ReturnType<typeof setTimeout> | undefined;
  let earlierRevealed = $state(false);
  let pullPending = $state(false);
  let pullLoading = $state(false);
  async function fireEarlier() {
    if (!onReachStart || pullLoading) return;
    pullLoading = true;
    try {
      await onReachStart();
    } finally {
      pullLoading = false;
    }
  }
  $effect(() => {
    if (!onReachStart) return;
    const release = () => {
      if (!pullPending) return;
      pullPending = false;
      pullArmed = false;
      pullAcc = 0;
      void fireEarlier();
    };
    const onWheel = (e: WheelEvent) => {
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      const gap = performance.now() - lastPullAt;
      lastPullAt = performance.now();
      if (dy >= 0 || window.scrollY > 0) {
        pullArmed = false;
        pullAcc = 0;
        if (pullPending) {
          pullPending = false;
          clearTimeout(pullTimer);
        }
        return;
      }
      if (!pullArmed) {
        if (gap < GESTURE_GAP_MS) return;
        pullArmed = true;
        pullAcc = 0;
        earlierRevealed = true;
      } else if (gap > GESTURE_GAP_MS && !pullPending) {
        pullAcc = 0;
      }
      pullAcc += -dy;
      if (pullAcc >= OVERPULL_PX) pullPending = true;
      if (pullPending) {
        clearTimeout(pullTimer);
        pullTimer = setTimeout(release, RELEASE_QUIET_MS);
      }
    };
    window.addEventListener('wheel', onWheel, { passive: true });
    return () => {
      window.removeEventListener('wheel', onWheel);
      clearTimeout(pullTimer);
    };
  });

  // ── LA RUTA: the Agenda folded (ADR-332 § 5) ─────────────────────────
  /* The same plan, the same rows, the same pieces: the route only draws
     them on a line (`$lib/route-line`), a day per row. A tramo opens in
     place the ficha or the tray the open Agenda draws (ADR-249), not a copy;
     touched again, it folds. */
  const routeOpen = new SvelteSet<string>();
  const entryKey = (e: PlanEntry) => (e.t === 'tour' ? tourKey(e) : markKey(e));
  /** What holds a day on the route: its tour, else a loose stop. */
  const holding = (day: string) => plan.entries.find((e) => e.t !== 'leg' && holds(e, day)) ?? null;
  const routeIsOpen = (e: PlanEntry) => routeOpen.has(entryKey(e)) || (openDay !== null && holding(openDay) === e);
  type RoutePiece = { t: 'entry'; entry: PlanEntry } | { t: 'day'; day: string };
  /** The pieces open on the route, by the row they open after. */
  let routePieces = $derived.by(() => {
    const out = new Map<string, RoutePiece[]>();
    if (!routed || days.length === 0) return out;
    const first = days[0]!;
    const last = days[days.length - 1]!;
    const put = (day: string, p: RoutePiece) => {
      const at = day > last ? last : day;
      if (at < first) return;
      out.set(at, [...(out.get(at) ?? []), p]);
    };
    for (const e of plan.entries) if (e.t !== 'leg' && routeIsOpen(e)) put(partLast(e), { t: 'entry', entry: e });
    if (openDay) {
      const h = holding(openDay);
      // The open day is drawn inside its ficha; a day of no ficha (an empty one, a trip's) after its own row.
      const stops = h ? (h.t === 'tour' ? h.parts : [h]) : [];
      const inside = stops.some((p) => p.t === 'stop' && p.marks.some((m) => m.day === openDay && m.ref));
      if (!inside) put(openDay, { t: 'day', day: openDay });
    }
    return out;
  });
  let routeFrameRows = $derived(routeFrame(days, todayIso));
  let routeLanes = $derived.by(() => {
    if (!routed) return null;
    const breaks = routeBreaks(routeFrameRows, routePieces.keys());
    const closures = mergeClosures(blackouts.filter((b) => b.company)).map((c) => ({ id: c.id ?? c.from, from: c.from, to: c.to }));
    const people = showAbsences ? blackouts.filter((b) => !b.company) : [];
    return {
      line: routeLine(days, plan, { closures, breaks }),
      aways: packSpans(days, people.map((b) => ({ key: b.id, first: b.from, last: b.to, item: b })), breaks),
    };
  });
  const rowsOn = (marks: readonly TourMark[], day: string) => rowsByDay(marks).find((d) => d.day === day)?.rows ?? [];
  /** The route's words for a stop where its run starts, of that day's main thing: «València · Teatre El Musical», «Barcelona · ensayo». */
  function routeSay(stop: TourStop, main: Row | null, dayRows: readonly Row[]): RouteRowVM['say'] {
    if (!main) return stop.city ? { text: stop.city, lean: false, quiet: false } : null;
    if (dayRows.every((r) => r.kind === 'date' && r.date.kind === 'day_off')) {
      const title = main.kind === 'date' ? main.date.title?.trim() : null;
      return { text: title || dateKindLabel('day_off').toLocaleLowerCase(), lean: false, quiet: true };
    }
    /* THE «?» IS THE OPTION'S, NOT THE STOP'S (revisión 228, H10): a stop with
       a firm day is named straight, as the Month names it; the option's day
       says it by its own hour and its dashed bar. */
    const all = rowsByDay(stop.marks).flatMap((d) => d.rows);
    const lean = all.length > 0 && all.every((r) => held(r.slip));
    const city = cityOf(stop, all);
    const venue = main.kind === 'perf' ? venueOf([main]) : null;
    const what = main.kind === 'date' ? (main.date.title?.trim() || dateKindLabel(main.date.kind === 'other' && main.date.label ? main.date.label : main.date.kind, voiceOf(main)).toLocaleLowerCase()) : null;
    const second = main.kind === 'perf' ? (venue && venue !== city ? venue : null) : what;
    return { text: `${city}${lean ? '?' : ''}${second ? ` · ${second}` : ''}`, lean, quiet: false };
  }
  /** Where a trip goes, by the name of the stop it goes to (a trip to Toulouse that lands in Balma says Balma); the tour's way home, its own. */
  function legDest(leg: TourLeg, tour: PlanTour | null): string | null {
    const parts = tour?.parts ?? [];
    const k = parts.indexOf(leg);
    const next = k >= 0 ? parts[k + 1] : undefined;
    return next?.t === 'stop' ? cityOf(next, rowsByDay(next.marks).flatMap((d) => d.rows)) || leg.to : leg.to;
  }
  /** What one line holds on one row, read by the open Agenda's own rules. */
  function markAt(line: RouteLine, i: number, f: RouteFrameRow) {
    const cell = line.marks[i] ?? null;
    const m = cell?.item ?? null;
    const dayRows = m?.t === 'stop' ? rowsOn(m.stop.marks, f.day) : [];
    const off = m?.t === 'stop' && dayRows.length > 0 && dayRows.every((r) => r.kind === 'date' && r.date.kind === 'day_off');
    const lm = m?.t === 'leg' ? legMode(m.leg) : null;
    /* THE ROW IS ONE THING (revisión 220, A1): its bar, its words and its
       hour are the day's main thing, by the open Agenda's own rule. */
    const main = m?.t === 'stop' ? mainOf(dayRows) : (lm?.row ?? null);
    const ids = new Set(dayRows.flatMap((r) => (r.kind === 'perf' ? [r.perf.id] : [])));
    const held_ = m?.t === 'stop' ? (main ? held(main.slip) : false) : legLeans(lm?.row ?? null);
    /* TODAY IS HOY'S (revisión 220, A5): with nothing left of it, its piece
       says «Nada previsto» and its bar is not drawn; one rule, `dayAgenda`'s. */
    const quietToday = f.today && !head;
    const segOf = (clash: boolean): RouteRowVM['seg'] =>
      m && !off && !quietToday
        ? { kind: m.t, start: cell!.start, end: cell!.end, held: held_, clash, tone: main?.slip.project ? accentVarFor(main.slip.project) : null }
        : null;
    return { cell, m, dayRows, off, lm, main, ids, held_, segOf };
  }

  /** What a mark says where its run starts: the stop's words, or where a trip goes. */
  function sayOf(m: RouteMark, main: Row | null, dayRows: readonly Row[], lm: ReturnType<typeof legMode> | null, lean: boolean): RouteRowVM['say'] {
    if (m.t === 'stop') return routeSay(m.stop, main, dayRows);
    const to = legDest(m.leg, m.tour);
    return { text: `→ ${to ?? lm!.word}${lean ? '?' : ''}${to ? ` · ${lm!.word.toLocaleLowerCase()}` : ''}`, lean, quiet: false };
  }
  /* WHAT IS OPEN IS MARKED ONCE (revisión 228, H4): the door touched, not
     every door of the piece (a tour's parts, each line's days of it); opened
     from elsewhere, its first door. */
  const routeTouched = new SvelteMap<string, string>();
  /* AND WHAT OPENS IS SEEN (H4): a piece opened low on a phone comes into view
     once it has unfolded, never under the thumb's island or the stuck heads. */
  function seePiece(e: PlanEntry) {
    const last = days[days.length - 1] ?? '';
    const at = partLast(e) > last ? last : partLast(e);
    setTimeout(async () => {
      await tick();
      // `nearest` keeps one already in view; the island's room is the page's scroll padding, the heads' the piece's margin.
      document.querySelector<HTMLElement>(`.rt__piece[data-day="${at}"]`)?.scrollIntoView({ block: 'nearest', behavior: calmMotion ? 'auto' : 'smooth' });
    }, DAY_UNFOLD.duration + 20);
  }

  // ── EL TABLERO (ADR-336): the Ruta, a line per show or per person ────
  /* Each line is the plan of its own rows, by the same rule (`planTours`):
     its tours, its stops, its trips, on the same rows. What is said on the
     right is the whole Ruta's; a line's tramo opens the same piece the
     Ruta's would, in its place. */
  let boardLanes = $derived.by(() => {
    if (!board || !routeLanes) return null;
    const breaks = routeBreaks(routeFrameRows, routePieces.keys());
    const people = board.axis === 'person' && showAbsences ? blackouts.filter((b) => !b.company) : [];
    return board.lines.map((ln) => {
      const sub = { ...input, performances: livePerfs.filter((p) => ln.ids.has(p.id)), dates: liveDates.filter((d) => ln.ids.has(d.id)) };
      const { marks, names } = tourMarks(sub, { tourLines, everyone: true });
      // A group's absences go down its one line, its people's all (ADR-338: an absence that cuts nothing parts nobody).
      const who = lineMembers(ln);
      const mine = people.filter((b) => Boolean(b.personId) && who.includes(b.personId!));
      return {
        ln,
        line: routeLine(days, planTours(marks, names), { breaks }),
        // Every lane of them: two absences of a group's people on one day are both kept (`stackedOn`).
        away: mine.length ? packSpans(days, mine.map((b) => ({ key: b.id, first: b.from, last: b.to, item: b })), breaks) : null,
      };
    });
  });
  /** The piece a line's tramo opens: the whole Ruta's entry that holds it (a person's days of a tour open the tour). */
  function wholeOf(e: PlanEntry): PlanEntry | null {
    const day = partFirst(e);
    if (e.t === 'leg') {
      return (
        plan.entries.find((x) => x.t === 'leg' && x.day === e.day && x.to === e.to) ??
        plan.entries.find((x) => x.t === 'tour' && x.parts.some((p) => p.t === 'leg' && p.day === e.day && p.to === e.to)) ??
        holding(day)
      );
    }
    if (e.t === 'tour') return plan.entries.find((x) => x.t === 'tour' && x.key === e.key && x.first <= day && day <= x.last) ?? holding(day);
    const ref = e.marks.find((m) => m.ref)?.ref?.id;
    return plan.entries.find((x) => x.t !== 'leg' && holds(x, day) && x.marks.some((m) => m.ref?.id === ref)) ?? holding(day);
  }
  function laneAt(b: NonNullable<typeof boardLanes>[number], i: number, f: RouteFrameRow): RouteLaneVM {
    const { cell, m, off, ids, segOf, main, dayRows, lm, held_ } = markAt(b.line, i, f);
    /* THE CLASH IS SEEN ALWAYS (ADR-332 § 6), by the Ruta's rule; by person,
       only on the line of whom it is about (or on every line, the company closed). */
    const c = m?.t === 'stop' ? firmOn(f.day, ids) : null;
    const mineClash = Boolean(c) && (board!.axis !== 'person' || c!.company === true || lineMembers(b.ln).some((id) => (c!.person_ids ?? []).includes(id)));
    const whole = cell?.head && m && !off && !f.today ? wholeOf(markOpens(m)) : null;
    const tray = b.line.trays[i];
    const a = b.away ? stackedOn(b.away, i) : null;
    const seg = segOf(mineClash);
    /* A DOUBLE IS SEEN (revisión 228, H3): two shows on one line's day draw
       the day's bar in two, each half in its show's tone (an option dashed);
       what else the day holds stays the phrase's «+1». One show, one bar. */
    const others = [...dayRows, ...b.line.extra[i]!.flatMap((x) => (x.t === 'stop' ? rowsOn(x.stop.marks, f.day) : []))].filter(
      (r) => r.slip.project && main?.slip.project && r.slip.project.id !== main.slip.project.id,
    );
    const second = seg && seg.kind === 'stop' ? mainOf(others) : null;
    // Its own words, not the row's: whose line, which day, where (H8).
    const own = cell?.head && m ? sayOf(m, main, dayRows, lm, held_) : null;
    const door = `${b.ln.key}|${f.day}`;
    return {
      seg,
      also: second ? { kind: 'stop', start: true, end: true, held: held(second.slip), clash: false, tone: accentVarFor(second.slip.project!) } : null,
      tray: tray ? { start: tray.start, end: tray.end } : null,
      away: a,
      tramo: whole
        ? {
            key: entryKey(whole),
            door,
            rows: cell!.rows,
            label: `${b.ln.name} · ${shortDay(f.day)}${own ? ` · ${own.text}` : ''}`,
            open: whole.t !== 'leg' && routeIsOpen(whole),
            on: whole.t !== 'leg' && routeIsOpen(whole) && routeTouched.get(entryKey(whole)) === door,
          }
        : null,
    };
  }
  let boardHeads = $derived(
    board?.lines.map(
      (l): RouteHeadVM => ({
        key: l.key,
        kind: l.kind,
        name: l.name,
        word: l.word,
        accent: l.project ? accentVarFor({ slug: l.project.slug ?? null, accent: l.project.accent }) : null,
        initials: l.project?.initials ?? null,
        members: l.members,
        marks: l.marks,
      }),
    ),
  );

  let routeRows = $derived.by((): RouteRowVM[] => {
    if (!routeLanes) return [];
    const { line, aways } = routeLanes;
    const lastDay = days[days.length - 1] ?? '';
    const marked = new Set<string>();
    return routeFrameRows.map((f, i) => {
      const { cell, m, dayRows, off, lm, main, ids, held_, segOf } = markAt(line, i, f);
      const clash = m?.t === 'stop' ? clashOn(f.day, ids) : null;
      const opens = m ? markOpens(m) : null;
      let say: RouteRowVM['say'] = cell?.head && m ? sayOf(m, main, dayRows, lm, held_) : null;
      /* A DAY WITH A CLASH SAYS WHERE, THEN THE CLASH (revisión 228, H10): its
         city, never crushed out by it, and the clash after, fading if it must. */
      if (clash && m?.t === 'stop') say = { text: cityOf(m.stop, rowsByDay(m.stop.marks).flatMap((d) => d.rows)), lean: false, quiet: false };
      const closed = line.closed[i];
      if (!say && closed?.head) {
        const to = closed.item.to;
        say = {
          text: closed.item.from === to ? t('planner.bar_closed', L) : t('planner.route_closed_until', L, { day: to > lastDay ? dayWithMonth(to) : sameMonth(f.day, to) ? dayNum(to) : dayWithMonth(to) }),
          lean: false,
          quiet: true,
        };
      }
      const hh = main ? hourOf(main) : null;
      const hot = f.day === urgentDay ? hotOf(dayRows) : null;
      /* NOTHING IS LOST IN SILENCE (revisión 220, A4): what else the day holds
         is a «+1» by the hour, as Hoy's day card counts; it opens with its tramo. */
      const more =
        (main && m?.t === 'stop' ? dayRows.length - 1 : 0) +
        line.extra[i]!.reduce((n, x) => n + (x.t === 'stop' ? Math.max(1, rowsOn(x.stop.marks, f.day).length) : 1), 0) +
        Math.max(0, line.arrive[i]! - 1);
      return {
        ...f,
        // On the Board the lines draw what the one line drew; the words and the hour stay the whole Ruta's.
        seg: boardLanes ? null : segOf(Boolean(clash)),
        lanes: boardLanes?.map((b) => laneAt(b, i, f)),
        tramo: cell?.head && m && !off && opens && !f.today ? rowTramo(opens, `row|${f.day}`, cell.rows, `${shortDay(f.day)} · ${say?.text ?? (opens.t === 'tour' ? list(opens.cities) : '')}`, marked) : null,
        tray: !boardLanes && line.trays[i] ? { start: line.trays[i]!.start, end: line.trays[i]!.end } : null,
        closed: closed ? { start: closed.start, end: closed.end } : null,
        // By person, each absence goes down its person's line; by show, beside them, as on the Ruta.
        aways: (board?.axis === 'person' ? [] : aways).map((lane) => {
          const a = lane[i];
          return a ? { start: a.start, end: a.end, tentative: a.item.tentative, hit: Boolean(a.item.hit) } : null;
        }),
        arrive: m?.t === 'stop' && line.arrive[i]! > 0,
        say,
        clash,
        hot: hot ? { text: t('desk.due_due', L), urgent: true } : null,
        awayNames: aways.flatMap((lane) => {
          const a = lane[i];
          if (!a?.head) return [];
          const name = a.item.subject ?? a.item.label;
          // The clash already says who is missing that day: once, not twice.
          if (clash?.includes(name)) return [];
          return [{ name, text: t(a.item.tentative ? 'planner.agenda_away_t' : 'planner.agenda_away', L, { who: name }), tentative: a.item.tentative }];
        }),
        // An option with no hour yet says it is there, as the Month does («opción?», revisión 220, M6).
        hh: hh ? { text: `${hh}${held_ ? '?' : ''}`, lean: held_ } : main?.kind === 'perf' && held_ ? { text: `${t('planner.hold_plain', L)}?`, lean: true } : null,
        more: more > 0 && !f.today ? t('desk.coming_more', L, { n: more }) : null,
        piece: routePieces.has(f.day),
      };
    });
  });
  function rowTramo(opens: PlanEntry, door: string, rows: number, label: string, marked: Set<string>): RouteRowVM['tramo'] {
    const key = entryKey(opens);
    const open = opens.t !== 'leg' && routeIsOpen(opens);
    const touched = routeTouched.get(key);
    const on = open && (touched === door || (touched === undefined && !marked.has(key)));
    if (on) marked.add(key);
    return { key, door, rows, label, open, on };
  }
  function onTramo(key: string, from: Element, door?: string) {
    const e = plan.entries.find((x) => entryKey(x) === key);
    if (!e) return;
    if (e.t === 'leg') {
      const lm = legMode(e);
      if (lm.row?.kind === 'date' && onDateOpen) onDateOpen(lm.row.date, from);
      else onDayOpen?.(e.day);
      return;
    }
    if (routeIsOpen(e)) {
      routeOpen.delete(key);
      routeTouched.delete(key);
      if (openDay && holds(e, openDay)) onDayOpen?.(openDay);
    } else {
      routeOpen.add(key);
      if (door) routeTouched.set(key, door);
      seePiece(e);
    }
  }
  const routeInitial = (iso: string) => localeWeekdayShort(iso, locale).charAt(0).toLocaleUpperCase();
  const routeMonth = (iso: string) => `${monthName(iso)} ${iso.slice(0, 4)}`;
</script>

{#snippet mark(project: Slip['project'] | null | undefined)}
  {#if project && marksShown}<IdentityMark mini accent={accentVarFor(project)} name={project.name} initials={project.initials} />{/if}
{/snippet}

{#snippet opened(day: string)}
  {#if dayBody && openDay === day}
    <div class="ag__open" data-day={day} data-testid="agenda-day" in:slide={DAY_UNFOLD} out:slide={DAY_FOLD}>
      {@render dayBody(day)}
    </div>
  {/if}
{/snippet}

<!-- An option decides from its line (the coordinator, 03-12): «Decidir» opens
     the one piece that confirms or releases (`HoldDecide`), under the line. -->
{#snippet decide(row: Row, hot: boolean)}
  {#if row.kind === 'perf'}
    <div class="ag-decide" data-testid="agenda-decide">
      <button
        type="button"
        class="ag-decide__door hit"
        class:ag-decide__door--hot={hot}
        aria-expanded={deciding === row.perf.id}
        onclick={() => (deciding = deciding === row.perf.id ? null : row.perf.id)}>{t('desk.urgent_verb_hold', L)} ›</button
      >
      {#if deciding === row.perf.id}
        <div class="ag-decide__acts" transition:slide={DAY_UNFOLD}>
          <HoldDecide id={row.perf.id} status={row.perf.status} locale={L} onsaved={holdSaved} onfailed={holdFailed} />
        </div>
      {/if}
    </div>
  {/if}
{/snippet}

<!-- «Falta», each word with its ring (rule 23): amber only for the screen's one hurry. -->
{#snippet missWords(words: AgendaMissing['words'], cls: string)}
  {#each words as w (w.text)}<span class="missing-word {cls}" class:missing-word--urgent={w.urgent && urgent.holds} data-testid="agenda-missing"
      >{#if w.dot}<i class="missing-dot missing-dot--s" class:missing-dot--urgent={w.urgent && urgent.holds} aria-hidden="true"></i>{/if}{w.text}</span
    >{/each}
{/snippet}

<!-- An absence with «Quién falta» on: the face of the house, the name, its days. -->
{#snippet awayLine(l: AwayLine)}
  {@const b = blackoutById.get(l.id)}
  {@const who = b?.subject ?? b?.label ?? ''}
  {@const one = sameMonth(l.from, l.to)}
  {@const at = (d: string) => (one ? shortDay(d) : dayWithMonth(d))}
  {@const span =
    l.from === l.to
      ? shortDay(l.from)
      : l.to === addDays(l.from, 1)
        ? t('planner.agenda_and', L, { a: at(l.from), b: at(l.to) })
        : l.to > (days.at(-1) ?? l.to)
          ? t('planner.agenda_days_from', L, { day: shortDay(l.from) })
          : t('planner.agenda_days_span', L, { from: at(l.from), to: at(l.to) })}
  <button
    type="button"
    class="ag-quiet ag-away away-line"
    class:away-line--tent={b?.tentative}
    aria-expanded={onDayOpen ? openDay === l.day : undefined}
    data-testid="agenda-away"
    data-day={l.day}
    onclick={() => onDayOpen?.(l.day)}
    ><Avatar size="2xs" name={who} home decorative /><span class:guess={b?.tentative}
      >{span} · {t(b?.tentative ? 'planner.agenda_away_t' : 'planner.agenda_away', L, { who })}</span
    ></button
  >
  {#if openDay === l.day}{@render opened(l.day)}{/if}
{/snippet}

<!-- A ficha per city (ADR-332 § 2): its city in serif, the venue under it,
     a row per day: day, what, «faltan» (open only), hour; an option says
     «Decidir» under its row; the ficha's notes, one line at its foot. -->
{#snippet stopCard(stop: TourStop)}
  {@const byDay = rowsByDay(stop.marks)}
  {@const rows = byDay.flatMap((d) => d.rows)}
  {@const projects = projectsOf(rows)}
  {@const one = projects.length === 1}
  {@const venue = venueOf(rows)}
  {@const lean = rows.length > 0 && rows.every((r) => held(r.slip))}
  {@const notes = notesOf(byDay.map((d) => d.day))}
  <article class="ag-stop" class:ag-stop--hold={lean} data-testid="agenda-stop" data-first={stop.first}>
    <header class="ag-stop__head" class:ag-stop__head--bare={!one || !marksShown}>
      {#if one && marksShown}<span class="ag-stop__mark">{@render mark(projects[0])}</span>{/if}
      <span class="ag-stop__where">
        <span class="ag-stop__city" class:guess={lean}>{cityOf(stop, rows)}{#if lean}?{/if}</span>
        {#if venue && venue !== cityOf(stop, rows)}<span class="ag-stop__venue">{venue}</span>{/if}
      </span>
    </header>
    <ul class="ag-stop__rows">
      {#each byDay as { day, rows: dayRows } (day)}
        {@const trips = stop.trips?.filter((l) => l.day === day) ?? []}
        <!-- A trip to this very city on one of its days (225): a row of its day, read as the tour's thread. -->
        {#each trips as leg, j (`${leg.to}${j}`)}
          {@const lm = legMode(leg)}
          {@const lean = legLeans(lm.row)}
          {@const hh = lm.row ? hourOf(lm.row) : null}
          <li class="ag-row ag-row--trip" class:ag-row--past={day < todayIso} class:ag-row--open={openDay === day} data-testid="agenda-trip" data-day={day}>
            <button
              type="button"
              class="ag-row__door"
              onclick={(e) => (lm.row?.kind === 'date' && onDateOpen ? onDateOpen(lm.row.date, e.currentTarget) : onDayOpen?.(day))}
            >
              <span class="ag-row__day" class:guess={lean}>{j === 0 ? shortDay(day) : ''}</span>
              <span class="ag-row__what"><span class:guess={lean}><span class="ag-leg__arrow" aria-hidden="true">→</span>{lm.word}{#if lean}?{/if}</span></span>
              <span class="ag-row__hh" class:guess={lean}>{hh ?? ''}</span>
            </button>
          </li>
        {/each}
        {#each dayRows as row, i (row.key)}
          {@const miss = row.kind === 'perf' ? missingOf?.(row.perf) : undefined}
          {@const clash = rowClash(row)}
          {@const hh = hourOf(row)}
          <li
            class="ag-row"
            class:ag-row--clash={Boolean(clash)}
            class:ag-row--past={day < todayIso}
            class:ag-row--open={openDay === day}
            data-testid="agenda-row"
            data-day={day}
            data-family={row.slip.cert}
            data-kind={row.kind === 'date' ? row.date.kind : 'performance'}
          >
            <button
              type="button"
              class="ag-row__door"
              aria-expanded={onDayOpen ? openDay === day : undefined}
              onclick={(e) => (row.kind === 'date' && row.date.kind === 'travel_day' && onDateOpen ? onDateOpen(row.date, e.currentTarget) : onDayOpen?.(day))}
            >
              <span class="ag-row__day" class:guess={held(row.slip)}>{i === 0 && trips.length === 0 ? shortDay(day) : ''}</span>
              <span class="ag-row__what">
                {#if !one}{@render mark(row.slip.project)}{/if}
                <span class:guess={held(row.slip)}>{whatOf(row)}{#if held(row.slip)}?{/if}</span>
                {@render missWords(miss?.words ?? [], 'ag-row__miss')}
                {#if clash}<span class="ag-clash" data-testid="agenda-clash">{clash}</span>{/if}
              </span>
              <span class="ag-row__hh" class:guess={held(row.slip)}
                >{#if hh}{hh}{:else if miss?.noTime}<span class="missing-word">{noHourWord}</span>{/if}</span
              >
            </button>
            {#if isOption(row)}{@render decide(row, Boolean(miss?.words.some((w) => w.urgent && urgent.holds)))}{/if}
          </li>
        {/each}
      {/each}
    </ul>
    {#if notes}
      <button type="button" class="ag-stop__notes hit" data-testid="agenda-notes" onclick={() => onDayOpen?.(notes.day)}
        >{t(notes.n === 1 ? 'planner.agenda_note_one' : 'planner.agenda_note_n', L, { n: notes.n })} ›</button
      >
    {/if}
  </article>
  {#each byDay as { day } (day)}{@render opened(day)}{/each}
{/snippet}

<!-- The thread of the trip (ADR-332 § 1): its mode, its day, its hour;
     an option leans with its «?» and its thread goes dashed. -->
{#snippet legLine(leg: TourLeg, last: boolean)}
  {@const lm = legMode(leg)}
  {@const lean = legLeans(lm.row)}
  {@const hh = lm.row ? hourOf(lm.row) : null}
  <p class="ag-leg" class:ag-leg--guess={lean} data-testid="agenda-leg" data-day={leg.day}>
    <button
      type="button"
      class="ag-leg__door"
      onclick={(e) => (lm.row?.kind === 'date' && onDateOpen ? onDateOpen(lm.row.date, e.currentTarget) : onDayOpen?.(leg.day))}
      ><span class="ag-leg__arrow" aria-hidden="true">→</span><span class:guess={lean}
        >{lm.word}{#if last && leg.to}{' '}{t('planner.slip_to', L)} {leg.to}{/if}{#if lean}?{/if} · {legDay(leg.day)}{#if hh}{' '}· {hh}{/if}</span
      ></button
    >
  </p>
{/snippet}

<!-- THE TOUR OPEN: a sunk tray, its head, a ficha per city, the trips between;
     its absences («Quién falta» on) at its foot, inside it. -->
{#snippet tray(tour: PlanTour, fold?: () => void)}
  <section class="ag-tray" data-testid="agenda-tour" data-first={tour.first}>
    <svelte:element
      this={fold ? 'button' : 'header'}
      class="ag-tray__head"
      class:ag-tray__head--fold={Boolean(fold)}
      {...fold ? { type: 'button', onclick: fold, 'aria-expanded': 'true' } : {}}
    >
      <span class="ag-tray__name"><b>{t('planner.agenda_tour', L)}</b> · {list(tour.cities)}</span>
      <span class="ag-tray__span">{trayRange(tour.first, tour.last)}{#if fold}<span class="ag-tray__fold" aria-hidden="true">›</span>{/if}</span>
    </svelte:element>
    {#each tour.parts as part, i (part.t === 'leg' ? `l${part.day}${part.to}` : `s${part.first}${part.city}`)}
      {#if part.t === 'leg'}
        {@render legLine(part, i === tour.parts.length - 1)}
      {:else}
        {@render stopCard(part)}
      {/if}
    {/each}
    {#each toursAways(tour) as a (a.key)}{@render awayLine(a)}{/each}
  </section>
{/snippet}

<!-- «Después»: one line per thing; the line is the door (rule 10). -->
{#snippet line(l: AgendaLine, past: boolean)}
  {#if l.t === 'free'}
    <p class="ag-quiet" data-testid="agenda-free" data-day={l.day}>{t('planner.agenda_free_days', L, { n: l.nights })}</p>
  {:else if l.t === 'closed'}
    {@const [a, b] = bareSpan(l.from, l.to)}
    <p class="ag-quiet" data-testid="agenda-closed" data-day={l.day}>
      {l.from === l.to ? t('planner.agenda_closed_day', L, { day: a }) : t('planner.agenda_closed_span', L, { from: a, to: b })}
    </p>
  {:else if l.t === 'away'}
    {@render awayLine(l)}
  {:else if l.entry.t === 'tour'}
    {@const tour = l.entry}
    {#if openTours.has(tourKey(tour))}
      {@render tray(tour, () => openTours.delete(tourKey(tour)))}
    {:else}
      {@const rows = rowsByDay(tour.marks).flatMap((d) => d.rows)}
      {@const perfs = rows.filter((r) => r.kind === 'perf')}
      {@const firm = new Set(perfs.filter((r) => !held(r.slip)).map((r) => r.perf.id)).size}
      {@const opts = new Set(perfs.filter((r) => held(r.slip)).map((r) => r.perf.id)).size}
      {@const voice = perfs[0] ? voiceOf(perfs[0]) : undefined}
      {@const shows = firm === 1 ? `1 ${t('planner.kind_show', L, undefined, voice)}` : firm > 1 ? t('desk.shows_n', L, { n: firm }, voice) : null}
      {@const options = opts === 1 ? t('planner.agenda_options_one', L) : opts > 1 ? t('planner.agenda_options_n', L, { n: opts }) : null}
      {@const count = shows && options ? t('planner.agenda_and', L, { a: shows, b: options }) : (shows ?? options)}
      {@const venue = venueOf(perfs)}
      {@const clash = tourClash(tour)}
      {@const hot = hotOf(perfs)}
      {@const projects = projectsOf(rows)}
      {@const aways = toursAways(tour)}
      <button
        type="button"
        class="ag-line ag-line--tour"
        class:ag-line--clash={Boolean(clash)}
        class:ag-line--past={past}
        aria-expanded="false"
        data-testid="agenda-tour-line"
        data-first={tour.first}
        onclick={() => openTours.add(tourKey(tour))}
      >
        <span class="ag-line__date">{lineDate(tour.first, tour.last)}</span>
        <span class="ag-line__mark">{#if projects.length === 1}{@render mark(projects[0])}{/if}</span>
        <span class="ag-line__main">
          <span class="ag-line__strong"><b>{t('planner.agenda_tour', L)}</b> · {list(tour.cities)}</span>
          {#if count || venue}<span class="ag-line__sub">{[count, venue].filter(Boolean).join(' · ')}</span>{/if}
          {#if hot}<span class="ag-line__hot">{@render missWords([hot.word], 'ag-row__miss')} · {shortDay(hot.day)}</span>{/if}
          {#if clash}<span class="ag-clash" data-testid="agenda-clash">{clash}</span>{/if}
          {#each aways as a (a.key)}
            {@const b = blackoutById.get(a.id)}
            <span class="ag-line__away" class:guess={b?.tentative} data-testid="agenda-tour-away"
              >{shortDay(a.day)} · {t(b?.tentative ? 'planner.agenda_away_t' : 'planner.agenda_away', L, { who: b?.subject ?? b?.label ?? '' })}</span
            >
          {/each}
        </span>
        <span class="ag-line__end" aria-hidden="true">›</span>
      </button>
    {/if}
  {:else if l.entry.t === 'stop'}
    {@const stop = l.entry}
    {@const byDay = rowsByDay(stop.marks)}
    {@const rows = byDay.flatMap((d) => d.rows)}
    {@const main = mainOf(rows)}
    {#if main && rows.every((r) => r.kind === 'date' && r.date.kind === 'day_off')}
      <!-- A loose day off: no news, a quiet line (ADR-332 § 4); a title someone wrote stays as written. -->
      <p class="ag-quiet" data-testid="agenda-off" data-day={stop.first}>
        {lineDate(stop.first, stop.last)} · {main.kind === 'date' && main.date.title?.trim() ? main.date.title.trim() : dateKindLabel('day_off').toLocaleLowerCase()}
      </p>
    {:else if main}
      {@const firstDay = rows.filter((r) => r.day === main.day)}
      {@const also = firstDay.find((r) => r !== main)}
      {@const venue = venueOf([main])}
      {@const firstTrip = stop.trips?.find((x) => x.day === stop.first)}
      {@const trip = firstTrip ? legMode(firstTrip) : null}
      {@const tripAt = trip?.row ? hourOf(trip.row) : null}
      {@const miss = main.kind === 'perf' ? missingOf?.(main.perf) : undefined}
      {@const hot = miss?.words.find((w) => w.urgent && urgent.holds)}
      {@const clash = rowClash(main)}
      {@const lean = held(main.slip)}
      {@const isOpen = openDay !== null && holds(stop, openDay)}
      <button
        type="button"
        class="ag-line"
        class:ag-line--clash={Boolean(clash)}
        class:ag-line--past={past}
        aria-expanded={onDayOpen ? isOpen : undefined}
        data-testid="agenda-line"
        data-day={stop.first}
        onclick={() => onDayOpen?.(isOpen && openDay ? openDay : stop.first)}
      >
        <span class="ag-line__date" class:guess={lean}>{lineDate(stop.first, stop.last)}</span>
        <span class="ag-line__mark">{@render mark(main.slip.project)}</span>
        <span class="ag-line__main">
          <span class="ag-line__strong" class:guess={lean}>{cityOf(stop, rows)}{#if lean}?{/if}</span>
          <span class="ag-line__sub"
            >{#each [trip ? `${trip.word}${tripAt ? ` ${tripAt}` : ''}` : null, main.kind === 'date' ? whatOf(main) : null, venue && !whatOf(main).includes(venue) ? venue : null].filter(Boolean) as part, i (i)}{i > 0 ? ' · ' : ''}{part}{/each}{#if also}
              {@const alsoAt = hourOf(also)}
              {@const alsoWord = alsoWordOf(also)}
              {' · '}{#if also.slip.project?.id !== main.slip.project?.id}{@render mark(also.slip.project)}{' '}{/if}<span class:guess={held(also.slip)}
                >{alsoAt ? t('planner.agenda_also_at', L, { what: alsoWord, time: alsoAt }) : t('planner.agenda_also', L, { what: alsoWord })}</span
              >{/if}</span
          >
          {#if hot}<span class="ag-line__hot">{@render missWords([hot], 'ag-row__miss')}</span>{/if}
          {#if clash}<span class="ag-clash" data-testid="agenda-clash">{clash}</span>{/if}
        </span>
        <span class="ag-line__end ag-line__hh" class:guess={lean}>{hourOf(main) ?? ''}</span>
      </button>
      {#if isOption(main)}{@render decide(main, Boolean(hot))}{/if}
      {#if openDay && holds(stop, openDay)}{@render opened(openDay)}{/if}
    {/if}
  {:else}
    {@const leg = l.entry}
    {@const lm = legMode(leg)}
    {@const lean = legLeans(lm.row)}
    <button
      type="button"
      class="ag-line"
      class:ag-line--past={past}
      data-testid="agenda-line"
      data-day={leg.day}
      onclick={(e) => (lm.row?.kind === 'date' && onDateOpen ? onDateOpen(lm.row.date, e.currentTarget) : onDayOpen?.(leg.day))}
    >
      <span class="ag-line__date" class:guess={lean}>{shortDay(leg.day)}</span>
      <span class="ag-line__mark">{@render mark(lm.row?.slip.project)}</span>
      <span class="ag-line__main">
        <span class="ag-line__strong" class:guess={lean}>→ {leg.to ?? lm.word}{#if lean}?{/if}</span>
        <span class="ag-line__sub" class:guess={lean}>{lm.word}</span>
      </span>
      <span class="ag-line__end ag-line__hh" class:guess={lean}>{lm.row ? (hourOf(lm.row) ?? '') : ''}</span>
    </button>
  {/if}
{/snippet}

<!-- LA RUTA: today's row says Hoy's phrase and hour (the one full piece); the row is its door (`AgendaRoute`). -->
{#snippet routeToday()}
  <span class="ag-route-now__what fade-end" class:guess={head?.leans}
    >{#if head}<PhraseView phrase={head.phrase} leans={head.leans} />{:else}{t('desk.piece_none', L)}{/if}</span
  >
  {#if head?.at}<span class="ag-route-now__at">{head.at}</span>{/if}
{/snippet}

<!-- What a tramo opens on the route: the open Agenda's own piece, in place. -->
{#snippet routePiece(day: string)}
  {#each routePieces.get(day) ?? [] as p (p.t === 'day' ? `d${p.day}` : entryKey(p.entry))}
    {#if p.t === 'day'}
      {@render opened(p.day)}
    {:else if p.entry.t === 'tour'}
      {@const tour = p.entry}
      {@render tray(tour, () => onTramo(tourKey(tour), document.body))}
    {:else if p.entry.t === 'stop'}
      {@render stopCard(p.entry)}
    {/if}
  {/each}
{/snippet}

{#snippet entryOpen(e: PlanEntry)}
  {#if e.t === 'tour'}
    {@render tray(e)}
  {:else if e.t === 'stop'}
    {@render stopCard(e)}
  {:else}
    {@render legLine(e, true)}
  {/if}
{/snippet}

<div class="ag" class:ag--loading={loading} class:ag--bare={!marksShown} data-help-step="planner-agenda">
  {#if onReachStart}
    <button
      type="button"
      class="ag__earlier"
      class:ag__earlier--in={earlierRevealed}
      disabled={pullLoading}
      onclick={() => void fireEarlier()}>{pullPending || pullLoading ? loadingLabel : earlierLabel}</button
    >
  {:else if noEarlierLabel}
    <p class="ag__end">{noEarlierLabel}</p>
  {/if}

  {#if loading}
    <p class="ag__end" role="status">{loadingLabel}</p>
  {/if}

  {#if routed}
    <AgendaRoute
      rows={routeRows}
      awayLanes={board?.axis === 'person' ? 0 : (routeLanes?.aways.length ?? 0)}
      heads={boardHeads}
      headsAside={board?.aside}
      headsLabel={board?.label}
      groupHead={board?.groupHead}
      headsNote={board?.note}
      noteStuck={board?.noteStuck}
      initial={routeInitial}
      monthWord={routeMonth}
      today={routeToday}
      todayFull={head !== null}
      todayOpen={onDayOpen ? openDay === todayIso : undefined}
      todayLabel={`${t('planner.today', L)} · ${shortDay(todayIso)}`}
      onToday={() => onDayOpen?.(todayIso)}
      piece={routePiece}
      {onTramo}
      onFit={board?.onRoom}
    />
  {:else}
    {#if dist.before.length > 0}
      <section class="ag__block ag__block--before" data-testid="agenda-before">
        <BlockHead title={t('planner.agenda_before', L)} />
        {#each withMonths(dist.before, '') as { line: l, month } (l.key)}
          {#if month}<h3 class="ag__month">{monthName(month)} <small class="ag__month-yr">{month.slice(0, 4)}</small></h3>{/if}
          {@render line(l, true)}
        {/each}
      </section>
    {/if}

    {#if todayInView}
      <!-- TODAY IS ALWAYS THE BIG PIECE (rule 4): full with Hoy's phrase, or hollow. -->
      {#if head}
        <button
          type="button"
          class="ag-now on-focus"
          class:ag-now--hold={head.leans}
          data-testid="agenda-today"
          data-day={todayIso}
          aria-expanded={onDayOpen ? openDay === todayIso : undefined}
          onclick={() => onDayOpen?.(todayIso)}
        >
          <span class="ag-now__eye">
            <span class="ag-now__who"
              >{#if head.eyeProject}<IdentityMark mini accent={accentVarFor(head.eyeProject)} name={head.eyeProject.name} initials={head.eyeProject.initials} />{/if}<span
                class:ag-now__rel--now={head.eyeNow}>{head.eye || t('planner.today', L)}</span
              > · {shortDay(todayIso)}</span
            >
            {#if head.rest}<span class="ag-now__rest">{head.rest}</span>{/if}
          </span>
          <span class="ag-now__lead">
            <span class="ag-now__what"><PhraseView phrase={head.phrase} leans={head.leans} /></span>
            {#if head.at}<span class="ag-now__at">{head.at}</span>{/if}
          </span>
          {#if head.sub}<span class="ag-now__sub" class:guess={head.leans}>{head.sub}</span>{/if}
          {#if todaySteps > 0}<span class="ag-now__steps">{stepsFoldLabel(todaySteps)}</span>{/if}
        </button>
      {:else}
        <button
          type="button"
          class="ag-now ag-now--hollow"
          data-testid="agenda-today"
          data-day={todayIso}
          aria-expanded={onDayOpen ? openDay === todayIso : undefined}
          onclick={() => onDayOpen?.(todayIso)}
        >
          <span class="ag-now__eye"><span class="ag-now__who">{t('planner.today', L)} · {shortDay(todayIso)}</span></span>
          <span class="ag-now__lead"><span class="ag-now__what">{t('desk.piece_none', L)}</span></span>
          {#if dist.next}
            <span class="ag-now__sub"
              >{t('desk.piece_next', L, {
                next:
                  dist.next.t === 'tour'
                    ? `${t('planner.agenda_tour', L)} · ${list(dist.next.cities)}, ${shortDay(dist.next.first)}`
                    : dist.next.t === 'stop'
                      ? `${cityOf(dist.next, rowsByDay(dist.next.marks).flatMap((d) => d.rows))}, ${shortDay(dist.next.first)}`
                      : `→ ${dist.next.to ?? ''}, ${shortDay(dist.next.day)}`,
              })}</span
            >
          {/if}
        </button>
      {/if}
      {@render opened(todayIso)}
    {/if}
    <!-- Also when today is out of the book (a link that names a day starts it there). -->
    {#if openDay && !openAnchored}{@render opened(openDay)}{/if}

    {#if dist.next}
      <section class="ag__block" data-testid="agenda-next">
        <BlockHead title={t('planner.agenda_next', L)} />
        {@render entryOpen(dist.next)}
      </section>
    {/if}

    {#if dist.after.length > 0}
      <section class="ag__block" data-testid="agenda-after">
        <BlockHead title={t('planner.agenda_after', L)} />
        {#each withMonths(dist.after, dist.next ? (dist.next.t === 'leg' ? dist.next.day : dist.next.last) : todayIso) as { line: l, month } (l.key)}
          {#if month}<h3 class="ag__month" data-month={month.slice(0, 7)}>{monthName(month)} <small class="ag__month-yr">{month.slice(0, 4)}</small></h3>{/if}
          {@render line(l, false)}
        {/each}
      </section>
    {/if}

    {#if !loading && !dist.next && dist.after.length === 0 && dist.before.length === 0 && !head}
      <p class="ag__empty">{emptyLabel}</p>
    {/if}
  {/if}

  {#if endLabel}
    <p class="ag__end">
      {endLabel}{#if endBeyond}{' · '}<button type="button" class="ag__beyond hit" onclick={endBeyond.onGo}
          >{endBeyond.label} ›</button
        >{/if}
    </p>
  {:else if onReachEnd && !endStop}
    <div class="ag__sentinel" bind:this={endSentinel} aria-hidden="true"></div>
  {/if}
</div>

<style>
  @layer components {
    /* ONE READING COLUMN (ADR-332 § 4): the measure of the drawing. What
       opens in place brings its own margin (the open day's notes and steps
       sit on its right, ADR-252), beside the column: opening a day moves
       nothing already on screen (revisión 218, 10). The list is as wide as
       column and margin; every piece keeps the column's measure, the open
       day reaches into the room the margin has. */
    .ag {
      container: agenda / inline-size;
      display: grid;
      gap: var(--space-m);
      align-content: start;
      max-inline-size: calc(var(--agenda-measure) + var(--agenda-open-margin));
      transition: opacity var(--transition);
    }
    .ag > * {
      max-inline-size: var(--agenda-measure);
    }
    .ag__open {
      --ag-room: clamp(0px, 100cqi - var(--agenda-measure), var(--agenda-open-margin));
      inline-size: calc(100% + var(--ag-room));
      min-inline-size: 0;
    }
    .ag--loading {
      opacity: 0.6;
    }
    .ag__block {
      display: grid;
      gap: var(--space-s);
      min-inline-size: 0;
    }
    .ag__block--before {
      opacity: 0.75;
    }
    .ag__empty {
      padding-block: var(--space-xl);
      text-align: center;
      font-family: var(--font-display);
      font-style: italic;
      color: var(--text-faint);
    }

    /* «↑ earlier months»: the one way back on a phone (no wheel to overpull),
       so it stays, quiet and tucked against what follows. */
    .ag__earlier {
      display: block;
      inline-size: 100%;
      margin-block-end: calc(-1 * var(--space-s));
      padding-block: var(--space-2xs);
      border: 0;
      background: none;
      text-align: center;
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      letter-spacing: var(--tracking-l);
      text-transform: uppercase;
      color: var(--text-faint);
      cursor: pointer;
      transition: color var(--transition);
    }
    .ag__earlier--in,
    .ag__earlier:focus-visible,
    .ag__earlier:hover {
      color: var(--text-color);
    }
    .ag__earlier:disabled {
      cursor: default;
    }
    .ag__end {
      margin: 0;
      padding-block: var(--space-s);
      text-align: center;
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      letter-spacing: var(--tracking-l);
      text-transform: uppercase;
      color: var(--text-faint);
    }
    .ag__beyond {
      font: inherit;
      letter-spacing: inherit;
      text-transform: inherit;
      color: var(--text-color);
      background: none;
      border: 0;
      padding: 0;
      cursor: pointer;
    }
    .ag__sentinel {
      block-size: var(--line-hairline);
    }
    /* A landing (`Now`, ‹ ›) goes under the stuck title row: whatever has a
       day is where `Now` can land (`firstAgendaPlaceFrom` reads `data-day`). */
    [data-day],
    .ag-tray,
    .ag-stop,
    .ag__month {
      scroll-margin-block-start: var(--month-axis-top, calc(var(--header-height) + 3rem));
    }
    /* One rule under a heading, not two: the first line after it drops its own. */
    .ag__month + .ag-line,
    :global(.block-head) + .ag-line {
      border-block-start: 0;
    }
    .ag__month {
      margin: var(--space-s) 0 0;
      padding-block-end: var(--space-2xs);
      border-block-end: var(--line-hairline) solid var(--month-rule);
      font-family: var(--font-display);
      font-size: var(--text-l);
      font-weight: 400;
      color: var(--text-color);
    }
    .ag__month-yr {
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      letter-spacing: var(--tracking-l);
      color: var(--text-muted);
    }

    /* ── TODAY · the screen's one filled surface (rule 1) ── */
    .ag-now {
      display: grid;
      gap: var(--space-xs);
      inline-size: 100%;
      padding: var(--space-m);
      border: 0;
      border-radius: var(--radius-xl);
      font: inherit;
      text-align: start;
      cursor: pointer;
    }
    .ag-now--hold {
      border: var(--line-hairline) dashed var(--surface-focus-muted);
    }
    /* The same piece with nothing in it: no fill, its edge (rule 4). */
    .ag-now--hollow {
      background: transparent;
      color: var(--text-color);
      border: var(--line-hairline) solid var(--surface-hollow-edge);
      padding-block: var(--space-s);
    }
    .ag-now__eye {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: var(--space-2xs) var(--space-s);
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      letter-spacing: var(--mono-letter-spacing-loose);
      text-transform: uppercase;
      color: var(--surface-focus-muted);
    }
    .ag-now--hollow .ag-now__eye {
      color: var(--text-faint);
    }
    .ag-now__who {
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
    }
    /* «Ahora» says so with a step of weight, never by colour alone. */
    .ag-now__rel--now {
      color: var(--text-color);
      font-weight: var(--today-weight);
    }
    .ag-now__rest {
      font-variant-numeric: tabular-nums;
    }
    /* The phrase and its hour, one size (rule 6): the screen's one headline. */
    .ag-now__lead {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: var(--space-xs) var(--space-s);
      font-family: var(--font-display);
      font-size: var(--display-piece);
      line-height: 1.15;
    }
    .ag-now--hollow .ag-now__lead {
      color: var(--heading-color);
      font-size: var(--text-l);
    }
    .ag-now__what {
      flex: 1 1 10rem; /* the phrase's least before its hour drops under it */
      min-inline-size: 0;
      text-wrap: balance;
    }
    .ag-now__at {
      flex: none;
      margin-inline-start: auto;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .ag-now__sub {
      font-size: var(--text-s);
      line-height: 1.4;
      color: var(--surface-focus-muted);
    }
    .ag-now--hollow .ag-now__sub {
      color: var(--text-muted);
    }
    .ag-now__steps {
      margin-block-start: var(--space-xs);
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      letter-spacing: var(--tracking-l);
      text-transform: uppercase;
      color: var(--surface-focus-ink);
    }

    /* ── THE TOUR · a sunk tray (rule 2: the ground), fichas on it ── */
    .ag-tray {
      /* The thread falls under the centre of the ficha's mark: its padding,
         its edge and half the 5:3 box. */
      --ag-stop-pad: var(--space-m);
      --ag-thread: calc(var(--ag-stop-pad) + var(--line-hairline) + var(--mark-mini) * 5 / 6);
      display: grid;
      gap: var(--space-2xs);
      padding: var(--space-s);
      border-radius: var(--radius-l);
      background: var(--tour-tray);
    }
    .ag--bare .ag-tray {
      --ag-thread: var(--ag-stop-pad);
    }
    .ag-tray__head {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: var(--space-s);
      padding: var(--space-2xs) var(--space-xs) var(--space-xs);
      border: 0;
      background: none;
      font: inherit;
      text-align: start;
      color: inherit;
    }
    /* The open tour of «Después» folds from its head: a whole touch's reach,
       and its chevron says so. */
    .ag-tray__head--fold {
      align-items: center;
      min-block-size: var(--touch-target);
      padding-block: 0;
      cursor: pointer;
    }
    .ag-tray__fold {
      display: inline-block;
      margin-inline-start: var(--space-xs);
      rotate: -90deg;
      font-family: var(--font-body);
    }
    .ag-tray__name {
      font-size: var(--text-m);
      color: var(--text-muted);
    }
    .ag-tray__name b {
      font-weight: var(--lead-weight);
      color: var(--text-color);
    }
    .ag-tray__span {
      flex: none;
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      color: var(--text-muted);
    }

    /* A ficha (rule 2): raised paper, a fine rule, a large radius. */
    .ag-stop {
      display: grid;
      gap: var(--space-xs);
      padding: var(--space-s) var(--space-m);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-l);
      background: var(--bg-ultra-light);
    }
    .ag-stop:has(.ag-row--open) {
      border-color: var(--text-color);
    }
    /* A city where everything is an option: no paper yet, a dashed edge (rule 18). */
    .ag-stop--hold {
      background: transparent;
      border-style: dashed;
      border-color: var(--border-color-dark);
    }
    .ag-stop__head {
      display: grid;
      grid-template-columns: calc(var(--mark-mini) * 5 / 3) minmax(0, 1fr);
      column-gap: var(--space-s);
      align-items: baseline;
      padding-block-end: var(--space-xs);
      border-block-end: var(--line-hairline) solid var(--border-color-light);
    }
    .ag-stop__head--bare {
      grid-template-columns: minmax(0, 1fr);
    }
    .ag-stop__mark {
      display: flex;
    }
    /* «1 nota ›»: the ficha's notes, one quiet line at its foot; it opens the day. */
    .ag-stop__notes {
      justify-self: start;
      padding: 0;
      border: 0;
      background: none;
      font: inherit;
      font-size: var(--text-s);
      color: var(--text-muted);
      cursor: pointer;
    }
    .ag-stop__notes:hover {
      color: var(--text-color);
    }
    .ag-stop__where {
      display: grid;
      min-inline-size: 0;
    }
    .ag-stop__city {
      font-family: var(--font-display);
      font-size: var(--text-l);
      line-height: 1.15;
      color: var(--text-color);
      overflow-wrap: anywhere;
    }
    .ag-stop__venue {
      font-size: var(--text-s);
      color: var(--text-muted);
      overflow-wrap: anywhere;
    }
    .ag-stop__rows {
      display: grid;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .ag-row + .ag-row {
      border-block-start: var(--line-hairline) solid var(--border-color-light);
    }
    .ag-row__door {
      display: grid;
      grid-template-columns: 3.5rem minmax(0, 1fr) auto; /* the day's column: «dom 13» in mono */
      column-gap: var(--space-s);
      align-items: baseline;
      inline-size: 100%;
      min-block-size: var(--touch-target);
      padding: var(--space-xs) 0;
      border: 0;
      background: none;
      font: inherit;
      text-align: start;
      color: inherit;
      cursor: pointer;
    }
    .ag-row__day {
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      color: var(--text-muted);
      white-space: nowrap;
    }
    .ag-row__what {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: var(--space-2xs) var(--space-xs);
      min-inline-size: 0;
      color: var(--text-color);
    }
    /* «◌ faltan 2»: the row's own voice, quiet; amber only with hurry (S1). */
    .ag-row__miss {
      font-family: inherit;
      font-size: var(--text-s);
      letter-spacing: normal;
      text-transform: none;
      white-space: nowrap;
    }
    /* The ring sits on the word's middle, a breath before it (revisión 218, 19). */
    .ag-row__miss .missing-dot--s {
      vertical-align: 0.15em;
      margin-inline-end: var(--space-xs);
    }
    .ag-row__miss:not(.missing-word--urgent) {
      color: var(--text-muted);
    }
    .ag-row__hh {
      font-family: var(--font-display);
      font-size: var(--text-l);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      color: var(--text-color);
    }
    .ag-row--past .ag-row__door {
      color: var(--text-faint);
    }
    .ag-row--past .ag-row__what,
    .ag-row--past .ag-row__hh {
      color: var(--text-muted);
    }

    /* THE CLASH (ADR-332 § 6, rule 23): its red, its rule's style and its
       sentence; on a row and on a folded line, with «Quién falta» off too. */
    .ag-clash {
      flex-basis: 100%;
      font-size: var(--text-s);
      font-weight: var(--signal-urgent-weight);
      color: var(--signal-clash);
    }
    /* The rule hangs in the ficha's margin, drawn apart from the row: its
       columns (the day, the hour) stay where every row has them. */
    .ag-row--clash,
    .ag-line--clash {
      position: relative;
    }
    .ag-row--clash::before,
    .ag-line--clash::before {
      content: '';
      position: absolute;
      inset-block: 0;
      inset-inline-start: calc(-1 * (var(--space-xs) + var(--line-thick)));
      border-inline-start: var(--line-thick) var(--signal-clash-style) var(--signal-clash);
    }
    /* On a folded tour the rule is its tray's edge, clipped by its corners. */
    .ag-line--tour.ag-line--clash {
      overflow: hidden;
    }
    .ag-line--tour.ag-line--clash::before {
      inset-inline-start: 0;
    }

    /* «Decidir» under an option's line: the door to the one piece that confirms or releases it. */
    .ag-decide {
      display: grid;
      gap: var(--space-xs);
      padding-block-end: var(--space-xs);
      padding-inline-start: calc(3.5rem + var(--space-s));
    }
    .ag-decide__door {
      justify-self: start;
      padding: 0;
      border: 0;
      background: none;
      font: inherit;
      font-size: var(--text-s);
      color: var(--text-color);
      cursor: pointer;
    }
    .ag-decide__door--hot {
      color: var(--signal-urgent);
      font-weight: var(--signal-urgent-weight);
    }
    .ag-decide__acts {
      max-inline-size: 24rem;
    }

    /* THE THREAD OF THE TRIP: a rule down the tray at the city's edge, the
       trip's words beside it; an option's thread is dashed and leans. */
    .ag-leg {
      margin: 0;
      padding-inline-start: var(--ag-thread);
    }
    .ag-leg__door {
      display: block;
      inline-size: 100%;
      min-block-size: var(--touch-target);
      padding: var(--space-xs) 0 var(--space-xs) var(--space-m);
      border: 0;
      border-inline-start: var(--line-hairline) solid var(--border-color-dark);
      background: none;
      font-family: inherit;
      font-size: var(--text-m);
      line-height: inherit;
      text-align: start;
      color: var(--text-muted);
      cursor: pointer;
    }
    .ag-leg--guess .ag-leg__door {
      border-inline-start-style: dashed;
    }
    .ag-leg__arrow {
      margin-inline-end: var(--space-xs);
    }
    .ag-tray > .ag-leg:first-of-type .ag-leg__door,
    .ag-tray__head + .ag-leg .ag-leg__door {
      padding-block-start: 0;
    }

    /* ── «DESPUÉS» · one line each ── */
    .ag-line {
      display: grid;
      grid-template-columns: 4.5rem calc(var(--mark-mini) * 5 / 3) minmax(0, 1fr) auto; /* the date's column: «17 a 21» */
      column-gap: var(--space-s);
      align-items: baseline;
      inline-size: 100%;
      min-block-size: var(--touch-target);
      padding: var(--space-s) 0;
      border: 0;
      border-block-start: var(--line-hairline) solid var(--border-color-light);
      background: none;
      font: inherit;
      text-align: start;
      color: inherit;
      cursor: pointer;
    }
    /* A folded tour: its thin tray bleeds into the gutter so its date, mark
       and name sit on the same rails as every other line. */
    .ag-line--tour {
      margin-inline: calc(-1 * var(--space-s));
      inline-size: calc(100% + 2 * var(--space-s));
      padding-inline: var(--space-s);
      border: 0;
      border-radius: var(--radius-l);
      background: var(--tour-tray);
    }
    .ag-line--tour + .ag-line,
    .ag-line + .ag-line--tour {
      border-block-start: 0;
    }
    .ag-line--past {
      color: var(--text-muted);
    }
    .ag-line__date {
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      color: var(--text-muted);
      white-space: nowrap;
    }
    /* The mark keeps to the first line, by the name (baseline), however long
       the line, lifted to the name's middle: a box centres on letters, not on
       the line under them. */
    .ag-line__mark {
      display: flex;
      translate: 0 -0.17em;
    }
    .ag--bare .ag-line {
      grid-template-columns: 4.5rem minmax(0, 1fr) auto;
    }
    .ag--bare .ag-line__mark {
      display: none;
    }
    .ag-line__main {
      display: flex;
      flex-direction: column;
      gap: var(--space-2xs);
      min-inline-size: 0;
    }
    .ag-line__strong {
      font-size: var(--text-m);
      font-weight: var(--lead-weight);
      color: var(--text-color);
      overflow-wrap: anywhere;
    }
    .ag-line--past .ag-line__strong {
      color: var(--text-muted);
    }
    .ag-line__strong b {
      font-weight: inherit;
    }
    .ag-line__sub {
      font-size: var(--text-s);
      color: var(--text-muted);
      overflow-wrap: anywhere;
    }
    .ag-line__hot {
      font-size: var(--text-s);
    }
    .ag-line__away {
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      color: var(--text-faint);
    }
    .ag-line__end {
      color: var(--text-muted);
    }
    .ag-line__hh {
      font-family: var(--font-display);
      font-size: var(--text-l);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      color: var(--text-color);
    }

    /* The holes and the absences: the margin's voice, faint, no box. */
    .ag-quiet {
      margin: 0;
      padding-block: var(--space-xs);
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      letter-spacing: var(--tracking-m);
      color: var(--text-faint);
    }
    .ag-away {
      display: flex;
      align-items: center;
      gap: var(--space-xs);
      inline-size: 100%;
      min-block-size: var(--touch-target);
      border: 0;
      border-block-start: var(--line-hairline) solid var(--border-color-light);
      background: none;
      text-align: start;
      cursor: pointer;
    }
    .ag-away.away-line--tent {
      border-block-start-style: dashed;
    }
    .ag-away:hover {
      color: var(--text-color);
    }

    /* LA RUTA: today's row says Hoy's phrase and hour; the whole row is its door (`AgendaRoute`). */
    .ag-route-now__what {
      flex: 1 1 auto;
      font-family: var(--font-display);
      font-size: var(--text-m);
    }
    .ag-route-now__at {
      flex: none;
      margin-inline-start: auto;
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      font-weight: var(--today-weight);
      font-variant-numeric: tabular-nums;
    }

    @media (max-width: 47.999rem) {
      .ag-line {
        grid-template-columns: 3.75rem calc(var(--mark-mini) * 5 / 3) minmax(0, 1fr) auto; /* «sáb 12» at 390 */
      }
      .ag--bare .ag-line {
        grid-template-columns: 3.75rem minmax(0, 1fr) auto;
      }
      .ag-tray {
        --ag-stop-pad: var(--space-s);
        padding: var(--space-xs);
      }
      .ag-stop {
        padding-inline: var(--space-s);
      }
    }
  }
</style>
