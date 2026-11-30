# Supabase al escalar y sus alternativas

> Investigación del 2026-11-30 para Hour. Precios consultados ese día en las páginas oficiales enlazadas en § Fuentes.
> Todo lo que no sale de una fuente lleva la marca **(estimación)** y sus supuestos. Importes en la moneda del
> proveedor (USD casi todos; Hetzner en EUR sin IVA). Para comparar con lo que cobraría Hour en euros trato
> **1 $ = 1 €** (supuesto, no verificado hoy; mientras el euro valga más que el dólar, el margen real es algo mejor).
> No incluye Cloudflare (Workers, R2, Durable Objects), que se paga igual con cualquier base, ni la IA.

## Resumen

- **La base de datos no rompe la cuenta.** Con Supabase, el coste al mes va de unos 30 $ (10 compañías) a 400-700 $
  (2.000 compañías, 10.000 usuarios). Con 15 €/compañía eso es del 20 % del ingreso a 10 compañías al 1,4-2,4 % a 2.000.
  Los 600 $/mes que preocupan llegan, pero con unos 30.000 €/mes de ingreso detrás.
- **El tramo caro es el de abajo, no el de arriba.** A 10 compañías Supabase es el 20 % del ingreso; a partir de unas
  100 baja del 5 %. El salto no es de precio por usuario (Auth incluye 100.000 MAU), sino de tamaño de cómputo.
- **Hoy el IO al límite probablemente no viene de usuarios, sino de tests** (inferencia, no medido por consulta). La
  base pesa 286 MB y 206 MB son `audit_log` (140.000 filas con 5 usuarios: casi todas de la suite RLS y el E2E, que
  corren contra producción). El plan Free (Nano) tiene 250 IOPS de base.
- **Recomendación:** quedarse en Supabase Pro hasta al menos 500 compañías; mover solo si el coste de cómputo pasa del
  5 % del ingreso o si hace falta algo que Supabase no da. La alternativa que mejor encaja, si llega el día, es **Neon
  + Better Auth + presencia en Durable Objects** (o Supabase autoalojado si hay alguien que lo opere). Lo que hay que
  hacer ya es no atarse más: § 5.

## 1. Qué usa Hour de Supabase (medido en el repo y la base, 2026-11-30)

| Pieza | Uso real | Dependencia exclusiva de Supabase |
|---|---|---|
| Postgres 17 | Todo el modelo; 166 migraciones | No: Postgres estándar. Extensiones instaladas: `citext`, `pg_stat_statements`, `pg_trgm`, `pgcrypto`, `unaccent`, `uuid-ossp`, `supabase_vault` (esta última sin uso en migraciones) |
| RLS | Límite de seguridad por espacio; 540 llamadas a `auth.uid()` y 1 a `auth.jwt()` en migraciones | Débil: `auth.uid()` es una función que lee el claim `sub` del JWT que pone PostgREST. Se replica con una función de 3 líneas |
| PostgREST | Todo el acceso a datos: cliente fino propio (`pgGet`, `pgPatch`, `pgInsert`, `pgPostRpc`, `pgDelete` en `apps/web/src/lib/supabase.ts`), 232 ficheros lo usan | Media: PostgREST es libre y Neon ofrece un Data API compatible; cambiar a SQL directo sería una reescritura |
| Auth (GoTrue) | Email y contraseña, TOTP opcional, `custom_access_token_hook` que mete `current_workspace_id` en el JWT, endpoints propios `/api/auth/*` que llaman a `/auth/v1`; 90 referencias `REFERENCES auth.users` en migraciones | **Alta.** Es la pieza que más cuesta mover |
| Realtime | Solo presencia y broadcast por espacio (`apps/web/src/lib/realtime/`); **sin `postgres_changes`** | Baja: Hour ya tiene Durable Objects para la colaboración Yjs |
| pgmq | **No está instalado ni se usa** (ninguna referencia en migraciones ni en `apps/`) | Ninguna. `build/architecture.md` lo cita; está desfasado |
| pg_cron | **No está instalado.** El cron es del Worker (`worker-cron.ts`, cada 10 min) | Ninguna |
| Storage | No se usa: los ficheros van a R2 | Ninguna |
| service_role | 19 ficheros del web lo usan (buzón, cron, altas públicas) | Baja: es un rol de Postgres más una clave |

Conclusión de esta tabla: Hour depende de Supabase en **Auth** y, en menor medida, en **PostgREST**. Lo demás es
Postgres estándar o ya está en Cloudflare.

## 2. Lo que pesa una compañía (medido y estimado)

Medido con consultas de catálogo de solo lectura el 2026-11-30 (`pg_database_size`, `pg_total_relation_size`,
`reltuples`, y tres `count(*)` sobre tablas pequeñas; una consulta de recuento por espacio caducó por el IO y no se
repitió):

| Dato | Valor |
|---|---|
| Base entera | 286 MB |
| `audit_log` | 206 MB, unas 140.000 filas: **1,47 KB por fila** con índices |
| `venue_directory` (común a todos) | 11,5 MB |
| Espacios / usuarios de Auth | 11 / 5 |
| `muk-cia` (la única compañía real) | 161 personas, 155 conversaciones, 20 funciones |
| `playwright` (fixtures de test) | 2.499 personas, 1.584 conversaciones, 6.780 funciones |
| Coste por fila con índices (medido) | `workspace_person` 1,5 KB, `conversation` 1,3 KB, `performance` 0,57 KB, `message` 0,35 KB, `conversation_event` 1,6 KB |

**Modelo por compañía (estimación).** Supuestos: 5 usuarios activos; al cabo de un año, unas 1.500 personas y
organizaciones, 400 conversaciones, 4.000 mensajes y eventos, 150 funciones, 300 fechas, 100 bolos con factura.
Con los costes por fila medidos sale **unos 15 MB de datos de negocio al año**. La auditoría manda: si cada usuario
hace unas 30 escrituras auditadas por día laborable, son unas 40.000 filas al año, **unos 58 MB/año** de `audit_log`.

| Horizonte de 2 años | Por compañía | 10 | 100 | 500 | 2.000 |
|---|---|---|---|---|---|
| Con retención de auditoría a 90 días | ~50 MB | 0,5 GB | 5 GB | 25 GB | 100 GB |
| Sin retención (todo para siempre) | ~150 MB | 1,5 GB | 15 GB | 75 GB | 300 GB |

Riesgo fuera del modelo: el buzón sincronizado (ADR-099). Si guarda cuerpos de correo en Postgres, puede multiplicar
el tamaño por compañía. Hoy `mail_message` no está entre las 30 tablas más grandes.

## 3. Supuestos de uso por escenario (estimación)

| | 10 | 100 | 500 | 2.000 |
|---|---|---|---|---|
| MAU (5 por compañía) | 50 | 500 | 2.500 | 10.000 |
| Base (con retención) | 0,5 GB | 5 GB | 25 GB | 100 GB |
| Egress de la base al Worker (130 MB por usuario y mes: unas 20 aperturas al día de ~300 KB de API, 22 días) | 6,5 GB | 65 GB | 325 GB | 1.300 GB |
| Conexiones Realtime en el pico (40 % de usuarios con la app abierta) | 20 | 200 | 1.000 | 4.000 |
| Mensajes Realtime al mes (presencia, ~2.000 por usuario) | 0,1 M | 1 M | 5 M | 20 M |
| Peticiones por segundo en el pico (20 % de usuarios activos a la vez, 0,3 peticiones/s cada uno) | 3 | 30 | 150 | 600 |
| Cómputo que haría falta | 1-2 GB RAM, compartido | 4 GB, compartido | 8 GB, 2 vCPU dedicadas | 16-32 GB, 4-8 vCPU |

Sobre conexiones: Hour habla con la base por HTTP (PostgREST), no con conexiones directas desde el Worker, así que el
límite de conexiones de Postgres (60 en Micro, 240 en XL) no es lo que se agota: PostgREST mantiene su propio pool. Lo
que se agota primero es **IO de disco en los tamaños pequeños** (Micro y Small tienen 500 y 1.000 IOPS de base y
viven de ráfagas) y **CPU por las políticas RLS** cuando sube el tráfico.

## 4. Coste mensual por escenario y proveedor

Solo base de datos y lo que haga falta para sustituir lo que hoy da Supabase (Auth, API, presencia). Todas las cifras
de esta tabla son **estimaciones** construidas con precios oficiales y los supuestos de § 3; el detalle de cada una
está debajo.

| Proveedor | 10 | 100 | 500 | 2.000 | Migrar desde hoy |
|---|---|---|---|---|---|
| **Supabase Pro** (hoy) | 30 $ | 75 $ | 140 $ | 405 $ (XL) a 605 $ (2XL) | 0 |
| Supabase Pro + PITR 7 días | 130 $ | 175 $ | 240 $ | 505-705 $ | 0 |
| **Neon Launch** + Better Auth + presencia en DO | 20 $ | 80 $ | 165 $ | 425 $ (4 CU) a 735 $ (8 CU) | 3-5 semanas |
| Neon Scale (mismo cómputo) | 41 $ | 165 $ | 335 $ | 765 $ (4 CU) | 3-5 semanas |
| **Supabase autoalojado** en Hetzner (solo infraestructura) | ~15-50 € | ~50 € | ~190 € | ~300 € | 1,5-3 semanas |
| Ídem, con 4-8 h/mes de operación a 50 €/h (supuesto) | 215-450 € | 250-450 € | 390-590 € | 500-700 € | |
| DigitalOcean Managed PG + PostgREST propio + Better Auth | ~25 $ | ~70 $ | ~130 $ | ~255 $ | 4-6 semanas |
| Render Postgres (workspace Pro) | 44 $ | 88 $ | 178 $ | 446 $ | 4-6 semanas |
| Crunchy Bridge | 19 $ (Hobby, sin HA) | 71 $ | 143 $ | 290 $ | 4-6 semanas |
| PlanetScale Postgres HA (ARM, precio us-east-1) | 30 $ | 83 $ | 148 $ | 286 $ | 4-6 semanas |
| AWS RDS / Aurora Serverless v2 | precios de Fráncfort no obtenidos (§ 4.6) | | | | 4-6 semanas |
| Nhost Pro | ~25 $ | ~110 $ | ~210 $ | ~555 $ | 2-4 meses |
| Xata | ~9 $ | precio no obtenido | no obtenido | no obtenido | 4-6 semanas |
| Cloudflare D1 | ~5 $ | ~5 $ | ~25 $ | ~75 $ | 2-4 meses |

**Margen frente a lo que cobraría Hour** (ingreso mensual de base de datos solo; 1 $ = 1 €):

| Compañías | Ingreso a 15 € | a 30 € | a 60 € | Supabase / ingreso a 15 € | a 30 € | a 60 € |
|---|---|---|---|---|---|---|
| 10 | 150 € | 300 € | 600 € | 20 % | 10 % | 5 % |
| 100 | 1.500 € | 3.000 € | 6.000 € | 5,0 % | 2,5 % | 1,3 % |
| 500 | 7.500 € | 15.000 € | 30.000 € | 1,9 % | 0,9 % | 0,5 % |
| 2.000 | 30.000 € | 60.000 € | 120.000 € | 1,4-2,0 % | 0,7-1,0 % | 0,3-0,5 % |

Por compañía: Supabase cuesta unos 3 $/compañía a 10, 0,75 $ a 100, 0,28 $ a 500 y 0,20-0,30 $ a 2.000.

Contexto que no entra en esta tabla: una modelización anterior de la sesión de julio (nota de memoria del 2026-07-31,
no verificada hoy) estimó la IA en unos 10 $/compañía/mes optimizada. Si eso se sostiene, la IA cuesta a 2.000
compañías unas 30-50 veces la base de datos. Es ahí donde se decide el precio, no en Supabase.

### 4.1 Supabase Cloud

Precios (pricing y docs de compute, consultados 2026-11-30): Pro 25 $/mes con 10 $ de crédito de cómputo (cubre un
Micro), 100.000 MAU, 8 GB de disco, 250 GB de egress, 500 conexiones Realtime en pico y 5 M de mensajes. Excesos:
0,00325 $/MAU, 0,125 $/GB de disco, 0,09 $/GB de egress, 10 $ por 1.000 conexiones Realtime, 2,50 $ por millón de
mensajes. PITR: 100 $/mes por 7 días. Proyectos extra desde 10 $/mes. Team: 599 $/mes (SOC 2, SSO; no hace falta para
Hour). El tope de gasto viene activado en Pro, pero **no cubre el cómputo**.

Tamaños de cómputo (mismas fuentes):

| Tamaño | $/mes | CPU | RAM | IOPS base / ráfaga | Conexiones directas / pooler |
|---|---|---|---|---|---|
| Micro | 10 | compartida | 1 GB | 500 / 11.800 | 60 / 200 |
| Small | 15 | compartida | 2 GB | 1.000 / 11.800 | 90 / 400 |
| Medium | 60 | compartida | 4 GB | 2.000 / 11.800 | 120 / 600 |
| Large | 110 | 2 vCPU dedicadas | 8 GB | 3.600 / 20.000 | 160 / 800 |
| XL | 210 | 4 vCPU | 16 GB | 6.000 / 20.000 | 240 / 1.000 |
| 2XL | 410 | 8 vCPU | 32 GB | 12.000 / 20.000 | 380 / 1.500 |
| 4XL | 960 | 16 vCPU | 64 GB | 20.000 | 480 / 3.000 |

Cálculo por escenario (estimación, con § 3):
- **10:** Pro 25 + Small 15 − crédito 10 = **30 $**. Micro (25 $ en total) funciona, pero 500 IOPS de base es justo
  lo que hoy se agota; Small da margen.
- **100:** 25 + Medium 60 − 10 = **75 $**. 5 GB de base, 65 GB de egress y 200 conexiones: dentro de lo incluido.
- **500:** 25 + Large 110 − 10 + disco 17 GB × 0,125 (2 $) + egress 75 GB × 0,09 (7 $) + 500 conexiones Realtime
  extra (5 $) = **~140 $**.
- **2.000:** 25 + XL 210 − 10 + disco 92 GB (12 $) + egress 1.050 GB (95 $) + 3.000 conexiones extra (30 $; la
  documentación no aclara si se cobra por tramos de 1.000) + 15 M de mensajes (38 $) = **~405 $**. Con 2XL, **~605 $**.

**Dónde se dispara.** (1) El salto Medium → Large (60 → 110 $) llega cuando el trabajo en caliente pasa de 4 GB o
cuando las ráfagas de IO se agotan a diario; con el modelo de § 3, en torno a 200-300 compañías. (2) El salto
XL → 2XL (210 → 410 $) es por CPU de RLS, a partir de unas 1.500-2.000 compañías. (3) El egress no cacheado es el
coste variable más grande arriba: 1 TB son 90 $. (4) Sin retención de auditoría, el disco crece tres veces más
rápido, pero a 0,125 $/GB tampoco es lo que duele (300 GB son 37 $).

### 4.2 Neon (con Better Auth y presencia en Durable Objects)

Precios (neon.com/pricing, fechada 2026-11-04, y docs de planes, 2026-11-29): sin cuota base. Launch 0,106 $ por
CU-hora, Scale 0,222 $. 1 CU ≈ 4 GB de RAM (la página no dice cuántas vCPU; suponer 1 vCPU por CU es un **supuesto**).
Almacenamiento 0,35 $/GB-mes, 500 GB de egress incluidos y luego 0,10 $/GB, historial PITR 0,20 $/GB-mes. Conexiones:
450 directas a 1 CU, pooler PgBouncer hasta 10.000 clientes. **Neon Auth** (Better Auth gestionado) sin coste extra,
hasta 1 M de MAU en Launch; el **Data API** se declara "fully compatible with PostgREST" y aplica RLS con JWT de
cualquier proveedor. pg_cron sí (solo con cómputo siempre encendido); pgmq no aparece en su índice de extensiones (Hour
no lo usa). Neon es ahora de Databricks ("Lakebase Postgres").

Cálculo (estimación; cómputo siempre encendido salvo a 10):
- **10:** 0,25 CU × 730 h × 0,106 = 19 $ + 0,2 $ de disco = **~20 $** (con suspensión nocturna, ~12 $).
- **100:** 1 CU (4 GB, como Medium) = 77 $ + 2 $ = **~80 $**.
- **500:** 2 CU (8 GB, como Large) = 155 $ + 9 $ = **~165 $**.
- **2.000:** 4 CU (16 GB, como XL) = 310 $ + disco 35 $ + egress 800 GB × 0,10 (80 $) = **~425 $**; 8 CU, **~735 $**.

A estos importes hay que sumar la presencia en Durable Objects (§ 4.8: menos de 5 $/mes) y nada por Auth.

**Qué hay que rehacer (estimación, una persona con agente):**
- Auth: de GoTrue a Better Auth (Neon Auth gestionado o la librería dentro del Worker). Reescribir `/api/auth/*`,
  la sesión, TOTP, invitaciones y el reseteo de contraseña; reproducir `current_workspace_id` en el JWT (en Neon Auth
  los claims a medida **no constan**; con Better Auth propio, su plugin JWT los permite con `definePayload`); migrar
  usuarios (Better Auth tiene guía de migración desde Supabase y acepta los hashes bcrypt con `password.verify`; la
  guía avisa de que cierra todas las sesiones y no cubre 2FA ni RLS); TOTP existe como plugin y admite importar
  secretos; cambiar las 90 claves ajenas a `auth.users`. Better Auth corre en Workers según su documentación.
  **2-3 semanas.**
- RLS: crear `auth.uid()` y `auth.jwt()` como funciones que lean el JWT; roles `anon`, `authenticated`,
  `service_role`. Las 540 políticas no se tocan. **1-2 días** más la suite RLS.
- PostgREST → Data API de Neon: cambiar URL y cabeceras del cliente fino; comprobar RPC, `Prefer`, grants por
  columna (la trampa de `return=representation`). **3-5 días.**
- Realtime → presencia en Durable Objects. **3-5 días.**
- Datos: volcado y restauración (300 MB), ventana corta. **1 día.**
- Total: **3-5 semanas**, más la puerta completa (RLS + E2E).

Riesgos: Neon Auth y Data API son productos recientes (su estado GA no consta en las páginas leídas); la latencia de
arranque al despertar si se usa suspensión; la compra por Databricks puede mover el producto hacia lo analítico.
Ganas: pago por uso real sin escalones de cómputo, ramas de base baratas para tests (sacar las suites de producción),
Auth sin coste por MAU.

### 4.3 Supabase autoalojado en un VPS

Precios Hetzner (EUR sin IVA, páginas de Hetzner Cloud, 2026-11-30): CX33 4 vCPU/8 GB 8,99 €; CPX22 2/4 GB 19,99 €
(NBG1); CPX32 4/8 GB 35,99 €; CCX13 2 vCPU dedicadas/8 GB 43,49 €; CCX23 4/16 GB 86,49 €; CCX33 8/32 GB 138,99 €.
20 TB de tráfico incluidos. **Aviso:** el día de la consulta las páginas de las líneas CX y CPX marcaban los planes como
"currently unavailable", sin fecha ni causa; hay que confirmarlo en la consola antes de contar con ellos.

Supabase pide para autoalojar 4 GB de RAM y 2 núcleos como mínimo, 8 GB y 4 núcleos recomendados (guía Docker).

Cálculo de infraestructura (estimación; incluye un segundo servidor de reserva desde 500 y copias externas a R2 de unos
pocos euros):
- **10:** CX33 (8 GB) si está disponible, si no CCX13 = **~15-50 €**. **100:** CCX13 + copias = **~50 €**. **500:** 2 × CCX23 + copias =
  **~190 €**. **2.000:** 2 × CCX33 + copias = **~300 €**.
- Operación: actualizaciones de la pila (Postgres, GoTrue, PostgREST, Realtime, Kong), parches del sistema, copias con
  WAL-G o pgBackRest probadas con restauraciones, monitorización, TLS, guardias. **4-8 h/mes (supuesto)**; a 50 €/h
  (supuesto: pon tu tarifa), 200-400 €/mes. Es el coste dominante hasta 2.000 compañías.

Qué hay que rehacer: casi nada en la app (misma pila). Por confirmar: la documentación de hooks configura el
`custom_access_token_hook` con `config.toml` y no dice si funciona igual en autoalojado; no aparece en la lista de
lo que falta al autoalojar, pero eso no lo prueba. El trabajo es de operación: **1,5-3 semanas** para dejarla montada con copias, restauración probada y
monitorización. Riesgos: la seguridad y las copias pasan a ser responsabilidad de Marco (datos de clientes, RGPD,
posibles incidentes de noche); sin alta disponibilidad real salvo montarla. Ganas: el coste más bajo en máquina y
cero dependencia de proveedor; útil como **plan de salida** aunque no se use.

### 4.4 Postgres gestionado (DigitalOcean, Render, Crunchy Bridge, PlanetScale)

Todos dan solo Postgres. Hay que poner Auth (Better Auth en el Worker: sin coste de infraestructura), una API
(PostgREST en un VPS pequeño, unos 6-20 €/mes, o pasar a SQL directo por Hyperdrive) y la presencia (Durable
Objects). Por eso la migración es más larga que con Neon: **4-6 semanas** (Auth 2-3, API 1-2, el resto como en Neon).

Precios (páginas oficiales, 2026-11-30) y cálculo (estimación, tamaño de RAM como en § 3):
- **DigitalOcean** (USD): 1 GiB 15,15 $; 4 GiB 60,90 $; 8 GiB 122,10 $; 16 GiB 244,35 $; disco extra 0,215 $/GiB. El
  precio del nodo de reserva no consta. Escenarios: ~25 / ~70 / ~130 / ~255 $ (con un VPS para PostgREST).
- **Render** (USD): workspace Pro 25 $ + instancia 1 GB 19 $, 4 GB 55 $, 8 GB 100 $, 16 GB (4 CPU) 200 $; disco
  0,30 $/GB; ancho de banda 25 GB incluido en Pro y luego 0,15 $/GB, que pesa arriba. Escenarios: 44 / 88 / 178 /
  446 $.
- **Crunchy Bridge** (USD, AWS; incluye copias y transferencia): Hobby-1 18 $; Standard-4 70 $; Standard-8 140 $;
  Standard-16 280 $; disco 0,10 $/GB (mínimo 10 GB). Hobby no es para producción. Escenarios: 19 / 71 / 143 / 290 $.
  La página no menciona la compra por Snowflake; no lo he verificado.
- **PlanetScale Postgres** (USD, AWS us-east-1; en la UE puede variar): HA con 3 nodos, ARM: PS-10 (1 GiB) 30 $; PS-40
  (4 GiB) 83 $; PS-80 (8 GiB) 148 $; PS-160 (16 GiB) 286 $. Nodo único desde 5 $. Precio de disco no consta.
  Escenarios: 30 / 83 / 148 / 286 $ más disco.

Riesgos: más piezas propias (Auth y API) que mantener; ganas alta disponibilidad real (PlanetScale y Crunchy) y precios
más planos arriba.

### 4.5 Nhost y Xata

- **Nhost** (nhost.io/pricing): Pro desde 25 $ con 15 $ de crédito; cómputo dedicado 50 $/vCPU/mes (2 GB por vCPU),
  compartido 15 $; base 0,20 $/GB pasados 10 GB; egress 0,10 $/GB pasados 50 GB; Auth sin límite de usuarios.
  Escenarios (estimación, asignando 0 / 2 / 4 / 8 vCPU dedicadas): ~25 / ~110 / ~210 / ~555 $. **No encaja:** su API es
  Hasura GraphQL con permisos en metadatos de Hasura, no PostgREST + RLS. Rehacer el acceso a datos de 232 ficheros:
  **2-4 meses.**
- **Xata** (xata.io/pricing): Postgres gestionado desde 0,012 $/h (micro, 1 GB: 9 $/mes) hasta 8xlarge 1.121 $/mes;
  disco 0,28 $/GB; suspensión con arranque de ~1 s. Los precios de los tamaños intermedios **no los obtuve**. No
  incluye Auth ni tiempo real según la página. Migración como § 4.4.

### 4.6 AWS RDS y Aurora Serverless v2

- **RDS para PostgreSQL** (Fráncfort): la página oficial pinta los precios con JavaScript y no los pude leer. El único
  dato obtenido: db.t4g.medium (2 vCPU, 4 GB) a 0,065 $/hora bajo demanda según Vantage (actualizado 2026-11-30;
  la página no confirma que la cifra sea de eu-central-1), unos 47 $/mes en Single-AZ sin disco. Los demás tamaños,
  Multi-AZ y el precio de gp3 en Fráncfort: **no los tengo**, así que no doy cifra por escenario.
- **Aurora Serverless v2**: el precio por ACU-hora en eu-central-1 **no lo obtuve** (la página solo dejó ver un 0,12 $
  de US East, sin verificar). Sí está confirmado que escala a 0 ACU con pausa automática (inactividad mínima 300 s,
  reanudación de unos 15 s; requiere Aurora PostgreSQL 16.3 o posterior).
- Encaje: como § 4.4 (solo Postgres; Auth, API y presencia propias), **4-6 semanas**. Gana alta disponibilidad
  multi-zona y el ecosistema AWS; pierde en complejidad de operación y facturación para un equipo de una persona.

### 4.7 Cloudflare D1 y Hyperdrive

- **D1** (developers.cloudflare.com, 2026-11-30): en Workers Paid (mínimo 5 $/mes por cuenta) incluye 25.000 M de
  filas leídas y 50 M escritas al mes, 5 GB; luego 0,001 $ por millón leído, 1 $ por millón escrito y 0,75 $/GB-mes.
  **Tope de 10 GB por base**, ampliable solo con muchas bases (100.000 incluidas). Escenarios (estimación: una base
  por compañía, ~7.000 escrituras/compañía/mes): ~5 / ~5 / ~25 / ~75 $. **No encaja:** es SQLite, sin RLS, sin
  funciones ni triggers de Postgres; las 166 migraciones y el límite de seguridad por RLS se rehacen como
  autorización en la app, y la persona portable entre espacios choca con una base por compañía. **2-4 meses** y un
  modelo de seguridad peor.
- **Hyperdrive**: pool y caché hacia cualquier Postgres, **gratis** en el plan de pago. No es una base. Sirve si un
  día el Worker habla SQL directo a un Postgres gestionado; entonces cada consulta debe ir en una transacción con
  `SET LOCAL role` y los claims del JWT, y **sin caché** para lecturas por usuario (la caché no distingue usuarios
  según su documentación; inferencia mía).

### 4.8 Presencia en Durable Objects (lo que sustituye a Realtime)

Precio (developers.cloudflare.com/durable-objects/platform/pricing, modificada 2026-11-13): 1 M de peticiones al mes
incluidas y luego 0,15 $ por millón; los mensajes WebSocket entrantes cuentan 1 de cada 20; los salientes, gratis;
duración 400.000 GB-s incluidos y luego 12,50 $ por millón, y un objeto en hibernación no paga duración.
Estimación a 2.000 compañías (10.000 usuarios, 10 aperturas al día, ~2.000 mensajes de presencia por usuario y mes):
unos 3 M de peticiones facturables, **menos de 5 $/mes**. En los demás escenarios, dentro de lo incluido.

## 5. Recomendación

**Postura: Supabase Pro es la opción correcta hasta unas 500 compañías, y probablemente hasta 2.000.** A partir de
unas 100 compañías el coste de base es menos del 5 % del ingreso, incluso cobrando 15 €. Migrar
cuesta 3-5 semanas de trabajo y riesgo de seguridad en Auth; ese tiempo vale más en producto. Los 600 $/mes llegan con
unos 10.000 usuarios y unos 30.000 €/mes de ingreso.

**Cuándo moverse** (cualquiera de estas, no el número de compañías por sí solo):
1. El cómputo de Supabase pasa del 5 % del ingreso de forma sostenida (con 15 €/compañía no ocurre en los escenarios).
2. Hace falta un 4XL (960 $) por CPU de RLS: antes de pagarlo, optimizar políticas; si no basta, Neon con 8-16 CU
   sale parecido o más barato.
3. Supabase cambia precios o condiciones (lo que se sale de la tabla de § 4.1).
4. Un cliente exige residencia o alojamiento que Supabase no da.

**A qué**: Neon + Better Auth en el Worker + presencia en Durable Objects (es el camino más corto: mismo Postgres,
API compatible con PostgREST, RLS intacta). Supabase autoalojado solo si hay una persona que opere la base, porque su
ahorro en máquina se lo come el tiempo de operación.

**Qué hacer ya para no quedar atrapados** (ninguna cuesta más de unos días):
1. **Sacar las suites de producción.** La suite RLS y el E2E escriben en producción: son la causa más probable del IO al
   límite y de casi toda la auditoría. Correrlas contra `hour-staging` o una rama. Es lo único urgente.
2. **Retención de auditoría** (p. ej. 90 días en caliente, el resto exportado a R2). Divide por tres el disco a escala.
3. **Pasar a Pro antes de la beta** (ya en `_tasks.md § 9`): sin pausas, copias diarias, Small o Medium para
   salir del Nano.
4. **No adoptar nada exclusivo de Supabase**: ni Storage, ni Edge Functions, ni `postgres_changes`, ni Vault, ni
   GraphQL. Colas en Cloudflare Queues o en tablas propias, no en pgmq; cron en el Worker, no en pg_cron (ya es así).
5. **Encerrar Auth detrás de una interfaz propia**: que solo `lib/server/session.ts` y `lib/do/auth.ts` hablen con
   `/auth/v1`, y que la RLS solo dependa de `auth.uid()` y de claims del JWT. Es lo que convierte una migración de
   Auth de 3 semanas en 1.
6. **Dejar de añadir `REFERENCES auth.users`**: apuntar a una tabla propia de usuarios (`public.app_user` o similar)
   que espeje `auth.users`. Las 90 referencias actuales son lo más caro de mover.
7. **Mantener las migraciones aplicables a un Postgres limpio** (con un fichero que cree `auth.uid()` y los roles si
   no existen) y probarlo una vez al trimestre restaurando en otro proveedor. Es el plan de salida verificado.
8. Corregir `build/architecture.md`: dice que Hour usa pgmq y no es así.

## Decidido / Falta decidir / Ejecución pendiente

**Decidido:** nada; esto es investigación.

**Falta decidir (tu llamada):**
- Proveedor de base: (a) **seguir en Supabase Pro** (recomendado: el coste es marginal frente al ingreso y migrar
  cuesta semanas); (b) migrar a Neon ahora para no hacerlo con clientes dentro; (c) autoalojar.
- Suites: (a) **mover RLS y E2E a staging o a una rama** (recomendado: es la causa más probable del IO); (b) seguir contra
  producción y subir de cómputo.
- Auditoría: (a) **retención de 90 días con exportación a R2** (recomendado); (b) guardar todo y pagar disco.

**Ejecución pendiente:** ninguna en esta sesión; el informe no toca el repo.

## Fuentes (consultadas el 2026-11-30)

- Supabase: https://supabase.com/pricing · https://supabase.com/docs/guides/platform/compute-and-disk ·
  https://supabase.com/docs/guides/platform/billing-on-supabase ·
  https://supabase.com/docs/guides/platform/manage-your-usage/monthly-active-users ·
  https://supabase.com/docs/guides/platform/manage-your-usage/egress ·
  https://supabase.com/docs/guides/platform/manage-your-usage/disk-size ·
  https://supabase.com/docs/guides/platform/manage-your-usage/compute ·
  https://supabase.com/docs/guides/realtime/limits
- Neon: https://neon.com/pricing · https://neon.com/docs/introduction/plans · https://neon.com/docs/neon-auth/overview ·
  https://neon.com/docs/data-api/overview · https://neon.com/docs/connect/connection-pooling ·
  https://neon.com/docs/introduction/autoscaling · https://neon.com/docs/extensions/pg_cron
- Hetzner: https://www.hetzner.com/cloud/cost-optimized/ · https://www.hetzner.com/cloud/regular-performance/ ·
  https://www.hetzner.com/cloud/general-purpose/ · https://www.hetzner.com/dedicated-rootserver/matrix-ax/
- DigitalOcean: https://www.digitalocean.com/pricing/managed-databases
- Render: https://render.com/pricing
- Crunchy Bridge: https://www.crunchydata.com/pricing
- PlanetScale: https://planetscale.com/pricing
- Xata: https://xata.io/pricing · Nhost: https://nhost.io/pricing
- Cloudflare: https://developers.cloudflare.com/d1/platform/pricing/ · https://developers.cloudflare.com/d1/platform/limits/ ·
  https://developers.cloudflare.com/workers/platform/pricing/ · https://developers.cloudflare.com/hyperdrive/platform/pricing/ ·
  https://developers.cloudflare.com/hyperdrive/concepts/how-hyperdrive-works/ ·
  https://developers.cloudflare.com/hyperdrive/concepts/query-caching/
- AWS: https://aws.amazon.com/rds/postgresql/pricing/ · https://aws.amazon.com/rds/aurora/pricing/ · https://aws.amazon.com/rds/free/
- Cloudflare Durable Objects: https://developers.cloudflare.com/durable-objects/platform/pricing/
- AWS (complemento): https://instances.vantage.sh/aws/rds/db.t4g.medium?region=eu-central-1&os=postgresql ·
  https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-serverless-v2-auto-pause.html
- Better Auth: https://www.better-auth.com/docs/authentication/email-password ·
  https://www.better-auth.com/docs/guides/supabase-migration-guide · https://www.better-auth.com/docs/plugins/jwt ·
  https://www.better-auth.com/docs/plugins/2fa · https://www.better-auth.com/docs/installation
- Supabase autoalojado: https://supabase.com/docs/guides/self-hosting · https://supabase.com/docs/guides/self-hosting/docker ·
  https://supabase.com/docs/guides/auth/auth-hooks
- Medición propia: consultas de catálogo de solo lectura contra `hour-phase0` (2026-11-30) y `grep` sobre
  `supabase/migrations/` y `apps/web/src/`.
