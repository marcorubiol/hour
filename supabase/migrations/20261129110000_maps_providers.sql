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
--    a la par en los dos sentidos, para que lo que ya escribe Google siga
--    igual. De Google solo el id (sus términos); de OpenStreetMap (ODbL, con
--    atribución) también el nombre y la dirección.
--
-- 3. «¿OS GUSTÓ?» DE CUALQUIER PROVEEDOR. `pick_company_place` (ADR-293,
--    `20261129100000_travel_stop`) dejaba la visita solo para un sitio de
--    Google; ahora para cualquiera con referencia. Misma firma (copiada de la
--    base viva), solo cambia ese bloque.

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

-- ── 3. La visita de «Comer», de cualquier proveedor ─────────────────────
CREATE OR REPLACE FUNCTION public.pick_company_place(p_workspace_id uuid, p_day date, p_visit_at timestamp with time zone, p_place_provider text DEFAULT NULL::text, p_place_ref text DEFAULT NULL::text, p_name text DEFAULT NULL::text, p_address text DEFAULT NULL::text, p_lat double precision DEFAULT NULL::double precision, p_lng double precision DEFAULT NULL::double precision, p_note text DEFAULT NULL::text, p_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_stage_id uuid DEFAULT NULL::uuid, p_performance_id uuid DEFAULT NULL::uuid, p_city text DEFAULT NULL::text, p_venue_id uuid DEFAULT NULL::uuid, p_route_from text DEFAULT NULL::text, p_route_to text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_ref     text := nullif(btrim(coalesce(p_place_ref, '')), '');
  v_prov    text := CASE WHEN nullif(btrim(coalesce(p_place_ref, '')), '') IS NOT NULL THEN lower(btrim(p_place_provider)) END;
  -- De Google solo el id: el nombre, la dirección y el punto se quedan fuera.
  v_id_only boolean := v_prov IS NOT DISTINCT FROM 'google';
  v_name    text := CASE WHEN NOT v_id_only THEN nullif(btrim(coalesce(p_name, '')), '') END;
  v_address text := CASE WHEN NOT v_id_only THEN nullif(btrim(coalesce(p_address, '')), '') END;
  v_lat     double precision := CASE WHEN NOT v_id_only AND p_lng IS NOT NULL THEN p_lat END;
  v_lng     double precision := CASE WHEN NOT v_id_only AND p_lat IS NOT NULL THEN p_lng END;
  v_note    text := nullif(btrim(coalesce(p_note, '')), '');
  v_me      uuid := private.my_person_id();
  v_stage   public.travel_stage;
  v_perf    public.performance;
  v_kind    text;
  v_stop    public.travel_stop;
  v_place   uuid;
  v_route   boolean := p_route_from IS NOT NULL AND p_route_to IS NOT NULL;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_workspace_internal_member(p_workspace_id) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF v_ref IS NOT NULL AND v_prov IS NULL THEN
    RAISE EXCEPTION 'a place reference needs its provider' USING ERRCODE = '22023';
  END IF;
  IF v_ref IS NULL AND v_name IS NULL THEN
    RAISE EXCEPTION 'a stop needs a place or a name' USING ERRCODE = '22023';
  END IF;

  IF p_stage_id IS NOT NULL THEN
    SELECT s.* INTO v_stage
    FROM public.travel_stage s
    JOIN public.date d ON d.id = s.date_id AND d.deleted_at IS NULL
    WHERE s.id = p_stage_id;
    IF v_stage.id IS NULL OR v_stage.workspace_id <> p_workspace_id
       OR NOT public.has_permission(v_stage.project_id, 'read:performance') THEN
      RAISE EXCEPTION 'stage % not found', p_stage_id USING ERRCODE = '42501';
    END IF;
    -- En el tramo: quien edita el viaje o quien va en él.
    IF public.has_permission(v_stage.project_id, 'edit:performance') OR private.goes_on_trip(v_stage.date_id) THEN
      v_kind := 'leg';
    END IF;
  END IF;

  IF v_kind IS NULL AND p_performance_id IS NOT NULL THEN
    SELECT p.* INTO v_perf FROM public.performance p
    WHERE p.id = p_performance_id AND p.workspace_id = p_workspace_id AND p.deleted_at IS NULL;
    IF v_perf.id IS NOT NULL AND public.has_permission(v_perf.project_id, 'read:performance') AND (
      public.has_permission(v_perf.project_id, 'edit:performance')
      OR EXISTS (SELECT 1 FROM public.commitment_person cp
                 WHERE cp.performance_id = v_perf.id AND cp.state = 'going' AND cp.person_id = v_me)
    ) THEN
      v_kind := 'day';
    END IF;
  END IF;

  v_kind := coalesce(v_kind, 'mine');

  -- El mismo sitio dos veces en el mismo sitio es una parada.
  SELECT t.* INTO v_stop FROM public.travel_stop t
  WHERE t.workspace_id = p_workspace_id
    AND CASE v_kind
          WHEN 'leg' THEN t.stage_id = v_stage.id
          WHEN 'day' THEN t.stage_id IS NULL AND t.performance_id = v_perf.id
          ELSE t.stage_id IS NULL AND t.performance_id IS NULL AND t.day = p_day AND t.created_by = auth.uid()
        END
    AND CASE WHEN v_ref IS NOT NULL THEN t.place_provider = v_prov AND t.place_ref = v_ref
             ELSE t.place_ref IS NULL AND lower(t.name) = lower(v_name) END
  LIMIT 1;

  IF v_stop.id IS NULL THEN
    INSERT INTO public.travel_stop (workspace_id, project_id, date_id, stage_id, performance_id, day,
                                    place_provider, place_ref, name, address, lat, lng, note, at, added_by, created_by)
    VALUES (p_workspace_id,
            CASE v_kind WHEN 'leg' THEN v_stage.project_id WHEN 'day' THEN v_perf.project_id END,
            CASE WHEN v_kind = 'leg' THEN v_stage.date_id END,
            CASE WHEN v_kind = 'leg' THEN v_stage.id END,
            CASE WHEN v_kind = 'day' THEN v_perf.id END,
            p_day, v_prov, v_ref, v_name, v_address, v_lat, v_lng, v_note, p_at, v_me, auth.uid())
    RETURNING * INTO v_stop;
  -- Ya era parada: la nota solo la llena quien puede cambiarla (no la de otro).
  ELSIF v_note IS NOT NULL AND v_stop.note IS NULL AND private.may_change_travel_stop(v_stop) THEN
    UPDATE public.travel_stop SET note = v_note WHERE id = v_stop.id RETURNING * INTO v_stop;
  END IF;

  -- La visita que espera su «¿Os gustó?» (G2), de cualquier proveedor
  -- (ADR-294): de Google solo el id (el trigger lo copia a `google_place_id`),
  -- de OpenStreetMap también el nombre y la dirección; solo quien edita sitios.
  IF v_ref IS NOT NULL AND public.is_workspace_editor(p_workspace_id) AND NOT EXISTS (
    SELECT 1 FROM public.company_place WHERE workspace_id = p_workspace_id AND place_provider = v_prov AND place_ref = v_ref
  ) THEN
    INSERT INTO public.company_place (workspace_id, kind, place_provider, place_ref, name, address, city, venue_id,
                                      route_from, route_to, date_id, stage_id, visit_at, created_by)
    VALUES (p_workspace_id, 'visited', v_prov, v_ref, v_name, v_address, p_city, p_venue_id,
            CASE WHEN v_route THEN p_route_from END, CASE WHEN v_route THEN p_route_to END,
            v_stage.date_id, v_stage.id, p_visit_at, auth.uid())
    RETURNING id INTO v_place;
  END IF;

  -- `can_note`: la pantalla ofrece el campo de nota solo si la sesión puede escribirla.
  RETURN jsonb_build_object('stop', v_kind, 'stop_id', v_stop.id, 'place_id', v_place,
                            'can_note', private.may_change_travel_stop(v_stop));
END;
$$;
