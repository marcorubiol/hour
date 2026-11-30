# TypeSafe AI (Jev) y la capa de IA de Hour

> Investigación del 2026-11-30 para Hour. Datos, precios y capacidades verificados ese día en fuentes públicas
> (`typesafe.ai`, documentación de `@typesafe-ai/sdk` y análisis independientes). Revalidar precios, límites y API
> antes de adoptar en producción.

## Resumen

- **Qué es TypeSafe AI / Jev:** un modelo propietario de tipo **«System One»** (salió de *stealth* en septiembre de
  2026) diseñado para tomar decisiones estructuradas y tipadas sin generar prosa ni texto libre.
- **No sustituye a un LLM clásico:** no conversa, no redacta borradores ni extrae datos abiertos de texto libre.
- **Encaje en Hour:** encaja únicamente en una de las dos piezas previstas para la IA de Hour —el **radar proactivo**
  de clasificación y priorización en segundo plano—, pero **no** sirve para la **captura rápida** ni para extraer
  datos concretos de correos (fechas, cachés, horarios de escaleta).
- **Recomendación:** empezar en beta privada con **un único LLM rápido con *structured outputs*** (sin interfaz de
  chat, solo propuestas clicables). Reservar TypeSafe/Jev como capa delantera de cribado y calibración cuando el
  volumen de workspaces y comunicaciones justifique mantener un segundo proveedor.

## 1. Qué hace Jev y qué deja de hacer

### Lo que hace
- Recibe un estado (texto, JSON, correo, log o imagen) junto con preguntas tipadas que evalúa en paralelo en una
  pasada no autorregresiva (sin generación token a token).
- **Cuatro primitivas:**
  - `Choice`: selecciona una opción de una lista cerrada (hasta 255) con distribución de probabilidades y `confidence`.
  - `Score`: puntúa el estado en una rúbrica o escala ordenada (p. ej. 1–5).
  - `Noul`: booleano sí/no expresado como probabilidad calibrada entre `0` y `1`.
  - `Box` *(desde `jev-1.14`)*: devuelve coordenadas (*bounding box*) sobre una imagen.
- **SDK TypeScript nativo** (`@typesafe-ai/sdk`, encaje directo en Cloudflare Workers) con inferencia de tipos sin
  parseo de JSON ni reintentos por esquema roto.
- **Coste y latencia (noviembre 2026):** en torno a **$0,042 / 1M tokens de entrada** y **$0 en salida** (no genera
  tokens de texto); latencia reportada entre **70 ms y 500 ms**. En pruebas independientes frente a LLMs pequeños en
  modo JSON, la precisión es comparable y el ahorro real en pipeline se sitúa más cerca de 10x–20x (por debajo del
  reclamo de marketing), destacando sobre todo la **calibración de confianza**.

### Lo que NO hace (límites de diseño)
- **No genera texto ni código:** no chatea, no redacta respuestas ni resume.
- **No extrae entidades o valores abiertos:** no puede sacar una fecha concreta, un importe, una sala ni un horario de
  prueba de sonido de un correo libre; solo clasifica en categorías/rúbricas cerradas definidas de antemano.
- **Sin traza de razonamiento:** si falla, no explica por qué; solo devuelve clase y probabilidad.
- **Dependencia del diseño del esquema:** exige definir bien criterios y opciones de escape (p. ej. «ninguno / otro»).
- **Contexto y cierre:** contexto acotado (~32K) y API propietaria cerrada (sin pesos abiertos ni *self-hosting*).

## 2. Encaje en Hour: dos piezas distintas (sin chat)

La dirección de Hour no es un chat, sino un sistema de **propuestas clicables (aceptar / descartar)** sobre un modelo
que ya funciona con reglas deterministas. Eso se divide en dos piezas:

| Pieza en Hour | Qué necesita hacer | ¿Sirve Jev? | Qué se necesita realmente |
|---|---|---|---|
| **1. Captura rápida** (p. ej. *«Tengo un bolo el próximo jueves de MaMeMi a las 5»*) | Extraer fecha, obra/proyecto, hora; detectar qué falta (sala, caché) y montar un borrador de bolo/función para aprobar | **No** | LLM clásico con *structured outputs* / *tool calling* validado con Valibot |
| **2. Radar proactivo** (*«tienes que contestar a X»*, *«esto pide seguimiento»*, priorizar en *Hoy*) | Superar los límites de reglas fijas (distinguir un «gracias, nos vemos» de un hilo que de verdad pide respuesta; clasificar tipo de acción y urgencia) sin generar ruido | **Sí (muy buen encaje)** | Clasificador calibrado (`Noul` / `Choice` / `Score`) con umbrales de confianza; solo escala al LLM clásico si hace falta extraer un dato concreto del mensaje |

### Por qué Jev puede interesar en la pieza 2 más adelante
- **Control de falsos positivos:** en una IA proactiva, molestar con tarjetas irrelevantes rompe la confianza. La
  probabilidad calibrada permite fijar umbrales claros (solo proponer por encima de cierto nivel de confianza).
- **Cascada de costes (System One → System Two):** al entrar un correo o evento, Jev decide por céntimos si contiene
  un cambio real que merezca despertar al LLM grande para extraer campos (nuevo horario, caché, dirección) y montar la
  propuesta *consent-first*.

## 3. Estrategia recomendada

1. **Beta privada / volumen bajo:** no introducir TypeSafe todavía. Resolver ambas piezas con **un único LLM rápido
   con *structured outputs*** detrás de una interfaz propia en el servidor, manteniendo el producto sin chat y basado
   en propuestas aprobables.
2. **Al escalar (muchos workspaces / volumen alto de comms):** evaluar incorporar TypeSafe/Jev (o equivalente
   System One) como capa delantera de triage y priorización de *Conversaciones* y *Hoy*, revalidando entonces precios,
   privacidad/telemetría de datos (RGPD / cumplimiento europeo) y alternativas disponibles.

## Fuentes

- TypeSafe AI — documentación oficial y API `/v1/systemone` (`https://typesafe.ai`)
- SDK oficial de TypeScript (`@typesafe-ai/sdk`)
- Cobertura del lanzamiento de Jev (septiembre 2026, TechCrunch / InfoQ) y benchmarks independientes de coste,
  latencia y calibración frente a LLMs pequeños (noviembre 2026)
