<script lang="ts">
  /**
   * Planner toolbar — [views] · [lanes] · + · ⋯ (the window's ‹ › Now ride
   * with the title, CalNav, ADR-136),
   * plus the carrils-only "Agrupa per" row. Pure presentation: the page
   * owns every piece of state (view/lanes, month window, dialog
   * flags) and the URL-sync semantics; this component only renders values
   * and reports gestures up through callbacks.
   */
  import type { Snippet } from 'svelte';
  import Button from '$lib/components/Button.svelte';
  import Menu from '$lib/components/Menu.svelte';
  import CalNav from './CalNav.svelte';
  import { t, type Locale } from '$lib/i18n';
  import type { LaneAxis } from '$lib/carrils';
  import type { PlannerView } from '$lib/planner';

  interface Props {
    view: PlannerView;
    /** The drawings' words (Agenda · Month · Board); calm hides them (S8). */
    views?: boolean;
    laneAxis: LaneAxis;
    /** Blackout entry points hide while availability/team feeds are absent. */
    canBlackout: boolean;
    locale: Locale;
    onSetView: (v: PlannerView) => void;
    onSetLaneAxis: (g: LaneAxis) => void;
    /** Absent: whoever looks cannot write the plan (`/api/performances/access`). */
    onCreate?: () => void;
    /** Absent: no space on screen publishes a calendar feed for them. */
    onFeed?: () => void;
    /** Candidate dates polls (Doodle/When2meet integrated). */
    onPolls?: () => void;
    /** «reading the marks» — the grammar key, one door for every view. */
    onReadMarks: () => void;
    onBlackout: () => void;
    /** Leave the Day for the drawing it was opened from (ADR-155). */
    onCloseDay: () => void;
    /** The Board's pan, with its dial (CalNav says why only there). */
    onStepBack: (shift?: boolean) => void;
    onStepNext: (shift?: boolean) => void;
    /** A drawing's own act after its words (the Agenda's «Plegar» / «Abrir», ADR-332 § 5)… */
    aside?: Snippet;
    /** …ending where the drawing's column ends on a desk (a CSS length), not at the page's edge. */
    asideEnd?: string;
  }

  /** The order the design fixes, and the order the keys follow: three
      drawings of the same rows (ADR-209). The Day is not a word of the row
      (ADR-155): it is the lens on one day, opened from a day of any drawing. */
  const VIEW_ORDER = ['agenda', 'month', 'board'] as const;

  let {
    view,
    views = true,
    laneAxis,
    canBlackout,
    locale,
    onSetView,
    onSetLaneAxis,
    onCreate,
    onFeed,
    onPolls,
    onReadMarks,
    onBlackout,
    onCloseDay,
    onStepBack,
    onStepNext,
    aside,
    asideEnd,
  }: Props = $props();

</script>

<!-- THE ROW OF VIEWS (ADR-095 § «El encabezado: el título es la fecha»).

     Three bands, three scales, three jobs: the WINDOW is the answer (29px
     serif, up with the title), the VIEW is the drawing (21px serif, full ink),
     and the META is the machine (9.5px mono). The view word keeps A STEP over
     its siblings — knowing which drawing you are in at a glance is worth one
     — and it does not need to be the title to have it.

     THE ORDER NEVER CHANGES WITH THE STATE: Agenda · Month · Board, the
     same order as the keys 1 2 3 (ADR-209: three drawings, no portada). The
     Day is a lens, not a fourth word (ADR-155): while you are in it, it is
     the lit word at the end of the row, with the × that closes it.

     And the dial is METADATA and looks like it: mono, in this row, right
     behind the last view word, with ONE word of grammar — `Board by scope
     person`. `by` is a preposition, so the row reads as a SENTENCE instead
     of a form. It was a label («Group by») on a row of its own, which is
     what made nine states of the board look like nine views. Two values now,
     not three (ADR-094): workspace and project were both «a thing you
     booked», and the scope bar already owns how many of those you see. -->
{#snippet viewWords()}
  <div
    class="cal__views"
    class:cal__views--calm={!views}
    class:cal__views--lens={view === 'day' || view === 'season'}
    role="group"
    aria-label={t('planner.view_label', locale)}
    data-help-step="planner-views"
  >
    {#each views ? VIEW_ORDER : [] as v (v)}
      <button
        type="button"
        class="cal__view hit"
        class:cal__view--on={view === v}
        class:cal__view--board={v === 'board'}
        aria-pressed={view === v}
        onclick={() => onSetView(v)}>{t(`planner.view_${v}`, locale)}</button
      >
    {/each}
    {#if view === 'day' || view === 'season'}
      <span class="cal__lens">
        <!-- On a phone the zoom's way out is «‹ Back», top left, as on every
             page (ADR-248); the × stays for a desktop's row of views. -->
        <button type="button" class="cal__lens-back" data-testid="day-back" onclick={onCloseDay}
          >{t('ui.back', locale)}</button
        >
        <span class="cal__lens-word" aria-current="page"
          >{t(view === 'season' ? 'planner.view_season' : 'planner.view_day', locale)}</span
        >
        <button
          type="button"
          class="cal__lens-close hit"
          aria-label={t(view === 'season' ? 'planner.season_close' : 'planner.day_close', locale)}
          title={t(view === 'season' ? 'planner.season_close' : 'planner.day_close', locale)}
          onclick={onCloseDay}>×</button
        >
      </span>
    {/if}
  </div>
{/snippet}

<div class="cal__toolbar">
  <!-- THE VIEW WORDS OPEN THE ROW, in all five drawings (ADR-136). The
       window's controls went up beside the title they move, so nothing here
       is reserved for a drawing that has no window: the Season's row starts
       where every other row starts. -->
  {#if aside}
    <!-- The drawing's own act keeps to its words and to its column (revisión 220, M7). -->
    <div class="cal__lead" style:--cal-lead={asideEnd}>
      {@render viewWords()}
      <span class="cal__aside">{@render aside()}</span>
    </div>
  {:else}
    {@render viewWords()}
  {/if}

  {#if view === 'board'}
    <span class="cal__dial">
      <span class="cal__dial-by">{t('planner.lanes_label', locale)}</span>
      {#each ['scope', 'person'] as const as g (g)}
        <button
          type="button"
          class="cal__dial-v hit"
          class:cal__dial-v--on={laneAxis === g}
          aria-pressed={laneAxis === g}
          onclick={() => onSetLaneAxis(g)}>{t(`planner.lanes_${g}`, locale)}</button
        >
      {/each}
      <span class="cal__pan"><CalNav view="board" {locale} {onStepBack} {onStepNext} /></span>
    </span>
  {/if}

  <div class="cal__spacer"></div>

  <!-- `＋ date` writes; everything else in this row reads. Outlined since S5
       (ADR-282): the one filled button is the frame's «+». It says WHAT it makes — a bare `+` in a planner is the
       one glyph that could mean anything the app can create — and it sits at
       the row's own height, because a control that outgrows its band starts
       announcing itself instead of waiting to be used. -->
  {#if onCreate}
    <!-- On a phone the word is not drawn (the row holds the views and the two
         acts, ADR-145 fase 2); it is still the button's name, heard. -->
    <button type="button" class="cal__add hit" onclick={onCreate}
      >＋ <span class="cal__add-word" aria-hidden="true">{t('planner.date_word', locale)}</span><span
        class="visually-hidden">{t('planner.date_word', locale)}</span
      ></button
    >
  {/if}
  <Menu
    align="end"
    triggerClass="cal__kebab hit"
    label={t('planner.more', locale)}
    items={[
      ...(onPolls ? [{ label: t('poll.menu_entry', locale), onclick: onPolls }] : []),
      { label: t('planner.read_marks', locale), onclick: onReadMarks },
      ...(onFeed ? [{ label: t('planner.feed', locale), onclick: onFeed }] : []),
      ...(canBlackout
        ? [
            {
              label: t('planner.blackout_menu', locale),
              onclick: onBlackout,
            },
          ]
        : []),
    ]}
  >
    {#snippet trigger()}⋯{/snippet}
  </Menu>
</div>

<style>
  @layer components {
    /* A finger's target on touch (móvil #5): 28px squares and 17px words
       were under half of it. The target reaches past them (`.hit`,
       base.css); the squares and the words keep the row's height. */
    /* ── BAND 2 · the view, 21px serif, full ink ────────────────────── */
    .cal__views {
      display: flex;
      align-items: baseline;
      gap: var(--space-m);
      /* …so the dial beside it has a baseline to meet. */
      align-self: baseline;
    }
    .cal__view {
      border: 0;
      background: none;
      padding: 0;
      cursor: pointer;
      font-family: var(--font-display);
      /* THE LIT WORD KEEPS A STEP OVER ITS SISTERS (Marco, 16-11: «me
         gustaba que fueran más pequeñas cuando no estaban seleccionadas»):
         the others at the body's step, the lit one at the view band's, in
         ink and underlined as the drawing of 16-11 has it. */
      font-size: var(--text-m);
      font-weight: 400;
      line-height: 1.1;
      color: var(--text-faint);
      border-block-end: var(--line-thin) solid transparent;
      transition:
        color var(--duration-fast),
        font-size var(--duration-fast);
    }
    /* The Board is not offered on a phone (ADR-231, `boardOffPhone`). */
    @media (max-width: 47.999rem) {
      .cal__view--board {
        display: none;
      }
    }
    .cal__view:hover {
      color: var(--text-muted);
    }
    .cal__view--on {
      font-size: var(--text-l);
      color: var(--text-color);
      border-block-end-color: var(--text-color);
    }
    /* THE DAY IS THE LIT WORD while you are in it, in the lit word's own
       size and ink, and its × is the dial's quiet voice: a way out, not a
       sixth control. */
    .cal__lens {
      display: inline-flex;
      align-items: baseline;
      gap: var(--space-xs);
    }
    .cal__lens-word {
      font-family: var(--font-display);
      font-size: var(--text-l);
      line-height: 1.1;
      color: var(--text-color);
    }
    .cal__lens-close {
      border: 0;
      background: none;
      padding: 0;
      cursor: pointer;
      font-size: var(--text-s);
      line-height: 1;
      color: var(--text-faint);
    }
    .cal__lens-close:hover {
      color: var(--text-color);
    }
    .cal__lens-back {
      display: none;
    }
    @media (max-width: 47.999rem) {
      .cal__lens {
        align-items: center;
        gap: var(--space-m);
      }
      .cal__lens-back {
        display: inline-flex;
        align-items: center;
        min-block-size: var(--touch-target);
        padding: 0;
        border: 0;
        background: none;
        color: var(--text-color);
        font: inherit;
        font-size: var(--text-m);
        cursor: pointer;
      }
      .cal__lens-close {
        display: none;
      }
    }

    /* ── the dial · metadata, and it looks like it ───────────────────── */
    /* ONE SENTENCE, ON ONE BASELINE. The dial was centred on the row while
       the view words sat on their own baseline, so a 9.5px mono phrase
       floated in the middle of a 21px serif line — two objects on one row
       instead of `Board by workspace project person` read straight through.
       And it stood `--space-m` away from the last word, which is the gap
       BETWEEN the four view words: the dial is not a fifth view, so it must
       be nearer than they are to each other, not the same distance — and
       nearer than a word space, because `Board by …` is one phrase and the
       four words are a list. */
    .cal__dial {
      display: inline-flex;
      align-items: baseline;
      gap: var(--space-xs);
      /* THE TOOLBAR'S OWN GAP IS CANCELLED FIRST. `.cal__toolbar` puts
         `--space-s` between every child, so a margin here ADDS to it — the
         dial ended up 17px from the last word against the 18px that separates
         the words themselves, which is the one distance it must not have.
         Subtracting the row's gap makes this declaration the whole answer:
         the phrase closes at `--space-xs`, a third of the list's spacing. */
      margin-inline-start: calc(var(--space-xs) - var(--space-s));
      align-self: baseline;
    }
    /* The Board's ‹ ›: metadata's neighbours, not the title's. */
    .cal__pan {
      display: inline-flex;
      gap: var(--space-2xs);
      margin-inline-start: var(--space-s);
      align-self: center;
    }
    .cal__dial-by,
    .cal__dial-v {
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      letter-spacing: var(--tracking-l);
      text-transform: uppercase;
      color: var(--text-faint);
    }
    .cal__dial-v {
      border: 0;
      background: none;
      padding: 0;
      cursor: pointer;
    }
    .cal__dial-v:hover {
      color: var(--text-muted);
    }
    /* Full ink, a rule, and HALF A POINT of size. One point more and a mono
       word in caps stops reading as the same list — it is a qualifier, not a
       title. */
    .cal__dial-v--on {
      font-size: var(--text-xs);
      color: var(--text-color);
      border-block-end: var(--line-hairline) solid var(--text-color);
    }
    /* Toolbar: ‹ month › · today · [projection] · [lanes] · + · ⋯ */
    /* ── THE BAR DOES NOT LIVE IN THE DOCUMENT (2026-08-03) ──────────────
       On a diary of months, changing the drawing meant scrolling back to
       wherever this row had gone — and the head of the book used to load
       history as you approached it, so the journey grew while you made it.
       These controls are chrome, not content: they stick under the shell's
       top bar and are simply always there. Translucency + blur is the
       shell's own voice for a stuck band (.shell__top, .shell__address). */
    .cal__toolbar {
      display: flex;
      align-items: center;
      gap: var(--space-s);
      flex-wrap: wrap;
      position: sticky;
      inset-block-start: var(--header-height);
      z-index: calc(var(--z-sticky) - 1);
      background: color-mix(in oklch, var(--bg) 88%, transparent);
      backdrop-filter: blur(8px);
      padding-block: var(--space-2xs);
      container-type: scroll-state;
    }
    /* The hairline only WHEN stuck — at rest it would draw a rule the
       three-band head does not have. `scroll-state` is a progressive
       enhancement: without it the blur stays the only seam. */
    .cal__toolbar::after {
      content: '';
      position: absolute;
      inset-inline: 0;
      inset-block-end: 0;
      block-size: var(--line-hairline);
      background: var(--border-color-light);
      opacity: 0;
      transition: opacity var(--transition);
    }
    @container scroll-state(stuck: block-start) {
      .cal__toolbar::after {
        opacity: 1;
      }
    }
    .cal__spacer {
      flex: 1;
    }
    /* The words and the drawing's own act, as wide as its column at most:
       the act ends where the column ends, the rest of the row is the spacer's. */
    .cal__lead {
      display: flex;
      /* The words keep the row's baseline, as when they stand alone. */
      align-items: baseline;
      align-self: baseline;
      gap: var(--space-m);
      flex: 1000 1 auto;
      max-inline-size: var(--cal-lead, none);
      min-inline-size: 0;
    }
    .cal__aside {
      display: flex;
      margin-inline-start: auto;
    }

    /* ── the two on the right, at the row's own height ────────────────
       They were the shared `Button` at size `s` — 44px tall next to a 28px
       arrow, so the loudest objects in the band were the two that do the
       least reading. Same 28px and the same 8px corner as the arrows: one
       row, one height. */
    .cal__add {
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
      block-size: var(--control-size-xs);
      padding-inline: var(--space-s);
      border: var(--line-hairline) solid var(--border-color-dark);
      border-radius: var(--radius);
      background: transparent;
      color: var(--text-color);
      font-size: var(--text-s);
      line-height: 1;
      cursor: pointer;
    }
    .cal__add-word {
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      letter-spacing: var(--tracking-l);
      text-transform: uppercase;
    }
    .cal__add:hover {
      border-color: var(--text-muted);
    }
    /* The kebab lives inside `Menu`, so it is reached through its
       `triggerClass` and scoped by this row rather than styled globally. */
    .cal__toolbar :global(.cal__kebab) {
      inline-size: var(--control-size-xs);
      block-size: var(--control-size-xs);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 0;
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius);
      background: var(--bg-ultra-light);
      color: var(--text-faint);
      font-size: var(--text-s);
      line-height: 1;
      cursor: pointer;
    }
    .cal__toolbar :global(.cal__kebab:hover) {
      color: var(--text-color);
      border-color: var(--text-faint);
    }


    /* Agrupa per (ADR-080 §8) — its own row under the toolbar, left-aligned. */

    /* Named projection toggle + Agrupa per — text tabs, active underlined
       (ADR-076: nunca un icono). Lighter than a pill: the word is the tab. */

    /* After the rules it bends, so it wins at their specificity. */
    @media (max-width: 47.999rem) {
      /* ONE ROW (ADR-145, fase 2): the words that name the drawing and the
         two acts share it, as on a desk. The acts were a row of their own,
         56 px over the grid for two buttons. The words take what the acts
         leave (`flex-basis: 0`, so they never push the acts to a second
         line) and sit closer than on a desk; the board's dial, the one thing
         that does not fit beside them, drops under the row. */
      .cal__views {
        flex: 1 1 0;
        min-inline-size: 0;
        gap: var(--space-s);
        align-self: center;
      }
      .cal__spacer {
        display: none;
      }
      .cal__lead {
        flex: 1 1 0;
        gap: var(--space-s);
        align-items: center;
        align-self: center;
      }
      /* IN THE DAY, THE WAY OUT IS THE ×, so on a phone the three drawings
         step aside (Marco, 2026-11-01, ADR-155): the row keeps «Día ×», and
         the words never fight the two acts for 349 px. */
      .cal__views--lens > .cal__view {
        display: none;
      }
      .cal__dial {
        order: 1;
        flex-basis: 100%;
        margin-inline-start: 0;
      }
      /* The words, «＋ FECHA» and «⋯» measured 373 px on a row of 349:
         the add keeps its ground and its ＋, in the kebab's square, and its
         word is heard (the button's name), not drawn. */
      .cal__add {
        inline-size: var(--control-size-xs);
        padding-inline: 0;
        justify-content: center;
      }
      .cal__add-word {
        display: none;
      }
    }
  }
</style>
