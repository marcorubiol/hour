import { afterEach, describe, expect, it, vi } from 'vitest';
import { editableProjectIds } from './project-editable';

const ENV = { PUBLIC_SUPABASE_URL: 'https://example.supabase.co', PUBLIC_SUPABASE_ANON_KEY: 'anon' };

afterEach(() => vi.restoreAllMocks());

describe('editableProjectIds (229, ADR-334)', () => {
  it('asks once for the shows the caller edits', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(['p1', 'p2'])));
    expect(await editableProjectIds(ENV, 'jwt')).toEqual(new Set(['p1', 'p2']));
    expect(String(spy.mock.calls[0]![0])).toMatch(/\/rpc\/accessible_project_ids$/);
    expect(JSON.parse(String(spy.mock.calls[0]![1]!.body))).toEqual({ p_perm: 'edit:project_meta' });
  });

  it('fails closed: an error edits nothing', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"message":"boom"}', { status: 500 }));
    expect(await editableProjectIds(ENV, 'jwt')).toEqual(new Set());
  });
});
