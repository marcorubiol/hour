/**
 * The little geometry «Comer» needs without Google (ADR-294): how far two
 * points are, the minutes on foot that makes, and where on a road you are
 * after a share of the trip. Pure.
 */

export interface Point {
  lat: number;
  lng: number;
}

const R = 6_371_000;
const rad = (d: number) => (d * Math.PI) / 180;

/** Metres between two points, as the crow flies. */
export function metres(a: Point, b: Point): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Streets are not straight: a walk is about 1.3 times the line, at 4.8 km/h (80 m a minute). */
export function walkMinutes(m: number): number {
  return Math.max(1, Math.round((m * 1.3) / 80));
}

/** A detour off the road and back, at about 40 km/h on the way to a place. */
export function detourMinutes(offRoadMetres: number): number {
  return Math.max(0, Math.round((2 * offRoadMetres * 1.3) / (40_000 / 60)));
}

/** Google's encoded polyline (also TomTom's and Valhalla's at precision 5/6). */
export function decodePolyline(s: string, precision = 5): Point[] {
  const f = 10 ** precision;
  const out: Point[] = [];
  let i = 0;
  let lat = 0;
  let lng = 0;
  while (i < s.length) {
    for (const which of [0, 1]) {
      let shift = 0;
      let result = 0;
      let b: number;
      do {
        b = s.charCodeAt(i++) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20);
      const d = result & 1 ? ~(result >> 1) : result >> 1;
      if (which === 0) lat += d;
      else lng += d;
    }
    out.push({ lat: lat / f, lng: lng / f });
  }
  return out;
}

/** The point a share (0..1) of the way along a line of points. */
export function pointAlong(line: readonly Point[], share: number): Point | null {
  if (line.length === 0) return null;
  if (line.length === 1) return line[0];
  const legs: number[] = [];
  let total = 0;
  for (let k = 1; k < line.length; k++) {
    const d = metres(line[k - 1], line[k]);
    legs.push(d);
    total += d;
  }
  let want = Math.min(1, Math.max(0, share)) * total;
  for (let k = 0; k < legs.length; k++) {
    if (want <= legs[k] || k === legs.length - 1) {
      const t = legs[k] > 0 ? Math.min(1, want / legs[k]) : 0;
      const a = line[k];
      const b = line[k + 1];
      return { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t };
    }
    want -= legs[k];
  }
  return line[line.length - 1];
}

/** How far a point is from a line (metres, to its nearest vertex: enough for a road sampled every few hundred metres). */
export function offLine(line: readonly Point[], p: Point): number {
  let best = Infinity;
  for (const q of line) best = Math.min(best, metres(q, p));
  return best;
}

/** The share (0..1) of the way at which the line passes nearest a point. */
export function shareNearest(line: readonly Point[], p: Point): number {
  if (line.length < 2) return 0;
  let total = 0;
  let at = 0;
  let best = Infinity;
  for (let k = 0; k < line.length; k++) {
    if (k > 0) total += metres(line[k - 1], line[k]);
    const d = metres(line[k], p);
    if (d < best) {
      best = d;
      at = total;
    }
  }
  return total > 0 ? at / total : 0;
}

/** The inverse of `decodePolyline` (Geoapify's corridor filter takes `polyline5`). */
export function encodePolyline(line: readonly Point[], precision = 5): string {
  const f = 10 ** precision;
  let out = '';
  let pLat = 0;
  let pLng = 0;
  const put = (v: number) => {
    let n = v < 0 ? ~(v << 1) : v << 1;
    while (n >= 0x20) {
      out += String.fromCharCode((0x20 | (n & 0x1f)) + 63);
      n >>= 5;
    }
    out += String.fromCharCode(n + 63);
  };
  for (const p of line) {
    const lat = Math.round(p.lat * f);
    const lng = Math.round(p.lng * f);
    put(lat - pLat);
    put(lng - pLng);
    pLat = lat;
    pLng = lng;
  }
  return out;
}

/**
 * The stretch of a road around a share of the way (±`half` of it), thinned
 * to at most `max` points: what a corridor search needs, light enough for a
 * request (Geoapify takes up to 10,000 positions and 100 KB).
 */
export function stretch(line: readonly Point[], share: number, half: number, max = 400): Point[] {
  if (line.length <= 2) return [...line];
  const a = Math.max(0, Math.floor((share - half) * (line.length - 1)));
  const b = Math.min(line.length - 1, Math.ceil((share + half) * (line.length - 1)));
  const part = line.slice(a, b + 1);
  if (part.length <= max) return part;
  const step = (part.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, i) => part[Math.round(i * step)]);
}
