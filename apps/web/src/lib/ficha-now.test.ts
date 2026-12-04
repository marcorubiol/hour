import { describe, expect, test } from 'vitest';
import { orderNow } from './ficha-now';
import { dayAgenda } from './day-agenda';
import type { PerformanceEvent } from './month-events';

const TZ = 'Europe/Madrid';
const DAY = '2026-12-05';
const iso = (hm: string, day = DAY) => new Date(`${day}T${hm}:00+01:00`).toISOString();
const at = (hm: string) => new Date(`${DAY}T${hm}:00+01:00`);
const slot = (h: string, label: string, kind: string | null = null, ends: string | null = null) => ({
  kind,
  label,
  at: iso(h),
  ends_at: ends ? iso(ends) : null,
});
const of = { id: 'p1', day: DAY, tz: TZ };

/* The Valencia day of the simulation (Cia Demo), in its hand-made order. */
const valencia = [
  slot('10:00', 'Carga', 'load_in'),
  slot('11:00', 'Ensayo técnico', null, '13:30'),
  slot('14:00', 'Comida', 'lunch', '15:00'),
  slot('14:30', 'Prensa', null, '14:45'),
  slot('16:00', 'Montaje de luces', null, '17:30'),
  slot('17:30', 'Prueba de sonido', 'soundcheck'),
  slot('18:30', 'Calentamiento'),
  slot('20:00', 'Función', 'start', '21:05'),
  slot('21:30', 'Desmontaje', 'loadout'),
];

describe('orderNow (ADR-344): now and next are the agenda’s', () => {
  test('17h10: the lights rig is now, the soundcheck next in 20 min, a call', () => {
    const n = orderNow(valencia, of, at('17:10'));
    expect(n.current).toBe(4);
    expect(n.next).toBe(5);
    expect(n.minutes).toBe(20);
    expect(n.nextCalls).toBe(true);
    expect(n.fill).toBeCloseTo(70 / 90, 3);
    expect(n.past.slice(0, 4)).toEqual([true, true, true, true]);
    expect(n.past.slice(4)).toEqual([false, false, false, false, false]);
    expect(n.after).toBe(false);
  });

  test('the same answer as Hoy’s agenda over the same performance', () => {
    const p: PerformanceEvent = {
      id: 'p1', slug: null, performed_at: `${DAY}T12:00:00Z`, status: 'confirmed', start_at: null,
      schedule: valencia, venue_name: null, city: null, country: null, line_id: null, project: null,
      venue: { name: 'Teatre', city: null, timezone: TZ },
    };
    for (const hm of ['09:00', '10:30', '14:50', '17:10', '21:10', '23:00']) {
      const a = dayAgenda({ performances: [p], dates: [], viewerTz: TZ }, DAY, at(hm));
      const n = orderNow(valencia, of, at(hm));
      expect([n.current, n.next], hm).toEqual([a.current, a.next]);
    }
  });

  test('before the first stop: no now, only the next with its countdown', () => {
    const n = orderNow(valencia, of, at('09:15'));
    expect(n.current).toBeNull();
    expect(n.next).toBe(0);
    expect(n.minutes).toBe(45);
    expect(n.past.every((x) => !x)).toBe(true);
  });

  test('a gap between a written end and the next stop: only the next', () => {
    const n = orderNow(valencia, of, at('21:10'));
    expect(n.current).toBeNull();
    expect(n.next).toBe(8);
    expect(n.minutes).toBe(20);
    expect(n.nextCalls).toBe(false);
  });

  test('after a closing wrap: nothing big, everything past', () => {
    const day = [...valencia, slot('23:00', 'Fin', 'wrap')];
    const n = orderNow(day, of, at('23:30'));
    expect(n.current).toBeNull();
    expect(n.next).toBeNull();
    expect(n.after).toBe(true);
    expect(n.past.every(Boolean)).toBe(true);
  });

  test('the hand-made order is kept: indices are the order’s, not the clock’s', () => {
    const moved = [valencia[5]!, ...valencia.slice(0, 5), ...valencia.slice(6)];
    const n = orderNow(moved, of, at('17:10'));
    expect(n.current).toBe(5);
    expect(n.next).toBe(0);
  });

  test('two stops at the same hour keep their written order', () => {
    const day = [slot('19:00', 'Maquillaje'), slot('19:00', 'Vestuario'), slot('19:30', 'Puertas', 'doors')];
    const n = orderNow(day, of, at('18:50'));
    expect(n.next).toBe(0);
  });

  test('an empty order says nothing', () => {
    const n = orderNow([], of, at('12:00'));
    expect(n).toMatchObject({ current: null, next: null, fill: null, minutes: null, after: false });
  });
});
