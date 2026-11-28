/**
 * ONE COUNT OF WHAT IS OURS (S12, revisión de usabilidad 28-11).
 *
 * «¿A quién respondo hoy?» had three answers: 5 in the Planner's margin,
 * «1 llamada · 7 respuestas» in Hoy and 11 in Conversations. The margin and
 * Hoy read the Conversations panel's block, which is cut at five rows for
 * drawing (`BLOCK_ROWS`); Conversations counted them all. Now the three read
 * the same list with the same rule:
 *
 * - the rule is `dueReason` (a reply we owe, or a follow-up whose day has
 *   come), the turn rule of the list, the chip and the record;
 * - the list is the overview's `due.ours` (every row, uncut), or, where the
 *   overview is not read (Hoy on a phone), `oursToAnswer` over the rows at
 *   hand, the same rule;
 * - the count is `answerCount` of that list.
 *
 * Conversations' «Nos toca» should count `answerCount(overview.due.ours)`
 * (it equals `due.count`): the same figure as Hoy's pills and the margin.
 */
import { dueReason, type DueReason, type OverviewInput, type TurnRow } from './conversation-overview';

export type AnswerInput = TurnRow & Pick<OverviewInput, 'next_action_at'>;

/** The rows that are ours to answer, each with its reason, in the list's order:
    replies first (the newest on top), then follow-ups (the most overdue first). */
export function oursToAnswer<R extends AnswerInput>(rows: readonly R[], now: Date): Array<{ row: R; reason: DueReason }> {
  const out: Array<{ row: R; reason: DueReason; key: number }> = [];
  for (const row of rows) {
    const reason = dueReason(row, now);
    if (!reason) continue;
    const key =
      reason === 'reply' ? -Date.parse(row.last?.occurred_at ?? '') : 1e15 + Date.parse(row.next_action_at ?? '');
    out.push({ row, reason, key: Number.isFinite(key) ? key : 0 });
  }
  return out.sort((a, b) => a.key - b.key).map(({ row, reason }) => ({ row, reason }));
}

/** How many, by reason: the one figure Hoy, the margin and Conversations say. */
export function answerCount(list: readonly { reason: DueReason | string }[]): { replies: number; followUps: number; total: number } {
  const replies = list.filter((x) => x.reason === 'reply').length;
  const followUps = list.filter((x) => x.reason === 'follow_up').length;
  return { replies, followUps, total: replies + followUps };
}
