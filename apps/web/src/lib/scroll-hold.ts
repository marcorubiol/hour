/**
 * WHAT THE READER LOOKS AT DOES NOT MOVE WHEN THE PAST ARRIVES ABOVE IT
 * (ADR-340 § 1). Chrome anchors the scroll by itself (`overflow-anchor`);
 * Safari, iOS's included, does not, so the page measures and compensates,
 * and while it does the browser's own anchoring is off: two hands correcting
 * the same shift would scroll it twice.
 *
 * It pins a real element (the day or the week at the top of the viewport),
 * not a height (the runaway of 2026-08-02, kept in `planner/+page.svelte`),
 * and corrects as soon as the DOM is updated, before a frame is painted. It
 * keeps pinning for a moment after (`holdMs`): what loads on its own beat
 * above the reader (availability, absences, a tour's tray) would still push
 * them down. Those later shifts are caught by a `ResizeObserver` on the
 * element's ancestors (whatever moves it changes the height of one of
 * them; the body itself is the screen's height and never does), whose
 * answer comes after the layout and before the paint, so the correction
 * lands in the same frame as the shift (a frame's wait showed a 50 px jump
 * on a desk, Neon C2); each frame looks once more, for a shift that left
 * every height as it was.
 *
 * Only the element's place in the document is held, not its place on
 * screen: a reader who goes on scrolling is never fought.
 */

/** Where an element sits in the document, in px from its top. */
const docTop = (el: Element) => el.getBoundingClientRect().top + window.scrollY;

/** The correction for an element that moved from `was` to `now` in the
    document: scroll by the same, and nothing for a sub-pixel. */
export function holdDelta(was: number, now: number): number {
  const d = now - was;
  return Math.abs(d) > 0.5 ? d : 0;
}

const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

/** The hold running now: a newer growth ends an older one's. */
let current = 0;

/**
 * Grow the content above `find()`'s element by running `mutate`, and keep
 * that element where it was. `find` is asked again each time, because the
 * element may be drawn anew. `afterDom` waits for the DOM to be updated
 * (Svelte's `tick`). Resolves once the first correction has landed; the
 * hold goes on by itself for `holdMs`.
 */
export async function growAbove(
  find: () => Element | null,
  mutate: () => void,
  afterDom: () => Promise<void>,
  { holdMs = 1_200 }: { holdMs?: number } = {},
): Promise<void> {
  const id = ++current;
  const root = document.documentElement;
  const first = find();
  let was = first ? docTop(first) : null;
  root.style.overflowAnchor = 'none';
  const release = () => {
    if (id === current) root.style.overflowAnchor = '';
  };
  const hold = (): boolean => {
    const el = id === current && was !== null ? find() : null;
    if (!el || was === null) return false;
    const now = docTop(el);
    const d = holdDelta(was, now);
    // Instant: `html` scrolls smooth, and an anchoring is compensation, not a journey.
    if (d !== 0) window.scrollBy({ top: d, behavior: 'instant' });
    was = now;
    return true;
  };
  mutate();
  await afterDom();
  // Before the browser paints: reading the element forces the layout, so the
  // correction lands in the same frame as the growth and no frame shows it.
  if (!hold()) return release();
  const end = performance.now() + holdMs;
  const sizes = new ResizeObserver(() => hold());
  for (let a = find()?.parentElement; a && a !== document.body; a = a.parentElement) sizes.observe(a);
  void (async () => {
    while (performance.now() < end) {
      await frame();
      if (!hold()) break;
    }
    sizes.disconnect();
    release();
  })();
}
