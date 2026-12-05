# Corte de identidad a Zerø Tour

ADR-346, aprobado por Marco el 2026-12-05. Este documento prepara el corte: escribirlo no aplica la migración,
no crea recursos ni despliega. El coordinador lo ejecuta tras integrar la rama y comprobar el estado vivo.
La base hospedada conserva la ref `lqlyorlccnniybezugme`; renombrar la marca no crea otra base ni cambia sus claves.

## 1. Puerta local y estado antes del corte

Con turno exclusivo de la base local de las suites, desde la raíz:

```bash
pnpm install --frozen-lockfile
pnpm --filter web check
pnpm --filter collab check
pnpm --filter collab test
pnpm --filter web test:unit
pnpm test:db
pnpm --filter web test:rls
pnpm --filter web exec playwright test
pnpm test:db:stop
```

El E2E usa `vite dev`, `zerotour-suites` y `.env.suites.local`. Nunca apuntarlo a producción. Los specs que
requieren un Durable Object o HTTPS desplegado mantienen las limitaciones de `_context.md`; no rodear su guarda.
Comprobar el árbol limpio antes de cualquier deploy:

```bash
git status --short
git rev-parse HEAD
git worktree list
gh run list --workflow=production-migrate.yml --limit 5
```

Tomar del despliegue actual el origen, los nombres de Workers/buckets y la versión de retorno; guardarlos solo en
la ficha de coordinación, fuera de git. Con `SOURCE_APP_ORIGIN` puesto al origen verificado:

```bash
curl --fail --silent --show-error "$SOURCE_APP_ORIGIN/health/live"
```

No tratar las URLs de este runbook como prueba de que el corte haya ocurrido.

## 2. Integraciones, escrituras y recursos

Antes de aplicar la migración, Marco desconecta desde Ajustes los buzones y calendarios activos con el código
anterior. Así el adaptador todavía puede descifrar sus credenciales y retirar el calendario gestionado. Si deja
un calendario remoto antiguo, debe borrarlo antes de reconectar: los nuevos UID tienen otro namespace.
No se conserva compatibilidad con el AAD anterior.

Reservar una ventana sin escrituras. Pausar los crons del Worker anterior antes de arrancar los nuevos para que
no procesen dos veces las colas ni intenten descifrar credenciales con otro AAD. Apartar el tráfico al despliegue
anterior durante el cambio de schema y código.

Los buckets nuevos no reciben automáticamente los objetos de los anteriores. Desde la raíz:

```bash
pnpm --filter web exec wrangler r2 bucket create zerotour-media
pnpm --filter web exec wrangler r2 bucket create zerotour-backups --jurisdiction eu
```

Con credenciales S3 de lectura de los buckets origen y escritura en los nuevos, `R2_ENDPOINT` y los nombres
`SOURCE_MEDIA_BUCKET` / `SOURCE_BACKUP_BUCKET` obtenidos del despliegue anterior:

```bash
aws s3 sync "s3://${SOURCE_MEDIA_BUCKET}/" s3://zerotour-media/ --endpoint-url "$R2_ENDPOINT"
aws s3 sync "s3://${SOURCE_BACKUP_BUCKET}/" s3://zerotour-backups/ --endpoint-url "$R2_ENDPOINT"
aws s3 ls s3://zerotour-media/ --recursive --summarize --endpoint-url "$R2_ENDPOINT"
aws s3 ls s3://zerotour-backups/ --recursive --summarize --endpoint-url "$R2_ENDPOINT"
```

Ajustar el endpoint al de jurisdicción UE para los buckets UE. Comparar número de objetos y bytes con los
orígenes y verificar `SHA256SUMS` de un backup antes de retirar nada. No borrar buckets ni Workers anteriores
como parte del primer corte. Renovar el alcance de los tokens R2 de GitHub para `zerotour-backups`.

## 3. Configuración de dominio y proveedores

El origen provisional es `https://appzerotour.zerosense.studio`; el definitivo es `https://app.zerotour.studio`.
`zerotour.studio` queda libre para la web. `PUBLIC_APP_ORIGIN` es una variable pública de runtime de
`apps/web/wrangler.jsonc`, no un secreto. Todos los enlaces generados la consumen; los de mailout aceptan
`MAILOUT_LINK_ORIGIN` con fallback a esa variable y después al origen definitivo.

- Asociar el dominio provisional como Custom Domain de `zerotour-web` en Cloudflare y comprobar DNS/TLS.
- Supabase Authentication: Site URL al origen activo; Redirect URLs al origen activo con `/**` y al local necesario.
  Revisar las plantillas de correo para la marca y para no dejar URLs antiguas fijas.
- Google Cloud OAuth: registrar `<PUBLIC_APP_ORIGIN>/api/mail/oauth/google/callback` y
  `<PUBLIC_APP_ORIGIN>/api/calendar/oauth/google/callback`; actualizar nombre y dominios de la pantalla de consentimiento.
- El adaptador SES del código actual es un stub y no se presume activo. Si el coordinador verifica recursos SES
  existentes: preparar o verificar tenants y configuration sets con los nombres `zerotour-…` y
  `zerotour-aud-…` que escriba la migración. El cambio SQL no renombra recursos en AWS. No enviar hasta que coincidan.
  Revisar el destino de eventos y el origen de los enlaces guardados fuera del repositorio.
- Conservar el KV `RATE_LIMIT` y el limitador de login declarados; verificar sus bindings en el Worker nuevo.
- Mantener desactivado el despliegue automático de Workers Builds. El orden de deploy sigue siendo collab y web.

Para el dominio definitivo, cambiar `PUBLIC_APP_ORIGIN` en Wrangler, quitar o ajustar cualquier override de
`MAILOUT_LINK_ORIGIN`, repetir asociación de dominio, allowlists, OAuth y despliegue. Los UID permanecen en
`zerotour.studio`: el cambio de subdominio no crea otras identidades de calendario.

## 4. Secretos de los Workers nuevos

Los secretos no pasan al Worker nuevo por cambiar `name` en Wrangler. Aprovisionarlos por nombre desde su fuente
segura. Estos comandos piden el valor sin escribirlo en git ni incluirlo en la línea de comandos:

```bash
pnpm --filter collab exec wrangler secret put SUPABASE_SECRET_KEY --name zerotour-collab
pnpm --filter web exec wrangler secret put SUPABASE_SERVICE_ROLE_KEY --name zerotour-web
pnpm --filter web exec wrangler secret put GOOGLE_OAUTH_CLIENT_ID --name zerotour-web
pnpm --filter web exec wrangler secret put GOOGLE_OAUTH_CLIENT_SECRET --name zerotour-web
pnpm --filter web exec wrangler secret put MAIL_TOKEN_KEY --name zerotour-web
pnpm --filter web exec wrangler secret put CALENDAR_TOKEN_KEY --name zerotour-web
```

Para las funciones opcionales que estuvieran activadas:

```bash
pnpm --filter web exec wrangler secret put GOOGLE_MAPS_SERVER_KEY --name zerotour-web
pnpm --filter web exec wrangler secret put GEOAPIFY_API_KEY --name zerotour-web
pnpm --filter web exec wrangler secret put TOMTOM_API_KEY --name zerotour-web
pnpm --filter web exec wrangler secret put BRAVE_SEARCH_API_KEY --name zerotour-web
pnpm --filter web exec wrangler secret put SES_ACCESS_KEY_ID --name zerotour-web
pnpm --filter web exec wrangler secret put SES_SECRET_ACCESS_KEY --name zerotour-web
```

`MAIL_TOKEN_KEY` y `CALENDAR_TOKEN_KEY` son claves AES-GCM de 32 bytes en base64. Se pueden conservar desde la
fuente segura: la incompatibilidad del corte viene del AAD. No generar otras por accidente sin actualizar los
secretos y reconectar las integraciones. `SUPABASE_SECRET_KEY` de collab exige `sb_secret_…`; no confundirlo con
el secreto `SUPABASE_SERVICE_ROLE_KEY` que consumen las RPC de máquina de web.

Variables no secretas opcionales que también deben conservarse si se usan: `SES_REGION`, `MAILOUT_PROVIDER`,
`MAILOUT_LINK_ORIGIN`, `MAPS_SEARCH_PROVIDER`, `MAPS_ROUTE_PROVIDER`, `MET_NORWAY_CONTACT`.
`PUBLIC_SENTRY_DSN` y `PUBLIC_SENTRY_ENV` deben existir en el entorno de build (no se leen del runtime).
El probe CalDAV se usa solo en local y no necesita desplegarse ni aprovisionar secretos Wrangler.

## 5. Backup, plan, apply y deploy agrupado

Después de integrar, desde `main` limpio y con el remoto ya actualizado por el coordinador. Cada workflow debe
terminar en verde antes del siguiente; registrar sus IDs y el artefacto de backup en la ficha de coordinación.
El backup usa `zerotour-backups`: debe existir y su token de GitHub tener acceso antes de lanzarlo.

```bash
gh workflow run backup.yml --ref main
gh run list --workflow=backup.yml --limit 1
# Con el ID devuelto:
gh run watch "$BACKUP_RUN_ID" --exit-status
gh workflow run production-migrate.yml --ref main -f mode=plan -f confirm='PLAN PRODUCTION'
gh run list --workflow=production-migrate.yml --limit 1
gh run watch "$PLAN_RUN_ID" --exit-status
```

Revisar el plan y el schema vivo. Debe incluir solo las migraciones previstas por el coordinador, incluida la
nueva `20261205174657_rebrand_zero_tour.sql`; para un cambio destructivo sigue aplicando el ensayo en staging del gate de § 34.
Solo entonces:

```bash
gh workflow run production-migrate.yml --ref main -f mode=apply -f confirm='MIGRATE PRODUCTION lqlyorlccnniybezugme'
gh run list --workflow=production-migrate.yml --limit 1
gh run watch "$APPLY_RUN_ID" --exit-status
pnpm --filter collab run deploy
pnpm --filter web run deploy
```

El Worker web debe enlazar el namespace del nuevo `zerotour-collab`; el `collab_snapshot` de Postgres conserva
su contenido. Abrir la app en frío: el corte cambia cookies, almacenamiento y cachés. No añadir redirects del
prefijo autenticado anterior. La integración externa debe volver a conectar con credenciales selladas bajo el AAD nuevo.

## 6. Verificación y retorno

```bash
curl --fail --silent --show-error https://appzerotour.zerosense.studio/health/live
curl --fail --silent --show-error https://appzerotour.zerosense.studio/health/ready
PW_PRODUCTION_SMOKE=1 PW_BASE_URL=https://appzerotour.zerosense.studio pnpm --filter web exec playwright test
```

Usar en `.env.test` una identidad de humo válida del proyecto hospedado. Renombrar fixtures locales no renombra
usuarios existentes de Supabase Auth. Si se cambian sus emails, hacerlo con Auth Admin, nunca con SQL directo
contra `auth.users`; reaprovisionar las credenciales de humo con los nombres nuevos antes de ejecutarlo.

Verificar SHA esperado y `dirty:false`, `/app/today`, marca, iconos PWA, sesión `zt_at`/`zt_rt`, una edición
colaborativa, un enlace ICS y las reconexiones de mail/calendario. El UID de una entidad debe terminar en
`@zerotour.studio` tanto en el origen provisional como en el definitivo. Reanudar tráfico y crons una sola vez.

El cambio de columna/RPC y el AAD impiden volver solo al Worker anterior. Si falla el corte, detener escrituras y
preparar un arreglo compatible hacia delante o un rollback coordinado de schema, Workers, dominio e integraciones.
No restaurar una base ni borrar las conexiones nuevas automáticamente. Conservar el backup y los recursos anteriores
hasta validar el corte completo. Actualizar `_context.md`, cerrar el punto de `_tasks.md` y registrar el despliegue
cuando la evidencia sea real.

## 7. Repositorio y carpeta local

Solo el coordinador, después de integrar y cerrar los worktrees/sesiones que dependan del checkout anterior.
`SOURCE_GITHUB_REPO` y `SOURCE_CHECKOUT` se toman del remoto y de `git worktree list` antes del cambio;
no apuntar `SOURCE_CHECKOUT` a un worktree de carril. El destino debe estar libre.

```bash
gh repo rename zero-tour --repo "$SOURCE_GITHUB_REPO" --yes
git remote set-url origin git@github.com:marcorubiol/zero-tour.git
DESTINATION_CHECKOUT="$HOME/Developer/zero-tour"
test ! -e "$DESTINATION_CHECKOUT"
mv "$SOURCE_CHECKOUT" "$DESTINATION_CHECKOUT"
cd "$DESTINATION_CHECKOUT"
git worktree repair
git remote -v
git status --short
```

Actualizar las rutas de las herramientas locales y los enlaces del vault en la sesión que tenga autorización
sobre el vault. El carril de identidad no lo toca. Las suscripciones ICS, enlaces guardados y el atajo de iPhone
que existan fuera del repositorio deben reemplazarse por sus URLs del origen activo; los UID nuevos solo se
estabilizan desde este corte.

## 8. Registro de la verificación

El informe del carril permanece en `build/coordination/`, fuera de git. Debe recoger el SHA, la salida resumida y
el código de salida de cada comando de § 1, el barrido de referencias de código/config/docs vivos y el método de
regeneración de los cuatro PNG desde `static/icon.svg`. Excluir únicamente el histórico inmutable y distinguir
los identificadores de tiempo de las referencias de marca.

Si el sandbox del carril impide acceder a Docker y el informe final conserva ese bloqueo,
el coordinador debe correr `pnpm test:db`, `pnpm --filter web test:rls` y el E2E local antes de integrar.
No considerar esas pruebas verdes por inferencia ni usar producción como sustituto.
