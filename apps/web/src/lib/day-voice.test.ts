/**
 * Oír el día (tarea 215): three sentences, a stage manager's voice.
 */
import { describe, expect, test } from 'vitest';
import { dayAgenda } from './day-agenda';
import { dayVoice, spokenClock, voiceText, type DayVoiceInput } from './day-voice';
import { dualTime } from './datetime';
import { nightTurn, type HollowCount } from './hoy';
import { t, type Locale } from './i18n';
import type { DateEvent, PerformanceEvent, SlipContext, SlipKind } from './month-events';
import type { PulseNext } from './pulse';

const TZ = 'Europe/Madrid';
const DAY = '2026-08-14';
const TOMORROW = '2026-08-15';
const iso = (local: string, day = DAY) => {
  const [h, m] = local.split(':').map(Number);
  return new Date(Date.UTC(2026, 7, Number(day.slice(8, 10)), h - 2, m)).toISOString();
};
const at = (local: string, day = DAY) => new Date(iso(local, day));
const slipCtx: SlipContext = {
  workspaceSlug: 'ws',
  workspaceSlugById: new Map(),
  workspaceTzById: new Map(),
  workspaceModeById: new Map(),
  viewerTz: TZ,
  kindLabel: (kind: SlipKind) => t(`planner.kind_${kind}`, 'es'),
  dualTime,
};
const project = { id: 'pr-gota', name: 'Gota', workspace_id: 'ws-a' } as PerformanceEvent['project'];

function show(over: Partial<PerformanceEvent> = {}): PerformanceEvent {
  return {
    id: 'p-apolo',
    slug: 'p-apolo',
    performed_at: DAY,
    status: 'confirmed',
    start_at: iso('21:00'),
    venue_name: 'Sala Apolo',
    city: 'Barcelona',
    country: null,
    line_id: null,
    project,
    venue: { timezone: TZ },
    schedule: [
      { kind: 'load_in', label: null, at: iso('14:00'), ends_at: iso('17:00') },
      { kind: 'soundcheck', label: null, at: iso('18:00'), ends_at: null },
      { kind: 'start', label: null, at: iso('21:00'), ends_at: iso('22:15') },
    ],
    ...over,
  } as PerformanceEvent;
}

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
    project,
    venue: null,
    ...over,
  } as DateEvent;
}

function voice(input: { performances?: PerformanceEvent[]; dates?: DateEvent[] }, now: Date, o: Partial<DayVoiceInput> = {}, locale: Locale = 'es') {
  const rows = { performances: input.performances ?? [], dates: input.dates ?? [], viewerTz: TZ };
  const agenda = dayAgenda(rows, DAY, now);
  return dayVoice({ locale, viewerTz: TZ, slipCtx, day: DAY, today: DAY, now, me: null, agenda: agenda.focus === null ? null : agenda, quiet: false, ...o });
}

describe('spokenClock: the hour written for a voice, never «11h12»', () => {
  test('es and ca: «9», «11:12»; one o\'clock is singular', () => {
    expect(spokenClock('09:00', 'es')).toEqual({ time: '9', one: false });
    expect(spokenClock('11:12', 'ca')).toEqual({ time: '11:12', one: false });
    expect(spokenClock('01:30', 'es')).toEqual({ time: '1:30', one: true });
  });
  test('fr says «h», en says am and pm', () => {
    expect(spokenClock('21:00', 'fr').time).toBe('21 h');
    expect(spokenClock('11:05', 'fr').time).toBe('11 h 05');
    expect(spokenClock('21:00', 'en').time).toBe('9 pm');
    expect(spokenClock('11:12', 'en').time).toBe('11:12 am');
    expect(spokenClock('00:15', 'en').time).toBe('12:15 am');
  });
});

describe('dayVoice (tarea 215)', () => {
  test('a gig day, in the load-in: now, the show\'s hour, and what is open', () => {
    const lines = voice({ performances: [show()] }, at('15:00'), { open: [{ what: 'roadsheet', n: 1 }] });
    expect(lines).toEqual(['Ahora, carga en Sala Apolo, hasta las 17.', 'Función a las 21.', 'Pendiente: hoja de ruta sin compartir.']);
  });

  test('a gig day, in the morning: what comes with its hour, then the show (its place said once)', () => {
    const lines = voice({ performances: [show()] }, at('10:00'));
    expect(lines).toEqual(['Carga en Sala Apolo a las 14.', 'Función a las 21.']);
  });

  test('within the hour, the countdown in words', () => {
    expect(voice({ performances: [show()] }, at('17:40'))[0]).toBe('En 20 minutos, prueba de sonido en Sala Apolo.');
  });

  test('during the show, what follows is the next thing, never the show again', () => {
    const p = show({ schedule: [...(show().schedule ?? []), { kind: 'loadout', label: null, at: iso('22:30'), ends_at: null }] as PerformanceEvent['schedule'] });
    expect(voice({ performances: [p] }, at('21:20'))).toEqual(['Ahora, función en Sala Apolo, hasta las 22:15.', 'Desmontaje a las 22:30.']);
  });

  test('«tu hora» when the list names you', () => {
    const p = show({ person_ids: ['me'] });
    expect(voice({ performances: [p] }, at('10:00'), { me: 'me' })[0]).toBe('Tu hora, las 14: carga en Sala Apolo.');
  });

  test('leaving the hotel comes first when it is before anything else', () => {
    expect(voice({ performances: [show()] }, at('08:30'), { checkout: '11:00' })).toEqual(['Salís del hotel a las 11.', 'Función en Sala Apolo a las 21.']);
  });

  test('a travel day: on the train, its arrival; then the show', () => {
    const trip = date({
      id: 'd-trip',
      stages: [{ id: 's1', position: 1, mode: 'train', from_city: 'Barcelona', from_place: 'Sants', to_city: 'Zaragoza', to_place: 'Delicias', depart_at: iso('11:12'), arrive_at: iso('12:40'), depart_tz: null, arrive_tz: null }] as DateEvent['stages'],
    });
    const p = show({ venue_name: 'Teatro Principal', city: 'Zaragoza', schedule: [{ kind: 'start', label: null, at: iso('21:00'), ends_at: null }] as PerformanceEvent['schedule'] });
    expect(voice({ performances: [p], dates: [trip] }, at('09:00'))).toEqual(['Tren a Delicias a las 11:12.', 'Función en Teatro Principal a las 21.']);
    expect(voice({ performances: [p], dates: [trip] }, at('11:30'))).toEqual(['Ahora, tren a Delicias, hasta las 12:40.', 'Función en Teatro Principal a las 21.']);
  });

  test('nothing else today: the second sentence says tomorrow, as the piece does', () => {
    const rehearsal = date({ id: 'd-reh', kind: 'rehearsal', title: 'Pasada', all_day: false, starts_at: iso('10:00'), ends_at: iso('14:00'), venue_name: 'La Central' });
    const next = { day: TOMORROW, at: iso('10:00', TOMORROW), ref: { of: 'date', id: 'd-t', row: date({ id: 'd-t' }), tz: TZ } } as unknown as PulseNext;
    expect(voice({ dates: [rehearsal] }, at('11:00'), { next, countPlace: 'València' })).toEqual(['Ahora, Pasada en La Central, hasta las 14.', 'Mañana, València, a las 10.']);
  });

  test('a trip without its hour asks for it in the third sentence', () => {
    const trip = date({ id: 'd-pending', destination_city: 'Palma' } as Partial<DateEvent>);
    const lines = voice({ dates: [trip] }, at('09:00'));
    expect(lines[0]).toBe('Hoy, viaje a Palma.');
    expect(lines.at(-1)).toBe('Falta saber a qué hora salís.');
  });

  test('calm and the night say nothing open', () => {
    const lines = voice({ performances: [show()] }, at('15:00'), { open: [{ what: 'roadsheet', n: 1 }], quiet: true });
    expect(lines).toEqual(['Ahora, carga en Sala Apolo, hasta las 17.', 'Función a las 21.']);
  });

  test('an option past its deadline is what waits', () => {
    expect(voice({ performances: [show()] }, at('15:00'), { holdPast: true, open: [{ what: 'roadsheet', n: 1 }] })[2]).toBe('La opción ha vencido: falta decidirla.');
  });

  test('several shows: the day, then the first; once begun, the next', () => {
    const one = (id: string, h: string) => show({ id, slug: id, start_at: iso(h), schedule: [{ kind: 'start', label: null, at: iso(h), ends_at: iso(h.replace(/^(\d+)/, (x) => String(Number(x) + 1))) }] as PerformanceEvent['schedule'] });
    const day = { performances: [one('a', '12:00'), one('b', '18:00'), one('c', '21:00')] };
    expect(voice(day, at('09:00'))).toEqual(['Hoy, 3 funciones en Barcelona.', 'La primera, a las 12.']);
    expect(voice(day, at('15:00'))).toEqual(['Hoy, 3 funciones en Barcelona.', 'La siguiente, a las 18.']);
    expect(voice(day, at('12:20'))[0]).toBe('Ahora, función en Sala Apolo, hasta las 13.');
  });

  test('a day with nothing: says so, and how far the next thing is', () => {
    const next = { day: '2026-08-23', at: iso('20:00', '2026-08-23'), ref: { of: 'performance', id: 'p-g', row: show({ id: 'p-g', performed_at: '2026-08-23' }), tz: TZ } } as unknown as PulseNext;
    const count: HollowCount = { days: 9, before: [{ what: 'roadsheet', n: 1 }], urgent: false, rank: null, door: null };
    expect(voice({}, at('10:00'), { next, count, countPlace: 'Girona' })).toEqual(['Hoy no hay nada previsto.', 'Faltan 9 días para Girona.', 'Antes: hoja de ruta sin compartir.']);
    expect(voice({}, at('10:00'), { next, count: { ...count, days: 1 }, countPlace: 'Girona?', todayHad: true, quiet: true })).toEqual(['Por hoy, nada más.', 'Mañana, Girona, a las 20.']);
    expect(voice({}, at('10:00'))).toEqual(['Hoy no hay nada previsto.']);
  });

  test('at night, the show done: what is done, tomorrow, and what follows', () => {
    const p = show({ schedule: [{ kind: 'start', label: null, at: iso('21:00'), ends_at: iso('22:15') }] as PerformanceEvent['schedule'] });
    const meet = date({ id: 'd-meet', kind: 'other', title: 'Quedada en el vestíbulo', all_day: false, starts_at: iso('09:00', TOMORROW) });
    const trip = date({
      id: 'd-trip',
      starts_at: `${TOMORROW}T00:00:00Z`,
      stages: [{ id: 's1', position: 1, mode: 'train', from_city: 'Barcelona', from_place: 'Sants', to_city: 'Bilbao', to_place: null, depart_at: iso('11:12', TOMORROW), arrive_at: iso('15:40', TOMORROW), depart_tz: null, arrive_tz: null }] as DateEvent['stages'],
    });
    const rows = { performances: [p], dates: [meet, trip], viewerTz: TZ };
    const now = at('23:45');
    const turn = nightTurn(dayAgenda(rows, DAY, now), dayAgenda(rows, TOMORROW, now), now, TZ)!;
    const base = { locale: 'es' as const, viewerTz: TZ, slipCtx, day: DAY, today: DAY, now, me: null, agenda: null, quiet: true };
    expect(dayVoice({ ...base, night: { turn, done: DAY, next: TOMORROW } })).toEqual(['Función hecha.', 'Mañana, a las 9, Quedada en el vestíbulo.', 'Tren a Bilbao a las 11:12.']);
    expect(dayVoice({ ...base, night: { turn, done: DAY, next: TOMORROW, checkout: '10:00' } })[2]).toBe('Salís del hotel a las 10.');
  });

  test('the four languages speak it', () => {
    const now = at('15:00');
    const open = [{ what: 'roadsheet' as const, n: 1 }];
    expect(voiceText(voice({ performances: [show()] }, now, { open }, 'ca'))).toBe('Ara, càrrega a Sala Apolo, fins a les 17. Funció a les 21. Pendent: full de ruta sense compartir.');
    expect(voiceText(voice({ performances: [show()] }, now, { open }, 'en'))).toBe('Now, load-in in Sala Apolo, until 5 pm. Show at 9 pm. Pending: road sheet not shared.');
    expect(voiceText(voice({ performances: [show()] }, now, { open }, 'fr'))).toBe('Maintenant, montage à Sala Apolo, jusqu’à 17 h. Représentation à 21 h. En attente : feuille de route non partagée.');
  });
});

describe('voiceFor: the voice of the app\'s language', async () => {
  const { voiceFor } = await import('./day-voice-speak.svelte');
  const v = (lang: string, o: { default?: boolean; localService?: boolean } = {}) => ({ lang, default: false, localService: true, ...o });
  test('its exact tag first, then the same language, the device\'s own before a remote one', () => {
    expect(voiceFor([v('en-GB'), v('es-MX'), v('es-ES', { localService: false }), v('es-ES')], 'es')).toEqual(v('es-ES'));
    expect(voiceFor([v('en-US'), v('fr-CA')], 'fr')).toEqual(v('fr-CA'));
    expect(voiceFor([v('ca_ES')], 'ca')).toEqual(v('ca_ES'));
  });
  test('no voice of the language: null (the browser picks by `lang`)', () => {
    expect(voiceFor([v('en-GB'), v('de-DE')], 'ca')).toBeNull();
    expect(voiceFor([], 'es')).toBeNull();
  });
});
