import { describe, expect, it } from 'vitest';
import { CARD_DISPLAY_DEFAULTS, prefsDiff, resolveCardPrefs, sanitizeCardPrefs } from './card-prefs';

describe('resolveCardPrefs', () => {
  it('without choices is the card as it always was', () => {
    expect(resolveCardPrefs()).toEqual(CARD_DISPLAY_DEFAULTS);
    expect(resolveCardPrefs(null, null)).toEqual(CARD_DISPLAY_DEFAULTS);
  });

  it('the company standard layers over the default («el hotel nunca»)', () => {
    expect(resolveCardPrefs({ hotel: false, crew: true })).toEqual({ ...CARD_DISPLAY_DEFAULTS, hotel: false, crew: true });
  });

  it('the bolo override layers over the company standard', () => {
    const r = resolveCardPrefs({ hotel: false, crew: true }, { hotel: true });
    expect(r.hotel).toBe(true);
    expect(r.crew).toBe(true);
  });

  it('ignores junk in stored prefs', () => {
    expect(resolveCardPrefs({ hotel: 'no' } as never, { missing: false } as never)).toEqual(CARD_DISPLAY_DEFAULTS);
  });
});

describe('sanitizeCardPrefs', () => {
  it('keeps known boolean keys only', () => {
    expect(sanitizeCardPrefs({ hotel: false, notes: true, foo: true, crew: 1 })).toEqual({ hotel: false, notes: true });
  });

  it('is null when nothing survives', () => {
    expect(sanitizeCardPrefs({})).toBeNull();
    expect(sanitizeCardPrefs({ foo: true })).toBeNull();
    expect(sanitizeCardPrefs(null)).toBeNull();
    expect(sanitizeCardPrefs([true])).toBeNull();
    expect(sanitizeCardPrefs('hotel')).toBeNull();
  });
});

describe('prefsDiff', () => {
  it('saves only what differs from what it inherits', () => {
    const base = resolveCardPrefs({ hotel: false });
    expect(prefsDiff(base, { ...base, crew: true })).toEqual({ crew: true });
    expect(prefsDiff(base, base)).toBeNull();
  });
});
