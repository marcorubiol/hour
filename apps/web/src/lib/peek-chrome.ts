/**
 * Lo que una ficha deja en el marco de la hoja (ADR-319): las acciones, fijas
 * al pie bajo el pulgar (en móvil), su cabeza en una línea para la barra al
 * hacer scroll, y el menú `···` opcional de acciones poco frecuentes.
 */
import { getContext, setContext, type Snippet } from 'svelte';

export interface PeekChrome {
  /** Las acciones de la pieza, fijas al pie en móvil. */
  foot: Snippet | null;
  /** Una fila fija encima de las acciones, en el mismo zócalo (ADR-344 § 8: las cuatro puertas). */
  dock?: Snippet | null;
  /** La cabeza en una línea, para la barra al bajar (modo heredado). */
  compact: Snippet | null;
  /** La propia ficha fija y encoge su título al hacer scroll (sin duplicar texto). */
  stickyHead?: boolean;
  /** Sin papel bajo la tarjeta oscura: toda la hoja sigue en superficie de foco. */
  focusOnly?: boolean;
  /** Acciones secundarias (`···`) en la barra superior de la hoja. */
  more?: Snippet | null;
}

const KEY = Symbol('peek-chrome');

export function providePeekChrome(chrome: PeekChrome): void {
  setContext(KEY, chrome);
}

export function peekChrome(): PeekChrome | undefined {
  return getContext<PeekChrome | undefined>(KEY);
}
