import { describe, expect, test } from 'vitest';
import {
  suggestBoloForTrip,
  boloDefault,
  booksHref,
  scopeShowsProject,
  boloLabel,
  boloOf,
  boloOptions, boloPatch, boloPrefill, type BoloLite } from './bolo-pick';

const lliure: BoloLite = {
  id: 'b1',
  venue_name: 'Teatre Lliure',
  city: 'Barcelona',
  status: 'confirmed',
  function_count: 2,
};
const sevilla: BoloLite = {
  id: 'b2',
  venue_name: null,
  city: 'Sevilla',
  status: 'hold',
  function_count: 1,
};
const dead: BoloLite = {
  id: 'b3',
  venue_name: 'Sala Muerta',
  city: null,
  status: 'cancelled',
  function_count: 0,
};

describe('boloLabel', () => {
  test('sala, ciudad y cuántas funciones lleva', () => {
    expect(boloLabel(lliure, 'es')).toBe('Teatre Lliure · Barcelona · 2 funciones');
    expect(boloLabel(sevilla, 'es')).toBe('Sevilla · 1 función');
    expect(boloLabel(lliure, 'ca')).toBe('Teatre Lliure · Barcelona · 2 funcions');
    expect(boloLabel(lliure, 'en')).toBe('Teatre Lliure · Barcelona · 2 performances');
  });

  test('un bolo sin sala ni ciudad no se queda en blanco', () => {
    expect(boloLabel({ ...dead, city: null, venue_name: null }, 'es')).toBe(
      'Bolo sin sala · 0 funciones',
    );
  });
});

describe('boloOptions', () => {
  test('«sin bolo» primero y el orden de la RPC intacto', () => {
    const opts = boloOptions([sevilla, lliure], 'es');
    expect(opts.map((o) => o.value)).toEqual(['', 'b2', 'b1']);
    expect(opts[0].label).toBe('Sin bolo');
  });

  test('un trato cancelado no recibe funciones nuevas', () => {
    expect(boloOptions([lliure, dead], 'es').map((o) => o.value)).toEqual(['', 'b1']);
  });

  test('pero si ya era el suyo, sigue en la lista', () => {
    expect(boloOptions([lliure, dead], 'es', 'b3').map((o) => o.value)).toEqual(['', 'b1', 'b3']);
  });

  test('sin filas solo queda «sin bolo»: la pantalla no dibuja el selector', () => {
    expect(boloOptions([], 'es')).toHaveLength(1);
  });
});

describe('boloPrefill', () => {
  test('rellena lo vacío con la sala y la ciudad del bolo', () => {
    expect(boloPrefill(lliure, { venue: '', city: ' ' })).toEqual({
      venue: 'Teatre Lliure',
      city: 'Barcelona',
    });
  });

  test('lo escrito a mano manda', () => {
    expect(boloPrefill(lliure, { venue: 'Sala Beckett', city: '' })).toEqual({
      venue: 'Sala Beckett',
      city: 'Barcelona',
    });
  });

  test('un bolo sin sala no borra nada, y sin bolo no cambia nada', () => {
    expect(boloPrefill(sevilla, { venue: '', city: '' })).toEqual({ venue: '', city: 'Sevilla' });
    expect(boloPrefill(null, { venue: 'x', city: 'y' })).toEqual({ venue: 'x', city: 'y' });
  });
});

describe('boloOf', () => {
  test('cuántas funciones lleva el trato, o que no tiene', () => {
    expect(boloOf(lliure, 'es')).toBe('bolo de 2 funciones');
    expect(boloOf(sevilla, 'ca')).toBe("bolo d'1 funció");
    expect(boloOf(null, 'en')).toBe('no deal');
  });
});

describe('el oficio del espacio del bolo (tarea 142)', () => {
  test('un alta con un proyecto de música habla conciertos, la pantalla diga lo que diga', () => {
    expect(boloLabel(lliure, 'es', 'music')).toBe('Teatre Lliure · Barcelona · 2 conciertos');
    expect(boloOptions([sevilla], 'es', null, 'music')[1].label).toBe('Sevilla · 1 concierto');
    expect(boloOf(lliure, 'es', 'music')).toBe('bolo de 2 conciertos');
    expect(boloOf(sevilla, 'es', 'music')).toBe('bolo de 1 concierto');
  });

  test('con escena, o sin voz, lo de siempre', () => {
    expect(boloLabel(lliure, 'es', 'stage')).toBe(boloLabel(lliure, 'es'));
    expect(boloOf(lliure, 'es', 'stage')).toBe('bolo de 2 funciones');
  });
});

describe('boloDefault', () => {
  test('un solo bolo abierto: ese', () => {
    expect(boloDefault([lliure, dead])).toBe('b1');
  });
  test('dos abiertos, o ninguno: sin bolo', () => {
    expect(boloDefault([lliure, sevilla])).toBe('');
    expect(boloDefault([dead])).toBe('');
    expect(boloDefault([])).toBe('');
  });
});

describe('booksHref', () => {
  test('Cuentas con el proyecto en el ámbito', () => {
    expect(booksHref('p1')).toBe('/app/books?scope=p:p1');
  });
  test('con el alta de bolo abierta', () => {
    expect(booksHref('p1', { newBolo: true })).toBe('/app/books?scope=p:p1&new_bolo=p1');
  });
  test('hasta la tarjeta de un bolo', () => {
    expect(booksHref('p1', { boloId: 'b1' })).toBe('/app/books?scope=p:p1#bolo-b1');
  });
  test('con el diálogo que resuelve su «Pide atención»', () => {
    expect(booksHref('p1', { boloId: 'b1', act: 'to_invoice' })).toBe('/app/books?scope=p:p1&act=to_invoice#bolo-b1');
  });
  test('sin bolo, `act` no significa nada y no se manda', () => {
    expect(booksHref('p1', { act: 'to_invoice' })).toBe('/app/books?scope=p:p1');
  });
  // «Abrir en Cuentas» desde un bolo te cambiaba el ámbito de todas las
  // lentes (2026-10-20): si tu ámbito ya enseña el proyecto, el enlace no lo toca.
  test('con Todo, el enlace no lleva ámbito y no pisa el tuyo', () => {
    expect(booksHref('p1', { boloId: 'b1', here: { pins: [], workspaceSlug: 'muk' } })).toBe('/app/books#bolo-b1');
  });
  test('con el espacio o el proyecto pinado, tampoco', () => {
    expect(booksHref('p1', { boloId: 'b1', act: 'draft', here: { pins: ['s:muk'], workspaceSlug: 'muk' } })).toBe(
      '/app/books?act=draft#bolo-b1',
    );
    expect(booksHref('p1', { newBolo: true, here: { pins: ['p:p1', 's:otro'], workspaceSlug: 'muk' } })).toBe(
      '/app/books?new_bolo=p1',
    );
  });
  test('si tu ámbito no lo enseña, acota al proyecto: si no, la tarjeta no estaría', () => {
    expect(booksHref('p1', { boloId: 'b1', here: { pins: ['s:otro'], workspaceSlug: 'muk' } })).toBe(
      '/app/books?scope=p:p1#bolo-b1',
    );
  });
});

describe('scopeShowsProject', () => {
  test('una persona no acota Cuentas', () => {
    expect(scopeShowsProject(['pe:x'], 'p1', 'muk')).toBe(true);
  });
  test('una línea no basta: el bolo puede ser de otra', () => {
    expect(scopeShowsProject(['l:l1'], 'p1', 'muk')).toBe(false);
  });
  test('sin el espacio del proyecto, solo cuenta el propio proyecto', () => {
    expect(scopeShowsProject(['s:muk'], 'p1', null)).toBe(false);
    expect(scopeShowsProject(['p:p1'], 'p1', null)).toBe(true);
  });
});

describe('boloPatch', () => {
  test('sin cambio no se manda nada', () => {
    expect(boloPatch('b1', 'b1')).toEqual({});
    expect(boloPatch(null, '')).toEqual({});
  });

  test('enlazar, mover y soltar', () => {
    expect(boloPatch(null, 'b1')).toEqual({ bolo_id: 'b1' });
    expect(boloPatch('b1', 'b2')).toEqual({ bolo_id: 'b2' });
    expect(boloPatch('b1', '')).toEqual({ bolo_id: null });
  });
});

describe('suggestBoloForTrip (ADR-245)', () => {
  const b = (id: string, first: string | null, last: string | null, status = 'confirmed') => ({
    id,
    status,
    first_performed_at: first,
    last_performed_at: last,
  });
  const bolos = [b('getxo', '2026-11-22', '2026-11-22'), b('bilbao', '2026-11-28', '2026-11-29')];

  test('an outbound looks forward to the first performance', () => {
    expect(suggestBoloForTrip({ day: '2026-11-21', direction: 'outbound' }, bolos)).toBe('getxo');
    expect(suggestBoloForTrip({ day: '2026-11-26', direction: 'outbound' }, bolos)).toBe('bilbao');
    expect(suggestBoloForTrip({ day: '2026-11-23', direction: 'outbound' }, bolos)).toBe(null);
  });

  test('a return looks back to the last performance', () => {
    expect(suggestBoloForTrip({ day: '2026-11-23', direction: 'return' }, bolos)).toBe('getxo');
    expect(suggestBoloForTrip({ day: '2026-11-30', direction: 'return' }, bolos)).toBe('bilbao');
    expect(suggestBoloForTrip({ day: '2026-11-21', direction: 'return' }, bolos)).toBe(null);
  });

  test('without a direction, the nearest within reach; inside the bolo counts as zero', () => {
    expect(suggestBoloForTrip({ day: '2026-11-24', direction: null }, bolos)).toBe('getxo');
    expect(suggestBoloForTrip({ day: '2026-11-28', direction: 'leg' }, bolos)).toBe('bilbao');
    expect(suggestBoloForTrip({ day: '2026-12-10', direction: null }, bolos)).toBe(null);
  });

  test('a tie or a cancelled bolo suggests nothing', () => {
    expect(suggestBoloForTrip({ day: '2026-11-25', direction: null }, bolos)).toBe(null);
    expect(suggestBoloForTrip({ day: '2026-11-21', direction: 'outbound' }, [b('x', '2026-11-22', '2026-11-22', 'cancelled')])).toBe(
      null,
    );
  });
});

describe('boloCollect (S9)', async () => {
  const { boloCollect } = await import('./bolo-pick');
  test('nothing to say without a fee or before the deal is closed', () => {
    expect(boloCollect({ fee_amount: null, collected: 0, status: 'confirmed' })).toBe('none');
    expect(boloCollect({ fee_amount: 5512, collected: 0, status: 'hold' })).toBe('none');
  });
  test('unpaid, in part, all', () => {
    expect(boloCollect({ fee_amount: 5512, collected: 0, status: 'confirmed' })).toBe('unpaid');
    expect(boloCollect({ fee_amount: 5512, collected: 2000, status: 'confirmed' })).toBe('partial');
    expect(boloCollect({ fee_amount: 5512, collected: 5512, status: 'done' })).toBe('full');
  });
});
