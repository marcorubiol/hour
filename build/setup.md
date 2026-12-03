# Setup — Hour (SvelteKit era)

> Current setup guide for SvelteKit + Cloudflare Workers + Supabase.
> For historical Astro-based setup, see `archive/2026-04-bootstrap.md`.

---

## Prerequisites

- pnpm 10.33.0+ (pinned in `packageManager`)
- Node 22 LTS
- Cloudflare account with `zerosense.studio` zone
- Supabase account (free tier sufficient for Phase 0)

## 1. Clone and install

```bash
git clone https://github.com/marcorubiol/hour.git
cd hour
pnpm install
```

## 2. Environment variables

Copy `apps/web/.env.example` to `apps/web/.env`:

```bash
cd apps/web
cp .env.example .env
```

Fill in:
- `PUBLIC_SUPABASE_URL` — from Supabase dashboard → Project Settings → API
- `PUBLIC_SUPABASE_ANON_KEY` — the **publishable** API key (`sb_publishable_...`), from the "Publishable and secret API keys" tab. NOT the legacy `anon` JWT.
- `SENTRY_*` — optional, for error tracking

Secrets (never commit):
- `SUPABASE_SECRET_KEY` — the **secret** API key (`sb_secret_...`), from the same tab. Replaces the legacy `service_role` JWT. Set via `wrangler secret put` (see §5). Bypasses RLS — used by the collab Durable Object to write `collab_snapshot`.

## 3. Local development

```bash
cd apps/web
pnpm dev
```

Runs at `localhost:5173` (Vite default).

## 4. Build

```bash
cd apps/web
pnpm build
```

Outputs to `.svelte-kit/cloudflare/` (adapter-cloudflare).

## 5. Deploy

```bash
cd apps/web
# First time: login to Cloudflare
pnpm wrangler login

# Set secrets
pnpm wrangler secret put SUPABASE_SECRET_KEY
# Opcional: caras sugeridas (ADR-330). Brave Search API con el plan de imágenes;
# sin ella, «Buscar su cara» no aparece.
pnpm wrangler secret put BRAVE_SEARCH_API_KEY

# Deploy
pnpm run deploy
```

Custom domain `hour.zerosense.studio` attaches automatically if zone is in same CF account.

## 6. Supabase local y suites

Dos stacks locales de Docker, separados a propósito:

- **Desarrollo** (`hour-phase0`, puertos 543xx): `pnpm db:start`. Es el que usa
  `vite dev` por `.env.local` y el que comparten los carriles para sus capturas.
  Tiene sus datos y deriva (migraciones metidas a mano o desordenadas): no es
  base de pruebas. `pnpm db:reset` lo rehace desde las migraciones y borra lo
  que haya.
- **Suites** (`hour-suites`, puertos 553xx): `pnpm test:db`. Lo genera
  `scripts/test-db.mjs` en `.suites-db/` (ignorado) con la `config.toml` del
  repo, otro `project_id` y otros puertos; lo arranca o lo rehace desde cero,
  crea los usuarios fixture por Auth Admin (contraseñas solo locales), carga
  `supabase/fixtures/staging.sql` y `playwright-difusion.sql` y escribe
  `apps/web/.env.suites.local`. `pnpm test:db:stop` lo para.

Un proyecto vacío se reconstruye desde `supabase/migrations/`: el primer fichero
es un baseline reconstructivo (2026-07-20) y el hook de Auth que pone el espacio
en el token lo configura `config.toml` en local.

Las suites RLS y E2E no corren contra producción desde el 2026-11-30 (ese día
agotaron el Disk IO de `hour-phase0` y lo tumbaron); `apps/web/tests/suite-target.ts`
aborta si apuntan a otra base que la local o al origen de producción:

```bash
pnpm test:db                                    # raíz: hour-suites limpio, con fixtures
pnpm --filter web test:rls                      # RLS contra hour-suites (también en CI, job rls)
cd apps/web && pnpm exec playwright test        # E2E: vite dev en el 4173 contra hour-suites
# Tras desplegar producción, solo el humo de solo lectura:
PW_PRODUCTION_SMOKE=1 PW_BASE_URL=https://hour.zerosense.studio pnpm exec playwright test
```

No hay base hospedada de pruebas: `hour-staging` se borró el 2026-11-30.
`staging.yml` y `restore-drill.yml` siguen en el repo, sin destino. Las
migraciones a producción siguen su gate propio (`production-migrate.yml`).

## 7. Type generation

After wrangler.toml changes:

```bash
cd apps/web
pnpm cf-typegen  # generates worker-configuration.d.ts
```

## 8. Smoke checks

```bash
# Build passes
pnpm build

# No type errors
pnpm check

# Dev server starts
pnpm dev &
curl http://localhost:5173
```

## Troubleshooting

- **Port 5173 in use**: `pnpm dev -- --port 3000`
- **Wrangler auth fails**: `pnpm wrangler login` again
- **DB connection errors**: Check `PUBLIC_SUPABASE_URL` in `.env`

## Next

See `../_tasks.md` for the current queue and Phase 0.9 gate items.
