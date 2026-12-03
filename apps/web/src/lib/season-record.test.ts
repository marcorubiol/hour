import { describe, expect, test } from 'vitest';
import { seasonRecord, seasonRecordDue, seasonToRecord, type SeasonRecordRow } from './season-record';
import { seasonAt } from './season-year';

const row = (day: string, over: Partial<SeasonRecordRow> = {}): SeasonRecordRow => ({
  performed_at: day,
  status: 'confirmed',
  city: 'Girona',
  country: 'ES',
  ...over,
});
const S = seasonAt(2026);

describe('213b · the season’s record', () => {
  const season = () => [
    row('2026-10-24', { city: 'Olot', status: 'invoiced' }),
    row('2026-11-28', { city: 'Zaragoza', status: 'done' }),
    row('2026-12-19', { city: 'Balma', country: 'FR', status: 'paid' }),
    row('2027-07-10', { city: 'Barcelona', country: null, venue: { city: 'Barcelona', country: 'ES' } }),
    row('2027-07-11', { city: 'barcelona ' }),
    row('2027-07-12', { status: 'hold_1', city: 'Sevilla' }),
    row('2027-06-01', { status: 'cancelled', city: 'Lisboa', country: 'PT' }),
  ];

  test('the week after the last performance: counted, its cities and its countries', () => {
    expect(seasonRecord(season(), S, '2027-07-13')).toEqual({ season: S, last: '2027-07-11', performances: 5, cities: 4, countries: 2 });
    expect(seasonRecord(season(), S, '2027-07-18')?.performances).toBe(5);
  });

  test('not on the day itself, not after the week, not while one is still to come', () => {
    expect(seasonRecord(season(), S, '2027-07-11')).toBeNull();
    expect(seasonRecord(season(), S, '2027-07-19')).toBeNull();
    expect(seasonRecord([...season(), row('2027-08-02')], S, '2027-07-14')).toBeNull();
    expect(seasonRecord([], S, '2027-07-14')).toBeNull();
  });

  test('a hold or a cancelled show is not counted, nor a row of another season', () => {
    expect(seasonRecord([row('2027-07-10'), row('2027-09-03')], S, '2027-07-12')?.performances).toBe(1);
    expect(seasonRecord([row('2027-07-10', { status: 'hold' })], S, '2027-07-12')).toBeNull();
  });

  test('the season said is the one a week ago: early September still closes the last', () => {
    expect(seasonToRecord('2027-09-03').label).toBe('26-27');
    expect(seasonToRecord('2027-09-09').label).toBe('27-28');
    expect(seasonToRecord('2027-07-14').label).toBe('26-27');
    expect(seasonRecord([row('2027-08-30')], seasonToRecord('2027-09-03'), '2027-09-03')?.last).toBe('2027-08-30');
  });

  test('not at mid-season: a show with the rest on hold is no last one (Neon 2)', () => {
    const rows = [row('2027-02-22'), row('2027-02-26'), row('2027-04-10', { status: 'hold' }), row('2027-05-02', { status: 'hold_2' })];
    expect(seasonRecord(rows, S, '2027-02-27')).toBeNull();
    // Even with nothing ahead, February is not the season's last stretch.
    expect(seasonRecord(rows.slice(0, 2), S, '2027-02-27')).toBeNull();
    expect(seasonRecordDue([], S, '2027-05-31')).toBe(false);
    expect(seasonRecordDue([], S, '2027-06-01')).toBe(true);
  });

  test('an option still ahead keeps the season open; a proposal or a cancelled one does not', () => {
    expect(seasonRecord([row('2027-07-10'), row('2027-08-20', { status: 'hold_1' })], S, '2027-07-12')).toBeNull();
    expect(seasonRecord([row('2027-07-10'), row('2027-08-20', { status: 'proposed' })], S, '2027-07-12')?.performances).toBe(1);
    expect(seasonRecord([row('2027-07-10'), row('2027-08-20', { status: 'cancelled' })], S, '2027-07-12')?.performances).toBe(1);
    // An option of the next season is not this one's.
    expect(seasonRecordDue([row('2027-09-20', { status: 'hold' })], S, '2027-07-12')).toBe(true);
  });

  test('cities fold accents: València and Valencia are one', () => {
    expect(seasonRecord([row('2027-07-09', { city: 'València' }), row('2027-07-10', { city: 'Valencia' })], S, '2027-07-12')?.cities).toBe(1);
  });
});
