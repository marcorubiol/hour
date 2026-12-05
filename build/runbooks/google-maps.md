# Google Maps: la clave del servidor

> Desde ADR-294 (29-11) Google es opcional: Zerø Tour busca con OpenStreetMap (Geoapify) y calcula la salida con TomTom,
> mucho más baratos (`build/runbooks/maps-providers.md`). Esta clave solo hace falta para usar Google en su lugar
> (`MAPS_SEARCH_PROVIDER=google`, `MAPS_ROUTE_PROVIDER=google`) o si es la única clave puesta. La cuota de Zerø Tour es
> ahora por espacio y mes (`20261129110000_maps_providers.sql`), y el código vive en `apps/web/src/lib/server/maps/google.ts`.

Para «Comer» (G1), los nombres frescos de los sitios guardados (G2) y «Sales a las…» con tráfico (G3), ADR-276 y
ADR-277. Sin clave todo funciona en modo degradado: «Comer» abre la app de mapas buscando restaurantes (o la ruta),
los sitios se guardan por nombre y la hora de salida se dice «sin tráfico». Poner la clave es lo único que falta.

## 1. Crear la clave (Google Cloud Console)

1. Proyecto: uno propio de Zerø Tour (p. ej. `zerotour-maps`), con facturación activada (sin facturación las dos APIs no
   responden, aunque el uso quede en el tramo gratuito).
2. **APIs y servicios → Biblioteca**: activar **Routes API** y **Places API (New)**. No hace falta ninguna otra
   (ni Geocoding, ni Directions, ni la Places antigua).
3. **APIs y servicios → Credenciales → Crear credenciales → Clave de API**. Nombre: `zerotour-web-server`.
4. **Restricciones de la clave**:
   - *Restricciones de aplicación*: ninguna. La clave solo vive en el Worker; la IP de salida de Cloudflare cambia,
     así que restringir por IP no sirve. Por eso las dos restricciones siguientes importan.
   - *Restricciones de API*: «Restringir clave» → marcar solo **Routes API** y **Places API (New)**.

## 2. Cuota diaria y alerta de presupuesto

- **APIs y servicios → Routes API → Cuotas**: «Compute Routes requests per day» a **300**.
- **APIs y servicios → Places API (New) → Cuotas**: «SearchText requests per day» a **150** y «GetPlace requests
  per day» a **300**.
- **Facturación → Presupuestos y alertas → Crear presupuesto**: ámbito el proyecto, importe **5 USD/mes**, alertas
  al 50 %, 90 % y 100 % al correo de Marco.

Zerø Tour lleva además su propia cuota por espacio y día (`maps_take`, migración `20261128180000_company_place.sql`):
200 rutas, 60 búsquedas y 400 detalles. La pide solo el Worker con `SUPABASE_SERVICE_ROLE_KEY` (ya puesta por el
correo): sin ese secreto no hay fichas y todo degrada como sin clave, igual que cuando se acaba la cuota. La de
Google es la red de debajo, por si alguien llama con la clave fuera de Zerø Tour.

Coste esperado en Phase 0 (investigación del 28-11, `research-factura-y-mapas.md` § 2.4): 0 USD/mes. El primer
tope que se rompería es Text Search Enterprise + Atmosphere (1.000 gratis al mes; luego 40 USD por 1.000).

## 3. Darla al Worker

```sh
pnpm --filter web exec wrangler secret put GOOGLE_MAPS_SERVER_KEY
# pega la clave cuando la pida
```

No va en `wrangler.jsonc`, ni en `.env`, ni en ninguna variable `PUBLIC_*`: es un secreto y el repo es público. Lo
lee solo `apps/web/src/lib/server/google-maps.ts`. Un secreto nuevo vale desde el momento en que se pone; no hace
falta desplegar.

Para probar en local con la clave: `apps/web/.dev.vars` (ignorado) con `GOOGLE_MAPS_SERVER_KEY=...`.

## 4. Comprobar

- Hoy, un día con un tramo en coche: la línea dice «con tráfico, 2 h 15 min» en vez de «sin tráfico».
- «Comer» en un día de bolo: salen sitios con «abierto a las 14h» y «Google Maps» al pie.
- Si sigue «sin tráfico»: `wrangler tail zerotour-web` y buscar `[maps]` o `[google-maps]` (cuota gastada, clave
  restringida a otra API, facturación apagada).

## 5. Quitarla

`pnpm --filter web exec wrangler secret delete GOOGLE_MAPS_SERVER_KEY`. La app vuelve sola al modo sin clave.

## Términos de Google que el código respeta

- De un sitio solo se guarda el `place_id` (sin límite) y vuestra nota; nombre y dirección se piden frescos.
- No se guardan coordenadas en la base. La geocodificación de una dirección se cachea en el Worker 7 días (los
  términos permiten 30).
- Las respuestas se cachean poco y solo en la caché del Worker (por centro de datos): como mucho 30 minutos (una
  ruta, 15 en las tres horas antes de salir). El dispositivo no las guarda.
- Excepción decidida por Marco (28-11): «Apuntar» escribe «Parada: <nombre>» en la nota del tramo; es la nota que la
  persona escribe al elegir. La dirección no se copia.
- La atribución «Google Maps» sale bajo los resultados, y cada sitio enlaza a su ficha de Google Maps.
