# La autenticación detrás de una interfaz propia (ADR-318)

> Plan e inventario del 2026-11-30. Decisión de Marco (30-11): seguir en Supabase, pero no quedar atrapados. Que
> cambiar de proveedor de autenticación (p. ej. Neon + Better Auth, `research/infra/2026-11-30-coste-base-al-escalar.md`
> § 4.2 y § 5) sea cambiar una pieza y no la app. Recuentos hechos sobre el árbol de `origin/main` (`9280d329`) y las
> 166 migraciones; la base viva no respondió a las consultas de catálogo ese día (tiempo de espera agotado por el IO),
> así que los números de la base salen de las migraciones y cuentan cada redefinición.

## 1. Inventario: dónde depende Zerø Tour de Supabase Auth

### 1.1 La app (`apps/web/src`, `apps/collab/src`)

Zerø Tour no usa `supabase-js` para la autenticación (no hay ningún `supabase.auth.*`): el Worker habla con la API REST de
GoTrue, `/auth/v1`, con `fetch`, y el navegador solo habla con `/api/auth/*`. Antes de este cambio:

| Grupo | Dónde | Cuántos |
|---|---|---|
| Llamadas a `/auth/v1` (token por contraseña y por refresco, alta, recuperar, verificar, cambiar contraseña, cerrar sesión) | `lib/server/session.ts` | 7 llamadas, 1 fichero |
| Llamada a `/auth/v1/health` | `routes/health/ready/+server.ts` | 1 |
| El objeto de usuario del proveedor (`user_metadata`) leído en rutas | `api/auth/login`, `api/auth/signup` | 2 ficheros |
| Importan `$lib/server/session` (cookies, sesión, decodificar el JWT) | 8 rutas de `/api/auth/*` y 12 rutas de datos | 20 ficheros |
| Leen el `sub` del JWT (`jwtSubject`, que vivía en `lib/server/http.ts`, o `decodeJwtPayload(...)?.sub`) | rutas de datos y `lib/server/{audience,mailout/route}.ts` | 34 ficheros |
| Cookies de sesión (`zt_at`, `zt_rt`) y el token de acceso | `lib/server/session.ts`; `lib/auth.ts` (`extractAccessToken`, lee `zt_at` o `Bearer`) | 2 ficheros (el segundo, en 179 importaciones) |
| Cliente del navegador | `lib/session.svelte.ts` (solo `/api/auth/session`, `/refresh`, `/token`); `lib/api.ts` y `AccountItems.svelte` (`/api/auth/logout`) | 3 ficheros, sin proveedor |
| El JWT crudo en el navegador (para Realtime y RPC directas) | `/api/auth/token`; `lib/realtime/client.ts` (`decodeJwtSub`, `decodeJwtClaim`, exportados y sin uso) | 2 |
| Puerta del WebSocket de colaboración | `lib/do/auth.ts`: valida el JWT pidiéndole a PostgREST la fila; no llama a Auth | 1 |
| Claim `current_workspace_id` | ningún código de la app lo lee (solo comentarios y `db-types.ts`) | 0 |

### 1.2 Pruebas y scripts (fuera del paquete de la app)

| Qué | Dónde |
|---|---|
| Login por contraseña contra `/auth/v1/token` | `tests/rls/_helpers.ts` (`login`), `tests/collab.spec.ts` (`sbLogin`) |
| Admin de usuarios (`/auth/v1/admin/users`) para fixtures | `supabase/fixtures/provision-auth.mjs`; `build/import/03_load_to_zerotour.py` (importación de julio) |
| Login del E2E | `tests/auth.setup.ts`, por la pantalla y `/api/auth/login` (neutral) |

### 1.3 La base (`supabase/migrations`, 166 ficheros)

| Grupo | Cuántos | Nota |
|---|---|---|
| `auth.uid()` | 540 llamadas en 122 ficheros | 23 políticas la llaman directamente (de 217 creadas); el resto va por funciones (`has_permission`, `is_workspace_member`…): unas 230 funciones por nombre, contando versiones; 5 como `DEFAULT` de columna |
| `auth.jwt()` | 1 | Solo dentro de `public.current_workspace_id()`, que lee el claim del hook; ese envoltorio aparece 18 veces |
| FK a `auth.users` | 90 declaraciones en 41 ficheros | 31 en el checkpoint del 20-07 y 59 después; `ON DELETE CASCADE` en las de pertenencia, `SET NULL` en las de autoría |
| Lecturas de `auth.users` (sobre todo el email) | 18 en 8 funciones | `accept_workspace_invitation`, `preview_workspace_invitation`, `list_workspace_access`, `share_my_profile_with_workspace`, `workspace_admin_names`, `mailout_test_authorize`, `set_performance_preparation` y un ayudante de `private` |
| Trigger sobre `auth.users` | 1 | `on_auth_user_created` → `handle_new_user()` (lee `raw_user_meta_data` y crea perfil, cuenta y espacio personal) |
| Hook del token | 1 | `custom_access_token_hook` (2 migraciones) y `[auth.hook.custom_access_token]` en `supabase/config.toml`: mete `current_workspace_id` en el JWT |
| Roles de PostgREST | todas | `anon`, `authenticated`, `service_role`; no son de Auth, pero el JWT del proveedor tiene que traer `role` |
| Envoltorio propio | `public.current_user_id()` ya existía (checkpoint del 20-07) con 0 usos | Este plan lo convierte en el envoltorio de la regla (§ 3) |

## 2. La interfaz en la app (hecho en este PR)

`apps/web/src/lib/server/auth/`:

- `index.ts`: la interfaz, lo único que se importa desde fuera. Operaciones: sesión actual
  (`readValidAccessSession`, `ensureFreshSession`, `refreshFreshSession`), usuario (`SessionUser`) y el sujeto del
  token (`jwtSubject`, `decodeJwtPayload`), login (`passwordGrant`), alta (`signUp`), logout (`revokeSession`,
  `clearSessionCookies`), refresco (dentro de `refreshFreshSession`), recuperar contraseña (`requestRecovery`,
  `verifyRecovery`, `updatePassword`, `grantFromTokens`), cookies (`setSessionCookies`, `ACCESS_COOKIE`) y salud
  (`authHealth`).
- `types.ts`: las formas neutras. Una ruta ve `SessionUser { sub, email, name }`, nunca el `user_metadata` de Supabase.
- `session.ts`: el contrato de cookies y la sesión fresca (antes `lib/server/session.ts`).
- `token.ts`: leer el token de acceso (un JWT cuyo `sub` es el usuario).
- `supabase.ts`: el proveedor. El único fichero de la app que llama a `/auth/v1`; traduce el usuario de GoTrue a
  `SessionUser`.

El par de cliente ya existía: `lib/session.svelte.ts` solo habla con `/api/auth/*` y no sabe nada del proveedor. No se
toca.

La guarda, `lib/server/auth/auth-guard.test.ts` (corre en `test:unit`), falla si un fichero de la app (web o collab)
fuera del módulo llama a `/auth/v1`, lee `user_metadata`/`app_metadata`, importa un cliente de auth de Supabase,
importa un fichero interno del módulo o el camino viejo `$lib/server/session`; y si dentro del módulo algo que no sea
`supabase.ts` llama a `/auth/v1`.

Admin de usuarios para fixtures: se queda en `supabase/fixtures/provision-auth.mjs`. Es un script de Node fuera del
paquete, que no puede importar TypeScript de la app, y la app no administra usuarios. Meterlo en la interfaz sería
código sin llamador.

Sin cambio de comportamiento: mismas peticiones, mismas cabeceras, mismas respuestas. Dos rutas construían el usuario
a mano desde `user_metadata` y ahora reciben el `SessionUser` del proveedor: el login ya usaba el mismo orden de
nombres (`display_name`, `full_name`, `name`); el alta leía solo `full_name`, que es lo único que pone el alta.

## 3. En la base: reducir la dependencia sin reescribir la RLS

No se reescriben políticas ni se migran datos. La regla, desde la migración `20261130300000`:

1. **Políticas y funciones nuevas no llaman a `auth.uid()`**: llaman a `public.current_user_id()`, dentro de un SELECT
   (`(SELECT public.current_user_id())`) para que se evalúe una vez por consulta. El espacio, igual que hoy, con
   `public.current_workspace_id()`; `auth.jwt()` solo dentro de él.
2. **Ninguna FK nueva a `auth.users`**: una columna de usuario referencia `public.user_profile(user_id)`, que ya espeja
   a cada usuario (lo crea `handle_new_user`; `user_id` es su clave primaria). Mismo `uuid`, y la cascada de borrado llega igual por
   `user_profile.user_id → auth.users ON DELETE CASCADE`.
3. **Ninguna lectura nueva de `auth.users`.** Si hace falta el email, se lee como hoy en las 8 funciones que ya lo hacen
   y se apunta aquí; el paso de verdad es el 5 de abajo.
4. Una línea que tenga que nombrar `auth.*` (el envoltorio, el trigger, el hook) lo dice con un comentario
   `-- auth-directo: <motivo>` en esa misma línea. La guarda (`auth-guard.test.ts`, mismo fichero) falla con cualquier
   otra.

La migración `20261130300000_current_user_id_wrapper.sql` deja `public.current_user_id()` lista para ser ese
envoltorio: pasa de `SECURITY DEFINER` a `SECURITY INVOKER` (lee el claim de la petición, no tablas) y da `EXECUTE` a
`anon` y `service_role` además de `authenticated`, para que una política sin `TO` que la use no falle entera para
anon. Mismo cuerpo, misma firma (sin sobrecarga), ninguna política la usa todavía. Rollback:
`build/runbooks/rollback-20261130-current-user-id.sql`. Test RLS: `tests/rls/current-user-id.test.ts`. **No aplicada
a producción**: va por `production-migrate.yml` como cualquier otra.

Lo que no hace este PR y queda propuesto, de más barato a más caro, para cuando se decida migrar o antes si sobra
tiempo:

5. `email` en `user_profile`, mantenido por `handle_new_user` y un trigger de actualización: las 8 funciones que leen
   `auth.users` pasan a leer `user_profile`. Pide backup y migración de datos (relleno desde `auth.users`).
6. Al tocar una política o función vieja por otro motivo, cambiar su `auth.uid()` por el envoltorio. No en bloque: 540
   cambios sin otra razón son riesgo sin beneficio hasta el día de migrar, y ese día basta con que `auth.uid()` exista
   en la base nueva (una función de 3 líneas que lee `request.jwt.claims ->> 'sub'`, como dice el informe).
7. Las 90 FK a `auth.users`: el día de migrar se repuntan a `user_profile(user_id)` en una migración (mismo `uuid`, sin
   mover datos), o se crea en la base nueva un esquema `auth` con una tabla `users` mínima. Lo primero es lo limpio.
8. El hook: con Better Auth, su plugin JWT pone `current_workspace_id` con `definePayload` (el informe, § 4.2); la RLS
   no cambia porque lee el claim por `current_workspace_id()`.
9. Mantener las migraciones aplicables a un Postgres limpio (un fichero previo que cree `auth.uid()`, `auth.users` y
   los roles si no existen), como dice el informe en § 5.7.

## 4. Lo que queda fuera de la interfaz (al cerrar este PR)

- App: 0 llamadas al proveedor fuera de `lib/server/auth/`. Quedan dos contratos que cualquier proveedor tiene que
  cumplir, no dependencias de código: el token de acceso es un JWT con `sub` (y `role`) que PostgREST acepta, y el
  navegador recibe ese JWT por `/api/auth/token` para Realtime y las RPC directas. `lib/realtime/client.ts` decodifica
  el JWT en el navegador con dos funciones exportadas sin uso (limpieza aparte, es de Realtime).
- Pruebas y scripts: 4 ficheros (`tests/rls/_helpers.ts`, `tests/collab.spec.ts`, `supabase/fixtures/provision-auth.mjs`,
  `build/import/03_load_to_zerotour.py`).
- Base: todo lo de § 1.3, sin cambios: 540 `auth.uid()`, 1 `auth.jwt()`, 90 FK, 18 lecturas de `auth.users`, 1
  trigger y 1 hook. Lo que cambia es que no crece.
