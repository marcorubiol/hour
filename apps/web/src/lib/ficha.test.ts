import { describe, expect, it } from 'vitest';
import { FICHA_PIECES, FOLDED_PIECES, fichaPieces } from './ficha';

describe('fichaPieces', () => {
  it('opens with every piece, in the anatomy order', () => {
    expect([...fichaPieces('open')]).toEqual([...FICHA_PIECES]);
    expect([...fichaPieces('open', ['money'])]).toEqual([...FICHA_PIECES]);
  });

  it('folds to what, now and where by default', () => {
    expect([...fichaPieces('folded')]).toEqual([...FOLDED_PIECES]);
    expect([...fichaPieces('folded', null)]).toEqual(['what', 'now', 'where']);
  });

  it('keeps a chosen list in the anatomy order, always with what it is', () => {
    expect([...fichaPieces('folded', ['money', 'who'])]).toEqual(['what', 'who', 'money']);
    expect([...fichaPieces('folded', [])]).toEqual(['what']);
  });

  it('ignores a piece it does not know', () => {
    expect([...fichaPieces('folded', ['now', 'weather'])]).toEqual(['what', 'now']);
  });
});
