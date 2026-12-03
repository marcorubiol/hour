/**
 * 216 (ADR-335): the weather's line says something only when it acts.
 */
import { describe, expect, test } from 'vitest';
import {
  daySpots,
  legSpots,
  mayBeOutdoor,
  performanceSpots,
  spotFind,
  WEATHER_LIMITS,
  WEATHER_RANK,
  weatherClaim,
  weatherDay,
  weatherFinds,
  weatherHurries,
  weatherPick,
  weatherSays,
  weatherWords,
  type WeatherHour,
  type WeatherSpot,
} from './weather';
import { dayAgenda } from './day-agenda';
import { hourMark, dualTime } from './datetime';
import type { DateEvent, PerformanceEvent } from './month-events';
import { pickUrgent, RANK_NOW } from './signal.svelte';

const TZ = 'Europe/Madrid';
const DAY = '2026-08-14';
// Madrid is UTC+2 in August.
const at = (local: string, day = DAY) => {
  const [h, m] = local.split(':').map(Number);
  return Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)), h - 2, m);
};
const iso = (local: string, day = DAY) => new Date(at(local, day)).toISOString();

const dry = (t: number, o: Partial<WeatherHour> = {}): WeatherHour => ({ t, temp: 22, rain: 0, prob: 0, wind: 8, gust: 15, sky: null, ...o });
/** A day of hours from 00h to 23h local, dry, with some hours (local «HH:00» = the hour ENDING then) changed. */
function dayHours(changes: Record<string, Partial<WeatherHour>> = {}): WeatherHour[] {
  return Array.from({ length: 24 }, (_, i) => {
    const k = `${String(i).padStart(2, '0')}:00`;
    return dry(at(k), changes[k]);
  });
}

function perf(over: Partial<PerformanceEvent> = {}): PerformanceEvent {
  return {
    id: 'p-show',
    slug: 'p-show',
    performed_at: DAY,
    status: 'confirmed',
    start_at: iso('21:00'),
    load_in_at: iso('14:00'),
    soundcheck_at: iso('18:00'),
    venue_name: 'Plaça del Vi',
    city: 'Girona',
    country: 'ES',
    line_id: null,
    project: { id: 'pr', name: 'Gota', workspace_id: 'ws-a' } as PerformanceEvent['project'],
    venue: { timezone: TZ } as PerformanceEvent['venue'],
    ...over,
  };
}

const car = {
  id: 's-car',
  position: 1,
  mode: 'car',
  from_city: 'Barcelona',
  from_country: 'ES',
  from_place: null,
  to_city: 'Girona',
  to_country: 'ES',
  to_place: null,
  depart_at: iso('09:00'),
  arrive_at: iso('10:30'),
  depart_tz: null,
  arrive_tz: null,
  from_venue_id: null,
  to_venue_id: null,
  reference: null,
  notes: null,
};

const hour = (ms: number, tz: string | null) => hourMark(dualTime(new Date(ms).toISOString(), tz, TZ).primary).replace(/^0(\d)/, '$1');

describe('the thresholds', () => {
  test('a dry, calm, mild hour says nothing, outdoors or on the road', () => {
    expect(weatherSays(dry(0), 'show')).toBeNull();
    expect(weatherSays(dry(0), 'road')).toBeNull();
  });
  test('rain from 0.5 mm when it is likely; heavy from 4 mm', () => {
    expect(weatherSays(dry(0, { rain: WEATHER_LIMITS.rainMm, prob: 60 }), 'load')).toBe('rain');
    expect(weatherSays(dry(0, { rain: 0.4, prob: 90 }), 'load')).toBeNull();
    expect(weatherSays(dry(0, { rain: 1, prob: 30 }), 'load')).toBeNull();
    expect(weatherSays(dry(0, { rain: 1, prob: null }), 'load')).toBe('rain');
    expect(weatherSays(dry(0, { rain: 5, prob: 80 }), 'show')).toBe('rain_heavy');
  });
  test('the road only hears heavy rain, gusts of 70, snow, ice and storms', () => {
    expect(weatherSays(dry(0, { rain: 2, prob: 90 }), 'road')).toBeNull();
    expect(weatherSays(dry(0, { rain: 5, prob: 90 }), 'road')).toBe('rain_heavy');
    expect(weatherSays(dry(0, { gust: 60 }), 'road')).toBeNull();
    expect(weatherSays(dry(0, { gust: 72 }), 'road')).toBe('wind');
    expect(weatherSays(dry(0, { temp: 38 }), 'road')).toBeNull();
    expect(weatherSays(dry(0, { sky: 'snow' }), 'road')).toBe('snow');
    expect(weatherSays(dry(0, { temp: 0, rain: 0.3, prob: 80 }), 'road')).toBe('ice');
  });
  test('outdoors: gusts of 50 or a steady 35, heat from 32, cold from 5 down', () => {
    expect(weatherSays(dry(0, { gust: 52 }), 'show')).toBe('wind');
    expect(weatherSays(dry(0, { wind: 36, gust: 40 }), 'show')).toBe('wind');
    expect(weatherSays(dry(0, { temp: 33 }), 'load')).toBe('heat');
    expect(weatherSays(dry(0, { temp: 31 }), 'load')).toBeNull();
    expect(weatherSays(dry(0, { temp: 4 }), 'show')).toBe('cold');
    expect(weatherSays(dry(0, { temp: 6 }), 'show')).toBeNull();
  });
  test('a storm weighs more than anything', () => {
    expect(weatherSays(dry(0, { sky: 'storm', rain: 6, gust: 80 }), 'show')).toBe('storm');
  });
});

describe('the spots of a performance and a leg', () => {
  test('the load-in until the next moment, the show until its next or two hours', () => {
    const [load, show] = performanceSpots(perf(), TZ);
    expect(load).toMatchObject({ kind: 'load', from: at('14:00'), to: at('17:00') });
    expect(show).toMatchObject({ kind: 'show', from: at('21:00'), to: at('23:00') });
    const [, withWrap] = performanceSpots(perf({ wrap_at: iso('22:15') }), TZ);
    expect(withWrap!.to).toBe(at('22:15'));
  });
  test('a load-in with its written end runs until it (review 12)', () => {
    const schedule = [
      { kind: 'load_in', label: null, at: iso('10:00'), ends_at: iso('16:30') },
      { kind: 'soundcheck', label: null, at: iso('12:00'), ends_at: null },
      { kind: 'start', label: null, at: iso('21:00'), ends_at: null },
    ] as unknown as PerformanceEvent['schedule'];
    const [load] = performanceSpots(perf({ schedule }), TZ);
    expect(load).toMatchObject({ kind: 'load', from: at('10:00'), to: at('16:30') });
  });
  test('no load-in written: only the show', () => {
    expect(performanceSpots(perf({ load_in_at: null }), TZ).map((s) => s.kind)).toEqual(['show']);
  });
  test('a car: its departure and its arrival; a train or a taxi across town: nothing', () => {
    expect(legSpots(car, TZ).map((s) => [s.end, s.from, s.to])).toEqual([
      ['from', at('09:00'), at('10:30')],
      ['to', at('09:00'), at('10:30')],
    ]);
    expect(legSpots({ ...car, mode: 'train' }, TZ)).toEqual([]);
    expect(legSpots({ ...car, mode: 'taxi', to_city: 'Barcelona' }, TZ)).toEqual([]);
    expect(legSpots({ ...car, depart_at: null }, TZ)).toEqual([]);
  });
  test('a day: each performance once, each road leg, only what is still ahead', () => {
    const trip = {
      id: 'd-trip',
      kind: 'travel_day',
      status: 'confirmed',
      title: null,
      starts_at: `${DAY}T00:00:00Z`,
      ends_at: null,
      all_day: true,
      venue_name: null,
      city: null,
      project: { id: 'pr', name: 'Gota', workspace_id: 'ws-a' },
      venue: null,
      stages: [car],
    } as unknown as DateEvent;
    const a = dayAgenda({ performances: [perf()], dates: [trip], viewerTz: TZ }, DAY, new Date(at('08:00')));
    expect(daySpots(a.points, at('08:00')).map((s) => `${s.kind}${s.end ? `:${s.end}` : ''}`)).toEqual(['road:from', 'road:to', 'load', 'show']);
    expect(daySpots(a.points, at('18:00')).map((s) => s.kind)).toEqual(['show']);
  });
});

describe('only what may be outdoors is asked (review 11)', () => {
  const show = { id: 'pr', slug: 'pr', name: 'Gota', workspace_id: 'ws-a' };
  test('its own «no», or a show that says no without its own word: not asked', () => {
    expect(mayBeOutdoor({ outdoor: false, project: { ...show, outdoor: true } })).toBe(false);
    expect(mayBeOutdoor({ outdoor: null, project: { ...show, outdoor: false } })).toBe(false);
  });
  test('its own «yes», a show that says yes, or nobody known (a bolo guest, a database without 217): asked', () => {
    expect(mayBeOutdoor({ outdoor: true, project: { ...show, outdoor: false } })).toBe(true);
    expect(mayBeOutdoor({ outdoor: null, project: { ...show, outdoor: true } })).toBe(true);
    expect(mayBeOutdoor({ outdoor: null, project: null })).toBe(true);
    expect(mayBeOutdoor({ project: show })).toBe(true);
  });
  test('a day with a hall show asks nothing of it', () => {
    const a = dayAgenda({ performances: [perf({ outdoor: false })], dates: [], viewerTz: TZ }, DAY, new Date(at('08:00')));
    expect(daySpots(a.points, at('08:00'))).toEqual([]);
  });
});

describe('what acts on a spot', () => {
  const [load, show] = performanceSpots(perf(), TZ) as [WeatherSpot, WeatherSpot];
  test('rain in the hour 14h to 15h is said at 14h, at the load-in', () => {
    const f = spotFind(load, dayHours({ '15:00': { rain: 1.2, prob: 80 } }), at('09:00'));
    expect(f).toMatchObject({ what: 'rain', kind: 'load', at: at('14:00') });
  });
  test('the weightiest wins, at its first hour', () => {
    const f = spotFind(show, dayHours({ '22:00': { rain: 1, prob: 80 }, '23:00': { gust: 60 } }), at('09:00'));
    expect(f).toMatchObject({ what: 'wind', at: at('22:00') });
  });
  test('outside the spot, or already gone by, nothing', () => {
    expect(spotFind(load, dayHours({ '20:00': { rain: 3, prob: 90 } }), at('09:00'))).toBeNull();
    expect(spotFind(load, dayHours({ '15:00': { rain: 3, prob: 90 } }), at('15:30'))).toBeNull();
    expect(spotFind(load, null, at('09:00'))).toBeNull();
  });
  test('heat says its degrees', () => {
    expect(spotFind(load, dayHours({ '16:00': { temp: 34.4 } }), at('09:00'))).toMatchObject({ what: 'heat', temp: 34 });
  });
});

describe('the answers, the pick and the words', () => {
  const spots = daySpots(dayAgenda({ performances: [perf()], dates: [], viewerTz: TZ }, DAY, new Date(at('08:00'))).points, at('08:00'));
  const wet = dayHours({ '15:00': { rain: 1.2, prob: 80 }, '22:00': { gust: 58 } });

  test('an indoor performance says nothing, whatever the sky', () => {
    expect(weatherFinds(spots, { perfs: { 'p-show': { outdoor: false, hours: null } }, legs: {} }, at('08:00')).filter(Boolean)).toEqual([]);
  });
  test('«Lluvia a las 14h en la carga · Viento fuerte a las 21h en la función»', () => {
    const picks = weatherPick(weatherFinds(spots, { perfs: { 'p-show': { outdoor: true, hours: wet } }, legs: {} }, at('08:00')));
    expect(picks.map((p) => p.what)).toEqual(['rain', 'wind']);
    expect(weatherWords(picks, { locale: 'es', hour })).toBe('Lluvia a las 14h en la carga · Viento fuerte a las 21h en la función');
    expect(weatherWords(picks, { locale: 'es', hour, voiceOf: () => 'music' })).toBe('Lluvia a las 14h en la carga · Viento fuerte a las 21h en el concierto');
    expect(weatherWords(picks, { locale: 'es', hour, tomorrow: true })).toBe('Mañana: lluvia a las 14h en la carga · Viento fuerte a las 21h en la función');
    expect(weatherWords(picks, { locale: 'ca', hour })).toBe('Pluja a les 14h a la càrrega · Vent fort a les 21h a la funció');
    expect(weatherWords(picks, { locale: 'en', hour })).toMatch(/^Rain at .+ during the load-in · Strong wind at .+ during the show$/);
    expect(weatherWords(picks, { locale: 'fr', hour })).toMatch(/^Pluie à .+ au montage · Vent fort à .+ pendant la représentation$/);
  });
  test('the same weather twice is said once, at its first spot; two things at most', () => {
    const rainy = dayHours({ '15:00': { rain: 1, prob: 80 }, '22:00': { rain: 1, prob: 80 } });
    const picks = weatherPick(weatherFinds(spots, { perfs: { 'p-show': { outdoor: true, hours: rainy } }, legs: {} }, at('08:00')));
    expect(picks).toHaveLength(1);
    expect(picks[0]).toMatchObject({ what: 'rain', kind: 'load' });
    const many = weatherPick([
      { what: 'cold', kind: 'show', ref: 'p', at: 3, tz: TZ, temp: 3 },
      { what: 'storm', kind: 'load', ref: 'p', at: 2, tz: TZ },
      { what: 'rain', kind: 'road', ref: 's', at: 1, tz: TZ },
    ]);
    expect(many.map((p) => p.what)).toEqual(['rain', 'storm']);
  });
  test('a road leg reads the end it is at', () => {
    const legSpot = legSpots(car, TZ);
    const snowAtArrival = dayHours({ '11:00': { sky: 'snow' } });
    const picks = weatherPick(weatherFinds(legSpot, { perfs: {}, legs: { 's-car': { from: dayHours(), to: snowAtArrival } } }, at('08:00')));
    expect(weatherWords(picks, { locale: 'es', hour })).toBe('Nieve a las 10h en la carretera');
  });
  test('cold and heat say their degrees, without a second colon tomorrow (review 13)', () => {
    const cold = { what: 'cold' as const, kind: 'show' as const, ref: 'p-show', at: at('21:00'), tz: TZ, temp: 3 };
    expect(weatherWords([cold], { locale: 'es', hour })).toBe('Frío de 3° a las 21h en la función');
    const heat = { ...cold, what: 'heat' as const, kind: 'load' as const, at: at('14:00'), temp: 34 };
    expect(weatherWords([heat], { locale: 'es', hour, tomorrow: true })).toBe('Mañana: calor de 34° a las 14h en la carga');
    expect(weatherWords([heat], { locale: 'ca', hour })).toBe('Calor de 34° a les 14h a la càrrega');
    expect(weatherWords([heat], { locale: 'en', hour })).toMatch(/^Heat, 34° at .+ during the load-in$/);
  });
  test('one o\'clock is singular: «a la 1h», «a la 1h30» (review 13)', () => {
    const rain = { what: 'rain' as const, kind: 'road' as const, ref: 's-car', at: at('01:00'), tz: TZ };
    expect(weatherWords([{ ...rain, what: 'snow' }], { locale: 'es', hour })).toBe('Nieve a la 1h en la carretera');
    expect(weatherWords([{ ...rain, what: 'snow', at: at('01:30') }], { locale: 'ca', hour })).toBe('Neu a la 1h30 a la carretera');
    expect(weatherWords([{ ...rain, what: 'snow', at: at('11:00') }], { locale: 'es', hour })).toBe('Nieve a las 11h en la carretera');
  });
  test('each find in its own performance\'s voice (review 13)', () => {
    const picks = [
      { what: 'rain' as const, kind: 'show' as const, ref: 'p-theatre', at: at('12:00'), tz: TZ },
      { what: 'wind' as const, kind: 'show' as const, ref: 'p-gig', at: at('21:00'), tz: TZ },
    ];
    const voiceOf = (ref: string) => (ref === 'p-gig' ? ('music' as const) : undefined);
    expect(weatherWords(picks, { locale: 'es', hour, voiceOf })).toBe('Lluvia a las 12h en la función · Viento fuerte a las 21h en el concierto');
  });
  test('nothing to say: no line', () => {
    expect(weatherWords([], { locale: 'es', hour })).toBe('');
  });
});

describe('which day it reads (review 2 and 12)', () => {
  const show = (start: string, over: Partial<PerformanceEvent> = {}) =>
    dayAgenda({ performances: [perf({ load_in_at: null, soundcheck_at: null, start_at: iso(start), ...over })], dates: [], viewerTz: TZ }, DAY, new Date(at('08:00')));
  const next = dayAgenda({ performances: [perf({ id: 'p-next', slug: 'p-next', performed_at: '2026-08-15', start_at: iso('20:00', '2026-08-15'), load_in_at: null, soundcheck_at: null })], dates: [], viewerTz: TZ }, '2026-08-15', new Date(at('08:00')));
  test('at 22h05 with a show at 22h30 still to come: today, not tomorrow', () => {
    const r = weatherDay(show('22:30'), next, at('22:05'));
    expect(r.tomorrow).toBe(false);
    expect(r.day?.points[0]?.ref.row).toMatchObject({ id: 'p-show' });
  });
  test('the show done, or nothing today: the next calendar day, said as tomorrow', () => {
    expect(weatherDay(show('12:00', { wrap_at: iso('13:00') }), next, at('15:00'))).toMatchObject({ day: next, tomorrow: true });
    expect(weatherDay(null, next, at('15:00'))).toMatchObject({ day: next, tomorrow: true });
  });
  test('at 2h, with a load-in at 7h today: today, never «Mañana» (the night\'s next day is today)', () => {
    const r = weatherDay(show('07:00'), next, at('02:00'));
    expect(r.tomorrow).toBe(false);
  });
  test('a performance today without its hour holds the day: no jump to tomorrow', () => {
    const untimed = dayAgenda(
      { performances: [perf({ start_at: null, load_in_at: null, soundcheck_at: null })], dates: [], viewerTz: TZ },
      DAY,
      new Date(at('08:00')),
    );
    expect(weatherDay(untimed, next, at('15:00')).tomorrow).toBe(false);
  });
});

describe('instant and interval numbers (review 3)', () => {
  test('heat is the temperature AT the hour: said at 16h, not an hour before', () => {
    const [load] = performanceSpots(perf(), TZ) as [WeatherSpot];
    expect(spotFind(load, dayHours({ '16:00': { temp: 34 } }), at('09:00'))).toMatchObject({ what: 'heat', at: at('16:00'), temp: 34 });
  });
  test('a show at 21h30: the rain of 21h to 22h is said at 21h30, never 21h', () => {
    const [, show] = performanceSpots(perf({ start_at: iso('21:30') }), TZ) as [WeatherSpot, WeatherSpot];
    expect(spotFind(show, dayHours({ '22:00': { rain: 2, prob: 90 } }), at('09:00'))).toMatchObject({ what: 'rain', at: at('21:30') });
  });
  test('a show at 21h30 reads the heat at 21h, the nearest instant, and says it at 21h30', () => {
    const [, show] = performanceSpots(perf({ start_at: iso('21:30'), wrap_at: iso('22:20') }), TZ) as [WeatherSpot, WeatherSpot];
    expect(spotFind(show, dayHours({ '21:00': { temp: 33 } }), at('09:00'))).toMatchObject({ what: 'heat', at: at('21:30') });
  });
  test('a half-hour zone: the hour never starts before the spot', () => {
    const spot: WeatherSpot = { kind: 'show', ref: 'p', from: Date.UTC(2026, 7, 14, 13, 30), to: Date.UTC(2026, 7, 14, 15, 30), tz: 'Asia/Kolkata' };
    const hours = [dry(Date.UTC(2026, 7, 14, 14), { gust: 60 })];
    expect(spotFind(spot, hours, Date.UTC(2026, 7, 14, 9))).toMatchObject({ what: 'wind', at: spot.from });
  });
  test('ice reads the coldest of the hour\'s two instants', () => {
    const [load] = performanceSpots(perf(), TZ) as [WeatherSpot];
    expect(spotFind(load, dayHours({ '14:00': { temp: 0.5 }, '15:00': { temp: 2, rain: 0.3, prob: 90 } }), at('09:00'))).toMatchObject({ what: 'ice', at: at('14:00') });
  });
});

describe('how loud', () => {
  test('the amber: rain or wind today within three hours; never tomorrow, heat nor cold', () => {
    const rain = { what: 'rain' as const, kind: 'load' as const, ref: 'p', at: at('14:00'), tz: TZ };
    expect(weatherHurries([rain], at('12:00'), false)).toBe(true);
    expect(weatherHurries([rain], at('10:00'), false)).toBe(false);
    expect(weatherHurries([rain], at('12:00'), true)).toBe(false);
    expect(weatherHurries([{ ...rain, what: 'heat' }], at('13:00'), false)).toBe(false);
    expect(weatherHurries([{ ...rain, what: 'cold' }], at('13:00'), false)).toBe(false);
  });
  test('its rank: behind a late notice and «Salid en…», before anything overdue; only on a loaded piece, never in calm (review 9)', () => {
    const storm = [{ what: 'storm' as const, kind: 'show' as const, ref: 'p', at: at('14:00'), tz: TZ }];
    const ok = { tomorrow: false, loaded: true, calm: false };
    expect(weatherClaim(storm, at('13:20'), ok)).toBe(WEATHER_RANK);
    expect(weatherClaim(storm, at('13:20'), { ...ok, loaded: false })).toBeNull();
    expect(weatherClaim(storm, at('13:20'), { ...ok, calm: true })).toBeNull();
    const claims = (...ranks: number[]) => new Map(ranks.map((rank, i) => [`c${i}`, { rank, seq: i }]));
    expect(pickUrgent(claims(-1, WEATHER_RANK))).toBe('c1');
    expect(pickUrgent(claims(RANK_NOW + 1, WEATHER_RANK))).toBe('c0');
    expect(pickUrgent(claims(RANK_NOW, WEATHER_RANK))).toBe('c0');
  });
});
