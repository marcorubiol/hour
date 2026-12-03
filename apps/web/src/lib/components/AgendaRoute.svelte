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
    rows: number;
    label: string;
    open: boolean;
  }

  /** A person's absence on its rule beside the line («Quién falta» on). */
  export interface RouteAwayVM {
    start: boolean;
    end: boolean;
    tentative: boolean;
    /** Out over a firm show they were booked on: in the clash's colour. */
    hit: boolean;
  }

  export interface RouteRowVM extends RouteFrameRow {
    seg: RouteSegVM | null;
    tramo: RouteTramoVM | null;
    tray: { start: boolean; end: boolean } | null;
    closed: { start: boolean; end: boolean } | null;
    aways: (RouteAwayVM | null)[];
    /** Where it starts: «València · Teatre El Musical», «→ Barcelona? · tren», «Cerrado hasta el 29». */
    say: { text: string; lean: boolean; quiet: boolean } | null;
    /** «falta Pau Serra». */
    clash: string | null;
    /** The screen's one amber, when it is this row's («vence»). */
    hot: { text: string; urgent: boolean } | null;
    /** The absences that start here: the face, and «Pau Serra no puede» / «Júlia Mas?». */
    awayNames: { name: string; text: string; tentative: boolean }[];
    hh: { text: string; lean: boolean } | null;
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
   * piece. One CSS grid: a tramo spans its rows from its head, so a finger
   * touches the tramo, not the row, and it opens in place (ADR-249).
   *
   * The geometry is `$lib/route-line`; the words the Agenda's (`AgendaList`).
   */
  import type { Snippet } from 'svelte';
  import Avatar from '$lib/components/Avatar.svelte';

  interface Props {
    rows: RouteRowVM[];
    /** How many rules the absences take beside the line (0 with «Quién falta» off). */
    awayLanes: number;
    /** The weekday's initial and the day's number. */
    initial: (iso: string) => string;
    /** The month named on its 1st («Enero 2027»). */
    monthWord: (iso: string) => string;
    /** Today's row: the phrase and hour of Hoy's card. */
    today: Snippet<[string]>;
    /** What opens in place after a row. */
    piece: Snippet<[string]>;
    onTramo: (key: string, from: Element) => void;
  }

  let { rows, awayLanes, initial, monthWord, today, piece, onTramo }: Props = $props();

  /* A rule per absence lane between the line and what is said (a `repeat()`
     cannot count from a custom property). */
  let columns = $derived(
    `[wd] auto [n] auto [line] var(--route-lane) ${'[away] var(--route-away-lane) '.repeat(awayLanes)}[say] minmax(0, 1fr) [hh] auto`,
  );

  /* GRID ROWS: a day each, a month's name before its 1st, a piece after the
     row it opens from. Counted once so a tramo can span its rows. */
  let placed = $derived.by(() => {
    let r = 1;
    return rows.map((row) => {
      const month = row.monthTurn ? r++ : 0;
      const at = r++;
      const after = row.piece ? r++ : 0;
      return { row, month, at, after };
    });
  });
</script>

<ol class="rt" style:grid-template-columns={columns} data-testid="agenda-route">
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
        aria-hidden="true"
      ></span>
      <span class="rt__wd" aria-hidden="true">{initial(row.day)}</span>
      <span class="rt__n">{Number(row.day.slice(8, 10))}</span>
      <span class="rt__rail" class:rt__rail--closed={Boolean(row.closed)} class:rt__rail--cs={row.closed?.start} class:rt__rail--ce={row.closed?.end} aria-hidden="true">
        {#if row.seg}
          {@const s = row.seg}
          <i
            class="rt__seg rt__seg--{s.kind}"
            class:rt__seg--s={s.start}
            class:rt__seg--e={s.end}
            class:rt__seg--held={s.held}
            class:rt__seg--clash={s.clash}
            style:--rt-tone={s.tone}
            data-testid="route-seg"
          ></i>
        {/if}
      </span>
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
      <span class="rt__say">
        {#if row.today}
          {@render today(row.day)}
        {:else}
          {#if row.say}<span class="rt__where" class:rt__where--quiet={row.say.quiet} class:guess={row.say.lean}>{row.say.text}</span>{/if}
          {#if row.hot}<span class="missing-word rt__hot" class:missing-word--urgent={row.hot.urgent} data-testid="route-due"
              ><i class="missing-dot missing-dot--s" class:missing-dot--urgent={row.hot.urgent} aria-hidden="true"></i>{row.hot.text}</span
            >{/if}
          {#if row.clash}<span class="rt__clash" data-testid="route-clash">{row.clash}</span>{/if}
        {/if}
        {#each row.awayNames as n (n.name)}
          <span class="rt__who" class:guess={n.tentative} data-testid="route-away-name"
            ><Avatar size="2xs" name={n.name} home decorative />{n.text}</span
          >
        {/each}
      </span>
      {#if !row.today}
        <span class="rt__hh" class:guess={row.hh?.lean}>{row.hh?.text ?? ''}</span>
      {/if}
      {#if row.tramo}
        {@const tr = row.tramo}
        <button
          type="button"
          class="rt__tramo hit"
          style:--rows={tr.rows}
          aria-label={tr.label}
          aria-expanded={tr.open}
          data-testid="route-tramo"
          onclick={(e) => onTramo(tr.key, e.currentTarget)}
        ></button>
      {/if}
    </li>
    {#if after}
      <li class="rt__piece" style:grid-row={after}>{@render piece(row.day)}</li>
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
    /* TODAY IS THE ONE FULL PIECE (rule 4). */
    .rt__row--today .rt__bg {
      background: var(--surface-focus);
      border-radius: var(--radius-s);
    }
    .rt__row--today > :not(.rt__bg, .rt__tramo) {
      color: var(--surface-focus-ink);
    }
    .rt__row--today .rt__seg:not(.rt__seg--held, .rt__seg--leg) {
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
      color: var(--surface-focus-ink);
    }
    .rt__hh {
      grid-column: hh;
      justify-self: end;
      font-size: var(--text-2xs);
      color: var(--text-muted);
    }

    /* THE LINE: a hairline down the middle of its column; the tramo over it. */
    .rt__rail {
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
    /* An option: the bar goes dashed (the certainty's material, rule 18). */
    .rt__seg--held {
      background: transparent;
      border: var(--line-hairline) dashed var(--rt-tone, var(--text-color));
    }
    /* A trip: the arrow down the line, no bar. */
    .rt__seg--leg {
      inline-size: auto;
      background: none;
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
      min-inline-size: 0;
      overflow: hidden;
      text-overflow: clip;
      color: var(--text-color);
    }
    .rt__where--quiet {
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      letter-spacing: var(--tracking-m);
      color: var(--text-muted);
    }
    .rt__hot {
      flex: none;
    }
    .rt__clash {
      flex: none;
      color: var(--signal-clash);
      font-weight: var(--today-weight);
    }
    .rt__who {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2xs);
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      letter-spacing: var(--tracking-m);
      color: var(--text-muted);
    }
    .rt__row--clash .rt__where {
      flex: 0 1 auto;
    }

    /* THE PAST DIMS PIECE BY PIECE: never a block over a clash. */
    .rt__row--past :is(.rt__wd, .rt__n, .rt__where, .rt__hh, .rt__who) {
      color: var(--text-faint);
      font-weight: inherit;
    }
    .rt__row--past .rt__seg:not(.rt__seg--clash) {
      opacity: var(--season-past-opacity);
    }

    /* THE TRAMO: transparent over its rows; the finger's reach is the `.hit`'s
       (44 px on a coarse pointer), never a fatter drawing (rule 21). */
    .rt__tramo {
      grid-column: line;
      grid-row: var(--r) / span var(--rows);
      position: relative;
      z-index: 1;
      margin: 0;
      padding: 0;
      border: 0;
      border-radius: var(--radius-s);
      background: none;
      cursor: pointer;
    }
    .rt__tramo:hover {
      background: color-mix(in oklch, var(--text-color) 8%, transparent);
    }
    .rt__tramo[aria-expanded='true'] {
      box-shadow: 0 0 0 var(--line-hairline) var(--border-color-dark);
    }

    .rt__row--today .rt__say {
      grid-column: say / -1;
      padding-block: var(--space-2xs);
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
    }
  }
</style>
