/**
 * La hoja del móvil (ADR-300): dónde se queda al soltarla. Puro, sin DOM.
 *
 * La hoja mide la pantalla menos una franja (`--sheet-top`) y se desplaza
 * hacia abajo con `transform`: `y` es cuánto ha bajado, en px, desde
 * «casi entera» (0). Tiene dos alturas y un fondo que cierra:
 *
 *   0 ............ entera (deja ver la franja de la lente)
 *   medium ....... media (la lente se ve arriba, velada)
 *   height ....... fuera: cerrar
 *
 * Al soltar manda la velocidad (un golpe sube o baja un escalón) y, si no
 * la hay, el escalón más cercano.
 */

export type SheetStop = 'full' | 'medium' | 'closed';

/** Fracción de la pantalla que ocupa la hoja a media altura. */
export const SHEET_MEDIUM = 0.64;
/** px/ms: más rápido que esto es un golpe, no un arrastre. */
export const SHEET_FLING = 0.6;
/** px: lo que hay que mover el dedo para que un toque sea arrastre. */
export const SHEET_SLOP = 6;

/** Cuánto baja la hoja a media altura: lo que sobra de ella sobre el 64 % de la pantalla. */
export function sheetMediumY(height: number, viewport: number, fraction = SHEET_MEDIUM): number {
  return Math.max(0, height - viewport * fraction);
}

/** La `y` de cada escalón. */
export function sheetStopY(stop: SheetStop, height: number, medium: number): number {
  return stop === 'full' ? 0 : stop === 'medium' ? medium : height;
}

/**
 * El escalón donde se queda la hoja al soltarla en `y` con velocidad `v`
 * (px/ms, positiva hacia abajo). Un golpe hacia abajo desde encima de la
 * media se queda en la media; desde la media o más abajo, cierra. Un golpe
 * hacia arriba abre entera.
 */
export function settleSheet(y: number, v: number, height: number, medium: number): SheetStop {
  if (v > SHEET_FLING) return y < medium - SHEET_SLOP * 4 ? 'medium' : 'closed';
  if (v < -SHEET_FLING) return 'full';
  const stops: SheetStop[] = ['full', 'medium', 'closed'];
  let best: SheetStop = 'medium';
  let dist = Infinity;
  for (const s of stops) {
    const d = Math.abs(sheetStopY(s, height, medium) - y);
    if (d < dist) {
      dist = d;
      best = s;
    }
  }
  return best;
}

/** Arrastrar por encima de «entera» cuesta: la hoja se resiste (un cuarto). */
export function dragY(start: number, dy: number): number {
  const next = start + dy;
  return next < 0 ? next / 4 : next;
}

/** Cuánto velo se ve con la hoja en `y`: entero hasta la media, y se va con ella hasta cerrar. */
export function veilFor(y: number, height: number, medium: number): number {
  if (y <= medium) return 1;
  const span = height - medium;
  return span > 0 ? Math.max(0, Math.min(1, 1 - (y - medium) / span)) : 0;
}
