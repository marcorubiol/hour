<script lang="ts">
  /**
   * RoadsheetWall — the dressing-room screen (214): the public sheet's day
   * for a tablet on the stand, read by the whole company from two metres.
   *
   *   [the venue's clock, huge]          SIGUIENTE
   *   show · room, city                  Calentamiento 18h30
   *   AHORA prueba de sonido             en 50 min
   *   ─────────────────────────────────────────────
   *   10h    Carga            (dim: gone by)
   *   16h30  Prueba de sonido (under way)
   *   18h30  Calentamiento    (next)
   *   ...
   *
   * Dark whatever the reader's mode (a dressing room is dim), and the screen
   * kept on while it shows (`keepAwake`). It draws only what the sheet already
   * draws: the same points (`roadsheetDay`), the same words (`pointWord`),
   * on the venue's clock. Which point is which is `wallView`'s.
   */

  import { onMount } from 'svelte';
  import { clockText } from '$lib/running-order';
  import { countdownParts } from '$lib/ahora';
  import { passEyebrow } from '$lib/pass-read';
  import { dayKeyInTz } from '$lib/planner';
  import { dayLabel, viewerTimeZone } from '$lib/datetime';
  import { pointWord, roadsheetDay } from '$lib/roadsheet-day';
  import { wallPoints, wallView } from '$lib/roadsheet-wall';
  import { keepAwake, wakeLockSupported, type AwakeState } from '$lib/wake-lock';
  import { LOCALE_TAG, t, type Locale } from '$lib/i18n';
  import type { Roadsheet } from '$lib/roadsheet';

  let {
    sheet,
    venueTz = null,
    locale,
    backHref,
  }: {
    sheet: Roadsheet;
    venueTz?: string | null;
    locale: Locale;
    /** The sheet without `?pared=1`. */
    backHref: string;
  } = $props();

  const say = (key: string) => t(key, locale);
  let tz = $derived(venueTz || viewerTimeZone());

  /** The clock: minutes are what it shows, so a few seconds late is fine. */
  let now = $state(new Date());
  /** Whether the screen is held on; null until the browser has answered. */
  let awake = $state<AwakeState | null>(null);

  onMount(() => {
    const tick = setInterval(() => (now = new Date()), 5_000);
    // Dark whatever the reader picked: the mode is the page's, so it is
    // borrowed while the screen shows and given back on leaving.
    const root = document.documentElement;
    const mode = root.getAttribute('data-mode');
    root.setAttribute('data-mode', 'dark');
    const stop = wakeLockSupported() ? keepAwake({ onchange: (state) => (awake = state) }) : () => {};
    return () => {
      clearInterval(tick);
      stop();
      if (mode === null) root.removeAttribute('data-mode');
      else root.setAttribute('data-mode', mode);
    };
  });

  let showDay = $derived(sheet.performed_at.slice(0, 10));
  let points = $derived(wallPoints(roadsheetDay(sheet), showDay, tz));
  let view = $derived(wallView(points, now, tz));
  let clock = $derived(clockText(now.toISOString(), tz));
  let place = $derived([sheet.venue?.name ?? sheet.venue_name, sheet.venue?.city ?? sheet.city].filter(Boolean).join(', '));
  /** «Función · en 3 días» before the day; on it, the clock says enough. */
  let ahead = $derived(
    view.minutes === null && view.next !== null
      ? passEyebrow(t('perf.label', locale), dayKeyInTz(now.toISOString(), tz), sheet.performed_at, locale)
      : null,
  );

  const tzOf = (i: number) => {
    const p = points[i]!;
    return p.of === 'stage' ? p.tz || tz : tz;
  };
  const hourOf = (i: number) => clockText(points[i]!.at, tzOf(i));
  /** A trip on another day than the show's says which (the sheet's rule). */
  const otherDay = (i: number) => {
    if (points[i]!.of !== 'stage') return null;
    const d = dayKeyInTz(points[i]!.at, tzOf(i));
    return d === showDay ? null : dayLabel(d, 'short', LOCALE_TAG[locale]);
  };

  function inWords(minutes: number): string {
    const { h, m } = countdownParts(minutes);
    const s = h === 0 ? t('ahora.in_min', locale, { m }) : m === 0 ? t('ahora.in_h', locale, { h }) : t('ahora.in_hm', locale, { h, m });
    return s.replace(/ /g, '\u00a0');
  }
</script>

<div class="wall" data-testid="roadsheet-wall">
  <header class="wall__head">
    <div class="wall__clock-block">
      <p class="wall__clock" data-testid="wall-clock"><time datetime={now.toISOString()}>{clock}</time></p>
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
          <span class="wall__next-hour">{hourOf(view.next)}</span>
        </p>
        {#if view.minutes !== null}
          <p class="wall__countdown" data-testid="wall-countdown">{inWords(view.minutes)}</p>
        {/if}
      {:else if points.length > 0}
        <p class="wall__next wall__next--done">{t('wall.done', locale)}</p>
      {:else}
        <p class="wall__next wall__next--done">{t('planner.ro_empty', locale)}</p>
      {/if}
    </div>
  </header>

  {#if points.length > 0}
    <ol class="wall__day" role="list" aria-label={t('pass.day_stops', locale)}>
      {#each points as p, i (i)}
        <li
          class="wall__row"
          class:wall__row--past={i < view.past && i !== view.current}
          class:wall__row--current={i === view.current}
          aria-current={i === view.current ? 'time' : undefined}
          data-testid="wall-row"
        >
          <span class="wall__hour">{hourOf(i)}</span>
          <span class="wall__word">
            {pointWord(p, say)}
            {#if otherDay(i)}<span class="wall__other-day">{otherDay(i)}</span>{/if}
          </span>
        </li>
      {/each}
    </ol>
  {/if}

  <footer class="wall__foot">
    {#if awake === 'tap' || awake === 'denied'}
      <p class="wall__awake" data-testid="wall-awake">{t(awake === 'tap' ? 'wall.awake_tap' : 'wall.awake_denied', locale)}</p>
    {/if}
    <a class="wall__back" href={backHref} data-testid="wall-back">{t('wall.back', locale)}</a>
  </footer>
</div>

<style>
  @layer components {
    .wall {
      display: flex;
      flex-direction: column;
      gap: var(--space-xl);
      min-block-size: 100dvh;
      padding: var(--space-l) var(--space-l) var(--space-m);
      background: var(--bg);
      color: var(--text-color);
      font-variant-numeric: tabular-nums;
    }

    .wall__head {
      display: grid;
      gap: var(--space-l);
    }
    .wall__clock-block,
    .wall__next-block {
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
      min-inline-size: 0;
    }

    .wall__clock {
      font-family: var(--font-display);
      font-size: var(--display-wall-clock);
      font-weight: 400;
      line-height: 1;
      letter-spacing: var(--tracking-xs);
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
    }

    .wall__next {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 0 var(--space-m);
      font-family: var(--font-display);
      font-size: var(--display-wall-next) /* headline: read from two metres, the next thing is the clock's second voice (214) */;
      line-height: var(--display-line-height);
    }
    .wall__next-hour {
      color: var(--text-muted);
    }
    .wall__next--done {
      color: var(--text-muted);
    }
    .wall__countdown {
      font-family: var(--font-display);
      font-size: var(--display-wall-next) /* headline: read from two metres, the next thing is the clock's second voice (214) */;
      line-height: var(--display-line-height);
      color: var(--text-muted);
    }

    /* The day: one row per point, past ones faint, the one under way with
       its bar, the next one in full ink. */
    .wall__day {
      display: grid;
      grid-template-columns: var(--wall-hour) 1fr;
      column-gap: var(--space-l);
      align-content: start;
      font-size: var(--wall-row);
      line-height: var(--display-line-height);
      border-block-start: var(--line-hairline) solid var(--border-color-dark);
      padding-block-start: var(--space-m);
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
    .wall__other-day {
      font-size: 0.6em;
      color: var(--text-muted);
    }
    /* Gone by: far back, so what is still to come reads first from the door. */
    .wall__row--past {
      color: color-mix(in oklab, var(--text-faint), var(--bg) 45%);
    }
    .wall__row--past .wall__other-day {
      color: inherit;
    }
    .wall__row--current {
      border-inline-start-color: var(--text-color);
      font-weight: 500;
    }

    .wall__foot {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: baseline;
      gap: var(--space-s);
      margin-block-start: auto;
      font-size: var(--text-s);
      color: var(--text-muted);
    }
    .wall__awake {
      margin-inline-end: auto;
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
        align-items: end;
      }
    }
  }
</style>
