/**
 * What remains of Ahora (ADR-146): the rules Hoy, the road sheet and the map
 * links lean on: the countdown, who to call, the map link, when it says how
 * old its data is.
 */
import { describe, expect, test } from 'vitest';
import {
  ahoraRoadsheetRole,
  countdownParts,
  freshnessShown,
  FRESH_MS,
  isCallMoment,
  isMapsApp,
  logisticsLines,
  mapsHref,
  mapsRouteHref,
  minutesTo,
  preCallAlert,
  telHref,
  venueCall,
} from './ahora';

describe('countdown words', () => {
  test('minutes round up, never «0 min» before it happens', () => {
    expect(minutesTo('2026-08-14T07:12:00Z', new Date('2026-08-14T07:11:30Z'))).toBe(1);
  });
  test('hours and minutes', () => {
    expect(countdownParts(170)).toEqual({ h: 2, m: 50 });
    expect(countdownParts(42)).toEqual({ h: 0, m: 42 });
    expect(countdownParts(-3)).toEqual({ h: 0, m: 0 });
  });
  test('preCallAlert fires only in the 1..30 min window before a call (ADR-146 v2)', () => {
    const now = new Date('2026-08-14T17:30:00Z');
    expect(preCallAlert('2026-08-14T18:00:00Z', now)).toEqual({ minutes: 30 });
    expect(preCallAlert('2026-08-14T17:45:10Z', now)).toEqual({ minutes: 16 });
    expect(preCallAlert('2026-08-14T17:30:01Z', now)).toEqual({ minutes: 1 });
    expect(preCallAlert('2026-08-14T18:01:00Z', now)).toBeNull();
    expect(preCallAlert('2026-08-14T17:30:00Z', now)).toBeNull();
    expect(preCallAlert('2026-08-14T17:20:00Z', now)).toBeNull();
    expect(preCallAlert(null, now)).toBeNull();
  });
  test('isCallMoment restricts pre-call alerts to real calls and excludes meals/wrap/stages/days off', () => {
    expect(isCallMoment({ of: 'moment', key: 'load_in' })).toBe(true);
    expect(isCallMoment({ of: 'moment', key: 'soundcheck' })).toBe(true);
    expect(isCallMoment({ of: 'moment', key: 'doors' })).toBe(true);
    expect(isCallMoment({ of: 'moment', key: 'start' })).toBe(true);
    expect(isCallMoment({ of: 'moment', key: 'lunch' })).toBe(false);
    expect(isCallMoment({ of: 'moment', key: 'dinner' })).toBe(false);
    expect(isCallMoment({ of: 'moment', key: 'lunch' }, { isYourStop: true })).toBe(false);
    expect(isCallMoment({ of: 'moment', key: 'wrap' })).toBe(false);
    expect(isCallMoment({ of: 'moment', key: 'curfew' })).toBe(false);
    expect(isCallMoment({ of: 'moment', key: null }, { isYourStop: true })).toBe(true);
    expect(isCallMoment({ of: 'moment', key: null })).toBe(false);
    expect(isCallMoment({ of: 'stage' })).toBe(false);
    expect(isCallMoment({ of: 'date', kind: 'rehearsal' })).toBe(true);
    expect(isCallMoment({ of: 'date', kind: 'press' })).toBe(true);
    expect(isCallMoment({ of: 'date', kind: 'day_off' })).toBe(false);
    expect(isCallMoment({ of: 'date', kind: 'other' })).toBe(false);
  });
});

describe('who to call at the venue', () => {
  test('the technical contact, by the words of its free role', () => {
    const c = venueCall([
      { name: 'Ana', role: 'Programación', phone: '600 111 111' },
      { name: 'Jordi Puig', role: 'Cap tècnic', phone: '612 000 000' },
    ]);
    expect(c).toEqual({ name: 'Jordi Puig', role: 'Cap tècnic', phone: '612 000 000', by: 'technical' });
  });
  test('production when nobody is technical', () => {
    expect(venueCall([{ name: 'A', role: 'Taquilla', phone: '1' }, { name: 'B', role: 'Producción', phone: '2' }])?.name).toBe('B');
  });
  test('else the main contact (the first one with a phone)', () => {
    const c = venueCall([{ name: 'No phone', role: null }, { name: 'Main', role: 'Dirección', phone: '3' }]);
    expect(c).toMatchObject({ name: 'Main', by: 'main' });
  });
  test('a technician with no phone loses to one who can be called', () => {
    expect(venueCall([{ name: 'Tech', role: 'Técnico' }, { name: 'Main', phone: '4' }])?.name).toBe('Main');
  });
  test('nobody with a phone: still named, no call', () => {
    expect(venueCall([{ name: 'Tech', role: 'Stage manager' }])).toMatchObject({ name: 'Tech', phone: null, by: 'technical' });
  });
  test('nothing usable on file', () => {
    expect(venueCall(null)).toBeNull();
    expect(venueCall({ name: 'x' })).toBeNull();
    expect(venueCall([{ role: 'Técnico' }])).toBeNull();
  });
  test('tel and maps links', () => {
    expect(telHref('+34 612 00 00 00')).toBe('tel:+34612000000');
    expect(mapsHref(['Plaça del Vi 1', 'Girona'])).toBe('https://maps.apple.com/?q=Pla%C3%A7a%20del%20Vi%201%2C%20Girona');
    expect(mapsHref([null, ''])).toBeNull();
  });
  test('maps links in each app, Apple by default (ADR-206)', () => {
    const at = ['Plaça del Vi 1', 'Girona'];
    const q = 'Pla%C3%A7a%20del%20Vi%201%2C%20Girona';
    expect(mapsHref(at, 'apple')).toBe(`https://maps.apple.com/?q=${q}`);
    expect(mapsHref(at, 'google')).toBe(`https://www.google.com/maps/search/?api=1&query=${q}`);
    expect(mapsHref(at, 'waze')).toBe(`https://waze.com/ul?q=${q}&navigate=yes`);
    expect(mapsHref(at)).toBe(mapsHref(at, 'apple'));
    expect(mapsHref(['  '], 'waze')).toBeNull();
    expect(isMapsApp('google')).toBe(true);
    expect(isMapsApp('here')).toBe(false);
    expect(isMapsApp(null)).toBe(false);
  });
  test('directions links omit origin so each app routes from current location', () => {
    const at = ['Théâtre Garonne', 'Toulouse'];
    const q = encodeURIComponent('Théâtre Garonne, Toulouse');
    expect(mapsRouteHref(at, 'apple')).toBe(`https://maps.apple.com/?daddr=${q}`);
    expect(mapsRouteHref(at, 'apple', { drive: true })).toBe(`https://maps.apple.com/?daddr=${q}&dirflg=d`);
    expect(mapsRouteHref(at, 'google')).toBe(`https://www.google.com/maps/dir/?api=1&destination=${q}`);
    expect(mapsRouteHref(at, 'google', { placeId: 'ChIJ123', drive: true })).toBe(
      `https://www.google.com/maps/dir/?api=1&destination=${q}&destination_place_id=ChIJ123&travelmode=driving`,
    );
    expect(mapsRouteHref(at, 'waze')).toBe(`https://waze.com/ul?q=${q}&navigate=yes`);
    expect(mapsRouteHref(at, 'waze', { ll: '43.6,1.43' })).toBe('https://waze.com/ul?ll=43.6%2C1.43&navigate=yes');
    expect(mapsRouteHref([null, '  '], 'google')).toBeNull();
  });
});

describe('the freshness line (amends ADR-144 § 6 for Ahora)', () => {
  const now = Date.parse('2026-08-14T12:00:00Z');
  test('online and recent: nothing', () => {
    expect(freshnessShown(now - 5 * 60_000, now, true)).toBe(false);
  });
  test('without network: always, however recent', () => {
    expect(freshnessShown(now - 60_000, now, false)).toBe(true);
  });
  test('older than one hour: said even online', () => {
    expect(freshnessShown(now - FRESH_MS - 1, now, true)).toBe(true);
    expect(freshnessShown(now - FRESH_MS, now, true)).toBe(false);
  });
  test('nothing landed yet: no line (there is no age to say)', () => {
    expect(freshnessShown(null, now, false)).toBe(false);
  });
});

describe('parking and load access: fixed keys in logistics', () => {
  test('canonical keys and the words people type, any case or accent', () => {
    expect(logisticsLines({ Aparcament: 'Plaça Catalunya', 'Accés de càrrega': 'c/ Ballesteries' })).toEqual({
      parking: 'Plaça Catalunya',
      load_access: 'c/ Ballesteries',
    });
  });
  test('the hotel is data now (ADR-270): a «hotel» line is just a line', () => {
    expect(logisticsLines({ Hotel: 'Ultònia · check-in 14h' })).toEqual({});
  });
  test('other lines stay in the details', () => {
    expect(logisticsLines({ catering: '19h' })).toEqual({});
    expect(logisticsLines(null)).toEqual({});
  });
});

describe('the road sheet Hoy\'s piece asks for (ADR-146 § 6)', () => {
  test('the space crew asks for the whole sheet, a guest for the technician’s cut', () => {
    expect(ahoraRoadsheetRole('member')).toBe('full');
    expect(ahoraRoadsheetRole(null)).toBe('full');
    expect(ahoraRoadsheetRole('guest')).toBe('tech_manager');
  });
});
