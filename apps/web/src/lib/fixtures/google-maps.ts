/**
 * Google answers in their documented shapes (Routes API computeRoutes,
 * Places API (New) Text Search with routing summaries, Place Details), for
 * the tests of the path with a key. The key does not exist yet (28-11):
 * these stand in for the network. Shapes from
 * developers.google.com/maps/documentation/routes/reference/rest/v2/TopLevel/computeRoutes
 * and .../places/web-service/text-search, .../routing-summary-sar.
 */

/** computeRoutes, FieldMask routes.duration,routes.staticDuration,routes.distanceMeters[,routes.polyline.encodedPolyline]. */
export function routeAnswer(seconds: number, staticSeconds = seconds - 300, polyline = true) {
  return {
    routes: [
      {
        distanceMeters: 152_340,
        duration: `${seconds}s`,
        staticDuration: `${staticSeconds}s`,
        ...(polyline ? { polyline: { encodedPolyline: 'ipkcFfichVnP@j@BLoFVwM{E?' } } : {}),
      },
    ],
  };
}

const week = (open: [number, number], close: [number, number]) =>
  [0, 1, 2, 3, 4, 5, 6].map((day) => ({ open: { day, hour: open[0], minute: open[1] }, close: { day, hour: close[0], minute: close[1] } }));

/** Text Search along a route: `places[i]` pairs with `routingSummaries[i]` (two legs: to it, and from it on). */
export const alongRouteAnswer = {
  places: [
    {
      id: 'ChIJ-casa-pepe',
      displayName: { text: 'Casa Pepe', languageCode: 'es' },
      formattedAddress: 'Av. de Aragón 3, 22520 Fraga, Huesca',
      rating: 4.5,
      userRatingCount: 1203,
      googleMapsUri: 'https://maps.google.com/?cid=111',
      servesVegetarianFood: true,
      utcOffsetMinutes: 60,
      regularOpeningHours: { openNow: false, periods: week([8, 0], [16, 0]) },
    },
    {
      id: 'ChIJ-el-asador',
      displayName: { text: 'El Asador', languageCode: 'es' },
      formattedAddress: 'N-II km 440, Candasnos',
      rating: 4.2,
      userRatingCount: 410,
      googleMapsUri: 'https://maps.google.com/?cid=222',
      servesVegetarianFood: false,
      utcOffsetMinutes: 60,
      regularOpeningHours: { periods: week([13, 0], [16, 30]) },
    },
    {
      id: 'ChIJ-cerrado',
      displayName: { text: 'Cerrado por la mañana', languageCode: 'es' },
      rating: 4.8,
      userRatingCount: 90,
      servesVegetarianFood: true,
      utcOffsetMinutes: 60,
      regularOpeningHours: { periods: week([20, 0], [23, 30]) },
    },
    {
      id: 'ChIJ-veg-sin-horario',
      displayName: { text: 'Verde', languageCode: 'es' },
      rating: 4.6,
      userRatingCount: 75,
      servesVegetarianFood: true,
      utcOffsetMinutes: 60,
    },
  ],
  routingSummaries: [
    { legs: [{ duration: '5400s', distanceMeters: 110_000 }, { duration: '4200s', distanceMeters: 95_000 }], directionsUri: 'https://www.google.com/maps/dir/a' },
    { legs: [{ duration: '6000s', distanceMeters: 120_000 }, { duration: '3700s', distanceMeters: 85_000 }] },
    { legs: [{ duration: '5000s', distanceMeters: 100_000 }, { duration: '4400s', distanceMeters: 105_000 }] },
    { legs: [{ duration: '5300s', distanceMeters: 108_000 }, { duration: '4500s', distanceMeters: 99_000 }] },
  ],
};

/** Text Search near a point with routingParameters.origin + WALK: one leg each. */
export const nearAnswer = {
  places: [
    {
      id: 'ChIJ-la-bodeguilla',
      displayName: { text: 'La Bodeguilla', languageCode: 'es' },
      formattedAddress: 'Calle Espoz y Mina 20, Zaragoza',
      rating: 4.4,
      userRatingCount: 800,
      googleMapsUri: 'https://maps.google.com/?cid=333',
      servesVegetarianFood: true,
      utcOffsetMinutes: 60,
      regularOpeningHours: { periods: week([12, 30], [16, 0]).concat(week([20, 0], [23, 59])) },
    },
    {
      id: 'ChIJ-tasca-lejos',
      displayName: { text: 'Tasca lejos', languageCode: 'es' },
      rating: 4.9,
      userRatingCount: 50,
      utcOffsetMinutes: 60,
      regularOpeningHours: { periods: week([12, 0], [23, 0]) },
    },
  ],
  routingSummaries: [{ legs: [{ duration: '240s', distanceMeters: 300 }] }, { legs: [{ duration: '900s', distanceMeters: 1100 }] }],
};

/** Text Search Pro used as geocoding (FieldMask places.location). */
export const geocodeAnswer = { places: [{ location: { latitude: 41.6519, longitude: -0.8773 } }] };

/** Place Details, FieldMask displayName,formattedAddress,googleMapsUri. */
export const detailsAnswer = {
  displayName: { text: 'Casa Pepe', languageCode: 'es' },
  formattedAddress: 'Av. de Aragón 3, 22520 Fraga, Huesca',
  googleMapsUri: 'https://maps.google.com/?cid=111',
};
