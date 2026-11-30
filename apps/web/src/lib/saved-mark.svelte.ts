/**
 * «Guardado · Deshacer» en la propia fila (ADR-307, como ADR-297 § 7): en la
 * hoja un aviso del sistema quedaría bajo el diálogo, así que lo guardado se
 * dice donde se cambió y se deshace ahí durante diez segundos.
 */
export const SAVED_UNDO_MS = 10_000;

export interface SavedMark {
  /** Lo último guardado, con su manera de deshacerlo; null pasado el plazo. */
  readonly current: { undo?: () => void } | null;
  mark(undo?: () => void): void;
  clear(): void;
}

export function savedMark(ms = SAVED_UNDO_MS): SavedMark {
  let current = $state<{ undo?: () => void } | null>(null);
  let timer: ReturnType<typeof setTimeout> | undefined;
  return {
    get current() {
      return current;
    },
    mark(undo) {
      clearTimeout(timer);
      current = { undo };
      timer = setTimeout(() => (current = null), ms);
    },
    clear() {
      clearTimeout(timer);
      current = null;
    },
  };
}
