/**
 * RLS suite — env loader and target guard.
 *
 * Vitest doesn't auto-populate process.env from .env files for Node-mode
 * projects (PUBLIC_* prefix isn't recognised the way Vite does in browser
 * mode). `loadSuiteEnv` fills the gap from `.env.suites.local`, which
 * `pnpm test:db` writes: the LOCAL Supabase and its fixture users. Existing
 * env vars (e.g. set via shell, or by CI) take precedence.
 *
 * This suite mutates and restores fixtures, so it runs against the local
 * Supabase only and NEVER against production: the guard throws before the
 * first file is collected (tests/suite-target.ts).
 */

import { assertSuiteTarget, loadSuiteEnv } from '../suite-target';

loadSuiteEnv();
assertSuiteTarget();
