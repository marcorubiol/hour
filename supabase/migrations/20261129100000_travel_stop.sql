-- La parada apuntada es un dato propio (repaso 29-11, ADR-293).
--
-- Hasta hoy «Apuntar» en «Comer» (G1, ADR-276) escribía una línea «Parada:
-- Casa Pepe» en las notas del tramo, o una nota privada del día. Decisión de
-- Marco (29-11): la parada lleva el identificador de Google, quién la puso y
-- una nota, no una línea de texto.
--
-- El sitio no se ata a Google (ajuste de Marco, 29-11: otro carril busca con
-- proveedores de OpenStreetMap u otros más baratos y abre después en Google
-- Maps con un enlace): la parada guarda una referencia neutra, `place_provider`
-- ('google', 'osm' u otro) y `place_ref` (el id en ese proveedor).
--
-- Una parada cuelga de:
--   · un tramo (`stage_id`, con su viaje y su proyecto): la ve quien ve el tramo;
--   · o, sin viaje, de la función del día (`performance_id`): la ve quien ve la función;
--   · o, sin nada, del día y de quien la puso (privada, como la nota de antes).
--
-- Qué se guarda de cada proveedor: de Google, solo su `place_id` (sus
-- términos); el nombre y la dirección se piden al mostrarla (Place Details por
-- el Worker, con su caché corta). De OpenStreetMap (ODbL, con atribución) u
-- otro que lo permita, también el nombre, la dirección y las coordenadas. Sin
-- proveedor, el nombre y la dirección que escribió la persona, que son suyos.
-- Un CHECK impide guardar nada más que el id de un sitio de Google.
--
-- PERMISOS
--   Leer:   quien lee el tramo o la función (`read:performance`); la privada, quien la puso.
--   Poner:  quien edita el viaje (`edit:performance`) o quien va en él (dijo
--           «voy»); sin eso, la parada baja a la función (si va a ella o la
--           edita) y si no, a su día, privada. Lo decide `pick_company_place`.
--   Quitar y cambiar la nota: quien la puso o quien edita el viaje.
-- Escritura solo por RPC; la tabla es de solo lectura.
--
-- `pick_company_place` cambia de firma (ya no recibe una línea de texto): se
-- borra la de antes y se crea la nueva, sin sobrecarga. Las líneas «Parada: X»
-- que ya hubiera en notas de tramos pasan a ser paradas (sin quién) y salen
-- de la nota.

CREATE TABLE public.travel_stop (
  id              uuid PRIMARY KEY DEFAULT public.uuid_generate_v7(),
  workspace_id    uuid NOT NULL REFERENCES public.workspace(id) ON DELETE CASCADE,
  project_id      uuid REFERENCES public.project(id) ON DELETE CASCADE,
  date_id         uuid REFERENCES public.date(id) ON DELETE CASCADE,
  stage_id        uuid REFERENCES public.travel_stage(id) ON DELETE CASCADE,
  performance_id  uuid REFERENCES public.performance(id) ON DELETE CASCADE,
  -- El día de una parada sin tramo (el de la función, o el de quien la puso).
  day             date,
  -- El proveedor del sitio y su id allí ('google' + place_id, 'osm' + 'node/123').
  place_provider  text CHECK (place_provider ~ '^[a-z][a-z0-9_-]{0,31}$'),
  place_ref       text CHECK (place_ref ~ '^[A-Za-z0-9_:/.-]+$' AND position('..' IN place_ref) = 0 AND char_length(place_ref) <= 300),
  name            text CHECK (char_length(name) <= 200 AND position(E'\n' IN name) = 0),
  address         text CHECK (char_length(address) <= 300),
  lat             double precision CHECK (lat BETWEEN -90 AND 90),
  lng             double precision CHECK (lng BETWEEN -180 AND 180),
  note            text CHECK (char_length(note) <= 500),
  -- Hora prevista, si se sabe (la comida cerca del teatro o del hotel).
  at              timestamptz,
  -- Quién la puso, como persona: «la puso Anouk».
  added_by        uuid REFERENCES public.person(id) ON DELETE SET NULL,
  created_by      uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at      timestamptz NOT NULL DEFAULT now(),
  -- Un proveedor lleva su id, y unas coordenadas sus dos números.
  CONSTRAINT travel_stop_ref CHECK ((place_provider IS NULL) = (place_ref IS NULL)),
  CONSTRAINT travel_stop_point CHECK ((lat IS NULL) = (lng IS NULL)),
  -- Un sitio con id, o un nombre de la persona.
  CONSTRAINT travel_stop_named CHECK (place_ref IS NOT NULL OR (name IS NOT NULL AND btrim(name) <> '')),
  -- De Google, solo el id (sus términos): ni nombre, ni dirección, ni coordenadas.
  CONSTRAINT travel_stop_google_id_only CHECK (
    place_provider IS DISTINCT FROM 'google' OR (name IS NULL AND address IS NULL AND lat IS NULL AND lng IS NULL)
  ),
  -- Un tramo lleva su viaje y su proyecto; una función, su proyecto; sin
  -- tramo, la parada dice su día.
  CONSTRAINT travel_stop_tie CHECK (
    (stage_id IS NULL OR (date_id IS NOT NULL AND project_id IS NOT NULL))
    AND (performance_id IS NULL OR project_id IS NOT NULL)
    AND (stage_id IS NOT NULL OR day IS NOT NULL)
  )
);

COMMENT ON TABLE public.travel_stop IS
  'ADR-293: a stop picked in «Comer»: a place of a provider (place_provider + place_ref; of Google only the id, its name is asked when shown; of OSM also name, address and point) or the name and address a person wrote, who put it (added_by) and an optional note and hour. Hangs from a travel leg, else from the day''s performance, else from the day of who put it (private). Written only through pick_company_place / set_travel_stop_note / remove_travel_stop.';

CREATE INDEX travel_stop_stage_idx       ON public.travel_stop (stage_id) WHERE stage_id IS NOT NULL;
CREATE INDEX travel_stop_date_idx        ON public.travel_stop (date_id) WHERE date_id IS NOT NULL;
CREATE INDEX travel_stop_performance_idx ON public.travel_stop (performance_id) WHERE performance_id IS NOT NULL;
CREATE INDEX travel_stop_project_idx     ON public.travel_stop (project_id) WHERE project_id IS NOT NULL;
CREATE INDEX travel_stop_workspace_day   ON public.travel_stop (workspace_id, day);
CREATE INDEX travel_stop_added_by_idx    ON public.travel_stop (added_by) WHERE added_by IS NOT NULL;

ALTER TABLE public.travel_stop ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.travel_stop FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.travel_stop FROM PUBLIC, anon, service_role;

CREATE POLICY travel_stop_select ON public.travel_stop
  FOR SELECT TO authenticated
  USING (
    (stage_id IS NOT NULL
      AND public.has_permission(project_id, 'read:performance')
      AND EXISTS (SELECT 1 FROM public.date d WHERE d.id = travel_stop.date_id AND d.deleted_at IS NULL))
    OR (stage_id IS NULL AND performance_id IS NOT NULL
      AND public.has_permission(project_id, 'read:performance')
      AND EXISTS (SELECT 1 FROM public.performance p WHERE p.id = travel_stop.performance_id AND p.deleted_at IS NULL))
    OR (stage_id IS NULL AND performance_id IS NULL
      AND created_by = auth.uid()
      AND public.is_workspace_internal_member(workspace_id))
  );

GRANT SELECT ON TABLE public.travel_stop TO authenticated;

CREATE TRIGGER travel_stop_audit
AFTER INSERT OR DELETE OR UPDATE ON public.travel_stop
FOR EACH ROW EXECUTE FUNCTION public.write_audit();

-- ¿Puede la sesión quitar esta parada o cambiar su nota? Quien la puso (su
-- usuario o su persona) o quien edita el viaje o la función.
CREATE OR REPLACE FUNCTION private.may_change_travel_stop(p_stop public.travel_stop)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT auth.uid() IS NOT NULL AND (
    p_stop.created_by = auth.uid()
    OR (p_stop.added_by IS NOT NULL AND p_stop.added_by = private.my_person_id())
    OR (p_stop.project_id IS NOT NULL AND public.has_permission(p_stop.project_id, 'edit:performance'))
  ) AND (
    -- Y la ve: una privada solo su dueño (lo de arriba ya lo exige para él).
    p_stop.project_id IS NULL OR public.has_permission(p_stop.project_id, 'read:performance')
  );
$$;

REVOKE ALL ON FUNCTION private.may_change_travel_stop(public.travel_stop) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.may_change_travel_stop(public.travel_stop) TO authenticated;

-- ── «Apuntar» en «Comer», de una vez: la parada y la visita ─────────────
DROP FUNCTION public.pick_company_place(uuid, text, date, timestamptz, text, uuid, uuid, text, uuid, text, text);

CREATE FUNCTION public.pick_company_place(
  p_workspace_id    uuid,
  p_day             date,
  p_visit_at        timestamptz,
  p_place_provider  text DEFAULT NULL,
  p_place_ref       text DEFAULT NULL,
  p_name            text DEFAULT NULL,
  p_address         text DEFAULT NULL,
  p_lat             double precision DEFAULT NULL,
  p_lng             double precision DEFAULT NULL,
  p_note            text DEFAULT NULL,
  p_at              timestamptz DEFAULT NULL,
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

  -- La visita que espera su «¿Os gustó?» (G2): `company_place` aún solo sabe
  -- de Google (su `google_place_id`); solo quien edita sitios.
  IF v_prov = 'google' AND public.is_workspace_editor(p_workspace_id) AND NOT EXISTS (
    SELECT 1 FROM public.company_place WHERE workspace_id = p_workspace_id AND google_place_id = v_ref
  ) THEN
    INSERT INTO public.company_place (workspace_id, kind, google_place_id, city, venue_id, route_from, route_to,
                                      date_id, stage_id, visit_at, created_by)
    VALUES (p_workspace_id, 'visited', v_ref, p_city, p_venue_id,
            CASE WHEN v_route THEN p_route_from END, CASE WHEN v_route THEN p_route_to END,
            v_stage.date_id, v_stage.id, p_visit_at, auth.uid())
    RETURNING id INTO v_place;
  END IF;

  -- `can_note`: la pantalla ofrece el campo de nota solo si la sesión puede escribirla.
  RETURN jsonb_build_object('stop', v_kind, 'stop_id', v_stop.id, 'place_id', v_place,
                            'can_note', private.may_change_travel_stop(v_stop));
END;
$$;

-- La nota de una parada, después de apuntarla (un toque: vacía la quita).
CREATE OR REPLACE FUNCTION public.set_travel_stop_note(p_stop_id uuid, p_note text)
RETURNS public.travel_stop
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_row public.travel_stop;
BEGIN
  SELECT * INTO v_row FROM public.travel_stop WHERE id = p_stop_id FOR UPDATE;
  IF v_row.id IS NULL OR NOT private.may_change_travel_stop(v_row) THEN
    RAISE EXCEPTION 'stop % not found', p_stop_id USING ERRCODE = '42501';
  END IF;
  IF char_length(coalesce(p_note, '')) > 500 THEN
    RAISE EXCEPTION 'note too long' USING ERRCODE = '22023';
  END IF;
  UPDATE public.travel_stop SET note = nullif(btrim(coalesce(p_note, '')), '') WHERE id = v_row.id
  RETURNING * INTO v_row;
  RETURN v_row;
END;
$$;

-- Quita una parada (el «Deshacer» lo guarda la pantalla unos segundos antes de llamar).
CREATE OR REPLACE FUNCTION public.remove_travel_stop(p_stop_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_row public.travel_stop;
BEGIN
  SELECT * INTO v_row FROM public.travel_stop WHERE id = p_stop_id FOR UPDATE;
  IF v_row.id IS NULL OR NOT private.may_change_travel_stop(v_row) THEN
    RAISE EXCEPTION 'stop % not found', p_stop_id USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.travel_stop WHERE id = v_row.id;
END;
$$;

REVOKE ALL ON FUNCTION public.pick_company_place(uuid, date, timestamptz, text, text, text, text, double precision, double precision, text, timestamptz, uuid, uuid, text, uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_travel_stop_note(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.remove_travel_stop(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pick_company_place(uuid, date, timestamptz, text, text, text, text, double precision, double precision, text, timestamptz, uuid, uuid, text, uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_travel_stop_note(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.remove_travel_stop(uuid) TO authenticated;

-- ── Las líneas «Parada: X» que ya había ────────────────────────────────
-- Cada línea que empieza por «Parada:» (lo que escribía la app; «Stop:» o
-- «Arrêt:» pueden ser texto libre y se quedan) pasa a ser una parada del
-- tramo, sin quién (no se sabe) ni proveedor (la línea solo llevaba el
-- nombre), y sale de la nota. Una línea con un nombre de más de 200
-- caracteres no es una parada de la app: se queda en la nota, entera.
CREATE TEMP TABLE travel_stop_lines ON COMMIT DROP AS
SELECT s.id AS stage_id, s.workspace_id, s.project_id, s.date_id, u.i,
       btrim(substring(btrim(u.l, E' \t\r') FROM '^Parada\s*:\s*(.+)$'), E' \t\r') AS name
FROM public.travel_stage s, unnest(string_to_array(s.notes, E'\n')) WITH ORDINALITY AS u(l, i)
WHERE s.notes ~ 'Parada\s*:';
DELETE FROM travel_stop_lines WHERE name IS NULL OR name = '' OR char_length(name) > 200;

INSERT INTO public.travel_stop (workspace_id, project_id, date_id, stage_id, name, created_by)
SELECT DISTINCT ON (stage_id, lower(name)) workspace_id, project_id, date_id, stage_id, name, NULL
FROM travel_stop_lines
ORDER BY stage_id, lower(name), i;

UPDATE public.travel_stage s
SET notes = nullif(btrim(array_to_string(ARRAY(
      SELECT u.l FROM unnest(string_to_array(s.notes, E'\n')) WITH ORDINALITY AS u(l, i)
      WHERE NOT EXISTS (SELECT 1 FROM travel_stop_lines t WHERE t.stage_id = s.id AND t.i = u.i)
      ORDER BY u.i
    ), E'\n'), E' \n\r'), '')
WHERE s.id IN (SELECT stage_id FROM travel_stop_lines);


-- ── La fusión de personas mueve quién puso la parada (ADR-293) ────────────
-- `merge_workspace_person` y `undo_person_merge`, copiadas de la base viva
-- (pg_get_functiondef, que ya lleva los billetes de ADR-291; misma firma:
-- CREATE OR REPLACE, sin sobrecarga) con `travel_stop.added_by` añadido. El
-- deshacer es genérico por tabla y columna (repointed + `column_name`); solo
-- aprende que una parada de keep cuenta como «usada».

ALTER TABLE public.person_merge_row DROP CONSTRAINT person_merge_row_table_name_check;
ALTER TABLE public.person_merge_row ADD CONSTRAINT person_merge_row_table_name_check CHECK (
  table_name = ANY (ARRAY['cast_member', 'cast_override', 'crew_assignment', 'availability_block', 'commitment_person',
                          'conversation_contact', 'person_acquaintance', 'note', 'workspace_invitation',
                          'mailout_recipient', 'travel_ticket', 'travel_stop'])
);
-- La parada guarda a la persona en `added_by`: el deshacer la devuelve por esa columna.
ALTER TABLE public.person_merge_row DROP CONSTRAINT person_merge_row_column_name_check;
ALTER TABLE public.person_merge_row ADD CONSTRAINT person_merge_row_column_name_check CHECK (
  column_name = ANY (ARRAY['person_id', 'replaces_person_id', 'added_by'])
);

CREATE OR REPLACE FUNCTION public.merge_workspace_person(p_workspace_id uuid, p_keep_person_id uuid, p_drop_person_id uuid, p_fields jsonb DEFAULT '{}'::jsonb, p_invitation_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
DECLARE
  v_ws       uuid := p_workspace_id;
  p          record;
  v_keep     uuid;
  v_drop     uuid;
  v_k        public.workspace_person;
  v_d        public.workspace_person;
  v_merge    uuid;
  v_inv      public.workspace_invitation;
  v_name_d   boolean;
  v_email_d  boolean;
  v_phone_d  boolean;
  v_user     uuid;
  r          record;
  k          record;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  -- Los dos dossiers, bloqueados en orden fijo, antes de mirar nada.
  PERFORM 1 FROM public.workspace_person wp
  WHERE wp.workspace_id = v_ws AND wp.person_id IN (p_keep_person_id, p_drop_person_id)
  ORDER BY wp.person_id
  FOR UPDATE;

  SELECT * INTO p FROM private.person_merge_pair(v_ws, p_keep_person_id, p_drop_person_id);
  v_keep := p.keep_person_id;
  v_drop := p.drop_person_id;

  IF p_fields IS NULL OR jsonb_typeof(p_fields) <> 'object' OR EXISTS (
    SELECT 1 FROM jsonb_each(p_fields) e
    WHERE e.key NOT IN ('full_name', 'email', 'phone')
       OR jsonb_typeof(e.value) <> 'string'
       OR e.value #>> '{}' NOT IN (v_keep::text, v_drop::text)
  ) THEN
    RAISE EXCEPTION 'fields must choose full_name, email or phone by person id' USING ERRCODE = '22023';
  END IF;
  v_name_d  := p_fields ->> 'full_name' = v_drop::text;
  v_email_d := p_fields ->> 'email' = v_drop::text;
  v_phone_d := p_fields ->> 'phone' = v_drop::text;

  IF p_invitation_id IS NOT NULL THEN
    SELECT * INTO v_inv FROM public.workspace_invitation i
    WHERE i.id = p_invitation_id AND i.workspace_id = v_ws
      AND i.accepted_at IS NOT NULL AND i.person_id IN (v_keep, v_drop);
    IF v_inv.id IS NULL THEN
      RAISE EXCEPTION 'invitation does not match this merge' USING ERRCODE = '22023';
    END IF;
  END IF;

  SELECT * INTO v_d FROM public.workspace_person wp
  WHERE wp.workspace_id = v_ws AND wp.person_id = v_drop;
  SELECT * INTO v_k FROM public.workspace_person wp
  WHERE wp.workspace_id = v_ws AND wp.person_id = v_keep;

  INSERT INTO public.person_merge (
    workspace_id, keep_person_id, drop_person_id, reason, invitation_id,
    keep_dossier_before, drop_dossier_before, merged_by
  ) VALUES (
    v_ws, v_keep, v_drop,
    CASE WHEN p_invitation_id IS NULL THEN 'manual' ELSE 'invitation' END,
    p_invitation_id,
    CASE WHEN v_k.person_id IS NULL THEN NULL ELSE to_jsonb(v_k) END,
    to_jsonb(v_d),
    auth.uid()
  )
  RETURNING id INTO v_merge;
  PERFORM set_config('hour.person_merge', v_merge::text, true);

  -- 1 · El dossier que desaparece, primero: libera su slug.
  UPDATE public.workspace_person SET
    deleted_at    = now(),
    custom_fields = custom_fields || jsonb_build_object('merged_into', v_keep)
  WHERE workspace_id = v_ws AND person_id = v_drop;

  -- 2 · El dossier que se queda.
  IF v_k.person_id IS NULL THEN
    -- No existía en el espacio (la cuenta es una persona de otro espacio):
    -- nace con los datos y el slug de drop.
    INSERT INTO public.workspace_person (
      workspace_id, person_id, slug, full_name, first_name, last_name, email, phone,
      website, city, country, languages, organization_id, title, notes, custom_fields,
      previous_slugs, created_by
    ) VALUES (
      v_ws, v_keep, v_d.slug, v_d.full_name, v_d.first_name, v_d.last_name, v_d.email, v_d.phone,
      v_d.website, v_d.city, v_d.country, v_d.languages, v_d.organization_id, v_d.title,
      v_d.notes, v_d.custom_fields - 'merged_into', v_d.previous_slugs, auth.uid()
    );
  ELSE
    -- Existía (vivo o borrado): cada campo vacío toma el de drop; las notas
    -- se suman; nombre, email y teléfono los elige p_fields. Un dossier de
    -- keep que estaba borrado revive con el slug de drop.
    UPDATE public.workspace_person t SET
      full_name       = CASE WHEN v_name_d THEN v_d.full_name ELSE v_k.full_name END,
      first_name      = CASE WHEN v_name_d THEN v_d.first_name ELSE coalesce(v_k.first_name, v_d.first_name) END,
      last_name       = CASE WHEN v_name_d THEN v_d.last_name ELSE coalesce(v_k.last_name, v_d.last_name) END,
      email           = CASE WHEN v_email_d THEN coalesce(v_d.email, v_k.email) ELSE coalesce(v_k.email, v_d.email) END,
      phone           = CASE WHEN v_phone_d THEN coalesce(v_d.phone, v_k.phone) ELSE coalesce(v_k.phone, v_d.phone) END,
      website         = coalesce(v_k.website, v_d.website),
      city            = coalesce(v_k.city, v_d.city),
      country         = coalesce(v_k.country, v_d.country),
      languages       = CASE WHEN cardinality(v_k.languages) = 0 THEN v_d.languages ELSE v_k.languages END,
      organization_id = coalesce(v_k.organization_id, v_d.organization_id),
      title           = coalesce(v_k.title, v_d.title),
      notes           = CASE
                          WHEN nullif(btrim(v_d.notes), '') IS NULL OR v_d.notes = v_k.notes THEN v_k.notes
                          WHEN nullif(btrim(v_k.notes), '') IS NULL THEN v_d.notes
                          ELSE v_k.notes || E'\n\n' || v_d.notes
                        END,
      custom_fields   = (v_d.custom_fields - 'merged_into') || v_k.custom_fields,
      slug            = CASE WHEN v_k.deleted_at IS NULL THEN v_k.slug ELSE v_d.slug END,
      previous_slugs  = ARRAY(
                          SELECT DISTINCT s FROM unnest(
                            v_k.previous_slugs || v_d.previous_slugs
                            || CASE WHEN v_k.deleted_at IS NULL THEN ARRAY[v_d.slug] ELSE ARRAY[v_k.slug] END
                          ) s
                          WHERE s IS NOT NULL
                            AND s <> CASE WHEN v_k.deleted_at IS NULL THEN v_k.slug ELSE v_d.slug END
                          ORDER BY s
                        ),
      deleted_at      = NULL
    WHERE t.workspace_id = v_ws AND t.person_id = v_keep;
  END IF;

  -- 3 · Reapuntar, solo en este espacio. Lo borrado en blando se queda con
  -- drop: es historia de un dossier que también queda borrado.

  -- Reparto: mismo proyecto y papel vivos = una fila.
  FOR r IN
    SELECT * FROM public.cast_member x
    WHERE x.workspace_id = v_ws AND x.person_id = v_drop AND x.deleted_at IS NULL
    ORDER BY x.id FOR UPDATE
  LOOP
    SELECT * INTO k FROM public.cast_member x
    WHERE x.workspace_id = v_ws AND x.project_id = r.project_id AND x.role = r.role
      AND x.person_id = v_keep AND x.deleted_at IS NULL
    FOR UPDATE;
    IF FOUND THEN
      INSERT INTO public.person_merge_row (merge_id, table_name, row_id, action, row_before)
      VALUES (v_merge, 'cast_member', k.id, 'merged',
              jsonb_build_object('joined_at', k.joined_at, 'left_at', k.left_at));
      UPDATE public.cast_member SET
        joined_at = least(k.joined_at, r.joined_at),
        left_at   = CASE WHEN k.left_at IS NULL OR r.left_at IS NULL THEN NULL
                         ELSE greatest(k.left_at, r.left_at) END
      WHERE id = k.id;
      UPDATE public.cast_member SET deleted_at = now() WHERE id = r.id;
      INSERT INTO public.person_merge_row (merge_id, table_name, row_id, action)
      VALUES (v_merge, 'cast_member', r.id, 'retired');
    ELSE
      UPDATE public.cast_member SET person_id = v_keep WHERE id = r.id;
      INSERT INTO public.person_merge_row (merge_id, table_name, row_id, action)
      VALUES (v_merge, 'cast_member', r.id, 'repointed');
    END IF;
  END LOOP;

  -- Cambios de reparto: misma función = se queda la de keep.
  FOR r IN
    SELECT * FROM public.cast_override x
    WHERE x.workspace_id = v_ws AND x.person_id = v_drop AND x.deleted_at IS NULL
    ORDER BY x.id FOR UPDATE
  LOOP
    IF EXISTS (
      SELECT 1 FROM public.cast_override x
      WHERE x.workspace_id = v_ws AND x.performance_id = r.performance_id
        AND x.person_id = v_keep AND x.deleted_at IS NULL
    ) THEN
      UPDATE public.cast_override SET deleted_at = now() WHERE id = r.id;
      INSERT INTO public.person_merge_row (merge_id, table_name, row_id, action)
      VALUES (v_merge, 'cast_override', r.id, 'retired');
    ELSE
      UPDATE public.cast_override SET person_id = v_keep WHERE id = r.id;
      INSERT INTO public.person_merge_row (merge_id, table_name, row_id, action)
      VALUES (v_merge, 'cast_override', r.id, 'repointed');
    END IF;
  END LOOP;
  WITH moved AS (
    UPDATE public.cast_override SET replaces_person_id = v_keep
    WHERE workspace_id = v_ws AND replaces_person_id = v_drop AND deleted_at IS NULL
    RETURNING id
  )
  INSERT INTO public.person_merge_row (merge_id, table_name, row_id, column_name, action)
  SELECT v_merge, 'cast_override', id, 'replaces_person_id', 'repointed' FROM moved ORDER BY id;
  -- Una que acaba sustituyéndose a sí misma no significa nada.
  WITH gone AS (
    UPDATE public.cast_override SET deleted_at = now()
    WHERE workspace_id = v_ws AND person_id = v_keep AND replaces_person_id = v_keep
      AND deleted_at IS NULL
    RETURNING id
  )
  INSERT INTO public.person_merge_row (merge_id, table_name, row_id, action)
  SELECT v_merge, 'cast_override', id, 'retired' FROM gone ORDER BY id;

  -- Equipo técnico: misma función y papel = la de keep, con las notas sumadas.
  FOR r IN
    SELECT * FROM public.crew_assignment x
    WHERE x.workspace_id = v_ws AND x.person_id = v_drop AND x.deleted_at IS NULL
    ORDER BY x.id FOR UPDATE
  LOOP
    SELECT * INTO k FROM public.crew_assignment x
    WHERE x.workspace_id = v_ws AND x.performance_id = r.performance_id AND x.role = r.role
      AND x.person_id = v_keep AND x.deleted_at IS NULL
    FOR UPDATE;
    IF FOUND THEN
      IF nullif(btrim(r.notes), '') IS NOT NULL AND r.notes IS DISTINCT FROM k.notes THEN
        INSERT INTO public.person_merge_row (merge_id, table_name, row_id, action, row_before)
        VALUES (v_merge, 'crew_assignment', k.id, 'merged', jsonb_build_object('notes', k.notes));
        UPDATE public.crew_assignment SET
          notes = CASE WHEN nullif(btrim(k.notes), '') IS NULL THEN r.notes
                       ELSE k.notes || E'\n\n' || r.notes END
        WHERE id = k.id;
      END IF;
      UPDATE public.crew_assignment SET deleted_at = now() WHERE id = r.id;
      INSERT INTO public.person_merge_row (merge_id, table_name, row_id, action)
      VALUES (v_merge, 'crew_assignment', r.id, 'retired');
    ELSE
      UPDATE public.crew_assignment SET person_id = v_keep WHERE id = r.id;
      INSERT INTO public.person_merge_row (merge_id, table_name, row_id, action)
      VALUES (v_merge, 'crew_assignment', r.id, 'repointed');
    END IF;
  END LOOP;

  -- Disponibilidad: sin choque.
  WITH moved AS (
    UPDATE public.availability_block SET person_id = v_keep
    WHERE workspace_id = v_ws AND person_id = v_drop AND deleted_at IS NULL
    RETURNING id
  )
  INSERT INTO public.person_merge_row (merge_id, table_name, row_id, action)
  SELECT v_merge, 'availability_block', id, 'repointed' FROM moved ORDER BY id;

  -- «Voy»: misma función o fecha = gana la actualizada más tarde. Sin
  -- borrado blando: la que pierde se borra y se guarda entera.
  FOR r IN
    SELECT * FROM public.commitment_person x
    WHERE x.workspace_id = v_ws AND x.person_id = v_drop
    ORDER BY x.id FOR UPDATE
  LOOP
    SELECT * INTO k FROM public.commitment_person x
    WHERE x.workspace_id = v_ws AND x.person_id = v_keep
      AND ((r.performance_id IS NOT NULL AND x.performance_id = r.performance_id)
        OR (r.date_id IS NOT NULL AND x.date_id = r.date_id))
    FOR UPDATE;
    IF FOUND THEN
      IF r.updated_at > k.updated_at THEN
        INSERT INTO public.person_merge_row (merge_id, table_name, row_id, action, row_before)
        VALUES (v_merge, 'commitment_person', k.id, 'removed', to_jsonb(k));
        DELETE FROM public.commitment_person WHERE id = k.id;
        UPDATE public.commitment_person SET person_id = v_keep WHERE id = r.id;
        INSERT INTO public.person_merge_row (merge_id, table_name, row_id, action)
        VALUES (v_merge, 'commitment_person', r.id, 'repointed');
      ELSE
        INSERT INTO public.person_merge_row (merge_id, table_name, row_id, action, row_before)
        VALUES (v_merge, 'commitment_person', r.id, 'removed', to_jsonb(r));
        DELETE FROM public.commitment_person WHERE id = r.id;
      END IF;
    ELSE
      UPDATE public.commitment_person SET person_id = v_keep WHERE id = r.id;
      INSERT INTO public.person_merge_row (merge_id, table_name, row_id, action)
      VALUES (v_merge, 'commitment_person', r.id, 'repointed');
    END IF;
  END LOOP;

  -- Contactos de conversación: misma conversación = una fila. Se borra la de
  -- drop antes de tocar la de keep (un solo principal por conversación); al
  -- deshacer, el orden inverso devuelve primero la de keep.
  FOR r IN
    SELECT * FROM public.conversation_contact x
    WHERE x.workspace_id = v_ws AND x.person_id = v_drop
    ORDER BY x.id FOR UPDATE
  LOOP
    SELECT * INTO k FROM public.conversation_contact x
    WHERE x.conversation_id = r.conversation_id AND x.person_id = v_keep
    FOR UPDATE;
    IF FOUND THEN
      INSERT INTO public.person_merge_row (merge_id, table_name, row_id, action, row_before)
      VALUES (v_merge, 'conversation_contact', r.id, 'removed', to_jsonb(r));
      DELETE FROM public.conversation_contact WHERE id = r.id;
      INSERT INTO public.person_merge_row (merge_id, table_name, row_id, action, row_before)
      VALUES (v_merge, 'conversation_contact', k.id, 'merged',
              jsonb_build_object('role', k.role, 'since', k.since, 'until', k.until,
                                 'is_primary', k.is_primary));
      UPDATE public.conversation_contact SET
        since      = least(k.since, r.since),
        until      = CASE WHEN k.until IS NULL OR r.until IS NULL THEN NULL
                          ELSE greatest(k.until, r.until) END,
        is_primary = k.is_primary OR r.is_primary,
        role       = coalesce(k.role, r.role)
      WHERE id = k.id;
    ELSE
      UPDATE public.conversation_contact SET person_id = v_keep WHERE id = r.id;
      INSERT INTO public.person_merge_row (merge_id, table_name, row_id, action)
      VALUES (v_merge, 'conversation_contact', r.id, 'repointed');
    END IF;
  END LOOP;

  -- «Lo conozco»: mismo usuario = una fila, compartida solo si las dos lo
  -- estaban (gana lo más privado).
  FOR r IN
    SELECT * FROM public.person_acquaintance x
    WHERE x.workspace_id = v_ws AND x.person_id = v_drop
    ORDER BY x.user_id FOR UPDATE
  LOOP
    SELECT * INTO k FROM public.person_acquaintance x
    WHERE x.workspace_id = v_ws AND x.person_id = v_keep AND x.user_id = r.user_id
    FOR UPDATE;
    IF FOUND THEN
      INSERT INTO public.person_merge_row (merge_id, table_name, action, row_before)
      VALUES (v_merge, 'person_acquaintance', 'removed', to_jsonb(r));
      DELETE FROM public.person_acquaintance
      WHERE workspace_id = v_ws AND person_id = v_drop AND user_id = r.user_id;
      INSERT INTO public.person_merge_row (merge_id, table_name, action, row_before)
      VALUES (v_merge, 'person_acquaintance', 'merged',
              jsonb_build_object('user_id', k.user_id, 'shared', k.shared));
      UPDATE public.person_acquaintance SET shared = k.shared AND r.shared
      WHERE workspace_id = v_ws AND person_id = v_keep AND user_id = r.user_id;
    ELSE
      UPDATE public.person_acquaintance SET person_id = v_keep
      WHERE workspace_id = v_ws AND person_id = v_drop AND user_id = r.user_id;
      INSERT INTO public.person_merge_row (merge_id, table_name, action, row_before)
      VALUES (v_merge, 'person_acquaintance', 'repointed', jsonb_build_object('user_id', r.user_id));
    END IF;
  END LOOP;

  -- Notas: autor y cuerpo no cambian; el guard deja pasar solo esto.
  WITH moved AS (
    UPDATE public.note SET person_id = v_keep
    WHERE workspace_id = v_ws AND person_id = v_drop AND deleted_at IS NULL
    RETURNING id
  )
  INSERT INTO public.person_merge_row (merge_id, table_name, row_id, action)
  SELECT v_merge, 'note', id, 'repointed' FROM moved ORDER BY id;

  -- Invitaciones y envíos: el historial pasa a nombrar a keep.
  WITH moved AS (
    UPDATE public.workspace_invitation SET person_id = v_keep
    WHERE workspace_id = v_ws AND person_id = v_drop
    RETURNING id
  )
  INSERT INTO public.person_merge_row (merge_id, table_name, row_id, action)
  SELECT v_merge, 'workspace_invitation', id, 'repointed' FROM moved ORDER BY id;

  WITH moved AS (
    UPDATE public.mailout_recipient SET person_id = v_keep
    WHERE workspace_id = v_ws AND person_id = v_drop
    RETURNING id
  )
  INSERT INTO public.person_merge_row (merge_id, table_name, row_id, action)
  SELECT v_merge, 'mailout_recipient', id, 'repointed' FROM moved ORDER BY id;

  -- Billetes de tramo (ADR-291): pasan a keep. Si keep ya tiene el MISMO
  -- fichero en ese tramo, el de drop sobra: se borra y se guarda entero. Dos
  -- ficheros distintos en el mismo tramo se quedan los dos (ida y vuelta, o
  -- una corrección: mejor dos billetes que perder uno).
  FOR r IN
    SELECT * FROM public.travel_ticket x
    WHERE x.workspace_id = v_ws AND x.person_id = v_drop
    ORDER BY x.id FOR UPDATE
  LOOP
    IF EXISTS (
      SELECT 1 FROM public.travel_ticket x
      WHERE x.stage_id = r.stage_id AND x.person_id = v_keep AND x.file_url = r.file_url
    ) THEN
      INSERT INTO public.person_merge_row (merge_id, table_name, row_id, action, row_before)
      VALUES (v_merge, 'travel_ticket', r.id, 'removed', to_jsonb(r));
      DELETE FROM public.travel_ticket WHERE id = r.id;
    ELSE
      UPDATE public.travel_ticket SET person_id = v_keep WHERE id = r.id;
      INSERT INTO public.person_merge_row (merge_id, table_name, row_id, action)
      VALUES (v_merge, 'travel_ticket', r.id, 'repointed');
    END IF;
  END LOOP;

  -- Paradas (ADR-293): quién la puso pasa a keep (`added_by`); el deshacer
  -- la devuelve a drop por la columna (`column_name`).
  WITH moved AS (
    UPDATE public.travel_stop SET added_by = v_keep
    WHERE workspace_id = v_ws AND added_by = v_drop
    RETURNING id
  )
  INSERT INTO public.person_merge_row (merge_id, table_name, row_id, column_name, action)
  SELECT v_merge, 'travel_stop', id, 'added_by', 'repointed' FROM moved ORDER BY id;

  -- 4 · Enlace: la cuenta que aceptó la invitación y aún no es nadie pasa a
  -- ser keep (no debería pasar: accept_workspace_invitation ya la habría
  -- enlazado), si keep no es ya la persona de otra cuenta.
  IF v_inv.id IS NOT NULL AND v_inv.accepted_by IS NOT NULL
     AND NOT p.keep_is_account THEN
    UPDATE public.user_profile SET person_id = v_keep
    WHERE user_id = v_inv.accepted_by AND person_id IS NULL
    RETURNING user_id INTO v_user;
    IF v_user IS NOT NULL THEN
      UPDATE public.person_merge SET linked_user_id = v_user WHERE id = v_merge;
    END IF;
  END IF;

  PERFORM set_config('hour.person_merge', '', true);

  -- Sin recuentos: incluirían lo que quien llama no ve (preview_person_merge
  -- da los suyos).
  RETURN jsonb_build_object(
    'merge_id', v_merge,
    'keep_person_id', v_keep,
    'drop_person_id', v_drop,
    'swapped', p.swapped
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.undo_person_merge(p_merge_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  m         public.person_merge;
  r         public.person_merge_row;
  v_skipped integer := 0;
  v_n       integer;
  v_soft    boolean;
  v_used    boolean;
  v_keep_kept boolean := false;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO m FROM public.person_merge WHERE id = p_merge_id FOR UPDATE;
  IF m.id IS NULL OR NOT public.is_workspace_admin(m.workspace_id) THEN
    RAISE EXCEPTION 'merge not found' USING ERRCODE = '42501';
  END IF;
  IF m.undone_at IS NOT NULL THEN
    RAISE EXCEPTION 'merge already undone' USING ERRCODE = '22023';
  END IF;
  IF m.merged_at < now() - interval '30 days' THEN
    RAISE EXCEPTION 'merge is older than 30 days' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.person_merge l
    WHERE l.workspace_id = m.workspace_id AND l.drop_person_id = m.keep_person_id
      AND l.undone_at IS NULL AND l.merged_at >= m.merged_at AND l.id <> m.id
  ) THEN
    RAISE EXCEPTION 'undo the later merge first' USING ERRCODE = '22023';
  END IF;

  PERFORM 1 FROM public.workspace_person wp
  WHERE wp.workspace_id = m.workspace_id AND wp.person_id IN (m.keep_person_id, m.drop_person_id)
  ORDER BY wp.person_id
  FOR UPDATE;

  PERFORM set_config('hour.person_merge', m.id::text, true);

  FOR r IN
    SELECT * FROM public.person_merge_row x WHERE x.merge_id = m.id ORDER BY x.id DESC
  LOOP
    v_n := 0;
    v_soft := r.table_name IN ('cast_member', 'cast_override', 'crew_assignment',
                               'availability_block', 'note');
    BEGIN
      IF r.action = 'repointed' AND r.table_name = 'person_acquaintance' THEN
        UPDATE public.person_acquaintance SET person_id = m.drop_person_id
        WHERE workspace_id = m.workspace_id AND person_id = m.keep_person_id
          AND user_id = (r.row_before ->> 'user_id')::uuid;
        GET DIAGNOSTICS v_n = ROW_COUNT;
      ELSIF r.action = 'repointed' THEN
        EXECUTE format(
          'UPDATE public.%I SET %I = $1 WHERE id = $2 AND %I = $3%s',
          r.table_name, r.column_name, r.column_name,
          CASE WHEN v_soft THEN ' AND deleted_at IS NULL' ELSE '' END
        ) USING m.drop_person_id, r.row_id, m.keep_person_id;
        GET DIAGNOSTICS v_n = ROW_COUNT;
      ELSIF r.action = 'retired' THEN
        EXECUTE format(
          'UPDATE public.%I SET deleted_at = NULL WHERE id = $1 AND deleted_at IS NOT NULL',
          r.table_name
        ) USING r.row_id;
        GET DIAGNOSTICS v_n = ROW_COUNT;
      ELSIF r.action = 'removed' THEN
        EXECUTE format(
          'INSERT INTO public.%I SELECT (jsonb_populate_record(NULL::public.%I, $1)).* ON CONFLICT DO NOTHING',
          r.table_name, r.table_name
        ) USING r.row_before;
        GET DIAGNOSTICS v_n = ROW_COUNT;
      ELSIF r.action = 'merged' AND r.table_name = 'cast_member' THEN
        UPDATE public.cast_member SET
          joined_at = (r.row_before ->> 'joined_at')::date,
          left_at   = (r.row_before ->> 'left_at')::date
        WHERE id = r.row_id;
        GET DIAGNOSTICS v_n = ROW_COUNT;
      ELSIF r.action = 'merged' AND r.table_name = 'crew_assignment' THEN
        UPDATE public.crew_assignment SET notes = r.row_before ->> 'notes' WHERE id = r.row_id;
        GET DIAGNOSTICS v_n = ROW_COUNT;
      ELSIF r.action = 'merged' AND r.table_name = 'conversation_contact' THEN
        UPDATE public.conversation_contact SET
          role       = r.row_before ->> 'role',
          since      = (r.row_before ->> 'since')::date,
          until      = (r.row_before ->> 'until')::date,
          is_primary = (r.row_before ->> 'is_primary')::boolean
        WHERE id = r.row_id;
        GET DIAGNOSTICS v_n = ROW_COUNT;
      ELSIF r.action = 'merged' AND r.table_name = 'person_acquaintance' THEN
        UPDATE public.person_acquaintance SET shared = (r.row_before ->> 'shared')::boolean
        WHERE workspace_id = m.workspace_id AND person_id = m.keep_person_id
          AND user_id = (r.row_before ->> 'user_id')::uuid;
        GET DIAGNOSTICS v_n = ROW_COUNT;
      END IF;
    EXCEPTION WHEN unique_violation OR foreign_key_violation OR check_violation THEN
      v_n := 0;
    END;
    IF v_n = 0 THEN
      v_skipped := v_skipped + 1;
    END IF;
  END LOOP;

  -- El dossier de keep: como estaba. Si la fusión lo creó, se borra en
  -- blando salvo que ya cuelgue algo de él (lo creado después de fusionar);
  -- entonces se queda vivo con un slug nuevo y drop recupera el suyo.
  IF m.keep_dossier_before IS NOT NULL THEN
    PERFORM private.person_merge_restore_dossier(m.keep_dossier_before);
  ELSE
    v_used := EXISTS (SELECT 1 FROM public.cast_member x WHERE x.workspace_id = m.workspace_id AND x.person_id = m.keep_person_id AND x.deleted_at IS NULL)
      OR EXISTS (SELECT 1 FROM public.cast_override x WHERE x.workspace_id = m.workspace_id AND (x.person_id = m.keep_person_id OR x.replaces_person_id = m.keep_person_id) AND x.deleted_at IS NULL)
      OR EXISTS (SELECT 1 FROM public.crew_assignment x WHERE x.workspace_id = m.workspace_id AND x.person_id = m.keep_person_id AND x.deleted_at IS NULL)
      OR EXISTS (SELECT 1 FROM public.availability_block x WHERE x.workspace_id = m.workspace_id AND x.person_id = m.keep_person_id AND x.deleted_at IS NULL)
      OR EXISTS (SELECT 1 FROM public.commitment_person x WHERE x.workspace_id = m.workspace_id AND x.person_id = m.keep_person_id)
      OR EXISTS (SELECT 1 FROM public.conversation_contact x WHERE x.workspace_id = m.workspace_id AND x.person_id = m.keep_person_id)
      OR EXISTS (SELECT 1 FROM public.person_acquaintance x WHERE x.workspace_id = m.workspace_id AND x.person_id = m.keep_person_id)
      OR EXISTS (SELECT 1 FROM public.note x WHERE x.workspace_id = m.workspace_id AND x.person_id = m.keep_person_id AND x.deleted_at IS NULL)
      OR EXISTS (SELECT 1 FROM public.workspace_invitation x WHERE x.workspace_id = m.workspace_id AND x.person_id = m.keep_person_id)
      OR EXISTS (SELECT 1 FROM public.mailout_recipient x WHERE x.workspace_id = m.workspace_id AND x.person_id = m.keep_person_id)
      OR EXISTS (SELECT 1 FROM public.travel_ticket x WHERE x.workspace_id = m.workspace_id AND x.person_id = m.keep_person_id)
      OR EXISTS (SELECT 1 FROM public.travel_stop x WHERE x.workspace_id = m.workspace_id AND x.added_by = m.keep_person_id);
    IF v_used THEN
      v_keep_kept := true;
      UPDATE public.workspace_person SET
        slug = rtrim(left(slug, 56), '-') || '-' || right(replace(person_id::text, '-', ''), 6),
        previous_slugs = '{}'::text[]
      WHERE workspace_id = m.workspace_id AND person_id = m.keep_person_id;
    ELSE
      UPDATE public.workspace_person SET deleted_at = now(), previous_slugs = '{}'::text[]
      WHERE workspace_id = m.workspace_id AND person_id = m.keep_person_id;
    END IF;
  END IF;

  PERFORM private.person_merge_restore_dossier(m.drop_dossier_before);

  IF m.linked_user_id IS NOT NULL THEN
    UPDATE public.user_profile SET person_id = NULL
    WHERE user_id = m.linked_user_id AND person_id = m.keep_person_id;
  END IF;

  UPDATE public.person_merge SET undone_at = now(), undone_by = auth.uid() WHERE id = m.id;
  PERFORM set_config('hour.person_merge', '', true);

  RETURN jsonb_build_object('merge_id', m.id, 'skipped', v_skipped, 'keep_kept', v_keep_kept);
END;
$function$;
