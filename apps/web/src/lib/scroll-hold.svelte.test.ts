import { afterEach, describe, expect, it, vi } from 'vitest';
import { growAbove, holdDelta } from './scroll-hold';

describe('holdDelta', () => {
  it('scrolls by what the element moved in the document', () => expect(holdDelta(100, 460)).toBe(360));
  it('ignores a sub-pixel', () => expect(holdDelta(100, 100.4)).toBe(0));
});

describe('growAbove: what the reader looks at does not move (ADR-340 § 1)', () => {
  afterEach(() => vi.restoreAllMocks());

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
