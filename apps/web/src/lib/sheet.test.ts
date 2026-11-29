import { describe, expect, it } from 'vitest';
import { dragY, settleSheet, sheetMediumY, sheetStopY, veilFor } from './sheet';

// Un iPhone de 844 px de alto con la hoja de 800 (844 menos la franja de la lente).
const H = 800;
const VIEW = 844;
const MED = sheetMediumY(H, VIEW);

describe('la hoja: alturas', () => {
  it('a media altura ocupa el 64 % de la pantalla', () => {
    expect(H - MED).toBeCloseTo(VIEW * 0.64);
  });

  it('nunca baja de cero aunque la pantalla sea más alta que la hoja', () => {
    expect(sheetMediumY(300, 1000)).toBe(0);
  });

  it('cada escalón tiene su y', () => {
    expect(sheetStopY('full', H, MED)).toBe(0);
    expect(sheetStopY('medium', H, MED)).toBe(MED);
    expect(sheetStopY('closed', H, MED)).toBe(H);
  });
});

describe('la hoja: al soltar', () => {
  it('sin velocidad va al escalón más cercano', () => {
    expect(settleSheet(10, 0, H, MED)).toBe('full');
    expect(settleSheet(MED + 20, 0, H, MED)).toBe('medium');
    expect(settleSheet(H - 40, 0, H, MED)).toBe('closed');
  });

  it('un golpe hacia arriba abre entera desde cualquier sitio', () => {
    expect(settleSheet(MED + 100, -1, H, MED)).toBe('full');
  });

  it('un golpe hacia abajo baja un escalón: de entera a media, de media a cerrar', () => {
    expect(settleSheet(20, 1, H, MED)).toBe('medium');
    expect(settleSheet(MED, 1, H, MED)).toBe('closed');
    expect(settleSheet(MED + 30, 1, H, MED)).toBe('closed');
  });

  it('un arrastre lento no es un golpe', () => {
    expect(settleSheet(MED - 30, 0.3, H, MED)).toBe('medium');
  });
});

describe('la hoja: el dedo y el velo', () => {
  it('por encima de entera se resiste', () => {
    expect(dragY(0, -40)).toBe(-10);
    expect(dragY(MED, -40)).toBe(MED - 40);
  });

  it('el velo está entero hasta la media y se va con la hoja', () => {
    expect(veilFor(0, H, MED)).toBe(1);
    expect(veilFor(MED, H, MED)).toBe(1);
    expect(veilFor((MED + H) / 2, H, MED)).toBeCloseTo(0.5);
    expect(veilFor(H, H, MED)).toBe(0);
  });
});
