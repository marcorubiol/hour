import { describe, expect, it } from 'vitest';
import { pickUrgent, RANK_NOW } from './signal.svelte';

describe('one amber per screen (S1)', () => {
  it('the most urgent claim keeps it: overdue before tomorrow, a notice now before both', () => {
    const c = new Map([
      ['tile', { rank: 1, seq: 1 }],
      ['overdue', { rank: -4, seq: 2 }],
    ]);
    expect(pickUrgent(c)).toBe('overdue');
    c.set('late', { rank: RANK_NOW, seq: 3 });
    expect(pickUrgent(c)).toBe('late');
  });
  it('on a tie, the block drawn first', () => {
    expect(pickUrgent(new Map([['b', { rank: 0, seq: 2 }], ['a', { rank: 0, seq: 1 }]]))).toBe('a');
  });
  it('nothing claimed, nobody holds it', () => {
    expect(pickUrgent(new Map())).toBeNull();
  });
});

describe('a status is a word in ink (S1, Neon B5)', () => {
  it('no status tone gives a colour: only neutral or faint', async () => {
    const { performanceStatusTone } = await import('./performance');
    const { dateStatusTone } = await import('./date');
    const { relationTone } = await import('./conversation-relation');
    const { boloStatusTone } = await import('./money');
    const tones = [
      ...['proposed', 'hold', 'hold_1', 'confirmed', 'invoiced', 'done', 'paid', 'cancelled'].map(performanceStatusTone),
      ...['proposed', 'hold', 'confirmed', 'released', 'cancelled'].map(dateStatusTone),
      ...(['never', 'contacted', 'talking', 'regular', 'dormant', 'not_now'] as const).map(relationTone),
      ...['confirmed', 'invoiced', 'paid', 'cancelled'].map(boloStatusTone),
    ];
    expect(tones.filter((t) => t !== 'neutral' && t !== 'faint')).toEqual([]);
  });
});
