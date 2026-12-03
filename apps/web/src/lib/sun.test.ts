import { describe, expect, it } from 'vitest';
import {
  bearingFrom,
  bearingGap,
  defaultStart,
  polar,
  readSun,
  showSun,
  sideFacing,
  sideTurn,
  showSpan,
  sunArc,
  sunAt,
  sunDay,
  sunMarks,
  sunSide,
  sunWindow,
  turnBetween,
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

  // «Puesta» took the plan to an instant with the sun still up half the days (the middle of
  // the last halving): its disc at 0°, «de cara al público». The day is [rise, set).
  it('gives a sunset with the sun already down and a sunrise with it already up, every day', () => {
    const places = [
      [41.3707, 2.1567],
      [40.4168, -3.7038],
      [-33.87, 151.21],
      ...[TROMSO],
    ] as const;
    let days = 0;
    for (const [lat, lng] of places) {
      for (let n = 0; n < 365; n += 3) {
        const d = sunDay(new Date(Date.UTC(2027, 0, 1 + n)).toISOString().slice(0, 10), lat, lng);
        if (d.set == null || d.rise == null) continue;
        days++;
        expect(sunAt(d.set, lat, lng).altitude).toBeLessThanOrEqual(SUNSET_ALT);
        expect(sunSide(sunAt(d.set, lat, lng), 270)).toBe('down');
        expect(sunAt(d.set - 2_000, lat, lng).altitude).toBeGreaterThan(SUNSET_ALT);
        expect(sunAt(d.rise, lat, lng).altitude).toBeGreaterThan(SUNSET_ALT);
        expect(sunAt(d.rise - 2_000, lat, lng).altitude).toBeLessThanOrEqual(SUNSET_ALT);
      }
    }
    expect(days).toBeGreaterThan(400);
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
});

describe('the verdict on the performance', () => {
  // The Grec, Barcelona, 10 July 2027: start 21h, end 22h20 (CEST), the sun sets about 21h26 a little north of west.
  const lat = 41.3707;
  const lng = 2.1567;
  const day = sunDay('2027-07-10', lat, lng);
  const from = Date.parse('2027-07-10T19:00:00Z');
  const to = Date.parse('2027-07-10T20:20:00Z');

  it('says from when to when the sun is in the audience’s eyes, ending at the sunset', () => {
    const v = showSun({ fromMs: from, toMs: to, lat, lng, facing: 300, setMs: day.set });
    expect(v.light).toBe('low');
    expect(v.glare).toHaveLength(1);
    expect(v.glare[0]).toMatchObject({ side: 'audience', from, until: day.set, untilSet: true, whole: false });
    expect(windOf(v.low!.azimuth)).toBe('nw');
    expect(v.low!.spread).toBeLessThan(10);
  });

  it('counts the performance only: a glare during the load-in is nobody’s', () => {
    // From the load-in (17h) the sun is low from 19h or so; the verdict starts at 21h.
    const v = showSun({ fromMs: from, toMs: to, lat, lng, facing: 300, setMs: day.set });
    expect(v.glare[0].from).toBe(from);
  });

  it('says the stage when the audience has it at their back, and nobody with it at one side', () => {
    expect(showSun({ fromMs: from, toMs: to, lat, lng, facing: 120, setMs: day.set }).glare.map((g) => g.side)).toEqual(['stage']);
    expect(showSun({ fromMs: from, toMs: to, lat, lng, facing: 30, setMs: day.set }).glare).toEqual([]);
  });

  it('knows a low sun without knowing where the audience looks', () => {
    const v = showSun({ fromMs: from, toMs: to, lat, lng, facing: null, setMs: day.set });
    expect(v.light).toBe('low');
    expect(v.glare).toEqual([]);
  });

  it('tells a high sun from a night', () => {
    const noon = showSun({ fromMs: Date.parse('2027-07-10T11:00:00Z'), toMs: Date.parse('2027-07-10T12:30:00Z'), lat, lng, facing: 180 });
    expect(noon).toMatchObject({ light: 'high', low: null, glare: [] });
    const night = showSun({ fromMs: Date.parse('2027-07-10T21:00:00Z'), toMs: Date.parse('2027-07-10T22:30:00Z'), lat, lng, facing: 300 });
    expect(night).toMatchObject({ light: 'night', low: null, glare: [] });
  });

  it('marks a glare that lasts the whole performance', () => {
    const v = showSun({ fromMs: day.set! - 60 * 60_000, toMs: day.set! - 20 * 60_000, lat, lng, facing: 300, setMs: day.set });
    expect(v.glare).toHaveLength(1);
    expect(v.glare[0]).toMatchObject({ whole: true, untilSet: false });
  });

  it('proposes the nearest way to look that leaves the sun at one side all through', () => {
    const v = showSun({ fromMs: from, toMs: to, lat, lng, facing: 300, setMs: day.set });
    const turned = sideFacing(v.low!, 300)!;
    expect(turned % 5).toBe(0);
    expect(showSun({ fromMs: from, toMs: to, lat, lng, facing: turned, setMs: day.set }).glare).toEqual([]);
    // From the other half, the other side: it never asks for more than a quarter turn or so.
    const other = sideFacing(v.low!, 150)!;
    expect(other).not.toBe(turned);
    expect(bearingGap(other, 150)).toBeLessThan(bearingGap(turned, 150));
    expect(showSun({ fromMs: from, toMs: to, lat, lng, facing: other, setMs: day.set }).glare).toEqual([]);
  });

  it('proposes nothing when the low sun sweeps too wide for a side to hold it', () => {
    expect(sideFacing({ azimuth: 270, spread: 70 }, 270)).toBeNull();
    expect(sideTurn({ azimuth: 270, spread: 70 }, 270)).toBeNull();
  });

  // Eight winds name 45° each: from 60° the proposal is 30°, both «al noreste».
  it('says the proposal by its wind only when the wind changes, else as a turn', () => {
    const v = showSun({ fromMs: from, toMs: to, lat, lng, facing: 60, setMs: day.set });
    expect(v.glare).not.toEqual([]);
    const same = sideTurn(v.low!, 60)!;
    expect(windOf(same.to)).toBe(windOf(60));
    expect(same).toMatchObject({ to: 30, deg: 30, hand: 'left', named: false });
    const other = sideTurn(v.low!, 300)!;
    expect(other.to).toBe(sideFacing(v.low!, 300));
    expect(other).toMatchObject({ hand: 'right', named: true });
    expect(windOf(other.to)).not.toBe(windOf(300));
  });

  it('never names a wind the audience already looks to, whatever the bearing', () => {
    for (let f = 0; f < 360; f++) {
      const v = showSun({ fromMs: from, toMs: to, lat, lng, facing: f, setMs: day.set });
      if (!v.low || !v.glare.length) continue;
      const turn = sideTurn(v.low, f)!;
      expect(turn.named).toBe(windOf(turn.to) !== windOf(f));
      expect(turn.deg).toBeGreaterThanOrEqual(5);
      expect(turnBetween(f, turn.to) < 0 ? 'left' : 'right').toBe(turn.hand);
    }
  });

  // At 61° the sun slips out of the cone to one side at 21h26, the minute it sets.
  it('says «until it sets» only when the sunset is what ends the glare', () => {
    const slips = showSun({ fromMs: from, toMs: to, lat, lng, facing: 61, setMs: day.set });
    expect(slips.glare).toHaveLength(1);
    expect(slips.glare[0].untilSet).toBe(false);
    expect(slips.glare[0].until).toBeLessThan(day.set!);
    const sets = showSun({ fromMs: from, toMs: to, lat, lng, facing: 300, setMs: day.set });
    expect(sets.glare[0]).toMatchObject({ untilSet: true, until: day.set });
    // The same line for the reading of an instant.
    const r = readSun({ atMs: from, lat, lng, facing: 61, untilMs: to, setMs: day.set });
    expect(r.side).toBe('stage');
    expect(r.untilSet).toBe(false);
  });

  it('leaves out a glare of under a minute, and calls under a minute of sun a night', () => {
    // A performance that starts in the very minute the sun sets (21h26 and eight seconds).
    const start = Math.floor(day.set! / 60_000) * 60_000;
    expect(day.set! - start).toBeLessThan(60_000);
    const v = showSun({ fromMs: start, toMs: start + 3_600_000, lat, lng, facing: 300, setMs: day.set });
    expect(v).toEqual({ light: 'night', low: null, glare: [] });
    // A minute earlier there are sixty-eight seconds of it: it counts.
    const w = showSun({ fromMs: start - 60_000, toMs: start + 3_600_000, lat, lng, facing: 300, setMs: day.set });
    expect(w.light).toBe('low');
    expect(w.glare).toHaveLength(1);
    expect(w.glare[0].until - w.glare[0].from).toBeGreaterThanOrEqual(60_000);
  });

  it('starts a glare that comes with the sunrise at the sunrise itself', () => {
    const dawn = Math.floor(day.rise! / 60_000) * 60_000 - 30 * 60_000;
    const east = Math.round(sunAt(day.rise!, lat, lng).azimuth);
    const q = { fromMs: dawn, toMs: dawn + 2 * 3_600_000, lat, lng, facing: east, setMs: day.set };
    const v = showSun({ ...q, riseMs: day.rise });
    expect(v.glare[0]).toMatchObject({ side: 'audience', from: day.rise, fromRise: true });
    // Without the sunrise it can only say the minute it sampled, and does not claim the sunrise.
    const blind = showSun(q);
    expect(blind.glare[0].fromRise).toBe(false);
    expect(blind.glare[0].from).toBeGreaterThan(day.rise!);
    // One already there when the performance starts did not come with the sunrise.
    const late = showSun({ ...q, fromMs: day.rise! + 600_000, riseMs: day.rise });
    expect(late.glare[0]).toMatchObject({ from: day.rise! + 600_000, fromRise: false });
  });

  it('says a turn to the right or to the left', () => {
    expect(turnBetween(300, 30)).toBe(90);
    expect(turnBetween(30, 300)).toBe(-90);
    expect(turnBetween(350, 10)).toBe(20);
  });
});

describe('the span of the verdict', () => {
  it('is the performance, start to end, and says so', () => {
    const start = Date.parse('2027-07-10T19:00:00Z');
    expect(showSpan({ day: '2027-07-10', tz: 'Europe/Madrid', startMs: start, endMs: start + 80 * 60_000 })).toEqual({
      from: start,
      to: start + 80 * 60_000,
      assumed: false,
    });
  });

  it('takes 20h of the venue’s clock without a start time, and says it took it', () => {
    const span = showSpan({ day: '2027-07-10', tz: 'Europe/Madrid', startMs: null, endMs: null });
    expect(span).toEqual({ from: Date.parse('2027-07-10T18:00:00Z'), to: Date.parse('2027-07-10T20:00:00Z'), assumed: true });
    // An end before that hour is not its end.
    expect(showSpan({ day: '2027-07-10', tz: 'Europe/Madrid', startMs: null, endMs: Date.parse('2027-07-10T12:00:00Z') }).to).toBe(span.to);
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
