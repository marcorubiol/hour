/**
 * Pure offline write-queue rules & replay runner (Road mode / ADR-146).
 *
 * Only safe, bounded field writes are queued when the device is offline:
 *   - Private notes (`POST /api/notes`, `PATCH /api/notes/:id`)
 *   - Quick tasks (`POST /api/tasks`, `PATCH /api/tasks/:id`)
 *   - In-app «Llego tarde» notices (`POST /api/performances/:id/late`)
 *
 * Auth headers are NEVER persisted in IndexedDB: the replayer sends via the
 * current authenticated cookie session (`mutateJSON`), and `wipeQueryCache()`
 * clears `write_queue` on logout / user switch so writes never cross accounts.
 */

import type { QueuedWrite, WriteQueueMethod } from './db';

export const MAX_WRITE_RETRIES = 10;

const ALLOWED_PATTERNS: Array<{ method: WriteQueueMethod; re: RegExp; invalidates: string[][] }> = [
  { method: 'POST', re: /^\/api\/notes$/, invalidates: [['notes'], ['notes', 'unplaced']] },
  { method: 'PATCH', re: /^\/api\/notes\/[^/?#]+$/, invalidates: [['notes'], ['notes', 'unplaced']] },
  { method: 'POST', re: /^\/api\/tasks$/, invalidates: [['tasks']] },
  { method: 'PATCH', re: /^\/api\/tasks\/[^/?#]+$/, invalidates: [['tasks']] },
  {
    method: 'POST',
    re: /^\/api\/performances\/[^/?#]+\/late$/,
    invalidates: [['late-notices'], ['performance']],
  },
];

export function isQueueableWrite(method: string, url: string): method is WriteQueueMethod {
  const upper = method.toUpperCase();
  const path = url.split('?')[0] ?? '';
  return ALLOWED_PATTERNS.some((p) => p.method === upper && p.re.test(path));
}

export function queryKeysForQueuedWrite(method: string, url: string): string[][] {
  const upper = method.toUpperCase();
  const path = url.split('?')[0] ?? '';
  for (const p of ALLOWED_PATTERNS) {
    if (p.method === upper && p.re.test(path)) return p.invalidates;
  }
  return [];
}

export interface ReplayStore {
  list: () => Promise<QueuedWrite[]>;
  dequeue: (id: number) => Promise<void>;
  bumpRetries: (id: number) => Promise<void>;
}

export type ReplayOutcome =
  | { kind: 'ok' }
  | { kind: 'permanent_error'; status: number }
  | { kind: 'retryable_error' };

export interface ReplaySummary {
  replayed: number;
  dropped: number;
  remaining: number;
  invalidatedKeys: string[][];
}

/**
 * Replays queued writes strictly in FIFO order:
 * - `ok` → dequeue and collect TanStack query keys to invalidate.
 * - `permanent_error` (e.g. 400/403/404) → drop so one bad write cannot block the queue.
 * - `retryable_error` (offline / 5xx / 429) → increment retries (drop if >= MAX_WRITE_RETRIES) and stop.
 */
export async function replayQueuedWrites(
  store: ReplayStore,
  send: (item: QueuedWrite) => Promise<ReplayOutcome>,
): Promise<ReplaySummary> {
  const items = await store.list();
  let replayed = 0;
  let dropped = 0;
  const invalidatedKeys: string[][] = [];

  for (let i = 0; i < items.length; i += 1) {
    const item = items[i]!;
    if (item.id == null) continue;
    if (item.retries >= MAX_WRITE_RETRIES) {
      await store.dequeue(item.id);
      dropped += 1;
      continue;
    }

    const res = await send(item);
    if (res.kind === 'ok') {
      await store.dequeue(item.id);
      replayed += 1;
      invalidatedKeys.push(...queryKeysForQueuedWrite(item.method, item.url));
    } else if (res.kind === 'permanent_error') {
      await store.dequeue(item.id);
      dropped += 1;
    } else {
      if (item.retries + 1 >= MAX_WRITE_RETRIES) {
        await store.dequeue(item.id);
        dropped += 1;
      } else {
        await store.bumpRetries(item.id);
      }
      break;
    }
  }

  const left = await store.list();
  return { replayed, dropped, remaining: left.length, invalidatedKeys };
}
