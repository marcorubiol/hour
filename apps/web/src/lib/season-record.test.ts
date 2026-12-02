import { describe, expect, test } from 'vitest';
import { seasonRecord, seasonToRecord, type SeasonRecordRow } from './season-record';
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
    expect(seasonRecord(season(), S, '2027-07-12')).toEqual({ season: S, last: '2027-07-11', performances: 5, cities: 4, countries: 2 });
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
});
