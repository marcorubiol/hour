/**
 * «QUITAR», WITH «DESHACER» (ADR-293, Neon B1): what is taken off goes after
 * a moment; «Deshacer» meanwhile cancels it for good. One timer per thing,
 * kept and cleared: taking the same thing off again restarts its moment, and
 * an undone one is never removed by an older timer.
 */

export interface UndoLater {
  /** Take it off in `delayMs`; again before then restarts the wait. */
  schedule(id: string): void;
  /** «Deshacer»: it stays. */
  undo(id: string): void;
  pending(id: string): boolean;
}

export function undoLater(delayMs: number, run: (id: string) => void | Promise<void>): UndoLater {
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const clear = (id: string) => {
    const t = timers.get(id);
    if (t !== undefined) clearTimeout(t);
    timers.delete(id);
  };
  return {
    schedule(id) {
      clear(id);
      timers.set(
        id,
        setTimeout(() => {
          timers.delete(id);
          void run(id);
        }, delayMs),
      );
    },
    undo: clear,
    pending: (id) => timers.has(id),
  };
}
