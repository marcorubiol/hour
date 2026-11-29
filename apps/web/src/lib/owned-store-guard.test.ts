/**
 * THE GUARD OF THE QUERY OPTIONS: no file imports `toStore` from
 * `svelte/store`. Its effect belongs to nobody, and handed to `createQuery`
 * (which never lets go of its options) it outlives its component and reads
 * deriveds that died with it (`derived_inert`, the audit of 29-11). A store
 * read from a getter is `ownedStore` (`$lib/owned-store.svelte`), held by
 * the component that makes it.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';

const SRC = join(import.meta.dirname, '..');

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
      walk(path, out);
    } else if (/\.(svelte|ts)$/.test(entry.name) && !/\.test\.ts$/.test(entry.name)) {
      out.push(path);
    }
  }
  return out;
}

test('no toStore: a store from a getter is ownedStore', () => {
  const found = walk(SRC)
    .filter((f) => /import\s*\{[^}]*\btoStore\b[^}]*\}\s*from\s*['"]svelte\/store['"]/.test(readFileSync(f, 'utf8')))
    .map((f) => f.slice(SRC.length + 1));
  expect(found).toEqual([]);
});
