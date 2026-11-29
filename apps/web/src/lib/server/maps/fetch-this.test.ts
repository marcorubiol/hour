import { describe, expect, it } from 'vitest';
import { getJSON } from './call';
import { mapsSetup } from './index';

// A Worker's fetch throws «Illegal invocation» when called as a method of
// another object (`call.fetch(...)`): this fake does the same.
function workerFetch(this: unknown, ..._args: Parameters<typeof fetch>): Promise<Response> {
  if (this !== undefined && this !== globalThis) throw new TypeError('Illegal invocation');
  return Promise.resolve(new Response('{"ok":true}', { status: 200, headers: { 'content-type': 'application/json' } }));
}

describe('maps calls fetch unbound', () => {
  it('getJSON does not call fetch as a method', async () => {
    await expect(getJSON({ fetch: workerFetch as typeof fetch }, 't', 'https://x.test/')).resolves.toEqual({ ok: true });
  });
  it('mapsSetup hands the providers an unbound fetch', async () => {
    const setup = mapsSetup({ GEOAPIFY_API_KEY: 'k' }, { fetch: workerFetch as typeof fetch, cache: null, take: async () => true });
    expect(setup).not.toBeNull();
    await expect(getJSON(setup!.call, 't', 'https://x.test/')).resolves.toEqual({ ok: true });
  });
});
