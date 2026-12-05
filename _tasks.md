# Zerø Tour — cola vigente

> **ÚNICA COLA ACTIVA.** Solo lo abierto (2026-10-14). Lo cerrado, con su número de §, está en
> `_notes/tasks-archive.md` (p. ej. § 34, el gate de schema). **Antes de proponer algo, búscalo en `CHANGELOG.md` y
> en el archivo:** puede estar hecho.
> Estado general y evidencia: `_context.md`. Historia: `_decisions.md` y `_notes/sessions-log.md`. Los documentos de
> `build/archive/` no crean tareas.

## Corte de identidad aprobado el 2026-12-05

- [ ] Renombrado completo a Zerø Tour (ADR-346): código, migración, rutas `/app/`, origen público configurable,
  integraciones y marca provisional. Preparado en `claude/rebrand-zero-tour`; el coordinador integra, ejecuta el gate
  de producción y el corte de `build/runbooks/rebrand-zero-tour.md`. No se da por desplegado desde la rama.

## AHORA: mejoras validadas por Marco el 2026-11-01 (lo hecho, en `_notes/tasks-archive.md`)

Detalle de cada punto: `build/coordination/STATUS.md` (fuera de git) y los informes de propuestas. Orden sugerido: lo que
no pide migración primero; las migraciones juntas por el gate de § 34.

- [x] 167 lista de preparación por compañía («Qué preparamos para una función», ADR-221): fases 1 a 4 y «quién cerró» en producción (`20261119110000_project_preparation.sql`, `20261119120000_performance_preparation.sql`, `20261119130000_performance_preparation_name.sql`, comprobado 30-11 y 01-12).
- [ ] 98 invitar, al público y a profesionales: decidido (ADR-173, ADR-174, ADR-175, `build/plans/2026-11-01-audience.md`); fases 1 a 3 (esquema, alta pública, listas, importación, invitaciones) en producción desde 2026-11-02 (`49ffb30c`). Queda la fase 4 (envío real por SES); la 5, el editor, en producción desde 2026-11-08 (99, ADR-190).
- [ ] 118 de un vistazo: el primer día como lista de difusión («Sin contactar 150», una frase «empieza por una zona» que se va al escribir a alguien, «Seleccionar todas» y «Escribir a N» con un filtro). Después de 119.
- [ ] 119 Marco: hacer: enseñar la gramática y la lista con las 152 filas reales a Anouk y a alguien de producción, antes del 118.
- [x] 121 de un vistazo (hecho: ADR-182 y ADR-183, en producción desde ee5ef4a6), decidido (Marco, 2026-11-05, «aplica lo lógico», boceto https://claude.ai/artifact/JsPtofHRrcuZRy25vPiUwf): «Apuntar llamada» sólo en la cabecera de Conversaciones; con dos espectáculos, la última conversación tocada con el cambio a la vista; «Llego tarde» con enlace de hoja por persona (token firmado, revocable, caduca al día siguiente; RPC SECURITY DEFINER; límite por token e IP); el aviso sale arriba de Hoy, en el grupo del bolo y por correo a quien produce esa función. Antes: apuntar una llamada desde el móvil sin buscar la conversación; «llego tarde» en la hoja de ruta del técnico, que avise a producción (quién cambia una hora el mismo día).
- [x] 124 tests: `tests/rls/conversation-event.test.ts` y `conversation-venue.test.ts` borran su buzón de prueba pero dejan en `playwright` los eventos `mail_sync` que crea `mail_ingest_message` (unos 10 por pasada; el 2026-11-04 se borraron 480, backup 41825313016). Que cada test borre sus eventos al acabar.
- [x] 126 comms, dónde va cada mensaje (Marco, 2026-11-07): DISEÑO DECIDIDO, ADR-188 (sin construir salvo el correo, ADR-187); boceto https://claude.ai/artifact/HqxFwoaN5ir7tsjAqohYH5 ; un mensaje se guarda una vez y se coloca en cero o más sitios, reglas deterministas primero, «Por colocar» sólo para lo ambiguo. El ADR entra en `_decisions.md` cuando Marco lo cierre. Sin construir: comms sigue tras su portón.
- [x] 127 (hecho 2026-11-07, ADR-187, migración 20261107100000, RLS 41/41) correo: cada correo entrante se copia hoy en todas las conversaciones donde el remitente es contacto (`mail_ingest_message`). Marco (2026-11-07): arreglarlo ya con las reglas 1 a 3 de 126 (hilo, chat atado, un solo candidato); migración por § 34.
- [ ] Marco: hacer — pasar el número con el que la compañía habla con salas a WhatsApp Business (condición de la fase 2: coexistencia con la Cloud API). Antes: copia de chats en iCloud; luego usar la app Business unos días antes de conectar Zerø Tour. BSP recomendado: 360dialog (49 €/número/mes más tarifas de Meta), confirmar antes de pagar que la coexistencia vale para números españoles. Guía paso a paso: nota comms-capture.md del carril comms-capture (2026-11-07).
- [x] 125 buscar frente a acotar (Marco, 2026-11-05; enmienda ADR-152; hecho en ADR-178, sin E2E): hoy la barra «Buscar o saltar a un proyecto o línea…» y la píldora «Todo» abren la misma paleta vacía y las dos acotan el ámbito; ninguna salta. Como el estándar (Linear, GitHub, Notion): la barra busca de verdad y elegir un proyecto o una línea abre su ficha, con «acotar» como acción secundaria dentro de la paleta; la píldora abre la paleta como filtro, con cabecera «Ver solo…», y se dibuja como control, no como etiqueta suelta (hoy el trazo discontinuo y la cursiva la hacen parecer un estado).
- Aparcado: 86 (responsable de tarea) hasta que entre Anouk.

## Revisión de usabilidad del 2026-11-28 (Marco de gira: Hoy 7, Planificador 5, Conversaciones 3, Cuentas «no entro»)

Seis revisores (cinco Claude por sección y Neon) en un entorno local con una gira inventada; informes y capturas en
`build/coordination/revision-usabilidad-2811/` (fuera de git). Propuestas para elegir, 51 puntos con A (recomendada), B
y C (original): https://claude.ai/artifact/7FKjH3sNmQT4YFz8BVhpcM (las elecciones de Marco quedan en su base `choices`).

- [x] 168 Marco eligió el 28-11: los 51 en A salvo G1 en B (integrado). Notas: G3 «que tenga en cuenta el tráfico»; K2
  «compatibles con factura electrónica en España y Francia». Construir todo, fusionar, desplegar y pasar el E2E.
- [x] 169 PR #81 fusionado (`03447460`) y desplegado el 28-11.
- [x] 170 Construcción del repaso por carriles, cada uno revisado por Claude (código) y Neon (pantalla). En producción el 28-11
  (PR #82 a #88, ver CHANGELOG): 171 Conversaciones, 172 Cuentas, 173 Planificador y viajes, 174 Hoy y la función, 176 Factura
  y gasto con foto, 177 En gira. Quedan:
  - [x] 175 El marco (S1, S4 a S8, S10, S11; ADR-281 a 288) y 178 billete en el tramo y bolsillo sin conexión (G4, G5;
    ADR-291, 292): en producción el 29-11 (PR #89 y #90). Falta mirar G5 en un móvil real en modo avión (el service worker no
    se registra en local).
  - [ ] 179 Clave de Google Maps (Marco): `build/runbooks/google-maps.md`. Sin ella, «Comer» abre la app de mapas y «Sales a las»
    va sin tráfico.
  - [ ] 180 Factura electrónica, lo que falta: ~~SIREN y `EndpointID` para Peppol (Francia), códigos DIR3 para FACe~~ (hecho el 01-12, migración `20261202140000_einvoice_siren_dir3.sql` + `AdministrativeCentres` en `facturae.ts` + `EndpointID`/SIREN-SIRET en `ubl.ts` + bloque plegable en `FiscalIdentity.svelte`, `CACHE_SCHEMA` 59); queda para antes de 2028 la firma XAdES y el registro de eventos de Verifactu (ADR-271). Confirmar con la gestoría si el IRPF queda fuera de la cuota en el registro.
  - [x] 181 Restos apuntados en los ficheros de carril (cerrado entero el 01-12: `pageerror` de `WhoGoes`/`PlacesHere`, abrir ausencia desde Agenda, opción que nacía «plazo pasado», horas en `DayStrip`, toque 44 px de «+ Apuntar» en Conversaciones, hoja de edición directa de ausencias `EditAvailabilityDialog`, plegado móvil de «Apuntar» en `ConversationComposer`, y «Retirar aviso» en «Llego tarde» con migración `20261202100000_late_notice_withdraw.sql` — `withdrawn_at`, `withdraw_roadsheet_late`, `withdraw_public_roadsheet_late` y botón en `RoadsheetLate.svelte`).

## Validación en uso del 2026-11-29 (Marco en producción, móvil; lo entregado en `CHANGELOG.md`)

Notas de la sesión: `build/coordination/validacion-2911.md` (fuera de git). Abierto:

- [x] 182 La ficha por dentro (desplegado 30-11 #112 / ADR-307 y ampliado en Ficha abierta v5 / 196 el 01-12): una ficha, dos tamaños; plegada = qué y cuándo, lo que toca ahora y dónde; abierta = anatomía completa editable en su fila, sin marca de hora ni resaltado de tarjeta al pasar el ratón.
- [x] 183 Elegir qué enseña la tarjeta plegada (hecho 01-12; migración `20261201230000_card_display_prefs.sql`, `CardPrefsDialog.svelte`, `card-prefs.ts`, revisado por Opus + Neon): estándar por compañía (`workspace.card_display_prefs`) y ajuste opcional por bolo (`bolo.card_display_prefs`) editables desde la propia tarjeta de Hoy (hotel, notas, billetes/paradas, sala/carga, quién va), sin exponer datos de dinero a miembros sin `read:money`.
- [x] 184 La gira en Hoy (hecho 01-12; `tour-strip.ts`, `TourStrip.svelte`, `today/+page.svelte` + prop `day` en `DeskDay.svelte`, revisado por Opus + Neon): tira horizontal de días de la gira en la parte alta de Hoy con «día N de M» y botón «Volver a hoy» cuando estás en una racha de gira.
- [ ] 185 Probar en un iPhone real la hoja (gestos en Safari), la isla de pulgar (los dos toques dentro de la cápsula, el campo
  encima del teclado) y el bolsillo sin conexión (G5) en modo avión.
- [x] 191 Restos de pasadas RLS en `playwright`: borrado lógico el 30-11 con OK de Marco (27 funciones, 27 conversaciones,
  6 fechas; ids en `build/coordination/limpieza-playwright-2911.md`, fuera de git). `desk:137` en verde.
- [x] 186 «Waiting for you» / «Te espera» (hecho 01-12; `DeskWaiting.svelte`, revisado por Opus): cada fila abre con el verbo claro de qué pide de ti («Responder», «Reclamar», «Decidir», «Liberar», «Contestar», «Tarea»), «· vencido» sin repetir y separación visual clara entre lo vencido y el resto.
- [x] 187 Selector de compañía (hecho 30-11 #119 / `3a26ddce`, ADR-313): menú «qué ves» variante A con monograma doble, ficha de la isla ceñida y regla de minúsculas precisada.
- [x] 188 Estética general de Cuentas (hecho 01-12; `books/+page.svelte`, `ResultSum.svelte`, `MoneyInvoices.svelte`, revisado por Opus): pasada editorial por tokens sin cajas, rayas superiores en tinta, cifras sans tabulares, «Ha quedado» y desglose fiscal como resta de libro de cuentas.
- [ ] 189 Mirar lo fácil que es añadir información (Marco, «más tarde»).
- [ ] 194 Infraestructura (Marco, 30-11; informe `research/infra/2026-11-30-coste-base-al-escalar.md`): seguir en Supabase; pasar a Pro antes de la beta (§ 9); auditoría con caducidad de 90 días y sin espacios de prueba (PR #124); las suites fuera de producción, contra la Supabase local (sin proyecto de pruebas en la nube: en Pro costaría 10 $/mes más; `zerotour-tests` se borra), y la beta probablemente dentro de unos seis meses; la autenticación tras una interfaz propia y sin nuevas referencias a `auth.users`, para poder migrar (Neon + Better Auth) si un día conviene.
- [x] 195 Fixtures locales para el E2E (hecho 01-12; `supabase/fixtures/playwright-e2e.sql`, `scripts/test-db.mjs`, aviso explícito en `staging.yml` y `restore-drill.yml` tras el borrado de `zerotour-staging`): añadidos los datos sintéticos locales en `zerotour-suites` (sala, línea `ZZZ E2E Modules`, bolo/función/ensayo cercanos y prensa del mes) fuera de `zzz-e2e-collab` para mantener 100 % en verde las RLS.
- [x] 193 Tarjeta v3 (hecho 30-11 `d2c88be0` + #128/#129 `52dfc674`): mismas acciones en los dos tamaños, cabeza de hoja en línea al bajar, una sola voz para el tiempo y guarda de escala de titulares.
- [x] 192 Temas (hecho 01-12; `tokens.css`, `theme.svelte.ts`, `theme-init.js`, `AppearanceSetting.svelte` en Ajustes › Perfil): cinco temas solo por tokens (Estándar, Blanco y negro, Punk, Escena y A tu color con selector de tono `--theme-hue`), ortogonales a claro/oscuro/sistema y con `tokens-guard.test.ts` en verde.
- [ ] 190 Día de demo en `testing` (usuario `marco@zerosense.studio`): gira de Toulouse el 29 y 30-11; borrar con
  `build/coordination/seed-demo-2911/undo.sql` cuando no haga falta.

## Hoy que impresiona (Marco, 2026-12-02: «hazlo todo, con Neon y Opus»)

Ideas para que Hoy impresione en un día de bolo y en uno de oficina sin romper la calma. Detalle de cada punto:
`build/coordination/hoy-wow/propuesta.md` (fuera de git). Tres carriles Opus, revisión de Neon antes de integrar.
- [x] 208 (en main 03-12) Día tranquilo: la pieza hueca dice «9 días hasta Girona» y, en gris, lo que hay que cerrar antes (carril `claude/hoy-pieza`).
- [x] 209 (en main 03-12) De noche, tras el bolo: la cifra grande es la primera hora de mañana («Mañana, 9h en el vestíbulo») (`claude/hoy-pieza`).
- [x] 210 (en main 03-12) La raya de ahora en la escaleta de la pieza, a saltos de minuto (`claude/hoy-pieza`).
- [x] 211 (en main 03-12) La frase al llegar a otra zona horaria («En Lisboa es una hora menos») (`claude/hoy-pieza`).
- [x] 212 (en main 03-12) El número de la función sólo cuando significa algo: estreno, 50, 100, última de la gira, última de la temporada (`claude/hoy-pieza`).
- [x] 213 (en main 03-12) La gira como trazo de ciudades sobre la tira, el cierre de la gira y de la temporada en una línea, y la transición del día (`claude/hoy-gira`).
- [x] 214 (en main 03-12; migración pendiente) Pantalla de camerino: modo pared de la hoja de ruta pública, con reloj, próxima entrada y pantalla sin apagarse (`claude/hoy-camerino`).
- [x] 215 (en main 03-12) «Oír el día»: tres frases deterministas leídas en voz (después de 208 a 212, mismo fichero).
- [x] 216 (en main 03-12) El tiempo sólo cuando cambia algo («Lluvia a las 14h en la carga»). Decidido (Marco, 02-12 y 03-12): la marca «al aire libre» y, de proveedor, MET Norway (Locationforecast, gratis también para uso comercial, CC BY 4.0) en vez de Open-Meteo, cuyo plan gratuito es sólo no comercial. Carril `claude/hoy-tiempo`.
- [x] 217 (en main 03-12; migración pendiente) El sol para decidir dónde poner el espectáculo (Marco, 02-12): en la ficha de una función al aire libre, el recorrido del sol sobre el plano del sitio durante la función (dirección y altura, de la carga al final, y la puesta), con un control «el público mira hacia…» que dice si el sol deslumbra al público o da de cara a quien actúa. Cálculo en local, sin proveedor. Y «Mirar con la cámara» (Marco, 02-12): en el móvil, de pie donde iría el escenario, la cámara con el arco del sol de la función dibujado encima, para ver si un edificio o un árbol lo tapa y dónde caerá la sombra. Trae la marca «al aire libre» (migración) que luego usa 216. Carril `claude/sol`, el primero que se abra al quedar sitio.
- [x] 229 (en main 03-12; migración pendiente) Quién edita un espectáculo (Marco, 03-12: «la 1»): editan quienes tienen Coordinació o Direcció en ese espectáculo, sin tope; el papel (actor, técnica, producción) no da poder; quien crea el espectáculo empieza con Direcció; lo concede el admin o quien ya tiene Direcció. Cierra el agujero de `update_project` (mira el rol del espacio, no `edit:project_meta`), `create_line`, `create_project`, `create_task` y `create_note`; un bloque «Quién lo edita» en la ficha. Antes de aplicar, consulta de sólo lectura en producción de quién edita hoy sin ese derecho. Informe: `build/coordination/hoy-wow/permisos-espectaculo.md` (fuera de git). Carril `claude/permisos-espectaculo`, revisión de Neon.

## Planificador en tramos (Marco, 2026-12-03: «vamos con tu recomendación»; carriles con Neon y Opus)

Decisión: ADR-332. Láminas: `build/coordination/planner-tramos/` (fuera de git). Sin migración. Opus construye la regla y
las vistas grandes; Neon, Temporada y la revisión de pantalla de cada carril antes de integrar.
- [x] 218 (en main 03-12) La regla de gira para el Planificador (`tour-strip`: el periodo entero y lo que el ámbito enseña) y la Agenda en tres distancias: pieza llena de hoy, «Lo siguiente» abierto, «Después» en una línea; una columna en escritorio; el choque siempre. Carril `claude/planner-agenda` (Opus).
- [x] 219 (en main 03-12) Mes en tira: fichas por ciudad, bandeja de gira, flecha del viaje, «Quién falta» con cara y nombre, el choque siempre. Después de 218 (lee su regla). Carril `claude/planner-mes` (Opus).
- [x] 220 (en main 03-12) La Ruta: la Agenda plegada («Plegar» / «Abrir»). Después de 218 (mismo fichero).
- [x] 221 (en main 03-12) Temporada como año: doce tiras en una pantalla, hoy sin rojo, cerrado rayado, lo pasado apagado y la bandeja de gira. Carril `claude/planner-temporada` (Neon).
- [x] 223 (en main 03-12; `CACHE_SCHEMA` 63) (Marco, 03-12: dentro de este bloque, antes del deploy, para un solo arranque en frío) El choque en Temporada (ADR-332 § 7): pide `&rosters=1` en `planner-season-performances` y pasar el motor de choques sobre la temporada; sube `CACHE_SCHEMA` de 61 a 62.
- [ ] 224 En el móvil, dos controles de la ficha de una fecha miden menos de 44 px («Confirmed▾» 85×22 y la hora 39×25): `mobile-guard` «vistazo» lo ve ahora que llega a una fecha desde el día abierto. No lo toca este bloque.
- [x] 225 (en main 03-12) Agenda: un viaje a la misma ciudad dentro de una ficha suelta de varios días sale como línea aparte tras la ficha (`looseParts` / `withTrips`). Decidido (Marco, 03-12): se absorbe como una fila más en su día de la ficha; una ficha por ciudad, sin piezas sueltas detrás. Carril `claude/planner-flecos`.
- [x] 226 (en main 03-12) Temporada no pinta el renglón de un espacio sin ninguna fecha en la temporada (Marco, 03-12): con «Todo», el espacio personal vacío doblaba la altura y los doce meses no cabían en el móvil. Carril `claude/planner-flecos`.
- [x] 228 (en main 03-12) El Tablero como rutas en paralelo, también en el móvil (Marco eligió la A el 03-12; ADR-336; lámina en `build/coordination/planner-tramos/tablero/`): una línea por espectáculo o por persona sobre la Agenda plegada, cada persona una sola vez. Carril `claude/planner-tablero` (Opus); revisión de pantalla de Neon.
- [ ] 229 En escritorio, el raíl «Siguiente» desborda su columna unos 29 px y pisa las pestañas (visto en la revisión del Mes; pasa igual en `main` antes de este bloque).
- [ ] 230 Agenda: con dos ciudades el mismo día, el día de hoy salió abierto tres veces (visto con datos de prueba del E2E, 03-12); comprobar si es un fallo real.
- [x] 231 Tablero «por persona»: quienes hacen lo mismo comparten una línea con su cifra, y tiene línea propia quien no va, quien dobla o quien tiene choque (ADR-338 y su enmienda; `main` 03-12).
- [ ] 232 El E2E del grupo del Tablero (`planner-board.spec.ts:190`) se salta en local porque el fixture no forma ningún grupo: darle dos personas con el mismo reparto en `staging.sql`. Sin mirar tras la 231: Safari o iOS real, un grupo de diez o más y un grupo de tres espectáculos junto a otro.
- [x] 233 Los meses anteriores llegan solos al acercarse arriba (Mes, Agenda, Ruta y Tablero, sin botón), actualizar es tocar la lente en la que estás, fuera el estirar, y la app se actualiza al volver a ella (ADR-340; en producción 04-12, `9a073a9f`).
- [x] 234 El día abierto en horas, el mismo en Mes, Agenda, Ruta y Tablero, con el ancho de tres días en escritorio (ADR-342; en producción 04-12, `9a073a9f`). Sin verificar: Safari e iOS reales y lector de pantalla. Rojo anterior a la 234 (también en main): `month-create:130`, el doble clic en el hueco de la casilla no abre el día.
- [ ] 235 La ficha de una función que es hoy se abre en la parada de ahora (Marco, 04-12; ADR-344, enmendado por ADR-345). En producción desde el 05-12 (`c7d7f5bd`). Las pestañas del chat (ADR-345 § 2: «Equipo» y «Con <Sala>», el hilo de la sala dentro de la hoja) en producción desde el 05-12 (`8ca12e3e`). En escritorio la fila «Con <Sala>» abre el chat en la pestaña de la sala (Marco, 05-12). Apuntado para después (Marco, 05-12): el aviso de no leídos en la pestaña de la sala, que pide el dato de la conversación sin cargarla. Sin verificar en pantalla: «después de la función», dos funciones en el día y la ficha abierta desde el Planificador. Rojos anteriores (también en `ee2b939d`): `performance-write:281` (la ficha fresca del Mes ya no es `.slip[data-fresh]`), `bolo-guest-frame:145` (el guest no ve «E2E Guest 17» en el Planificador), `planner-agenda:180` y `planner-earlier:220` (F1: la página movida sola pide el pasado).
- [ ] 222 Marco: validar en uso «Lo siguiente» (solo la próxima gira o fecha) (ADR-332 § Propuesto). Las ausencias de la Agenda, decididas el 04-12: se ven siempre (ADR-339; en `main`, sin desplegar).

## El marco (Marco, 2026-12-03)

- [x] 227 (en main 03-12, ADR-333) Tu cara dentro del campo de buscar también en escritorio, como en la isla del móvil (ADR-305, ADR-306): al final del campo, con su anillo de casa y el punto de presencia, y abre tu cuenta. Sale del pie del raíl. Carril `claude/marco-cara` (Opus).

## Mapa de lugares y ficha abierta v5 (Marco, 2026-12-01)

Acordado desde cero (sin arrastrar la estructura anterior): cada dato vive en el nivel más amplio donde sigue siendo verdad (Sala · Espectáculo · Bolo · Función · Viaje · Estancia · Otro evento · Jornada calculada). Vocabulario: **«Hilo»** (nunca «chat»). Tres voces visuales: normal (confirmado), cursiva (propuesto/opción), **azul `--suggest-*` + Aplicar** (propuesta de la app). Residencia queda como evento propio sin forzarla a bolo.

- [x] 196 Ficha abierta v5 y limpieza de lugares (hecho 01-12; migración `20261201200000_message_pin.sql`, revisado por Opus + Neon):
  - **Jornada calculada** (viaje + función + estancia en una sola escaleta el mismo día; cada línea edita su dueño).
  - **Fuera `Producción (Logística / Acogida / Técnica)` vacío** y **fuera la capa duplicada de «Notas privadas»** → sustituidos por **Datos de Sala** (`FichaVenue`: carga/parking/escenario/camerinos/contacto con 1 toque), **Técnica** (rider enviado + plano en 1 toque, nota para la hoja colapsable) y **Hilos por audiencia** (`FichaTalk`: `Hilo del equipo` · `Hilo de producción` · `Hilo con la sala`) con **mensajes fijados / Información importante** (`pin_message` RPC).
  - **Viaje** con medio explícito legible en tarjeta oscura (`--leg-faint`) y tipo **Otro** con título obligatorio (`CreateEventDialog` y `EditDateDialog`).
  - **Propuestas en azul (`--suggest-*` + `Aplicar`)** consistentes en plantilla de escaleta, enlace con bolo y buscador de hotel.
- [x] 197 Notas ligadas al momento + anticipación contextual en Hoy (hecho 01-12; `moment-notes.ts`, `DeskDay.svelte`, `CACHE_SCHEMA` 55): las notas acopladas a cada momento (`schedule_slot.notes`, `travel_stage.notes`, `date.notes`, `stay.notes`) aparecen en la tarjeta plegada de Hoy cambiando según la hora y **anticipando 1 paso** (en viaje hacia la sala ya enseña las notas de descarga/acceso; de noche o al acabar, las del hotel).
- [x] 198 Buscador y autocompletado para hoteles (hecho 01-12; `GET /api/maps/hotel`, `hotel-lookup.ts`, `StayBlock.svelte`; queda para más adelante Booking/confirmaciones): buscador único arriba del alta de hotel («Buscar hotel») con Google Places / Geoapify y propuestas en azul `--suggest-*` con `Aplicar` en 1 toque (nombre, dirección, ciudad, país, teléfono), manteniendo los detalles secundarios plegados para caber encima del pie móvil.
- [x] 201 Un solo hilo de equipo por bolo y hoja de conversación estilo WhatsApp/Telegram (hecho 01-12; diseñado con Opus + revisado con Neon; `TeamChatSheet.svelte`, `BoloGroup.svelte`, `FichaTalk.svelte`, `CACHE_SCHEMA` 56; sin migración): fuera las 7 salas por faceta (`BoloBoard.svelte` retirado); la ficha muestra como máximo **dos filas** —**«Equipo»** (`Solo el equipo · <Sala> no lo ve`) y **«<Sala>»** (`Con la sala · ellos lo leen`)— más la franja de **Información importante** con los mensajes fijados. Cualquier hilo heredado de faceta con mensajes previos queda en **Archivo de solo lectura** (y `POST /api/messages` devuelve `403` si se intenta escribir); los vacíos desaparecen. Al abrir «Equipo» desde Hoy o cualquier ficha se abre una única hoja estilo WhatsApp/Telegram con cabecera fija (monograma, participantes, `<Sala> no lo ve` siempre visible y botón `ⓘ` de info/acceso), barra fija de mensajes fijados estilo Telegram (`Fijado 1/N` con salto y resaltado), burbujas propias/ajenas y compositor en barra al pie.
- [x] 199 Rider maestro versionado, ficha pública del espectáculo e historial (hecho 01-12; migración `20261201210000_master_rider_versions.sql`, `ProjectRiderSection.svelte`, `FichaPapers.svelte`, `/public/show/[token]`, endurecido con revisión adversaria de Neon): ficha pública sin login con el último rider vigente y descarga segura sin exponer rutas internas ni permitir cruce entre proyectos; versiones inmutables e historial en el espectáculo; snapshot por sala/función, aviso en azul `--suggest-*` si el maestro cambia y adaptaciones por sala.
- [x] 200 Calendario de disponibilidad personal compartible (hecho 01-12; migración `20261201220000_availability_share.sql`, `CalendarSection.svelte`, `/public/availability/[token]`, endurecido con revisión adversaria de Neon): enlace revocable y rotable que muestra solo ocupado/libre (y opcionalmente la ciudad `ocupado · Sevilla`), filtrando proyectos borrados, serializando rotaciones concurrentes y sin revelar nunca qué haces, la sala ni el proyecto.

## Marcas de identidad (Marco, 2026-12-02, ADR-324)

Letras lo nuestro (la tarima de la compañía, la ficha del espectáculo), caras la gente (foto o cara en calma; anillo de
casa para el equipo) y dibujos las organizaciones (un cuadrado con el dibujo de su tipo).

- [x] 202 En producción desde `3d33565a` (03-12) con 203 a 207 (ADR-324 a 327; migración `20261202180000_marks_photos` aplicada por § 34; humo verde).
- [x] 203 (hecho en la rama `claude/marcas-fotos`, `9f6a74ad`, ADR-327; sin integrar) Subir tu foto: `user_profile.avatar_url` no tiene escritor. Subida a R2 con recorte, en Ajustes › Perfil; tu
  cara sale en la isla, el equipo y los hilos.
- [ ] 204 (primera parte, a mano, ADR-327: `workspace_person.face_url`; segunda, las sugerencias, hecha en la rama
  `claude/caras-sugeridas`, ADR-330; sin integrar; pide el secreto `BRAVE_SEARCH_API_KEY` en `zerotour-web` y la puerta de
  la 327 en producción) La cara de la gente de fuera: a mano desde la ficha del contacto (va al dossier del espacio, nunca a la persona
  portable) y, después, sugerencias que Marco confirma (nombre y organización; nunca asignar sola: homónimos y aviso de
  datos tomados de fuentes públicas). Pide columna en `workspace_person` (migración por § 34).
- [x] 205 El tipo de las organizaciones: casi todas van sin tipo y salen con la casa. Que Zerø Tour lo proponga por el nombre
  («Teatre…» sala, «Festival…» festival, «Ajuntament…» institución) y se confirme en un toque. Hecho en
  `claude/marcas-tipos` (ADR-325): `kindFromOrgName` y la propuesta azul en la conversación y en la ficha.
- [x] 206 Mirar a 20 px los dibujos de festival y de otra compañía; redibujar si no se leen. Hecho en
  `claude/marcas-tipos` (ADR-325): festival es una carpa, otra compañía una máscara.
- [x] 207 (hecho en la rama `claude/marcas-fotos`, `9f6a74ad`, ADR-327: `workspace.mark_url`; sin integrar) El logo de la compañía (Marco, 02-12, opcional): solo un símbolo cuadrado, en tinta, sobre la tarima; sin
  símbolo, las letras. Un logo de palabra no cabe.
- [ ] 218 Tu foto en la lista del equipo: hoy solo sale en el menú de la cuenta (ADR-327).
- [ ] 219 La cara del contacto en las filas de Conversaciones: `conversation_feed` no devuelve `workspace_person.face_url`
  (pide tocar la vista o la RPC y subir `CACHE_SCHEMA`).
- [ ] 220 El símbolo de la compañía en ⌘K y en los selectores de tareas (`ScopeGlyph`, `TaskComposer`, `TargetPicker`):
  hoy lo lleva solo la tarima de la Temporada y del selector de espacio.
- [ ] 221 Elegir el encuadre al recortar una cara: hoy se corta siempre el cuadrado del centro.

## UX/UI: revisión del 2026-11-11 (Marco: «todo lo recomendado», chat 11-11)

Análisis de producto y 40 propuestas, validadas enteras. Orden: tanda 1 (130 a 132, en producción desde `7c100d13`, ver CHANGELOG), tanda 2 (133 a 136, en producción desde `ebf4feda`, ver CHANGELOG), tanda 3 (137 a 139,
con boceto antes y después de la 119). Capturas de partida: espacio `playwright`, datos de test.

- [x] Supabase, recuperar contraseña (132): configurado el 18-11 en el origen anterior. La plantilla «Reset Password» usa `token_hash` y castellano. El corte de identidad debe actualizar *Site URL* y *Redirect URLs* al valor de `PUBLIC_APP_ORIGIN` (`build/runbooks/rebrand-zero-tour.md`). Sin probar con un correo real.
- [ ] Mirar en pantalla un espacio de música con «proyecto» (ADR-196, en producción desde `69ddd29d`): hoy no hay ninguno en producción, los once son de escena; cuando exista uno, o poniendo `testing` en música un rato con OK de Marco. (chat 12-11)
- [ ] 140, resto: mirar la hoja del móvil en un iPhone real (la muesca). Lo demás, en producción desde `d9587d87` y visto en captura en las cuatro lenguas. (chat 12-11)
- [ ] 142, resto: verlo con un espacio de música y otro de escena a la vista (el usuario de pruebas solo tiene escena; Marco puede con `testing` en música y `muk-cia`). `testing` se queda en música hasta mirar esto; después vuelve a escena (Marco, 18-11). Todo en producción desde `551206e1` (ADR-199). Sin cubrir: la escaleta montada en el Planificador y el panel rápido de identidad del mes, sin palabra neutra decidida. (chat 13-11)
- [ ] 138, resto: ~~`db-types.ts` sin los tipos de `contact_import` y sus tres RPC~~ (regenerado el 02-12 desde la base local de las suites, incluyendo `contact_import`, `bolo_status_change`, `date_poll` y `venue_directory_proposal`); queda verlo en pantalla a escritorio y a 390 px (columnas, revisión, «+» de Conversaciones, ⌘K, historial en Ajustes). La nota de una fila con solo organización se sigue guardando en `workspace_organization.notes` y la ficha de la organización la pinta como «Nota del equipo» (Marco, 18-11, «haz todo tú» sobre la recomendación). Lo demás, en producción desde `4a8c530c` con la migración `20261113100000`. (chat 13-11)
- [ ] 150, resto: medir `/api/search` en `playwright` tras la limpieza y mirar por qué escalaba así; los tests siguen dejando filas (20 personas y 8 organizaciones nuevas en un día). Hecho el 14-11 con OK de Marco y backup 43595639030: borradas 2.899 conversaciones, 2.370 personas y 2.160 organizaciones (lo borrado en blando y lo `zzz`/`E2E` de más de un día que nada vivo referenciaba); quedan 99, 1.008 y 1.009. No se tocaron las 331 personas y 424 organizaciones vivas sin ese patrón ni lo atado a reparto, envíos, invitaciones o logins. La limpieza se llevó el fixture de difusión; recargado. Antes de otro borrado por patrón, excluir los ids de `supabase/fixtures/`.
- [x] 153 `conversation-filter-sheet:39` intermitente (arreglado 01-12): si `tagOptions`/`scopeLines` llegaban tras `Dialog.settle()`, el primer `<select>` montaba encima del foco; ahora el foco sube al primer campo mientras no haya interacción.
- [x] 149, resto: cerrado el 01-12 (migración `20261202120000_person_rpc_readable_and_rls_initplan.sql`): `update_workspace_person` y `set_workspace_person_organization` comprueban ahora `private.workspace_person_readable_by_caller` antes de tocar o devolver la ficha (cubierto en `person-rpc-readable-and-retire-fiscal.test.ts`).
- [ ] 144 y 145, resto: verlo un día de bolo con datos reales y en un iPhone real (la tira de «Lo que viene» frente al gesto de volver). Lo demás, con la 139 (el técnico invitado aterriza en Hoy), en producción desde `c10bab29` (2026-11-14), ADR-202 y ADR-203.
- [ ] 146, resto: sin ver la cabecera y la marca de calma encendida en un iPhone real y en oscuro; la tira de «Lo que viene» frente al gesto de volver; la presencia con alguien más conectado; cada app de mapas abriéndose en el iPhone; el selector «Abrir mapas con» de Ajustes en catalán y francés en un teléfono real (en captura a 390 px cabe en una línea en catalán y se parte en francés, «Waze» baja a otra). Lo demás, en producción entero desde `c4257ecf` (ADR-202, 203, 204 y 205). (14-11)
- [x] 154 `roadsheet-share:17` intermitente (endurecido el 02-12 en `roadsheet-share.spec.ts:74`: ampliado timeout de espera del botón «Copy link» tras `201` a 15 s como el resto del spec para tolerar el refetch de TanStack Query bajo carga).
- [x] 155 `device-cache:98` intermitente con la red inestable (endurecido el 02-12 en `device-cache.spec.ts`: `settledRecord` sube a 20 s y la retención del probe a 6 s / espera de pintado 5 s manteniendo la prueba de pintado previo al probe).
- [ ] 156 «Mapa» (ADR-206): la preferencia de app de mapas vive en el dispositivo (`zerotour_maps_app`); subirla a la cuenta pide migración. Aparcado: solo si molesta. (14-11)
- [ ] 160, resto: el titular de Hoy (ADR-207) está en producción desde `6084f7e4`, pero su spec (`desk:241`) y `desk:224` se saltan porque el usuario del E2E no tiene tarjeta del día; no se ha visto en producción ni con tres o más funciones el mismo día. Dar al usuario del E2E una función de hoy (fixture que se borre sola) o mirarlo Marco en un día de bolo. (14-11)
- [x] 162 El Planificador en tres dibujos: Agenda, Mes y Tablero; Día y Temporada como zoom; «semana» fuera de los rótulos (Agenda, Mes continuo, Día y Tablero en producción; **Temporada en renglones por compañía** cerrada el 01-12 sin migración: `season-rows.ts`, `SeasonRows.svelte`, botón «Temporada» junto a «Hoy» en `planner/+page.svelte` con 12 meses desde `season_start_month`, tiras de 31 días con fila y monograma por compañía, días numerados con fin de semana en tinta y hoy en rojo —de cinco en cinco en móvil— y recuento con palabras «N confirmadas · M opciones»).
- [x] 163 Un «+» global para añadir desde cualquier pantalla (fases 1 y 2 en producción; fase 3 cerrada el 01-12 con migración `20261202110000_note_unplaced.sql`): `note.on_day` nullable + `place_note`, `GET /api/notes?unplaced=1` y `PATCH /api/notes/[id]`, `⇧↵` (y botón «Apunte suelto») en la paleta Añadir + fecha opcional en `CreateNoteDialog`, y bandeja «Sin colocar» (`DeskUnplaced.svelte`) en Hoy con «Hoy», «Elegir día» y «Borrar».
- [x] 159 Hoy: desde la tarjeta principal del día, acceso al hilo del equipo de ese bolo (hecho dentro de 201 el 01-12: `DeskDay.svelte` abre `TeamChatSheet` en 1 toque sobre Hoy).

## PRIMERO — nada. `main` == prod y las dos suites están vivas (2026-07-30, noche)

> Esta sección existía para dos cosas y ya no queda ninguna. Se deja el
> cierre escrito porque una de las dos era **falsa**, y borrarla sin decirlo
> es cómo se repite.

36. [x] **Enlazar una función a su bolo (ADR-087) — HECHO.** Comprobado el 01-12 en el árbol: `bolo_id` en alta y ficha (`PerformanceRecord.svelte`), y «+ función» desde `BoloRecord.svelte` (`addFunction()` con `boloId: id`).

38. [~] **El paso barato, HECHO Y DESPLEGADO el 2026-09-26** (entró en
    `main` con `677f342`; runtime `a67e99c`). E2E después del deploy: 61/62,
    con el rojo en Books por tiempo, que solo pasa. Cero schema. Marco lo aprobó mirando las
    capturas; entró por fast-forward desde `feat/planner-tour-deduced`, ya
    borrada.
    `awayBands()` guarda de qué dos viajes sale cada banda (`out`/`back`), y la
    gira lo dice con palabras en las tres vistas que la dibujan:
    - **Mes:** en la voz del tramo, el hueco donde una ausencia pone sus
      fechas: «DE GIRA *Sevilla* DEDUCIDA · IDA 7 OCT · VUELTA 12 OCT». Una
      banda estrecha suelta entero lo que no cabe, primero los viajes y luego
      la palabra; el lugar nunca. Umbrales medidos, con la suma escrita en el
      CSS (419 todo · 205 sin viajes). El tooltip lo lleva siempre entero.
    - **Agenda y Día:** la línea termina en «· deducida · ida 7 oct · vuelta
      12 oct».
    - **De paso, y en commit aparte para poder revertirlo solo:** el nombre de
      la gira en tooltip y líneas decía «fuera · MaMeMi», la palabra de la
      ausencia. `MonthGrid` ya escribía la ley contraria («una ausencia dice
      fuera, una gira dice de gira; nunca la misma palabra») y el texto era un
      resto de la v2 (07-18), anterior a separarlas (07-31). Ahora «de gira ·
      MaMeMi».
    *Verificado:* `svelte-check` 0/0, unit 563/563, y capturas contra la base
    local con tres giras de 4, 2 y 1 día a 1024, 1280 y 1600 en es/en/ca.
    RLS y E2E no se corrieron: pegan contra producción.
    **Marco, 2026-09-26, sobre lo que quedaba:** aprueba la rama tal cual,
    mantiene «de gira» en vez de «fuera», y acepta que una gira de **un día**
    a 1280 o menos solo lo diga en el tooltip del mes (marca, tipo y lugar ya
    desbordaban antes): eso se resuelve con el paso caro, que redibuja la
    banda de todos modos.
    - **Tablero, hecho el mismo día a petición suya:** la gira dice «DE GIRA»
      y no «fuera», y en el hueco del «hasta» pone la procedencia entera si
      cabe, si no solo «deducida», si no nada (la misma ley de todo o nada que
      el «hasta»). El tooltip la lleva siempre. De paso, la palabra de tipo del
      Tablero no podía partirse porque «away» era una sola palabra; «de gira»
      tiene espacio y se partía en dos líneas recortadas. Ahora no se parte.
    El paso caro (confirmarla, y el fondo) sigue sin decidir.
    Texto original abajo.

38b. [ ] **La gira deducida no dice que la dedujimos, y no se puede aceptar.**
    (Marco, 2026-08-30, mirando el mes: «no podemos añadir cosas nosotros sin
    decirlo».) `awayBands()` infiere una banda `ON TOUR` emparejando un
    `travel_day` `outbound` con el `return` siguiente — es **pura**, no existe
    nada en la base. La banda aparece y ya está: no declara que la inventó la
    app, y no hay forma de aceptarla ni rechazarla. La cursiva insinúa «esto es
    nuestro», pero insinuar no es decir.
    **Descartado en la misma conversación:** pintarla como duda. Una tentativa
    dice «alguien lo escribió y no está seguro»; una gira dice «nadie lo
    escribió, lo dedujimos de dos viajes que SÍ están confirmados». Los hechos
    no son dudosos — lo que no es del usuario es la frase. Pintarla como duda
    diría «quizá no pase», que es falso. Es la separación que `certainty.css`
    ya hace: `.grain` duda del hecho, `.guess` duda de la atribución.
    **Dos pasos, y el segundo es una función de verdad:**
    - **Barato:** que la banda DIGA que es deducida y de dónde sale, con
      palabras y no solo con una inclinación. Cero schema.
    - **Caro y por decidir:** poder **confirmarla**. Marco propuso además un
      fondo de color. Dos costes que hay que resolver ANTES de tocar nada:
      (a) un relleno sería **el primer objeto pintado de la hoja** —el mes es
      papel a propósito, «las reglas de la rejilla son las únicas líneas»—, así
      que es una decisión de lenguaje, no un detalle; y (b) confirmar exige
      **guardar** algo que hoy no existe, y con ello la pregunta difícil: si
      mañana borras uno de los dos viajes, ¿qué le pasa a la gira confirmada?
    Encaja con la dirección del producto ya escrita —la IA propone, una persona
    aprueba, el sistema ejecuta y deja auditoría— llegando temprano y desde una
    deducción tonta en vez de desde un modelo.

20. [~] **El reparto YA se puede escribir — la casilla estaba stale**
    (verificado contra el árbol el 2026-08-27). Existe `CastPanel.svelte`,
    montado en la portada de proyecto
    (`h/[workspace]/project/[slug]/+page.svelte:188`), contra
    `/api/projects/[id]/cast` **GET + POST** y `/cast/[memberId]` **DELETE**.
    Su propia cabecera lo dice: «the first surface in Zerø Tour that can WRITE a
    roster». Así que el eje de persona ya puede incluir a gente nueva, y ADR-094
    §5 —«sin reparto no hay eje»— deja de ser un bloqueo.
    **Lo que sigue abierto es solo la mitad de diseño**, y el propio componente
    la nombra: «deliberately plain… the Planner v3 redesign will decide where
    casting really lives». O sea, dónde vive el casting de verdad, dentro del
    pase de UI del Planner v3 — que es lo que esta tarea ya decía el 2026-07-30.
    Texto original abajo, sin tocar, porque describe bien el problema que era.

20b. [ ] ~~**El reparto no se puede escribir desde la app — el eslabón que falta.**~~
    Verificado: `/api/lines/[id]/people` exporta **solo `GET`** y **ningún**
    endpoint escribe `cast_member`; las 6 filas que existen se sembraron. Sin
    esto el eje de persona funciona pero **no puede incluirte a ti**: `/api/team`
    es cast ∪ crew, así que quien no está repartido no aparece ni se puede pinar.
    La política de INSERT ya existe y está gateada (`edit:performance`), así que
    el coste es un endpoint pequeño **más una pantalla** — quién actúa en una
    obra y con qué papel. **Es pantalla, no tubería**, y cae justo en la zona
    que Marco está rediseñando (el Board por personas), así que no se construye
    a ciegas: primero el diseño. **Decidido el 2026-07-30:** se construye
    dentro del pase de UI del Planner v3, no antes y no suelto.

## Decisiones con coste o autoridad externa

- [ ] Marco: hacer — **Recorrer la app él mismo antes de invitar a Anouk** (Marco, 10-10); después, pasar su email para invitarla a `muk-cia`.
9. [~] **Pasar `lqlyorlccnniybezugme` a Supabase Pro (25 $/mes) antes de la beta; después el coordinador activa HIBP y corre el advisor.** **Hecho el upgrade a Supabase Pro (Marco, 02-12).** Falta únicamente que Marco active *Leaked Password Protection (HIBP)* en Supabase Dashboard › Authentication › Attack Protection (no hay `SUPABASE_ACCESS_TOKEN` en el shell local); el coordinador corre `production-migrate.yml` `inspect` para las 5 reglas ERROR del advisor. (Antes: Free con keepalive diario.)

41. [ ] **Hosting: estudio de coste del «camino A» de Scalingo, ahora (Marco, 2026-10-10: opción b). Estudio hecho: `research/infra/2026-10-10-scalingo-camino-a.md` (camino A con HA ~83 €/mes y 10-13 días; Pro 25 $). **DECIDIDO por Marco el 2026-10-10: Supabase Pro ya (§ 9); el camino A se aparca hasta un motivo que Supabase no cubra.** Antes:** pensar en el «camino A» de Scalingo cuando se decida
    (Marco, 2026-10-09, para pensar, no decidido).** A Marco le atrae la alta
    disponibilidad de Scalingo (PostgreSQL Business: dos servidores con cambio
    automático, desde 40 €/mes con 1 GB). Salir de Supabase no es mover la
    base: Zerø Tour usa su Auth (y un hook de claims), RLS sobre `auth.uid()` /
    `auth.jwt()` (119 usos, 100 grants a `authenticated`), PostgREST como única
    vía de datos (56 ficheros de API, 48 RPC) y Realtime para la presencia; no
    usa Storage ni Edge Functions.
    - **Camino A (el realista):** en Scalingo, PostgreSQL Business más GoTrue y
      PostgREST (los dos libres) en contenedores; la app solo cambia de URL;
      `auth.uid()`, `auth.jwt()` y el hook se recrean; la presencia pasa a
      Durable Objects. Unos 100 €/mes con todo duplicado (frente a ~25 $ de
      Supabase Pro); a ojo una o dos semanas con verificación.
    - **Camino B:** reescribir a SQL directo (Hyperdrive, auth propio, RLS por
      transacción). Varias semanas; descartado salvo motivo nuevo.
    - **Antes de decidir, comprobar en una cuenta de prueba de Scalingo:** que
      se pueden crear los roles `anon` / `authenticated` / `service_role` y que
      el usuario de la app no tiene BYPASSRLS; las extensiones `citext`,
      `pg_trgm`, `pgcrypto` y `unaccent`; la conexión desde fuera de su red; y
      que la alta disponibilidad exige duplicar también GoTrue y PostgREST.
    - **Mientras tanto:** no añadir dependencias nuevas de Supabase, para que el
      camino A no se encarezca.
    - Contexto: la pila sigue en Cloudflare (empresa de EE. UU.), así que mover
      solo la base no resuelve la soberanía; si un día es argumento de venta, se
      decide para toda la pila.

## Después de money v3 — planner, lo que quedó pendiente

16b. [x] **Multi-día para PERFORMANCES** (cerrado el 01-12 tras verificar el árbol: `performance.series_id` y `create_performance_series` en producción desde `20260829100000_performance_series.sql`, con `BlockDays.svelte` y `seriesDayMap` en `month-events.ts`).

## EN CURSO: Travel v2, el viaje como trayecto multi-etapa (ADR-089)

> **2026-10-09: P1 APLICADA EN PRODUCCIÓN** (apply run 37939208092, RLS
> 179/179, mergeada en `main` como `d540641`). Lo siguiente de Travel es la
> pantalla (P2), que pide diseño.

> **2026-10-10: PRIMERA VERSIÓN DE LA PANTALLA, para que Marco la corrija.**
> Rama `claude/travel-screen` (sale de `claude/schedule-screen`, la escaleta,
> y la necesita). Cero schema. Sin ADR todavía: se escribe cuando Marco valide.
> Lo decidido en esta versión:
> - **Los extremos van en los diálogos de alta y edición.** En un viaje, el
>   campo «Ciudad» se parte en «Origen» y «Destino». `city` sigue siendo el
>   destino (lo escribe el endpoint, un solo dueño), porque `awayBands()` y
>   los lectores viejos lo leen. Salir de viaje en el PATCH limpia los
>   extremos, como ya hacía con la dirección.
> - **La card dice `TO Sevilla / FROM Barcelona` con datos escritos**: el
>   destino escrito manda, el origen escrito gana al deducido (`dateSlip`).
>   Mes, agenda, día y tablero lo heredan sin tocar cada vista.
> - **Los tramos viven en la vista día, en el sitio de la escaleta**, con su
>   misma tapa, columna de hora y reloj (`20h30`). Un viaje no tiene escaleta:
>   su día son sus tramos. No van al diálogo (que edita los hechos gruesos) ni
>   a la agenda ni al mes (sería pedir los tramos de cada fila).
> - **Escribir un tramo pide hora, modo y destino.** El origen se encadena
>   solo: donde llegó el tramo anterior según la hora tecleada, o el origen del
>   viaje. Estación, referencia y nota esperan en el formulario de edición.
> - **Un tramo cae donde dice su hora**, como en la escaleta: el endpoint lo
>   coloca y llama a `reorder_travel_stages` solo si el orden cambia. Sin
>   hora, se queda donde está. No hay reordenar a mano.
> - **El estilo de la lista sale de `RunningOrder` a `styles/hours.css`** y lo
>   comparten los dos; el tramo solo añade su rejilla de ruta.
> **v2, tras la revisión de Marco (2026-10-10):**
> - **Zona por extremo del tramo**: migración aditiva
>   `20261010160000_travel_stage_zones` (`depart_tz`/`arrive_tz`, IANA,
>   nullable = la del espacio; las RPC create/update las aceptan y rechazan
>   una zona desconocida con 22023). Rollback en
>   `build/runbooks/rollback-20261010-travel-stage-zones.sql`, probado en la
>   Supabase local (ida, vuelta con funciones idénticas byte a byte, ida).
>   RLS: `tests/rls/travel-stage-zones.test.ts` (5 casos, en `playwright`).
>   **No aplicada en ninguna base hosted**: sigue el gate de § 34.
> - Cada hora se escribe y se lee en la zona de su extremo; la zona se dice
>   bajo la hora solo si no es la del espacio (`→ London`). El tramo nuevo
>   sale en la zona en que llegó el anterior y llega en la que nombra su
>   ciudad (tabla corta + nombres IANA, sin servicio externo); el formulario
>   muestra la sugerencia y acepta cualquier zona IANA.
> - La tira del día dibuja cada tramo como su propia barra, en el reloj del
>   lector. «TO»/«FROM» de la card van al pase de idioma; países, no por ahora.
>
> **v3 (2026-10-10): la zona se SABE, no se adivina.** Fuera la tabla corta
> de ciudades. Cada ciudad de un tramo ofrece candidatos con país y zona
> desde un índice offline que sirve el Worker (`/api/places`, sobre
> `static/data/places.json`, 6,2 MB / 2 MB gzip): GeoNames `cities5000`
> (CC BY 4.0, con su crédito en la lista y en `static/data/ATTRIBUTION.txt`)
> y los aeropuertos con IATA de `airportsdata` (MIT). Se regenera con
> `scripts/build-places.mjs`. Lo ambiguo se pregunta («Valencia»: España,
> Venezuela…); los que comparten país y zona se funden en uno. Sin elegir,
> el extremo va en la hora del espacio y se dice bajo el campo. El país
> elegido se guarda en `from_country`/`to_country`, que ya existían: sin
> schema nuevo. Un lugar fuera del índice puede llevar su zona a mano en el
> formulario de edición. Ninguna ciudad sale hacia un tercero.
>
> **v4 (2026-10-10): pueblos pequeños.** El índice es GeoNames `cities500`
> para el mundo más TODOS los lugares poblados (clase P, sin históricos ni
> barrios) de ES FR PT IT AD BE NL LU CH DE GB IE: 518.779 lugares. Partido
> por prefijo del nombre (2 letras, 3 o más si el trozo pasa de 200 KB) en
> `static/data/places/`: 2.856 ficheros, 37 MB crudo / 10,5 MB gzip, ningún
> fichero de más de 200 KB. Una búsqueda lee un trozo: en frío, mediana
> 0,3 ms (máx. 6,5 ms con los aeropuertos); en caliente, 0,06 ms. Medido en
> Node; en un Worker desplegado, no. Lo ambiguo deja sitio a cada zona antes
> de rellenar con más lugares de la misma.
>
> **v5 (2026-10-10): salas y hoteles.** Un extremo puede ser una sala del
> espacio (primera en la lista, por nombre; zona = `venue.timezone`, si no
> la de su ciudad si el índice da una sola, si no la del espacio, dicho), un
> lugar del índice, o un hotel (pueblo elegido para la zona + nombre en
> `*_place`). La sala de la función del día se ofrece como destino del tramo
> nuevo hasta que un tramo llega a ella. Schema: `from_venue_id`/`to_venue_id`
> en la MISMA migración, renombrada `20261010160000_travel_stage_ends`
> (rollback `rollback-20261010-travel-stage-ends.sql`, probado en local;
> RLS `tests/rls/travel-stage-ends.test.ts`, 8 casos).
>
> **v6 (2026-10-10): el índice va a R2, no al repo.** `scripts/build-places.mjs`
> lo genera en `.cache/places/` (ignorada) y `scripts/upload-places.sh` lo
> sube al bucket MEDIA (`zerotour-media`) bajo `places/v1/`, con la atribución;
> `/api/places` lee de ahí con caché en memoria del isolate, y en `vite dev`
> (R2 vacío del proxy) lee de disco, solo en dev. **Pendiente en la
> integración:** subir el índice a R2 con OK de Marco, y antes reconstruirlo
> (las fuentes de GeoNames y airportsdata, citadas en el script). Las salas
> de un pueblo salen justo debajo de él; las que coinciden por nombre, arriba.

> **Estado 2026-09-26.** Marco respondió las tres preguntas: aprueba el
> modelo, rama `feat/travel-stages`, ensayo en `zerotour-staging`. P1 (schema) está
> escrita en esa rama, que ya está en `origin`, y no aplicada en ninguna base
> hosted. Verificada solo en la base local. Sus decisiones de implementación
> son ADR-097, en la misma rama. **Ensayo en staging VERDE, 2026-09-27**
> (run 36297834709): base reconstruida desde cero con la migración, RLS
> **179/179** con los 10 casos de `travel-stage.test.ts`, build y smoke. El
> primer intento (run 36297342639) destapó § 39, ya cerrada. Lo que la separa
> de producción: el `inspect` que § 34 exige porque la migración hace DROP de
> `create_date` (y comparar con el rollback, que se capturó de la base local),
> y después backup, plan y apply.
>
> **Antes (2026-09-25):** parado desde el 2026-07-23, a la espera de las tres
> respuestas de Marco (abajo).
>
> **Sesión 2026-07-23. Modelo DECIDIDO (ADR-089), NADA de schema construido.**
> Empezó como retoque visual de las cards del mes y creció hasta un modelo de
> viaje nuevo. "Modelo primero" (Marco): primero el schema, los documentos
> después.

18. [ ] **Travel v2 — origen → destino + tramos multimodales (ADR-089).**
    El viaje hoy es *una ciudad + `travel_direction`*; `travelText` solo puede
    decir `→ Sevilla`. Marco quiere **origen y destino** explícitos y **etapas**
    (avión → taxi → metro), y **cada tramo con documentos** (billete PDF subible/
    descargable). Eligió en frío la **tabla completa** + 9 modos. Todo el diseño
    está en **ADR-089** (`_decisions.md`).

    **Secuencia:**
    - **P1 (siguiente, por escribir):** migración — enum `transport_mode`
      (`plane·train·bus·car·taxi·metro·walk·ferry·other`); columnas
      `origin_city/country` + `destination_city/country` en `date`; tabla
      `travel_stage` (1:N, opcional): `position, mode, from_*/to_* (city/country/
      place), depart_at, arrive_at, reference, notes`. Seguridad = **clon de
      `bolo`/`date`**: RLS FORCE, escritura solo por RPCs SECURITY DEFINER
      (`create/update/delete_travel_stage`, gate `edit:performance`), FK
      `date_id→date ON DELETE CASCADE`, triggers `set_updated_at`+`write_audit`.
      Extremos de `date` → **extender** `create_date`/`update_date`/
      `create_date_series` (DROP+CREATE por firma). Luego regen `db-types.ts` +
      tests RLS. Molde exacto a copiar: `supabase/migrations/20260722102000_money_v3_bolo.sql`.
    - **P2:** card muestra `Barcelona → Sevilla` en `MonthGrid` (`travelText`,
      fallback a `city`/dirección). Actualizar la data demo (abajo) con extremos.
    - **P3:** editor de tramos en el diálogo/detalle de fecha. Se apoya en la
      tarea 15 (editar fecha desde la UI), que **ya existe**:
      `EditDateDialog.svelte`, desplegada con E2E verde el 2026-07-30 (§ 15).
      Esta línea decía «que NO EXISTE aún»; corregido el 2026-09-25.
    - **Diferido (P3+):** **documentos por tramo** → requieren el **primer
      pipeline de archivos R2** de Zerø Tour (`MEDIA` está declarado pero SIN uso;
      materials y `expense.receipt_url` solo guardan una URL ya formada). Es
      fundacional y reutilizable (riders, recibos). Tabla `travel_stage_document`.
      También diferidos: road sheet e ICS de los tramos.

    **Deuda anotada:** `travel_direction` (outbound/return/leg) **se queda** porque
    alimenta `awayBands()` (ADR-078 §6); reconciliar dirección↔extremos = después.

    **CONTESTADO por Marco el 2026-09-26: sí al modelo, rama, staging.** Las
    preguntas, tal como se hicieron:
    1. ¿Aprueba el modelo del ADR-089? (mantener `travel_direction`; gate
       `edit:performance`; extender `create_date`/`update_date`).
    2. ¿La migración va en una rama nueva `feat/travel-stages`, o solo se dejan
       los ficheros sin crear rama? (El motivo original de la pregunta, cambios
       sin commitear en `AgendaList`, `planner/+page` e i18n, ya no existe: el
       árbol está limpio.)
    3. ¿Aplicar a `zerotour-staging` tras escribirla, o solo dejar el fichero para
       revisarlo antes de tocar ninguna base? *Dato para contestar, no
       respuesta:* desde § 34, una migración con DROP cuenta como destructiva
       y pide staging e `inspect`, y P1 hace DROP+CREATE de `create_date`/
       `update_date`/`create_date_series` por firma. Y staging sigue pausado.

    **Ya hecho esta sesión (CSS de las cards, cerrado):** unificación en
    `MonthGrid.svelte` — todas las opciones (hold/proposed, bolo y date)
    comparten una sola regla por `data-family` (fondo + borde dasheado +
    textura); el **bolo confirmado** conserva su forma propia (tinte+lift+
    redondeo); `proposed` unificado a `text-faint`; el **viaje** foldeado al
    contenedor compartido (data-family + sin `border:none`/`transparent`).
    `svelte-check` 0/0. **Ya commiteado por Marco como `c4f2e3a`** en
    `feat/money-v3-build`.

    **Data demo en `lqlyorlccnniybezugme` (producción; nota histórica de julio, no instrucción para desarrollo local):**
    8 cards de muestra en el proyecto **MaMeMi** (workspace MüK Cia,
    `019da78d-a016-741b-a263-6987b00969c4`), julio 2026, tag
    `custom_fields.demo_batch='cards-20260723'`. Sirven para VER las cards; **NO
    tienen origen/destino** (el modelo aún no existe). **Limpieza:**
    `delete from date where custom_fields->>'demo_batch'='cards-20260723';`
    `delete from performance where custom_fields->>'demo_batch'='cards-20260723';`

## Bloqueado — comms + acceso (ADR-082/083/085)

> **El modelo está cerrado; la implementación no puede empezar.** El canon está
> **aquí, en `main`** desde el 2026-07-20: ADR-082/083/085 en `_decisions.md`,
> las dos escaleras y la faceta como primitivo en `build/structure-model.md`, el
> digest del grill en `_notes/spec-access-comms-decisions.md` y el review de 32
> hallazgos en `_notes/review-comms-migration-2026-07-20.md`. **No hay que
> rehacer el pensamiento.**
>
> Fuera de `main`, en la rama `feat/comms-threads`, queda solo el material de
> construcción: la migración de 604 líneas **sin aplicar** y los 7 prototipos de
> `app design/`. De código de aplicación no hay nada en ningún sitio — ni una
> ruta, ni un componente, ni un endpoint.
>
> Verificado contra producción el 2026-07-20, no reconstruido de documentos.

- [ ] **BLOQUEANTE 1 — el `invitat` no tiene forma de autenticarse, y es más
  grave de lo que se escribió.** El schema **puede guardar** un invitado
  (`membership.user_id IS NULL` + `ends_at`) y **nada puede dejarle leer**.
  `workspace_invitation`, que `main` construyó después, **no lo resuelve**: exige
  login por tres cerrojos independientes — el `GRANT` excluye `anon`, las RPC
  hacen `JOIN auth.users ON au.id = auth.uid()`, y además exigen
  `email_confirmed_at IS NOT NULL` con el email coincidiendo. **Lo que no se
  había dicho**: el invitat **escribe**, y hoy en Zerø Tour no existe ni un solo
  camino de escritura alcanzable por `anon`. Los dos precedentes de la casa
  (`roadsheet_share`, `calendar_share`) son lectura de una vía que devuelve jsonb
  curado — la proyección *es* la redacción. Esto no es un detalle de etapa 2: es
  abrir la primera escritura anónima en un sistema cuyo modelo de autorización
  entero descansa sobre `auth.uid()`. Si se hace, el patrón a copiar es el de
  `workspace_invitation` (token **hasheado** sha256 + `expires_at` + revocación),
  no el de los shares, que guardan el token **en claro y sin caducidad**.

- [ ] **Hallazgos del review que siguen abiertos** —
  `_notes/review-comms-migration-2026-07-20.md`. Los 4 conocidos:
  `membership_select` publica la matriz de permisos entera del espacio · el
  backfill aplana roles a `equip`/`direccio` con presets sin grants · nada obliga
  la tabla faceta×nivel en escritura · `message.workspace_id` no está atado al
  del hilo. **Y `main` ya resolvió el patrón del primero**: estrechó
  `workspace_membership_select` a `user_id = auth.uid() OR is_workspace_admin()`,
  así que la política de la rama nace incoherente con la casa. Abiertos además:
  los índices `coalesce(user_id, person_id)` permiten fila de invitado y de
  operador para el mismo humano; falta `guard_immutable_workspace_id` en
  `membership`/`thread`/`message`, contra el patrón de las 13 tablas que lo
  llevan; y comentarios obsoletos que citan un objeto `thread_general` que no
  existe en el fichero.

- [ ] **ADR pendiente: comms sube a la lente Conversations.** Decidido en
  conversación 2026-07-20, sin escribir. Una puerta, **dos proyecciones** (patrón
  ADR-076): *amb qui parles* (difusión, por contraparte, con estado) y *de què es
  parla* (interno, por contenedor, por facetas). Ninguna secundaria. **No
  fusionar las entidades** — 1:1 con estado vs N:N sin estado; lo que unifica es
  la lente, no la tabla.

- [x] Marco: hecho (2026-10-11, tras arreglar «Illegal invocation» en `aec8da6`) — **Conectar tu Gmail en Ajustes → Buzones y comprobar que entran los correos con un contacto** (primer uso real; en producción desde el 2026-10-11, `6c4cd0a`, modo prueba de Google). **Comms, carril 1: difusión con el buzón sincronizado (ADR-099, 2026-10-11): construido y desplegado (`6c4cd0a`); falta el estreno con un buzón real.** Primero una maqueta para Marco
  (conversación con correos, llamadas y notas juntos; el registro de ADR-098 es provisional hasta que lo vea). Después,
  conversación con dos vistas conmutables (registro con el hilo del equipo al lado, o todo en un hilo; Marco, 2026-10-11),
  conexión de buzón personal y común (Google, Microsoft, IMAP/SMTP), solo correos con contactos de Zerø Tour, envío por el
  buzón conectado y conversaciones privadas.
  - [ ] **Comms: repaso a fondo del primer panel de la maqueta, «Conversación»** (drop 11-10). Está en `claude/comms-mock` (`/app/prototype/comms`), no en producción. Un agente audita qué datos debería mostrar (contrastado con ADR-098/099) y propone un diseño más cuidado con capturas antes de tocar código; Marco elige y después se construye. **Hecho (2026-10-11):** dirección A montada en `claude/comms-conversation-review` (`c1c347f`), informe en `research/product/2026-10-11-comms-conversacion-repaso.md` de esa rama.
    - [x] Decidido (Marco, 2026-10-11, ADR-102): dirección A, y la conversación es con la sala.
  - [x] **Comms: la conversación pasa a ser con la sala (ADR-102).** **Fase 4 (contract) en producción (2026-10-13): Worker `70660bb`, migración `20261013100000_conversation_with_organization_contract` (run 38354412402) tras staging reconstruido (run 38353192779), backup (run 38353302614) y plan; RLS 304/312 y E2E 64/66 contra producción; los dos rojos, specs que esperaban la persona en el primer enlace de la fila, corregidos y en verde.** Desviaciones en el plan, § Fase 4. **Fase 2 desplegada (2026-10-11, `be17af8`; migraciones 800000, 820000 y 810000): alta, lecturas, contactos en pantalla, correo con la regla del hilo. Arreglo del revive desplegado (`ed7d34d`, migración 900000; RLS 291/299). El historial que no mostraba lo recién apuntado, arreglado (`c5fdaac`); E2E 66/66.** **Fase 2b desplegada (2026-10-13, `816707f`; migración `20261012200000_invoice_payer_organization`, run 38345652787; RLS 303/311, E2E 66/66): el pagador es la organización, con sus datos fiscales.** **Fase 1 (expand) aplicada en producción (2026-10-11, run 38158709680; RLS 278/279 y E2E 65/65):** `20261011600000_conversation_organization_expand`, rollback en `build/runbooks/`. Puerta en local (RLS 275, check 0/0, unit 805) y revisión con ojos frescos con `inspect` del catálogo de producción: sin deriva, nada bloquea. Para la fase 2: cerrar la escritura directa de `conversation.organization_id` por PostgREST (grant por columnas), pasar siempre `p_since` a `set_conversation_contact`, y el `role` de más de 200 caracteres. **Adelantado de la 2b (Marco, 2026-10-11):** `list_money_payers` y `create_invoice_from_bolo` ya no enseñan ni copian el pagador de una conversación privada ajena (`20261011700000_money_payers_private`, run 38159654243, RLS 280/281). Para la fase 2: revisar `mail_contact_addresses` con conversaciones privadas. **Plan escrito (2026-10-11):** `build/plans/2026-10-11-conversation-with-venue.md` en `claude/conversation-venue-plan` (`82266d8`), cuatro fases (expand con relleno y trigger, lecturas y correo, contactos en pantalla, contract). En `muk-cia` las 154 tienen organización, una por persona: no hay fusiones.
    - [x] **Fusionados (Marco, 2026-10-13), en producción por SQL en una transacción con comprobaciones: Luisa Cuttini es contacto de Circuito Claps y Manuel J. González de la Feria de Ciudad Rodrigo; las dos conversaciones y organizaciones sobrantes, borradas en blando.** Antes: Marco: decidir — **Duplicados de organización en `muk-cia` antes del contract** (producción, SELECT del 2026-10-13). Fusionar dos parejas, ninguna con historial ni bolos: las dos «Feria de Teatro de Castilla y León (Ciudad Rodrigo)» (Manuel J. González pasa de contacto a la otra) y «Luisa Cuttini», que es una persona de Circuito Claps (pasa de contacto a «Circuito Claps»). Separadas, por ser programas distintos de la misma institución: `bcn.cat` (Centre Cívic Sant Andreu, Grec, ICUB, MAC Mercè), `diba.cat` (Anem al Teatre, Oficina de Difusió), `l-h.cat` (Arts Escèniques, Biblioteques), `viqual.cat` (Festival de Viladecans, Plataforma d'Arts de Carrer).
    - [x] Decidido (Marco, 2026-10-11, ADR-102 añadido): las recomendadas, salvo el pagador, que es la organización, y los correos de un contacto que se fue, que entran también si siguen un hilo de la conversación.
- [x] **La pantalla principal de cada sección funciona como dashboard** (chat 15-10): Desk, Planner, Conversations y Cuentas abren con lo que importa de su dominio (qué pide atención, qué viene, qué ha cambiado), no con una lista o un calendario a pelo. Decidido en ADR-117 (2026-10-16); los cuatro en producción el 2026-10-17 (`3864239`). **Cerrado el pendiente ADR-133 el 02-12** (migración `20261202150000_bolo_status_change.sql`, `GET /api/money/bolos/changes`, `DeskChanged.svelte` y `BoloRecord.svelte`): las transiciones de estado de bolos se registran por trigger y aparecen en Hoy › «Ha cambiado» y en la historia de la ficha del bolo.
- [ ] **Microsoft (Outlook) aparcado hasta que una compañía lo pida (Marco, 2026-10-11).** Una cuenta personal ya no puede registrar apps sin directorio: hará falta darse de alta en Azure (crea el directorio) y después registrar la app por Chrome. La capa de proveedor se construye para que sea solo otro adaptador.
- [ ] **Google: verificación de la app y auditoría CASA antes de pasar de 100 usuarios** (permisos restringidos de Gmail; coste de cientos a miles de dólares al año según las fuentes, por confirmar). Mientras, modo prueba (Marco, 2026-10-11).
- [x] **Comms 2: un invitado con Equip puede invitar a otros con Equip** (regla del techo, ADR-100 § 3, ADR-142 § 7). Ya en producción desde el 22-10-2026 (`create_bolo_invitation` y `bolo_access` usan `private.can_grant_preset` sin distinguir `guest`); cubierto explícitamente con test RLS en `apps/web/tests/rls/bolo-membership.test.ts` el 01-12. El correo de invitación no existe: se copia el enlace.
- [ ] **Correo con el dominio propio de cada compañía (Marco, 2026-10-11), en tres conectores:**
  1. Google Workspace / Microsoft 365 por OAuth (el carril 1; con dominio propio funciona igual).
  2. **IMAP/SMTP** para el resto (hosting propio, IONOS, cPanel…): lee por IMAP y envía por su SMTP, con contraseña
     de aplicación cifrada en Zerø Tour. Siguiente conector tras Google. Riesgo a probar: IMAP desde Cloudflare Workers.
  3. **Envío propio de Zerø Tour en bloque** (Amazon SES, un tenant por compañía; ADR-109) con el dominio de la compañía verificado por SPF/DKIM,
     para campañas. **Llega pronto, Marco lo quiere en breve.** Antes: entregabilidad, cómo vuelven las respuestas a
     Zerø Tour y al buzón de la compañía, bajas, y la LSSI (consentimiento previo también entre empresas; pregunta abierta al
     abogado).
     - [ ] **Editor de mailing visual para las campañas, del nivel de Brevo** (drop 11-10): bloques arrastrables (texto, imagen, botón, dossier o vídeo de la obra), plantillas por compañía con su marca, vista previa en móvil y escritorio, y personalización con los datos del contacto y de la sala. Proveedor decidido (ADR-109): va después del envío.
  - [ ] **Envío en bloque: lo que quedó fuera de la fase 3** (ADR-115): ~~el modo selección en el módulo Conversations de una línea~~ (hecho el 01-12 en `line/ConversationsModule.svelte`, con `line_id` en `POST /api/mailout`); ~~elegir el buzón de respuestas en la pantalla del envío~~ (hecho el 01-12 en `mailout/[id]/+page.svelte`, `PATCH /api/mailout/[id]` y `loadDetail`, `CACHE_SCHEMA` 58); queda solo la nota de futuro: `kit.csrf.checkOrigin` está deprecado (si SvelteKit lo quita, la baja de un clic pasa a `worker-entry.js`).
  - [ ] Deuda: los tests del envío en bloque dejan sus envíos en `playwright` (83 el 2026-10-15); no hay RPC para borrarlos.
  - [ ] **Envío en bloque, fase 4 (eventos reales y salida del sandbox)**: espera a la cuenta de AWS (ADR-111). Incluye la pausa por tenant (`paused`).
  - [ ] **Envío en bloque desde la cuenta de Google de la compañía, si lo prefiere** (chat 15-10): otro adaptador de envío junto al de Zerø Tour, por la API de Gmail con el buzón ya conectado. Uno a uno, con su firma y su baja; sale de su enviados y las respuestas vuelven por la sincronización. A decidir en el plan: tope diario (Gmail ~500, Workspace ~2.000), permiso `gmail.send` en la verificación de Google, y si convive con el dominio propio o lo sustituye. Sin estimar.
  - [ ] **Cuenta de AWS para el envío en bloque** (plan § 5, pasos 1 a 3): no por ahora (Marco, 2026-10-15, ADR-111). Hace falta antes del primer envío real.
## Después de money v3 — contenedores (bloque 5)

12. [ ] **Revisión diseño+datos — contenedores.** Portada de workspace, project
    detail, line detail y siete módulos; cerrar identidad fiscal y qué datos son
    obligatorios antes de ampliar UI.

13. [ ] **Revisión diseño+datos — fichas y transversales.** Performance, road
    sheet, conversation, person, settings, diálogos; loading/error/empty/offline,
    mobile, light/dark y accesibilidad.

## Producto — después

- [x] 147 Sistema de diseño propio y temas (cerrado el 01-12 junto con la 192: cinco temas solo por tokens —Estándar, Blanco y negro, Punk, Escena y A tu color— y `tokens-guard.test.ts` en verde).
- [x] 148 La ficha de día como vista del Planner (decidido por Marco el 02-12, ADR-323; cerrado el 02-12 en `AgendaList.svelte`): en móvil (`<= 47.999rem`), cada día de la Agenda toma el diseño de ficha de día de «Lo que viene» (número grande en serif, día de la semana + mes corto al lado y las filas apiladas dentro de una tarjeta limpia), sin añadir una cuarta pestaña en el Planificador.

- [x] **Segundo nivel y calma (ADR-139)**: las cinco fases, seguimientos y pulido de diálogo en oscuro/móvil y alturas uniformes (`--dialog-paper`, `--dialog-edge`, pie móvil en `base.css`, `:where(input, select)`) en producción.
- [x] **Una conversación con etiquetas y tres capas de estado (ADR-138)**: E1, E2 y subida de límite a `CONVERSATIONS_WHOLE = 500` en `waiting-feeds.ts` en producción.
- [ ] **Ayuda: la lista de arranque (B), para la beta** (`build/coordination/onboarding/investigacion.md`). Las capas de ayuda en el sitio (A) están en producción desde el 19-10.
- [ ] **Arreglos de la revisión de Desk, Conversations y Cuentas (18-10)** (`build/coordination/review-{desk,conversations,books}/`, fuera de git). Marco (18-10): el directorio de salas y contactos pide permiso de conversaciones y una sala o contacto que solo existe por una conversación privada hereda su privacidad; un cobro se ata a la factura emitida si la hay y propone lo pendiente con IVA; una proforma de un trato sin confirmar no cuenta en «Por cobrar». Marco (18-10): todo lo recomendado en los diez informes, de todas las gravedades. Privacidad, Cuentas, Conversations y Desk en producción el 2026-10-18; Desk y una pasada de coherencia (títulos de bloque, error y carga iguales) al final.
- [ ] **Planner: lo que la revisión del 18-10 dejó fuera** (ADR-122, 123): país en Mes y Temporada (decisión de `Slip`), señal de «hay más» en el borde del Tablero (choca con su ley de bordes), umbral de distancia del «¿viaje?» (pide coordenadas), orden de foco del «⌘K» del rail (shell). Los cuatro E2E que fallan en local (`date-edit`, `note-margin`, `performance-write`, ley del diario) se comprueban contra producción.

- [ ] **Directorio global de salas: lo que sigue a la fase 1** (la fase 1 está en producción desde el 2026-10-10, ver CHANGELOG; aquí quedan las decisiones para las fases siguientes). **Directorio global de salas desde bases públicas (Marco, 10-10).** Que una
  compañía no tenga que crear cada sala a mano: un directorio global de solo
  lectura del que «adopta» una sala a su `venue`. Investigación y recomendación en
  `research/product/21-venue-directory-sources.md` (fase 1: Basilic + Equipaments
  de Catalunya + Wikidata; OSM fuera salvo capa ODbL publicable).
  (espera: seis decisiones de Marco del informe, tareas)
  **Decidido por Marco (10-10):** (1) entran las salas polivalentes, casas de
  cultura y ateneos, no solo teatros; (2) se puede publicar una capa ODbL de OSM
  si no cuesta dinero; (4) la ficha global lleva los contactos de la sala:
  email, teléfono y nombres de contacto, siempre dentro de la ley; (5) ahora
  toda España y Francia, y Europa entera en cuanto se abra la app.
  **Lo mismo quiere Marco para programadores:** una base común global de
  programadores, dentro de la ley.
  **Corregir la ficha global y salas nuevas desde las compañías — FASE 2 HECHA (02-12, migración `20261202170000_venue_directory_proposals.sql`, `/api/venue-directory/proposals/*`, `DirectoryPicker.svelte` y `tests/rls/venue-directory-proposals.test.ts`):** fuente `community`, tablas `venue_directory_proposal`, `venue_directory_proposal_vote` y `venue_directory_revision`, propuesta de correcciones o salas nuevas con fuente obligatoria, validación entre compañías distintas (se aplica automáticamente al alcanzar 2 confirmaciones externas —3 compañías en altas— guardando historial `before_data`/`after_data` sin pisar nunca en silencio). Queda solo el futuro de datos personales / programadores (ADR-108).
- [ ] **Datos personales en el directorio: diseño A (Marco, 2026-10-14, ADR-108).** La ficha global de una sala lleva solo contactos genéricos de la entidad; una persona aparece solo si ella misma se da de alta o reclama su ficha verificando con el email de su dominio, elige qué se ve y acepta recibir propuestas (y por qué canal). Sin abogado por ahora. Detalle y cuidados (invitar por el email genérico de la sala, no a la persona): `research/product/22-venue-directory-personal-data-legal.md § 9`. Desbloquea la parte de personas del «Directorio global de salas». Plan antes de código.
- [ ] Aparcado por Marco hasta nueva orden (2026-11-05). **Revisar y enviar los dos borradores de Mail (cuenta Google)** a la Red Española de Teatros (`redteatros@redescena.net`) y a DGArtes (`geral@dgartes.pt`, en portugués, pidiendo la Rede de Teatros e Cineteatros Portugueses). Creados el 2026-10-10. Antes: escribir a la Red Española de Teatros y a DGArtes
  para pedir sus listados como dato (Marco, 10-10: lo quiere pensar).

- [ ] **Marketing: que la gente se dé de alta en Zerø Tour (Marco, 2026-10-11, ADR-101).** Cómo se consiguen las altas
  está por pensar (Marco, 2026-10-11: pedir a las instituciones que inviten a sus programadores no es el momento ni la
  manera; los borradores a la Red y a DGArtes piden solo los listados de salas).
- [ ] **Suites inestables (2026-10-11; causa probable vista el 2026-10-13: `hookTimeout` de 10 s en la RLS, que corta hooks lentos y deja estado; a 60 s en `f5900a9`, se cierra al integrar el contract):** `permissions-facets.test.ts` («el admin configura las facetas…») falla a
  veces en la RLS completa y pasa solo. La hipótesis de ficheros en paralelo no vale: la suite RLS ya corre con
  `fileParallelism: false`. Suelto pasa 3/3 (2026-10-13) y no quedó el mensaje del fallo: si vuelve, guardar la salida; y 4 leyes de
  `planner-laws.spec.ts` fallaron en una pasada E2E de 6,8 min con la red a tirones y pasaron 23/23 solas.
- [x] **Poll de fechas candidatas (à la Doodle/When2meet, integrado)** (decidido por Marco el 02-12, ADR-323; cerrado el 02-12 con migración `20261202160000_date_poll.sql`, `/api/polls/*`, `/api/public/poll/[token]/*`, `/public/poll/[token]` y `DatePollsDialog.svelte` en el Planificador): permite proponer de 2 a 20 fechas candidatas, votar Sí/Quizá/No como miembro interno (cruzando días ocupados en el Planificador) o mediante enlace público firmado revocable sin cuenta (token SHA-256, caducidad, tope por IP/token y máximo 60 invitados por sondeo), detectar consenso («Todos pueden» / «Parcial») y confirmar la fecha ganadora creando atómicamente una `date` confirmada en el Planificador.
- [ ] **WhatsApp por escalones.** Share-to-Zerø Tour/manual asistido → número/bot →
  Business API para cuentas elegibles; nunca scraping de WhatsApp Web.
- [x] **Road mode mobile/offline.** Paquete de próximos bolos, road sheets y billetes en bolsillo con frescura visible (`query-cache.ts`, `pocket.svelte.ts`, `PocketLine.svelte`) + **cola local de escritura limitada** (cerrado el 02-12 en `offline/write-queue.ts`, `offline/write-queue.svelte.ts`, `+layout.svelte`, `CreateNoteDialog.svelte`, `RoadsheetLate.svelte` y `today/+page.svelte`: encola notas rápidas, notas del diálogo, marcar tareas y avisos «Llego tarde» en IndexedDB `write_queue` sin guardar tokens, reenvía en orden FIFO al volver la red con botón «Enviar ahora» y se limpia atómicamente al cerrar sesión).
- [ ] **AI data-readiness y guardarraíles.** Source, ownership, consent,
  confidence, freshness y visibilidad; aprobación, idempotencia, audit log y
  compensación para cada acción.
- [ ] **Polish de beta.** Mobile completo, ~~GDPR export~~ (cerrado el 02-12: `GET /api/me/export` bajo RLS con limpieza defensiva de claves sensibles en `gdpr-export.ts` y botón «Descargar mis datos (GDPR)» en Ajustes › Perfil), accesibilidad WCAG, notificaciones y ratificación visual/naming con usuarios externos.

- [x] **Velocidad: RLS evalúa `has_permission` una vez por fila** (cerrado el 01-12: `conversation_select` en `20261101110000`, `mailout_select` en `20261120230000`, y las 16 políticas restantes calientes de Planificador, Hoy, Cuentas y Conversaciones —`bolo`, `invoice`, `payment`, `performance`, `date`, `line`, `cast_member`, `commitment_person`, `schedule_slot`, `stay`, `travel_stage`, `travel_stop`, `travel_ticket`, `roadsheet_late_notice`, `project_rider_version` y `conversation_update`— migradas a InitPlan con `accessible_project_ids` en `20261202120000_person_rpc_readable_and_rls_initplan.sql`).
- [x] **Realtime: el token del socket se congela a la hora** (cerrado el 01-12 en `apps/web/src/lib/realtime/client.ts` + `client.test.ts`): sustituido `client.setAuth(token)` por `client.setAuth()` sin argumentos para mantener el modo callback de `accessToken` en cada latido y reconexión.
- [x] **Velocidad, primera carga en frío** (cerrado el 01-12 tras verificar el árbol y el manifest de cliente): los 4 diccionarios i18n (`ca/es/en/fr.json`) salen en chunks dinámicos separados (el navegador solo baja el idioma activo), el service worker precachea solo iconos, manifest y `theme-init.js` (desde el 19-11 en `vite.config.ts`), las fuentes de Google se inyectan de forma no bloqueante en `theme-init.js` y se cachean en el SW (desde el 20-11), y `load-budget.test.ts` protege el tope en cada despliegue.

- [ ] **Modo «Ahora», después de la v1** (ADR-146, v1 en producción el 30-10): hotel y aparcamiento estructurados, billetes y rider en PDF, «qué ha cambiado», ~~escribir sin red~~ (cola local FIFO en IndexedDB cerrada el 02-12), ~~aviso 30 min antes de la llamada~~ (hecho el 02-12 en `ahora.ts` y `DeskDay.svelte`, ADR-323: aviso `preCallAlert` 1–30 min antes de la próxima parada/llamada en el hueco único de prisa de la tarjeta de Hoy + notificación local deduplicada si ya está concedida). Re-evaluar dónde va el botón en el móvil tras usarlo en gira.

- [ ] **Sincronizar con Google Calendar y Apple Calendar, cada persona con su cuenta** (Marco, 2026-11-20 ADR-240; plan aprobado el 2026-11-22 «Sí a todo», ADR-241). Seis fases en serie:
  - [x] **Fase 0 (prueba técnica CalDAV iCloud en `workerd`):** verificada el 22-11-2026 contra iCloud real (`scripts/caldav-probe/`). Resultados: (1) `workerd` rechaza `MKCALENDAR`, pero **iCloud acepta `MKCOL` extendido (RFC 5689)** (`201 Created`) directamente por `fetch()`; (2) `PROPFIND`, `PUT` (con `TZID` y `VALARM`), `REPORT sync-collection` y `DELETE` funcionan todos nativos en Workers; (3) iCloud devuelve y avanza `sync-token` (`207 OK`), aunque con posible codificación/latencia en `href` → usar `decodeURIComponent(href)` y mantener respaldo por `ETag` (`PROPFIND` Depth: 1). Pendientes administrativos fuera de código: pedir OAuth piloto a Apple y revisar categoría de scopes en Google Cloud Console.
  - [x] **Fase 1 («Mi calendario» por suscripción `.ics` cruzando espacios):** en producción (`e7f610bf`, migración `20261122100000`, PR #61, RLS verde).
  - [x] **Fases 2 a 5 (Apple CalDAV + ocupado + propuestas en «Te espera» + Google Calendar API v3):** construidas en rama `claude/calendar-sync-f2-f5` (migración `20261122120000_calendar_sync.sql`, clave `CALENDAR_TOKEN_KEY` en Wrangler, adaptadores CalDAV y Google, motor compartido en los dos crons, ocupado en `/api/availability`, propuestas y pausa en «Te espera», `Ajustes › Calendario` unificado, `CACHE_SCHEMA` 40). Pendiente solo de los pasos administrativos externos (añadir redirect URI `/api/calendar/oauth/google/callback` y scopes de Calendar en Google Cloud Console; pedir OAuth piloto a Apple cuando proceda).
  - [ ] **Plan:** ADR de precios pone Google Calendar sync en STANDARD; sigue abierto (no bloquea mientras Zerø Tour no cobre).

## Deuda aceptada / observar en uso

- [x] **Retirar datos fiscales (`retire_fiscal_identity`)** (cerrado el 01-12, migración `20261202130000_retire_fiscal_identity.sql` + `DELETE /api/organizations/[id]/fiscal` + RLS en `person-rpc-readable-and-retire-fiscal.test.ts`): RPC SECURITY DEFINER que suelta punteros vivos (`workspace_organization`, `workspace`, `account`) y borra en blando sin tocar facturas emitidas.
- Tareas cuyo padre se soft-borra pueden quedar sin contexto en Desk.
- `update_workspace` directo por PostgREST permite a owner/admin saltar las
  validaciones de la API; no es una escalada de privilegios.
- `line.notes` y collab no exigen exactamente el mismo permiso fuera de la API.
- Invoices multilínea/PDF/serie, expiración de shares y
  timezone por ciudad siguen fuera de la profundidad actual.
- `logo_url` existe, pero no hay flujo de subida R2.
- Persona de test huérfana `019f2f03-f1f2-71a0-9e1f-9c8c9cf331c8`: invisible;
  purga opcional y exacta, nunca por patrón amplio.
- **44 facturas draft soft-borradas en `zzz-e2e-collab`**, desde el 2026-07-04.
  **No es un fallo**: todas tienen `deleted_at` puesto, o sea que el camino de
  *Discard* del test funciona y las descartó bien. Son residuo invisible, del
  mismo tipo que las ~90 `performance` soft-borradas de la misma fixture. Purga
  opcional (hard-delete de filas ya soft-borradas en un proyecto de test), nunca
  por patrón amplio.
  > Corrección 2026-07-20: una versión anterior de esta nota afirmaba que la
  > limpieza de `money.spec.ts` resolvía la fila equivocada y dejaba las drafts
  > **vivas**, y que eso causaba la acumulación. Era falso y no se comprobó
  > contra `deleted_at`. Lo único observado de verdad fue un `fee_amount`
  > quedado a 1234.56, que lo explica la ejecución que falló. El commit
  > `7edaedf` arrastra esa misma exageración en su mensaje.
- **`money.spec.ts` filtraba por un año desnudo — arreglado.** La fixture tiene
  **dos** bolos de 2031 (15 y 16 de enero, sembrados con 200 ms de diferencia),
  y el test los filtraba por `'2031'` con `.first()`, cuyo orden no es estable:
  tras el reload podía resolver a la fila sin fee y fallar. Corregido fijando el
  día exacto (`15 Jan 2031`) y resolviendo la fila UNA vez. Fragilidad real de
  localizador; no había bug de producto — el fee se persistió correctamente.
