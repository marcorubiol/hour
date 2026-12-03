// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { wallSurface } from './wall-surface';

const themeInit = readFileSync(resolve(__dirname, '../../static/theme-init.js'), 'utf8');
const root = () => document.documentElement;
const bars = () => [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => m.getAttribute('content'));

function boot(search: string) {
  root().removeAttribute('data-surface');
  document.head.innerHTML =
    '<meta name="theme-color" content="#f7f5ef" /><meta name="theme-color" content="#1a1a1a" media="(prefers-color-scheme: dark)" />';
  Object.defineProperty(window, 'location', {
    value: { ...window.location, pathname: '/public/roadsheet/abc', search, reload: vi.fn() },
    configurable: true,
  });
  new Function(themeInit)();
}

describe('wallSurface: the root and the bar follow what the page draws (review v2 1)', () => {
  beforeEach(() => boot(''));

  it('opened as the screen, a sheet after all gives the root and both bars back', () => {
    boot('?pared=1');
    expect(root().getAttribute('data-surface')).toBe('wall');
    expect(bars()).toEqual(['#1a1814', '#1a1814']);
    wallSurface(false);
    expect(root().hasAttribute('data-surface')).toBe(false);
    expect(bars()).toEqual(['#f7f5ef', '#1a1a1a']);
    // Twice is harmless (the page's cleanup after its own sync).
    wallSurface(false);
    expect(bars()).toEqual(['#f7f5ef', '#1a1a1a']);
  });

  it('from the sheet to the screen and back, without a reload', () => {
    wallSurface(true);
    expect(root().getAttribute('data-surface')).toBe('wall');
    wallSurface(true); // a second sync keeps the first saved colour, not the dark one
    wallSurface(false);
    expect(root().hasAttribute('data-surface')).toBe(false);
    expect(bars()).toEqual(['#f7f5ef', '#1a1a1a']);
  });
});
