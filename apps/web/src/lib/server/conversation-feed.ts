/**
 * La lectura común de Conversaciones (ADR-138, fase 3 de etiquetas):
 * conversaciones e hilos en una lista (`conversation_feed`), con el turno
 * derivado por el módulo del panel (`feedView`) y el nombre de quien escribió
 * el último mensaje de cada hilo.
 */

import { pgGet, pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { firstLine } from '$lib/mail';
import { feedView, type ConversationFeedResponse, type ConversationFeedView, type FeedConversation } from '$lib/conversation-feed';
import { authorNames } from '$lib/server/threads';
import { loadConversationBolos } from '$lib/server/conversation-overview';
import type { ConversationBolo } from '$lib/conversation-relation';

export interface ConversationFeedQuery {
  projectIds: string[];
  workspaceIds: string[];
  /** null = Todas; `team` = los hilos; una clave = esa etiqueta. */
  tag: string | null;
  q: string | null;
  limit: number;
}

/** Conversaciones por lectura de la primera línea, y lo que se guarda de ella. */
const SNIPPET_BATCH = 50;
const SNIPPET_CHARS = 140;

/**
 * Lo apuntado a mano no tiene asunto (H3, 28-11): la fila dice la primera
 * línea de lo último dicho. Un evento por conversación: el de su `last`.
 */
export async function lastSnippets(env: SupabaseEnv, jwt: string, rows: readonly FeedConversation[]): Promise<Map<string, string>> {
  const mute = rows.filter((r) => r.last && !r.last.subject);
  const out = new Map<string, string>();
  const parts = Array.from({ length: Math.ceil(mute.length / SNIPPET_BATCH) }, (_, i) => mute.slice(i * SNIPPET_BATCH, (i + 1) * SNIPPET_BATCH));
  await Promise.all(
    parts.map(async (part) => {
      const search = new URLSearchParams({
        select: 'conversation_id,occurred_at,body,cm:channel_message(body)',
        conversation_id: `in.(${part.map((r) => r.id).join(',')})`,
        occurred_at: `in.(${part.map((r) => `"${r.last!.occurred_at}"`).join(',')})`,
      });
      type Row = { conversation_id: string; occurred_at: string; body: string | null; cm?: { body: string | null } | null };
      const { data } = await pgGet<Row>(env, 'conversation_event', jwt, { search });
      for (const e of data) {
        const r = part.find((p) => p.id === e.conversation_id);
        const line = firstLine(e.body ?? e.cm?.body).slice(0, SNIPPET_CHARS);
        if (r && line && Date.parse(e.occurred_at) === Date.parse(r.last!.occurred_at)) out.set(r.id, line);
      }
    }),
  );
  return out;
}

export async function loadConversationFeed(
  env: SupabaseEnv,
  jwt: string,
  me: string,
  query: ConversationFeedQuery,
  now: Date,
): Promise<ConversationFeedView> {
  const { data } = await pgPostRpc<ConversationFeedResponse>(env, 'conversation_feed', jwt, {
    p_project_ids: query.projectIds.length > 0 ? query.projectIds : null,
    p_workspace_ids: query.workspaceIds.length > 0 ? query.workspaceIds : null,
    p_tag: query.tag,
    p_q: query.q,
    p_limit: query.limit,
  });
  const res = data[0] ?? { items: [], more: false };
  // Un trato hecho no da turno (`turnOf`): los bolos, sólo de las que nos escribieron lo último.
  const inbound = res.items.flatMap((r) => (r.kind === 'conversation' && r.last?.direction === 'inbound' ? [r.id] : []));
  const [bolos, snippets] = await Promise.all([
    inbound.length > 0 ? loadConversationBolos(env, jwt, inbound) : new Map<string, ConversationBolo[]>(),
    lastSnippets(env, jwt, res.items.filter((r): r is FeedConversation => r.kind === 'conversation')),
  ]);
  const items = res.items.map((r) => {
    if (r.kind !== 'conversation') return r;
    const own = bolos.get(r.id);
    const snippet = snippets.get(r.id);
    return {
      ...r,
      ...(own ? { bolos: own.map(({ status, first_performed_at, last_performed_at }) => ({ status, first_performed_at, last_performed_at })) } : {}),
      ...(snippet && r.last ? { last: { ...r.last, snippet } } : {}),
    };
  });
  const authorIds = res.items.flatMap((r) => (r.kind === 'thread' ? [r.last_message.author_id] : []));
  return { me, items: feedView(items, now), more: res.more, authors: await authorNames(env, jwt, authorIds) };
}
