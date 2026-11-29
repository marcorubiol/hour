import { describe, expect, it } from 'vitest';
import { decodePolyline, detourMinutes, encodePolyline, stretch, metres, offLine, pointAlong, shareNearest, walkMinutes } from './geo';

describe('geo', () => {
  it('measures a known distance (Barcelona to Zaragoza, about 256 km in a line)', () => {
    const d = metres({ lat: 41.3874, lng: 2.1686 }, { lat: 41.6488, lng: -0.8891 });
    expect(Math.round(d / 1000)).toBe(256);
  });

  it('turns metres into minutes on foot and of detour', () => {
    expect(walkMinutes(0)).toBe(1);
    expect(walkMinutes(400)).toBe(7); // 520 m of street at 80 m a minute
    expect(detourMinutes(0)).toBe(0);
    expect(detourMinutes(2000)).toBe(8);
  });

  it("decodes Google's documented example polyline", () => {
    // developers.google.com/maps/documentation/utilities/polylinealgorithm
    const pts = decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@');
    expect(pts).toEqual([
      { lat: 38.5, lng: -120.2 },
      { lat: 40.7, lng: -120.95 },
      { lat: 43.252, lng: -126.453 },
    ]);
  });

  it('finds the point along a line and the share nearest a place', () => {
    const line = [
      { lat: 0, lng: 0 },
      { lat: 0, lng: 1 },
      { lat: 0, lng: 2 },
    ];
    const mid = pointAlong(line, 0.5)!;
    expect(mid.lat).toBeCloseTo(0, 6);
    expect(mid.lng).toBeCloseTo(1, 6);
    expect(pointAlong(line, 0.25)!.lng).toBeCloseTo(0.5, 6);
    expect(pointAlong([], 0.5)).toBeNull();
    expect(shareNearest(line, { lat: 0.01, lng: 2 })).toBeCloseTo(1, 6);
    expect(Math.round(offLine(line, { lat: 0.01, lng: 1 }))).toBe(1112);
  });
});

describe('encodePolyline and stretch', () => {
  it("encodes Google's documented example back", () => {
    expect(encodePolyline([
      { lat: 38.5, lng: -120.2 },
      { lat: 40.7, lng: -120.95 },
      { lat: 43.252, lng: -126.453 },
    ])).toBe('_p~iF~ps|U_ulLnnqC_mqNvxq`@');
  });

  it('keeps the stretch around the meal, thinned', () => {
    const line = Array.from({ length: 1001 }, (_, i) => ({ lat: 0, lng: i / 1000 }));
    const s = stretch(line, 0.5, 0.1);
    expect(s[0].lng).toBeCloseTo(0.4, 6);
    expect(s[s.length - 1].lng).toBeCloseTo(0.6, 6);
    expect(stretch(line, 0.5, 0.5, 50)).toHaveLength(50);
  });
});
