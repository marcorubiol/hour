/**
 * Lo que una ficha deja en el marco de la hoja (ADR-319): las acciones, fijas
 * al pie bajo el pulgar, y su cabeza en una línea, que la barra de arriba dice
 * cuando el título ha salido de la vista. La hoja (`Peek`) lo pone en su
 * contexto; la ficha (`Ficha`) lo rellena mientras está abierta. Fuera de una
 * hoja (una página) no hay marco y la ficha dibuja sus acciones en la cabeza.
 */
import { getContext, setContext, type Snippet } from 'svelte';

export interface PeekChrome {
  /** Las acciones de la pieza, al pie de la hoja. */
  foot: Snippet | null;
  /** La cabeza en una línea, para la barra al bajar. */
  compact: Snippet | null;
}

const KEY = Symbol('peek-chrome');

export function providePeekChrome(chrome: PeekChrome): void {
  setContext(KEY, chrome);
}

export function peekChrome(): PeekChrome | undefined {
  return getContext<PeekChrome | undefined>(KEY);
}
