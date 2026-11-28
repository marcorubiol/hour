import { describe, expect, it } from 'vitest';
import * as v from 'valibot';
import { SaidYesSchema, saidYesBody } from './said-yes';

describe('saidYesBody (C4, ADR-265)', () => {
  it('sin fechas vacías ni repetidas, en orden; la sala sin espacios de más', () => {
    const b = saidYesBody({ venue: ' Teatre Kursaal ', city: 'Manresa', status: 'confirmed', days: ['2026-12-13', '', '2026-12-12', '2026-12-13'], fee: 1800 });
    expect(b).toEqual({ venue_name: 'Teatre Kursaal', city: 'Manresa', status: 'confirmed', days: ['2026-12-12', '2026-12-13'], fee_amount: 1800 });
    expect(v.safeParse(SaidYesSchema, b).success).toBe(true);
  });

  it('sin fecha sólo el bolo; un estado que no es un sí no pasa', () => {
    expect(saidYesBody({ venue: 'Sala', city: '', status: 'hold', days: [''], fee: null })).toMatchObject({ days: [], city: null, fee_amount: null });
    expect(v.safeParse(SaidYesSchema, { venue_name: 'Sala', status: 'paid' }).success).toBe(false);
  });
});
