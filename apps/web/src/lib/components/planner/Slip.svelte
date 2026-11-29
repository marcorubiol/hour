<script lang="ts">
  /**
   * THE SLIP · one vocabulary, four placings (ADR-095 §0).
   *
   * Everything that happens draws as this: the month cell, the board cell, the
   * flow row and the day card carry the SAME fields in the SAME order — pack
   * (whose · what) · hour · state · name · city · gloss. The only thing that
   * differs between placings is WHERE THE HOUR LIVES, and that is the caller's
   * business, not this component's.
   *
   * It replaces `PerfChip` and `DateChip`, and it is the object the board must
   * render too. Three implementations of one card is how the month came to
   * print a country code the board could not, and how a held gig and a
   * tentative rehearsal ended up with two ways of saying the same doubt.
   *
   * THE HEAD LINE, and this is the law that moved most: the PACK opens it —
   * monogram + the kind word, `flex: none`, never yielding — and the CLOCK
   * follows immediately. Not the right edge, which is what the month did.
   * A right-aligned clock column promises its members are commensurable
   * measurements of one kind, and they are not: `19h–20h30` is a span, `22h`
   * is an instant, and NO HOUR AT ALL is a real, frequent state. It offers a
   * scan it cannot support, for a question nobody asks here — in a month you
   * are reading commitments, and the hour is a detail you check after you have
   * found the date. Beside the pack it is a sentence: `MM SHOW? 18h30`.
   *
   * If something has to go it is the END TIME; the pack never yields, because
   * `SHOW` vs `PRESS` vs `TRAVEL` is not recoverable from anything else and a
   * half-glyph is worse than a second line.
   *
   * Styles live HERE and not in a parent's `:global` block — that is what let
   * the board invent its own grammar in the first place. The host cell owns
   * only `container-type: inline-size`, so the CELL decides what a slip can
   * afford. Width is measured, never declared: «that cell does not give the
   * width» is true at 85px and false at 143px.
   */
  import IdentityMark from '$lib/components/IdentityMark.svelte';
  import { accentVarFor } from '$lib/utils/accent';
  import type { Slip, SlipKind } from '$lib/month-events';
  import type { ProjectLite } from '$lib/month-events';
  import { appLocale, t, tradeFor, type Voice } from '$lib/i18n';
  import { freshMounted, isFresh } from '$lib/fresh.svelte';

  /** `to` / `from`, the margin voice, in the session's language. */
  const L = appLocale();

  interface Props {
    slip: Slip;
    /** The kind word — `show`, `rehearsal`, `travel`… Caller owns the words;
        the slip hands it the trade of its project's space (tarea 142). */
    kindLabel: (kind: SlipKind, voice?: Voice) => string;
    /**
     * The state line. A hold says its rank and its deadline in PLAIN TEXT
     * («1st hold · expires Mon»); released says `let go`. A FIRM SHOW SAYS
     * NOTHING — the clean box, the full ink and the serif already say it three
     * times, so a word there is the fourth (ADR-095 §4).
     */
    stateLabel: (slip: Slip) => string | null;
    /** True while the hold's clock is actually running — the one thing on a
        held card that is not a maybe, so it is the one thing that takes ink. */
    stateUrgent?: boolean;
    /** The month drops the ISO code (the cell gives 57px, city+code needs
        58–70); the board and the day print it. The DRAWING decides. */
    showCountry?: boolean;
    /** Monogram click — opens the identity quick panel (ADR-081, «las siete» §7). */
    onMarkOpen?: (e: MouseEvent, project: ProjectLite | null) => void;
    /** The project's monogram on the slip; false where the place already says whose (S7, a show's lane). */
    mark?: boolean;
    /**
     * Opens the thing. A slip with no page of its own (a `date`) still has to
     * be openable — that is where its edit dialog lives — so it becomes a
     * BUTTON, which is what the prototype draws for every slip anyway
     * (`<button class="ag3me">`). Without this a date drawn on the month is
     * inert, and the only way to change a rehearsal's hour disappears.
     */
    /** With the slip itself: the sheet grows from it (ADR-300). */
    onOpen?: (el: HTMLElement) => void;
    /**
     * THE CLASH, drawn on exactly the two slips it is between.
     *
     * `soft` — two maybes colliding is a collision of maybes: the rule is
     * drawn, but dashed. `hard` — one of the two is inked, so the collision
     * stopped being hypothetical and the rule goes solid and full weight.
     * GRAVITY, NOT CERTAINTY: a running deadline does not promote it — when
     * the clock matters the hold chip says so, in words.
     */
    clash?: 'none' | 'soft' | 'hard';
    /**
     * The collision is about a PERSON — the same human booked twice, or
     * booked across an absence they wrote down. It is the one case where an
     * alarm is honest, so it is the one case that takes red.
     *
     * Two axes, two props, because they are two facts: `clash` is how certain
     * the collision is (the STROKE), this is how bad it is (the COLOUR).
     * Folding them into one value is how a «solid» started meaning «urgent».
     */
    clashPeople?: boolean;
    /**
     * SOMEBODY ON THIS GIG WROTE DOWN THAT THEY ARE OUT (the Month's «Quién
     * falta», tarea 165). The monogram takes a red edge, the same red as the
     * absence bar it answers to. Only drawn while the reader asked who is out.
     */
    absent?: boolean;
    /**
     * WHERE THIS SLIP IS BEING DRAWN — and the ONLY thing that differs
     * between the four placings (ADR-095 §0).
     *
     * `cell` (month, board): the clock sits BESIDE the pack, so the head
     * reads as a sentence — `MM SHOW? 18h30`.
     * `compact` (the season's strip): one line, monogram and place, no
     * clock at all — see THE COMPACT PLACING below.
     * `row` (the diary): the clock sits UNDER the pack in a fixed column, so
     * it aligns down the page and time can be scanned with the eye. That is
     * the one difference the design grants, and it is a difference of
     * PLACING, not of object: same markup, same fields, same order.
     *
     * It is a variant and not a second component because a second component
     * is exactly how the month came to print a country code the board could
     * not — and how the diary grew an `ag__row` that had drifted from this
     * one in five ways by the time anybody compared them.
     */
    placing?: 'cell' | 'row' | 'compact';
    /**
     * WHETHER THERE IS A CARD UNDER IT.
     *
     * A second axis from `placing`, and two props because they are two facts:
     * the placing decides where the clock lives, this decides whether the
     * slip sits on paper. `bare` drops the ground, the edge and the padding
     * and keeps every word exactly as it is — which is what the shell rail
     * needs, where the slip is a sentence in a column of furniture and not an
     * object you can point at.
     *
     * It is a prop and not a copy of the type rules somewhere else, because
     * copying them is precisely how the month came to print a country code
     * the board could not (see the header). The rail asked for «the card's
     * text, without its box»; this is that, and it stays one component.
     */
    ground?: 'card' | 'bare';
    /** Nobody put you on this; it was worked out from the project's cast
        (`certainty.css` § INFERENCE). Only the name leans: the doubt is
        about whose it is, not about the hour or the place. */
    guess?: boolean;
    /**
     * HOW BIG — a third axis, because size is not placing nor ground: the
     * Desk's «lo siguiente» is the rail's slip given room, the same words in
     * the same order at a reading size (diseño M1). `s` is every drawing
     * that existed before it; nobody rescales a slip from outside.
     */
    size?: 's' | 'l';
    /** The verbs — `confirm`, `let go`. Drawn in the row placing's third
        column, which is reserved for them and empty everywhere else. */
    actions?: import('svelte').Snippet;
    /** Who goes: names on file, [] for «nobody on file», absent for a thing
        where a cast would be a lie (a trip, a press call). Styles.cast.css. */
    cast?: string[] | null;
    noCastWord?: string;
  }

  let {
    slip,
    kindLabel,
    stateLabel,
    stateUrgent = false,
    showCountry = false,
    onMarkOpen,
    mark = true,
    onOpen,
    clash = 'none',
    clashPeople = false,
    absent = false,
    placing = 'cell',
    ground = 'card',
    guess = false,
    size = 's',
    actions,
    cast = null,
    noCastWord = '',
  }: Props = $props();

  // Just made by the quick add (`$lib/fresh`): drawn fresh once, and brought
  // into view when no copy of it is on screen.
  let el = $state<HTMLElement>();
  let fresh = $derived(isFresh(slip.id));
  $effect(() => {
    if (fresh && el) return freshMounted(slip.id, el);
  });

  let stateWord = $derived(stateLabel(slip));
  /* The grain is the doubt's MATERIAL, laid on paper: a bare slip has no
     paper, so it keeps the doubt in its words (italic, «?») and leaves no
     dotted patch that covers the name and stops short of the date beside it
     (diseño B10, the rail's «next»). */
  let held = $derived(slip.cert === 'hold' || slip.cert === 'proposed');
  let kindWord = $derived(kindLabel(slip.kind, slip.project ? tradeFor(slip.project.workspace_id) : undefined));
  let nameIsKind = $derived(!slip.lead && slip.name.trim().toLowerCase() === kindWord.trim().toLowerCase());
</script>

<!-- One body, two shells: a thing with a page of its own is a link, one
     without is inert. Written once so the grammar cannot fork. -->
{#snippet body()}
  <span class="slip__h">
    <!-- The pack. Indivisible: `flex: none` on the whole thing. -->
    <span class="slip__pack">
      {#if slip.project && mark}
        <!-- A door inside a door is two controls in one place: Enter on the
             card opened the date, Enter on the mark the monogram editor, and
             a screen reader lost one of them (móvil #9, axe
             nested-interactive). The mark is a control only on a card that is
             not one itself; the monogram is edited from its project. -->
        {#if onMarkOpen && !slip.href && !onOpen}
          <span
            class="slip__mark"
            role="button"
            tabindex="0"
            onclick={(e) => onMarkOpen(e, slip.project)}
            onkeydown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onMarkOpen(e as unknown as MouseEvent, slip.project);
              }
            }}
          >
            <IdentityMark
              mini
              accent={accentVarFor(slip.project)}
              name={slip.project.name}
              initials={slip.project.initials}
            />
          </span>
        {:else}
          <IdentityMark
            mini
            accent={accentVarFor(slip.project)}
            name={slip.project.name}
            initials={slip.project.initials}
          />
        {/if}
      {/if}
      <span class="slip__kind" class:slip__kind--q={held}
        >{kindWord}{#if held}?{/if}</span
      >
    </span>
    {#if slip.time}
      <!-- The END HOUR is its own element so the CELL can drop it (see the
           container queries below). A start hour alone is a whole assertion;
           half a range is not, so nothing is ever cut mid-string. -->
      <span class="slip__t"
        >{#if slip.time.loadIn}<span class="slip__pre">{t('planner.slip_loadin', L)}</span>{/if}{slip.time.primary}{#if slip.time.end}<i>–{slip.time.end}</i>{/if}</span
      >
    {/if}
  </span>

  {#if stateWord}
    <span class="slip__state" class:slip__state--due={stateUrgent}>{stateWord}</span>
  {/if}

  <!-- A travel day's place is ambiguous on its own — «London» is a departure
       or an arrival depending on a column nobody can see — so the direction
       governs the name, in the margin voice. -->
  <!-- A date with no title of its own falls back to its kind for a name, and
       the kind word already said it: «DAY OFF / day off» (diseño B6). The
       name is not printed twice; the title keeps it. A compact cell (the
       Month) hides the kind word, so there the name stays: «día libre», not
       a monogram alone. -->
  {#if !nameIsKind || placing === 'compact'}
  <span class="slip__n" class:guess
    >{#if slip.lead}<i class="slip__pre">{slip.lead === 'to' ? t('planner.slip_to', L) : slip.lead}</i>{/if}{slip.name}</span
  >
  {/if}

  <!-- A trip is named by its ends («Barcelona → Zaragoza») and the title
       somebody gave it goes under, quieter (ADR-257). -->
  {#if slip.subtitle}
    <span class="slip__c">{slip.subtitle}</span>
  {:else if slip.city}
    <span class="slip__c"
      >{slip.city}{#if showCountry && slip.country}<i class="slip__cc">{slip.country}</i>{/if}</span
    >
  {/if}

  <!-- THE SECOND CLOCK IS A GLOSS: its own line, so it can never push an hour
       out of its box, and the first thing the cell drops when it runs short. -->
  {#if slip.time?.secondary}
    <span class="slip__tz">{slip.time.secondary}</span>
  {/if}

  {#if cast}
    <span class="slip__cast cast-line" class:cast-line--none={cast.length === 0}
      >{cast.length > 0 ? cast.join(' · ') : noCastWord}</span
    >
  {/if}

  {#if actions}<span class="slip__acts">{@render actions()}</span>{/if}
{/snippet}

{#if slip.href}
  <a
    class="slip" class:grain={held && ground === 'card'}
    data-family={slip.cert}
    data-kind={slip.kind}
    data-placing={placing}
    data-ground={ground}
    data-size={size === 'l' ? 'l' : undefined}
    data-clash={clash === 'none' ? undefined : clash}
    data-clash-people={clash !== 'none' && clashPeople ? '' : undefined}
    data-absent={absent ? '' : undefined}
    data-fresh={fresh ? '' : undefined}
    style={slip.project ? `--c: ${accentVarFor(slip.project)}` : undefined}
    href={slip.href}
    bind:this={el}
    title={slip.title}>{@render body()}</a
  >
{:else if onOpen}
  <button
    type="button"
    class="slip" class:grain={held && ground === 'card'}
    data-family={slip.cert}
    data-kind={slip.kind}
    data-placing={placing}
    data-ground={ground}
    data-size={size === 'l' ? 'l' : undefined}
    data-clash={clash === 'none' ? undefined : clash}
    data-clash-people={clash !== 'none' && clashPeople ? '' : undefined}
    data-absent={absent ? '' : undefined}
    data-fresh={fresh ? '' : undefined}
    style={slip.project ? `--c: ${accentVarFor(slip.project)}` : undefined}
    title={slip.title}
    bind:this={el}
    onclick={(e) => onOpen?.(e.currentTarget)}>{@render body()}</button
  >
{:else}
  <span
    class="slip" class:grain={held && ground === 'card'}
    data-family={slip.cert}
    data-kind={slip.kind}
    data-placing={placing}
    data-ground={ground}
    data-size={size === 'l' ? 'l' : undefined}
    data-clash={clash === 'none' ? undefined : clash}
    data-clash-people={clash !== 'none' && clashPeople ? '' : undefined}
    data-absent={absent ? '' : undefined}
    data-fresh={fresh ? '' : undefined}
    style={slip.project ? `--c: ${accentVarFor(slip.project)}` : undefined}
    bind:this={el}
    title={slip.title}>{@render body()}</span
  >
{/if}

<style>
  @layer components {
    .slip {
      position: relative;
      isolation: isolate;
      display: flex;
      flex-direction: column;
      gap: 0;
      width: 100%;
      min-width: 0;
      padding: var(--space-xs) var(--space-xs);
      text-align: left;
      text-decoration: none;
      background: var(--bg-ultra-light);
      /* THE EDGE HAS TO BE THERE BEFORE YOU POINT AT IT. `--border-color-light`
         is the neutral at 9% alpha — a hairline meant for dividing rows of
         text, and on a white card over cream paper it is simply not visible.
         The card then appeared to gain its outline on hover, which reads as
         the hover DRAWING the box rather than darkening it. This is the
         prototype's own value: the ink mixed 15% into the line colour. */
      border: var(--line-hairline) solid color-mix(in oklch, var(--text-color) 15%, var(--border-color-light));
      /* 3px, not the 4 of `--radius-s`: «solo un poquito en redondito».
         At the size of a month cell the extra point reads as a chip. */
      border-radius: var(--radius-xs);
      color: var(--text-color);
    }
    /* JUST MADE: a wash and a ring in the focus colour that fade to the
       card's own ground, once. Without motion, the ring alone, still, for
       as long as the mark lasts (`$lib/fresh`). */
    .slip[data-fresh] {
      animation: slip-fresh var(--duration-fresh) var(--ease-gentle);
    }
    @keyframes slip-fresh {
      from {
        background-color: var(--fresh-ground);
        box-shadow: inset 0 0 0 var(--focus-width) var(--fresh-ring);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .slip[data-fresh] {
        animation: none;
        box-shadow: inset 0 0 0 var(--focus-width) var(--fresh-ring);
      }
    }
    .slip + :global(.slip) {
      margin-block-start: var(--space-2xs);
    }
    /* NO PAPER. Every word keeps its size, its ink and its order; only the
       object it was sitting on goes. `border: 0` and not a transparent edge
       because a bare slip is not a card pretending — the 2px it gives back
       matter in a 13rem rail. */
    .slip[data-ground='bare'] {
      background: none;
      border: 0;
      border-radius: 0;
      padding: 0;
    }

    /* ── the head line ──────────────────────────────────────────────── */
    .slip__h {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: var(--line-hairline) var(--space-xs);
      width: 100%;
      min-width: 0;
      /* The wrapped head keeps a hairline: two 10px line boxes at 1.05 with
         no row-gap touch, and the board's slip wraps more often than the
         month's. 1px and 1.15 — still tight, never touching. */
      line-height: 1.15;
    }
    .slip__pack {
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
      flex: none; /* the pack NEVER yields — see the header note */
    }
    .slip__mark {
      display: inline-flex;
      cursor: pointer;
      border-radius: var(--radius-s);
    }
    .slip__mark:focus-visible {
      outline: var(--line-hairline) solid var(--text-muted);
      outline-offset: 1px;
    }
    /* ONE VOICE FOR THE PACK AND THE CLOCK. The hour sat one ink step above
       the kind word, so `SHOW 16h` read as a faint label with a loud number
       glued to it — and the head line is meant to be a SENTENCE («MM SHOW
       16h»), three tokens in one act of reading. Whatever the step was
       protecting, it was not a hierarchy anybody uses: you do not read the
       hour before you know what kind of thing it belongs to. */
    /* THE KIND IS SEEN FIRST, so it takes full ink (tarea 166): it is a
       closed set you recognise at a glance — show, rehearsal, travel — and
       the place is the datum you read after it. Same size, same place; only
       the ink moved. */
    .slip__kind {
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      letter-spacing: var(--tracking-l);
      text-transform: uppercase;
      color: var(--text-color);
      white-space: nowrap;
    }
    /* An option LEANS: the kind word and its `?` are italic wherever they are
       drawn. The glyph never leans — it is a symbol, not a word. */
    .slip__kind--q {
      font-style: italic;
    }
    /* AN HOUR IS A FACT, AND IT TAKES FULL INK WHEREVER IT IS DRAWN. The run
       band's per-day hours are at full ink because they are the only thing
       that band says its title does not — and a slip's hour is exactly as
       much of a fact, so drawing it a step quieter made one clock louder than
       another for no reason a reader could name. The KIND word stays muted:
       it is a label on the hour, not a second measurement. */
    .slip__t {
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      color: var(--text-color);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .slip__t i {
      font-style: normal;
    }
    /* `TO` / `FROM` — the margin voice, so it reads as a label on the place
       and never as part of the place's name. */
    .slip__pre {
      font-style: normal;
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      letter-spacing: var(--tracking-xl);
      text-transform: uppercase;
      color: var(--text-faint);
      margin-inline-end: var(--space-xs);
    }

    /* ── state · plain text, never a pill ───────────────────────────────
       A pill outranks everything around it: in a cell it read louder than
       the venue you came there to read. Same words, same place, no box. */
    .slip__state {
      align-self: flex-start;
      margin-block: 0 var(--line-hairline);
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      letter-spacing: var(--tracking-m);
      text-transform: uppercase;
      color: var(--text-muted);
      /* Without the pill the chip is plain text, so in a narrow cell it has to
         be allowed to turn a line instead of running off the edge. `1st hold ·
         expires 25/08` does not fit 143px on one line, and clipping the
         DEADLINE is clipping the one thing on a held card that is not a maybe.
         Caught on screen, 2026-07-31: it printed `HOLD · EXPIRES 25/0…`. */
      white-space: normal;
      line-height: 1.2;
    }
    .slip__state--due {
      color: var(--info);
    }

    /* ── name · three lines here, but the BUDGET IS THE CALLER'S ────────
       A placing that cannot afford a wrap says so by narrowing
       `--slip-name-lines`; the treatment (box, clamp, ellipsis) stays here so
       there is one truncation in the app and not one per caller. The rail is
       the first to need it: at 13.25rem a venue name wraps, and ADR-096 says
       that block may not change height. See `RailPulse.svelte`. */
    .slip__n {
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: var(--slip-name-lines, 3);
      line-clamp: var(--slip-name-lines, 3);
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 100%;
      font-size: var(--text-xs);
      line-height: 1.22;
      color: var(--text-color);
      /* Last-resort valve only: it fires when a single word cannot fit,
         never on ordinary text. */
      overflow-wrap: anywhere;
      word-break: normal;
      hyphens: none;
    }
    /* The gig keeps its step over every other kind at EVERY width: the agenda
       says it 16/13, the month says it 13/11. Flattening the two is the one
       place a show and a press call were drawn at the same weight. */
    .slip[data-kind='show'] .slip__n {
      font-family: var(--font-display);
      font-size: var(--text-s);
    }

    .slip__c {
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: var(--slip-city-lines, 2);
      line-clamp: var(--slip-city-lines, 2);
      overflow: hidden;
      text-overflow: ellipsis;
      margin-block-start: calc(-1 * var(--line-hairline));
      font-size: var(--text-2xs);
      color: var(--text-faint);
      overflow-wrap: anywhere;
      word-break: normal;
    }
    .slip__cc {
      font-style: normal;
      margin-inline-start: var(--space-xs);
      letter-spacing: var(--tracking-m);
      opacity: 0.8;
    }
    .slip__tz {
      display: block;
      margin-block-start: var(--space-2xs);
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      letter-spacing: var(--tracking-s);
      color: var(--text-faint);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }

    /* ══ SIZE L · the Desk's card ══════════════════════════════════════
       The same proportions one step up the type scale: the labels at the
       eyebrow size, the name at card-title size, a show's name at display. */
    .slip[data-size='l'] :is(.slip__kind, .slip__t, .slip__pre, .slip__state, .slip__c, .slip__tz, .slip__cast) {
      font-size: var(--text-xs);
    }
    .slip[data-size='l'] .slip__n {
      font-size: var(--text-m);
    }
    .slip[data-size='l'][data-kind='show'] .slip__n {
      font-size: var(--text-xl);
      line-height: 1.15;
    }

    /* ══ THE ROW PLACING · the diary ═══════════════════════════════════
       Same markup, placed differently. The identity column is fixed so the
       hours line up down the page — the whole reason the diary puts the
       clock under the pack instead of beside it — and the third column is
       reserved for the verbs whether or not a row has any, so a `confirm`
       appearing never shifts the name it belongs to. */
    .slip[data-placing='row'] {
      display: grid;
      grid-template-columns: 8.5rem minmax(0, 1fr) auto;
      /* START, NOT BASELINE. Baseline-aligning a 16px serif against a 9px
         mono makes the grid reserve the tallest line box in every row, so the
         name and its city sat sixteen pixels apart with a `row-gap` of four.
         The pack keeps its own alignment inside its column. */
      align-items: start;
      column-gap: var(--space-s);
      /* THE NAME AND ITS PLACE NEED AIR. At 1px the venue and the city
         touched — one block of text where there are two facts, and the row
         read as a paragraph instead of a line with a subtitle. The month cell
         gets away with `-1px` because its name is 13px in a 76px box; a
         diary row is 16px across a full page and the same leading reads as a
         collision. */
      row-gap: var(--space-2xs);
      padding: var(--space-xs) var(--space-xs);
      border: 0;
      border-radius: 0;
      background: none;
    }
    .slip[data-placing='row'] .slip__h {
      grid-column: 1;
      grid-row: 1;
      flex-direction: column;
      align-items: flex-start;
      gap: var(--space-2xs);
    }
    .slip[data-placing='row'] .slip__state {
      grid-column: 1;
      grid-row: 2;
      margin: 0;
    }
    .slip[data-placing='row'] .slip__n {
      grid-column: 2;
      grid-row: 1;
      -webkit-line-clamp: unset;
      line-clamp: unset;
      display: block;
    }
    .slip[data-placing='row'] .slip__c {
      grid-column: 2;
      grid-row: 2;
      margin: 0;
    }
    .slip[data-placing='row'] .slip__tz {
      grid-column: 2;
      grid-row: 3;
    }
    .slip[data-placing='row'] .slip__cast {
      grid-column: 2;
      grid-row: 4;
      margin-block-start: var(--space-2xs);
    }
    .slip[data-placing='row'] .slip__acts {
      grid-column: 3;
      grid-row: 1 / -1;
      align-self: center;
    }
    /* A ROW HAS THE WIDTH THE CELL NEVER HAD, so the gig takes the step the
       design gives it here: 16 over 13, where the month says 13 over 11. */
    .slip[data-placing='row'][data-kind='show'] .slip__n {
      font-size: var(--text-m);
    }
    .slip[data-placing='row'] .slip__n {
      font-size: var(--text-s);
    }
    .slip__acts {
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
    }

    /* ══ THE COMPACT PLACING · the month cell (was the season's strip) ════════════════════════
       Twelve weeks on one screen give a day ~80px, and the strip answers
       «whose, and where» (ADR-117): monogram + place, ONE line. It used to
       draw its own box for this, with its own option voice and a ground
       (`--bg-surface`) that existed nowhere, so the firm card was white on
       the dark theme (revisión del Planner, 2026-10-18). Now it is this
       card, placed small: the same paper, the same dashed edge and grain
       for an option, the same leaning name. What it drops is what the cell
       cannot say at that size (kind word, hour, state, gloss); the title
       keeps all of it.
       The place is the NAME (tarea 166): the venue when there is one, else
       the city, else the work — `performanceSlip` already resolves it in that
       order. The city under it is the card's second line, and the strip has
       one line: it no longer swaps the venue for its town. */
    .slip[data-placing='compact'] {
      flex-direction: row;
      align-items: center;
      gap: var(--space-2xs);
      padding: var(--line-hairline) var(--space-2xs);
      white-space: nowrap;
    }
    .slip[data-placing='compact'] + :global(.slip) {
      margin-block-start: 0;
    }
    .slip[data-placing='compact'] .slip__h {
      width: auto;
      flex: none;
    }
    .slip[data-placing='compact'] .slip__kind,
    .slip[data-placing='compact'] .slip__t,
    .slip[data-placing='compact'] .slip__state,
    .slip[data-placing='compact'] .slip__tz,
    .slip[data-placing='compact'] .slip__acts,
    .slip[data-placing='compact'] .slip__c {
      display: none;
    }
    .slip[data-placing='compact'] .slip__n {
      display: block;
      min-width: 0;
      margin: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: var(--text-xs);
      line-height: 1.15;
      color: var(--text-color);
    }
    /* THE MONTH DRAWS IT AS A LINE (ADR-209, the drawing of 16-11): the
       month passes `ground="bare"`, so the cell is the paper and the slip is
       the monogram and the place, in the body voice, at the number's size.
       An option says it on the monogram (an outline, no fill) and in the
       place, which leans and asks: «Girona?». */
    .slip[data-placing='compact'] .slip__n {
      font-family: var(--font-sans);
      font-size: var(--text-s);
    }
    .slip[data-placing='compact'][data-family='hold'] .slip__n::after,
    .slip[data-placing='compact'][data-family='proposed'] .slip__n::after {
      content: '?';
    }
    /* The leaning `?` flies past its box, and the box clips (ellipsis). */
    .slip[data-placing='compact'][data-family='hold'] .slip__n,
    .slip[data-placing='compact'][data-family='proposed'] .slip__n {
      padding-inline-end: 0.18em;
    }
    .slip[data-placing='compact'][data-ground='bare'][data-family='hold'] :global(.mark__chip),
    .slip[data-placing='compact'][data-ground='bare'][data-family='proposed'] :global(.mark__chip) {
      background: none;
      outline: var(--line-hairline) dashed var(--_fg);
      outline-offset: calc(-1 * var(--line-hairline));
      box-shadow: none;
    }
    .slip[data-placing='compact'][data-ground='bare'] {
      padding: 0;
    }
    .slip[data-placing='compact'][data-ground='bare'][data-clash] {
      padding-inline-start: var(--space-2xs);
    }
    /* Too narrow for a place that can be read: the monogram alone, never
       «Giro…». The title still says everything. */
    @container (max-width: 3.75rem) {
      .slip[data-placing='compact'] .slip__n {
        display: none;
      }
    }

    /* ══ THE CERTAINTY VOCABULARY ═══════════════════════════════════════
       Geometry states the certainty. A theme may repaint the material; it may
       never re-shape the geometry. */

    /* firm — it IS real: clean ground, full ink, no mark at all. */

    /* held / proposed — no solid edge, and the grain says it. The dashed edge
       has to be READ; the texture is just SEEN, and it is calibrated once so
       every drawing says "not sure" at the same volume. */
    .slip[data-family='hold'],
    .slip[data-family='proposed'] {
      border-style: dashed;
      border-color: color-mix(in oklch, var(--text-color) 13%, var(--border-color-light));
      background: var(--bg-ultra-light);
    }
    /* …BUT NOT IN THE DIARY, and the difference is what the slip IS in each
       placing. In a month cell it is an OBJECT sitting on a sheet, so it has
       a ground of its own and the grain lies on that ground. In the diary it
       is a LINE ON THE PAGE — there is no card, so the paper is the ground
       and a white fill turns the row into a floating box the design does not
       have. Marco caught it in the diary and, correctly, only there.
       A BARE slip is the same case: it sits on someone else's card (the
       Desk's «lo siguiente», the rail), and this rule, later and as specific
       as `[data-ground='bare']`, used to put the white back as a hard
       rectangle on the card's wash (Marco, 2026-10-23). */
    .slip[data-placing='row'][data-family='hold'],
    .slip[data-placing='row'][data-family='proposed'],
    .slip[data-ground='bare'][data-family='hold'],
    .slip[data-ground='bare'][data-family='proposed'] {
      background: none;
    }
    /* The grain itself lives in styles/certainty.css (`.grain`) — one
       token, calibrated once, shared with the day strip's labels. */
    /* The title takes the quieter ink here and in every other drawing: one
       value for one state. And it leans — an option is written in italic
       wherever its name appears. */
    .slip[data-family='hold'] .slip__n,
    .slip[data-family='proposed'] .slip__n {
      color: var(--text-muted);
      font-style: italic;
    }
    .slip[data-family='proposed'] .slip__n {
      color: var(--text-faint);
    }

    /* released — WAS real, isn't. Kept as memory: dotted (a fourth line style,
       so it can never be read as held or firm), struck, faintest ink. */
    .slip[data-family='released'] {
      border-style: dotted;
      background: transparent;
    }
    /* ONLY THE NAME IS STRUCK. Three struck fields in a 76px box is a card
       drawn through, and it stops reading as a card at all — while the city
       and the hour are still TRUE of the thing that was let go, which is the
       whole reason the slip is kept as memory instead of removed. The strike
       is a verdict on the commitment, so it lands on the commitment's name. */
    .slip[data-family='released'] .slip__n {
      color: var(--text-faint);
      text-decoration: line-through;
      text-decoration-thickness: var(--line-hairline);
    }
    .slip[data-family='released'] .slip__c,
    .slip[data-family='released'] .slip__t {
      color: var(--text-faint);
    }

    /* ══ THE CLASH · one rule down the two slips it is between ══════════
       IT IS BLUE BY DEFAULT, and that is a product decision: this app does
       not raise alarms. A collision on a calendar is a thing to DECIDE, and
       `--info` is already the colour that says exactly that here — the hold's
       running deadline wears it. Red everywhere was also inconsistent on its
       own terms: the mark on the day number is blue for the same fact, so one
       day printed two different levels of alarm about one collision.

       RED SURVIVES FOR ONE CASE, and it is bound to the mark's own test so
       the two can never disagree again: the collision is about a PERSON — the
       same human booked twice, or booked across an absence they wrote down.
       That is the one place an alarm is honest, and keeping it rare is what
       keeps it legible the day it fires.

       The rule is painted on exactly the pair the data names, never on «every
       gig on this day»: three things can sit on one date and only two of them
       are the collision. It survives the option's dashed EDGE because the two
       say different things — the edge says «not sure», the rule says «not
       both» — and it takes the LEFT edge, the only one no other state uses.

       ONE WIDTH. The certainty is in the STROKE — dashed while this is an
       option, solid once it is real — so the weight has nothing left to say.
       Colour and width doing one job is one variable too many. */
    .slip[data-clash] {
      --clash-ink: var(--info);
      border-inline-start: var(--line-thin) dashed
        color-mix(in oklch, var(--clash-ink) 62%, var(--border-color-light));
    }
    .slip[data-clash-people] {
      --clash-ink: var(--signal-clash);
    }
    /* Somebody on it is out: the monogram's edge in the alarm red. */
    .slip[data-absent] :global(.mark__chip) {
      box-shadow: 0 0 0 var(--line-thin) var(--signal-clash);
    }
    .slip[data-clash='hard'] {
      border-inline-start-style: solid;
      border-inline-start-color: var(--clash-ink);
    }

    /* NO BRIDGE ACROSS THE GAP, and the reason is the corner. The design
       squares the two left corners and joins the pair with a straight 4px
       stub between the boxes. Once the corners keep their curve — which is
       what stopped the rule reading as a rail bolted on the outside — a
       straight stub at the border's own x protrudes past both curves and
       lands in the gap as a third mark that belongs to neither card. Marco
       saw it before I did.
       Three pixels apart, two rules in the same red at the same x already
       read as one; the stub was buying nothing and printing a defect. */

    /* hover — the edge darkens and the NAME underlines. Nothing else moves:
       a slip that changes shape on hover is a slip that flickers in a grid. */
    .slip:hover {
      border-color: var(--text-faint);
    }
    button.slip {
      font-family: inherit;
      cursor: pointer;
    }
    a.slip:hover .slip__n,
    button.slip:hover .slip__n {
      text-decoration: underline;
      text-decoration-color: var(--border-color-light);
      text-underline-offset: 2px;
    }

    /* ══ THE CELL DECIDES WHAT A SLIP CAN AFFORD ════════════════════════
       Measured, never declared. The host sets `container-type: inline-size`;
       these are the two steps the design measured on a real month cell. */
    /* A PHONE'S MONTH CELL (≈48px) split a card one word per line and cut the
       next one at the edge (móvil #2). Below this the card is its monogram:
       whose, and that there is something; the day says the rest. */
    @container (max-width: 4.5rem) {
      .slip[data-placing='cell'] {
        padding: var(--space-2xs);
      }
      .slip[data-placing='cell'] > :not(.slip__h),
      .slip[data-placing='cell'] .slip__kind,
      .slip[data-placing='cell'] .slip__t {
        display: none;
      }
    }
    @container (max-width: 8.875rem) {
      /* THE END HOUR GOES, THE START STAYS — the range is still in the title.
         Half a range is not an assertion, so it is dropped whole rather than
         clipped: `10h–14h` becomes `10h`, never `10h–1…`. */
      .slip__t i {
        display: none;
      }
    }
    @container (max-width: 7.875rem) {
      /* a gloss is the FIRST thing to go, and never the hour */
      .slip__tz {
        display: none;
      }
      .slip__kind,
      .slip__t,
      .slip__state {
        letter-spacing: 0;
      }
      .slip__n {
        line-height: 1.22;
      }
      /* AND THE GIG KEEPS ITS STEP OVER THE OTHER KINDS AT EVERY WIDTH.
         Flattening both to 11px here is the one place a show and a press call
         would be drawn at the same weight — the family swap would be carrying
         the distinction alone. 12/11 at this width, 13/11 above it. */
      .slip[data-kind='show'] .slip__n {
        font-size: var(--text-s);
        line-height: 1.2;
      }
      /* Row gap tight, COLUMN gap not: the clock now sits immediately after
         the kind word, and 2px there is not separation — `SHOW?18h30` reads
         as one token. Six is a word space. */
      .slip__h {
        gap: var(--space-2xs) var(--space-xs);
      }
      .slip {
        padding: var(--space-xs) var(--space-2xs) var(--space-xs);
      }
    }
  }
</style>
