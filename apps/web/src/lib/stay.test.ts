import { describe, expect, test } from 'vitest';
import * as v from 'valibot';
import { StayCreateSchema, StayPatchSchema, stayClock, stayDayPlus, stayMapParts, stayNights, stayOn, type Stay } from './stay';

const P = '01a22332-e681-7e07-92f7-6a7b85065fed';
const stay = (over: Partial<Stay>): Stay => ({
  id: 's1',
  workspace_id: 'w',
  project_id: P,
  date_id: null,
  performance_id: null,
  name: 'Hotel Sauce',
  address: 'Calle Espoz y Mina 33',
  city: 'Zaragoza',
  country: 'ES',
  lat: null,
  lng: null,
  phone: null,
  check_in: '2026-11-28',
  check_out: '2026-11-30',
  check_in_time: '14:00:00',
  check_out_time: null,
  notes: null,
  ...over,
});

describe('the hotel of a day (H2, ADR-259)', () => {
  test('tonight is the stay whose nights hold the day, also the second of several', () => {
    const s = stay({});
    expect(stayOn([s], '2026-11-28')).toMatchObject({ tonight: s, leaving: null, night: { n: 1, of: 2 } });
    expect(stayOn([s], '2026-11-29')).toMatchObject({ tonight: s, night: { n: 2, of: 2 } });
  });

  test('the morning you leave, it is the one you leave, not tonight', () => {
    const s = stay({});
    expect(stayOn([s], '2026-11-30')).toEqual({ tonight: null, leaving: s, night: null });
  });

  test('leaving one hotel for another the same day: tonight the new one, this morning the old one', () => {
    const a = stay({});
    const b = stay({ id: 's2', name: 'Hotel Ilunion', check_in: '2026-11-30', check_out: '2026-12-02' });
    expect(stayOn([a, b], '2026-11-30')).toMatchObject({ tonight: b, leaving: a, night: { n: 1, of: 2 } });
  });

  test('nothing that day: nothing', () => {
    expect(stayOn([stay({})], '2026-12-05')).toEqual({ tonight: null, leaving: null, night: null });
  });
});

describe('a stay in numbers and words', () => {
  test('nights are the days between check-in and check-out', () => {
    expect(stayNights({ check_in: '2026-11-28', check_out: '2026-11-30' })).toBe(2);
    expect(stayNights({ check_in: '2026-12-31', check_out: '2027-01-01' })).toBe(1);
  });
  test('a day plus n crosses months and years', () => {
    expect(stayDayPlus('2026-12-31', 1)).toBe('2027-01-01');
    expect(stayDayPlus('2026-11-28', 3)).toBe('2026-12-01');
  });
  test('the map asks for its name, address and town, the town once', () => {
    expect(stayMapParts(stay({}))).toEqual(['Hotel Sauce', 'Calle Espoz y Mina 33', 'Zaragoza']);
    expect(stayMapParts(stay({ address: 'Calle Espoz y Mina 33, Zaragoza' }))).toEqual(['Hotel Sauce', 'Calle Espoz y Mina 33, Zaragoza']);
    expect(stayMapParts(stay({ address: null }))).toEqual(['Hotel Sauce', 'Zaragoza']);
  });
  test('a clock loses its seconds', () => {
    expect(stayClock('14:00:00')).toBe('14:00');
    expect(stayClock(null)).toBeNull();
  });
});

describe('what the API accepts', () => {
  const base = { project_id: P, name: ' Hotel Sauce ', check_in: '2026-11-28', check_out: '2026-11-29' };
  test('a name and two days are enough; the name is trimmed', () => {
    const r = v.safeParse(StayCreateSchema, base);
    expect(r.success).toBe(true);
    if (r.success) expect(r.output.name).toBe('Hotel Sauce');
  });
  test('check-out must come after check-in', () => {
    expect(v.safeParse(StayCreateSchema, { ...base, check_out: '2026-11-28' }).success).toBe(false);
  });
  test('an empty name is refused, a bad hour too', () => {
    expect(v.safeParse(StayCreateSchema, { ...base, name: '  ' }).success).toBe(false);
    expect(v.safeParse(StayCreateSchema, { ...base, check_in_time: '25:00' }).success).toBe(false);
  });
  test('a patch needs something to change', () => {
    expect(v.safeParse(StayPatchSchema, {}).success).toBe(false);
    expect(v.safeParse(StayPatchSchema, { phone: '+34 600 000 000' }).success).toBe(true);
  });
});
