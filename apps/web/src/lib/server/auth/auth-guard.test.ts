/**
 * THE GUARD OF THE AUTH INTERFACE (ADR-318). Supabase Auth stays behind
 * `$lib/server/auth`, so that changing provider rewrites `./supabase.ts`
 * and not the app:
 *
 * - App code (web and collab) outside this folder does not call the
 *   provider's REST API (`/auth/v1`), does not read its user object
 *   (`user_metadata`, `app_metadata`) and does not import a Supabase auth
 *   client. It imports `$lib/server/auth`, never a file inside it.
 * - Migrations from ADR-318 on do not name `auth.uid()`, `auth.jwt()` or
 *   `auth.users`: the user is `public.current_user_id()`, the workspace
 *   `public.current_workspace_id()`, and a user column references
 *   `public.user_profile(user_id)`. A line that has to (the hook, the
 *   trigger on `auth.users`, the wrapper itself) says why with a
 *   `-- auth-directo: <motivo>` comment on that same line.
 *
 * Comments do not count: a doc that explains where a name came from is not
 * a dependency.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { expect, test } from 'vitest';

const WEB_SRC = join(import.meta.dirname, '..', '..', '..');
const COLLAB_SRC = join(WEB_SRC, '..', '..', 'collab', 'src');
const AUTH_DIR = join(WEB_SRC, 'lib', 'server', 'auth');
const MIGRATIONS = join(WEB_SRC, '..', '..', '..', 'supabase', 'migrations');
/** The first migration the rule applies to (ADR-318). */
const FIRST_GUARDED_MIGRATION = '20261130300000';

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
      walk(path, out);
    } else if (/\.(svelte|ts|js)$/.test(entry.name) && !/\.(test|spec)\.ts$/.test(entry.name)) {
      out.push(path);
    }
  }
  return out;
}

/** The code lines of a TS/Svelte file: line and block comments dropped. */
function codeLines(text: string): string[] {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ''))
    .split('\n')
    .map((line) => line.replace(/(^|[^:'"`])\/\/.*$/, '$1'));
}

const APP_RULES: [string, RegExp][] = [
  ['calls the provider REST API', /\/auth\/v1\b/],
  ['reads the provider user object', /\b(user_metadata|app_metadata|raw_user_meta_data)\b/],
  ['imports a Supabase auth client', /['"]@supabase\/(supabase-js|auth-js|gotrue-js|ssr)['"]/],
  ['imports inside $lib/server/auth', /['"]\$lib\/server\/auth\/[^'"]+['"]/],
  ['imports the old session module', /['"]\$lib\/server\/session['"]/],
];

test('the app reaches Supabase Auth only through $lib/server/auth', () => {
  const found: string[] = [];
  for (const file of [...walk(WEB_SRC), ...walk(COLLAB_SRC)]) {
    if (file.startsWith(AUTH_DIR)) continue;
    codeLines(readFileSync(file, 'utf8')).forEach((line, i) => {
      for (const [why, re] of APP_RULES) {
        if (re.test(line)) found.push(`${relative(WEB_SRC, file)}:${i + 1} ${why}`);
      }
    });
  }
  expect(found).toEqual([]);
});

test('only the provider file calls /auth/v1 inside the module', () => {
  const found = walk(AUTH_DIR)
    .filter((f) => !f.endsWith('supabase.ts'))
    .filter((f) => codeLines(readFileSync(f, 'utf8')).some((l) => /\/auth\/v1\b/.test(l)))
    .map((f) => relative(AUTH_DIR, f));
  expect(found).toEqual([]);
});

const SQL_RULES: [string, RegExp][] = [
  ['auth.uid() (use public.current_user_id())', /\bauth\s*\.\s*uid\s*\(/i],
  ['auth.jwt() (use public.current_workspace_id())', /\bauth\s*\.\s*jwt\s*\(/i],
  ['auth.users (reference public.user_profile)', /\b"?auth"?\s*\.\s*"?users"?\b/i],
];

test('new migrations name no auth.* directly', () => {
  const found: string[] = [];
  const files = readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith('.sql') && f.slice(0, 14) >= FIRST_GUARDED_MIGRATION)
    .sort();
  for (const file of files) {
    readFileSync(join(MIGRATIONS, file), 'utf8')
      .split('\n')
      .forEach((raw, i) => {
        if (/--\s*auth-directo:\s*\S/.test(raw)) return;
        const code = raw.replace(/--.*$/, '');
        for (const [why, re] of SQL_RULES) {
          if (re.test(code)) found.push(`${file}:${i + 1} ${why}`);
        }
      });
  }
  expect(found).toEqual([]);
});

test('the migration guard sees what it guards', () => {
  // A guard that matched nothing would pass forever: check the rules bite.
  const bites = (line: string) => SQL_RULES.some(([, re]) => re.test(line));
  expect(bites('USING (user_id = (SELECT auth.uid()))')).toBe(true);
  expect(bites("SELECT (auth.jwt() ->> 'current_workspace_id')::uuid")).toBe(true);
  expect(bites('created_by uuid REFERENCES auth.users (id)')).toBe(true);
  expect(bites('REFERENCES "auth"."users"("id")')).toBe(true);
  expect(bites('USING (user_id = (SELECT public.current_user_id()))')).toBe(false);
  expect(readdirSync(MIGRATIONS).some((f) => f.endsWith('.sql'))).toBe(true);
});
