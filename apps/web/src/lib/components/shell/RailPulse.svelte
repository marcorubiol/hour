<script lang="ts">
  /**
   * THE PULSE — the rail's second sentence, under the clock.
   *
   *   NOW   free  UNTIL 15h30
   *   NEXT  ÚO SHOW 20h
   *         Teatre Principal
   *         Palma ES · CALL 15h30
   *
   * The clock says when you are; this says what you are in. The truth layer
   * is `$lib/pulse` (pure, `now` injected, no words); this file fetches, and
   * translates the keys it gets back.
   *
   * WHAT COMES NEXT IS A SLIP, the same object the month cell, the board, the
   * diary and the day card draw — with its ground taken away, which is the
   * only thing a rail cannot afford. It is not a copy of the card's type
   * rules: the first version of this block resolved its own name out of
   * `venue_name ?? city ?? title` and drew a production meeting called
   * «Barcelona». ADR-095 §0 had already written down what a second opinion
   * about one card costs.
   *
   * IT NEVER CHANGES HEIGHT WHILE ONE ANSWER IS BEING DRAWN. What has no
   * truth yet draws a dash in the space the answer will take. A block that
   * appears and disappears above the scope list makes the whole rail jump
   * every time a query settles, and the rail is furniture: it must be where
   * it was a second ago.
   *
   * IT FOLLOWS THE SCOPE (ADR-202 § 13, tarea 145; until then it never did,
   * ADR-096 § 5): whoever runs many companies works scoped to one and
   * expects to see only that one, here too. The rows are read unscoped (one
   * cache with Hoy) and narrowed by `$lib/hoy` scopePulseInput; while the
   * scope's containers are still on their way it draws dashes, never «free».
   * It also narrows by the person axis — you — and only on facts (see
   * $lib/pulse § whose day it is).
   *
   * Calm touches one thing (enmienda a ADR-096 § 5, Marco 2026-10-20): in
   * calm, NEXT names only what is confirmed, by `$lib/calm` (`railNextShows`),
   * the same family the Planner's paper keeps. NOW is a fact about the present
   * and calm leaves it alone. Outside calm, nothing changes.
   */
  import { dualTime, hourMark, localeDayMonthNear, localeWeekdayShort, viewerTimeZone } from '$lib/datetime';
  import { t, tradeFor, type Locale, type Voice } from '$lib/i18n';
  import { momentWordKey, perfWorkspaceId, type SlipKind } from '$lib/month-events';
  import { dayKeyInTz } from '$lib/planner';
  import { computePulse, type PulseWord } from '$lib/pulse';
  import { agendaNow, notYourTrip } from '$lib/day-agenda';
  import type { DateEvent } from '$lib/month-events';
  import { createPulseFeeds, pulseSlip, pulseSlipContext } from '$lib/pulse-feeds.svelte';
  import Slip from '$lib/components/planner/Slip.svelte';
  import { railNextShows } from '$lib/calm';
  import { useCalm } from '$lib/stores/calm.svelte';
  import { createQuery } from '@tanstack/svelte-query';
  import { usePins } from '$lib/stores/pins.svelte';
  import { buildLineIndex, buildProjectIndex, resolveScope, type RawLine } from '$lib/nav';
  import { activeProjectsQueryOptions, allLinesQueryOptions } from '$lib/nav-queries';
  import { scopePulseInput } from '$lib/hoy';

  interface Props {
    /** The rail's clock, already ticking on the minute — one timer in the
        shell, not two. Everything here re-derives from it. */
    now: Date;
    locale: Locale;
  }

  let { now, locale }: Props = $props();

  const viewerTz = viewerTimeZone();
  let today = $derived(dayKeyInTz(now.toISOString(), viewerTz));

  // The feeds live in $lib/pulse-feeds so the Desk's «lo siguiente» reads
  // the same rows from the same cache (ADR-117).
  const feeds = createPulseFeeds(() => today);
  const calm = useCalm();

  // The scope, as every lens resolves it (the frame's nav caches, one key each).
  const pins = usePins();
  const projectsQuery = createQuery(activeProjectsQueryOptions());
  const linesQuery = createQuery(allLinesQueryOptions());
  let projectIndex = $derived(buildProjectIndex(feeds.workspaces, $projectsQuery.data?.items ?? []));
  let lineIndex = $derived(buildLineIndex(feeds.workspaces, ($linesQuery.data?.items as RawLine[]) ?? []));
  let scope = $derived(resolveScope(pins.pins, feeds.workspaces, lineIndex, projectIndex));
  let scopeUnresolved = $derived(
    (pins.lineIds().length > 0 && scope.lines.length !== pins.lineIds().length) ||
      (pins.projectIds().length > 0 && scope.projects.length !== pins.projectIds().length),
  );

  let rows = $derived({
    ...scopePulseInput({ performances: feeds.performances, dates: feeds.dates }, scope),
    viewerTz,
    axis: feeds.axis,
    me: feeds.personId,
  });
  // NOW is today's agenda, the card's own (ADR-256): one answer, two places.
  let nowIs = $derived(agendaNow(rows, now));
  // NEXT never names a trip that is not yours (ADR-256 § 2 in the rail too, review of 28-11).
  let pulse = $derived(
    computePulse(
      { ...rows, nextKeeps: (ref) => railNextShows(ref.family, calm.on) && !(ref.of === 'date' && notYourTrip(ref.row as DateEvent, feeds.personId)) },
      now,
    ),
  );

  // Nothing has landed yet: draw the frame, claim nothing. «free» is a
  // statement about the day and an empty cache is not one.
  let settled = $derived(feeds.settled && !scopeUnresolved);

  const kindLabel = (kind: SlipKind, voice?: Voice) => t(`planner.kind_${kind}`, locale, undefined, voice);

  let slipCtx = $derived(pulseSlipContext(feeds.workspaces, viewerTz, kindLabel));

  let nextSlip = $derived(pulse.next ? pulseSlip(pulse.next.ref, pulse.next.day, slipCtx) : null);

  /** A run-sheet key or a date kind → the words the app already owns.
      `start` has no anchor key of its own; the Desk calls that moment the
      show, and one moment may not have two names. */
  function wordLabel(word: PulseWord, voice?: Voice): string {
    if (word.of === 'step') return t(momentWordKey(word.key), locale, undefined, voice);
    // A trip's stage says its mode (ADR-146): «tren» until it arrives.
    if (word.of === 'stage') return t(`planner.mode_${word.key}`, locale);
    if (word.of === 'moment') return word.label;
    return word.label ?? kindLabel(word.key as SlipKind);
  }

  /** Venue-first, the planner's clock. No viewer gloss on the two margin
      hours: the rail has 13rem, and the slip prints its own gloss already. */
  function hour(iso: string, tz: string | null): string {
    return hourMark(dualTime(iso, tz, viewerTz).primary);
  }

  let doingLabel = $derived(nowIs.doing ? wordLabel(nowIs.doing.word, tradeFor(perfWorkspaceId(nowIs.doing.ref.row))) : null);
  let untilLabel = $derived(nowIs.until ? hour(nowIs.until.at, nowIs.until.tz) : null);
  /** Anything but a fact is a claim, and a claim is drawn as one. */
  let nowGuess = $derived(nowIs.doing ? nowIs.doing.ref.attribution !== 'explicit' : false);
  /** Inside a performance, NEXT is its next moment, never the sheet's hours gone by. */
  let thenLabel = $derived(nowIs.then ? wordLabel(nowIs.then.word, tradeFor(perfWorkspaceId(nowIs.then.ref.row))) : null);
  let nextGuess = $derived(pulse.next ? pulse.next.ref.attribution !== 'explicit' : false);

  /** The one fact the slip cannot carry: a gig is ONE instant on the sheet
      (see `performanceSlip`), and the call is the moment before it. */
  let nextCall = $derived(pulse.next?.call ? hour(pulse.next.call, pulse.next.ref.tz) : null);

  /** Another day gets named; today does not — the clock above already did. */
  let nextDay = $derived.by(() => {
    if (!pulse.next || pulse.next.today) return null;
    const days = Math.round(
      (Date.parse(`${pulse.next.day}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000,
    );
    return days <= 6
      ? `${localeWeekdayShort(pulse.next.day, locale)} ${Number(pulse.next.day.slice(8, 10))}`
      : localeDayMonthNear(pulse.next.day, today, locale);
  });
</script>

<!-- ONE GRID, not two rows that happen to line up: the label column sizes
     itself to the longest word in whatever language is on, and NOW and NEXT
     cannot drift apart when that word changes. -->
<div class="pulse">
  <span class="pulse__k">{t('pulse.now', locale)}</span>
  <span class="pulse__v">
    {#if !settled}
      <span class="pulse__dash">—</span>
    {:else if doingLabel}
      <span class="pulse__doing" class:guess={nowGuess} class:pulse__doing--off={nowIs.marks === 'then'} aria-current={nowIs.marks === 'doing' ? 'time' : undefined}
        >{doingLabel}</span
      >
    {:else}
      <span class="pulse__doing">{t('pulse.free', locale)}</span>
    {/if}
    {#if untilLabel}
      <span class="pulse__note"
        ><span class="pulse__lab">{t('planner.away_until', locale)}</span> {untilLabel}</span
      >
    {/if}
  </span>

  <span class="pulse__k pulse__k--next">{t('pulse.next', locale)}</span>
  <div class="pulse__next">
    {#if !settled || (!nextSlip && !thenLabel)}
      <span class="pulse__dash">—</span>
    {:else if nowIs.then && thenLabel}
      <span class="pulse__v">
        <span
          class="pulse__doing"
          class:guess={nowIs.then.ref.attribution !== 'explicit'}
          class:pulse__doing--on={nowIs.marks === 'then'}
          aria-current={nowIs.marks === 'then' ? 'time' : undefined}>{thenLabel}</span
        >
        <span class="pulse__note">{hour(nowIs.then.at, nowIs.then.tz)}</span>
      </span>
    {:else if nextSlip}
      <span class="pulse__slip">
        <Slip
          slip={nextSlip}
          {kindLabel}
          stateLabel={() => null}
          showCountry
          ground="bare"
          placing="cell"
          guess={nextGuess}
        />
      </span>
      {#if nextDay || nextCall}
        <span class="pulse__note pulse__note--wrap">
          {#if nextDay}<span class="pulse__bit">{nextDay}{#if nextCall}<i class="pulse__sep">·</i>{/if}</span>{/if}{#if nextCall}<span
              class="pulse__bit"><span class="pulse__lab">{t('pulse.call', locale)}</span> {nextCall}</span
            >{/if}
        </span>
      {/if}
    {/if}
  </div>
</div>

<style>
  .pulse {
    display: grid;
    grid-template-columns: max-content 1fr;
    align-items: baseline;
    column-gap: var(--space-s);
    padding-inline: var(--space-xs);
  }
  /* The air goes BETWEEN the two sentences, not inside one. */
  .pulse__k--next,
  .pulse__next {
    margin-block-start: var(--space-xs);
    /* AND THE SECOND ROW DOES NOT SIT ON A BASELINE. Every child of this
       grid measured identically in both states and the block still grew two
       pixels when the answer landed — because a baseline-aligned row is as
       tall as its items' baselines make it, and a lone dash puts its first
       baseline nowhere near a slip's 9px head. Top-aligned, the row is the
       height of its tallest item and nothing else, which is the only version
       of it that cannot move. */
    align-self: start;
  }
  /* The rail's own micro-label voice — the same one .side-sec__h and the
     clock's date already speak (uppercase mono, faint, loose). */
  .pulse__k {
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    letter-spacing: var(--mono-letter-spacing-loose);
    text-transform: uppercase;
    color: var(--text-faint);
  }
  .pulse__v {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 0 var(--space-xs);
    min-inline-size: 0;
    /* Same reserve as the NEXT area, one line of it: a lone dash makes a
       shorter line box than a figure with a margin word beside it, and those
       two pixels were the whole block settling when the answer landed. Stated
       here so the two states share a line-height instead of inheriting two. */
    font-size: var(--text-s);
    line-height: 1.55;
    min-block-size: 1lh;
  }
  .pulse__next {
    display: flex;
    flex-direction: column;
    min-inline-size: 0;
    /* THE ANSWER'S SPACE IS HELD BEFORE THE ANSWER ARRIVES, so the dash sits
       in it rather than collapsing the block and pulling the scopes up the
       rail while a query lands.

       AND IT IS HELD IN FIXED UNITS, because what it holds is fixed. Measured
       on the deployed runtime at 1024, 1280 and 1600 wide: the slip is 33.94px
       at ALL THREE — its lines are 12 / 13.41 / 9.53 and the type clamps carry
       so little vw that they never move — and the margin line under it (the
       day, the call) adds 10.8. So the ordinary answer is 44.72px, flat.
       A reserve stated in `lh` followed the ELEMENT's font instead, which does
       scale, so it matched at 1600 and fell 4.64px short at 1280: green on the
       machine it was built on, red the first time the spec ran at another
       size. `tests/pulse.spec.ts` is the guard.

       A row that brings an extra line of its own — a venue abroad adds the
       slip's timezone gloss — grows the block. That is content, not settling,
       and the spec says so where it checks.

       THE LINE-HEIGHT IS LOAD-BEARING, not decoration: the slip's city and
       the margin line set no line-height of their own, so they inherit from
       here. Dropping it while «fixing» the reserve let them inherit the
       body's 1.55 and the answer grew from 44.7 to 54.1 — the reserve was
       right and the content had moved under it. Measured, twice.

       AND THE 44.72 ABOVE WAS ONE KIND'S ANSWER, NOT THE TALLEST ONE. It was
       measured on a slip whose name is 11px; a `show` draws its name at 13px
       (Slip § «the gig keeps its step»), so that line is 15.86 and not 13.41.
       The old reserve covered a one-line show by 0.01px and nobody knew,
       because the rail only ever draws the kind that happens to be next.

       On 2026-08-27 it was a show — FiraTàrrega — and THE NAME WRAPPED:
       `.slip__n` clamps at three lines and 13.25rem does not hold a festival's
       name. The rail jumped 72.19 → 88.03 and `tests/pulse.spec.ts` caught it,
       sixteen days after the deploy, because the next thing on file had
       changed. Nothing in the code had.

       So the budget is now STATED rather than hoped for: the rail narrows the
       slip to one line of name and one of city (`--slip-name-lines`), which
       makes the tallest possible answer a show at 12 + 15.86 + 9.53 + 10.8.
       Measured with that clamp on the deployed runtime: 47.03 / 47.17 / 47.23
       at 1024 / 1280 / 1600 — the margin line drifts a little with width, the
       slip does not. 2.95rem is 47.2, still short at 1600 by exactly the kind
       of hair that made this comment necessary. 3rem is 48. */
    font-size: var(--text-s);
    line-height: 1.06;
    min-block-size: 3rem;
  }
  /* The slip is measured, never declared (see Slip's header): the rail is
     its cell, and it gives 13.25rem.

     WHAT THE RAIL DOES DECLARE IS HOW MANY LINES IT CAN AFFORD. Everywhere
     else a long name may wrap — a month cell has three lines for it. Here it
     may not, because this block sits above the scope list and ADR-096 says it
     must not change height when the answer lands. One line each, ellipsis by
     the Slip's own treatment. */
  .pulse__slip {
    container-type: inline-size;
    display: block;
    min-inline-size: 0;
    --slip-name-lines: 1;
    --slip-city-lines: 1;
  }
  /* What you are in — the only figure NOW carries. Mono, because it is read
     as data, and at the same size as the slip's name below it. */
  .pulse__doing {
    font-family: var(--font-mono);
    font-size: var(--text-s);
    color: var(--heading-color);
  }
  /* ONE «NOW» (ADR-319): the stop the card marks is the one in weight here
     too; what you are still in, while the next one is the card's, goes quiet. */
  .pulse__doing--on {
    font-weight: var(--today-weight);
  }
  .pulse__doing--off {
    color: var(--text-muted);
  }
  /* Everything that qualifies a figure — until, call, the day — is margin
     voice: it must never compete with the figure it qualifies. */
  .pulse__note {
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    letter-spacing: var(--mono-letter-spacing-loose);
    color: var(--text-faint);
    white-space: nowrap;
  }
  /* THE DAY AND THE CALL MAY TAKE TWO LINES, never the rail's edge: «vie 11 dic ·
     CONVOCATORIA 15h30» is wider than 13rem and ran past the rail (Marco,
     04-12). Each part stays whole; the break falls between them. A second line
     is content, as a venue abroad's gloss is (see the reserve above). */
  .pulse__note--wrap {
    display: flex;
    flex-wrap: wrap;
    white-space: normal;
  }
  .pulse__bit {
    white-space: nowrap;
  }
  /* ONLY THE LABEL SHOUTS. `until` and `call` are labels and go up in caps
     with the rest of the rail's furniture; the hour they introduce is a
     VALUE and keeps the planner's own clock, where the `h` is lowercase and
     part of the number. Uppercasing the whole note turned 11h into 11H. */
  .pulse__lab {
    text-transform: uppercase;
  }
  .pulse__sep {
    font-style: normal;
    margin-inline: 0.35em;
  }
  .pulse__dash {
    font-family: var(--font-mono);
    font-size: var(--text-s);
    color: var(--text-faint);
  }
</style>
