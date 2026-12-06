import { afterEach, describe, expect, it, vi } from 'vitest';
import { POST } from './+server';

const JWT = `eyJhbGciOiJIUzI1NiJ9.${btoa(JSON.stringify({ sub: 'user-1', exp: 9999999999 })).replace(/=+$/, '')}.sig`;
const WS = '22222222-2222-4222-8222-222222222222';
const base = { workspace_id: WS, day: '2026-11-28', visit_at: '2026-11-28T13:00:00.000Z' };

function event(body: unknown) {
  return {
    request: new Request('https://zerotour.test/api/company-places/pick', {
      method: 'POST',
      headers: { authorization: `Bearer ${JWT}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
    platform: { env: { PUBLIC_SUPABASE_URL: 'https://x.supabase.co', PUBLIC_SUPABASE_ANON_KEY: 'anon' } },
    locals: { requestId: 'r' },
  } as unknown as Parameters<typeof POST>[0];
}

function rpc() {
  return vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ stop: 'leg', stop_id: 's1', place_id: null, can_note: false })));
}
const sent = (f: ReturnType<typeof rpc>) => JSON.parse(String((f.mock.calls[0]![1] as RequestInit).body)) as Record<string, unknown>;

afterEach(() => vi.restoreAllMocks());

describe('POST /api/company-places/pick', () => {
  it("an old client's Google place: the id under «google», never its name as text (review 3)", async () => {
    const f = rpc();
    const res = await POST(event({ ...base, name: 'Casa Pepe', label: 'Parada', google_place_id: 'ChIJ1' }));
    expect(res.status).toBe(201);
    const args = sent(f);
    expect(args.p_place_provider).toBe('google');
    expect(args.p_place_ref).toBe('ChIJ1');
    expect(args.p_name).toBeNull();
    expect(args.p_address).toBeNull();
  });

  it("an old client's own place (no Google id): its words stay", async () => {
    const f = rpc();
    await POST(event({ ...base, name: 'Bar Ñ', label: 'Parada', google_place_id: null }));
    const args = sent(f);
    expect(args.p_place_provider).toBeNull();
    expect(args.p_name).toBe('Bar Ñ');
  });

  it('says whether the note may be written (review 2)', async () => {
    rpc();
    const res = await POST(event({ ...base, place_provider: 'osm', place_ref: 'node/1', name: 'El Ventorrillo', lat: 41.5, lng: 0.3 }));
    expect(await res.json()).toEqual({ stop: 'leg', stop_id: 's1', can_note: false });
  });

  it('a reference without its provider, or with a path, is refused before the base', async () => {
    const f = rpc();
    expect((await POST(event({ ...base, place_ref: 'node/1' }))).status).toBe(400);
    expect((await POST(event({ ...base, place_provider: 'osm', place_ref: 'node/../1' }))).status).toBe(400);
    expect(f).not.toHaveBeenCalled();
  });
});
