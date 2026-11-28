/**
 * The pulse — NOW and NEXT for the shell rail.
 *
 * Two things these tests exist to stop. First, an invented hour: the pulse
 * may never print an end it does not have on file, so every «soft» case
 * below asserts `until === null` rather than midnight. Second, the word
 * «free» claimed off ignorance — the person axis drops only what it can
 * rule out, and the `unattributed` case is the one that proves it.
 *
 * Madrid in August is UTC+2, so 15h30 local is 13:30Z throughout.
 */

import { describe, expect, it, test } from 'vitest';
import { computePulse, performanceAttribution, upcoming } from './pulse';
import { agendaNow } from './day-agenda';
import { railNextShows } from './calm';
import { buildPersonAttribution } from './people';
import type { DateEvent, PerformanceEvent } from './month-events';

const TZ = 'Europe/Madrid';
const DAY = '2026-08-14';

function perf(over: Partial<PerformanceEvent> = {}): PerformanceEvent {
  return {
    id: 'p1',
    slug: 'p1',
    performed_at: DAY,
    status: 'confirmed',
    start_at: null,
    venue_name: 'Teatre Principal',
    city: null,
    country: null,
    line_id: null,
    project: null,
    venue: null,
    ...over,
  };
}

function date(over: Partial<DateEvent> = {}): DateEvent {
  return {
    id: 'd1',
    kind: 'rehearsal',
    status: 'confirmed',
    title: null,
    starts_at: `${DAY}T08:00:00Z`,
    ends_at: null,
    all_day: false,
    venue_name: null,
    city: null,
    project: null,
    venue: null,
    ...over,
  };
}

/** A full sheet: load-in 15h30, soundcheck 17h, show 20h, wrap 23h (local). */
const SHEET = perf({
  load_in_at: `${DAY}T13:30:00Z`,
  soundcheck_at: `${DAY}T15:00:00Z`,
  start_at: `${DAY}T18:00:00Z`,
  wrap_at: `${DAY}T21:00:00Z`,
});

const at = (z: string) => new Date(`${DAY}T${z}Z`);
// NOW is today's agenda (ADR-256): the rail reads it beside the pulse's NEXT.
const pulse = (input: Parameters<typeof computePulse>[0], now: Date) => ({ ...computePulse(input, now), now: agendaNow(input, now) });
const sheetAt = (z: string) =>
  pulse({ performances: [SHEET], dates: [], viewerTz: TZ }, at(z));

describe('now — the day is segments, not events', () => {
  test('before the first moment it is free, until that moment', () => {
    const { now } = sheetAt('06:22:00');
    expect(now.doing).toBeNull();
    expect(now.until?.at).toBe(`${DAY}T13:30:00.000Z`);
  });

  test('between two moments it says the earlier one, until the later', () => {
    const { now } = sheetAt('14:00:00');
    expect(now.doing?.word).toEqual({ of: 'step', key: 'load_in' });
    expect(now.until?.at).toBe(`${DAY}T15:00:00.000Z`);
  });

  test('until is its own end when real, as Hoy’s card says it: a later start inside is NEXT, not the end', () => {
    // A press call at 16h15 local (14:15Z) with no end, starting during the load-in.
    const press = date({ id: 'd-press', kind: 'press', starts_at: `${DAY}T14:15:00Z`, ends_at: `${DAY}T14:45:00Z` });
    const p = pulse({ performances: [SHEET], dates: [press], viewerTz: TZ }, at('14:00:00'));
    expect(p.now.doing?.word).toEqual({ of: 'step', key: 'load_in' });
    // Before: 14:15Z (the press call starting). Now: the load-in's own end.
    expect(p.now.until?.at).toBe(`${DAY}T15:00:00.000Z`);
  });

  test('a soft end still runs until the next thing starts', () => {
    const open = date({ id: 'd-open', kind: 'rehearsal', starts_at: `${DAY}T08:00:00Z`, ends_at: null });
    const later = date({ id: 'd-later', kind: 'press', starts_at: `${DAY}T11:00:00Z` });
    const p = pulse({ performances: [], dates: [open, later], viewerTz: TZ }, at('09:00:00'));
    expect(p.now.until?.at).toBe(`${DAY}T11:00:00.000Z`);
  });

  test('the last moment runs soft: what you are in, never an invented end', () => {
    const only = perf({ start_at: `${DAY}T18:00:00Z` });
    const { now } = pulse({ performances: [only], dates: [], viewerTz: TZ }, at('20:00:00'));
    expect(now.doing?.word).toEqual({ of: 'step', key: 'start' });
    expect(now.until).toBeNull();
  });

  test('after the sheet is out it is free again, and says nothing about the end', () => {
    const { now } = sheetAt('21:30:00');
    expect(now.doing).toBeNull();
    expect(now.until).toBeNull();
  });

  test('the boundary is dropped when it falls on another day', () => {
    // The only thing ahead starts tomorrow: today has no boundary left.
    const tomorrow = perf({ id: 'p2', performed_at: '2026-08-15', start_at: '2026-08-15T18:00:00Z' });
    const { now } = pulse({ performances: [tomorrow], dates: [], viewerTz: TZ }, at('06:22:00'));
    expect(now.doing).toBeNull();
    expect(now.until).toBeNull();
  });

  test('an all-day row IS the day, and the innermost thing wins', () => {
    const residency = date({
      id: 'r1',
      kind: 'residency',
      all_day: true,
      starts_at: `${DAY}T00:00:00Z`,
      ends_at: `${DAY}T00:00:00Z`,
    });
    const rehearsal = date({
      id: 'r2',
      starts_at: `${DAY}T08:00:00Z`,
      ends_at: `${DAY}T12:00:00Z`,
    });

    const early = pulse({ performances: [], dates: [residency, rehearsal], viewerTz: TZ }, at('05:00:00'));
    expect(early.now.doing?.word).toEqual({ of: 'kind', key: 'residency', label: null });
    expect(early.now.until?.at).toBe(`${DAY}T08:00:00.000Z`);

    const inside = pulse({ performances: [], dates: [residency, rehearsal], viewerTz: TZ }, at('09:00:00'));
    expect(inside.now.doing?.word).toEqual({ of: 'kind', key: 'rehearsal', label: null });
    expect(inside.now.until?.at).toBe(`${DAY}T12:00:00.000Z`);
  });

  test('a cancelled row is not a day', () => {
    const off = perf({ status: 'cancelled', start_at: `${DAY}T18:00:00Z` });
    const { now, next } = pulse({ performances: [off], dates: [], viewerTz: TZ }, at('19:00:00'));
    expect(now.doing).toBeNull();
    expect(next).toBeNull();
  });
});

describe('next — the first moment still ahead', () => {
  test('the call is the first moment on the sheet, whatever it is', () => {
    const { next } = sheetAt('06:22:00');
    expect(next?.at).toBe(`${DAY}T18:00:00Z`);
    expect(next?.call).toBe(`${DAY}T13:30:00Z`);
    expect(next?.today).toBe(true);
    expect((next?.ref.row as PerformanceEvent).venue_name).toBe('Teatre Principal');
  });

  test('a lone start time is a start, not a call', () => {
    const only = perf({ start_at: `${DAY}T18:00:00Z` });
    const { next } = pulse({ performances: [only], dates: [], viewerTz: TZ }, at('06:00:00'));
    expect(next?.call).toBeNull();
  });

  test('the gig you are loading in for is still what comes next', () => {
    const { now, next } = sheetAt('14:00:00');
    expect(now.doing?.word).toEqual({ of: 'step', key: 'load_in' });
    expect(next?.ref.id).toBe('p1');
    expect(next?.at).toBe(`${DAY}T18:00:00Z`);
  });

  test('an untimed gig today stays ahead until the day is out', () => {
    const untimed = perf({ start_at: null });
    const { next } = pulse({ performances: [untimed], dates: [], viewerTz: TZ }, at('19:00:00'));
    expect(next?.ref.id).toBe('p1');
    expect(next?.at).toBeNull();
    expect(next?.today).toBe(true);
  });

  test('an all-day row you are already inside is the NOW row, not the NEXT one', () => {
    const dayOff = date({ kind: 'day_off', all_day: true, starts_at: `${DAY}T00:00:00Z` });
    const { now, next } = pulse({ performances: [], dates: [dayOff], viewerTz: TZ }, at('09:00:00'));
    expect(now.doing?.word).toEqual({ of: 'kind', key: 'day_off', label: null });
    expect(next).toBeNull();
  });

  test('another day is named as another day', () => {
    const later = perf({ id: 'p9', performed_at: '2026-08-20', start_at: '2026-08-20T18:00:00Z' });
    const { next } = pulse({ performances: [later], dates: [], viewerTz: TZ }, at('06:22:00'));
    expect(next?.day).toBe('2026-08-20');
    expect(next?.today).toBe(false);
  });

  test('nothing ahead is null, not an empty shape', () => {
    expect(sheetAt('23:59:00').next).toBeNull();
  });
});

describe('whose day it is', () => {
  const ME = 'me';
  const OTHER = 'other';
  const PROJECT = { id: 'pr1', slug: 'pr', name: 'Project', workspace_id: 'w1' };

  const axisFor = (projectIds: string[]) =>
    buildPersonAttribution({
      pinnedPersonIds: [ME],
      team: [{ person_id: ME, workspace_id: 'w1', slug: 'me', full_name: 'Me', project_ids: projectIds }],
    });

  test('a roster that names somebody else drops the row', () => {
    const theirs = perf({
      project: PROJECT,
      start_at: `${DAY}T18:00:00Z`,
      person_ids: [OTHER],
    });
    const { now, next } = pulse(
      { performances: [theirs], dates: [], viewerTz: TZ, axis: axisFor(['pr1']) },
      at('06:00:00'),
    );
    expect(next).toBeNull();
    expect(now.until).toBeNull();
  });

  test('a roster that names you is a fact', () => {
    const mine = perf({ project: PROJECT, start_at: `${DAY}T18:00:00Z`, person_ids: [ME, OTHER] });
    const { next } = pulse(
      { performances: [mine], dates: [], viewerTz: TZ, axis: axisFor(['pr1']) },
      at('06:00:00'),
    );
    expect(next?.ref.attribution).toBe('explicit');
  });

  test('your project, nobody named: kept as the company\'s date, never claimed for you (ADR-147)', () => {
    const rehearsal = date({ project: PROJECT, starts_at: `${DAY}T10:00:00Z` });
    const { next } = pulse(
      { performances: [], dates: [rehearsal], viewerTz: TZ, axis: axisFor(['pr1']) },
      at('06:00:00'),
    );
    expect(next?.ref.attribution).toBe('unattributed');
  });

  test('your «voy» makes a date yours; your «no voy» takes it off', () => {
    const trip = (state: 'going' | 'not_going') =>
      date({ project: PROJECT, starts_at: `${DAY}T10:00:00Z`, commitments: [{ person_id: ME, state }] });
    const yes = pulse({ performances: [], dates: [trip('going')], viewerTz: TZ, axis: axisFor(['pr1']) }, at('06:00:00'));
    expect(yes.next?.ref.attribution).toBe('explicit');
    const no = pulse({ performances: [], dates: [trip('not_going')], viewerTz: TZ, axis: axisFor(['pr1']) }, at('06:00:00'));
    expect(no.next).toBeNull();
  });

  test('NOBODY on file is not «not yours» — the row survives, so «free» stays honest', () => {
    // The company has no cast anywhere: every row is unattributed. A filter
    // would drop them all and the rail would draw an empty evening on top of
    // a full one. This is the case that made the four-state verdict exist.
    const blind = perf({ project: PROJECT, start_at: `${DAY}T18:00:00Z` });
    const { next } = pulse(
      { performances: [blind], dates: [], viewerTz: TZ, axis: axisFor([]) },
      at('06:00:00'),
    );
    expect(next?.ref.id).toBe('p1');
    expect(next?.ref.attribution).toBe('unattributed');
  });

  test('an inactive axis speaks for the whole company, unmarked', () => {
    const theirs = perf({ project: PROJECT, start_at: `${DAY}T18:00:00Z`, person_ids: [OTHER] });
    const { next } = pulse(
      {
        performances: [theirs],
        dates: [],
        viewerTz: TZ,
        axis: buildPersonAttribution({ pinnedPersonIds: [], team: [] }),
      },
      at('06:00:00'),
    );
    expect(next?.ref.attribution).toBe('explicit');
  });

  test('a date of a project you are not on is not yours', () => {
    const rehearsal = date({ project: PROJECT, starts_at: `${DAY}T10:00:00Z` });
    const elsewhere = buildPersonAttribution({
      pinnedPersonIds: [ME],
      team: [
        { person_id: ME, workspace_id: 'w1', slug: 'me', full_name: 'Me', project_ids: ['pr2'] },
        { person_id: OTHER, workspace_id: 'w1', slug: 'other', full_name: 'Other', project_ids: ['pr1'] },
      ],
    });
    const { next } = pulse(
      { performances: [], dates: [rehearsal], viewerTz: TZ, axis: elsewhere },
      at('06:00:00'),
    );
    expect(next).toBeNull();
  });
});

describe('performanceAttribution (the Desk reads the rail rule)', () => {
  const row = { project: null, performed_at: '2026-10-17', person_ids: [], commitments: null };
  it('speaks for everyone without an active axis', () => {
    expect(performanceAttribution(row, null)).toBe('explicit');
    expect(performanceAttribution(row, { active: false, attribute: () => 'no' })).toBe('explicit');
  });
  it('asks the axis when it is active', () => {
    expect(performanceAttribution(row, { active: true, attribute: () => 'no' })).toBe('no');
  });
});

describe('next in calm (enmienda a ADR-096 § 5)', () => {
  const hold = perf({ id: 'h1', status: 'hold_1', start_at: `${DAY}T16:00:00Z` });
  const gig = perf({ id: 'g1', status: 'confirmed', start_at: `${DAY}T18:00:00Z` });
  const maybe = date({ id: 'd2', status: 'tentative', starts_at: `${DAY}T15:00:00Z` });
  const input = (calm: boolean) => ({
    performances: [hold, gig],
    dates: [maybe],
    viewerTz: TZ,
    nextKeeps: (ref: { family: Parameters<typeof railNextShows>[0] }) => railNextShows(ref.family, calm),
  });

  test('outside calm the nearest row is next, whatever its certainty', () => {
    expect(pulse(input(false), at('10:00:00')).next?.ref.id).toBe('d2');
  });

  test('in calm next skips the hold and the tentative date for the confirmed one', () => {
    expect(pulse(input(true), at('10:00:00')).next?.ref.id).toBe('g1');
  });

  test('in calm, nothing confirmed ahead is a dash, not an option', () => {
    const only = { ...input(true), performances: [hold] , dates: [] };
    expect(pulse(only, at('10:00:00')).next).toBeNull();
  });

  test('calm does not touch now: an option you are in is still what you are doing', () => {
    const inside = pulse({ ...input(true), dates: [] }, at('16:30:00'));
    expect(inside.now.doing?.ref.id).toBe('h1');
  });
});

describe('a trip is its stages, and the sheet knows doors and curfew (ADR-146)', () => {
  const trip = date({
    id: 't1',
    kind: 'travel_day',
    all_day: true,
    starts_at: `${DAY}T00:00:00Z`,
    stages: [
      {
        id: 's1',
        position: 1,
        mode: 'train',
        from_city: 'Barcelona',
        from_country: null,
        from_place: 'Sants',
        to_city: 'Girona',
        to_country: null,
        to_place: null,
        depart_at: `${DAY}T07:12:00Z`,
        arrive_at: `${DAY}T08:31:00Z`,
        depart_tz: null,
        arrive_tz: null,
        from_venue_id: null,
        to_venue_id: null,
        reference: 'K7Q2PX',
        notes: null,
      },
    ],
  });

  test('NEXT names the first departure, not an untimed «viaje»', () => {
    const p = pulse({ performances: [], dates: [trip], viewerTz: TZ }, at('06:30:00'));
    expect(p.next?.ref.id).toBe('t1');
    expect(p.next?.at).toBe(`${DAY}T07:12:00Z`);
  });

  test('NOW is the train while you are on it, until it arrives', () => {
    const p = pulse({ performances: [], dates: [trip], viewerTz: TZ }, at('07:40:00'));
    expect(p.now.doing?.word).toEqual({ of: 'stage', key: 'train' });
    expect(p.now.until?.at).toBe(`${DAY}T08:31:00.000Z`);
  });

  test('after the arrival you are free, as the card says it (ADR-256)', () => {
    const p = pulse({ performances: [], dates: [trip], viewerTz: TZ }, at('09:00:00'));
    expect(p.now.doing).toBeNull();
  });

  test('doors is a moment, curfew closes the sheet', () => {
    const show = perf({
      start_at: `${DAY}T18:30:00Z`,
      schedule: [
        { kind: 'doors', label: null, at: `${DAY}T18:00:00Z`, ends_at: null },
        { kind: 'start', label: null, at: `${DAY}T18:30:00Z`, ends_at: null },
        { kind: 'curfew', label: null, at: `${DAY}T21:30:00Z`, ends_at: null },
      ],
    });
    const atDoors = pulse({ performances: [show], dates: [], viewerTz: TZ }, at('18:10:00'));
    expect(atDoors.now.doing?.word).toEqual({ of: 'step', key: 'doors' });
    const after = pulse({ performances: [show], dates: [], viewerTz: TZ }, at('21:40:00'));
    expect(after.now.doing).toBeNull();
  });
});

describe('upcoming: NEXT again and again (ADR-149)', () => {
  // A busy day: the train at 7h, a rehearsal at noon, the show at 20h; then
  // a rehearsal in two days, a show in four and one in six.
  const train = date({ id: 'd-train', kind: 'travel_day', starts_at: `${DAY}T05:00:00Z` });
  const noon = date({ id: 'd-noon', starts_at: `${DAY}T10:00:00Z` });
  const show = perf({ id: 'p-show', start_at: `${DAY}T18:00:00Z` });
  const reh = date({ id: 'd-reh', starts_at: '2026-08-16T08:00:00Z' });
  const four = perf({ id: 'p-four', performed_at: '2026-08-18', start_at: '2026-08-18T18:00:00Z' });
  const six = perf({ id: 'p-six', performed_at: '2026-08-20', start_at: '2026-08-20T18:00:00Z' });
  const input = { performances: [six, show, four], dates: [reh, noon, train], viewerTz: TZ };

  test('upcoming is NEXT, again and again, in order', () => {
    const list = upcoming(input, at('04:00:00'), 10);
    expect(list.map((x) => x.ref.id)).toEqual(['d-train', 'd-noon', 'p-show', 'd-reh', 'p-four', 'p-six']);
    expect(upcoming(input, at('04:00:00'), 2)).toHaveLength(2);
    expect(list[0].ref.id).toBe(computePulse(input, at('04:00:00')).next?.ref.id);
  });

  test('upcoming keeps the caller’s own rule (calm)', () => {
    const list = upcoming({ ...input, nextKeeps: (ref) => ref.of === 'performance' }, at('04:00:00'), 10);
    expect(list.map((x) => x.ref.id)).toEqual(['p-show', 'p-four', 'p-six']);
  });

  // The list is built in one pass over the rows; this is what it must equal:
  // NEXT, then NEXT with that one gone, to the end.
  test('upcoming equals asking NEXT once per thing: ties, untimed rows, what is on now', () => {
    const untimed = perf({ id: 'p-untimed', start_at: null });
    const tieA = date({ id: 'd-tie-a', starts_at: `${DAY}T10:00:00Z` });
    const tieB = perf({ id: 'p-tie-b', start_at: `${DAY}T10:00:00Z` });
    const past = date({ id: 'd-past', starts_at: `${DAY}T01:00:00Z`, ends_at: `${DAY}T02:00:00Z` });
    const allDay = date({ id: 'd-all-day', starts_at: `${DAY}T00:00:00Z`, all_day: true });
    const busy = {
      performances: [six, untimed, show, tieB, four],
      dates: [reh, allDay, noon, tieA, past, train],
      viewerTz: TZ,
    };
    for (const hour of ['04:00:00', '10:00:00', '11:30:00', '21:00:00']) {
      const now = at(hour);
      const reference: string[] = [];
      for (;;) {
        const next = computePulse({ ...busy, nextKeeps: (ref) => !reference.includes(ref.id) }, now).next;
        if (!next) break;
        reference.push(next.ref.id);
      }
      expect(upcoming(busy, now, 300).map((x) => x.ref.id)).toEqual(reference);
      expect(upcoming(busy, now, 3).map((x) => x.ref.id)).toEqual(reference.slice(0, 3));
    }
  });
});
