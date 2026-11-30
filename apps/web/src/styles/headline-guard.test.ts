/**
 * ONE HEADLINE STEP PER PIECE (design-system rule 24, Marco 30-11: «es
 * grande, las cosas»). A card or a screen has one thing at headline size;
 * everything else, actions included, at text size. This guard warns when a
 * component reaches for more than one headline step (`--display-*`,
 * `--text-xl` or larger, `--h1`…`--h4`) in its `<style>`: a second one is
 * almost always a second thing shouting.
 *
 * The escape, written and visible: a declaration carrying the comment
 * `/* headline: <why> *\/` is a second step the rule allows (a variant of
 * the same piece that never shows with the first, a size of a mark), and
 * the test skips it. Nothing else is skipped.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

const SRC = join(import.meta.dirname, '..');
const HEADLINE = /var\(--(display-[a-z-]+|text-xl|text-xxl|text-xxxl|h[1-4])\)/g;
const MARK = '__headline_ok__';

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
      walk(path, out);
    } else if (entry.name.endsWith('.svelte')) out.push(path);
  }
  return out;
}

/** The distinct headline steps a component's styles set as a size, the escaped ones out. */
export function headlineSteps(svelte: string): string[] {
  const steps = new Set<string>();
  for (const m of svelte.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)) {
    const css = m[1].replace(/\/\*\s*headline:[\s\S]*?\*\//g, MARK).replace(/\/\*[\s\S]*?\*\//g, '');
    for (const decl of css.split(/[;{}]/)) {
      if (!/^\s*font(-size)?\s*:/.test(decl) || decl.includes(MARK)) continue;
      for (const h of decl.matchAll(HEADLINE)) steps.add(`--${h[1]}`);
    }
  }
  return [...steps].sort();
}

describe('one headline step per piece (rule 24)', () => {
  test('the scanner sees a second step and honours the escape', () => {
    const two = '<style>.a{font-size:var(--display-piece)}.b{font-size:var(--text-xl)}</style>';
    expect(headlineSteps(two)).toEqual(['--display-piece', '--text-xl']);
    const ok = '<style>.a{font-size:var(--display-piece)}.b{font-size:var(--text-xl); /* headline: the hollow piece */}</style>';
    expect(headlineSteps(ok.replace('; /*', ' /*'))).toEqual(['--display-piece']);
  });

  test('no component sets more than one headline step', () => {
    const over = walk(SRC)
      .map((file) => ({ file: file.slice(SRC.length + 1), steps: headlineSteps(readFileSync(file, 'utf8')) }))
      .filter((r) => r.steps.length > 1)
      .map((r) => `${r.file}: ${r.steps.join(', ')}`);
    expect(over, 'one headline per piece; the rest at text size, or `/* headline: why */` on the declaration').toEqual([]);
  });
});
