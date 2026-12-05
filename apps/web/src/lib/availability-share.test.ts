import { describe, expect, it } from 'vitest';
import * as v from 'valibot';
import {
  AVAILABILITY_TOKEN,
  AvailabilityShareCreateSchema,
  AvailabilityShareToggleSchema,
  addDays,
  canShift,
  clampMonth,
  formatRange,
  freeStretches,
  initialMonth,
  isoDayOrNull,
  monthGrid,
  monthsInRange,
  shiftMonth,
  statusLabel,
  toAvailabilityShare,
  type BusyDay,
} from './availability-share';

const busy = (date: string, city: string | null = null): BusyDay => ({ date, status: 'busy', city });
const words = { busy: 'ocupado', free: 'libre', out: 'sin datos' };

describe('statusLabel', () => {
  it('says busy, busy with its city, or free', () => {
    expect(statusLabel('busy', null, words)).toBe('ocupado');
    expect(statusLabel('busy', 'Sevilla', words)).toBe('ocupado · Sevilla');
    expect(statusLabel('free', null, words)).toBe('libre');
    expect(statusLabel('out', null, words)).toBe('sin datos');
  });
});

describe('monthGrid', () => {
  const availability = { from: '2026-12-01', to: '2027-05-30', days: [busy('2026-12-05', 'Sevilla'), busy('2026-12-06')] };

  it('lays the month out Monday to Sunday, padded with the neighbours', () => {
    const weeks = monthGrid({ year: 2026, month: 12 }, availability, '2026-12-01');
    // 1 Dec 2026 is a Tuesday; 31 Dec a Thursday.
    expect(weeks[0]![0]!.date).toBe('2026-11-30');
    expect(weeks[0]![0]!.inMonth).toBe(false);
    expect(weeks.at(-1)!.at(-1)!.date).toBe('2027-01-03');
    expect(weeks.every((w) => w.length === 7)).toBe(true);
  });

  it('marks busy days with their city, the rest of the window free, outside it unknown', () => {
    const cells = monthGrid({ year: 2026, month: 12 }, availability, '2026-12-03').flat();
    const at = (d: string) => cells.find((c) => c.date === d)!;
    expect(at('2026-12-05')).toMatchObject({ status: 'busy', city: 'Sevilla', past: false });
    expect(at('2026-12-06')).toMatchObject({ status: 'busy', city: null });
    expect(at('2026-12-07').status).toBe('free');
    expect(at('2026-12-02')).toMatchObject({ status: 'free', past: true });
    expect(at('2026-11-30').status).toBe('out');
  });
});

describe('month navigation', () => {
  it('shifts across years', () => {
    expect(shiftMonth({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 });
    expect(shiftMonth({ year: 2027, month: 1 }, -1)).toEqual({ year: 2026, month: 12 });
  });

  it('lists the months of the window and stays inside it', () => {
    expect(monthsInRange('2026-12-01', '2027-02-10')).toEqual([
      { year: 2026, month: 12 },
      { year: 2027, month: 1 },
      { year: 2027, month: 2 },
    ]);
    expect(clampMonth({ year: 2026, month: 12 }, -1, '2026-12-01', '2027-02-10')).toEqual({ year: 2026, month: 12 });
    expect(clampMonth({ year: 2027, month: 2 }, 5, '2026-12-01', '2027-02-10')).toEqual({ year: 2027, month: 2 });
    expect(canShift({ year: 2026, month: 12 }, -1, '2026-12-01', '2027-02-10')).toBe(false);
    expect(canShift({ year: 2026, month: 12 }, 1, '2026-12-01', '2027-02-10')).toBe(true);
  });

  it('opens on today when it is in the window, else on the first month', () => {
    expect(initialMonth('2026-12-01', '2027-05-30', '2027-01-15')).toEqual({ year: 2027, month: 1 });
    expect(initialMonth('2027-03-01', '2027-05-30', '2027-01-15')).toEqual({ year: 2027, month: 3 });
  });
});

describe('freeStretches', () => {
  const availability = {
    from: '2026-12-01',
    to: '2026-12-20',
    days: [busy('2026-12-05'), busy('2026-12-06'), busy('2026-12-10')],
  };

  it('finds the free runs from today to the edge of the window', () => {
    expect(freeStretches(availability, '2026-12-03')).toEqual([
      { start: '2026-12-03', end: '2026-12-04', days: 2 },
      { start: '2026-12-07', end: '2026-12-09', days: 3 },
      { start: '2026-12-11', end: '2026-12-20', days: 10 },
    ]);
  });

  it('drops runs shorter than asked, and nothing past the window', () => {
    expect(freeStretches(availability, '2026-12-03', 3).map((s) => s.start)).toEqual(['2026-12-07', '2026-12-11']);
    expect(freeStretches(availability, '2027-01-01')).toEqual([]);
  });
});

describe('formatRange', () => {
  const fmt = (iso: string) => iso.slice(8);
  it('a day alone, or first to last', () => {
    expect(formatRange('2026-12-05', '2026-12-05', fmt)).toBe('05');
    expect(formatRange('2026-12-05', '2026-12-08', fmt)).toBe('05 – 08');
  });
});

describe('the edges', () => {
  it('reads only real calendar days', () => {
    expect(isoDayOrNull('2026-02-28')).toBe('2026-02-28');
    expect(isoDayOrNull('2026-02-30')).toBeNull();
    expect(isoDayOrNull('2026-2-3')).toBeNull();
    expect(isoDayOrNull(null)).toBeNull();
  });

  it('adds days over month ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('accepts only the 32-char url-safe token', () => {
    expect(AVAILABILITY_TOKEN.test('a'.repeat(32))).toBe(true);
    expect(AVAILABILITY_TOKEN.test('Ab-_'.repeat(8))).toBe(true);
    expect(AVAILABILITY_TOKEN.test('a'.repeat(31))).toBe(false);
    expect(AVAILABILITY_TOKEN.test(`${'a'.repeat(31)}=`)).toBe(false);
  });

  it('builds the share with its public url and validates bodies', () => {
    const share = toAvailabilityShare(
      { id: '1', token: 'tok', show_city: null, expires_at: 'x', created_at: 'y' },
      'https://zerotour.test',
    );
    expect(share).toMatchObject({ show_city: false, url: 'https://zerotour.test/public/availability/tok' });
    expect(v.parse(AvailabilityShareCreateSchema, {})).toEqual({ show_city: false });
    expect(v.safeParse(AvailabilityShareToggleSchema, {}).success).toBe(false);
    expect(v.safeParse(AvailabilityShareToggleSchema, { show_city: 'yes' }).success).toBe(false);
  });
});
