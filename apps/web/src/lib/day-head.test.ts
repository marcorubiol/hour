/**
 * The head of the day (ADR-307): the words the card and the day's ficha say.
 */
import { describe, expect, test } from 'vitest';
import { dayAgenda } from './day-agenda';
import { dayHead } from './day-head';
import { dualTime } from './datetime';
import { t } from './i18n';
import type { DateEvent, SlipContext, SlipKind } from './month-events';

const TZ = 'Europe/Madrid';
const DAY = '2026-08-14';
const at = (local: string) => {
  const [h, m] = local.split(':').map(Number);
  return new Date(Date.UTC(2026, 7, 14, h - 2, m));
};
const slipCtx: SlipContext = {
  workspaceSlug: 'ws',
  workspaceSlugById: new Map(),
  workspaceTzById: new Map(),
  workspaceModeById: new Map(),
  viewerTz: TZ,
  kindLabel: (kind: SlipKind) => t(`planner.kind_${kind}`, 'es'),
  dualTime,
};

function date(over: Partial<DateEvent> = {}): DateEvent {
  return {
    id: 'd1',
    kind: 'travel_day',
    status: 'confirmed',
    title: null,
    starts_at: `${DAY}T00:00:00Z`,
    ends_at: null,
    all_day: true,
    venue_name: null,
    city: null,
    project: { id: 'pr-gota', name: 'Gota', workspace_id: 'ws-a' } as DateEvent['project'],
    venue: null,
    ...over,
  };
}

function headOf(d: DateEvent, now: Date) {
  const agenda = dayAgenda({ performances: [], dates: [d], viewerTz: TZ }, DAY, now);
  return dayHead(agenda, { locale: 'es', viewerTz: TZ, slipCtx, day: DAY, now, me: null, today: DAY });
}

describe('dayHead', () => {
  test('a trip with no title, place nor end says «Viaje» once, never «Viaje · viaje»', () => {
    const h = headOf(date(), at('08:00'));
    expect(h.sub).toBe('Viaje');
  });

  test('a trip that knows where it goes still says it', () => {
    const h = headOf(date({ destination_city: 'Girona' } as Partial<DateEvent>), at('08:00'));
    expect(h.sub).toBe('Viaje · Girona');
  });

  test('a trip without its hour, not yet gone, is «lo siguiente», never «ahora»', () => {
    const h = headOf(date(), at('08:00'));
    expect(h.eye).toBe(t('desk.band_next', 'es'));
    expect(h.eye).not.toBe(t('ahora.title', 'es'));
  });

  test('a trip without its hour that has left is «ahora»', () => {
    const h = headOf(date({ departed_at: at('07:30').toISOString() } as Partial<DateEvent>), at('08:00'));
    expect(h.eye).toBe(t('ahora.title', 'es'));
  });

  test('a day off is the company\'s: no project\'s monogram on it', () => {
    const h = headOf(date({ kind: 'day_off' }), at('08:00'));
    expect(h.eyeProject).toBeNull();
    expect(headOf(date(), at('08:00')).eyeProject?.name).toBe('Gota');
  });

  test('a rehearsal named by its title still says where it is', () => {
    const h = headOf(
      date({ kind: 'rehearsal', title: 'Pasada técnica', venue_name: 'Nau Ivanow', city: 'Barcelona', all_day: false, starts_at: at('10:00').toISOString(), ends_at: at('14:00').toISOString() }),
      at('08:00'),
    );
    expect(h.sub).toBe('Ensayo · Pasada técnica · Nau Ivanow · Barcelona');
  });
});
