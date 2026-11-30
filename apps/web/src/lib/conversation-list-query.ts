/**
 * The reads Conversaciones paints first, one builder for each key and URL:
 * the stages' list (`GET /api/conversations`, ConversationTable) and the
 * panel with the stages' figures (`GET /api/conversations/overview`, the
 * lens). The lens and the frame's warm-up (`$lib/lens-warm`) ask with the
 * same key, so what the warm-up fetched the lens finds (30-11: the warm-up
 * still asked the chats feed the lens stopped painting with the stages,
 * ADR-261, and the first tap waited for two reads in a row).
 */
import { fetchJSON } from './api';
import type { MailoutPick, OverviewResponse, TempFilter } from './conversation-overview';
import type { Relation } from './conversation-relation';
import { DEFAULT_ORDER, type Orden } from './conversation-order';
import type { Stage } from './conversation-stage';

export interface ConversationFilters {
  projectIds?: string[];
  lineId?: string;
  /** One organization's conversations, across its projects (ADR-159). */
  organizationId?: string;
  workspaceIds?: string[];
  q?: string;
  /** One relation (ADR-138), derived like the dashboard's filters. */
  relacion?: Relation;
  /** The dashboard's derived filters (ADR-117): global lens only. */
  turno?: 'nuestro' | 'suyo';
  temp?: TempFilter;
  /** Only the current season; `lineIds` (pinned lines) narrow it. */
  temporada?: boolean;
  lineIds?: string[];
  /** One line (ADR-135): its id, or `sin`; with `temporada`, of the season. */
  linea?: string;
  /** A mailout's batch as a filter (ADR-126 § 9, plan de la lista § 5). */
  envio?: string;
  r?: MailoutPick;
  /** «Filtrar» by area and type (ADR-177): a city, a kind of organization or `solo`. */
  zona?: string;
  clase?: string;
  /** The stage of the season (ADR-261). */
  etapa?: Stage;
  /** The lens chip's tag key (ADR-138, fase 2); untagged rows read as `sales`. */
  etiqueta?: string;
  /** The lens's order (plan de la lista § 4); a module leaves it out and gets the next step's. */
  orden?: Orden;
  /** Hold the query (e.g. while a sidebar selection hasn't resolved). */
  enabled?: boolean;
}

export interface ConversationsResponse<T = unknown> {
  total: number;
  limit: number;
  offset: number;
  items: T[];
}

/** One page of the list. */
export const CONVERSATION_LIST_LIMIT = 50;

export function conversationListParams(f: ConversationFilters, o: number): string {
  const p = new URLSearchParams();
  if (f.relacion) p.set('relacion', f.relacion);
  if (f.etiqueta) p.set('etiqueta', f.etiqueta);
  if (f.orden) p.set('orden', f.orden);
  if (f.projectIds && f.projectIds.length > 0) p.set('project_ids', f.projectIds.join(','));
  if (f.lineId) p.set('line_id', f.lineId);
  if (f.organizationId) p.set('organization_id', f.organizationId);
  if (f.workspaceIds && f.workspaceIds.length > 0) p.set('workspace_ids', f.workspaceIds.join(','));
  if (f.q) p.set('q', f.q);
  if (f.turno) p.set('turno', f.turno);
  if (f.temp) p.set('temp', f.temp);
  if (f.envio) {
    p.set('envio', f.envio);
    if (f.r) p.set('r', f.r);
  }
  if (f.linea) p.set('linea', f.linea);
  if (f.zona) p.set('zona', f.zona);
  if (f.clase) p.set('clase', f.clase);
  if (f.etapa) p.set('etapa', f.etapa);
  if (f.temporada) {
    p.set('temporada', 'actual');
    if (f.lineIds && f.lineIds.length > 0) p.set('line_ids', f.lineIds.join(','));
  }
  p.set('limit', String(CONVERSATION_LIST_LIMIT));
  p.set('offset', String(o));
  return p.toString();
}

/** A page of the list under `f`. The key carries the filters whole: an undefined one leaves no trace in it. */
export function conversationListQueryOptions<T = unknown>(f: ConversationFilters, offset: number) {
  return {
    queryKey: ['conversations', { ...f, limit: CONVERSATION_LIST_LIMIT, offset }] as const,
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      fetchJSON<ConversationsResponse<T>>(`/api/conversations?${conversationListParams(f, offset)}`, signal),
  };
}

/**
 * What the lens lists when it opens with nothing in its address: the stage
 * the figures pick, in the default order, under the scope. The lens builds
 * the same object from its URL (`filters` in its page); the test pins that
 * both make one key.
 */
export function conversationLensOpening(
  filterIds: { projectIds: string[]; workspaceIds: string[] },
  lineIds: string[],
  etapa: Stage,
): ConversationFilters {
  return { projectIds: filterIds.projectIds, workspaceIds: filterIds.workspaceIds, etapa, orden: DEFAULT_ORDER, lineIds, enabled: true };
}

/**
 * The panel's read (one request, ADR-117): the stages' figures and the
 * blocks, with the tag filter. Without a tag it is the very read Hoy makes
 * for its «te toca» (`$lib/waiting-feeds`), under one key: the lens finds
 * what Hoy asked (30-11: two keys, the same answer asked twice).
 */
export function conversationOverviewQueryOptions(
  filterIds: { projectIds: string[]; workspaceIds: string[] },
  lineIds: string[],
  tag: string | null,
) {
  const scope = ['conversation-overview', filterIds.projectIds, filterIds.workspaceIds, lineIds] as const;
  return {
    queryKey: tag ? ([...scope, tag] as const) : scope,
    queryFn: ({ signal }: { signal: AbortSignal }) => {
      const p = new URLSearchParams();
      if (filterIds.projectIds.length > 0) p.set('project_ids', filterIds.projectIds.join(','));
      if (filterIds.workspaceIds.length > 0) p.set('workspace_ids', filterIds.workspaceIds.join(','));
      if (lineIds.length > 0) p.set('line_ids', lineIds.join(','));
      if (tag) p.set('etiqueta', tag);
      return fetchJSON<OverviewResponse>(`/api/conversations/overview?${p}`, signal);
    },
  };
}
