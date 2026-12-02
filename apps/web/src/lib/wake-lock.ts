/**
 * THE SCREEN STAYS ON (214): the dressing-room screen is a tablet nobody
 * touches for hours. The Screen Wake Lock API holds the screen while the page
 * is visible; the browser lets go of it whenever the page hides, so it is
 * asked for again when the page comes back. Some browsers only grant it after
 * a gesture: a refusal waits for the next tap or key. `stop()` lets go and
 * stops asking (leaving the screen). Without the API, nothing happens and the
 * screen sleeps as it always did.
 */

type Sentinel = Pick<WakeLockSentinel, 'release' | 'addEventListener'>;
type Nav = { wakeLock?: { request(type: 'screen'): Promise<Sentinel> } };
type Doc = Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>;

export function wakeLockSupported(nav: Nav | undefined = globalThis.navigator as Nav | undefined): boolean {
  return !!nav?.wakeLock;
}

/** Asked for again on these: the page coming back, and a gesture after a refusal. */
const RETRY_ON = ['visibilitychange', 'pointerdown', 'keydown'] as const;

export function keepAwake(
  opts: { nav?: Nav; doc?: Doc; onchange?: (held: boolean) => void } = {},
): () => void {
  const nav = opts.nav ?? (globalThis.navigator as Nav | undefined);
  const doc = opts.doc ?? globalThis.document;
  if (!nav?.wakeLock || !doc) return () => {};
  const lock = nav.wakeLock;
  let sentinel: Sentinel | null = null;
  let asking = false;
  let stopped = false;

  async function ask(): Promise<void> {
    if (stopped || sentinel || asking || doc.visibilityState !== 'visible') return;
    asking = true;
    try {
      const s = await lock.request('screen');
      if (stopped) {
        void s.release();
        return;
      }
      sentinel = s;
      s.addEventListener('release', () => {
        if (sentinel === s) sentinel = null;
        opts.onchange?.(false);
      });
      opts.onchange?.(true);
    } catch {
      // Not granted without a gesture, or the battery saver said no: the next tap asks again.
      opts.onchange?.(false);
    } finally {
      asking = false;
    }
  }

  const retry = () => void ask();
  for (const type of RETRY_ON) doc.addEventListener(type, retry);
  void ask();

  return () => {
    stopped = true;
    for (const type of RETRY_ON) doc.removeEventListener(type, retry);
    const s = sentinel;
    sentinel = null;
    if (s) void s.release();
  };
}
