import { describe, expect, test } from 'vitest';
import type { QueuedWrite } from './db';
import {
  isQueueableWrite,
  MAX_WRITE_RETRIES,
  queryKeysForQueuedWrite,
  replayQueuedWrites,
  type ReplayStore,
} from './write-queue';

function makeStore(initial: QueuedWrite[]): { store: ReplayStore; rows: QueuedWrite[] } {
  const rows = initial.map((r) => ({ ...r }));
  return {
    rows,
    store: {
      list: async () => rows.map((r) => ({ ...r })),
      dequeue: async (id) => {
        const idx = rows.findIndex((r) => r.id === id);
        if (idx >= 0) rows.splice(idx, 1);
      },
      bumpRetries: async (id) => {
        const r = rows.find((x) => x.id === id);
        if (r) r.retries += 1;
      },
    },
  };
}

describe('offline write-queue (Road mode)', () => {
  test('allowlists only safe field writes', () => {
    expect(isQueueableWrite('POST', '/api/notes')).toBe(true);
    expect(isQueueableWrite('PATCH', '/api/notes/abc-123')).toBe(true);
    expect(isQueueableWrite('POST', '/api/tasks')).toBe(true);
    expect(isQueueableWrite('PATCH', '/api/tasks/t-1')).toBe(true);
    expect(isQueueableWrite('POST', '/api/performances/p-1/late')).toBe(true);
    expect(isQueueableWrite('DELETE', '/api/notes/abc-123')).toBe(false);
    expect(isQueueableWrite('POST', '/api/invoices')).toBe(false);
    expect(queryKeysForQueuedWrite('POST', '/api/notes')).toEqual([['notes'], ['notes', 'unplaced']]);
  });

  test('replays FIFO, drops permanent 4xx errors, and stops on retryable network failure', async () => {
    const { store, rows } = makeStore([
      { id: 1, method: 'POST', url: '/api/notes', body: '{"body":"a"}', headers: {}, queuedAt: 1, retries: 0 },
      { id: 2, method: 'PATCH', url: '/api/tasks/t1', body: '{"status":"done"}', headers: {}, queuedAt: 2, retries: 0 },
      { id: 3, method: 'POST', url: '/api/performances/p1/late', body: '{"minutes":10}', headers: {}, queuedAt: 3, retries: 0 },
      { id: 4, method: 'POST', url: '/api/notes', body: '{"body":"b"}', headers: {}, queuedAt: 4, retries: 0 },
    ]);

    const sent: number[] = [];
    const summary = await replayQueuedWrites(store, async (item) => {
      sent.push(item.id!);
      if (item.id === 1) return { kind: 'ok' };
      if (item.id === 2) return { kind: 'permanent_error', status: 400 };
      return { kind: 'retryable_error' };
    });

    expect(sent).toEqual([1, 2, 3]);
    expect(summary).toMatchObject({ replayed: 1, dropped: 1, remaining: 2 });
    expect(summary.invalidatedKeys).toEqual([['notes'], ['notes', 'unplaced']]);
    expect(rows.map((r) => ({ id: r.id, retries: r.retries }))).toEqual([
      { id: 3, retries: 1 },
      { id: 4, retries: 0 },
    ]);
  });

  test('drops an entry once it reaches MAX_WRITE_RETRIES', async () => {
    const { store, rows } = makeStore([
      {
        id: 1,
        method: 'POST',
        url: '/api/notes',
        body: '{}',
        headers: {},
        queuedAt: 1,
        retries: MAX_WRITE_RETRIES - 1,
      },
    ]);
    const summary = await replayQueuedWrites(store, async () => ({ kind: 'retryable_error' }));
    expect(summary).toMatchObject({ replayed: 0, dropped: 1, remaining: 0 });
    expect(rows).toHaveLength(0);
  });
});
