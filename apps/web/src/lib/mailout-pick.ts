/**
 * A quién no se escribe en un envío de difusión (C8, ADR-264, lo que añadió
 * Neon): nunca a una sala con un bolo firme de esta temporada (confirmado,
 * hecho, facturado, cobrado) ni a una en «no esta vez». Se elige por etapa y
 * zona en la lista (ADR-258); esto sólo quita lo que no toca, también si se
 * eligió todo. Puro.
 */

import { notNowInForce, type RelationInput } from './conversation-relation';
import type { TurnBolo } from './conversation-overview';

const FIRM = new Set(['confirmed', 'done', 'invoiced', 'paid']);

export type PickOut = 'firm' | 'not_now';

/** Por qué una conversación se queda fuera de un envío, o null si entra. */
export function mailoutPickOut(
  row: Pick<RelationInput, 'not_now_at' | 'not_now_until' | 'last_in'> & { bolos?: readonly TurnBolo[] | null },
  now: Date,
  seasonStart: string,
): PickOut | null {
  if (notNowInForce(row, now)) return 'not_now';
  const firm = (row.bolos ?? []).some((b) => {
    if (!FIRM.has(b.status)) return false;
    const last = (b.last_performed_at ?? b.first_performed_at)?.slice(0, 10) ?? null;
    return last === null || last >= seasonStart;
  });
  return firm ? 'firm' : null;
}
