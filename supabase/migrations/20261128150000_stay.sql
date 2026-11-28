-- H2 (repaso 28-11, ADR-270): el hotel como dato.
--
-- Hasta hoy el hotel era una línea de texto en `performance.logistics.hotel`
-- (ADR-146 § 4) y el PR #81 tendió un puente sin migración (ADR-256 § 5): la
-- dirección se adivinaba del texto y las noches de «3 nits». Ahora una
-- estancia es una fila: nombre, dirección, entrada, salida (las noches son la
-- resta), horas, teléfono y notas. Cuelga del proyecto y de sus días, y
-- opcionalmente del viaje (`date_id`) o de la función (`performance_id`) desde
-- donde se apuntó. `lat`/`lng` quedan para quien sepa geocodificar («comer
-- cerca del hotel»); hoy se rellenan solo si alguien las da.
--
-- Permisos: los de la producción (`read:performance` / `edit:performance` del
-- proyecto), como `date`. Sin `deleted_at`: una estancia se borra de verdad
-- (no es dinero ni historia). El espacio lo pone el trigger desde el proyecto,
-- así que el INSERT directo no depende de la reclamación del JWT.

CREATE TABLE public.stay (
  id             uuid PRIMARY KEY DEFAULT uuid_generate_v7(),
  workspace_id   uuid NOT NULL REFERENCES public.workspace(id) ON DELETE CASCADE,
  project_id     uuid NOT NULL REFERENCES public.project(id) ON DELETE CASCADE,
  date_id        uuid REFERENCES public.date(id) ON DELETE SET NULL,
  performance_id uuid REFERENCES public.performance(id) ON DELETE SET NULL,
  name           text NOT NULL CHECK (btrim(name) <> '' AND char_length(name) <= 200),
  address        text CHECK (char_length(address) <= 300),
  city           text CHECK (char_length(city) <= 120),
  country        character(2),
  lat            double precision CHECK (lat BETWEEN -90 AND 90),
  lng            double precision CHECK (lng BETWEEN -180 AND 180),
  phone          text CHECK (char_length(phone) <= 40),
  check_in       date NOT NULL,
  check_out      date NOT NULL,
  check_in_time  time,
  check_out_time time,
  notes          text CHECK (char_length(notes) <= 1000),
  created_by     uuid DEFAULT auth.uid(),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT stay_nights CHECK (check_out > check_in),
  CONSTRAINT stay_coords CHECK ((lat IS NULL) = (lng IS NULL))
);

CREATE INDEX stay_project_days ON public.stay (project_id, check_in, check_out);
CREATE INDEX stay_workspace_days ON public.stay (workspace_id, check_out);
CREATE INDEX stay_date ON public.stay (date_id) WHERE date_id IS NOT NULL;
CREATE INDEX stay_performance ON public.stay (performance_id) WHERE performance_id IS NOT NULL;

-- El espacio sale del proyecto; el viaje y la función, del mismo proyecto.
CREATE OR REPLACE FUNCTION private.stay_fill()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  SELECT workspace_id INTO NEW.workspace_id FROM public.project WHERE id = NEW.project_id;
  IF NEW.workspace_id IS NULL THEN
    RAISE EXCEPTION 'project not found' USING ERRCODE = '23503';
  END IF;
  IF NEW.date_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.date WHERE id = NEW.date_id AND project_id = NEW.project_id
  ) THEN
    RAISE EXCEPTION 'the trip belongs to another project' USING ERRCODE = '23514';
  END IF;
  IF NEW.performance_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.performance WHERE id = NEW.performance_id AND project_id = NEW.project_id
  ) THEN
    RAISE EXCEPTION 'the performance belongs to another project' USING ERRCODE = '23514';
  END IF;
  NEW.name := btrim(NEW.name);
  NEW.address := nullif(btrim(coalesce(NEW.address, '')), '');
  NEW.city := nullif(btrim(coalesce(NEW.city, '')), '');
  NEW.phone := nullif(btrim(coalesce(NEW.phone, '')), '');
  NEW.notes := nullif(btrim(coalesce(NEW.notes, '')), '');
  RETURN NEW;
END;
$$;

CREATE TRIGGER stay_fill BEFORE INSERT OR UPDATE ON public.stay
  FOR EACH ROW EXECUTE FUNCTION private.stay_fill();
CREATE TRIGGER stay_set_updated_at BEFORE UPDATE ON public.stay
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER stay_audit AFTER INSERT OR UPDATE OR DELETE ON public.stay
  FOR EACH ROW EXECUTE FUNCTION public.write_audit();

ALTER TABLE public.stay ENABLE ROW LEVEL SECURITY;

CREATE POLICY stay_select ON public.stay FOR SELECT TO authenticated
  USING (public.has_permission(project_id, 'read:performance'));
CREATE POLICY stay_insert ON public.stay FOR INSERT TO authenticated
  WITH CHECK (public.has_permission(project_id, 'edit:performance'));
CREATE POLICY stay_update ON public.stay FOR UPDATE TO authenticated
  USING (public.has_permission(project_id, 'edit:performance'))
  WITH CHECK (public.has_permission(project_id, 'edit:performance'));
CREATE POLICY stay_delete ON public.stay FOR DELETE TO authenticated
  USING (public.has_permission(project_id, 'edit:performance'));

REVOKE ALL ON public.stay FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.stay TO authenticated;
GRANT ALL ON public.stay TO service_role;

-- ── Los hoteles escritos como texto pasan a estancias ─────────────────────
-- «Hotel Sauce · Calle Espoz y Mina 33, Zaragoza · check-in 14h · pagat pel
-- teatre» → nombre «Hotel Sauce», dirección «Calle Espoz y Mina 33,
-- Zaragoza», entrada 14:00, notas «pagat pel teatre». Entra el día de la
-- función y sale tras las noches que diga («3 nits», «tres noches»; una si no
-- lo dice). Una línea del mismo hotel la noche que sigue a otra («segona nit»)
-- alarga esa estancia en vez de crear otra. La clave sale de `logistics`.
--
-- CONSERVADORA (revisión del 28-11): solo se convierte una línea que nombra
-- claramente un alojamiento en su primer trozo («Hotel…», «Hostal…»,
-- «Apartament…», «Airbnb…»), de una función no cancelada, con nombre. Lo
-- demás («Per confirmar», «No cal, tornem a casa», un texto suelto) se queda
-- en la logística como estaba y se ve como una línea más. Nada aborta: las
-- notas se recortan a 1000 y un nombre largo se corta a 200 con el texto
-- entero en las notas. El texto original queda en `audit_log`.
DO $$
DECLARE
  r       record;
  v_text  text;
  v_parts text[];
  v_part  text;
  v_name  text;
  v_addr  text;
  v_notes text[];
  v_n     int;
  v_m     text[];
  v_in    time;
  v_key   text;
  v_prev  uuid;
  v_words constant jsonb := '{"dos":2,"two":2,"deux":2,"tres":3,"three":3,"trois":3,"quatre":4,"cuatro":4,"four":4,"cinc":5,"cinco":5,"five":5,"cinq":5}';
BEGIN
  FOR r IN
    SELECT p.id, p.project_id, p.performed_at, p.city, p.country, p.logistics
    FROM public.performance p
    WHERE p.deleted_at IS NULL
      AND p.status <> 'cancelled'
      AND p.project_id IS NOT NULL
      AND jsonb_typeof(p.logistics) = 'object'
      AND EXISTS (
        SELECT 1 FROM jsonb_object_keys(p.logistics) k
        WHERE lower(k) IN ('hotel', 'accommodation', 'alojamiento', 'allotjament', 'hebergement', 'hébergement')
      )
    ORDER BY p.project_id, p.performed_at
  LOOP
    SELECT k INTO v_key FROM jsonb_object_keys(r.logistics) k
    WHERE lower(k) IN ('hotel', 'accommodation', 'alojamiento', 'allotjament', 'hebergement', 'hébergement')
    LIMIT 1;
    v_text := CASE jsonb_typeof(r.logistics -> v_key)
      WHEN 'string' THEN r.logistics ->> v_key
      ELSE NULL
    END;
    IF v_text IS NULL OR btrim(v_text) = '' THEN
      CONTINUE;
    END IF;

    v_parts := ARRAY(SELECT btrim(x) FROM unnest(string_to_array(v_text, '·')) x WHERE btrim(x) <> '');
    v_name := v_parts[1];
    -- Solo lo que claramente es un alojamiento; lo demás se queda como estaba.
    IF v_name IS NULL OR btrim(v_name) = ''
       OR v_name !~* '(hotel|hôtel|hostal|hostel|hostería|albergue|alberg|auberge|aparthotel|apartament|apartamento|apartment|appartement|pensi[oó]n|pensió|parador|motel|airbnb|b&b|bed and breakfast|casa rural|residencia|résidence|gîte|guest ?house|ibis|ilunion)'
       OR v_name ~* '^\s*((no|sin|sense|sans|per confirmar|por confirmar|pendent|pendiente|tbd|tbc)\y|\?)'
    THEN
      CONTINUE;
    END IF;
    v_addr := NULL;
    v_notes := CASE WHEN char_length(v_name) > 200 THEN ARRAY[v_name] ELSE '{}' END;
    v_name := left(v_name, 200);
    v_n := 1;
    v_in := NULL;
    FOR i IN 2 .. coalesce(array_length(v_parts, 1), 1) LOOP
      v_part := v_parts[i];
      IF v_addr IS NULL AND (
        v_part ~* '^(c/|c\.|calle|carrer|avda\.?|av\.?|avenida|avinguda|pl\.?|plaza|plaça|paseo|passeig|pg\.?|ronda|camino|camí|travessera|rue|avenue|boulevard|bd|place|quai|street|road)\s'
        OR v_part ~* '^[0-9]+[[:alpha:]]?,?\s+(rue|avenue|boulevard|place|quai|street|road|calle|carrer|avenida|avinguda|plaza|plaça|paseo|passeig)\s'
        OR v_part ~ '[0-9]+[[:alpha:]]?\s*,\s*[[:alpha:]]'
      ) THEN
        v_addr := left(v_part, 300);
        CONTINUE;
      END IF;
      v_m := regexp_match(lower(v_part), '^([0-9]+|[a-z]+)\s+(nits|noches|nights|nuits)$');
      IF v_m IS NOT NULL THEN
        v_n := coalesce(CASE WHEN v_m[1] ~ '^[0-9]+$' THEN v_m[1]::int ELSE (v_words ->> v_m[1])::int END, 1);
        CONTINUE;
      END IF;
      v_m := regexp_match(lower(v_part), '^check-?in\s*([0-9]{1,2})(?:[:h.]([0-9]{2}))?\s*h?$');
      IF v_m IS NOT NULL AND v_m[1]::int < 24 THEN
        v_in := make_time(v_m[1]::int, coalesce(v_m[2], '0')::int, 0);
        CONTINUE;
      END IF;
      v_notes := v_notes || v_part;
    END LOOP;
    v_n := greatest(1, least(v_n, 60));

    SELECT s.id INTO v_prev FROM public.stay s
    WHERE s.project_id = r.project_id
      AND lower(s.name) = lower(v_name)
      AND s.check_in <= r.performed_at
      AND s.check_out >= r.performed_at
    ORDER BY s.check_in DESC
    LIMIT 1;

    IF v_prev IS NOT NULL THEN
      UPDATE public.stay s SET
        check_out = greatest(s.check_out, r.performed_at + v_n),
        address = coalesce(s.address, v_addr),
        notes = left(nullif(concat_ws(' · ', s.notes, nullif(array_to_string(v_notes, ' · '), '')), ''), 1000)
      WHERE s.id = v_prev;
    ELSE
      INSERT INTO public.stay (project_id, performance_id, name, address, city, country, check_in, check_out, check_in_time, notes)
      VALUES (
        r.project_id, r.id, v_name, v_addr, r.city, r.country, r.performed_at, r.performed_at + v_n, v_in,
        left(nullif(array_to_string(v_notes, ' · '), ''), 1000)
      );
    END IF;

    UPDATE public.performance SET logistics = logistics - v_key WHERE id = r.id;
  END LOOP;
END;
$$;

-- ── La hoja pública lleva los hoteles del día ─────────────────────────────
-- Firma copiada de la base viva (pg_get_functiondef): solo se añade `stays`.
CREATE OR REPLACE FUNCTION public.get_public_roadsheet(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_share public.roadsheet_share;
  v_result jsonb;
  -- 120 · la matriz de ADR-041 (`ROLE_SECTIONS`, `PERSONAL_CONTACTS` en
  -- $lib/roadsheet), ya aquí: lo que el rol no ve no sale de la base.
  v_contacts boolean;
  -- 121 B (ADR-183): la zona del día y si la persona del enlace sigue en la función.
  v_tz text;
  v_person_role text;
BEGIN
  SELECT * INTO v_share
  FROM public.roadsheet_share
  WHERE token = p_token AND revoked_at IS NULL
    -- ADR-163 § 2: un enlace caducado no devuelve nada, como uno revocado.
    AND expires_at > now();
  IF v_share.id IS NULL THEN
    RETURN NULL;
  END IF;
  -- Un enlace personal vale lo que la persona en la función hoy: si ya no está,
  -- nada (como un token inválido); si está, su papel de hoy, no el guardado.
  IF v_share.person_id IS NOT NULL THEN
    v_person_role := private.roadsheet_person_role(v_share.performance_id, v_share.person_id);
    IF v_person_role IS NULL THEN
      RETURN NULL;
    END IF;
    v_share.role := v_person_role;
  END IF;
  v_contacts := v_share.role = 'tech_manager';
  v_tz := private.performance_timezone(v_share.performance_id);

  SELECT jsonb_build_object(
    'role', v_share.role,
    'performance', jsonb_build_object(
      'id', p.id, 'slug', p.slug, 'performed_at', p.performed_at,
      'status', p.status, 'venue_name', p.venue_name, 'city', p.city,
      'country', p.country,
      -- 226 (ADR-226): la nota para quien recibe la hoja, en todos los roles.
      'shared_note', p.shared_note,
      'logistics', CASE WHEN v_share.role IN ('performer', 'tech_manager')
                        THEN p.logistics ELSE '{}'::jsonb END,
      'hospitality', CASE WHEN v_share.role = 'performer'
                          THEN p.hospitality ELSE '{}'::jsonb END,
      'technical', CASE WHEN v_share.role IN ('venue', 'tech_manager')
                        THEN p.technical ELSE '{}'::jsonb END
    ) || private.performance_timeslots(p.id)
      -- ADR-090 P3: la escaleta ENTERA, en su orden, momentos libres incluidos.
      -- Misma forma que el bundle interno (`ScheduleMoment`): sin `notes`,
      -- que esta proyección pública no ha llevado nunca.
      || jsonb_build_object('schedule', COALESCE((
           SELECT jsonb_agg(jsonb_build_object(
             'kind', s.kind, 'label', s.label, 'at', s.at, 'ends_at', s.ends_at)
             ORDER BY s.sort)
           FROM public.schedule_slot s
           WHERE s.performance_id = p.id), '[]'::jsonb)),
    'project', (SELECT jsonb_build_object('name', pr.name, 'slug', pr.slug)
                FROM public.project pr WHERE pr.id = p.project_id),
    'venue', (SELECT jsonb_build_object(
                'name', vn.name, 'city', vn.city, 'country', vn.country,
                'address', vn.address, 'capacity', vn.capacity,
                'timezone', vn.timezone, 'contacts', vn.contacts)
              FROM public.venue vn WHERE vn.id = p.venue_id AND vn.deleted_at IS NULL),
    'cast', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'role', cm.role,
        'person', jsonb_build_object('full_name', pe.full_name,
                    'email', CASE WHEN v_contacts THEN pe.email END,
                    'phone', CASE WHEN v_contacts THEN pe.phone END)))
      FROM public.cast_member cm
      JOIN public.person pe ON pe.id = cm.person_id
      WHERE cm.project_id = p.project_id AND cm.deleted_at IS NULL), '[]'::jsonb),
    'cast_overrides', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'role', co.role, 'reason', co.reason,
        'person', jsonb_build_object('full_name', pe.full_name,
                    'email', CASE WHEN v_contacts THEN pe.email END,
                    'phone', CASE WHEN v_contacts THEN pe.phone END),
        'replaces', rp.full_name))
      FROM public.cast_override co
      JOIN public.person pe ON pe.id = co.person_id
      LEFT JOIN public.person rp ON rp.id = co.replaces_person_id
      WHERE co.performance_id = p.id AND co.deleted_at IS NULL), '[]'::jsonb),
    'crew', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'role', cr.role,
        'notes', CASE WHEN v_contacts THEN cr.notes END,
        'contact_override', CASE WHEN v_contacts THEN cr.contact_override END,
        'person', jsonb_build_object('full_name', pe.full_name,
                    'email', CASE WHEN v_contacts THEN pe.email END,
                    'phone', CASE WHEN v_contacts THEN pe.phone END)))
      FROM public.crew_assignment cr
      JOIN public.person pe ON pe.id = cr.person_id
      WHERE cr.performance_id = p.id AND cr.deleted_at IS NULL), '[]'::jsonb),
    'assets', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'kind', av.kind, 'direction', av.direction, 'notes', NULL::text, 'uploaded_at', av.uploaded_at))
      FROM public.asset_version av
      WHERE v_share.role = 'tech_manager'
        AND av.performance_id = p.id AND av.deleted_at IS NULL), '[]'::jsonb),
    -- 88: los materiales de salida de la línea y de la función, con enlace.
    'materials', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'kind', av.kind, 'url', av.url, 'slug', av.slug, 'uploaded_at', av.uploaded_at,
        'scope', CASE WHEN av.performance_id IS NOT NULL THEN 'performance' ELSE 'line' END)
        ORDER BY (av.performance_id IS NULL), av.kind, av.uploaded_at DESC)
      FROM public.asset_version av
      WHERE av.deleted_at IS NULL
        AND av.direction = 'outbound'
        AND av.url ~* '^https?://'
        AND (av.performance_id = p.id OR (p.line_id IS NOT NULL AND av.line_id = p.line_id))), '[]'::jsonb)
  )
  -- ADR-166 + ADR-242: viajes atados al bolo (y a su línea sin bolo), o el
  -- día y la víspera si no hay ninguno atado; solo para quien viaja, nunca venue.
  || CASE WHEN v_share.role IN ('performer', 'tech_manager')
          THEN jsonb_build_object('travel', private.performance_trips_jsonb(p.id, false, false))
          ELSE '{}'::jsonb END
  -- H2 (ADR-270): los hoteles del día, con los viajes: para quien viaja, nunca venue.
  || CASE WHEN v_share.role IN ('performer', 'tech_manager')
          THEN jsonb_build_object('stays', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
              'id', st.id, 'workspace_id', st.workspace_id, 'project_id', st.project_id,
              'date_id', st.date_id, 'performance_id', st.performance_id,
              'name', st.name, 'address', st.address, 'city', st.city, 'country', st.country,
              'lat', st.lat, 'lng', st.lng, 'phone', st.phone,
              'check_in', st.check_in, 'check_out', st.check_out,
              'check_in_time', st.check_in_time, 'check_out_time', st.check_out_time,
              'notes', st.notes) ORDER BY st.check_in)
            FROM public.stay st
            WHERE st.project_id = p.project_id
              AND st.check_in <= p.performed_at AND st.check_out >= p.performed_at), '[]'::jsonb))
          ELSE '{}'::jsonb END
  -- 121 B (ADR-183): las horas que movió un aviso, para «cambiado hoy · antes HH:MM».
  || jsonb_build_object('late_moves', COALESCE((
       SELECT jsonb_agg(jsonb_build_object(
         'kind', n.milestone_kind, 'label', n.milestone_label,
         'from', n.moved_from, 'to', n.moved_to, 'moved_at', n.moved_at)
         ORDER BY n.moved_at)
       FROM public.roadsheet_late_notice n
       WHERE n.performance_id = p.id AND n.moved_at IS NOT NULL), '[]'::jsonb))
  -- 143 (ADR-129 § 7): el oficio del espacio, para que la hoja hable el suyo.
  || jsonb_build_object('trade', (SELECT w.trade FROM public.workspace w WHERE w.id = p.workspace_id))
  -- 226 (ADR-226): a quién llama la sala. Solo en el enlace de sala.
  || CASE WHEN v_share.role = 'venue' THEN jsonb_build_object('company_contact', (
       SELECT CASE
                WHEN x.person_name IS NOT NULL AND x.person_phone IS NOT NULL
                  THEN jsonb_build_object('kind', 'person', 'name', x.person_name, 'phone', x.person_phone)
                WHEN x.ws_phone IS NOT NULL
                  THEN jsonb_build_object('kind', 'company', 'name', x.ws_name, 'phone', x.ws_phone)
              END
       FROM (
         SELECT
           CASE WHEN p.venue_contact_person_id IS NOT NULL
                 AND private.roadsheet_person_role(p.id, p.venue_contact_person_id) IS NOT NULL
                THEN nullif(btrim(private.roadsheet_person_name(p.workspace_id, p.venue_contact_person_id)), '')
           END AS person_name,
           CASE WHEN p.venue_contact_person_id IS NOT NULL
                 AND private.roadsheet_person_role(p.id, p.venue_contact_person_id) IS NOT NULL
                THEN coalesce(
                  (SELECT nullif(btrim(ca.contact_override->>'phone'), '')
                   FROM public.crew_assignment ca
                   WHERE ca.performance_id = p.id AND ca.person_id = p.venue_contact_person_id
                     AND ca.deleted_at IS NULL
                     AND nullif(btrim(ca.contact_override->>'phone'), '') IS NOT NULL
                   ORDER BY ca.created_at LIMIT 1),
                  (SELECT nullif(btrim(wp.phone), '')
                   FROM public.workspace_person wp
                   WHERE wp.workspace_id = p.workspace_id AND wp.person_id = p.venue_contact_person_id
                     AND wp.deleted_at IS NULL
                   LIMIT 1))
           END AS person_phone,
           w.name AS ws_name,
           nullif(btrim(w.phone), '') AS ws_phone
         FROM public.workspace w
         WHERE w.id = p.workspace_id) x))
     ELSE '{}'::jsonb END
  -- Sólo en un enlace personal de alguien que sigue en la función: de quién es
  -- la hoja y «Llego tarde».
  || CASE WHEN v_person_role IS NOT NULL THEN jsonb_build_object(
       'holder', jsonb_build_object(
         'name', private.roadsheet_person_name(p.workspace_id, v_share.person_id),
         'role', private.roadsheet_person_role_word(p.id, v_share.person_id)),
       'late', jsonb_build_object(
         'open', (now() AT TIME ZONE v_tz)::date = p.performed_at,
         'recipients', COALESCE((
           SELECT jsonb_agg(x.name ORDER BY x.name)
           FROM (
             SELECT DISTINCT nullif(btrim(up.full_name), '') AS name
             FROM public.membership m
             JOIN public.user_profile up ON up.user_id = m.user_id
             WHERE m.level = 'workspace' AND m.workspace_id = p.workspace_id
               AND m.accepted_at IS NOT NULL
               AND public.has_permission_for_user(p.project_id, 'edit:performance', m.user_id)
           ) x WHERE x.name IS NOT NULL), '[]'::jsonb),
         'last', (
           SELECT jsonb_build_object(
             'created_at', n.created_at, 'minutes', n.minutes,
             'milestone', CASE WHEN n.milestone_at IS NULL THEN NULL ELSE jsonb_build_object(
               'kind', n.milestone_kind, 'label', n.milestone_label, 'at', n.milestone_at) END,
             'seen_at', n.seen_at,
             'seen_by', (SELECT nullif(btrim(up.full_name), '') FROM public.user_profile up
                         WHERE up.user_id = n.seen_by))
           FROM public.roadsheet_late_notice n
           WHERE n.share_id = v_share.id
             AND (n.created_at AT TIME ZONE v_tz)::date = (now() AT TIME ZONE v_tz)::date
           ORDER BY n.created_at DESC, n.id DESC
           LIMIT 1)))
     ELSE '{}'::jsonb END
  INTO v_result
  FROM public.performance p
  WHERE p.id = v_share.performance_id AND p.deleted_at IS NULL;

  RETURN v_result;
END;
$function$;
