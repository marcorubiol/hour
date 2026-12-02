import { describe, expect, it, vi } from 'vitest';
import { keepAwake, wakeLockSupported } from './wake-lock';

class FakeSentinel extends EventTarget {
  released = false;
  async release() {
    this.released = true;
    this.dispatchEvent(new Event('release'));
  }
}

function fakes(grant: () => boolean = () => true) {
  const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' as DocumentVisibilityState });
  const sentinels: FakeSentinel[] = [];
  const request = vi.fn(async () => {
    if (!grant()) throw new DOMException('no gesture', 'NotAllowedError');
    const s = new FakeSentinel();
    sentinels.push(s);
    return s;
  });
  return { doc, sentinels, request, nav: { wakeLock: { request } } };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('keepAwake: the screen stays on while the page shows', () => {
  it('holds the lock on start and lets go on stop', async () => {
    const f = fakes();
    const held: boolean[] = [];
    const stop = keepAwake({ nav: f.nav, doc: f.doc as never, onchange: (h) => held.push(h) });
    await tick();
    expect(f.request).toHaveBeenCalledTimes(1);
    expect(held).toEqual([true]);
    stop();
    await tick();
    expect(f.sentinels[0]!.released).toBe(true);
    // Stopped: coming back does not ask again.
    f.doc.dispatchEvent(new Event('visibilitychange'));
    await tick();
    expect(f.request).toHaveBeenCalledTimes(1);
  });

  it('asks again when the page comes back after the browser let go', async () => {
    const f = fakes();
    const stop = keepAwake({ nav: f.nav, doc: f.doc as never });
    await tick();
    f.doc.visibilityState = 'hidden';
    await f.sentinels[0]!.release();
    f.doc.dispatchEvent(new Event('visibilitychange'));
    await tick();
    expect(f.request).toHaveBeenCalledTimes(1);
    f.doc.visibilityState = 'visible';
    f.doc.dispatchEvent(new Event('visibilitychange'));
    await tick();
    expect(f.request).toHaveBeenCalledTimes(2);
    stop();
  });

  it('a refusal waits for a gesture, and a held lock is not asked twice', async () => {
    let ok = false;
    const f = fakes(() => ok);
    const held: boolean[] = [];
    const stop = keepAwake({ nav: f.nav, doc: f.doc as never, onchange: (h) => held.push(h) });
    await tick();
    expect(held).toEqual([false]);
    ok = true;
    f.doc.dispatchEvent(new Event('pointerdown'));
    await tick();
    expect(held).toEqual([false, true]);
    f.doc.dispatchEvent(new Event('pointerdown'));
    await tick();
    expect(f.request).toHaveBeenCalledTimes(2);
    stop();
  });

  it('without the API it does nothing', () => {
    expect(wakeLockSupported({})).toBe(false);
    const stop = keepAwake({ nav: {}, doc: new EventTarget() as never });
    expect(() => stop()).not.toThrow();
  });
});
