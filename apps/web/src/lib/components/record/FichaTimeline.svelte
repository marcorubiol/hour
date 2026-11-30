<script lang="ts" module>
  export type FichaTimelineKind = 'stage' | 'moment' | 'meal' | 'hotel' | 'free' | 'missing';

  export interface FichaTimelineRow {
    id: string;
    kind: FichaTimelineKind;
    /** Formatted hour (e.g. "9h30", "21h"), or empty for missing/all-day. */
    time: string;
    /** Primary word ("Furgoneta", "Carga y montaje", "Comida", "Función", "Hotel Sauce"). */
    main: string;
    /** Secondary muted detail ("Barcelona → Zaragoza · Conduce Bernat", "Le Bibent", "2 dobles · La sala"). */
    sub?: string | null;
    /** Faint trailing detail ("hasta 13h", "noche 1 de 2"). */
    tail?: string | null;
    past?: boolean;
    active?: boolean;
    /** Dotted ring (`○`) — signals something missing in its natural place. */
    missing?: boolean;
    /** Whether tapping this row opens its inline drawer (or triggers `onpick`). */
    interactive?: boolean;
    /** Optional direct click handler instead of opening a drawer (e.g. opening DepartureChooser or EatSheet). */
    onpick?: () => void;
    /** Optional `data-testid` on the row. */
    testid?: string;
  }
</script>

<script lang="ts">
  /**
   * FichaTimeline — the vertical schedule INSIDE the dark grown card.
   *
   * Matches Hoy Cards v4's timeline grammar verbatim (1px rail, 6px dot, 7px
   * active dot, dotted ring for missing facts, 3-ink scale on `--surface-focus`),
   * with strict 1-drawer-at-a-time inline editing.
   */
  import type { Snippet } from 'svelte';
  import { tick } from 'svelte';
  import { t, type Locale } from '$lib/i18n';

  interface Props {
    rows: readonly FichaTimelineRow[];
    /** Currently open row id (bindable so parents can open/close drawers). */
    openId?: string | null;
    /** Row id to open and scroll into view on initial mount (e.g. tapped from Hoy). */
    focusId?: string | null;
    /** Inline drawer content for the currently open row. */
    drawer?: Snippet<[FichaTimelineRow]>;
    /** Single "+ al día" action at the bottom of the timeline for editors. */
    onadd?: (() => void) | null;
    addOpen?: boolean;
    addDrawer?: Snippet;
    locale: Locale;
    testid?: string;
  }

  let {
    rows,
    openId = $bindable(null),
    focusId = null,
    drawer,
    onadd = null,
    addOpen = false,
    addDrawer,
    locale,
    testid = 'ficha-timeline',
  }: Props = $props();

  let listEl: HTMLOListElement | undefined = $state();
  let focusedOnce = '';

  $effect(() => {
    if (!focusId || focusId === focusedOnce) return;
    if (!rows.some((r) => r.id === focusId)) return;
    focusedOnce = focusId;
    openId = focusId;
    void tick().then(() => {
      const el = listEl?.querySelector<HTMLElement>(`[data-row-id="${CSS.escape(focusId)}"]`);
      el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
  });

  function toggle(row: FichaTimelineRow) {
    if (row.kind === 'free') return;
    if (row.onpick) {
      row.onpick();
      return;
    }
    if (row.interactive === false) return;
    openId = openId === row.id ? null : row.id;
  }
</script>

{#if rows.length > 0 || onadd}
  <div class="ftl" data-testid={testid}>
    {#if rows.length > 0}
      <ol class="ftl__list" bind:this={listEl}>
        {#each rows as row (row.id)}
          {@const isOpen = openId === row.id && Boolean(drawer)}
          {@const clickable = row.kind !== 'free' && (Boolean(row.onpick) || (row.interactive !== false && Boolean(drawer)))}
          <li
            class="ftl__item"
            class:ftl__item--past={row.past}
            class:ftl__item--active={row.active}
            class:ftl__item--free={row.kind === 'free'}
            class:ftl__item--missing={row.missing || row.kind === 'missing'}
            class:ftl__item--open={isOpen}
            data-row-id={row.id}
            data-testid={row.testid}
            aria-current={row.active ? 'time' : undefined}
          >
            <span class="ftl__rail" aria-hidden="true"></span>
            {#if clickable}
              <button
                type="button"
                class="ftl__row"
                aria-expanded={row.onpick ? undefined : isOpen}
                onclick={() => toggle(row)}
              >
                <span class="ftl__h">{row.time}</span>
                <span class="ftl__body">
                  <span class="ftl__main">{row.main}</span>{#if row.sub}{' '}<span class="ftl__sub">· {row.sub}</span>{/if}{#if row.tail}{' '}<span class="ftl__tail">{row.tail}</span>{/if}
                </span>
                <span class="ftl__chev" aria-hidden="true">{row.onpick ? '›' : isOpen ? '▴' : '▾'}</span>
              </button>
            {:else}
              <div class="ftl__row ftl__row--static">
                <span class="ftl__h">{row.time}</span>
                <span class="ftl__body">
                  <span class="ftl__main">{row.main}</span>{#if row.sub}{' '}<span class="ftl__sub">· {row.sub}</span>{/if}{#if row.tail}{' '}<span class="ftl__tail">{row.tail}</span>{/if}
                </span>
              </div>
            {/if}
            {#if isOpen && drawer}
              <div class="ftl__drawer" data-testid="ficha-timeline-drawer">
                {@render drawer(row)}
              </div>
            {/if}
          </li>
        {/each}
      </ol>
    {/if}
    {#if onadd}
      <div class="ftl__add-wrap">
        <button type="button" class="ftl__add" aria-expanded={addOpen} onclick={onadd} data-testid="ficha-timeline-add">
          {t('ficha.add_to_day', locale)}
        </button>
        {#if addOpen && addDrawer}
          <div class="ftl__drawer ftl__drawer--add" data-testid="ficha-timeline-add-drawer">
            {@render addDrawer()}
          </div>
        {/if}
      </div>
    {/if}
  </div>
{/if}

<style>
  @layer components {
    .ftl {
      display: grid;
      gap: var(--space-xs);
      margin-block-start: var(--space-xs);
      padding-block-start: var(--space-s);
      border-block-start: var(--line-hairline) solid var(--surface-focus-rule);
    }
    .ftl__list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
    }
    .ftl__item {
      position: relative;
      display: grid;
      grid-template-columns: var(--space-s) minmax(0, 1fr);
      column-gap: var(--space-xs);
    }
    .ftl__rail {
      position: relative;
      grid-row: 1 / span 2;
      grid-column: 1;
      display: flex;
      justify-content: center;
    }
    /* Continuous 1px vertical rail */
    .ftl__rail::before {
      content: '';
      position: absolute;
      inset-block: 0;
      inline-size: var(--line-hairline);
      background: var(--surface-focus-rule);
    }
    .ftl__item:first-child .ftl__rail::before {
      inset-block-start: var(--space-m);
    }
    .ftl__item:last-child .ftl__rail::before {
      inset-block-end: calc(100% - var(--space-m));
    }
    .ftl__item:only-child .ftl__rail::before {
      display: none;
    }
    /* Timeline dot */
    .ftl__rail::after {
      content: '';
      position: relative;
      z-index: 1;
      margin-block-start: calc(var(--space-m) - var(--ficha-dot) / 2);
      inline-size: var(--ficha-dot);
      block-size: var(--ficha-dot);
      border-radius: var(--radius-circle);
      background: var(--surface-focus-faint);
      flex: none;
    }
    .ftl__item--active .ftl__rail::after {
      margin-block-start: calc(var(--space-m) - var(--ficha-dot-active) / 2);
      inline-size: var(--ficha-dot-active);
      block-size: var(--ficha-dot-active);
      background: var(--surface-focus-ink);
    }
    .ftl__item--missing .ftl__rail::after {
      background: var(--surface-focus);
      border: var(--line-hairline) dashed var(--surface-focus-muted);
    }
    .ftl__item--free .ftl__rail::after {
      background: transparent;
      border: var(--line-hairline) solid var(--surface-focus-rule);
    }
    .ftl__item--past .ftl__rail::after {
      opacity: 0.45;
    }

    .ftl__row {
      grid-column: 2;
      appearance: none;
      display: grid;
      grid-template-columns: var(--ficha-time-col) minmax(0, 1fr) auto;
      align-items: baseline;
      gap: var(--space-xs);
      width: 100%;
      min-block-size: var(--touch-target);
      padding: var(--space-xs) var(--space-xs);
      margin-inline: calc(-1 * var(--space-xs));
      border: 0;
      border-radius: var(--btn-border-radius);
      background: transparent;
      color: var(--surface-focus-ink);
      font: inherit;
      font-size: var(--text-s);
      text-align: start;
      cursor: pointer;
      transition: background var(--transition);
    }
    .ftl__row--static {
      grid-template-columns: var(--ficha-time-col) minmax(0, 1fr);
      cursor: default;
    }
    @media (hover: hover) {
      button.ftl__row:hover {
        background: var(--surface-focus-row-hover);
      }
    }
    .ftl__item--open > .ftl__row {
      background: transparent;
    }
    .ftl__item--open > .ftl__row .ftl__chev {
      color: var(--surface-focus-ink);
    }
    .ftl__item--past > .ftl__row {
      opacity: 0.56;
    }
    .ftl__item--free > .ftl__row {
      color: var(--surface-focus-faint);
      min-block-size: var(--control-size-s);
    }
    .ftl__h {
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      font-variant-numeric: tabular-nums;
      color: var(--surface-focus-muted);
      white-space: nowrap;
    }
    .ftl__item--active .ftl__h {
      color: var(--surface-focus-ink);
      font-weight: 600;
    }
    .ftl__body {
      min-inline-size: 0;
      line-height: 1.35;
      overflow-wrap: anywhere;
    }
    .ftl__main {
      color: var(--surface-focus-ink);
      font-weight: 500;
    }
    .ftl__item--missing .ftl__main {
      color: var(--surface-focus-muted);
      font-weight: 400;
    }
    .ftl__item--free .ftl__main {
      color: var(--surface-focus-faint);
      font-weight: 400;
    }
    .ftl__sub {
      color: var(--surface-focus-muted);
    }
    .ftl__tail {
      color: var(--surface-focus-faint);
      font-size: var(--text-xs);
    }
    .ftl__chev {
      color: var(--surface-focus-faint);
      font-size: var(--text-xs);
      padding-inline-start: var(--space-2xs);
    }

    .ftl__drawer {
      grid-column: 2;
      margin-block: 0 var(--space-s);
      padding: var(--space-s);
      border: var(--line-hairline) solid var(--surface-focus-rule);
      border-radius: var(--radius-m);
      background: var(--surface-focus-act);
      color: var(--surface-focus-ink);
      display: grid;
      gap: var(--space-s);
      font-size: var(--text-s);
    }
    .ftl__drawer :global(input),
    .ftl__drawer :global(textarea),
    .ftl__drawer :global(select) {
      inline-size: 100%;
      box-sizing: border-box;
    }
    .ftl__drawer--add {
      margin-inline-start: calc(var(--space-s) + var(--space-xs));
    }
    .ftl__add-wrap {
      display: grid;
      gap: var(--space-xs);
    }
    .ftl__add {
      appearance: none;
      justify-self: start;
      margin-inline-start: calc(var(--space-s) + var(--space-xs));
      min-block-size: var(--control-size-s);
      padding: 0 var(--space-xs);
      margin-inline-end: 0;
      border: 0;
      border-radius: var(--btn-border-radius);
      background: transparent;
      color: var(--surface-focus-muted);
      font: inherit;
      font-size: var(--text-s);
      cursor: pointer;
    }
    .ftl__add:hover {
      background: var(--surface-focus-row-hover);
      color: var(--surface-focus-ink);
    }
  }
</style>
