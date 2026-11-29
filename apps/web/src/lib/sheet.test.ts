import { describe, expect, it } from 'vitest';
import { dragY, sheetCloses, veilFor } from './sheet';

// Un iPhone de 844 px de alto con la hoja de 800 (844 menos la franja de la lente).
const H = 800;

describe('la hoja: al soltar', () => {
  it('sin golpe, cierra si ha bajado más de un cuarto; si no, vuelve', () => {
    expect(sheetCloses(H * 0.2, 0, H)).toBe(false);
    expect(sheetCloses(H * 0.3, 0, H)).toBe(true);
  });

  it('un golpe hacia abajo cierra aunque haya bajado poco', () => {
    expect(sheetCloses(20, 1, H)).toBe(true);
  });

  it('un golpe hacia arriba la devuelve aunque haya bajado mucho', () => {
    expect(sheetCloses(H * 0.6, -1, H)).toBe(false);
  });

  it('un arrastre lento no es un golpe', () => {
    expect(sheetCloses(30, 0.3, H)).toBe(false);
  });
});

describe('la hoja: el dedo y el velo', () => {
  it('por encima de su sitio se resiste', () => {
    expect(dragY(-40)).toBe(-10);
    expect(dragY(40)).toBe(40);
  });

  it('el velo está entero arriba y se va con la hoja', () => {
    expect(veilFor(0, H)).toBe(1);
    expect(veilFor(H / 2, H)).toBeCloseTo(0.5);
    expect(veilFor(H, H)).toBe(0);
  });
});
