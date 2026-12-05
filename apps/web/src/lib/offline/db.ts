/**
 * Offline: the IndexedDB schema, with the query cache kept on the device
 * (ADR-144, `query-cache.ts`) + the write queue (D-PRE-08).
 *
 * The write queue is still schema only: no mutation is enqueued yet. It lands
 * when a network drop should buffer a change instead of losing it.
 *
 * Schema versioning (when adding/changing stores in the future):
 *   1. Bump `DB_VERSION`.
 *   2. Extend the `upgrade` callback with the previous-version branch — IDB
 *      gives you the old version, run additive migrations conditionally.
 *   3. Never rename or delete a store without a migration path; users with
 *      pending writes in `write_queue` would lose them.
 */

import { type DBSchema, type IDBPDatabase, openDB } from 'idb';
import type { PersistedQueryCache, PersistedQueryEntry, QueryCacheStore } from './query-cache';

export const DB_NAME = 'zerotour-offline';
export const DB_VERSION = 3;

/** The one key of `query_cache`: a device holds one user's boot cache + meta. */
const QUERY_CACHE_KEY = 'query-client';

export type WriteQueueMethod = 'POST' | 'PATCH' | 'PUT' | 'DELETE';

export interface QueuedWrite {
  /** Auto-incrementing primary key (from `autoIncrement: true`). */
  id?: number;
  /** Absolute or path-relative URL the request should target on replay. */
  url: string;
  method: WriteQueueMethod;
  /** JSON-serialised body. null for methods that carry no body. */
  body: string | null;
  /**
   * Non-secret headers that the request needs for replay (e.g.
   * `content-type: application/json`). Auth headers are NOT stored — the
   * replayer attaches the current JWT at send time so a stale token from
   * the queue can't bypass a sign-out.
   */
  headers: Record<string, string>;
  queuedAt: number;
  /** Number of failed replay attempts. The replayer may give up after N. */
  retries: number;
}

interface ZeroTourOfflineDB extends DBSchema {
  query_cache: {
    key: string;
    value: PersistedQueryCache;
  };
  /** Secondary per-query entries (Planner, Conversations, Books, records) written
      incrementally so warm boot only deserializes Hoy's small `query-client`
      record and background updates never re-serialize the whole cache. */
  query_entries: {
    key: string;
    value: PersistedQueryEntry;
  };
  write_queue: {
    key: number;
    value: QueuedWrite;
    indexes: { 'by-queuedAt': number };
  };
}

let dbPromise: Promise<IDBPDatabase<ZeroTourOfflineDB>> | null = null;

/**
 * Open the schema without using it. Triggers `upgrade` so v1 stores exist
 * in DevTools → Application → IndexedDB even before any data is written.
 * Browser-only; safe to fire-and-forget. Idempotent.
 */
export function prewarmDB(): void {
  if (typeof indexedDB === 'undefined') return;
  void getDB().catch((e) => console.warn('[offline] prewarmDB failed:', e));
}

/**
 * Lazy singleton — first caller opens (and runs upgrade if needed); later
 * callers reuse the same connection. Browser-only; throws on the server.
 */
export function getDB(): Promise<IDBPDatabase<ZeroTourOfflineDB>> {
  if (typeof indexedDB === 'undefined') {
    throw new Error('getDB() requires a browser environment.');
  }
  if (!dbPromise) {
    dbPromise = openDB<ZeroTourOfflineDB>(DB_NAME, DB_VERSION, {
      upgrade(db, oldVersion) {
        // Initial schema (v1). Its `read_cache` (per-URL reads) was never
        // written to; v2 replaces it with `query_cache`.
        if (oldVersion < 1) {
          const writes = db.createObjectStore('write_queue', {
            keyPath: 'id',
            autoIncrement: true,
          });
          writes.createIndex('by-queuedAt', 'queuedAt');
        }
        // v2: the query cache kept on the device (ADR-144), one record.
        if (oldVersion < 2) {
          // The v1 store is not in the v2 type: name it untyped to drop it.
          const names = db.objectStoreNames as DOMStringList;
          if (names.contains('read_cache')) (db as unknown as IDBDatabase).deleteObjectStore('read_cache');
          db.createObjectStore('query_cache');
        }
        // v3: secondary per-query store for non-boot lenses so boot only reads
        // Hoy's queries and non-boot writes update a single entry.
        if (oldVersion < 3) {
          db.createObjectStore('query_entries');
        }
      },
    });
  }
  return dbPromise;
}

// ── Query cache ─────────────────────────────────────────────────────────

/** The device store behind `query-cache.ts`. */
export function idbQueryCacheStore(): QueryCacheStore {
  return {
    get: async () => (await getDB()).get('query_cache', QUERY_CACHE_KEY),
    set: async (record) => {
      await (await getDB()).put('query_cache', record, QUERY_CACHE_KEY);
    },
    clear: async () => {
      const db = await getDB();
      const tx = db.transaction(['query_cache', 'query_entries', 'write_queue'], 'readwrite');
      await Promise.all([
        tx.objectStore('query_cache').clear(),
        tx.objectStore('query_entries').clear(),
        tx.objectStore('write_queue').clear(),
        tx.done,
      ]);
    },
    getEntries: async () => (await getDB()).getAll('query_entries'),
    putEntries: async (entries) => {
      if (entries.length === 0) return;
      const db = await getDB();
      const tx = db.transaction('query_entries', 'readwrite');
      const store = tx.objectStore('query_entries');
      for (const entry of entries) void store.put(entry, entry.queryHash);
      await tx.done;
    },
    deleteEntries: async (queryHashes) => {
      if (queryHashes.length === 0) return;
      const db = await getDB();
      const tx = db.transaction('query_entries', 'readwrite');
      const store = tx.objectStore('query_entries');
      for (const hash of queryHashes) void store.delete(hash);
      await tx.done;
    },
  };
}

// ── Write queue helpers ─────────────────────────────────────────────────

/** Enqueue a mutation for later replay. Returns the new auto-id. */
export async function enqueueWrite(
  entry: Omit<QueuedWrite, 'id' | 'queuedAt' | 'retries'>,
): Promise<number> {
  const db = await getDB();
  const full: Omit<QueuedWrite, 'id'> = {
    ...entry,
    queuedAt: Date.now(),
    retries: 0,
  };
  return db.add('write_queue', full as QueuedWrite);
}

/** All pending writes ordered oldest-first. */
export async function listQueuedWrites(): Promise<QueuedWrite[]> {
  const db = await getDB();
  return db.getAllFromIndex('write_queue', 'by-queuedAt');
}

/** Remove a successfully-replayed write. Idempotent. */
export async function dequeueWrite(id: number): Promise<void> {
  const db = await getDB();
  await db.delete('write_queue', id);
}

/** Remove all pending queued writes (e.g., on logout or user switch). */
export async function clearWriteQueue(): Promise<void> {
  const db = await getDB();
  await db.clear('write_queue');
}

/** Increment the retry count after a failed replay. */
export async function bumpWriteRetries(id: number): Promise<void> {
  const db = await getDB();
  const tx = db.transaction('write_queue', 'readwrite');
  const existing = await tx.store.get(id);
  if (existing) {
    existing.retries += 1;
    await tx.store.put(existing);
  }
  await tx.done;
}
