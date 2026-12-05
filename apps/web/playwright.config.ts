import { defineConfig, devices } from '@playwright/test';
import {
  SUITES_ENV_FILE,
  assertSuiteTarget,
  loadProductionSmokeEnv,
  loadSuiteEnv,
} from './tests/suite-target';

/**
 * Where the shared signed-in session lands. One login per run instead of
 * ~14 — see tests/auth.setup.ts. `.playwright/` is already gitignored.
 */
export const STORAGE_STATE = '.playwright/auth.json';

/**
 * THE SUITE DOES NOT RUN AGAINST PRODUCTION (Marco, 2026-11-30: that day the
 * suites exhausted the production base's Disk IO and took it down). It runs
 * against `vite dev` started below, pointed at the LOCAL Supabase that
 * `pnpm test:db` prepares; the guard aborts before any test if the base is
 * not local or the origin is production's. See tests/suite-target.ts.
 *
 * The one exception is the post-deploy smoke: `PW_PRODUCTION_SMOKE=1` with
 * `PW_BASE_URL=https://app.zerotour.studio` runs `smoke.spec.ts` alone (one
 * login, then navigation only), with the production fixture credentials of
 * `.env.test`, and nothing else.
 */
const PRODUCTION_SMOKE = process.env.PW_PRODUCTION_SMOKE === '1';
if (PRODUCTION_SMOKE) loadProductionSmokeEnv();
else loadSuiteEnv();

const PORT = Number(process.env.PW_PORT ?? 4173);
const BASE_URL = process.env.PW_BASE_URL ?? `http://localhost:${PORT}`;

if (PRODUCTION_SMOKE) {
  if (!process.env.PW_BASE_URL) throw new Error('PW_PRODUCTION_SMOKE=1 needs PW_BASE_URL (the deployed origin).');
} else {
  assertSuiteTarget({ baseUrl: BASE_URL });
}

export default defineConfig({
  testDir: 'tests',
  // Only *.spec.ts is Playwright's. Default testMatch also swallows
  // *.test.ts — i.e. the vitest RLS suite under tests/rls/, whose
  // @vitest/expect clashes with Playwright's expect at collection time.
  testMatch: '**/*.spec.ts',
  timeout: 30_000,
  expect: { timeout: 5_000 },
  fullyParallel: true,
  /**
   * ONE WORKER, BECAUSE THERE IS ONE WORKSPACE.
   *
   * The base is a local fixture one now (2026-11-30), but there is still
   * ONE `playwright` workspace and the suite signs into it and mutates it:
   * creates gigs, edits dates, deletes them, and drives one Yjs Durable Object. `fullyParallel` over
   * shared mutable state is a claim of isolation that is simply not true,
   * and it showed: measured 2026-08-11 against the deployed runtime, four
   * parallel runs failed ONE test each and never the same one
   * (`date-edit` twice, then `collab`), while `--workers=1` came back
   * **55/55** twice in a row.
   *
   * A release gate that cries wolf once per run is worse than a slow one:
   * every red has to be triaged by hand, and the day one of them is real it
   * will look like the others. 2.9 minutes instead of 35 seconds is the
   * price of a green that means something.
   *
   * `fullyParallel` stays true on purpose — it is what keeps the ORDER
   * honest (no test may rely on another's leftovers, and the serial
   * describes still declare their own chains). Only the concurrency goes.
   */
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: BASE_URL,
    // A red that passes alone is only diagnosable from the run it happened
    // in. Locally there are no retries, so `on-first-retry` never recorded
    // anything: the 2026-10-10 planner-laws reds left no trace behind.
    trace: 'retain-on-failure',
    // Timezone rule: timeslot entry resolves to the workspace's home zone
    // when no venue is linked. Pin the browser zone to the seed
    // workspace's so time assertions are deterministic on any runner.
    timezoneId: 'Europe/Madrid',
    // Escape hatch: point PW_CHROMIUM at any Chromium/Chrome-for-Testing
    // binary (e.g. another ms-playwright cache revision) to run without
    // `pnpm test:install` downloading this exact revision first.
    launchOptions: process.env.PW_CHROMIUM
      ? { executablePath: process.env.PW_CHROMIUM }
      : {},
  },
  projects: [
    // One login for the whole run — see tests/auth.setup.ts for why (the
    // suite used to trip the /api/auth/login rate limit with ~14 logins
    // from one IP).
    { name: 'setup', testMatch: /auth\.setup\.ts/ },
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], storageState: STORAGE_STATE },
      dependencies: ['setup'],
      // auth-session drives sign-in/refresh/logout itself: it must start
      // signed out, so it runs in its own project below.
      testIgnore: /auth-session\.spec\.ts/,
      ...(PRODUCTION_SMOKE ? { testMatch: /(^|\/)smoke\.spec\.ts$/ } : {}),
    },
    ...(PRODUCTION_SMOKE
      ? []
      : [
          {
            name: 'auth',
            use: { ...devices['Desktop Chrome'] },
            testMatch: /auth-session\.spec\.ts/,
          },
        ]),
  ],
  /**
   * `vite dev`, not `vite preview`: preview has no `platform.env`, so no
   * Supabase. Wrangler's platform proxy reads ONLY `.env.suites.local`
   * (`ZEROTOUR_DEV_ENV_FILE`, svelte.config.js): neither `.env` nor the
   * production `vars` of wrangler.jsonc reach it. The CSP is built from the
   * same PUBLIC_SUPABASE_URL (loaded above into process.env), and Sentry
   * stays off. Not reused: a server already on the port may be pointed
   * elsewhere.
   */
  webServer: process.env.PW_BASE_URL
    ? undefined
    : {
        command: `vite dev --port ${PORT} --strictPort`,
        port: PORT,
        reuseExistingServer: false,
        timeout: 120_000,
        env: {
          ZEROTOUR_DEV_ENV_FILE: SUITES_ENV_FILE,
          PUBLIC_SENTRY_DSN: '',
          PUBLIC_SENTRY_ENV: 'e2e-local',
        },
      },
});
