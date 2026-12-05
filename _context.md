# Hour: estado del proyecto

> Foto del estado actual, verificada el 2026-10-10 (producción, el 2026-11-29). La historia (reconciliaciones fechadas, runtimes y pases
> anteriores, el inventario de producto de julio a septiembre) está en `_notes/context-history.md`.
> Si otro fichero contradice esta foto sobre el presente, gana esta foto; si contradice una decisión estable, mirar
> `_decisions.md`. Producción es lo que dice `/health/live`, no esta foto: comprobarlo antes de actuar.

## Lectura mínima al entrar

1. `_context.md`: qué es Hour y dónde está.
2. `_tasks.md`: única cola de trabajo (también es el roadmap).
3. `build/architecture.md`: arquitectura técnica y límites de seguridad.
4. `build/structure-model.md`: modelo de producto (lente, contenedor, módulo, tarea).
5. `_decisions.md`: ADR cronológicos; historia, no estado operativo.
6. `build/runbooks/`: solo para operaciones concretas.

No usar como instrucciones `build/archive/` ni los snapshots de `_notes/`.

## Qué es Hour

SaaS B2B multi-tenant para compañías pequeñas y medianas de artes en vivo. Une difusión, conversaciones,
planificación, producción, road sheets, equipo, tareas y dinero. Sustituye Excel, Drive, correo, Notion y WhatsApp
dispersos, sin sustituir la gestoría ni construir compliance laboral español.

Dirección: una capa de IA proactiva y consent-first sobre el mismo grafo operativo. La IA propone, una persona
aprueba, el sistema ejecuta y deja auditoría. UI manual e IA leen y escriben los mismos contratos.

## Fase

**Phase 0: herramienta interna funcional, endureciéndose para beta privada.** Uso real: Marco, MüK Cia / MaMeMi y
fixtures. Sin billing ni self-service. Modelo ya multi-workspace y multi-account. La beta externa espera a cerrar lo
de Phase 0.9 en `_tasks.md`. Pricing orientativo, no decidido.

## Producción (verificado 2026-12-05)

- Web `https://hour.zerosense.studio`, Worker `hour-web`. `/health/live`: SHA **`8ca12e3e`**, `dirty:false`, builtAt
  2026-12-05T05:55Z (versión `5974681b`; humo 2/2; sin migración; el chat de la ficha de hoy con pestañas, ADR-345; antes `c7d7f5bd` a las 04:51Z, versión `4c6c1cb6`; humo 2/2; sin migración; la ficha de una función que es hoy abre en la parada de ahora, ADR-344 y 345; antes `63c13102` a las 20:03Z del 04-12, versión `6a590d03`; humo 2/2; migración `20261204192946_workflow_guards_relax` aplicada; doble función y fin de bloqueos de orden en escaleta, viajes nocturnos, estancias, comidas, contrato y noche operativa; antes `9a073a9f` a las 17:41Z, versión `6331b355`; humo 2/2; sin migración; el día abierto en horas, ADR-342, los meses anteriores sin botón y actualizar tocando la lente, ADR-340, y el punteado de la opción en el Mes; antes `3836fb0a` a las 05:40Z, versión `8fd7eb21`; el pulso del raíl como la Agenda, ADR-343, y el sol dentro de «Sala» en la hoja; antes `3833dd4e` a las 05:17Z, versión `79b1c9cc`; en el móvil «Lo que viene» abre cada cosa, ADR-341, y las ausencias siempre en la Agenda, ADR-339; antes `fb86b735` a las 03:57Z, versión `75451763`; el Tablero por persona agrupado, ADR-338; antes `b8b1d4ff` el 03-12 a las 21:04Z, versión `d5e1de29`; humo 2/2; el sol rediseñado, ADR-337; antes `effa1239` a las 19:16Z, versión `f287734a`; humo 2/2; sin migración; añade el Tablero como rutas en paralelo, ADR-336;
  `hour-collab` sin cambios; antes `cf810541` a las 17:41Z y `a530b6ac` a las 17:17Z). Sale: Hoy que impresiona (la pieza, la
  gira, la hora doble, Oír el día, el tiempo con MET Norway), la pantalla de camerino, el sol con la cámara, quién
  edita un espectáculo, las caras sugeridas (apagadas sin clave), el Planificador en tramos y la cara en el campo de
  buscar (ADR-328 a 338). `CACHE_SCHEMA` 64. Lo entregado, en `CHANGELOG.md`; los deploys anteriores, en
  `_notes/context-history.md`.
- Última suite: RLS contra `563ef7a1` (29-11 tarde) 682 verdes, 2 rojos y 8 saltados por espera de Supabase; los tres
  ficheros repetidos, 25/25 (los 9 rojos de `audience` y `public-trade` del día, en verde). E2E completo contra `7a31019b`
  (29-11 noche, en dos tandas): 13 rojos de 250, resueltos en #108 (4 specs desfasados, 3 fallos de la app, 6 de red o
  datos); tras desplegar `3876a463`, los tres arreglos en verde. `desk:137` en verde tras limpiar los restos RLS (30-11). Los 18 specs que piden `apps/web/.env`
  (se saltaron en esas tandas), pasados aparte: 42 verdes, 2 saltados y `bolo-access:145` rojo una vez por espera (la
  tarjeta de invitación seguía «comprobando» a los 5 s) y verde al repetirlo. La anterior completa, del 19-11, en
  `_notes/context-history.md`.
- Despliegue: `pnpm --filter web run deploy` (no `pnpm deploy` desde la raíz). Exige árbol limpio.
  La integración Git de Workers Builds en `hour-web` está desconectada (Marco, 2026-11-18): fallaba en cada push
  sin `PUBLIC_SENTRY_DSN` y, de pasar, habría subido versiones sin el DSN. El único deploy es el manual; en los PR,
  la puerta es el CI de GitHub (`web` y `collab`).
- Supabase `hour-phase0` · ref `lqlyorlccnniybezugme` · `eu-central-1`. Plan Pro (Micro) desde el 30-11; el keepalive diario (`keepalive.yml`) ya no hace falta. Si falla tras días sin uso: `dig <ref>.supabase.co`.
- **Supabase Pro desde el 30-11, cómputo Micro** (tras agotar el Disk IO del plan Free con mediciones contra producción; 25 $/mes; informe `research/infra/2026-11-30-coste-base-al-escalar.md`). Auditoría purgada el 30-11: de 151.000 filas y 196 MB a 5.118 filas y 5,5 MB; la base, de 273 a 82 MB.
- **Última migración aplicada: `20261204192946`** (`workflow_guards_relax`; 04-12; backup 47413860964, plan 47413993849, apply 47414541586, plan de confirmación 47415301303; RLS 117/117 · 812 verdes). Antes, `20261203200000` (`project_editors`, con `20261203100000` `outdoor_sun` y `20261202214000` `roadsheet_wall_share`; 03-12; backup 47158316943, plan 47159047924, apply 47159663003, plan de confirmación 47159897504). Antes, `20261202180000` (`marks_photos`, 02-12; backup 46968893546, plan 46969506453, apply 46973077844, plan de confirmación 46973357733). Antes, `20261130300000` (`current_user_id_wrapper`, con `20261130200000` `audit_log_retention`; 30-11; backup 46419421840, plan 46420045898, apply 46420190287; RLS 6/6). Antes, `20261130100000` (`meal_slot`, 30-11; backup 46360826598, plan 46361195419, apply 46361313150; después `hour-collab` y `hour-web`; RLS `schedule-slot-meal` 6/6). Antes, `20261129140000` (comprobado con la lista de migraciones de la base). Tras el repaso: `20261129100000` (parada), `110000` (mapas), `120000` (salida del viaje), `140000` (guarda NULL de paradas y billetes). Del repaso, en este orden: `20261128140000` (Cuentas; backup
  46173361847, apply 46183693157), `20261128130000` a `130400` (Conversaciones; backup 46185570220, apply 46186048646),
  `20261128150000` y `151000` (Hoy; backup 46189251804, apply 46190208952), `20261128180000` (gira; backup 46191459217, apply
  46191846306), `20261128170000` a `173000` (factura; backup 46192190995, apply 46192522892), `20261128200000` (concepto de
  factura; backup 46197872665, apply 46204095899) y `20261128190000` (billetes; backup 46204492142, apply 46217252370). Antes:
  `20261123100000` y `20261122140000`, y `20261122120000` (sincronización Apple/Google Calendar, ADR-241).
  Las anteriores, en `_notes/context-history.md`. Las migraciones van por `production-migrate.yml` (backup, plan, apply; usa `--include-all`). **Al redefinir una función,
  copiar la firma de la base viva (`pg_get_functiondef`): otra firma crea una sobrecarga y PostgREST responde 300.**
- No hay base hospedada de pruebas: `hour-staging` se borró el 30-11 (y `hour-tests`, creado ese día, también). Los
  workflows `staging.yml` y `restore-drill.yml` se quedan sin destino hasta que haga falta otra.

### Cómo se corren las suites

**Las suites no corren contra producción (Marco, 30-11).** Ese día RLS y E2E contra `hour-phase0` agotaron el
presupuesto de Disk IO del plan Free y tumbaron producción. Corren contra una Supabase local de Docker, propia de las
suites (`hour-suites`, puertos 553xx), rehecha desde las migraciones del repo en cada pasada; no es la local de
desarrollo (`hour-phase0`, 543xx), que comparten los carriles y tiene deriva. `apps/web/tests/suite-target.ts`
aborta antes del primer test si la base no es local o el origen es el de producción.

- Preparar la base: `pnpm test:db` (raíz; Docker en marcha). Arranca `hour-suites` o lo rehace desde cero, crea los
  usuarios fixture por Auth Admin con contraseñas solo locales, carga `staging.sql` y `playwright-difusion.sql` y
  escribe `apps/web/.env.suites.local`, que es lo único que leen las suites (`.env` y `.env.test` no). Un minuto y
  medio la primera vez. `pnpm test:db:stop` lo para. Vale desde un worktree: no necesita ningún `.env`.
- `pnpm --filter web test:rls`: contra `hour-suites`, ~45 s (30-11: 694 verdes, 4 saltados, 0 rojos). También en CI,
  job `rls`, sin secretos. `test:rls -- <filtro>` corre la suite entera; para filtrar,
  `pnpm exec vitest run --project rls <ficheros>`.
- E2E: `pnpm exec playwright test` (desde `apps/web`) arranca `vite dev` en el 4173 apuntado a `hour-suites` (el
  platform proxy de Wrangler lee solo `.env.suites.local`, `HOUR_DEV_ENV_FILE`) y corre ahí. Ve el código sin
  desplegar. Nunca contra `vite preview` (no hay `platform.env`). Una sola sesión a la vez: comparten `hour-suites` y
  `.playwright/auth.json`. Lo que no corre en local, abajo.
- Specs que necesitan un origen desplegado (no corren bien en local, y por qué): `collab.spec` y el orden de
  `performance-write:48` (el Durable Object de `hour-collab`, que `vite dev` no tiene; `collab` se salta sin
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
  PW_BASE_URL=https://hour.zerosense.studio pnpm exec playwright test`. Corre solo `smoke.spec.ts`: un login con las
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
  responder el «¿Cuál es tu proyecto?» de `external@hour.test` (espacio `950352b3`); el usuario del E2E no pertenece
  a `muk-cia` ni a `marco-rubiol`, y las 154 conversaciones de `muk-cia` son reales.

## Modelo y vocabulario

- `account` = pagador; `workspace` = límite RLS; `project` = obra/producción; `line` = agrupación componible.
- `person` = identidad portable; `workspace_person` = dossier local privado; `workspace_organization` = organización.
- `conversation` = diálogo de difusión (nunca `engagement`).
- `performance` = función: día, hora, road sheet, sin dinero (ADR-087). Nunca `show` en código vivo.
- `bolo` = unidad de dinero: el trato con una sala, agrupa 1..N funciones; caché, cobro y factura cuelgan del bolo.
- `date` = ensayo, viaje, prensa, day off u otro evento que no es función.
- Lentes (ADR-088): Desk es el digest (en pantalla, Hoy, ruta `/h/today`, ADR-220; el código conserva `desk`); las tres lentes son Planner · Conversations · Books (ES `Cuentas`, ruta
  `/h/books`, ADR-119). Conversaciones tiene dos vistas: Conversaciones, una lista de chats con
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
| Qué es Hour (una página, para quien diseña sin conocerla) | `build/product-brief.md` | `README.md` (portada en inglés), `vault/_context.md` |
| Qué es Hour para un agente, fase, vocabulario, reglas | este fichero | `README.md`, `AGENTS.md` (solo carriles y puerta) |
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
