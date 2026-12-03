<script lang="ts">
  /**
   * Temporada como año — doce tiras (221, ADR-332 § 7).
   *
   * Twelve months of the season in one glance: one day-number row across the
   * top for the whole year (1, 5, 10… on a phone), the month label on the left
   * in the display serif (current month a step heavier), and 31 day columns.
   * With one company, each month is a single strip fitting all twelve months on
   * one phone screen; with several companies, each month stacks one row per
   * company with its stage (`IdentityMark`). Desktop shows month counts on the
   * right. Today uses the focus surface (red is clash only, rule 20); past
   * months and earlier days dim; tours draw a sunk continuous tray, closed
   * days use the shared diagonal hatch, and clashes carry `--signal-clash`
   * with `--signal-clash-style`.
   */
  import IdentityMark from '$lib/components/IdentityMark.svelte';
  import { formatDay, formatMonth } from '$lib/datetime';
  import { LOCALE_TAG, t, type Locale } from '$lib/i18n';
  import type {
    SeasonCell,
    SeasonCompanyRow,
    SeasonMonthBlock,
    SeasonRowsModel,
  } from '$lib/season-rows';

  interface Props {
    model: SeasonRowsModel;
    loading?: boolean;
    locale: Locale;
    onMonth: (ym: { year: number; month: number }) => void;
    onDay: (iso: string) => void;
  }

  let { model, loading = false, locale, onMonth, onDay }: Props = $props();

  const DAY_NUMS = Array.from({ length: 31 }, (_, i) => i + 1);
  const tag = $derived(LOCALE_TAG[locale]);
  const singleCompany = $derived(model.companies.length === 1);

  function monthLabelLong(m: SeasonMonthBlock): string {
    const name = formatMonth(`${m.ym}-15`, tag);
    return name.charAt(0).toUpperCase() + name.slice(1);
  }

  function monthLabelShort(m: SeasonMonthBlock): string {
    return formatMonth(`${m.ym}-15`, tag, 'short');
  }

  function monthHeading(m: SeasonMonthBlock): string {
    return `${monthLabelLong(m)} ${m.year}`;
  }

  function monthCountText(m: SeasonMonthBlock): string {
    const parts: string[] = [];
    if (m.confirmed > 0) {
      parts.push(
        `${m.confirmed} ${t(m.confirmed === 1 ? 'planner.stat_confirmed_one' : 'planner.stat_confirmed', locale)}`,
      );
    }
    if (m.options > 0) {
      parts.push(
        `${m.options} ${t(m.options === 1 ? 'planner.stat_holds_one' : 'planner.stat_holds', locale)}`,
      );
    }
    return parts.join(' · ');
  }

  function cellTitle(
    companyName: string,
    iso: string,
    cell: SeasonCell | undefined,
    flags: { tour: boolean; closed: boolean; clash: boolean },
  ): string {
    const parts = [companyName, formatDay(iso, { locale: tag, today: model.todayIso })];
    if (flags.clash) parts.push(t('planner.season_clash_one', locale));
    if (flags.closed) parts.push(t('planner.bar_closed', locale));
    if (flags.tour) parts.push(t('planner.bar_tour', locale));
    const names = cell?.labels.join(', ');
    if (names) parts.push(names);
    return parts.join(' · ');
  }
</script>

{#snippet dayCells(m: SeasonMonthBlock, row: SeasonCompanyRow)}
  {#each m.days as d (d.day)}
    {@const cell = row.cells.get(d.day)}
    {@const tour = row.tour.get(d.day)}
    {@const isClosed = row.closed.has(d.day)}
    {@const hasClash = row.clashes.has(d.day)}
    {@const label = cellTitle(row.company.name, d.iso, cell, {
      tour: Boolean(tour),
      closed: isClosed,
      clash: hasClash,
    })}
    <button
      type="button"
      class="season__cell"
      class:season__cell--wknd={d.isWeekend}
      class:season__cell--past={d.isPast}
      class:season__cell--today={d.isToday}
      class:season__cell--tour={Boolean(tour)}
      class:season__cell--tour-start={tour?.start}
      class:season__cell--tour-end={tour?.end}
      class:season__cell--closed={isClosed}
      class:season__cell--clash={hasClash}
      class:season__cell--confirmed={cell?.kind === 'confirmed'}
      class:season__cell--option={cell?.kind === 'option'}
      class:season__cell--other={cell?.kind === 'other'}
      title={label}
      aria-label={label}
      data-day={d.iso}
      data-company={row.company.id}
      onclick={() => onDay(d.iso)}
    >
      {#if cell || hasClash}
        <span class="season__mark" aria-hidden="true"></span>
      {/if}
    </button>
  {/each}

  {#if m.daysCount < 31}
    {#each Array.from({ length: 31 - m.daysCount }) as _, idx (idx)}
      <span class="season__cell season__cell--pad" aria-hidden="true"></span>
    {/each}
  {/if}
{/snippet}

<div
  class="season"
  class:season--loading={loading}
  class:season--multi={!singleCompany}
  data-testid="planner-season"
>
  {#if model.companies.length === 0}
    <p class="season__empty">{t('planner.season_empty', locale)}</p>
  {:else}
    <div class="season__days" aria-hidden="true">
      <span class="season__corner"></span>
      {#if !singleCompany}
        <span class="season__corner"></span>
      {/if}
      {#each DAY_NUMS as day (day)}
        <span class="season__dnum" class:season__dnum--phone={day === 1 || day % 5 === 0}>
          {day}
        </span>
      {/each}
      <span class="season__counts-head"></span>
    </div>

    {#each model.months as m (m.ym)}
      {@const counts = monthCountText(m)}
      <section
        class="season__month"
        class:season__month--past={m.isPast}
        class:season__month--current={m.isCurrent}
        aria-label={monthHeading(m)}
        data-season-month={m.ym}
      >
        {#if singleCompany}
          {@const row = m.rows[0]}
          <div class="season__strip">
            <button
              type="button"
              class="season__mbtn"
              title={monthHeading(m)}
              aria-label={monthHeading(m)}
              onclick={() => onMonth({ year: m.year, month: m.month })}
            >
              <span class="season__mfull" aria-hidden="true">{monthLabelLong(m)}</span>
              <span class="season__mshort" aria-hidden="true">{monthLabelShort(m)}</span>
            </button>

            {@render dayCells(m, row)}

            <span class="season__counts">{counts}</span>
          </div>
        {:else}
          <div class="season__group">
            <button
              type="button"
              class="season__mbtn season__mbtn--group"
              title={monthHeading(m)}
              aria-label={monthHeading(m)}
              onclick={() => onMonth({ year: m.year, month: m.month })}
            >
              <span class="season__mfull" aria-hidden="true">{monthLabelLong(m)}</span>
              <span class="season__mshort" aria-hidden="true">{monthLabelShort(m)}</span>
            </button>

            <div class="season__rows">
              {#each m.rows as row (row.company.id)}
                <div class="season__row">
                  <span class="season__co" title={row.company.name}>
                    <IdentityMark mini space={{ name: row.company.name, mark: row.company.mark }} />
                    <span class="season__coname">{row.company.name}</span>
                  </span>

                  {@render dayCells(m, row)}
                </div>
              {/each}
            </div>

            <span class="season__counts season__counts--group">{counts}</span>
          </div>
        {/if}
      </section>
    {/each}
  {/if}
</div>

<style>
  @layer components {
    .season {
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
      padding-block: var(--space-xs) var(--space-s);
      transition: opacity var(--transition);
    }

    .season--loading {
      opacity: 0.65;
    }

    .season__empty {
      margin: 0;
      padding-block: var(--space-l);
      font-size: var(--text-s);
      color: var(--text-muted);
    }

    .season__days,
    .season__strip {
      display: grid;
      grid-template-columns: var(--season-month-col) repeat(31, minmax(0, 1fr)) var(--season-counts-col);
      align-items: center;
    }

    .season--multi .season__days,
    .season__group {
      display: grid;
      grid-template-columns: var(--season-month-col) [rows-start] var(--season-co-col) repeat(31, minmax(0, 1fr)) [rows-end] var(--season-counts-col);
      align-items: center;
    }

    .season__days {
      padding-block-end: var(--space-2xs);
      font-size: var(--text-2xs);
    }

    .season__dnum {
      display: flex;
      justify-content: center;
      font-family: var(--font-mono);
      font-size: 1em;
      line-height: 1.2;
      color: var(--text-faint);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      user-select: none;
    }

    .season__month {
      min-inline-size: 0;
      padding: 0;
    }

    /* The past dims piece by piece, never the block: a clash stays in full
       (ADR-332 § 6) and so does whatever holds the keyboard focus. */
    .season__month--past :is(.season__mbtn, .season__co, .season__counts, .season__cell):not(.season__cell--clash):not(:focus-visible),
    .season__cell--past:not(.season__cell--clash):not(:focus-visible) {
      opacity: var(--season-past-opacity);
    }

    .season--multi {
      gap: var(--space-2xs);
    }

    .season--multi .season__month + .season__month {
      padding-block-start: var(--space-2xs);
      border-block-start: var(--line-hairline) solid var(--border-color-light);
    }

    .season__mbtn {
      display: inline-flex;
      align-items: center;
      justify-self: start;
      min-inline-size: 0;
      padding: 0;
      padding-inline-end: var(--space-xs);
      border: 0;
      background: none;
      font-family: var(--font-display);
      font-size: var(--text-m);
      font-weight: 400;
      line-height: 1.1;
      color: var(--text-muted);
      white-space: nowrap;
      cursor: pointer;
    }

    .season__mbtn:hover {
      color: var(--text-color);
    }

    .season__mbtn:focus-visible {
      outline: var(--focus-width) solid var(--focus-color);
      outline-offset: var(--focus-offset);
      border-radius: var(--radius-xs);
    }

    .season__month--current .season__mbtn {
      color: var(--text-color);
      font-weight: var(--today-weight);
    }

    .season__mshort {
      display: none;
    }

    .season__mbtn--group {
      grid-column: 1;
      align-self: center;
    }

    .season__rows {
      grid-column: rows;
      display: grid;
      /* Same-cascade fallback before subgrid. */
      grid-template-columns: var(--season-co-col) repeat(31, minmax(0, 1fr));
      grid-template-columns: subgrid;
      row-gap: var(--space-2xs);
      align-items: center;
    }

    .season__row {
      grid-column: 1 / -1;
      display: grid;
      grid-template-columns: var(--season-co-col) repeat(31, minmax(0, 1fr));
      grid-template-columns: subgrid;
      align-items: center;
    }

    .season__co {
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
      min-inline-size: 0;
      padding-inline-end: var(--space-xs);
    }

    .season__coname {
      font-size: var(--text-xs);
      color: var(--text-muted);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .season__counts {
      padding-inline-start: var(--space-s);
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      color: var(--text-muted);
      font-variant-numeric: tabular-nums;
      text-align: end;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .season__counts--group {
      grid-column: rows-end / -1;
      align-self: center;
    }

    .season__cell {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      inline-size: 100%;
      block-size: var(--season-cell-block);
      min-inline-size: 0;
      padding: 0;
      border: 0;
      background: transparent;
      cursor: pointer;
      transition: background var(--duration-fast);
    }

    .season--multi .season__cell {
      block-size: var(--season-cell-block-multi);
    }

    .season__cell--wknd:not(.season__cell--tour):not(.season__cell--closed):not(.season__cell--today) {
      background: var(--month-alt-ground);
    }

    .season__cell--tour:not(.season__cell--today):not(.season__cell--closed)::before {
      content: '';
      position: absolute;
      inset-block: var(--space-2xs);
      inset-inline: 0;
      background: var(--tour-tray);
    }

    .season__cell--tour-start:not(.season__cell--today):not(.season__cell--closed)::before {
      border-start-start-radius: var(--radius-l);
      border-end-start-radius: var(--radius-l);
    }

    .season__cell--tour-end:not(.season__cell--today):not(.season__cell--closed)::before {
      border-start-end-radius: var(--radius-l);
      border-end-end-radius: var(--radius-l);
    }

    .season__cell--closed:not(.season__cell--today) {
      background: var(--closed-hatch);
    }

    .season__cell:not(.season__cell--today):not(.season__cell--pad):hover {
      background: var(--bg-hover);
    }

    .season__cell--tour:not(.season__cell--today):not(.season__cell--closed):hover::before {
      background: var(--bg-hover);
    }

    .season__cell:focus-visible {
      z-index: 2;
      outline: var(--focus-width) solid var(--focus-color);
      outline-offset: calc(-1 * var(--line-hairline));
      border-radius: var(--radius-xs);
    }

    .season__cell--pad {
      cursor: default;
      pointer-events: none;
    }

    .season__mark {
      position: relative;
      z-index: var(--z-raised);
      display: block;
      box-sizing: border-box;
      inline-size: 74%;
      block-size: var(--season-mark-block);
      border-radius: var(--radius-xs);
    }

    .season--multi .season__mark {
      block-size: var(--season-mark-block-multi);
    }

    .season__cell--confirmed .season__mark {
      background: var(--season-mark-ink);
    }

    .season__cell--option .season__mark {
      background: transparent;
      border: var(--line-hairline) dashed var(--season-mark-ink);
    }

    .season__cell--other .season__mark {
      inline-size: var(--dot-s);
      block-size: var(--dot-s);
      border-radius: var(--radius-50);
      background: var(--season-mark-other);
    }

    /* Today: the one filled focus surface (ADR-332 § 7, rule 1 & rule 20). */
    .season__cell--today {
      background: var(--surface-focus);
      color: var(--surface-focus-ink);
      border-radius: var(--radius-s);
    }

    .season__cell--today.season__cell--confirmed .season__mark,
    .season__cell--today.season__cell--other .season__mark {
      background: var(--surface-focus-ink);
    }

    .season__cell--today.season__cell--option .season__mark {
      border-color: var(--surface-focus-ink);
    }

    /* Clash: red with its own ring and stroke style, never colour alone (rule 23). */
    .season__cell--clash {
      z-index: var(--z-raised);
    }

    .season__cell--clash .season__mark {
      outline: var(--line-thin) var(--signal-clash-style) var(--signal-clash);
      outline-offset: var(--line-thin);
    }

    .season__cell--clash.season__cell--confirmed .season__mark,
    .season__cell--clash.season__cell--other .season__mark {
      background: var(--signal-clash);
    }

    .season__cell--clash.season__cell--option .season__mark {
      border-color: var(--signal-clash);
    }

    .season__cell--clash:not(.season__cell--confirmed):not(.season__cell--option):not(.season__cell--other)
      .season__mark {
      inline-size: var(--dot-s);
      block-size: var(--dot-s);
      border-radius: var(--radius-50);
      background: var(--signal-clash);
    }

    @media (max-width: 47.999rem) {
      .season__days,
      .season__strip {
        grid-template-columns: var(--season-month-col) repeat(31, minmax(0, 1fr));
      }

      .season--multi .season__days,
      .season__group {
        grid-template-columns: var(--season-month-col) [rows-start] var(--season-co-col) repeat(31, minmax(0, 1fr)) [rows-end];
      }

      .season__dnum {
        font-size: 0.78em;
      }

      .season__dnum:not(.season__dnum--phone) {
        visibility: hidden;
      }

      .season__mfull,
      .season__coname,
      .season__counts,
      .season__counts-head {
        display: none;
      }

      .season__mshort {
        display: inline;
      }
    }
  }
</style>
