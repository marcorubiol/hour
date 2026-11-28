/**
 * «Dijo que sí» (C4, ADR-265): lo que se escribe cuando una sala dice que
 * sí. Un bolo colgado de la conversación, con su sala, su estado y su caché,
 * y una función por fecha, con el mismo estado, en una sola transacción
 * (`public.said_yes`, por `POST /api/conversations/:id/said-yes`). Aquí, el
 * cuerpo y su validación.
 */
import * as v from 'valibot';

/** Los estados de un sí: una opción, la primera opción o confirmado. */
export const SAID_YES_STATUSES = ['hold', 'hold_1', 'confirmed'] as const;
export type SaidYesStatus = (typeof SAID_YES_STATUSES)[number];

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export const SaidYesSchema = v.object({
  venue_name: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(200)),
  city: v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(120)))),
  status: v.picklist(SAID_YES_STATUSES),
  days: v.optional(v.pipe(v.array(v.pipe(v.string(), v.regex(DAY))), v.maxLength(60)), []),
  fee_amount: v.optional(v.nullable(v.pipe(v.number(), v.minValue(0), v.maxValue(9_999_999_999.99)))),
});
export type SaidYesBody = v.InferOutput<typeof SaidYesSchema>;

/** El cuerpo desde el diálogo: sin fechas vacías ni repetidas, en orden. */
export function saidYesBody(input: { venue: string; city: string; status: SaidYesStatus; days: string[]; fee: number | null }): SaidYesBody {
  return {
    venue_name: input.venue.trim(),
    city: input.city.trim() || null,
    status: input.status,
    days: [...new Set(input.days.filter((d) => DAY.test(d)))].sort(),
    fee_amount: input.fee,
  };
}
