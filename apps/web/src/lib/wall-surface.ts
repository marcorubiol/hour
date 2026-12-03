/**
 * THE SCREEN'S DARK ON THE ROOT (214, review v2 1). `theme-init.js` marks the
 * root `data-surface="wall"` before the first paint when the address carries
 * `?pared=1`, and turns the phone's bar dark, keeping each bar colour it
 * replaced in `data-content`. The public sheet then keeps that in step with
 * what it actually draws: a personal link with `?pared=1` is a sheet, and
 * «Volver a la hoja» is a sheet again without a reload, so both give the root
 * and the bar back. `wallSurface(false)` is also the page's cleanup.
 */

const SURFACE = 'data-surface';
/** Where a bar's own colour waits while the screen shows (theme-init.js writes it too). */
const SAVED = 'data-content';

export function wallSurface(on: boolean, doc: Document = document): void {
  const root = doc.documentElement;
  const bars = doc.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]');
  if (!on) {
    root.removeAttribute(SURFACE);
    for (const m of bars) {
      const saved = m.getAttribute(SAVED);
      if (saved === null) continue;
      m.setAttribute('content', saved);
      m.removeAttribute(SAVED);
    }
    return;
  }
  root.setAttribute(SURFACE, 'wall');
  const ground = hex(groundOf(doc), doc);
  for (const m of bars) {
    if (!m.hasAttribute(SAVED)) m.setAttribute(SAVED, m.getAttribute('content') ?? '');
    if (ground) m.setAttribute('content', ground);
  }
}

/**
 * The screen's ground as the root now resolves it. Read on a probe, not on
 * <html> (transparent: the body paints the canvas) nor on <body> (its colour
 * is still fading from the sheet's when this runs).
 */
function groundOf(doc: Document): string {
  const probe = doc.createElement('div');
  probe.style.cssText = 'position:absolute;visibility:hidden;transition:none;background-color:var(--bg)';
  doc.body.appendChild(probe);
  const color = getComputedStyle(probe).backgroundColor;
  probe.remove();
  return color;
}

/** A colour as the bar reads it: `oklch()` through a canvas pixel, as hex, so every browser takes it (review v2 11). */
function hex(color: string, doc: Document): string | null {
  if (!color) return null;
  let ctx: CanvasRenderingContext2D | null = null;
  try {
    ctx = doc.createElement('canvas').getContext('2d');
  } catch {
    return null;
  }
  if (!ctx) return null;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  return `#${[r, g, b].map((n) => n!.toString(16).padStart(2, '0')).join('')}`;
}
