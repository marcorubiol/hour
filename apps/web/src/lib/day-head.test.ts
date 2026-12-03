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

describe('de noche, mañana en grande (tarea 209)', async () => {
  const { nightTurn } = await import('./hoy');
  const { nightHead } = await import('./day-head');
  const TOMORROW = '2026-08-15';
  const iso = (local: string, day = DAY) => {
    const [h, m] = local.split(':').map(Number);
    return new Date(Date.UTC(2026, 7, Number(day.slice(8, 10)), h - 2, m)).toISOString();
  };
  const project = { id: 'pr-gota', name: 'Gota', workspace_id: 'ws-a' } as PerformanceEvent['project'];
  const show = {
    id: 'p-zgz',
    slug: 'p-zgz',
    performed_at: DAY,
    status: 'confirmed',
    start_at: iso('21:00'),
    venue_name: 'Teatro Principal',
    city: 'Zaragoza',
    country: null,
    line_id: null,
    project,
    venue: { timezone: TZ },
  } as PerformanceEvent;
  const meet = date({ id: 'd-meet', kind: 'other', title: 'Quedada en el vestíbulo', all_day: false, starts_at: iso('09:00', TOMORROW), ends_at: null, venue_name: null });
  const trip = date({
    id: 'd-trip',
    starts_at: `${TOMORROW}T00:00:00Z`,
    stages: [
      { id: 's1', position: 1, mode: 'train', from_city: 'Zaragoza', from_place: 'Delicias', to_city: 'Bilbao', to_place: null, depart_at: iso('11:12', TOMORROW), arrive_at: iso('15:40', TOMORROW), depart_tz: null, arrive_tz: null },
    ] as DateEvent['stages'],
  });
  const input = { performances: [show], dates: [meet, trip], viewerTz: TZ };
  const night = (local: string) => {
    const now = at(local);
    return nightTurn(dayAgenda(input, DAY, now), dayAgenda(input, TOMORROW, now), now, TZ);
  };
  const ctx = { locale: 'es' as const, viewerTz: TZ, slipCtx, today: DAY, tomorrow: TOMORROW };

  test('at 23:45, the show begun and nothing ahead, tomorrow\'s first stop is the big line', () => {
    const turn = night('23:45');
    expect(turn?.first.ref.id).toBe('d-meet');
    expect(turn?.then.map((p) => p.ref.id)).toEqual(['d-trip']);
    const h = nightHead(turn!, { ...ctx, checkout: '11:00' });
    expect(h.eye).toBe('Función hecha · Zaragoza');
    expect(h.lead).toBe('Mañana, 9h Quedada en el vestíbulo');
    expect(h.sub).toBe('Check-out 11h · Tren 11h12 a Bilbao');
  });

  test('before 22h, or with the show still ahead, the piece speaks as before', () => {
    expect(night('21:30')).toBeNull();
    const early = { ...input, performances: [{ ...show, start_at: iso('22:30') }] };
    const now = at('22:10');
    expect(nightTurn(dayAgenda(early, DAY, now), dayAgenda(early, TOMORROW, now), now, TZ)).toBeNull();
  });

  test('no show today, or nothing timed tomorrow: null', () => {
    const now = at('23:00');
    const noShow = { ...input, performances: [] };
    expect(nightTurn(dayAgenda(noShow, DAY, now), dayAgenda(noShow, TOMORROW, now), now, TZ)).toBeNull();
    const empty = { ...input, dates: [] };
    expect(nightTurn(dayAgenda(empty, DAY, now), dayAgenda(empty, TOMORROW, now), now, TZ)).toBeNull();
  });
});

describe('la frase al cambiar de zona (tarea 211)', async () => {
  const { zoneShift, zoneOffset } = await import('./hoy');
  const { zoneWords } = await import('./day-head');
  const LIS = 'Europe/Lisbon';
  const project = { id: 'pr-gota', name: 'Gota', workspace_id: 'ws-a' } as PerformanceEvent['project'];
  // 21h in Lisbon (UTC+1 in August) is 20:00Z.
  const show = {
    id: 'p-lis',
    slug: 'p-lis',
    performed_at: DAY,
    status: 'confirmed',
    start_at: '2026-08-14T20:00:00Z',
    venue_name: 'Teatro São Luiz',
    city: 'Lisboa',
    country: 'PT',
    line_id: null,
    project,
    venue: { timezone: LIS },
  } as PerformanceEvent;
  const flight = date({
    id: 'd-fly',
    starts_at: `${DAY}T00:00:00Z`,
    stages: [
      { id: 's1', position: 1, mode: 'plane', from_city: 'Barcelona', from_place: 'El Prat', to_city: 'Lisboa', to_place: null, depart_at: '2026-08-14T08:00:00Z', arrive_at: '2026-08-14T10:00:00Z', depart_tz: TZ, arrive_tz: LIS },
    ] as DateEvent['stages'],
  });
  const input = { performances: [show], dates: [flight], viewerTz: TZ };
  const shift = (iso: string) => zoneShift(dayAgenda(input, DAY, new Date(iso)), new Date(iso), TZ);

  test('the big hour is the place\'s, and the viewer\'s goes beside it when it is another (Marco, 03-12)', () => {
    const now = new Date('2026-08-14T07:00:00Z');
    const h = dayHead(dayAgenda({ performances: [show], dates: [], viewerTz: TZ }, DAY, now), { locale: 'es', viewerTz: TZ, slipCtx, day: DAY, now, me: null, today: DAY });
    expect(h.at).toBe('21h');
    expect(h.atHome).toBe('22h');
    const there = dayHead(dayAgenda({ performances: [show], dates: [], viewerTz: LIS }, DAY, now), { locale: 'es', viewerTz: LIS, slipCtx, day: DAY, now, me: null, today: DAY });
    expect(there.atHome).toBe('');
  });

  test('offsets: Lisbon is an hour behind Madrid', () => {
    const at = new Date('2026-08-14T12:00:00Z');
    expect(zoneOffset(TZ, at)! - zoneOffset(LIS, at)!).toBe(60);
  });

  test('on the way and once landed: an hour less and the show\'s hour there and at home (Marco, 03-12)', () => {
    expect(shift('2026-08-14T07:00:00Z')?.city).toBe('Lisboa');
    const s = shift('2026-08-14T12:00:00Z')!;
    expect(s.minutes).toBe(-60);
    expect(s.city).toBe('Lisboa');
    expect(s.fromCity).toBe('Barcelona');
    expect(zoneWords(s, { locale: 'es', viewerTz: TZ, slipCtx, day: DAY })).toBe(
      'En Lisboa es una hora menos. La función, a las 21h de Lisboa; las 22h en Barcelona.',
    );
  });

  test('always both hours, also when the big hour is already the show\'s (Marco, 03-12)', () => {
    const s = shift('2026-08-14T12:00:00Z')!;
    expect(zoneWords(s, { locale: 'en', viewerTz: TZ, slipCtx, day: DAY })).toBe(
      'In Lisboa it is one hour earlier. The show, at 21h in Lisboa; 22h in Barcelona.',
    );
  });

  test('with no show ahead, whose hours they are', () => {
    const s = { ...shift('2026-08-14T12:00:00Z')!, show: null };
    expect(zoneWords(s, { locale: 'es', viewerTz: TZ, slipCtx, day: DAY })).toBe('En Lisboa es una hora menos. Las horas, las de Lisboa.');
  });

  test('a trip inside one zone says nothing', () => {
    const local = { ...input, dates: [date({ ...flight, stages: [{ ...flight.stages![0]!, arrive_tz: TZ }] as DateEvent['stages'] })], performances: [{ ...show, venue: { timezone: TZ } } as PerformanceEvent] };
    const at = new Date('2026-08-14T12:00:00Z');
    expect(zoneShift(dayAgenda(local, DAY, at), at, TZ)).toBeNull();
  });
});

describe('de noche, revisión del 02-12 (tarea 209)', async () => {
  const { nightTurn } = await import('./hoy');
  const { nightHead } = await import('./day-head');
  const TOMORROW = '2026-08-15';
  /** Madrid wall time on a day of August (UTC+2), as an instant. */
  const iso = (local: string, day = DAY) => {
    const [h, m] = local.split(':').map(Number);
    return new Date(Date.UTC(2026, 7, Number(day.slice(8, 10)), h - 2, m)).toISOString();
  };
  const when = (local: string, day = DAY) => new Date(iso(local, day));
  const project = { id: 'pr-gota', name: 'Gota', workspace_id: 'ws-a' } as PerformanceEvent['project'];
  const show = (o: Partial<PerformanceEvent> = {}) =>
    ({
      id: 'p-zgz',
      slug: 'p-zgz',
      performed_at: DAY,
      status: 'confirmed',
      start_at: iso('21:30'),
      venue_name: 'Teatro Principal',
      city: 'Zaragoza',
      country: null,
      line_id: null,
      project,
      venue: { timezone: TZ },
      ...o,
    }) as PerformanceEvent;
  const meet = date({ id: 'd-meet', kind: 'other', title: 'Quedada en el vestíbulo', all_day: false, starts_at: iso('09:00', TOMORROW), ends_at: null, venue_name: null });
  const turn = (performances: PerformanceEvent[], now: Date, dates: DateEvent[] = [meet]) => {
    const input = { performances, dates, viewerTz: TZ };
    // After midnight the night that began with the show is still DAY's.
    return nightTurn(dayAgenda(input, DAY, now), dayAgenda(input, TOMORROW, now), now, TZ);
  };

  test('a show at 21h30 with no end is not done at 22h05; it is two hours after it began', () => {
    expect(turn([show()], when('22:05'))).toBeNull();
    expect(turn([show()], when('23:31'))?.first.ref.id).toBe('d-meet');
  });

  test('an option, or a show without its hour, is never «hecha»', () => {
    expect(turn([show({ status: 'hold' })], when('23:45'))).toBeNull();
    expect(turn([show({ start_at: null })], when('23:45'))).toBeNull();
  });

  test('a get-out at 23h without an end is what you are in until 1h; a written end not reached holds it too', () => {
    const getOut = (ends: string | null) =>
      show({
        schedule: [
          { kind: 'start', label: null, at: iso('20:00'), ends_at: null },
          { kind: null, label: 'Desmontaje', at: iso('23:00'), ends_at: ends },
        ] as PerformanceEvent['schedule'],
      });
    expect(turn([getOut(null)], when('23:45'))).toBeNull();
    expect(turn([getOut(null)], when('01:05', TOMORROW))?.first.ref.id).toBe('d-meet');
    expect(turn([getOut(iso('00:30', TOMORROW))], when('00:10', TOMORROW))).toBeNull();
    expect(turn([getOut(iso('00:30', TOMORROW))], when('00:40', TOMORROW))).not.toBeNull();
  });

  test('the night lasts the operative night: at 0h30 the piece still turns to the new day, at 5h it does not', () => {
    expect(turn([show()], when('00:30', TOMORROW))?.first.ref.id).toBe('d-meet');
    expect(turn([show()], when('05:10', TOMORROW))).toBeNull();
  });

  test('once something of the new day has begun, the night is over', () => {
    const early = date({ id: 'd-early', kind: 'other', title: 'Furgoneta', all_day: false, starts_at: iso('00:15', TOMORROW), ends_at: null, venue_name: null });
    expect(turn([show()], when('00:30', TOMORROW), [early, meet])).toBeNull();
  });

  test('the check-out before the first stop is still said, first', () => {
    const t0 = turn([show()], when('23:45'))!;
    const h = nightHead(t0, { locale: 'es', viewerTz: TZ, slipCtx, today: DAY, tomorrow: TOMORROW, checkout: '08:00' });
    expect(h.sub).toBe('Check-out 8h');
  });

  test('a moment named by hand stands alone: the venue is not added to «Comida en Casa Pepe»', () => {
    const lunch = show({
      id: 'p-bio',
      performed_at: TOMORROW,
      start_at: iso('21:00', TOMORROW),
      venue_name: 'Teatro Arriaga',
      city: 'Bilbao',
      schedule: [
        { kind: 'meal', label: 'Comida en Casa Pepe', at: iso('14:00', TOMORROW), ends_at: null },
        { kind: 'start', label: null, at: iso('21:00', TOMORROW), ends_at: null },
      ] as PerformanceEvent['schedule'],
    });
    const t0 = turn([show(), lunch], when('23:45'), [])!;
    const h = nightHead(t0, { locale: 'es', viewerTz: TZ, slipCtx, today: DAY, tomorrow: TOMORROW });
    expect(h.lead).toBe('Mañana, 14h Comida en Casa Pepe');
  });
});

describe('la frase al cambiar de zona, revisión del 02-12 (tarea 211)', async () => {
  const { zoneShift, zoneOffset } = await import('./hoy');
  const LIS = 'Europe/Lisbon';
  const leg = (id: string, from: string, to: string, depart: string, arrive: string, departTz: string | null, arriveTz: string | null) => ({
    id,
    position: Number(id.slice(1)),
    mode: 'plane',
    from_city: from,
    from_place: null,
    to_city: to,
    to_place: null,
    depart_at: depart,
    arrive_at: arrive,
    depart_tz: departTz,
    arrive_tz: arriveTz,
  });
  const trip = (stages: ReturnType<typeof leg>[]) => date({ id: 'd-fly', starts_at: `${DAY}T00:00:00Z`, stages: stages as DateEvent['stages'] });
  const shift = (dates: DateEvent[], when: string, performances: PerformanceEvent[] = []) =>
    zoneShift(dayAgenda({ performances, dates, viewerTz: TZ }, DAY, new Date(when)), new Date(when), TZ);

  test('a day that is only the trip says it too (the piece is hollow then)', () => {
    const s = shift([trip([leg('s1', 'Barcelona', 'Lisboa', '2026-08-14T08:00:00Z', '2026-08-14T10:00:00Z', TZ, LIS)])], '2026-08-14T12:00:00Z');
    expect(s).toMatchObject({ minutes: -60, tz: LIS, city: 'Lisboa', show: null });
  });

  test('without a departure zone, the zone of the one who looks', () => {
    const s = shift([trip([leg('s1', 'Barcelona', 'Lisboa', '2026-08-14T08:00:00Z', '2026-08-14T10:00:00Z', null, LIS)])], '2026-08-14T12:00:00Z');
    expect(s?.minutes).toBe(-60);
  });

  test('there and back the same day: the last leg landed that changes zone speaks', () => {
    const both = trip([
      leg('s1', 'Barcelona', 'Lisboa', '2026-08-14T06:00:00Z', '2026-08-14T08:00:00Z', TZ, LIS),
      leg('s2', 'Lisboa', 'Barcelona', '2026-08-14T15:00:00Z', '2026-08-14T17:00:00Z', LIS, TZ),
    ]);
    expect(shift([both], '2026-08-14T12:00:00Z')).toMatchObject({ minutes: -60, city: 'Lisboa' });
    expect(shift([both], '2026-08-14T18:00:00Z')).toMatchObject({ minutes: 60, city: 'Barcelona' });
  });

  test('a zone nobody knows says nothing, and does not throw', () => {
    expect(zoneOffset('Mars/Olympus', new Date())).toBeNull();
    expect(shift([trip([leg('s1', 'Barcelona', 'Olympus', '2026-08-14T08:00:00Z', '2026-08-14T10:00:00Z', TZ, 'Mars/Olympus')])], '2026-08-14T12:00:00Z')).toBeNull();
  });

  test('with two shows, the sentence names no hour', () => {
    const p = (id: string, start: string) =>
      ({ id, slug: id, performed_at: DAY, status: 'confirmed', start_at: start, venue_name: 'São Luiz', city: 'Lisboa', country: 'PT', line_id: null, project: { id: 'pr-gota', name: 'Gota', workspace_id: 'ws-a' }, venue: { timezone: LIS } }) as PerformanceEvent;
    const s = shift([trip([leg('s1', 'Barcelona', 'Lisboa', '2026-08-14T08:00:00Z', '2026-08-14T10:00:00Z', TZ, LIS)])], '2026-08-14T12:00:00Z', [p('a', '2026-08-14T17:00:00Z'), p('b', '2026-08-14T20:00:00Z')]);
    expect(s?.show).toBeNull();
  });
});
