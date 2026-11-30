/**
 * WHERE WE EAT IS A MOMENT OF THE RUNNING ORDER (ADR-308, Marco 30-11).
 *
 * The lunch or dinner agreed is not a concept apart: it is one more moment
 * of the day's running order (`schedule_slot`), of kind `lunch` or `dinner`,
 * that points at a place: a company place (`place_id`) or a loose address
 * (`address`). It is put with one touch from «Comer» («Quedamos aquí») or
 * added in the running order like any moment, and it is shown in the
 * running order, in the ficha's «Sitios» with its hour and first in «Comer»
 * («Cena 19h · Le Bibent»).
 *
 * Pure: the screens and the Worker route that writes it through the doc
 * share these rules.
 */

import { placeByTime } from './running-order';
import type { ScheduleSlotInput } from './schedule-slot';

export const MEAL_KINDS = ['lunch', 'dinner'] as const;
export type MealKind = (typeof MEAL_KINDS)[number];

export function isMeal(kind: string | null | undefined): kind is MealKind {
  return kind === 'lunch' || kind === 'dinner';
}

/** From this hour of its own clock a meal is dinner. */
export const DINNER_FROM = '17:00';

/** Lunch before five in the afternoon of its clock («HH:MM»), dinner from then. */
export function mealKindAt(clock: string): MealKind {
  return clock.slice(0, 5) < DINNER_FROM ? 'lunch' : 'dinner';
}

/** Where a meal is: a company place, a loose address, or nothing yet. */
export interface MealPlace {
  place_id: string | null;
  address: string | null;
}

/**
 * «Quedamos aquí»: the day's meal of that kind is put at that hour and that
 * place. If the order already has one (the first of the kind), it is MOVED
 * there, keeping its id, its words and its notes; otherwise a new one is
 * added. Either way it takes its place by the hour (`placeByTime`), as a
 * moment added now would. Returns the moment, its index in the order
 * without it (what the doc's `put` asks) and what it was before (for
 * «Deshacer»: put it back, or take the new one out).
 */
export function putMeal(
  order: readonly ScheduleSlotInput[],
  meal: { kind: MealKind; at: string } & MealPlace,
  newId: string,
): { moment: ScheduleSlotInput & { id: string }; index: number; previous: (ScheduleSlotInput & { id: string }) | null } {
  const i = order.findIndex((s) => s.kind === meal.kind);
  const had = i >= 0 ? order[i] : null;
  const previous = had?.id ? { ...had, id: had.id, place_id: had.place_id ?? null, address: had.address ?? null } : null;
  const moment: ScheduleSlotInput & { id: string } = {
    id: had?.id ?? newId,
    kind: meal.kind,
    label: had?.label ?? null,
    at: meal.at,
    ends_at: had?.ends_at && Date.parse(had.ends_at) >= Date.parse(meal.at) ? had.ends_at : null,
    notes: had?.notes ?? null,
    place_id: meal.place_id,
    address: meal.place_id ? null : meal.address,
  };
  const next = placeByTime(order, moment, i >= 0 ? i : undefined);
  return { moment, index: next.indexOf(moment), previous };
}

/** The meals of an order, by their hour. */
export function mealsOf<T extends Pick<ScheduleSlotInput, 'kind' | 'at'>>(order: readonly T[]): T[] {
  return order.filter((s) => isMeal(s.kind)).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

/** «Cena 19h · Le Bibent»: the meal's word and hour, and where (if known). */
export function mealLine(word: string, hour: string, where: string | null): string {
  return [`${word} ${hour}`, where].filter(Boolean).join(' · ');
}
