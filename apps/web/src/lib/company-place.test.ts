import { describe, expect, it } from 'vitest';
import * as v from 'valibot';
import { askLiked, CompanyPlaceCreateSchema, googleIds, placeMatches, placeName, placesFor, withStopLine, type CompanyPlace } from './company-place';

const WS = '00000000-0000-4000-8000-000000000001';
const VENUE = '00000000-0000-4000-8000-0000000000aa';

function place(over: Partial<CompanyPlace>): CompanyPlace {
  return {
    id: over.id ?? 'p',
    workspace_id: WS,
    kind: 'favorite',
    google_place_id: null,
    name: 'Casa Pepe',
    address: null,
    note: null,
    said_by: null,
    venue_id: null,
    city: null,
    country: null,
    route_from: null,
    route_to: null,
    date_id: null,
    stage_id: null,
    visit_at: null,
    created_by: 'me',
    created_at: '2026-11-01T10:00:00Z',
    ...over,
  };
}

describe('company places (G2)', () => {
  it('a place belongs to its venue, its city (any accent or case) or its route either way', () => {
    expect(placeMatches(place({ venue_id: VENUE }), { venueIds: [VENUE] })).toBe(true);
    expect(placeMatches(place({ city: 'València' }), { cities: ['valencia'] })).toBe(true);
    expect(placeMatches(place({ route_from: 'Barcelona', route_to: 'Zaragoza' }), { routes: [{ from: 'Zaragoza', to: 'barcelona' }] })).toBe(true);
    expect(placeMatches(place({ city: 'Girona' }), { cities: ['Zaragoza'] })).toBe(false);
  });

  it('here: favourites, then recommended, then «evitar»; a visit is a question, not listed', () => {
    const all = [
      place({ id: 'a', kind: 'avoid', city: 'Zaragoza' }),
      place({ id: 'r', kind: 'recommended', city: 'Zaragoza' }),
      place({ id: 'v', kind: 'visited', city: 'Zaragoza' }),
      place({ id: 'f', kind: 'favorite', city: 'Zaragoza' }),
      place({ id: 'x', kind: 'favorite', city: 'Girona' }),
    ];
    expect(placesFor(all, { cities: ['Zaragoza'] }).map((p) => p.id)).toEqual(['f', 'r', 'a']);
  });

  it('«¿Os gustó?» an hour after the meal, for two days, only mine', () => {
    const at = '2026-11-28T13:00:00Z';
    const all = [place({ id: 'v', kind: 'visited', visit_at: at }), place({ id: 'o', kind: 'visited', visit_at: at, created_by: 'other' })];
    expect(askLiked(all, 'me', Date.parse('2026-11-28T13:30:00Z'))).toEqual([]);
    expect(askLiked(all, 'me', Date.parse('2026-11-28T14:30:00Z')).map((p) => p.id)).toEqual(['v']);
    expect(askLiked(all, 'me', Date.parse('2026-12-01T14:30:00Z'))).toEqual([]);
  });

  it('Google ids by kind, for «Comer»', () => {
    const all = [place({ kind: 'avoid', google_place_id: 'g1' }), place({ kind: 'favorite', google_place_id: 'g2' }), place({ kind: 'favorite' })];
    expect([...googleIds(all, ['avoid'])]).toEqual(['g1']);
    expect([...googleIds(all, ['favorite', 'recommended'])]).toEqual(['g2']);
  });

  it('the name: Google\'s fresh one, else yours', () => {
    expect(placeName({ name: null, display: { name: 'Casa Pepe', address: null, maps_uri: null } })).toBe('Casa Pepe');
    expect(placeName({ name: 'Bar Pilar', display: null })).toBe('Bar Pilar');
  });

  it('a place needs a Google id or a name; a route both ends', () => {
    expect(v.is(CompanyPlaceCreateSchema, { workspace_id: WS, kind: 'favorite', name: 'Bar' })).toBe(true);
    expect(v.is(CompanyPlaceCreateSchema, { workspace_id: WS, kind: 'favorite', google_place_id: 'ChIJ' })).toBe(true);
    expect(v.is(CompanyPlaceCreateSchema, { workspace_id: WS, kind: 'favorite' })).toBe(false);
    expect(v.is(CompanyPlaceCreateSchema, { workspace_id: WS, kind: 'favorite', name: 'Bar', route_from: 'A' })).toBe(false);
  });

  it('a stop line is appended once', () => {
    expect(withStopLine(null, 'Parada: Casa Pepe')).toBe('Parada: Casa Pepe');
    expect(withStopLine('Bitllets a la carpeta', 'Parada: Casa Pepe')).toBe('Bitllets a la carpeta\nParada: Casa Pepe');
    expect(withStopLine('Parada: Casa Pepe', 'Parada: Casa Pepe')).toBe('Parada: Casa Pepe');
  });
});
