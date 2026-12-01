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
  rooms: null,
  paid_by: null,
  notes: null,
  ...over,
});

describe('the hotel of a day (H2, ADR-270)', () => {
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

describe('the day you are living (ADR-270)', async () => {
  const { operativeDay } = await import('./stay');
  test('at 23:55 and at 00:30 it is still the night of the 28th; at 10:00 it is the 29th', () => {
    expect(operativeDay(new Date('2026-11-28T22:55:00Z'), 'Europe/Madrid')).toBe('2026-11-28');
    expect(operativeDay(new Date('2026-11-28T23:30:00Z'), 'Europe/Madrid')).toBe('2026-11-28');
    expect(operativeDay(new Date('2026-11-29T09:00:00Z'), 'Europe/Madrid')).toBe('2026-11-29');
  });
  test('at 00:30 a stay 28→30 is the first night, and 28→29 is still tonight, not «leaving»', () => {
    const day = operativeDay(new Date('2026-11-28T23:30:00Z'), 'Europe/Madrid');
    expect(stayOn([stay({})], day).night).toEqual({ n: 1, of: 2 });
    expect(stayOn([stay({ check_out: '2026-11-29' })], day)).toMatchObject({ leaving: null, night: { n: 1, of: 1 } });
  });
});

describe('structured rooms breakdown', async () => {
  const { parseStayRooms, formatStayRooms } = await import('./stay');
  const esLabels = {
    singleOne: 'individual',
    singleMany: 'individuales',
    doubleOne: 'doble',
    doubleMany: 'dobles',
    tripleOne: 'triple',
    tripleMany: 'triples',
  };
  test('parses legacy free text and keeps unrecognized notes intact', () => {
    expect(parseStayRooms('2 dobles + 1 individual, camas separadas')).toEqual({
      single: 1,
      double: 2,
      triple: 0,
      other: 'camas separadas',
    });
    expect(parseStayRooms('1 single · 2 doubles · 1 triple')).toEqual({
      single: 1,
      double: 2,
      triple: 1,
      other: '',
    });
  });
  test('formats cleanly and round-trips losslessly', () => {
    const text = formatStayRooms({ single: 1, double: 2, triple: 0, other: 'apartamento' }, esLabels);
    expect(text).toBe('2 dobles · 1 individual · apartamento');
    expect(parseStayRooms(text)).toEqual({ single: 1, double: 2, triple: 0, other: 'apartamento' });
  });
});
