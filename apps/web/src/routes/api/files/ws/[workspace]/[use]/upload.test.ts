import { afterEach, describe, expect, it, vi } from 'vitest';
import { POST } from './+server';

const JWT = `eyJhbGciOiJIUzI1NiJ9.${btoa(JSON.stringify({ sub: 'user-1', exp: 9999999999 })).replace(/=+$/, '')}.sig`;
const WS_B = '22222222-2222-4222-8222-222222222222';
const STAGE_A = '11111111-1111-4111-8111-111111111111';
const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]);

function event(workspace: string, use: string, query: string, put = vi.fn()) {
  const url = `https://zerotour.test/api/files/ws/${workspace}/${use}${query}`;
  return {
    event: {
      request: new Request(url, { method: 'POST', headers: { authorization: `Bearer ${JWT}`, 'content-type': 'application/pdf' }, body: PDF }),
      url: new URL(url),
      params: { workspace, use },
      platform: { env: { PUBLIC_SUPABASE_URL: 'https://x.supabase.co', PUBLIC_SUPABASE_ANON_KEY: 'anon', MEDIA: { put } } },
      locals: { requestId: 'r' },
    } as unknown as Parameters<typeof POST>[0],
    put,
  };
}

afterEach(() => vi.restoreAllMocks());

describe('POST /api/files/ws/:workspace/ticket (B1)', () => {
  it('asks with the folder\'s space, and a leg of another space is a 404 with nothing written', async () => {
    const asked: unknown[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if (String(input).endsWith('/rpc/can_add_travel_ticket')) {
        asked.push(JSON.parse(String(init?.body)));
        return new Response('false');
      }
      throw new Error(`unexpected ${String(input)}`);
    });
    const { event: e, put } = event(WS_B, 'ticket', `?stage=${STAGE_A}`);
    const res = await POST(e);
    expect(res.status).toBe(404);
    expect(asked).toEqual([{ p_stage_id: STAGE_A, p_workspace_id: WS_B }]);
    expect(put).not.toHaveBeenCalled();
  });

  it('without a leg, a ticket is a 404', async () => {
    const { event: e } = event(WS_B, 'ticket', '');
    expect((await POST(e)).status).toBe(404);
  });

  it('a leg of the folder\'s space writes', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('true'));
    const { event: e, put } = event(WS_B, 'ticket', `?stage=${STAGE_A}`);
    const res = await POST(e);
    expect(res.status).toBe(201);
    expect(put).toHaveBeenCalledOnce();
    expect(String(put.mock.calls[0]![0])).toMatch(new RegExp(`^private/ws/${WS_B}/ticket/[0-9a-f]{32}\\.pdf$`));
  });
});
