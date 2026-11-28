import { afterEach, describe, expect, it, vi } from 'vitest';
import { lastSnippets } from './conversation-feed';
import type { FeedConversation } from '$lib/conversation-feed';

const env = { PUBLIC_SUPABASE_URL: 'https://db.test', PUBLIC_SUPABASE_ANON_KEY: 'anon' };
const AT = '2026-11-27T10:00:00+00:00';
const conv = (id: string, subject: string | null) =>
  ({ id, kind: 'conversation', last: { direction: 'outbound', occurred_at: AT, kind: 'call', subject } }) as FeedConversation;

afterEach(() => vi.unstubAllGlobals());

describe('lastSnippets (H3, 28-11)', () => {
  it('reads the first line of the last event only where it has no subject', async () => {
    const asked: URL[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string) => {
        asked.push(new URL(input));
        const body = [
          { conversation_id: 'a', occurred_at: '2026-11-27T10:00:00Z', body: '\n  Tornar a trucar dimarts\nEl rider, després', cm: null },
          { conversation_id: 'a', occurred_at: '2026-11-20T10:00:00Z', body: 'Una de abans', cm: null },
        ];
        return new Response(JSON.stringify(body), { status: 200 });
      }),
    );
    const out = await lastSnippets(env as never, 'jwt', [conv('a', null), conv('b', 'Fechas')]);
    expect(out.get('a')).toBe('Tornar a trucar dimarts');
    expect(out.has('b')).toBe(false);
    expect(asked).toHaveLength(1);
    expect(asked[0].searchParams.get('conversation_id')).toBe('in.(a)');
  });
});
