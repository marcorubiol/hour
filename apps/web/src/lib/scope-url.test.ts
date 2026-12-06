import { describe, expect, test } from 'vitest';
import { scopeUrlToWrite } from './scope-url';

describe('scopeUrlToWrite', () => {
  test('un ámbito guardado en una carga completa no se escribe antes de que el router tenga su raíz', () => {
    // La pantalla en blanco del 2026-10-20: pines guardados, URL sin `?scope=`,
    // primera vuelta del efecto dentro del montaje.
    expect(scopeUrlToWrite('https://zerotour.test/app/today', 's:playwright', false)).toBeNull();
  });
  test('con el router listo, el mismo ámbito pasa a la URL', () => {
    expect(scopeUrlToWrite('https://zerotour.test/app/today', 's:playwright', true)?.href).toBe(
      'https://zerotour.test/app/today?scope=s:playwright',
    );
  });
  test('si la URL ya lo dice, no hay nada que escribir', () => {
    expect(scopeUrlToWrite('https://zerotour.test/app/today?scope=s:playwright', 's:playwright', true)).toBeNull();
    expect(scopeUrlToWrite('https://zerotour.test/app/today', '', true)).toBeNull();
  });
  test('vaciar el ámbito quita el parámetro y deja los demás', () => {
    expect(scopeUrlToWrite('https://zerotour.test/app/planner?view=agenda&scope=s:a', '', true)?.href).toBe(
      'https://zerotour.test/app/planner?view=agenda',
    );
  });
  test('los tokens se leen tal cual, sin escapar', () => {
    expect(scopeUrlToWrite('https://zerotour.test/app/books#bolo-b1', 's:muk-cia,p:muk-cia/mamemi', true)?.href).toBe(
      'https://zerotour.test/app/books?scope=s:muk-cia,p:muk-cia/mamemi#bolo-b1',
    );
  });
});
