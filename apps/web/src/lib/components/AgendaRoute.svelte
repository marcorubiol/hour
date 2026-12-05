<script module lang="ts">
  import type { RouteFrameRow } from '$lib/route-line';

  /** One mark of the line on one day (`RouteLine.marks`), worded by the Agenda. */
  export interface RouteSegVM {
    kind: 'stop' | 'leg';
    /** The span's own first and last day: the bar's caps. */
    start: boolean;
    end: boolean;
    /** An option or a maybe: the bar goes dashed. */
    held: boolean;
    /** A firm clash that day (ADR-332 § 6): its ring, in the clash's colour and style. */
    clash: boolean;
    /** The show's tone (`accentVarFor`), else ink. */
    tone: string | null;
  }

  /** The tramo drawn from its head row: the one thing a finger touches. */
  export interface RouteTramoVM {
    key: string;
    /** Which door this is: the one touched is the one marked open. */
    door: string;
    rows: number;
    label: string;
    open: boolean;
    /** The open piece's one mark (revisión 228, H4): the door touched, or its first. */
    on: boolean;
  }

  /** A person's absence on its rule beside the line («Quién falta» on). */
  export interface RouteAwayVM {
    start: boolean;
    end: boolean;
    tentative: boolean;
    /** Out over a firm show they were booked on: in the clash's colour. */
    hit: boolean;
    /** On a group's line, more than one of its people out that day: the rule doubled (ADR-338). */
    many?: boolean;
  }

  /** THE BOARD (ADR-336): one line of several, on one row. */
  export interface RouteLaneVM {
    seg: RouteSegVM | null;
    /** A double: the other show that day, the bar drawn in two (revisión 228, H3). */
    also?: RouteSegVM | null;
    /** Its tour's sunk ground behind its days, in its own column. */
    tray: { start: boolean; end: boolean } | null;
    /** By person, «Quién falta» on: their absence down their own line. */
    away: RouteAwayVM | null;
    tramo: RouteTramoVM | null;
  }

  /** A line's head (ADR-336): a person's face and name, a show's mark, «sin reparto»; a group's number (ADR-338). */
  export interface RouteHeadVM {
    key: string;
    kind: 'show' | 'guest' | 'person' | 'nocast' | 'group';
    /** The whole name: heard, and the title. */
    name: string;
    /** What is written under the face («Pau»). */
    word: string;
    accent?: string | null;
    initials?: string | null;
    /** A group's people (ADR-338), drawn by `groupHead`. */
    members?: readonly { id: string; name: string }[];
    /** With two groups or more, a group's shows' marks («VR FP»). */
    marks?: string;
  }

  export interface RouteRowVM extends RouteFrameRow {
    seg: RouteSegVM | null;
    /** The Board's lines on this row, in the heads' order (none on the Ruta). */
    lanes?: RouteLaneVM[];
    tramo: RouteTramoVM | null;
    tray: { start: boolean; end: boolean } | null;
    closed: { start: boolean; end: boolean } | null;
    aways: (RouteAwayVM | null)[];
    /** A trip lands that day on the stop drawn: the arrow before the words, as the Month says it. */
    arrive: boolean;
    /** Where it starts: «València · Teatre El Musical», «→ Barcelona? · tren», «Cerrado hasta el 29». */
    say: { text: string; lean: boolean; quiet: boolean } | null;
    /** «falta Pau Serra». */
    clash: string | null;
    /** The screen's one amber, when it is this row's («vence»). */
    hot: { text: string; urgent: boolean } | null;
    /** The absences that start here: «Pau Serra no puede» / «Júlia Mas?» (no face: rule 7, a face never under 20 px). */
    awayNames: { name: string; text: string; tentative: boolean }[];
    hh: { text: string; lean: boolean } | null;
    /** What else the day holds, faint by the hour: «+1». */
    more: string | null;
    /** A piece opens in place after this row. */
    piece: boolean;
  }
</script>

<script lang="ts">
  /**
   * LA RUTA (ADR-332 § 5): the Agenda folded. A vertical line, a day per
   * row, every row the same height (the time is distance). On each row the
   * day's initial and number (weekend one step of weight), the line with its
   * tramo (a bar in the show's tone; dashed if an option; the arrow on a trip
   * day; the hatch of the company closed), where each stop starts and the
   * hour of each day. The tour is the sunk ground behind its days; today's row
   * the one full piece; a thin rule every Monday; the past dimmed piece by
   * piece. One CSS grid: a tramo spans its rows from its head and is the door
   * of all of them (line, words and hour), and it opens in place (ADR-249);
   * today's row, whole, is the door to its day.
   *
   * The geometry is `$lib/route-line`; the words the Agenda's (`AgendaList`).
   */
  import type { Snippet } from 'svelte';
  import Avatar from '$lib/components/Avatar.svelte';
  import IdentityMark from '$lib/components/IdentityMark.svelte';

  interface Props {
    rows: RouteRowVM[];
    /** How many rules the absences take beside the line (0 with «Quién falta» off). */
    awayLanes: number;
    /** The weekday's initial and the day's number. */
    initial: (iso: string) => string;
    /** The month named on its 1st («Enero 2027»). */
    monthWord: (iso: string) => string;
    /** Today's row: the phrase and hour of Hoy's card. */
    today: Snippet;
    /** Hoy has a card today: the piece is full; with nothing left of the day, hollow (rule 4). */
    todayFull: boolean;
    todayOpen?: boolean;
    /** «Hoy · jue 3»: the door's name, before the words it shows. */
    todayLabel: string;
    onToday: () => void;
    /** What opens in place after a row. */
    piece: Snippet<[string]>;
    onTramo: (key: string, from: Element, door: string) => void;
    /** THE BOARD (ADR-336): several lines on the same rows, a head each. Absent, the Ruta's one line. */
    heads?: RouteHeadVM[];
    /** What closes the heads' row (the Board's «+N»). */
    headsAside?: Snippet;
    /** The heads' row, as a whole, for a screen reader («Por persona»). */
    headsLabel?: string;
    /** A group's head (ADR-338): its number, its word and its menu, drawn by whoever keeps the view's state. */
    groupHead?: Snippet<[RouteHeadVM]>;
    /** A line under the heads: «Todo el reparto hace lo mismo», who was taken out, and the way back (ADR-338 § 4 and 6). */
    headsNote?: Snippet;
    /** The note holds the way back: it stays in view under the stuck heads. */
    noteStuck?: boolean;
    /** THE BOARD: how many lines fit with the phrase at its minimum (revisión 228, H2). */
    onFit?: (n: number) => void;
  }

  let { rows, awayLanes, initial, monthWord, today, todayFull, todayOpen, todayLabel, onToday, piece, onTramo, heads, headsAside, headsLabel, groupHead, headsNote, noteStuck = false, onFit }: Props = $props();
  let board = $derived(heads !== undefined);
  const uid = $props.id();

  /* HOW MANY LINES FIT (revisión 228, H2): the phrase never goes under
     `--route-board-say-min`. Read off the drawn grid, so it holds for any
     width: what the lines and the phrase share, less the phrase's minimum, in
     steps of a line and its gap. The same whatever is drawn now. */
  let list = $state<HTMLOListElement>();
  let headsEl = $state<HTMLLIElement>();
  let noteEl = $state<HTMLLIElement>();
  /** The heads' height (and the stuck note's): a piece brought into view stops under them. */
  let headsTall = $state(0);
  let noteTall = $state(0);
  $effect(() => {
    const el = list;
    if (!el || !board || typeof ResizeObserver === 'undefined') return;
    const lanes = heads!.length;
    const measure = () => {
      headsTall = headsEl?.offsetHeight ?? 0;
      noteTall = noteEl?.offsetHeight ?? 0;
      if (!onFit) return;
      const cs = getComputedStyle(el);
      const tracks = cs.gridTemplateColumns.replace(/\[[^\]]*\]/g, ' ').trim().split(/\s+/).map(parseFloat);
      const gap = parseFloat(cs.columnGap) || 0;
      const lane = tracks[2] ?? 0;
      const min = parseFloat(cs.getPropertyValue('--route-board-say-min')) * (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16);
      if (!lane || !min || tracks.length < lanes + 4) return;
      const other = tracks.reduce((a, b) => a + b, 0) - lanes * lane - tracks[2 + lanes + awayLanes]!;
      const share = el.clientWidth - other - (tracks.length - 1 - lanes) * gap;
      onFit(Math.max(1, Math.floor((share - min) / (lane + gap))));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    if (headsEl) ro.observe(headsEl);
    if (noteEl) ro.observe(noteEl);
    return () => ro.disconnect();
  });

  /* A rule per absence lane between the line and what is said (a `repeat()`
     cannot count from a custom property). */
  let columns = $derived(
    `[wd] auto [n] auto ${board ? '[line] var(--route-board-lane) '.repeat(Math.max(1, heads!.length)) : '[line] var(--route-lane) '}${'[away] var(--route-away-lane) '.repeat(awayLanes)}[say] var(--rt-say, minmax(0, 1fr)) [hh] auto`,
  );

  /* GRID ROWS: a day each, a month's name before its 1st, a piece after the
     row it opens from. Counted once so a tramo can span its rows. */
  let placed = $derived.by(() => {
    // The Board's heads take the first row; its note, the next.
    let r = board ? (headsNote ? 3 : 2) : 1;
    return rows.map((row) => {
      const month = row.monthTurn ? r++ : 0;
      const at = r++;
      const after = row.piece ? r++ : 0;
      return { row, month, at, after };
    });
  });
</script>

{#snippet seg(s: RouteSegVM)}
  <i
    class="rt__seg rt__seg--{s.kind}"
    class:rt__seg--s={s.start}
    class:rt__seg--e={s.end}
    class:rt__seg--held={s.held}
    class:rt__seg--clash={s.clash}
    style:--rt-tone={s.tone}
    data-testid="route-seg"
  ></i>
{/snippet}

<ol class="rt" class:rt--board={board} style:grid-template-columns={columns} style:--rt-heads={board ? `${headsTall + (noteStuck ? noteTall : 0)}px` : undefined}
  style:--rt-heads-only={board ? `${headsTall}px` : undefined} bind:this={list} data-testid="agenda-route">
  {#if heads}
    <!-- THE HEADS (ADR-336): a face and a first name, a show's mark; the face only here, never in a 19 px row (rule 7). -->
    <li class="rt__heads" aria-label={headsLabel} data-testid="board-heads" data-board-band bind:this={headsEl}>
      {#each heads as h, k (h.key)}
        <!-- A person's head takes the focus when the group they left is gone (ADR-338): somewhere that says who. -->
        <span
          class="rt__head rt__head--{h.kind}"
          style:grid-column={`line ${k + 1}`}
          title={h.name}
          data-testid="board-head"
          data-board-line={h.key}
          tabindex="-1"
        >
          {#if h.kind === 'group' && groupHead}
            <!-- A GROUP IS NOT A PERSON (ADR-338 § 3): its number where a face would be, its word where a name would be. -->
            {@render groupHead(h)}
          {:else if h.kind === 'person'}
            <!-- No house ring: every line here is of the house, and the ring would push the faces into each other at 390. -->
            <Avatar size="2xs" name={h.name} decorative />
          {:else if h.kind === 'show' && h.initials}
            <IdentityMark mini accent={h.accent ?? undefined} name={h.name} initials={h.initials} />
          {:else if h.kind === 'nocast'}
            <!-- A face's room, empty: «sin reparto» is said at the names' height (revisión 228, H11). -->
            <span class="rt__head-blank avatar--2xs" aria-hidden="true"></span>
          {/if}
          {#if h.kind !== 'group' && (h.kind !== 'show' || !h.initials)}<span class="rt__head-word fade-end" aria-hidden={h.kind === 'person' ? undefined : 'true'}>{h.word}</span>{/if}
          {#if h.kind !== 'group'}<span class="visually-hidden">{h.name}</span>{/if}
        </span>
      {/each}
      {#if headsAside}<span class="rt__heads-aside">{@render headsAside()}</span>{/if}
    </li>
    {#if headsNote}<li class="rt__note" class:rt__note--stuck={noteStuck} data-testid="board-note" bind:this={noteEl}><span class="rt__note-in">{@render headsNote()}</span></li>{/if}
  {/if}
  {#each placed as { row, month, at, after } (row.day)}
    {#if month}
      <li class="rt__month" style:grid-row={month} data-month={row.day.slice(0, 7)}>{monthWord(row.day)}</li>
    {/if}
    <li
      class="rt__row"
      class:rt__row--mon={row.monday}
      class:rt__row--we={row.weekend}
      class:rt__row--past={row.past}
      class:rt__row--today={row.today}
      class:rt__row--full={row.today && todayFull}
      class:rt__row--clash={Boolean(row.clash)}
      style:--r={at}
      data-row={row.day}
      data-testid="route-row"
    >
      <!-- The row's box (the `li` draws none): the day the page reads to know where the reader is. -->
      <span
        data-day={row.day}
        class="rt__bg"
        class:rt__bg--tray={Boolean(row.tray)}
        class:rt__bg--tray-s={row.tray?.start}
        class:rt__bg--tray-e={row.tray?.end}
        class:rt__bg--closed={board && Boolean(row.closed)}
        aria-hidden="true"
      ></span>
      <span class="rt__wd" aria-hidden="true">{initial(row.day)}</span>
      <span class="rt__n">{Number(row.day.slice(8, 10))}</span>
      {#if row.lanes}
        {#each row.lanes as lane, k (k)}
          <span
            class="rt__rail"
            class:rt__rail--tray={Boolean(lane.tray)}
            class:rt__rail--ts={lane.tray?.start}
            class:rt__rail--te={lane.tray?.end}
            style:grid-column={`line ${k + 1}`}
            data-testid="board-cell"
            aria-hidden="true"
          >
            {#if lane.away}
              <i
                class="rt__lane-away"
                class:rt__away--s={lane.away.start}
                class:rt__away--e={lane.away.end}
                class:rt__away--tent={lane.away.tentative}
                class:rt__away--hit={lane.away.hit}
                class:rt__away--many={lane.away.many}
                data-testid="route-away"
              ></i>
            {/if}
            {#if lane.seg && lane.also}<span class="rt__pair">{@render seg(lane.seg)}{@render seg(lane.also)}</span>
            {:else if lane.seg}{@render seg(lane.seg)}{/if}
          </span>
        {/each}
      {:else}
        <span class="rt__rail" class:rt__rail--closed={Boolean(row.closed)} class:rt__rail--cs={row.closed?.start} class:rt__rail--ce={row.closed?.end} aria-hidden="true">
          {#if row.seg}{@render seg(row.seg)}{/if}
        </span>
      {/if}
      {#each row.aways as a, k (k)}
        {#if a}
          <span
            class="rt__away"
            class:rt__away--s={a.start}
            class:rt__away--e={a.end}
            class:rt__away--tent={a.tentative}
            class:rt__away--hit={a.hit}
            style:grid-column={`away ${k + 1}`}
            data-testid="route-away"
            aria-hidden="true"
          ></span>
        {/if}
      {/each}
      <span class="rt__say" id={row.today ? `${uid}-today` : undefined}>
        {#if row.today}
          {@render today()}
        {:else}
          {#if row.arrive}<span class="rt__arrow" data-testid="route-arrive" aria-hidden="true">→</span>{/if}
          {#if row.say}<span class="rt__where fade-end" class:rt__where--quiet={row.say.quiet} class:guess={row.say.lean}>{row.say.text}</span>{/if}
          {#if row.hot}<span class="rt__due" class:rt__due--urgent={row.hot.urgent} data-testid="route-due"
              ><i class="missing-dot missing-dot--s" class:missing-dot--urgent={row.hot.urgent} aria-hidden="true"></i>{row.hot.text}</span
            >{/if}
        {/if}
        {#if row.clash}<span class="rt__clash fade-end" data-testid="route-clash">{row.clash}</span>{/if}
        {#each row.awayNames as n (n.name)}
          <span class="rt__who fade-end" class:guess={n.tentative} data-testid="route-away-name">{n.text}</span>
        {/each}
      </span>
      {#if !row.today}
        <span class="rt__hh"
          >{#if row.more}<span class="rt__more" data-testid="route-more">{row.more}</span>{/if}<span class:guess={row.hh?.lean}>{row.hh?.text ?? ''}</span></span
        >
      {/if}
      {#if row.today}
        <button
          type="button"
          class="rt__door rt__door--today"
          aria-label={todayLabel}
          aria-describedby={`${uid}-today`}
          aria-expanded={todayOpen}
          data-testid="route-today"
          onclick={onToday}
        ></button>
      {:else if row.tramo}
        {@const tr = row.tramo}
        <button
          type="button"
          class="rt__door rt__tramo"
          class:rt__door--on={tr.on}
          style:--rows={tr.rows}
          aria-label={tr.label}
          aria-expanded={tr.open}
          data-testid="route-tramo"
          onclick={(e) => onTramo(tr.key, e.currentTarget, tr.door)}
        ></button>
      {/if}
      {#if row.lanes && !row.today}
        {#each row.lanes as lane, k (k)}
          {#if lane.tramo}
            {@const tr = lane.tramo}
            <button
              type="button"
              class="rt__door rt__lane-door"
              class:rt__door--on={tr.on}
              style:--rows={tr.rows}
              style:grid-column={`line ${k + 1}`}
              aria-label={tr.label}
              aria-expanded={tr.open}
              data-testid="board-tramo"
              onclick={(e) => onTramo(tr.key, e.currentTarget, tr.door)}
            ></button>
          {/if}
        {/each}
      {/if}
    </li>
    {#if after}
      <li class="rt__piece" style:grid-row={after} data-day={row.day}>{@render piece(row.day)}</li>
    {/if}
  {/each}
</ol>

<style>
  @layer components {
    /* One grid: the day's initial, its number, the line, a rule per absence,
       what is said, the hour. Every row `--route-row` tall; today's piece
       may grow a little, and the tramos that cross it grow with it. */
    .rt {
      display: grid;
      grid-auto-rows: minmax(var(--route-row), auto);
      column-gap: var(--space-xs);
      /* The Agenda's reading column, on a desk too (ADR-332 § 4 and 5). */
      max-inline-size: var(--agenda-measure);
      margin: 0;
      padding: 0;
      list-style: none;
      font-size: var(--text-s);
      line-height: 1.2;
    }
    .rt__row {
      display: contents;
    }
    .rt__row > * {
      grid-row: var(--r);
    }
    .rt__bg {
      grid-column: 1 / -1;
      /* A landing (`Now`) goes under the stuck title row, as the open Agenda's. */
      scroll-margin-block-start: var(--month-axis-top, calc(var(--header-height) + 3rem));
      margin-inline: calc(-1 * var(--space-xs));
      pointer-events: none;
    }
    .rt__row--mon:not(:first-child) .rt__bg {
      border-block-start: var(--line-hairline) solid var(--border-color-light);
    }
    /* THE TOUR IS THE SUNK GROUND behind its days (ADR-332 § 1). */
    .rt__bg--tray {
      background: var(--tour-tray);
    }
    .rt__bg--tray-s {
      border-start-start-radius: var(--radius-s);
      border-start-end-radius: var(--radius-s);
    }
    .rt__bg--tray-e {
      border-end-start-radius: var(--radius-s);
      border-end-end-radius: var(--radius-s);
    }
    /* TODAY IS THE ONE FULL PIECE (rule 4); with nothing left of it, the
       same piece hollow, its edge and no fill (the open Agenda's). */
    .rt__row--today .rt__bg {
      border: var(--line-hairline) solid var(--surface-hollow-edge);
      border-radius: var(--radius-s);
    }
    .rt__row--full .rt__bg {
      border-color: transparent;
      background: var(--surface-focus);
    }
    .rt__row--full > :not(.rt__bg, .rt__door) {
      color: var(--surface-focus-ink);
    }
    .rt__row--full .rt__rail {
      --rt-paper: var(--surface-focus);
    }
    .rt__row--full .rt__seg:not(.rt__seg--held, .rt__seg--leg) {
      background: var(--surface-focus-ink);
    }
    .rt__wd,
    .rt__n,
    .rt__hh {
      align-self: center;
      font-family: var(--font-mono);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .rt__wd {
      grid-column: wd;
      font-size: var(--text-2xs);
      color: var(--text-faint);
    }
    .rt__n {
      grid-column: n;
      min-inline-size: 2ch;
      text-align: end;
      font-size: var(--text-xs);
      color: var(--text-muted);
    }
    .rt__row--we .rt__n {
      font-weight: var(--today-weight);
      color: var(--text-color);
    }
    .rt__row.rt__row--today > :is(.rt__wd, .rt__n) {
      font-weight: var(--today-weight);
    }
    .rt__row.rt__row--full > :is(.rt__wd, .rt__n) {
      color: var(--surface-focus-ink);
    }
    .rt__hh {
      grid-column: hh;
      justify-self: end;
      display: flex;
      gap: var(--space-xs);
      font-size: var(--text-2xs);
      color: var(--text-muted);
    }

    /* THE LINE: a hairline down the middle of its column; the tramo over it. */
    .rt__rail {
      /* The paper a hollow mark is cut from, so the hairline does not run through it. */
      --rt-paper: var(--body-bg-color);
      grid-column: line;
      position: relative;
      display: grid;
      justify-items: center;
      background: linear-gradient(var(--border-color), var(--border-color)) center / var(--line-hairline) 100% no-repeat;
    }
    /* The company closed: the hatch on the line, its days (`--closed-hatch`). */
    .rt__rail--closed {
      background: var(--closed-hatch);
    }
    .rt__rail > * {
      grid-area: 1 / 1;
    }
    /* THE BOARD (ADR-336): each line's tour is its own sunk ground, in its
       own column, so who is on tour reads down the line; the company closed
       is the row's hatch, across every line. */
    .rt__rail--tray {
      --rt-paper: var(--tour-tray);
      background-color: var(--tour-tray);
    }
    .rt__rail--ts {
      border-start-start-radius: var(--radius-s);
      border-start-end-radius: var(--radius-s);
    }
    .rt__rail--te {
      border-end-start-radius: var(--radius-s);
      border-end-end-radius: var(--radius-s);
    }
    .rt__row--full .rt__rail--tray {
      --rt-paper: var(--surface-focus);
      background-color: transparent;
    }
    .rt__bg--closed {
      background: var(--closed-hatch);
    }
    /* By person, «Quién falta» on: the absence down that person's own line,
       beside its bar, never under it (revisión 228, H5): a show it cuts is
       seen with the absence that cuts it. */
    .rt__lane-away {
      justify-self: center;
      inline-size: 0;
      /* Past the clash's ring, whatever its rule (double in monochrome). */
      translate: calc(var(--route-bar) / 2 + var(--line-hairline) + var(--signal-clash-rule) + var(--space-2xs)) 0;
      border-inline-start: var(--line-thick) solid var(--text-muted);
    }
    /* A DOUBLE (revisión 228, H3): the day's bar in two, side by side, each in its show's tone. */
    .rt__pair {
      display: flex;
      gap: var(--line-hairline);
    }
    .rt__pair > .rt__seg {
      flex: none;
    }
    .rt__seg {
      display: block;
      inline-size: var(--route-bar);
      block-size: 100%;
      background: var(--rt-tone, var(--text-color));
    }
    .rt__seg--stop.rt__seg--s {
      margin-block-start: var(--space-2xs);
      block-size: calc(100% - var(--space-2xs));
      border-start-start-radius: var(--radius-circle);
      border-start-end-radius: var(--radius-circle);
    }
    .rt__seg--stop.rt__seg--e {
      block-size: calc(100% - var(--space-2xs));
      border-end-start-radius: var(--radius-circle);
      border-end-end-radius: var(--radius-circle);
    }
    .rt__seg--stop.rt__seg--s.rt__seg--e {
      block-size: calc(100% - 2 * var(--space-2xs));
    }
    .rt__bg--tray ~ .rt__rail {
      --rt-paper: var(--tour-tray);
    }
    /* An option: the bar goes dashed (the certainty's material, rule 18). */
    .rt__seg--held {
      background: var(--rt-paper);
      border: var(--line-hairline) dashed var(--rt-tone, var(--text-color));
    }
    /* A trip: the arrow down the line, no bar. */
    .rt__seg--leg {
      inline-size: auto;
      block-size: auto;
      align-self: center;
      background: var(--rt-paper);
      line-height: 1;
      color: var(--text-muted);
    }
    .rt__seg--leg::before {
      content: '↓';
      font-size: var(--text-2xs);
      line-height: var(--route-row);
    }
    .rt__seg--leg.rt__seg--held {
      border: 0;
      font-style: italic;
    }
    /* THE CLASH IS SEEN ALWAYS (ADR-332 § 6): its ring, in its colour and its
       rule's style (double in monochrome: never colour alone, rule 23). */
    .rt__seg--clash {
      outline: var(--signal-clash-rule) var(--signal-clash-style) var(--signal-clash);
      outline-offset: var(--line-hairline);
    }
    /* On the Board the next row's line is its own column of paper (a tour's
       tray): the ring is drawn inside its own row, whole on its four sides
       (revisión 228, H7). */
    .rt--board .rt__seg.rt__seg--clash {
      --rt-ring: calc(var(--signal-clash-rule) + var(--line-hairline));
      align-self: center;
      margin-block: 0;
      block-size: calc(100% - 2 * var(--rt-ring));
    }

    /* «QUIÉN FALTA»: a second rule beside the line, the days of each absence. */
    .rt__away {
      justify-self: center;
      inline-size: 0;
      border-inline-start: var(--line-thick) solid var(--text-muted);
    }
    .rt__away--s {
      margin-block-start: var(--space-2xs);
    }
    .rt__away--e {
      margin-block-end: var(--space-2xs);
    }
    .rt__away--tent {
      border-inline-start-style: dashed;
    }
    .rt__away--hit {
      border-inline-start-color: var(--signal-clash);
      border-inline-start-style: var(--signal-clash-style);
    }
    /* Two of a group out the same day: a second rule beside the first, in the same state. */
    .rt__away--many {
      box-sizing: border-box;
      inline-size: calc(2 * var(--line-thick) + 2 * var(--line-hairline));
      border-inline-end: var(--line-thick) solid var(--text-muted);
    }
    .rt__away--many.rt__away--tent {
      border-inline-end-style: dashed;
    }
    .rt__away--many.rt__away--hit {
      border-inline-end-color: var(--signal-clash);
      border-inline-end-style: var(--signal-clash-style);
    }

    .rt__say {
      grid-column: say;
      display: flex;
      align-items: center;
      gap: var(--space-xs);
      min-inline-size: 0;
      white-space: nowrap;
      overflow: hidden;
    }
    .rt__where {
      color: var(--text-color);
    }
    .rt__arrow {
      flex: none;
      color: var(--text-muted);
    }
    .rt__where--quiet {
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      letter-spacing: var(--tracking-m);
      color: var(--text-muted);
    }
    /* THE SCREEN'S ONE AMBER (S1): the ring and «vence», as the Month says it,
       a step apart from the name it follows. */
    .rt__due {
      flex: none;
      display: inline-flex;
      align-items: center;
      margin-inline-start: var(--space-xs);
      font-size: var(--text-xs);
      color: var(--text-muted);
    }
    .rt__due--urgent {
      font-weight: var(--signal-urgent-weight);
      color: var(--missing-ink);
    }
    .rt__clash {
      min-inline-size: 0;
      color: var(--signal-clash);
      font-weight: var(--today-weight);
    }
    .rt__who {
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      letter-spacing: var(--tracking-m);
      color: var(--text-muted);
    }
    .rt__row--clash .rt__where {
      flex: none;
    }

    /* «+1»: what else the day holds, faint, by its hour (Hoy's day card). */
    .rt__more {
      color: var(--text-faint);
    }

    /* THE PAST DIMS PIECE BY PIECE: never a block over a clash. */
    .rt__row--past :is(.rt__wd, .rt__n, .rt__where, .rt__hh, .rt__who) {
      color: var(--text-faint);
      font-weight: inherit;
    }
    .rt__row--past .rt__seg:not(.rt__seg--clash) {
      opacity: var(--season-past-opacity);
    }

    /* THE DOOR: transparent over its rows, the line, the words and the hour
       (revisión 220, A2); today's, the whole row.
       EXCEPTION TO RULE 21, WRITTEN: its reach is the height of its rows and
       nothing more. A row is 19 px so a month fits a phone (the purpose of
       this view), and a 44 px reach would cover the tramo next to it: a
       one-day tramo is a 19 px target on a phone, accepted here (the
       coordinator, 03-12), as wide as the row. */
    .rt__door {
      grid-row: var(--r) / span var(--rows, 1);
      position: relative;
      z-index: 1;
      margin: 0;
      padding: 0;
      border: 0;
      border-radius: var(--radius-s);
      background: none;
      cursor: pointer;
    }
    .rt__tramo {
      grid-column: line / -1;
    }
    /* On the Board each line's tramo is its own door; the row's, its words and hour. */
    .rt--board .rt__tramo {
      grid-column: say / -1;
    }
    .rt__door--today {
      grid-column: 1 / -1;
      margin-inline: calc(-1 * var(--space-xs));
    }
    /* A line's tramo: its whole column, the gaps beside it too, by the height
       of its rows (the same written exception to rule 21; revisión 228, H8). */
    .rt__lane-door {
      margin-inline: calc(-1 * var(--space-xs) / 2);
    }
    .rt__door:hover {
      background: color-mix(in oklch, var(--text-color) 8%, transparent);
    }
    /* What is open is marked once: the door touched (revisión 228, H4). */
    .rt__door--on,
    .rt__door--today[aria-expanded='true'] {
      box-shadow: 0 0 0 var(--line-hairline) var(--border-color-dark);
    }

    .rt__row--today .rt__say {
      grid-column: say / -1;
      padding-block: var(--space-2xs);
    }

    @media (min-width: 48rem) {
      /* ON A DESK THE BOARD TAKES THE WIDTH (revisión 228, H6): the phrase
         grows as far as it needs, up to a reading measure, instead of the
         Agenda's column with half the screen empty. */
      .rt--board {
        --route-board-lane: var(--route-board-lane-wide);
        --rt-say: fit-content(var(--route-board-say-max));
        max-inline-size: none;
        justify-content: start;
      }
    }
    /* A trip's arrow on the Board cuts its line, never the Monday's rule (revisión 228, H12). */
    .rt--board .rt__seg--leg::before {
      line-height: 1;
    }
    /* THE HEADS (ADR-336): stuck under the title row, as the Month's weekday
       axis, so a line keeps its name down the month. */
    .rt__heads {
      grid-row: 1;
      grid-column: 1 / -1;
      display: grid;
      grid-template-columns: subgrid;
      align-items: start;
      position: sticky;
      inset-block-start: var(--month-axis-top, calc(var(--header-height) + 3rem));
      z-index: 2;
      /* As wide as the rows' boxes, so none shows past it while they pass under (revisión 228, H11). */
      margin-inline: calc(-1 * var(--space-xs));
      padding: var(--space-xs);
      border-block-end: var(--line-hairline) solid var(--border-color-light);
      background: var(--body-bg-color);
    }
    .rt__head {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: var(--space-2xs);
      justify-self: center;
      min-inline-size: 0;
    }
    .rt__head-word {
      max-inline-size: calc(var(--route-board-lane) + var(--space-xs));
      font-size: var(--text-2xs);
      line-height: 1.2;
      white-space: nowrap;
      color: var(--text-muted);
    }
    /* On a phone a line is narrower than a first name: the names take two
       heights, one line in two, so each reads whole over its own line and
       its neighbours' (never cut short, never an initial). */
    @media (max-width: 47.999rem) {
      .rt__head-word {
        max-inline-size: calc(2 * (var(--route-board-lane) + var(--space-xs)));
      }
      .rt__head:nth-child(even) .rt__head-word {
        margin-block-start: 1.2em;
      }
    }
    /* «sin reparto» is said whole (Zerø Tour does not abbreviate): it is the last
       line, and its word reads on into the words' column, at the names'
       height (its own of the two on a phone, so it never runs into the name
       before it), a step in from its line (revisión 228, H11). */
    .rt__head--nocast,
    .rt__head--guest {
      justify-self: start;
      align-items: start;
    }
    .rt__head--guest {
      align-self: end;
    }
    /* The face's size step sets its measure (`--avatar-size`). */
    .rt__head-blank {
      block-size: var(--avatar-size);
    }
    .rt__head--nocast .rt__head-word,
    .rt__head--guest .rt__head-word {
      max-inline-size: none;
      margin-inline-start: var(--space-2xs);
      font-style: italic;
    }
    /* A GROUP'S HEAD (ADR-338): the pill a face's size, so two never touch;
       its word the room a name has (one line's step on a desk, two on a phone,
       where it reads at its own height of the two). The first one's word
       reads on from its line, never back over the days' numbers. */
    .rt__head--group {
      --bgm-room: calc(var(--route-board-lane) + var(--space-xs));
    }
    .rt__head--group:first-child {
      --bgm-lead: 0;
      --bgm-label-shrink: 0;
    }
    /* Two groups side by side: each one's touch as wide as its line, so neither takes the other's. */
    .rt__head--group:has(+ .rt__head--group),
    .rt__head--group + .rt__head--group {
      --bgm-reach: calc(var(--route-board-lane) + var(--space-xs));
    }
    @media (max-width: 47.999rem) {
      .rt__head--group {
        --bgm-room: calc(2 * (var(--route-board-lane) + var(--space-xs)));
      }
      .rt__head:nth-child(even) :global(.bgm__word) {
        margin-block-start: 1.2em;
      }
    }
    .rt__head:focus-visible {
      outline: var(--focus-width) solid var(--focus-color);
      outline-offset: var(--focus-offset);
      border-radius: var(--radius-s);
    }
    /* UNDER THE HEADS, A QUIET LINE (ADR-338 § 4 and 6): what the grouping
       says when it says something (all alike, someone taken out) and the
       way out or back. Holding the way back, it stays under the stuck heads,
       where the reader is. */
    .rt__note {
      grid-row: 2;
      grid-column: 1 / -1;
      margin-inline: calc(-1 * var(--space-xs));
      padding-block: var(--space-xs);
      background: var(--body-bg-color);
    }
    .rt__note--stuck {
      position: sticky;
      inset-block-start: calc(var(--month-axis-top, calc(var(--header-height) + 3rem)) + var(--rt-heads-only, 0px));
      z-index: 2;
    }
    .rt__note-in {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-xs) var(--space-s);
      padding: var(--space-2xs) var(--space-2xs) var(--space-2xs) var(--space-s);
      border-radius: var(--radius-s);
      background: var(--bg-light);
      color: var(--text-muted);
      font-size: var(--text-xs);
    }
    .rt__heads-aside {
      grid-column: say / -1;
      justify-self: end;
      align-self: center;
    }
    .rt__month {
      grid-column: 1 / -1;
      align-self: end;
      padding-block: var(--space-s) var(--space-2xs);
      font-family: var(--font-display);
      font-style: italic;
      font-size: var(--text-m);
      color: var(--text-muted);
    }
    .rt__piece {
      grid-column: 1 / -1;
      min-inline-size: 0;
      padding-block: var(--space-xs);
      /* Brought into view, it stops under the stuck title and the Board's heads (revisión 228, H4). */
      scroll-margin-block-start: calc(var(--month-axis-top, calc(var(--header-height) + 3rem)) + var(--rt-heads, 0px));
    }
  }
</style>
