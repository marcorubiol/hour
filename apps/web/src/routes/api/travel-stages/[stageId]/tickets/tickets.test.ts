import { afterEach, describe, expect, it, vi } from 'vitest';
import { POST } from './+server';

const JWT = `eyJhbGciOiJIUzI1NiJ9.${btoa(JSON.stringify({ sub: 'user-1', exp: 9999999999 })).replace(/=+$/, '')}.sig`;
const WS = '22222222-2222-4222-8222-222222222222';
const STAGE = '11111111-1111-4111-8111-111111111111';
const URL_ = `/api/files/ws/${WS}/ticket/${'a'.repeat(32)}.pdf`;

function event(uploadedBy: string | null) {
  const head = vi.fn(async () => (uploadedBy === null ? null : { customMetadata: { uploaded_by: uploadedBy } }));
  return {
    head,
    event: {
      request: new Request(`https://zerotour.test/api/travel-stages/${STAGE}/tickets`, {
        method: 'POST',
        headers: { authorization: `Bearer ${JWT}`, 'content-type': 'application/json' },
        body: JSON.stringify({ url: URL_, person_id: null }),
      }),
      params: { stageId: STAGE },
      platform: { env: { PUBLIC_SUPABASE_URL: 'https://x.supabase.co', PUBLIC_SUPABASE_ANON_KEY: 'anon', MEDIA: { head } } },
      locals: { requestId: 'r' },
    } as unknown as Parameters<typeof POST>[0],
  };
}

afterEach(() => vi.restoreAllMocks());

describe('POST /api/travel-stages/:id/tickets (R1)', () => {
  it('refuses a file someone else uploaded, without asking the base', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch');
    const { event: e, head } = event('user-2');
    expect((await POST(e)).status).toBe(404);
    expect(head).toHaveBeenCalledWith(`private/ws/${WS}/ticket/${'a'.repeat(32)}.pdf`);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('refuses a file that is not there', async () => {
    expect((await POST(event(null).event)).status).toBe(404);
  });

  it('hangs a file the session uploaded', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ id: 't1', person_id: null, file_url: URL_, created_by: 'user-1', stage_id: STAGE })),
    );
    const res = await POST(event('user-1').event);
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ ticket: { id: 't1', person_id: null, file_url: URL_, created_by: 'user-1' } });
  });
});
