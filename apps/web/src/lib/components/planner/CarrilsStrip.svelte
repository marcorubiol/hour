<script lang="ts">
  /**
   * The Board (Planner v3, ADR-094/ADR-095) — ONE CSS grid, and that is the
   * whole architecture: a frozen label column, one column per drawn day, one
   * row per lane, and a band row per group with a real (empty) cell in every
   * column. The old ribbon drew pips on a percentage track; the v3 board
   * draws THE SLIP — the app's one card (ADR-095: never a lookalike) —
   * inside cells whose width is a container query away from the month's.
   *
   * Two structural laws, both paid for in the design prototype:
   *
   * 1. **The band is a row of cells, never a `1 / -1` spanner.** The spanner
   *    version put two boxes in track 1, dropped a 10px phantom row per
   *    group (70px of dead space over seven groups) and broke the frozen
   *    column's vertical rule five times. If a fact crosses the drawing —
   *    the who|when rule, a week edge, a month edge — EVERY row draws it.
   *
   * 2. **One writer per fact.** Counts come from the engine
   *    ($lib/board-lanes): tallies, group sums, clash weights, away
   *    segments and fold ticks are all computed there and only WORDED here,
   *    through t()-backed callbacks the page passes down. This component
   *    never re-derives a number the engine owns — the prototype's lane
   *    count said «12 lanes» over nine rows because two sites each counted
   *    their own way.
   *
   * THE MEASURED PASSES live at the foot of this script — the pinned axis
   * (`--hdy`) with its travelling group labels (`--gy`), the now line
   * measured against today's own column, and the horizon that grows when
   * the scroll reaches for it. Their clamps are pure functions in
   * $lib/board-lanes (fake-rect tested); this component only feeds rects.
   *
   * STILL STATIC, on purpose (seams honest):
   * - the away band sits at a CSS `bottom` inside its grid area instead of
   *   the measured 21px-above-floor drawer;
   * - the hold's hover CONFIRM verb (law 28's second half) and the identity
   *   quick panel on the monogram are not wired.
   */
  import { SvelteSet } from 'svelte/reactivity';
  import Slip from '$lib/components/planner/Slip.svelte';
  import { appLocale, t, type Voice } from '$lib/i18n';
  import IdentityMark from '$lib/components/IdentityMark.svelte';
  import type { LaneAxis } from '$lib/carrils';
  import {
    awayFloorCols,
    awaySegments,
    awayTerminusFits,
    clashDayMarks,
    COL_PX,
    clashMarks,
    foldTicks,
    groupLabelY,
    groupTally,
    laneTally,
    nowLineX,
    pinHeadY,
    type AwayRun,
    type BoardClash,
    type BoardColumn,
    type BoardGroup,
    type BoardLaneRef,
    type LaneTally,
    type PlacedEvent,
  } from '$lib/board-lanes';
  import { spaceName } from '$lib/utils/identity';
  import { deducedPhrase, type Slip as SlipVM, type SlipKind } from '$lib/month-events';

  interface Props {
    /** The dial — 'scope' | 'person'. Decides what the + door knows. */
    axis: LaneAxis;
    /** The engine's folded timeline. The page words the month names before
        passing (the engine speaks its own lowercase register). */
    columns: BoardColumn[];
    /** Groups + lanes, post-`laneEvents` (nocast lanes already born). */
    groups: BoardGroup[];
    /** laneKey → isoDay → placed events, from the engine's `laneEvents`. */
    cells: ReadonlyMap<string, ReadonlyMap<string, readonly PlacedEvent[]>>;
    /** What the tallies count, when it is more than what is drawn (calm
        draws the confirmed, the tallies count the window). Defaults to `cells`. */
    countCells?: ReadonlyMap<string, ReadonlyMap<string, readonly PlacedEvent[]>>;
    /** Normalised absence runs — both record shapes already one fact. */
    awayRuns: AwayRun[];
    /** The day's clashes, resolved to their ISO day by the page. */
    clashes: BoardClash[];

    /* ── words · every one t()-backed by the page ───────────────────── */
    /** The corner: the axis's own name ('Scope' | 'Person'). */
    axisWord: string;
    todayWord: string;
    weekdayWord: (iso: string) => string;
    /** The italic month name at a month start. */
    monthWord: (iso: string) => string;
    /** The lane's total line — counts and the three silences, worded. */
    laneTallyText: (tally: LaneTally) => string;
    /** The shut lid's line — units + summed counts, worded. */
    groupTallyText: (sums: {
      units: number;
      confirmed: number;
      options: number;
      notCast: number;
    }) => string;
    sharedWord: string;
    /** The ghost lane's name — the engine says 'team', the page words it. */
    teamWord: string;
    /** The nocast lane's suffix — «{project} · no cast» — worded for the
        lane's project: it speaks that project's space (tarea 142). */
    noCastWord: (projectId: string | null) => string;
    /** A guest lane without a venue name — «Your bolo» (the engine leaves it empty). */
    guestWord?: string;
    /** The absence band's kind word ('away'). */
    awayWord: string;
    /** A derived tour's kind word ('on tour'). An absence is a fact somebody
        wrote down, a tour is inferred: two claims, never the same word. */
    tourWord?: string;
    /** The band's terminus phrase ('until 20 jul'). */
    untilLabel: (iso: string) => string;
    emptyLabel: string;
    createLabel: (iso: string) => string;
    clashDayLabel: (iso: string) => string;

    /* ── the slip's contract, passed straight through ───────────────── */
    kindLabel: (kind: SlipKind, voice?: Voice) => string;
    stateLabel: (slip: SlipVM) => string | null;
    stateUrgent?: (slip: SlipVM) => boolean;

    /* ── gestures ───────────────────────────────────────────────────── */
    /** The empty cell is the door: day + the lane's project (null on the
        person axis — the dialog asks, ADR-094 §3b). Absent: whoever looks
        cannot write the plan, and the cell is no door. */
    onDayCreate?: (iso: string, projectId: string | null) => void;
    /** The head's red '!' — the page opens the decision at that day. */
    onClashDay: (iso: string) => void;
    /** A date slip has no page of its own; its edit dialog opens here. */
    onDateOpen?: (dateId: string, from?: Element) => void;
    /* THE GROUP HAS NO MARK. A space is an address, not a subject — its
       name runs down the rail, and identity belongs to the projects in the
       rows (see IdentityMark's «one mark, two levels»). The `groupMark`
       prop died with the band it decorated. */
    /** Minutes since midnight, viewer clock — null when today is off the
        sheet. The page owns the tick; this component only measures. */
    nowMinutes?: number | null;
    /** The horizon grows when the scroll reaches for it (no arrows on the
        board's own edge): fired once per columns-length near the right rim. */
    onReachEnd?: () => void;
    /** Fold state, owned by the PAGE so the meta's lane count and these
        rows can never disagree (one writer). Still furniture: session
        state, never the URL (ADR-094 §4). */
    shut: SvelteSet<string>;
    /** «3 sin fechas» (ADR-229): the line the lanes with nothing fold into;
        `open`, the words once they are drawn. */
    emptyLanesWord?: (n: number, open: boolean) => string;
    /** The book feeds are in flight — an empty board must not say «quiet». */
    loading?: boolean;
  }

  let {
    axis,
    columns,
    groups,
    cells,
    countCells,
    awayRuns,
    clashes,
    axisWord,
    todayWord,
    weekdayWord,
    monthWord,
    laneTallyText,
    emptyLanesWord = (n: number, open: boolean) => (open ? `Hide ${n} without dates` : `${n} without dates`),
    groupTallyText,
    sharedWord,
    teamWord,
    noCastWord,
    guestWord = '',
    awayWord,
    tourWord = t('planner.band_tour', appLocale()),
    untilLabel,
    emptyLabel,
    createLabel,
    clashDayLabel,
    kindLabel,
    stateLabel,
    stateUrgent = () => false,
    onDayCreate,
    onClashDay,
    onDateOpen,
    nowMinutes = null,
    onReachEnd,
    shut,
    loading = false,
  }: Props = $props();

  /** 168px frozen labels + a day / a fold per column — the proto's measured
      widths, TODAY INCLUDED: equal width, its marks are ink (the number, the
      word, and — next step — the hour line), never extra room. The two
      numbers come from the engine, because the absence band has to know how
      much room a span is before it decides what it can say. */
  /**
   * THE MEASURED WIDTHS ARE THE FLOOR, NOT THE BOARD (2026-10-22). A board
   * with few columns (today and one fold, say) drew 370px and left two
   * thirds of a 1440 page blank, while every other Planner view takes the
   * page. Each column is now `minmax(w, w·fr)`: the spare width is shared in
   * proportion to the measured widths, so today stays equal to any day and a
   * fold stays a fold; with more columns than room, the floors hold and the
   * strip scrolls inside itself as before. The frozen labels never grow.
   *
   * The floor is also the board's own minimum (`boardMin`), in place of
   * `max-content`: with flexible tracks, max-content would let a long slip
   * name inflate every column at once.
   */
  let gridTemplate = $derived(
    `26px var(--board-lab, 168px) ${columns
      .map((c) => {
        const w = c.kind === 'gap' ? COL_PX.gap : COL_PX.day;
        return `minmax(${w}px, ${w}fr)`;
      })
      .join(' ')}`,
  );
  let boardMin = $derived(
    `calc(26px + var(--board-lab, 168px) + ${columns.reduce((s, c) => s + (c.kind === 'gap' ? COL_PX.gap : COL_PX.day), 0)}px)`,
  );

  /* ── the engine's facts, worded below, never re-derived ───────────── */
  let marks = $derived(clashMarks(clashes, cells));
  let clashDays = $derived(clashDayMarks(clashes));
  let segs = $derived(awaySegments(awayRuns, columns));

  /** An absence says «away», a derived tour says «on tour» (§ 38). */
  function awWord(run: AwayRun): string {
    return run.deduced ? tourWord : awayWord;
  }
  /**
   * The phrase after the name, ALL OR NOTHING (see `awayTerminusFits`). An
   * absence says until when. A tour says where it came from instead, like
   * the month's band: the whole provenance if it fits, else the bare word
   * «inferred», else nothing. The tooltip always carries all of it.
   */
  function awTail(s: (typeof segs)[number]): string | null {
    const word = awWord(s.run);
    const options = s.run.deduced
      ? [deducedPhrase(s.run.deduced), s.run.deduced.word]
      : [untilLabel(s.run.to)];
    return options.find((p) => awayTerminusFits(s, columns, word, s.run.who, p)) ?? null;
  }
  let floors = $derived(awayFloorCols(awayRuns, columns));

  let tallies = $derived.by(() => {
    const touched = new Set(awayRuns.map((r) => r.laneKey));
    const m = new Map<string, LaneTally>();
    for (const g of groups) {
      for (const l of g.lanes) {
        const placed = [...((countCells ?? cells).get(l.key)?.values() ?? [])].flat();
        m.set(l.key, {
          ...laneTally({ placed, ghost: l.kind === 'ghost', touched: touched.has(l.key) }),
        });
      }
    }
    return m;
  });

  /**
   * LANES WITH NOTHING FOLD INTO ONE LINE (ADR-229): a lane with no date at
   * all (`silence: 'dash'`, not even an absence) is not drawn; «N sin fechas»
   * at the foot opens them. A space or project left with no lane is not
   * drawn either. A shut group keeps its lanes: its lid counts them.
   */
  let emptyOpen = $state(false);
  let emptyKeys = $derived(new Set([...tallies].filter(([, ta]) => ta.silence === 'dash').map(([k]) => k)));
  let emptyCount = $derived(
    groups.filter((g) => !shut.has(g.key)).reduce((n, g) => n + g.lanes.filter((l) => emptyKeys.has(l.key)).length, 0),
  );
  let drawnGroups = $derived(
    emptyOpen
      ? groups
      : groups
          .map((g) => (shut.has(g.key) ? g : { ...g, lanes: g.lanes.filter((l) => !emptyKeys.has(l.key)) }))
          .filter((g) => shut.has(g.key) || g.lanes.length > 0),
  );

  /** Each visible lane's grid ROW — the away bands are absolutely
      positioned INTO their grid area, so this map must mirror the template
      below exactly: row 1 is the head, every group adds its band row, every
      open group adds one row per lane. */
  /* EVERY CHILD STATES ITS ROW AND ITS COLUMN, and that is not tidiness —
     it is the fix for two measured defects. The away bands are grid items with an explicit
     `grid-row`, and an explicitly placed item is laid down BEFORE the
     auto-placed ones: the cursor then skips its cells and pushes whole
     rows along, so a band drawn for the first lane surfaced under the
     second (measured 2026-08-09: Mia's absence, cast in Duo Cendra, drew
     in Fira Nova's row). And a band that SPANS columns occupies those
     cells, so with auto-placed columns it shoved a lane's own slips one
     column right (Mia's gigs landed on the 18th and the 30th instead of
     the 11th and the 18th). Explicit everywhere: grid items may then
     overlap — which is exactly what a band over its days is — and nothing
     pushes anything. */
  let rows = $derived.by(() => {
    const lane = new Map<string, number>();
    const group = new Map<string, number>();
    /** An OPEN group has no row of its own — its name runs down the rail
        beside its lanes — so it records the span the rail must cover. */
    const rail = new Map<string, { from: number; to: number }>();
    let r = 1;
    for (const g of drawnGroups) {
      // A SPACE runs down the rail; a PROJECT keeps its band, because a
      // project is a subject and a space is an address. Shut, everything
      // lies flat — there is no height left to run along.
      // THE RAIL IS THE BOARD'S WAY OF GROUPING, whatever the group is: on
      // the person axis a project plays the same role a space plays on the
      // scope axis — it is the context those rows hang from. What differs
      // is the REGISTER, not the shape (see the rail's own styles).
      const railed = !shut.has(g.key);
      if (!railed) {
        r++;
        group.set(g.key, r);
      }
      if (shut.has(g.key)) continue;
      const from = r + 1;
      for (const l of g.lanes) {
        r++;
        lane.set(l.key, r);
      }
      // EVERY open group gets the rail span, not only a railed one: the
      // vertical is what says «these rows hang from that heading», and a
      // project needs it as much as a space. It just goes down bare.
      rail.set(g.key, { from, to: r + 1 });
    }
    return { lane, group, rail, last: r };
  });
  let laneRow = $derived(rows.lane);

  function placedAt(lane: BoardLaneRef, col: BoardColumn): readonly PlacedEvent[] {
    return cells.get(lane.key)?.get(col.from) ?? [];
  }
  /** A multi-day fold can hold a marked day whose events are off the sheet —
      the '!' never asked the filter, so the fold's head still carries it. */
  function gapClash(col: BoardColumn): { people: boolean } | null {
    let hit: { people: boolean } | null = null;
    for (const [d, m] of clashDays) {
      if (d < col.from || d > col.to) continue;
      hit = { people: (hit !== null && hit.people) || m.people };
    }
    return hit;
  }
  /** The fold's ruler step, or null when a day stops being a mark (law 15:
      under 6px a measure becomes a texture, and a texture is not drawn).
      Asked at the fold's FLOOR width; the ruler itself is drawn as a share
      of the column (`--dw: 100% / span`), because the column may now be
      wider than its floor and a px step would add days that are not there. */
  function foldStep(col: BoardColumn): number | null {
    const ticks = foldTicks(col.span, 58);
    return ticks.length > 1 ? ticks[1] : null;
  }
  function laneName(lane: BoardLaneRef): string {
    if (lane.kind === 'ghost') return teamWord;
    if (lane.kind === 'nocast') return `${lane.name} · ${noCastWord(lane.id)}`;
    if (lane.kind === 'guest') return lane.name || guestWord;
    return lane.name;
  }
  function toggle(key: string) {
    if (shut.has(key)) shut.delete(key);
    else shut.add(key);
  }

  /* ══ THE MEASURED PASSES ═══════════════════════════════════════════════
     jsdom cannot see pixels, so every clamp below lives as a pure function
     in $lib/board-lanes (pinHeadY, groupLabelY, nowLineX) with fake-rect
     tests; this component only feeds real rects and writes CSS variables. */
  let wrapEl = $state<HTMLDivElement>();
  let boardEl = $state<HTMLDivElement>();

  /** «7h24» — hours unpadded, minutes two digits, the register the day's
      own now-mark uses. One cell per character so a changed digit rises
      alone (keyed each below). */
  let nowChars = $derived.by(() => {
    if (nowMinutes === null) return [];
    const h = Math.floor(nowMinutes / 60) % 24;
    const m = Math.round(nowMinutes % 60);
    return `${h}h${String(m).padStart(2, '0')}`.split('');
  });

  /* THE NOW LINE IS MEASURED AGAINST TODAY'S OWN COLUMN — folds shift
     everything left of it, so only the DOM knows where today landed. Ink
     at 40%, never blue (Marco's ruling 1): now is an hour, a fact. */
  $effect(() => {
    void columns;
    void groups;
    void drawnGroups;
    const board = boardEl;
    if (!board) return;
    const today = board.querySelector<HTMLElement>('.board__head:not(.gap).today');
    if (!today || nowMinutes === null) {
      board.style.removeProperty('--nowx');
      return;
    }
    const apply = () => {
      const b = board.getBoundingClientRect();
      const t = today.getBoundingClientRect();
      const { x, labelLeftMax } = nowLineX({
        todayLeft: t.left - b.left,
        todayWidth: t.width,
        minutes: nowMinutes,
      });
      board.style.setProperty('--nowx', `${x}px`);
      board.style.setProperty('--nowtop', `${Math.round(t.bottom - b.top)}px`);
      // The caption never leaves today's column: pulled left at the rim
      // (the engine's clamp; what cedes is the foot, never the mark).
      const cap = board.querySelector<HTMLElement>('.board__now b');
      if (cap) {
        board.style.setProperty(
          '--nowlx',
          `${Math.min(6, labelLeftMax(cap.offsetWidth) - x)}px`,
        );
      }
    };
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(board);
    return () => ro.disconnect();
  });

  /* THE AXIS PINS BY MEASURE — the wrap's overflow-x makes vertical sticky
     a no-op, so the page's scroll drives a translateY through the engine's
     clamps: the head never leaves the board, and each group label travels
     inside its own group under it. */
  $effect(() => {
    void columns;
    void groups;
    void drawnGroups;
    void shut.size; // a fold reshapes the rows — the pin must re-measure
    const board = boardEl;
    if (!board) return;
    let raf = 0;
    const apply = () => {
      raf = 0;
      const b = board.getBoundingClientRect();
      const corner = board.querySelector<HTMLElement>('.board__corner');
      if (!corner) return;
      const chrome =
        document.querySelector('.cal__toolbar')?.getBoundingClientRect().bottom ?? 0;
      const hh = corner.offsetHeight;
      // The chrome folds into boardTop: pinHeadY's travel is «how far the
      // top has scrolled past the reading edge», and the reading edge is
      // the stuck toolbar's underside, not the viewport's zero.
      const y = pinHeadY({
        boardTop: b.top - chrome,
        boardHeight: b.height,
        headOffsetTop: 0,
        headHeight: hh,
      });
      board.style.setProperty('--hdy', `${y}px`);
      const all = [...board.querySelectorAll<HTMLElement>('.board__grpl')];
      all.forEach((g, i) => {
        const gr = g.getBoundingClientRect();
        const groupTop =
          gr.top - b.top - Number.parseFloat(g.style.getPropertyValue('--gy') || '0');
        // the group's floor: the next band's top, or the board's end
        let end = b.height;
        if (i + 1 < all.length) {
          const nr = all[i + 1].getBoundingClientRect();
          end =
            nr.top - b.top - Number.parseFloat(all[i + 1].style.getPropertyValue('--gy') || '0');
        }
        const gy = groupLabelY({
          pinY: y + hh,
          groupTop,
          groupEnd: end,
          labelHeight: g.offsetHeight,
        });
        g.style.setProperty('--gy', `${gy}px`);
      });
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(apply);
    };
    apply();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  });

  /* THE HORIZON GROWS WHEN THE SCROLL REACHES FOR IT — append-only, so the
     left content never shifts and no correction is owed. One firing per
     columns-length: the latch re-arms when the sheet actually grew. */
  $effect(() => {
    const wrap = wrapEl;
    const len = columns.length;
    if (!wrap || !onReachEnd) return;
    let fired = false;
    const onScroll = () => {
      if (fired) return;
      if (wrap.scrollLeft + wrap.clientWidth > wrap.scrollWidth - 240) {
        fired = true;
        onReachEnd();
      }
    };
    void len;
    wrap.addEventListener('scroll', onScroll, { passive: true });
    // A board that does not overflow never scrolls — ask once on arrival;
    // the probes' honest end bounds the march.
    onScroll();
    return () => wrap.removeEventListener('scroll', onScroll);
  });

  /* First paint lands on today — 40% in, like the old ribbon's centring. */
  let centred = false;
  $effect(() => {
    void columns;
    const wrap = wrapEl;
    const board = boardEl;
    if (centred || !wrap || !board) return;
    const today = board.querySelector<HTMLElement>('.board__head:not(.gap).today');
    if (!today) return;
    centred = true;
    // Property assignment, not scrollTo(): same instant scroll, and jsdom
    // (which has no scroll methods) stays silent in the component tests.
    wrap.scrollLeft = Math.max(0, today.offsetLeft - wrap.clientWidth * 0.4);
  });
</script>

{#if groups.length === 0}
  {#if !loading}<p class="board__empty">{emptyLabel}</p>{/if}
{:else}
  <!-- The strip scrolls sideways INSIDE itself; the page never does. -->
  <div class="board__wrap" bind:this={wrapEl}>
    <div class="board" bind:this={boardEl} style="grid-template-columns: {gridTemplate}; min-inline-size: {boardMin}">
      <!-- ══ ROW 1 · the date axis ══════════════════════════════════════
           Mono weekday over serif number. TODAY is the word and full ink —
           EQUAL width, NO fill (Marco's ruling 2): its three marks are ink,
           never room. Week and month boundaries are border-lefts drawn by
           every row's cells, so the vertical never blinks. -->
      <span class="board__corner" style="grid-row: 1; grid-column: 1 / 3">{axisWord}</span>
      {#each columns as col, colIdx (col.from)}
        <span
          class="board__head"
          style:grid-row="1"
          style:grid-column={colIdx + 3}
          class:gap={col.kind === 'gap'}
          class:today={col.today}
          class:wstart={col.wstart}
          class:mstart={col.mstart}
          style={col.kind === 'gap' && foldStep(col) !== null ? `--dw: calc(100% / ${col.span})` : undefined}
        >
          {#if col.monthStartName}<i class="board__mo">{monthWord(col.from)}</i>{/if}
          {#if col.kind === 'gap'}
            {@const gc = gapClash(col)}
            <span class="board__gaplab"
              >{col.gapLabel}{#if gc}<button
                  type="button"
                  class="board__dmk board__dmk--dim"
                  class:board__dmk--people={gc.people}
                  aria-label={clashDayLabel(col.from)}
                  onclick={() => onClashDay(col.from)}>!</button
                >{/if}</span
            >
          {:else}
            <span class="board__wd">{weekdayWord(col.from)}</span>
            <b class="board__num"
              >{Number(col.from.slice(8, 10))}{#if clashDays.has(col.from)}<button
                  type="button"
                  class="board__dmk"
                  class:board__dmk--people={clashDays.get(col.from)?.people}
                  aria-label={clashDayLabel(col.from)}
                  onclick={() => onClashDay(col.from)}>!</button
                >{/if}</b
            >
            {#if col.today}<i class="board__todayw">{todayWord}</i>{/if}
          {/if}
        </span>
      {/each}

      {#each drawnGroups as group (group.key)}
        {@const isShut = shut.has(group.key)}
        <!-- ══ the group band · a LID ═══════════════════════════════════
             The sticky label is a button; folded, it still says what it
             holds (law 11) — the tally prints INSIDE the label, because a
             sibling outside it clipped when the label pins (next step). -->
        <!-- ══ THE SPACE IS A RAIL, NOT A ROW (Marco, 2026-08-09) ═══════
             There is no space MARK in this app: a space is the address a
             project lives at, not a subject. So the workspace runs DOWN THE
             SIDE of its lanes in furniture voice — set low, small, along a
             hairline — and the identity in the rows belongs to the projects.
             Folded there is no height to run along, so the same button lays
             its words flat and says what it keeps: a lid that goes quiet
             about its shape, never about its contents. -->
        {#if isShut}
          <!-- THE BAND · a project is a SUBJECT: its monogram, its own case,
               its tint. Only a space gives up all three for the rail. -->
          <button
            type="button"
            class="board__grpl"
            class:shut={isShut}
            style:grid-row={rows.group.get(group.key)}
            style:grid-column="1 / 3"
            aria-expanded={!isShut}
            onclick={() => toggle(group.key)}
          >
            <span class="board__grp-l" class:board__grp-l--proj={group.kind === 'project'}>
              {#if group.kind === 'project' && group.accent}
                <!-- The SAME pack the rail carries, only lying down: one
                     object, glyph leading, assembled by the mark itself. -->
                <IdentityMark
                  mini
                  variant="full"
                  accent={group.accent}
                  initials={group.initials}
                  name={group.name}
                />
              {:else}
                <span class="board__grp-n">{spaceName(group.name)}</span>
              {/if}
              <span class="board__grp-x" aria-hidden="true">{isShut ? '+' : '–'}</span>
            </span>
            {#if isShut}
              <span class="board__grp-c">{groupTallyText(groupTally(group, tallies))}</span>
            {/if}
          </button>
          <!-- ONE empty cell per column — never a `1 / -1` spanner (the
               phantom-row law), so the week and month rules cross unbroken. -->
          {#each columns as col, colIdx (`${group.key}:${col.from}`)}
            <span
              class="board__grpc"
              style:grid-row={rows.group.get(group.key)}
              style:grid-column={colIdx + 3}
              class:gap={col.kind === 'gap'}
              class:shut={isShut}
              class:wstart={col.wstart}
              class:mstart={col.mstart}
            ></span>
          {/each}
        {/if}
        {#if !isShut}
          {@const span = rows.rail.get(group.key)}
          {#if span}
            <!-- THE VERTICAL SAYS WHOSE THE ROWS ARE, and it is the fold's
                 handle too. Two registers, one shape: a SPACE gives up its
                 mark and its case — it is an address, so it goes down as a
                 bare lowercase name; a PROJECT is a subject, so it goes down
                 as its pack, and the pack is IdentityMark's to assemble, not
                 this rail's. -->
            <button
              type="button"
              class="board__rail"
              class:board__rail--proj={group.kind === 'project'}
              style:grid-row="{span.from} / {span.to}"
              style:grid-column="1"
              aria-expanded="true"
              onclick={() => toggle(group.key)}
            >
              {#if group.kind === 'project' && group.accent}
                <IdentityMark
                  mini
                  run="down"
                  variant="full"
                  accent={group.accent}
                  initials={group.initials}
                  name={group.name}
                />
              {:else}
                <span class="board__rail-n">{spaceName(group.name)}</span>
              {/if}
            </button>
          {/if}
        {/if}

        {#if !isShut}
          {#each group.lanes as lane (lane.key)}
            {@const tally = tallies.get(lane.key)}
            <!-- ══ the lane · frozen label + a cell per column ══════════ -->
            <span
              class="board__lab"
              style:grid-row={rows.lane.get(lane.key)}
              style:grid-column="2"
              class:board__lab--ghost={lane.kind === 'ghost'}
              class:board__lab--nocast={lane.kind === 'nocast'}
            >
              <span class="board__mark">
                {#if lane.accent}
                  <!-- ONE MARK, TWO LEVELS. On the scope axis the rail already
                       says the space beside these rows, so the mark stays a
                       monogram; anywhere the address must travel alone the
                       page hands `space` down and it grows its left cell. -->
                  <IdentityMark
                    mini
                    accent={lane.accent}
                    initials={lane.initials}
                    name={lane.name}
                    space={lane.space ?? null}
                  />
                {/if}
              </span>
              <span class="board__lab-body">
                <span class="board__name"
                  >{laneName(lane)}{#if lane.shared}<i class="board__badge">{sharedWord}</i
                    >{/if}</span
                >
                {#if tally}
                  <span
                    class="board__tally"
                    class:board__tally--q={tally.confirmed === 0 && tally.options === 0}
                    >{laneTallyText(tally)}</span
                  >
                {/if}
              </span>
            </span>
            {#each columns as col, colIdx (`${lane.key}:${col.from}`)}
              {@const placed = col.kind === 'day' ? placedAt(lane, col) : []}
              <span
                class="board__cell"
                style:grid-row={rows.lane.get(lane.key)}
                style:grid-column={colIdx + 3}
                class:gap={col.kind === 'gap'}
                class:today={col.today}
                class:wstart={col.wstart}
                class:mstart={col.mstart}
                data-lane={lane.key}
                data-day={col.from}
                data-weekend={col.weekend ? '' : undefined}
              >
                {#each placed as p (p.event.id)}
                  {@const m = marks.get(p.event.id)}
                  <!-- The slot is the slip's size container — the CELL
                       decides what a slip can afford (Slip's own ladder).
                       An INFERRED placement is a weaker CLAIM, not fainter
                       INK: dotted edge, italic name, never an opacity fade
                       — set from outside, Slip internals untouched. -->
                  <span class="board__slot">
                    <Slip
                      slip={p.event.slip}
                      mark={axis !== 'scope'}
                      {kindLabel}
                      {stateLabel}
                      stateUrgent={stateUrgent(p.event.slip)}
                      showCountry={true}
                      clash={m ? m.clash : 'none'}
                      clashPeople={m?.people ?? false}
                      onOpen={onDateOpen && p.event.kind !== 'perf'
                        ? (el) => onDateOpen(p.event.id, el)
                        : undefined}
                    />
                  </span>
                {/each}
                {#if onDayCreate && lane.kind !== 'guest' && placed.length === 0 && (col.kind === 'day' || col.span === 1)}
                  <!-- The empty cell IS the door: day and lane are already
                       known, so nothing is chosen twice. A guest lane has no
                       door: it is a bolo the reader was invited to, not a
                       project they plan in. The person axis
                       passes no project — the dialog asks (ADR-094 §3b:
                       never the prototype's silent group default). -->
                  <button
                    type="button"
                    class="board__add"
                    aria-label={`${createLabel(col.from)} · ${laneName(lane)}`}
                    onclick={() => onDayCreate(col.from, axis === 'scope' ? lane.id : null)}
                    >+</button
                  >
                {/if}
                {#if floors.get(lane.key)?.has(colIdx)}
                  <!-- The 15px floor: the ROW grows, not the marked cell —
                       a row is as tall as its tallest cell, and the band's
                       sentence must never land on a chip's name. -->
                  <span class="board__awsp" aria-hidden="true"></span>
                {/if}
              </span>
            {/each}
          {/each}
        {/if}
      {/each}

      {#if emptyCount > 0}
        <!-- The lanes with nothing, one line at the foot (ADR-229). -->
        <button
          type="button"
          class="board__empties"
          style:grid-row={rows.last + 1}
          style:grid-column="1 / 3"
          aria-expanded={emptyOpen}
          data-testid="board-empty-lanes"
          onclick={() => (emptyOpen = !emptyOpen)}>{emptyLanesWord(emptyCount, emptyOpen)}</button
        >
      {/if}

      <!-- ══ the absence bands · ONE drawn sentence per segment ═════════
           Absolutely positioned INTO their grid area (grid-row × the
           column span), so one band runs unbroken across day cells beneath
           its span. Static seam: `bottom` is CSS for now; the measured
           21px-above-floor drawer is the next step. -->
      {#each segs as s (`${s.laneKey}:${s.run.from}:${s.startCol}`)}
        {#if laneRow.has(s.laneKey)}
          <span
            class="board__aw"
            class:board__aw--tent={s.run.tentative}
            class:board__aw--cont={s.cont}
            class:board__aw--end={s.end}
            style="grid-row: {laneRow.get(s.laneKey)}; grid-column: {s.startCol + 3} / {s.endCol +
              4}"
            title={s.run.deduced
              ? `${tourWord} · ${s.run.who} · ${deducedPhrase(s.run.deduced)}`
              : undefined}
          >
            <i class="board__aw-k">{awWord(s.run)}</i><b class="board__aw-n">{s.run.who}</b
            >{#if !s.cont && awTail(s)}<em class="board__aw-u">{awTail(s)}</em>{/if}<i
              class="board__aw-r"
              aria-hidden="true"
            ></i>
          </span>
        {/if}
      {/each}

      <!-- ══ now · ink at 40%, never blue (ruling 1) ════════════════════
           One measured line from the axis's foot to the board's — a fact
           crossing the whole drawing. The minute label rolls one digit at
           a time (keyed cells, tabular cifras). -->
      {#if nowMinutes !== null && nowChars.length > 0}
        <span class="board__now" aria-hidden="true">
          <b>{#each nowChars as c, i (`${i}:${c}`)}<i class="board__nowd">{c}</i>{/each}</b>
        </span>
      {/if}
    </div>
  </div>
{/if}

<style>
  @layer components {
    /* ── the scrollport · sideways inside, never the page ────────────── */
    .board__wrap {
      container-type: inline-size;
      overflow-x: auto;
      overflow-y: clip;
      /* The scrollbar used to sit ON the last row. */
      padding-block-end: var(--space-s);
      scrollbar-width: thin;
    }
    .board {
      display: grid;
      /* min-inline-size: the columns' floor, set inline (`boardMin`). */
      border-block-start: var(--line-hairline) solid var(--border-color-light);
      position: relative;
    }

    /* ── Z-ORDER, LEGISLATED (law 19): axis 10/11 above group labels 8
       above lane names 6 above away bands 4. No edge gradients anywhere —
       a border is a border, the board cuts where the panel ends. ──────── */

    /* ── the date axis ───────────────────────────────────────────────── */
    .board__head,
    .board__corner {
      /* The measured `--hdy` transform pins (the wrap's overflow makes
         vertical sticky a no-op); sticky stays as inert belt-and-braces. */
      transform: translateY(var(--hdy, 0));
      position: sticky;
      inset-block-start: 0;
      background: var(--bg);
      border-block-end: var(--line-hairline) solid var(--border-color-dark);
      padding: var(--space-s) var(--space-s) var(--space-xs);
    }
    .board__head {
      position: sticky;
      z-index: 10;
    }
    .board__corner {
      inset-inline-start: 0;
      z-index: 11;
      border-inline-end: var(--line-hairline) solid var(--border-color-light);
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      letter-spacing: var(--tracking-m);
      text-transform: uppercase;
      color: var(--text-faint);
      display: flex;
      align-items: flex-end;
      padding: var(--space-s) var(--space-s) var(--space-xs);
    }
    .board__wd {
      display: block;
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      letter-spacing: var(--tracking-m);
      text-transform: uppercase;
      color: var(--text-faint);
    }
    .board__num {
      display: block;
      font-size: var(--text-m);
      font-weight: 500;
      color: var(--text-muted);
    }
    /* Today: ink in the number and the word — and NOTHING else. No fill,
       no width, never gray: the wash CSS simply is not written (ruling 3). */
    .board__head.today .board__num {
      color: var(--today-ink);
      font-weight: var(--today-weight);
    }
    .board__todayw {
      display: block;
      font-style: normal;
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      letter-spacing: var(--tracking-xl);
      text-transform: uppercase;
      color: var(--text-muted);
    }
    .board__mo {
      display: block;
      font-family: var(--font-display);
      font-style: italic;
      font-size: var(--text-s);
      color: var(--text-muted);
    }
    /* The red '!' rides the day NUMBER — red means conflict and only
       conflict (law 2). Dimmed on a fold's head: the fact survives the
       filter, quieter where its evidence is off the sheet. */
    /* The mark says THAT there is a call to make — the Slip's own ink law
       (--clash-ink): a call is blue, and red is spent on PEOPLE only. The
       board said red for everything while every other drawing said blue;
       Marco caught the drift across two screenshots. */
    .board__dmk {
      --dmk-ink: var(--info);
      margin-inline-start: var(--space-2xs);
      padding: 0;
      border: 0;
      background: none;
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      color: var(--dmk-ink);
      vertical-align: super;
      line-height: 0;
      cursor: pointer;
    }
    .board__dmk--people {
      --dmk-ink: var(--signal-clash);
    }
    .board__dmk--dim {
      color: color-mix(in oklch, var(--dmk-ink) 70%, transparent);
    }

    /* The day tick: a 7px × 1px MARK off the axis, not a line — suppressed
       on the first column and wherever a week/month rule already stands
       (one mark per pixel). */
    .board__head::before {
      content: '';
      position: absolute;
      inset-inline-start: 0;
      inset-block-end: 0;
      inline-size: var(--line-hairline);
      block-size: var(--dot-l);
      background: color-mix(in oklch, var(--text-color) 30%, transparent);
    }
    .board__head:nth-child(2)::before,
    .board__head.wstart::before,
    .board__head.mstart::before {
      display: none;
    }

    /* The fold's head: the range word, small and faint, centered. A fold
       that opens a month carries the month word over it, on its own line as
       a day's head does: side by side they read «mar1-11» (ADR-167 § 2). */
    .board__head.gap {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: flex-end;
    }
    .board__gaplab {
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      letter-spacing: var(--tracking-s);
      color: var(--text-faint);
      white-space: nowrap;
    }
    /* The folded run's ruler: one 1px fillet per swallowed day at `--dw`,
       only while a day can still be a mark (the engine's foldTicks said
       so — below 6px no `--dw` is set and only the opening tick remains). */
    .board__head.gap::after {
      content: '';
      position: absolute;
      inset-inline: 0;
      inset-block-end: 0;
      block-size: var(--dot-xs);
      background: repeating-linear-gradient(
        90deg,
        color-mix(in oklch, var(--text-color) 20%, transparent) 0 1px,
        transparent 1px var(--dw, 100%)
      );
    }

    /* ── WEEK AND MONTH EDGES · full-height, drawn by EVERY row ───────
       (law 18 as amended: the boundaries ARE border-lefts, and because the
       head, the band's filler cells and the lane cells all draw them, the
       vertical never breaks). The 18px gutter stays countable: 9px flat,
       1px rule + 8px at a week, 3px double + 6px at a month. */
    .wstart {
      border-inline-start: var(--line-hairline) solid
        color-mix(in oklch, var(--text-color) 11%, var(--border-color-light));
      padding-inline-start: var(--space-xs);
    }
    .mstart {
      border-inline-start: var(--line-thick) double
        color-mix(in oklch, var(--text-color) 24%, var(--border-color-light));
      padding-inline-start: var(--space-xs);
    }
    .gap.wstart,
    .gap.mstart,
    .board__grpc.wstart,
    .board__grpc.mstart {
      padding-inline-start: 0;
    }
    /* AND THEY CROSS A HEADING TOO — but only THESE two (Marco, 2026-08-09,
       after seeing it both ways). The lines on this sheet are not one
       family: a seam between two cells belongs to the cells, and a heading
       has none, so the frozen column's rule pauses there and the band reads
       as one merged row. A WEEK and a MONTH edge are not cell borders —
       they are the sheet's own time structure, the only vertical you track
       from top to bottom to find where September starts, and their whole
       value is that they do not stop. Broken by every group, that double
       rule arrives in five pieces. So: no cell seams across a heading, and
       the calendar's own edges unbroken. */

    /* ── the group band · a lid over a row of real cells ─────────────── */
    .board__grpl {
      grid-column: 1;
      position: sticky;
      inset-inline-start: 0;
      z-index: 8;
      background: var(--bg);
      /* NOT EVEN THE FROZEN COLUMN'S OWN SEAM (Marco, 2026-08-09). It was
         the last line left crossing a heading, and it read as a cut through
         a row that is one thing. The rule between labels and days belongs
         to the ROWS OF DAYS; a heading has none, so it pauses there too —
         the same argument that took the week and month edges out. */
      border: 0;
      /* OPEN, THE BAND IS A LINE — it names the lanes and gets out of the
         way. It used to keep a lane's worth of padding, so every group cost
         a band of empty sheet nobody asked for; the air above it is the
         group boundary, and that is all it needs. */
      padding: var(--space-s) var(--space-s) var(--space-xs);
      align-self: end;
      text-align: start;
      cursor: pointer;
      font-family: inherit;
    }
    .board__grp-l {
      display: grid;
      /* TWO tracks, not three: the pack is ONE object, and the fold's `+`
         is what gets pinned to the far end. */
      grid-template-columns: minmax(0, 1fr) auto;
      align-items: center;
      gap: var(--space-xs);
    }
    /* Mono and spaced, but NOT uppercased: this lid is a space on the scope
       axis, and the space is written lowercase by `spaceName` — a stylesheet
       must not fight the norm. */
    .board__grp-n {
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      letter-spacing: var(--tracking-l);
      color: var(--text-faint);
    }
    /* A project group is a SUBJECT: its own case, its serif, its monogram
       beside it — the mono-caps register belongs to the space's rail. The
       voice is set on the lid and the pack inherits it, exactly as on the
       rail: the surface says how loud, the mark says what the shape is. */
    .board__grp-l--proj {
      font-family: var(--font-display);
      font-size: var(--text-m);
      letter-spacing: 0;
      text-transform: none;
      color: var(--text-color);
    }
    .board__grp-x {
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      color: var(--text-faint);
    }
    /* THE HEADING'S RULE IS THE ROW'S, AND IT CROSSES EVERYTHING (Marco,
       2026-08-09). With the column seams gone the band needed the other
       axis or it floated: the horizontal is what makes it read as ONE
       merged row instead of a label with a gap after it. Drawn by the
       label AND every filler cell, so it runs the full width of the sheet.
       Shut it also takes its own air, because a closed section is a row of
       a list and still says what it holds (law 11). */
    .board__grpl.shut {
      padding: var(--space-s) var(--space-s);
    }
    .board__grp-c {
      display: block;
      margin-block-start: var(--space-xs);
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      letter-spacing: var(--tracking-s);
      text-transform: uppercase;
      color: var(--text-faint);
      line-height: 1.4;
    }
    /* Empty and weightless — the heading's height is its WORDS, never a
       cell's padding — but NOT zero-height: a collapsed cell draws its
       bottom rule at the top of the row, which is why the heading's line
       stopped dead at the label column. It stretches to whatever the label
       sets and adds nothing of its own. */
    .board__grpc {
      padding: 0;
      min-block-size: 0;
    }
    .board__grpl,
    .board__grpc {
      border-block-end: var(--line-hairline) solid var(--border-color-light);
    }

    /* ── the lane · frozen name + tally, then cells ───────────────────── */
    /* ── THE RAIL · the space, in furniture voice ─────────────────────
       Set low and small, running up the side of the lanes it addresses,
       along a hairline. It is the fold's handle too: the whole strip is the
       button, so the gesture is where the name is. */
    .board__rail {
      position: sticky;
      inset-inline-start: 0;
      z-index: 7;
      display: flex;
      flex-direction: column;
      align-items: center;
      padding: var(--space-s) 0 var(--space-s) var(--space-xs);
      border: 0;
      border-inline-end: var(--line-hairline) solid var(--border-color-light);
      border-block-end: var(--line-hairline) solid var(--border-color-light);
      background: var(--bg);
      cursor: pointer;
    }
    /* TWO REGISTERS, ONE SHAPE. A space gives up its mark and its case —
       it is an address. A project keeps both, because it is a subject; it
       just happens to be doing a container's job on this axis. The project's
       voice is set HERE and the pack inherits it: the rail says how loud, the
       mark says what the shape is. */
    .board__rail--proj {
      font-family: var(--font-display);
      font-size: var(--text-s);
      letter-spacing: 0;
      color: var(--text-muted);
    }
    .board__rail--proj:hover {
      color: var(--text-color);
    }
    .board__rail-n {
      writing-mode: vertical-rl;
      /* Bottom-up: the reading a spine takes, and the one that puts the
         first letter next to the first lane. */
      transform: rotate(180deg);
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      letter-spacing: var(--tracking-xl);
      color: var(--text-faint);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-block-size: 100%;
    }
    .board__rail:hover .board__rail-n {
      color: var(--text-muted);
    }

    .board__lab {
      position: sticky;
      inset-inline-start: 1.625rem;
      z-index: 6;
      background: var(--bg);
      border-inline-end: var(--line-hairline) solid var(--border-color-light);
      border-block-end: var(--line-hairline) solid var(--border-color-light);
      min-block-size: 3.625rem;
      padding: var(--space-s) var(--space-s);
      display: flex;
      /* THE TAG HANGS FROM THE NAME, and only an explicit alignment keeps
         it there. Stretch is the default, and it cascades: the mark column
         grows to the row's height, IdentityMark (inline-flex, no height of
         its own, align-items:center) grows with it and CENTRES the badge —
         so on a row as tall as a slip the monogram floated 35px below its
         name, onto the tally's line. Measured 2026-08-09. */
      align-items: flex-start;
      gap: var(--space-xs);
      min-inline-size: 0;
    }
    /* The mark slot: the mini tile's own width (ADR-210), kept even when
       empty so names align down the column whatever kind of lane they head. */
    /* Cap height, not the box's top edge: a 14px chip against a 15px serif
       needs three pixels to sit on the line the eye reads the word from. */
    .board__mark {
      min-inline-size: calc(var(--mark-mini) * 5 / 3);
      flex: none;
      display: inline-flex;
      align-items: flex-start;
      padding-block-start: var(--space-2xs);
    }
    .board__lab-body {
      min-inline-size: 0;
    }
    .board__name {
      display: block;
      font-family: var(--font-display);
      font-size: var(--text-m);
      line-height: 1.2;
      color: var(--text-color);
      overflow-wrap: anywhere;
    }
    .board__lab--ghost .board__name,
    .board__lab--nocast .board__name {
      font-style: italic;
      color: var(--text-faint);
    }
    .board__tally {
      display: block;
      margin-block-start: var(--space-xs);
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      letter-spacing: var(--tracking-s);
      text-transform: uppercase;
      color: var(--text-faint);
      line-height: 1.4;
    }
    .board__tally--q {
      opacity: 0.7;
    }
    /* ── ON A PHONE THE NAMES GIVE WAY TO THE DAYS (revisión del Planner,
       2026-10-18). At 375px the frozen labels took 194 of 347px and no whole
       day fitted beside them. Below a measured width (ADR-095 §8) the label
       keeps the monogram and the name at a reading size, and the tally under
       it (ADR-167 § 2: dropping it left the phone without the lane's
       count), so two days and more sit next to the names and the rest
       scroll. The day columns keep their width: the away bands are measured
       on it. ── */
    @container (max-width: 34rem) {
      .board {
        --board-lab: 6rem;
      }
      .board__lab {
        padding: var(--space-s) var(--space-xs) var(--space-s) var(--space-xs);
        gap: var(--space-xs);
        min-block-size: 3rem;
      }
      .board__name {
        font-size: var(--text-s);
        line-height: 1.15;
      }
      .board__badge {
        display: none;
      }
      .board__corner {
        padding-inline: var(--space-xs);
      }
    }
    .board__badge {
      font-style: normal;
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      letter-spacing: var(--tracking-m);
      text-transform: uppercase;
      color: var(--text-faint);
      margin-inline-start: var(--space-xs);
    }

    /* ── the cells · NO CAGE: border-bottom only, never a right edge ──── */
    .board__cell {
      position: relative;
      display: flex;
      flex-direction: column;
      border-block-end: var(--line-hairline) solid var(--border-color-light);
      padding: var(--space-s) var(--space-s);
      min-block-size: 0;
      min-inline-size: 0;
    }
    /* NO WEEKEND WASH ON BODY CELLS (Marco's ruling 3): the engine still
       stamps `data-weekend` on every cell unconditionally — the fact is
       kept (law 17), the paint simply is not written. */

    /* The slip's size container — its degradation ladder reads THIS width. */
    .board__slot {
      position: relative;
      display: block;
      container-type: inline-size;
    }
    .board__slot + .board__slot {
      margin-block-start: var(--space-xs);
    }
    /* ── the empty cell's door ────────────────────────────────────────── */
    .board__add {
      flex: 1;
      min-block-size: 1.25rem;
      opacity: 0;
      border: 0;
      border-block-start: var(--line-hairline) dashed color-mix(in oklch, var(--text-color) 18%, transparent);
      background: none;
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      color: var(--text-muted);
      padding: var(--space-xs) 0 0;
      cursor: pointer;
      transition: opacity var(--duration-fast);
    }
    .board__cell:hover .board__add,
    .board__add:focus-visible {
      opacity: 1;
    }

    /* ── the absence band · one sentence over its exact days ─────────── */
    /* THE BAND IS A GRID ITEM, NOT AN ABSOLUTE ONE — measured 2026-08-09:
       `position:absolute` made its containing block the BOARD (the nearest
       positioned ancestor), so `inset-block-end: 4px` pinned it to the foot
       of the whole drawing: an absence drawn for the first lane surfaced
       at the bottom of the last one, 130px from the row it is about. Placed
       by the grid instead — its row, its column span, sitting on its own
       row's floor — the geometry cannot lie, and the 15px `.board__awsp`
       floor is what keeps it off the chips' names. */
    .board__aw {
      z-index: 4;
      align-self: end;
      /* A BAND STAYS INSIDE ITS OWN DAYS. Its box is as wide as the span it
         is about, and its sentence can be longer — so without this the text
         spilled right and the trailing rule drew straight through the
         neighbouring band's first word: «la palabra away sale tachada».
         What overflows is clipped, and the reading order already says what
         to lose first (the terminus is the last thing in the line). */
      overflow: hidden;
      margin-block-end: var(--space-xs);
      display: flex;
      align-items: center;
      gap: var(--space-xs);
      block-size: 0.75rem;
      pointer-events: none;
      padding-inline-start: var(--space-s);
      min-inline-size: 0;
    }
    /* THE KIND WORD NEVER BREAKS. With «away» alone it could not: one word has
       nothing to break at. «On tour» / «de gira» has a space, and in a
       one-day band it split into two lines that the 12px box clipped to «--».
       The name is the part that gives way (below), not this. */
    .board__aw-k {
      flex: none;
      white-space: nowrap;
      font-style: normal;
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      letter-spacing: var(--tracking-l);
      text-transform: uppercase;
      color: var(--away-word);
    }
    .board__aw-n {
      font-weight: 400;
      font-size: var(--text-xs);
      color: var(--away-subject);
      white-space: nowrap;
      /* THE SUBJECT MAY BE SHORTENED, THE PHRASE MAY NOT. A name cut with an
         ellipsis still reads as a name and admits there is more; the
         terminus cut mid-word («UNT») reads as information and carries none,
         so that one is all-or-nothing and the engine decides
         (`awayTerminusFits`). */
      overflow: hidden;
      text-overflow: ellipsis;
      min-inline-size: 0;
    }
    .board__aw-u {
      font-style: normal;
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      letter-spacing: var(--tracking-l);
      text-transform: uppercase;
      color: var(--away-phrase);
      white-space: nowrap;
    }
    .board__aw-r {
      flex: 1;
      min-inline-size: 0.875rem;
      block-size: 0;
      border-block-start: var(--line-hairline) solid var(--away-rule);
      position: relative;
    }
    /* The arrowhead is the TERMINUS: only the final segment draws it. */
    .board__aw--end .board__aw-r::after {
      content: '';
      position: absolute;
      inline-size: var(--dot-m);
      block-size: var(--dot-m);
      border-block-start: var(--line-hairline) solid var(--away-terminus);
      border-inline-end: var(--line-hairline) solid var(--away-terminus);
      transform: rotate(45deg);
      inset-inline-end: -1px;
      inset-block-start: -0.2188rem;
    }
    /* A RESUMED segment ('away Mia ⟶' after a cut) opens with a left arrow. */
    .board__aw--cont::before {
      content: '';
      position: absolute;
      inset-inline-start: 3px;
      inset-block-start: 0.2188rem;
      inline-size: var(--dot-m);
      block-size: var(--dot-m);
      border-block-start: var(--line-hairline) solid var(--away-resume);
      border-inline-start: var(--line-hairline) solid var(--away-resume);
      transform: rotate(-45deg);
    }
    /* Tentative: the doubt is the register — quieter text, dotted rule. */
    .board__aw--tent .board__aw-k,
    .board__aw--tent .board__aw-n {
      color: var(--away-phrase);
      font-style: italic;
    }
    .board__aw--tent .board__aw-r {
      border-block-start-style: dotted;
      border-block-start-color: var(--away-rule-tent);
    }
    .board__aw--tent.board__aw--end .board__aw-r::after {
      border-color: var(--away-terminus-tent);
    }
    /* The floor the row reserves under a band's touched week. */
    .board__awsp {
      block-size: 0.9375rem;
      margin-block-start: auto;
      flex: none;
    }

    .board__empties {
      justify-self: start;
      padding: var(--space-xs) var(--space-s);
      border: 0;
      background: none;
      font-size: var(--text-s);
      color: var(--text-muted);
      cursor: pointer;
      text-align: start;
    }
    .board__empties:hover {
      color: var(--text-color);
      text-decoration: underline;
      text-underline-offset: 3px;
    }
    .board__empty {
      padding-block: var(--space-l);
      font-size: var(--text-s);
      color: var(--text-faint);
      font-style: italic;
    }

    /* ── now · ink at 40%, never blue (Marco's ruling 1) ──────────────
       One line from the axis's foot to the board's, at a measured x inside
       today's own column. z 9: under the pinned axis (10), over the group
       labels — the line must never print on the date it names. */
    .board__now {
      position: absolute;
      inset-block-start: var(--nowtop, 0);
      inset-block-end: 0;
      inset-inline-start: var(--nowx, -624.9375rem);
      inline-size: var(--line-hairline);
      background: color-mix(in oklch, var(--text-color) 40%, transparent);
      z-index: 9;
      pointer-events: none;
    }
    .board__now::before {
      content: '';
      position: absolute;
      inset-block-start: -2px;
      inset-inline-start: -2px;
      inline-size: var(--dot-m);
      block-size: var(--dot-m);
      border-radius: 50%;
      background: var(--text-muted);
    }
    .board__now b {
      position: absolute;
      inset-block-start: 2px;
      inset-inline-start: 0.375rem;
      display: inline-flex;
      overflow: hidden;
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      font-weight: 400;
      color: var(--text-muted);
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }
    /* One movement per minute: a changed digit is a NEW cell and rises. */
    .board__nowd {
      font-style: normal;
      animation: board-minute var(--duration-fast) ease-out;
    }
    @keyframes board-minute {
      from {
        transform: translateY(0.9em);
      }
      to {
        transform: none;
      }
    }
    /* The travelling group label — pinned inside its own group's span. */
    .board__grpl {
      transform: translateY(var(--gy, 0));
    }
  }
</style>
