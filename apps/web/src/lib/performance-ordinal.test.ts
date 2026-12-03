import { describe, expect, it } from 'vitest';
import { COUNTED_STATUSES, isMilestone, ordinalAccess, ordinalMark, seasonTail, tourLastDay } from './performance-ordinal';

describe('el número de la función (tarea 212)', () => {
  it('counts the confirmed family only', () => {
    expect([...COUNTED_STATUSES].sort()).toEqual(['confirmed', 'done', 'invoiced', 'paid']);
  });
  it('50, 100 and every hundred are round; 150 is not', () => {
    expect([1, 49, 50, 99, 100, 150, 200, 300].filter(isMilestone)).toEqual([50, 100, 200, 300]);
  });
  it('one mark a day: the premiere, then a round figure, then the season, then the tour', () => {
    expect(ordinalMark({ ordinal: { n: 1, seasonLast: true }, tourLast: true })).toEqual({ kind: 'premiere' });
    expect(ordinalMark({ ordinal: { n: 100, seasonLast: true }, tourLast: false })).toEqual({ kind: 'number', n: 100 });
    expect(ordinalMark({ ordinal: { n: 37, seasonLast: true }, tourLast: true })).toEqual({ kind: 'season_last' });
    expect(ordinalMark({ ordinal: { n: 37, seasonLast: false }, tourLast: true })).toEqual({ kind: 'tour_last' });
    expect(ordinalMark({ ordinal: { n: 37, seasonLast: false }, tourLast: false })).toBeNull();
    // Before the count answers, the tour's last day still says so.
    expect(ordinalMark({ ordinal: null, tourLast: true })).toEqual({ kind: 'tour_last' });
  });
  it('the season\'s last is said only in its last three months', () => {
    expect(seasonTail('2027-06-20', 9)).toEqual({ end: '2027-08-31', near: true });
    expect(seasonTail('2027-05-31', 9)).toEqual({ end: '2027-08-31', near: false });
    expect(seasonTail('2026-12-10', 1)).toEqual({ end: '2026-12-31', near: true });
  });
  it('the tour\'s last day with a performance, only in a tour of more than one', () => {
    const days = [
      { iso: '2026-12-05', kind: 'performance', confirmed: true },
      { iso: '2026-12-06', kind: 'performance', confirmed: true },
      { iso: '2026-12-07', kind: 'travel' },
    ];
    expect(tourLastDay(days, '2026-12-06')).toBe(true);
    expect(tourLastDay(days, '2026-12-05')).toBe(false);
    expect(tourLastDay(days.slice(0, 1), '2026-12-05')).toBe(false);
    expect(tourLastDay(null, '2026-12-05')).toBe(false);
  });
  it('only confirmed ones count, and an option after it may still make the tour longer (review of 02-12)', () => {
    const sure = { kind: 'performance', confirmed: true };
    // An option on the last day is not «la última».
    expect(tourLastDay([{ iso: '2026-12-05', ...sure }, { iso: '2026-12-06', kind: 'performance' }], '2026-12-06')).toBe(false);
    // An option after the last confirmed one: not yet.
    expect(tourLastDay([{ iso: '2026-12-04', ...sure }, { iso: '2026-12-05', ...sure }, { iso: '2026-12-06', kind: 'performance' }], '2026-12-05')).toBe(false);
  });
  it('who hears the count: the figure to whoever reads the show, the season to the space\'s owner or admin', () => {
    expect(ordinalAccess({ readsProject: false, workspaceRole: null })).toEqual({ count: false, season: false });
    expect(ordinalAccess({ readsProject: false, workspaceRole: 'member' })).toEqual({ count: false, season: false });
    expect(ordinalAccess({ readsProject: true, workspaceRole: 'member' })).toEqual({ count: true, season: false });
    expect(ordinalAccess({ readsProject: true, workspaceRole: 'admin' })).toEqual({ count: true, season: true });
    expect(ordinalAccess({ readsProject: true, workspaceRole: 'owner' })).toEqual({ count: true, season: true });
  });
});
