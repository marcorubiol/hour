import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET } from './+server';

const ENV = { PUBLIC_SUPABASE_URL: 'https://example.supabase.co', PUBLIC_SUPABASE_ANON_KEY: 'anon-key' };
const JWT = `eyJhbGciOiJIUzI1NiJ9.${btoa(JSON.stringify({ sub: 'user-1', exp: 9999999999 })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}.sig`;
const ID = '0b0b0b0b-0000-4000-8000-000000000047';

function event() {
  const headers = new Headers({ authorization: `Bearer ${JWT}` });
  return {
    request: new Request(`https://zerotour.test/api/performances/${ID}/ordinal`, { headers }),
    params: { key: ID },
    platform: { env: ENV },
    locals: { requestId: 'req-1' },
  } as unknown as Parameters<typeof GET>[0];
}

/** The 47th of its show, in June (the last stretch of a September season). */
const PERF = { id: ID, project_id: 'pr-1', workspace_id: 'ws-1', performed_at: '2027-06-20', status: 'confirmed', workspace: { season_start_month: 9 } };

function backend(o: { reads: boolean; role: string | null }) {
  const counts: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = decodeURIComponent(String(input));
    if (url.endsWith('/rpc/has_permission')) return new Response(JSON.stringify(o.reads));
    if (url.includes('/rest/v1/membership?')) return new Response(JSON.stringify(o.role ? [{ workspace_role: o.role }] : []));
    if (url.includes('/rest/v1/performance?') && url.includes(`id=eq.${ID}`)) return new Response(JSON.stringify([PERF]));
    if (url.includes('/rest/v1/performance?')) {
      counts.push(url);
      // RLS reads as the caller: what they see is all they could count.
      if (url.includes('performed_at=lt.')) return new Response('[{"id":"x"}]', { headers: { 'content-range': '0-0/46' } });
      return new Response('[]');
    }
    throw new Error(`unexpected fetch: ${url}`);
  });
  return counts;
}

async function ordinal() {
  const res = await GET(event());
  expect(res.status).toBe(200);
  return ((await res.json()) as { ordinal: unknown }).ordinal;
}

afterEach(() => vi.restoreAllMocks());

describe('GET /api/performances/:id/ordinal: who hears the count (review of 02-12)', () => {
  it('a guest by chain (no read of the show) hears nothing, and nothing is counted', async () => {
    const counts = backend({ reads: false, role: null });
    expect(await ordinal()).toEqual({ n: null, seasonLast: false });
    expect(counts).toEqual([]);
  });

  it('a member of one project hears the figure, never the season\'s last', async () => {
    const counts = backend({ reads: true, role: 'member' });
    expect(await ordinal()).toEqual({ n: 47, seasonLast: false });
    expect(counts.some((u) => u.includes('workspace_id=eq.'))).toBe(false);
  });

  it('the space\'s owner hears both; the season\'s last asks one row, not a count', async () => {
    const counts = backend({ reads: true, role: 'owner' });
    expect(await ordinal()).toEqual({ n: 47, seasonLast: true });
    expect(counts.find((u) => u.includes('workspace_id=eq.'))).toContain('limit=1');
  });
});
