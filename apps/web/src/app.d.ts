/// <reference types="@cloudflare/workers-types" />
/// <reference types="vite-plugin-pwa/client" />

declare global {
  namespace App {
    // interface Error {}
    interface Locals {
      /** Per-request correlation id — set in hooks.server.ts, echoed as the
       * x-request-id response header and in every structured error log. */
      requestId: string;
    }
    // interface PageData {}
    // interface PageState {}
    interface Platform {
      env: Env;
      cf: CfProperties;
      ctx: ExecutionContext;
    }
  }

  /**
   * Cloudflare Worker bindings + public env vars declared in wrangler.jsonc.
   * Mirrors the [vars] + [[r2_buckets]] blocks in wrangler.jsonc.
   *
   * Note: Sentry config (PUBLIC_SENTRY_DSN, PUBLIC_SENTRY_ENV) is NOT here —
   * those are read from `$env/static/public` at build time, baked into the
   * bundle, and not present on `event.platform.env`.
   */
  interface Env {
    MEDIA: R2Bucket;
    ASSETS: Fetcher;
    PUBLIC_APP_ORIGIN?: string;
    PUBLIC_SUPABASE_URL: string;
    PUBLIC_SUPABASE_ANON_KEY: string;
    /**
     * DO namespace hosted in the `zerotour-collab` Worker (script_name binding).
     * Used by /api/collab/[target_table]/[target_id]/+server.ts to forward
     * authenticated WebSocket upgrades to the per-document RoadsheetCollab
     * Durable Object.
     */
    ROADSHEET_COLLAB: DurableObjectNamespace;
    /**
     * Optional KV namespace backing $lib/server/rate-limit.ts (login,
     * refresh, sentry-tunnel). Absent binding = limiter no-ops, so local
     * dev and pre-KV deploys keep working. See wrangler.jsonc for the
     * activation step.
     */
    RATE_LIMIT?: KVNamespace;
    /**
     * Cloudflare-native burst limiter for password login. The 10/minute
     * native gate composes with RATE_LIMIT's 10/five-minute KV window.
     */
    LOGIN_RATE_LIMIT?: RateLimit;
    /**
     * Buzón sincronizado (ADR-099), secretos de Wrangler. Sin ellos el correo
     * está apagado: Ajustes lo dice y el cron no hace nada.
     * SUPABASE_SERVICE_ROLE_KEY solo la usa $lib/server/mail/db.ts, y solo para las
     * RPC `mail_*` concedidas a service_role.
     */
    GOOGLE_OAUTH_CLIENT_ID?: string;
    GOOGLE_OAUTH_CLIENT_SECRET?: string;
    MAIL_TOKEN_KEY?: string;
    SUPABASE_SERVICE_ROLE_KEY?: string;
    /**
     * Google Maps (G1 «Comer», G3 «Sales a las…», ADR-276/277), opcional
     * desde ADR-294: secreto de Wrangler restringido a Routes API y Places
     * API (New). Solo lo lee $lib/server/maps/google.ts; nunca llega al
     * cliente. Runbook: build/runbooks/google-maps.md.
     */
    GOOGLE_MAPS_SERVER_KEY?: string;
    /**
     * Mapas con proveedores (ADR-294; runbook build/runbooks/maps-providers.md).
     * Secretos de Wrangler, nunca en el cliente: Geoapify busca sitios de
     * OpenStreetMap ($lib/server/maps/geoapify.ts) y TomTom da el tiempo
     * con tráfico ($lib/server/maps/tomtom.ts). Sin ninguno, la app degrada:
     * «Comer» abre la app de mapas y «Sales a las…» dice la hora escrita
     * «sin tráfico».
     */
    GEOAPIFY_API_KEY?: string;
    TOMTOM_API_KEY?: string;
    /**
     * Caras sugeridas (ADR-330): secreto de Wrangler, Brave Search API
     * (imágenes). Solo lo lee `api/persons/[key]/face/suggest`; nunca llega
     * al cliente. Sin él, «Buscar su cara» no aparece.
     */
    BRAVE_SEARCH_API_KEY?: string;
    /** `geoapify` | `google` | `none`; sin él, el primero con clave. */
    MAPS_SEARCH_PROVIDER?: string;
    /** `tomtom` | `google` | `none`; sin él, el primero con clave. */
    MAPS_ROUTE_PROVIDER?: string;
    /**
     * El tiempo de Hoy (216, ADR-335): MET Norway no pide clave, pide un
     * User-Agent que identifique la app. Lleva el sitio de Zerø Tour; con esta
     * variable (no secreta) añade un contacto genérico del proyecto, nunca
     * uno personal. Sólo la lee $lib/server/weather.ts.
     */
    MET_NORWAY_CONTACT?: string;
  }

  /**
   * Build provenance, literal-substituted by vite.config.ts `define` and
   * served by /health/live. Exists because `wrangler deploy` ships the
   * working tree rather than a git ref — see `buildStamp()` in
   * vite.config.ts and scripts/assert-clean-tree.mjs.
   */
  const __BUILD_STAMP__: {
    /** Short commit SHA, or 'unknown' when built outside a git checkout. */
    sha: string;
    /** True when the tree had uncommitted changes at build time. */
    dirty: boolean;
    /** ISO timestamp of the build. */
    builtAt: string;
  };

  interface Window {
    __ztEarlySession?: Promise<{ ok: true; res: Response } | { ok: false }>;
    __ztEarlyBootstrap?: {
      today: string;
      datesFrom: string;
      promise: Promise<{ ok: true; res: Response } | { ok: false }>;
    };
  }
}

export {};
