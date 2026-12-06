# Mapas: dar de alta Geoapify y TomTom

Para «Comer» (buscar dónde comer cerca del hotel, del teatro o en ruta) y «Sales a las…» con tráfico, ADR-294. Zerø Tour
busca con OpenStreetMap a través de **Geoapify** y calcula la salida con **TomTom**; al tocar un sitio abre Google
Maps (o la app elegida en «Abrir mapas con») con un enlace, que no cuesta. Google queda como opción
(`build/runbooks/google-maps.md`).

Sin ninguna clave todo funciona como hasta ahora: «Comer» abre la app de mapas buscando restaurantes (o la ruta), los
sitios se guardan por nombre y la hora de salida se dice «sin tráfico». Las dos claves son independientes: con solo
Geoapify, «Comer» busca dentro de Zerø Tour cerca del hotel y del teatro (la pestaña «En ruta» necesita TomTom) y «Sales
a las…» sigue sin tráfico; con solo TomTom, «Sales a las…» va con tráfico y «Comer» abre la app.

Coste esperado (investigación del 29-11, `build/coordination/repaso-construccion/research-mapas-osm.md`): 0 EUR al
mes hasta unas 250 compañías (los dos tramos gratis); ~110 EUR a 1.000 compañías; ~830 EUR a 10.000.

## 1. Geoapify (búsqueda de sitios, OpenStreetMap)

1. Crear la cuenta en https://myprojects.geoapify.com/ (correo de Zerø Tour). Plan **Free**: 3.000 créditos al día, uso
   comercial permitido, con la atribución «Powered by Geoapify» (Zerø Tour ya la pone bajo la lista).
2. **New project** → nombre `zerotour`. Copiar la **API key** del proyecto.
3. En el proyecto, si lo ofrece, restringir la clave a **Places API** y **Geocoding API**. No restringir por IP ni
   por dominio: la clave solo vive en el Worker y la IP de salida de Cloudflare cambia.
4. Darla al Worker:

   ```sh
   pnpm --filter web exec wrangler secret put GEOAPIFY_API_KEY
   # pega la clave cuando la pida
   ```

Cuándo pasar de plan: con más de ~1.000 compañías activas (unos 2.000 créditos al día de media) pasar a **API 10**
(59 USD/mes, 10.000/día); con ~10.000, **API 25** (109 USD/mes, 25.000/día). La cuota diaria de Geoapify es
«blanda»: si se pasa de forma sostenida avisan para subir de plan. En un plan de pago la atribución de Geoapify deja
de ser obligatoria (la de OpenStreetMap, no): se puede quitar de `geoapifySearch` en
`apps/web/src/lib/server/maps/geoapify.ts`.

## 2. TomTom (salida con tráfico)

1. Crear la cuenta en https://developer.tomtom.com/ (correo de Zerø Tour). Plan **Freemium**: 20.000 llamadas al mes por
   API, sin tarjeta. Al acabarlas, TomTom **bloquea** las llamadas (no cobra): Zerø Tour vuelve a «sin tráfico» hasta el
   mes siguiente.
2. **Dashboard → Keys → Create key** → nombre `zerotour-web-server`, productos **Routing API** y **Search API** (este solo
   hace falta si no hay Geoapify). Copiar la clave.
3. Darla al Worker:

   ```sh
   pnpm --filter web exec wrangler secret put TOMTOM_API_KEY
   ```

4. Cuando se pasen las 20.000 al mes (unas 250 compañías activas): **Billing → Pay as you grow**, con crédito
   prepago. 1,00 EUR por 1.000 llamadas hasta 1M; 0,80 EUR de 1M a 5M. Poner una alerta de saldo.

## 3. Elegir proveedor (opcional)

Sin nada más, Zerø Tour usa el primero que tenga clave: para buscar Geoapify y luego Google; para rutas TomTom y luego
Google. Para forzar otro, variables del Worker (no son secretos; en `wrangler.jsonc` → `vars`, o como secreto si se
prefiere no tocar el fichero):

| Variable | Valores | Sin ella |
|---|---|---|
| `MAPS_SEARCH_PROVIDER` | `geoapify`, `google`, `none` | el primero con clave |
| `MAPS_ROUTE_PROVIDER` | `tomtom`, `google`, `none` | el primero con clave |

Pedir un proveedor sin su clave es como `none`: nunca otro por sorpresa. `none` apaga ese lado sin quitar la clave.

Ninguna clave va en `wrangler.jsonc`, en `.env` ni en una variable `PUBLIC_*`: son secretos y el repo es público. Las
leen solo `apps/web/src/lib/server/maps/geoapify.ts`, `tomtom.ts` y `google.ts`. Un secreto nuevo vale desde que se
pone; no hace falta desplegar. Para probar en local: `apps/web/.dev.vars` (ignorado) con las claves.

## 4. Lo que Zerø Tour pone de su parte

- **Cuota por espacio y mes** (`maps_take`, migración `20261129110000_maps_providers.sql`): 400 rutas, 200
  búsquedas, 300 geocodificaciones y 1.000 detalles (solo Google). La pide el Worker con `SUPABASE_SERVICE_ROLE_KEY`;
  sin ese secreto no hay fichas y todo degrada como sin clave, igual que al acabarse la cuota. Peor caso: 0,40 EUR por
  espacio y mes en TomTom.
- **Caché del Worker** (por centro de datos, efímera): sitios de OpenStreetMap 24 h; dónde está una dirección, 7
  días. **Nada de TomTom**: su cláusula 11.4 prohíbe guardar respuestas para servir a otro usuario.
- **Datos guardados**: un sitio de OpenStreetMap que la compañía guarda lleva `place_provider = 'osm'`, `place_ref =
  'node/123'` (el id de OpenStreetMap, que sobrevive a un cambio de proveedor), su nombre y su dirección (ODbL lo
  permite, con atribución). De Google, solo el id.
- **Atribución**: «© OpenStreetMap contributors» (enlace a openstreetmap.org/copyright) y «Powered by Geoapify» bajo
  la lista de «Comer».

## 5. Comprobar

- «Comer» un día de bolo: salen sitios con «4 min a pie · abierto a las 14h» y la atribución de OpenStreetMap al pie;
  «Mapa» abre Google Maps (o la app elegida) en el sitio.
- La pestaña «En ruta» en un día con un tramo en coche: sitios del tramo de carretera a la hora de comer.
- Hoy, un día con un tramo en coche: la línea dice «con tráfico, 2 h 15 min» en vez de «sin tráfico».
- Si no: `wrangler tail zerotour-web` y buscar `[maps]` (`geoapify … 401` clave mal puesta; `429` cuota de Geoapify;
  `tomtom route 403` clave sin Routing API o tramo gratis gastado).
- Lo que no se ha visto en vivo (no había claves el 29-11): la forma real de la respuesta del corredor (`polyline`)
  de Geoapify y su coste en créditos (se asume 1), y si `arriveAt` de TomTom aplica tráfico histórico. Al poner las
  claves, mirar una vez Hoy un día con coche y «Comer en ruta».

## 6. Quitarlas

`pnpm --filter web exec wrangler secret delete GEOAPIFY_API_KEY` (o `TOMTOM_API_KEY`). La app vuelve sola al modo
sin clave.
