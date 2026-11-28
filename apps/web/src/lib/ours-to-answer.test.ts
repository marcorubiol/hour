import { describe, expect, it } from 'vitest';
import { answerCount, oursToAnswer, type AnswerInput } from './ours-to-answer';

type Row = AnswerInput & { id: string };

const now = new Date('2026-11-28T12:00:00Z');
const base = {
  not_now_at: null,
  not_now_until: null,
  last_in: null,
  last_contacted_at: null,
  first_contacted_at: null,
  contacted_undated: false,
  reply_settled_at: null,
  next_action_at: null,
};
const wrote = (id: string, at: string) => ({
  ...base,
  id,
  last: { direction: 'inbound' as const, occurred_at: at, kind: 'email' },
  last_in: { direction: 'inbound' as const, occurred_at: at, kind: 'email' },
});
const followUp = (id: string, day: string) => ({
  ...base,
  id,
  last: { direction: 'outbound' as const, occurred_at: '2026-11-01T10:00:00Z', kind: 'email' },
  next_action_at: `${day}T00:00:00Z`,
});

describe('oursToAnswer and answerCount (S12)', () => {
  it('every reply we owe and every follow-up whose day came, replies first, newest on top', () => {
    const rows = [
      followUp('f-late', '2026-11-20'),
      wrote('r-old', '2026-11-20T10:00:00Z'),
      followUp('f-future', '2026-12-05'),
      wrote('r-new', '2026-11-27T10:00:00Z'),
    ];
    const list = oursToAnswer(rows as unknown as Row[], now);
    expect(list.map((x) => x.row.id)).toEqual(['r-new', 'r-old', 'f-late']);
    expect(answerCount(list)).toEqual({ replies: 2, followUps: 1, total: 3 });
  });
  it('is not cut: twelve replies are twelve', () => {
    const rows = Array.from({ length: 12 }, (_, i) => wrote(`r${i}`, `2026-11-${String(10 + i).padStart(2, '0')}T10:00:00Z`));
    expect(answerCount(oursToAnswer(rows as unknown as Row[], now)).replies).toBe(12);
  });

  it('a thank-you after a deal paid is not ours, when the bolos are read (Neon B1)', () => {
    const thanks = { ...wrote('salt', '2026-11-20T10:00:00Z'), bolos: [{ status: 'paid', first_performed_at: '2026-11-15', last_performed_at: '2026-11-15' }] };
    expect(answerCount(oursToAnswer([thanks] as unknown as Row[], now)).total).toBe(0);
    // Without its bolos (the lean list), the same row looked owed: Hoy reads the overview's, that has them.
    const { bolos: _b, ...lean } = thanks;
    expect(answerCount(oursToAnswer([lean] as unknown as Row[], now)).total).toBe(1);
  });
});
