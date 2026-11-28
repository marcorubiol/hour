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
