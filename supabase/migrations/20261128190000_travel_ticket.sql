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
-- Tabla nueva, cuatro funciones nuevas, y la fusión de personas (y su
-- deshacer) redefinidas con la misma firma para mover los billetes. Orden de
-- producción: después de `20261128173000` (Factura) y de la de Gira (`20261128180000`).

CREATE TABLE public.travel_ticket (
  id           uuid PRIMARY KEY DEFAULT public.uuid_generate_v7(),
  workspace_id uuid NOT NULL REFERENCES public.workspace(id) ON DELETE CASCADE,
  project_id   uuid NOT NULL REFERENCES public.project(id) ON DELETE CASCADE,
  date_id      uuid NOT NULL REFERENCES public.date(id) ON DELETE CASCADE,
  stage_id     uuid NOT NULL REFERENCES public.travel_stage(id) ON DELETE CASCADE,
  -- De quién es; NULL: del grupo entero. Borrar la persona borra su billete:
  -- nunca se vuelve del grupo (lo verían y guardarían todos los que van).
  -- La fusión de personas lo mueve a la que queda (al final de este fichero).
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


-- ── La fusión de personas mueve los billetes (ADR-291) ─────────────────────
-- `merge_workspace_person` y `undo_person_merge`, copiadas de la base viva
-- (pg_get_functiondef, misma firma: CREATE OR REPLACE, sin sobrecarga) con
-- `travel_ticket` añadido; el deshacer es genérico por tabla (repointed /
-- removed) y solo aprende que un billete de keep cuenta como «usado».
-- Mismo fichero en el mismo tramo: queda el de keep; ficheros distintos: los dos.

ALTER TABLE public.person_merge_row DROP CONSTRAINT person_merge_row_table_name_check;
ALTER TABLE public.person_merge_row ADD CONSTRAINT person_merge_row_table_name_check CHECK (
  table_name = ANY (ARRAY['cast_member', 'cast_override', 'crew_assignment', 'availability_block', 'commitment_person',
                          'conversation_contact', 'person_acquaintance', 'note', 'workspace_invitation',
                          'mailout_recipient', 'travel_ticket'])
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
      OR EXISTS (SELECT 1 FROM public.travel_ticket x WHERE x.workspace_id = m.workspace_id AND x.person_id = m.keep_person_id);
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
