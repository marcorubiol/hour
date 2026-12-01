import { describe, expect, test } from 'vitest';
import { cleanPhone, dedupeHotels, parseGeoapifyHotelResults, parseGoogleHotelResults, parseNominatimHotelResults, type HotelCandidate } from './hotel-lookup';

describe('parseGoogleHotelResults', () => {
  const answer = {
    places: [
      {
        displayName: { text: 'Hotel Margarit', languageCode: 'es' },
        formattedAddress: 'C. Margarit, 1, 41001 Sevilla, España',
        internationalPhoneNumber: '+34 954 21 82 00',
        addressComponents: [
          { longText: '1', shortText: '1', types: ['street_number'] },
          { longText: 'Calle Margarit', shortText: 'C. Margarit', types: ['route'] },
          { longText: 'Sevilla', shortText: 'Sevilla', types: ['locality', 'political'] },
          { longText: 'España', shortText: 'ES', types: ['country', 'political'] },
        ],
      },
      { displayName: { text: '  Hostal  Sin Calle ' }, formattedAddress: 'Plaza Mayor, Salamanca, Spain' },
      { displayName: { text: '' }, formattedAddress: 'no name' },
      { formattedAddress: 'no displayName' },
      'junk',
    ],
  };

  test('name, street line, city, ISO country and the international phone', () => {
    expect(parseGoogleHotelResults(answer)[0]).toEqual({
      name: 'Hotel Margarit',
      address: 'Calle Margarit 1',
      city: 'Sevilla',
      country: 'ES',
      phone: '+34 954 21 82 00',
      source: 'google',
    });
  });

  test('without components the formatted address stands in; nothing else invented', () => {
    expect(parseGoogleHotelResults(answer)[1]).toEqual({ name: 'Hostal Sin Calle', address: 'Plaza Mayor, Salamanca, Spain', city: null, country: null, phone: null, source: 'google' });
  });

  test('places without a name are dropped', () => {
    expect(parseGoogleHotelResults(answer)).toHaveLength(2);
  });

  test('postal_town is a city (UK)', () => {
    const r = parseGoogleHotelResults({ places: [{ displayName: { text: 'The Grand' }, addressComponents: [{ longText: 'Brighton', shortText: 'Brighton', types: ['postal_town'] }, { longText: 'United Kingdom', shortText: 'GB', types: ['country'] }] }] });
    expect(r[0]).toMatchObject({ city: 'Brighton', country: 'GB' });
  });

  test('empty and malformed answers give no candidates', () => {
    for (const bad of [null, undefined, {}, { places: null }, { places: 'x' }, [], 'x', 3]) expect(parseGoogleHotelResults(bad)).toEqual([]);
  });
});

describe('parseGeoapifyHotelResults', () => {
  const answer = {
    results: [
      {
        name: 'Bar Margarit',
        address_line1: 'Bar Margarit',
        address_line2: 'Calle Feria 4, 41003 Sevilla, Spain',
        city: 'Sevilla',
        country_code: 'es',
        result_type: 'amenity',
        category: 'catering.bar',
      },
      {
        name: 'Hotel Margarit',
        street: 'Calle Margarit',
        housenumber: '1',
        address_line1: 'Hotel Margarit',
        address_line2: 'Calle Margarit 1, 41001 Sevilla, Spain',
        formatted: 'Hotel Margarit, Calle Margarit 1, 41001 Sevilla, Spain',
        city: 'Sevilla',
        country_code: 'es',
        category: 'accommodation.hotel',
        datasource: { sourcename: 'openstreetmap', raw: { phone: '+34 954 21 82 00;+34 600 000 000', tourism: 'hotel' } },
      },
      {
        name: 'Hostal del Pueblo',
        address_line1: 'Hostal del Pueblo',
        address_line2: 'Plaça Major, Calaf, Spain',
        village: 'Calaf',
        country_code: 'ES',
        datasource: { raw: { 'contact:phone': '+34 938 00 00 00', tourism: 'guest_house' } },
      },
      { address_line1: 'Carrer Gran 2', formatted: 'Carrer Gran 2, Manresa, Spain', town: 'Manresa', country_code: 'spain' },
      { formatted: 'nameless' },
      null,
    ],
  };

  test('lodging first, then the rest in their order', () => {
    expect(parseGeoapifyHotelResults(answer).map((c) => c.name)).toEqual(['Hotel Margarit', 'Hostal del Pueblo', 'Bar Margarit', 'Carrer Gran 2']);
    expect(parseGeoapifyHotelResults(answer, { lodgingOnly: true }).map((c) => c.name)).toEqual(['Hotel Margarit', 'Hostal del Pueblo']);
    expect(parseGeoapifyHotelResults(answer, { excludeFood: true }).map((c) => c.name)).toEqual(['Hotel Margarit', 'Hostal del Pueblo', 'Carrer Gran 2']);
  });

  test('street and number make the address; the first phone of several, «+» kept', () => {
    expect(parseGeoapifyHotelResults(answer)[0]).toEqual({ name: 'Hotel Margarit', address: 'Calle Margarit 1', city: 'Sevilla', country: 'ES', phone: '+34 954 21 82 00', source: 'geoapify' });
  });

  test('contact:phone, a village as city, address_line2 without a street', () => {
    expect(parseGeoapifyHotelResults(answer)[1]).toEqual({ name: 'Hostal del Pueblo', address: 'Plaça Major, Calaf, Spain', city: 'Calaf', country: 'ES', phone: '+34 938 00 00 00', source: 'geoapify' });
  });

  test('a result without a name takes its first line; a bad country code is null', () => {
    expect(parseGeoapifyHotelResults(answer)[3]).toMatchObject({ name: 'Carrer Gran 2', address: 'Carrer Gran 2, Manresa, Spain', city: 'Manresa', country: null });
  });

  test('empty and malformed answers give no candidates', () => {
    for (const bad of [null, {}, { results: {} }, { features: [] }, [], 'x']) expect(parseGeoapifyHotelResults(bad)).toEqual([]);
  });
});

describe('parseNominatimHotelResults', () => {
  const answer = [
    {
      category: 'amenity',
      type: 'restaurant',
      name: 'Restaurante Margarit',
      display_name: 'Restaurante Margarit, Calle Feria, Sevilla, España',
      address: { road: 'Calle Feria', city: 'Sevilla', country_code: 'es' },
    },
    {
      category: 'tourism',
      type: 'hotel',
      name: 'Hotel Margarit',
      display_name: 'Hotel Margarit, 1, Calle Margarit, Sevilla, Andalucía, 41001, España',
      address: { house_number: '1', road: 'Calle Margarit', city: 'Sevilla', country: 'España', country_code: 'es' },
      extratags: { phone: '+34 954 21 82 00', stars: '3' },
    },
    {
      category: 'tourism',
      type: 'guest_house',
      name: '',
      display_name: 'Cal Ton, Plaça Major, Calaf, Catalunya, España',
      address: { pedestrian: 'Plaça Major', town: 'Calaf', country_code: 'es' },
      extratags: { 'contact:phone': '938 00 00 00' },
    },
    { category: 'tourism', type: 'hotel', display_name: '' },
    42,
  ];

  test('lodging first, then the rest', () => {
    expect(parseNominatimHotelResults(answer).map((c) => c.name)).toEqual(['Hotel Margarit', 'Cal Ton', 'Restaurante Margarit']);
  });

  test('road and number, city, ISO country, phone from extratags', () => {
    expect(parseNominatimHotelResults(answer)[0]).toEqual({ name: 'Hotel Margarit', address: 'Calle Margarit 1', city: 'Sevilla', country: 'ES', phone: '+34 954 21 82 00', source: 'osm' });
  });

  test('no name: the first part of display_name; contact:phone; a town as city', () => {
    expect(parseNominatimHotelResults(answer)[1]).toEqual({ name: 'Cal Ton', address: 'Plaça Major', city: 'Calaf', country: 'ES', phone: '938 00 00 00', source: 'osm' });
  });

  test('empty and malformed answers give no candidates', () => {
    for (const bad of [null, {}, { results: [] }, [], 'x', [null, 'x', 1]]) expect(parseNominatimHotelResults(bad)).toEqual([]);
  });
});

describe('cleanPhone', () => {
  test('keeps the international «+» and the spacing as written', () => {
    expect(cleanPhone('  +34  954 21 82 00 ')).toBe('+34 954 21 82 00');
    expect(cleanPhone('+44 (0)20 7946 0000')).toBe('+44 (0)20 7946 0000');
  });
  test('the first of several numbers', () => {
    expect(cleanPhone('+33 1 23 45 67 89; +33 6 00 00 00 00')).toBe('+33 1 23 45 67 89');
    expect(cleanPhone('+33 1 23 45 67 89, +33 6 00 00 00 00')).toBe('+33 1 23 45 67 89');
  });
  test('no digits, not a string, or empty: null', () => {
    for (const bad of ['', '   ', 'none', null, undefined, 34, {}]) expect(cleanPhone(bad)).toBeNull();
  });
});

describe('dedupeHotels', () => {
  const c = (over: Partial<HotelCandidate>): HotelCandidate => ({ name: 'Hotel', address: null, city: null, country: null, phone: null, source: 'google', ...over });

  test('the same hotel spelled differently once, the first kept', () => {
    const r = dedupeHotels([
      c({ name: 'Hotel Margarit', city: 'Sevilla', phone: '+34 954 21 82 00' }),
      c({ name: 'HOTEL  MARGARIT', city: 'sevilla', source: 'osm' }),
      c({ name: 'Hotel Margarit.', city: 'Sevilla ' }),
    ]);
    expect(r).toEqual([c({ name: 'Hotel Margarit', city: 'Sevilla', phone: '+34 954 21 82 00' })]);
  });

  test('accents do not make another hotel; another city does', () => {
    const r = dedupeHotels([c({ name: 'Hôtel de la Gare', city: 'Montréal' }), c({ name: 'Hotel de la Gare', city: 'Montreal' }), c({ name: 'Hotel de la Gare', city: 'Toulouse' })]);
    expect(r.map((x) => x.city)).toEqual(['Montréal', 'Toulouse']);
  });

  test('trims every field, empty ones null, country in capitals, phone «+» kept', () => {
    const r = dedupeHotels([c({ name: '  Hotel  Sauce ', address: '  Calle Espoz y Mina 33 ', city: '  ', country: 'es', phone: ' +34 976 20 50 50 ' })]);
    expect(r).toEqual([{ name: 'Hotel Sauce', address: 'Calle Espoz y Mina 33', city: null, country: 'ES', phone: '+34 976 20 50 50', source: 'google' }]);
  });

  test('at most five by default, or the limit given; nameless ones skipped', () => {
    const many = Array.from({ length: 9 }, (_, i) => c({ name: `Hotel ${i}` }));
    expect(dedupeHotels(many)).toHaveLength(5);
    expect(dedupeHotels(many, 2).map((x) => x.name)).toEqual(['Hotel 0', 'Hotel 1']);
    expect(dedupeHotels([c({ name: '  ' }), c({ name: 'Real' })])).toHaveLength(1);
  });

  test('empty input, empty output', () => {
    expect(dedupeHotels([])).toEqual([]);
  });
});
