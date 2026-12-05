# Zerø Tour: estado del proyecto

> Foto del estado actual, verificada el 2026-10-10 (producción, el 2026-11-29). La historia (reconciliaciones fechadas, runtimes y pases
> anteriores, el inventario de producto de julio a septiembre) está en `_notes/context-history.md`.
> Si otro fichero contradice esta foto sobre el presente, gana esta foto; si contradice una decisión estable, mirar
> `_decisions.md`. Producción es lo que dice `/health/live`, no esta foto: comprobarlo antes de actuar.

## Lectura mínima al entrar

1. `_context.md`: qué es Zerø Tour y dónde está.
2. `_tasks.md`: única cola de trabajo (también es el roadmap).
3. `build/architecture.md`: arquitectura técnica y límites de seguridad.
4. `build/structure-model.md`: modelo de producto (lente, contenedor, módulo, tarea).
5. `_decisions.md`: ADR cronológicos; historia, no estado operativo.
6. `build/runbooks/`: solo para operaciones concretas.

No usar como instrucciones `build/archive/` ni los snapshots de `_notes/`.

## Qué es Zerø Tour

SaaS B2B multi-tenant para compañías pequeñas y medianas de artes en vivo. Une difusión, conversaciones,
planificación, producción, road sheets, equipo, tareas y dinero. Sustituye Excel, Drive, correo, Notion y WhatsApp
dispersos, sin sustituir la gestoría ni construir compliance laboral español.

Dirección: una capa de IA proactiva y consent-first sobre el mismo grafo operativo. La IA propone, una persona
aprueba, el sistema ejecuta y deja auditoría. UI manual e IA leen y escriben los mismos contratos.

## Fase

**Phase 0: herramienta interna funcional, endureciéndose para beta privada.** Uso real: Marco, MüK Cia / MaMeMi y
fixtures. Sin billing ni self-service. Modelo ya multi-workspace y multi-account. La beta externa espera a cerrar lo
de Phase 0.9 en `_tasks.md`. Pricing orientativo, no decidido.

## Identidad y corte (ADR-346, 2026-12-05)

Esta rama prepara el renombrado a **Zerø Tour**; no ha migrado ni desplegado producción. El corte lo ejecuta el
coordinador con `build/runbooks/rebrand-zero-tour.md`, después de integrar y pasar la puerta local.

- Código nuevo: rutas autenticadas `/app/`, Worker `zerotour-web`, Durable Object `zerotour-collab`, R2
  `zerotour-media` y `zerotour-backups`; paquete/repositorio destino `zero-tour`.
- `PUBLIC_APP_ORIGIN` centraliza los enlaces: provisional `https://appzerotour.zerosense.studio`, definitivo
  `https://app.zerotour.studio`. Los UID de calendario siempre usan `zerotour.studio`.
- No hay compatibilidad con las rutas, cookies, cachés ni AAD anteriores. Marco desconecta las integraciones con el
  código anterior y vuelve a conectar buzones y calendarios tras el corte. El isotipo `ø` es provisional.
- El contrato de caché de esta rama es `CACHE_SCHEMA` 65 (antes, 64). La migración nueva renombra
  `calendar_connection.managed_calendar_id`, actualiza las RPC y los prefijos operativos; las migraciones pasadas
  permanecen intactas.

## Última evidencia de producción anterior al corte

Datos **registrados por las sesiones anteriores**, no comprobados por este carril. No prueban que el nuevo nombre,
Workers, buckets ni dominio estén activos. Antes de desplegar: comprobar `/health/live`,
`gh run list --workflow=production-migrate.yml` y el historial vivo de migraciones.

- Web: SHA `8ca12e3e`, `dirty:false`, builtAt 2026-12-05T05:55Z, versión `5974681b`; humo 2/2. ADR-345 entregado.
- Supabase: ref `lqlyorlccnniybezugme`, región `eu-central-1`, Pro/Micro desde el 30-11. Última migración registrada:
  `20261204192946_workflow_guards_relax`; backup 47413860964, plan 47413993849, apply 47414541586, confirmación
  47415301303. RLS de aquella pasada: 812 verdes.
- Despliegue manual desde árbol limpio: `pnpm --filter collab run deploy`, después
  `pnpm --filter web run deploy`. La integración automática de Workers Builds estaba desactivada; verificar que
  siga así al crear los Workers nuevos. Sentry necesita sus variables públicas al construir el bundle.
- Las migraciones de producción van por `production-migrate.yml` (backup, plan, apply con `--include-all`). Al
  redefinir una RPC se conserva su firma exacta; cambiar un nombre de parámetro requiere eliminar antes la firma
  anterior. Nunca crear una sobrecarga accidental.
- No hay base hospedada de pruebas desde el 30-11. `staging.yml` y `restore-drill.yml` no tienen destino hasta crear
  y configurar uno nuevo. El histórico de entregas vive en `CHANGELOG.md`; despliegues anteriores, en
  `_notes/context-history.md`.

### Cómo se corren las suites

**Las suites no corren contra producción (Marco, 30-11).** Ese día RLS y E2E contra `lqlyorlccnniybezugme` agotaron el
presupuesto de Disk IO del plan Free y tumbaron producción. Corren contra una Supabase local de Docker, propia de las
suites (`zerotour-suites`, puertos 553xx), rehecha desde las migraciones del repo en cada pasada; no es la local de
desarrollo (`zerotour-dev`, 543xx), que comparten los carriles y tiene deriva. `apps/web/tests/suite-target.ts`
aborta antes del primer test si la base no es local o el origen es el de producción.

- Preparar la base: `pnpm test:db` (raíz; Docker en marcha). Arranca `zerotour-suites` o lo rehace desde cero, crea los
  usuarios fixture por Auth Admin con contraseñas solo locales, carga `staging.sql` y `playwright-difusion.sql` y
  escribe `apps/web/.env.suites.local`, que es lo único que leen las suites (`.env` y `.env.test` no). Un minuto y
  medio la primera vez. `pnpm test:db:stop` lo para. Vale desde un worktree: no necesita ningún `.env`.
- `pnpm --filter web test:rls`: contra `zerotour-suites`, ~45 s (30-11: 694 verdes, 4 saltados, 0 rojos). También en CI,
  job `rls`, sin secretos. `test:rls -- <filtro>` corre la suite entera; para filtrar,
  `pnpm exec vitest run --project rls <ficheros>`.
- E2E: `pnpm exec playwright test` (desde `apps/web`) arranca `vite dev` en el 4173 apuntado a `zerotour-suites` (el
  platform proxy de Wrangler lee solo `.env.suites.local`, `ZEROTOUR_DEV_ENV_FILE`) y corre ahí. Ve el código sin
  desplegar. Nunca contra `vite preview` (no hay `platform.env`). Una sola sesión a la vez: comparten `zerotour-suites` y
  `.playwright/auth.json`. Lo que no corre en local, abajo.
- Specs que necesitan un origen desplegado (no corren bien en local, y por qué): `collab.spec` y el orden de
  `performance-write:48` (el Durable Object de `zerotour-collab`, que `vite dev` no tiene; `collab` se salta sin
  `PW_BASE_URL`), `auth-session:28` (la cookie `secure` solo existe sobre HTTPS) y `open-speed:123` (mide el bundle
  construido; `vite dev` sirve sin empaquetar). Ninguno necesita los datos de producción.
- E2E en local, primera pasada (30-11, 251 tests, 36 min): 150 verdes, 32 rojos, 47 sin correr detrás de un rojo.
  Con el proyecto fixture ya con el id y el nombre de producción, los 27 ficheros rojos repetidos: 97 verdes y 17
  rojos. Lo que queda, además de los cuatro de arriba, son datos que el espacio `playwright` de producción tiene y
  `staging.sql` no: la sala `ZZZ E2E Venue` (`venue-link`), la línea `ZZZ E2E Modules` (`conversation-season-lines`,
  que la espera de `line-detail`), fechas en el mes de la lente (`planner-laws:146/162/329`, `mobile-guard:177`,
  `peek:269`), los datos fiscales del espacio (`money:137`), el equipo de `roadsheet-late:189` y una invitación que
  deja la pasada anterior (`person-merge-invitation`, 409); más `desk:297` (dos botones «Add» en local),
  `line-detail:61` y dos «the page has mounted» por la primera compilación de `vite dev`
  (`conversation-write:218`, `planner-margin:159`). Pasarlos a fixtures locales es trabajo pendiente; hasta entonces,
  esos rojos en local no dicen nada del código.
- Humo tras desplegar producción, la única pasada contra ella: `PW_PRODUCTION_SMOKE=1
  PW_BASE_URL=https://appzerotour.zerosense.studio pnpm exec playwright test`. Corre solo `smoke.spec.ts`: un login con las
  credenciales de `.env.test` y navegación, sin escribir.
- Trampas: el login admite 10 intentos por 5 min por IP (un setup colgado 30 s es eso: esperar 5 min); la red local
  se cae a media suite: ante muchos rojos, buscar `ERR_INTERNET_DISCONNECTED` y repetir con `--last-failed`.
  Intermitentes: `help:62`, `help:99`, `roadsheet-share:17`, `device-cache:98`, `conversation-filter-sheet:39`,
  `bolo-guest-frame:148`, `lens-toggle:68`. En `playwright`, `/api/search` tarda 5 o 6 s (tarea 150) y algunos specs se saltan por datos.
- Si Playwright pide otra revisión de Chromium, `PW_CHROMIUM` apuntando a una instalada, p. ej.
  `~/Library/Caches/ms-playwright/chromium-1228/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`.
- `.env.local` apunta el `vite dev` de desarrollo a la Supabase local de desarrollo, sin los usuarios fixture: ante un
  `invalid_credentials`, preguntar contra qué base se mira. El E2E no la usa.
- En producción (solo para el humo): `testing` (de Marco) lleva datos de prueba y `trade=music` desde el 12-11; no
  responder el «¿Cuál es tu proyecto?» de `external@zerotour.test` (espacio `950352b3`); el usuario del E2E no pertenece
  a `muk-cia` ni a `marco-rubiol`, y las 154 conversaciones de `muk-cia` son reales.

## Modelo y vocabulario

- `account` = pagador; `workspace` = límite RLS; `project` = obra/producción; `line` = agrupación componible.
- `person` = identidad portable; `workspace_person` = dossier local privado; `workspace_organization` = organización.
- `conversation` = diálogo de difusión (nunca `engagement`).
- `performance` = función: día, hora, road sheet, sin dinero (ADR-087). Nunca `show` en código vivo.
- `bolo` = unidad de dinero: el trato con una sala, agrupa 1..N funciones; caché, cobro y factura cuelgan del bolo.
- `date` = ensayo, viaje, prensa, day off u otro evento que no es función.
- Lentes (ADR-088): Desk es el digest (en pantalla, Hoy, ruta `/app/today`, ADR-220; el código conserva `desk`); las tres lentes son Planner · Conversations · Books (ES `Cuentas`, ruta
  `/app/books`, ADR-119). Conversaciones tiene dos vistas: Conversaciones, una lista de chats con
  chips Todo · Te toca · Se enfría · Equipo, y Envíos (`?view=envios`), difusión, invitaciones, temporada y listas
  del público (ADR-176). Road sheet es una proyección de performance.
- Sin vocabulario CRM (`lead`, `pipeline`, `prospect`) salvo investigación o interoperabilidad.

## Arquitectura

SvelteKit 2 + Svelte 5 + TypeScript + Vite · Cloudflare Workers + R2 + Durable Objects (`y-partyserver`) · Supabase
Cloud (Postgres 17, Auth, RLS, Realtime solo para presencia; pgmq y pg_cron no instalados, comprobado el 30-11) · Valibot, TanStack Query, Vitest, Playwright, Sentry. Monorepo pnpm:
`apps/web` y `apps/collab`. Valores públicos de Supabase en `apps/web/.env`; secretos en `.env.test`, Keychain o
Wrangler (`build/setup.md`, `build/runbooks/test-user-setup.md`).

## Reglas para cualquier agente

1. Antes de escribir código: `/Users/marcorubiol/Zerø System/03_AGENCY/_area-methød/code/philosophy.md`.
2. Nav, lentes, módulos o detalle: `build/structure-model.md`.
3. Estado inestable, con evidencia (health, Git, catálogo, tests); nunca una frase de un prompt.
4. `_tasks.md` es la cola; ninguna otra.
5. `_decisions.md` es append-only: `Superseded by ADR-…` en vez de reescribir.
6. No ejecutar nada de `build/archive/`.
7. No tocar `auth.users` directamente; Supabase Auth Admin.
8. Schema solo con migración, backup proporcional, tipos regenerados y tests RLS. Una columna nueva de
   `performance` no existe para PostgREST hasta nombrarla en su grant por columnas.
9. No desplegar un árbol sucio.
10. Secretos en Wrangler, Keychain o `.env*` gitignored; nunca en Git (el repo es público).

## Dónde vive cada verdad

Una pregunta, un fichero. Si otro documento dice otra cosa, manda el de esta tabla y el otro se corrige o se archiva.

| Pregunta | Fuente canónica | No es fuente (repite o es historia) |
|---|---|---|
| Qué es Zerø Tour (una página, para quien diseña sin conocerla) | `build/product-brief.md` | `README.md` (portada en inglés), `vault/_context.md` |
| Qué es Zerø Tour para un agente, fase, vocabulario, reglas | este fichero | `README.md`, `AGENTS.md` (solo carriles y puerta) |
| Qué hay en producción ahora | `/health/live` y la lista de migraciones de Supabase; la foto, en este fichero § Producción | `vault/_context.md`, `build/coordination/STATUS.md` |
| Qué hacemos ahora (cola y roadmap) | `_tasks.md` | `build/coordination/` (detalle de carril, fuera de git), `_notes/tasks-archive.md` (lo cerrado) |
| Qué se entregó | `CHANGELOG.md` | `_notes/context-history.md`, `_notes/sessions-log.md` |
| Por qué se decidió | `_decisions.md` (append-only) | planes de `build/plans/`, `build/archive/` |
| Modelo de producto (lente, contenedor, módulo, tarea) | `build/structure-model.md` | `build/archive/2026-07-screens-inventory.md` |
| Identidad y acceso | `build/identity-access.md` y `build/permissions-facets-plan.md` | `_notes/spec-access-comms-decisions.md` |
| Arquitectura y seguridad | `build/architecture.md` | `build/archive/2026-07-17-architecture-snapshot.md` |
| Schema vivo | `supabase/migrations/` y `apps/web/src/lib/db-types.ts` | `build/rls-policies.sql`, `build/migrations/` (anteriores al 20-07) |
| Sistema de diseño | `build/design-system.md` (roles) y `apps/web/src/styles/tokens.css` (valores, con su guarda) | bocetos de claude.ai y `build/coordination/` |
| Qué lleva cada pantalla | el código de `apps/web/src/routes`; contrato de datos de julio en `build/screen-data-spec.md` (revisiones 12 y 13) | `build/archive/2026-07-screens-inventory.md` |
| Cómo se corren las suites | este fichero § Cómo se corren las suites; la puerta, `AGENTS.md` | `build/runbooks/test-user-setup.md` (solo los usuarios fixture) |
| Desarrollo local y deploy | `build/setup.md`; el comando de deploy, este fichero § Producción | `README.md` § Development |
| Operar producción, backup, beta, mapas | `build/runbooks/` (índice en `build/README.md`) | runbooks ejecutados en `build/archive/` |
| Estado de cada plan de construcción | `build/plans/README.md` | la cabecera de cada plan (fechada) |
| Investigación | `research/INDEX.md` | `build/competition.md` (snapshot de abril) |
| Qué pasó antes | `_notes/context-history.md`, `_notes/sessions-log.md` | |
| Qué hay en `build/` | `build/README.md` | |

## Siguiente paso

Abrir `_tasks.md`. Lo grande después del Planner es comms (ADR-082/083), aparcado a propósito tras el portón de
Marco; y contenedores (bloque 5).
