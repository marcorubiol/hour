import { describe, expect, it } from 'vitest';
import { pieceOf, type PieceShared } from './piece.svelte';

const card: PieceShared = { day: '2026-12-05', thing: 'perf-1', eye: 'Cena en 55 min', eyeNow: false, urgent: false, next: null, acts: null, falta: [] };

describe('pieceOf: which ficha is the card', () => {
  it('the day ficha of the card day is the card', () => {
    expect(pieceOf(card, { day: '2026-12-05' })).toBe(card);
    expect(pieceOf(card, { day: '2026-12-06' })).toBeNull();
  });
  it('the one thing of the day is the card; another thing is not', () => {
    expect(pieceOf(card, { thing: 'perf-1' })).toBe(card);
    expect(pieceOf(card, { thing: 'date-9' })).toBeNull();
  });
  it('with two or more things the card opens the day, never a thing', () => {
    expect(pieceOf({ ...card, thing: null }, { thing: 'perf-1' })).toBeNull();
  });
  it('without a card (another lens) no ficha is one', () => {
    expect(pieceOf(null, { day: '2026-12-05' })).toBeNull();
  });
});
