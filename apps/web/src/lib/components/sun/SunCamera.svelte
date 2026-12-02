<script lang="ts" module>
  /** Remembered on the device: the explanation was read once (ADR-297's way). Nothing else is kept. */
  const SEEN_KEY = 'hour.sun-camera';

  export function cameraExplained(): boolean {
    try {
      return localStorage.getItem(SEEN_KEY) === 'yes';
    } catch {
      return false;
    }
  }

  function rememberExplained() {
    try {
      localStorage.setItem(SEEN_KEY, 'yes');
    } catch {
      /* a private window: it asks again next time */
    }
  }

  type OrientationCtor = { requestPermission?: () => Promise<'granted' | 'denied'> };

  /**
   * iOS asks for the motion sensors inside a gesture
   * (`DeviceOrientationEvent.requestPermission`); elsewhere there is nothing
   * to ask. Call it from the tap that opens the camera.
   */
  export async function askOrientation(): Promise<boolean> {
    const ctor = (globalThis as { DeviceOrientationEvent?: OrientationCtor }).DeviceOrientationEvent;
    if (!ctor?.requestPermission) return true;
    try {
      return (await ctor.requestPermission()) === 'granted';
    } catch {
      return false;
    }
  }
</script>

<script lang="ts">
  /**
   * LOOKING AT THE SUN THROUGH THE CAMERA (217b, ADR-325). The rear camera
   * full screen and, over it, the sun's arc of the performance's day with
   * its hours, the load-in, the start, the end and the sunset, and the sun
   * at the chosen hour, placed by the phone's compass and tilt
   * (`$lib/sun-camera`). Standing where the stage or the audience would be,
   * whatever hides the sun at that hour casts the shade.
   *
   * Nothing leaves the phone: the image is never drawn anywhere but the
   * screen, the position is the venue's (or the one already in memory), and
   * only «explained» is remembered.
   */
  import { onMount } from 'svelte';
  import { tHere, type Locale } from '$lib/i18n';
  import { hourMark, timeInTz } from '$lib/datetime';
  import { sunAt, sunDay, windOf, bearingGap, type SunPoint } from '$lib/sun';
  import { cameraAim, cameraPose, iosAlphaOffset, project, visibleFov, horizonAt, type CameraPose } from '$lib/sun-camera';

  interface Props {
    point: { lat: number; lng: number };
    day: string;
    tz: string;
    loadInAt: string | null;
    startAt: string | null;
    endAt: string | null;
    atMs: number;
    from: number;
    to: number;
    onclose: () => void;
    locale: Locale;
  }

  let { point, day, tz, loadInAt, startAt, endAt, atMs = $bindable(), from, to, onclose, locale }: Props = $props();
  const t = tHere();

  type Step = 'ask' | 'starting' | 'live' | 'denied' | 'nocompass';
  let step = $state<Step>(cameraExplained() ? 'starting' : 'ask');
  let video = $state<HTMLVideoElement | null>(null);
  let closeBtn = $state<HTMLButtonElement | null>(null);
  let stream: MediaStream | null = null;
  let w = $state(0);
  let h = $state(0);
  let videoSize = $state({ w: 0, h: 0 });
  let pose = $state<CameraPose | null>(null);
  let trim = $state(0);

  // ── sensors ─────────────────────────────────────────────────────────────
  let absoluteSeen = false;
  let iosOffset: number | null = null;
  const screenAngle = () => screen.orientation?.angle ?? 0;
  const mix = (a: number[], b: number[], k: number) => a.map((v, i) => v + (b[i] - v) * k) as [number, number, number];

  function setPose(alpha: number, beta: number, gamma: number) {
    const next = cameraPose({ alpha, beta, gamma, screenAngle: screenAngle(), trim });
    // A little smoothing: the compass shakes more than the hand.
    pose = pose
      ? { forward: mix(pose.forward, next.forward, 0.3), right: mix(pose.right, next.right, 0.3), up: mix(pose.up, next.up, 0.3) }
      : next;
    if (step === 'starting' || step === 'live') step = 'live';
  }

  function onAbsolute(e: DeviceOrientationEvent) {
    if (e.alpha == null || e.beta == null || e.gamma == null) return;
    absoluteSeen = true;
    setPose(e.alpha, e.beta, e.gamma);
  }

  function onRelative(e: DeviceOrientationEvent) {
    if (absoluteSeen || e.alpha == null || e.beta == null || e.gamma == null) return;
    const compass = (e as DeviceOrientationEvent & { webkitCompassHeading?: number }).webkitCompassHeading;
    if (typeof compass === 'number' && compass >= 0) {
      const off = iosAlphaOffset({ alpha: e.alpha, beta: e.beta, gamma: e.gamma, compassHeading: compass });
      // Circular smoothing of the correction.
      if (iosOffset == null) iosOffset = off;
      else {
        const d = ((off - iosOffset + 540) % 360) - 180;
        iosOffset = (iosOffset + d * 0.1 + 360) % 360;
      }
      setPose(e.alpha + iosOffset, e.beta, e.gamma);
    } else if (e.absolute) {
      setPose(e.alpha, e.beta, e.gamma);
    }
  }

  let waitTimer: ReturnType<typeof setTimeout> | null = null;

  async function start(fromGesture: boolean) {
    if (fromGesture) {
      rememberExplained();
      await askOrientation();
    }
    step = 'starting';
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      });
    } catch {
      step = 'denied';
      return;
    }
    if (video) {
      video.srcObject = stream;
      void video.play().catch(() => {});
    }
    window.addEventListener('deviceorientationabsolute', onAbsolute as EventListener);
    window.addEventListener('deviceorientation', onRelative);
    waitTimer = setTimeout(() => {
      if (!pose) step = 'nocompass';
    }, 3000);
  }

  function stop() {
    if (waitTimer) clearTimeout(waitTimer);
    window.removeEventListener('deviceorientationabsolute', onAbsolute as EventListener);
    window.removeEventListener('deviceorientation', onRelative);
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
  }

  onMount(() => {
    closeBtn?.focus();
    if (step === 'starting') void start(false);
    return stop;
  });

  // ── drawing ─────────────────────────────────────────────────────────────
  let fov = $derived(visibleFov({ videoW: videoSize.w, videoH: videoSize.h, screenW: w || 1, screenH: h || 1 }));
  let view = $derived({ w, h, fovH: fov.h, fovV: fov.v });
  let today = $derived(sunDay(day, point.lat, point.lng));
  const hm = (ms: number) => hourMark(timeInTz(new Date(ms).toISOString(), tz));

  function pathOf(samples: SunPoint[], p: CameraPose): string {
    let d = '';
    let pen = false;
    let last: { x: number; y: number } | null = null;
    for (const s of samples) {
      const q = project(s, p, view);
      // Break the line when a point falls behind, or the jump crosses the screen.
      if (!q || (last && Math.hypot(q.x - last.x, q.y - last.y) > w + h)) {
        pen = false;
        last = q;
        continue;
      }
      d += `${pen ? 'L' : 'M'}${q.x.toFixed(1)} ${q.y.toFixed(1)}`;
      pen = true;
      last = q;
    }
    return d;
  }

  const sample = (a: number, b: number, stepMin: number) => {
    const out: Array<SunPoint & { at: number }> = [];
    for (let at = a; at <= b; at += stepMin * 60_000) out.push({ at, ...sunAt(at, point.lat, point.lng) });
    return out;
  };

  let dayArc = $derived.by(() => {
    const a = today.rise ?? Date.parse(`${day}T00:00:00Z`);
    const b = today.set ?? Date.parse(`${day}T23:59:00Z`);
    return sample(a, b, 6);
  });
  let showArc = $derived(sample(from, to, 3).filter((s) => s.altitude > -0.833));

  let drawn = $derived.by(() => {
    if (!pose || !w || !h) return null;
    const hours: Array<{ x: number; y: number; label: string }> = [];
    const first = Math.ceil((today.rise ?? from) / 3_600_000) * 3_600_000;
    for (let at = first; at <= (today.set ?? to); at += 3_600_000) {
      const s = sunAt(at, point.lat, point.lng);
      if (s.altitude <= 0) continue;
      const q = project(s, pose, view);
      if (q && q.x > -40 && q.x < w + 40 && q.y > -40 && q.y < h + 40) hours.push({ ...q, label: hm(at) });
    }
    const marks: Array<{ x: number; y: number; label: string }> = [];
    const mark = (key: string, iso: string | number | null) => {
      if (iso == null) return;
      const ms = typeof iso === 'number' ? iso : Date.parse(iso);
      const s = sunAt(ms, point.lat, point.lng);
      const q = project({ ...s, altitude: Math.max(0, s.altitude) }, pose!, view);
      if (q) marks.push({ ...q, label: `${t(key, locale)} ${hm(ms)}` });
    };
    mark('sun.load_in', loadInAt);
    mark('sun.start', startAt);
    mark('sun.end', endAt);
    mark('sun.set', today.set);
    // An hour whose place a mark already names says nothing more.
    const free = hours.filter((p) => !marks.some((m) => Math.hypot(m.x - p.x, m.y - p.y) < 28));
    const sun = sunAt(atMs, point.lat, point.lng);
    const disc = sun.altitude > 0 ? project(sun, pose, view) : null;
    const onScreen = disc && disc.x >= 0 && disc.x <= w && disc.y >= 0 && disc.y <= h;
    const aim = cameraAim(pose);
    const horizon = horizonAt(pose, view);
    return {
      day: pathOf(dayArc, pose),
      show: pathOf(showArc, pose),
      hours: free,
      marks,
      disc: onScreen ? disc : null,
      turn: sun.altitude > 0 && !onScreen && bearingGap(sun.azimuth, aim.heading) > 10 ? windOf(sun.azimuth) : null,
      aim,
      horizon: horizon.length > 1 ? `M${horizon.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' L')}` : '',
    };
  });

  function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape') onclose();
  }
</script>

<svelte:window onkeydown={onKey} />

<div class="cam" role="dialog" aria-modal="true" aria-label={t('sun.cam_title', locale)} data-testid="sun-camera" bind:clientWidth={w} bind:clientHeight={h}>
  <!-- svelte-ignore a11y_media_has_caption -->
  <video
    class="cam__video"
    bind:this={video}
    playsinline
    muted
    autoplay
    onloadedmetadata={() => video && (videoSize = { w: video.videoWidth, h: video.videoHeight })}
  ></video>

  {#if step === 'live' && drawn}
    <svg class="cam__draw" viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      {#if drawn.horizon}<path class="cam__horizon" d={drawn.horizon} />{/if}
      {#if drawn.day}<path class="cam__arc cam__arc--day" d={drawn.day} />{/if}
      {#if drawn.show}<path class="cam__arc" d={drawn.show} />{/if}
      {#each drawn.hours as p (p.label)}
        <circle class="cam__hour" cx={p.x} cy={p.y} r="3" />
        <text class="cam__label" x={p.x + 7} y={p.y - 7}>{p.label}</text>
      {/each}
      {#each drawn.marks as m (m.label)}
        <circle class="cam__mark" cx={m.x} cy={m.y} r="5" />
        <text class="cam__label cam__label--mark" x={m.x + 9} y={m.y + 16}>{m.label}</text>
      {/each}
      {#if drawn.disc}<circle class="cam__disc" cx={drawn.disc.x} cy={drawn.disc.y} r="14" data-testid="sun-camera-disc" />{/if}
    </svg>
  {/if}

  <header class="cam__top">
    <p class="cam__aim">
      {#if step === 'live' && drawn}
        {t('sun.cam_heading', locale, { dir: t(`sun.dir.${windOf(drawn.aim.heading)}`, locale), deg: Math.round(drawn.aim.heading) })}
      {:else}
        {t('sun.cam_title', locale)}
      {/if}
    </p>
    <button type="button" class="cam__close" bind:this={closeBtn} onclick={onclose}>{t('sun.cam_close', locale)}</button>
  </header>

  {#if step === 'ask'}
    <div class="cam__card">
      <p>{t('sun.cam_explain', locale)}</p>
      <div class="cam__card-acts">
        <button type="button" class="cam__btn cam__btn--lead" onclick={() => start(true)}>{t('sun.cam_open', locale)}</button>
        <button type="button" class="cam__btn" onclick={onclose}>{t('sun.cam_not_now', locale)}</button>
      </div>
    </div>
  {:else if step === 'denied' || step === 'nocompass'}
    <div class="cam__card" role="status">
      <p>{t(step === 'denied' ? 'sun.cam_denied' : 'sun.cam_no_compass', locale)}</p>
      <div class="cam__card-acts"><button type="button" class="cam__btn" onclick={onclose}>{t('sun.cam_close', locale)}</button></div>
    </div>
  {:else if step === 'starting'}
    <p class="cam__note cam__note--mid" role="status">{t('sun.cam_waiting', locale)}</p>
  {/if}

  {#if step === 'live'}
    <footer class="cam__foot">
      {#if drawn?.turn}<p class="cam__note" role="status">{t('sun.cam_turn', locale, { dir: t(`sun.dir.${drawn.turn}`, locale) })}</p>{/if}
      <label class="cam__row">
        <span>{t('sun.hour', locale)}</span>
        <input type="range" min={from} max={to} step={300_000} bind:value={atMs} />
        <output>{hm(atMs)}</output>
      </label>
      <label class="cam__row">
        <span>{t('sun.cam_trim', locale)}</span>
        <input type="range" min={-20} max={20} step={1} bind:value={trim} />
        <output>{trim > 0 ? '+' : ''}{trim}°</output>
      </label>
      <p class="cam__note">{t('sun.cam_drift', locale)}</p>
    </footer>
  {/if}
</div>

<style>
  @layer components {
    .cam {
      position: fixed;
      inset: 0;
      z-index: var(--z-modal);
      background: var(--sun-cam-ground);
      color: var(--sun-cam-ink);
      overflow: hidden;
    }

    .cam__video {
      position: absolute;
      inset: 0;
      inline-size: 100%;
      block-size: 100%;
      object-fit: cover;
    }

    .cam__draw {
      position: absolute;
      inset: 0;
      inline-size: 100%;
      block-size: 100%;
      pointer-events: none;
    }

    .cam__horizon {
      fill: none;
      stroke: var(--sun-cam-ink);
      stroke-width: var(--line-hairline);
      stroke-dasharray: var(--line-bar) var(--line-bar);
      opacity: var(--disabled-opacity);
    }

    .cam__arc {
      fill: none;
      stroke: var(--sun);
      stroke-width: var(--line-bar);
      stroke-linecap: round;
      filter: drop-shadow(var(--sun-cam-glow));
    }

    .cam__arc--day {
      stroke: var(--sun-cam-ink);
      stroke-width: var(--line-thin);
      stroke-dasharray: var(--line) var(--line-bar);
    }

    .cam__hour {
      fill: var(--sun-cam-ink);
    }

    .cam__mark {
      fill: var(--sun);
      stroke: var(--sun-cam-ink);
      stroke-width: var(--line);
    }

    .cam__label {
      fill: var(--sun-cam-ink);
      font-family: var(--font-mono);
      font-size: var(--text-s);
      paint-order: stroke;
      stroke: var(--sun-cam-shade);
      stroke-width: var(--line-thick);
    }

    .cam__label--mark {
      font-family: var(--font-sans);
      font-weight: 600;
    }

    .cam__disc {
      fill: var(--sun);
      stroke: var(--sun-cam-ink);
      stroke-width: var(--line-thick);
      filter: drop-shadow(var(--sun-cam-glow));
    }

    .cam__top,
    .cam__foot {
      position: absolute;
      inset-inline: 0;
      padding: var(--space-s) var(--space-m);
      background: var(--sun-cam-veil);
    }

    .cam__top {
      inset-block-start: 0;
      padding-block-start: max(var(--space-s), env(safe-area-inset-top));
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-s);
    }

    .cam__foot {
      inset-block-end: 0;
      padding-block-end: max(var(--space-s), env(safe-area-inset-bottom));
      display: grid;
      gap: var(--space-xs);
    }

    .cam__aim {
      margin: 0;
      font-family: var(--font-mono);
      font-size: var(--text-s);
    }

    .cam__close,
    .cam__btn {
      min-block-size: var(--piece-control);
      padding-inline: var(--space-m);
      border: var(--line-hairline) solid var(--sun-cam-ink);
      border-radius: var(--radius-circle);
      background: transparent;
      color: inherit;
      font: inherit;
    }

    .cam__btn--lead {
      background: var(--sun-cam-ink);
      color: var(--sun-cam-ground);
    }

    .cam__card {
      position: absolute;
      inset-inline: var(--space-m);
      inset-block-start: 50%;
      translate: 0 -50%;
      display: grid;
      gap: var(--space-m);
      padding: var(--space-l);
      border-radius: var(--radius-xl);
      background: var(--sun-cam-veil);
      backdrop-filter: blur(var(--space-s));
    }

    .cam__card p {
      margin: 0;
    }

    .cam__card-acts {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-s);
    }

    .cam__row {
      color: var(--sun-cam-ink);
      display: grid;
      grid-template-columns: 6.5rem 1fr 3.5rem;
      align-items: center;
      gap: var(--space-s);
      font-size: var(--text-s);
    }

    .cam__row input {
      inline-size: 100%;
      accent-color: var(--sun);
    }

    .cam__row output {
      color: var(--sun-cam-ink);
      font-family: var(--font-mono);
      font-variant-numeric: tabular-nums;
      text-align: end;
    }

    .cam__note {
      margin: 0;
      font-size: var(--text-s);
      text-shadow: var(--sun-cam-glow);
    }

    .cam__note--mid {
      position: absolute;
      inset-inline: 0;
      inset-block-start: 50%;
      text-align: center;
    }
  }
</style>
