-- Mapas con proveedores (repaso 29-11, ADR-294).
--
-- «Comer» y «Sales a las…» dejan de depender de Google: el Worker busca y
-- calcula rutas con el proveedor que diga la configuración (OpenStreetMap
-- por Geoapify y TomTom con tráfico, o Google si un día hay clave) y al tocar
-- un sitio se abre la app de mapas de la persona con un enlace, que no cuesta.
--
-- 1. LA CUOTA ES MENSUAL. Hasta hoy, topes por espacio y día; ahora por
--    espacio y mes (UTC), que es como cobran los proveedores y como se
--    reparte el uso de una compañía de gira (un día de viaje gasta lo de una
--    semana sin bolos). La columna `day` pasa a ser `month`: el primer día del
--    mes. Las filas diarias que hubiera se suman en su mes. Nuevo tipo
--    `geocode` (buscar dónde está una dirección): con OpenStreetMap ya no va
--    dentro de `places`.
--
-- 2. UN SITIO DE LA COMPAÑÍA PUEDE SER DE CUALQUIER PROVEEDOR. `company_place`
--    solo sabía de Google (`google_place_id`). Ahora lleva una referencia
--    neutra, `place_provider` + `place_ref`, como la parada del carril 9
--    (`travel_stop`, ADR-293): 'google' + place_id, 'geoapify' + su id,
--    'osm' + 'node/123'. `google_place_id` se queda y un trigger lo mantiene
--    a la par en los dos sentidos, para que lo que ya escribe Google (y
--    `pick_company_place`) siga igual. De Google solo el id (sus términos);
--    de OpenStreetMap (ODbL, con atribución) también el nombre y la dirección.

-- ── 1. Cuota mensual ────────────────────────────────────────────────────
ALTER TABLE public.maps_usage RENAME COLUMN day TO month;
ALTER TABLE public.maps_usage DROP CONSTRAINT IF EXISTS maps_usage_kind_check;

-- Lo diario, sumado en su mes.
INSERT INTO public.maps_usage AS u (workspace_id, month, kind, n)
  SELECT workspace_id, date_trunc('month', month)::date, kind, sum(n)::int
  FROM public.maps_usage WHERE extract(day FROM month) <> 1 GROUP BY 1, 2, 3
  ON CONFLICT (workspace_id, month, kind) DO UPDATE SET n = u.n + excluded.n;
DELETE FROM public.maps_usage WHERE extract(day FROM month) <> 1;

ALTER TABLE public.maps_usage
  ADD CONSTRAINT maps_usage_kind_check CHECK (kind IN ('route', 'places', 'details', 'geocode')),
  ADD CONSTRAINT maps_usage_month_first CHECK (extract(day FROM month) = 1);

COMMENT ON TABLE public.maps_usage IS
  'ADR-294: paid map calls per space, month (UTC, first day) and kind. Written only by maps_take (service role).';

CREATE OR REPLACE FUNCTION public.maps_take(p_workspace_id uuid, p_kind text, p_user_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_limit int;
  v_n     int;
BEGIN
  IF p_user_id IS NULL OR NOT private.model_has_workspace_role(p_workspace_id, p_user_id,
       ARRAY['owner', 'admin', 'member', 'viewer']::public.membership_role[]) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  -- Por espacio y mes (UTC). Una compañía de gira hace unas 40 búsquedas y
  -- 60 rutas al mes (ADR-294); los topes son ese uso por cinco (rutas algo
  -- más: TomTom no deja guardar su respuesta para otro usuario, así que
  -- cada miembro que mira Hoy pregunta), para que un mes de mucha gira no se
  -- quede sin, y un abuso no pase de 0,40 EUR por espacio y mes en TomTom.
  -- Rutas: «Sales a las…» (una llamada con TomTom, 2 o 3 con Google) y la
  -- ruta de «Comer en ruta»; sitios: búsquedas de «Comer»; geocode: dónde
  -- está una dirección (en caché 7 días con OpenStreetMap); detalles: nombres
  -- frescos de sitios de Google (caché de 30 min).
  v_limit := CASE p_kind WHEN 'route' THEN 400 WHEN 'places' THEN 200 WHEN 'geocode' THEN 300 WHEN 'details' THEN 1000 END;
  IF v_limit IS NULL THEN
    RAISE EXCEPTION 'unknown kind' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.maps_usage AS u (workspace_id, month, kind, n)
  VALUES (p_workspace_id, date_trunc('month', now() AT TIME ZONE 'UTC')::date, p_kind, 1)
  ON CONFLICT (workspace_id, month, kind) DO UPDATE SET n = u.n + 1 WHERE u.n < v_limit
  RETURNING n INTO v_n;
  RETURN v_n IS NOT NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.maps_take(uuid, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.maps_take(uuid, text, uuid) TO service_role;

-- ── 2. Referencia neutra en los sitios de la compañía ──────────────────
ALTER TABLE public.company_place
  ADD COLUMN place_provider text CHECK (place_provider ~ '^[a-z][a-z0-9_-]{0,31}$'),
  ADD COLUMN place_ref text CHECK (place_ref ~ '^[A-Za-z0-9_:/.-]+$' AND position('..' IN place_ref) = 0 AND char_length(place_ref) <= 300);

UPDATE public.company_place SET place_provider = 'google', place_ref = google_place_id WHERE google_place_id IS NOT NULL;

ALTER TABLE public.company_place
  ADD CONSTRAINT company_place_ref CHECK ((place_provider IS NULL) = (place_ref IS NULL)),
  ADD CONSTRAINT company_place_google_same CHECK (
    google_place_id IS NULL OR (place_provider = 'google' AND place_ref = google_place_id)
  ),
  DROP CONSTRAINT company_place_named,
  ADD CONSTRAINT company_place_named CHECK (place_ref IS NOT NULL OR (name IS NOT NULL AND btrim(name) <> ''));

CREATE UNIQUE INDEX company_place_ref_once ON public.company_place (workspace_id, place_provider, place_ref)
  WHERE place_ref IS NOT NULL AND kind <> 'visited';

COMMENT ON COLUMN public.company_place.place_provider IS
  'ADR-294: who the place is from (google, geoapify, osm, …); null for a place the company wrote by hand.';
COMMENT ON COLUMN public.company_place.place_ref IS
  'ADR-294: the place''s id at its provider. For Google it equals google_place_id (kept in step by the fill trigger).';

-- `google_place_id` y la referencia neutra, a la par: lo de antes escribe el
-- primero, lo nuevo la segunda. De Google solo el id: el nombre y la
-- dirección que lleguen con él se quitan (sus términos).
CREATE OR REPLACE FUNCTION private.company_place_fill()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  NEW.name := nullif(btrim(coalesce(NEW.name, '')), '');
  NEW.address := nullif(btrim(coalesce(NEW.address, '')), '');
  NEW.note := nullif(btrim(coalesce(NEW.note, '')), '');
  NEW.city := nullif(btrim(coalesce(NEW.city, '')), '');
  NEW.route_from := nullif(btrim(coalesce(NEW.route_from, '')), '');
  NEW.route_to := nullif(btrim(coalesce(NEW.route_to, '')), '');
  NEW.place_provider := nullif(lower(btrim(coalesce(NEW.place_provider, ''))), '');
  NEW.place_ref := nullif(btrim(coalesce(NEW.place_ref, '')), '');
  IF NEW.google_place_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.google_place_id IS DISTINCT FROM OLD.google_place_id) THEN
    NEW.place_provider := 'google';
    NEW.place_ref := NEW.google_place_id;
  ELSIF NEW.place_provider = 'google' THEN
    NEW.google_place_id := NEW.place_ref;
  ELSIF NEW.place_provider IS DISTINCT FROM 'google' THEN
    NEW.google_place_id := NULL;
  END IF;
  IF NEW.place_provider = 'google' AND TG_OP = 'INSERT' THEN
    NEW.name := NULL;
    NEW.address := NULL;
  END IF;
  IF TG_OP = 'INSERT' AND NEW.said_by IS NULL THEN
    SELECT person_id INTO NEW.said_by FROM public.user_profile WHERE user_id = auth.uid();
  END IF;
  IF NEW.venue_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.venue WHERE id = NEW.venue_id AND workspace_id = NEW.workspace_id
  ) THEN
    RAISE EXCEPTION 'the venue belongs to another space' USING ERRCODE = '23514';
  END IF;
  IF NEW.date_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.date WHERE id = NEW.date_id AND workspace_id = NEW.workspace_id
  ) THEN
    RAISE EXCEPTION 'the trip belongs to another space' USING ERRCODE = '23514';
  END IF;
  IF NEW.stage_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.travel_stage WHERE id = NEW.stage_id AND workspace_id = NEW.workspace_id
  ) THEN
    RAISE EXCEPTION 'the leg belongs to another space' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
