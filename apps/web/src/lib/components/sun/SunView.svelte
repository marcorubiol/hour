<script lang="ts">
  /**
   * THE SUN OVER THE SITE (217, ADR-328; redrawn 03-12 after Marco's «no
   * acabo de entender cómo funciona»). One question: how do the audience and
   * the stage stand so the sun blinds nobody during the performance?
   *
   * - The verdict, on top: about the performance (start to end), for where
   *   the audience looks. It does not move with the hour.
   * - The plan, seen from above, north up: the sun rides the rim (where it
   *   is, seen from the site), the audience and the stage stand in the
   *   middle with the fan of what the audience has ahead. A low sun inside
   *   the fan is in their eyes. The knob turns them; so do the two buttons.
   * - The hour: a slider that moves the sun, and the day's moments as
   *   buttons that take it there.
   * - What Zerø Tour proposes (`Proposal`): the nearest turn that leaves the sun
   *   at one side all through. By the name of its wind when the wind
   *   changes, else as the turn it is. Never on a start time nobody gave.
   *
   * Where the audience looks is saved on the performance (`audience_facing`).
   * The sun is computed here, on the device (`$lib/sun`); the server only
   * says where the venue is (`/api/performances/:id/sun`). Without that, the
   * phone may use where it is, once, and keep it in memory.
   */
  import { untrack } from 'svelte';
  import { createQuery } from '@tanstack/svelte-query';
  import { fetchJSON } from '$lib/api';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { tHere, type Locale } from '$lib/i18n';
  import { hourMark, timeInTz } from '$lib/datetime';
  import {
    bearingFrom,
    bearingGap,
    polar,
    readSun,
    showSpan,
    showSun,
    sideTurn,
    sunArc,
    sunDay,
    sunMarks,
    sunWindow,
    SUNSET_ALT,
    windOf,
    type SunPoint,
    type SunRead,
  } from '$lib/sun';
  import BlockHead from '$lib/components/BlockHead.svelte';
  import Button from '$lib/components/Button.svelte';
  import Proposal from '$lib/components/Proposal.svelte';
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
    startsAt?: readonly string[];
    loadOutAt: string | null;
    facing: number | null;
    canEdit: boolean;
    /** Saves where the audience looks; a rejection puts the plan back (the toast is the caller's). */
    onfacing: (deg: number) => Promise<unknown>;
    locale: Locale;
  }

  let { performanceId, placeKey, day, tz, loadInAt, startAt, startsAt = [], loadOutAt, facing, canEdit, onfacing, locale }: Props = $props();
  const t = tHere();
  const uid = $props.id();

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
  let showStartsMs = $derived(
    startsAt
      .map((iso) => Date.parse(iso))
      .filter((x): x is number => Number.isFinite(x))
      .sort((a, b) => a - b),
  );
  /** What the verdict covers: every show on the day (nobody sits there during the afternoon break between two shows). Without a start time, 20h, said. */
  let showSpans = $derived.by(() => {
    const loadOutMs = ms(loadOutAt);
    if (showStartsMs.length > 1) {
      return showStartsMs.map((s, idx) => {
        const isLast = idx === showStartsMs.length - 1;
        const nextShow = showStartsMs[idx + 1] ?? null;
        const end = isLast ? loadOutMs : (nextShow !== null && nextShow < s + 2 * 3_600_000 ? nextShow : null);
        return showSpan({ day, tz, startMs: s, endMs: end });
      });
    }
    return [showSpan({ day, tz, startMs: ms(startAt), endMs: loadOutMs })];
  });
  let show = $derived(showSpans[0]!);
  let lastShow = $derived(showSpans[showSpans.length - 1]!);
  let startMs = $derived(show.from);
  /** What the slider and the plan cover: from the load-in to the last show's end (or a near sunset). */
  let win = $derived(
    sunWindow({
      loadInMs: ms(loadInAt),
      startMs,
      endMs: ms(loadOutAt) ?? (showSpans.length > 1 ? lastShow.to : null),
      setMs: sunToday?.set ?? null,
    }),
  );

  // The hour to read: the start until the person slides it.
  let picked = $state<number | null>(null);
  let atMs = $derived(picked != null && picked >= win.from && picked <= win.to ? picked : Math.min(Math.max(startMs, win.from), win.to));

  // While turning, the plan follows the finger; it is saved on release.
  let dragFacing = $state<number | null>(null);
  // Sent and not yet back: the plan stays where it was left, not where it was.
  let sentFacing = $state<number | null>(null);
  /** Saves on their way. The plan follows what is saved again when the last one is back. */
  let flights = $state(0);
  /** Which performance the saves on their way belong to: one that answers after another was opened says nothing here. */
  let epoch = 0;
  $effect(() => {
    if (sentFacing != null && !flights && facing === sentFacing) sentFacing = null;
  });
  let shownFacing = $derived(dragFacing ?? sentFacing ?? facing);
  /** Saves where the audience looks. Answers whether it was saved (the camera says so only then). */
  function send(deg: number): Promise<boolean> {
    // A turn in steps not yet saved gives way: this is the last word.
    if (turnTimer) clearTimeout(turnTimer);
    turnTimer = null;
    dragFacing = null;
    // Back to the saved value with nothing on its way: nothing to send. With a save on its way it goes too, or that one would win.
    if (deg === facing && !flights) {
      sentFacing = null;
      return Promise.resolve(true);
    }
    sentFacing = deg;
    flights++;
    const mine = epoch;
    return onfacing(deg).then(
      () => true,
      () => false,
    ).then((ok) => {
      if (mine !== epoch) return ok;
      flights--;
      // Not saved: the plan goes back to what is saved (the toast says why).
      if (!ok && sentFacing === deg) sentFacing = null;
      return ok;
    });
  }

  const hm = (atMsValue: number) => hourMark(timeInTz(new Date(atMsValue).toISOString(), tz));
  /** Where the sun is («bajo al oeste») and where someone looks («mira al oeste»): two forms in French and English. */
  const dirOf = (azimuth: number) => t(`sun.dir.${windOf(azimuth)}`, locale);
  const toOf = (azimuth: number) => t(`sun.to.${windOf(azimuth)}`, locale);
  const isUp = (alt: number) => alt > SUNSET_ALT;

  // ── The verdict: the performance(s), start to end ──────────────────────
  let verdict = $derived.by(() => {
    if (!point) return null;
    const reads = showSpans.map((sp) =>
      showSun({
        fromMs: sp.from,
        toMs: sp.to,
        lat: point.lat,
        lng: point.lng,
        facing: shownFacing,
        setMs: sunToday?.set ?? null,
        riseMs: sunToday?.rise ?? null,
      }),
    );
    if (reads.length === 1) return reads[0]!;
    const glare = reads.flatMap((r) => r.glare);
    const low = reads.find((r) => r.glare.length && r.low)?.low ?? reads.find((r) => r.low)?.low ?? null;
    const light = reads.some((r) => r.light === 'low') ? 'low' : reads.some((r) => r.light === 'high') ? 'high' : 'night';
    return { light, low, glare } as ReturnType<typeof showSun>;
  });
  let sentence = $derived.by(() => {
    if (!verdict) return '';
    if (verdict.light === 'night') {
      // The sunset within the first minute is still a night (`showSun`).
      if (sunToday?.set != null && sunToday.set <= show.from + 60_000) return t('sun.show_night_set', locale, { set: hm(sunToday.set) });
      if (sunToday?.rise != null && sunToday.rise >= show.to) return t('sun.show_night_rise', locale, { rise: hm(sunToday.rise) });
      return t('sun.show_night', locale);
    }
    if (verdict.light === 'high') return t('sun.show_high', locale);
    if (shownFacing == null) return t('sun.show_low_unset', locale, { dir: dirOf(verdict.low!.azimuth) });
    if (!verdict.glare.length) return t('sun.show_side', locale);
    return verdict.glare
      .map((g) => t(`sun.show_${g.side}${g.whole ? '_whole' : g.fromRise ? '_rise' : g.untilSet ? '_set' : ''}`, locale, { from: hm(g.from), until: hm(g.until) }))
      .join(' ');
  });

  /**
   * What Zerø Tour proposes: the nearest turn that leaves the low sun at one side.
   * It follows the plan as it turns (hiding it at each step made everything
   * under it jump), and says nothing on a start time nobody gave.
   */
  let fix = $derived.by(() => {
    if (!canEdit || show.assumed || !verdict?.low || !verdict.glare.length || shownFacing == null) return null;
    const turn = sideTurn(verdict.low, shownFacing);
    if (!turn) return null;
    const q = { deg: turn.deg, dir: toOf(turn.to) };
    return turn.named
      ? { to: turn.to, what: t('sun.fix_what', locale, q), why: t(turn.hand === 'left' ? 'sun.fix_left' : 'sun.fix_right', locale, q) }
      : { to: turn.to, what: t(turn.hand === 'left' ? 'sun.fix_turn_left' : 'sun.fix_turn_right', locale, q), why: t('sun.fix_turn_why', locale) };
  });

  // ── The sun at the hour of the slider ──────────────────────────────────
  let read = $derived<SunRead | null>(
    point ? readSun({ atMs, lat: point.lat, lng: point.lng, facing: shownFacing, untilMs: win.to, setMs: sunToday?.set ?? null, riseMs: sunToday?.rise ?? null }) : null,
  );
  let caption = $derived.by(() => {
    if (!read) return '';
    const at = hm(read.at);
    if (read.side === 'down') {
      if (sunToday?.set != null && Math.abs(read.at - sunToday.set) < 60_000) return t('sun.at_set', locale, { at });
      if (sunToday?.rise != null && read.at < sunToday.rise) return t('sun.at_before_rise', locale, { at, rise: hm(sunToday.rise) });
      return sunToday?.set != null ? t('sun.at_down', locale, { at, set: hm(sunToday.set) }) : t('sun.at_dark', locale, { at });
    }
    return t(`sun.at_${read.side ?? 'low'}`, locale, { at, dir: dirOf(read.sun.azimuth), alt: Math.max(0, Math.round(read.sun.altitude)) });
  });

  let marks = $derived(
    point
      ? sunMarks({ lat: point.lat, lng: point.lng, loadInMs: ms(loadInAt), startMs: ms(startAt), loadOutMs: ms(loadOutAt), setMs: sunToday?.set ?? null, win }).sort(
          (a, b) => a.at - b.at,
        )
      : [],
  );

  // ── The plan, seen from above: the rim is where one looks to see the sun ─
  const R = 100;
  const RAD = Math.PI / 180;
  const rim = (azimuth: number, r = R) => polar({ azimuth, altitude: 0 }, r);
  const pathOf = (samples: SunPoint[]) =>
    samples
      .filter((s) => isUp(s.altitude))
      .map((s, i) => {
        const p = rim(s.azimuth);
        return `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
      })
      .join(' ');
  let dayArc = $derived(point ? sunArc(win.from, win.to, point.lat, point.lng, 5).filter((s) => isUp(s.altitude)) : []);
  let showArc = $derived(point ? sunArc(show.from, show.to, point.lat, point.lng, 5).filter((s) => isUp(s.altitude)) : []);
  let disc = $derived(read && isUp(read.sun.altitude) ? rim(read.sun.azimuth) : null);

  // The hours on the rim: the sun's now, then the ends of its way. One too near another is left out.
  let rimLabels = $derived.by(() => {
    const out: Array<{ key: string; x: number; y: number; anchor: 'start' | 'middle' | 'end'; text: string; now: boolean; azimuth: number }> = [];
    const put = (key: string, azimuth: number, text: string, now = false) => {
      const p = rim(azimuth, R + 19);
      const near = (o: { x: number; y: number }) => Math.hypot(o.x - p.x, o.y - p.y) < (Math.abs(p.y) > 85 ? 40 : 14);
      if (out.some((o) => o.text === text || near(o))) return;
      out.push({ key, x: p.x, y: p.y + 4, anchor: p.x > 16 ? 'start' : p.x < -16 ? 'end' : 'middle', text, now, azimuth });
    };
    if (disc && read) put('now', read.sun.azimuth, hm(read.at), true);
    const [first, last] = [dayArc[0], dayArc[dayArc.length - 1]];
    // The way ends at the sunset when the sun sets within it: its last sample is a few minutes short.
    const set = sunToday?.set;
    if (last) put('to', last.azimuth, hm(set != null && set <= win.to && set - last.at <= 300_000 ? set : last.at));
    if (showArc[0]) put('show', showArc[0].azimuth, hm(showArc[0].at));
    if (first) put('from', first.azimuth, hm(first.at));
    return out;
  });
  const WINDS = [
    { key: 'n', deg: 0 },
    { key: 'e', deg: 90 },
    { key: 's', deg: 180 },
    { key: 'w', deg: 270 },
  ] as const;
  // A wind's letter gives way to an hour written on it.
  let winds = $derived(WINDS.filter((w) => !rimLabels.some((l) => bearingGap(l.azimuth, w.deg) < 30)).map((w) => ({ ...w, ...rim(w.deg, R + 15) })));

  /** The stage's place ahead of the audience, in the turned drawing (y up is ahead). */
  const STAGE_Y = -35;
  const KNOB_Y = -66;
  /** The knob takes the finger over 48 of the plan's 312 units: 44 px and more down to a plan 286 px wide (a 320 px phone). */
  const KNOB_REACH = 24;
  // «Escena» and «Público», upright beside their drawing: to its right, or under it when that is where its side is.
  let words = $derived.by(() => {
    const f = (shownFacing ?? 0) * RAD;
    const ahead = { x: Math.sin(f), y: -Math.cos(f) };
    let side = { x: Math.cos(f), y: Math.sin(f) };
    const beside = Math.abs(side.x) > 0.5;
    if (beside ? side.x < 0 : side.y < 0) side = { x: -side.x, y: -side.y };
    const at = (along: number, half: number) => {
      const off = half + (beside ? 5 : 11);
      return { x: ahead.x * along + side.x * off, y: ahead.y * along + side.y * off + 4, anchor: beside ? ('start' as const) : ('middle' as const) };
    };
    return { stage: at(-STAGE_Y, 20), crowd: at(-20, 31) };
  });
  // Three rows of seats, curved round the stage.
  const ROWS = [
    { r: 43, a: 27 },
    { r: 55, a: 28 },
    { r: 67, a: 29 },
  ]
    .map(({ r, a }) => {
      const x = (r * Math.sin(a * RAD)).toFixed(1);
      const y = (STAGE_Y + r * Math.cos(a * RAD)).toFixed(1);
      return `M-${x} ${y}A${r} ${r} 0 0 0 ${x} ${y}`;
    })
    .join('');
  // The sun's own rays, round its disc.
  const RAYS = [0, 45, 90, 135, 180, 225, 270, 315].map((d) => ({ a: rim(d, 9.5), b: rim(d, 12.5) }));
  const FAN = (() => {
    const a = rim(-60);
    const b = rim(60);
    return `M0 0 L${a.x.toFixed(1)} ${a.y.toFixed(1)} A${R} ${R} 0 0 1 ${b.x.toFixed(1)} ${b.y.toFixed(1)} Z`;
  })();

  // ── Turning the audience: the knob (finger or arrows) and the two buttons ─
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
    // The main button only: a right click opens its menu, it turns nothing.
    if (!canEdit || e.button !== 0) return;
    // A turn in steps still waiting to be saved goes on under the finger: its timer would save mid-drag.
    if (turnTimer) clearTimeout(turnTimer);
    turnTimer = null;
    dragging = true;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    e.preventDefault();
  }
  function move(e: PointerEvent) {
    if (!dragging) return;
    const b = bearingAt(e);
    if (b != null) dragFacing = b;
  }
  function up() {
    if (!dragging) return;
    dragging = false;
    if (dragFacing != null) void send(dragFacing);
    dragFacing = null;
  }
  /** The browser took the finger away (a scroll, a call): the turn was not finished, nothing is saved. */
  function cancel() {
    if (!dragging) return;
    dragging = false;
    dragFacing = null;
  }
  let turnTimer: ReturnType<typeof setTimeout> | null = null;
  /** A step with the arrows or a button: several in a row are saved once, when they stop. */
  function turn(deg: number) {
    if (!canEdit || dragging) return;
    dragFacing = ((((shownFacing ?? 0) + deg) % 360) + 360) % 360;
    if (turnTimer) clearTimeout(turnTimer);
    turnTimer = setTimeout(() => {
      turnTimer = null;
      if (dragFacing != null && !dragging) void send(dragFacing);
    }, 600);
  }
  // Another performance in the same sheet, or the sheet closed: nothing of this one stays. Its
  // hour, a turn still waiting (saved there it would land on the other performance), the camera.
  // Through a derived: the prop reads the whole performance, which is another object after each save; its id is not.
  let shownId = $derived(performanceId);
  $effect.pre(() => {
    void shownId;
    return () => {
      if (turnTimer) clearTimeout(turnTimer);
      turnTimer = null;
      epoch++;
      untrack(() => {
        dragging = false;
        dragFacing = null;
        sentFacing = null;
        flights = 0;
        picked = null;
        looking = false;
      });
    };
  });
  function key(e: KeyboardEvent) {
    const step = e.shiftKey ? 15 : 5;
    const d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? step : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -step : 0;
    if (!d) return;
    e.preventDefault();
    turn(d);
  }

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
    <div class="sun__head">
      <p class="sun__say" data-testid="sun-say" aria-live="polite">{sentence}</p>
      {#if show.assumed}<p class="sun__quiet" data-testid="sun-no-start">{t('sun.no_start', locale, { at: hm(show.from) })}</p>{/if}
      {#if shownFacing == null && canEdit && verdict?.light === 'low'}
        <p class="sun__quiet">{t('sun.facing_hint', locale)}</p>
      {/if}
    </div>

    <div class="sun__body">
      <div class="sun__plan">
        <svg bind:this={svgEl} viewBox="-156 -130 312 260" class="sun__svg" role="group" aria-label={t('sun.plan', locale)}>
          <defs>
            <pattern id="{uid}-hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line class="sun__hatch" x1="0" y1="0" x2="0" y2="7" />
            </pattern>
          </defs>
          <g aria-hidden="true">
            <circle class="sun__rim" r={R} />
            {#each winds as w (w.key)}
              <text class="sun__wind" class:sun__wind--n={w.key === 'n'} x={w.x} y={w.y} text-anchor="middle" dominant-baseline="middle">{t(`sun.${w.key}`, locale)}</text>
            {/each}

            <!-- What the audience has ahead: a low sun in here is in their eyes. What the stage has ahead only shows with the
                 sun in it, hatched: it is behind the audience and must not read as theirs (the legend under the plan names it). -->
            <g class="sun__figure" class:is-unset={shownFacing == null} transform={`rotate(${shownFacing ?? 0})`}>
              <path class="sun__fan" class:is-lit={read?.side === 'audience'} d={FAN} />
              {#if read?.side === 'stage'}
                <path class="sun__fan sun__fan--stage" d={FAN} transform="rotate(180)" style:fill={`url(#${uid}-hatch)`} data-testid="sun-fan-stage" />
              {/if}
              <rect class="sun__stage" x="-20" y={STAGE_Y - 5} width="40" height="10" rx="2" />
              <path class="sun__rows" d={ROWS} />
            </g>
            <!-- Said without a saved direction too, faint as the figure: the drawing names its two halves from the first look. -->
            <text class="sun__word" class:is-unset={shownFacing == null} x={words.stage.x} y={words.stage.y} text-anchor={words.stage.anchor}>{t('sun.stage', locale)}</text>
            <text class="sun__word" class:is-unset={shownFacing == null} x={words.crowd.x} y={words.crowd.y} text-anchor={words.crowd.anchor}>{t('sun.audience', locale)}</text>

            <!-- The sun's way round the site: thin from the load-in, thick through the performance. -->
            {#if dayArc.length}<path class="sun__way" d={pathOf(dayArc)} />{/if}
            {#if showArc.length}<path class="sun__way sun__way--show" d={pathOf(showArc)} />{/if}
            {#if disc}
              <g transform={`translate(${disc.x.toFixed(1)} ${disc.y.toFixed(1)})`} data-testid="sun-disc">
                <circle class="sun__halo" r="13.5" />
                {#each RAYS as r, i (i)}<line class="sun__sunray" x1={r.a.x} y1={r.a.y} x2={r.b.x} y2={r.b.y} />{/each}
                <circle class="sun__disc" r="6.5" />
              </g>
            {/if}
            {#each rimLabels as l (l.key)}
              <text class="sun__hourmark" class:is-now={l.now} x={l.x} y={l.y} text-anchor={l.anchor}>{l.text}</text>
            {/each}
          </g>

          {#if canEdit}
            <!-- The knob: the one thing on the plan that takes the finger, so the page still scrolls over the rest. -->
            <g transform={`rotate(${shownFacing ?? 0})`}>
              <line class="sun__stem" x1="0" y1={STAGE_Y - 5} x2="0" y2={KNOB_Y + 9} aria-hidden="true" />
              <g
                class="sun__knob"
                role="slider"
                tabindex="0"
                aria-label={t('sun.facing_label', locale)}
                aria-valuemin={0}
                aria-valuemax={359}
                aria-valuenow={shownFacing ?? undefined}
                aria-valuetext={shownFacing != null ? t('sun.facing_value', locale, { dir: toOf(shownFacing) }) : undefined}
                data-testid="sun-knob"
                onpointerdown={down}
                onpointermove={move}
                onpointerup={up}
                onpointercancel={cancel}
                onkeydown={key}
              >
                <circle class="sun__knob-reach" cy={KNOB_Y} r={KNOB_REACH} />
                <circle class="sun__knob-dot" cy={KNOB_Y} r="9" />
                <path class="sun__knob-mark" d={`M-2 ${KNOB_Y - 3.2}L-5 ${KNOB_Y}L-2 ${KNOB_Y + 3.2}M2 ${KNOB_Y - 3.2}L5 ${KNOB_Y}L2 ${KNOB_Y + 3.2}`} />
              </g>
            </g>
          {/if}
        </svg>
        <p class="sun__legend" data-testid="sun-legend">{t(read?.side === 'stage' ? 'sun.fan_legend_stage' : 'sun.fan_legend', locale)}</p>

        <div class="sun__turn">
          {#if canEdit}
            <Button variant="secondary" size="s" label={t('sun.turn_left', locale)} onclick={() => turn(-15)}>
              <svg viewBox="0 0 16 16" width="16" height="16" class="sun__turn-mark" aria-hidden="true"><path d="M2 8a6 6 0 1 0 6-6 6.5 6.5 0 0 0-4.5 1.8L2 5.3" /><path d="M2 2v3.3h3.3" /></svg>
            </Button>
          {/if}
          <p class="sun__turn-say" data-testid="sun-facing">
            {shownFacing != null ? t('sun.facing_value', locale, { dir: toOf(shownFacing) }) : t(canEdit ? 'sun.facing_ask' : 'sun.facing_unset', locale)}
          </p>
          {#if canEdit}
            <Button variant="secondary" size="s" label={t('sun.turn_right', locale)} onclick={() => turn(15)}>
              <svg viewBox="0 0 16 16" width="16" height="16" class="sun__turn-mark" aria-hidden="true"><path d="M14 8a6 6 0 1 1-6-6c1.7 0 3.3.7 4.5 1.8L14 5.3" /><path d="M14 2v3.3h-3.3" /></svg>
            </Button>
          {/if}
        </div>
      </div>

      <div class="sun__side">
        {#if fix}
          {@const to = fix.to}
          <Proposal what={fix.what} {locale} shape="block" data-testid="sun-fix" onclick={() => void send(to)}>
            <span class="sun__fix-what">{fix.what}</span>
            <span class="sun__fix-why">{fix.why}</span>
          </Proposal>
        {/if}

        <div class="sun__time">
          <p class="sun__at" data-testid="sun-at">{caption}</p>
          <label class="sun__hour">
            <span class="eyebrow eyebrow--sub">{t('sun.hour', locale)}</span>
            <input
              type="range"
              min={win.from}
              max={win.to}
              step={300_000}
              value={atMs}
              aria-valuetext={hm(atMs)}
              oninput={(e) => (picked = Number(e.currentTarget.value))}
              data-testid="sun-hour"
            />
            <output class="sun__zerotour-at">{hm(atMs)}</output>
          </label>
          <div class="sun__moments" role="group" aria-label={t('sun.moments', locale)}>
            {#each marks as m (m.key)}
              {@const inside = m.at >= win.from && m.at <= win.to}
              <button type="button" class="sun__moment hit" disabled={!inside} aria-pressed={Math.abs(atMs - m.at) < 150_000} onclick={() => (picked = m.at)}>
                <span class="eyebrow eyebrow--sub">{t(`sun.${m.key}`, locale)}</span>
                <span class="sun__moment-at">{hm(m.at)}</span>
              </button>
            {/each}
          </div>
        </div>

        {#if canLook}
          <div class="sun__look">
            <Button variant="secondary" size="s" onclick={look}>{t('sun.look', locale)}</Button>
            <p class="sun__quiet">{t('sun.look_why', locale)}</p>
          </div>
        {:else}
          <p class="sun__quiet">{t('sun.look_phone', locale)}</p>
        {/if}
        {#if fromKey}<p class="sun__quiet">{t(fromKey, locale)}</p>{/if}
      </div>
    </div>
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
    facing={shownFacing}
    onface={canEdit ? send : undefined}
    onclose={() => (looking = false)}
    {locale}
  />
{/if}

<style>
  @layer components {
    .sun {
      display: grid;
      gap: var(--space-s);
      container-type: inline-size;
    }

    .sun__head {
      display: grid;
      gap: var(--space-2xs);
    }

    .sun__say {
      margin: 0;
      font-size: var(--text-l);
      line-height: var(--text-line-height);
      text-wrap: balance;
    }

    .sun__quiet {
      margin: 0;
      color: var(--text-muted);
      font-size: var(--text-s);
      text-wrap: pretty;
    }

    /* Narrow: the plan, then what turns and times it. Wide: side by side. */
    .sun__body {
      display: grid;
      gap: var(--space-m);
    }

    @container (min-width: 40rem) {
      .sun__body {
        grid-template-columns: var(--sun-plan) minmax(0, 1fr);
        align-items: start;
        gap: var(--space-l);
      }
    }

    .sun__plan {
      display: grid;
      justify-items: center;
      gap: var(--space-xs);
    }

    .sun__side {
      display: grid;
      gap: var(--space-m);
      align-content: start;
    }

    .sun__svg {
      inline-size: min(100%, var(--sun-plan));
      block-size: auto;
      user-select: none;
      overflow: visible;
    }

    .sun__rim {
      fill: none;
      stroke: var(--border-color-dark);
      stroke-width: var(--line-hairline);
    }

    .sun__wind {
      fill: var(--text-faint);
      font-size: var(--sun-plan-text);
    }

    .sun__wind--n {
      fill: var(--text-color);
      font-weight: 600;
    }

    .sun__figure.is-unset,
    .sun__word.is-unset {
      opacity: var(--disabled-opacity);
    }

    .sun__fan {
      fill: var(--sun-glare);
    }

    .sun__fan.is-lit {
      fill: var(--sun-glare-on);
    }

    /* What the stage has ahead: hatched and edged, so it is told from the audience's by more than a darker grey. */
    .sun__fan--stage {
      stroke: var(--sun-hatch);
      stroke-width: var(--line-hairline);
    }

    .sun__hatch {
      stroke: var(--sun-hatch);
      stroke-width: var(--line-thin);
    }

    .sun__sunray {
      stroke: var(--sun-arc);
      stroke-width: var(--line-thin);
      stroke-linecap: round;
    }

    .sun__stage {
      fill: var(--text-color);
    }

    .sun__rows {
      fill: none;
      stroke: var(--text-muted);
      stroke-width: var(--line-thick);
      stroke-linecap: round;
    }

    .sun__word,
    .sun__hourmark {
      fill: var(--text-muted);
      font-size: var(--sun-plan-text);
      paint-order: stroke;
      stroke: var(--bg);
      stroke-width: var(--line-thick);
      stroke-linejoin: round;
    }

    .sun__hourmark {
      font-family: var(--font-mono);
      font-variant-numeric: tabular-nums;
    }

    .sun__hourmark.is-now {
      fill: var(--text-color);
      font-weight: 600;
    }

    /* The sun is drawn in ink, never in a colour of signal (rule 20: the one amber is hurry). */
    .sun__way {
      fill: none;
      stroke: var(--sun-arc);
      stroke-width: var(--line-thin);
      stroke-linecap: round;
    }

    .sun__way--show {
      stroke-width: var(--line-bar);
    }

    .sun__disc {
      fill: var(--sun);
    }

    /* The page's own ground under the sun, so its way and the rim do not cross its rays. */
    .sun__halo {
      fill: var(--bg);
    }

    .sun__stem {
      stroke: var(--text-color);
      stroke-width: var(--line-hairline);
    }

    .sun__knob {
      cursor: grab;
      touch-action: none;
      outline: none;
    }

    .sun__knob:active {
      cursor: grabbing;
    }

    .sun__knob-reach {
      fill: transparent;
    }

    .sun__knob-dot {
      fill: var(--bg);
      stroke: var(--text-color);
      stroke-width: var(--line-thin);
    }

    .sun__knob-mark,
    .sun__turn-mark {
      fill: none;
      stroke: var(--text-color);
      stroke-width: var(--line-thin);
      stroke-linecap: round;
      stroke-linejoin: round;
    }

    .sun__turn-mark {
      stroke: currentColor;
    }

    .sun__knob:focus-visible .sun__knob-dot {
      stroke: var(--focus-color);
      stroke-width: var(--line-thick);
    }

    .sun__turn {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      align-items: center;
      gap: var(--space-s);
      inline-size: min(100%, var(--sun-plan));
    }

    .sun__turn-say {
      grid-column: 2;
      margin: 0;
      text-align: center;
      text-wrap: balance;
    }

    .sun__fix-what {
      font-weight: 600;
    }

    .sun__fix-why {
      font-weight: 400;
      font-size: var(--text-s);
    }

    .sun__time {
      display: grid;
      gap: var(--space-2xs);
    }

    .sun__at {
      margin: 0;
      color: var(--text-muted);
      text-wrap: pretty;
    }

    .sun__hour {
      display: grid;
      grid-template-columns: auto 1fr auto;
      align-items: center;
      gap: var(--space-s);
      min-block-size: var(--touch-target);
    }

    .sun__hour input {
      inline-size: 100%;
      min-block-size: var(--touch-target);
      margin: 0;
      accent-color: var(--sun);
    }

    .sun__zerotour-at {
      font-family: var(--font-mono);
      font-variant-numeric: tabular-nums;
    }

    .sun__moments {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-xs) var(--space-m);
    }

    /* A moment of the day: its name over its hour; the one the sun is at, underlined and a step heavier. */
    .sun__moment {
      appearance: none;
      display: grid;
      justify-items: start;
      margin: 0;
      padding: 0 0 var(--space-2xs);
      border: 0;
      border-block-end: var(--line) solid transparent;
      background: none;
      color: inherit;
      font: inherit;
      text-align: start;
      cursor: pointer;
    }

    .sun__moment:disabled {
      cursor: default;
    }

    .sun__moment[aria-pressed='true'] {
      border-block-end-color: var(--text-color);
    }

    .sun__moment[aria-pressed='true'] .sun__moment-at {
      font-weight: 600;
    }

    .sun__moment:focus-visible {
      outline: var(--focus-width) solid var(--focus-color);
      outline-offset: var(--focus-offset);
    }

    .sun__moment-at {
      font-variant-numeric: tabular-nums;
    }

    .sun__look {
      display: grid;
      justify-items: start;
      gap: var(--space-2xs);
    }

    .sun__acts {
      display: flex;
      gap: var(--space-s);
    }

    /* The fan says its name: what the audience has ahead, or the stage (Marco, 03-12). */
    .sun__legend {
      margin: 0;
      inline-size: min(100%, var(--sun-plan));
      font-size: var(--text-s);
      color: var(--text-muted);
      text-align: center;
      text-wrap: balance;
    }
  }
</style>
