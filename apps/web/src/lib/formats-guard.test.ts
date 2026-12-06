/**
 * THE GUARD OF THE FORMATS (S4, ADR-288). A day is «sáb 28 nov», an hour
 * «20h» or «9h20», money «2.544 €», and they are written in one place:
 * `$lib/datetime` (formatDay, hourMark, formatMonth, formatDayLong,
 * formatClock, formatMoment) and `$lib/money` (formatMoney and its names).
 * No other file builds a date, time or currency formatter for a person.
 *
 * What stays allowed, and why:
 * - A formatter in a fixed machine locale (`'en-CA'`, `'en-GB'`, `'en-US'`,
 *   `'en'`) computes (a zone's day, an hour as a number); it writes nothing
 *   a person reads.
 * - A plain number (`Intl.NumberFormat` without a currency): kilometres, a
 *   file's size.
 * - The texts that leave Zerø Tour for someone outside, in their language (a
 *   mailout, a quoted mail), and the parser of a typed date.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

const SRC = join(import.meta.dirname, '..');

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name.startsWith('.') || entry.name === 'dev') continue;
      walk(path, out);
    } else if (/\.(svelte|ts)$/.test(entry.name) && !/\.test\.ts$/.test(entry.name)) {
      out.push(path);
    }
  }
  return out;
}

const rel = (f: string) => f.slice(SRC.length + 1);

const HOMES = new Map<string, string>([
  ['lib/datetime.ts', 'the formats of a day, an hour, a month and the clock'],
  ['lib/zone-format.ts', 'the cached zone formatters the day math reads'],
  ['lib/money.ts', 'the money format'],
  ['lib/mailout-compose.ts', 'a mailout leaves Zerø Tour in its reader’s language'],
  ['lib/mail.ts', 'a quoted mail keeps the date line of its own language'],
  ['lib/day-query.ts', 'reads a typed date: parsing, not writing'],
]);

const MACHINE = /^\s*['"](en-CA|en-GB|en-US|en)['"]/;
const DATE = /new Intl\.DateTimeFormat\(|\.toLocaleDateString\(|\.toLocaleTimeString\(/g;
const NUMBER = /new Intl\.NumberFormat\(/g;

describe('one format per thing (S4)', () => {
  test('no file but the homes writes a day, an hour or money with its own formatter', () => {
    const offenders: string[] = [];
    for (const f of walk(SRC)) {
      const name = rel(f);
      if (HOMES.has(name)) continue;
      const text = readFileSync(f, 'utf8');
      const line = (i: number) => text.slice(0, i).split('\n').length;
      for (const m of text.matchAll(DATE)) {
        const after = text.slice(m.index! + m[0].length, m.index! + m[0].length + 40);
        if (!MACHINE.test(after)) offenders.push(`${name}:${line(m.index!)}  ${m[0]}`);
      }
      // A bare number with a currency code glued after it («300 EUR»): money
      // goes through formatMoney, with its sign (Neon B6).
      for (const [i, l] of text.split('\n').entries()) {
        if (/fmtMoney\(/.test(l) && /(currenc|\$\{c\}|\{c\}|\bEUR\b)/.test(l)) offenders.push(`${name}:${i + 1}  a number with a currency code after it`);
      }
      for (const m of text.matchAll(NUMBER)) {
        const call = text.slice(m.index!, m.index! + 200);
        if (/currency/.test(call)) offenders.push(`${name}:${line(m.index!)}  a currency formatter`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
