import { describe, expect, test } from 'vitest';
import { t } from '$lib/i18n';
import { datePhrase, phraseText, showPhrase } from './phrase';

const say = (key: string) => t(key, 'es');
const base = { title: null, venue_name: null, city: null } as const;

describe('la frase de la pieza (ADR-310)', () => {
  test('un viaje se nombra por su destino, también sin hora', () => {
    expect(datePhrase({ ...base, kind: 'travel_day', destination_city: 'Palma', city: 'Palma' }, say)).toEqual({ kind: 'Viaje a', place: 'Palma' });
    // Sin destino escrito, el final del último tramo.
    const stages = [{ position: 0, to_city: 'Girona' }] as never;
    expect(datePhrase({ ...base, kind: 'travel_day', stages }, say)).toEqual({ kind: 'Viaje a', place: 'Girona' });
    // Sin nada, el tipo solo: nunca «Viaje · viaje».
    expect(datePhrase({ ...base, kind: 'travel_day' }, say)).toEqual({ kind: 'Viaje', place: null });
  });

  test('un ensayo, un día libre y una residencia dicen dónde', () => {
    expect(phraseText(datePhrase({ ...base, kind: 'rehearsal', title: 'Pasada técnica', venue_name: 'La Nau', city: 'Barcelona' }, say))).toBe('Ensayo en La Nau');
    expect(phraseText(datePhrase({ ...base, kind: 'day_off', city: 'Bilbao' }, say))).toBe('Día libre en Bilbao');
    expect(phraseText(datePhrase({ ...base, kind: 'residency', city: 'Girona' }, say))).toBe('Residencia en Girona');
    expect(datePhrase({ ...base, kind: 'rehearsal' }, say)).toEqual({ kind: 'Ensayo', place: null });
  });

  test('la prensa, por el medio', () => {
    expect(datePhrase({ ...base, kind: 'press', title: 'Radio Garonne', city: 'Toulouse' }, say)).toEqual({ kind: 'Prensa con', place: 'Radio Garonne' });
    expect(datePhrase({ ...base, kind: 'press', city: 'Toulouse' }, say)).toEqual({ kind: 'Prensa en', place: 'Toulouse' });
  });

  test('lo que no tiene tipo propio habla con lo que escribió quien lo creó', () => {
    expect(datePhrase({ ...base, kind: 'other', title: 'Sesión de fotos', venue_name: 'el almacén' }, say)).toEqual({ kind: 'Sesión de fotos en', place: 'el almacén' });
    expect(datePhrase({ ...base, kind: 'other', title: 'Reunión' }, say)).toEqual({ kind: 'Reunión', place: null });
    // Nunca «Otros», en plural.
    expect(datePhrase({ ...base, kind: 'other', city: 'Vic' }, say)).toEqual({ kind: 'Otro en', place: 'Vic' });
    expect(datePhrase({ ...base, kind: 'whatever', city: 'Vic' }, say).kind).toBe('Otro en');
  });

  test('una función, en su sala; sin sala, en su ciudad', () => {
    expect(showPhrase({ venue_name: 'Théâtre Garonne', city: 'Toulouse' }, say)).toEqual({ kind: 'Función en', place: 'Théâtre Garonne' });
    expect(showPhrase({ venue_name: null, city: 'Girona' }, say)).toEqual({ kind: 'Función en', place: 'Girona' });
    expect(showPhrase({ venue_name: null, city: null }, say)).toEqual({ kind: 'Función', place: null });
    expect(showPhrase({ venue_name: null, city: null, venue: { name: 'Sala 2' } }, (k) => t(k, 'es', undefined, 'music'))).toEqual({ kind: 'Concierto en', place: 'Sala 2' });
  });
});
