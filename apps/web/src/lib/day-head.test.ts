/**
 * The head of the day (ADR-307): the words the card and the day's ficha say.
 */
import { describe, expect, test } from 'vitest';
import { dayAgenda } from './day-agenda';
import { dayHead } from './day-head';
import { dualTime } from './datetime';
import { t } from './i18n';
import type { DateEvent, PerformanceEvent, SlipContext, SlipKind } from './month-events';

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

describe('dayHead (ADR-310: la frase y la hora del evento)', () => {
  test('a trip with no title, place nor end says «Viaje» once, never «Viaje · viaje»', () => {
    const h = headOf(date(), at('08:00'));
    expect(h.phrase).toEqual({ kind: 'Viaje', place: null });
    expect(h.sub.toLocaleLowerCase()).not.toContain('viaje');
  });

  test('a trip that knows where it goes is «Viaje a Girona»', () => {
    const h = headOf(date({ destination_city: 'Girona' } as Partial<DateEvent>), at('08:00'));
    expect(h.phrase).toEqual({ kind: 'Viaje a', place: 'Girona' });
    expect(h.what).toBe('Viaje a Girona');
  });

  test('a trip without its hour, not yet gone, is today, never «ahora», and its hour is a gap', () => {
    const h = headOf(date({ destination_city: 'Palma' } as Partial<DateEvent>), at('08:00'));
    expect(h.eye).toBe('Hoy');
    expect(h.eyeNow).toBe(false);
    expect(h.gap).toBe(true);
    expect(h.at).toBe('');
  });

  test('a trip without its hour that has left is «ahora»', () => {
    const h = headOf(date({ departed_at: at('07:30').toISOString() } as Partial<DateEvent>), at('08:00'));
    expect(h.eye).toBe(t('ahora.title', 'es'));
    expect(h.eyeNow).toBe(true);
  });

  test('a day off is the company\'s: no project\'s monogram on it, and no hour', () => {
    const h = headOf(date({ kind: 'day_off', city: 'Bilbao' }), at('08:00'));
    expect(h.eyeProject).toBeNull();
    expect(h.what).toBe('Día libre en Bilbao');
    expect(h.at).toBe('');
    expect(headOf(date(), at('08:00')).eyeProject?.name).toBe('Gota');
  });

  test('the project is never the headline: the monogram says it', () => {
    const h = headOf(date({ destination_city: 'Girona' } as Partial<DateEvent>), at('08:00'));
    expect(h.what).not.toContain('Gota');
  });

  test('a rehearsal: its city in the phrase, its venue and rest under it, the countdown on the right above the hour', () => {
    const h = headOf(
      date({ kind: 'rehearsal', title: 'Pasada técnica', venue_name: 'Nau Ivanow', city: 'Barcelona', all_day: false, starts_at: at('10:00').toISOString(), ends_at: at('14:00').toISOString() }),
      at('08:00'),
    );
    expect(h.what).toBe('Ensayo en Barcelona');
    expect(h.at).toBe('10h');
    expect(h.eye).toBe('');
    expect(h.rest).toBe('en 2 h');
    expect(h.sub).toBe('Hasta 14h · Pasada técnica · Nau Ivanow');
  });

  test('doing it, the big hour is still the event\'s and the line says what is left', () => {
    const h = headOf(
      date({ kind: 'rehearsal', venue_name: 'Nau Ivanow', city: 'Barcelona', all_day: false, starts_at: at('10:00').toISOString(), ends_at: at('14:00').toISOString() }),
      at('12:00'),
    );
    expect(h.eye).toBe(t('ahora.title', 'es'));
    expect(h.at).toBe('10h');
    expect(h.rest).toBe('quedan 2 h');
  });

  test('a show: the city in the phrase, the full venue name underneath, one countdown', () => {
    const iso = (h: string) => at(h).toISOString();
    const show: PerformanceEvent = {
      id: 'p1',
      slug: 'p1',
      performed_at: DAY,
      status: 'confirmed',
      start_at: iso('21:00'),
      venue_name: 'Théâtre Garonne',
      city: 'Toulouse',
      country: null,
      line_id: null,
      project: { id: 'pr-gota', name: 'Gota', workspace_id: 'ws-a' } as PerformanceEvent['project'],
      venue: { timezone: TZ } as PerformanceEvent['venue'],
      schedule: [
        { kind: 'soundcheck', label: null, at: iso('18:00'), ends_at: iso('19:00') },
        { kind: 'dinner', label: null, at: iso('19:15'), ends_at: null },
        { kind: 'start', label: null, at: iso('21:00'), ends_at: null },
      ],
    } as PerformanceEvent;
    const now = at('18:20');
    const agenda = dayAgenda({ performances: [show], dates: [], viewerTz: TZ }, DAY, now);
    const h = dayHead(agenda, { locale: 'es', viewerTz: TZ, slipCtx, day: DAY, now, me: null, today: DAY });
    expect(h.what).toBe('Función en Toulouse');
    expect(h.at).toBe('21h');
    expect(h.sub).toBe('Théâtre Garonne');
    // «Cena» on the left, «en 55 min» on the right above the hour: one countdown.
    expect(h.eye).toBe('Cena');
    expect(h.rest).toBe('en 55 min');
  });

  test('two shows today: both hours on the right (`12h · 21h`), first dims once finished', () => {
    const iso = (h: string) => at(h).toISOString();
    const mk = (id: string, hour: string, end?: string): PerformanceEvent => ({
      id,
      slug: id,
      performed_at: DAY,
      status: 'confirmed',
      start_at: iso(hour),
      venue_name: 'Théâtre Garonne',
      city: 'Toulouse',
      country: null,
      line_id: null,
      project: { id: 'pr-gota', name: 'Gota', workspace_id: 'ws-a' } as PerformanceEvent['project'],
      venue: { timezone: TZ } as PerformanceEvent['venue'],
      schedule: [{ kind: 'start', label: null, at: iso(hour), ends_at: end ? iso(end) : null }],
    }) as PerformanceEvent;
    const shows = [mk('p1', '12:00', '13:30'), mk('p2', '21:00')];

    const morning = dayHead(dayAgenda({ performances: shows, dates: [], viewerTz: TZ }, DAY, at('09:00')), {
      locale: 'es',
      viewerTz: TZ,
      slipCtx,
      day: DAY,
      now: at('09:00'),
      me: null,
      today: DAY,
    });
    expect(morning.at).toBe('12h · 21h');
    expect(morning.atParts).toEqual([
      { text: '12h', past: false },
      { text: '21h', past: false },
    ]);

    const afternoon = dayHead(dayAgenda({ performances: shows, dates: [], viewerTz: TZ }, DAY, at('16:00')), {
      locale: 'es',
      viewerTz: TZ,
      slipCtx,
      day: DAY,
      now: at('16:00'),
      me: null,
      today: DAY,
    });
    expect(afternoon.at).toBe('12h · 21h');
    expect(afternoon.atParts).toEqual([
      { text: '12h', past: true },
      { text: '21h', past: false },
    ]);
  });
});
