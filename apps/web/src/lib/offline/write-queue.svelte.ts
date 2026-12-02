/**
 * Reactive browser controller for the offline write queue (Road mode / ADR-146).
 */

import type { QueryClient } from '@tanstack/svelte-query';
import { ApiError, mutateJSON, NetworkError } from '$lib/api';
import { bumpWriteRetries, dequeueWrite, enqueueWrite, listQueuedWrites } from './db';
import { isQueueableWrite, replayQueuedWrites, type ReplayStore } from './write-queue';

export const offlineQueue = $state<{
  pending: number;
  syncing: boolean;
}>({
  pending: 0,
  syncing: false,
});

const idbStore: ReplayStore = {
  list: listQueuedWrites,
  dequeue: dequeueWrite,
  bumpRetries: bumpWriteRetries,
};

export async function refreshOfflineQueueCount(): Promise<number> {
  if (typeof indexedDB === 'undefined') return 0;
  try {
    const items = await listQueuedWrites();
    offlineQueue.pending = items.length;
    return items.length;
  } catch {
    return 0;
  }
}

/**
 * Send a mutation, falling back to the IndexedDB write queue when offline or
 * on a network drop (only for allowlisted road-mode writes).
 */
export async function queueableMutateJSON<T = unknown>(
  method: string,
  url: string,
  body?: unknown,
): Promise<{ data: T | null; queued: boolean }> {
  const canQueue = typeof indexedDB !== 'undefined' && isQueueableWrite(method, url);
  const offlineNow = typeof navigator !== 'undefined' && navigator.onLine === false;

  if (canQueue && offlineNow) {
    await enqueueWrite({
      method,
      url,
      body: body === undefined ? null : JSON.stringify(body),
      headers: body === undefined ? {} : { 'content-type': 'application/json' },
    });
    await refreshOfflineQueueCount();
    return { data: null, queued: true };
  }

  try {
    const data = await mutateJSON<T>(method, url, body);
    return { data, queued: false };
  } catch (err) {
    if (canQueue && err instanceof NetworkError) {
      await enqueueWrite({
        method,
        url,
        body: body === undefined ? null : JSON.stringify(body),
        headers: body === undefined ? {} : { 'content-type': 'application/json' },
      });
      await refreshOfflineQueueCount();
      return { data: null, queued: true };
    }
    throw err;
  }
}

let flushInFlight: Promise<number> | null = null;

/** Flush all queued offline writes FIFO and invalidate affected TanStack queries. */
export async function flushWriteQueue(queryClient?: QueryClient): Promise<number> {
  if (typeof indexedDB === 'undefined') return 0;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    await refreshOfflineQueueCount();
    return 0;
  }
  if (flushInFlight) return flushInFlight;

  flushInFlight = (async () => {
    offlineQueue.syncing = true;
    try {
      const summary = await replayQueuedWrites(idbStore, async (item) => {
        try {
          const parsedBody = item.body ? (JSON.parse(item.body) as unknown) : undefined;
          await mutateJSON(item.method, item.url, parsedBody);
          return { kind: 'ok' };
        } catch (err) {
          if (err instanceof ApiError) {
            // 401/408/429 or 5xx may recover later; other 4xx are permanent rejections.
            if (err.status >= 400 && err.status < 500 && err.status !== 401 && err.status !== 408 && err.status !== 429) {
              return { kind: 'permanent_error', status: err.status };
            }
          }
          return { kind: 'retryable_error' };
        }
      });

      offlineQueue.pending = summary.remaining;
      if (queryClient && summary.invalidatedKeys.length > 0) {
        const seen = new Set<string>();
        for (const key of summary.invalidatedKeys) {
          const sig = key.join(':');
          if (seen.has(sig)) continue;
          seen.add(sig);
          void queryClient.invalidateQueries({ queryKey: key });
        }
      }
      return summary.replayed;
    } finally {
      offlineQueue.syncing = false;
      flushInFlight = null;
    }
  })();

  return flushInFlight;
}

/** Attach online replay listener and sync pending writes on shell boot. */
export function startWriteQueueSync(queryClient: QueryClient): () => void {
  if (typeof window === 'undefined') return () => {};
  void refreshOfflineQueueCount().then((n) => {
    if (n > 0 && navigator.onLine) void flushWriteQueue(queryClient);
  });
  const onOnline = () => {
    void flushWriteQueue(queryClient);
  };
  window.addEventListener('online', onOnline);
  return () => window.removeEventListener('online', onOnline);
}
