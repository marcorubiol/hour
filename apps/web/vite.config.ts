import { execSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { sentrySvelteKit } from '@sentry/sveltekit';
import { sveltekit } from '@sveltejs/kit/vite';
import { loadEnv, transformWithEsbuild, type ResolvedConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';

/**
 * Build stamp — ties a deployment to a commit.
 *
 * `wrangler deploy` uploads the working tree, not a git ref, so nothing
 * otherwise records what is actually running. On 2026-07-14 the scope-v2
 * work went to production uncommitted; for two days git and prod disagreed
 * and the docs confidently described a state that wasn't live. Baking the
 * SHA into the bundle makes "what is in production?" a curl against
 * /health/live instead of an act of faith.
 *
 * The prevention half of this is scripts/assert-clean-tree.mjs, which
 * refuses to deploy a dirty tree. `dirty` here stays honest when someone
 * takes the ALLOW_DIRTY_DEPLOY escape hatch.
 */
function buildStamp() {
  const git = (cmd: string): string => {
    try {
      return execSync(`git ${cmd}`, {
        encoding: 'utf8',
        stdio: ['pipe', 'pipe', 'ignore'],
      }).trim();
    } catch {
      return '';
    }
  };
  const sha = git('rev-parse --short HEAD');
  return {
    // 'unknown' (not a fake SHA) when git is unavailable — e.g. a build from
    // a tarball. Better a loud gap than a plausible lie.
    sha: sha || 'unknown',
    dirty: git('status --porcelain').length > 0,
    builtAt: new Date().toISOString(),
  };
}

// `sentrySvelteKit` uploads source maps to Sentry on `vite build` so server
// stack traces resolve to original .ts/.svelte. It only runs when both
// SENTRY_AUTH_TOKEN and the org/project env vars are present in `.env` —
// silently skipped otherwise. Skipped under Vitest (`VITEST=true`) to keep
// the test runner free of build-time hooks.
/** Set in `configResolved`: the transform above touches only the client build. */
let clientBuild = false;
/** Set in `configResolved`: used by `virtual:boot-assets` during the SSR build pass. */
let ssrBuild = false;
let projectRoot = process.cwd();

const BOOT_ASSETS_VIRTUAL = 'virtual:boot-assets';
const BOOT_ASSETS_RESOLVED = '\0' + BOOT_ASSETS_VIRTUAL;
const LOCALE_CHUNKS_SENTINEL = '__ZT_LOCALE_CHUNKS__';

function readCacheSchema(root: string): string {
  try {
    const src = readFileSync(join(root, 'src/lib/offline/query-cache.ts'), 'utf8');
    const match = src.match(/export const CACHE_SCHEMA\s*=\s*(\d+)/);
    return match?.[1] ?? '';
  } catch {
    return '';
  }
}

function readLocaleChunks(root: string): Record<string, string> {
  const manifestPath = join(root, '.svelte-kit/output/client/.vite/manifest.json');
  if (!existsSync(manifestPath)) return {};
  try {
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as Record<string, { file?: string }>;
    const out: Record<string, string> = {};
    for (const loc of ['ca', 'es', 'en', 'fr']) {
      const file = manifest[`src/lib/i18n/${loc}.json`]?.file;
      if (file) out[loc] = '/' + file.replace(/^\/+/, '');
    }
    return out;
  } catch {
    return {};
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    // Literal-substituted at build time; read by /health/live. Also defined
    // under Vitest (same config), so tests see a real stamp.
    define: {
      __BUILD_STAMP__: JSON.stringify(buildStamp()),
    },
    plugins: [
      // Consolidate tiny shared client modules (< 12 kB) into fewer chunks:
      // opening Hoy previously fetched 137 files (81 under 2 kB), amplifying
      // module-graph resolution overhead on mobile Safari and through the SW.
      // Client-only via `configResolved`: SvelteKit toggles `build.ssr` inside
      // its own plugin, and merging chunks into SSR `+server.ts` entries adds
      // synthetic re-exports that trip SvelteKit's endpoint export validator.
      !process.env.VITEST && {
        name: 'zerotour-client-min-chunk-size',
        // TEMPLATICAL IS NOT A SINK (30-11). The merge above only joins a
        // small chunk into one without side effects, and in this build the
        // only such chunks were the mail editor's (its locales and helpers):
        // a 1 kB Textarea needed to open Hoy ended up inside the editor's
        // English strings (27 kB), the trip's record pulled four locales
        // (130 kB) and any unrelated change could move 30 kB of the editor
        // into another lens. Marked as having effects, the editor's modules
        // stay out of the merge: they load with the editor only (which is
        // then not tree-shaken, about 140 kB more for the one page that
        // uses it, on a desktop).
        transform(code: string, id: string) {
          if (!clientBuild || !/node_modules\/(\.pnpm\/[^/]+\/node_modules\/)?@templatical\//.test(id)) return null;
          return { code, map: null, moduleSideEffects: 'no-treeshake' as const };
        },
        configResolved(resolved: ResolvedConfig) {
          clientBuild = !resolved.build.ssr && resolved.command === 'build';
          ssrBuild = Boolean(resolved.build.ssr) && resolved.command === 'build';
          projectRoot = resolved.root;
          if (resolved.build.ssr) return;
          const out = resolved.build.rollupOptions.output;
          // 36 kB floor consolidates tiny shared modules so mobile Safari and
          // the SW pay ~25-35 requests instead of ~80 on Hoy without bloating
          // brotli size (larger chunks compress better; @templatical stays
          // excluded via moduleSideEffects above).
          if (Array.isArray(out)) {
            for (const o of out) o.experimentalMinChunkSize = 36_000;
          } else if (out) {
            out.experimentalMinChunkSize = 36_000;
          } else {
            resolved.build.rollupOptions.output = { experimentalMinChunkSize: 36_000 };
          }
        },
      },
      // Exposes minified `theme-init.js` (for nonce-inlining in hooks.server.ts
      // so cold opens never stall behind Link preloads for a render-blocking
      // external script) and the built locale chunk URLs (for early
      // `<link rel="modulepreload">` of the active dictionary).
      {
        name: 'zerotour-boot-assets',
        resolveId(id: string) {
          if (id === BOOT_ASSETS_VIRTUAL) return BOOT_ASSETS_RESOLVED;
          return null;
        },
        async load(id: string) {
          if (id !== BOOT_ASSETS_RESOLVED) return null;
          if (process.env.VITEST || !ssrBuild) {
            return 'export const THEME_INIT_INLINE = "";\nexport const LOCALE_CHUNKS = {};\n';
          }
          const rawTheme = readFileSync(join(projectRoot, 'static/theme-init.js'), 'utf8');
          const schema = readCacheSchema(projectRoot);
          const withSchema = schema ? rawTheme.replace('__ZT_CACHE_SCHEMA__', schema) : rawTheme;
          const minified = await transformWithEsbuild(withSchema, 'theme-init.js', {
            minify: true,
            target: 'es2018',
          });
          const inlineSafe = minified.code.trim().replace(/<\/script/gi, '<\\/script');
          // SvelteKit builds SSR before client, so the client manifest does not
          // exist yet here. Emit a sentinel that `writeBundle` of the client
          // pass patches with the exact fresh locale chunk URLs before the
          // Cloudflare adapter packages `_worker.js`.
          return (
            `export const THEME_INIT_INLINE = ${JSON.stringify(inlineSafe)};\n` +
            `const __rawLocales = ${JSON.stringify(LOCALE_CHUNKS_SENTINEL)};\n` +
            `export const LOCALE_CHUNKS = __rawLocales.startsWith('{') ? JSON.parse(__rawLocales) : {};\n`
          );
        },
        writeBundle() {
          if (!clientBuild) return;
          const chunks = readLocaleChunks(projectRoot);
          if (Object.keys(chunks).length === 0) return;
          const hooksPath = join(projectRoot, '.svelte-kit/output/server/entries/hooks.server.js');
          if (!existsSync(hooksPath)) return;
          const current = readFileSync(hooksPath, 'utf8');
          const needle = JSON.stringify(LOCALE_CHUNKS_SENTINEL);
          if (!current.includes(needle)) return;
          writeFileSync(hooksPath, current.replace(needle, () => JSON.stringify(JSON.stringify(chunks))));
        },
      },
      !process.env.VITEST &&
        sentrySvelteKit({
          sourceMapsUploadOptions: {
            org: env.SENTRY_ORG,
            project: env.SENTRY_PROJECT,
            authToken: env.SENTRY_AUTH_TOKEN,
          },
          autoUploadSourceMaps: Boolean(env.SENTRY_AUTH_TOKEN),
        }),
      sveltekit(),
      // PWA — D-PRE-08 (smart offline) + D-PRE-13 (silent SW updates).
      //
      // `registerType: 'prompt'` is intentional, not the auto-update default:
      // we want the new SW to wait until all tabs close before activating,
      // matching the Windsurf/Chrome update style. Workbox's default
      // (skipWaiting: false) gives us that — `prompt` means the plugin
      // doesn't auto-call skipWaiting either.
      //
      // We register the SW manually from $lib/offline/register so the
      // smoke-test can opt out via navigator.webdriver. Hence
      // `injectRegister: false`.
      //
      // navigateFallbackDenylist keeps the SW out of /api/* and /login —
      // those must always hit the network, especially while we're still
      // shipping JWT-in-localStorage (Phase 0.9 will move to httpOnly
      // cookies and SW handling can be revisited then).
      !process.env.VITEST &&
        VitePWA({
          registerType: 'autoUpdate',
          injectRegister: false,
          // SvelteKit builds with a relative Vite base ('./'), so without this
          // the client registers './sw.js' with scope './': on /app/<space>/…
          // that asks for /app/<space>/sw.js and the Worker logs a 404.
          base: '/',
          // SW disabled in `pnpm dev`: an active dev SW precaches the
          // /offline page and serves it stuck whenever the dev server
          // hiccups/restarts (the "You're back online" trap). Test PWA /
          // offline behaviour via `pnpm preview` (runs the real Worker) or
          // production, not vite dev. Cost of disabling: a cosmetic manifest
          // 404 in the dev console — harmless. Prod build is unaffected.
          devOptions: {
            enabled: false,
            type: 'module',
          },
          // Use static/manifest.webmanifest as the single source of truth (keeps
          // all PNG + SVG icons and avoids duplicate precache entries).
          manifest: false,
          workbox: {
            skipWaiting: true,
            clientsClaim: true,
            cleanupOutdatedCaches: true,
            // A SHORT PRECACHE (19-11). Only the tiny SVG mark, manifest, and
            // fallback theme-init.js (for /offline) are precached on SW install;
            // large PNG icons and app code are cached on demand so first-open
            // SW install finishes almost instantly without competing for mobile
            // bandwidth.
            globPatterns: ['icon.svg', 'manifest.webmanifest', 'theme-init.js'],
            // NO navigateFallback. In generateSW mode Workbox's
            // NavigationRoute serves the fallback for EVERY navigation
            // (precache-first), not just offline ones — with an active SW
            // every hard load of the app answered with the precached
            // /offline page ("You're back online. Reload" trap, hit in
            // production 2026-07-02; dev had already disabled the SW for
            // this exact reason). Navigations instead go NetworkFirst with
            // a runtime page cache: online always reaches the Worker,
            // offline serves the last visited copy of the page — the
            // D-PRE-08 smart-offline behaviour without the trap. /api is
            // never a navigation, so it stays untouched.
            //
            // navigateFallback must be EXPLICITLY null — omitting it makes
            // vite-plugin-pwa inject its SPA default ('index.html', which
            // this server-rendered app doesn't even precache).
            navigateFallback: null,
            runtimeCaching: [
              // THE POCKET (G5, ADR-292): a private file (a leg's ticket) is
              // never cached by the network (`no-store`). The page keeps the
              // ones it wants for a day without a signal in `zerotour-pocket`
              // ($lib/pocket.svelte.ts); without a network, the worker
              // answers the file's own address from there, so a tap on the
              // ticket opens it in the basement too. Online, always the server.
              {
                urlPattern: ({ url, sameOrigin }: { url: URL; sameOrigin: boolean }) =>
                  sameOrigin && url.pathname.startsWith('/api/files/ws/'),
                handler: 'NetworkOnly',
                options: {
                  plugins: [
                    {
                      handlerDidError: async ({ request }: { request: Request }) => {
                        const cache = await caches.open('zerotour-pocket');
                        return (await cache.match(request.url, { ignoreSearch: true })) ?? Response.error();
                      },
                    },
                  ],
                },
              },
              // The app's code and styles: hashed names that never change
              // content, so cache-first, kept a month. A deploy brings new
              // names; the old ones age out.
              {
                urlPattern: ({ url, sameOrigin }: { url: URL; sameOrigin: boolean }) =>
                  sameOrigin && url.pathname.startsWith('/_app/immutable/'),
                handler: 'CacheFirst',
                options: {
                  cacheName: 'app-immutable',
                  cacheableResponse: { statuses: [200] },
                  expiration: { maxEntries: 800, maxAgeSeconds: 30 * 24 * 3600, purgeOnQuotaError: true },
                },
              },
              // The app's own shell opens from the device (20-11-2026): `/`
              // (an empty page that forwards to Hoy) and the /app frame
              // (client-rendered, the same for everyone). Network-first made
              // every open wait for a round trip to the Worker, three seconds
              // on a phone whose radio was asleep, before a single pixel. A
              // calendar opens with what it had and catches up: the copy
              // kept is shown and refreshed behind, so a deploy reaches the
              // next open. Only these two: a public page renders its data on
              // the server and stays network-first below.
              {
                urlPattern: ({ request, url }: { request: Request; url: URL }) =>
                  request.mode === 'navigate' && (url.pathname === '/' || url.pathname === '/app' || url.pathname.startsWith('/app/')),
                // Stale-while-revalidate again (20-11, 12:04): network-first
                // cost a blank 3-4 s on every cold open. What broke the first
                // time (11:14: the saved page named code a later deploy had
                // removed) is now covered twice: when the fresh page is
                // saved, its entry code is saved with it (the plugin below),
                // and theme-init.js reloads once if a module still fails.
                handler: 'StaleWhileRevalidate',
                options: {
                  cacheName: 'shell',
                  // /app/* routes are client-rendered (ssr = false): query params
                  // like ?scope= never change the HTML shell.
                  matchOptions: { ignoreSearch: true },
                  plugins: [
                    {
                      // The page just saved for the next open: fetch now the
                      // code it starts with (from BOTH the HTML body and the
                      // Link preload header, including the active locale chunk),
                      // into the cache CacheFirst reads.
                      cacheDidUpdate: async ({ newResponse }: { newResponse: Response }) => {
                        try {
                          const html = await newResponse.clone().text();
                          const link = newResponse.headers.get('link') || '';
                          const found = `${html}\n${link}`.match(/\/_app\/immutable\/[^"'\s)>]+\.(?:js|css)/g) || [];
                          const urls = Array.from(new Set(found));
                          const cache = await caches.open('app-immutable');
                          await Promise.all(
                            urls.map(async (u) => {
                              if (await cache.match(u)) return;
                              const r = await fetch(u);
                              if (r.ok) await cache.put(u, r);
                            }),
                          );
                        } catch {
                          // A miss here only means the next open fetches it.
                        }
                      },
                    },
                  ],
                  cacheableResponse: { statuses: [200] },
                },
              },
              {
                urlPattern: ({ request }: { request: Request }) =>
                  request.mode === 'navigate',
                handler: 'NetworkFirst',
                options: {
                  cacheName: 'pages',
                  // 3 s, not 5 (19-11): on a phone whose radio is slow to
                  // wake, every second here is a blank screen. Past 3 s the
                  // last copy of the page opens and the app catches up.
                  networkTimeoutSeconds: 3,
                },
              },
              // Google's font stylesheet is render-blocking and its HTTP
              // cache lasts a day (`private, max-age=86400`): the first open
              // of each day waited a cross-origin round trip before painting
              // anything. Served from the SW and refreshed behind; the font
              // files themselves are immutable, so they never go back out.
              // Status 0: the stylesheet is a no-cors (opaque) request.
              {
                urlPattern: ({ url }: { url: URL }) => url.origin === 'https://fonts.googleapis.com',
                handler: 'StaleWhileRevalidate',
                options: {
                  cacheName: 'google-fonts-css',
                  cacheableResponse: { statuses: [0, 200] },
                },
              },
              {
                urlPattern: ({ url }: { url: URL }) => url.origin === 'https://fonts.gstatic.com',
                handler: 'CacheFirst',
                options: {
                  cacheName: 'google-fonts',
                  cacheableResponse: { statuses: [0, 200] },
                  expiration: { maxEntries: 40, maxAgeSeconds: 365 * 24 * 3600 },
                },
              },
            ],
          },
        }),
    ].filter(Boolean),
    test: {
      projects: [
        {
          extends: './vite.config.ts',
          // jsdom runs in Node, so vite would resolve packages via SSR exports
          // by default — that ships svelte's index-server.js where mount() is
          // unavailable. Forcing the `browser` condition picks the client
          // entrypoint, the one @testing-library/svelte's render() needs.
          resolve: { conditions: ['browser'] },
          test: {
            name: 'client',
            environment: 'jsdom',
            clearMocks: true,
            include: ['src/**/*.svelte.{test,spec}.{js,ts}'],
            exclude: ['src/lib/server/**'],
            setupFiles: ['./vitest-setup-client.ts'],
          },
        },
        {
          extends: './vite.config.ts',
          test: {
            name: 'server',
            environment: 'node',
            include: ['src/**/*.{test,spec}.{js,ts}', 'scripts/**/*.test.ts'],
            exclude: ['src/**/*.svelte.{test,spec}.{js,ts}'],
          },
        },
        {
          // RLS regression suite — integration tests that hit the live
          // zerotour-dev Supabase project. Excluded from default `test:unit`
          // run; use `pnpm test:rls` (or `vitest run --project rls`).
          // Reads env vars set by .env.test (sourced by the caller). Tests
          // self-skip when those env vars are missing.
          extends: './vite.config.ts',
          test: {
            name: 'rls',
            environment: 'node',
            include: ['tests/rls/**/*.test.ts'],
            // These integration files intentionally mutate and restore the
            // same fixture identities. Running files concurrently makes one
            // authorization assertion observe another file's temporary role
            // or permission grant, so preserve transaction-like isolation.
            fileParallelism: false,
            // _setup.ts loads .env + .env.test into process.env so tests
            // can read PUBLIC_SUPABASE_* and PW_TEST_* without the caller
            // having to source both files first.
            setupFiles: ['./tests/rls/_setup.ts'],
            // 30s per test — login + a few PostgREST hits over the network.
            testTimeout: 30_000,
            // Hooks do more round trips than a test (two logins, fixtures,
            // grants). At vitest's 10s default, a slow remote (staging, run
            // 38456825114) cut a beforeAll after its grant and the afterAll
            // before its restore, and the next files inherited the grant.
            hookTimeout: 60_000,
          },
        },
      ],
    },
  };
});
