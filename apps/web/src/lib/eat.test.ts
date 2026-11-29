import { describe, expect, it } from 'vitest';
import { eatNearPointHref, eatRouteHref, eatSearchHref, mealTarget, openAt, placeMapsUri } from './eat';

const point = (day: number, hour: number, minute = 0) => ({ day, hour, minute });

describe('eat (G1)', () => {
  it('open at that hour, in the place\'s clock', () => {
    const lunch = [{ open: point(6, 13), close: point(6, 16) }];
    // Saturday 28-11-2026 13:30 in Madrid (UTC+1) = 12:30Z.
    expect(openAt(lunch, 60, Date.parse('2026-11-28T12:30:00Z'))).toBe(true);
    expect(openAt(lunch, 60, Date.parse('2026-11-28T15:30:00Z'))).toBe(false);
    // Without the offset it would be read in UTC: 12:30, closed.
    expect(openAt(lunch, 0, Date.parse('2026-11-28T12:30:00Z'))).toBe(false);
  });

  it('a period across midnight and the week\'s end', () => {
    const night = [{ open: point(6, 20), close: point(0, 2) }];
    expect(openAt(night, 60, Date.parse('2026-11-29T00:00:00Z'))).toBe(true); // Sun 01:00
    expect(openAt(night, 60, Date.parse('2026-11-29T02:00:00Z'))).toBe(false); // Sun 03:00
  });

  it('across a change of time, the zone wins over today\'s offset', () => {
    // Sunday 29-3-2026, Madrid already on summer time (UTC+2); asked in
    // winter, Google's offset is +60. 11:30Z is 13:30 there (open), not 12:30.
    const lunch = [{ open: point(0, 13), close: point(0, 16) }];
    expect(openAt(lunch, 60, Date.parse('2026-03-29T11:30:00Z'))).toBe(false);
    expect(openAt(lunch, 60, Date.parse('2026-03-29T11:30:00Z'), 'Europe/Madrid')).toBe(true);
  });

  it('always open, and no hours known', () => {
    expect(openAt([{ open: point(0, 0) }], 60, Date.now())).toBe(true);
    expect(openAt(null, 60, Date.now())).toBeNull();
    expect(openAt([], 60, Date.now())).toBeNull();
  });

  it('when you eat: now inside a meal, else the next', () => {
    const tz = 'Europe/Madrid';
    expect(mealTarget(Date.parse('2026-11-28T13:00:00Z'), tz)).toMatchObject({ meal: 'lunch', now: true });
    const morning = mealTarget(Date.parse('2026-11-28T09:00:00Z'), tz); // 10h
    expect(morning).toMatchObject({ meal: 'lunch', now: false });
    expect(new Date(morning.atMs).toISOString()).toBe('2026-11-28T13:00:00.000Z'); // 14h
    const evening = mealTarget(Date.parse('2026-11-28T17:00:00Z'), tz); // 18h
    expect(new Date(evening.atMs).toISOString()).toBe('2026-11-28T20:30:00.000Z'); // 21h30
    // After the show: 23h55 and 00h30 are still dinner, now (review B6).
    expect(mealTarget(Date.parse('2026-11-28T22:55:00Z'), tz)).toMatchObject({ meal: 'dinner', now: true });
    expect(mealTarget(Date.parse('2026-11-28T23:30:00Z'), tz)).toMatchObject({ meal: 'dinner', now: true });
    const night = mealTarget(Date.parse('2026-11-29T01:30:00Z'), tz); // 02h30
    expect(night).toMatchObject({ meal: 'lunch', now: false });
    expect(new Date(night.atMs).toISOString()).toBe('2026-11-29T13:00:00.000Z');
  });

  it('without the key: the map app searching restaurants there', () => {
    expect(eatSearchHref('restaurantes cerca de', ['Calle Espoz y Mina 33', 'Zaragoza'], 'google')).toBe(
      'https://www.google.com/maps/search/?api=1&query=restaurantes%20cerca%20de%20Calle%20Espoz%20y%20Mina%2033%2C%20Zaragoza',
    );
    expect(eatSearchHref('x', [null, ''], 'apple')).toBeNull();
  });

  it('without the key, on the road: the route in the app', () => {
    expect(eatRouteHref('Barcelona', 'Fraga', 'google')).toBe('https://www.google.com/maps/dir/?api=1&origin=Barcelona&destination=Fraga&travelmode=driving');
    expect(eatRouteHref('Barcelona', 'Fraga', 'apple')).toBe('https://maps.apple.com/?saddr=Barcelona&daddr=Fraga&dirflg=d');
    expect(eatRouteHref('Barcelona', 'Fraga', 'waze')).toBe('https://waze.com/ul?q=Fraga&navigate=yes');
    expect(eatRouteHref('Barcelona', null, 'apple')).toBeNull();
  });

  it('a place by its id opens in Google Maps', () => {
    expect(placeMapsUri('ChIJ1', 'Casa Pepe')).toBe('https://www.google.com/maps/search/?api=1&query=Casa%20Pepe&query_place_id=ChIJ1');
  });
});

describe('eatNearPointHref (ADR-296, «Cerca de aquí»)', () => {
  const p = { lat: 41.4455, lng: 2.1945 };
  it('each app its own «near there»', () => {
    expect(eatNearPointHref('restaurantes', p, 'apple')).toBe('https://maps.apple.com/?q=restaurantes&sll=41.4455%2C2.1945');
    expect(eatNearPointHref('restaurantes', p, 'google')).toBe('https://www.google.com/maps/search/restaurantes/@41.4455,2.1945,15z');
    expect(eatNearPointHref('restaurantes', p, 'waze')).toBe('https://waze.com/ul?q=restaurantes&ll=41.4455%2C2.1945');
    expect(eatNearPointHref('restaurantes', null, 'apple')).toBeNull();
  });
});
