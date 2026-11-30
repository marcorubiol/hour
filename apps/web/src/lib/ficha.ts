/**
 * La ficha de una cosa (ADR-307): una pieza, dos tamaños. La tarjeta de Hoy
 * es la ficha plegada; la hoja, la ficha abierta. Las dos enseñan lo mismo y
 * en el mismo orden, para un viaje, una función, un bolo o un día:
 *
 *   1 what     qué es y cuándo (el mismo título plegada y abierta)
 *   2 now      lo que toca ahora: una sola acción del momento
 *   3 where    dónde: la sala, el origen y el destino, el hotel, el mapa
 *   4 who      quién va y su respuesta
 *   5 detail   tramos y billetes, la escaleta, la hoja de ruta, las notas
 *   6 missing  lo que falta: una lista corta al final, una sola voz
 *   7 money    el bolo en una línea, solo con permiso
 *
 * Abierta enseña todas; plegada, las que diga la lista (hoy la de siempre:
 * qué, ahora y dónde). Que cada compañía elija su lista es otra migración:
 * cuando llegue, entra por `chosen` sin tocar quién pinta.
 */

export const FICHA_PIECES = ['what', 'now', 'where', 'who', 'detail', 'missing', 'money'] as const;
export type FichaPiece = (typeof FICHA_PIECES)[number];

/** Lo que enseña la tarjeta plegada mientras nadie elija otra cosa. */
export const FOLDED_PIECES: readonly FichaPiece[] = ['what', 'now', 'where'];

/**
 * Las piezas de una ficha, siempre en el orden de la anatomía. «Qué es» va
 * siempre: sin él la tarjeta no dice de qué es. Una pieza desconocida (una
 * lista guardada por una versión futura) se ignora.
 */
export function fichaPieces(size: 'open' | 'folded', chosen?: readonly string[] | null): Set<FichaPiece> {
  const want = new Set<string>(size === 'open' ? FICHA_PIECES : (chosen ?? FOLDED_PIECES));
  want.add('what');
  return new Set(FICHA_PIECES.filter((p) => want.has(p)));
}
