/**
 * La hoja del móvil (ADR-300, una sola altura desde ADR-302): si se cierra
 * al soltarla. Puro, sin DOM.
 *
 * La hoja mide la pantalla menos una franja (`--sheet-top`) y baja con
 * `transform`: `y` es cuánto ha bajado, en px, desde su sitio (0). Al
 * soltar, un golpe hacia abajo cierra y uno hacia arriba la devuelve; sin
 * golpe, cierra si ha bajado más de un cuarto.
 */

/** px/ms: más rápido que esto es un golpe, no un arrastre. */
export const SHEET_FLING = 0.6;
/** px: lo que hay que mover el dedo para que un toque sea arrastre. */
export const SHEET_SLOP = 6;
/** Fracción de la hoja que hay que bajarla, sin golpe, para que cierre. */
export const SHEET_CLOSE = 0.25;

/** Si la hoja soltada en `y` con velocidad `v` (px/ms, positiva hacia abajo) se cierra. */
export function sheetCloses(y: number, v: number, height: number): boolean {
  if (v > SHEET_FLING) return true;
  if (v < -SHEET_FLING) return false;
  return y > height * SHEET_CLOSE;
}

/** Arrastrar por encima de su sitio cuesta: la hoja se resiste (un cuarto). */
export function dragY(dy: number): number {
  return dy < 0 ? dy / 4 : dy;
}

/** Cuánto velo se ve con la hoja en `y`: se va con ella hasta cerrar. */
export function veilFor(y: number, height: number): number {
  return height > 0 ? Math.max(0, Math.min(1, 1 - y / height)) : 0;
}
