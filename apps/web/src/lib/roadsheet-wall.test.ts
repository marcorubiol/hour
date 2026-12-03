import { describe, expect, it } from 'vitest';
import { roadsheetDay, type RoadsheetDayPoint } from './roadsheet-day';
import { formatClock } from './datetime';
import { glueUnits, isWall, sheetLinksLive, msToNextMinute, publicSheetPath, WALL_REFRESH_MS, wallMode, wallRefetch, wallDay, wallLinkGone, wallPast, wallPoints, wallRows, wallView } from './roadsheet-wall';
import type { Roadsheet, RoadsheetTrip } from './roadsheet';

const TZ = 'Europe/Madrid';

/** A show day in Valencia, on the venue's clock (UTC+1 in December). */
const moments = [
  { kind: 'load_in', label: null, at: '2026-12-05T09:00:00Z', ends_at: null },
  { kind: 'lunch', label: null, at: '2026-12-05T13:00:00Z', ends_at: '2026-12-05T14:00:00Z' },
  { kind: 'soundcheck', label: null, at: '2026-12-05T16:30:00Z', ends_at: null },
  { kind: null, label: 'Calentamiento', at: '2026-12-05T17:30:00Z', ends_at: null },
  { kind: 'start', label: null, at: '2026-12-05T19:00:00Z', ends_at: '2026-12-05T20:05:00Z' },
  { kind: 'loadout', label: null, at: '2026-12-05T20:30:00Z', ends_at: null },
  { kind: 'dinner', label: null, at: '2026-12-05T21:30:00Z', ends_at: null },
];

type Moment = { kind: string | null; label: string | null; at: string; ends_at: string | null };

function day(list: readonly Moment[] = moments, travel: RoadsheetTrip[] = []): RoadsheetDayPoint[] {
  const sheet = {
    schedule: { load_in_at: null, soundcheck_at: null, start_at: null, loadout_at: null, wrap_at: null, moments: list },
    travel,
  } as Pick<Roadsheet, 'schedule' | 'travel'>;
  return roadsheetDay(sheet);
}

const at = (iso: string) => new Date(iso);

describe('wallView: past, under way, next and its countdown', () => {
  it('17h40: the soundcheck is under way, the warm-up is next in 50 min', () => {
    const v = wallView(day(), at('2026-12-05T16:40:00Z'), TZ);
    expect(v).toEqual({ started: 3, live: [2], current: 2, next: 3, minutes: 50 });
  });

  it('20h55: in the show (written end 21h05), the load-out in 35 min', () => {
    const v = wallView(day(), at('2026-12-05T19:55:00Z'), TZ);
    expect(v).toEqual({ started: 5, live: [4], current: 4, next: 5, minutes: 35 });
  });

  it('a written end that has come: nothing under way until the next point', () => {
    const v = wallView(day(), at('2026-12-05T13:30:00Z'), TZ);
    expect(v.current).toBe(1);
    const after = wallView(day(), at('2026-12-05T14:10:00Z'), TZ);
    expect(after).toEqual({ started: 2, live: [], current: null, next: 2, minutes: 140 });
  });

  it('the countdown rounds up: never «0 min» before it happens', () => {
    const v = wallView(day(), at('2026-12-05T17:29:30Z'), TZ);
    expect(v.next).toBe(3);
    expect(v.minutes).toBe(1);
  });

  it('the last point without an end runs to the day end, then all is past', () => {
    const late = wallView(day(), at('2026-12-05T22:40:00Z'), TZ);
    expect(late).toEqual({ started: 7, live: [6], current: 6, next: null, minutes: null });
    const nextDay = wallView(day(), at('2026-12-06T09:00:00Z'), TZ);
    expect(nextDay).toEqual({ started: 7, live: [], current: null, next: null, minutes: null });
  });

  it('a wrap or a curfew is an instant, never under way', () => {
    const list = [...moments, { kind: 'wrap', label: null, at: '2026-12-05T22:30:00Z', ends_at: null }];
    const v = wallView(day(list), at('2026-12-05T22:40:00Z'), TZ);
    expect(v).toEqual({ started: 8, live: [], current: null, next: null, minutes: null });
  });

  it('days before: nothing past, the first point next, no countdown', () => {
    const v = wallView(day(), at('2026-12-02T10:00:00Z'), TZ);
    expect(v).toEqual({ started: 0, live: [], current: null, next: 0, minutes: null });
  });

  it('the morning of the day: the first point next, with its countdown', () => {
    const v = wallView(day(), at('2026-12-05T07:15:00Z'), TZ);
    expect(v).toEqual({ started: 0, live: [], current: null, next: 0, minutes: 105 });
  });

  it('a trip stage is under way until its arrival', () => {
    const trip: RoadsheetTrip = {
      id: 't1',
      title: null,
      starts_at: '2026-12-05T07:00:00Z',
      all_day: false,
      origin_city: 'Barcelona',
      destination_city: 'València',
      tz: TZ,
      stages: [
        {
          mode: 'train',
          from_city: 'Barcelona',
          from_place: null,
          to_city: 'València',
          to_place: null,
          depart_at: '2026-12-05T07:00:00Z',
          arrive_at: '2026-12-05T08:00:00Z',
          depart_tz: TZ,
          arrive_tz: null,
          driver_person_id: null,
          driver_name: null,
          reference: null,
        },
      ],
      going: [],
    };
    const points = day(moments, [trip]);
    expect(wallView(points, at('2026-12-05T07:30:00Z'), TZ)).toEqual({ started: 1, live: [0], current: 0, next: 1, minutes: 90 });
    expect(wallView(points, at('2026-12-05T08:20:00Z'), TZ).current).toBeNull();
  });

  it('an empty day says nothing', () => {
    expect(wallView([], at('2026-12-05T10:00:00Z'), TZ)).toEqual({ started: 0, live: [], current: null, next: null, minutes: null });
  });
});

describe('wallPoints: from the show day on', () => {
  it('leaves the trip of the day before on the sheet, keeps the night past midnight', () => {
    const before: RoadsheetTrip = {
      id: 't0',
      title: null,
      starts_at: '2026-12-04T09:00:00Z',
      all_day: false,
      origin_city: 'Barcelona',
      destination_city: 'València',
      tz: TZ,
      stages: [
        {
          mode: 'train',
          from_city: 'Barcelona',
          from_place: null,
          to_city: 'València',
          to_place: null,
          depart_at: '2026-12-04T09:00:00Z',
          arrive_at: '2026-12-04T12:00:00Z',
          depart_tz: TZ,
          arrive_tz: null,
          driver_person_id: null,
          driver_name: null,
          reference: null,
        },
      ],
      going: [],
    };
    const late = [...moments, { kind: 'wrap', label: null, at: '2026-12-05T23:30:00Z', ends_at: null }];
    const points = wallPoints(day(late, [before]), '2026-12-05', TZ);
    expect(points.map((p) => p.at)).toEqual(late.map((m) => m.at));
  });
});

describe('isWall: the shared link'
, () => {
  it('opens with ?pared=1 and nothing else', () => {
    expect(isWall(new URLSearchParams('pared=1'))).toBe(true);
    expect(isWall(new URLSearchParams('pared=0'))).toBe(false);
    expect(isWall(new URLSearchParams(''))).toBe(false);
  });
});

/** A one-stage trip leaving at `depart` (arriving at `arrive`), its departure on `tz`'s clock. */
function trip(depart: string, arrive: string | null, tz = TZ): RoadsheetTrip {
  return {
    id: `t-${depart}`,
    title: null,
    starts_at: depart,
    all_day: false,
    origin_city: 'València',
    destination_city: 'Barcelona',
    tz,
    stages: [
      {
        mode: 'train',
        from_city: 'València',
        from_place: null,
        to_city: 'Barcelona',
        to_place: null,
        depart_at: depart,
        arrive_at: arrive,
        depart_tz: tz,
        arrive_tz: null,
        driver_person_id: null,
        driver_name: null,
        reference: null,
      },
    ],
    going: [],
  };
}

describe('review of 214: what the first pass got wrong', () => {
  it('1 · a dinner without an end is not «Ahora» the morning after, even with a trip tomorrow', () => {
    const points = day(moments, [trip('2026-12-06T08:00:00Z', '2026-12-06T11:00:00Z')]);
    const dinner = 6;
    expect(wallView(points, at('2026-12-05T22:00:00Z'), TZ, '2026-12-05').current).toBe(dinner);
    expect(wallView(points, at('2026-12-06T03:59:00Z'), TZ, '2026-12-05').current).toBe(dinner);
    // 5h on the venue's clock: the night is over.
    expect(wallView(points, at('2026-12-06T04:01:00Z'), TZ, '2026-12-05').current).toBeNull();
    // 7h: nothing under way, the train is next.
    const seven = wallView(points, at('2026-12-06T06:00:00Z'), TZ, '2026-12-05');
    expect(seven).toEqual({ started: 7, live: [], current: null, next: 7, minutes: 120 });
  });

  it('4 · a show from 23h to 0h30 is still under way at 0h10', () => {
    const list = [
      { kind: 'load_in', label: null, at: '2026-12-05T17:00:00Z', ends_at: null },
      { kind: 'start', label: null, at: '2026-12-05T22:00:00Z', ends_at: '2026-12-05T23:30:00Z' },
    ];
    const v = wallView(day(list), at('2026-12-05T23:10:00Z'), TZ, '2026-12-05');
    expect(v).toEqual({ started: 2, live: [1], current: 1, next: null, minutes: null });
    // The sheet's «now» line says the same: still that night, after the last point.
    expect(wallPast(v, 0)).toBe(true);
  });

  it('4 · a show at 0h30 the night after counts down from 23h30', () => {
    const list = [{ kind: 'start', label: null, at: '2026-12-05T23:30:00Z', ends_at: null }];
    const v = wallView(day(list), at('2026-12-05T22:30:00Z'), TZ, '2026-12-05');
    expect(v).toEqual({ started: 0, live: [], current: null, next: 0, minutes: 60 });
  });

  it('4 · the show day opens the window even when the first point is the morning after', () => {
    const list = [{ kind: 'load_in', label: null, at: '2026-12-06T08:00:00Z', ends_at: null }];
    const eve = wallView(day(list), at('2026-12-05T20:00:00Z'), TZ, '2026-12-05');
    expect(eve.minutes).toBe(720);
    // Without the show day, the first point's day is the screen's.
    expect(wallView(day(list), at('2026-12-05T20:00:00Z'), TZ).minutes).toBeNull();
  });

  it('13 · two points at the same hour are both under way', () => {
    const list = [
      { kind: null, label: 'Vestuario', at: '2026-12-05T17:00:00Z', ends_at: null },
      { kind: null, label: 'Maquillaje', at: '2026-12-05T17:00:00Z', ends_at: null },
      { kind: 'start', label: null, at: '2026-12-05T18:00:00Z', ends_at: null },
    ];
    const v = wallView(day(list), at('2026-12-05T17:10:00Z'), TZ, '2026-12-05');
    expect(v.live).toEqual([0, 1]);
    expect(v.current).toBe(1);
    expect(wallPast(v, 0)).toBe(false);
  });

  it('13 · a point inside a lunch with an end does not dim the lunch', () => {
    const list = [
      { kind: 'lunch', label: null, at: '2026-12-05T13:00:00Z', ends_at: '2026-12-05T14:00:00Z' },
      { kind: null, label: 'Prensa', at: '2026-12-05T13:30:00Z', ends_at: null },
      { kind: 'soundcheck', label: null, at: '2026-12-05T16:00:00Z', ends_at: null },
    ];
    const v = wallView(day(list), at('2026-12-05T13:45:00Z'), TZ, '2026-12-05');
    expect(v.live).toEqual([0, 1]);
    const after = wallView(day(list), at('2026-12-05T14:15:00Z'), TZ, '2026-12-05');
    expect(after.live).toEqual([1]);
    expect(wallPast(after, 0)).toBe(true);
  });

  it('10 · the day is filtered on the venue clock, not the stage own zone', () => {
    // 23h30 in London on the 4th is 0h30 in Madrid on the 5th: the show's day.
    const night = trip('2026-12-04T23:30:00Z', null, 'Europe/London');
    const points = wallPoints(day(moments, [night]), '2026-12-05', TZ);
    expect(points[0]!.of).toBe('stage');
    expect(points).toHaveLength(moments.length + 1);
  });

  it('12 · the door and the screen count the same points', () => {
    const before = trip('2026-12-04T09:00:00Z', '2026-12-04T12:00:00Z');
    const onlyEve = { performed_at: '2026-12-05', schedule: null, travel: [before] } as unknown as Roadsheet;
    expect(wallDay(onlyEve, TZ)).toEqual([]);
    const full = {
      performed_at: '2026-12-05',
      schedule: { load_in_at: null, soundcheck_at: null, start_at: null, loadout_at: null, wrap_at: null, moments },
      travel: [before],
    } as unknown as Roadsheet;
    expect(wallDay(full, TZ)).toHaveLength(moments.length);
  });
});

describe('wallRows: what has gone by folds, all but its last', () => {
  it('20h55: the warm-up is the context, the show under way, the rest to come', () => {
    const v = wallView(day(), at('2026-12-05T19:55:00Z'), TZ, '2026-12-05');
    expect(wallRows(v, moments.length)).toEqual({ shown: [3, 4, 5, 6], folded: 3 });
  });

  it('nothing started: every row shows', () => {
    const v = wallView(day(), at('2026-12-05T07:00:00Z'), TZ, '2026-12-05');
    expect(wallRows(v, moments.length)).toEqual({ shown: [0, 1, 2, 3, 4, 5, 6], folded: 0 });
  });

  it('a live point before a past one stays', () => {
    const list = [
      { kind: 'lunch', label: null, at: '2026-12-05T13:00:00Z', ends_at: '2026-12-05T15:00:00Z' },
      { kind: null, label: 'Prensa', at: '2026-12-05T13:30:00Z', ends_at: '2026-12-05T13:45:00Z' },
      { kind: 'soundcheck', label: null, at: '2026-12-05T16:00:00Z', ends_at: null },
    ];
    const v = wallView(day(list), at('2026-12-05T14:00:00Z'), TZ, '2026-12-05');
    expect(wallRows(v, list.length)).toEqual({ shown: [0, 1, 2], folded: 0 });
  });

  it('the day over: only its last point stays', () => {
    const v = wallView(day(), at('2026-12-06T09:00:00Z'), TZ, '2026-12-05');
    expect(wallRows(v, moments.length)).toEqual({ shown: [6], folded: 6 });
  });
});

describe('msToNextMinute: the clock ticks on the minute', () => {
  it('lands on the next :00', () => {
    expect(msToNextMinute(at('2026-12-05T10:00:45.250Z'))).toBe(14_750);
    expect(msToNextMinute(at('2026-12-05T10:00:00.000Z'))).toBe(60_000);
  });
});

describe('wallLinkGone: a withdrawn link, not a failed read (review 3)', () => {
  it('404, 403 and 410 say the link is gone; a 500 or the network do not', () => {
    expect(wallLinkGone({ status: 404 })).toBe(true);
    expect(wallLinkGone({ status: 403 })).toBe(true);
    expect(wallLinkGone({ status: 410 })).toBe(true);
    expect(wallLinkGone({ status: 500 })).toBe(false);
    expect(wallLinkGone(new TypeError('Failed to fetch'))).toBe(false);
    expect(wallLinkGone(null)).toBe(false);
  });
});

describe('glueUnits: a figure stays with its unit (review 11)', () => {
  it('only between a figure and what follows it', () => {
    expect(glueUnits('en 1 h 20 min')).toBe('en 1\u00a0h 20\u00a0min');
    expect(glueUnits("d'aquí a 50 min")).toBe("d'aquí a 50\u00a0min");
    expect(glueUnits('dans 2 h')).toBe('dans 2\u00a0h');
  });
});

describe('the clock reads the venue zone (review 6)', () => {
  it('«HH:mm» on the zone given, not the device', () => {
    const t = at('2026-12-05T23:10:00Z');
    expect(formatClock(t, 'es-ES', TZ)).toBe('00:10');
    expect(formatClock(t, 'es-ES', 'America/New_York')).toBe('18:10');
  });
});

describe('wallMode: which links show the screen (review 14, ADR-329)', () => {
  it('the screen own link is always the screen, with or without ?pared=1', () => {
    expect(wallMode('wall', false, false)).toBe('own');
    expect(wallMode('wall', false, true)).toBe('own');
  });
  it('a role link opens it with ?pared=1, and only then', () => {
    expect(wallMode('tech_manager', false, true)).toBe('from-sheet');
    expect(wallMode('venue', false, false)).toBeNull();
  });
  it('a personal link never', () => {
    expect(wallMode('performer', true, true)).toBeNull();
  });
});

describe('publicSheetPath: the address a link is shared at', () => {
  it('the screen link carries ?pared=1, the others do not', () => {
    expect(publicSheetPath('abc', 'wall')).toBe('/public/roadsheet/abc?pared=1');
    expect(publicSheetPath('abc', 'venue')).toBe('/public/roadsheet/abc');
  });
});

describe('wallRefetch: how often the public sheet reads again (review v2 2 and 8)', () => {
  const state = (role: string, opts: { holder?: unknown; error?: unknown } = {}) => ({
    state: { data: { roadsheet: { role }, holder: opts.holder ?? null }, error: opts.error ?? null },
  });
  it('every two minutes as the screen, never as a sheet in a hand', () => {
    expect(wallRefetch(true)(state('tech_manager'))).toBe(WALL_REFRESH_MS);
    expect(wallRefetch(false)(state('tech_manager'))).toBe(false);
    expect(wallRefetch(false)(state('wall'))).toBe(WALL_REFRESH_MS);
    expect(wallRefetch(true)(state('performer', { holder: { name: '' } }))).toBe(false);
  });
  it('the address is an input of the options: the sheet and the screen get different ones', () => {
    // The page builds the options with `isWall(page.url.searchParams)`, so
    // going to `?pared=1` hands TanStack a new callback (review v2 2).
    const sheet = wallRefetch(false);
    const screen = wallRefetch(true);
    expect(sheet(state('venue'))).not.toBe(screen(state('venue')));
  });
  it('stops once the link is gone, and before there is an answer', () => {
    expect(wallRefetch(true)(state('wall', { error: { status: 404 } }))).toBe(false);
    expect(wallRefetch(true)(state('wall', { error: { status: 410 } }))).toBe(false);
    expect(wallRefetch(true)({ state: {} })).toBe(false);
  });
  it('a failed read that is not the link (no network) keeps trying', () => {
    expect(wallRefetch(true)(state('wall', { error: new TypeError('Failed to fetch') }))).toBe(WALL_REFRESH_MS);
  });
});

describe('sheetLinksLive: the links that share the sheet (review v2 3)', () => {
  const now = new Date('2026-12-03T12:00:00Z');
  it('the screen link does not count, nor an expired one', () => {
    expect(sheetLinksLive([{ role: 'wall', expires_at: null }], now)).toBe(0);
    expect(
      sheetLinksLive(
        [
          { role: 'tech_manager', expires_at: '2026-12-31T00:00:00Z' },
          { role: 'venue', expires_at: '2026-12-01T00:00:00Z' },
          { role: 'wall', expires_at: '2026-12-31T00:00:00Z' },
          { expires_at: null },
        ],
        now,
      ),
    ).toBe(2);
  });
});
