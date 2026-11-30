<script lang="ts">
  /**
   * SLIDE TO CONFIRM (`SlideAct`, Marco 30-11): for state-changing,
   * team-notifying actions («Salimos ahora») that must never fire from an
   * accidental pocket tap or scroll, and must look unmistakably different
   * from navigation links and regular buttons.
   *
   * - Touch & mouse: drag the solid thumb past 80 % to trigger; releasing
   *   earlier springs smoothly back to 0. A plain click/tap gives a brief
   *   nudge to the right without firing.
   * - Keyboard & screen readers: standard `slider` semantics; pressing
   *   Enter, Space or End confirms cleanly.
   */
  interface Props {
    label: string;
    /** Optional secondary line (used in sheets where context adds value). */
    hint?: string;
    disabled?: boolean;
    onconfirm: () => void;
    testid?: string;
  }

  let { label, hint = '', disabled = false, onconfirm, testid }: Props = $props();

  const THRESHOLD = 0.8;

  let trackEl = $state<HTMLElement | undefined>();
  let thumbEl = $state<HTMLElement | undefined>();
  let dragging = $state(false);
  let nudging = $state(false);
  let done = $state(false);
  let startX = 0;
  let maxX = 0;
  let offsetPx = $state(0);
  let progress = $state(0);
  let nudgeTimer: ReturnType<typeof setTimeout> | null = null;
  let doneTimer: ReturnType<typeof setTimeout> | null = null;

  function measureMax(): number {
    if (!trackEl || !thumbEl) return 0;
    const style = getComputedStyle(trackEl);
    const pad = parseFloat(style.paddingInlineStart) + parseFloat(style.paddingInlineEnd);
    return Math.max(0, trackEl.clientWidth - pad - thumbEl.offsetWidth);
  }

  function reset() {
    dragging = false;
    offsetPx = 0;
    progress = 0;
  }

  function triggerConfirm() {
    done = true;
    progress = 1;
    offsetPx = maxX || measureMax();
    dragging = false;
    try {
      navigator.vibrate?.(15);
    } catch {
      /* optional haptics */
    }
    onconfirm();
    if (doneTimer) clearTimeout(doneTimer);
    doneTimer = setTimeout(() => {
      done = false;
      reset();
    }, 900);
  }

  function triggerNudge() {
    nudging = true;
    if (nudgeTimer) clearTimeout(nudgeTimer);
    nudgeTimer = setTimeout(() => {
      nudging = false;
    }, 380);
  }

  function onPointerDown(e: PointerEvent) {
    if (disabled || done || e.button > 0) return;
    maxX = measureMax();
    if (maxX <= 0) return;
    nudging = false;
    dragging = true;
    startX = e.clientX - offsetPx;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }

  function onPointerMove(e: PointerEvent) {
    if (!dragging) return;
    const dx = Math.max(0, Math.min(maxX, e.clientX - startX));
    offsetPx = dx;
    progress = maxX > 0 ? dx / maxX : 0;
  }

  function onPointerUp(e: PointerEvent) {
    if (!dragging) return;
    if ((e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    }
    const moved = offsetPx;
    if (progress >= THRESHOLD) {
      triggerConfirm();
      return;
    }
    reset();
    if (moved < 6) triggerNudge();
  }

  function onKeyDown(e: KeyboardEvent) {
    if (disabled || done) return;
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'End') {
      e.preventDefault();
      maxX = measureMax();
      triggerConfirm();
    }
  }
</script>

<div
  class="slide"
  class:slide--drag={dragging}
  class:slide--nudge={nudging}
  class:slide--done={done}
  class:slide--disabled={disabled}
  bind:this={trackEl}
  role="slider"
  tabindex={disabled ? -1 : 0}
  aria-label={label}
  aria-valuemin={0}
  aria-valuemax={100}
  aria-valuenow={Math.round(progress * 100)}
  aria-disabled={disabled}
  data-testid={testid}
  style:--slide-x={`${offsetPx}px`}
  style:--slide-p={progress}
  onpointerdown={onPointerDown}
  onpointermove={onPointerMove}
  onpointerup={onPointerUp}
  onpointercancel={onPointerUp}
  onkeydown={onKeyDown}
>
  <span class="slide__fill" aria-hidden="true"></span>
  <span class="slide__thumb" bind:this={thumbEl} aria-hidden="true">
    {#if done}
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"
        ><path d="M3.5 8.5 6.5 11.5 12.5 4.5" /></svg
      >
    {:else}
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"
        ><path d="M3 8h10M9 4l4 4-4 4" /></svg
      >
    {/if}
  </span>
  <span class="slide__text">
    <span class="slide__label">{label}</span>
    {#if hint}<span class="slide__hint">{hint}</span>{/if}
  </span>
</div>

<style>
  @layer components {
    .slide {
      --slide-pad: var(--space-2xs);
      --slide-thumb: calc(var(--piece-control) - 2 * var(--slide-pad));
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      inline-size: 100%;
      min-block-size: var(--piece-control);
      padding: var(--slide-pad);
      border: var(--line-hairline) solid var(--slide-edge, var(--surface-focus-rule));
      border-radius: var(--btn-border-radius);
      background: var(--slide-track, var(--surface-focus-act));
      color: var(--slide-ink, inherit);
      overflow: hidden;
      user-select: none;
      touch-action: pan-y;
      cursor: grab;
      transition: border-color var(--transition);
    }
    .slide:hover:not(.slide--disabled) {
      border-color: var(--slide-edge-hover, var(--surface-focus-muted));
    }
    .slide:focus-visible {
      outline: var(--focus-width) solid var(--focus-color);
      outline-offset: var(--focus-offset);
    }
    .slide--drag {
      cursor: grabbing;
    }
    .slide--disabled {
      opacity: var(--disabled-opacity);
      cursor: default;
    }
    .slide__fill {
      position: absolute;
      inset-block: 0;
      inset-inline-start: 0;
      inline-size: calc(var(--slide-pad) + var(--slide-thumb) + var(--slide-x, 0));
      background: var(--slide-fill, var(--surface-focus-act-hover));
      pointer-events: none;
      transition: inline-size var(--transition);
    }
    .slide--drag .slide__fill {
      transition: none;
    }
    .slide__thumb {
      position: absolute;
      inset-inline-start: var(--slide-pad);
      inset-block: var(--slide-pad);
      z-index: 2;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      inline-size: var(--slide-thumb);
      border-radius: calc(var(--btn-border-radius) - var(--slide-pad));
      background: var(--slide-thumb-bg, var(--surface-focus-act-commit));
      color: var(--slide-thumb-ink, var(--surface-focus-act-commit-ink));
      transform: translateX(var(--slide-x, 0));
      pointer-events: none;
      transition: transform var(--transition);
    }
    .slide--drag .slide__thumb {
      transition: none;
    }
    .slide--nudge .slide__thumb {
      animation: slide-nudge var(--duration-slow) var(--transition-timing);
    }
    @keyframes slide-nudge {
      0%,
      100% {
        transform: translateX(0);
      }
      40% {
        transform: translateX(var(--space-m));
      }
    }
    .slide__text {
      position: relative;
      z-index: 1;
      display: grid;
      justify-items: center;
      padding-inline: calc(var(--slide-thumb) + var(--space-s));
      text-align: center;
      opacity: calc(1 - var(--slide-p, 0) * 1.25);
      pointer-events: none;
    }
    .slide__label {
      font-size: var(--piece-text);
      font-weight: var(--piece-act-weight);
      line-height: 1.25;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-inline-size: 100%;
    }
    .slide__hint {
      font-size: var(--text-xs);
      color: var(--text-muted);
      line-height: 1.3;
    }
    @media (prefers-reduced-motion: reduce) {
      .slide__thumb,
      .slide__fill {
        transition: none;
      }
      .slide--nudge .slide__thumb {
        animation: none;
      }
    }
  }
</style>
