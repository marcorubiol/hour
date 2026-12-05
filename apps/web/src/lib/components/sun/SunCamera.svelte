<script lang="ts" module>
  /** Remembered on the device: the explanation was read once (ADR-297's way). Nothing else is kept. */
  const SEEN_KEY = 'zerotour.sun-camera';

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
   * LOOKING AT THE SUN THROUGH THE CAMERA (217b, ADR-328). The rear camera
   * full screen and, over it, the sun's arc of the performance's day with
   * its hours, the load-in, the start, the end and the sunset, and the sun
   * at the chosen hour, placed by the phone's compass and tilt
   * (`$lib/sun-camera`). Standing where the audience would be, whatever
   * hides the sun at that hour casts the shade.
   *
   * One sentence at the foot always says what is seen or which way to move
   * the phone. «On screen» is what the top bar and the foot leave free: the
   * foot is measured, and with the phone lying down it stands at the side so
   * the sky keeps the height. «El público mira hacia aquí» saves where the
   * phone points as where the audience looks: on site nobody knows where
   * north is, the phone does. It says «saved» only once it is. The compass's
   * correction is folded away under its own question.
   *
   * It is a dialog: the focus stays inside while it is open and goes back
   * to what opened it.
   *
   * Nothing leaves the phone: the image is never drawn anywhere but the
   * screen, the position is the venue's (or the one already in memory), and
   * only «explained» is remembered.
   */
  import { onMount, untrack } from 'svelte';
  import { tHere, type Locale } from '$lib/i18n';
  import { hourMark, timeInTz, wallClockToInstant } from '$lib/datetime';
  import { sunAt, sunDay, sunMarks, turnBetween, wholeHours, windOf, SUNSET_ALT, type SunPoint } from '$lib/sun';
  import {
    blendPose,
    cameraAim,
    cameraGuide,
    cameraPose,
    clearView,
    inClear,
    iosOffsetStep,
    labelSpot,
    project,
    trimPose,
    visibleFov,
    horizonAt,
    type CameraPose,
  } from '$lib/sun-camera';

  interface Props {
    point: { lat: number; lng: number };
    day: string;
    tz: string;
    loadInAt: string | null;
    /** The start, null without a time (no mark then). */
    startMs: number | null;
    loadOutAt: string | null;
    atMs: number;
    from: number;
    to: number;
    /** False when iOS was asked for the motion sensors and said no: nothing opens. */
    motionOk?: boolean;
    /** Where the audience looks, as saved. */
    facing?: number | null;
    /** Saves where the phone points as where the audience looks, and answers whether it was saved; absent for who cannot edit. */
    onface?: (deg: number) => Promise<boolean>;
    onclose: () => void;
    locale: Locale;
  }

  let { point, day, tz, loadInAt, startMs, loadOutAt, atMs = $bindable(), from, to, motionOk = true, facing = null, onface, onclose, locale }: Props = $props();
  const t = tHere();
  const uid = $props.id();

  type Step = 'ask' | 'starting' | 'live' | 'denied' | 'nocompass' | 'nomotion';
  // Where it opens is decided once, when it opens.
  let step = $state<Step>(!untrack(() => motionOk) ? 'nomotion' : cameraExplained() ? 'starting' : 'ask');
  let video = $state<HTMLVideoElement | null>(null);
  let root = $state<HTMLDivElement | null>(null);
  let closeBtn = $state<HTMLButtonElement | null>(null);
  let stream: MediaStream | null = null;
  /** Mounted and not closed: every await checks it, so a close mid-start leaves nothing on. */
  let alive = true;
  /** A start under way: a second tap does not open a second camera. */
  let starting = false;
  let w = $state(0);
  let h = $state(0);
  let topH = $state(0);
  let foot = $state({ w: 0, h: 0 });
  let videoSize = $state({ w: 0, h: 0 });
  /** The pose as the sensors give it, smoothed; the fine adjustment turns it when drawn. */
  let pose = $state<CameraPose | null>(null);
  let trim = $state(0);

  // ── sensors ─────────────────────────────────────────────────────────────
  let absoluteSeen = false;
  let iosOffset: number | null = null;
  /** iOS's compass is magnetic north (Android's absolute alpha is true north): the line below says so. */
  let magnetic = $state(false);
  const screenAngle = () => screen.orientation?.angle ?? (window as { orientation?: number }).orientation ?? 0;

  // The newest reading waits for the next frame: the sensors speak at 60 Hz or more, the screen draws once.
  let target: CameraPose | null = null;
  let frame = 0;
  function setPose(alpha: number, beta: number, gamma: number) {
    target = cameraPose({ alpha, beta, gamma, screenAngle: screenAngle() });
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (!alive || !target) return;
      // A little smoothing: the compass shakes more than the hand.
      pose = pose ? blendPose(pose, target, 0.3) : target;
      if (step === 'starting' || step === 'live') step = 'live';
    });
  }

  function onAbsolute(e: DeviceOrientationEvent) {
    if (e.alpha == null || e.beta == null || e.gamma == null) return;
    absoluteSeen = true;
    setPose(e.alpha, e.beta, e.gamma);
  }

  function onRelative(e: DeviceOrientationEvent) {
    if (absoluteSeen || e.alpha == null || e.beta == null || e.gamma == null) return;
    const ios = e as DeviceOrientationEvent & { webkitCompassHeading?: number; webkitCompassAccuracy?: number };
    if (typeof ios.webkitCompassHeading === 'number') {
      magnetic = true;
      iosOffset = iosOffsetStep(iosOffset, {
        alpha: e.alpha,
        beta: e.beta,
        gamma: e.gamma,
        compassHeading: ios.webkitCompassHeading,
        accuracy: ios.webkitCompassAccuracy,
      });
      // Until a reading worth trusting (the phone up, the compass sure), nothing is placed.
      if (iosOffset != null) setPose(e.alpha + iosOffset, e.beta, e.gamma);
    } else if (e.absolute) {
      setPose(e.alpha, e.beta, e.gamma);
    }
  }

  let waitTimer: ReturnType<typeof setTimeout> | null = null;

  function stopTracks(s: MediaStream | null) {
    s?.getTracks().forEach((track) => track.stop());
  }

  async function start(fromGesture: boolean) {
    if (starting || !alive) return;
    starting = true;
    try {
      if (fromGesture) {
        // iOS asks inside this tap; a no keeps the camera shut and the explanation unread.
        const ok = await askOrientation();
        if (!alive) return;
        if (!ok) {
          step = 'nomotion';
          return;
        }
        rememberExplained();
      }
      step = 'starting';
      let got: MediaStream;
      try {
        got = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        });
      } catch {
        if (alive) step = 'denied';
        return;
      }
      // Closed while the browser asked: the camera it just opened goes off at once.
      if (!alive) return stopTracks(got);
      stream = got;
      if (video) {
        video.srcObject = stream;
        void video.play().catch(() => {});
      }
      window.addEventListener('deviceorientationabsolute', onAbsolute as EventListener);
      window.addEventListener('deviceorientation', onRelative);
      waitTimer = setTimeout(() => {
        if (pose || !alive) return;
        step = 'nocompass';
        release();
      }, 3000);
    } finally {
      starting = false;
    }
  }

  /** Everything off: the camera, the sensors, the frame. */
  function release() {
    if (waitTimer) clearTimeout(waitTimer);
    waitTimer = null;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    window.removeEventListener('deviceorientationabsolute', onAbsolute as EventListener);
    window.removeEventListener('deviceorientation', onRelative);
    stopTracks(stream);
    stream = null;
    if (video) video.srcObject = null;
  }

  function stop() {
    alive = false;
    release();
  }

  /** The page hidden or left (another app, the lock): the camera goes off and the view closes. */
  function away() {
    if (document.visibilityState === 'hidden' || !document.visibilityState) {
      stop();
      onclose();
    }
  }

  onMount(() => {
    // What opened it gets the focus back when it closes.
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeBtn?.focus();
    if (step === 'starting') void start(false);
    const onPageHide = () => {
      stop();
      onclose();
    };
    document.addEventListener('visibilitychange', away);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      document.removeEventListener('visibilitychange', away);
      window.removeEventListener('pagehide', onPageHide);
      stop();
      if (opener?.isConnected) opener.focus();
    };
  });

  // ── drawing ─────────────────────────────────────────────────────────────
  let fov = $derived(visibleFov({ videoW: videoSize.w, videoH: videoSize.h, screenW: w || 1, screenH: h || 1 }));
  let view = $derived({ w, h, fovH: fov.h, fovV: fov.v });
  let today = $derived(sunDay(day, point.lat, point.lng));
  const hm = (ms: number) => hourMark(timeInTz(new Date(ms).toISOString(), tz));
  const up = (s: SunPoint) => s.altitude > SUNSET_ALT;

  function pathOf(samples: SunPoint[], p: CameraPose): string {
    let d = '';
    let pen = false;
    let last: { x: number; y: number } | null = null;
    for (const s of samples) {
      const q = up(s) ? project(s, p, view) : null;
      // Break the line when a point falls behind or under the horizon, or the jump crosses the screen.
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

  // The day in the venue's clock, for a sun that neither rises nor sets (polar).
  let dayFrom = $derived(Date.parse(wallClockToInstant(`${day}T00:00`, tz) ?? `${day}T00:00:00Z`));
  let dayArc = $derived(sample(today.rise ?? dayFrom, today.set ?? dayFrom + 86_400_000, 6));
  let showArc = $derived(sample(from, to, 3));
  let marks = $derived(
    sunMarks({
      lat: point.lat,
      lng: point.lng,
      loadInMs: loadInAt ? Date.parse(loadInAt) : null,
      startMs,
      loadOutMs: loadOutAt ? Date.parse(loadOutAt) : null,
      setMs: today.set,
      win: { from, to },
    }).filter((m) => m.drawn),
  );

  const textW = (s: string) => s.length * 7.5 + 4;

  let drawn = $derived.by(() => {
    if (!pose || !w || !h) return null;
    const look = trimPose(pose, trim);
    // On screen is what the top bar and the foot leave free: a sun or an hour under them is not seen.
    const clear = clearView({ w, h, top: topH, foot });
    const frame = { w, h, top: topH, right: clear.right };
    const sun = sunAt(atMs, point.lat, point.lng);
    const disc = up(sun) ? project(sun, look, view) : null;
    const onScreen = disc != null && inClear(disc, clear);
    const at = hm(atMs);
    // The disc says what it is and its hour; a moment it stands on gives it its name («Sol 21h · Inicio») and keeps only its dot.
    let sunLabel = t('sun.cam_sun', locale, { at });
    const placed: Array<{ key: string; x: number; y: number; label: string; spot: ReturnType<typeof labelSpot>; mark: boolean }> = [];
    for (const m of marks) {
      const q = project(m, look, view);
      if (!q) continue;
      const under = onScreen && disc && Math.hypot(q.x - disc.x, q.y - disc.y) < 28;
      if (under) sunLabel += ` · ${t(`sun.${m.key}`, locale)}`;
      const label = under ? '' : `${t(`sun.${m.key}`, locale)} ${hm(m.at)}`;
      placed.push({ key: `m${m.at}`, ...q, label: inClear(q, clear) ? label : '', spot: labelSpot(q, frame, textW(label)), mark: true });
    }
    for (const at of wholeHours(today.rise ?? dayFrom, today.set ?? dayFrom + 86_400_000, tz)) {
      const s = sunAt(at, point.lat, point.lng);
      if (!up(s)) continue;
      const q = project(s, look, view);
      // An hour whose place a mark already names says nothing more.
      if (!q || !inClear(q, clear) || placed.some((m) => Math.hypot(m.x - q.x, m.y - q.y) < 28)) continue;
      const label = hm(at);
      placed.push({ key: `h${at}`, ...q, label, spot: labelSpot(q, frame, textW(label)), mark: false });
    }
    const aim = cameraAim(look);
    const horizon = horizonAt(look, view);
    // Beside the disc, at its height: to its right, to its left near the right edge.
    const sunRight = disc ? disc.x + 24 + textW(sunLabel) <= clear.right - 10 : true;
    // What is seen, or which way to move the phone to see it: always one sentence.
    const guide = cameraGuide({ spot: disc, clear, turn: turnBetween(aim.heading, sun.azimuth), lift: sun.altitude - aim.pitch, fovH: fov.h });
    const say = !up(sun)
      ? t('sun.at_dark', locale, { at })
      : guide === 'left' || guide === 'right'
        ? t(guide === 'left' ? 'sun.cam_turn_left' : 'sun.cam_turn_right', locale, { at, dir: t(`sun.dir.${windOf(sun.azimuth)}`, locale) })
        : t(guide === 'see' ? 'sun.cam_see' : guide === 'up' ? 'sun.cam_raise' : 'sun.cam_lower', locale, { at });
    return {
      day: pathOf(dayArc, look),
      show: pathOf(showArc, look),
      placed,
      disc: onScreen && disc ? { ...disc, label: sunLabel, spot: { x: sunRight ? disc.x + 24 : disc.x - 24, y: disc.y + 5, anchor: sunRight ? 'start' : 'end' } } : null,
      say,
      aim,
      clear,
      horizon: horizon.length > 1 ? `M${horizon.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' L')}` : '',
    };
  });

  /** Where the audience was last said to look from here, and what became of it: «saved» is said only once it is. */
  let faced = $state<{ deg: number; state: 'saving' | 'saved' | 'failed' } | null>(null);
  async function face() {
    if (!drawn || !onface || faced?.state === 'saving') return;
    const deg = Math.round(drawn.aim.heading) % 360;
    faced = { deg, state: 'saving' };
    const ok = await onface(deg).catch(() => false);
    if (alive) faced = { deg, state: ok ? 'saved' : 'failed' };
  }

  /** What takes the focus inside, in order: the dialog keeps Tab within itself. */
  function stops(): HTMLElement[] {
    const all = root?.querySelectorAll<HTMLElement>('button, input, summary') ?? [];
    // `checkVisibility` leaves out what a closed <details> folds away (it still has boxes, and Tab skips it);
    // Safari before 17.4 lacks it: there, what sits inside a closed <details> (its summary aside) is left out by hand.
    return Array.from(all as unknown as HTMLElement[]).filter((el) => !(el as HTMLButtonElement).disabled && (typeof el.checkVisibility === 'function' ? el.checkVisibility() : !el.closest('details:not([open]) > :not(summary)')));
  }

  /**
   * Heard on the window before anyone else (capture): Esc closes the camera
   * and nothing under it. It opens over a sheet, a modal <dialog> that would
   * take the same Esc as its own and close with it.
   */
  function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      return onclose();
    }
    if (e.key !== 'Tab') return;
    const list = stops();
    if (!list.length) return;
    const at = list.indexOf(document.activeElement as HTMLElement);
    // Past either end, or come from outside: round to the other end.
    if (at < 0 || (e.shiftKey ? at === 0 : at === list.length - 1)) {
      e.preventDefault();
      list[e.shiftKey ? list.length - 1 : 0].focus();
    }
  }
</script>

<div
  class="cam"
  role="dialog"
  aria-modal="true"
  aria-label={t('sun.cam_title', locale)}
  data-testid="sun-camera"
  bind:this={root}
  bind:clientWidth={w}
  bind:clientHeight={h}
  style:--cam-top={`${topH}px`}
>
  <!-- svelte-ignore a11y_media_has_caption -->
  <video
    class="cam__video"
    bind:this={video}
    playsinline
    muted
    autoplay
    onloadedmetadata={() => video && (videoSize = { w: video.videoWidth, h: video.videoHeight })}
    onresize={() => video && (videoSize = { w: video.videoWidth, h: video.videoHeight })}
  ></video>

  {#if step === 'live' && drawn}
    <svg class="cam__draw" viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <!-- Nothing is drawn under the foot: an arc and its dots through the veil crossed the words on it. -->
      <defs>
        <clipPath id="{uid}-sky"><rect x="0" y="0" width={drawn.clear.right} height={drawn.clear.bottom} /></clipPath>
      </defs>
      <g clip-path="url(#{uid}-sky)">
      {#if drawn.horizon}<path class="cam__horizon" d={drawn.horizon} />{/if}
      {#if drawn.day}<path class="cam__arc cam__arc--day" d={drawn.day} />{/if}
      {#if drawn.show}<path class="cam__arc" d={drawn.show} />{/if}
      <!-- The disc first: the labels go over it, never under. -->
      {#if drawn.disc}<circle class="cam__disc" cx={drawn.disc.x} cy={drawn.disc.y} r="14" data-testid="sun-camera-disc" />{/if}
      {#each drawn.placed as p (p.key)}
        <circle class={p.mark ? 'cam__mark' : 'cam__hour'} cx={p.x} cy={p.y} r={p.mark ? 5 : 3} />
        <text class="cam__label" class:cam__label--mark={p.mark} x={p.spot.x} y={p.spot.y} text-anchor={p.spot.anchor}>{p.label}</text>
      {/each}
      {#if drawn.disc}
        <text class="cam__label cam__label--mark" x={drawn.disc.spot.x} y={drawn.disc.spot.y} text-anchor={drawn.disc.spot.anchor}>{drawn.disc.label}</text>
      {/if}
      </g>
    </svg>
  {/if}

  <header class="cam__top" bind:clientHeight={topH}>
    <p class="cam__aim">
      {#if step === 'live' && drawn}
        {t('sun.cam_heading', locale, { dir: t(`sun.to.${windOf(drawn.aim.heading)}`, locale) })}
      {:else}
        {t('sun.cam_title', locale)}
      {/if}
    </p>
    <button type="button" class="cam__close" bind:this={closeBtn} onclick={onclose}>{t('sun.cam_close', locale)}</button>
  </header>

  {#if step === 'ask'}
    <div class="cam__card">
      <ol class="cam__how">
        <li>{t('sun.cam_how_1', locale)}</li>
        <li>{t('sun.cam_how_2', locale)}</li>
      </ol>
      <p class="cam__small">{t('sun.cam_how_3', locale)}</p>
      <div class="cam__card-acts">
        <button type="button" class="cam__btn cam__btn--lead" onclick={() => start(true)}>{t('sun.cam_open', locale)}</button>
        <button type="button" class="cam__btn" onclick={onclose}>{t('sun.cam_not_now', locale)}</button>
      </div>
    </div>
  {:else if step === 'denied' || step === 'nocompass' || step === 'nomotion'}
    <div class="cam__card" role="status">
      <p>{t(step === 'denied' ? 'sun.cam_denied' : step === 'nomotion' ? 'sun.cam_no_motion' : 'sun.cam_no_compass', locale)}</p>
      <div class="cam__card-acts"><button type="button" class="cam__btn" onclick={onclose}>{t('sun.cam_close', locale)}</button></div>
    </div>
  {:else if step === 'starting'}
    <p class="cam__note cam__note--mid" role="status">{t('sun.cam_waiting', locale)}</p>
  {/if}

  {#if step === 'live'}
    <footer class="cam__foot" bind:clientWidth={foot.w} bind:clientHeight={foot.h} data-testid="sun-camera-foot">
      {#if drawn}<p class="cam__say" role="status" data-testid="sun-camera-say">{drawn.say}</p>{/if}
      <label class="cam__row">
        <span>{t('sun.hour', locale)}</span>
        <input type="range" min={from} max={to} step={300_000} bind:value={atMs} />
        <output>{hm(atMs)}</output>
      </label>
      {#if onface}
        <div class="cam__face">
          <button type="button" class="cam__btn" onclick={face} aria-busy={faced?.state === 'saving'} data-testid="sun-camera-face">{t('sun.cam_face', locale)}</button>
          <p class="cam__small" role="status" data-testid="sun-camera-faced">
            {#if faced?.state === 'saving'}
              {t('sun.cam_face_saving', locale)}
            {:else if faced?.state === 'failed'}
              {t('sun.cam_face_failed', locale)}
            {:else if faced}
              {t('sun.cam_faced', locale, { dir: t(`sun.to.${windOf(faced.deg)}`, locale) })}
            {:else if facing != null}
              {t('sun.facing_value', locale, { dir: t(`sun.to.${windOf(facing)}`, locale) })}
            {/if}
          </p>
        </div>
      {/if}
      <details class="cam__fix">
        <summary>{t('sun.cam_fix', locale)}</summary>
        <p class="cam__small">{t(magnetic ? 'sun.cam_drift_magnetic' : 'sun.cam_drift', locale)}</p>
        <label class="cam__row">
          <span>{t('sun.cam_trim', locale)}</span>
          <input type="range" min={-20} max={20} step={1} bind:value={trim} />
          <output>{trim > 0 ? '+' : ''}{trim}°</output>
        </label>
      </details>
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

    /* The page's ring is the brand's colour, lost on a black ground: here it is the camera's own ink. */
    .cam :focus-visible {
      outline: var(--focus-width) solid var(--sun-cam-ink);
      outline-offset: var(--focus-offset);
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

    /* No colour of signal over the camera either (rule 20): white ink, the performance's arc thicker than the day's. */
    .cam__arc {
      fill: none;
      stroke: var(--sun-cam-ink);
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
      fill: var(--sun-cam-ink);
      stroke: var(--sun-cam-shade);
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
      fill: var(--sun-cam-ink);
      stroke: var(--sun-cam-shade);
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
      gap: var(--space-s);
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

    .cam__how {
      display: grid;
      gap: var(--space-s);
      margin: 0;
      padding-inline-start: var(--space-m);
    }

    .cam__small {
      margin: 0;
      font-size: var(--text-s);
      text-shadow: var(--sun-cam-glow);
    }

    /* The one sentence of the camera: what is seen, or where to turn. */
    .cam__say {
      margin: 0;
      text-wrap: pretty;
    }

    .cam__face {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-xs) var(--space-s);
    }

    .cam__fix summary {
      min-block-size: var(--touch-target);
      align-content: center;
      font-size: var(--text-s);
      cursor: pointer;
    }

    .cam__card-acts {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-s);
    }

    .cam__row {
      color: var(--sun-cam-ink);
      display: grid;
      min-block-size: var(--touch-target);
      grid-template-columns: 6.5rem 1fr 3.5rem;
      align-items: center;
      gap: var(--space-s);
      font-size: var(--text-s);
    }

    .cam__row input {
      inline-size: 100%;
      min-block-size: var(--touch-target);
      margin: 0;
      accent-color: var(--sun-cam-ink);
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

    /* cut: the phone lying down is too short for a foot across (it left a slit of sky). The foot stands at the far
       side, under the top bar, and the sky keeps the height; `clearView` reads it narrower than the screen. */
    @media (orientation: landscape) and (max-height: 32rem) {
      .cam__foot {
        inset-block-start: var(--cam-top);
        inset-inline-start: auto;
        inline-size: var(--sun-cam-aside);
        padding-inline-end: max(var(--space-m), env(safe-area-inset-right));
        align-content: end;
        gap: var(--space-xs);
        overflow-y: auto;
      }

      .cam__row {
        grid-template-columns: auto 1fr auto;
      }
    }
  }
</style>
