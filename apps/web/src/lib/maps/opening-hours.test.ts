import { describe, expect, it } from 'vitest';
import { parseOpeningHours } from './opening-hours';
import { openAt } from '$lib/eat';

/** An instant in UTC: «2026-12-02T13:30» (a Wednesday). */
const at = (iso: string) => Date.parse(`${iso}:00Z`);

describe('parseOpeningHours', () => {
  it('reads the plain weekly rule a restaurant carries', () => {
    const p = parseOpeningHours('Mo-Fr 13:00-16:00,20:00-23:30; Sa 13:00-16:30; Su off');
    expect(p).not.toBeNull();
    expect(openAt(p, 0, at('2026-12-02T13:30'))).toBe(true); // Wed lunch
    expect(openAt(p, 0, at('2026-12-02T17:00'))).toBe(false);
    expect(openAt(p, 0, at('2026-12-05T16:00'))).toBe(true); // Sat
    expect(openAt(p, 0, at('2026-12-05T21:00'))).toBe(false);
    expect(openAt(p, 0, at('2026-12-06T14:00'))).toBe(false); // Sun off
  });

  it('opens across midnight and across the week end (Sat night into Sunday)', () => {
    const p = parseOpeningHours('Th-Sa 20:00-02:00');
    expect(openAt(p, 0, at('2026-12-06T01:30'))).toBe(true); // Sun 01:30, from Sat
    expect(openAt(p, 0, at('2026-12-04T00:30'))).toBe(true); // Fri 00:30, from Thu
    expect(openAt(p, 0, at('2026-12-02T23:00'))).toBe(false); // Wed
  });

  it('wraps a day range over the week («Th-Mo»)', () => {
    const p = parseOpeningHours('Th-Mo 12:00-15:00');
    expect(openAt(p, 0, at('2026-12-07T13:00'))).toBe(true); // Mon
    expect(openAt(p, 0, at('2026-12-08T13:00'))).toBe(false); // Tue
  });

  it('24/7, a time without days, and a later rule replacing a day', () => {
    expect(openAt(parseOpeningHours('24/7'), 0, at('2026-12-02T04:00'))).toBe(true);
    expect(openAt(parseOpeningHours('12:00-23:00'), 0, at('2026-12-06T22:00'))).toBe(true);
    const p = parseOpeningHours('Mo-Su 12:00-23:00; Tu off');
    expect(openAt(p, 0, at('2026-12-01T13:00'))).toBe(false);
    expect(openAt(p, 0, at('2026-12-02T13:00'))).toBe(true);
  });

  it('reads «open»; a holiday rule or an open end is unknown, never «open» (review 3)', () => {
    expect(openAt(parseOpeningHours('Mo-Fr 13:00-16:00 open'), 0, at('2026-12-02T14:00'))).toBe(true);
    // 25-12 at 14h in Madrid: the tag says closed on holidays, Zerø Tour cannot tell which day is one.
    expect(openAt(parseOpeningHours('Mo-Su 13:00-16:00; PH off'), null, at('2026-12-25T13:00'), 'Europe/Madrid')).toBeNull();
    expect(parseOpeningHours('Mo-Fr,PH 12:00-15:00')).toBeNull();
    expect(parseOpeningHours('Fr 18:00+')).toBeNull();
    // A known end, open after it («until at least 2h»), is still read.
    expect(openAt(parseOpeningHours('Fr 20:00-02:00+'), 0, at('2026-12-05T01:00'))).toBe(true);
  });

  it('says unknown (null) for what it cannot read, never a guess', () => {
    expect(parseOpeningHours(null)).toBeNull();
    expect(parseOpeningHours('')).toBeNull();
    expect(parseOpeningHours('Jan-Mar Mo-Fr 10:00-14:00')).toBeNull();
    expect(parseOpeningHours('Mo-Fr sunrise-sunset')).toBeNull();
    expect(parseOpeningHours('PH off')).toBeNull();
    expect(openAt(parseOpeningHours('Mo-Su off'), 0, at('2026-12-02T14:00'))).toBeNull();
  });

  it('reads the place clock through openAt (a lunch in Madrid is 12:30 UTC in winter)', () => {
    const p = parseOpeningHours('Mo-Fr 13:00-16:00');
    expect(openAt(p, null, at('2026-12-02T12:30'), 'Europe/Madrid')).toBe(true);
    expect(openAt(p, null, at('2026-12-02T15:30'), 'Europe/Madrid')).toBe(false);
  });
});
