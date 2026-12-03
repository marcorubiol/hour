<script lang="ts">
  /**
   * THE SUN OVER THE SITE (217, ADR-328): for a performance in the open air,
   * the plan of the site as a compass rose, the sun's arc from the load-in
   * to the end, the sunset, an hour to slide, and the arrow «el público mira
   * hacia…» with the sentence that decides. The arrow is saved on the
   * performance (`audience_facing`) so the team sees it.
   *
   * The sun is computed here, on the device (`$lib/sun`); the server only
   * says where the venue is (`/api/performances/:id/sun`). Without that, the
   * phone may use where it is, once, and keep it in memory.
   */
  import { createQuery } from '@tanstack/svelte-query';
  import { fetchJSON } from '$lib/api';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { tHere, type Locale } from '$lib/i18n';
  import { hourMark, timeInTz } from '$lib/datetime';
  import {
    bearingFrom,
    defaultStart,
    glareSector,
    placeLabels,
    polar,
    readSun,
    sunArc,
    sunAt,
    sunDay,
    sunMarks,
    sunWindow,
    SUNSET_ALT,
    wholeHours,
    windOf,
    type Box,
    type PlanLabel,
    type SunRead,
  } from '$lib/sun';
  import BlockHead from '$lib/components/BlockHead.svelte';
  import Button from '$lib/components/Button.svelte';
  import SunCamera, { askOrientation, cameraExplained } from './SunCamera.svelte';

  interface Props {
    performanceId: string;
    /**
     * Who the place is (the venue, its address, the performance's city):
     * part of the key, so a performance moved to another venue or city asks
     * where it is again instead of keeping a day of the old answer.
     */
    placeKey: string;
    /** The performance's day, YYYY-MM-DD. */
    day: string;
    /** The clock the hours are said in (the venue's, else the space's). */
    tz: string;
    loadInAt: string | null;
    startAt: string | null;
    loadOutAt: string | null;
    facing: number | null;
    canEdit: boolean;
    /** Saves where the audience looks; a rejection puts the arrow back (the toast is the caller's). */
    onfacing: (deg: number) => Promise<unknown>;
    locale: Locale;
  }

  let { performanceId, placeKey, day, tz, loadInAt, startAt, loadOutAt, facing, canEdit, onfacing, locale }: Props = $props();
  const t = tHere();

  type Place = { point: { lat: number; lng: number } | null; from: 'directory' | 'address' | 'city' | null };
  const placeQuery = createQuery(
    ownedStore(() => ({
      queryKey: ['performance-sun', performanceId, placeKey] as const,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<Place>(`/api/performances/${encodeURIComponent(performanceId)}/sun?lang=${locale}`, signal),
      staleTime: 24 * 3_600_000,
      enabled: Boolean(performanceId),
    })),
  );

  // «Usar dónde estoy»: in memory only, never sent.
  let here = $state<{ lat: number; lng: number } | null>(null);
  let hereFailed = $state(false);
  let hereAsking = $state(false);
  function useHere() {
    if (!navigator.geolocation) return void (hereFailed = true);
    hereAsking = true;
    navigator.geolocation.getCurrentPosition(
      (p) => {
        here = { lat: p.coords.latitude, lng: p.coords.longitude };
        hereAsking = false;
      },
      () => {
        hereFailed = true;
        hereAsking = false;
      },
      { maximumAge: 600_000, timeout: 15_000 },
    );
  }

  let point = $derived($placeQuery.data?.point ?? here);
  let fromKey = $derived($placeQuery.data?.point ? `sun.from_${$placeQuery.data.from}` : here ? 'sun.from_here' : null);

  let ms = (iso: string | null) => (iso ? Date.parse(iso) : null);
  let sunToday = $derived(point ? sunDay(day, point.lat, point.lng) : null);
  // Without a start time: 20h in the venue's clock.
  let startMs = $derived(ms(startAt) ?? defaultStart(day, tz));
  let win = $derived(sunWindow({ loadInMs: ms(loadInAt), startMs, endMs: ms(loadOutAt), setMs: sunToday?.set ?? null }));

  // The hour to read: the start until the person slides it.
  let picked = $state<number | null>(null);
  let atMs = $derived(picked != null && picked >= win.from && picked <= win.to ? picked : Math.min(Math.max(startMs, win.from), win.to));

  // While dragging, the arrow follows the finger; it is saved on release.
  let dragFacing = $state<number | null>(null);
  // Sent and not yet back: the arrow stays where it was left, not where it was.
  let sentFacing = $state<number | null>(null);
  $effect(() => {
    if (sentFacing != null && facing === sentFacing) sentFacing = null;
  });
  let shownFacing = $derived(dragFacing ?? sentFacing ?? facing);
  function send(deg: number) {
    // Back to the saved value: nothing to send, and nothing pending to wait for.
    if (deg === facing) return void (sentFacing = null);
    sentFacing = deg;
    onfacing(deg).catch(() => {
      // Not saved: the arrow goes back to what is saved (the toast says why).
      if (sentFacing === deg) sentFacing = null;
    });
  }

  let read = $derived<SunRead | null>(
    point ? readSun({ atMs, lat: point.lat, lng: point.lng, facing: shownFacing, untilMs: win.to, setMs: sunToday?.set ?? null, riseMs: sunToday?.rise ?? null }) : null,
  );

  const hm = (atMsValue: number) => hourMark(timeInTz(new Date(atMsValue).toISOString(), tz));

  let sentence = $derived.by(() => {
    if (!read) return '';
    const at = hm(read.at);
    const dir = t(`sun.dir.${read.wind}`, locale);
    let now: string;
    switch (read.side) {
      case 'down':
        if (sunToday?.rise && read.at < sunToday.rise) now = t('sun.say_before_rise', locale, { at, rise: hm(sunToday.rise) });
        else now = sunToday?.set ? t('sun.say_down', locale, { at, set: hm(sunToday.set) }) : t('sun.say_dark', locale, { at });
        break;
      case 'high':
        now = t('sun.say_high', locale, { at, dir });
        break;
      case 'side':
        now = t('sun.say_side', locale, { at, dir });
        break;
      case 'audience':
      case 'stage': {
        if (read.until == null) now = t(`sun.say_${read.side}_on`, locale, { at, dir });
        else now = t(read.untilSet ? `sun.say_${read.side}_set` : `sun.say_${read.side}`, locale, { at, dir, until: hm(read.until) });
        break;
      }
      default:
        now = t('sun.say_low', locale, { at, dir });
    }
    // A glare still to come within the performance is said too: it is what decides.
    const n = read.next;
    if (!n) return now;
    const then =
      n.until == null
        ? t(`sun.then_${n.side}_on`, locale, { from: hm(n.from) })
        : t(n.untilSet ? `sun.then_${n.side}_set` : `sun.then_${n.side}`, locale, { from: hm(n.from), until: hm(n.until) });
    return `${now} ${then}`;
  });

  // ── The plan ───────────────────────────────────────────────────────────
  const R = 100;
  const isUp = (alt: number) => alt > SUNSET_ALT;
  const pathOf = (samples: Array<{ azimuth: number; altitude: number }>) =>
    samples
      .map((s, i) => {
        const p = polar(s, R);
        return `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
      })
      .join(' ');
  let arc = $derived(point ? sunArc(win.from, win.to, point.lat, point.lng, 5).filter((s) => isUp(s.altitude)) : []);
  let arcPath = $derived(pathOf(arc));
  // The whole day's arc, thin: where the performance's stands in it.
  let dayPath = $derived(point && sunToday?.rise && sunToday.set ? pathOf(sunArc(sunToday.rise, sunToday.set, point.lat, point.lng, 10)) : '');
  let hourTicks = $derived.by(() => {
    if (!point) return [];
    const out: Array<{ at: number; x: number; y: number }> = [];
    for (const at of wholeHours(win.from, win.to, tz)) {
      const s = sunAt(at, point.lat, point.lng);
      if (!isUp(s.altitude)) continue;
      out.push({ at, ...polar(s, R) });
    }
    return out;
  });
  let marks = $derived(
    point
      ? sunMarks({ lat: point.lat, lng: point.lng, loadInMs: ms(loadInAt), startMs: ms(startAt), loadOutMs: ms(loadOutAt), setMs: sunToday?.set ?? null, win })
      : [],
  );
  let drawnMarks = $derived(marks.filter((m) => m.drawn).map((m) => ({ ...m, ...polar({ ...m, altitude: Math.max(0, m.altitude) }, R) })));
  // The words on the plan: each moment with its hour, then the arc's ends, around «Público» and «Escena»
  // (written first); one that fits nowhere is left to the list. Sizes in the plan's units (its font is 11).
  const CHAR = { mono: 6.7, sans: 6 };
  const LINE = 11;
  let planLabels = $derived.by(() => {
    const items: Array<PlanLabel & { text: string }> = [];
    const place = (key: string, p: { x: number; y: number }, text: string) => {
      // Toward the centre from a point near the rim, outward from one near the zenith.
      const r = Math.hypot(p.x, p.y) || 1;
      const k = r > 40 ? -12 / r : 12 / r;
      const x = p.x + p.x * k;
      items.push({ key, x, y: p.y + p.y * k + 3, w: text.length * CHAR.mono, h: LINE, anchor: x < 0 ? 'start' : 'end', text });
    };
    for (const m of drawnMarks) place(`m${m.at}`, m, `${t(`sun.${m.key}`, locale)} ${hm(m.at)}`);
    // An end of the arc that is a moment already («Carga 17h») does not say its hour twice.
    for (const s of [arc[0], arc[arc.length - 1]]) if (s && !drawnMarks.some((m) => hm(m.at) === hm(s.at))) place(`a${s.at}`, polar(s, R), hm(s.at));
    const word = (p: { x: number; y: number }, text: string): Box => {
      const half = (text.length * CHAR.sans) / 2;
      return [p.x - half, p.y - LINE / 2, p.x + half, p.y + LINE / 2];
    };
    const taken =
      shownFacing == null ? [] : [word(figure.crowdWord, t('sun.audience', locale)), word(figure.stageWord, t('sun.stage', locale))];
    return placeLabels(items, taken, [-118, -118, 118, 118]);
  });
  let disc = $derived(read && isUp(read.sun.altitude) ? polar(read.sun, R) : null);

  const RAD = Math.PI / 180;
  const ray = (deg: number, r: number) => ({ x: r * Math.sin(deg * RAD), y: -r * Math.cos(deg * RAD) });
  let glarePath = $derived(shownFacing == null ? '' : glareSector(shownFacing, R));

  let svgEl = $state<SVGSVGElement | null>(null);
  let dragging = false;
  function bearingAt(e: PointerEvent): number | null {
    if (!svgEl) return null;
    const box = svgEl.getBoundingClientRect();
    const dx = e.clientX - (box.left + box.width / 2);
    const dy = e.clientY - (box.top + box.height / 2);
    if (Math.hypot(dx, dy) < box.width * 0.04) return null;
    return bearingFrom(dx, dy);
  }
  function down(e: PointerEvent) {
    if (!canEdit) return;
    const b = bearingAt(e);
    if (b == null) return;
    dragging = true;
    svgEl?.setPointerCapture(e.pointerId);
    dragFacing = b;
  }
  function move(e: PointerEvent) {
    if (!dragging) return;
    const b = bearingAt(e);
    if (b != null) dragFacing = b;
  }
  function up() {
    if (!dragging) return;
    dragging = false;
    if (dragFacing != null) send(dragFacing);
    dragFacing = null;
  }
  let keyTimer: ReturnType<typeof setTimeout> | null = null;
  function key(e: KeyboardEvent) {
    if (!canEdit) return;
    const step = e.shiftKey ? 15 : 5;
    const d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? step : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -step : 0;
    if (!d) return;
    e.preventDefault();
    dragFacing = ((((shownFacing ?? 0) + d) % 360) + 360) % 360;
    if (keyTimer) clearTimeout(keyTimer);
    keyTimer = setTimeout(() => {
      if (dragFacing != null) send(dragFacing);
      dragFacing = null;
    }, 600);
  }

  // The audience (dots behind the centre), the stage (a bar ahead), the arrow between.
  let figure = $derived.by(() => {
    const f = shownFacing ?? 0;
    const stage = ray(f, 54);
    const tip = ray(f, 40);
    const tail = ray(f + 180, 26);
    const side = (p: { x: number; y: number }, deg: number, r: number) => ({ x: p.x + r * Math.sin(deg * RAD), y: p.y - r * Math.cos(deg * RAD) });
    const s1 = side(stage, f - 90, 16);
    const s2 = side(stage, f + 90, 16);
    const h1 = side(tip, f + 180 - 28, 9);
    const h2 = side(tip, f + 180 + 28, 9);
    const crowd = [-14, 0, 14].map((o) => side(ray(f + 180, 34), f + 90, o));
    return { stage: [s1, s2], tip, tail, head: [h1, h2], crowd, stageWord: ray(f, 66), crowdWord: ray(f + 180, 47) };
  });

  let canLook = $state(false);
  $effect(() => {
    canLook =
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      typeof window !== 'undefined' &&
      'DeviceOrientationEvent' in window &&
      window.matchMedia('(pointer: coarse)').matches;
  });
  let looking = $state(false);
  let motionOk = $state(true);
  /** Explained once already: the tap that opens is the gesture iOS needs for the sensors. */
  async function look() {
    motionOk = cameraExplained() ? await askOrientation() : true;
    looking = true;
  }
</script>

<section class="sun" aria-label={t('sun.title', locale)} data-testid="sun-view">
  <BlockHead title={t('sun.title', locale)} />

  {#if !point}
    {#if $placeQuery.isPending}
      <p class="sun__quiet">…</p>
    {:else}
      <p class="sun__quiet">{t('sun.no_place', locale)}</p>
      {#if hereFailed}<p class="sun__quiet">{t('sun.here_failed', locale)}</p>{/if}
      <div class="sun__acts">
        <Button variant="secondary" size="s" loading={hereAsking} onclick={useHere}>{t('sun.use_here', locale)}</Button>
      </div>
    {/if}
  {:else}
    <p class="sun__say" data-testid="sun-say" aria-live="polite">{sentence}</p>
    {#if shownFacing == null}
      <p class="sun__quiet">{canEdit ? t('sun.facing_hint', locale) : t('sun.facing_unset', locale)}</p>
    {/if}

    <div class="sun__plan">
      <svg
        bind:this={svgEl}
        viewBox="-118 -118 236 236"
        class="sun__svg"
        class:is-edit={canEdit}
        role="img"
        aria-label={sentence}
        onpointerdown={down}
        onpointermove={move}
        onpointerup={up}
        onpointercancel={up}
      >
        <circle class="sun__ring" r={R} />
        <circle class="sun__ring sun__ring--alt" r={(R * 2) / 3} />
        <circle class="sun__ring sun__ring--alt" r={R / 3} />
        {#each [0, 90, 180, 270] as deg (deg)}
          {@const a = ray(deg, R)}
          {@const b = ray(deg, R + 4)}
          <line class="sun__tick" x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
        {/each}
        <text class="sun__wind sun__wind--n" x="0" y={-R - 8} text-anchor="middle">{t('sun.n', locale)}</text>
        <text class="sun__wind" x={R + 9} y="0" text-anchor="start" dominant-baseline="middle">{t('sun.e', locale)}</text>
        <text class="sun__wind" x="0" y={R + 9} text-anchor="middle" dominant-baseline="hanging">{t('sun.s', locale)}</text>
        <text class="sun__wind" x={-R - 9} y="0" text-anchor="end" dominant-baseline="middle">{t('sun.w', locale)}</text>

        {#if glarePath}<path class="sun__glare" d={glarePath} />{/if}

        <g
          class="sun__figure"
          class:is-unset={shownFacing == null}
          role="slider"
          tabindex={canEdit ? 0 : -1}
          aria-label={t('sun.facing_label', locale)}
          aria-valuemin={0}
          aria-valuemax={359}
          aria-valuenow={shownFacing ?? undefined}
          aria-valuetext={shownFacing != null ? t('sun.facing_value', locale, { dir: t(`sun.dir.${windOf(shownFacing)}`, locale) }) : undefined}
          onkeydown={key}
        >
          <line class="sun__stage" x1={figure.stage[0].x} y1={figure.stage[0].y} x2={figure.stage[1].x} y2={figure.stage[1].y} />
          <line class="sun__arrow" x1={figure.tail.x} y1={figure.tail.y} x2={figure.tip.x} y2={figure.tip.y} />
          <polyline class="sun__arrow" points={`${figure.head[0].x},${figure.head[0].y} ${figure.tip.x},${figure.tip.y} ${figure.head[1].x},${figure.head[1].y}`} />
          {#each figure.crowd as c, i (i)}<circle class="sun__crowd" cx={c.x} cy={c.y} r="3" />{/each}
          {#if shownFacing != null}
            <text class="sun__word" x={figure.crowdWord.x} y={figure.crowdWord.y} text-anchor="middle" dominant-baseline="middle">{t('sun.audience', locale)}</text>
            <text class="sun__word" x={figure.stageWord.x} y={figure.stageWord.y} text-anchor="middle" dominant-baseline="middle">{t('sun.stage', locale)}</text>
          {/if}
        </g>

        {#if dayPath}<path class="sun__arc sun__arc--day" d={dayPath} />{/if}
        {#if arcPath}<path class="sun__arc" d={arcPath} />{/if}
        {#each hourTicks as h (h.at)}
          <circle class="sun__hourdot" cx={h.x} cy={h.y} r="1.8" />
        {/each}
        <!-- The disc under the moments and their words, so it never hides one. -->
        {#if disc}<circle class="sun__disc" cx={disc.x} cy={disc.y} r="7" data-testid="sun-disc" />{/if}
        <!-- A moment with the sun set is not on the arc: it is only in the list below. -->
        {#each drawnMarks as m (m.key)}
          <circle class="sun__mark" class:is-start={m.key === 'start'} class:is-set={m.key === 'set'} cx={m.x} cy={m.y} r="3.2" />
        {/each}
        {#each planLabels as l (l.key)}
          <text class="sun__label" x={l.x} y={l.y} text-anchor={l.anchor}>{l.text}</text>
        {/each}
      </svg>
    </div>

    <label class="sun__hour">
      <span class="eyebrow eyebrow--sub">{t('sun.hour', locale)}</span>
      <input
        type="range"
        min={win.from}
        max={win.to}
        step={300_000}
        value={atMs}
        oninput={(e) => (picked = Number(e.currentTarget.value))}
        data-testid="sun-hour"
      />
      <output class="sun__hour-at">{hm(atMs)}</output>
    </label>

    <dl class="sun__facts">
      {#each marks as m (m.key)}
        <div><dt class="eyebrow eyebrow--sub">{t(`sun.${m.key}`, locale)}</dt><dd>{hm(m.at)}</dd></div>
      {/each}
      {#if read && isUp(read.sun.altitude)}
        <div><dt class="eyebrow eyebrow--sub">{t('sun.altitude', locale)}</dt><dd>{Math.round(read.sun.altitude)}°</dd></div>
      {/if}
    </dl>
    {#if fromKey}<p class="sun__from">{t(fromKey, locale)}</p>{/if}

    {#if canLook}
      <div class="sun__acts">
        <Button variant="secondary" size="s" onclick={look}>{t('sun.look', locale)}</Button>
      </div>
    {/if}
  {/if}
</section>

{#if looking && point}
  <SunCamera
    {point}
    {day}
    {tz}
    {loadInAt}
    startMs={ms(startAt)}
    {loadOutAt}
    {motionOk}
    bind:atMs={() => atMs, (v) => (picked = v)}
    from={win.from}
    to={win.to}
    onclose={() => (looking = false)}
    {locale}
  />
{/if}

<style>
  @layer components {
    .sun {
      display: grid;
      gap: var(--space-s);
    }

    .sun__say {
      margin: 0;
      font-size: var(--text-l);
      line-height: var(--text-line-height);
      text-wrap: pretty;
    }

    .sun__quiet,
    .sun__from {
      margin: 0;
      color: var(--text-muted);
      font-size: var(--text-s);
    }

    .sun__plan {
      display: grid;
      justify-items: center;
    }

    .sun__svg {
      inline-size: min(100%, var(--sun-plan));
      block-size: auto;
      touch-action: none;
      user-select: none;
      overflow: visible;
    }

    .sun__svg.is-edit {
      cursor: crosshair;
    }

    .sun__ring {
      fill: none;
      stroke: var(--border-color-dark);
      stroke-width: var(--line-hairline);
    }

    .sun__ring--alt {
      stroke: var(--border-color-light);
      stroke-dasharray: var(--line) var(--line-bar);
    }

    .sun__tick {
      stroke: var(--border-color-dark);
      stroke-width: var(--line-hairline);
    }

    .sun__wind {
      fill: var(--text-faint);
      font-family: var(--font-mono);
      font-size: var(--text-s);
    }

    .sun__wind--n {
      fill: var(--text-color);
      font-weight: 600;
    }

    .sun__glare {
      fill: var(--sun-glare);
    }

    .sun__figure {
      outline: none;
    }

    .sun__figure:focus-visible .sun__arrow,
    .sun__figure:focus-visible .sun__stage {
      stroke: var(--focus-color);
    }

    .sun__figure.is-unset {
      opacity: var(--disabled-opacity);
    }

    .sun__stage {
      stroke: var(--text-color);
      stroke-width: var(--line-bar);
      stroke-linecap: round;
    }

    .sun__arrow {
      fill: none;
      stroke: var(--text-color);
      stroke-width: var(--line);
      stroke-linecap: round;
      stroke-linejoin: round;
    }

    .sun__crowd {
      fill: var(--text-muted);
    }

    /* The sun is drawn in ink, never in a colour of signal (rule 20: the one amber is hurry). */
    .sun__arc {
      fill: none;
      stroke: var(--sun-arc);
      stroke-width: var(--line-bar);
      stroke-linecap: round;
    }

    .sun__arc--day {
      stroke: var(--sun-arc-day);
      stroke-width: var(--line-hairline);
    }

    .sun__hourdot {
      fill: var(--bg);
      stroke: var(--sun-arc);
      stroke-width: var(--line-hairline);
    }

    .sun__word,
    .sun__label {
      fill: var(--text-muted);
      font-size: var(--text-2xs);
      paint-order: stroke;
      stroke: var(--bg);
      stroke-width: var(--line-thick);
      stroke-linejoin: round;
    }

    .sun__label {
      fill: var(--text-color);
      font-family: var(--font-mono);
      font-variant-numeric: tabular-nums;
    }

    .sun__mark {
      fill: var(--bg);
      stroke: var(--text-color);
      stroke-width: var(--line-thin);
    }

    .sun__mark.is-start,
    .sun__mark.is-set {
      fill: var(--text-color);
    }

    .sun__disc {
      fill: var(--sun);
      stroke: var(--bg);
      stroke-width: var(--line);
    }

    .sun__hour {
      display: grid;
      grid-template-columns: auto 1fr auto;
      align-items: center;
      gap: var(--space-s);
      min-block-size: var(--touch-target);
      margin-block: var(--space-xs);
    }

    .sun__hour input {
      inline-size: 100%;
      min-block-size: var(--touch-target);
      margin: 0;
      accent-color: var(--sun);
    }

    .sun__hour-at {
      font-family: var(--font-mono);
      font-variant-numeric: tabular-nums;
    }

    .sun__facts {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-xs) var(--space-m);
      margin: 0;
    }

    .sun__facts div {
      display: grid;
    }

    .sun__facts dd {
      margin: 0;
      font-variant-numeric: tabular-nums;
    }

    .sun__acts {
      display: flex;
      gap: var(--space-s);
    }
  }
</style>
