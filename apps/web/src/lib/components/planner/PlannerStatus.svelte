<script lang="ts">
  /**
   * THE STATUS LINE (ADR-209) · one line under the title: what to decide,
   * what clashes, and the count of what the drawing shows. It inherits the
   * two blocks of «Próximas semanas» that asked for something («Por decidir»
   * and «Choques»), folded into words that open what they name: the decide
   * word opens the page's DecisionBand (its one writer), the clash word the
   * list of clashes right here, each row a door to its day.
   *
   * The same line in the three drawings, above their bar. The count is the
   * drawing's own (`children`): each view says what it counts.
   */
  import type { Snippet } from 'svelte';
  import { t, type Locale } from '$lib/i18n';
  import { urgentClaim } from '$lib/signal.svelte';

  interface Props {
    locale: Locale;
    /** Null: nothing to decide, or the queue's feed is absent. */
    decide: { n: number; urgent: number } | null;
    decisionsOpen: boolean;
    onDecide: () => void;
    clashes: Array<{ key: string; day: string; when: string; body: string }>;
    clashesOpen: boolean;
    onClashes: () => void;
    onClashDay: (iso: string) => void;
    children?: Snippet;
  }

  let { locale, decide, decisionsOpen, onDecide, clashes, clashesOpen, onClashes, onClashDay, children }: Props =
    $props();

  // A call to make is amber only when one expires soon, and only if nothing
  // more urgent on screen holds the amber (S1, ADR-284); else it is ink.
  const urgent = urgentClaim(() => (decide && decide.urgent > 0 ? 0 : null));
</script>

<!-- ON A PHONE THE LINE IS ONLY FOR ASKS (ADR-231): with nothing to decide
     and no clash it is not drawn there; the count stays on a desktop. The
     same in the three drawings, so the bar under it does not jump. -->
<div class="pstat" data-help-step="planner-status">
  <p class="pstat__line">
    {#if decide}
      <button
        type="button"
        class="cal__stat pstat__ask pstat__ask--decide hit"
        class:pstat__ask--quiet={!urgent.holds}
        aria-expanded={decisionsOpen}
        aria-controls="cal-decisions"
        onclick={onDecide}
        >{t('planner.stat_decide', locale, { n: decide.n })}{#if decide.urgent > 0}{' · '}{decide.urgent === 1
            ? t('planner.stat_urgent_one', locale)
            : t('planner.stat_urgent', locale, { m: decide.urgent })}{/if}</button
      >
    {/if}
    {#if clashes.length > 0}
      <button
        type="button"
        class="cal__stat pstat__ask hit"
        aria-expanded={clashesOpen}
        aria-controls="cal-clashes"
        onclick={onClashes}
        >{clashes.length}
        {t(clashes.length === 1 ? 'planner.season_clash_one' : 'planner.season_clashes', locale)}</button
      >
    {/if}
    {@render children?.()}
  </p>
  {#if clashesOpen && clashes.length > 0}
    <div class="pstat__list" id="cal-clashes">
      {#each clashes as c (c.key)}
        <button type="button" class="pstat__row" onclick={() => onClashDay(c.day)}>
          <span class="pstat__when">{c.when}</span>
          <span class="pstat__what">{c.body}</span>
        </button>
      {/each}
    </div>
  {/if}
</div>

<style>
  @layer components {
    .pstat {
      display: grid;
      gap: var(--space-xs);
    }
    /* The window line's caption voice (the page's `.cal__meta`): mono, caps,
       the margin size, faint. The figures keep one step of ink. */
    .pstat__line {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: var(--space-2xs) var(--space-s);
      min-block-size: 1lh;
      margin: 0;
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      letter-spacing: var(--tracking-l);
      text-transform: uppercase;
      color: var(--text-faint);
    }
    .pstat__line :global(.cal__stat) {
      white-space: nowrap;
    }
    .pstat__line :global(.cal__stat--soft) {
      white-space: normal;
      min-inline-size: 0;
      overflow-wrap: anywhere;
    }
    .pstat__line :global(.cal__stat + .cal__stat)::before {
      content: '·';
      margin-inline-end: var(--space-s);
      color: var(--border-color-dark);
    }
    /* ON A PHONE THE LINE IS ONE LINE, AND IT SCROLLS (2026-11-18). The law
       is that the bar under it never moves between the three drawings
       (`planner-month.spec`), and a wrapping line broke it as soon as the
       Month had something to count: at 390 the asks fit on one line in the
       Agenda, the Month's census wrapped to three, and the bar jumped 211 →
       249 → 230 px from one tap to the next. The asks come first and stay in
       view; the census runs on to the right and fades at the edge. */
    @media (max-width: 47.999rem) {
      /* The quiet line stays on a phone too (20-11, ADR-239): hidden in one
         drawing and drawn in the other, it moved the bar between the Agenda
         and the Month (each reads its own window, so one had a clash the
         other did not). One line that never moves beats one line saved. */
      /* The scroll clips, so the line keeps a touch's reach of room around
         its asks (their 44px `::after`), given back by its margin: the bar
         under it does not move (revisión 219 § 9). */
      .pstat__line {
        flex-wrap: nowrap;
        overflow-x: auto;
        overflow-y: hidden;
        padding-block: calc((var(--touch-target) - 1lh) / 2);
        margin-block: calc((1lh - var(--touch-target)) / 2);
        overscroll-behavior-x: contain;
        scrollbar-width: none;
        mask-image: linear-gradient(to right, black calc(100% - 1.5rem), transparent);
      }
      .pstat__line::-webkit-scrollbar {
        display: none;
      }
      /* Each part keeps its width and the line scrolls: shrunk, the calm
         phrase ran under «ver todo» (S8, 28-11). */
      .pstat__line :global(.cal__stat) {
        flex: none;
      }
      .pstat__line :global(.cal__stat--soft) {
        white-space: nowrap;
      }
      /* In calm the line is a sentence and its way back (Neon B2): it wraps,
         whole, «ver todo →» in sight. No drawing words sit under it to jump. */
      .pstat__line:has(:global(.cal__stat--soft)) {
        flex-wrap: wrap;
        overflow: visible;
        mask-image: none;
      }
      .pstat__line:has(:global(.cal__stat--soft)) :global(.cal__stat--soft) {
        white-space: normal;
        flex: 1 1 100%;
      }
    }
    .pstat__line :global(.cal__stat b) {
      font-family: var(--font-mono);
      font-weight: 400;
      font-variant-numeric: tabular-nums;
      color: var(--text-muted);
      margin-inline-end: var(--space-2xs);
    }
    /* The two that ask for something, underlined because they open what
       they name: a clash in red, a call to make in amber (S1, ADR-284). */
    .pstat__ask {
      --ask: var(--signal-clash);
      --ask-strong: var(--signal-clash-strong);
      font: inherit;
      letter-spacing: inherit;
      text-transform: inherit;
      color: var(--ask);
      background: none;
      border: 0;
      border-block-end: var(--line-hairline) solid color-mix(in oklch, var(--ask) 40%, transparent);
      padding: 0;
      cursor: pointer;
    }
    .pstat__ask--decide {
      --ask: var(--signal-urgent);
      --ask-strong: var(--signal-urgent-strong);
    }
    .pstat__ask--quiet {
      --ask: var(--text-color);
      --ask-strong: var(--heading-color);
    }
    .pstat__ask:hover {
      color: var(--ask-strong);
      border-color: var(--ask);
    }
    .pstat__list {
      display: grid;
    }
    .pstat__row {
      display: grid;
      grid-template-columns: 6.8rem minmax(0, 1fr);
      gap: var(--space-s);
      padding-block: var(--space-xs);
      font: inherit;
      color: inherit;
      text-align: start;
      background: none;
      border: 0;
      border-block-end: var(--line-hairline) solid var(--border-color-light);
      cursor: pointer;
    }
    .pstat__row:hover .pstat__what {
      text-decoration: none;
    }
    .pstat__when {
      white-space: nowrap;
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      color: var(--text-muted);
    }
    .pstat__what {
      font-size: var(--text-s);
      min-inline-size: 0;
    }
  }
</style>
