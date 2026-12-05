import { describe, expect, test } from 'vitest';
import { dayStops, mayChangeStop, needsLookup, stopFor, placeKey, stopHref, stopName, stopWho, type TravelStop } from './travel-stop';

const stop = (o: Partial<TravelStop> = {}): TravelStop => ({
  id: 's1',
  place_provider: null,
  place_ref: null,
  name: null,
  address: null,
  lat: null,
  lng: null,
  note: null,
  at: null,
  added_by: null,
  created_by: null,
  ...o,
});

describe('stopName', () => {
  test("the provider's fresh name first, then the kept one, then the session's", () => {
    const g = stop({ place_provider: 'google', place_ref: 'ChIJ1' });
    expect(stopName(g, { name: 'Casa Pepe', address: null, maps_uri: null })).toBe('Casa Pepe');
    expect(stopName(g, null, new Map([['ChIJ1', 'Casa Pepe (vista)']]))).toBe('Casa Pepe (vista)');
    expect(stopName(g)).toBeNull();
    expect(stopName(stop({ name: '  Bar Ñ ' }))).toBe('Bar Ñ');
    expect(stopName(stop({ place_provider: 'osm', place_ref: 'node/1', name: 'El Ventorrillo' }))).toBe('El Ventorrillo');
    // The session's names are Google's: an OSM id never borrows one.
    expect(stopName(stop({ place_provider: 'osm', place_ref: 'ChIJ1' }), null, new Map([['ChIJ1', 'X']]))).toBeNull();
  });
});

describe('needsLookup', () => {
  test('only the providers whose words Zerø Tour may not keep', () => {
    expect(needsLookup(stop({ place_provider: 'google', place_ref: 'ChIJ1' }))).toBe(true);
    expect(needsLookup(stop({ place_provider: 'osm', place_ref: 'node/1' }))).toBe(false);
    expect(needsLookup(stop({ name: 'Bar' }))).toBe(false);
    expect(placeKey('osm', 'node/1')).toBe('osm:node/1');
  });
});

describe('stopWho', () => {
  const names = new Map([
    ['p-anouk', 'Anouk Vidal'],
    ['p-marco', 'Marco Rubiol'],
  ]);
  test('the first name of who put it', () => {
    expect(stopWho(stop({ added_by: 'p-anouk' }), names, 'p-marco')).toBe('Anouk');
  });
  test('not said when it is you, nobody, or someone the space does not name', () => {
    expect(stopWho(stop({ added_by: 'p-marco' }), names, 'p-marco')).toBeNull();
    expect(stopWho(stop(), names, 'p-marco')).toBeNull();
    expect(stopWho(stop({ added_by: 'p-x' }), names, null)).toBeNull();
  });
});

describe('mayChangeStop', () => {
  const s = stop({ added_by: 'p-anouk', created_by: 'u-anouk' });
  test('who put it, by login or by person, or whoever edits the trip', () => {
    expect(mayChangeStop(s, { me: null, uid: 'u-anouk', edits: false })).toBe(true);
    expect(mayChangeStop(s, { me: 'p-anouk', uid: null, edits: false })).toBe(true);
    expect(mayChangeStop(s, { me: 'p-marco', uid: 'u-marco', edits: true })).toBe(true);
  });
  test('anyone else, no', () => {
    expect(mayChangeStop(s, { me: 'p-pau', uid: 'u-pau', edits: false })).toBe(false);
    expect(mayChangeStop(stop(), { me: null, uid: null, edits: false })).toBe(false);
  });
});

describe('stopHref', () => {
  test("the provider's link, else Google Maps by the id, else the point, else a search for the words", () => {
    const g = stop({ place_provider: 'google', place_ref: 'ChIJ1' });
    expect(stopHref(g, { name: 'X', address: null, maps_uri: 'https://maps.google.com/?cid=1' }, 'apple')).toBe('https://maps.google.com/?cid=1');
    expect(stopHref(g, null, 'apple')).toContain('query_place_id=ChIJ1');
    const osm = stop({ place_provider: 'osm', place_ref: 'node/1', name: 'El Ventorrillo', lat: 41.52, lng: 0.35 });
    expect(stopHref(osm, null, 'google')).toBe('https://www.google.com/maps/search/?api=1&query=41.52%2C0.35');
    expect(stopHref(osm, null, 'apple')).toBe('https://maps.apple.com/?ll=41.52%2C0.35&q=El%20Ventorrillo');
    expect(stopHref(osm, null, 'waze')).toBe('https://waze.com/ul?ll=41.52%2C0.35&navigate=yes');
    expect(stopHref(stop({ name: 'Bar Ñ', address: 'Plaza 2' }), null, 'apple')).toBe('https://maps.apple.com/?q=Bar%20%C3%91%2C%20Plaza%202');
    expect(stopHref(stop({ name: 'Bar Ñ' }), null, 'google', 'Fraga')).toBe('https://www.google.com/maps/search/?api=1&query=Bar%20%C3%91%2C%20Fraga');
  });
});

describe('dayStops', () => {
  test("this performance's and your own, by hour; another performance's stays out", () => {
    const all = [
      stop({ id: 'late', at: '2026-11-29T20:00:00Z' }),
      stop({ id: 'other', performance_id: 'perf-2' }),
      stop({ id: 'perf', performance_id: 'perf-1', at: '2026-11-29T12:00:00Z' }),
      stop({ id: 'nohour' }),
    ];
    expect(dayStops(all, ['perf-1']).map((s) => s.id)).toEqual(['perf', 'late', 'nohour']);
    expect(dayStops(all, [null]).map((s) => s.id)).toEqual(['late', 'nohour']);
  });
});

describe('stopFor (Neon B3)', () => {
  const stops = [
    stop({ id: 'g', place_provider: 'google', place_ref: 'ChIJ1' }),
    stop({ id: 'own', name: ' Bar Ñ ' }),
    stop({ id: 'osm', place_provider: 'osm', place_ref: 'node/1', name: 'Casa Pepe' }),
  ];
  test('a provider place by its id, your own words by name', () => {
    expect(stopFor(stops, { ref: { provider: 'google', id: 'ChIJ1' }, name: 'Casa Pepe' })?.id).toBe('g');
    expect(stopFor(stops, { ref: null, name: 'bar ñ' })?.id).toBe('own');
    // A name never matches a provider's place, nor another provider's id.
    expect(stopFor(stops, { ref: null, name: 'Casa Pepe' })).toBeNull();
    expect(stopFor(stops, { ref: { provider: 'google', id: 'node/1' }, name: 'X' })).toBeNull();
    expect(stopFor([], { ref: null, name: 'Bar Ñ' })).toBeNull();
  });
});
