/**
 * «Dijo que sí» (C4, ADR-262): lo que se escribe cuando una sala dice que
 * sí. Un bolo colgado de la conversación, con su sala, su estado y su caché,
 * y una función por fecha, con el mismo estado. Puro: arma los cuerpos de
 * `POST /api/money/bolos` y `POST /api/performances`.
 */

/** Los estados de un sí: una opción, la primera opción o confirmado. */
export const SAID_YES_STATUSES = ['hold', 'hold_1', 'confirmed'] as const;
export type SaidYesStatus = (typeof SAID_YES_STATUSES)[number];

export interface SaidYesInput {
  projectId: string;
  conversationId: string;
  lineId: string | null;
  venue: string;
  city: string;
  status: SaidYesStatus;
  /** YYYY-MM-DD; los vacíos no cuentan y una fecha repetida, una vez. */
  days: string[];
  fee: number | null;
}

export function saidYesBodies(input: SaidYesInput) {
  const venue = input.venue.trim() || null;
  const city = input.city.trim() || null;
  const days = [...new Set(input.days.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))].sort();
  return {
    bolo: {
      project_id: input.projectId,
      conversation_id: input.conversationId,
      line_id: input.lineId,
      venue_name: venue,
      city,
      status: input.status,
      ...(input.fee !== null ? { fee_amount: input.fee } : {}),
    },
    performances: days.map((performed_at) => ({
      project_id: input.projectId,
      conversation_id: input.conversationId,
      line_id: input.lineId,
      performed_at,
      venue_name: venue,
      city,
      status: input.status,
    })),
  };
}
