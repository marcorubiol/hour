/**
 * NO UNDERLINES ANYWHERE (Marco, 2026-11-30):
 * «No me gustan los subrayados, no quiero ver ni un subrayado, ni cuando haga
 * hover, ni cuando le falte, ni cuando nada.»
 *
 * Scans every CSS and Svelte file under `apps/web/src/` (stripping CSS
 * comments) and fails if any declaration sets `underline` (in
 * `text-decoration`, `text-decoration-line`, or `--*-decoration*`).
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

const SRC = join(import.meta.dirname, '..');

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(css|svelte)$/.test(entry.name)) out.push(full);
  }
  return out;
}

function cssOf(file: string): string {
  const raw = readFileSync(file, 'utf8');
  if (file.endsWith('.css')) return raw;
  const blocks: string[] = [];
  for (const m of raw.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)) blocks.push(m[1]!);
  return blocks.join('\n');
}

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

const UNDERLINE_DECL = /(?:text-decoration(?:-line)?|--[a-z0-9-]*decoration[a-z0-9-]*)\s*:[^;{}]*\bunderline\b/i;

describe('no-underline guard', () => {
  test('no stylesheet or component declares any underline', () => {
    const offenders: string[] = [];
    for (const file of walk(SRC)) {
      const css = stripComments(cssOf(file));
      for (const line of css.split('\n')) {
        if (UNDERLINE_DECL.test(line)) {
          offenders.push(`${file.slice(SRC.length + 1)}: ${line.trim()}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
