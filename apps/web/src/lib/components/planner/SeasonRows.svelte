<script lang="ts">
  /**
   * Temporada en renglones por compañía (162, Marco 16-11).
   *
   * Twelve months of the season (starting at `workspace.season_start_month`,
   * September by default). Each month is a 31-day strip with one row per
   * company on its stage; day numbers run along the top (weekends in full
   * ink, today in red, every five days on a phone); the month heading opens
   * the Month view and any day square opens that day.
   */
  import IdentityMark from '$lib/components/IdentityMark.svelte';
  import { formatMonth } from '$lib/datetime';
  import { LOCALE_TAG, t, type Locale } from '$lib/i18n';
  import type { SeasonCell, SeasonMonthBlock, SeasonRowsModel } from '$lib/season-rows';

  interface Props {
    model: SeasonRowsModel;
    loading?: boolean;
    locale: Locale;
    onMonth: (ym: { year: number; month: number }) => void;
    onDay: (iso: string) => void;
  }

  let { model, loading = false, locale, onMonth, onDay }: Props = $props();

  const tag = $derived(LOCALE_TAG[locale]);

  function monthHeading(m: SeasonMonthBlock): string {
    const name = formatMonth(`${m.ym}-15`, tag);
    const cap = name.charAt(0).toUpperCase() + name.slice(1);
    return m.month === 1 || m === model.months[0] ? `${cap} ${m.year}` : cap;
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

  function cellTitle(companyName: string, iso: string, cell: SeasonCell | undefined): string {
    if (!cell) return `${companyName} · ${iso}`;
    const names = cell.labels.join(', ');
    return names ? `${companyName} · ${iso} · ${names}` : `${companyName} · ${iso}`;
  }
</script>

<div class="season" class:season--loading={loading} data-testid="planner-season">
  {#if model.companies.length === 0}
    <p class="season__empty">{t('planner.season_empty', locale)}</p>
  {:else}
    {#each model.months as m (m.ym)}
      {@const counts = monthCountText(m)}
      <section class="season__month" aria-label={monthHeading(m)} data-season-month={m.ym}>
        <header class="season__head">
          <button
            type="button"
            class="season__mbtn"
            onclick={() => onMonth({ year: m.year, month: m.month })}
          >
            {monthHeading(m)}
          </button>
          {#if counts}
            <span class="season__counts">{counts}</span>
          {/if}
        </header>

        <div class="season__grid">
          <div class="season__days" aria-hidden="true">
            <span class="season__corner"></span>
            {#each m.days as d (d.day)}
              <span
                class="season__dnum"
                class:season__dnum--wknd={d.isWeekend}
                class:season__dnum--today={d.isToday}
                class:season__dnum--phone={d.showOnPhone}
              >
                {d.day}
              </span>
            {/each}
            {#if m.daysCount < 31}
              {#each Array.from({ length: 31 - m.daysCount }) as _, idx (idx)}
                <span class="season__dnum season__dnum--pad"></span>
              {/each}
            {/if}
          </div>

          {#each m.rows as row (row.company.id)}
            <div class="season__row">
              <span class="season__co" title={row.company.name}>
                <IdentityMark mini space={{ name: row.company.name, mark: row.company.mark }} />
                <span class="season__coname">{row.company.name}</span>
              </span>

              {#each m.days as d (d.day)}
                {@const cell = row.cells.get(d.day)}
                <button
                  type="button"
                  class="season__cell"
                  class:season__cell--wknd={d.isWeekend}
                  class:season__cell--today={d.isToday}
                  class:season__cell--confirmed={cell?.kind === 'confirmed'}
                  class:season__cell--option={cell?.kind === 'option'}
                  class:season__cell--other={cell?.kind === 'other'}
                  title={cellTitle(row.company.name, d.iso, cell)}
                  aria-label={cellTitle(row.company.name, d.iso, cell)}
                  onclick={() => onDay(d.iso)}
                >
                  {#if cell}
                    <span class="season__mark" aria-hidden="true"></span>
                  {/if}
                </button>
              {/each}

              {#if m.daysCount < 31}
                {#each Array.from({ length: 31 - m.daysCount }) as _, idx (idx)}
                  <span class="season__cell season__cell--pad" aria-hidden="true"></span>
                {/each}
              {/if}
            </div>
          {/each}
        </div>
      </section>
    {/each}
  {/if}
</div>

<style>
  @layer components {
    .season {
      display: flex;
      flex-direction: column;
      gap: var(--space-l);
      padding-block: var(--space-s) var(--space-xl);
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

    .season__month {
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
    }

    .season__head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: var(--space-s);
      padding-block-end: var(--space-2xs);
      border-block-end: var(--line-hairline) solid var(--border-color-light);
    }

    .season__mbtn {
      border: 0;
      padding: 0;
      background: none;
      font-family: var(--font-display);
      font-size: var(--text-m);
      font-weight: 400;
      color: var(--text-color);
      cursor: pointer;
    }

    .season__mbtn:hover {
      color: var(--text-muted);
    }

    .season__counts {
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      color: var(--text-muted);
      font-variant-numeric: tabular-nums;
    }

    .season__grid {
      display: flex;
      flex-direction: column;
      gap: var(--space-2xs);
    }

    .season__days,
    .season__row {
      display: grid;
      grid-template-columns: minmax(7.5rem, 9rem) repeat(31, minmax(0, 1fr));
      align-items: center;
      gap: var(--line-hairline);
    }

    .season__dnum {
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      line-height: 1.2;
      text-align: center;
      color: var(--text-faint);
      font-variant-numeric: tabular-nums;
      user-select: none;
    }

    .season__dnum--wknd {
      color: var(--text-color);
      font-weight: 600;
    }

    .season__dnum--today {
      color: var(--signal-error-strong);
      font-weight: 700;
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

    .season__cell {
      /* A company has no hue (ADR-324): its days are marked in ink. */
      --cell-accent: color-mix(in oklch, var(--text-color) 62%, transparent);
      display: flex;
      align-items: center;
      justify-content: center;
      block-size: 1.35rem;
      padding: 0;
      border: 0;
      border-radius: var(--radius-s);
      background: transparent;
      cursor: pointer;
      transition: background var(--duration-fast);
    }

    .season__cell--wknd {
      background: var(--month-alt-ground);
    }

    .season__cell--today {
      box-shadow: inset 0 0 0 var(--line-hairline) var(--signal-error-strong);
    }

    .season__cell:hover {
      background: var(--bg-hover);
    }

    .season__cell--pad {
      cursor: default;
      pointer-events: none;
    }

    .season__mark {
      display: block;
      inline-size: 72%;
      block-size: 0.55rem;
      border-radius: var(--radius-s);
    }

    .season__cell--confirmed .season__mark {
      background: var(--cell-accent);
    }

    .season__cell--option .season__mark {
      background: transparent;
      border: var(--line-thin) dashed var(--cell-accent);
    }

    .season__cell--other .season__mark {
      inline-size: var(--dot-s);
      block-size: var(--dot-s);
      border-radius: var(--radius-round);
      background: color-mix(in oklch, var(--cell-accent) 55%, transparent);
    }

    @media (max-width: 47.999rem) {
      .season__days,
      .season__row {
        grid-template-columns: 1.75rem repeat(31, minmax(0, 1fr));
      }

      .season__coname {
        display: none;
      }

      .season__dnum:not(.season__dnum--phone) {
        visibility: hidden;
      }

      .season__cell {
        block-size: 1.15rem;
      }

      .season__mark {
        inline-size: 80%;
        block-size: 0.45rem;
      }
    }
  }
</style>
