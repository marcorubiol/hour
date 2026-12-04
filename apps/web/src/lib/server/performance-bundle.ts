/**
 * Server-side fetcher for a single performance with everything its detail
 * page and road sheet need: venue, line, project, conversation(person),
 * crew, cast overrides, related dates, assets — plus the project-scoped
 * canonical cast (ADR-034: cast_member hangs off project, so it cannot be
 * embedded from performance and needs a second query).
 *
 * The key is either a uuid or a slug; slugs are only unique per workspace
 * (ADR-024), so slug lookups require the workspace slug and go through an
 * inner join on `workspace`.
 *
 * RLS does all authorization: zero rows = not found OR not allowed —
 * indistinguishable by design.
 */

import { PostgrestError, pgGet, type SupabaseEnv } from '$lib/supabase';
import type { Json, Tables } from '$lib/db-types';
import { primaryContactPerson } from '$lib/conversation';
import { COMMITMENTS_EMBED, type Commitment } from '$lib/people';
import {
  SCHEDULE_SLOT_EMBED,
  timeslotsFromSlots,
  scheduleOf,
  type ScheduleMoment,
  type ScheduleSlotRow,
  type TimeslotFields,
} from '$lib/schedule-slot';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID.test(value);
}

export type PersonEmbed = {
  id: string;
  slug: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  organization_name?: string | null;
};

type PersonDbEmbed = Omit<PersonEmbed, 'organization_name'> & {
  organization: { name: string } | null;
};

type PerformanceDetail = Omit<
  Tables<'performance'>,
  'fee_amount' | 'fee_currency' | 'deleted_at' | 'created_by' | 'previous_slugs'
> &
  // ADR-090: derived from `schedule_slot`, not columns any more.
  TimeslotFields & {
  /** The whole running order, free moments included (ADR-090 P3). */
  schedule: ScheduleMoment[];
  venue: {
    id: string;
    slug: string | null;
    name: string;
    city: string | null;
    country: string | null;
    address: string | null;
    capacity: number | null;
    timezone: string | null;
    contacts: Json;
  } | null;
  line: { id: string; slug: string; name: string; kind: string } | null;
  /** `outdoor`: the show is a street one (217, ADR-328; false on a database without it). */
  project: { id: string; slug: string; name: string; accent: string | null; outdoor: boolean } | null;
  conversation: {
    id: string;
    slug: string;
    person: PersonEmbed | null;
    /** ADR-102: who the conversation is with; shown when it has no person. */
    organization?: { name: string } | null;
  } | null;
  crew_assignment: Array<{
    id: string;
    role: string;
    notes: string | null;
    contact_override: Json;
    person: PersonEmbed | null;
  }>;
  cast_override: Array<{
    id: string;
    role: string;
    reason: string | null;
    person: PersonEmbed | null;
    replaces_person: { id: string; full_name: string } | null;
  }>;
  date: Array<{
    id: string;
    kind: string;
    status: string;
    title: string | null;
    starts_at: string;
    ends_at: string | null;
    all_day: boolean;
    venue_name: string | null;
    city: string | null;
  }>;
  asset_version: Array<{
    id: string;
    kind: string;
    direction: string;
    url: string;
    notes: string | null;
    uploaded_at: string | null;
  }>;  /** ADR-103 — each person's «voy / no voy». */
  commitments: Commitment[];
};

type CastMemberRow = {
  id: string;
  role: string;
  notes: string | null;
  person: PersonEmbed | null;
};

type PerformanceDbDetail = Omit<
  PerformanceDetail,
  'conversation' | 'crew_assignment' | 'cast_override' | 'schedule' | keyof TimeslotFields
> & {
  schedule_slot: ScheduleSlotRow[];
  conversation: (Omit<NonNullable<PerformanceDetail['conversation']>, 'person'> & {
    contacts: Array<{ is_primary: boolean; person: PersonDbEmbed | null }>;
  }) | null;
  crew_assignment: Array<
    Omit<PerformanceDetail['crew_assignment'][number], 'person'> & {
      person: PersonDbEmbed | null;
    }
  >;
  cast_override: Array<
    Omit<PerformanceDetail['cast_override'][number], 'person'> & {
      person: PersonDbEmbed | null;
    }
  >;
};

type CastMemberDbRow = Omit<CastMemberRow, 'person'> & { person: PersonDbEmbed | null };

export interface PerformanceMaterialRow {
  id: string;
  kind: string;
  direction: string;
  url: string;
  notes: string | null;
  uploaded_at: string | null;
  scope: 'performance' | 'line' | 'project';
}

export interface PerformanceBundleResult {
  performance: PerformanceDetail;
  cast_members: CastMemberRow[];
  /** People who clicked «+ Voy» (`commitment_person` = `going`) on this performance. */
  going_people: PersonEmbed[];
  /** Line & project materials (e.g. show rider / ficha técnica) alongside performance assets. */
  line_materials: PerformanceMaterialRow[];
}

const PERSON_COLS =
  'id:person_id,slug,full_name,email,phone,organization:workspace_organization!workspace_person_organization_fkey(name)';

function normalizePerson(person: PersonDbEmbed | null): PersonEmbed | null {
  if (!person) return null;
  const { organization, ...fields } = person;
  return { ...fields, organization_name: organization?.name ?? null };
}

function normalizePerformance({ schedule_slot, ...row }: PerformanceDbDetail): PerformanceDetail {
  return {
    ...row,
    ...timeslotsFromSlots(schedule_slot),
    schedule: scheduleOf(schedule_slot),
    conversation: row.conversation
      ? (({ contacts, ...conv }) => ({ ...conv, person: normalizePerson(primaryContactPerson(contacts)) }))(
          row.conversation,
        )
      : null,
    crew_assignment: row.crew_assignment.map((member) => ({
      ...member,
      person: normalizePerson(member.person),
    })),
    cast_override: row.cast_override.map((member) => ({
      ...member,
      person: normalizePerson(member.person),
    })),
  };
}

/**
 * Resolve a performance key (uuid, or slug scoped by workspace slug) to its
 * id without fetching the whole bundle. Returns null when nothing matched
 * (missing row or RLS denied — indistinguishable by design).
 */
export async function resolvePerformanceId(
  env: SupabaseEnv,
  jwt: string,
  key: string,
  workspaceSlug: string | null,
): Promise<string | null> {
  if (isUuid(key)) return key;
  if (!workspaceSlug) return null;
  const search = new URLSearchParams();
  search.set('select', 'id,workspace:workspace_id!inner(slug)');
  search.set('slug', `eq.${key}`);
  search.set('workspace.slug', `eq.${workspaceSlug}`);
  search.set('deleted_at', 'is.null');
  search.set('limit', '1');
  const { data } = await pgGet<{ id: string }>(env, 'performance', jwt, { search });
  return data[0]?.id ?? null;
}

// Explicit column list — deliberately NO fee_amount/fee_currency. The
// decided read-path money gate is the performance_redacted view
// (read:money); the detail bundle must not bypass it through the base
// table. Money surfaces arrive with the Money lens (Phase 0.3) via the
// view.
const PERFORMANCE_COLS = [
  'id',
  'workspace_id',
  'project_id',
  'line_id',
  'conversation_id',
  'slug',
  'performed_at',
  'status',
  'venue_id',
  'venue_name',
  'city',
  'country',
  // ADR-090: the five timeslots are `schedule_slot` rows now; the bundle
  // derives the five fields from this embed.
  SCHEDULE_SLOT_EMBED,
  'logistics',
  'hospitality',
  'technical',
  // ADR-080 §2 — how many days of notice a hold gives.
  'hold_notice_days',
  'notes',
  'custom_fields',
  'created_at',
  'updated_at',
].join(',');

/**
 * ADR-226: the note for whoever receives the sheet and the venue's contact
 * person. A database without migration 20261119150000 does not have them:
 * the read falls back to the columns above and answers null for both.
 */
export const SHARING_COLS = 'shared_note,venue_contact_person_id';

/**
 * 217 (ADR-328): «al aire libre» and where the audience looks. A database
 * without migration 20261203100000 does not have them: the read drops them
 * first (and answers «not outdoor»), before dropping the sharing columns.
 */
export const SUN_COLS = 'outdoor,audience_facing';

/** How much of the newer columns a read asks: 2 all, 1 without the sun's, 0 without the sharing ones either. */
type Cols = 0 | 1 | 2;

function detailSelect(cols: Cols = 2): string {
  return [
    PERFORMANCE_COLS,
    ...(cols >= 1 ? [SHARING_COLS] : []),
    ...(cols >= 2 ? [SUN_COLS] : []),
    'venue:venue_id(id,slug,name,city,country,address,capacity,timezone,contacts)',
    'line:line_id(id,slug,name,kind)',
    `project:project_id(id,slug,name,accent${cols >= 2 ? ',outdoor' : ''})`,
    `conversation:conversation_id(id,slug,contacts:conversation_contact(is_primary,person:workspace_person!conversation_contact_workspace_person_fkey(${PERSON_COLS})),organization:workspace_organization!conversation_workspace_organization_fkey(name))`,
    `crew_assignment(id,role,notes,contact_override,person:workspace_person!crew_assignment_workspace_person_fkey(${PERSON_COLS}))`,
    `cast_override(id,role,reason,person:workspace_person!cast_override_workspace_person_fkey(${PERSON_COLS}),replaces_person:workspace_person!cast_override_workspace_replaces_person_fkey(id:person_id,full_name))`,
    'date(id,kind,status,title,starts_at,ends_at,all_day,venue_name,city,venue:venue_id(timezone))',
    'asset_version(id,kind,direction,url,notes,uploaded_at)',
    // ADR-103 — each person's «voy / no voy».
    COMMITMENTS_EMBED,
  ].join(',');
}

/**
 * Fetch the bundle. Returns null when nothing matched (missing row or RLS
 * denied). Throws PostgrestError on upstream failures — callers map it.
 */
export async function fetchPerformanceBundle(
  env: SupabaseEnv,
  jwt: string,
  key: string,
  workspaceSlug: string | null,
): Promise<PerformanceBundleResult | null> {
  if (!isUuid(key) && !workspaceSlug) return null;

  const fetchRow = async (cols: Cols) => {
    const search = new URLSearchParams();
    const select = detailSelect(cols);

    if (isUuid(key)) {
      search.set('select', select);
      search.set('id', `eq.${key}`);
    } else {
      // Slug lookup — scope by workspace via inner join (ADR-024 uniqueness).
      search.set('select', `${select},workspace:workspace_id!inner(slug)`);
      search.set('slug', `eq.${key}`);
      search.set('workspace.slug', `eq.${workspaceSlug}`);
    }

    search.set('deleted_at', 'is.null');
    // Soft-delete filters + ordering for the embedded collections.
    search.set('crew_assignment.deleted_at', 'is.null');
    search.set('cast_override.deleted_at', 'is.null');
    search.set('date.deleted_at', 'is.null');
    search.set('date.order', 'starts_at.asc');
    search.set('asset_version.deleted_at', 'is.null');
    search.set('limit', '1');

    const { data } = await pgGet<PerformanceDbDetail>(env, 'performance', jwt, { search });
    if (!data[0]) return null;
    const row = data[0];
    return normalizePerformance({
      ...row,
      ...(cols >= 1 ? {} : { shared_note: null, venue_contact_person_id: null }),
      ...(cols >= 2 ? {} : { outdoor: null, audience_facing: null, project: row.project ? { ...row.project, outdoor: false } : null }),
    });
  };

  // 42703: the database has not had 20261203100000 (217) or 20261119150000
  // (ADR-226) yet («una base sin ella responde sin ella»); anything else is
  // a real failure.
  let performance: PerformanceDetail | null = null;
  for (const cols of [2, 1, 0] as const) {
    try {
      performance = await fetchRow(cols);
      break;
    } catch (err) {
      if (!(err instanceof PostgrestError && err.code === '42703') || cols === 0) throw err;
    }
  }
  if (performance === null) return null;

  const castSearch = new URLSearchParams();
  castSearch.set(
    'select',
    `id,role,notes,person:workspace_person!cast_member_workspace_person_fkey(${PERSON_COLS})`,
  );
  castSearch.set('project_id', `eq.${performance.project_id}`);
  castSearch.set('deleted_at', 'is.null');
  castSearch.set('order', 'role.asc');

  const matOwners = [`project_id.eq.${performance.project_id}`];
  if (performance.line_id) matOwners.push(`line_id.eq.${performance.line_id}`);
  const matSearch = new URLSearchParams({
    select: 'id,kind,direction,url,notes,uploaded_at,line_id,project_id',
    or: `(${matOwners.join(',')})`,
    deleted_at: 'is.null',
    order: 'uploaded_at.desc',
    limit: '100',
  });

  const goingIds = [...new Set((performance.commitments ?? []).filter((c) => c.state === 'going').map((c) => c.person_id))];

  const [{ data: castRows }, { data: rawMaterials }, goingRows] = await Promise.all([
    pgGet<CastMemberDbRow>(env, 'cast_member', jwt, { search: castSearch }),
    pgGet<{
      id: string;
      kind: string;
      direction: string;
      url: string;
      notes: string | null;
      uploaded_at: string | null;
      line_id: string | null;
      project_id: string | null;
    }>(env, 'asset_version', jwt, { search: matSearch }),
    goingIds.length > 0
      ? pgGet<PersonDbEmbed>(env, 'workspace_person', jwt, {
          search: new URLSearchParams({
            select: PERSON_COLS,
            workspace_id: `eq.${performance.workspace_id}`,
            person_id: `in.(${goingIds.join(',')})`,
            deleted_at: 'is.null',
          }),
        }).then((r) => r.data)
      : Promise.resolve([] as PersonDbEmbed[]),
  ]);

  const castMembers = castRows.map((member) => ({
    ...member,
    person: normalizePerson(member.person),
  }));

  const goingPeople = goingRows.map((p) => normalizePerson(p)).filter((p): p is PersonEmbed => p !== null);

  const lineMaterials: PerformanceMaterialRow[] = rawMaterials.map((m) => ({
    id: m.id,
    kind: m.kind,
    direction: m.direction,
    url: m.url,
    notes: m.notes,
    uploaded_at: m.uploaded_at,
    scope: m.line_id ? 'line' : 'project',
  }));

  return {
    performance,
    cast_members: castMembers,
    going_people: goingPeople,
    line_materials: lineMaterials,
  };
}
