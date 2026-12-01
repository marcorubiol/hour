import { describe, expect, test } from 'vitest';
import { DEFAULT_THEME, DEFAULT_THEME_HUE, USER_THEMES, knownTheme, normalizeHue } from './theme.svelte';

describe('theme tokens (192)', () => {
  test('offers at least five user themes and keeps stress hidden', () => {
    expect(USER_THEMES.length).toBeGreaterThanOrEqual(5);
    expect(USER_THEMES).toContain('editorial-sobrio');
    expect(USER_THEMES).toContain('monocromo');
    expect(USER_THEMES).toContain('punk');
    expect(USER_THEMES).toContain('teatro');
    expect(USER_THEMES).toContain('custom');
    expect((USER_THEMES as readonly string[]).includes('stress')).toBe(false);
  });

  test('knownTheme accepts user themes and stress, and falls back to default for unknown values', () => {
    for (const id of USER_THEMES) expect(knownTheme(id)).toBe(id);
    expect(knownTheme('stress')).toBe('stress');
    expect(knownTheme('removed-theme')).toBe(DEFAULT_THEME);
    expect(knownTheme(null)).toBe(DEFAULT_THEME);
  });

  test('normalizeHue wraps degrees into 0..359 and falls back to default', () => {
    expect(normalizeHue(25)).toBe(25);
    expect(normalizeHue(360)).toBe(0);
    expect(normalizeHue(-10)).toBe(350);
    expect(normalizeHue('150.4')).toBe(150);
    expect(normalizeHue('bad')).toBe(DEFAULT_THEME_HUE);
    expect(normalizeHue(null)).toBe(DEFAULT_THEME_HUE);
  });
});
