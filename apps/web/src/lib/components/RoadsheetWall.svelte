<script lang="ts">
  /**
   * RoadsheetWall — the dressing-room screen (214): the public sheet's day
   * for a tablet on the stand, read by the whole company from two metres.
   *
   *   [the venue's clock, 18:30]         SIGUIENTE
   *   show · room, city                  Calentamiento 18h30
   *   AHORA prueba de sonido             en 50 min
   *   ─────────────────────────────────────────────
   *   2 paradas antes
   *   16h    Comida            (dim: gone by, the last as context)
   *   16h30  Prueba de sonido  (under way: bar and weight)
   *   18h30  Calentamiento     (next)
   *   ...
   *
   * Dark whatever the reader's mode (a dressing room is dim): the tokens are
   * scoped to `.wall-surface`, the page's own mode untouched. The screen is
   * kept on while it shows (`keepAwake`). It draws only what the sheet
   * already draws: the same points, the same words (`pointWord`), every hour
   * on the venue's clock. Which point is which is `wallView`'s, which rows fit
   * is `wallRows`'s.
   */

  import { onMount } from 'svelte';
  import { clockText } from '$lib/running-order';
  import { countdownParts, freshnessShown } from '$lib/ahora';
  import { passEyebrow } from '$lib/pass-read';
  import { dayKeyInTz } from '$lib/planner';
  import { dayLabel, formatClock, formatDay, viewerTimeZone } from '$lib/datetime';
  import { pointWord } from '$lib/roadsheet-day';
  import { glueUnits, msToNextMinute, wallDay, wallPast, wallRows, wallView } from '$lib/roadsheet-wall';
  import { keepAwake, wakeLockSupported, type AwakeState } from '$lib/wake-lock';
  import { LOCALE_TAG, t, type Locale } from '$lib/i18n';
  import type { Roadsheet } from '$lib/roadsheet';

  let {
    sheet,
    venueTz = null,
    locale,
    backHref = null,
    updatedAt = 0,
  }: {
    sheet: Roadsheet;
    venueTz?: string | null;
    locale: Locale;
    /** The sheet without `?pared=1`; null on the screen's own link, which has no sheet behind it (ADR-325). */
    backHref?: string | null;
    /** When the sheet was last read (TanStack's `dataUpdatedAt`). */
    updatedAt?: number;
  } = $props();

  const say = (key: string) => t(key, locale);
  let tz = $derived(venueTz || viewerTimeZone());

  /** The clock, turned on the minute and again whenever the screen comes back. */
  let now = $state(new Date());
  /** Whether the screen is held on; null until the browser has answered. */
  let awake = $state<AwakeState | null>(null);
  let online = $state(typeof navigator === 'undefined' ? true : navigator.onLine);
  let el = $state<HTMLElement | null>(null);

  onMount(() => {
    let timer: ReturnType<typeof setTimeout>;
    const turn = () => {
      now = new Date();
      clearTimeout(timer);
      timer = setTimeout(turn, msToNextMinute(now));
    };
    turn();
    const onVisible = () => {
      if (document.visibilityState === 'visible') turn();
    };
    const on = () => (online = true);
    const off = () => (online = false);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    const stop = wakeLockSupported() ? keepAwake({ onchange: (state) => (awake = state) }) : () => {};

    // The phone's bar takes the screen's dark too; given back on leaving.
    // (Opened from its address, `theme-init.js` already did it before paint.)
    const metas = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')];
    const before = metas.map((m) => m.content);
    const ground = el ? solid(getComputedStyle(el).backgroundColor) : null;
    if (ground) for (const m of metas) m.content = ground;
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
      stop();
      metas.forEach((m, i) => (m.content = before[i]!));
    };
  });

  let showDay = $derived(sheet.performed_at.slice(0, 10));
  let points = $derived(wallDay(sheet, tz));
  let view = $derived(wallView(points, now, tz, showDay));
  let rows = $derived(wallRows(view, points.length));
  let clock = $derived(/^(\d+)(\D)(\d+)$/.exec(formatClock(now, LOCALE_TAG[locale], tz)));
  let place = $derived([sheet.venue?.name ?? sheet.venue_name, sheet.venue?.city ?? sheet.city].filter(Boolean).join(', '));
  /** «Función · en 3 días» before the day; on it, the clock says enough. */
  let ahead = $derived(
    view.minutes === null && view.next !== null
      ? passEyebrow(t('perf.label', locale), dayKeyInTz(now.toISOString(), tz), sheet.performed_at, locale)
      : null,
  );
  /** Nothing under way: a line between what went and what is to come (review 8, rule 23). */
  let nowLineAt = $derived(view.current === null && view.started > 0 ? view.next : null);
  /** The lines the day takes: its rows, the folded line and the «now» line; the rows' size follows (review 7). */
  let rowLines = $derived(rows.shown.length + (rows.folded > 0 ? 1 : 0) + (nowLineAt !== null ? 1 : 0));
  /** The last read is old, or there is no network: said quietly at the foot (review 3). */
  let fresh = $derived.by(() => {
    if (!freshnessShown(updatedAt, now.getTime(), online)) return '';
    const iso = new Date(updatedAt).toISOString();
    const time = clockText(iso, tz);
    const d = dayKeyInTz(iso, tz);
    const sameDay = d === dayKeyInTz(now.toISOString(), tz);
    const day = formatDay(d, { locale: LOCALE_TAG[locale] });
    if (!online) return sameDay ? t('pocket.offline', locale, { time }) : t('pocket.offline_day', locale, { day, time });
    return sameDay ? t('ahora.fresh', locale, { time }) : t('ahora.fresh_day', locale, { day, time });
  });

  /** Every hour on the screen is the venue's, like its clock (review 10). */
  const hourOf = (iso: string) => clockText(iso, tz);
  const isShow = (i: number) => {
    const p = points[i]!;
    return p.of === 'moment' && p.key === 'start';
  };
  /** «hasta las 21h05»: a moment's written end (review 15). */
  const untilOf = (i: number) => {
    const p = points[i]!;
    return p.of === 'moment' && p.ends_at ? t('ahora.until', locale, { time: hourOf(p.ends_at) }) : null;
  };
  /** A time a «llego tarde» moved says what it was, as the sheet does (review 3). */
  const movedOf = (i: number) => {
    const p = points[i]!;
    return p.of === 'moment' && p.moved_from ? t('roadsheet.moved', locale, { before: hourOf(p.moved_from) }) : null;
  };
  /** A trip on another day than the show's says which (the sheet's rule). */
  const otherDay = (i: number) => {
    if (points[i]!.of !== 'stage') return null;
    const d = dayKeyInTz(points[i]!.at, tz);
    return d === showDay ? null : dayLabel(d, 'short', LOCALE_TAG[locale]);
  };

  /** A colour as the bar reads it: `oklch()` through a canvas pixel, so every browser takes it. */
  function solid(color: string): string | null {
    const ctx = document.createElement('canvas').getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
    return `rgb(${r} ${g} ${b})`;
  }

  function inWords(minutes: number): string {
    const { h, m } = countdownParts(minutes);
    return glueUnits(
      h === 0 ? t('ahora.in_min', locale, { m }) : m === 0 ? t('ahora.in_h', locale, { h }) : t('ahora.in_hm', locale, { h, m }),
    );
  }
</script>

<div class="wall wall-surface" bind:this={el} data-testid="roadsheet-wall">
  <header class="wall__head">
    <div class="wall__clock-block">
      <p class="wall__clock" data-testid="wall-clock">
        <time datetime={now.toISOString()}
          >{#if clock}{clock[1]}<span class="wall__sep">{clock[2]}</span>{clock[3]}{:else}{formatClock(now, LOCALE_TAG[locale], tz)}{/if}</time
        >
      </p>
      <h1 class="wall__title">{sheet.project?.name ?? sheet.title}{#if place}<span class="wall__place">{` · ${place}`}</span>{/if}</h1>
      {#if view.current !== null}
        <p class="wall__now" data-testid="wall-now">
          <span class="wall__label">{t('wall.now', locale)}</span>
          {pointWord(points[view.current]!, say)}
        </p>
      {/if}
    </div>

    <div class="wall__next-block" aria-live="polite">
      {#if view.next !== null}
        <p class="wall__label">{ahead ?? t('wall.next', locale)}</p>
        <p class="wall__next" data-testid="wall-next">
          {pointWord(points[view.next]!, say)}
          <span class="wall__next-hour">{hourOf(points[view.next]!.at)}</span>
        </p>
        {#if view.minutes !== null}
          <p class="wall__countdown" data-testid="wall-countdown">{inWords(view.minutes)}</p>
        {/if}
      {:else if points.length > 0}
        <p class="wall__next wall__next--done">{t('wall.done', locale)}</p>
      {:else}
        <p class="wall__next wall__next--done" data-testid="wall-empty">{t('planner.ro_empty', locale)}</p>
      {/if}
    </div>
  </header>

  {#if points.length > 0}
    <div class="wall__fit" style:--wall-rows={rowLines}>
    <ol class="wall__day" role="list" aria-label={t('pass.day_stops', locale)}>
      {#if rows.folded > 0}
        <li class="wall__folded" data-testid="wall-folded">
          {rows.folded === 1 ? t('wall.folded_one', locale) : t('wall.folded', locale, { n: rows.folded })}
        </li>
      {/if}
      {#each rows.shown as i (i)}
        {#if nowLineAt === i}<li class="wall__nowline" aria-hidden="true" data-testid="wall-nowline"></li>{/if}
        {@const p = points[i]!}
        <li
          class="wall__row"
          class:wall__row--past={wallPast(view, i)}
          class:wall__row--current={view.live.includes(i)}
          class:wall__row--show={isShow(i)}
          aria-current={i === view.current ? 'time' : undefined}
          data-testid="wall-row"
        >
          <span class="wall__hour">{hourOf(p.at)}</span>
          <span class="wall__what">
            <span class="wall__word">{pointWord(p, say)}</span>
            {#if otherDay(i)}<span class="wall__aside">{otherDay(i)}</span>{/if}
            {#if untilOf(i)}<span class="wall__aside">{untilOf(i)}</span>{/if}
            {#if movedOf(i)}<span class="wall__aside wall__aside--moved" data-testid="wall-moved">{movedOf(i)}</span>{/if}
          </span>
        </li>
      {/each}
    </ol>
    </div>
  {/if}

  <footer class="wall__foot">
    {#if fresh}<p class="wall__fresh" data-testid="wall-fresh">{fresh}</p>{/if}
    {#if awake === 'tap' || awake === 'denied'}
      <p class="wall__awake" data-testid="wall-awake">{t(awake === 'tap' ? 'wall.awake_tap' : 'wall.awake_denied', locale)}</p>
    {/if}
    {#if backHref}<a class="wall__back" href={backHref} data-testid="wall-back">{t('wall.back', locale)}</a>{/if}
  </footer>
</div>

<style>
  @layer components {
    .wall {
      display: flex;
      flex-direction: column;
      gap: var(--space-l);
      block-size: 100dvh;
      /* A tablet's notch and rounded corners keep their margin (review 15). */
      padding-block: max(var(--space-l), env(safe-area-inset-top)) max(var(--space-m), env(safe-area-inset-bottom));
      padding-inline: max(var(--space-l), env(safe-area-inset-left)) max(var(--space-l), env(safe-area-inset-right));
      font-variant-numeric: tabular-nums;
    }

    .wall__head {
      display: grid;
      gap: var(--space-l);
      align-items: start;
    }
    .wall__clock-block,
    .wall__next-block {
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
      min-inline-size: 0;
    }

    /* The one headline (rule 24): the clock, its colon a step quieter (rule 5). */
    .wall__clock {
      font-family: var(--font-display);
      font-size: var(--display-wall-clock);
      font-weight: 400;
      line-height: 1;
      letter-spacing: var(--tracking-xs);
    }
    .wall__sep {
      color: var(--text-faint);
    }

    .wall__title {
      font-family: var(--font-sans);
      font-size: var(--text-l);
      font-weight: 500;
      color: var(--text-color);
    }
    .wall__place {
      font-weight: 400;
      color: var(--text-muted);
    }

    .wall__label {
      font-family: var(--font-mono);
      font-size: var(--text-s);
      letter-spacing: var(--tracking-l);
      text-transform: uppercase;
      color: var(--text-muted);
    }

    .wall__now {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: var(--space-s);
      font-size: var(--wall-row);
      font-weight: 500;
    }

    /* The next thing: its word and its hour at one size (rule 6), the
       countdown a step under them. */
    .wall__next {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 0 var(--space-m);
      font-family: var(--font-display);
      font-size: var(--wall-lead);
      line-height: var(--display-line-height);
    }
    .wall__next-hour {
      color: var(--text-muted);
    }
    .wall__next--done {
      color: var(--text-muted);
    }
    .wall__countdown {
      font-size: var(--wall-row);
      line-height: var(--display-line-height);
      color: var(--text-muted);
    }

    /* The day: one row per point; what went by far back (the last of it
       as context), what is under way with its bar, the rest in full ink. */
    /* Nobody scrolls a screen on a stand (review 7): the day takes the height
       left under the head, and its rows shrink to fit it, from their size
       down to a floor still read from the door. */
    .wall__fit {
      flex: 1 1 0;
      min-block-size: 0;
      container-type: size;
      overflow-y: auto;
    }
    .wall__day {
      display: grid;
      grid-template-columns: var(--wall-hour) 1fr;
      column-gap: var(--space-l);
      align-content: start;
      font-size: clamp(var(--wall-row-floor), calc(100cqb / (var(--wall-rows) * var(--wall-row-lines))), var(--wall-row));
      line-height: var(--display-line-height);
      border-block-start: var(--line-hairline) solid var(--border-color-dark);
      padding-block-start: var(--space-s);
    }
    .wall__folded {
      grid-column: 1 / -1;
      padding-inline-start: calc(var(--space-s) + var(--line-bar));
      font-size: var(--text-s);
      color: var(--wall-past);
    }
    .wall__row {
      display: grid;
      grid-column: 1 / -1;
      grid-template-columns: subgrid;
      align-items: baseline;
      padding-block: var(--space-xs);
      padding-inline-start: var(--space-s);
      border-inline-start: var(--line-bar) solid transparent;
      color: var(--text-color);
    }
    .wall__hour {
      font-family: var(--font-mono);
      font-size: 0.8em;
    }
    .wall__what {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 0 var(--space-s);
      min-inline-size: 0;
    }
    .wall__aside {
      font-size: 0.6em;
      color: var(--text-muted);
    }
    .wall__aside--moved {
      font-style: italic;
    }
    /* The show: the day's one moment that is the work (the sheet's rule). */
    .wall__row--show .wall__word {
      font-family: var(--font-display);
    }
    .wall__row--show .wall__hour {
      font-weight: 600;
    }
    /* Gone by: far back, so what is still to come reads first from the door. */
    .wall__row--past,
    .wall__row--past .wall__aside {
      color: var(--wall-past);
    }
    .wall__row--current {
      border-inline-start-color: var(--text-color);
      font-weight: 500;
    }
    /* Nothing under way: where «now» falls, a hairline (not only a colour). */
    .wall__nowline {
      grid-column: 1 / -1;
      block-size: 0;
      margin-block: var(--space-xs);
      border-block-start: var(--line) solid var(--text-color);
    }

    .wall__foot {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: baseline;
      gap: var(--space-s) var(--space-l);
      margin-block-start: auto;
      font-size: var(--text-s);
      color: var(--text-muted);
    }
    .wall__back {
      margin-inline-start: auto;
      color: var(--text-muted);
    }

    /* A tablet on its side: the clock and the next thing side by side, the
       day under them. */
    @media (min-width: 48rem) and (orientation: landscape) {
      .wall__head {
        grid-template-columns: 1fr 1fr;
      }
    }
  }
</style>
