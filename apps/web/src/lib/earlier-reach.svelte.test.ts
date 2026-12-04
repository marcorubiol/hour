import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INTENT_MS, SCROLL_TAIL_MS, UpIntent, reachFor, wantsEarlier, watchEarlier } from './earlier-reach';

describe('UpIntent: only the reader going up asks (ADR-340 § 1)', () => {
  it('starts idle: opening the view is not going up', () => {
    expect(new UpIntent().active(0)).toBe(false);
  });

  it('an upward input lives a moment, and the scroll it sets moving keeps it alive', () => {
    const i = new UpIntent();
    i.input(true, 1000);
    expect(i.active(1000 + INTENT_MS)).toBe(true);
    // Momentum: scroll frames keep coming.
    i.scrolled(1000 + INTENT_MS);
    expect(i.active(1000 + INTENT_MS + SCROLL_TAIL_MS)).toBe(true);
    expect(i.active(1000 + INTENT_MS + SCROLL_TAIL_MS + 1)).toBe(false);
  });

  it('a scroll with no input before it (a jump, an anchoring, the lens sending the page up) is not going up', () => {
    const i = new UpIntent();
    i.scrolled(5000);
    expect(i.active(5000)).toBe(false);
    i.input(true, 0);
    i.scrolled(5000);
    expect(i.active(5000)).toBe(false);
  });

  it('going down ends it, and a load spends it', () => {
    const i = new UpIntent();
    i.input(true, 0);
    i.input(false, 10);
    expect(i.active(10)).toBe(false);
    i.input(true, 20);
    i.spend();
    expect(i.active(20)).toBe(false);
  });
});

describe('wantsEarlier', () => {
  const at = { going: true, listTop: -100, reach: 500, busy: false };
  it('asks when going up near the top', () => expect(wantsEarlier(at)).toBe(true));
  it('not far from the top', () => expect(wantsEarlier({ ...at, listTop: -600 })).toBe(false));
  it('not while a load is on its way', () => expect(wantsEarlier({ ...at, busy: true })).toBe(false));
  it('not without going up', () => expect(wantsEarlier({ ...at, going: false })).toBe(false));
  it('near is well inside a screen', () => expect(reachFor(844)).toBe(506));
});

describe('watchEarlier on the window', () => {
  let el: HTMLElement;
  let top = 0;
  let stop: () => void;
  let ask: ReturnType<typeof vi.fn<() => void>>;
  let busy = false;
  let now = 0;
  beforeEach(() => {
    el = document.createElement('div');
    document.body.appendChild(el);
    el.getBoundingClientRect = () => ({ top }) as DOMRect;
    top = -50;
    busy = false;
    now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    ask = vi.fn<() => void>();
    stop = watchEarlier(el, ask, () => busy);
  });
  afterEach(() => {
    stop();
    el.remove();
    vi.restoreAllMocks();
  });
  const wheel = (deltaY: number) => window.dispatchEvent(new WheelEvent('wheel', { deltaY }));
  const scroll = () => window.dispatchEvent(new Event('scroll'));
  const touch = (type: string, y: number) => {
    const e = new Event(type) as Event & { touches: { clientY: number }[] };
    Object.defineProperty(e, 'touches', { value: [{ clientY: y }] });
    window.dispatchEvent(e);
  };

  it('asks nothing on its own, nor on a scroll nobody made', () => {
    scroll();
    expect(ask).not.toHaveBeenCalled();
  });

  it('a wheel turned up near the top asks once; the next needs a new going up', () => {
    wheel(-40);
    expect(ask).toHaveBeenCalledTimes(1);
    // The anchoring's own scroll does not ask again.
    scroll();
    expect(ask).toHaveBeenCalledTimes(1);
    wheel(-40);
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it('a wheel turned down, or far from the top, asks nothing', () => {
    wheel(40);
    top = -2000;
    wheel(-40);
    expect(ask).not.toHaveBeenCalled();
  });

  it('going up far from the top asks when its scroll brings the top near', () => {
    top = -2000;
    wheel(-40);
    now += 100;
    top = -100;
    scroll();
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('one load at a time', () => {
    busy = true;
    wheel(-40);
    expect(ask).not.toHaveBeenCalled();
  });

  it('a finger drawn down is going up; drawn up, it is not', () => {
    touch('touchstart', 300);
    touch('touchmove', 260);
    expect(ask).not.toHaveBeenCalled();
    touch('touchmove', 320);
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('↑ asks, ↓ does not, and a key typed in a field is nobody going up', () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    expect(ask).not.toHaveBeenCalled();
    const field = document.createElement('input');
    document.body.appendChild(field);
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    expect(ask).not.toHaveBeenCalled();
    field.remove();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp' }));
    expect(ask).toHaveBeenCalledTimes(1);
  });
});
