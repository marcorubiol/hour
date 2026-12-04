import { describe, expect, it } from 'vitest';
import { startOffDays } from './show-start';

describe('startOffDays (review 4)', () => {
  it('an hour on its day (or post-midnight before 6h), in the space clock, is fine', () => {
    // 27 dic 20h Madrid = 19h UTC; 0h30 on the 28th Madrid = 23h30 UTC on the 27th.
    expect(startOffDays({ '2026-12-27': '2026-12-27T19:00:00.000Z' }, ['2026-12-27'], 'Europe/Madrid')).toEqual([]);
    expect(startOffDays({ '2026-12-28': '2026-12-27T23:30:00.000Z' }, ['2026-12-28'], 'Europe/Madrid')).toEqual([]);
    expect(startOffDays({ '2026-12-27': '2026-12-27T23:30:00.000Z' }, ['2026-12-27'], 'Europe/Madrid')).toEqual([]);
  });
  it('an hour on another day, or for a day not in the gig, is off', () => {
    expect(startOffDays({ '2026-12-27': '2026-12-28T19:00:00.000Z' }, ['2026-12-27'], 'Europe/Madrid')).toEqual(['2026-12-27']);
    expect(startOffDays({ '2026-12-29': '2026-12-29T19:00:00.000Z' }, ['2026-12-27'], 'Europe/Madrid')).toEqual(['2026-12-29']);
  });
});
