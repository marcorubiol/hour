import { describe, expect, test } from 'vitest';
import { isMeal, mealKindAt, mealLine, mealsOf, putMeal } from './meal';
import type { ScheduleSlotInput } from './schedule-slot';

const m = (id: string, kind: string | null, at: string, extra: Partial<ScheduleSlotInput> = {}): ScheduleSlotInput & { id: string } => ({
  id,
  kind,
  label: kind ? null : 'x',
  at,
  ends_at: null,
  notes: null,
  ...extra,
});

describe('meal kinds (ADR-308)', () => {
  test('lunch before five in the afternoon of its clock, dinner from five', () => {
    expect(mealKindAt('14:00')).toBe('lunch');
    expect(mealKindAt('16:59')).toBe('lunch');
    expect(mealKindAt('17:00')).toBe('dinner');
    expect(mealKindAt('23:30')).toBe('dinner');
  });
  test('only lunch and dinner are meals', () => {
    expect(isMeal('lunch')).toBe(true);
    expect(isMeal('dinner')).toBe(true);
    expect(isMeal('start')).toBe(false);
    expect(isMeal(null)).toBe(false);
  });
  test('«Cena 21h · Le Bibent», and without a place just the meal and its hour', () => {
    expect(mealLine('Cena', '21h', 'Le Bibent')).toBe('Cena 21h · Le Bibent');
    expect(mealLine('Cena', '21h', null)).toBe('Cena 21h');
  });
  test('the meals of an order, by their hour', () => {
    const order = [m('a', 'dinner', '2031-04-10T21:00:00Z'), m('b', 'start', '2031-04-10T19:00:00Z'), m('c', 'lunch', '2031-04-10T13:00:00Z')];
    expect(mealsOf(order).map((s) => s.id)).toEqual(['c', 'a']);
  });
});

describe('putMeal: «Quedamos aquí» creates or moves the day’s meal', () => {
  const order = [m('load', 'load_in', '2031-04-10T12:00:00Z'), m('show', 'start', '2031-04-10T20:00:00Z')];

  test('without a meal of that kind, a new one placed by its hour', () => {
    const r = putMeal(order, { kind: 'lunch', at: '2031-04-10T14:00:00Z', place_id: 'p1', address: null }, 'new');
    expect(r.previous).toBeNull();
    expect(r.moment).toMatchObject({ id: 'new', kind: 'lunch', at: '2031-04-10T14:00:00Z', place_id: 'p1', address: null });
    expect(r.index).toBe(1);
  });

  test('with one, it is moved there: its id, words and notes kept, its place replaced', () => {
    const had = [...order, m('din', 'dinner', '2031-04-10T23:00:00Z', { notes: 'reservado', address: 'Bar Pepe' })];
    const r = putMeal(had, { kind: 'dinner', at: '2031-04-10T18:30:00Z', place_id: 'p2', address: 'ignored' }, 'new');
    expect(r.moment).toMatchObject({ id: 'din', notes: 'reservado', place_id: 'p2', address: null, at: '2031-04-10T18:30:00Z' });
    expect(r.previous).toMatchObject({ id: 'din', at: '2031-04-10T23:00:00Z', address: 'Bar Pepe', place_id: null });
    // Before the show now: its place by the hour, in the order without it.
    expect(r.index).toBe(1);
  });

  test('a loose address when there is no company place', () => {
    const r = putMeal(order, { kind: 'dinner', at: '2031-04-10T22:00:00Z', place_id: null, address: 'Plaça Major 1' }, 'new');
    expect(r.moment).toMatchObject({ place_id: null, address: 'Plaça Major 1' });
    expect(r.index).toBe(2);
  });

  test('an end that the new hour passes is dropped', () => {
    const had = [m('din', 'dinner', '2031-04-10T21:00:00Z', { ends_at: '2031-04-10T22:00:00Z' })];
    expect(putMeal(had, { kind: 'dinner', at: '2031-04-10T23:00:00Z', place_id: null, address: null }, 'n').moment.ends_at).toBeNull();
    expect(putMeal(had, { kind: 'dinner', at: '2031-04-10T20:00:00Z', place_id: null, address: null }, 'n').moment.ends_at).toBe('2031-04-10T22:00:00Z');
  });
});
