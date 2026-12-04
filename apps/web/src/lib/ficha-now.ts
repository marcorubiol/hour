/**
 * LA FICHA DE HOY EN LA PARADA DE AHORA (ADR-344). El día de la función, la
 * escaleta de su ficha dice qué parada es «ahora» y cuál «siguiente», y lo
 * pregunta al mismo sitio que Hoy y su raíl: `dayAgenda` (ADR-146, ADR-256).
 * Aquí no hay una segunda regla: la escaleta tal como la ficha la dibuja se
 * lee como el día de esa función y se devuelve la respuesta de la agenda en
 * índices de la escaleta (su orden hecho a mano, `placeByTime`).
 *
 * Lo mismo vale para los estados sin dibujar (recomendación provisional del
 * ADR): antes de la primera parada o en un hueco, solo `next`; con todo
 * pasado, ni una ni otra (`after`), y la ficha abre por arriba.
 *
 * Pura y sin reloj: `now` es un parámetro.
 */
import { minutesTo, isCallMoment } from './ahora';
import { dayAgenda, nowMark } from './day-agenda';
import type { PerformanceEvent } from './month-events';
import type { ScheduleSlotInput } from './schedule-slot';

export interface OrderNow {
  /** La parada en curso (índice de la escaleta), o null: un hueco, antes o después. */
  current: number | null;
  /** La siguiente por delante, o null con nada más hoy. */
  next: number | null;
  /** Cuánto de la parada en curso ha pasado, de 0 a 1 (el tramo del raíl que se llena). */
  fill: number | null;
  /** Minutos hasta la siguiente, redondeados hacia arriba (nunca «0 min» antes de tiempo). */
  minutes: number | null;
  /** La siguiente es una llamada (carga, prueba, puertas, función): la que puede pedir el ámbar. */
  nextCalls: boolean;
  /** Cada parada de la escaleta: ya pasó (apagada). */
  past: boolean[];
  /** Todo el día ya pasó: abre por arriba, nada en grande. */
  after: boolean;
}

/**
 * La respuesta de la agenda sobre una escaleta: la de una función `id` en el
 * día `day`, con sus horas leídas en `tz` (la sala). Las paradas sin hora
 * válida no cuentan y quedan como no pasadas.
 */
export function orderNow(
  order: readonly Pick<ScheduleSlotInput, 'kind' | 'label' | 'at' | 'ends_at'>[],
  of: { id: string; day: string; tz: string },
  now: Date,
): OrderNow {
  // La agenda ordena por hora; aquí se guarda de qué fila viene cada parada.
  // `sort` es estable: dos paradas a la misma hora quedan en el orden escrito.
  const timed = order
    .map((s, i) => ({ s, i }))
    .filter(({ s }) => Number.isFinite(Date.parse(s.at)))
    .sort((a, b) => Date.parse(a.s.at) - Date.parse(b.s.at));
  const perf: PerformanceEvent = {
    id: of.id,
    slug: null,
    performed_at: `${of.day}T12:00:00Z`,
    status: 'confirmed',
    start_at: null,
    schedule: timed.map(({ s }) => ({ kind: s.kind, label: s.label, at: s.at, ends_at: s.ends_at ?? null })),
    venue_name: null,
    city: null,
    country: null,
    line_id: null,
    project: null,
    venue: { name: '', city: null, timezone: of.tz },
  };
  const a = dayAgenda({ performances: [perf], dates: [], viewerTz: of.tz }, of.day, now);
  const rowOf = (point: number | null) => (point === null ? null : (timed[point]?.i ?? null));
  const past = order.map(() => false);
  a.past.forEach((gone, p) => {
    const i = timed[p]?.i;
    if (gone && i !== undefined) past[i] = true;
  });
  const mark = nowMark(a, now);
  const nextPoint = a.next !== null ? a.points[a.next] : null;
  return {
    current: rowOf(a.current),
    next: rowOf(a.next),
    fill: mark && a.current !== null && mark.index === a.current ? mark.at : null,
    minutes: nextPoint?.at ? minutesTo(nextPoint.at, now) : null,
    nextCalls: nextPoint ? isCallMoment(nextPoint.what as Parameters<typeof isCallMoment>[0], { own: nextPoint.own }) : false,
    past,
    after: a.points.length > 0 && a.current === null && a.next === null,
  };
}
