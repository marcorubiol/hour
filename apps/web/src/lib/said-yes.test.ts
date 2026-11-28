import { describe, expect, it } from 'vitest';
import { saidYesBodies } from './said-yes';

const base = { projectId: 'p', conversationId: 'c', lineId: 'l', venue: ' Teatre Kursaal ', city: 'Manresa', status: 'confirmed' as const, fee: null };

describe('saidYesBodies (C4, ADR-262)', () => {
  it('un bolo de la conversación con su sala y estado, y una función por fecha', () => {
    const r = saidYesBodies({ ...base, days: ['2026-12-12', '', '2026-12-13', '2026-12-12'], fee: 1800 });
    expect(r.bolo).toEqual({
      project_id: 'p',
      conversation_id: 'c',
      line_id: 'l',
      venue_name: 'Teatre Kursaal',
      city: 'Manresa',
      status: 'confirmed',
      fee_amount: 1800,
    });
    expect(r.performances.map((p) => p.performed_at)).toEqual(['2026-12-12', '2026-12-13']);
    expect(r.performances[0]).toMatchObject({ status: 'confirmed', venue_name: 'Teatre Kursaal', conversation_id: 'c' });
  });

  it('sin fecha, sólo el bolo; sin caché, no se manda', () => {
    const r = saidYesBodies({ ...base, status: 'hold', days: [''] });
    expect(r.performances).toEqual([]);
    expect(r.bolo).not.toHaveProperty('fee_amount');
    expect(r.bolo.status).toBe('hold');
  });
});
