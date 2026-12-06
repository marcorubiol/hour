/**
 * Contra qué corren las suites (RLS y E2E), y la guarda que impide que sea
 * producción.
 *
 * POR QUÉ (Marco, 2026-11-30): las suites corrían contra la base de
 * producción (`zerotour-dev`). Llenaban la auditoría y ese día agotaron el
 * presupuesto de Disk IO del plan Free y tumbaron producción. Desde entonces
 * corren contra la Supabase LOCAL de Docker, aquí y en CI: RLS directamente,
 * y el E2E contra `vite dev` apuntado a esa base.
 *
 * DE DÓNDE SALEN LAS VARIABLES (lo que ya venga de la shell gana a todo):
 *   - `.env.suites.local`, que escribe `pnpm test:db` (scripts/test-db.mjs):
 *     URL y claves de la Supabase local y los usuarios fixture locales.
 *   - `.env.test.local`: ajustes de la máquina (p. ej. PW_CHROMIUM). Lo que
 *     traiga de Supabase o de credenciales se ignora.
 *   `.env` y `.env.test` no se leen: apuntan a producción.
 *
 * La única excepción es el humo de solo lectura tras desplegar
 * (`PW_PRODUCTION_SMOKE=1`, ver playwright.config.ts): lee las credenciales
 * de producción de `.env.test` y corre `smoke.spec.ts` solo. No vale para RLS.
 */

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export const PRODUCTION_SUPABASE_REF = 'lqlyorlccnniybezugme';
export const SUITES_ENV_FILE = '.env.suites.local';

/** Lo que solo puede venir de `.env.suites.local` (o de la shell). */
const SUITE_KEYS = [
  'PUBLIC_SUPABASE_URL',
  'PUBLIC_SUPABASE_ANON_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
  'SUPABASE_SECRET_KEY',
  'PW_TEST_EMAIL',
  'PW_TEST_PASSWORD',
  'PW_LIMITED_EMAIL',
  'PW_LIMITED_PASSWORD',
  'PW_EXTERNAL_EMAIL',
  'PW_EXTERNAL_PASSWORD',
];

function loadEnvFile(filename: string, skip: string[] = []): void {
  const path = resolve(process.cwd(), filename);
  if (!existsSync(path)) return;
  for (const rawLine of readFileSync(path, 'utf8').split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 0) continue;
    const key = line.slice(0, eq).trim().replace(/^export\s+/, '');
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (skip.includes(key)) continue;
    if (!(key in process.env)) process.env[key] = value;
  }
}

/** Las suites de siempre: la Supabase local. */
export function loadSuiteEnv(): void {
  loadEnvFile(SUITES_ENV_FILE);
  loadEnvFile('.env.test.local', SUITE_KEYS);
}

/** Solo el humo tras desplegar: credenciales de producción, sin Supabase. */
export function loadProductionSmokeEnv(): void {
  loadEnvFile('.env.test', ['PUBLIC_SUPABASE_URL', 'PUBLIC_SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SECRET_KEY']);
  loadEnvFile('.env.test.local', SUITE_KEYS);
}

function isLoopback(url: string | undefined): boolean {
  if (!url) return false;
  try {
    return ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(url).hostname);
  } catch {
    return false;
  }
}

/** El dominio propio y el `workers.dev` del Worker de producción. */
export function isProductionOrigin(url: string | undefined): boolean {
  if (!url) return false;
  try {
    const host = new URL(url).hostname;
    return host === 'app.zerotour.studio' || /^zerotour-web\.[^.]+\.workers\.dev$/.test(host);
  } catch {
    return false;
  }
}

/**
 * Aborta antes de que corra un solo test si la base no es la local (en
 * particular, si es producción) o si el origen del E2E es el de producción.
 */
export function assertSuiteTarget({ baseUrl }: { baseUrl?: string } = {}): void {
  const url = process.env.PUBLIC_SUPABASE_URL;
  if (!url) {
    throw new Error(
      `Falta PUBLIC_SUPABASE_URL. Las suites corren contra la Supabase local: ` +
        `\`pnpm db:start\` y \`pnpm test:db\` (escribe apps/web/${SUITES_ENV_FILE}).`,
    );
  }
  if (url.includes(PRODUCTION_SUPABASE_REF)) {
    throw new Error(
      `Las suites no corren contra la base de producción (${PRODUCTION_SUPABASE_REF}). ` +
        `Quita PUBLIC_SUPABASE_URL de la shell y prepara la local con \`pnpm test:db\`.`,
    );
  }
  if (!isLoopback(url)) {
    throw new Error(
      `PUBLIC_SUPABASE_URL=${url} no es la Supabase local. Las suites solo corren contra ella ` +
        `(\`pnpm test:db\`).`,
    );
  }
  if (isProductionOrigin(baseUrl)) {
    throw new Error(
      `PW_BASE_URL=${baseUrl} es producción. Contra producción solo corre el humo, con ` +
        `PW_PRODUCTION_SMOKE=1; el E2E completo, contra \`vite dev\` y la Supabase local.`,
    );
  }
}
