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
  ELSIF v_note IS NOT NULL AND v_stop.note IS NULL THEN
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

  RETURN jsonb_build_object('stop', v_kind, 'stop_id', v_stop.id, 'place_id', v_place);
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
-- Cada una pasa a ser una parada del tramo, sin quién (no se sabe) ni
-- proveedor (la línea solo llevaba el nombre), y sale de la nota. Las palabras son las
-- de `eat.stop_label` en los cuatro idiomas.
WITH lines AS (
  SELECT s.id AS stage_id, s.workspace_id, s.project_id, s.date_id,
         btrim(substring(btrim(l) FROM '^[^:]+:\s*(.+)$')) AS name
  FROM public.travel_stage s, unnest(string_to_array(s.notes, E'\n')) AS l
  WHERE s.notes ~ '(^|\n)\s*(Parada|Stop|Arrêt)\s*:'
    AND btrim(l) ~ '^(Parada|Stop|Arrêt)\s*:\s*\S'
)
INSERT INTO public.travel_stop (workspace_id, project_id, date_id, stage_id, name, created_by)
SELECT DISTINCT ON (stage_id, lower(left(name, 200))) workspace_id, project_id, date_id, stage_id, left(name, 200), NULL
FROM lines
WHERE name IS NOT NULL AND name <> '';

UPDATE public.travel_stage s
SET notes = nullif(btrim(array_to_string(ARRAY(
      SELECT l FROM unnest(string_to_array(s.notes, E'\n')) WITH ORDINALITY AS u(l, i)
      WHERE NOT btrim(l) ~ '^(Parada|Stop|Arrêt)\s*:\s*\S'
      ORDER BY i
    ), E'\n'), E' \n'), '')
WHERE s.notes ~ '(^|\n)\s*(Parada|Stop|Arrêt)\s*:\s*\S';
