/**
 * TomTom answers in their documented shapes, for the tests (no key yet,
 * 29-11-2026). Routing API, Calculate Route: `routes[0].summary` with
 * `lengthInMeters`, `travelTimeInSeconds` (with traffic for `departAt`),
 * `trafficDelayInSeconds`, `departureTime`, `arrivalTime`, and with
 * `computeTravelTimeFor=all` also `noTrafficTravelTimeInSeconds`;
 * `legs[i].points` the road when `routeRepresentation=polyline`, or
 * `legs[i].encodedPolyline` (+ `encodedPolylinePrecision`) with
 * `encodedPolyline`. With `arriveAt`, `departureTime` is the hour to leave.
 * Search API, Geocode: `results[i].position` `{ lat, lon }`.
 * developer.tomtom.com/routing-api/documentation/routing/calculate-route,
 * developer.tomtom.com/search-api/documentation/geocoding-service/geocode.
 */

/** Barcelona → Fraga, sampled. */
export const roadPoints = [
  { latitude: 41.4036, longitude: 2.1744 },
  { latitude: 41.48, longitude: 1.7 },
  { latitude: 41.55, longitude: 1.2 },
  { latitude: 41.53, longitude: 0.6 },
  { latitude: 41.5205, longitude: 0.3497 },
];

/** The same road as TomTom's encoded polyline (precision 5). */
export const roadEncoded = 'osu{F_ugLo|M~s{AotL~s`B~{B~dtBjz@j{o@';

export function ttRouteAnswer(seconds: number, noTraffic = seconds - 600, rep: 'points' | 'encoded' | 'none' = 'points', arriveIso = '2026-11-28T09:45:00+01:00') {
  const arrive = Date.parse(arriveIso);
  const depart = new Date(arrive - seconds * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z');
  return {
    formatVersion: '0.0.12',
    routes: [
      {
        summary: {
          lengthInMeters: 152340,
          travelTimeInSeconds: seconds,
          trafficLengthInMeters: 1200,
          trafficDelayInSeconds: seconds - noTraffic,
          departureTime: depart,
          arrivalTime: arriveIso,
          noTrafficTravelTimeInSeconds: noTraffic,
          historicTrafficTravelTimeInSeconds: seconds,
          liveTrafficIncidentsTravelTimeInSeconds: seconds,
        },
        legs: [
          {
            summary: { lengthInMeters: 152340, travelTimeInSeconds: seconds },
            ...(rep === 'points' ? { points: roadPoints } : rep === 'encoded' ? { encodedPolyline: roadEncoded, encodedPolylinePrecision: 5 } : {}),
          },
        ],
        sections: [{ startPointIndex: 0, endPointIndex: 4, sectionType: 'TRAVEL_MODE', travelMode: 'car' }],
      },
    ],
  };
}

export const ttGeocodeAnswer = (lat: number, lon: number) => ({
  summary: { query: 'x', queryType: 'NON_NEAR', numResults: 1 },
  results: [{ type: 'Point Address', id: 'ES/PAD/p0/1', score: 9.8, address: { freeformAddress: 'x' }, position: { lat, lon } }],
});
