/**
 * La Agenda en tres distancias (ADR-332 § 4): today is the page's piece,
 * «Lo siguiente» the next tour or loose thing, «Después» one line each, with
 * the holes named (two days or more), the company closed always, and the
 * absences only when «Quién falta» is on.
 */
import { describe, expect, test } from 'vitest';
import { agendaDistances } from './agenda-tramos';
import type { PlanEntry, PlanTour, PlanTours, TourStop } from './tour-strip';

const stop = (first: string, last = first, city = 'Barcelona'): TourStop => ({ t: 'stop', city, first, last, marks: [] });
const tour = (first: string, last: string): PlanTour => ({ t: 'tour', key: 'line:x', name: 'Gira', projectId: 'p', first, last, parts: [], cities: [], marks: [] });
const plan = (...entries: PlanEntry[]): PlanTours => ({
  tours: entries.filter((e): e is PlanTour => e.t === 'tour'),
  loose: entries.filter((e) => e.t !== 'tour') as PlanTours['loose'],
  entries,
});
const TODAY = '2026-12-03';
const days = (ls: { t: string; day: string }[]) => ls.map((l) => `${l.t}@${l.day.slice(8)}`);

describe('agendaDistances', () => {
  test('the next tour is «Lo siguiente»; what follows is «Después»; the past waits apart', () => {
    const d = agendaDistances({ plan: plan(stop('2026-11-28'), stop(TODAY), tour('2026-12-04', '2026-12-08'), stop('2026-12-10'), tour('2026-12-17', '2026-12-21')), today: TODAY, from: '2026-11-01' });
    expect(d.next).toMatchObject({ t: 'tour', first: '2026-12-04' });
    expect(days(d.after)).toEqual(['entry@10', 'entry@17']);
    expect(days(d.before)).toEqual(['entry@28']);
  });

  test('a tour running today is still «Lo siguiente»; a loose thing of today alone is the piece', () => {
    const d = agendaDistances({ plan: plan(tour('2026-12-01', TODAY), stop('2026-12-05')), today: TODAY });
    expect(d.next).toMatchObject({ t: 'tour', first: '2026-12-01' });
    const e = agendaDistances({ plan: plan(stop(TODAY), stop('2026-12-05')), today: TODAY });
    expect(e.next).toMatchObject({ first: '2026-12-05' });
    expect(e.before).toEqual([]);
  });

  test('holes of two days or more are named, never one, never inside a tour', () => {
    const d = agendaDistances({
      plan: plan(stop('2026-12-04'), tour('2026-12-17', '2026-12-21')),
      today: TODAY,
      gaps: [
        { from: '2026-12-09', nights: 1 },
        { from: '2026-12-14', nights: 3 },
        { from: '2026-12-18', nights: 2 },
      ],
    });
    expect(days(d.after)).toEqual(['free@14', 'entry@17']);
  });

  test('the company closed is said always; an absence only when passed, and it takes the hole it begins in', () => {
    const base = { plan: plan(stop('2026-12-04'), stop('2026-12-30')), today: TODAY, gaps: [{ from: '2026-12-14', nights: 3 }], closures: [{ id: 'c', from: '2026-12-24', to: '2026-12-29' }] };
    expect(days(agendaDistances(base).after)).toEqual(['free@14', 'closed@24', 'entry@30']);
    const on = agendaDistances({ ...base, absences: [{ id: 'a', from: '2026-12-15', to: '2026-12-16' }] });
    expect(days(on.after)).toEqual(['away@15', 'closed@24', 'entry@30']);
  });

  test('the past not loaded is not said, and a loose thing ending today is the piece', () => {
    const d = agendaDistances({ plan: plan(stop('2026-11-28'), stop('2026-12-02', TODAY), stop('2026-12-05')), today: TODAY });
    expect(d.before).toEqual([]);
    expect(d.next).toMatchObject({ first: '2026-12-05' });
  });

  test('an absence already begun is said from tomorrow, and one ended is not said', () => {
    const d = agendaDistances({ plan: plan(stop('2026-12-04')), today: TODAY, absences: [{ id: 'a', from: '2026-11-30', to: '2026-12-06' }, { id: 'b', from: '2026-11-30', to: TODAY }] });
    expect(days(d.after)).toEqual(['away@04']);
  });
});
