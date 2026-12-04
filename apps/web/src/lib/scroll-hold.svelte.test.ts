import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { growAbove, holdDelta } from './scroll-hold';

describe('holdDelta', () => {
  it('scrolls by what the element moved in the document', () => expect(holdDelta(100, 460)).toBe(360));
  it('ignores a sub-pixel', () => expect(holdDelta(100, 100.4)).toBe(0));
});

describe('growAbove: what the reader looks at does not move (ADR-340 § 1)', () => {
  /** The layout's report of a size change, as the browser sends it after a layout. */
  let report = () => {};
  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(cb: () => void) {
          report = cb;
        }
        observe() {}
        disconnect() {}
      },
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('puts the pinned element back where it was, with the browser anchoring off meanwhile', async () => {
    const el = document.createElement('div');
    document.body.appendChild(el);
    let top = 120;
    el.getBoundingClientRect = () => ({ top }) as DOMRect;
    const scrollBy = vi.fn((o: ScrollToOptions) => (top -= o.top ?? 0));
    window.scrollBy = scrollBy as unknown as typeof window.scrollBy;
    let anchorDuring = '';
    await growAbove(
      () => el,
      () => {
        anchorDuring = document.documentElement.style.overflowAnchor;
        top += 640; // a month came in above
      },
      () => Promise.resolve(),
      { holdMs: 0 },
    );
    expect(anchorDuring).toBe('none');
    expect(scrollBy).toHaveBeenCalledWith({ top: 640, behavior: 'instant' });
    expect(top).toBe(120);
    el.remove();
  });

  it('a later shift above the reader is put back when the layout reports it, before the paint (Neon C2)', async () => {
    const el = document.createElement('div');
    document.body.appendChild(el);
    // The element's place in the document, and the scroll: on screen it is the difference.
    let place = 1_200;
    let y = 1_000;
    el.getBoundingClientRect = () => ({ top: place - y }) as DOMRect;
    Object.defineProperty(window, 'scrollY', { get: () => y, configurable: true });
    window.scrollBy = ((o: ScrollToOptions) => (y += o.top ?? 0)) as unknown as typeof window.scrollBy;
    await growAbove(() => el, () => (place += 500), () => Promise.resolve(), { holdMs: 5_000 });
    expect(place - y).toBe(200);
    place -= 53; // something above shrank (Neon C2: 53 px)
    report();
    expect(place - y).toBe(200);
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
    el.remove();
  });

  it('without an element to pin, it only grows', async () => {
    const mutate = vi.fn();
    const scrollBy = vi.fn();
    window.scrollBy = scrollBy as unknown as typeof window.scrollBy;
    await growAbove(() => null, mutate, () => Promise.resolve(), { holdMs: 0 });
    expect(mutate).toHaveBeenCalledOnce();
    expect(scrollBy).not.toHaveBeenCalled();
    expect(document.documentElement.style.overflowAnchor).toBe('');
  });
});
