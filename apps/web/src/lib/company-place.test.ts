import { describe, expect, it } from 'vitest';
import * as v from 'valibot';
import { askLiked, CompanyPlaceCreateSchema, contextFrom, contextParams, fromOsm, keptKeys, placeMatches, placeName, placesFor, placesToSend, type CompanyPlace } from './company-place';

const WS = '00000000-0000-4000-8000-000000000001';
const VENUE = '00000000-0000-4000-8000-0000000000aa';

function place(over: Partial<CompanyPlace>): CompanyPlace {
  return {
    id: over.id ?? 'p',
    workspace_id: WS,
    kind: 'favorite',
    google_place_id: null,
    place_provider: null,
    place_ref: null,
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

  it('kept places by kind, for «Comer», whoever the provider (ADR-294)', () => {
    const all = [
      place({ kind: 'avoid', google_place_id: 'g1' }),
      place({ kind: 'favorite', google_place_id: 'g2', place_provider: 'google', place_ref: 'g2' }),
      place({ kind: 'favorite', place_provider: 'geoapify', place_ref: '51abc' }),
      place({ kind: 'favorite' }),
    ];
    expect([...keptKeys(all, ['avoid'])]).toEqual(['google:g1']);
    expect([...keptKeys(all, ['favorite', 'recommended'])]).toEqual(['google:g2', 'geoapify:51abc']);
  });

  it("OpenStreetMap's data asks for its credit, through any of its providers", () => {
    expect(fromOsm({ place_provider: 'osm' })).toBe(true);
    expect(fromOsm({ place_provider: 'geoapify' })).toBe(true);
    expect(fromOsm({ place_provider: 'google' })).toBe(false);
    expect(fromOsm({ place_provider: null })).toBe(false);
  });

  it('a place from a provider needs its id, and an id its provider', () => {
    const base = { workspace_id: '01a2227d-ee64-7d2c-b3b4-720222709430', kind: 'favorite' };
    expect(v.safeParse(CompanyPlaceCreateSchema, { ...base, place_provider: 'Geoapify', place_ref: '51abc', name: 'Bar' }).success).toBe(true);
    expect(v.safeParse(CompanyPlaceCreateSchema, { ...base, place_ref: '51abc' }).success).toBe(false);
    expect(v.safeParse(CompanyPlaceCreateSchema, { ...base, place_provider: 'osm', place_ref: '../x' }).success).toBe(false);
  });

  it('a Google place without a fresh name takes the one seen this session', () => {
    expect(placeName({ name: null, display: null, google_place_id: 'g' }, new Map([['g', 'Casa Pepe']]))).toBe('Casa Pepe');
    expect(placeName({ name: null, display: null, google_place_id: 'g' })).toBeNull();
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

  it('a Google id is letters, digits, _ and -: never a path', () => {
    expect(v.is(CompanyPlaceCreateSchema, { workspace_id: WS, kind: 'favorite', google_place_id: 'ChIJN1t_tDeuEmsRUsoyG83frY4' })).toBe(true);
    expect(v.is(CompanyPlaceCreateSchema, { workspace_id: WS, kind: 'favorite', google_place_id: '..' })).toBe(false);
    expect(v.is(CompanyPlaceCreateSchema, { workspace_id: WS, kind: 'favorite', google_place_id: 'a/b' })).toBe(false);
  });

  it('where you are goes in the URL and comes back the same', () => {
    const ctx = { venueIds: [VENUE, null], cities: ['Zaragoza', 'Zaragoza', ' Fraga '], routes: [{ from: 'Barcelona', to: 'Fraga' }, { from: 'A', to: null }] };
    const p = contextParams(ctx);
    expect(p).toEqual({ venues: VENUE, cities: 'Fraga|Zaragoza', routes: 'Barcelona>Fraga' });
    const back = contextFrom((k) => p[k] ?? null);
    expect(back).toEqual({ venueIds: [VENUE], cities: ['Fraga', 'Zaragoza'], routes: [{ from: 'Barcelona', to: 'Fraga' }] });
  });

  it('a read sends the places of here and my recent visits only', () => {
    const now = Date.parse('2026-11-28T14:00:00Z');
    const all = [
      place({ id: 'z', city: 'Zaragoza' }),
      place({ id: 'g', city: 'Girona' }),
      place({ id: 'v', kind: 'visited', visit_at: '2026-11-28T13:00:00Z' }),
      place({ id: 'o', kind: 'visited', visit_at: '2026-11-28T13:00:00Z', created_by: 'other' }),
      place({ id: 'old', kind: 'visited', visit_at: '2026-11-01T13:00:00Z' }),
    ];
    expect(placesToSend(all, { cities: ['Zaragoza'] }, 'me', now).map((p) => p.id)).toEqual(['z', 'v']);
  });

});
