/**
 * GET /api/performances
 *
 * Lists performances. Filter scope (any combination, OR/union semantics —
 * same contract as /api/lines):
 *   - ?project_id=<uuid>           → single project (original contract)
 *   - ?project_ids=uuid,uuid,...   → multi-project union
 *   - ?workspace_ids=uuid,uuid,... → all performances in these workspaces
 *   - (none)                       → all performances accessible by RLS
 * Plus an optional window on performed_at for the Calendar lens:
 *   - ?from=YYYY-MM-DD&to=YYYY-MM-DD (inclusive)
 * Plus an opt-in roster projection for the conflict engine (calendar v2,
 * ADR-072 §1):
 *   - ?rosters=1 → each item gains `person_ids: string[]` (project
 *     cast_member − replaced + cast_override + crew_assignment, deduped —
 *     the same rule as the detail bundle, batched in 3 queries). An empty
 *     roster means "no team data" and conflictsFor() degrades honestly.
 * Plus an opt-in notice projection for the decisions queue (planner v2,
 * ADR-080 §2):
 *   - ?notice=1 → each item gains `hold_notice_days` (NULL = standard
 *     default). OPT-IN on purpose: a pre-migration DB has no such column
 *     and PostgREST rejects the select — the always-on month feed never
 *     asks for it, so the absence only reaches the decisions fetch (which
 *     degrades gracefully client-side) and the detail bundle (which
 *     retries without the column — $lib/server/performance-bundle).
 * Plus an opt-in «Falta» projection (ADR-211 § 3):
 *   - ?missing=1 → the rows near today gain `has_bolo` and `roadsheet_links`,
 *     each behind its own door ($lib/server/missing-facts).
 *
 * Embeds `venue` (city/date rendering) and `project` (accent + slug for
 * calendar coloring and links) without a second round-trip.
 *
 * Schema renamed `show` → `performance` (ADR-036, 2026-05-19). Column
 * `show_start_at` renamed to `start_at`. The permission code `'edit:performance'`
 * stays as-is (closed RBAC vocab, deferred to Phase 0.9 admin UI).
 *
 * RLS scopes by workspace membership (ADR-029). No `current_workspace_id`
 * claim needed.
 *
 * Auth: Bearer JWT required. RLS denies anon.
 */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { PerformanceCreateSchema } from '$lib/performance';
import { PostgrestError, pgGet, pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { fetchPerformanceRosters } from '$lib/server/rosters';
import { fetchMissingFacts, type MissingFacts } from '$lib/server/missing-facts';
import { COMMITMENTS_EMBED } from '$lib/people';
import {
  EMPTY_TIMESLOTS,
  SCHEDULE_SLOT_EMBED,
  withSchedule,
  type ScheduleMoment,
  type ScheduleSlotRow,
  type TimeslotField,
} from '$lib/schedule-slot';
import { json } from '$lib/server/http';
import { projectTimezone, startOffDays, writeShowStart } from '$lib/server/show-start';

/** `not_cancelled`: every status but cancelled (the season's record, 213b, reads no cancelled rows). */
const ALLOWED_STATUSES = [
  'any',
  'not_cancelled',
  'proposed',
  'hold',
  'hold_1',
  'hold_2',
  'hold_3',
  'confirmed',
  'done',
  'invoiced',
  'paid',
  'cancelled',
] as const;

const QuerySchema = v.object({
  project_id: v.optional(v.pipe(v.string(), v.uuid())),
  project_ids: v.optional(v.string()),
  workspace_ids: v.optional(v.string()),
  line_id: v.optional(v.pipe(v.string(), v.uuid())),
  status: v.optional(v.picklist(ALLOWED_STATUSES), 'any'),
  from: v.optional(v.pipe(v.string(), v.isoDate())),
  to: v.optional(v.pipe(v.string(), v.isoDate())),
  rosters: v.optional(v.picklist(['0', '1']), '0'),
  notice: v.optional(v.picklist(['0', '1']), '0'),
  missing: v.optional(v.picklist(['0', '1']), '0'),
  limit: v.optional(
    v.pipe(
      v.string(),
      v.transform((n) => Number(n)),
      v.number(),
      v.integer(),
      v.minValue(1),
      v.maxValue(200),
    ),
    '100',
  ),
});

/** Comma-separated uuid list → deduped valid uuids (invalid dropped). */
function parseUuidList(raw: string | undefined): string[] {
  if (!raw) return [];
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  return [...new Set(raw.split(',').map((s) => s.trim()).filter((s) => UUID.test(s)))];
}

type VenueLite = {
  id: string;
  name: string;
  city: string | null;
  country: string | null;
};

type ProjectLite = {
  id: string;
  slug: string;
  name: string;
  accent: string | null;
  initials: string | null;
  workspace_id: string;
  /** «Al aire libre» of the show (217); absent on a database without it. */
  outdoor?: boolean;
};

type PerformanceItem = {
  id: string;
  slug: string | null;
  performed_at: string;
  status: string;
  venue_id: string | null;
  venue_name: string | null;
  city: string | null;
  country: string | null;
  workspace_id: string;
  project_id: string;
  line_id: string | null;
  conversation_id: string | null;
  load_in_at: string | null;
  soundcheck_at: string | null;
  start_at: string | null;
  loadout_at: string | null;
  wrap_at: string | null;
  /** The whole running order, free moments included (ADR-090 P3). */
  schedule: ScheduleMoment[];
  venue: VenueLite | null;
  project: ProjectLite | null;
  /** Present only on ?notice=1 fetches (decisions queue, ADR-080 §2). */
  hold_notice_days?: number | null;
  /** «Al aire libre» of the performance, null = as its show (217); absent on a database without it. */
  outdoor?: boolean | null;
};

type PerformanceDbItem = Omit<PerformanceItem, TimeslotField | 'schedule'> & {
  schedule_slot: ScheduleSlotRow[];
};

export const GET: RequestHandler = async ({ request, url, platform, locals }) => {
  if (!platform?.env) {
    return json({ error: 'platform_unavailable' }, 500);
  }
  const env = platform.env as unknown as SupabaseEnv;

  const jwt = extractAccessToken(request);
  if (!jwt) {
    return json(
      {
        error: 'missing_authorization',
        hint: 'Send Authorization: Bearer <supabase_jwt>.',
      },
      401,
    );
  }

  const rawParams = Object.fromEntries(url.searchParams.entries());
  const parsed = v.safeParse(QuerySchema, rawParams);
  if (!parsed.success) {
    return json(
      {
        error: 'invalid_query',
        issues: parsed.issues.map((i) => ({
          path: i.path?.map((p) => p.key).join('.'),
          message: i.message,
        })),
      },
      400,
    );
  }
  const { project_id, project_ids, workspace_ids, line_id, status, from, to, rosters, notice, missing, limit } =
    parsed.output;

  const projectIds = parseUuidList(project_ids);
  if (project_id) projectIds.push(project_id);
  const uniqueProjectIds = [...new Set(projectIds)];
  const workspaceIds = parseUuidList(workspace_ids);

  /* `outdoor`, the performance's and its show's (216, review 11): Hoy asks
     the weather only of what may be outdoors. A database without 217's
     migration has neither: 42703, and the feed is read again without them. */
  const select = (outdoor: boolean) => [
    'id,slug,performed_at,status,venue_id,venue_name,city,country',
    ...(outdoor ? ['outdoor'] : []),
    // The row's own space: the project embed is null for whoever reads the
    // performance through a bolo (a guest, ADR-100 § 1, plan 2026-10-22
    // § 3.4), and the slip, the scope and the clock still need its space.
    'workspace_id,project_id,line_id,conversation_id',
    // ADR-084 §1 — sin esto el mes no puede saber que tres noches son una
    // tanda. NO es dinero: es una etiqueta de agrupación, así que no toca la
    // frontera de `read:money` (a diferencia de `bolo_id`, que sigue fuera).
    'series_id',
    // ADR-090: the five timeslots are `schedule_slot` rows; the items keep
    // their five fields, derived below.
    SCHEDULE_SLOT_EMBED,
    // The logistics/hospitality/technical CONTENT stays out of the feed
    // (heavy, and the month never shows it).
    // ADR-103 — each person's «voy / no voy» on a gig.
    COMMITMENTS_EMBED,
    ...(notice === '1' ? ['hold_notice_days'] : []),
    // «Qué preparamos» (ADR-221): only the hand things' state, not the rest
    // of custom_fields; Hoy's count and the Agenda read it with `missing`.
    ...(missing === '1' ? ['prep:custom_fields->preparation'] : []),
    'venue:venue_id(id,name,city,country,timezone)',
    `project:project_id(id,slug,name,accent,initials,workspace_id${outdoor ? ',outdoor' : ''})`,
  ].join(',');
  const search = new URLSearchParams();
  // No fee columns here: this reads the BASE table (RLS = edit:performance), so
  // fees would leak past the read:money gate. The money door is
  // /api/money/performances over performance_redacted (ADR-041/056).
  search.set('select', select(true));

  if (uniqueProjectIds.length > 0 && workspaceIds.length > 0) {
    search.set(
      'or',
      `(project_id.in.(${uniqueProjectIds.join(',')}),workspace_id.in.(${workspaceIds.join(',')}))`,
    );
  } else if (uniqueProjectIds.length > 0) {
    search.set('project_id', `in.(${uniqueProjectIds.join(',')})`);
  } else if (workspaceIds.length > 0) {
    search.set('workspace_id', `in.(${workspaceIds.join(',')})`);
  }

  if (line_id) search.set('line_id', `eq.${line_id}`);
  search.set('deleted_at', 'is.null');
  if (status === 'not_cancelled') search.set('status', 'neq.cancelled');
  else if (status !== 'any') search.set('status', `eq.${status}`);
  if (from) search.append('performed_at', `gte.${from}`);
  if (to) search.append('performed_at', `lte.${to}`);
  search.set('order', 'performed_at.asc.nullslast');
  search.set('limit', String(limit));

  try {
    let rows: PerformanceDbItem[];
    try {
      ({ data: rows } = await pgGet<PerformanceDbItem>(env, 'performance', jwt, { search }));
    } catch (err) {
      if (!(err instanceof PostgrestError && err.code === '42703')) throw err;
      search.set('select', select(false));
      ({ data: rows } = await pgGet<PerformanceDbItem>(env, 'performance', jwt, { search }));
    }
    const base: PerformanceItem[] = rows.map(withSchedule);
    const [facts, personIdsByPerformance] = await Promise.all([
      missing === '1' ? fetchMissingFacts(env, jwt, base) : ({} as Record<string, MissingFacts>),
      rosters === '1' ? fetchPerformanceRosters(env, jwt, base.map((p) => ({ id: p.id, project_id: p.project_id }))) : null,
    ]);
    const data = base.map((p) => (facts[p.id] ? { ...p, ...facts[p.id] } : p));
    if (!personIdsByPerformance) return json({ items: data });
    return json({
      items: data.map((p) => ({ ...p, person_ids: personIdsByPerformance[p.id] ?? [] })),
    });
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'GET /api/performances', requestId: locals.requestId },
      { passUpstream: [401, 403] },
    );
  }
};

/**
 * POST /api/performances — create a gig (ADR-043).
 *
 * Body: PerformanceCreateSchema. Goes through the `create_performance`
 * RPC (SECURITY DEFINER): claim-independent, gated on
 * has_permission(project_id, 'edit:performance'), slug auto-generated
 * (slugify(venue|city|'gig')-YYYY-MM-DD, numeric suffix on collision).
 * Optional `bolo_id` (ADR-087 · § 37) hangs the gig from its deal at birth;
 * the `performance_guard_bolo` trigger refuses a foreign or missing bolo with
 * 42501 → 403, both the same way.
 * Returns { performance } — the full created row.
 */
export const POST: RequestHandler = async ({ request, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;

  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return json({ error: 'invalid_body' }, 400);
  }
  const parsed = v.safeParse(PerformanceCreateSchema, raw);
  if (!parsed.success) {
    return json(
      {
        error: 'invalid_body',
        issues: parsed.issues.map((i) => ({
          path: i.path?.map((pp) => pp.key).join('.'),
          message: i.message,
        })),
      },
      400,
    );
  }
  const input = parsed.output;

  try {
    // Review 4: the hour must fall on the gig's day, in its space's clock.
    if (input.start_at) {
      const tz = await projectTimezone(env, jwt, input.project_id);
      if (tz && startOffDays({ [input.performed_at]: input.start_at }, [input.performed_at], tz).length > 0) {
        return json({ error: 'invalid_body', hint: 'start_at must fall on performed_at, in the space clock.' }, 400);
      }
    }
    const { data } = await pgPostRpc<PerformanceItem>(env, 'create_performance', jwt, {
      p_project_id: input.project_id,
      p_performed_at: input.performed_at,
      p_venue_name: input.venue_name ?? null,
      p_city: input.city ?? null,
      p_country: input.country ? input.country.toUpperCase() : null,
      p_status: input.status ?? 'proposed',
      p_conversation_id: input.conversation_id ?? null,
      p_line_id: input.line_id ?? null,
      p_bolo_id: input.bolo_id ?? null,
    });
    if (data.length === 0) return json({ error: 'create_failed' }, 502);
    // P4: the hour typed at creation is the show's moment. Its failure does
    // not undo the gig: the hour can still be put from the pase.
    const startAt = input.start_at
      ? await writeShowStart(env, jwt, (data[0] as { id: string }).id, input.start_at)
      : null;
    // A new gig has no running order yet (ADR-090): the five fields are null,
    // as the five columns used to be.
    return json({ performance: { ...data[0], ...EMPTY_TIMESLOTS, start_at: startAt } }, 201);
  } catch (err) {
    // RPC RAISEs: 22023 invalid input → 400, 42501 permission → 403.
    return pgErrorResponse(
      err,
      { route: 'POST /api/performances', requestId: locals.requestId },
      {
        codes: {
          '22023': { status: 400, error: 'invalid_input' },
          '42501': { status: 403, error: 'forbidden' },
        },
      },
    );
  }
};
