import { describe, expect, it } from 'vitest';
import * as v from 'valibot';
import {
  StageInputSchema,
  TRANSPORT_MODES,
  chainedFrom,
  arrivesDaysLater,
  legRoute,
  primaryTripMode,
  placeStage,
  sameOrder,
  stageLine,
  stagePlace,
  stageRpcArgs,
  storedZone,
  zoneLabel,
  tripGroupHead,
  tripGroupName,
  tripSpan,
  tripSpanPatch,
  zoneNote,
} from './travel-stage';

const at = (hhmm: string) => `2026-10-14T${hhmm}:00.000Z`;
const st = (id: string, position: number, depart_at: string | null) => ({ id, position, depart_at });

describe('TRANSPORT_MODES', () => {
  it('is the enum of nine, in its order', () => {
    expect(TRANSPORT_MODES).toEqual([
      'plane', 'train', 'bus', 'car', 'taxi', 'metro', 'walk', 'ferry', 'other',
    ]);
  });
});

describe('placeStage', () => {
  it('puts a timed stage before the first one that departs later', () => {
    const stages = [st('a', 1, at('08:00')), st('b', 2, at('12:00')), st('n', 3, at('10:00'))];
    expect(placeStage(stages, 'n')).toEqual(['a', 'n', 'b']);
  });

  it('leaves an untimed stage where it is', () => {
    const stages = [st('a', 1, at('08:00')), st('n', 2, null), st('b', 3, at('12:00'))];
    expect(placeStage(stages, 'n')).toEqual(['a', 'n', 'b']);
  });

  it('keeps arrival order on equal hours', () => {
    const stages = [st('a', 1, at('10:00')), st('n', 2, at('10:00'))];
    expect(placeStage(stages, 'n')).toEqual(['a', 'n']);
  });

  it('does not jump over untimed stages that follow by hand', () => {
    const stages = [st('a', 1, at('08:00')), st('u', 2, null), st('n', 3, at('11:00'))];
    expect(placeStage(stages, 'n')).toEqual(['a', 'u', 'n']);
  });

  it('moves an edited stage down when its hour moves later', () => {
    const stages = [st('n', 1, at('15:00')), st('a', 2, at('08:00')), st('b', 3, at('12:00'))];
    expect(placeStage(stages, 'n')).toEqual(['a', 'b', 'n']);
  });

  it('reads positions, not array order', () => {
    const stages = [st('b', 2, at('12:00')), st('a', 1, at('08:00'))];
    expect(placeStage(stages, 'b')).toEqual(['a', 'b']);
  });

  it('returns the order untouched for an unknown id', () => {
    expect(placeStage([st('a', 1, null)], 'x')).toEqual(['a']);
  });
});

describe('chainedFrom', () => {
  it('leaves from where the last stage arrived', () => {
    expect(chainedFrom([{ to_city: 'Madrid', to_place: 'Atocha' }], 'Barcelona')).toMatchObject({
      city: 'Madrid',
      place: 'Atocha',
    });
  });

  it('starts at the trip origin when there is no stage', () => {
    expect(chainedFrom([], 'Barcelona')).toMatchObject({ city: 'Barcelona', place: null });
  });

  it('leaves from the stage its hour puts it after', () => {
    const stages = [
      { to_city: 'Madrid', to_place: null, depart_at: at('08:00') },
      { to_city: 'Toledo', to_place: null, depart_at: at('12:00') },
    ];
    expect(chainedFrom(stages, 'Barcelona', at('10:00')).city).toBe('Madrid');
    expect(chainedFrom(stages, 'Barcelona', at('07:00')).city).toBe('Barcelona');
    expect(chainedFrom(stages, 'Barcelona', at('13:00')).city).toBe('Toledo');
    expect(chainedFrom(stages, 'Barcelona', null).city).toBe('Toledo');
  });

  it('falls back to the origin when the last stage says nowhere', () => {
    expect(chainedFrom([{ to_city: null, to_place: null }], null)).toMatchObject({ city: null, place: null });
  });
});

describe('stagePlace', () => {
  it('names the place over the city, and nothing when neither', () => {
    expect(stagePlace('Madrid', 'Atocha')).toBe('Atocha');
    expect(stagePlace('Madrid', null)).toBe('Madrid');
    expect(stagePlace(null, null)).toBeNull();
  });
});

describe('StageInputSchema', () => {
  const base = {
    mode: 'train',
    from_city: ' Barcelona ',
    from_place: null,
    to_city: 'Madrid',
    to_place: '',
    depart_at: at('08:00'),
    arrive_at: at('10:40'),
    reference: null,
    notes: null,
  };

  it('accepts a whole stage and trims its words', () => {
    const out = v.parse(StageInputSchema, base);
    expect(out.from_city).toBe('Barcelona');
    expect(stageRpcArgs(out)).toMatchObject({ p_mode: 'train', p_from_city: 'Barcelona', p_to_place: null });
  });

  it('refuses an arrival before the departure', () => {
    expect(v.safeParse(StageInputSchema, { ...base, arrive_at: at('07:00') }).success).toBe(false);
  });

  it('refuses a mode outside the nine', () => {
    expect(v.safeParse(StageInputSchema, { ...base, mode: 'rocket' }).success).toBe(false);
  });
});

describe('sameOrder', () => {
  it('compares order, not membership', () => {
    expect(sameOrder(['a', 'b'], ['a', 'b'])).toBe(true);
    expect(sameOrder(['a', 'b'], ['b', 'a'])).toBe(false);
  });
});

describe('zones on a line', () => {
  it('labels a zone by its city', () => {
    expect(zoneLabel('America/New_York')).toBe('New York');
  });

  it('stores the space clock as null', () => {
    expect(storedZone('Europe/Madrid', 'Europe/Madrid')).toBeNull();
    expect(storedZone('Europe/London', 'Europe/Madrid')).toBe('Europe/London');
    expect(storedZone('  ', 'Europe/Madrid')).toBeNull();
  });

  it('says only the ends that are not on the space clock', () => {
    const m = 'Europe/Madrid';
    expect(zoneNote({ depart_tz: null, arrive_tz: null }, m)).toBeNull();
    expect(zoneNote({ depart_tz: m, arrive_tz: 'Europe/London' }, m)).toBe('→ London');
    expect(zoneNote({ depart_tz: 'Europe/Lisbon', arrive_tz: null }, m)).toBe('Lisbon →');
    expect(zoneNote({ depart_tz: 'Europe/Lisbon', arrive_tz: 'Europe/London' }, m)).toBe('Lisbon → London');
    expect(zoneNote({ depart_tz: 'Europe/London', arrive_tz: 'Europe/London' }, m)).toBe('London');
  });

  it('a stage leaves in the clock the one before it arrived in', () => {
    const prev = [{ to_city: 'London', to_place: null, arrive_tz: 'Europe/London' }];
    expect(chainedFrom(prev, null).tz).toBe('Europe/London');
  });

  it('a stage sends its zones to the RPC', () => {
    const out = v.parse(StageInputSchema, {
      mode: 'plane', from_city: null, from_place: null, to_city: null, to_place: null,
      depart_at: null, arrive_at: null, reference: null, notes: null, arrive_tz: 'Europe/London',
    });
    expect(stageRpcArgs(out)).toMatchObject({ p_depart_tz: null, p_arrive_tz: 'Europe/London' });
  });
});

describe('stageLine', () => {
  const leg = (from_city: string | null, from_place: string | null, to_city: string | null, to_place: string | null) => ({
    from_city,
    from_place,
    to_city,
    to_place,
  });

  it('two cities: the cities are the line, the stations go faint', () => {
    expect(stageLine(leg('Barcelona', 'Sants', 'Zaragoza', 'Delicias'))).toEqual({
      route: 'Barcelona → Zaragoza',
      places: 'Sants → Delicias',
    });
  });

  it('the same city at both ends: the places are the line, never «Barcelona → Barcelona»', () => {
    expect(stageLine(leg('Barcelona', 'Poblenou (L4)', 'Barcelona', 'Estació de Sants'))).toEqual({
      route: 'Poblenou (L4) → Estació de Sants',
      places: null,
    });
    expect(stageLine(leg('Zaragoza', null, 'zaragoza ', 'Teatro Principal')).route).toBe('Zaragoza → Teatro Principal');
  });

  it('the same city and no places still says it, and nothing named says nothing', () => {
    expect(stageLine(leg('Barcelona', null, 'Barcelona', null)).route).toBe('Barcelona → Barcelona');
    expect(stageLine(leg(null, null, null, null))).toEqual({ route: null, places: null });
  });

  it('a place with no city stands in for it; one station alone keeps its side of the arrow', () => {
    expect(stageLine(leg(null, 'Hotel Sauce', 'Toulouse', 'Théâtre')).route).toBe('Hotel Sauce → Toulouse');
    expect(stageLine(leg('Girona', null, 'Salt', 'Teatre')).places).toBe('→ Teatre');
  });
});


describe('legRoute (S3)', () => {
  const leg = (from_city: string | null, from_place: string | null, to_city: string | null, to_place: string | null) => ({
    from_city,
    from_place,
    to_city,
    to_place,
  });
  it('says the places, not the cities', () => {
    expect(legRoute(leg('Barcelona', 'Poblenou', 'Barcelona', 'Sants'))).toBe('Poblenou → Sants');
  });
  it('falls back to the city of an end without a place', () => {
    expect(legRoute(leg('Barcelona', 'Sants', 'Zaragoza', null))).toBe('Sants → Zaragoza');
  });
  it('keeps the arrow of a lone end', () => {
    expect(legRoute(leg(null, null, null, 'Teatre Romà'))).toBe('→ Teatre Romà');
    expect(legRoute(leg('Vic', null, null, null))).toBe('Vic →');
  });
  it('is null with no end', () => {
    expect(legRoute(leg(null, null, null, null))).toBeNull();
  });
});

describe('tripGroupName and tripGroupHead (P3)', () => {
  const word = (m: string) => ({ train: 'tren', car: 'coche' })[m] ?? m;
  it('is the title when there is one', () => {
    expect(tripGroupName({ title: ' Furgo ', stages: [] }, word)).toBe('Furgo');
  });
  it('is the mode that carries it, capitalised, without a title', () => {
    const stages = [
      { mode: 'metro' as const, depart_at: '2026-11-28T08:20:00Z' },
      { mode: 'train' as const, depart_at: '2026-11-28T08:55:00Z' },
      { mode: 'taxi' as const, depart_at: '2026-11-28T10:25:00Z' },
    ];
    expect(tripGroupName({ title: null, stages }, word)).toBe('Tren');
  });
  it('skips a title that only says the route', () => {
    expect(tripGroupName({ title: 'Barcelona → Zaragoza', stages: [{ mode: 'train', depart_at: null }] }, word)).toBe('Tren');
  });
  it('is null with neither', () => {
    expect(tripGroupName({ title: null, stages: [] }, word)).toBeNull();
  });
  it('names the people by their first names', () => {
    expect(tripGroupHead('Tren', ['Anouk Vidal', 'Pau Serra'])).toBe('Tren · Anouk, Pau');
    expect(tripGroupHead('Furgo', [])).toBe('Furgo');
  });
});

describe('tripSpan (P6)', () => {
  it('runs from the first departure to the last arrival', () => {
    expect(
      tripSpan([
        { depart_at: '2026-11-28T09:55:00Z', arrive_at: '2026-11-28T11:25:00Z' },
        { depart_at: '2026-11-28T08:20:00Z', arrive_at: '2026-11-28T08:45:00Z' },
      ]),
    ).toEqual({ starts_at: '2026-11-28T08:20:00.000Z', ends_at: '2026-11-28T11:25:00.000Z' });
  });
  it('ends at the last departure without arrivals, and has no end with one hour', () => {
    expect(tripSpan([{ depart_at: '2026-11-28T08:00:00Z', arrive_at: null }])).toEqual({
      starts_at: '2026-11-28T08:00:00.000Z',
      ends_at: null,
    });
    expect(
      tripSpan([
        { depart_at: '2026-11-28T08:00:00Z', arrive_at: null },
        { depart_at: '2026-11-28T10:00:00Z', arrive_at: null },
      ])?.ends_at,
    ).toBe('2026-11-28T10:00:00.000Z');
  });
  it('is null without any hour', () => {
    expect(tripSpan([{ depart_at: null, arrive_at: '2026-11-28T08:00:00Z' }])).toBeNull();
  });
});

describe('tripSpanPatch (review 2 and 9)', () => {
  const madrid = (iso: string) => new Date(Date.parse(iso) + 3_600_000).toISOString().slice(0, 10);
  const leg = { depart_at: '2026-12-26T08:00:00Z', arrive_at: '2026-12-26T12:00:00Z' };
  it('leaves a trip over several days alone, all day or not', () => {
    expect(tripSpanPatch({ starts_at: '2026-12-26T00:00:00.000Z', ends_at: '2026-12-28T00:00:00.000Z', all_day: true }, [leg], null, madrid)).toBeNull();
    expect(tripSpanPatch({ starts_at: '2026-12-26T08:00:00Z', ends_at: '2026-12-28T18:00:00Z', all_day: false }, [leg], null, madrid)).toBeNull();
  });
  it('a one-day trip takes its legs hours', () => {
    expect(tripSpanPatch({ starts_at: '2026-12-26T00:00:00.000Z', ends_at: null, all_day: true }, [leg], null, madrid)).toEqual({
      starts_at: '2026-12-26T08:00:00.000Z',
      ends_at: '2026-12-26T12:00:00.000Z',
      all_day: false,
    });
  });
  it('nothing to do when it already says so', () => {
    expect(tripSpanPatch({ starts_at: '2026-12-26T08:00:00Z', ends_at: '2026-12-26T12:00:00Z', all_day: false }, [leg], null, madrid)).toBeNull();
  });
  it('losing its last timed leg makes it all day again, on its day (overnight legs included)', () => {
    expect(
      tripSpanPatch({ starts_at: '2026-12-26T08:00:00Z', ends_at: '2026-12-26T12:00:00Z', all_day: false }, [], [leg], madrid),
    ).toEqual({ starts_at: '2026-12-26T00:00:00.000Z', ends_at: null, all_day: true });
    const overnight = { depart_at: '2026-12-26T22:00:00.000Z', arrive_at: '2026-12-27T00:30:00.000Z' };
    expect(
      tripSpanPatch(
        { starts_at: '2026-12-26T22:00:00.000Z', ends_at: '2026-12-27T00:30:00.000Z', all_day: false },
        [leg],
        [overnight],
        madrid,
      ),
    ).toEqual({ starts_at: '2026-12-26T08:00:00.000Z', ends_at: '2026-12-26T12:00:00.000Z', all_day: false });
    // A trip timed by hand, whose legs never had hours, keeps its hours.
    expect(tripSpanPatch({ starts_at: '2026-12-26T08:00:00Z', ends_at: null, all_day: false }, [], [], madrid)).toBeNull();
  });
});

describe('arrivesDaysLater (review 5)', () => {
  it('a night train arrives a day later; a morning one the same day', () => {
    expect(arrivesDaysLater({ depart_at: '2026-12-26T22:00:00Z', arrive_at: '2026-12-27T06:00:00Z' }, 'Europe/Madrid')).toBe(1);
    expect(arrivesDaysLater({ depart_at: '2026-12-26T08:00:00Z', arrive_at: '2026-12-26T12:00:00Z' }, 'Europe/Madrid')).toBe(0);
  });
  it('reads each end in its own clock, and is 0 without both hours', () => {
    // Leaves 23h30 Madrid, lands 23h50 London the same day.
    expect(
      arrivesDaysLater({ depart_at: '2026-12-26T22:30:00Z', arrive_at: '2026-12-26T23:50:00Z', arrive_tz: 'Europe/London' }, 'Europe/Madrid'),
    ).toBe(0);
    expect(arrivesDaysLater({ depart_at: null, arrive_at: '2026-12-27T06:00:00Z' }, 'Europe/Madrid')).toBe(0);
  });
});

describe('primaryTripMode (review B3)', () => {
  it('the AVE is a train, not the metro to Sants nor the taxi after it', () => {
    expect(primaryTripMode([{ mode: 'metro' }, { mode: 'train' }, { mode: 'taxi' }])).toBe('train');
    expect(primaryTripMode([{ mode: 'taxi' }, { mode: 'train' }])).toBe('train');
  });
  it('a plane beats a train, a van is a car, nothing is null', () => {
    expect(primaryTripMode([{ mode: 'train' }, { mode: 'plane' }])).toBe('plane');
    expect(primaryTripMode([{ mode: 'car' }, { mode: 'walk' }])).toBe('car');
    expect(primaryTripMode([])).toBeNull();
  });
});
