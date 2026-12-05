# Zerø Tour — arquitectura vigente

> Documento técnico vivo. Reconciliado el **2026-07-20** con código, tipos
> generados, Supabase y producción. Estado operativo: `../_context.md`. Trabajo
> pendiente: `../_tasks.md`. El documento anterior está archivado en
> `archive/2026-07-17-architecture-snapshot.md`.

## 1. Límites del sistema

Zerø Tour es una aplicación web multi-tenant para operaciones de artes en vivo. El
límite de seguridad es PostgreSQL RLS, no la UI ni el Worker.

```text
account (facturación)
└── workspace (tenant / límite RLS)
    ├── memberships + role catalog
    ├── people dossiers + organizations
    └── project
        ├── project memberships
        ├── lines / modules
        ├── conversations
        ├── performances + dates
        ├── cast / crew / venues / assets
        ├── tasks
        └── invoices / payments / expenses
```

No existe `project.type`: la combinación de subentidades da forma al proyecto.
Road sheet es una proyección de performance y sus relaciones, no otra entidad.

## 2. Stack

| Capa | Implementación |
|---|---|
| Frontend/full-stack | SvelteKit 2 + Svelte 5 + TypeScript |
| Build/runtime web | Vite + `@sveltejs/adapter-cloudflare` + Worker `zerotour-web` |
| Server state | TanStack Query |
| Validación | Valibot en fronteras `+server.ts` |
| Base/Auth | Supabase Cloud, Postgres 17, Auth, RLS, Realtime (solo presencia; pgmq y pg_cron no instalados, 30-11) |
| Data access | Cliente PostgREST fino sobre `fetch`; JWT reenviado explícitamente |
| Media | Cloudflare R2 |
| Colaboración | Yjs + `y-partyserver` sobre Durable Object `zerotour-collab` |
| Observabilidad | Sentry + logs JSON + request id + health endpoints |
| Testing | Vitest, suite RLS local, Playwright, Node test para collab |
| Monorepo | pnpm workspaces |

Este stack es una decisión firme. Los problemas actuales no justifican migrar a
otro framework o proveedor.

## 3. Runtimes y entornos

### Destino tras el corte de identidad

Configuración de esta rama, pendiente de ejecutar el corte de `runbooks/rebrand-zero-tour.md`.
La última evidencia registrada de producción está en `../_context.md`.

- `https://appzerotour.zerosense.studio`
- Worker `zerotour-web`; assets estáticos + SSR/API en el mismo runtime.
- Supabase ref `lqlyorlccnniybezugme` (`eu-central-1`).
- Durable Object separado `zerotour-collab`.
- R2 bucket `zerotour-media`.
- `/health/live` publica SHA, dirty flag y build time.
- `/health/ready` comprueba la dependencia Supabase.

### Desarrollo

- `pnpm dev` en `localhost:5173`.
- Supabase local de desarrollo: `zerotour-dev` (543xx); `.env.local` decide el destino de Vite.
- Las suites solo leen `.env.suites.local` y usan `zerotour-suites` (553xx).
- El baseline local es reproducible con `pnpm db:reset`; Auth se aprovisiona
  mediante `supabase/fixtures/provision-auth.mjs` y los datos sintéticos desde
  `supabase/fixtures/staging.sql`.
- `.env.test` se reserva para el humo de producción de solo lectura y nunca se versiona.

### Staging y base de las suites

El staging hospedado anterior se borró el 2026-11-30; `.github/workflows/staging.yml` y el
restore drill desde R2 siguen en el repo, sin destino. Las suites RLS y E2E
corren contra una Supabase local propia (`zerotour-suites`, `pnpm test:db`), rehecha
desde las migraciones con tres identidades sintéticas y fixtures deterministas,
aquí y en el job `rls` del CI; nunca contra producción (`AGENTS.md`).

## 4. Identidad y multi-tenancy

### Account, workspace y acceso

- `account` representa quien paga; puede contener varios workspaces.
- `account_membership` controla ownership/facturación.
- `workspace` es el tenant y el límite de RLS.
- `membership` es el acceso, una fila por persona con login y contenedor
  (espacio, proyecto, línea, bolo, función; ADR-082, ADR-100). La de espacio
  lleva el rol `owner|admin|member|viewer|guest` y la firma de correo de la
  persona en ese espacio; las demás, `container_verb` (`view|edit`), que es
  obligatorio: estar es ver.
- `membership_facet` da facetas (`view|edit`) por membresía: Converses,
  Materials, Tècnica, Logística, Full de ruta, Comidas, Diners y las propias
  del espacio. Las escriben los paquetes (Mínim, Equip, Coordinació, Direcció)
  y los overrides, siempre por RPC y con el techo del delegante (ADR-085 §10).
- `workspace_role` es el catálogo editable de roles del workspace, como
  etiquetas (`membership.roles`): no dan acceso.

Las políticas y las RPC preguntan `has_permission(project, permiso)`, con siete
permisos:

```text
read:performance   edit:performance    container_verb del proyecto
read:money         edit:money          faceta Diners
read:conversation  edit:conversation   faceta Converses
edit:project_meta                      can_edit_meta
```

Una cadena desconocida es un error. Owner/admin del workspace tienen bypass y
acceden a todos los proyectos; el resto, solo a los proyectos donde tiene
membresía. Modelo completo y transición: `build/permissions-facets-plan.md`.

### Persona portable sin expediente global compartido

- `person` contiene la identidad portable/deduplicable.
- `workspace_person` contiene el dossier privado y la visibilidad de cada
  workspace.
- `workspace_organization` contiene organizaciones/contactos locales.
- Compartir una persona es explícito y revocable; no comparte automáticamente
  notas, conversaciones ni expediente de otro workspace.
- `user_profile.person_id` puede unir una cuenta con su identidad personal.

Este modelo permite que una misma persona participe en varias compañías con
roles distintos sin mezclar sus datos tenant-scoped.

## 5. Auth y sesiones

- Proveedor: Supabase Auth, email+password; TOTP opcional en el modelo.
- La app guarda access/refresh tokens en cookies **HttpOnly + Secure +
  SameSite=Strict**; no en localStorage.
- Endpoints: `/api/auth/login|signup|refresh|logout|session|token`.
- `custom_access_token_hook` inyecta `current_workspace_id` en el JWT.
- **Interfaz propia (ADR-318).** La app solo habla con el proveedor a través de
  `$lib/server/auth` (`index.ts`); el único fichero que llama a `/auth/v1` es
  `lib/server/auth/supabase.ts`, y una ruta ve `SessionUser`, nunca
  `user_metadata`. En la base, lo nuevo usa `public.current_user_id()` y
  `public.current_workspace_id()`, no `auth.uid()` ni `auth.jwt()`, y una
  columna de usuario referencia `user_profile(user_id)`, no `auth.users`.
  La guarda es `lib/server/auth/auth-guard.test.ts`; el inventario,
  `build/plans/2026-11-30-auth-interfaz.md`.
- El login compone el Rate Limiting nativo de Workers (10/min/IP, para
  ráfagas) con una ventana KV independiente (10/5 min/IP, para intentos
  secuenciales); refresh y Sentry tunnel conservan cuotas KV.
- Invitación y acceso se administran desde Settings sin SQL: token hasheado y
  caduco, preview/aceptación con email verificado, cambio de rol y revocación.
- El plan Free de la zona admite una sola regla WAF de rate limiting y la
  regla activa de `wp-login.php` ya ocupa 1/1. Se conserva esa protección y
  Zerø Tour usa el binding nativo de Workers, respaldado por KV, sin dejar el login
  únicamente a cargo de un contador KV no atómico.
- Leaked-password/HIBP está bloqueado por el plan Free de Supabase.

No crear usuarios insertando en `auth.users`: usar Auth Admin API/Dashboard.

## 6. Modelo operativo

### Contenedores

- `workspace` → `project` → `line`.
- Los módulos editables viven exclusivamente en line y se componen por
  `line.modules`/`line.kind`.
- Las lentes (`Desk`, `Planner`, `Conversations`, `Money`) leen el sistema
  transversalmente; no poseen lógica de edición de entidades.

### Conversaciones y contactos

- `conversation` es workspace/project-scoped y referencia person/organization.
- Estados anti-CRM: contacted, in conversation, hold, confirmed, declined,
  dormant, recurring.
- Próxima acción y last-contact alimentan Desk; Conversations v1.5 ampliará la
  captura y el timeline.

### Tiempo

- `performance` representa el bolo/función y su lifecycle de holds.
- `date` representa ensayo, residencia, viaje, prensa, day off u otro evento.
- `availability_block` modela indisponibilidad/tentative por persona o compañía.
- Planner deriva conflictos, decisiones y away bands; no persiste una entidad
  `decision`.
- `calendar_share` y `/api/public/calendar` conservan Calendar por ser iCalendar.

### Producción y road sheet

- Cast canónico: `cast_member` a nivel project.
- Sustituciones: `cast_override` por performance.
- Crew: `crew_assignment` por performance.
- Assets: `asset_version` con dirección outbound/inbound/adapted.
- Road sheet público: `roadsheet_share` con token revocable y rol fijado.
- Texto colaborativo: Yjs; snapshots en `collab_snapshot`, materialización a
  `notes` tras persistir el snapshot/marker.

### Dinero

- `performance.fee_*`, `invoice`, `invoice_line`, `payment`, `expense`.
- `performance_redacted` oculta fee sin `read:money`.
- Trigger de escritura exige `edit:money` para cambiar fee.
- Money v2, condiciones/pagos observados, multi-currency correcto y documentos
  fiscales profundos siguen pendientes.

### Tareas e IA

- `task` puede ser libre o apuntar a project/line/performance/conversation.
- `from_at`, `due_at` y `lead_days` producen surfacing derivado en Desk.
- `origin='ai'` representa una propuesta real; aceptar/descartar es una acción
  humana sobre la tarea. No hay ejecución autónoma sin consentimiento.

## 7. RLS y puertas de escritura

- Toda tabla tenant-scoped usa ENABLE + FORCE RLS.
- Los reads simples se basan en membership; los datos de proyecto usan
  `has_permission(project_id, perm)`.
- Operaciones claim-bound o multi-fila pasan por RPC SECURITY DEFINER con
  `search_path` fijo, grants mínimos y checks explícitos.
- Funciones públicas por token se limitan a road sheet e ICS y devuelven una
  proyección saneada.
- Soft-delete que deja la fila invisible al updater se hace por RPC, no por
  PATCH directo.
- El Worker nunca sustituye RLS; valida forma/contrato y reenvía identidad.
- Única excepción, acotada: la sincronización de buzones (ADR-099) y el envío
  en bloque (ADR-110: cola, eventos del proveedor, estado del dominio) corren
  sin persona detrás (cron, webhook) con `SUPABASE_SERVICE_ROLE_KEY`. Solo la
  usa `$lib/server/mail/` y solo para las RPC `mail_*` y `mailout_*` concedidas
  a service_role; enviar, conectar, desconectar, crear un envío, ponerlo en
  cola o dar de alta un dominio siguen pidiendo antes permiso a la base con el
  JWT de la persona.
  La frontera cubre también las RPC `audience_*` de máquina (alta, confirmación,
  su contexto y su fallo, reapuntarse, purga de pendientes, aprobar
  importación) por ADR-173 y ADR-175. La frontera es la lista `SERVICE_RPCS` de
  `$lib/server/mailout/db.ts`: `serviceRpc` no llama a nada fuera de ella, y la
  llaman `$lib/server/mailout/`, la baja `/u/<token>` (volver a la lista) y el
  cron (`worker-cron.ts`, la purga). Un alta o confirmación pública llega sin
  persona detrás, con limitador y token.

### Buzón sincronizado (ADR-099, carril 1)

- `mail_account` (personal o común del espacio) guarda el refresh token
  cifrado por el Worker (AES-GCM, `MAIL_TOKEN_KEY`, AAD = espacio + dirección);
  `authenticated` no tiene grant sobre esa columna. `mail_message` recuerda
  qué mensajes de cada buzón ya se miraron (solo ids).
- Un correo es un `conversation_event` (`source = email`) en las
  conversaciones cuyo contacto tiene esa dirección; idempotente por buzón y
  por Message-ID. Zerø Tour pregunta al proveedor solo por las direcciones de sus
  contactos y no lista el resto del buzón.
- Proveedores detrás de `MailAdapter` (`$lib/server/mail/provider.ts`); hoy
  Google. Microsoft será otro adaptador.
- El original de un correo (punto 111) no se guarda: se trae del buzón al
  abrirlo (`/api/conversations/:id/events/:eventId/original`, `/view`,
  `/attachments/:partId`; `$lib/server/mail/original.ts`). Dos llaves: el
  evento leído con el JWT (su RLS) y `mail_event_message` con la clave de
  servicio: qué mensaje de qué buzón creó ESE evento, según
  `mail_message_event`, que sólo escribe `mail_ingest_message`. Los metadatos
  del evento no se miran, porque `record_conversation_event` deja escribir
  eventos de correo con metadatos a mano. El HTML se pinta en un iframe `sandbox` sin scripts ni
  `allow-same-origin`, con su CSP (`default-src 'none'`) además de la heredada
  de la app; las imágenes remotas sólo en la vista aparte y pedidas. Los
  adjuntos salen siempre como descarga (`nosniff`, CSP `sandbox`).
- Cron cada 10 min: `wrangler deploy worker-entry.js` envuelve la salida del
  adaptador de SvelteKit y le añade `scheduled` (`src/worker-cron.ts`).
- `conversation.private_to`: una conversación privada solo la ve quien la
  marcó, para siempre (sin clave foránea); las policies y las RPC por id lo
  respetan. `workspace.new_conversations_private` (admin, por defecto true)
  decide si las nuevas nacen privadas de quien las crea.
- De cada contacto se traen sus últimos 12 meses, también si entra después
  (`mail_account_address`). Firma propia de Zerø Tour por buzón
  (`mail_account.signature`). La auditoría de `conversation_event` no copia
  cuerpo ni asunto de un correo (`write_audit_conversation_event`).
- `audit_log` (ADR-316): no guarda lo de los espacios de prueba
  (`private.audit_exempt_workspace`, filtro BEFORE INSERT en la tabla) y
  caduca a los 90 días (`audit_log_purge_expired`, cron diario del Worker).
  Nadie la lee en la app: un admin la consulta por RLS.

La suite `apps/web/tests/rls/` golpea Supabase como anon, admin, fixture limitado
y usuario externo. Baseline actual: 120/120. Incluye cero acceso → invitación →
aceptación → revocación con el mismo JWT, además de aislamiento de fees y guest.

## 8. API

Las rutas SvelteKit viven en `apps/web/src/routes/api/` y se agrupan por dominio:

- auth, workspaces y alias;
- projects, lines, people/team y venues;
- conversations y notes;
- performances, dates, availability, Planner shares;
- tasks;
- invoices, money y expenses;
- collab y road sheets públicos;
- health y Sentry.

Convenciones:

- Valibot whitelist en cada frontera de escritura.
- `{ error, detail?, hint? }` en fallos; no loguear tokens/body sensible.
- `platform.env` para bindings Cloudflare.
- Mutaciones con rollback optimista cuando la UI lo necesita.
- Slugs mutables + `previous_slugs`; UUID v7 como identidad estable.

## 9. Migraciones y reproducibilidad

El schema live evolucionó primero con SQL aplicado por MCP y después con una
carpeta Supabase normalizada. Por eso existen dos series:

- `build/migrations/`: historial legacy, necesario para auditoría.
- `supabase/migrations/`: checkpoint remoto y migraciones administradas desde
  2026-07-20.

`build/rls-policies.sql` es un snapshot congelado. No debe editarse como si
fuera el schema actual. `build/schema.sql` se borró el 2026-10-09 (§ 22): el
schema vivo es `supabase/migrations/`.

El checkpoint de `supabase/migrations` es reconstructivo y se ha probado tanto
en Supabase local como en staging alojado. Las migraciones posteriores añaden la
matriz RBAC y el ciclo de invitación sin reescribir el historial aplicado.

Después de cualquier cambio DB:

1. preflight/backup proporcional;
2. migración transaccional cuando PostgreSQL lo permita;
3. regenerar `apps/web/src/lib/db-types.ts` desde live;
4. ejecutar RLS, unit, check y build;
5. consultar advisors y revisar grants públicos.

## 10. Deploy, CI y rollback

- `.github/workflows/ci.yml` ejecuta check/unit/build/collab sin secretos.
- Deploy manual mediante los scripts pnpm/wrangler de cada app.
- `scripts/assert-clean-tree.mjs` impide publicar un árbol sucio.
- El build stamp permite comparar producción con Git.
- Rollback: `build/runbooks/rollback.md`.
- Backup: GitHub Actions + R2; restore drill alojado verificado y documentado.

## 11. Límites y deuda arquitectónica

- El enlace de invitación es copy/send manual; envío transaccional de email no
  se finge como construido.
- Offline actual es scaffold, no road mode garantizado.
- El correo de Google aterriza en `conversation_event` (ADR-099); Microsoft,
  IMAP y WhatsApp todavía no.
- HIBP requiere plan Supabase Pro.
- Totales cross-currency no son económicamente fiables.

La prioridad de estas deudas vive exclusivamente en `../_tasks.md`.

## 12. Layout del repo

```text
apps/web/                 SvelteKit Worker y producto
apps/collab/              Durable Object de colaboración
supabase/migrations/      historia administrada reciente
build/migrations/         historia SQL legacy
build/runbooks/           operaciones activas
build/archive/            planes/prompts/runbooks terminados
research/                 investigación fechada
_context.md               estado actual
_tasks.md                 cola actual
_decisions.md             ADR append-only
_notes/                   historia de sesiones y flux
```


## Trampas conocidas (venían de la memoria de Claude, 30-11)

- **`notifyOnChangeProps: 'all'` es corrección, no rendimiento.** Está como valor global del `QueryClient` en
  `apps/web/src/routes/+layout.svelte`. Sin él, la optimización de props vigiladas de TanStack Query deja una consulta
  hermana congelada en «Cargando» para siempre cuando la pantalla solo lee su `.data` dentro de bucles de otra (el fallo
  de `/app/money` del 2026-07-24). No quitarlo. Las opciones reactivas pasan por `ownedStore` (ADR-304), no por `toStore`.
- **PostgREST y `return=representation`.** El dinero de `performance` está fuera del grant de SELECT por columnas
  (`20260720172431`). Con `Prefer: return=representation`, un UPDATE legal falla con 403 porque PostgREST relee la fila:
  es un error de lectura disfrazado de escritura. Con `return=minimal` da 204. Al probar si una escritura está cerrada,
  usar `return=minimal` o se esconden agujeros reales (pasó el 2026-08-28 con `performance.bolo_id` entre proyectos).
- **Lo que el marco `/app` lee desde su init espera a la sesión.** Una consulta creada en `app/+layout.svelte` (o en algo
  que el marco llama al iniciarse, como `useAhoraPreload` y su `createPulseFeeds`) sale antes de la sonda de sesión y
  de leer la caché del dispositivo: en frío vuelve con 401 y se repite junto a `/api/bootstrap`, compitiendo con la
  lectura que la llenaría. Va con `enabled: authChecked` (ADR-315 § 1). Lo que vive dentro de `{#if authChecked}` ya
  nace con la sesión.
