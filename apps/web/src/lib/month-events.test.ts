/**
 * The run sheet adapter (`_tasks.md § 25`, ADR-090).
 *
 * These tests pin the SEAM, not the five columns. When `schedule_slot` lands
 * and the moments become rows with free labels, `runSheetSteps` is the only
 * thing that changes — and if these still pass, nothing that draws a day
 * noticed. That is the entire point of the adapter existing before the UI.
 */

import { describe, expect, test } from 'vitest';
import {
  plannerConflicts,
  runSheetSteps,
  perfInstant,
  performanceSlip,
  perfWorkspaceId,
  dateSlip,
  dateSpanDays,
  expandDateSpans,
  spanSourceId,
  type PerformanceEvent,
  type DateEvent,
} from './month-events';

function perf(over: Partial<PerformanceEvent> = {}): PerformanceEvent {
  return {
    id: 'p1',
    slug: 'p1',
    performed_at: '2026-07-31',
    status: 'confirmed',
    start_at: null,
    venue_name: null,
    city: null,
    country: null,
    line_id: null,
    project: null,
    venue: null,
    ...over,
  };
}

describe('runSheetSteps', () => {
  test('returns the five moments in the running order, not the object order', () => {
    const steps = runSheetSteps(
      perf({
        // deliberately scrambled: the adapter owns the order
        wrap_at: '2026-07-31T23:30:00Z',
        start_at: '2026-07-31T20:00:00Z',
        load_in_at: '2026-07-31T14:00:00Z',
        loadout_at: '2026-07-31T22:00:00Z',
        soundcheck_at: '2026-07-31T17:00:00Z',
      }),
    );
    expect(steps.map((s) => s.key)).toEqual([
      'load_in',
      'soundcheck',
      'start',
      'loadout',
      'wrap',
    ]);
  });

  test('skips what nobody filled in — a gap is not an empty row', () => {
    const steps = runSheetSteps(
      perf({ load_in_at: '2026-07-31T14:00:00Z', start_at: '2026-07-31T20:00:00Z' }),
    );
    expect(steps).toEqual([
      { key: 'load_in', at: '2026-07-31T14:00:00Z' },
      { key: 'start', at: '2026-07-31T20:00:00Z' },
    ]);
  });

  test('a performance with no times at all is an empty list, never a null', () => {
    expect(runSheetSteps(perf())).toEqual([]);
  });

  test('absent columns and null columns read the same', () => {
    // Rows fetched by a feed that does not SELECT them arrive as undefined;
    // rows that were never filled arrive as null. Neither is a moment.
    expect(runSheetSteps(perf({ soundcheck_at: null, wrap_at: undefined }))).toEqual([]);
  });

  test('the key is a vocabulary, not a label — nothing here is printable', () => {
    const steps = runSheetSteps(perf({ soundcheck_at: '2026-07-31T17:00:00Z' }));
    expect(steps[0].key).toBe('soundcheck');
    // If this ever reads "Soundcheck", i18n has been bypassed.
    expect(steps[0].key).not.toMatch(/[A-Z]/);
  });
});

describe('perfInstant (unchanged by the adapter)', () => {
  test('prefers load-in, falls back to start', () => {
    expect(perfInstant(perf({ load_in_at: 'a', start_at: 'b' }))).toBe('a');
    expect(perfInstant(perf({ start_at: 'b' }))).toBe('b');
    expect(perfInstant(perf())).toBeNull();
  });
});

/**
 * The slip normaliser (ADR-095 §0).
 *
 * These pin the LAWS, not the fields. The design's argument is that four
 * drawings render one object, so the moment a second implementation of "what
 * is a slip" appears, the month and the board start drifting — which is
 * exactly the history this normaliser exists to end.
 */
const CTX = {
  workspaceSlug: 'fallback',
  workspaceSlugById: new Map([['ws1', 'muk-cia']]),
  workspaceTzById: new Map([['ws1', 'Europe/Madrid']]),
  viewerTz: 'Europe/Madrid',
  kindLabel: (k: string) => k.replace(/_/g, ' '),
  // Deterministic stand-in: a real wall time, secondary only when the two
  // zones differ — the real `dualTime` law, without Intl in a test.
  //
  // THE ZONE IS RECORDED, NOT SMUGGLED THROUGH THE OUTPUT. It used to ride
  // inside `primary` as `20:00@Europe/Madrid`, which worked only while
  // nothing downstream touched the string — and the moment `hourMark` turned
  // it into the Planner's clock, `20:00@Europe/Madrid` became `20h` and the
  // zone the test existed to check was silently gone. A stub that has to
  // survive its consumer's formatting is testing the formatter.
  dualTime: (at: string, tz: string | null, viewerTz: string) => {
    tzCalls.push(tz);
    return {
      primary: at.slice(11, 16),
      secondary: tz && tz !== viewerTz ? at.slice(11, 16) : null,
    };
  },
};
/** Every zone `dualTime` was called with, in order. Reset per test. */
const tzCalls: (string | null)[] = [];

const PROJ = { id: 'p1', slug: 'mamemi', name: 'MaMeMi', workspace_id: 'ws1' };

function gig(over: Partial<PerformanceEvent> = {}): PerformanceEvent {
  return {
    id: 'perf1',
    slug: 'terrassa-18',
    performed_at: '2026-07-18',
    status: 'confirmed',
    start_at: '2026-07-18T20:00:00Z',
    venue_name: null,
    city: null,
    country: null,
    line_id: null,
    project: PROJ,
    venue: null,
    ...over,
  };
}

function dateRow(over: Partial<DateEvent> = {}): DateEvent {
  return {
    id: 'd1',
    kind: 'rehearsal',
    status: 'confirmed',
    title: null,
    starts_at: '2026-07-18T10:00:00Z',
    all_day: false,
    venue_name: null,
    city: null,
    project: PROJ,
    venue: null,
    ...over,
  };
}

describe('performanceSlip', () => {
  test('a slip never prints the same place twice', () => {
    // The name already fell back to the city, so the city line is suppressed.
    const s = performanceSlip(gig({ city: 'Terrassa' }), CTX);
    expect(s.name).toBe('Terrassa');
    expect(s.city).toBeNull();
  });

  test('the name falls back venue → venue_name → city → project', () => {
    expect(performanceSlip(gig({ venue: { name: 'L’Atlàntida', city: null, timezone: null } }), CTX).name)
      .toBe('L’Atlàntida');
    expect(performanceSlip(gig({ venue_name: 'Antic Teatre' }), CTX).name).toBe('Antic Teatre');
    expect(performanceSlip(gig({ city: 'Olot' }), CTX).name).toBe('Olot');
    expect(performanceSlip(gig(), CTX).name).toBe('MaMeMi');
  });

  test('a venue-less gig reads its home space clock, never the browser’s', () => {
    // The zone its times were ENTERED in. Silently using the reader's would
    // move the gig by an hour and nothing on screen would say so.
    tzCalls.length = 0;
    performanceSlip(gig(), CTX);
    expect(tzCalls).toEqual(['Europe/Madrid']);
  });

  test('the hour is the Planner’s clock, not a wire format', () => {
    // `20:00` reads as a precise instant and costs five characters in the
    // tightest text in the app; nine gigs in ten are called at a round hour.
    expect(performanceSlip(gig(), CTX).time?.primary).toBe('20h');
  });

  test('the second clock appears only when the two disagree — and it is a gloss', () => {
    const away = performanceSlip(
      gig({ venue: { name: 'Cafe OTO', city: 'London', country: 'gb', timezone: 'Europe/London' } }),
      CTX,
    );
    expect(away.time?.secondary).not.toBeNull();
    expect(performanceSlip(gig(), CTX).time?.secondary).toBeNull();
  });

  test('country is upper-cased ISO-2, and the DRAWING decides whether to print it', () => {
    const s = performanceSlip(
      gig({ venue: { name: 'Cafe OTO', city: 'London', country: 'gb', timezone: null } }),
      CTX,
    );
    expect(s.country).toBe('GB');
  });

  test('cancelled normalises to released — the certainty, not the status', () => {
    expect(performanceSlip(gig({ status: 'cancelled' }), CTX).cert).toBe('released');
    expect(performanceSlip(gig({ status: 'hold_2' }), CTX).cert).toBe('hold');
    expect(performanceSlip(gig(), CTX).cert).toBe('confirmed');
  });

  test('a gig with no hour has no time at all — never a dash', () => {
    // A hold is a date somebody ASKED for, so most arrive without an hour.
    // The absence is a fact; drawing `—` reads as an hour that failed to print.
    expect(performanceSlip(gig({ start_at: null, status: 'hold' }), CTX).time).toBeNull();
  });

  test('href resolves through the workspace slug map, and is null without a slug', () => {
    expect(performanceSlip(gig(), CTX).href).toBe('/app/muk-cia/performance/terrassa-18');
    expect(performanceSlip(gig({ slug: null }), CTX).href).toBeNull();
  });

  test('read through a bolo (no project): the row says the space, and the slip still opens', () => {
    // A guest of a bolo reads the performance and not its project (RLS).
    const guest = gig({ project: null, workspace_id: 'ws1' });
    expect(perfWorkspaceId(guest)).toBe('ws1');
    expect(performanceSlip(guest, CTX).href).toBe('/app/muk-cia/performance/terrassa-18');
    // Neither the project nor the row: nowhere to go.
    expect(performanceSlip(gig({ project: null, workspace_id: null }), CTX).href).toBeNull();
  });

  test('the project, when there is one, says the space', () => {
    expect(perfWorkspaceId(gig({ workspace_id: 'other' }))).toBe('ws1');
  });
});

describe('dateSlip', () => {
  test('every kind survives verbatim — no translation table in the model', () => {
    expect(dateSlip(dateRow({ kind: 'travel_day' }), CTX).kind).toBe('travel_day');
    expect(dateSlip(dateRow({ kind: 'day_off' }), CTX).kind).toBe('day_off');
  });

  test('an all-day row has no clock', () => {
    expect(dateSlip(dateRow({ all_day: true }), CTX).time).toBeNull();
  });

  test('a date names itself by title, then venue, then city, then its kind', () => {
    expect(dateSlip(dateRow({ title: 'Assaig general' }), CTX).name).toBe('Assaig general');
    expect(dateSlip(dateRow({ venue_name: 'La Caldera' }), CTX).name).toBe('La Caldera');
    expect(dateSlip(dateRow({ city: 'Salt' }), CTX).name).toBe('Salt');
    expect(dateSlip(dateRow(), CTX).name).toBe('rehearsal');
  });

  test('a cancelled date is released too — one vocabulary, both primitives', () => {
    // If these two ever disagree the month draws two grammars on one sheet.
    expect(dateSlip(dateRow({ status: 'cancelled' }), CTX).cert).toBe('released');
    expect(dateSlip(dateRow({ status: 'tentative' }), CTX).cert).toBe('hold');
  });

  test('a date has no page of its own yet, so it carries no href', () => {
    expect(dateSlip(dateRow(), CTX).href).toBeNull();
  });

  describe('a trip is named by its ends (ADR-089, ADR-257)', () => {
    const trip = (over: Partial<DateEvent> = {}) => dateRow({ kind: 'travel_day', ...over });

    test('origin → destination is the name, and the title goes under it', () => {
      const s = dateSlip(
        trip({ origin_city: 'Barcelona', destination_city: 'Zaragoza', city: 'Zaragoza', title: "Furgoneta amb l'escenografia" }),
        CTX,
      );
      expect(s.name).toBe('Barcelona → Zaragoza');
      expect(s.lead).toBeNull();
      expect(s.subtitle).toBe("Furgoneta amb l'escenografia");
      // The ends are the name, so no place is printed again as a city.
      expect(s.city).toBeNull();
      expect(s.title).toContain("Barcelona → Zaragoza · Furgoneta amb l'escenografia");
    });

    test('a title that is itself a route never becomes the name (Marco: «a Zaragoza → Barcelona»)', () => {
      const s = dateSlip(trip({ origin_city: 'Zaragoza', destination_city: 'Barcelona', title: 'Barcelona → Zaragoza' }), CTX);
      expect(s.name).toBe('Zaragoza → Barcelona');
      expect(s.subtitle).toBe('Barcelona → Zaragoza');
    });

    test('a title that only repeats the route is not printed under it', () => {
      const s = dateSlip(trip({ origin_city: 'Zaragoza', destination_city: 'Barcelona', title: 'Zaragoza -> barcelona' }), CTX);
      expect(s.name).toBe('Zaragoza → Barcelona');
      expect(s.subtitle).toBeNull();
    });

    test('a written origin wins over the deduced one', () => {
      const ctx = { ...CTX, originOf: () => 'Girona' };
      expect(dateSlip(trip({ origin_city: 'Barcelona', destination_city: 'Sevilla' }), ctx).name).toBe('Barcelona → Sevilla');
    });

    test('an old trip still reads its city and deduces where it left from', () => {
      const ctx = { ...CTX, originOf: () => 'Girona' };
      expect(dateSlip(trip({ city: 'Sevilla', travel_direction: 'outbound' }), ctx).name).toBe('Girona → Sevilla');
    });

    test('with only where it goes: «to Sevilla», the title under it', () => {
      const s = dateSlip(trip({ destination_city: 'Sevilla', title: 'Vuelta' }), CTX);
      expect(s.name).toBe('Sevilla');
      expect(s.lead).toBe('to');
      expect(s.subtitle).toBe('Vuelta');
    });

    test('never says it leaves from where it goes', () => {
      const s = dateSlip(trip({ origin_city: 'Sevilla', destination_city: 'Sevilla' }), CTX);
      expect(s.name).toBe('Sevilla');
      expect(s.lead).toBe('to');
    });

    test('without a destination its title is all the name it has, and no lead', () => {
      const s = dateSlip(trip({ title: 'Viatge / Gota' }), CTX);
      expect(s.name).toBe('Viatge / Gota');
      expect(s.lead).toBeNull();
      expect(s.subtitle).toBeNull();
      expect(dateSlip(trip(), CTX).lead).toBeNull();
    });
  });
});

describe('dates of several days (Marco, 2026-10-18)', () => {
  const tz = 'Europe/Madrid';
  test('an all-day row ending on another day occupies every day', () => {
    const d = dateRow({ all_day: true, starts_at: '2026-11-16T00:00:00Z', ends_at: '2026-11-19T00:00:00Z' });
    expect(dateSpanDays(d, tz)).toEqual(['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19']);
  });
  test('a late night is one day; a timed row of 24h or more spans', () => {
    const night = dateRow({ all_day: false, starts_at: '2026-11-16T21:00:00Z', ends_at: '2026-11-17T01:00:00Z' });
    expect(dateSpanDays(night, tz)).toEqual(['2026-11-16']);
    const long = dateRow({ all_day: false, starts_at: '2026-11-16T09:00:00Z', ends_at: '2026-11-18T17:00:00Z' });
    expect(dateSpanDays(long, tz)).toEqual(['2026-11-16', '2026-11-17', '2026-11-18']);
  });
  test('expanding lays one row per day, the first keeps its id and hour', () => {
    const d = dateRow({ id: 'r1', kind: 'residency', all_day: false, starts_at: '2026-11-16T09:00:00Z', ends_at: '2026-11-18T17:00:00Z' });
    const rows = expandDateSpans([d], tz);
    expect(rows.map((r) => r.id)).toEqual(['r1', 'r1#2026-11-17', 'r1#2026-11-18']);
    expect(rows[0].starts_at).toBe(d.starts_at);
    expect(rows[0].ends_at).toBeNull();
    expect(rows[2]).toMatchObject({ all_day: true, starts_at: '2026-11-18T00:00:00.000Z' });
    expect(new Set(rows.map((r) => r.series_id))).toEqual(new Set(['span:r1']));
    expect(rows.map((r) => spanSourceId(r.id))).toEqual(['r1', 'r1', 'r1']);
  });
  test('a trip and a one-day row are left alone', () => {
    const trip = dateRow({ kind: 'travel_day', all_day: true, starts_at: '2026-11-16T00:00:00Z', ends_at: '2026-11-18T00:00:00Z' });
    const one = dateRow({ id: 'o', all_day: true, starts_at: '2026-11-16T00:00:00Z', ends_at: null });
    expect(expandDateSpans([trip, one], tz)).toEqual([trip, one]);
  });
});

describe('plannerConflicts: the engine feed every drawing shares', () => {
  const project = (id: string, ws: string) => ({ id, slug: id, name: id, workspace_id: ws });
  test('rosters and «voy» join the engine; cancelled rows and rows without a project make no event', () => {
    const { events, conflicts } = plannerConflicts(
      [
        { id: 'p1', performed_at: '2026-12-19', status: 'confirmed', project: project('a', 'ws-a'), person_ids: ['pau'] },
        { id: 'p2', performed_at: '2026-12-19', status: 'cancelled', project: project('b', 'ws-b'), person_ids: ['pau'] },
        { id: 'p3', performed_at: '2026-12-19', status: 'confirmed', project: null, person_ids: ['pau'] },
      ] as never,
      [
        {
          id: 'd1',
          kind: 'rehearsal',
          status: 'confirmed',
          starts_at: '2026-12-19T00:00:00Z',
          all_day: true,
          project: project('c', 'ws-c'),
          commitments: [{ person_id: 'pau', state: 'going' }],
        },
      ] as never,
      [],
      'Europe/Madrid',
    );
    expect(events.map((e) => e.id)).toEqual(['p1', 'd1']);
    expect(conflicts).toEqual([{ severity: 'people', event_ids: ['p1', 'd1'], person_ids: ['pau'] }]);
  });
});
