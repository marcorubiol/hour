-- G4 (repaso 28-11, ADR-291): el billete colgado del tramo.
--
-- Hasta hoy un billete era una nota («Bitllets a la carpeta compartida») o un
-- localizador en `travel_stage.reference`. En el andén había que salir de
-- Hour. Ahora el PDF o la foto del billete cuelga del tramo: varios por tramo
-- (uno por persona) y cada uno dice de quién es (`person_id`; NULL = de todo
-- el grupo, un PDF con todas las plazas).
--
-- El fichero vive en R2 por la pieza de ficheros privados (ADR-272, uso
-- `ticket`): aquí solo la ruta de la app, atada al espacio de la fila por un
-- CHECK como `expense.receipt_url`.
--
-- PERMISOS
--   Leer:  quien lee el viaje (`read:performance`) Y además produce
--          (`edit:performance`), va en ese viaje (dijo «voy»), es el dueño del
--          billete o lo subió. Un billete no es de todo el espacio: es de quien
--          viaja y de quien organiza.
--   Subir: quien edita el viaje, para cualquiera; quien va en el viaje, el suyo
--          (sin persona elegida, se le pone la suya).
--   Quitar: quien edita el viaje, quien lo subió o su dueño.
-- Escritura solo por RPC (como `travel_stage`); la tabla es de solo lectura.
--
-- No destructiva: tabla nueva, cuatro funciones nuevas. Orden de producción:
-- después de `20261128173000` (Factura) y de la de Gira (`20261128180000`).

CREATE TABLE public.travel_ticket (
  id           uuid PRIMARY KEY DEFAULT public.uuid_generate_v7(),
  workspace_id uuid NOT NULL REFERENCES public.workspace(id) ON DELETE CASCADE,
  project_id   uuid NOT NULL REFERENCES public.project(id) ON DELETE CASCADE,
  date_id      uuid NOT NULL REFERENCES public.date(id) ON DELETE CASCADE,
  stage_id     uuid NOT NULL REFERENCES public.travel_stage(id) ON DELETE CASCADE,
  -- De quién es; NULL: del grupo entero. Borrar la persona borra su billete:
  -- nunca se vuelve del grupo (lo verían y guardarían todos los que van).
  -- La fusión de personas (`merge_workspace_person`) aún no lo mueve: anotado.
  person_id    uuid REFERENCES public.person(id) ON DELETE CASCADE,
  file_url     text NOT NULL,
  created_by   uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT travel_ticket_file_url_format CHECK (
    file_url ~ '^/api/files/ws/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/ticket/[0-9a-f]{32}\.(jpg|png|pdf)$'
    AND split_part(file_url, '/', 5)::uuid = workspace_id
  ),
  -- El mismo fichero dos veces para la misma persona no suma nada.
  CONSTRAINT travel_ticket_once UNIQUE NULLS NOT DISTINCT (stage_id, person_id, file_url)
);

COMMENT ON TABLE public.travel_ticket IS
  'ADR-291 (G4): the ticket of a travel leg, a private file of the space (/api/files/ws/<workspace>/ticket/<sha>.<ext>, ADR-272). One per person (person_id), or the whole group''s (NULL). Read by production, by who goes on the trip, by its owner and its uploader. Written only through add/remove_travel_ticket.';

CREATE INDEX travel_ticket_stage_idx     ON public.travel_ticket (stage_id);
CREATE INDEX travel_ticket_date_idx      ON public.travel_ticket (date_id);
CREATE INDEX travel_ticket_workspace_idx ON public.travel_ticket (workspace_id);
CREATE INDEX travel_ticket_project_idx   ON public.travel_ticket (project_id);
CREATE INDEX travel_ticket_person_idx    ON public.travel_ticket (person_id) WHERE person_id IS NOT NULL;
CREATE INDEX travel_ticket_file_url_idx  ON public.travel_ticket (file_url);

ALTER TABLE public.travel_ticket ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.travel_ticket FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.travel_ticket FROM PUBLIC, anon, service_role;

-- La persona de la sesión (`user_profile.person_id`), o NULL.
CREATE OR REPLACE FUNCTION private.my_person_id()
RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT person_id FROM public.user_profile WHERE user_id = auth.uid();
$$;

-- ¿La sesión va en este viaje? Dijo «voy» (`commitment_person`).
CREATE OR REPLACE FUNCTION private.goes_on_trip(p_date_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.commitment_person cp
    WHERE cp.date_id = p_date_id
      AND cp.state = 'going'
      AND cp.person_id = private.my_person_id()
  );
$$;

REVOKE ALL ON FUNCTION private.my_person_id() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.goes_on_trip(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.my_person_id() TO authenticated;
GRANT EXECUTE ON FUNCTION private.goes_on_trip(uuid) TO authenticated;

CREATE POLICY travel_ticket_select ON public.travel_ticket
  FOR SELECT TO authenticated
  USING (
    public.has_permission(project_id, 'read:performance')
    AND EXISTS (SELECT 1 FROM public.date d WHERE d.id = travel_ticket.date_id AND d.deleted_at IS NULL)
    AND (
      public.has_permission(project_id, 'edit:performance')
      OR created_by = auth.uid()
      OR (person_id IS NOT NULL AND person_id = private.my_person_id())
      OR private.goes_on_trip(date_id)
    )
  );

GRANT SELECT ON TABLE public.travel_ticket TO authenticated;

CREATE TRIGGER travel_ticket_audit
AFTER INSERT OR DELETE OR UPDATE ON public.travel_ticket
FOR EACH ROW EXECUTE FUNCTION public.write_audit();

-- ¿Puede la sesión colgar un billete de este tramo, en la carpeta de este
-- espacio? La subida a R2 lo pregunta antes de escribir
-- (`POST /api/files/ws/<espacio>/ticket?stage=`): el tramo tiene que ser del
-- espacio de la carpeta, o un viajero de A llenaría la carpeta privada de B.
CREATE OR REPLACE FUNCTION public.can_add_travel_ticket(p_stage_id uuid, p_workspace_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.travel_stage s
    JOIN public.date d ON d.id = s.date_id AND d.deleted_at IS NULL
    WHERE s.id = p_stage_id
      AND s.workspace_id = p_workspace_id
      AND auth.uid() IS NOT NULL
      AND public.has_permission(s.project_id, 'read:performance')
      AND (public.has_permission(s.project_id, 'edit:performance') OR private.goes_on_trip(s.date_id))
  );
$$;

-- Qué es la sesión para los billetes de este tramo: 'production' (edita el
-- viaje: elige de quién es), 'traveller' (va: cuelga el suyo) o NULL. La
-- pantalla lo pregunta al escoger un fichero cuando no lo sabe.
CREATE OR REPLACE FUNCTION public.travel_ticket_role(p_stage_id uuid)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT CASE
    WHEN public.has_permission(s.project_id, 'edit:performance') THEN 'production'
    WHEN public.has_permission(s.project_id, 'read:performance') AND private.goes_on_trip(s.date_id) THEN 'traveller'
  END
  FROM public.travel_stage s
  JOIN public.date d ON d.id = s.date_id AND d.deleted_at IS NULL
  WHERE s.id = p_stage_id AND auth.uid() IS NOT NULL;
$$;

-- Cuelga un billete ya subido. Quien edita el viaje, para cualquiera (o para
-- el grupo); quien va en el viaje, solo el suyo. «No existe» y «no es tuyo»
-- dan el mismo 42501.
CREATE OR REPLACE FUNCTION public.add_travel_ticket(
  p_stage_id  uuid,
  p_file_url  text,
  p_person_id uuid DEFAULT NULL
) RETURNS public.travel_ticket
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_stage  public.travel_stage;
  v_edit   boolean;
  v_me     uuid := private.my_person_id();
  v_person uuid := p_person_id;
  v_row    public.travel_ticket;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT s.* INTO v_stage
  FROM public.travel_stage s
  JOIN public.date d ON d.id = s.date_id AND d.deleted_at IS NULL
  WHERE s.id = p_stage_id;

  IF v_stage.id IS NULL OR NOT public.has_permission(v_stage.project_id, 'read:performance') THEN
    RAISE EXCEPTION 'stage % not found', p_stage_id USING ERRCODE = '42501';
  END IF;

  v_edit := public.has_permission(v_stage.project_id, 'edit:performance');
  IF NOT v_edit THEN
    -- Un viajero cuelga el suyo: sin persona, la suya; otra, no.
    IF v_me IS NULL OR NOT private.goes_on_trip(v_stage.date_id) THEN
      RAISE EXCEPTION 'stage % not found', p_stage_id USING ERRCODE = '42501';
    END IF;
    v_person := coalesce(v_person, v_me);
    IF v_person <> v_me THEN
      RAISE EXCEPTION 'only your own ticket' USING ERRCODE = '42501';
    END IF;
  ELSIF v_person IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.workspace_person wp
    WHERE wp.workspace_id = v_stage.workspace_id AND wp.person_id = v_person AND wp.deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'person not in this space' USING ERRCODE = '23514';
  END IF;

  INSERT INTO public.travel_ticket (workspace_id, project_id, date_id, stage_id, person_id, file_url, created_by)
  VALUES (v_stage.workspace_id, v_stage.project_id, v_stage.date_id, v_stage.id, v_person, btrim(p_file_url), auth.uid())
  ON CONFLICT ON CONSTRAINT travel_ticket_once DO UPDATE SET created_at = public.travel_ticket.created_at
  RETURNING * INTO v_row;
  RETURN v_row;
END;
$$;

-- Quita un billete. Devuelve su fichero y si otra fila lo sigue usando: el
-- Worker borra el objeto de R2 solo cuando ya no lo usa nadie.
CREATE OR REPLACE FUNCTION public.remove_travel_ticket(p_ticket_id uuid)
RETURNS TABLE (file_url text, still_used boolean)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_row public.travel_ticket;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_row FROM public.travel_ticket t WHERE t.id = p_ticket_id FOR UPDATE;

  IF v_row.id IS NULL
     OR NOT public.has_permission(v_row.project_id, 'read:performance')
     OR NOT (
       public.has_permission(v_row.project_id, 'edit:performance')
       OR v_row.created_by = auth.uid()
       OR (v_row.person_id IS NOT NULL AND v_row.person_id = private.my_person_id())
     ) THEN
    RAISE EXCEPTION 'ticket % not found', p_ticket_id USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.travel_ticket t WHERE t.id = v_row.id;
  RETURN QUERY SELECT v_row.file_url,
    EXISTS (SELECT 1 FROM public.travel_ticket t WHERE t.file_url = v_row.file_url);
END;
$$;

REVOKE ALL ON FUNCTION public.can_add_travel_ticket(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.travel_ticket_role(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.add_travel_ticket(uuid, text, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.remove_travel_ticket(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_add_travel_ticket(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.travel_ticket_role(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.add_travel_ticket(uuid, text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.remove_travel_ticket(uuid) TO authenticated;
