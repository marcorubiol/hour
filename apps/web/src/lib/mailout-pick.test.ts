import { describe, expect, it } from 'vitest';
import { mailoutPickOut } from './mailout-pick';

const NOW = new Date('2026-11-28T10:00:00');
const SEASON = '2026-09-01';
const base = { not_now_at: null, not_now_until: null, last_in: null };

describe('mailoutPickOut (C8, ADR-267)', () => {
  it('fuera lo confirmado o cobrado de esta temporada y «no esta vez»; dentro una opción o lo de otra temporada', () => {
    expect(mailoutPickOut({ ...base, bolos: [{ status: 'paid', first_performed_at: '2026-11-15' }] }, NOW, SEASON)).toBe('firm');
    expect(mailoutPickOut({ ...base, bolos: [{ status: 'confirmed', first_performed_at: null }] }, NOW, SEASON)).toBe('firm');
    expect(mailoutPickOut({ ...base, not_now_at: '2026-11-20T10:00:00Z' }, NOW, SEASON)).toBe('not_now');
    expect(mailoutPickOut({ ...base, bolos: [{ status: 'hold_1', first_performed_at: '2026-12-12' }] }, NOW, SEASON)).toBeNull();
    expect(mailoutPickOut({ ...base, bolos: [{ status: 'paid', first_performed_at: '2025-11-15' }] }, NOW, SEASON)).toBeNull();
    expect(mailoutPickOut(base, NOW, SEASON)).toBeNull();
  });
});
