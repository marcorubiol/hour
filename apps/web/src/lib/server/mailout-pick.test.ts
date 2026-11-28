import { afterEach, describe, expect, it, vi } from 'vitest';
import { mailoutLeftOut } from './mailout-pick';

const env = { PUBLIC_SUPABASE_URL: 'https://db.test', PUBLIC_SUPABASE_ANON_KEY: 'anon' };
const NOW = new Date('2026-11-28T10:00:00');
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

afterEach(() => vi.unstubAllGlobals());

describe('mailoutLeftOut (C8, ADR-264, revisión)', () => {
  it('lee en lotes de 150 (300 salas no dan 414), sin las automáticas, y cuenta lo firme y «no esta vez»', async () => {
    const asked: URL[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string, init?: RequestInit) => {
        const url = new URL(input);
        asked.push(url);
        if (url.pathname.endsWith('/rpc/conversations_bolos')) {
          const ids = JSON.parse(String(init?.body)).p_conversation_ids as string[];
          expect(ids).toHaveLength(300);
          return new Response(JSON.stringify([{ conversation_id: id(2), status: 'paid', first_performed_at: '2026-11-15', last_performed_at: '2026-11-15' }]), { status: 200 });
        }
        const part = url.searchParams.get('id')!.slice(4, -1).split(',');
        const rows = part.map((x) => ({ id: x, not_now_at: x === id(1) ? '2026-11-20T10:00:00Z' : null, not_now_until: null, last_in: [] }));
        return new Response(JSON.stringify(rows), { status: 200 });
      }),
    );
    const ids = Array.from({ length: 300 }, (_, i) => id(i + 1));
    const r = await mailoutLeftOut(env as never, 'jwt', ids, NOW, '2026-09-01');
    expect(r.counts).toEqual({ firm: 1, not_now: 1 });
    expect([...r.out].sort()).toEqual([id(1), id(2)]);
    const reads = asked.filter((u) => u.pathname.endsWith('/conversation'));
    expect(reads).toHaveLength(2);
    expect(reads.every((u) => u.searchParams.get('id')!.split(',').length <= 150)).toBe(true);
    expect(reads[0].searchParams.get('last_in.metadata->>auto')).toBe('is.null');
  });
});
