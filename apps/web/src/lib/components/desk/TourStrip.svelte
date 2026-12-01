<script lang="ts">
  /**
   * LA GIRA EN HOY (tarea 184; propuesta ficha-diseno § «La gira»): above the
   * day's piece, only inside a tour, one line that says where you are in it
   * («Gira de otoño · hoy, día 3 de 5») and one pill per day.
   *
   *   Gira de otoño · hoy, día 3 de 5                    [ Volver a hoy ]
   *   ( jue 26 )( vie 27 )[ HOY 28 ]( dom 29 )( lun 30 )
   *     Barna     Girona   Zaragoza   Zaragoza  Bilbao
   *
   * A day still to come is a button: the piece below shows it, and «Volver a
   * hoy» brings today back. A day already lived (or one with nothing to draw)
   * opens its day sheet (`dayHref`): Hoy's piece counts to hours ahead, and a
   * day gone by has none. The day shown is filled ink AND `aria-current`;
   * today says «hoy» in words; a past day is faint and says «hecho» to the
   * ear. No state by colour alone. The truth is `$lib/tour-strip`.
   */
  import { formatDay, localeWeekdayShort } from '$lib/datetime';
  import { t, type Locale } from '$lib/i18n';
  import type { TourStrip, TourStripDay } from '$lib/tour-strip';

  interface Props {
    strip: TourStrip;
    /** Show this day in the piece; null is today. */
    onselect: (iso: string | null) => void;
    /** Whether a day steps the piece (else it opens its sheet). Default: today and what comes. */
    steps?: (day: TourStripDay) => boolean;
    /** The day sheet of a day that does not step. */
    dayHref: (iso: string) => string;
    today: string;
    locale: Locale;
  }

  let { strip, onselect, steps = (d) => !d.past, dayHref, today, locale }: Props = $props();

  let active = $derived(strip.days[strip.activeIndex - 1]);
  let away = $derived(strip.activeIndex !== strip.todayIndex);
  let counter = $derived(
    t(active.isToday ? 'hoy.tour_today_of' : 'hoy.tour_day_of', locale, { n: strip.activeIndex, total: strip.total }),
  );

  const kindWord = (d: TourStripDay) => (d.kind === 'rest' && !d.label ? t('hoy.tour_rest', locale) : d.label);
  const aria = (d: TourStripDay) =>
    [
      d.isToday ? t('hoy.tour_today_short', locale) : formatDay(d.iso, { locale, today }),
      kindWord(d),
      t('hoy.tour_day_of', locale, { n: d.index, total: d.total }),
      d.past ? t('hoy.tour_past', locale) : null,
    ]
      .filter(Boolean)
      .join(', ');

  let list: HTMLOListElement | undefined = $state();
  /* The day shown stays in view when the strip overflows (a long tour on a
     phone): the list scrolls, never the page. */
  $effect(() => {
    const i = strip.activeIndex;
    const el = list?.querySelector<HTMLElement>(`[data-index="${i}"]`);
    if (!list || !el || list.scrollWidth <= list.clientWidth) return;
    const left = el.offsetLeft - list.offsetLeft - (list.clientWidth - el.offsetWidth) / 2;
    list.scrollTo({ left, behavior: 'auto' });
  });

  function pick(d: TourStripDay) {
    onselect(d.isToday ? null : d.iso);
  }
  /* Arrow keys walk the days that step, like a tab list. */
  function onkey(e: KeyboardEvent) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    // Past a rest or empty day (it opens its sheet, it does not step) to the
    // next one that steps; none that way, the key does nothing.
    const delta = e.key === 'ArrowLeft' ? -1 : 1;
    let d: TourStripDay | undefined;
    for (let i = strip.activeIndex - 1 + delta; i >= 0 && i < strip.days.length; i += delta) {
      if (steps(strip.days[i]!)) {
        d = strip.days[i];
        break;
      }
    }
    if (!d) return;
    e.preventDefault();
    pick(d);
    list?.querySelector<HTMLElement>(`[data-index="${d.index}"]`)?.focus();
  }
</script>

<nav class="tour" aria-label={t('hoy.tour_label', locale)} data-testid="tour-strip">
  <div class="tour__head">
    <p class="tour__count" aria-live="polite">
      {#if strip.name}<span class="tour__name">{strip.name}</span><span class="tour__sep" aria-hidden="true"> · </span>{/if}<span
        >{counter}</span
      >
    </p>
    {#if away}
      <button type="button" class="tour__back" data-testid="tour-back" onclick={() => onselect(null)}>{t('hoy.tour_back', locale)}</button>
    {/if}
  </div>
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <ol class="tour__days" bind:this={list} onkeydown={onkey}>
    {#each strip.days as d (d.iso)}
      {@const shown = d.index === strip.activeIndex}
      <li class="tour__cell">
        {#snippet face()}
          <span class="tour__wd">{d.isToday ? t('hoy.tour_today_short', locale) : localeWeekdayShort(d.iso, locale)}</span>
          <span class="tour__num">{Number(d.iso.slice(8, 10))}</span>
          <span class="tour__place">{#if d.label}{d.label}{:else}<span class="tour__mark" data-kind={d.kind} aria-hidden="true"></span>{/if}</span>
        {/snippet}
        {#if steps(d)}
          <button
            type="button"
            class="tour__day"
            class:tour__day--shown={shown}
            class:tour__day--today={d.isToday}
            class:tour__day--past={d.past}
            data-index={d.index}
            data-kind={d.kind}
            aria-current={shown ? 'date' : undefined}
            aria-label={aria(d)}
            onclick={() => pick(d)}>{@render face()}</button
          >
        {:else}
          <a
            class="tour__day"
            class:tour__day--today={d.isToday}
            class:tour__day--past={d.past}
            data-index={d.index}
            data-kind={d.kind}
            href={dayHref(d.iso)}
            aria-label={aria(d)}>{@render face()}</a
          >
        {/if}
      </li>
    {/each}
  </ol>
</nav>

<style>
  .tour {
    display: grid;
    gap: var(--space-xs);
    min-inline-size: 0;
  }
  .tour__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-s);
    min-block-size: var(--touch-target);
  }
  .tour__count {
    margin: 0;
    min-inline-size: 0;
    color: var(--text-muted);
    font-size: var(--text-s);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .tour__name {
    color: var(--heading-color);
    font-weight: 500;
  }
  .tour__back {
    flex: none;
    min-block-size: var(--touch-target);
    padding-inline: var(--space-s);
    border: var(--line-hairline) solid var(--border-color-dark);
    border-radius: var(--radius-circle);
    background: var(--bg-ultra-light);
    color: var(--heading-color);
    font: inherit;
    font-size: var(--text-s);
    font-weight: 500;
    cursor: pointer;
    transition:
      background var(--transition),
      border-color var(--transition);
  }
  .tour__days {
    display: flex;
    gap: var(--space-2xs);
    margin: 0;
    padding: 0 0 var(--space-2xs);
    list-style: none;
    overflow-x: auto;
    scroll-snap-type: x proximity;
    scrollbar-width: none;
  }
  .tour__days::-webkit-scrollbar {
    display: none;
  }
  .tour__cell {
    flex: 1 0 3.25rem;
    min-inline-size: 3.25rem;
    max-inline-size: 6rem;
    scroll-snap-align: center;
  }
  /* THE PILL: a column of weekday, number and place; 44 px of touch at least. */
  .tour__day {
    display: grid;
    justify-items: center;
    align-content: center;
    gap: 0;
    inline-size: 100%;
    min-block-size: calc(var(--touch-target) + var(--space-m));
    padding: var(--space-2xs) var(--space-2xs);
    border: var(--line-hairline) solid var(--border-color-light);
    border-radius: var(--radius-l);
    background: var(--bg-ultra-light);
    color: var(--text-color);
    font: inherit;
    text-decoration: none;
    cursor: pointer;
    transition:
      background var(--transition),
      border-color var(--transition),
      color var(--transition);
  }
  .tour__wd {
    font-family: var(--font-mono);
    font-size: var(--text-2xs);
    letter-spacing: var(--tracking-s);
    text-transform: uppercase;
    color: var(--text-muted);
  }
  .tour__num {
    font-size: var(--text-m);
    line-height: 1.2;
    font-variant-numeric: tabular-nums;
  }
  .tour__place {
    display: block;
    max-inline-size: 100%;
    min-block-size: 1.2em;
    font-size: var(--text-2xs);
    color: var(--text-muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  /* The kind, by shape, when a day has no place to say: a ring is a road,
     a dot a date, a dash a day off. */
  .tour__mark {
    display: inline-block;
    inline-size: 0.4em;
    block-size: 0.4em;
    border-radius: var(--radius-circle);
    background: currentColor;
    vertical-align: middle;
  }
  .tour__mark[data-kind='travel'] {
    background: none;
    border: var(--line-thin) solid currentColor;
  }
  .tour__mark[data-kind='rest'] {
    inline-size: 0.8em;
    block-size: var(--line-thin);
    border-radius: 0;
  }
  /* Today says «hoy» in words and carries weight even when another day is shown. */
  .tour__day--today .tour__wd {
    color: var(--heading-color);
    font-weight: var(--today-weight);
  }
  .tour__day--today {
    border-color: var(--border-color-dark);
  }
  .tour__day--past {
    color: var(--text-faint);
  }
  .tour__day--past .tour__wd,
  .tour__day--past .tour__place {
    color: var(--text-faint);
  }
  /* The day shown: filled ink, the strongest step on the strip, and
     `aria-current` to the ear. */
  .tour__day--shown,
  .tour__day--shown .tour__wd,
  .tour__day--shown .tour__place {
    color: var(--bg);
  }
  .tour__day--shown {
    border-color: var(--fill-ink);
    background: var(--fill-ink);
    font-weight: var(--today-weight);
  }
  @media (hover: hover) and (pointer: fine) {
    .tour__day:not(.tour__day--shown):hover,
    .tour__back:hover {
      border-color: var(--border-color-hover);
      background: var(--bg-hover);
    }
  }
  .tour__day:focus-visible,
  .tour__back:focus-visible {
    outline: var(--focus-width) solid var(--focus-color);
    outline-offset: var(--focus-offset);
  }
  @media (prefers-reduced-motion: reduce) {
    .tour__day,
    .tour__back {
      transition: none;
    }
  }
</style>
