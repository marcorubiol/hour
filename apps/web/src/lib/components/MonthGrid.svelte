<script lang="ts">
  /**
   * THE MONTH IN A STRIP (ADR-332 § 3, tarea 219). No ruled grid: each week
   * is its row of numbers in the serif and, under it, a lane. On the lane, a
   * paper ficha per city over its days in a row (the show's mark and the
   * city; on a wide screen the venue too), each day's hour under it in its
   * column; the trip as an arrow in its day; a tour as the sunk tray behind
   * its days, running on from one week to the next; the company closed
   * hatched; the holes named where they start. Today is the one full piece:
   * the cell of its number. The past dims piece by piece.
   *
   * Which tour is which is `planTours` ($lib/tour-strip), the Agenda's rule;
   * the cut by week and the rows are `weekStrip` ($lib/month-strip). The
   * page owns the feeds, the scope and the conflict engine; this draws.
   *
   * «QUIÉN FALTA» (tarea 165): a person's absence is a bar between the
   * numbers and the lane, with the calm face and the name, only while the
   * reader asks. The clash is said ALWAYS (ADR-332 § 6): on the city's
   * ficha, that day's hour in the clash signal with its rule, and its
   * sentence under it («sáb · falta Pau Serra»); never colour alone.
   *
   * THE DAY OPENS IN PLACE under its week (ADR-249, 253), and the whole
   * column is its door (ADR-299): the lane draws, the day cells under it
   * take the pointer; the number is the one focusable control of the day.
   */
  import { createQuery } from '@tanstack/svelte-query';
  import { tick, untrack, type Snippet } from 'svelte';
  import { slide } from 'svelte/transition';
  import type { Attachment } from 'svelte/attachments';
  import { isFreeSpace, longPress } from '$lib/cell-create';
  import { dayKeyInTz, monthUnderStrip } from '$lib/planner';
  import { weekdayLabels, localeMonthShort, localeWeekdayShort, viewerTimeZone, formatDay, formatMonth, dualTime, hourMark, dayMonthLong } from '$lib/datetime';
  import IdentityMark from '$lib/components/IdentityMark.svelte';
  import Avatar from '$lib/components/Avatar.svelte';
  import { accentVarFor } from '$lib/utils/accent';
  import { marksInform } from '$lib/utils/identity';
  import { workspacesQueryOptions } from '$lib/nav-queries';
  import { performanceStatusFamily } from '$lib/performance';
  import { timedStages } from '$lib/pulse';
  import { primaryTripMode } from '$lib/travel-stage';
  import { appLocale, appLocaleTag, t, type Voice } from '$lib/i18n';
  import { planTours, tourMarks, type PlanTour, type TourLeg, type TourLine, type TourMark, type TourStop } from '$lib/tour-strip';
  import { mergeClosures, weekStrip, type StripPiece } from '$lib/month-strip';
  import { freeRuns } from '$lib/agenda-tramos';
  import { performanceMissing } from '$lib/record-missing';
  import { urgentClaim } from '$lib/signal.svelte';
  import { watchEarlier } from '$lib/earlier-reach';
  import {
    firmClash,
    formatMonthLabel,
    perfWorkspaceId,
    type BlackoutBandVM,
    type ClashVM,
    type DateEvent,
    type PerformanceEvent,
  } from '$lib/month-events';

  interface Props {
    /** THE CONTINUOUS MONTH (ADR-209): weeks Monday→Sunday across several
        months, no page break (`monthSpanWeeks`). Every day is a door. */
    rows: string[][];
    /** The month on screen — the grid's name for a screen reader. */
    shownMonth: { year: number; month: number };
    /** Closed holes (`closedGapWindows`): named on their first day. */
    gaps?: Array<{ from: string; to: string; nights: number }>;
    /** «3 días libres»; with `until`, «9 días libres hasta el 8 de enero». */
    gapLabel?: (nights: number, until: string | null) => string;
    /** «9 libres»: the same hole in a column too narrow for the sentence. */
    gapShortLabel?: (nights: number) => string;
    /** The paper's foot came into view: the page adds a month. */
    onReachEnd?: () => void;
    /** The month before, asked for when the reader goes up near the top (ADR-340 § 1). */
    onReachStart?: () => void | Promise<void>;
    /** «cargando…» while it comes; «nada más atrás» where nothing is before. */
    loadingLabel?: string;
    noEarlierLabel?: string;
    /** The month that holds the reader's eye changed (scrolling). */
    onMonthShown?: (m: { year: number; month: number }) => void;
    /**
     * THE DAY OPENS IN PLACE (ADR-249): the picked day under its week is
     * drawn by the page, the same «open day» the Agenda opens. `pick` is the
     * day the page wants open (a date tapped in Hoy); `onPick` hears every
     * pick and a fold (null). The page gets the day and the tour that holds
     * it (ADR-342: the open day's door to it).
     */
    dayBody?: Snippet<[string, PlanTour | null]>;
    pick?: string | null;
    onPick?: (iso: string | null) => void;
    /** Already scope-filtered rows. */
    performances: PerformanceEvent[];
    dates: DateEvent[];
    /** The lines of kind `tour`: which tour is which (`planTours`). */
    tourLines?: readonly TourLine[];
    /** Dims the grid while the page's feeds refetch. */
    loading?: boolean;
    /** A double click or a long press on a day's free space (and `N` on a
        focused day) reports its ISO date. No «+» (ADR-299). */
    onDayCreate?: (isoDate: string) => void;
    /** Without `dayBody` on a wide screen, a day opens here. */
    onDayOpen?: (isoDate: string) => void;
    /** Blackouts: the company's closures always, people's with «Quién falta». */
    blackouts?: BlackoutBandVM[];
    /** Conflicts per ISO day: the clash said on its ficha. */
    clashesByDay?: Map<string, ClashVM[]>;
    /** «QUIÉN FALTA» (tarea 165): people's absences on the sheet. */
    showAbsences?: boolean;
    /** «compañía cerrada» / «cerrado». */
    closedWord?: string;
    closedShortWord?: string;
    /** «+2 más» — the absences past the week's cap. */
    moreAbsentLabel?: (n: number) => string;
    /** BCP47/locale tag for weekday + month labels. */
    locale?: string;
    dateKindLabel?: (kind: string, voice?: Voice) => string;
    /** What the day number says, which IS the door to the day. */
    openDayLabel?: (isoDate: string) => string;
    /** The word a tour's tray opens with: «gira». */
    tourWord?: string;
  }

  const L = appLocale();

  let {
    rows,
    shownMonth,
    gaps = [],
    gapLabel = (n: number, until: string | null) =>
      until ? t('planner.month_free_until', L, { n, day: dayMonthLong(until) }) : t('planner.agenda_free_days', L, { n }),
    gapShortLabel = (n: number) => t('planner.month_gap_short', L, { n }),
    onReachEnd,
    onReachStart,
    loadingLabel = t('planner.agenda_loading', L),
    noEarlierLabel,
    onMonthShown,
    dayBody,
    pick: pickWanted = null,
    onPick,
    performances,
    dates,
    tourLines = [],
    loading = false,
    onDayCreate,
    onDayOpen,
    blackouts = [],
    clashesByDay,
    showAbsences = false,
    closedWord = t('planner.bar_closed', L),
    closedShortWord = t('planner.bar_closed_short', L),
    moreAbsentLabel = (n: number) => t('planner.bar_more_absent', L, { n }),
    locale = appLocaleTag(),
    dateKindLabel = (kind: string) => kind.replace(/_/g, ' '),
    openDayLabel = (iso: string) => t('planner.open_day', L, { day: formatDay(iso, { locale: appLocaleTag() }) }),
    tourWord = t('planner.bar_tour', L),
  }: Props = $props();

  const viewerTz = viewerTimeZone();
  const todayIso = dayKeyInTz(new Date().toISOString(), viewerTz);

  // A performance without a venue zone reads its workspace's (the Agenda's rule).
  const workspacesQuery = createQuery(workspacesQueryOptions());
  let workspaceTzById = $derived(new Map(($workspacesQuery.data?.items ?? []).map((w) => [w.id, w.timezone])));

  // ── The rule: which tour is which (ADR-332 § 1), the Agenda's ─────────
  /* A released show or a cancelled date makes no tour and draws nothing. */
  let livePerfs = $derived(performances.filter((p) => performanceStatusFamily(p.status) !== 'released'));
  let liveDates = $derived(dates.filter((d) => d.status !== 'cancelled'));
  let plan = $derived.by(() => {
    const { marks, names } = tourMarks({ performances: livePerfs, dates: liveDates, axis: null, viewerTz, me: null }, { tourLines, everyone: true });
    return planTours(marks, names);
  });
  let closures = $derived(mergeClosures(blackouts.filter((b) => b.company)));
  let perfById = $derived(new Map(livePerfs.map((p) => [p.id, p])));
  let dateById = $derived(new Map(liveDates.map((d) => [d.id, d])));
  /* Marks only when they inform (ADR-286): one show on the sheet says nothing by its mark. */
  let marksShown = $derived(marksInform([...livePerfs.map((p) => p.project?.id), ...liveDates.map((d) => d.project?.id)]));

  // ── What a mark reads: its row, its hour ─────────────────────────────
  type Row = { key: string; sort: string; hour: string; held: boolean; perf: PerformanceEvent | null; date: DateEvent | null };
  const held = (status: string) => {
    const f = performanceStatusFamily(status);
    return f === 'hold' || f === 'proposed';
  };
  function perfSort(p: PerformanceEvent): string {
    if (!p.start_at) return '';
    const tz = p.venue?.timezone ?? workspaceTzById.get(perfWorkspaceId(p) ?? '') ?? null;
    return dualTime(p.start_at, tz, viewerTz).primary;
  }
  function perfHour(p: PerformanceEvent, sort: string): string {
    const starts = p.schedule?.filter((m) => m.kind === 'start') ?? [];
    if (starts.length > 1) {
      const tz = p.venue?.timezone ?? workspaceTzById.get(perfWorkspaceId(p) ?? '') ?? null;
      const figs = [...new Set(starts.map((m) => hourMark(dualTime(m.at, tz, viewerTz).primary)).filter(Boolean))];
      if (figs.length > 0) return figs.join(' · ');
    }
    return hourMark(sort);
  }
  function dateSort(d: DateEvent): string {
    if (!d.all_day) return dualTime(d.starts_at, d.venue?.timezone, viewerTz).primary;
    const leg = d.kind === 'travel_day' ? timedStages(d)[0] : undefined;
    return leg?.depart_at ? dualTime(leg.depart_at, leg.depart_tz ?? d.venue?.timezone, viewerTz).primary : '';
  }
  function rowOf(m: TourMark): Row | null {
    if (m.ref?.of === 'performance') {
      const p = perfById.get(m.ref.id);
      if (!p) return null;
      const sort = perfSort(p);
      return { key: `p:${p.id}`, sort, hour: perfHour(p, sort), held: held(p.status), perf: p, date: null };
    }
    if (m.ref?.of === 'date') {
      const d = dateById.get(m.ref.id);
      if (!d) return null;
      // A whole-day row is where you are, not an hour; a trip leaves at its first leg, on its first day.
      const sort = d.all_day && m.at == null && d.kind !== 'travel_day' ? '' : dateSort(d);
      return { key: `d:${d.id}`, sort, hour: hourMark(sort), held: d.status === 'tentative', perf: null, date: d };
    }
    return null;
  }
  /** The rows of one day of a part, in clock order, each once. */
  function rowsOn(marks: readonly TourMark[], day: string): Row[] {
    const seen = new Map<string, Row>();
    for (const m of marks) {
      if (m.day !== day) continue;
      const r = rowOf(m);
      if (r && !seen.has(r.key)) seen.set(r.key, r);
    }
    return [...seen.values()].sort((a, b) => (!a.sort !== !b.sort ? (a.sort ? -1 : 1) : a.sort < b.sort ? -1 : a.sort > b.sort ? 1 : 0));
  }
  const allRows = (marks: readonly TourMark[]) => [...new Set(marks.map((m) => m.day))].sort().flatMap((d) => rowsOn(marks, d));
  /** The shows' marks on a ficha: one per project, in the order they come. */
  function projectsOf(rs: readonly Row[]) {
    const out = new Map<string, NonNullable<PerformanceEvent['project']>>();
    for (const r of rs) {
      const p = r.perf?.project ?? r.date?.project;
      if (p && !out.has(p.id)) out.set(p.id, p as NonNullable<PerformanceEvent['project']>);
    }
    return [...out.values()];
  }
  /** The venue under a city: one, when every row there names the same. */
  function venueOf(rs: readonly Row[]): string | null {
    const names = new Set(rs.map((r) => (r.perf ? r.perf.venue_name || r.perf.venue?.name || '' : r.date?.venue_name || '')).filter(Boolean));
    return names.size === 1 ? [...names][0]! : null;
  }
  /** What a date that is no performance is («Reunió de producció», «Residència»): its title, else its kind. */
  const whatOfDate = (d: DateEvent) => d.title || dateKindLabel(d.kind);
  /** A ficha of dates only (a meeting, a residency) is no performance: it says what it is under its city (one thing, said once). */
  function onlyDatesWhat(rs: readonly Row[]): string | null {
    if (rs.length === 0 || rs.some((r) => !r.date || r.date.kind === 'travel_day')) return null;
    const names = new Set(rs.map((r) => whatOfDate(r.date!)));
    return names.size === 1 ? [...names][0]! : null;
  }
  const cityOf = (stop: TourStop, rs: readonly Row[]) =>
    stop.city ?? rs.find((r) => r.perf)?.perf?.venue_name ?? rs[0]?.date?.title ?? rs[0]?.date?.venue_name ?? '';
  /** A trip's mode word («tren»), its hour and its show; it leans while tentative. */
  function legWords(leg: TourLeg): { mode: string; hour: string; lean: boolean; project: PerformanceEvent['project'] | null } {
    const r = rowsOn(leg.marks, leg.day)[0];
    const d = r?.date;
    const mode = d ? primaryTripMode(d.stages ?? []) : null;
    return { mode: mode ? t(`planner.mode_${mode}`, L) : '', hour: r?.hour ?? '', lean: Boolean(r?.held), project: (d?.project as PerformanceEvent['project']) ?? null };
  }
  const optionWord = t('planner.hold_plain', L);
  const wd = (iso: string) => localeWeekdayShort(iso, locale).toLocaleLowerCase();
  const lower = (s: string) => (s ? s[0]!.toLocaleLowerCase() + s.slice(1) : s);

  // ── The clash (ADR-332 § 6): said always, never colour alone ─────────
  const isConfirmed = (id: string) => performanceStatusFamily(perfById.get(id)?.status ?? '') === 'confirmed';
  function clashOf(day: string, rs: readonly Row[]): ClashVM | null {
    const ids = new Set(rs.flatMap((r) => (r.perf ? [r.perf.id] : [])));
    return ids.size ? firmClash(clashesByDay?.get(day) ?? [], ids, isConfirmed) : null;
  }
  function clashWord(c: ClashVM): string {
    if (c.severity === 'people') return t('planner.agenda_clash_two', L, { who: c.who ?? '' });
    return c.company ? closedWord : t('planner.agenda_clash_out', L, { who: c.who ?? '' });
  }

  let weeks = $derived(rows.map((w) => w.map((iso) => ({ iso }))));
  let label = $derived(formatMonthLabel(shownMonth.year, shownMonth.month, locale));
  let wkLabels = $derived(weekdayLabels(locale));
  /* A HOLE IS THE DAYS NOBODY IS MISSING IN IT, with «Quién falta» on: the
     Agenda's one rule (`freeRuns`), so both drawings count the same days. */
  let runs = $derived(freeRuns(gaps, showAbsences ? blackouts.filter((b) => !b.company) : []));
  let strips = $derived(rows.map((w) => weekStrip(w, plan, { closures, gaps: runs })));

  // ── One amber per screen (S1, ADR-284): the most pressing option ──────
  /* The first option on the paper, in time, whose «decide by» has come, by
     the record's one rule (`performanceMissing`): the Agenda's choice (the
     nearest thing with hurry), so both drawings ring the same option. It
     claims the screen's amber, so the queue of decisions and the Month never
     both paint it. */
  let hurry = $derived.by(() => {
    const from = rows[0]?.[0] ?? '';
    const to = rows[rows.length - 1]?.[6] ?? '';
    let best: { id: string; day: string; due: string } | null = null;
    for (const p of livePerfs) {
      const day = p.performed_at.slice(0, 10);
      if (day < from || day > to) continue;
      const m = performanceMissing(
        { status: p.status, day, hold_notice_days: p.hold_notice_days ?? null, roster: null, commitments: null, hasBolo: null, roadsheetLinks: null },
        todayIso,
      ).find((x) => x.kind === 'hold_deadline');
      if (m?.kind === 'hold_deadline' && (!best || day < best.day)) best = { id: p.id, day, due: m.day };
    }
    return best;
  });
  const urgent = urgentClaim(() =>
    hurry ? Math.round((Date.parse(`${hurry.due}T00:00:00Z`) - Date.parse(`${todayIso}T00:00:00Z`)) / 86_400_000) : null,
  );
  const dueWord = t('desk.due_due', L);

  /* THE PAPER RUNS ON (ADR-209): the 1st carries the month instead of its
     number, long where the cell gives room, short where it does not. */
  function monthWords(iso: string): { long: string; short: string } {
    const long = formatMonth(iso, locale);
    return { long: `${long.charAt(0).toUpperCase()}${long.slice(1)}`, short: localeMonthShort(iso, locale) };
  }

  /* ON A PHONE THE DAY IS READ UNDER ITS WEEK (ADR-209). */
  let narrow = $state(false);
  $effect(() => {
    if (typeof matchMedia === 'undefined') return;
    const mq = matchMedia('(max-width: 47.999rem)');
    narrow = mq.matches;
    const on = () => (narrow = mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  });
  /** A tapped date opens under its week: always on a phone, and at every
      width when the page draws the open day (ADR-251). */
  let inPlace = $derived(narrow || Boolean(dayBody));
  /* THE DAY OPENS, IT DOES NOT APPEAR (Marco, 20-11-2026). Only a day asked
     for (Hoy, a link) opens on arrival (P2, revisión 28-11). */
  let picked = $state<string | null>(null);
  $effect(() => {
    untrack(() => {
      if (picked === null && pickWanted) {
        picked = pickWanted;
        onPick?.(picked);
      }
    });
  });
  let wantSeen = false;
  $effect(() => {
    const want = pickWanted;
    if (!onPick) return;
    if (!wantSeen) {
      wantSeen = true;
      if (want === null) return;
    }
    if (want !== untrack(() => picked)) picked = want;
  });
  const calmMotion = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const PICK_UNFOLD = { duration: calmMotion ? 0 : 200 };
  function pick(iso: string) {
    picked = picked === iso ? null : iso;
    onPick?.(picked);
  }
  /* WHAT OPENS IS SEEN (the Agenda's rule, revisión 219 § 2): a day opened
     low on the paper, or reached from «1 choque», comes into view once it
     has unfolded, above the thumb's island (the root's scroll padding) and
     never under the stuck weekday axis; one already in view stays. */
  $effect(() => {
    const iso = picked;
    const grid = gridEl;
    if (!iso || !grid || !inPlace) return;
    const id = setTimeout(async () => {
      await tick();
      const el = grid.querySelector<HTMLElement>(`[data-testid="month-pick"][data-peek-day="${iso}"]`);
      if (!el) return;
      const bar = grid.querySelector<HTMLElement>('.cal__wkh');
      const edge = bar ? (parseFloat(getComputedStyle(bar).top) || 0) + bar.getBoundingClientRect().height : 0;
      el.style.scrollMarginBlockStart = `${Math.ceil(edge)}px`;
      el.scrollIntoView?.({ block: 'nearest', behavior: calmMotion ? 'instant' : 'smooth' });
    }, PICK_UNFOLD.duration + 20);
    return () => clearTimeout(id);
  });
  function openOrPick(iso: string) {
    if (inPlace) pick(iso);
    else onDayOpen?.(iso);
  }

  /* THE FOOT ASKS FOR MORE, AND THE EYE NAMES THE MONTH. */
  let footEl = $state<HTMLElement>();
  let gridEl: HTMLElement | undefined = $state();
  $effect(() => {
    if (!footEl || !onReachEnd || typeof IntersectionObserver === 'undefined') return;
    // A new observer per paper: one only reports a CHANGE of crossing.
    void rows;
    const reach = onReachEnd;
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && reach(), {
      rootMargin: '0px 0px 300px 0px',
    });
    io.observe(footEl);
    return () => io.disconnect();
  });
  $effect(() => {
    if (!gridEl || !onMonthShown) return;
    const grid = gridEl;
    const tell = onMonthShown;
    let raf = 0;
    const read = () => {
      raf = 0;
      const foot = grid.querySelector('.cal__wkh')?.getBoundingClientRect().bottom ?? 0;
      const ws = [...grid.querySelectorAll<HTMLElement>('.cal__wk')].map((wk) => {
        const r = wk.getBoundingClientRect();
        return { monday: wk.dataset.mon ?? '', top: r.top, bottom: r.bottom };
      });
      const m = monthUnderStrip(ws, foot, todayIso);
      if (m) tell(m);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(read);
    };
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => {
      document.removeEventListener('scroll', onScroll, { capture: true });
      if (raf) cancelAnimationFrame(raf);
    };
  });

  /* THE MONTH BEFORE COMES BY ITSELF (ADR-340 § 1, `$lib/earlier-reach`):
     when the reader goes up and nears the top, never on opening, one at a
     time; the page keeps the week on screen where it was. */
  let pastLoading = $state(false);
  async function fireEarlier() {
    if (!onReachStart || pastLoading) return;
    pastLoading = true;
    try {
      await onReachStart();
    } finally {
      pastLoading = false;
    }
  }
  $effect(() => {
    if (!gridEl || !onReachStart) return;
    return watchEarlier(gridEl, () => void fireEarlier(), () => pastLoading);
  });

  /* ON A PHONE THE MONTH OPENS ON THIS WEEK (ADR-231). */
  let openedOnToday = false;
  $effect(() => {
    if (openedOnToday || !narrow || !gridEl) return;
    const week = gridEl.querySelector<HTMLElement>(`.cal__wk:has([data-day="${pickWanted ?? todayIso}"])`);
    if (!week) return;
    openedOnToday = true;
    const strip = gridEl.querySelector('.cal__wkh')?.getBoundingClientRect().bottom ?? 0;
    const delta = week.getBoundingClientRect().top - strip;
    if (delta > 1) window.scrollBy({ top: delta, behavior: 'instant' as ScrollBehavior });
  });

  // ── «Quién falta»: a person's absence is a bar (tarea 165) ───────────
  type AbsenceBar = {
    key: string;
    lane: number;
    col: number;
    span: number;
    cutLeft: boolean;
    cutRight: boolean;
    who: string;
    label: string;
    tentative: boolean;
    hit: boolean;
  };
  type MoreBar = { key: string; lane: number; col: number; span: number; n: number; title: string };
  /** Two absences a week, then «+N más» (Marco, «Sí, las siete», 16-11). */
  const ABSENCE_CAP = 2;
  function weekAbsences(week: readonly string[]): { bars: AbsenceBar[]; more: MoreBar | null; lanes: number } {
    if (!showAbsences) return { bars: [], more: null, lanes: 0 };
    const first = week[0];
    const last = week[6];
    const all: AbsenceBar[] = [];
    blackouts.forEach((b, i) => {
      if (b.company || b.to < first || b.from > last) return;
      const a = week.indexOf(b.from < first ? first : b.from);
      const z = week.indexOf(b.to > last ? last : b.to);
      all.push({
        key: `ab:${b.id ?? i}:${first}`,
        lane: 0,
        col: a,
        span: z - a + 1,
        cutLeft: b.from < first,
        cutRight: b.to > last,
        who: b.subject ?? b.label,
        label: b.note ? `${b.label} · ${b.note}` : b.label,
        tentative: b.tentative,
        hit: Boolean(b.hit) && !b.tentative,
      });
    });
    all.sort((x, y) => x.col - y.col || y.span - x.span);
    const bars = all.slice(0, ABSENCE_CAP);
    const rest = all.slice(ABSENCE_CAP);
    const rowsUsed: Array<Array<[number, number]>> = [];
    const place = (b: { col: number; span: number; lane: number }) => {
      let lane = rowsUsed.findIndex((r) => r.every(([x, y]) => b.col + b.span <= x || b.col >= y));
      if (lane === -1) lane = rowsUsed.push([]) - 1;
      rowsUsed[lane].push([b.col, b.col + b.span]);
      b.lane = lane;
    };
    bars.forEach(place);
    let more: MoreBar | null = null;
    if (rest.length) {
      const col = Math.min(...rest.map((b) => b.col));
      more = {
        key: `more:${first}`,
        lane: 0,
        col,
        span: Math.max(...rest.map((b) => b.col + b.span)) - col,
        n: rest.length,
        title: rest.map((b) => b.label).join('\n'),
      };
      place(more);
    }
    return { bars, more, lanes: rowsUsed.length };
  }

  /* CREAR EN EL HUECO (ADR-139): a double click and a long press on the free
     space of a day reach the frame's create door; the number row and the
     day's lane answer alike, as they share the hover. */
  let hoverDay = $state<string | null>(null);
  /** Something is drawn on the day (a ficha, a trip): no hole there to create in. */
  function occupied(iso: string): boolean {
    const wi = rows.findIndex((w) => w.includes(iso));
    if (wi < 0) return false;
    const col = rows[wi].indexOf(iso);
    return strips[wi].pieces.some((p) => (p.t === 'stop' ? !p.off : p.t === 'leg') && p.col <= col && col < p.col + p.span);
  }
  /* A double press creates only on a true hole, and only with a mouse: on a
     phone two quick taps open and fold the day, and creating is the long
     press (ADR-139; revisión 219 § 6). */
  function createHere(e: MouseEvent, iso: string) {
    if (!onDayCreate || narrow || occupied(iso) || !isFreeSpace(e.target, e.currentTarget as Element)) return;
    window.getSelection()?.removeAllRanges();
    onDayCreate(iso);
  }
  /** The second press of a double click would select the nearest word. */
  function keepSelection(e: MouseEvent) {
    if (onDayCreate && e.detail > 1 && isFreeSpace(e.target, e.currentTarget as Element)) e.preventDefault();
  }
  /* THE WHOLE COLUMN OPENS THE DAY (ADR-299). The lane is drawn over the day
     cells and lets the pointer through, so a press on a ficha opens the day
     of the column it fell on; the number keeps its own button. The second
     press of a double click is the create gesture's. */
  function cellClick(e: MouseEvent, iso: string) {
    if (e.detail > 1 && !narrow) return;
    const free = narrow ? !(e.target as HTMLElement).closest('button, a') : isFreeSpace(e.target, e.currentTarget as Element);
    if (free && (narrow || onDayOpen || dayBody)) openOrPick(iso);
  }
  function cellPress(iso: string): Attachment<HTMLElement> | undefined {
    if (!onDayCreate) return undefined;
    const create = onDayCreate;
    return longPress(() => create(iso));
  }

  const place = (p: { col: number; span: number }, row: string) => `grid-row: ${row}; grid-column: ${p.col + 1} / span ${p.span}`;
</script>

<div
  class="cal__grid"
  class:cal__grid--loading={loading}
  class:cal__grid--doors={Boolean(onDayOpen || dayBody)}
  role="group"
  tabindex="-1"
  aria-label={label}
  bind:this={gridEl}
>
  <!-- The months before: one line of the same height, coming, done or
       neither, so the weeks never move for it. A fact, not a door. -->
  {#if onReachStart || noEarlierLabel}
    <p class="cal__past" role="status" data-past={pastLoading ? 'loading' : onReachStart ? 'more' : 'none'} data-testid="month-past">
      {#if pastLoading}{loadingLabel}{:else if !onReachStart}{noEarlierLabel}{/if}
    </p>
  {/if}
  <!-- THE WEEKDAY AXIS NEVER GOES: there is no weekend wash by law (in this
       trade Saturday is the best working day), so the names are the reading. -->
  <div class="cal__wkh">
    {#each wkLabels as w, i (i)}
      <span class="cal__weekday"><span class="cal__wd--l">{w}</span><span class="cal__wd--s">{w.slice(0, 1)}</span></span>
    {/each}
  </div>
  {#each weeks as week, wi (week[0].iso)}
    {@const strip = strips[wi]}
    {@const abs = weekAbsences(rows[wi])}
    <div class="cal__wk" data-mon={week[0].iso}>
      <div class="cal__wkc" style="grid-template-rows: auto {'auto '.repeat(abs.lanes)}1fr">
        {#each week as day, di (day.iso)}
          <div
            class="cal__num"
            class:cal__day--today={day.iso === todayIso}
            class:cal__day--past={day.iso < todayIso}
            class:cal__day--sel={inPlace && picked === day.iso}
            data-month-start={day.iso.endsWith('-01') ? day.iso.slice(0, 7) : undefined}
            data-hover={hoverDay === day.iso ? '' : undefined}
            style="grid-row: 1; grid-column: {di + 1}"
            data-day={day.iso}
            onmouseenter={() => (hoverDay = day.iso)}
            onmouseleave={() => (hoverDay = hoverDay === day.iso ? null : hoverDay)}
            onmousedown={keepSelection}
            ondblclick={(e) => createHere(e, day.iso)}
            {@attach cellPress(day.iso)}
            onclick={(e) => cellClick(e, day.iso)}
            role="presentation"
          >
            <span class="cal__day-head">
              {#snippet dayWord()}{#if day.iso.endsWith('-01')}{@const mw = monthWords(day.iso)}<span class="cal__mname cal__mname--l"
                    >{mw.long}</span
                  ><span class="cal__mname cal__mname--s">{mw.short}</span>{:else}{Number(day.iso.slice(8, 10))}{/if}{/snippet}
              {#if onDayOpen || dayBody}
                <button
                  type="button"
                  class="cal__day-num"
                  title={openDayLabel(day.iso)}
                  aria-label={openDayLabel(day.iso)}
                  onclick={() => openOrPick(day.iso)}>{@render dayWord()}</button
                >
              {:else}
                <span class="cal__day-num">{@render dayWord()}</span>
              {/if}
              {#if day.iso === todayIso}<span class="cal__today" aria-hidden="true">{t('planner.month_today', L)}</span>{/if}
            </span>
          </div>
        {/each}
        <!-- The day cells: the doors under the bars and the lane. -->
        {#each week as day, di (day.iso)}
          <div
            class="cal__day"
            class:cal__day--sel={inPlace && picked === day.iso}
            style="grid-row: 2 / -1; grid-column: {di + 1}"
            data-day={day.iso}
            onmouseenter={() => (hoverDay = day.iso)}
            onmouseleave={() => (hoverDay = hoverDay === day.iso ? null : hoverDay)}
            onmousedown={keepSelection}
            ondblclick={(e) => createHere(e, day.iso)}
            {@attach cellPress(day.iso)}
            onclick={(e) => cellClick(e, day.iso)}
            role="presentation"
          ></div>
        {/each}
        <!-- «QUIÉN FALTA»: between the numbers and the fichas, the calm face and
             the name; leaning, dashed and «?» while not sure; cut where it goes on. -->
        {#each abs.bars as b (b.key)}
          <span
            class="cal__bar cal__bar--absence"
            class:cal__bar--cutl={b.cutLeft}
            class:cal__bar--cutr={b.cutRight}
            class:cal__bar--tent={b.tentative}
            class:cal__bar--hit={b.hit}
            data-testid="month-bar-absence"
            style={place(b, String(b.lane + 2))}
            title={b.label}
            ><!-- One day on a phone has room for the first name or the face, not both: the name
                 says who (the face is the calm one, the same for all; § 8). -->{#if !(narrow && b.span === 1)}<Avatar
                size="2xs"
                name={b.who}
                home
                decorative
              />{/if}<span class="cal__bar-n" class:guess={b.tentative}
              >{narrow && b.span === 1 ? b.who.split(' ')[0] : b.who}{#if b.tentative}?{/if}</span
            ></span
          >
        {/each}
        {#if abs.more}
          <span class="cal__bar cal__bar--more" data-testid="month-bar-more" style={place(abs.more, String(abs.more.lane + 2))} title={abs.more.title}
            >{moreAbsentLabel(abs.more.n)}</span
          >
        {/if}
        <div
          class="cal__lane"
          style="grid-row: {abs.lanes + 2}; grid-column: 1 / -1; grid-template-rows: {strip.head ? 'auto ' : ''}repeat({strip.lanes}, auto)"
        >
          {#each strip.trays as tray (tray.key)}
            <span
              class="cal__tray"
              class:cal__tray--cutl={tray.cutLeft}
              class:cal__tray--cutr={tray.cutRight}
              class:cal__tray--past={tray.tour.last < todayIso}
              data-testid="month-tray"
              style={place(tray, '1 / -1')}
              title="{tourWord} · {tray.tour.name ?? tray.tour.cities.join(', ')}"
            ></span>
            <!-- «gira», once, where the tour starts: with a trip or with a ficha. -->
            {#if !tray.cutLeft}<span class="cal__tray-w" data-testid="month-tray-word" style={place(tray, '1')}>{tourWord}</span>{/if}
          {/each}
          {#each strip.closed as c (c.key)}
            <span
              class="cal__closed"
              class:cal__closed--tent={c.tentative}
              class:cal__closed--cutl={c.cutLeft}
              class:cal__closed--cutr={c.cutRight}
              data-testid="month-bar-closed"
              style={place(c, '1 / -1')}
              title={c.note ?? closedWord}
              ><span class="cal__closed-w cal__closed-w--l" class:guess={c.tentative}>{closedWord}{#if c.tentative}?{/if}</span><span
                class="cal__closed-w cal__closed-w--s"
                class:guess={c.tentative}>{closedShortWord}{#if c.tentative}?{/if}</span
              ></span
            >
          {/each}
          {#each strip.pieces as piece (piece.key)}
            {@render pieceOf(piece, strip.head ? 2 : 1)}
          {/each}
        </div>
      </div>
    </div>
    {#if inPlace && dayBody && picked && week.some((d) => d.iso === picked)}
      {@const iso = picked}
      {@const col = week.findIndex((d) => d.iso === iso)}
      {@const from = Math.min(Math.max(col - 1, 0), 4)}
      <!-- The picked day, whole, under its week (ADR-209, 253). On a wide screen
           three days wide, the ficha of a city, under the day and never past the
           grid's edge; on a phone the whole width (ADR-342 § 5). The notch points
           at the day. -->
      <div
        class="cal__pick"
        data-testid="month-pick"
        data-peek-day={iso}
        style="--pick-from: {from + 1}; --pick-at: {((col - from + 0.5) / 3) * 100}%; --pick-at-all: {((col + 0.5) / 7) * 100}%"
        transition:slide|global={PICK_UNFOLD}
      >
        <div class="cal__pick-in">{@render dayBody(iso, plan.tours.find((x) => x.first <= iso && iso <= x.last) ?? null)}</div>
      </div>
    {/if}
  {/each}
  <div class="cal__foot" bind:this={footEl} aria-hidden="true"></div>
</div>

{#snippet mark(project: PerformanceEvent['project'] | null | undefined)}
  {#if project && marksShown}<IdentityMark mini accent={accentVarFor(project)} name={project.name} initials={project.initials} />{/if}
{/snippet}

<!-- A name that fades when long, its «?» kept outside the fade (rule 18:
     the italic and the «?» go together, and the doubt is never what fades). -->
{#snippet named(text: string, lean: boolean, cls: string)}
  <span class="cal__name {cls}"><span class="cal__name-t fade-end" class:guess={lean}>{text}</span>{#if lean}<span class="cal__name-q guess">?</span>{/if}</span>
{/snippet}

<!-- A piece of the lane: a ficha per city, a trip, a hole. `row0` is the
     lane's first row of pieces (the second when a tour opens its head). -->
{#snippet pieceOf(piece: StripPiece, row0: number)}
  {@const style = place(piece, String(piece.lane + row0))}
  {@const past = (piece.t === 'stop' ? piece.days[piece.days.length - 1] : piece.t === 'leg' ? piece.leg.day : '9999') < todayIso}
  {#if piece.t === 'stop' && piece.off}
    {@const d = allRows(piece.stop.marks)[0]?.date}
    <span class="cal__off" class:cal__piece--past={past} data-testid="month-off" {style}
      >{d?.title || lower(dateKindLabel(d?.kind ?? 'day_off'))}</span
    >
  {:else if piece.t === 'stop'}
    {@const rs = allRows(piece.stop.marks)}
    {@const lean = rs.length > 0 && rs.every((r) => r.held)}
    {@const city = cityOf(piece.stop, rs)}
    {@const projects = projectsOf(rs)}
    <!-- Two shows in one ficha: each hour carries its own mark (ADR-332 § 2). -->
    {@const perRow = projects.length > 1}
    {@const what = onlyDatesWhat(rs)}
    {@const venue = what ?? venueOf(rs)}
    {@const byDay = piece.days.map((day) => ({ day, rs: rowsOn(piece.stop.marks, day) }))}
    {@const clashes = byDay.flatMap(({ day, rs: dr }) => {
      const c = clashOf(day, dr);
      return c ? [{ day, c }] : [];
    })}
    <div
      class="cal__stop"
      class:cal__stop--tour={piece.tour !== null}
      class:cal__stop--hold={lean}
      class:grain={lean}
      class:cal__stop--cutl={piece.cutLeft}
      class:cal__stop--cutr={piece.cutRight}
      class:cal__stop--clash={clashes.length > 0}
      class:cal__piece--past={past && clashes.length === 0}
      data-testid="month-stop"
      data-first={piece.days[0]}
      {style}
    >
      <span class="cal__stop-head">
        {#if !perRow}{#each projects as p (p.id)}{@render mark(p)}{/each}{/if}
        {@render named(city, lean, 'cal__stop-city')}
      </span>
      {#if venue && venue !== city}<span class="cal__stop-venue" class:cal__stop-venue--what={what !== null} class:guess={lean}>{venue}</span>{/if}
      <span class="cal__stop-days" style="grid-template-columns: repeat({piece.span}, minmax(0, 1fr))">
        {#each byDay as { day, rs: dr } (day)}
          {@const hit = clashes.find((x) => x.day === day)}
          <span class="cal__stop-day" class:cal__stop-day--past={day < todayIso && !hit} data-day={day}>
            {#each piece.trips.filter((l) => l.day === day) as leg, j (j)}
              {@const tw = legWords(leg)}
              {#if tw.hour}<span class="cal__trip" class:guess={tw.lean}>→{tw.hour}{#if tw.lean}?{/if}</span>{/if}
            {/each}
            {#each dr as r (r.key)}
              <span class="cal__row">
                {#if perRow}{@render mark(r.perf?.project ?? (r.date?.project as PerformanceEvent['project']))}{/if}
                {#if r.hour}
                  <span
                    class="cal__hh"
                    class:guess={r.held}
                    class:cal__hh--clash={Boolean(hit && r.perf && hit.c.event_ids.includes(r.perf.id))}>{r.hour}{#if r.held}?{/if}</span
                  >
                {:else if r.held && r.perf}
                  <!-- An option with no hour yet still says it is there (the drawing). -->
                  {@render named(optionWord, true, 'cal__hh cal__hh--word')}
                {/if}
                {#if perRow && r.date && r.date.kind !== 'travel_day'}<span class="cal__hh-what" class:guess={r.held}>{whatOfDate(r.date)}</span>{/if}
              </span>
              {#if hurry && r.perf?.id === hurry.id}
                <!-- The screen's one amber (S1): the option whose «decide by» is nearest. -->
                <span class="cal__due" class:cal__due--urgent={urgent.holds} data-testid="month-due"
                  ><i class="missing-dot missing-dot--s" class:missing-dot--urgent={urgent.holds} aria-hidden="true"></i>{dueWord}</span
                >
              {/if}
            {/each}
          </span>
        {/each}
      </span>
      <!-- The clash is said once (ADR-342 § 2): with its day open, the open day says it. -->
      {#each clashes.filter((x) => !(dayBody && inPlace && picked === x.day)) as { day, c } (day)}
        <span class="cal__clash" data-testid="month-clash">{wd(day)} · {clashWord(c)}</span>
      {/each}
    </div>
  {:else if piece.t === 'leg'}
    {@const w = legWords(piece.leg)}
    <!-- A loose trip says where it goes and whose it is (the Agenda's line). -->
    {@const dest = piece.tour === null ? piece.leg.to : null}
    <span class="cal__leg" class:cal__leg--tour={piece.tour !== null} class:cal__piece--past={past} data-testid="month-leg" {style} title={piece.leg.to ?? undefined}>
      {#if dest}<span class="cal__leg-to">{@render mark(w.project)}{@render named(dest, w.lean, 'cal__leg-dest')}</span>{/if}
      <span class="cal__leg-arrow" class:guess={w.lean}>→{#if w.lean && !dest}?{/if}</span>
      {#if w.hour || w.mode}<span class="cal__leg-hh" class:guess={w.lean}
          >{#if w.mode}<span class="cal__leg-mode">{w.mode}</span>{/if} {w.hour}</span
        >{/if}
    </span>
  {:else}
    <span class="cal__free" data-testid="month-free" {style}
      ><span class="cal__free-l">{gapLabel(piece.nights, piece.until)}</span><span class="cal__free-s" aria-hidden="true"
        >{gapShortLabel(piece.nights)}</span
      ></span
    >
  {/if}
{/snippet}

<style>
  @layer components {
    /* A calendar's lines are structure, not state: nothing to fade (the
       global colour transition flashed a rule six times too dark, `_tasks.md § 39`). */
    .cal__wk,
    .cal__wkh,
    .cal__wkc,
    .cal__day {
      transition: none;
    }

    .cal__grid {
      /* ONE AXIS PER COLUMN (revisión 219 § 3): the air between a piece and
         its column's edge, the air of the number in its cell, and so where
         the ink of a column starts: the weekday, the number, the city and
         each day's hour all begin at `--cal-ink` from the column's start,
         by construction (a ficha's padding is what is left of it). */
      --cal-pad: var(--space-2xs);
      --cal-head-pad: var(--space-s);
      --cal-ink: calc(var(--cal-pad) + var(--cal-head-pad));
      /* How far a tour's tray shows around its fichas, on every side. */
      --cal-tray-in: var(--space-xs);
      display: flex;
      flex-direction: column;
      transition: opacity var(--transition);
    }
    .cal__grid--loading {
      opacity: 0.6;
    }
    /* The months before: the line's own height, empty or not (no shift). */
    .cal__past {
      box-sizing: content-box;
      block-size: 1lh;
      margin: 0;
      padding-block: var(--space-2xs);
      text-align: center;
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      letter-spacing: var(--tracking-l);
      text-transform: uppercase;
      color: var(--text-faint);
    }

    /* THE AXIS STAYS, under the stuck title (Marco, 16-11): the page
       measures where it sticks; the weeks pass under it. */
    .cal__wkh {
      display: grid;
      grid-template-columns: repeat(7, minmax(0, 1fr));
      margin-block-start: var(--space-s);
      position: sticky;
      inset-block-start: var(--month-axis-top, var(--header-height));
      z-index: 2;
      background-color: var(--bg);
    }
    .cal__weekday {
      padding: var(--space-xs) var(--cal-pad) var(--space-xs) var(--cal-ink);
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      letter-spacing: var(--tracking-xl);
      color: var(--text-faint);
      text-transform: uppercase;
    }
    .cal__wd--s,
    .cal__mname--s,
    .cal__closed-w--s {
      display: none;
    }

    /* A WEEK: its numbers, its bars and its lane. One fine rule between
       weeks is the whole of the ruling (no column lines: ADR-332 § 3). */
    .cal__wk {
      border-block-start: var(--line-hairline) solid var(--border-color-light);
    }
    .cal__wkc {
      display: grid;
      grid-template-columns: repeat(7, minmax(0, 1fr));
    }
    .cal__num {
      position: relative;
      min-inline-size: 0;
      padding: var(--space-xs) var(--cal-pad) var(--space-2xs);
      container-type: inline-size;
    }
    .cal__day {
      min-inline-size: 0;
    }
    .cal__grid--doors .cal__num,
    .cal__grid--doors .cal__day {
      cursor: pointer;
    }

    /* THE NUMBER IN THE SERIF (the drawing): the place is the reading, the
       number the way in. Past days step back; the number keeps its door. */
    /* «HOY» never leaves its cell: where the number and the word do not fit
       on one line (two figures at 390), the word goes under the number. */
    .cal__day-head {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 0 var(--space-xs);
      padding: var(--line-hairline) var(--cal-head-pad);
      border-radius: var(--radius-s);
    }
    .cal__day-num {
      padding: 0;
      border: 0;
      background: none;
      font-family: var(--font-display);
      font-size: var(--text-l);
      line-height: 1.1;
      color: var(--text-color);
      font-variant-numeric: tabular-nums;
    }
    .cal__day--past .cal__day-num {
      color: var(--text-faint);
    }
    button.cal__day-num {
      cursor: pointer;
      transition: color var(--duration-fast);
    }
    .cal__num[data-hover] button.cal__day-num,
    button.cal__day-num:hover {
      color: var(--text-color);
    }
    button.cal__day-num:focus-visible {
      outline: var(--focus-width) solid var(--focus-color);
      outline-offset: 2px;
      border-radius: var(--radius-xs);
    }
    /* The reach is the `::after`'s (base.css) and the whole column's: the
       number takes no width it does not draw (it pushed «HOY» out, § 4). */
    @media (pointer: coarse) {
      button.cal__day-num {
        min-block-size: 1.5rem;
        text-align: start;
      }
    }
    /* THE MONTH ON ITS 1ST, in the same serif one step up (ADR-209). */
    .cal__mname {
      font-size: var(--text-l);
      font-weight: var(--month-name-weight);
    }
    @container (max-width: 5rem) {
      .cal__mname--l {
        display: none;
      }
      .cal__mname--s {
        display: inline;
      }
    }

    /* TODAY IS THE ONE FULL PIECE (ADR-332 § 3): the cell of its number on
       the focus surface. Red is the clash's (rule 20). */
    .cal__day--today .cal__day-head {
      background: var(--surface-focus);
      color: var(--surface-focus-ink);
    }
    .cal__day--today .cal__day-num,
    .cal__day--today[data-hover] button.cal__day-num {
      color: var(--surface-focus-ink);
    }
    .cal__today {
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      letter-spacing: var(--tracking-l);
      text-transform: uppercase;
      color: var(--surface-focus-muted);
    }
    /* The open day: its number underlined, the door it came through. */
    .cal__num.cal__day--sel .cal__day-head {
      box-shadow: inset 0 calc(-1 * var(--line-thick)) currentColor;
      border-end-start-radius: 0;
      border-end-end-radius: 0;
    }

    /* ── THE LANE (ADR-332 § 3) ─────────────────────────────────────────
       Drawn over the day cells and transparent to the pointer: what is on
       it is read; the column under it is the door (ADR-299). */
    .cal__lane {
      display: grid;
      grid-template-columns: repeat(7, minmax(0, 1fr));
      min-block-size: var(--touch-target);
      padding-block: var(--space-2xs) var(--space-s);
      pointer-events: none;
    }

    /* THE TOUR · the sunk tray behind its days (rule 2: the ground). It
       leaves open by Sunday and enters open by Monday. */
    .cal__tray {
      border-radius: var(--radius-l);
      background: var(--tour-tray);
    }
    /* «gira», once, where the tour starts, on its own head row. */
    .cal__tray-w {
      align-self: start;
      min-inline-size: 0;
      padding: var(--cal-tray-in) 0 0 var(--cal-ink);
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      line-height: 1;
      letter-spacing: var(--tracking-l);
      text-transform: uppercase;
      color: var(--text-faint);
      white-space: nowrap;
      overflow: hidden;
    }
    .cal__tray--cutl {
      border-start-start-radius: 0;
      border-end-start-radius: 0;
    }
    .cal__tray--cutr {
      border-start-end-radius: 0;
      border-end-end-radius: 0;
    }

    /* THE COMPANY CLOSED · the hatch, over its days, named once. */
    .cal__closed {
      display: flex;
      align-items: center;
      min-inline-size: 0;
      /* One closure keeps one body from a week to the next (§ 11). */
      min-block-size: var(--control-size-m);
      margin-inline: var(--cal-pad);
      padding-inline: calc(var(--cal-ink) - var(--cal-pad)) var(--space-xs);
      border-radius: var(--radius-s);
      background: var(--closed-hatch);
      overflow: hidden;
    }
    .cal__closed--cutl {
      margin-inline-start: 0;
      border-start-start-radius: 0;
      border-end-start-radius: 0;
    }
    .cal__closed--cutr {
      margin-inline-end: 0;
      border-start-end-radius: 0;
      border-end-end-radius: 0;
    }
    .cal__closed--tent {
      border: var(--line-hairline) dashed var(--border-color-dark);
    }
    .cal__closed-w {
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      letter-spacing: var(--tracking-l);
      text-transform: uppercase;
      color: var(--text-muted);
      white-space: nowrap;
    }

    /* A FICHA (rule 2): raised paper, a fine rule, a large radius. One per
       city over its days; the hour of each day in its own column. */
    .cal__stop {
      /* Its edges (margin, border) on each side; its start padding is what
         is left to the column's ink, so the city starts on the axis. */
      --m-s: var(--cal-pad);
      --m-e: var(--cal-pad);
      --b-s: var(--line-hairline);
      --b-e: var(--line-hairline);
      --pad-e: var(--space-xs);
      display: flex;
      flex-direction: column;
      gap: var(--line-hairline);
      min-inline-size: 0;
      margin-block: var(--space-2xs);
      margin-inline: var(--m-s) var(--m-e);
      padding-block: var(--space-xs);
      padding-inline: calc(var(--cal-ink) - var(--m-s) - var(--b-s)) var(--pad-e);
      border: var(--line-hairline) solid var(--border-color-light);
      border-inline-width: var(--b-s) var(--b-e);
      border-radius: var(--radius-l);
      background: var(--bg-ultra-light);
      overflow: hidden;
    }
    /* On a tour's tray the ficha stands in from it on every side: the tray
       shows around it (the Agenda's tray, § 1). */
    .cal__stop--tour {
      --m-s: calc(var(--cal-pad) + var(--cal-tray-in));
      --m-e: calc(var(--cal-pad) + var(--cal-tray-in));
      margin-block: var(--cal-tray-in);
    }
    .cal__stop--cutl {
      --m-s: 0px;
      --b-s: 0px;
      border-start-start-radius: 0;
      border-end-start-radius: 0;
    }
    .cal__stop--cutr {
      --m-e: 0px;
      --b-e: 0px;
      border-start-end-radius: 0;
      border-end-end-radius: 0;
    }
    /* Everything there an option: no paper yet, a dashed edge (rule 18). */
    .cal__stop--hold {
      background: transparent;
      border-style: dashed;
      border-color: var(--border-color-dark);
    }
    .cal__stop-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-2xs) var(--space-xs);
      min-inline-size: 0;
    }
    .cal__stop-head :global(.mark) {
      flex: none;
    }
    /* A LONG NAME FADES, IT IS NOT CUT WITH «…» (ADR-332, límite conocido).
       The fade lies on the name's own trailing air, so a name that fits
       keeps its last letter; its «?» stands outside the fade and is drawn
       back over that air (rule 18: the doubt never fades). */
    .cal__name {
      display: flex;
      flex: 0 1 auto;
      min-inline-size: 0;
      max-inline-size: 100%;
    }
    .cal__name-q {
      flex: none;
    }
    /* The fade only where the name does not fit (`.fade-end`, base.css): a
       name that fits is whole and the «?» follows its last letter, and one
       that is cut fades before the «?», never under it. */
    .cal__stop-venue {
      min-inline-size: 0;
      max-inline-size: 100%;
      white-space: nowrap;
      overflow: hidden;
      mask-image: linear-gradient(to right, black calc(100% - var(--space-s)), transparent);
    }
    .cal__stop-city {
      font-size: var(--text-s);
      font-weight: var(--lead-weight);
      color: var(--text-color);
    }
    .cal__stop-venue {
      font-size: var(--text-xs);
      color: var(--text-muted);
    }
    /* THE DAYS RUN ON THE WEEK'S OWN COLUMNS (§ 3): the row of days takes
       back the ficha's edges on both sides, so each day is exactly its
       column and its hour starts on the column's ink, under its number. */
    .cal__stop-days {
      display: grid;
      margin-block-start: var(--space-2xs);
      margin-inline: calc(-1 * var(--cal-ink)) calc(-1 * (var(--m-e) + var(--b-e) + var(--pad-e)));
    }
    .cal__stop-day {
      display: flex;
      flex-direction: column;
      align-items: start;
      min-inline-size: 0;
      padding-inline: var(--cal-ink) var(--cal-pad);
    }
    /* The last day ends where the ficha's paper ends, not under its edge:
       an «opción?» or a «vence» there is never clipped. */
    .cal__stop-day:last-child {
      padding-inline-end: calc(var(--m-e) + var(--b-e) + var(--pad-e));
    }
    .cal__row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0 var(--space-2xs);
      min-inline-size: 0;
      max-inline-size: 100%;
    }
    .cal__row :global(.mark) {
      flex: none;
    }
    /* In a ficha of two shows, what a date that is no performance is. */
    .cal__hh-what {
      min-inline-size: 0;
      max-inline-size: 100%;
      font-size: var(--text-2xs);
      color: var(--text-muted);
      white-space: nowrap;
      overflow: hidden;
      mask-image: linear-gradient(to right, black calc(100% - var(--space-xs)), transparent);
    }
    /* THE SCREEN'S ONE AMBER (S1): the ring and «vence»; in ink when the
       screen's amber is another block's. */
    .cal__due {
      display: inline-flex;
      align-items: center;
      font-size: var(--text-xs);
      line-height: 1.3;
      color: var(--text-muted);
      white-space: nowrap;
    }
    .cal__due--urgent {
      font-weight: var(--signal-urgent-weight);
      color: var(--missing-ink);
    }
    .cal__hh,
    .cal__trip {
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      line-height: 1.4;
      color: var(--text-color);
      white-space: nowrap;
    }
    .cal__trip {
      color: var(--text-muted);
    }
    .cal__stop-day--past .cal__hh,
    .cal__stop-day--past .cal__trip {
      color: var(--text-faint);
    }
    /* THE CLASH (ADR-332 § 6, rule 23): the hour in its signal with its
       rule's style, and the sentence under it; with «Quién falta» off too. */
    .cal__hh--clash {
      font-weight: var(--signal-urgent-weight);
      color: var(--signal-clash);
      /* The clash's rule under the hour, in its style (solid; double where
         colour is not enough): a border, never an underline (the guard). */
      border-block-end: var(--line-thick) var(--signal-clash-style) var(--signal-clash);
    }
    .cal__clash {
      font-size: var(--text-xs);
      font-weight: var(--signal-urgent-weight);
      line-height: 1.3;
      color: var(--signal-clash);
    }
    /* THE PAST DIMS PIECE BY PIECE, never as a block holding a clash or the
       keyboard's focus (SeasonRows' rule): its words step back, the mark too. */
    .cal__piece--past .cal__stop-city,
    .cal__piece--past .cal__stop-venue,
    .cal__piece--past.cal__leg,
    .cal__piece--past.cal__off {
      color: var(--text-faint);
    }
    .cal__piece--past :global(.mark) {
      opacity: var(--season-past-opacity);
    }

    /* THE TRIP · an arrow in its day, with its hour (and its mode where
       there is room); it leans with its «?» while not settled. */
    .cal__leg {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      min-inline-size: 0;
      margin: var(--space-2xs) var(--cal-pad);
      padding-block: var(--space-xs);
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      color: var(--text-muted);
      white-space: nowrap;
    }
    /* A loose trip: its show's mark and where it goes, over the arrow. */
    .cal__leg-to {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      align-items: center;
      gap: var(--space-2xs);
      min-inline-size: 0;
      max-inline-size: 100%;
      font-family: var(--font-body);
      font-size: var(--text-xs);
      color: var(--text-color);
    }
    .cal__leg-to :global(.mark) {
      flex: none;
    }
    .cal__piece--past .cal__leg-to {
      color: var(--text-faint);
    }
    .cal__leg-arrow {
      font-family: var(--font-body);
      font-size: var(--text-m);
      line-height: 1;
    }

    /* A day off, a hole: the margin voice, said where it starts. */
    .cal__off,
    .cal__free {
      align-self: center;
      min-inline-size: 0;
      margin-inline: var(--cal-pad);
      padding-inline: calc(var(--cal-ink) - var(--cal-pad)) var(--space-xs);
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      letter-spacing: var(--tracking-s);
      color: var(--text-muted);
    }
    /* A day off's name breaks between words, never inside one, in two lines
       at most; a word longer than its column fades on its trailing air as a
       city does (it was broken letter by letter at 390). */
    .cal__off {
      max-block-size: 2lh;
      overflow: hidden;
      mask-image: linear-gradient(to right, black calc(100% - var(--space-xs)), transparent);
    }
    /* A hole in a column too narrow for its sentence says its number. */
    .cal__free {
      container-type: inline-size;
    }
    .cal__free-s {
      display: none;
    }
    @container (max-width: 7rem) {
      .cal__free-l {
        display: none;
      }
      .cal__free-s {
        display: inline;
      }
    }
    .cal__hh--word {
      color: var(--text-muted);
    }

    /* ── «QUIÉN FALTA» · a person out: the calm face, the name ──────────── */
    .cal__bar {
      display: flex;
      align-items: center;
      gap: var(--space-xs);
      min-inline-size: 0;
      margin: var(--line-hairline) var(--cal-pad) var(--space-2xs);
      padding: var(--line-hairline) var(--space-xs);
      border: var(--line-hairline) solid var(--border-color-dark);
      border-radius: var(--radius-circle);
      font-size: var(--text-xs);
      line-height: 1.3;
      color: var(--text-color);
      white-space: nowrap;
      overflow: hidden;
      pointer-events: none;
    }
    .cal__bar :global(.avatar) {
      flex: none;
    }
    /* A long name fades on its own trailing air, as a city does. */
    .cal__bar-n {
      min-inline-size: 0;
      padding-inline-end: var(--space-xs);
      overflow: hidden;
      mask-image: linear-gradient(to right, black calc(100% - var(--space-xs)), transparent);
    }
    .cal__bar--cutr {
      margin-inline-end: 0;
      border-inline-end-width: 0;
      border-start-end-radius: 0;
      border-end-end-radius: 0;
    }
    .cal__bar--cutl {
      margin-inline-start: 0;
      border-inline-start-width: 0;
      border-start-start-radius: 0;
      border-end-start-radius: 0;
    }
    .cal__bar--tent {
      border-style: dashed;
      color: var(--text-muted);
    }
    /* Booked on a confirmed gig while out (Marco, «Sí, en rojo», 16-11). */
    /* Its rule thick enough to be drawn double where colour is not enough
       (rule 23: a 1px double paints single). */
    .cal__bar--hit {
      border-color: var(--signal-clash);
      border-style: var(--signal-clash-style);
      border-width: var(--signal-clash-rule);
      color: var(--signal-clash);
      background: var(--signal-clash-wash);
    }
    .cal__bar--more {
      border-color: transparent;
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      letter-spacing: var(--tracking-m);
      color: var(--text-muted);
    }

    .cal__pick {
      display: grid;
      grid-template-columns: repeat(7, minmax(0, 1fr));
      padding: calc(var(--space-xs) + var(--day-open-notch) / 2) var(--cal-pad) var(--space-s);
    }
    .cal__pick-in {
      --pick-notch-at: var(--pick-at);
      position: relative;
      grid-column: var(--pick-from) / span 3;
      min-inline-size: 0;
    }
    /* The notch: the ficha's own paper and edge, turned, over its border. */
    .cal__pick-in::before {
      content: '';
      position: absolute;
      z-index: 1;
      inset-block-start: calc(var(--day-open-notch) / -2);
      inset-inline-start: calc(var(--pick-notch-at) - var(--day-open-notch) / 2);
      inline-size: var(--day-open-notch);
      block-size: var(--day-open-notch);
      border-block-start: var(--line-hairline) solid var(--border-color-light);
      border-inline-start: var(--line-hairline) solid var(--border-color-light);
      background: var(--bg-ultra-light);
      rotate: 45deg;
    }

    /* ── A PHONE (ADR-209): a column is ~50px. The mark sits over the city,
       the hour under; venue and the trip's mode stay for the wide screen. */
    @media (max-width: 47.999rem) {
      .cal__grid {
        --cal-pad: var(--line-hairline);
        --cal-head-pad: calc(var(--space-xs) + var(--space-2xs));
        --cal-tray-in: var(--space-2xs);
      }
      .cal__wd--l,
      .cal__closed-w--l,
      .cal__stop-venue,
      .cal__leg-mode {
        display: none;
      }
      .cal__wd--s,
      .cal__closed-w--s {
        display: inline;
      }
      .cal__hh-what {
        display: none;
      }
      .cal__day-head {
        column-gap: var(--space-2xs);
      }
      .cal__day-num {
        font-size: var(--text-m);
      }
      .cal__stop {
        --pad-e: var(--space-2xs);
        border-radius: var(--radius-m);
      }
      .cal__bar {
        gap: var(--space-2xs);
        padding-inline: var(--space-2xs);
      }
      .cal__stop-city {
        font-size: var(--text-xs);
      }
      .cal__hh,
      .cal__trip,
      .cal__clash {
        font-size: var(--text-2xs);
      }
      .cal__pick-in {
        --pick-notch-at: var(--pick-at-all);
        grid-column: 1 / -1;
      }
    }
  }
</style>
