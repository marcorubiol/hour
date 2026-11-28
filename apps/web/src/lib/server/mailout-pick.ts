/**
 * Quién se queda fuera de un envío al crearlo (C8, ADR-264): lo firme de esta
 * temporada y «no esta vez» (`mailoutPickOut`). Las lecturas van en lotes de
 * `in.(…)` (`batches`, el límite de URL de cualquier proxy) y por POST los
 * bolos; el último de fuera, con los filtros del turno (sin las automáticas).
 * La base lo vuelve a mirar al poner en cola (`queue_mailout`: `not_now` y
 * `booked`).
 */

import { pgGet, type SupabaseEnv } from '$lib/supabase';
import { batches } from '$lib/server/mailout-list';
import { loadConversationBolos } from '$lib/server/conversation-overview';
import { TURN_KINDS } from '$lib/conversation-overview';
import { mailoutPickOut, type PickOut } from '$lib/mailout-pick';

type Facts = { id: string; not_now_at: string | null; not_now_until: string | null; last_in: { occurred_at: string }[] | null };

export async function mailoutLeftOut(
  env: SupabaseEnv,
  jwt: string,
  ids: readonly string[],
  now: Date,
  seasonStart: string,
): Promise<{ out: Set<string>; counts: Record<PickOut, number> }> {
  const [factPages, bolos] = await Promise.all([
    Promise.all(
      batches(ids).map((part) =>
        pgGet<Facts>(env, 'conversation', jwt, {
          search: {
            select: 'id,not_now_at,not_now_until,last_in:conversation_event(occurred_at)',
            id: `in.(${part.join(',')})`,
            'last_in.direction': 'eq.inbound',
            'last_in.kind': `in.(${TURN_KINDS.join(',')})`,
            'last_in.metadata->>auto': 'is.null',
            'last_in.order': 'occurred_at.desc',
            'last_in.limit': '1',
          },
        }),
      ),
    ),
    loadConversationBolos(env, jwt, [...ids]),
  ]);
  const counts: Record<PickOut, number> = { firm: 0, not_now: 0 };
  const out = new Set<string>();
  for (const c of factPages.flatMap((p) => p.data)) {
    const why = mailoutPickOut(
      { not_now_at: c.not_now_at, not_now_until: c.not_now_until, last_in: c.last_in?.[0] ?? null, bolos: bolos.get(c.id) ?? [] },
      now,
      seasonStart,
    );
    if (why) {
      counts[why] += 1;
      out.add(c.id);
    }
  }
  return { out, counts };
}
