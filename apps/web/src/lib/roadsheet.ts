/**
 * Road sheet domain — role-filtered projection over a performance bundle
 * (ADR-023: the road sheet is NOT an entity, it's a view over
 * `performance` + junctions, rendered differently per viewer role).
 *
 * The ?role= vocabulary comes from ADR-023 (`venue | performer |
 * tech_manager`) plus `full` for the operator view. ADR-023 left the exact
 * field matrix "finalized at implementation" — this module IS that first
 * implementation (ADR-041, provisional until lived-in):
 *
 *   - Fee/money NEVER appears on a road sheet, any role. Money lives in
 *     the Money lens behind `read:money`; an operational document handed
 *     around a venue is the wrong place for it.
 *   - `hospitality` (per-diem, dietary, dressing rooms) is for the
 *     travelling party: full + performer. Not the venue's business.
 *   - `logistics` mixes venue-facing data (parking, freight) with the
 *     company's own (accommodation, travel) in ONE jsonb — until the
 *     shapes split, the venue role does NOT get it. Conservative by
 *     default: leaking the company's hotel to a venue is worse than the
 *     venue asking about parking.
 *   - `technical` is for whoever builds the show: full + tech_manager +
 *     venue (their stage).
 *   - Personal contact data (email/phone/contact_override) only for
 *     full + tech_manager — they coordinate people. Venue and performer
 *     see names + roles.
 *   - `notes` (free text) and the programmer block (conversation person)
 *     are internal: full only.
 *   - `assets` list for full + tech_manager (riders/plots are theirs);
 *     URLs are R2 keys with no public serving in Phase 0, so only
 *     metadata travels.
 *   - `materials` (88) are the outbound links of the performance and of its
 *     line, which the public sheet reads (`get_public_roadsheet`): the
 *     rider and the plot are what a venue needs, so every role gets them.
 *     Only what the company sends out, never what it received.
 *   - `shared_note` (ADR-226) is the note «para quien recibe la hoja»: written
 *     to be read by whoever opens the link, so EVERY role gets it, `full`
 *     included. It is not `notes`, which stays internal.
 *   - `company_contact` (ADR-226) is the one number the venue may call: the
 *     company's public contact, or the one person an editor chose for this
 *     performance. Venue + full only; the other roles have their own people.
 *   - `travel` (ADR-166) is the travelling party's: full + performer +
 *     tech_manager, never the venue. The trips of the performance's day and
 *     its eve, of the same project (`tripsOfPerformance`), with their timed
 *     stages; who goes is only who said «voy» (ADR-147), never the cast.
 *   - `stays` (H2, ADR-270), the hotels of the day, ride with `travel`: the
 *     travelling party's, never the venue's (the old `logistics.hotel` line
 *     never reached the venue either).
 *
 * Pure module: the endpoint fetches the bundle, this filters it. Keep it
 * dependency-free so it stays unit-testable.
 */

import type { Json, Tables } from './db-types';
import type { ScheduleMoment, TimeslotFields } from './schedule-slot';
import type { MovedMoment } from './roadsheet-late';
import { localDayISO } from './datetime';
import { addDaysIso, dayKeyInTz } from './planner';
import { daysBetween } from './away';
import type { TravelStageRow, TravelTicket } from './travel-stage';
import type { TravelStop } from './travel-stop';
import { roadsheetStay, type RoadsheetStay } from './stay';

export const ROADSHEET_ROLES = ['full', 'venue', 'performer', 'tech_manager'] as const;
export type RoadsheetRole = (typeof ROADSHEET_ROLES)[number];
/** A sheet's role, the dressing-room screen's own link included (ADR-329):
    `wall` is a public link only, never a «view as» of the operator. */
export type SheetRole = RoadsheetRole | 'wall';

type RoadsheetSection =
  | 'schedule'
  | 'venue'
  | 'travel'
  | 'logistics'
  | 'hospitality'
  | 'technical'
  | 'cast'
  | 'crew'
  | 'contacts'
  | 'notes'
  | 'assets'
  | 'materials'
  | 'company_contact';

export const ROLE_SECTIONS: Record<SheetRole, readonly RoadsheetSection[]> = {
  full: [
    'schedule',
    'venue',
    'travel',
    'logistics',
    'hospitality',
    'technical',
    'cast',
    'crew',
    'contacts',
    'notes',
    'assets',
    'materials',
    'company_contact',
  ],
  venue: ['schedule', 'venue', 'technical', 'cast', 'crew', 'materials', 'company_contact'],
  performer: ['schedule', 'venue', 'travel', 'logistics', 'hospitality', 'cast', 'crew', 'materials'],
  tech_manager: ['schedule', 'venue', 'travel', 'logistics', 'technical', 'cast', 'crew', 'assets', 'materials'],
  // ADR-329: the running order, the show and the venue's name and zone (the
  // base sends no address, capacity or contacts for it). Nothing else.
  wall: ['schedule', 'venue'],
};

const PERSONAL_CONTACTS: ReadonlySet<SheetRole> = new Set(['full', 'tech_manager']);

/** Person subset as embedded by the detail endpoint. */
export interface RoadsheetPerson {
  full_name: string;
  email?: string | null;
  phone?: string | null;
}

/**
 * Who the venue calls (ADR-226): `kind: 'company'` is the workspace's public
 * contact; `kind: 'person'` is the one team member an editor chose for this
 * performance. Only name and phone ever travel: never the email, never anyone
 * else's number.
 */
export interface CompanyContact {
  kind: 'company' | 'person';
  name: string;
  phone: string;
}

interface CrewEntry {
  role: string;
  person: RoadsheetPerson | null;
  contact_override?: Json | null;
  notes?: string | null;
}

export interface CastEntry {
  role: string;
  person: RoadsheetPerson | null;
  /** Set on overrides: who this entry replaces for this performance. */
  replaces?: string | null;
  reason?: string | null;
}

interface AssetEntry {
  kind: Tables<'asset_version'>['kind'];
  direction: Tables<'asset_version'>['direction'];
  notes: string | null;
  uploaded_at: string | null;
}

/**
 * A material the company sends out, with its link (88): the performance's
 * own and its line's, outbound only, http(s) only. `scope` says which.
 */
export interface RoadsheetMaterial {
  kind: Tables<'asset_version'>['kind'];
  url: string;
  uploaded_at: string | null;
  scope: 'performance' | 'line';
}

/** What a link says of itself on the sheet: its host (`drive.google.com`), else the link. */
export function materialHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '') || url;
  } catch {
    return url;
  }
}

export interface VenueBlock {
  name: string;
  city: string | null;
  country: string | null;
  address: string | null;
  capacity: number | null;
  timezone: string | null;
  /** Venue contacts jsonb — venue-side coordination data, not person PII. */
  contacts: Json;
}

/** What a sheet draws of a stage: the line Ahora draws (ADR-146), no more. */
export type RoadsheetStage = Pick<
  TravelStageRow,
  | 'mode'
  | 'from_city'
  | 'from_place'
  | 'to_city'
  | 'to_place'
  | 'depart_at'
  | 'arrive_at'
  | 'depart_tz'
  | 'arrive_tz'
  | 'driver_person_id'
  | 'driver_name'
  | 'reference'
> & {
  /** Internal reads only (the performance's trips, ADR-291): the leg's id and
      the tickets the viewer may read. A shared sheet never carries them. */
  id?: string;
  tickets?: TravelTicket[];
  /** Its stops (ADR-293), internal reads only, like the tickets. */
  stops?: TravelStop[];
};

/** How a trip came to belong to a performance (ADR-242). */
export type TripLinkSource = 'bolo' | 'line' | 'suggested';

/**
 * A trip on the sheet (ADR-166, ADR-242). `tz` is the trip's venue zone: the
 * clock of a stage end that names none, as in Ahora. `going` is who said «voy»
 * to it, by name; empty is a company trip, and nobody is guessed (ADR-147).
 */
export interface RoadsheetTrip {
  id: string;
  title: string | null;
  starts_at: string;
  ends_at?: string | null;
  all_day: boolean;
  travel_direction?: string | null;
  origin_city: string | null;
  destination_city: string | null;
  tz: string | null;
  /** The stages with an hour, in time order (`timedStages`). */
  stages: RoadsheetStage[];
  going: string[];
  /** Internal reads only (the performance's trips, ADR-291): who said «voy», by id. */
  going_ids?: string[];
  status?: string;
  /** Set on internal reads (`trips_for_performance`, `tripsOfPerformance`):
      how the trip is linked (`bolo` | `line` | `suggested`). */
  link_source?: TripLinkSource;
}

/** A `date` row as the sheet's endpoint reads it, before the cut. */
export interface TripRow {
  id: string;
  kind: string;
  status: string;
  title: string | null;
  starts_at: string;
  ends_at: string | null;
  all_day: boolean;
  travel_direction?: string | null;
  origin_city: string | null;
  destination_city: string | null;
  bolo_id?: string | null;
  line_id?: string | null;
  venue: { timezone: string | null } | null;
  stages: TravelStageRow[] | null;
  commitments: Array<{ person_id: string; state: string }> | null;
}

/** Local day of an instant; an all-day row keeps its stored day (`dateDayKey`). */
function tripDay(at: string, allDay: boolean, tz: string): string {
  return allDay ? at.slice(0, 10) : dayKeyInTz(at, tz);
}

/**
 * WHICH TRIP IS «OF THIS PERFORMANCE» (ADR-166 § 2, ADR-242):
 *   1. Bound to the performance's bolo (`bolo_id === scope.boloId`), regardless
 *      of date (outbound 2 days before, return the day after all enter).
 *   2. Bound to the performance's line with no bolo (`line_id === scope.lineId && !bolo_id`),
 *      only inside the tour's window (ADR-244): between the line's previous and
 *      next performance (`scope.linePrevDay`, `scope.lineNextDay`, other days
 *      than this one), and not nearer the neighbour than this one (a tie: both).
 *   3. ONLY when no row is bound to the bolo: the legacy day + eve heuristic over
 *      unbound trips (`!bolo_id`) that are not of this same line, marked
 *      `link_source = 'suggested'`.
 *
 * Pure function: mirrors `private.performance_trips_jsonb` in Postgres.
 */
export function tripsOfPerformance(
  rows: readonly TripRow[],
  performedAt: string,
  zone: string | null,
  names: ReadonlyMap<string, string>,
  scope?: {
    boloId?: string | null;
    lineId?: string | null;
    /** The line's nearest live performance day before this one (ADR-244). */
    linePrevDay?: string | null;
    /** The line's nearest live performance day after this one (ADR-244). */
    lineNextDay?: string | null;
  },
): RoadsheetTrip[] {
  const tz = zone || 'UTC';
  const day = performedAt.slice(0, 10);
  const eve = addDaysIso(day, -1);
  const boloId = scope?.boloId ?? null;
  const lineId = scope?.lineId ?? null;

  const prev = scope?.linePrevDay ?? null;
  const next = scope?.lineNextDay ?? null;

  const span = (r: TripRow): { first: string; last: string } => {
    const own = r.venue?.timezone || tz;
    const first = tripDay(r.starts_at, r.all_day, own);
    const end = r.ends_at ? tripDay(r.ends_at, r.all_day, own) : first;
    return { first, last: end > first ? end : first };
  };
  // ADR-244: a tour trip is of its neighbouring performances, not of all.
  const inTourWindow = (r: TripRow): boolean => {
    const { first, last } = span(r);
    if (prev && !(last > prev)) return false;
    if (next && !(first < next)) return false;
    if (prev && daysBetween(last, day) > daysBetween(prev, first)) return false;
    if (next && daysBetween(day, first) > daysBetween(last, next)) return false;
    return true;
  };

  const live = rows.filter((r) => r.kind === 'travel_day' && r.status !== 'cancelled');
  const bound: Array<{ row: TripRow; source: TripLinkSource }> = [];
  for (const r of live) {
    if (boloId && r.bolo_id === boloId) {
      bound.push({ row: r, source: 'bolo' });
    } else if (lineId && r.line_id === lineId && !r.bolo_id && inTourWindow(r)) {
      bound.push({ row: r, source: 'line' });
    }
  }

  const suggested = bound.some((b) => b.source === 'bolo')
    ? []
    : live
        .filter((r) => {
          if (r.bolo_id) return false;
          if (lineId && r.line_id === lineId) return false;
          const { first, last } = span(r);
          return first <= day && last >= eve;
        })
        .map((row) => ({ row, source: 'suggested' as const }));
  const picked: Array<{ row: TripRow; source: TripLinkSource }> = [...bound, ...suggested];

  return picked
    .sort((a, b) => Date.parse(a.row.starts_at) - Date.parse(b.row.starts_at))
    .map(({ row: r, source }) => ({
      id: r.id,
      title: r.title,
      starts_at: r.starts_at,
      ends_at: r.ends_at,
      all_day: r.all_day,
      travel_direction: r.travel_direction ?? null,
      origin_city: r.origin_city,
      destination_city: r.destination_city,
      tz: r.venue?.timezone ?? null,
      status: r.status,
      link_source: source,
      stages: [...(r.stages ?? [])]
        .filter((s) => s.depart_at && Number.isFinite(Date.parse(s.depart_at)))
        .sort((a, b) => Date.parse(a.depart_at!) - Date.parse(b.depart_at!))
        .map((s) => ({
          mode: s.mode,
          from_city: s.from_city,
          from_place: s.from_place,
          to_city: s.to_city,
          to_place: s.to_place,
          depart_at: s.depart_at,
          arrive_at: s.arrive_at,
          depart_tz: s.depart_tz,
          arrive_tz: s.arrive_tz,
          reference: s.reference,
        })),
      going: (r.commitments ?? [])
        .filter((c) => c.state === 'going')
        .map((c) => names.get(c.person_id))
        .filter((n): n is string => Boolean(n)),
    }));
}

export interface PerformanceBundle {
  performance: Pick<
    Tables<'performance'>,
    | 'id'
    | 'slug'
    | 'performed_at'
    | 'status'
    | 'venue_name'
    | 'city'
    | 'country'
    | 'notes'
  > & {
    /** ADR-226: the note for whoever receives the sheet. Absent = not read / not set. */
    shared_note?: string | null;
  } &
    // ADR-090: derived from `schedule_slot` by the bundle.
    TimeslotFields & {
    /** ADR-090 P3: the whole order. Absent from the public projection. */
    schedule?: ScheduleMoment[];
    logistics: Json;
    hospitality: Json;
    technical: Json;
  };
  project: { name: string; slug: string } | null;
  venue: VenueBlock | null;
  programmer: RoadsheetPerson | null;
  cast: CastEntry[];
  crew: CrewEntry[];
  assets: AssetEntry[];
  /** The outbound links of the performance and its line (88); absent = not read. */
  materials?: RoadsheetMaterial[];
  /** The trips of the day and its eve (`tripsOfPerformance`); absent = not read. */
  travel?: RoadsheetTrip[];
  /** H2 (ADR-270): the project's hotels that touch the day; absent = not read. */
  stays?: RoadsheetStay[];
  /** ADR-226: who the venue calls; absent or null = nobody to call. */
  company_contact?: CompanyContact | null;
}

export interface Roadsheet {
  role: SheetRole;
  sections: readonly RoadsheetSection[];
  title: string;
  performed_at: string;
  status: string;
  project: { name: string; slug: string } | null;
  schedule: {
    load_in_at: string | null;
    soundcheck_at: string | null;
    start_at: string | null;
    loadout_at: string | null;
    wrap_at: string | null;
    /** ADR-090 P3: the whole running order. The public projection carries it
        too since 20261010180000; a sheet without it falls back to the five.
        121 B: a moment a «llego tarde» moved says what it was (`moved_from`). */
    moments?: MovedMoment<ScheduleMoment>[];
  } | null;
  venue: VenueBlock | null;
  /** ADR-166. On the public sheet since 20261102150000: `get_public_roadsheet`
      sends the trips already cut, for performer and tech_manager only. */
  travel?: RoadsheetTrip[] | null;
  /** H2 (ADR-270): the hotels of the day, with the trips (the travelling
      party's, never the venue's). */
  stays?: RoadsheetStay[] | null;
  /** Denormalized fallback when there is no venue row. */
  venue_name: string | null;
  city: string | null;
  country: string | null;
  logistics: Json | null;
  hospitality: Json | null;
  technical: Json | null;
  cast: CastEntry[] | null;
  crew: CrewEntry[] | null;
  contacts: { programmer: RoadsheetPerson } | null;
  notes: string | null;
  /** ADR-226: the note for whoever receives the sheet, every role. */
  shared_note: string | null;
  /** ADR-226: who the venue calls; venue and full only. */
  company_contact: CompanyContact | null;
  assets: AssetEntry[] | null;
  /** 88: the links the company sends out. The same section as `assets` on screen. */
  materials?: RoadsheetMaterial[] | null;
}

export function isRoadsheetRole(value: string): value is RoadsheetRole {
  return (ROADSHEET_ROLES as readonly string[]).includes(value);
}

/** Workspace roles that are the company's own crew (`is_workspace_internal_member`). */
const INTERNAL_ROLES: ReadonlySet<string> = new Set(['owner', 'admin', 'member', 'viewer']);

/**
 * WHO MAY READ THE WHOLE SHEET (ADR-146 § 6). `full` carries the company's
 * internal notes and the programmer: it is for the space's own crew. Anyone
 * else asking for it — a bolo guest (ADR-142), or a login with no membership
 * row in the space — gets the technician's cut, `tech_manager`: schedule,
 * venue, logistics, technical, crew and cast with phones, never notes and
 * never money. The other roles are previews and only ever show less, so
 * they pass as asked. The server applies it; the screen only asks.
 */
export function roadsheetRoleFor(
  requested: RoadsheetRole,
  workspaceRole: string | null | undefined,
): RoadsheetRole {
  if (requested !== 'full') return requested;
  return workspaceRole && INTERNAL_ROLES.has(workspaceRole) ? 'full' : 'tech_manager';
}

/**
 * WHO THE VENUE CALLS (ADR-226), the same rule `get_public_roadsheet` applies
 * for the venue link, for the screens that read the performance as an editor
 * (the operator's «ver como» and the full sheet). The chosen person counts
 * only while they are in `team` and have a phone; otherwise the company's
 * public contact (`workspace.name` + `workspace.phone`); with no phone at
 * all, nobody (null). `phones` maps a person id to the number a venue may
 * get: their per-gig override, else the company's dossier.
 */
export function companyContactFor(
  chosenPersonId: string | null | undefined,
  team: readonly { person_id: string; name: string }[],
  phones: ReadonlyMap<string, string>,
  workspace: { name: string | null; phone: string | null },
): CompanyContact | null {
  const chosen = chosenPersonId ? team.find((m) => m.person_id === chosenPersonId) : undefined;
  const phone = chosen ? phones.get(chosen.person_id)?.trim() : undefined;
  if (chosen && chosen.name.trim() && phone) return { kind: 'person', name: chosen.name.trim(), phone };
  const companyPhone = workspace.phone?.trim();
  const companyName = workspace.name?.trim();
  return companyPhone && companyName ? { kind: 'company', name: companyName, phone: companyPhone } : null;
}

function stripPerson(p: RoadsheetPerson | null): RoadsheetPerson | null {
  return p ? { full_name: p.full_name } : null;
}

function filterCrew(crew: CrewEntry[], withContacts: boolean): CrewEntry[] {
  if (withContacts) return crew;
  return crew.map(({ role, person }) => ({ role, person: stripPerson(person) }));
}

function filterCast(cast: CastEntry[], withContacts: boolean): CastEntry[] {
  if (withContacts) return cast;
  return cast.map(({ role, person, replaces, reason }) => ({
    role,
    person: stripPerson(person),
    replaces,
    reason,
  }));
}

/** An http(s) link only: the sheet is handed around, a stored `javascript:` must not travel. */
const HTTP_LINK = /^https?:\/\//i;

/**
 * The performance's own assets that a material already shows with its link
 * are not listed twice: same kind, same upload, outbound.
 */
function assetsBesideMaterials(assets: AssetEntry[], materials: readonly RoadsheetMaterial[]): AssetEntry[] {
  const linked = new Set(
    materials.filter((m) => m.scope === 'performance').map((m) => `${m.kind}|${m.uploaded_at}`),
  );
  return assets.filter((a) => !(a.direction === 'outbound' && linked.has(`${a.kind}|${a.uploaded_at}`)));
}

/**
 * Project the bundle down to what `role` gets to see. Sections outside the
 * role's list come back null — the page renders only non-null sections,
 * and the server never ships the hidden data.
 */
export function buildRoadsheet(bundle: PerformanceBundle, role: SheetRole): Roadsheet {
  const sections = ROLE_SECTIONS[role];
  const has = (s: RoadsheetSection) => sections.includes(s);
  const withContacts = PERSONAL_CONTACTS.has(role);
  const p = bundle.performance;
  const materials = has('materials') ? (bundle.materials ?? []).filter((m) => HTTP_LINK.test(m.url)) : null;

  return {
    role,
    sections,
    title: bundle.venue?.name ?? p.venue_name ?? bundle.project?.name ?? 'Performance',
    performed_at: p.performed_at,
    status: p.status,
    project: bundle.project,
    schedule: has('schedule')
      ? {
          load_in_at: p.load_in_at,
          soundcheck_at: p.soundcheck_at,
          start_at: p.start_at,
          loadout_at: p.loadout_at,
          wrap_at: p.wrap_at,
          moments: p.schedule,
        }
      : null,
    venue: has('venue') ? bundle.venue : null,
    travel: has('travel') ? (bundle.travel ?? []) : null,
    stays: has('travel') ? (bundle.stays ?? []).map(roadsheetStay) : null,
    venue_name: has('venue') ? p.venue_name : null,
    city: has('venue') ? p.city : null,
    country: has('venue') ? p.country : null,
    logistics: has('logistics') ? p.logistics : null,
    hospitality: has('hospitality') ? p.hospitality : null,
    technical: has('technical') ? p.technical : null,
    cast: has('cast') ? filterCast(bundle.cast, withContacts) : null,
    crew: has('crew') ? filterCrew(bundle.crew, withContacts) : null,
    contacts:
      has('contacts') && bundle.programmer ? { programmer: bundle.programmer } : null,
    notes: has('notes') ? p.notes : null,
    // Every role's but the screen's: a note to whoever receives the sheet is not for a wall (ADR-329).
    shared_note: role !== 'wall' && p.shared_note?.trim() ? p.shared_note : null,
    company_contact: has('company_contact') ? (bundle.company_contact ?? null) : null,
    // An asset's note is the company's own (the sheet never draws it): only `full` carries it.
    assets: has('assets')
      ? assetsBesideMaterials(bundle.assets, materials ?? []).map((a) => (role === 'full' ? a : { ...a, notes: null }))
      : null,
    materials,
  };
}

// ── Public links: when they stop opening (ADR-163 § 2) ─────────────────────

/** A public road sheet link as `/api/performances/:key/roadsheet/shares` returns it. */
export interface RoadsheetShare {
  id: string;
  token: string;
  role: string;
  created_at: string;
  /** The first instant the link no longer opens. */
  expires_at: string;
  /** 121 B (ADR-183): whose link it is (a role link plus a person). null: a role link. */
  person?: { id: string; name: string } | null;
}


/** The last day the link opens (`YYYY-MM-DD`, this device's day): the instant before it expires. */
export function shareLastDay(expiresAt: string): string {
  return localDayISO(new Date(Date.parse(expiresAt) - 1));
}

/** Whether the link no longer opens. */
export function shareExpired(expiresAt: string, now: Date = new Date()): boolean {
  return Date.parse(expiresAt) <= now.getTime();
}
