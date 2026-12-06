# Zerø Tour en una página: qué es, cómo trabaja una compañía y qué enseña la tarjeta

> Briefing de producto para quien diseña o construye sin conocer Zerø Tour (otra persona, otro agente, un revisor). Dice
> qué hay y para quién, no cómo se dibuja: el modelo técnico está en `structure-model.md`, el sistema visual en
> `design-system.md`, las decisiones en `../_decisions.md`. Escrito el 2026-11-30 con Marco; si el producto cambia, se
> actualiza aquí.

## La app

Zerø Tour es una herramienta para compañías pequeñas y medianas de artes en vivo (teatro, circo, danza, música) que viven de
gira. La usa el equipo (dirección, producción, técnicos, intérpretes) sobre todo en el móvil, con una mano, de pie en una
furgoneta o en una sala, con prisa. **La primera versión que va a salir está pensada para personas con TDAH** (Marco,
2026-11-30): una cosa principal por pantalla, lo siguiente siempre a la vista, lo que falta se resuelve de un toque sin
formularios, sin ruido decorativo, estados claros que no dependan solo del color, textos cortos, y nada que obligue a
recordar algo de una pantalla a otra.
Sustituye Excel, WhatsApp, Drive y el correo. Un mismo usuario puede llevar varias compañías y cada compañía varios
espectáculos.

## Cómo funciona el trabajo

- **Espectáculo**: la obra que se gira (p. ej. «Mar de fons»).
- **Bolo**: el trato con una sala o festival: caché, contrato, factura, cobro. Un bolo agrupa una o varias funciones
  (p. ej. dos funciones el mismo fin de semana en el mismo teatro).
- **Función**: un día y una hora concretos en una sala. Tiene una escaleta del día (llegada, carga, montaje, prueba de
  sonido, comida, puertas, función, coloquio, desmontaje, fin), contacto técnico de la sala, acceso de carga,
  aparcamiento, hospitalidad, ficha técnica, hoja de ruta que se comparte con el equipo, quién va (reparto y técnica,
  cada uno dice «voy», «no voy» o no ha contestado), hotel, y la comida o cena acordada en un sitio.
- **Gira**: una serie de días seguidos con funciones en distintas ciudades, viajes entre ellas y noches de hotel.
  Ej.: viernes viaje Barcelona → Toulouse y función por la noche; sábado función; domingo viaje de vuelta.
- **Viaje**: de un sitio a otro, en uno o varios tramos (furgoneta, tren, avión, taxi) con hora de salida y llegada,
  billetes por persona (PDF o foto), paradas en ruta, quién conduce, y «¿a qué hora salimos?» / «salimos ahora».
- **Otros eventos del día**: ensayo (en una sala de ensayo), día libre, prensa o entrevista, otro.
- **Hotel**: nombre, dirección, noches, hora de entrada y salida, habitaciones, quién paga.
- **Sitios de la compañía**: restaurantes favoritos, recomendados o a evitar cerca del teatro o del hotel; y lugares
  importantes del día (sala de ensayo, teatro, almacén, punto de salida).
- **Conversaciones**: el chat con la sala sobre ese bolo y el tablón interno del equipo.
- **Lo que falta**: cosas por preparar (hoja de ruta sin enviar, alguien sin contestar, falta la hora de salida, falta
  hotel...).
- **Dinero** (solo quien tiene permiso): caché, anticipo cobrado, factura, lo que queda por cobrar, gastos.
- **Acciones rápidas del momento**: llamar al contacto, abrir el mapa del teatro o del hotel, «Comer» (sitios cerca y
  dónde hemos quedado), «Llego tarde», apuntar un gasto con foto, «Salimos ahora».

## La tarjeta de Hoy

La pantalla principal, Hoy, tiene una tarjeta protagonista: lo que estás viviendo ahora o lo siguiente. Es una sola
pieza en dos tamaños (Marco, 2026-11-29):

- **Resumida** (plegada): lo mínimo para saber qué es, cuándo, dónde y qué toca hacer ya. Se lee en un segundo.
- **Completa** (abierta): la misma tarjeta crecida, con toda la información del evento, siempre en el mismo orden: qué es
  y cuándo, lo que toca ahora, dónde, quién, el detalle, lo que falta y el dinero. Todo se edita tocando el dato, sin
  modo editar aparte.

Tipos de evento que la tarjeta sabe mostrar: función (dentro de un bolo), viaje (con tramos), ensayo, día libre, prensa,
otro; y el día de gira que combina viaje, función y hotel. Todos los tipos se parecen al máximo: una misma gramática que
cambia de contenido, no un diseño por tipo.

Lo que cada compañía enseña en la resumida se podrá elegir (p. ej. «el hotel nunca»): `_tasks.md`, tarea 183.

## Dirección visual: varias maneras de ver lo mismo (Marco, 2026-11-30)

Cuando todo funcione, Zerø Tour tendrá al menos cinco maneras de ver la información: la estándar y fina, una muy punk, una
especial en blanco y negro, otras especiales, y una custom en la que cada persona cambia su color principal. Por eso
todo lo que se construye tiene que poder cambiar solo redefiniendo tokens (`build/design-system.md`, guarda de tokens):
un tema que no se pueda decir sin tocar un componente es una regla mal escrita.

## Problemas reales que ya han salido

- Un viaje sin hora se leía en grande como el nombre del destino y «sin hora», y en pequeño «Viaje»: hubo que leerlo dos
  veces para entender qué era. Tampoco se quiere la palabra del tipo enorme.
