import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET } from './+server';

const ENV = { PUBLIC_SUPABASE_URL: 'https://example.supabase.co', PUBLIC_SUPABASE_ANON_KEY: 'anon' };
const ID = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';

function event() {
  return {
    request: new Request(`https://zerotour.test/api/projects/${ID}/editors`, { headers: { authorization: 'Bearer jwt' } }),
    params: { id: ID },
    platform: { env: ENV },
    locals: { requestId: 'req-1' },
  } as unknown as Parameters<typeof GET>[0];
}

afterEach(() => vi.restoreAllMocks());

describe('GET /api/projects/[id]/editors (229, ADR-334)', () => {
  it('before its migration (PGRST202) still says whether the caller edits, from has_permission', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/rpc/project_editors')) {
        return new Response(JSON.stringify({ code: 'PGRST202', message: 'Could not find the function' }), { status: 404 });
      }
      if (url.endsWith('/rpc/has_permission')) return new Response('true');
      throw new Error(`unexpected fetch: ${url}`);
    });
    const res = await GET(event());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ project_id: ID, can_edit: true, can_grant: false, editors: [], candidates: [], pending: true });
  });

  it('a show the caller does not see is a 404', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ code: '42501', message: 'project not found' }), { status: 403 }),
    );
    expect((await GET(event())).status).toBe(404);
  });
});
