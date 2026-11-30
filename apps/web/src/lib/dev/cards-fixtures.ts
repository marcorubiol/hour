/**
 * Dev-only fixtures for `/dev/cards` — every Hoy card state and upcoming tile
 * built with the real domain types (`DateEvent`, `PerformanceEvent`, `Stay`),
 * so the workbench renders the REAL `DeskDay`, `DeskComing`, `Ficha`, `Peek`,
 * and `TripDeparture` components with zero network calls.
 */
import type { DateEvent, PerformanceEvent, ProjectLite, SlipContext } from '$lib/month-events';
import type { Stay } from '$lib/stay';
import type { NavWorkspace } from '$lib/nav';
import { statusWord } from '$lib/planner';
import { dualTime } from '$lib/datetime';
import { t, type Locale, type Voice } from '$lib/i18n';
import { bookingModeOf } from '$lib/booking-mode';

export const DEV_TZ = 'Europe/Madrid';
export const DEV_TODAY = '2026-11-30';
/** Fixed wall-clock moment on DEV_TODAY (16:00 Madrid = 15:00Z). */
export const DEV_NOW = new Date('2026-11-30T15:00:00Z');
/** Morning moment (08:40 Madrid = 07:40Z) so 9h departure shows «Salid en 20 min». */
export const DEV_MORNING = new Date('2026-11-30T07:40:00Z');
/** Evening moment (18:00 Madrid = 17:00Z) — mid-soundcheck, earlier rows gone. */
export const DEV_EVENING = new Date('2026-11-30T17:00:00Z');
/** Night moment (23:00 Madrid = 22:00Z) so 23h30 → 2h next-day wrap is next. */
export const DEV_NIGHT = new Date('2026-11-30T22:00:00Z');

export const DEV_WS: NavWorkspace = {
  id: 'ws-dev-muk',
  slug: 'muk-cia',
  name: 'muk cia',
  timezone: DEV_TZ,
  trade: 'stage',
  accent: null,
  booking_mode: 'direct',
} as unknown as NavWorkspace;

export const DEV_PROJECT_A: ProjectLite = {
  id: 'pr-dev-mamemi',
  slug: 'mamemi',
  name: 'MaMeMi',
  workspace_id: DEV_WS.id,
  accent: 'accent-2',
  initials: 'MdF',
};

export const DEV_PROJECT_B: ProjectLite = {
  id: 'pr-dev-gota',
  slug: 'gota',
  name: 'Gota',
  workspace_id: DEV_WS.id,
  accent: 'accent-5',
  initials: 'GOT',
};

export function makeSlipCtx(locale: Locale): SlipContext {
  return {
    workspaceSlug: DEV_WS.slug,
    workspaceSlugById: new Map([[DEV_WS.id, DEV_WS.slug]]),
    workspaceTzById: new Map([[DEV_WS.id, DEV_TZ]]),
    workspaceModeById: new Map([[DEV_WS.id, bookingModeOf(DEV_WS)]]),
    viewerTz: DEV_TZ,
    kindLabel: (k: string, voice?: Voice) => t(`planner.kind_${k}`, locale, undefined, voice),
    statusLabel: (s: string) => statusWord(s, locale),
    viewerTimeLabel: (time: string) => t('planner.viewer_time', locale, { time }),
    fallbackName: (voice: Voice) => t('create.type_performance', locale, undefined, voice),
    dualTime,
  };
}

export function tripWithoutHour(): DateEvent {
  return {
    id: 'dev-trip-el-masnou',
    kind: 'travel_day',
    status: 'confirmed',
    title: null,
    starts_at: `${DEV_TODAY}T00:00:00Z`,
    ends_at: null,
    all_day: true,
    origin_city: 'Girona',
    destination_city: 'El Masnou',
    city: 'El Masnou',
    country: 'ES',
    venue_name: null,
    venue: null,
    project: DEV_PROJECT_A,
    stages: [],
    commitments: [],
  } as unknown as DateEvent;
}

export function tripWithHour(): DateEvent {
  return {
    id: 'dev-trip-toulouse',
    kind: 'travel_day',
    status: 'confirmed',
    title: null,
    starts_at: `${DEV_TODAY}T08:00:00Z`, // 9h Madrid
    ends_at: `${DEV_TODAY}T11:40:00Z`,
    all_day: false,
    origin_city: 'Girona',
    destination_city: 'Toulouse',
    city: 'Toulouse',
    country: 'FR',
    venue_name: null,
    venue: null,
    project: DEV_PROJECT_A,
    stages: [
      {
        id: 'dev-stage-1',
        date_id: 'dev-trip-toulouse',
        mode: 'car',
        from_city: 'Girona',
        from_place: 'Nave 4',
        to_city: 'Toulouse',
        to_place: 'Théâtre Garonne',
        depart_at: `${DEV_TODAY}T08:00:00Z`, // 9h Madrid
        arrive_at: `${DEV_TODAY}T11:40:00Z`, // 12h40 Madrid
        depart_tz: DEV_TZ,
        arrive_tz: DEV_TZ,
        tickets: [],
        stops: [],
      },
    ],
    commitments: [{ person_id: 'me-dev', state: 'going' }],
  } as unknown as DateEvent;
}

export function gigToday(): PerformanceEvent {
  return {
    id: 'dev-perf-garonne',
    slug: 'garonne-30-nov',
    performed_at: DEV_TODAY,
    status: 'confirmed',
    venue_name: 'Théâtre Garonne',
    city: 'Toulouse',
    country: 'FR',
    start_at: `${DEV_TODAY}T20:00:00Z`, // 21h Madrid
    load_in_at: `${DEV_TODAY}T14:00:00Z`,
    soundcheck_at: `${DEV_TODAY}T17:00:00Z`, // 18h Madrid
    wrap_at: `${DEV_TODAY}T21:30:00Z`,
    schedule: [
      { id: 's0', kind: 'lunch', label: 'Chez Carmen', at: `${DEV_TODAY}T13:00:00Z`, ends_at: `${DEV_TODAY}T14:15:00Z` }, // 14h Madrid
      { id: 's1', kind: 'soundcheck', label: null, at: `${DEV_TODAY}T17:00:00Z`, ends_at: `${DEV_TODAY}T18:00:00Z` },
      { id: 's2', kind: 'dinner', label: 'Le Bibent', at: `${DEV_TODAY}T18:15:00Z`, ends_at: `${DEV_TODAY}T19:15:00Z` },
      { id: 's3', kind: 'start', label: null, at: `${DEV_TODAY}T20:00:00Z`, ends_at: `${DEV_TODAY}T21:15:00Z` },
    ],
    venue: { id: 'v-garonne', name: 'Théâtre Garonne', city: 'Toulouse', country: 'FR', address: '1 Av. du Château d’Eau', timezone: DEV_TZ },
    project: DEV_PROJECT_A,
    workspace_id: DEV_WS.id,
    person_ids: ['me-dev'],
  } as unknown as PerformanceEvent;
}

export function packedTourGig(): PerformanceEvent {
  return {
    id: 'dev-perf-garonne',
    slug: 'garonne-30-nov',
    performed_at: DEV_TODAY,
    status: 'confirmed',
    venue_name: 'Théâtre Garonne',
    city: 'Toulouse',
    country: 'FR',
    start_at: `${DEV_TODAY}T20:30:00Z`, // 21h30 Madrid
    load_in_at: `${DEV_TODAY}T14:00:00Z`,
    soundcheck_at: `${DEV_TODAY}T16:30:00Z`,
    wrap_at: '2026-12-01T01:00:00Z', // 02h00 next day
    schedule: [
      { id: 'p0', kind: 'lunch', label: 'Chez Carmen', at: `${DEV_TODAY}T13:00:00Z`, ends_at: `${DEV_TODAY}T14:00:00Z` }, // 14h – 15h
      { id: 'p1', kind: 'load_in', label: null, at: `${DEV_TODAY}T14:00:00Z`, ends_at: `${DEV_TODAY}T15:00:00Z` }, // 15h – 16h
      { id: 'p2', kind: 'custom', label: 'Montaje de luces', at: `${DEV_TODAY}T15:00:00Z`, ends_at: `${DEV_TODAY}T16:30:00Z` }, // 16h – 17h30
      { id: 'p3', kind: 'soundcheck', label: null, at: `${DEV_TODAY}T16:30:00Z`, ends_at: `${DEV_TODAY}T17:30:00Z` }, // 17h30 – 18h30
      { id: 'p4', kind: 'custom', label: 'Pasada técnica', at: `${DEV_TODAY}T17:45:00Z`, ends_at: `${DEV_TODAY}T18:30:00Z` }, // 18h45 – 19h30
      { id: 'p5', kind: 'dinner', label: 'Le Bibent', at: `${DEV_TODAY}T18:45:00Z`, ends_at: `${DEV_TODAY}T19:45:00Z` }, // 19h45 – 20h45
      { id: 'p6', kind: 'doors', label: null, at: `${DEV_TODAY}T20:00:00Z`, ends_at: null }, // 21h
      { id: 'p7', kind: 'start', label: null, at: `${DEV_TODAY}T20:30:00Z`, ends_at: `${DEV_TODAY}T21:45:00Z` }, // 21h30 – 22h45
      { id: 'p8', kind: 'wrap', label: 'Desmontaje y fiesta', at: `${DEV_TODAY}T22:30:00Z`, ends_at: '2026-12-01T01:00:00Z' }, // 23h30 – 02h00 (+1d)
    ],
    venue: { id: 'v-garonne', name: 'Théâtre Garonne', city: 'Toulouse', country: 'FR', address: '1 Av. du Château d’Eau', timezone: DEV_TZ },
    project: DEV_PROJECT_A,
    workspace_id: DEV_WS.id,
    person_ids: ['me-dev'],
  } as unknown as PerformanceEvent;
}

export function secondGigToday(): PerformanceEvent {
  return {
    id: 'dev-perf-matinee',
    slug: 'matinee-30-nov',
    performed_at: DEV_TODAY,
    status: 'confirmed',
    venue_name: 'Théâtre Garonne',
    city: 'Toulouse',
    country: 'FR',
    start_at: `${DEV_TODAY}T11:00:00Z`, // 12h Madrid
    venue: { id: 'v-garonne', name: 'Théâtre Garonne', city: 'Toulouse', country: 'FR', address: '1 Av. du Château d’Eau', timezone: DEV_TZ },
    project: DEV_PROJECT_A,
    workspace_id: DEV_WS.id,
    person_ids: ['me-dev'],
  } as unknown as PerformanceEvent;
}

export function rehearsalToday(): DateEvent {
  return {
    id: 'dev-rehearsal',
    kind: 'rehearsal',
    status: 'confirmed',
    title: null,
    starts_at: `${DEV_TODAY}T16:00:00Z`, // 17h Madrid
    ends_at: `${DEV_TODAY}T19:00:00Z`,
    all_day: false,
    city: 'Girona',
    venue_name: 'Nave 4',
    venue: null,
    project: DEV_PROJECT_B,
    commitments: [{ person_id: 'me-dev', state: 'going' }],
  } as unknown as DateEvent;
}

export function holdToday(): PerformanceEvent {
  return {
    id: 'dev-perf-hold',
    slug: 'lliure-hold',
    performed_at: DEV_TODAY,
    status: 'hold_1',
    hold_rank: 1,
    hold_expires_at: '2026-12-03',
    venue_name: 'Teatre Lliure',
    city: 'Barcelona',
    country: 'ES',
    start_at: `${DEV_TODAY}T19:00:00Z`, // 20h Madrid
    venue: { id: 'v-lliure', name: 'Teatre Lliure', city: 'Barcelona', country: 'ES', address: 'Plaça Margarida Xirgu', timezone: DEV_TZ },
    project: DEV_PROJECT_B,
    workspace_id: DEV_WS.id,
    person_ids: ['me-dev'],
  } as unknown as PerformanceEvent;
}

export function dayOffToday(): DateEvent {
  return {
    id: 'dev-day-off',
    kind: 'day_off',
    status: 'confirmed',
    title: null,
    starts_at: `${DEV_TODAY}T00:00:00Z`,
    ends_at: null,
    all_day: true,
    city: 'Toulouse',
    venue_name: null,
    venue: null,
    project: DEV_PROJECT_A,
    commitments: [],
  } as unknown as DateEvent;
}

export function hotelTonight(): Stay {
  return {
    id: 'dev-stay-1',
    workspace_id: DEV_WS.id,
    project_id: DEV_PROJECT_A.id,
    date_id: null,
    name: 'Hôtel des Arts',
    address: '1 bis Rue Cantegril',
    city: 'Toulouse',
    country: 'FR',
    check_in: DEV_TODAY,
    check_out: '2026-12-02',
    check_in_time: '15:00:00',
    check_out_time: '11:00:00',
    rooms: '2 dobles + 1 individual',
    paid_by: 'La sala',
  } as unknown as Stay;
}

export function upcomingPerfs(): PerformanceEvent[] {
  return [
    {
      id: 'dev-up-1',
      slug: 'zaragoza-2-dic',
      performed_at: '2026-12-02',
      status: 'confirmed',
      venue_name: 'Teatro Principal',
      city: 'Zaragoza',
      country: 'ES',
      start_at: '2026-12-02T19:00:00Z',
      venue: { id: 'v-zgz', name: 'Teatro Principal', city: 'Zaragoza', country: 'ES', timezone: DEV_TZ },
      project: DEV_PROJECT_A,
      workspace_id: DEV_WS.id,
    } as unknown as PerformanceEvent,
    {
      id: 'dev-up-2',
      slug: 'bilbao-5-dic',
      performed_at: '2026-12-05',
      status: 'hold_1',
      hold_rank: 1,
      venue_name: 'Teatro Arriaga',
      city: 'Bilbao',
      country: 'ES',
      start_at: '2026-12-05T19:00:00Z',
      venue: { id: 'v-bio', name: 'Teatro Arriaga', city: 'Bilbao', country: 'ES', timezone: DEV_TZ },
      project: DEV_PROJECT_B,
      workspace_id: DEV_WS.id,
    } as unknown as PerformanceEvent,
  ];
}

export function upcomingDates(): DateEvent[] {
  return [
    {
      id: 'dev-up-trip',
      kind: 'travel_day',
      status: 'confirmed',
      starts_at: '2026-12-01T00:00:00Z',
      all_day: true,
      origin_city: 'Toulouse',
      destination_city: 'Zaragoza',
      city: 'Zaragoza',
      project: DEV_PROJECT_A,
      stages: [],
    } as unknown as DateEvent,
    {
      id: 'dev-up-reh',
      kind: 'rehearsal',
      status: 'confirmed',
      starts_at: '2026-12-04T09:00:00Z',
      all_day: false,
      city: 'Girona',
      venue_name: 'Nave 4',
      project: DEV_PROJECT_B,
    } as unknown as DateEvent,
  ];
}
