import { describe, expect, it } from 'vitest';
import { marksInform } from './identity';

describe('the monogram only when it informs (S7)', () => {
  it('one project on every row: the rows do not repeat it', () => {
    expect(marksInform(['vr', 'vr', null, 'vr'])).toBe(false);
  });
  it('two projects: each row says whose', () => {
    expect(marksInform(['vr', 'fp'])).toBe(true);
  });
  it('nothing: nothing to say', () => {
    expect(marksInform([])).toBe(false);
  });
});
