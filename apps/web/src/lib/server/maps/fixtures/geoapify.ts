/**
 * Geoapify answers in their documented shapes, for the tests (no key yet,
 * 29-11-2026). Places API: a GeoJSON FeatureCollection, each feature with
 * `properties` (name, formatted, address_line1/2, lat, lon, distance,
 * place_id, opening_hours, datasource.raw with OpenStreetMap's tags) and a
 * Point `geometry` ([lon, lat]). Shape from the Places API OpenAPI
 * (apidocs.geoapify.com/assets/openapi/specs/places/places-api-openapi-specs.json);
 * restaurants of Zaragoza and the N-II made up on it. Geocoding API with
 * `format=json`: `{ results: [{ lat, lon, formatted, … }] }`.
 */

const feature = (o: {
  name: string;
  street: string;
  lat: number;
  lon: number;
  osm?: [string, number];
  hours?: string;
  raw?: Record<string, unknown>;
  distance?: number;
}) => ({
  type: 'Feature',
  properties: {
    name: o.name,
    country: 'Spain',
    country_code: 'es',
    city: 'Zaragoza',
    lon: o.lon,
    lat: o.lat,
    formatted: `${o.name}, ${o.street}, Zaragoza, España`,
    address_line1: o.name,
    address_line2: `${o.street}, Zaragoza, España`,
    categories: ['catering', 'catering.restaurant'],
    details: ['details'],
    datasource: {
      sourcename: 'openstreetmap',
      attribution: '© OpenStreetMap contributors',
      license: 'Open Database License',
      url: 'https://www.openstreetmap.org/copyright',
      raw: { name: o.name, amenity: 'restaurant', ...(o.osm ? { osm_type: o.osm[0], osm_id: o.osm[1] } : {}), ...(o.hours ? { opening_hours: o.hours } : {}), ...(o.raw ?? {}) },
    },
    ...(o.hours ? { opening_hours: o.hours } : {}),
    ...(o.distance !== undefined ? { distance: o.distance } : {}),
    place_id: `51${o.name.length}d229d9fb1e7b56c059b938881b01934140f00103f9014cb1b826`,
  },
  geometry: { type: 'Point', coordinates: [o.lon, o.lat] },
});

/** Around Calle Espoz y Mina 33 (41.6519, -0.8773), nearest first. */
export const geoNearAnswer = {
  type: 'FeatureCollection',
  features: [
    feature({ name: 'La Bodeguilla', street: 'Calle Espoz y Mina 20', lat: 41.6522, lon: -0.8769, osm: ['n', 4944605516], hours: 'Mo-Su 12:30-16:00,20:00-23:59', raw: { 'diet:vegetarian': 'yes' }, distance: 45 }),
    feature({ name: 'Asador cerrado', street: 'Calle Mayor 2', lat: 41.6530, lon: -0.8760, osm: ['w', 123456], hours: 'Mo-Su 20:00-23:30', distance: 160 }),
    feature({ name: 'Tasca sin horario', street: 'Plaza del Pilar 5', lat: 41.6560, lon: -0.8790, osm: ['n', 77], raw: { 'diet:vegetarian': 'no' }, distance: 480 }),
    feature({ name: 'Casa sin OSM id', street: 'Calle Alfonso 9', lat: 41.6540, lon: -0.8800, hours: 'Sa 13:00-16:00', distance: 300 }),
  ],
};

/** Along the N-II at Fraga (the corridor POST). */
export const geoAlongAnswer = {
  type: 'FeatureCollection',
  features: [
    feature({ name: 'Venta del Puente', street: 'N-II km 440', lat: 41.5205, lon: 0.3497, osm: ['n', 900], hours: 'Mo-Su 07:00-23:00' }),
    feature({ name: 'Verde Fraga', street: 'Av. de Aragón 3', lat: 41.5230, lon: 0.3500, osm: ['n', 901], raw: { 'diet:vegan': 'only' } }),
  ],
};

export const geoGeocodeAnswer = {
  results: [{ lat: 41.6519, lon: -0.8773, formatted: 'Calle de Espoz y Mina, 33, 50003 Zaragoza, España', result_type: 'building' }],
  query: { text: 'Calle Espoz y Mina 33, Zaragoza' },
};
