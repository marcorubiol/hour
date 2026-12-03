/**
 * 216, review 15: a bolo guest reads the performance and not its show, so
 * «al aire libre» that follows the show is read by the Worker, that flag only.
 */
import { describe, expect, it, vi } from 'vitest';
import { outdoorFor } from './performance-place';

const env = { PUBLIC_SUPABASE_URL: 'http://127.0.0.1:55321', SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_x' };
const row = (o: Partial<Parameters<typeof outdoorFor>[0]> = {}) => ({ outdoor: null, project_id: 'p1', project: null, ...o });

describe('outdoorFor', () => {
  it('its own word first, then the show it read', async () => {
    const fetchFn = vi.fn() as unknown as typeof fetch;
    expect(await outdoorFor(row({ outdoor: false, project: { outdoor: true } }), env, fetchFn)).toBe(false);
    expect(await outdoorFor(row({ outdoor: true }), env, fetchFn)).toBe(true);
    expect(await outdoorFor(row({ project: { outdoor: true } }), env, fetchFn)).toBe(true);
    expect(await outdoorFor(row({ project: { outdoor: null } }), env, fetchFn)).toBe(false);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('a guest who cannot read the show: the Worker reads its one flag with the service role', async () => {
    const fetchFn = vi.fn(async () => Response.json([{ outdoor: true }])) as unknown as typeof fetch;
    expect(await outdoorFor(row(), env, fetchFn)).toBe(true);
    const [url, init] = (fetchFn as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[0]!;
    const u = new URL(url);
    expect(u.pathname).toBe('/rest/v1/project');
    expect(u.searchParams.get('id')).toBe('eq.p1');
    expect(u.searchParams.get('select')).toBe('outdoor');
    expect(new Headers(init.headers).get('apikey')).toBe('sb_secret_x');
  });

  it('without the service key, or when that read fails: no, and nothing is kept', async () => {
    const fetchFn = vi.fn(async () => new Response('', { status: 500 })) as unknown as typeof fetch;
    expect(await outdoorFor(row(), { PUBLIC_SUPABASE_URL: env.PUBLIC_SUPABASE_URL }, fetchFn)).toBe(false);
    expect(fetchFn).not.toHaveBeenCalled();
    expect(await outdoorFor(row(), env, fetchFn)).toBe(false);
    expect(await outdoorFor(row(), env, fetchFn)).toBe(false);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });
});
