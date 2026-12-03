/**
 * THE SCREEN STAYS ON (214): the dressing-room screen is a tablet nobody
 * touches for hours. The Screen Wake Lock API holds the screen while the page
 * is visible; the browser lets go of it whenever the page hides, so it is let
 * go here too and asked for again when the page comes back. Some browsers only
 * grant it inside a gesture: a refusal outside one waits for the next tap
 * (`click`, which carries the user activation iPadOS asks for; a touch's
 * `pointerdown` does not) or key. A refusal inside a gesture is the system
 * saying no (a battery saver): the screen says so and stops promising that a
 * tap will help. `stop()` lets go and stops asking (leaving the screen), and
 * nothing is reported after it. Without the API, nothing happens and the
 * screen sleeps as it always did.
 */

type Sentinel = Pick<WakeLockSentinel, 'release' | 'addEventListener' | 'released'>;
type Nav = { wakeLock?: { request?(type: 'screen'): Promise<Sentinel> } };
type Doc = Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>;

/** `held`: the screen stays on. `tap`: refused, a tap may get it. `denied`: refused inside a tap, the system says no. */
export type AwakeState = 'held' | 'tap' | 'denied';

export function wakeLockSupported(nav: Nav | undefined = globalThis.navigator as Nav | undefined): boolean {
  return typeof nav?.wakeLock?.request === 'function';
}

/** The gestures that carry user activation, to ask again after a refusal. */
const GESTURES = ['click', 'keydown'] as const;

export function keepAwake(
  opts: { nav?: Nav; doc?: Doc; onchange?: (state: AwakeState) => void } = {},
): () => void {
  const nav = opts.nav ?? (globalThis.navigator as Nav | undefined);
  const doc = opts.doc ?? globalThis.document;
  if (!wakeLockSupported(nav) || !doc) return () => {};
  const lock = nav!.wakeLock!;
  let sentinel: Sentinel | null = null;
  let asking = false;
  let stopped = false;

  const say = (state: AwakeState) => {
    if (!stopped) opts.onchange?.(state);
  };
  const letGo = (s: Sentinel | null) => {
    if (s && !s.released) s.release().catch(() => {});
  };
  const holding = () => !!sentinel && !sentinel.released;

  async function ask(gesture: boolean): Promise<void> {
    if (stopped || holding() || asking || doc!.visibilityState !== 'visible') return;
    asking = true;
    try {
      const s = await lock.request!('screen');
      // Stopped or hidden while the browser answered: it is not ours to keep.
      if (stopped || doc!.visibilityState !== 'visible') {
        letGo(s);
        return;
      }
      sentinel = s;
      s.addEventListener('release', () => {
        // A lock already let go (hidden, or replaced by a newer one) says
        // nothing: its late `release` must not undo a lock now held.
        if (sentinel !== s) return;
        sentinel = null;
        say('tap');
      });
      say('held');
    } catch {
      say(gesture ? 'denied' : 'tap');
    } finally {
      asking = false;
    }
  }

  const onGesture = () => void ask(true);
  const onVisibility = () => {
    if (doc!.visibilityState === 'visible') {
      void ask(false);
      return;
    }
    const s = sentinel;
    sentinel = null;
    letGo(s);
  };
  for (const type of GESTURES) doc.addEventListener(type, onGesture);
  doc.addEventListener('visibilitychange', onVisibility);
  void ask(false);

  return () => {
    stopped = true;
    for (const type of GESTURES) doc.removeEventListener(type, onGesture);
    doc.removeEventListener('visibilitychange', onVisibility);
    const s = sentinel;
    sentinel = null;
    letGo(s);
  };
}
