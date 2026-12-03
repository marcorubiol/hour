/**
 * La Agenda en tres distancias (ADR-332 § 4): today is the page's piece,
 * «Lo siguiente» the next tour or loose thing, «Después» one line each, with
 * the holes named (two days or more), the company closed always, and the
 * absences only when «Quién falta» is on.
 */
import { describe, expect, test } from 'vitest';
import { agendaDistances, freeRuns } from './agenda-tramos';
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

describe('agendaDistances, second round (revisión 218)', () => {
  const leg = (day: string, to: string) => ({ t: 'leg' as const, day, to, marks: [] });

  test('an absence inside a tour is the tour\'s, never a line after it', () => {
    const t = tour('2026-12-17', '2026-12-21');
    const d = agendaDistances({ plan: plan(stop('2026-12-04'), t, stop('2026-12-22')), today: TODAY, absences: [{ id: 'a', from: '2026-12-19', to: '2026-12-19' }] });
    expect(days(d.after)).toEqual(['entry@17', 'entry@22']);
    expect(d.tourAways.get('line:x:2026-12-17')?.map((a) => a.id)).toEqual(['a']);
  });

  test('a hole is the days nobody is missing: an absence across its start leaves the rest named', () => {
    const d = agendaDistances({ plan: plan(stop('2026-12-04')), today: TODAY, gaps: [{ from: '2026-12-30', nights: 9 }], absences: [{ id: 'j', from: '2026-12-26', to: '2027-01-02' }] });
    expect(days(d.after).sort()).toEqual(['away@26', 'free@03']);
    expect(d.after.find((l) => l.t === 'free')).toMatchObject({ nights: 5 });
  });

  test('a rehearsal of yesterday and today: yesterday stays in «Antes»', () => {
    const d = agendaDistances({ plan: plan(stop('2026-12-02', TODAY), stop('2026-12-05')), today: TODAY, from: '2026-11-01' });
    expect(d.before).toHaveLength(1);
    expect(d.before[0]).toMatchObject({ t: 'entry', entry: { first: '2026-12-02', last: '2026-12-02' } });
  });

  test('a loose ficha cut at yesterday keeps only its trips before today (225)', () => {
    const st: TourStop = { ...stop('2026-12-01', TODAY, 'Girona'), trips: [leg('2026-12-02', 'Girona'), leg(TODAY, 'Girona')] };
    const d = agendaDistances({ plan: plan(st), today: TODAY, from: '2026-11-01' });
    expect((d.before[0] as { entry: TourStop }).entry.trips?.map((l) => l.day)).toEqual(['2026-12-02']);
  });
});

describe('freeRuns, the one rule of a hole (the Agenda and the Month)', () => {
  test('an absence takes its days; what is left of two days or more is named', () => {
    // 9 free days from 30 Dec; Júlia out 26 Dec to 2 Jan: 3 to 7 Jan are free.
    expect(freeRuns([{ from: '2026-12-30', nights: 9 }], [{ from: '2026-12-26', to: '2027-01-02' }])).toEqual([
      { from: '2027-01-03', to: '2027-01-07', nights: 5 },
    ]);
    expect(freeRuns([{ from: '2026-12-30', nights: 9 }])).toEqual([{ from: '2026-12-30', to: '2027-01-07', nights: 9 }]);
    // One day left between two absences is no news.
    expect(freeRuns([{ from: '2027-01-10', nights: 3 }], [{ from: '2027-01-10', to: '2027-01-10' }, { from: '2027-01-12', to: '2027-01-12' }])).toEqual([]);
  });
});
