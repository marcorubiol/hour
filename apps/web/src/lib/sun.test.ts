import { describe, expect, it } from 'vitest';
import {
  placeLabels,
  bearingFrom,
  bearingGap,
  defaultStart,
  glareSector,
  polar,
  readSun,
  sunArc,
  sunAt,
  sunDay,
  sunMarks,
  sunSide,
  sunWindow,
  SUNSET_ALT,
  wholeHours,
  windOf,
} from './sun';
import { isOutdoor, outdoorPatch } from './outdoor';

const min = (ms: number) => ms / 60_000;
const near = (a: number, b: number, tolMin: number) => expect(Math.abs(min(a) - min(b))).toBeLessThanOrEqual(tolMin);

describe('sunAt / sunDay against published values', () => {
  // SunCalc's own reference (its test suite): 2013-03-05, 50.5 N 30.5 E (Kyiv). A
  // cross-check only: its shorter series is a fifth of a degree off NOAA's.
  it('agrees with SunCalc at Kyiv, 2013-03-05 00:00 UTC', () => {
    const p = sunAt(Date.UTC(2013, 2, 5), 50.5, 30.5);
    // SunCalc: azimuth -2.5003175907168385 rad from the south, altitude -0.7000406838781611 rad.
    expect(Math.abs(p.azimuth - (((-2.5003175907168385 * 180) / Math.PI + 180 + 360) % 360))).toBeLessThan(0.3);
    expect(Math.abs(p.altitude - (-0.7000406838781611 * 180) / Math.PI)).toBeLessThan(0.3);
  });

  it('agrees with SunCalc’s rise, noon and set at Kyiv, 2013-03-05', () => {
    const d = sunDay('2013-03-05', 50.5, 30.5);
    near(d.rise!, Date.parse('2013-03-05T04:34:56Z'), 2);
    near(d.noon, Date.parse('2013-03-05T10:10:57Z'), 2);
    near(d.set!, Date.parse('2013-03-05T15:46:57Z'), 2);
  });

  // NOAA solar calculator (gml.noaa.gov/grad/solcalc), Madrid 40.4168 N 3.7038 W,
  // 2026-06-21: sunrise 06:44, sunset 21:48 CEST.
  it('matches NOAA at Madrid on the summer solstice', () => {
    const d = sunDay('2026-06-21', 40.4168, -3.7038);
    near(d.rise!, Date.parse('2026-06-21T04:44:00Z'), 1);
    near(d.set!, Date.parse('2026-06-21T19:48:00Z'), 1);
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

  // Far north the closed formula missed by 24 min (Tromsø, 17 May: 22h05 for 22h29 UTC).
  // Reference: NOAA's solar position (gml.noaa.gov/grad/solcalc, the spreadsheet's
  // equations), crossing −0.833° found by halving; it gives Madrid's 04:44 / 19:48 UTC above.
  const TROMSO = [69.6492, 18.9553] as const;
  it.each([
    ['2026-02-10', '2026-02-10T07:38:58Z', '2026-02-10T14:19:11Z'],
    ['2026-03-20', '2026-03-20T04:43:53Z', '2026-03-20T17:01:34Z'],
    ['2026-05-10', '2026-05-10T00:25:09Z', '2026-05-10T21:02:18Z'],
    ['2026-05-17', '2026-05-16T23:17:15Z', '2026-05-17T22:29:03Z'],
    ['2026-08-01', '2026-08-01T00:21:08Z', '2026-08-01T21:13:20Z'],
    ['2026-11-20', '2026-11-20T08:58:43Z', '2026-11-20T11:59:54Z'],
  ])('matches NOAA at Tromsø on %s within 2 min', (day, rise, set) => {
    const d = sunDay(day, ...TROMSO);
    near(d.rise!, Date.parse(rise), 2);
    near(d.set!, Date.parse(set), 2);
  });

  it('puts the sunset where the sun’s own position crosses the line', () => {
    const d = sunDay('2026-05-17', ...TROMSO);
    expect(sunAt(d.set! - 60_000, ...TROMSO).altitude).toBeGreaterThan(SUNSET_ALT);
    expect(sunAt(d.set! + 60_000, ...TROMSO).altitude).toBeLessThan(SUNSET_ALT);
  });

  it('says there is no sun in the polar night', () => {
    const d = sunDay('2026-12-21', ...TROMSO);
    expect(d.rise).toBeNull();
    expect(d.set).toBeNull();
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

  it('ends at the sunset itself when the side ends with it', () => {
    const lat = 41.39;
    const lng = 2.17;
    const day = sunDay('2026-07-10', lat, lng);
    const r = readSun({ atMs: day.set! - 40 * 60_000, lat, lng, facing: 300, untilMs: day.set! + 3_600_000, setMs: day.set });
    expect(r.until).toBe(day.set);
  });

  it('says the glare that comes later within the performance', () => {
    // Barcelona, July: at 18h50 the sun is high in the west; facing it, it drops into the audience's eyes later.
    const lat = 41.37;
    const lng = 2.157;
    const day = sunDay('2026-07-10', lat, lng);
    const at = Date.parse('2026-07-10T16:50:00Z');
    const r = readSun({ atMs: at, lat, lng, facing: 300, untilMs: Date.parse('2026-07-10T20:20:00Z'), setMs: day.set });
    expect(r.side).toBe('high');
    expect(r.next?.side).toBe('audience');
    expect(r.next!.from).toBeGreaterThan(at);
    expect(sunAt(r.next!.from, lat, lng).altitude).toBeLessThan(25);
    expect(r.next!.untilSet).toBe(true);
    expect(r.next!.until).toBe(day.set);
  });

  it('says nothing more when no glare comes', () => {
    const lat = 41.37;
    const lng = 2.157;
    const r = readSun({ atMs: Date.parse('2026-07-10T16:50:00Z'), lat, lng, facing: 30, untilMs: Date.parse('2026-07-10T20:20:00Z') });
    expect(r.next).toBeNull();
  });

  it('looks ahead from before the sunrise (a show at dawn)', () => {
    const lat = 41.37;
    const lng = 2.157;
    const day = sunDay('2026-07-10', lat, lng);
    const r = readSun({ atMs: day.rise! - 30 * 60_000, lat, lng, facing: 60, untilMs: day.rise! + 3_600_000, setMs: day.set, riseMs: day.rise });
    expect(r.side).toBe('down');
    expect(r.next?.side).toBe('audience');
    // The glare starts with the sunrise itself, so the sentence never says «sale a las 6h27. Desde las 6h28».
    expect(r.next!.from).toBe(day.rise);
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

describe('the venue’s clock', () => {
  it('opens at 20h in the venue’s zone without a start time', () => {
    expect(new Date(defaultStart('2026-07-10', 'Europe/Madrid')).toISOString()).toBe('2026-07-10T18:00:00.000Z');
    expect(new Date(defaultStart('2026-07-10', 'Asia/Tokyo')).toISOString()).toBe('2026-07-10T11:00:00.000Z');
    expect(new Date(defaultStart('2026-07-10', 'Asia/Kolkata')).toISOString()).toBe('2026-07-10T14:30:00.000Z');
  });

  it('puts the hour dots on whole hours of the venue’s clock, half-hour zones too', () => {
    const from = Date.parse('2026-07-10T12:40:00Z'); // 18h10 in Kolkata (UTC+5:30)
    const to = Date.parse('2026-07-10T15:30:00Z'); // 21h00
    expect(wholeHours(from, to, 'Asia/Kolkata').map((ms) => new Date(ms).toISOString())).toEqual([
      '2026-07-10T13:30:00.000Z',
      '2026-07-10T14:30:00.000Z',
      '2026-07-10T15:30:00.000Z',
    ]);
    expect(wholeHours(Date.parse('2026-07-10T15:00:00Z'), Date.parse('2026-07-10T16:59:00Z'), 'Europe/Madrid')).toEqual([
      Date.parse('2026-07-10T15:00:00Z'),
      Date.parse('2026-07-10T16:00:00Z'),
    ]);
  });
});

describe('the marks', () => {
  // The Grec (Barcelona), 10 July: load-in 17h, start 21h, load-out 22h20; sunset ~21h28.
  const lat = 41.3707;
  const lng = 2.1567;
  const set = sunDay('2026-07-10', lat, lng).set!;
  const marks = sunMarks({
    lat,
    lng,
    loadInMs: Date.parse('2026-07-10T15:00:00Z'),
    startMs: Date.parse('2026-07-10T19:00:00Z'),
    loadOutMs: Date.parse('2026-07-10T20:20:00Z'),
    setMs: set,
    win: { from: Date.parse('2026-07-10T15:00:00Z'), to: Date.parse('2026-07-10T20:20:00Z') },
  });

  it('lists every moment, the sunset included', () => {
    expect(marks.map((m) => m.key)).toEqual(['load_in', 'start', 'load_out', 'set']);
  });

  it('draws none with the sun set but the sunset', () => {
    expect(marks.filter((m) => m.drawn).map((m) => m.key)).toEqual(['load_in', 'start', 'set']);
    expect(marks.find((m) => m.key === 'load_out')!.altitude).toBeLessThan(-5);
  });

  it('leaves out a sunset far from the window', () => {
    const early = sunMarks({ lat, lng, loadInMs: null, startMs: Date.parse('2026-07-10T08:00:00Z'), loadOutMs: null, setMs: set, win: { from: Date.parse('2026-07-10T08:00:00Z'), to: Date.parse('2026-07-10T10:00:00Z') } });
    expect(early.map((m) => m.key)).toEqual(['start']);
  });

  it('keeps the glare as a band between the horizon and the low sun', () => {
    const d = glareSector(0, 100);
    // Both arcs: the horizon (r 100) and the low line (r 72.2): never the centre.
    expect(d).toContain('A100 100');
    expect(d).toContain('A72.2 72.2');
    expect(d).not.toContain('L0 0');
  });

  it('turns a label off a word already written, moves it a line, and drops one that fits nowhere', () => {
    const l = (key: string, x: number, y: number, anchor: 'start' | 'end') => ({ key, x, y, w: 40, h: 10, anchor });
    const plan: [number, number, number, number] = [-100, -100, 100, 100];
    // «Escena» at x 5..40, y −5..5: «Inicio» starting at x 5 would cover it, so it ends there instead.
    expect(placeLabels([l('inicio', 3, 4, 'start')], [[5, -5, 40, 5]], plan)).toEqual([l('inicio', 3, 4, 'end')]);
    // Both sides taken on its line: a line up.
    expect(placeLabels([l('a', 0, 4, 'start')], [[-45, -5, 45, 5]], plan)).toEqual([l('a', 0, -8, 'start')]);
    // Two labels that would touch («21h25Puesta»): the second moves.
    const [a, b] = placeLabels([l('a', 0, 0, 'end'), l('b', 1, 0, 'start'), l('c', 1, 0, 'start')], [], plan);
    expect([a, b]).toEqual([l('a', 0, 0, 'end'), l('b', 1, -12, 'start')]);
    // Never out of the plan.
    expect(placeLabels([l('rim', 90, 0, 'start')], [], plan)).toEqual([l('rim', 90, 0, 'end')]);
    // Hemmed in everywhere: left to the list.
    expect(placeLabels([l('x', 0, 4, 'start')], [[-60, -30, 60, 30]], plan)).toEqual([]);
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
