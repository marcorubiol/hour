import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET } from './+server';

const JWT = `eyJhbGciOiJIUzI1NiJ9.${btoa(JSON.stringify({ sub: 'user-1', exp: 9999999999 })).replace(/=+$/, '')}.sig`;
const WS = '22222222-2222-4222-8222-222222222222';

function event(env: Record<string, unknown> = {}) {
  return {
    request: new Request(`https://zerotour.test/api/maps/place?workspace_id=${WS}&refs=google:ChIJ1&lang=es`, { headers: { authorization: `Bearer ${JWT}` } }),
    url: new URL(`https://zerotour.test/api/maps/place?workspace_id=${WS}&refs=google:ChIJ1&lang=es`),
    platform: { env: { PUBLIC_SUPABASE_URL: 'https://x.supabase.co', PUBLIC_SUPABASE_ANON_KEY: 'anon', GOOGLE_MAPS_SERVER_KEY: 'k', SUPABASE_SERVICE_ROLE_KEY: 'svc', ...env } },
    locals: { requestId: 'r' },
  } as unknown as Parameters<typeof GET>[0];
}

afterEach(() => vi.restoreAllMocks());

describe('GET /api/maps/place (review 1: no open proxy)', () => {
  it('a token the base refuses: 401, and nothing asked of Google nor the quota', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"message":"JWT invalid"}', { status: 401 }));
    expect((await GET(event())).status).toBe(401);
    expect(f).toHaveBeenCalledTimes(1);
    expect(String(f.mock.calls[0]![0])).toContain('/rest/v1/workspace');
  });

  it('a space the session cannot read: 404, nothing spent', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('[]'));
    expect((await GET(event())).status).toBe(404);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('a member: the quota, then Place Details', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const u = String(input);
      if (u.includes('/rest/v1/workspace')) return new Response(JSON.stringify([{ id: WS }]));
      if (u.includes('/rpc/maps_take')) return new Response('true');
      return new Response(JSON.stringify({ displayName: { text: 'Casa Pepe' }, formattedAddress: 'Calle 1', googleMapsUri: 'https://maps.google.com/?cid=1' }));
    });
    const res = await GET(event());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ items: { 'google:ChIJ1': { name: 'Casa Pepe', address: 'Calle 1', maps_uri: 'https://maps.google.com/?cid=1' } } });
    expect(f).toHaveBeenCalledTimes(3);
  });
});
