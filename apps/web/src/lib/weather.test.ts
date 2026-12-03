/**
 * 216 (ADR-332): the weather's line says something only when it acts.
 */
import { describe, expect, test } from 'vitest';
import {
  daySpots,
  legSpots,
  performanceSpots,
  spotFind,
  sunsetFind,
  WEATHER_LIMITS,
  weatherFinds,
  weatherHurries,
  weatherPick,
  weatherSays,
  weatherSpeaksTomorrow,
  weatherWords,
  type WeatherHour,
  type WeatherSpot,
} from './weather';
import { dayAgenda } from './day-agenda';
import { hourMark, dualTime } from './datetime';
import type { DateEvent, PerformanceEvent } from './month-events';

const TZ = 'Europe/Madrid';
const DAY = '2026-08-14';
// Madrid is UTC+2 in August.
const at = (local: string, day = DAY) => {
  const [h, m] = local.split(':').map(Number);
  return Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)), h - 2, m);
};
const iso = (local: string, day = DAY) => new Date(at(local, day)).toISOString();

const dry = (t: number, o: Partial<WeatherHour> = {}): WeatherHour => ({ t, temp: 22, rain: 0, prob: 0, wind: 8, gust: 15, code: 1, ...o });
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
    expect(weatherSays(dry(0, { code: 73 }), 'road')).toBe('snow');
    expect(weatherSays(dry(0, { temp: 0, rain: 0.3, prob: 80 }), 'road')).toBe('ice');
    expect(weatherSays(dry(0, { code: 66 }), 'road')).toBe('ice');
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
    expect(weatherSays(dry(0, { code: 95, rain: 6, gust: 80 }), 'show')).toBe('storm');
  });
});

describe('the spots of a performance and a leg', () => {
  test('the load-in until the next moment, the show until its next or two hours', () => {
    const [load, show] = performanceSpots(perf(), TZ);
    expect(load).toMatchObject({ kind: 'load', from: at('14:00'), to: at('17:00'), day: DAY });
    expect(show).toMatchObject({ kind: 'show', from: at('21:00'), to: at('23:00') });
    const [, withWrap] = performanceSpots(perf({ wrap_at: iso('22:15') }), TZ);
    expect(withWrap!.to).toBe(at('22:15'));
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

describe('the sunset, only when it falls inside the show', () => {
  const girona = { lat: 41.98, lng: 2.82 };
  test('a show from 20h to 22h in August (sunset near 20h50): said', () => {
    const [, show] = performanceSpots(perf({ start_at: iso('20:00') }), TZ);
    const f = sunsetFind(show!, girona, at('09:00'));
    expect(f?.what).toBe('sunset');
    expect(f!.at).toBeGreaterThan(at('20:30'));
    expect(f!.at).toBeLessThan(at('21:10'));
  });
  test('a show at 22h, already dark, or at noon, done in daylight: nothing', () => {
    const [, late] = performanceSpots(perf({ start_at: iso('22:00') }), TZ);
    const [noon] = performanceSpots(perf({ load_in_at: null, soundcheck_at: null, start_at: iso('12:00') }), TZ);
    expect(sunsetFind(late!, girona, at('09:00'))).toBeNull();
    expect(sunsetFind(noon!, girona, at('09:00'))).toBeNull();
    expect(sunsetFind(late!, null, at('09:00'))).toBeNull();
  });
});

describe('the answers, the pick and the words', () => {
  const spots = daySpots(dayAgenda({ performances: [perf()], dates: [], viewerTz: TZ }, DAY, new Date(at('08:00'))).points, at('08:00'));
  const wet = dayHours({ '15:00': { rain: 1.2, prob: 80 }, '22:00': { gust: 58 } });

  test('an indoor performance says nothing, whatever the sky', () => {
    expect(weatherFinds(spots, { perfs: { 'p-show': { outdoor: false, hours: null, point: null } }, legs: {} }, at('08:00')).filter(Boolean)).toEqual([]);
  });
  test('«Lluvia a las 14h en la carga · Viento fuerte a las 21h en la función»', () => {
    const picks = weatherPick(weatherFinds(spots, { perfs: { 'p-show': { outdoor: true, hours: wet, point: null } }, legs: {} }, at('08:00')));
    expect(picks.map((p) => p.what)).toEqual(['rain', 'wind']);
    expect(weatherWords(picks, { locale: 'es', hour })).toBe('Lluvia a las 14h en la carga · Viento fuerte a las 21h en la función');
    expect(weatherWords(picks, { locale: 'es', hour, voice: 'music' })).toBe('Lluvia a las 14h en la carga · Viento fuerte a las 21h en el concierto');
    expect(weatherWords(picks, { locale: 'es', hour, tomorrow: true })).toBe('Mañana: lluvia a las 14h en la carga · Viento fuerte a las 21h en la función');
    expect(weatherWords(picks, { locale: 'ca', hour })).toBe('Pluja a les 14h a la càrrega · Vent fort a les 21h a la funció');
    expect(weatherWords(picks, { locale: 'en', hour })).toMatch(/^Rain at .+ at the load-in · Strong wind at .+ at the show$/);
    expect(weatherWords(picks, { locale: 'fr', hour })).toMatch(/^Pluie à .+ au montage · Vent fort à .+ pendant la représentation$/);
  });
  test('the same weather twice is said once, at its first spot; two things at most', () => {
    const rainy = dayHours({ '15:00': { rain: 1, prob: 80 }, '22:00': { rain: 1, prob: 80 } });
    const picks = weatherPick(weatherFinds(spots, { perfs: { 'p-show': { outdoor: true, hours: rainy, point: null } }, legs: {} }, at('08:00')));
    expect(picks).toHaveLength(1);
    expect(picks[0]).toMatchObject({ what: 'rain', kind: 'load' });
    const many = weatherPick([
      { what: 'cold', kind: 'show', at: 3, tz: TZ, temp: 3 },
      { what: 'storm', kind: 'load', at: 2, tz: TZ },
      { what: 'rain', kind: 'road', at: 1, tz: TZ },
    ]);
    expect(many.map((p) => p.what)).toEqual(['rain', 'storm']);
  });
  test('a road leg reads the end it is at', () => {
    const legSpot = legSpots(car, TZ);
    const snowAtArrival = dayHours({ '11:00': { code: 73 } });
    const picks = weatherPick(weatherFinds(legSpot, { perfs: {}, legs: { 's-car': { from: dayHours(), to: snowAtArrival } } }, at('08:00')));
    expect(weatherWords(picks, { locale: 'es', hour })).toBe('Nieve a las 10h en la carretera');
  });
  test('cold and heat say their degrees; the sunset its hour', () => {
    expect(weatherWords([{ what: 'cold', kind: 'show', at: at('21:00'), tz: TZ, temp: 3 }], { locale: 'es', hour })).toBe('Frío: 3° a las 21h en la función');
    expect(weatherWords([{ what: 'sunset', kind: 'show', at: at('20:51'), tz: TZ }], { locale: 'es', hour })).toBe('Se pone el sol a las 20h51, en mitad de la función');
  });
  test('nothing to say: no line', () => {
    expect(weatherWords([], { locale: 'es', hour })).toBe('');
  });
});

describe('when it speaks and how loud', () => {
  test('from 22h until 5h it speaks of tomorrow; from 5h, today', () => {
    expect(weatherSpeaksTomorrow(new Date(at('22:30')), TZ)).toBe(true);
    expect(weatherSpeaksTomorrow(new Date(at('02:00')), TZ)).toBe(true);
    expect(weatherSpeaksTomorrow(new Date(at('06:30')), TZ)).toBe(false);
    expect(weatherSpeaksTomorrow(new Date(at('15:00')), TZ)).toBe(false);
  });
  test('the amber: rain or wind today within three hours; never tomorrow, heat, cold nor the sunset', () => {
    const rain = { what: 'rain' as const, kind: 'load' as const, at: at('14:00'), tz: TZ };
    expect(weatherHurries([rain], at('12:00'), false)).toBe(true);
    expect(weatherHurries([rain], at('10:00'), false)).toBe(false);
    expect(weatherHurries([rain], at('12:00'), true)).toBe(false);
    expect(weatherHurries([{ ...rain, what: 'heat' }], at('13:00'), false)).toBe(false);
    expect(weatherHurries([{ ...rain, what: 'sunset' }], at('13:00'), false)).toBe(false);
  });
});
