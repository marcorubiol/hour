import { afterEach, describe, expect, it, vi } from 'vitest';
import { faceQuery, fetchImage, parseBraveImages, safeImageUrl } from './face-suggest';
import { POST, GET } from '../../routes/api/persons/[key]/face/suggest/+server';

// ADR-330: caras sugeridas. Nunca se llama a Brave de verdad.

const THUMB = (n: number) => `https://imgs.search.brave.com/t${n}.jpg`;
const result = (n: number, url = `https://example.org/p${n}.jpg`) => ({
  type: 'image_result',
  title: `p${n}`,
  url: `https://example.org/page${n}`,
  source: 'example.org',
  thumbnail: { src: THUMB(n), width: 500, height: 500 },
  properties: { url, placeholder: THUMB(n), width: 800, height: 800 },
});

describe('faceQuery', () => {
  it('name, organisation and city; multi-word parts quoted', () => {
    expect(faceQuery('Ana Puig', 'La Nau', 'Girona')).toBe('"Ana Puig" "La Nau" Girona');
    expect(faceQuery('Bitò', null, '  ')).toBe('Bitò');
  });
});

describe('parseBraveImages', () => {
  it('keeps an original plus a Brave thumbnail, nothing else', () => {
    const body = {
      type: 'images',
      results: [result(1), result(2, 'http://127.0.0.1/x.jpg'), { ...result(3), thumbnail: { src: 'https://evil.test/t.jpg' } }, { title: 'x' }, result(4)],
    };
    expect(parseBraveImages(body).map((c) => c.url)).toEqual(['https://example.org/p1.jpg', 'https://example.org/p4.jpg']);
    expect(parseBraveImages(body)[0]).toEqual({ url: 'https://example.org/p1.jpg', thumb: THUMB(1), source: 'example.org' });
  });
  it('a body without results is nothing', () => {
    expect(parseBraveImages(null)).toEqual([]);
    expect(parseBraveImages({ results: 'x' })).toEqual([]);
  });
});

describe('safeImageUrl (SSRF)', () => {
  it.each([
    'https://example.org/a.jpg',
    'http://cdn.example.com/a.png',
    'https://8.8.8.8/a.jpg',
  ])('lets %s through', (u) => expect(safeImageUrl(u)).not.toBeNull());
  it.each([
    'file:///etc/passwd',
    'ftp://example.org/a.jpg',
    'data:image/png;base64,AAAA',
    'http://localhost/a.jpg',
    'http://foo.localhost/a.jpg',
    'http://printer.local/a.jpg',
    'http://metadata.internal/a.jpg',
    'http://127.0.0.1/a.jpg',
    'http://2130706433/a.jpg',
    'http://0x7f.1/a.jpg',
    'http://10.0.0.5/a.jpg',
    'http://172.20.1.1/a.jpg',
    'http://192.168.1.1/a.jpg',
    'http://169.254.169.254/latest/meta-data',
    'http://100.64.0.1/a.jpg',
    'http://0.0.0.0/a.jpg',
    'http://[::1]/a.jpg',
    'http://[fd00::1]/a.jpg',
    'https://user:pw@example.org/a.jpg',
    'https://example.org:8443/a.jpg',
    'http://intranet/a.jpg',
    'not a url',
  ])('refuses %s', (u) => expect(safeImageUrl(u)).toBeNull());
});

const img = (bytes = 10, type = 'image/jpeg', extra: Record<string, string> = {}) =>
  new Response(new Uint8Array(bytes), { headers: { 'content-type': type, ...extra } });

describe('fetchImage', () => {
  const opts = (fetchFn: unknown) => ({ maxBytes: 100, timeoutMs: 1000, fetchFn: fetchFn as typeof fetch });

  it('an image under the cap comes back', async () => {
    const r = await fetchImage('https://example.org/a.jpg', opts(async () => img(10)));
    expect(r?.type).toBe('image/jpeg');
    expect(r?.bytes.length).toBe(10);
  });
  it('too big, not an image, or an error: null', async () => {
    expect(await fetchImage('https://example.org/a', opts(async () => img(101)))).toBeNull();
    expect(await fetchImage('https://example.org/a', opts(async () => img(5, 'text/html')))).toBeNull();
    expect(await fetchImage('https://example.org/a', opts(async () => img(5, 'image/svg+xml')))).toBeNull();
    expect(await fetchImage('https://example.org/a', opts(async () => new Response('x', { status: 404, headers: { 'content-type': 'image/png' } })))).toBeNull();
    expect(await fetchImage('https://example.org/a', opts(async () => { throw new Error('timeout'); }))).toBeNull();
  });
  it('every redirect hop passes the guard: a redirect to a private address is refused', async () => {
    const f = vi.fn(async (u: string) =>
      u.includes('example.org') ? new Response(null, { status: 302, headers: { location: 'http://169.254.169.254/' } }) : img(5),
    );
    expect(await fetchImage('https://example.org/a', opts(f))).toBeNull();
    expect(f).toHaveBeenCalledTimes(1);
  });
  it('a pinned host refuses any other', async () => {
    const f = vi.fn(async () => img(5));
    expect(await fetchImage('https://example.org/a', { ...opts(f), host: 'imgs.search.brave.com' })).toBeNull();
    expect(f).not.toHaveBeenCalled();
  });
});

// ── the endpoint ─────────────────────────────────────────────────────────
const WS = '0190a0b0-0000-7000-8000-000000000001';
const PERSON = '0190a0b0-0000-7000-8000-000000000002';
const JWT = `x.${btoa(JSON.stringify({ sub: '0190a0b0-0000-7000-8000-000000000009' }))}.y`;
const ENV = { PUBLIC_SUPABASE_URL: 'https://db.test', PUBLIC_SUPABASE_ANON_KEY: 'anon', MEDIA: {} };

function kvMock() {
  const m = new Map<string, string>();
  return { get: async (k: string) => m.get(k) ?? null, put: async (k: string, v: string) => void m.set(k, v), m };
}

function stub(opts: { gate?: boolean } = {}) {
  const calls: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init?: RequestInit) => {
      calls.push(input);
      if (input.includes('rpc/set_workspace_person_face')) {
        return opts.gate === false
          ? new Response(JSON.stringify({ code: '42501', message: 'person not found' }), { status: 403 })
          : new Response('{}');
      }
      if (input.includes('/rest/v1/workspace_person')) {
        return new Response(JSON.stringify([{ face_url: null, full_name: 'Ana Puig', city: 'Girona', organization: { name: 'La Nau' } }]));
      }
      if (input.startsWith('https://api.search.brave.com/')) {
        expect(new Headers(init?.headers).get('x-subscription-token')).toBe('brave-key');
        return new Response(JSON.stringify({ type: 'images', results: [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => result(n)) }));
      }
      if (input.startsWith('https://imgs.search.brave.com/') || input.startsWith('https://example.org/')) return img(20);
      throw new Error(`unexpected ${input}`);
    }),
  );
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

const call = (handler: typeof POST, body?: unknown, env: Record<string, unknown> = {}) =>
  handler({
    request: new Request(`https://zerotour.test/api/persons/${PERSON}/face/suggest?workspace_id=${WS}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { authorization: `Bearer ${JWT}`, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    params: { key: PERSON },
    url: new URL(`https://zerotour.test/api/persons/${PERSON}/face/suggest?workspace_id=${WS}`),
    platform: { env: { ...ENV, ...env } },
    locals: { requestId: 't' },
  } as unknown as Parameters<typeof POST>[0]);

describe('/api/persons/:id/face/suggest', () => {
  it('without the Brave key: not available, and nothing is asked', async () => {
    const calls = stub();
    expect(await (await call(GET as typeof POST)).json()).toEqual({ available: false });
    expect((await call(POST, {})).status).toBe(404);
    expect(calls).toHaveLength(0);
  });

  it('searches by name, organisation and city; six candidates with their thumbnails inside', async () => {
    const calls = stub();
    const res = await call(POST, {}, { BRAVE_SEARCH_API_KEY: 'brave-key' });
    expect(res.status).toBe(200);
    const { candidates } = (await res.json()) as { candidates: Array<{ thumb: string; url: string; sig: string }> };
    expect(candidates).toHaveLength(6);
    expect(candidates[0]!.thumb.startsWith('data:image/jpeg;base64,')).toBe(true);
    const brave = new URL(calls.find((c) => c.includes('api.search.brave.com'))!);
    expect(brave.searchParams.get('q')).toBe('"Ana Puig" "La Nau" Girona');
    expect(brave.searchParams.get('safesearch')).toBe('strict');
    // The originals wait for a pick.
    expect(calls.some((c) => c.startsWith('https://example.org/'))).toBe(false);
  });

  it('the gate first: whoever may not write the dossier gets 404 and Brave is not asked', async () => {
    const calls = stub({ gate: false });
    expect((await call(POST, {}, { BRAVE_SEARCH_API_KEY: 'brave-key' })).status).toBe(404);
    expect(calls.some((c) => c.includes('brave'))).toBe(false);
  });

  it('three searches a day per person, then 429 without asking Brave', async () => {
    const kv = kvMock();
    stub();
    const env = { BRAVE_SEARCH_API_KEY: 'brave-key', RATE_LIMIT: kv };
    for (let i = 0; i < 3; i++) expect((await call(POST, {}, env)).status).toBe(200);
    const calls = stub();
    expect((await call(POST, {}, env)).status).toBe(429);
    expect(calls.some((c) => c.includes('api.search.brave.com'))).toBe(false);
  });

  it('a pick downloads only a signed candidate', async () => {
    stub();
    const env = { BRAVE_SEARCH_API_KEY: 'brave-key' };
    const { candidates } = (await (await call(POST, {}, env)).json()) as { candidates: Array<{ url: string; exp: number; sig: string }> };
    const c = candidates[0]!;
    const ok = await call(POST, { url: c.url, exp: c.exp, sig: c.sig }, env);
    expect(ok.status).toBe(200);
    expect(((await ok.json()) as { image: string }).image.startsWith('data:image/jpeg;base64,')).toBe(true);
    // Another URL under the same signature: refused, nothing fetched.
    const calls = stub();
    expect((await call(POST, { url: 'https://example.org/other.jpg', exp: c.exp, sig: c.sig }, env)).status).toBe(410);
    expect(calls.some((u) => u.startsWith('https://example.org/'))).toBe(false);
  });
});
