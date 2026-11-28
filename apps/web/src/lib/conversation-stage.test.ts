import { describe, expect, it } from 'vitest';
import type { RelationInput } from './conversation-relation';
import { STAGE_SLUG, defaultStage, emptyStageCounts, parseStage, seasonBolo, stageOf, type StageInput } from './conversation-stage';

const NOW = new Date('2026-11-28T10:00:00');
const SEASON = '2026-09-01';

function row(over: Partial<StageInput> = {}): StageInput {
  const base: RelationInput = {
    not_now_at: null,
    not_now_until: null,
    last: null,
    last_in: null,
    last_contacted_at: null,
    first_contacted_at: null,
    contacted_undated: false,
    legacy_status: null,
    regular: false,
  };
  return { ...base, ...over };
}

const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString();

describe('stageOf: una sala, una etapa', () => {
  it('nada todavía: Por escribir (también lo importado)', () => {
    expect(stageOf(row(), NOW, SEASON)).toBe('to_write');
  });

  it('les escribimos y no contestan: Esperando', () => {
    expect(stageOf(row({ last: { direction: 'outbound', occurred_at: daysAgo(4) } }), NOW, SEASON)).toBe('waiting');
    expect(stageOf(row({ contacted_undated: true }), NOW, SEASON)).toBe('waiting');
  });

  it('contestaron alguna vez: Hablando, aunque lo último sea nuestro', () => {
    const r = row({ last: { direction: 'outbound', occurred_at: daysAgo(1) }, last_in: { occurred_at: daysAgo(3) } });
    expect(stageOf(r, NOW, SEASON)).toBe('talking');
  });

  it('un bolo en opción o firme de esta temporada: Bolo, aunque esté cobrado', () => {
    const talking = { last_in: { occurred_at: daysAgo(3) } };
    expect(stageOf(row({ ...talking, bolos: [{ status: 'paid', first_performed_at: '2026-11-15', last_performed_at: '2026-11-15' }] }), NOW, SEASON)).toBe('bolo');
    expect(stageOf(row({ bolos: [{ status: 'hold_1', first_performed_at: null }] }), NOW, SEASON)).toBe('bolo');
  });

  it('un bolo de otra temporada o cancelado no deja la sala en Bolo', () => {
    expect(seasonBolo([{ status: 'paid', first_performed_at: '2025-11-15', last_performed_at: '2025-11-16' }], SEASON)).toBe(false);
    expect(seasonBolo([{ status: 'cancelled', first_performed_at: '2026-12-15' }], SEASON)).toBe(false);
  });

  it('«no esta vez» manda sobre todo lo demás', () => {
    const r = row({ not_now_at: daysAgo(2), bolos: [{ status: 'confirmed', first_performed_at: '2026-12-15' }] });
    expect(stageOf(r, NOW, SEASON)).toBe('not_now');
  });
});

describe('la etapa en la URL y al entrar', () => {
  it('cada etapa tiene su palabra', () => {
    expect(parseStage('hablando')).toBe('talking');
    expect(parseStage(STAGE_SLUG.not_now)).toBe('not_now');
    expect(parseStage('todo')).toBeUndefined();
  });

  it('se entra en Hablando; vacía, en la primera con algo', () => {
    const c = emptyStageCounts();
    expect(defaultStage(c)).toBe('talking');
    c.to_write.count = 120;
    expect(defaultStage(c)).toBe('to_write');
    c.waiting.count = 3;
    expect(defaultStage(c)).toBe('waiting');
    c.talking.count = 1;
    expect(defaultStage(c)).toBe('talking');
  });
});
