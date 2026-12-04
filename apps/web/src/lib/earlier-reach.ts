/**
 * THE PAST ARRIVES BY ITSELF (ADR-340 § 1, tarea 233). In the Month, the
 * Agenda and the Board the months before come when the reader goes up and
 * nears the top: no door, no overpull. Two rules keep it honest:
 *
 * - **Only the reader's going up asks.** Opening the view, a jump to today,
 *   the anchoring that holds the reader in place after a load, the lens tap
 *   that sends the page to its top: none is a reader going up, so none asks.
 *   Going up is an input (a wheel turned up, a finger drawn down, ↑ PgUp
 *   Home) and the scroll it sets moving, momentum included, while that scroll
 *   keeps coming.
 * - **One load at a time, and the next only on a new going up.** A load
 *   spends the going up that asked for it; if, once anchored, the reader is
 *   still near the top and goes on up, that is a new ask.
 *
 * `UpIntent` is the rule in plain time (testable); `watchEarlier` wires it
 * to the window for a list whose top is `el`.
 */

/** How long an input keeps meaning «going up» with no scroll after it (ms). */
export const INTENT_MS = 400;
/** How long a scroll keeps it alive: the momentum's next frame comes well inside this (ms). */
export const SCROLL_TAIL_MS = 250;

export class UpIntent {
  private until = -Infinity;

  /** An input: a wheel, a finger, a key. `up` is the reader going up. */
  input(up: boolean, now: number): void {
    this.until = up ? now + INTENT_MS : -Infinity;
  }

  /** The page scrolled: a going up still alive carries on with it. */
  scrolled(now: number): void {
    if (now <= this.until) this.until = Math.max(this.until, now + SCROLL_TAIL_MS);
  }

  /** Whether the reader is going up now. */
  active(now: number): boolean {
    return now <= this.until;
  }

  /** A load spent it. */
  spend(): void {
    this.until = -Infinity;
  }
}

/** Whether to ask for the months before: the reader going up, the list's
    top within `reach` px above the viewport (or below its top edge), and
    nothing already on its way. */
export function wantsEarlier(a: { going: boolean; listTop: number; reach: number; busy: boolean }): boolean {
  return a.going && !a.busy && a.listTop > -a.reach;
}

/** How near is near: well inside a screen, so the months land before the reader does. */
export const reachFor = (viewport: number) => Math.round(viewport * 0.6);

const UP_KEYS = new Set(['ArrowUp', 'PageUp', 'Home']);
const DOWN_KEYS = new Set(['ArrowDown', 'PageDown', 'End', ' ']);
const FIELD = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';

/**
 * Watch the window for a reader going up near `el`'s top and call `ask`
 * (one at a time; `busy` says whether a load is on its way). Returns the
 * cleanup. A touch counts per move: a finger drawn down is going up.
 */
export function watchEarlier(el: HTMLElement, ask: () => void, busy: () => boolean): () => void {
  const intent = new UpIntent();
  let touchY: number | null = null;
  const check = () => {
    const now = performance.now();
    if (!wantsEarlier({ going: intent.active(now), listTop: el.getBoundingClientRect().top, reach: reachFor(window.innerHeight), busy: busy() })) return;
    intent.spend();
    ask();
  };
  const onWheel = (e: WheelEvent) => {
    if (e.deltaY === 0) return;
    intent.input(e.deltaY < 0, performance.now());
    check();
  };
  const onTouchStart = (e: TouchEvent) => {
    touchY = e.touches.length === 1 ? e.touches[0]!.clientY : null;
  };
  const onTouchMove = (e: TouchEvent) => {
    if (touchY === null || e.touches.length !== 1) return;
    const y = e.touches[0]!.clientY;
    if (y === touchY) return;
    intent.input(y > touchY, performance.now());
    touchY = y;
    check();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    if ((e.target as Element | null)?.closest?.(FIELD)) return;
    const up = UP_KEYS.has(e.key) || (e.key === ' ' && e.shiftKey);
    if (!up && !DOWN_KEYS.has(e.key)) return;
    intent.input(up, performance.now());
    check();
  };
  const onScroll = () => {
    intent.scrolled(performance.now());
    check();
  };
  const passive = { passive: true } as const;
  window.addEventListener('wheel', onWheel, passive);
  window.addEventListener('touchstart', onTouchStart, passive);
  window.addEventListener('touchmove', onTouchMove, passive);
  window.addEventListener('keydown', onKey);
  window.addEventListener('scroll', onScroll, passive);
  return () => {
    window.removeEventListener('wheel', onWheel);
    window.removeEventListener('touchstart', onTouchStart);
    window.removeEventListener('touchmove', onTouchMove);
    window.removeEventListener('keydown', onKey);
    window.removeEventListener('scroll', onScroll);
  };
}
