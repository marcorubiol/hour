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
   *
   * 213 · above the pills, the tour as a metro line (lived in full ink, what
   * is left dotted, today a ring) and under it the day's jump («Zaragoza a
   * Bilbao · unos 300 km»). 213b · the day after its last day the strip
   * stays, every day lived, and says its record with its door to Cuentas;
   * neutral, no amber. 213c · stepping onto a day, the piece fades from one
   * day to the other (a View Transition; the piece shows no day number of
   * its own for the pill's to fly to, so no morph); without the API, or
   * with reduced motion, the change is dry.
   */
  import { tick } from 'svelte';
  import { formatDay, localeWeekdayShort } from '$lib/datetime';
  import { LOCALE_TAG, t, type Locale } from '$lib/i18n';
  import { tourRecord, tourRecordFacts, tourTrace, type TourStrip, type TourStripDay } from '$lib/tour-strip';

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
    /** A closed tour's door: its bolos still to close, in Cuentas (only with read:money). */
    door?: { href: string; n: number } | null;
  }

  let { strip, onselect, steps = (d) => !d.past, dayHref, today, locale, door = null }: Props = $props();

  let active = $derived(strip.days[strip.activeIndex - 1]);
  let away = $derived(!strip.closed && strip.activeIndex !== strip.todayIndex);
  let trace = $derived(tourTrace(strip));
  const km = (n: number) => new Intl.NumberFormat(LOCALE_TAG[locale], { useGrouping: 'always' }).format(n);
  let counter = $derived.by(() => {
    if (!strip.closed) {
      return t(active?.isToday ? 'hoy.tour_today_of' : 'hoy.tour_day_of', locale, { n: strip.activeIndex, total: strip.total });
    }
    return tourRecordFacts(tourRecord(strip, trace))
      .map((f) => t(f.key, locale, f.key === 'hoy.tour_record_km' ? { km: km(f.n) } : { n: f.n }))
      .join(', ');
  });
  let jump = $derived(
    trace?.jump
      ? trace.jump.km !== null
        ? t('hoy.tour_jump_km', locale, { from: trace.jump.from, to: trace.jump.to, km: km(trace.jump.km) })
        : t('hoy.tour_jump', locale, { from: trace.jump.from, to: trace.jump.to })
      : null,
  );
  /* The line said to the ear: the cities in order, today's named («Zaragoza (hoy)»). */
  let route = $derived(
    trace
      ? t('hoy.tour_route', locale, {
          stops: trace.stops.map((s) => (s.state === 'today' ? t('hoy.tour_route_today', locale, { city: s.label }) : s.label)).join(', '),
        })
      : '',
  );

  /* A leg in the box's 0..100 units; a stretch drawn again (A → B → A)
     bows to one side, a little more each time. Going back the other way the
     side flips by itself, so the two never sit on each other. */
  function legPath(a: { x: number; y: number }, b: { x: number; y: number }, bend: number): string {
    const [x1, y1, x2, y2] = [a.x * 100, a.y * 100, b.x * 100, b.y * 100];
    if (bend === 0) return `M${x1} ${y1}L${x2} ${y2}`;
    const len = Math.hypot(x2 - x1, y2 - y1) || 1;
    const off = 14 * bend;
    const cx = (x1 + x2) / 2 - ((y2 - y1) / len) * off;
    const cy = (y1 + y2) / 2 + ((x2 - x1) / len) * off;
    return `M${x1} ${y1}Q${cx} ${cy} ${x2} ${y2}`;
  }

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
    // The day already shown: nothing to change, nothing to animate.
    if (d.index === strip.activeIndex) return;
    void travel(() => onselect(d.isToday ? null : d.iso));
  }

  /* 213c · THE PIECE FADES TO THE DAY. One name, `tour-piece`, on the piece
     before and after (it is the strip's sibling, drawn by DeskDay; found by
     its test id, never touched). The rest of the page swaps dry (the root's
     crossfade is off, tokens.css). No API or reduced motion: the change
     alone. One flight at a time: a tap during one starts a new one, and
     only the latest clears the name (`flight`), so a fast second tap never
     loses its name to the first one's ending. */
  type Transitioning = Document & { startViewTransition?: (update: () => Promise<void>) => { finished: Promise<void> } };
  let nav: HTMLElement | undefined = $state();
  let flight = 0;
  const piece = () =>
    nav?.parentElement?.querySelector<HTMLElement>('[data-testid="desk-next"], [data-testid="desk-hollow"]') ?? null;
  async function travel(update: () => void) {
    const doc = document as Transitioning;
    const id = ++flight;
    const from = piece();
    if (!from || typeof doc.startViewTransition !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      update();
      return;
    }
    let to: HTMLElement | null = null;
    from.style.viewTransitionName = 'tour-piece';
    try {
      await doc.startViewTransition(async () => {
        from.style.removeProperty('view-transition-name');
        update();
        await tick();
        to = piece();
        if (to && id === flight) to.style.viewTransitionName = 'tour-piece';
      }).finished;
    } catch {
      // A skipped transition (another on top, a hidden tab) has already applied the change.
    } finally {
      if (id === flight) {
        from.style.removeProperty('view-transition-name');
        (to as HTMLElement | null)?.style.removeProperty('view-transition-name');
      }
    }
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

<nav class="tour" class:tour--closed={strip.closed} aria-label={t('hoy.tour_label', locale)} data-testid="tour-strip" bind:this={nav}>
  <div class="tour__head">
    <p class="tour__count" aria-live="polite" data-testid={strip.closed ? 'tour-record' : undefined}>
      {#if strip.name}<span class="tour__name">{strip.name}</span><span class="tour__sep" aria-hidden="true">{' · '}</span>{/if}<span
        >{counter}</span
      >
    </p>
    {#if away}
      <button
        type="button"
        class="tour__back"
        data-testid="tour-back"
        onclick={() => void travel(() => onselect(null))}>{t('hoy.tour_back', locale)}</button
      >
    {/if}
  </div>
  {#if trace}
    <!-- 213 · the line: positions are data (0..1 of the box), the drawing is CSS. -->
    <div class="trace" class:trace--geo={trace.geo} role="img" aria-label={route} data-testid="tour-trace" style:--trace-n={trace.stops.filter((x) => x.named).length}>
      <div class="trace__box">
        <svg class="trace__legs" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {#each trace.legs as leg, i (i)}
            <path class="trace__leg" class:trace__leg--ahead={!leg.done} d={legPath(trace.stops[i]!, trace.stops[i + 1]!, leg.bend)} vector-effect="non-scaling-stroke" />
          {/each}
        </svg>
        {#each trace.stops as stop, i (i)}
          <span class="trace__stop" data-state={stop.state} style:left="{stop.x * 100}%" style:top="{stop.y * 100}%" aria-hidden="true">
            <span class="trace__dot"></span>
            {#if stop.named}<span class="trace__name" class:trace__name--up={stop.up} data-anchor={stop.anchor}>{stop.label}</span>{/if}
          </span>
        {/each}
      </div>
    </div>
  {/if}
  {#if strip.closed}
    {#if door && door.n > 0}
      <a class="tour__jump tour__door hit" href={door.href} data-testid="tour-close-door"
        >{door.n === 1 ? t('hoy.tour_close_one', locale) : t('hoy.tour_close_many', locale, { n: door.n })} →</a
      >
    {/if}
  {:else if jump}
    <p class="tour__jump" data-testid="tour-jump">{jump}</p>
  {/if}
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
    /* One column that may shrink: a long count never widens the page (390 px). */
    grid-template-columns: minmax(0, 1fr);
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
  /* A closed tour's record wraps (its kilometres may drop a line) rather than cut. */
  .tour--closed .tour__count {
    white-space: normal;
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
  /* 213 · THE LINE. The box holds the stops at their share of its width and
     height; a geographic tour gets a box TRACE_ASPECT times wider than tall
     ($lib/tour-strip), a straight one is just the line. Room above and below
     for the names. */
  .trace {
    padding: calc(var(--text-2xs) * 1.6) var(--space-l);
  }
  /* A straight line (a city without a pin) still has room for its stroke. */
  .trace__box {
    container-type: inline-size;
    position: relative;
    block-size: var(--dot-l);
  }
  .trace--geo .trace__box {
    block-size: auto;
    aspect-ratio: 6;
  }
  .trace__legs {
    position: absolute;
    inset: 0;
    inline-size: 100%;
    block-size: 100%;
    overflow: visible;
  }
  .trace__leg {
    fill: none;
    stroke: var(--text-color);
    stroke-width: var(--line-thin);
    stroke-linecap: round;
  }
  /* What is left: dotted, quieter. Dots are round caps on zero-long dashes. */
  .trace__leg--ahead {
    stroke: var(--text-muted);
    stroke-dasharray: 0 calc(var(--line-thin) * 3);
  }
  .trace__stop {
    position: absolute;
    display: grid;
    justify-items: center;
    translate: -50% calc(-1 * var(--dot-m) / 2);
  }
  .trace__dot {
    inline-size: var(--dot-m);
    block-size: var(--dot-m);
    border-radius: var(--radius-circle);
    background: var(--text-color);
  }
  /* Today: a ring, larger; what comes: a small open ring. Shape, not colour. */
  .trace__stop[data-state='today'] {
    translate: -50% calc(-1 * var(--dot-l) / 2 - var(--line-thin));
  }
  .trace__stop[data-state='today'] .trace__dot {
    inline-size: var(--dot-l);
    block-size: var(--dot-l);
    border: var(--line-thin) solid var(--heading-color);
    background: var(--bg);
    box-sizing: content-box;
  }
  .trace__stop[data-state='ahead'] .trace__dot {
    border: var(--line-thin) solid var(--text-muted);
    background: var(--bg);
    box-sizing: border-box;
  }
  .trace__name {
    position: absolute;
    inset-block-start: 100%;
    max-inline-size: calc(100cqi / var(--trace-n));
    font-size: var(--text-2xs);
    line-height: 1.4;
    color: var(--text-muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .trace__name--up {
    inset-block: auto 100%;
  }
  /* The ends hang inward: the first name starts at its dot, the last ends at it. */
  .trace__name[data-anchor='start'] {
    inset-inline-start: 0;
  }
  .trace__name[data-anchor='end'] {
    inset-inline-end: 0;
  }
  .trace__stop[data-state='today'] .trace__name {
    color: var(--heading-color);
    font-weight: var(--today-weight);
  }
  .tour__jump {
    margin: 0;
    color: var(--text-muted);
    font-size: var(--text-s);
  }
  .tour__door {
    justify-self: start;
    color: var(--text-color);
    text-decoration: none;
  }
  @media (hover: hover) and (pointer: fine) {
    .tour__door:hover {
      color: var(--heading-color);
    }
  }
  .tour__door:focus-visible {
    outline: var(--focus-width) solid var(--focus-color);
    outline-offset: var(--focus-offset);
  }
  /* 213c · the piece's fade: short, by token, no bounce; the two days kept
     at their own size, top-aligned, while the box settles on the new
     height. Reduced motion never starts it (TourStrip checks first), and
     the CSS says so too. */
  :global(::view-transition-group(tour-piece)) {
    animation-duration: var(--morph-duration);
    animation-timing-function: var(--ease-smooth);
  }
  :global(::view-transition-old(tour-piece)),
  :global(::view-transition-new(tour-piece)) {
    animation-duration: var(--morph-duration);
    animation-timing-function: var(--ease-smooth);
    block-size: 100%;
    object-fit: none;
    object-position: top;
  }
  @media (prefers-reduced-motion: reduce) {
    :global(::view-transition-group(tour-piece)),
    :global(::view-transition-old(tour-piece)),
    :global(::view-transition-new(tour-piece)) {
      animation: none;
    }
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
