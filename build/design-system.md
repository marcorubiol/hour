# Zerø Tour: reglas del sistema base

> Momento 1 de la tarea 147: las reglas de jerarquía y composición que salen del diseño de Hoy en el móvil (tareas 144,
> 145 y 146, cerrado por Marco el 2026-11-13) y que valen para toda la app. La decisión y lo que enmienda: ADR-202.
> Boceto final: https://claude.ai/artifact/7nR2kWXozyqZPQAPpDtgkV (fuente en `build/coordination/hoy-movil/`, fuera de
> git). Los valores viven en `apps/web/src/styles/tokens.css` y su guarda (`tokens-guard.test.ts`); este fichero dice
> roles, no valores.

Cada regla lleva su estado:
- **DECIDIDO**: Marco lo cerró (cita de `_tasks.md` o de un ADR).
- **PROPUESTO**: está en el boceto o en la cola, sin cerrar por Marco. No es regla todavía.
- **ABIERTO**: falta decidirlo; está en ADR-202 § Abierto.

## El criterio

Lo que Marco pidió y de donde sale todo lo demás (`_tasks.md` 146 y 147):

1. **Austera y minimalista.** El tema base es el más limpio.
2. **Para quien tiene déficit de atención:** una sola cosa que llama; la hora siempre a la vista.
3. **Las cosas no se ven todas igual.** El boceto de la 144 falló por eso: «toda la información se ve demasiado igual».

## Las reglas

### 1. Una sola superficie llena por pantalla. DECIDIDO

La pieza de lo de ahora es la única con fondo lleno. Nada más en la pantalla lleva relleno de ese peso.
- **Por qué:** una sola cosa que llama. Si dos piezas tienen fondo, ninguna manda.
- **Decisión:** Marco eligió la B de tres jerarquías (146): «el día es la única superficie llena de la pantalla».
- **Cómo es la superficie:** ni blanco ni negro puros. En claro, un índigo oscuro; en oscuro, una superficie más clara
  que el fondo, no una tarjeta blanca (146, pedido de Marco; boceto).

### 2. Tres alturas, y solo tres: llena, ficha, fondo. DECIDIDO

| Altura | Qué va | Cómo se dibuja | Tokens que ya existen |
|---|---|---|---|
| Llena | Lo de ahora: el día | Relleno de la superficie de foco, tinta propia | Ninguno: falta (ver § Tokens) |
| Ficha | Lo que viene | Papel elevado, raya fina, radio grande | `--bg-ultra-light`, `--border-color-light`, `--radius-l` |
| Fondo | Lo que espera | Sin caja, sobre la página; pastillas hundidas | `--bg`, `--bg-light` |

- **Por qué:** la altura dice la distancia en el tiempo. Lo de ahora pesa, lo de otros días es calendario, lo
  pendiente se lee cuando toca.
- **Decisión:** 146, la B: «lo que viene son fichas de calendario y lo que espera va sobre el fondo».

### 3. Una pantalla es una pila de bloques con nombre, en orden fijo. DECIDIDO

Ahora, lo que viene, lo que espera. Los bloques no cambian de sitio: si uno no está, los de debajo suben.
- **Por qué:** quien vuelve a la pantalla encuentra cada cosa donde la dejó; no hay que buscar.
- **Decisión:** 144 (a), tres bloques con nombre y en ese orden.
- Un bloque vacío no se pinta (ADR-145 § 1), con una excepción en la regla 4.

### 4. Hoy es siempre la pieza grande. DECIDIDO

Si hoy no hay nada, la pieza sigue en su sitio, hueca (sin relleno, con su contorno), lo dice y nombra lo siguiente,
aunque también esté en lo que viene.
- **Por qué:** el sitio de lo de ahora no se mueve; que esté vacío también es información.
- **Decisión:** 146, segunda tanda (b). El texto («Nothing today» o parecido) está ABIERTO.

### 5. La hora siempre a la vista, y relativamente grande. DECIDIDO

El reloj del marco es la cifra en letra display más grande fuera de la pieza llena. Hora y fecha son una pieza: la
cifra grande y, al lado, el día y la fecha en dos líneas. Sin la palabra «Hoy». Tocar el reloj lleva a Hoy y no abre
nada.
El día de la semana va en la letra del reloj, recta (la cursiva es duda, regla 18), y el día y el mes debajo en la voz
del margen; los dos puntos de la hora, un paso más tenues que las cifras (ADR-303).
- **Por qué:** para quien se dispersa, saber qué hora es sin buscarla es la primera ancla.
- **Decisión:** 146 (2), y en la cuarta tanda (a) «la pieza de hora y fecha sin la palabra Today vale»; reloj sin ▾
  ni hoja, DECIDIDO 13-11 noche.

### 6. La hora al tamaño de la cosa. DECIDIDO

En la pieza llena, qué y cuándo van al mismo tamaño, qué a la izquierda y la hora a la derecha. La cuenta atrás baja a
la segunda línea. Mientras haces algo, la hora grande es hasta cuándo («→ 17h») y debajo, cuánto queda.
- **Por qué:** la hora es la mitad del hecho, no un detalle; y una cuenta atrás grande mete prisa.
- **Decisión:** 146, pedido de Marco: «la hora al tamaño de la cosa, no solo la cuenta atrás».
- **Enmienda (ADR-207):** a la izquierda va de quién es, no qué es; la palabra baja a la segunda línea (regla 19).
- **Enmienda (ADR-310, Marco 30-11):** a la izquierda va la frase (regla 19), y la hora grande es siempre la del evento,
  también mientras haces algo: el «hasta 19h» va en la parada en la que estás, y debajo de la frase, cuánto falta para el
  evento o cuánto queda. Si falta la hora, en su sitio hay un hueco que se rellena ahí («◌ Salida --:--», que se toca entero; sin verbo desde el 30-11).
- **Enmienda (ADR-311, Marco 30-11):** una sola cuenta atrás por tarjeta: si la línea de arriba ya cuenta («Cena en 55
  min»), la de abajo no cuenta hasta el evento.
- **Enmienda (ADR-319, Marco 30-11):** una sola voz para el tiempo: la cuenta atrás va en la etiqueta de arriba, no en la
  segunda línea; si es la prisa de la pantalla, en ámbar y con un paso de peso («Salid en 20 min»). Ni pastilla ni
  «Salís a las…» debajo. La hoja dice la misma etiqueta que la tarjeta.

La marca de cabecera (`BrandMark`, ADR-347) es «/Tour» en Outfit Regular 400 con el tajo inicial a -45 deg en `--brand`; el simbolo de Zerø Tour es «Trayecto» (el arco de salto de bolo a bolo que se corta en el aire y el punto separado esperando en tierra), compartido entre `static/icon.svg` (sobre Pizarra Indigo `#2A2E7C`) y `SystemMark` (`.zmark`, sin caja, a `12 px` y `14 px`).

### 7. Las marcas: letras lo nuestro, caras la gente, dibujos las organizaciones. DECIDIDO (ADR-324, ADR-327 y ADR-330; antes S7, ADR-286)

**El sistema (Marco, 02-12, ADR-324).** Cuatro clases y ninguna se dibuja como otra:
- **Letras = lo nuestro.** El espectáculo es su ficha 5:3 en mono con su tinte (ADR-210). La compañía es una
  **tarima**: sus letras en la serif de titulares, en minúscula (`spaceName`), sobre una raya de tinta que corre bajo
  los espectáculos que lleva (`mc VR`); sola, lleva sus letras o una palabra («mc Todo»). La tarima sobresale de lo que
  lleva encima, nunca baja de 2 px y alinea todo por la línea base (serif, mono y sans); sus letras ocupan la medida de
  la ficha (1, 2 o 3 letras, la misma). Una línea es la ficha de su espectáculo con una casilla cuadrada pegada, el
  glifo de su tipo con un filete de su tono (`VR│→`). El bolo no tiene marca: lleva la del eje que falta.
  **El símbolo de la compañía** (ADR-327, opcional): si lo tiene, la tarima lo lleva en lugar de sus letras, un
  cuadrado de la altura de las letras pintado **en tinta** por su transparencia (PNG), nunca con sus colores; sin
  símbolo, las letras. Un logo de palabra no cabe (para eso, el logo de los correos).
- **Círculo = persona** (`Avatar`). Su foto (ADR-327: la tuya la subes tú en tu perfil; la de alguien de fuera la sube
  el espacio a mano desde su ficha, va a su dossier y nunca a la persona portable; o una que Zerø Tour encuentra en la web y
  el espacio elige, ADR-330: «Buscar su cara» enseña candidatas como propuestas de Zerø Tour, con la línea «Fotos encontradas
  en la web; elige solo si es esa persona», y ninguna se guarda sola); sin
  foto, la cara en calma (ojos cerrados, sin boca: no supone pelo,
  piel, edad ni género, y no mira). Nunca iniciales. Quien es de casa (tú, el equipo del espacio o de un bolo) lleva el
  **anillo de casa** (una ranura del papel y un aro de tinta al 60 %); la gente de fuera, sin anillo. Tú, además, el
  punto de presencia. Una organización «por libre» es una persona.
- **Cuadrado = organización de fuera** (`ChatMonogram`): gris, con el dibujo de su tipo (`organization.kind`: sala,
  festival, programadora, institución, agencia, otra compañía; sin tipo, la casa). Un dibujo por tipo, no por
  organización. Sin logos.
- **Sin caja = Zerø Tour:** `SystemMark` («Trayecto», ADR-347; antes ADR-322) en azul de propuesta. **Lo que Zerø Tour propone es una pieza** (`Proposal`,
  ADR-326): azul de propuesta, `SystemMark` delante, solo lo propuesto y nunca «Aplicar»; tocarla la aplica,
  y su nombre accesible dice «Propuesta de Zerø Tour: … Aplicar».

**El tono es del espectáculo y de nada más.** Ni la compañía ni la gente tienen tono; un día de una compañía en la
Temporada se marca en tinta. **Tamaños:** las fichas bajan a 12 (mini); personas y organizaciones nunca por debajo de
20 (20 en pilas, 24 en filas, 32 en Conversaciones y la isla, 48 en Ajustes); en las filas densas no van.

**Solo cuando informa (S7, ADR-286 § 1, sigue):** si todas las filas son de un proyecto (y la cabecera ya lo dice), las
filas no lo repiten (`marksInform` en `$lib/utils/identity`); con mezcla, cada fila lo lleva. Cada cosa de la pieza
llena, del día y de las fichas lleva el monograma de su proyecto (`IdentityMark` mini). En una pieza estrecha va encima
de la palabra, no al lado.
- **Por qué:** con varias compañías a la vez, de quién es cada cosa se lee antes que qué es. El color agrupa; el
  monograma identifica. Y la forma dice qué clase de cosa es sin depender del color, que en Blanco y negro desaparece.
- **La ficha de tres (ADR-210):** el monograma es siempre una casilla 5:3 (ancho = alto × 5/3) en mono, la misma con
  1, 2 o 3 caracteres y en todos los tamaños; lo que no la llena se centra. Mini: 12 × 20 (`--mark-mini`); en
  Conversaciones, 32 × 53 (`--chat-mark`), y la columna de todas las filas mide eso. Donde la tarima y el espectáculo
  no caben, el sitio pide sólo el espectáculo: la ficha no encoge.

### 8. La ficha de día: número grande, día y mes al lado. DECIDIDO

Una ficha por día con algo; dentro, dos cosas como mucho y «+1». La misma forma que la pieza de hora y fecha (regla 5).
- **Por qué:** una forma por idea. El calendario de papel ya se sabe leer.
- **Decisión:** 146 (pedido de Marco: «fichas con el mes y una por día») y 13-11 noche (b). Candidata a vista del
  Planificador (148, sin decidir).

### 9. Lo que se repite se dice en una cifra; las filas, solo lo que pesa. DECIDIDO

Lo que espera abre con una pastilla por tipo y su cifra (llamadas, respuestas, tareas, cobros). Debajo, solo las filas
de más peso: tres un día normal, cinco un día sin nada, ninguna el día de bolo (las pastillas se quedan siempre).
- **Por qué:** la cifra dice cuánto sin pedir leer; la fila es para lo que se va a hacer ahora.
- **Decisión:** 144 (a) y boceto final. Ver ADR-202 § Abierto: 144 (a) decía «una línea el día de bolo» y el boceto
  pinta solo las pastillas.

### 10. La puerta es la pieza, no un enlace escrito. DECIDIDO

Las cabeceras de bloque no llevan «Ver todo» ni «Planner →». Cada ficha abre su día en el Planificador; cada pastilla
abre su lista (llamadas y respuestas en Conversaciones, el cobro en Cuentas, las tareas en la suya). Lo que viene acaba
en una ficha final «Planner →».
- **Por qué:** en el móvil las secciones ya están fijas abajo; una puerta escrita repite la barra.
- **Decisión:** 146 (1), y 13-11 noche (b) para la ficha final.

### 11. Una voz tipográfica por rango. DECIDIDO (S6, ADR-285; sustituye a «la cabecera de bloque es la voz del margen»)

| Rango | Voz | Pieza |
|---|---|---|
| Título de pantalla | serif cursiva | `LensTitle`, `RecordHead`, el título de la conversación |
| Cabecera de bloque | serif recta, en su caja, sin filete; su cifra en mono pequeña | `BlockHead` (una sola variante), `.block-title` |
| Etiqueta de un dato | mono, mayúsculas, tenue | `.eyebrow--sub` («SALA», «ÚLTIMO CONTACTO») |
| Contenido | sans | todo lo demás; la etiqueta de un control de formulario, `.field__label` |

- **Por qué:** cuatro rangos, una voz cada uno; la mono deja de ser cabecera y una pantalla no mezcla dos voces para
  bloques hermanos.
- **Decisión:** Marco, 23-11 (Hoy) y 28-11 (S6, opción A): terminar la migración en toda la app.

### 12. El retraso se dice en color solo en el metadato. DECIDIDO (por el boceto)

«2 días tarde», «vence hoy» van en el tono de aviso, en la línea pequeña. Nunca el título, nunca un relleno. Desde
S1 el tono es `--signal-urgent` y vale una vez por pantalla (regla 20).
- **Por qué:** una sola cosa llama (regla 1); el aviso tiñe una palabra, no una pieza.
- **Decisión:** boceto final, cerrado por Marco. Tokens: la familia de estado que ya existe (`--warning`,
  `--tone-warning-fg`).

### 13. Lo de ahora va al alcance del pulgar. DECIDIDO (por el boceto; ADR-310)

Las acciones de la pieza llena (Llamar, Mapa, Hoja) van en una fila a todo el ancho, de igual tamaño, al pie de la
pieza. **Desde ADR-310:** una acción grande y dos pequeñas. La grande es lo que toca ahora (llamar a la sala el día de
función, el mapa del ensayo, comer un día libre, la hora que propone Zerø Tour para un viaje sin hora, «Salimos ahora»), con
un paso más de relleno y de peso (`--surface-focus-act-lead`, `--lead-weight`); las dos pequeñas, iguales. Lo demás, en
la ficha. Debajo, «Falta» en una línea: la primera cosa con su verbo, que se resuelve de un toque, y «+n».
**Desde ADR-319:** las acciones son de la pieza: las mismas tres, en el mismo orden, al pie de la tarjeta y fijas al pie
de la hoja (`styles/piece-acts.css`); dentro del detalle, los verbos son palabras junto a su dato (`.verb`). La segunda
línea de la grande solo cuando añade algo; mientras un viaje no tiene hora, la grande no repite la propuesta (el hueco
es la pregunta).
- **Por qué:** el día de bolo el teléfono se usa con una mano.
- **Decisión:** boceto final, día de bolo; recoge las tres acciones de Ahora (ADR-146 § 1).

### 14. Calma es una marca, la misma en todos los temas. DECIDIDO

El reloj sin cifras (dos guiones `M2.2 8h3.2M10.6 8h3.2` y los dos puntos, viewBox 16; ADR-208, antes la onda), en
`currentColor`, dentro de un círculo: apagada, contorno; encendida, círculo lleno con la marca en negativo. El grosor
del trazo es una variable del tema. En el móvil, calma va en la barra de arriba.
- **Por qué:** una palabra cambia con el idioma y el tema; una marca no. Y un tema punk la engorda sin redibujarla.
- **Decisión:** 13-11 noche (a); calma a la barra de arriba, en el DECIDIDO de quitar la hoja del reloj. El dibujo, 16-11
  (ADR-208): al entrar en calma el reloj de la app pasa un segundo por `--:--` y la hora vuelve.
- **Qué hace calma en cada lente (S8, ADR-283), DECIDIDO:** su bloque de ahora y nada más, en una columna de
  `--calm-measure` centrada. Hoy: la pieza y lo que viene. Planificador: la Agenda sin pasos. Conversaciones: lo que te
  toca. Cuentas: lo que pide atención. Lo demás se dice en una línea que apaga calma. Desde ADR-229 calma es la palabra
  en su botón, no la marca.

### 15. Qué ves se elige arriba; el campo solo busca. DECIDIDO (S10, ADR-281)

El marco abre con un selector visible, «cia demo · Todo ▾», y al lado el campo, que dice «Buscar en todo» y solo
busca. El selector lista Todo, cada espectáculo con sus giras debajo, y Personal; al pie, «Ver solo…» abre la paleta
para combinar (una persona, dos espectáculos).
**Qué ves se dice con su marca (ADR-306, ADR-324):** el selector dibuja la tarima de la compañía con el espectáculo
encima (`IdentityMark` con `space`); en el escritorio, con el nombre al lado, tope de 18 rem.
**En el móvil, la isla del pulgar (ADR-305, ADR-306):** arriba solo el reloj con la fecha y calma; abajo, sobre la barra
de secciones, dos piezas. La cápsula es el campo y lleva tres cosas, cada una en su extremo: al principio la ficha de qué
ves (fondo propio; un espectáculo es su tarima con él encima, una línea añade su título hasta 8,5 rem con elipsis, dos
espectáculos son dos casillas sobre la tarima y con tres o más dos y «+N»; «Todo» va sobre la tarima; la tarima centra
sus letras en la ficha), en medio la lupa y «Buscar», que se ve entero o se va entero, y al final tu cara
(28 px pintada con su anillo de casa, 44 de alcance, con el punto de presencia), que abre tu cuenta hacia arriba (el nombre y salir, quién más
está, Ajustes, la ayuda, el tema). El menú de la ficha es solo «Qué ves». A la derecha, solo, el «+». Fila de 44 px; la
cápsula y el «+» dibujados a 40, la ficha a 28, ceñida a sus casillas y en un papel un paso más oscuro que la cápsula
(`--isle-chip-bg`) (ADR-313). Sin raya encima: un velo corto que no guarda sitio. Al buscar, la cápsula
se abre en campo al pie, encima del teclado, y el «+» pasa a ×.
En escritorio tu cara es la misma pieza y cierra el campo «Buscar en todo» de la barra (tarea 227): «⌘K» va antes
(desde 75 rem; por debajo se va para no quitarle sitio a qué ves), la cara es lo último, el foco pasa del campo a la
cara, y su menú abre hacia abajo pegado a su borde final, sin tapar el «+». El pie del raíl queda vacío.
**El menú, la leyenda (ADR-313):** la compañía con su tarima, en minúscula, peso 500 y tinta de título; escalera
exacta (cada nivel empieza donde empieza el texto del de arriba: un paso es una casilla y `--pick-name-gap`, 8 px); filas
de 44 dibujadas en el móvil (32 en el escritorio) y una raya entre compañías. Lo elegido, en papel elevado con su raya y
el ✓ en tinta, más fuerte que el hover, que solo existe con ratón. Se abre con el foco en lo elegido y la vista en su
grupo.
Fuera de la interfaz las palabras de dentro: ámbito, acotar, operador, facetas.
- **Por qué:** una pieza responde tres preguntas (en qué compañía estoy, qué veo, dónde se crea) y quita jerga.
- **Decisión:** Marco, 28-11 (S10, opción A). Sustituye a la etiqueta dentro del campo (146, 13-11). La isla del
  móvil, Marco, 29-11 (la «C refinada», ADR-305): sustituye a la segunda fila de la barra (ADR-303).
  La ficha con el monograma doble y la cuenta en tu monograma, Marco, 30-11 (la «R», ADR-306).

### 16. Lo que eliges arriba filtra todo; lo tuyo de fuera se cuenta; un aviso no se filtra. DECIDIDO

Elegido un espectáculo, también se filtra lo personal: la agenda y la pieza de Hoy, lo que viene, el pulso del raíl.
Si algo tuyo de hoy queda fuera, una línea lo dice debajo de la pieza («1 más hoy fuera de MaMeMi»), contando solo lo
de la persona. Los avisos (el técnico que llega tarde, una opción que vence hoy) salen siempre. Lo que se crea va al
espacio de lo elegido; con «Todo», al de la compañía, nunca al personal vacío (S5). Ajustes abre ese espacio.
- **Por qué:** quien lleva muchas compañías trabaja en una y espera ver solo esa; una regla que se dice en una
  frase. La línea y los avisos evitan que elegir esconda algo urgente.
- **Decisión:** 145, y 146 segunda tanda (c); S10 y S5 (28-11).

### 15 b. Añadir desde un solo sitio: el «+» del marco. DECIDIDO (S5, ADR-282)

Un «+» relleno junto al campo (y `n`) abre «Añadir»: «Aquí» lo que crea la pantalla, debajo «Cualquier cosa». Es el
único botón relleno fuera de un diálogo; los de cada lente llevan filete. Lo creado va a la compañía si no se elige
otra cosa arriba, y se dice con un aviso con «Deshacer». La hoja no lleva «+» propio: se añade con el del marco
(o la isla) al cerrarla (ADR-312, que quita el de ADR-305).

### 17. Un tema cambia tokens, nunca la estructura. PROPUESTO

Qué bloques hay, su orden, una sola superficie llena y la hora a la vista son del sistema. Un tema cambia lo que se
expresa en tokens: color, tipografía, grosor de trazo, radios, cómo es la superficie llena.
- **Por qué:** 4 a 8 temas de verdad distintos solo son posibles si ninguno toca la composición.
- **Estado:** principio propuesto en la 147 (13-11), sin cerrar por Marco. Las reglas 1 a 16 ya están escritas para
  cumplirlo.

### 18. Una opción se inclina: cursiva y «?», juntos. DECIDIDO

Una opción (`hold` o `proposed`) dice su duda en sus palabras: la palabra lleva «?» y va en cursiva, y la cursiva
abraza palabra, «?» y sitio en un solo trazo. El «?» nunca queda derecho al lado de una palabra inclinada. Sin papel
para el grano, la cursiva es la duda; con papel, el grano la acompaña. El monograma no se inclina: es un símbolo.
- **Cómo:** `class="guess"` (`certainty.css`), un solo elemento para palabra, «?» y sitio; dentro del slip,
  `.slip__kind--q`. No se pega `font-style` en un componente.
- **En la pieza de Hoy:** con una función, el titular y la línea de debajo; con dos o más, solo la fila de la opción
  (ADR-207).
- **Por qué:** una duda, una forma, en cualquier tamaño (del raíl a 9 px a la pieza a 39 px).
- **Decisión:** la regla vivía en `Slip.svelte`; Marco eligió el arreglo de la pieza de Hoy el 14-11 (ADR-207).

### 19. La pieza dice qué es y dónde, en una frase; con varias funciones, ninguna pesa más. DECIDIDO (enmendada por ADR-310)

**Desde ADR-310 (Marco, 30-11):** el titular de la pieza llena, en la tarjeta de Hoy y en la cabeza de su ficha, es la
frase: el tipo en peso fino y tenue y el sitio o nombre propio con peso, «Viaje a **Palma**», «Función en el **Théâtre
Garonne**», «Ensayo en **Nave 4**», con su hora a la derecha al mismo tamaño. El proyecto lo dice el monograma, en la
línea de arriba, nunca el titular. Sin sitio, el tipo solo. Una sola fuente para la tarjeta y la ficha (`$lib/phrase`,
`Phrase.svelte`); el contraste de los dos pesos es de tema (`--phrase-kind-weight`, `--phrase-place-weight`). Con dos o
más funciones, «2 funciones» (y «en {ciudad}» si es una). Lo de abajo es la regla de origen, sustituida en el titular.

**Desde ADR-311 (Marco, 30-11):** el titular cabe en una línea a 390 px. Con una sala de nombre largo, su nombre corto
(sin el tipo genérico: «Función en **Garonne**») o, si es solo tipo y genérico, la ciudad; el nombre entero baja a la
línea de debajo. Nunca «…». `--display-piece` es 30 px a 390.

Con una sola función hoy, el titular de la pieza llena es el proyecto (sin proyecto, la sala y si no la ciudad); la
palabra del momento baja a la segunda línea con la sala. Con dos o más, la pieza no elige: el titular es el proyecto si
todas son del mismo, si no «N funciones» en el oficio de sus espacios; todas las horas a la derecha, al mismo tamaño;
las filas sin el peso del foco. Debajo, cuándo empieza la siguiente; «on now» solo mientras suena la función misma, no
su carga ni su prueba.
- **Por qué:** con varias compañías, de quién es se lee antes que qué es (regla 7); y con dos funciones, dar más peso
  a una miente sobre el día.
- **Decisión:** Marco, 14-11: «la A pero si hay más de un show no podemos darle más peso a uno que a otro» (ADR-207).

### 20. Un color, un sentido: la tabla de señales. DECIDIDO (S1, ADR-284)

| Señal | Color | Qué dice | Token |
|---|---|---|---|
| Normal | tinta | lo de siempre: confirmado, facturado, hablando, una opción | `--text-color`, tono `neutral` |
| Prisa | ámbar | falta algo y tiene prisa, también lo vencido. **Una vez por pantalla** | `--signal-urgent*`, `--missing-ink` |
| Choque | rojo | dos cosas a la vez. Solo eso | `--signal-clash*` |
| Fallo | rojo | lo del sistema: un campo que no guarda, una carga que falla, borrar | `--signal-error*` |
| Propuesto | azul suave | lo que Zerø Tour pone delante y aún no es tuyo; con `SystemMark` («Trayecto»), en `Proposal` (ADR-326, ADR-347). Solo eso: lo que ha escrito la persona va en tinta, y un botón que abre un formulario es un botón del sistema | `--suggest-*` |
| Equipo | sin color | privado, no urgente: candado y borde discontinuo | `--signal-team-*`, `--thread-team-*` |
| Hecho | gris | lo cerrado, cancelado o cobrado se apaga | tono `faint` |

- **Una vez por pantalla** (`$lib/signal`): cada bloque que pintaría ámbar lo reclama con su urgencia (días hasta que
  vence; lo vencido, antes; un aviso que pasa ahora, antes que todo). Lo lleva el más urgente; los demás dicen su
  palabra en tinta. Un aviso no se dice dos veces: en Hoy, la línea «Mañana, Zaragoza: compartir la hoja» lleva el
  ámbar y la ficha del 29 dice «Hoja sin enviar» en tinta.
- **El estado es una palabra en tinta**: `StateBadge` y sus tonos (`performanceStatusTone`, `relationTone`,
  `boloStatusTone`) ya no dan verde, ámbar, azul ni rojo; solo tinta o gris.
- **La guarda** (`styles/signals-guard.test.ts`): ningún componente nombra la paleta de estado (`--danger*`,
  `--warning*`, `--tone-danger*`, `--tone-warning*`), solo `base.css` (las primitivas) y `tokens.css`; y
  `--signal-clash` solo lo leen las piezas que dibujan un choque.
- **Por qué:** con TDAH, si el color no significa siempre lo mismo deja de servir para saltar a lo urgente.

### 21. En el móvil todo se toca: 44 px. DECIDIDO (S11, ADR-287)

Con `pointer: coarse` cada control alcanza 44 × 44 px; la caja dibujada no crece, crece un alcance invisible
(`::after`, `--touch-target`). En la barra del móvil todo lo dibujado mide lo mismo (`--control-size-s`): tu cara
(con su anillo de casa), el selector, calma, la lupa y el «+» (ADR-303). Un control que dibuja su propio `::after` lleva `.hit` en otro elemento o ya es más
grande. La guardia del móvil (`tests/mobile-guard.spec.ts`) lo mide en las lentes, las fichas y los vistazos a 390 px.

### 22. Un formato por cosa: fecha, hora y dinero. DECIDIDO (S4, ADR-288)

| Cosa | Formato | Dónde se escribe |
|---|---|---|
| Un día | «sáb 28 nov»; el año solo fuera de este año y de los próximos doce meses («mié 15 ene 2031»); sin coma ni cero delante | `formatDay` (`$lib/datetime`) |
| Una hora | «20h», «9h20»; sin cero delante; nunca «20:00» salvo el reloj | `hourMark` |
| Dinero | «2.544 €», y los céntimos solo si los hay («148,35 €») | `formatMoney` (`$lib/money`; `fmtAmount`, `fmtFee`) |
| Un mes, un día como título, el reloj, un momento | «noviembre», «sábado, 28 de noviembre», «21:05», «sáb 21 nov, 15h25» | `formatMonth`, `formatDayLong`, `formatClock`, `formatMoment` |

La guarda (`lib/formats-guard.test.ts`) no deja a ningún otro fichero construir un formateador de fecha, hora o
moneda: solo los cálculos en una configuración fija de máquina (`'en-CA'`), los números que no son dinero y lo que sale
de Zerø Tour en la lengua de quien lo recibe (un envío, un correo citado).

## Contra los cinco principios (`03_AGENCY/_area-methød/code/philosophy.md`)

- **Medio nativo:** la tira de lo que viene es `overflow-x` con `scroll-snap`; la marca de calma, un `<svg>` con
  `currentColor`. Nada que el navegador ya haga.
- **Defaults bajos:** las tres alturas (regla 2) son contextuales en `tokens.css`; un componente las lee, no las
  redefine.
- **Contratos de variables:** la pieza llena declara su superficie y su tinta, y lo que va dentro las hereda: el
  monograma sobre la pieza llena retoca `--identity-tint-base` en ese ámbito, no se pinta aparte.
- **Taxonomía:** tres alturas, una por categoría de tiempo (ahora, otro día, pendiente). Si una pieza duda entre dos,
  la pieza está mal definida.
- **Nombres por rol:** la superficie se llama por lo que es (foco), no por su color (índigo).

## Tokens que faltan: trabajo para el carril de construcción

No se tocan en esta tarea. El carril los añade en `tokens.css`, en claro, oscuro y `stress`, antes de usarlos:

- **La superficie llena y su tinta.** No existe. `--bg-ultra-dark` es casi negro y la regla 1 pide otra cosa. Nombre
  por rol, por ejemplo `--surface-focus` y `--surface-focus-ink`, derivados de los tonos base (la guarda prohíbe
  `--primary` en un componente).
- **Tres tamaños display con nombre:** la hora del marco, la cosa y su hora en la pieza llena, el número de la ficha.
  Hoy el reloj lee `--text-xl` (20 a 25 px) y el boceto pinta 38, 34 y 30 px a 390. Ningún token de la escala actual
  es un rol de estos.
- **Los de la tarjeta v2 (ADR-310), ya en `tokens.css`:** `--phrase-kind-weight`, `--phrase-place-weight`,
  `--heading-text-transform` (sin declarar en el tema estándar: los títulos heredan), `--signal-urgent-weight`,
  `--lead-weight`, `--surface-focus-act-lead`, `--suggest-on-focus`, `--surface-focus-scheme`, `--signal-clash-style`,
  `--step-hour` y `--chooser-inline`. Las superficies del oscuro siguen a `--base`, y `.on-focus` redefine los tokens
  generales de texto, raya, prisa y foco: lo de dentro no necesita saber que está sobre la pieza.
- **El grosor del trazo de una marca dibujada** (`--mark-stroke` o el nombre que el carril elija): hoy solo están las
  `--line-*` generales, y la regla 14 pide que un tema lo cambie sin tocar las rayas.
- **El ancho de una ficha de la tira** (el boceto, 37 % del ancho, para que asome la tercera).

## Lo que no es regla todavía

En ADR-202 § Abierto, con la recomendación de cada punto: la cabecera en dos filas, el texto de «Nothing today», el
nombre del tercer bloque, cuánto de Ahora cabe en la pieza, los plegables y qué hace calma en Hoy, guardados y
recientes del ámbito, Ahora en escritorio, y si el pulso permite contar lo tuyo fuera del ámbito.

## Cuándo se revisa

Al aplicar estas reglas a la primera pantalla que no es Hoy (147, momento 2), y con el segundo tema (147, momento 3):
lo que el tema punk no pueda decir sin tocar un componente es una regla mal escrita.


### 23. Ningún estado solo por color. DECIDIDO (ADR-310, la primera versión es para personas con TDAH)

Cada señal tiene una marca que no es color: falta = el aro punteado (`.missing-dot`); prisa = ámbar y un paso de peso
(`--signal-urgent-weight`); ahora = la palabra «Ahora» con un paso de peso, y en la tira la raya gruesa; propuesto = la
`ø` de Zerø Tour (ADR-326; antes, la palabra «Propuesta»); equipo = candado y borde discontinuo (el único discontinuo); un choque dibujado en raya, su estilo
de raya (`--signal-clash-style`, que un tema sin croma pone en `double`). Un tema en blanco y negro se lee igual.
**Desde ADR-319:** «falta» lleva el aro siempre, también con prisa (el aro en ámbar y un paso más grueso, nunca un punto
relleno), en la tarjeta y en la lista de la hoja; y un solo «ahora»: la etiqueta, el punto de la tarjeta, la parada de
la escaleta y el raíl marcan la misma parada.

### 24. Un solo escalón de titular por tarjeta o pantalla. DECIDIDO (Marco, 30-11)

«La tarjeta tiene un problema grande: es grande, las cosas.» En una tarjeta o en una pantalla, **una sola cosa** va en
escalón de titular (`--display-*`, `--text-xl` o mayor, `--h1`…`--h4`): en la pieza de Hoy y en la cabeza de su hoja,
la frase con su hora (`--display-piece`, 24 px a 390, que «Viaje a El Masnou» quepa holgado en una línea). Todo lo
demás va a tamaño de texto: el hueco de una hora que falta es una línea de texto con su aro, subrayada y entera botón (sin «Ponla» desde el 30-11), no una caja; las
acciones tienen 44 px de alcance en pantalla táctil (`--piece-control`) pero su palabra va a tamaño de texto y peso
medio (`--piece-text`, `--piece-act-weight`); la grande se distingue por su relleno, no por su tamaño. Lo guarda
`src/styles/headline-guard.test.ts` (en `test:unit`): un componente con dos escalones de titular falla, salvo la
declaración que lleva `/* headline: por qué */` (una variante que nunca sale junto a la otra, un tamaño de una marca).

## Reglas de oficio para cualquier agente (venían de la memoria de Claude, 30-11)

- **Un valor, un sitio.** Un componente nunca escribe un color, un `px`, un tono base, una duración ni un `letter-spacing`
  literal: lee un token de contexto (`--text-*`, `--bg-*`, `--tone-*`, `--line-*`, `--dot-*`, `--tracking-*`,
  `--duration-*`) o lo añade a `tokens.css` con nombre de función. La guarda `apps/web/src/styles/tokens-guard.test.ts`
  (dentro de `test:unit`) falla si no; el arreglo va en `tokens.css`, nunca en el test. Una geometría medida va en `rem`
  con comentario; un dibujo o sombra propia lleva `/* material */`. El tema `[data-theme="stress"]` comprueba que un
  tema cambia todo solo con tokens.
- **Un tratamiento visual tiene un solo hogar.** Antes de dibujar algo, buscar dónde vive y consumirlo; si lo necesita un
  segundo componente, se extrae primero y los dos apuntan ahí. Mapa: forma de evento = `Slip` (ejes como
  `ground: 'card' | 'bare'` antes que copiar estilos); identidad = `IdentityMark.svelte`; valores = `styles/tokens.css`;
  la frase de ausencia = `styles/absence.css`; la duda = `styles/certainty.css` (`.grain`); voz por defecto =
  `styles/base.css`.
- **Identidad (Marco, 2026-08-09).** Un espacio va SIEMPRE en minúscula, y lo escribe solo `spaceName()` de
  `apps/web/src/lib/utils/identity.ts` (nunca `text-transform`). Precisión (Marco, 30-11, ADR-313): también dentro de
  una voz o cabecera que pone mayúsculas (la etiqueta mono, los títulos de un tema): «QUÉ VES · testing». Ahí el nombre
  va en un `.space-name` (`base.css`, `text-transform: none`) o con su tarima. Monograma + nombre es un solo pack, con el glifo primero
  en la dirección de lectura; lo monta solo `IdentityMark` (`variant="full"`, `run="down"` cuando gira). Nunca pintar el
  nombre de un proyecto como hermano de un `<IdentityMark>`.
