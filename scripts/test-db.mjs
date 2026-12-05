#!/usr/bin/env node
/**
 * La Supabase LOCAL de las suites (RLS y E2E): `pnpm test:db`.
 *
 * POR QUÉ (Marco, 2026-11-30): las suites corrían contra la base de
 * producción y ese día agotaron su presupuesto de Disk IO y la tumbaron.
 * Desde entonces corren contra una Supabase local de Docker, aquí y en CI,
 * sin coste y sin secretos de producción.
 *
 * UN STACK PROPIO, `zerotour-suites`, no el de desarrollo (`zerotour-dev`, puertos
 * 543xx). Ese lo comparten los carriles para sus capturas, con sus datos y
 * con migraciones metidas a mano o desordenadas (el 30-11 tenía una función
 * con otra firma que la del repo y `migration up` no pasaba). Una suite que
 * asierta el esquema del repo necesita una base hecha SOLO del repo, rehecha
 * desde cero en cada pasada; y resetear la compartida borraría lo de los
 * carriles. Este va en los puertos 553xx, con su propio `project_id`.
 *
 * Qué hace:
 *   1. Genera `.suites-db/supabase/` (ignorado por git): el `config.toml` del
 *      repo con otro `project_id` y otros puertos, y las migraciones y el seed
 *      del repo por enlace simbólico.
 *   2. Arranca ese stack sin los servicios que las suites no usan, o, si ya
 *      estaba arrancado, lo rehace desde cero (`db reset`).
 *   3. Se niega a seguir si la API que da `supabase status` no es local.
 *   4. Crea los tres usuarios fixture por Auth Admin
 *      (`supabase/fixtures/provision-auth.mjs`) con contraseñas solo locales.
 *   5. Carga los fixtures sintéticos (`staging.sql`, `playwright-difusion.sql` y,
 *      solo aquí, `playwright-e2e.sql`: lo que el E2E pide del espacio `playwright`).
 *   6. Escribe `apps/web/.env.suites.local` (ignorado por git), de donde lo
 *      leen `test:rls`, Playwright y el `vite dev` del E2E
 *      (apps/web/tests/suite-target.ts).
 *
 * `pnpm test:db:stop` lo para (y libera la memoria de Docker).
 */

import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const workdir = resolve(root, '.suites-db');
const outFile = resolve(root, 'apps/web/.env.suites.local');
const PROJECT_ID = 'zerotour-suites';
/** Lo que las suites no tocan; sin ellos arranca antes y pesa menos. */
const EXCLUDED = ['studio', 'imgproxy', 'vector', 'logflare', 'edge-runtime', 'supavisor', 'postgres-meta'];

/**
 * Contraseñas de los usuarios fixture EN ESTA BASE LOCAL. No son secretas: la
 * base solo escucha en 127.0.0.1 y se rehace en cada pasada. Las de producción
 * (para el humo tras desplegar) siguen en `apps/web/.env.test`, y son otras.
 */
const LOCAL_FIXTURES = {
  PW_TEST_EMAIL: 'playwright@zerotour.test',
  PW_TEST_PASSWORD: 'local-playwright-fixture',
  PW_LIMITED_EMAIL: 'limited@zerotour.test',
  PW_LIMITED_PASSWORD: 'local-limited-fixture',
  PW_EXTERNAL_EMAIL: 'external@zerotour.test',
  PW_EXTERNAL_PASSWORD: 'local-external-fixture',
};

function fail(message) {
  console.error(`✖ ${message}`);
  process.exit(1);
}

/** El CLI del PATH (CI, `supabase/setup-cli`) o el de devDependencies. */
function supabaseCommand() {
  const onPath = spawnSync('supabase', ['--version'], { stdio: 'ignore' });
  return onPath.status === 0 ? ['supabase'] : ['pnpm', 'exec', 'supabase'];
}
const [bin, ...binArgs] = supabaseCommand();
const supabase = (args, options = {}) =>
  execFileSync(bin, [...binArgs, ...args, '--workdir', workdir], { cwd: root, encoding: 'utf8', ...options });

function parseEnv(text) {
  const out = {};
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    const eq = line.indexOf('=');
    if (!line || line.startsWith('#') || eq < 0) continue;
    out[line.slice(0, eq).trim()] = line.slice(eq + 1).trim().replace(/^"(.*)"$/, '$1');
  }
  return out;
}

function status() {
  try {
    return parseEnv(supabase(['status', '-o', 'env'], { stdio: ['ignore', 'pipe', 'ignore'] }));
  } catch {
    return null;
  }
}

if (process.argv.includes('--stop')) {
  if (existsSync(workdir)) supabase(['stop', '--no-backup'], { stdio: 'inherit' });
  process.exit(0);
}

// 1. El proyecto de las suites: la config del repo con otro nombre y otros puertos.
const config = readFileSync(resolve(root, 'supabase/config.toml'), 'utf8')
  .replace(/^project_id\s*=\s*"[^"]*"/m, `project_id = "${PROJECT_ID}"`)
  .replace(/^(\s*(?:port|shadow_port)\s*=\s*)543(\d\d)\b/gm, '$1553$2')
  .replace(/^(\s*inspector_port\s*=\s*)8083\b/m, '$18183');
if (!config.includes(`project_id = "${PROJECT_ID}"`) || /^\s*port\s*=\s*543\d\d/m.test(config)) {
  fail('No pude derivar la config de las suites de supabase/config.toml.');
}
mkdirSync(resolve(workdir, 'supabase'), { recursive: true });
writeFileSync(resolve(workdir, 'supabase/config.toml'), config);
for (const name of ['migrations', 'seed.sql']) {
  const link = resolve(workdir, 'supabase', name);
  rmSync(link, { force: true, recursive: false });
  symlinkSync(resolve(root, 'supabase', name), link);
}

// 2. Arrancar, o rehacer desde cero si ya corría.
if (status()) {
  console.log(`→ ${PROJECT_ID} ya corría: lo rehago desde las migraciones`);
  supabase(['db', 'reset', '--local'], { stdio: 'inherit' });
} else {
  console.log(`→ Arranco ${PROJECT_ID} (la primera vez Docker descarga las imágenes)`);
  supabase(['start', '-x', EXCLUDED.join(',')], { stdio: 'inherit' });
}

// 3. Coordenadas, y la guarda.
const env = status();
if (!env) fail(`${PROJECT_ID} no responde tras arrancar.`);
const apiUrl = env.API_URL;
const serviceKey = env.SERVICE_ROLE_KEY;
const anonKey = env.ANON_KEY;
if (!apiUrl || !serviceKey || !anonKey) fail('`supabase status` no dio API_URL, ANON_KEY y SERVICE_ROLE_KEY.');
if (!['127.0.0.1', 'localhost'].includes(new URL(apiUrl).hostname)) {
  fail(`La API de Supabase (${apiUrl}) no es local. Este script solo prepara la base local.`);
}

// 4. Usuarios fixture por Auth Admin.
console.log('→ Usuarios fixture');
execFileSync(process.execPath, ['supabase/fixtures/provision-auth.mjs'], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, PUBLIC_SUPABASE_URL: apiUrl, SUPABASE_SERVICE_ROLE_KEY: serviceKey, ...LOCAL_FIXTURES },
});

// 5. Fixtures sintéticos, por el psql del contenedor (no hace falta psql aquí).
for (const file of [
  'supabase/fixtures/staging.sql',
  'supabase/fixtures/playwright-difusion.sql',
  'supabase/fixtures/playwright-e2e.sql',
]) {
  console.log(`→ ${file}`);
  const run = spawnSync(
    'docker',
    ['exec', '-i', `supabase_db_${PROJECT_ID}`, 'psql', '-U', 'postgres', '-d', 'postgres', '-q', '-v', 'ON_ERROR_STOP=1'],
    { input: readFileSync(resolve(root, file)), stdio: ['pipe', 'ignore', 'inherit'] },
  );
  if (run.status !== 0) fail(`${file} no se cargó.`);
}

// 6. El fichero que leen las suites.
const lines = [
  '# Generado por `pnpm test:db` (scripts/test-db.mjs). No editar: se reescribe en cada pasada.',
  '# La Supabase local de las suites y sus usuarios fixture. Ver apps/web/tests/suite-target.ts.',
  `PUBLIC_APP_ORIGIN=http://127.0.0.1:4173`,
  `PUBLIC_SUPABASE_URL=${apiUrl}`,
  `PUBLIC_SUPABASE_ANON_KEY=${anonKey}`,
  `SUPABASE_SERVICE_ROLE_KEY=${serviceKey}`,
  ...Object.entries(LOCAL_FIXTURES).map(([key, value]) => `${key}=${value}`),
  '',
];
writeFileSync(outFile, lines.join('\n'), { mode: 0o600 });
console.log(`✓ ${PROJECT_ID} listo: ${apiUrl}. Coordenadas en apps/web/.env.suites.local`);
