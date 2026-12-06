import { describe, expect, test, vi } from 'vitest';
import {
  consentFrom,
  consentWith,
  followPermission,
  permissionFrom,
  departLineText,
  legsWithEta,
  tripTo,
  detectDeparture,
  mayAsk,
  nearStart,
  needsHour,
  nowButtonShown,
  plannedMs,
  proposedHours,
  recommendedDeparture,
  sanePoint,
  typedHour,
  usualHour,
  watchable,
  watchesDeparture,
  type TripLike,
} from './departure';

const TZ = 'Europe/Madrid';
const DAY = '2026-11-29';
/** 2026-11-29 hh:mm in Madrid (UTC+1). */
const at = (hhmm: string, day = DAY) => Date.parse(`${day}T${hhmm}:00+01:00`);
const iso = (hhmm: string, day = DAY) => new Date(at(hhmm, day)).toISOString();
const hourOf = (s: string) => new Date(Date.parse(s) + 3_600_000).toISOString().slice(11, 16);

const allDay: TripLike = { kind: 'travel_day', all_day: true, starts_at: `${DAY}T00:00:00.000Z`, ends_at: null, stages: [] };
const leg = (depart: string | null, arrive: string | null = null, position = 1) => ({ position, depart_at: depart, arrive_at: arrive });

describe('needsHour', () => {
  test('an all-day trip of one day without legs asks', () => {
    expect(needsHour(allDay, TZ)).toBe(true);
  });
  test('a first leg without hour asks, even when a later one has it', () => {
    expect(needsHour({ ...allDay, all_day: false, starts_at: iso('11:00'), stages: [leg(iso('11:00'), null, 2), leg(null, null, 1)] }, TZ)).toBe(true);
  });
  test('a first leg with its hour does not', () => {
    expect(needsHour({ ...allDay, stages: [leg(iso('09:00'))] }, TZ)).toBe(false);
  });
  test('gone, a date that is not a trip, or several days without legs: no', () => {
    expect(needsHour({ ...allDay, departed_at: iso('09:05') }, TZ)).toBe(false);
    expect(needsHour({ ...allDay, kind: 'rehearsal' }, TZ)).toBe(false);
    expect(needsHour({ ...allDay, ends_at: '2026-12-01T00:00:00.000Z' }, TZ)).toBe(false);
  });
});

describe('proposedHours', () => {
  test('without a real arrival deadline + road duration: never invents hours', () => {
    expect(proposedHours({ day: DAY, tz: TZ, nowMs: at('06:00') })).toEqual([]);
    expect(proposedHours({ day: DAY, tz: TZ, nowMs: at('06:00', '2026-11-28'), usual: 7 })).toEqual([]);
    expect(proposedHours({ day: DAY, tz: TZ, nowMs: at('06:00'), arriveByMs: at('14:00'), tripSec: null })).toEqual([]);
  });
  test('to arrive for the load-in at 14h with 3h of road: the last hour on time and the two before', () => {
    // 14:00 − 3h − 15 min = 10:45 → 10h is the last full hour on time.
    const hours = proposedHours({ day: DAY, tz: TZ, nowMs: at('06:00'), arriveByMs: at('14:00'), tripSec: 3 * 3600 });
    expect(hours.map(hourOf)).toEqual(['08:00', '09:00', '10:00']);
  });
  test('today, past calculated hours are dropped', () => {
    const hours = proposedHours({ day: DAY, tz: TZ, nowMs: at('09:20'), arriveByMs: at('14:00'), tripSec: 3 * 3600 });
    expect(hours.map(hourOf)).toEqual(['10:00']);
  });
  test('never before 5h', () => {
    const early = proposedHours({ day: DAY, tz: TZ, nowMs: at('01:00'), arriveByMs: at('07:00'), tripSec: 4 * 3600 });
    expect(early.map(hourOf)).toEqual(['05:00']);
  });
});

describe('usualHour', () => {
  test('the median hour of the trips with one, on their clock', () => {
    expect(usualHour([iso('08:40'), iso('09:00'), iso('10:10'), iso('07:00', '2026-11-20')], TZ)).toBe(9);
  });
  test('fewer than three: none', () => {
    expect(usualHour([iso('08:00'), iso('09:00')], TZ)).toBeNull();
  });
});

describe('recommendedDeparture', () => {
  test('returns null without both arriveByMs and tripSec', () => {
    expect(recommendedDeparture({ day: DAY, tz: TZ, nowMs: at('06:00') })).toBeNull();
    expect(recommendedDeparture({ day: DAY, tz: TZ, nowMs: at('06:00'), arriveByMs: at('19:00'), tripSec: null })).toBeNull();
  });
  test('computes one rounded-down quarter-hour with stop margin on long drives', () => {
    // 19:00 − 3h40 − 30 min stops = 14:50 → 14:45
    const rec = recommendedDeparture({ day: DAY, tz: TZ, nowMs: at('06:00'), arriveByMs: at('19:00'), tripSec: 13_200 });
    expect(rec).not.toBeNull();
    expect(hourOf(rec!.at)).toBe('14:45');
    expect(rec!.durationMin).toBe(220);
    expect(rec!.withStops).toBe(true);
  });
  test('adds 45 min stop margin on 4h30+ drives', () => {
    // 19:00 − 4h30 − 45 min = 13:45
    const rec = recommendedDeparture({ day: DAY, tz: TZ, nowMs: at('06:00'), arriveByMs: at('19:00'), tripSec: 4.5 * 3600 });
    expect(hourOf(rec!.at)).toBe('13:45');
    expect(rec!.marginMin).toBe(45);
    expect(rec!.withStops).toBe(true);
  });
});

describe('typedHour («Otra»)', () => {
  test('accepts 9, 9h, 9:10, 9.10, 9,10, 9h10, 910, 0910, 21 15 on the trip day', () => {
    expect(hourOf(typedHour(DAY, '9', TZ)!)).toBe('09:00');
    expect(hourOf(typedHour(DAY, '9h', TZ)!)).toBe('09:00');
    expect(hourOf(typedHour(DAY, '9:10', TZ)!)).toBe('09:10');
    expect(hourOf(typedHour(DAY, '9.10', TZ)!)).toBe('09:10');
    expect(hourOf(typedHour(DAY, '9,10', TZ)!)).toBe('09:10');
    expect(hourOf(typedHour(DAY, '9h10', TZ)!)).toBe('09:10');
    expect(hourOf(typedHour(DAY, '910', TZ)!)).toBe('09:10');
    expect(hourOf(typedHour(DAY, '0910', TZ)!)).toBe('09:10');
    expect(hourOf(typedHour(DAY, '21 15', TZ)!)).toBe('21:15');
  });
  test('not an hour: null', () => {
    expect(typedHour(DAY, '25:00', TZ)).toBeNull();
    expect(typedHour(DAY, 'pronto', TZ)).toBeNull();
  });
});

describe('nowButtonShown («Salimos ahora»)', () => {
  test('without an hour: all the day of the trip, not the day before', () => {
    expect(nowButtonShown(allDay, TZ, at('07:00'))).toBe(true);
    expect(nowButtonShown(allDay, TZ, at('23:00', '2026-11-28'))).toBe(false);
  });
  test('with an hour: from three hours before to two after', () => {
    const t = { ...allDay, all_day: false, starts_at: iso('09:00'), stages: [leg(iso('09:00'))] };
    expect(plannedMs(t)).toBe(at('09:00'));
    expect(nowButtonShown(t, TZ, at('05:30'))).toBe(false);
    expect(nowButtonShown(t, TZ, at('06:30'))).toBe(true);
    expect(nowButtonShown(t, TZ, at('10:30'))).toBe(true);
    expect(nowButtonShown(t, TZ, at('11:30'))).toBe(false);
  });
  test('gone: no button', () => {
    expect(nowButtonShown({ ...allDay, departed_at: iso('08:00') }, TZ, at('08:10'))).toBe(false);
  });
});

describe('detectDeparture', () => {
  const hotel = { point: { lat: 41.6488, lng: -0.8891 }, radius: 2000, kind: 'leg' as const };
  const venue = { point: { lat: 41.6561, lng: -0.8773 }, radius: 2000, kind: 'leg' as const };
  const opts = { day: DAY, tz: TZ, sawNear: true };
  test('near the hotel, or near the venue: not gone', () => {
    expect(detectDeparture({ lat: 41.65, lng: -0.889, accuracy: 30 }, [hotel, venue], at('09:10'), opts)).toBeNull();
    expect(detectDeparture({ lat: 41.6561, lng: -0.877, accuracy: 30 }, [hotel, venue], at('09:10'), opts)).toBeNull();
  });
  test('2.5 km out on the motorway: gone, a few minutes ago, to the five minutes', () => {
    const r = detectDeparture({ lat: 41.6265, lng: -0.9066, accuracy: 20 }, [hotel], at('09:12'), opts);
    expect(r).not.toBeNull();
    expect(r!.metres).toBeGreaterThan(2000);
    expect(new Date(r!.atMs).toISOString()).toBe(iso('09:05'));
  });
  test('far away: the estimate goes back with the distance', () => {
    // ~25 km out of Zaragoza at 9h40: about 40 min at 50 km/h ×1.3.
    const r = detectDeparture({ lat: 41.45, lng: -0.95, accuracy: 50 }, [hotel], at('09:40'), opts);
    expect(r!.atMs).toBeLessThan(at('09:10'));
    expect(r!.atMs).toBeGreaterThan(at('08:40'));
  });
  test('the planned hour when it is close: «habéis salido a las 9h»', () => {
    const r = detectDeparture({ lat: 41.6265, lng: -0.9066, accuracy: 20 }, [hotel], at('09:12'), { ...opts, plannedMs: at('09:00') });
    expect(r!.atMs).toBe(at('09:00'));
  });
  test('a vague fix, or one whose error reaches the radius, says nothing', () => {
    expect(detectDeparture({ lat: 41.6265, lng: -0.9066, accuracy: 1500 }, [hotel], at('09:12'), opts)).toBeNull();
    expect(detectDeparture({ lat: 41.6265, lng: -0.9066, accuracy: 900 }, [hotel], at('09:12'), opts)).toBeNull();
  });
  test('a city centre counts from farther', () => {
    const city = { point: { lat: 41.6488, lng: -0.8891 }, radius: 10_000, kind: 'city' as const };
    expect(detectDeparture({ lat: 41.6265, lng: -0.9066, accuracy: 20 }, [city], at('09:12'), opts)).toBeNull();
  });
  test('without anywhere to compare: nothing', () => {
    expect(detectDeparture({ lat: 41.6, lng: -0.9 }, [], at('09:12'), opts)).toBeNull();
  });
  test('never seen at the start (lives 3 km from the warehouse, or already there): nothing', () => {
    expect(detectDeparture({ lat: 41.6265, lng: -0.9066, accuracy: 20 }, [hotel], at('09:12'), { ...opts, sawNear: false })).toBeNull();
  });
  test('the hotel alone is not a start to watch', () => {
    const stay = { ...hotel, kind: 'stay' as const };
    expect(watchable([stay])).toBe(false);
    expect(detectDeparture({ lat: 41.6265, lng: -0.9066, accuracy: 20 }, [stay], at('09:12'), opts)).toBeNull();
    expect(watchable([stay, { ...hotel, kind: 'city' as const }])).toBe(true);
  });
  test('seen at the start: inside a radius, the error counted in its favour', () => {
    expect(nearStart({ lat: 41.65, lng: -0.889, accuracy: 30 }, [hotel])).toBe(true);
    expect(nearStart({ lat: 41.6265, lng: -0.9066, accuracy: 30 }, [hotel])).toBe(false);
    expect(nearStart({ lat: 41.65, lng: -0.889, accuracy: 1500 }, [hotel])).toBe(false);
  });
  test('never before five in the morning', () => {
    const r = detectDeparture({ lat: 41.0, lng: -0.9, accuracy: 20 }, [hotel], at('05:30'), opts);
    expect(r!.atMs).toBe(at('05:00'));
  });
});

describe('the one question about the location', () => {
  test('an answer is kept; anything else is unknown', () => {
    expect(consentFrom('yes')).toBe('yes');
    expect(consentFrom('no')).toBe('no');
    expect(consentFrom(null)).toBe('unknown');
    expect(consentFrom('maybe')).toBe('unknown');
  });
  test('asked once: an answer, a refusal or no location close it', () => {
    expect(mayAsk('unknown', { api: true, denied: false })).toBe(true);
    expect(mayAsk('no', { api: true, denied: false })).toBe(false);
    expect(mayAsk('yes', { api: true, denied: false })).toBe(false);
    expect(mayAsk('unknown', { api: false, denied: false })).toBe(false);
    expect(mayAsk('unknown', { api: true, denied: true })).toBe(false);
  });
  test('near its hour only: an hour before to three after; without one, in the morning', () => {
    const t = { ...allDay, all_day: false, starts_at: iso('11:00'), stages: [leg(iso('11:00'))] };
    expect(watchesDeparture(t, TZ, at('06:25'), 'yes')).toBe(false);
    expect(watchesDeparture(t, TZ, at('10:05'), 'yes')).toBe(true);
    expect(watchesDeparture(t, TZ, at('13:55'), 'yes')).toBe(true);
    expect(watchesDeparture(t, TZ, at('14:05'), 'yes')).toBe(false);
    expect(watchesDeparture(allDay, TZ, at('05:30'), 'yes')).toBe(false);
    expect(watchesDeparture(allDay, TZ, at('15:00'), 'yes')).toBe(false);
  });
  test('Hoy watches only the trip of today, not gone, with a yes', () => {
    expect(watchesDeparture(allDay, TZ, at('08:00'), 'yes')).toBe(true);
    expect(watchesDeparture(allDay, TZ, at('08:00'), 'unknown')).toBe(false);
    expect(watchesDeparture({ ...allDay, departed_at: iso('07:50') }, TZ, at('08:00'), 'yes')).toBe(false);
    expect(watchesDeparture(allDay, TZ, at('08:00', '2026-11-30'), 'yes')).toBe(false);
  });
  test('a position for «Comer»: numbers on the planet, rounded', () => {
    expect(sanePoint({ lat: 41.648812, lng: -0.889134 })).toEqual({ lat: 41.6488, lng: -0.8891 });
    expect(sanePoint({ lat: 91, lng: 0 })).toBeNull();
    expect(sanePoint({ lat: 'x', lng: 2 })).toBeNull();
    expect(sanePoint({ lat: 0, lng: 0 })).toBeNull();
    expect(sanePoint(null)).toBeNull();
  });
});

describe('departLineText (the board line in the reader language)', () => {
  const say = (k: string, v: Record<string, string>) => (k === 'departure.board_eta' ? `We left at ${v.time} · arriving around ${v.eta}` : `We left at ${v.time}`);
  test('the line with its estimate and route', () => {
    expect(departLineText('Salimos a las 9h05 · llegamos hacia las 12h40 (Barcelona → Zaragoza)', say)).toBe('We left at 9h05 · arriving around 12h40 (Barcelona → Zaragoza)');
  });
  test('without estimate nor route', () => {
    expect(departLineText('Salimos a las 9h', say)).toBe('We left at 9h');
  });
  test('any other message as it is', () => {
    expect(departLineText('Salimos a las nueve, ¿vale?', say)).toBe('Salimos a las nueve, ¿vale?');
  });
});

describe('legsWithEta and tripTo', () => {
  test('the first leg without arrival takes the estimate, marked', () => {
    const legs = legsWithEta({ arrive_eta: iso('12:40'), stages: [leg(iso('09:00'))] });
    expect(legs[0]).toMatchObject({ arrive_at: iso('12:40'), arrive_estimated: true });
  });
  test('a written arrival, or no estimate: as they are', () => {
    const written = [leg(iso('09:00'), iso('12:00'))];
    expect(legsWithEta({ arrive_eta: iso('12:40'), stages: written })[0]).toEqual(written[0]);
    expect(legsWithEta({ arrive_eta: null, stages: [leg(iso('09:00'))] })[0]!.arrive_at).toBeNull();
  });
  test('where it goes: the destination, else the last leg', () => {
    expect(tripTo({ destination_city: 'Zaragoza' })).toBe('Zaragoza');
    expect(tripTo({ stages: [{ ...leg(null, null, 1), to_city: 'Lleida' }, { ...leg(null, null, 2), to_city: 'Zaragoza' }] })).toBe('Zaragoza');
    expect(tripTo({})).toBeNull();
  });
});

describe('the browser permission (ADR-314)', () => {
  /** A Permissions API stand-in whose state the test changes. */
  function fakePerms(state: string) {
    const status = { state, onchange: null as (() => void) | null };
    return { status, perms: { query: vi.fn(async () => status) } };
  }

  test('only the three states the browser has', () => {
    expect(permissionFrom('granted')).toBe('granted');
    expect(permissionFrom('denied')).toBe('denied');
    expect(permissionFrom('prompt')).toBe('prompt');
    expect(permissionFrom('weird')).toBeNull();
    expect(permissionFrom(undefined)).toBeNull();
  });
  test('granted answers the question; an explicit no in Zerø Tour stays', () => {
    expect(consentWith('unknown', 'granted')).toBe('yes');
    expect(consentWith('no', 'granted')).toBe('no');
    expect(consentWith('unknown', 'prompt')).toBe('unknown');
    expect(consentWith('unknown', 'denied')).toBe('unknown');
    expect(consentWith('unknown', null)).toBe('unknown');
    expect(consentWith('yes', 'prompt')).toBe('yes');
  });
  test('reads the state once and follows each change', async () => {
    const { status, perms } = fakePerms('prompt');
    const seen: unknown[] = [];
    await followPermission(perms, (p) => seen.push(p));
    expect(perms.query).toHaveBeenCalledWith({ name: 'geolocation' });
    expect(seen).toEqual(['prompt']);
    status.state = 'granted';
    status.onchange?.();
    status.state = 'denied';
    status.onchange?.();
    expect(seen).toEqual(['prompt', 'granted', 'denied']);
  });
  test('no API, or one that throws: nothing is set', async () => {
    const seen: unknown[] = [];
    await followPermission(undefined, (p) => seen.push(p));
    await followPermission({} as never, (p) => seen.push(p));
    await followPermission({ query: async () => Promise.reject(new TypeError('geolocation')) }, (p) => seen.push(p));
    expect(seen).toEqual([]);
  });
});
