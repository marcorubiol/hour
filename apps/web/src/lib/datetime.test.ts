import { describe, expect, it } from 'vitest';
import {
  keepSpan,
  dayParts,
  dayMonthLong,
  dualTime,
  hourMark,
  instantToWallClock,
  localeDayMonthNear,
  timeInTz,
  wallClockToInstant,
} from './datetime';

describe('timeInTz', () => {
  it('renders wall time in the requested zone', () => {
    expect(timeInTz('2026-10-24T11:00:00Z', 'Europe/Madrid')).toBe('13:00');
    expect(timeInTz('2026-10-24T11:00:00Z', 'UTC')).toBe('11:00');
  });

  it('handles the 2026-10-25 CEST→CET switch (demo MAD show window)', () => {
    // Before the switch: UTC+2.
    expect(timeInTz('2026-10-24T23:30:00Z', 'Europe/Madrid')).toBe('01:30');
    // After the switch (01:00Z): UTC+1.
    expect(timeInTz('2026-10-25T02:30:00Z', 'Europe/Madrid')).toBe('03:30');
  });
});

describe('dualTime', () => {
  it('venue zone leads, viewer zone trails when different', () => {
    const d = dualTime('2026-10-24T11:00:00Z', 'Europe/Madrid', 'Europe/London');
    expect(d.primary).toBe('13:00');
    expect(d.secondary).toBe('12:00');
  });

  it('collapses to a single time when zones agree on the wall clock', () => {
    const d = dualTime('2026-10-24T11:00:00Z', 'Europe/Madrid', 'Europe/Paris');
    expect(d.primary).toBe('13:00');
    expect(d.secondary).toBeNull();
  });

  it('falls back to the viewer zone when the venue has none', () => {
    const d = dualTime('2026-10-24T11:00:00Z', null, 'Europe/Madrid');
    expect(d.primary).toBe('13:00');
    expect(d.secondary).toBeNull();
  });

  it('exposes day rollover across zones', () => {
    const d = dualTime('2026-10-24T23:30:00Z', 'Europe/Madrid', 'UTC');
    expect(d.primary).toBe('01:30');
    expect(d.primaryDay).toBe('2026-10-25');
    expect(d.secondary).toBe('23:30');
    expect(d.secondaryDay).toBe('2026-10-24');
  });
});

describe('wallClockToInstant / instantToWallClock', () => {
  it('interprets the wall time in the given zone, not the runtime zone', () => {
    // London summer (BST, +1): typing "20:30" for a London gig must store
    // 19:30Z — THE foreign-gig entry contract.
    expect(wallClockToInstant('2026-08-28T20:30', 'Europe/London')).toBe(
      '2026-08-28T19:30:00.000Z',
    );
    // Madrid summer (CEST, +2) and winter (CET, +1).
    expect(wallClockToInstant('2026-07-17T20:30', 'Europe/Madrid')).toBe(
      '2026-07-17T18:30:00.000Z',
    );
    expect(wallClockToInstant('2026-01-15T20:30', 'Europe/Madrid')).toBe(
      '2026-01-15T19:30:00.000Z',
    );
    // A far zone with no DST since 2022 (UTC-6): day rolls over in UTC.
    expect(wallClockToInstant('2026-07-17T20:30', 'America/Mexico_City')).toBe(
      '2026-07-18T02:30:00.000Z',
    );
  });

  it('roundtrips without drift (London gig edited from Barcelona)', () => {
    const stored = wallClockToInstant('2026-08-28T20:30', 'Europe/London')!;
    const shown = instantToWallClock(stored, 'Europe/London');
    expect(shown).toBe('2026-08-28T20:30');
    expect(wallClockToInstant(shown, 'Europe/London')).toBe(stored);
    // The same instant reads 21:30 for the Barcelona viewer — display
    // concern (dualTime), never what gets stored.
    expect(instantToWallClock(stored, 'Europe/Madrid')).toBe('2026-08-28T21:30');
  });

  it('DST spring forward (positive-offset zone): a nonexistent wall time shifts forward', () => {
    // Europe/Madrid jumps 02:00 → 03:00 on 2026-03-29; 02:30 never happens.
    expect(wallClockToInstant('2026-03-29T02:30', 'Europe/Madrid')).toBe(
      '2026-03-29T01:30:00.000Z', // = 03:30 CEST
    );
    // The neighbours on both sides stay exact.
    expect(wallClockToInstant('2026-03-29T01:59', 'Europe/Madrid')).toBe(
      '2026-03-29T00:59:00.000Z', // CET
    );
    expect(wallClockToInstant('2026-03-29T03:00', 'Europe/Madrid')).toBe(
      '2026-03-29T01:00:00.000Z', // CEST
    );
  });

  it('DST fall back (positive-offset zone): an ambiguous wall time resolves to the later occurrence', () => {
    // Europe/Madrid repeats 02:00–03:00 on 2026-10-25; 02:30 happens twice
    // (00:30Z CEST, then 01:30Z CET). Deterministic pick: the CET one.
    expect(wallClockToInstant('2026-10-25T02:30', 'Europe/Madrid')).toBe(
      '2026-10-25T01:30:00.000Z',
    );
    expect(wallClockToInstant('2026-10-25T03:30', 'Europe/Madrid')).toBe(
      '2026-10-25T02:30:00.000Z', // unambiguous again
    );
  });

  it('DST in a negative-offset zone resolves the other way (pinned, deterministic)', () => {
    // America/New_York fall back 2026-11-01: 01:30 happens twice (05:30Z
    // EDT, then 06:30Z EST) — west of UTC the EARLIER occurrence wins.
    expect(wallClockToInstant('2026-11-01T01:30', 'America/New_York')).toBe(
      '2026-11-01T05:30:00.000Z',
    );
    // Spring forward 2026-03-08: 02:30 never happens — resolves backward
    // (06:30Z renders as 01:30 EST). Still roundtrip-safe for real times.
    expect(wallClockToInstant('2026-03-08T02:30', 'America/New_York')).toBe(
      '2026-03-08T06:30:00.000Z',
    );
  });

  it('rejects malformed input and empty values', () => {
    expect(wallClockToInstant('', 'Europe/Madrid')).toBeNull();
    expect(wallClockToInstant('2026-13-45T99:99', 'Europe/Madrid')).toBeNull();
    expect(wallClockToInstant('not-a-date', 'Europe/Madrid')).toBeNull();
    expect(instantToWallClock(null, 'Europe/Madrid')).toBe('');
    expect(instantToWallClock('garbage', 'Europe/Madrid')).toBe('');
  });

  it('accepts seconds in the wall string (API roundtrips)', () => {
    expect(wallClockToInstant('2026-07-17T20:30:45', 'Europe/Madrid')).toBe(
      '2026-07-17T18:30:45.000Z',
    );
  });
});

describe('hourMark — the Planner’s clock', () => {
  it('drops the zeroes on a round hour and rides the unit on the number', () => {
    expect(hourMark('16:00')).toBe('16h');
    expect(hourMark('20:30')).toBe('20h30');
    expect(hourMark('09:05')).toBe('9h05');
  });

  it('touches nothing that is not a clock', () => {
    // It is exported, so «the caller only ever passes a time» is a promise
    // this function cannot keep. Running twice must not produce `16hh`, and
    // a word must come back a word — `all day` used to come back `all dayh`.
    expect(hourMark(hourMark('20:30'))).toBe('20h30');
    expect(hourMark('all day')).toBe('all day');
    expect(hourMark('Europe/Madrid')).toBe('Europe/Madrid');
    expect(hourMark('16:00–20:00')).toBe('16:00–20:00');
  });

  it('keeps nothing as nothing — an absent hour is a real, frequent state', () => {
    expect(hourMark(null)).toBe('');
    expect(hourMark(undefined)).toBe('');
    expect(hourMark('  ')).toBe('');
  });
});

describe('localeDayMonthNear', () => {
  const today = '2026-10-18';
  it('no year inside this year or the next twelve months', () => {
    expect(localeDayMonthNear('2026-12-05', today, 'es-ES')).toBe('sáb 5 dic');
    expect(localeDayMonthNear('2027-10-17', today, 'es-ES')).toBe('dom 17 oct');
  });
  it('the year once it is further than that', () => {
    expect(localeDayMonthNear('2027-10-18', today, 'es-ES')).toBe('lun 18 oct 2027');
    expect(localeDayMonthNear('2031-01-15', today, 'es-ES')).toBe('mié 15 ene 2031');
  });
});

describe('dayMonthLong — the day as a control says it', () => {
  it('says the day and the whole month, in each language, never shifted by a zone', () => {
    expect(dayMonthLong('2026-11-14', 'es-ES')).toBe('14 de noviembre');
    expect(dayMonthLong('2026-11-14', 'ca-ES')).toBe('14 de novembre');
    expect(dayMonthLong('2026-11-14', 'en-GB')).toBe('14 November');
    expect(dayMonthLong('2026-11-14', 'fr-FR')).toBe('14 novembre');
    expect(dayMonthLong('2026-11-01T23:30:00Z', 'es-ES')).toBe('1 de noviembre');
  });
});

describe('dayParts', () => {
  it('writes the day for the pass without the year, UTC-anchored', () => {
    const d = dayParts('2026-12-11T23:30:00Z', 'es');
    expect(d.big).toBe('Vie 11');
    expect(d.month).toBe('Diciembre');
    expect(d.short).not.toMatch(/2026/);
    expect(d.short).toMatch(/11/);
  });
});

describe('keepSpan', () => {
  it('moves the end with the start, keeping the length', () => {
    expect(keepSpan('2026-12-10T10:00', '2026-12-11T11:00', '2026-12-10T12:30')).toBe('2026-12-11T13:30');
    expect(keepSpan('2026-12-10', '2026-12-14', '2026-12-12')).toBe('2026-12-16');
  });

  it('leaves an end it cannot read, or one already before the start, alone', () => {
    expect(keepSpan('2026-12-10T10:00', '', '2026-12-10T12:00')).toBe('2026-12-10T12:00');
    expect(keepSpan('2026-12-10T10:00', '2026-12-10T11:00', '2026-12-09T12:00')).toBe('2026-12-09T12:00');
  });
});

describe('a document keeps its year and its cents (review B2)', () => {
  it('the date of an invoice always says the year', async () => {
    const { formatDocDay } = await import('./datetime');
    expect(formatDocDay('2026-11-28', 'es-ES')).toBe('28 nov 2026');
  });
});
