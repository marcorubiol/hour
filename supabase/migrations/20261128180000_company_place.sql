-- G2 (repaso 28-11, ADR-276): la memoria de sitios de la compañía.
--
-- Lo que sabéis de cada ciudad (el bar que abre tarde después de la función,
-- el restaurante que le gustó al técnico, el sitio que no) deja de vivir en la
-- cabeza de alguien. Un sitio es favorito, recomendado o «evitar», con nota,
-- quién lo dijo y atado a una sala, una ciudad o una ruta; sale solo en Hoy y
-- en la ficha de la función cuando volvéis allí.
--
-- `visited` es el sitio elegido desde «Comer» (G1) que aún espera su «¿Os
-- gustó?»: un toque lo hace favorito o «evitar» (lo de Neon: con TDAH nadie
-- rellena fichas). `visit_at` dice cuándo se come, para preguntar después.
--
-- Términos de Google (Places API, «policies»): de un sitio de Google solo se
-- guarda su `place_id` (se puede guardar sin límite) y vuestra nota; el
-- nombre y la dirección se piden frescos al mostrarlo. No se guardan
-- coordenadas en ninguna fila (los términos dejan 30 días; no nos hacen
-- falta: un sitio se ata a una sala, una ciudad o una ruta). Sin clave de
-- Google, un sitio se guarda por nombre y dirección, que son vuestros.
--
-- Permisos: lee quien es de la compañía (`is_workspace_internal_member`, como
-- `venue`); escribe y borra quien edita (`is_workspace_editor`: owner, admin,
-- member; no `viewer`). Un invitado de bolo no lo ve.
--
-- Elegir un sitio en «Comer» es una sola transacción (`pick_company_place`):
-- añade «Parada: <nombre>» a las notas del tramo (sin reescribir el resto) o
-- crea la nota del día, y deja la fila `visited`.

CREATE TABLE public.company_place (
  id              uuid PRIMARY KEY DEFAULT public.uuid_generate_v7(),
  workspace_id    uuid NOT NULL REFERENCES public.workspace(id) ON DELETE CASCADE,
  kind            text NOT NULL CHECK (kind IN ('favorite', 'recommended', 'avoid', 'visited')),
  google_place_id text CHECK (google_place_id ~ '^[A-Za-z0-9_-]+$' AND char_length(google_place_id) <= 300),
  name            text CHECK (char_length(name) <= 200),
  address         text CHECK (char_length(address) <= 300),
  note            text CHECK (char_length(note) <= 1000),
  said_by         uuid REFERENCES public.person(id) ON DELETE SET NULL,
  venue_id        uuid REFERENCES public.venue(id) ON DELETE SET NULL,
  city            text CHECK (char_length(city) <= 120),
  country         character(2),
  route_from      text CHECK (char_length(route_from) <= 120),
  route_to        text CHECK (char_length(route_to) <= 120),
  date_id         uuid REFERENCES public.date(id) ON DELETE SET NULL,
  stage_id        uuid REFERENCES public.travel_stage(id) ON DELETE SET NULL,
  visit_at        timestamptz,
  created_by      uuid DEFAULT auth.uid(),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  -- De Google, el identificador; si no, un nombre vuestro.
  CONSTRAINT company_place_named CHECK (google_place_id IS NOT NULL OR (name IS NOT NULL AND btrim(name) <> '')),
  -- Una ruta tiene sus dos puntas.
  CONSTRAINT company_place_route CHECK ((route_from IS NULL) = (route_to IS NULL))
);

CREATE INDEX company_place_workspace ON public.company_place (workspace_id, kind);
CREATE INDEX company_place_venue ON public.company_place (venue_id) WHERE venue_id IS NOT NULL;
CREATE UNIQUE INDEX company_place_google_once ON public.company_place (workspace_id, google_place_id)
  WHERE google_place_id IS NOT NULL AND kind <> 'visited';

-- Limpia el texto, pone quién lo dijo (la persona de quien escribe, si no
-- se dice otra) y no deja atar el sitio a una sala de otro espacio.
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

CREATE TRIGGER company_place_fill BEFORE INSERT OR UPDATE ON public.company_place
  FOR EACH ROW EXECUTE FUNCTION private.company_place_fill();
CREATE TRIGGER company_place_set_updated_at BEFORE UPDATE ON public.company_place
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER company_place_audit AFTER INSERT OR UPDATE OR DELETE ON public.company_place
  FOR EACH ROW EXECUTE FUNCTION public.write_audit();

-- Quien edita en el espacio: owner, admin o member (no `viewer`).
CREATE OR REPLACE FUNCTION public.is_workspace_editor(p_workspace_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT private.model_has_workspace_role(p_workspace_id, (SELECT auth.uid()),
                                          ARRAY['owner', 'admin', 'member']::public.membership_role[]);
$$;
REVOKE ALL ON FUNCTION public.is_workspace_editor(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_workspace_editor(uuid) TO authenticated, service_role;

ALTER TABLE public.company_place ENABLE ROW LEVEL SECURITY;

CREATE POLICY company_place_select ON public.company_place FOR SELECT TO authenticated
  USING (public.is_workspace_internal_member(workspace_id));
CREATE POLICY company_place_insert ON public.company_place FOR INSERT TO authenticated
  WITH CHECK (public.is_workspace_editor(workspace_id));
CREATE POLICY company_place_update ON public.company_place FOR UPDATE TO authenticated
  USING (public.is_workspace_editor(workspace_id))
  WITH CHECK (public.is_workspace_editor(workspace_id));
CREATE POLICY company_place_delete ON public.company_place FOR DELETE TO authenticated
  USING (public.is_workspace_editor(workspace_id));

REVOKE ALL ON public.company_place FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.company_place TO authenticated;
GRANT ALL ON public.company_place TO service_role;

-- «Apuntar» en «Comer», de una vez: la parada (o la nota) y la visita.
CREATE OR REPLACE FUNCTION public.pick_company_place(
  p_workspace_id    uuid,
  p_line            text,
  p_day             date,
  p_visit_at        timestamptz,
  p_google_place_id text DEFAULT NULL,
  p_stage_id        uuid DEFAULT NULL,
  p_performance_id  uuid DEFAULT NULL,
  p_city            text DEFAULT NULL,
  p_venue_id        uuid DEFAULT NULL,
  p_route_from      text DEFAULT NULL,
  p_route_to        text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_line  text := btrim(coalesce(p_line, ''));
  v_stage public.travel_stage;
  v_stop  text;
  v_place uuid;
  v_route boolean := p_route_from IS NOT NULL AND p_route_to IS NOT NULL;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_workspace_editor(p_workspace_id) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF v_line = '' OR char_length(v_line) > 260 OR position(E'\n' IN v_line) > 0 THEN
    RAISE EXCEPTION 'invalid line' USING ERRCODE = '22023';
  END IF;

  IF p_stage_id IS NOT NULL THEN
    SELECT s.* INTO v_stage
    FROM public.travel_stage s
    JOIN public.date d ON d.id = s.date_id AND d.deleted_at IS NULL
    WHERE s.id = p_stage_id
    FOR UPDATE OF s;
    IF v_stage.id IS NULL OR v_stage.workspace_id <> p_workspace_id THEN
      RAISE EXCEPTION 'stage % not found', p_stage_id USING ERRCODE = '42501';
    END IF;
  END IF;

  -- Quien no edita el viaje (el equipo lo lee) apunta en su nota del día.
  IF v_stage.id IS NOT NULL AND public.has_permission(v_stage.project_id, 'edit:performance') THEN
    -- Solo se añade la línea, una vez: lo que otro escribió a la vez se queda.
    UPDATE public.travel_stage
    SET notes = CASE
      WHEN coalesce(btrim(notes), '') = '' THEN v_line
      WHEN v_line = ANY (SELECT btrim(l) FROM unnest(string_to_array(notes, E'\n')) AS l) THEN notes
      ELSE notes || E'\n' || v_line
    END
    WHERE id = p_stage_id;
    v_stop := 'leg';
  ELSE
    PERFORM public.create_note(v_line, p_day, CASE WHEN p_performance_id IS NULL THEN p_workspace_id END,
                               NULL, NULL, p_performance_id, NULL, NULL);
    v_stop := 'note';
  END IF;

  IF p_google_place_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.company_place WHERE workspace_id = p_workspace_id AND google_place_id = p_google_place_id
  ) THEN
    INSERT INTO public.company_place (workspace_id, kind, google_place_id, city, venue_id, route_from, route_to,
                                      date_id, stage_id, visit_at, created_by)
    VALUES (p_workspace_id, 'visited', p_google_place_id, p_city, p_venue_id,
            CASE WHEN v_route THEN p_route_from END, CASE WHEN v_route THEN p_route_to END,
            v_stage.date_id, v_stage.id, p_visit_at, auth.uid())
    RETURNING id INTO v_place;
  END IF;

  RETURN jsonb_build_object('stop', v_stop, 'place_id', v_place);
END;
$$;

REVOKE ALL ON FUNCTION public.pick_company_place(uuid, text, date, timestamptz, text, uuid, uuid, text, uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pick_company_place(uuid, text, date, timestamptz, text, uuid, uuid, text, uuid, text, text) TO authenticated;

-- ── Cuota de Google Maps por espacio y día (G1, G3) ──────────────────────
-- El Worker pide una ficha antes de cada llamada de pago a Google; sin ficha,
-- la pantalla degrada como sin clave. Los topes viven aquí, no en quien
-- llama. Solo la pide el Worker, con la clave de servicio y el usuario de la
-- sesión que ya leyó con su JWT: un miembro no puede gastar la cuota de su
-- compañía llamando al RPC por PostgREST. El tope de Google Cloud (runbook
-- `google-maps.md`) es la red de debajo.
CREATE TABLE public.maps_usage (
  workspace_id uuid NOT NULL REFERENCES public.workspace(id) ON DELETE CASCADE,
  day          date NOT NULL,
  kind         text NOT NULL CHECK (kind IN ('route', 'places', 'details')),
  n            integer NOT NULL DEFAULT 0,
  PRIMARY KEY (workspace_id, day, kind)
);

ALTER TABLE public.maps_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.maps_usage FROM anon, authenticated;
GRANT ALL ON public.maps_usage TO service_role;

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
  -- Por espacio y día (UTC). Rutas: «cuándo salgo» (2 o 3 llamadas la
  -- primera vez, 1 por refresco) y la polilínea de «Comer»; sitios: búsquedas
  -- de «Comer» con su geocodificación; detalles: los nombres frescos de los
  -- sitios que se enseñan (caché de 30 min).
  v_limit := CASE p_kind WHEN 'route' THEN 200 WHEN 'places' THEN 60 WHEN 'details' THEN 400 END;
  IF v_limit IS NULL THEN
    RAISE EXCEPTION 'unknown kind' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.maps_usage AS u (workspace_id, day, kind, n)
  VALUES (p_workspace_id, (now() AT TIME ZONE 'UTC')::date, p_kind, 1)
  ON CONFLICT (workspace_id, day, kind) DO UPDATE SET n = u.n + 1 WHERE u.n < v_limit
  RETURNING n INTO v_n;
  RETURN v_n IS NOT NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.maps_take(uuid, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.maps_take(uuid, text, uuid) TO service_role;
