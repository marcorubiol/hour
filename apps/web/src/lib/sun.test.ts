import { describe, expect, it } from 'vitest';
import { bearingFrom, bearingGap, polar, readSun, sunArc, sunAt, sunDay, sunSide, sunWindow, windOf } from './sun';
import { isOutdoor, outdoorPatch } from './outdoor';

const min = (ms: number) => ms / 60_000;
const near = (a: number, b: number, tolMin: number) => expect(Math.abs(min(a) - min(b))).toBeLessThanOrEqual(tolMin);

describe('sunAt / sunDay against published values', () => {
  // SunCalc's own reference (its test suite): 2013-03-05, 50.5 N 30.5 E (Kyiv).
  it('matches SunCalc at Kyiv, 2013-03-05 00:00 UTC', () => {
    const p = sunAt(Date.UTC(2013, 2, 5), 50.5, 30.5);
    // SunCalc: azimuth -2.5003175907168385 rad from the south, altitude -0.7000406838781611 rad.
    expect(p.azimuth).toBeCloseTo(((-2.5003175907168385 * 180) / Math.PI + 180 + 360) % 360, 6);
    expect(p.altitude).toBeCloseTo((-0.7000406838781611 * 180) / Math.PI, 6);
  });

  it('matches SunCalc rise, noon and set at Kyiv, 2013-03-05', () => {
    const d = sunDay('2013-03-05', 50.5, 30.5);
    near(d.rise!, Date.parse('2013-03-05T04:34:56Z'), 1);
    near(d.noon, Date.parse('2013-03-05T10:10:57Z'), 1);
    near(d.set!, Date.parse('2013-03-05T15:46:57Z'), 1);
  });

  // NOAA solar calculator (gml.noaa.gov/grad/solcalc), Madrid 40.4168 N 3.7038 W,
  // 2026-06-21: sunrise 06:44, sunset 21:48 CEST.
  it('matches NOAA at Madrid on the summer solstice', () => {
    const d = sunDay('2026-06-21', 40.4168, -3.7038);
    near(d.rise!, Date.parse('2026-06-21T04:44:00Z'), 2);
    near(d.set!, Date.parse('2026-06-21T19:48:00Z'), 2);
  });

  it('puts the equinox sun almost overhead at noon on the equator, and setting due west', () => {
    const d = sunDay('2026-03-20', 0, 0);
    expect(sunAt(d.noon, 0, 0).altitude).toBeGreaterThan(89);
    expect(sunAt(d.set! - 60_000, 0, 0).azimuth).toBeCloseTo(270, 0);
  });

  it('says there is no sunset in the polar summer', () => {
    const d = sunDay('2026-06-21', 78.2, 15.6); // Longyearbyen
    expect(d.set).toBeNull();
    expect(d.rise).toBeNull();
  });

  it('reads the evening of a show late at night as its own day', () => {
    const d = sunDay('2026-07-10', 41.39, 2.17); // Barcelona
    expect(new Date(d.set!).toISOString().slice(0, 10)).toBe('2026-07-10');
  });
});

describe('sunSide and the decisive sentence', () => {
  it('sorts the sun by where the audience looks', () => {
    expect(sunSide({ azimuth: 280, altitude: 10 }, 270)).toBe('audience');
    expect(sunSide({ azimuth: 280, altitude: 10 }, 90)).toBe('stage');
    expect(sunSide({ azimuth: 280, altitude: 10 }, 0)).toBe('side');
    expect(sunSide({ azimuth: 280, altitude: 40 }, 270)).toBe('high');
    expect(sunSide({ azimuth: 280, altitude: -2 }, 270)).toBe('down');
    expect(sunSide({ azimuth: 280, altitude: 10 }, null)).toBeNull();
  });

  it('says until when the sun is in the audience’s face, ending at the sunset', () => {
    const lat = 41.39;
    const lng = 2.17;
    const day = sunDay('2026-07-10', lat, lng);
    const at = day.set! - 40 * 60_000;
    const r = readSun({ atMs: at, lat, lng, facing: 300, untilMs: day.set! + 3_600_000, setMs: day.set });
    expect(r.side).toBe('audience');
    expect(r.wind).toBe('nw'); // in July it sets well north of west (~302°)
    expect(r.low).toBe(true);
    expect(r.untilSet).toBe(true);
    near(r.until!, day.set!, 2);
  });

  it('leaves `until` empty when the side lasts past the window', () => {
    const lat = 41.39;
    const lng = 2.17;
    const day = sunDay('2026-07-10', lat, lng);
    const r = readSun({ atMs: day.set! - 40 * 60_000, lat, lng, facing: 120, untilMs: day.set! - 30 * 60_000 });
    expect(r.side).toBe('stage');
    expect(r.until).toBeNull();
  });
});

describe('the plan', () => {
  it('names the eight winds', () => {
    expect(windOf(0)).toBe('n');
    expect(windOf(359)).toBe('n');
    expect(windOf(100)).toBe('e');
    expect(windOf(225)).toBe('sw');
    expect(windOf(292)).toBe('w');
  });

  it('measures gaps both ways round', () => {
    expect(bearingGap(350, 10)).toBe(20);
    expect(bearingGap(90, 270)).toBe(180);
  });

  it('draws the horizon at the rim and the zenith at the centre, north up', () => {
    expect(polar({ azimuth: 0, altitude: 0 }, 100)).toEqual({ x: 0, y: -100 });
    const e = polar({ azimuth: 90, altitude: 45 }, 100);
    expect(e.x).toBeCloseTo(50);
    expect(e.y).toBeCloseTo(0);
    expect(polar({ azimuth: 200, altitude: 90 }, 100).x).toBeCloseTo(0);
  });

  it('turns a drag into a bearing', () => {
    expect(bearingFrom(0, -1)).toBe(0);
    expect(bearingFrom(1, 0)).toBe(90);
    expect(bearingFrom(0, 1)).toBe(180);
    expect(bearingFrom(-1, 0)).toBe(270);
  });

  it('samples the arc with both ends', () => {
    const arc = sunArc(0, 25 * 60_000, 41, 2, 10);
    expect(arc.map((s) => s.at / 60_000)).toEqual([0, 10, 20, 25]);
  });

  it('opens the window at the load-in and stretches it to a near sunset', () => {
    const h = 3_600_000;
    expect(sunWindow({ loadInMs: 10 * h, startMs: 20 * h, endMs: 21 * h, setMs: 21.5 * h })).toEqual({ from: 10 * h, to: 21.5 * h });
    expect(sunWindow({ loadInMs: null, startMs: 20 * h, endMs: null, setMs: 18 * h })).toEqual({ from: 20 * h, to: 22 * h });
  });
});

describe('al aire libre: one rule', () => {
  it('takes the performance’s exception, else the show’s, else no', () => {
    expect(isOutdoor({ outdoor: null }, { outdoor: true })).toBe(true);
    expect(isOutdoor({ outdoor: false }, { outdoor: true })).toBe(false);
    expect(isOutdoor({ outdoor: true }, { outdoor: false })).toBe(true);
    expect(isOutdoor({}, null)).toBe(false);
  });

  it('writes null when the performance says what its show says', () => {
    expect(outdoorPatch(true, { outdoor: true })).toBeNull();
    expect(outdoorPatch(false, { outdoor: true })).toBe(false);
    expect(outdoorPatch(true, null)).toBe(true);
  });
});
