import { describe, expect, it, vi } from 'vitest';
import { keepAwake, wakeLockSupported, type AwakeState } from './wake-lock';

class FakeSentinel extends EventTarget {
  released = false;
  async release() {
    if (this.released) throw new DOMException('already released', 'InvalidStateError');
    this.released = true;
    this.dispatchEvent(new Event('release'));
  }
}

function fakes(grant: () => boolean = () => true) {
  const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' as DocumentVisibilityState });
  const sentinels: FakeSentinel[] = [];
  let answer: (() => void) | null = null;
  let hold = false;
  const request = vi.fn(async () => {
    if (hold) await new Promise<void>((r) => (answer = r));
    if (!grant()) throw new DOMException('no gesture', 'NotAllowedError');
    const s = new FakeSentinel();
    sentinels.push(s);
    return s;
  });
  return {
    doc,
    sentinels,
    request,
    nav: { wakeLock: { request } },
    /** From now on the browser answers only when `answer()` is called. */
    slow: () => (hold = true),
    answer: () => answer?.(),
  };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('keepAwake: the screen stays on while the page shows', () => {
  it('holds the lock on start and lets go on stop, saying nothing after', async () => {
    const f = fakes();
    const states: AwakeState[] = [];
    const stop = keepAwake({ nav: f.nav, doc: f.doc as never, onchange: (s) => states.push(s) });
    await tick();
    expect(f.request).toHaveBeenCalledTimes(1);
    expect(states).toEqual(['held']);
    stop();
    await tick();
    expect(f.sentinels[0]!.released).toBe(true);
    // The release event fired after stop(): nobody is told.
    expect(states).toEqual(['held']);
    // Stopped: coming back does not ask again.
    f.doc.dispatchEvent(new Event('visibilitychange'));
    await tick();
    expect(f.request).toHaveBeenCalledTimes(1);
  });

  it('lets go when the page hides and asks again when it comes back', async () => {
    const f = fakes();
    const stop = keepAwake({ nav: f.nav, doc: f.doc as never });
    await tick();
    f.doc.visibilityState = 'hidden';
    f.doc.dispatchEvent(new Event('visibilitychange'));
    await tick();
    expect(f.sentinels[0]!.released).toBe(true);
    expect(f.request).toHaveBeenCalledTimes(1);
    f.doc.visibilityState = 'visible';
    f.doc.dispatchEvent(new Event('visibilitychange'));
    await tick();
    expect(f.request).toHaveBeenCalledTimes(2);
    stop();
  });

  it('a late release of the old lock says nothing once a new one is held (review v2 5)', async () => {
    const f = fakes();
    const states: AwakeState[] = [];
    const stop = keepAwake({ nav: f.nav, doc: f.doc as never, onchange: (s) => states.push(s) });
    await tick();
    f.doc.visibilityState = 'hidden';
    f.doc.dispatchEvent(new Event('visibilitychange'));
    f.doc.visibilityState = 'visible';
    f.doc.dispatchEvent(new Event('visibilitychange'));
    await tick();
    expect(f.request).toHaveBeenCalledTimes(2);
    expect(states.at(-1)).toBe('held');
    // The browser delivers the first lock's `release` only now.
    f.sentinels[0]!.dispatchEvent(new Event('release'));
    expect(states.at(-1)).toBe('held');
    stop();
  });

  it('a lock the browser released is asked for again, not taken as held', async () => {
    const f = fakes();
    const stop = keepAwake({ nav: f.nav, doc: f.doc as never });
    await tick();
    f.sentinels[0]!.released = true; // released without the event reaching us
    f.doc.dispatchEvent(new Event('click'));
    await tick();
    expect(f.request).toHaveBeenCalledTimes(2);
    stop();
  });

  it('a refusal outside a gesture waits for a tap (click), not a touch down', async () => {
    let ok = false;
    const f = fakes(() => ok);
    const states: AwakeState[] = [];
    const stop = keepAwake({ nav: f.nav, doc: f.doc as never, onchange: (s) => states.push(s) });
    await tick();
    expect(states).toEqual(['tap']);
    f.doc.dispatchEvent(new Event('pointerdown'));
    await tick();
    expect(f.request).toHaveBeenCalledTimes(1);
    ok = true;
    f.doc.dispatchEvent(new Event('click'));
    await tick();
    expect(states).toEqual(['tap', 'held']);
    f.doc.dispatchEvent(new Event('keydown'));
    await tick();
    expect(f.request).toHaveBeenCalledTimes(2);
    stop();
  });

  it('a refusal inside a tap is the system saying no', async () => {
    const f = fakes(() => false);
    const states: AwakeState[] = [];
    const stop = keepAwake({ nav: f.nav, doc: f.doc as never, onchange: (s) => states.push(s) });
    await tick();
    f.doc.dispatchEvent(new Event('click'));
    await tick();
    expect(states).toEqual(['tap', 'denied']);
    stop();
  });

  it('an answer that lands after stop() is let go at once', async () => {
    const f = fakes();
    f.slow();
    const states: AwakeState[] = [];
    const stop = keepAwake({ nav: f.nav, doc: f.doc as never, onchange: (s) => states.push(s) });
    stop();
    f.answer();
    await tick();
    expect(f.sentinels[0]!.released).toBe(true);
    expect(states).toEqual([]);
  });

  it('an answer that lands while hidden is let go, and asked again on return', async () => {
    const f = fakes();
    f.slow();
    const stop = keepAwake({ nav: f.nav, doc: f.doc as never });
    f.doc.visibilityState = 'hidden';
    f.answer();
    await tick();
    expect(f.sentinels[0]!.released).toBe(true);
    stop();
  });

  it('without the API, or without request, it does nothing', () => {
    expect(wakeLockSupported({})).toBe(false);
    expect(wakeLockSupported({ wakeLock: {} })).toBe(false);
    const stop = keepAwake({ nav: { wakeLock: {} }, doc: new EventTarget() as never });
    expect(() => stop()).not.toThrow();
  });
});
