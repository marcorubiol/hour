-- Zerø Tour: corte de marca, sin compatibilidad de rutas o cifrado anteriores.
-- Cambia nombres, no permisos. Definiciones copiadas de las últimas migraciones:
-- calendar_sync (22-11), person_merge (22-10), travel_stop (29-11), audience
-- (02-11) y whatsapp_import (08-11). No se reescribe el histórico aplicado.
-- Las funciones tocadas usan el envoltorio current_user_id() de ADR-318.
-- Desplegar junto al código que consume managed_calendar_id y reconectar
-- buzones/calendarios tras el cambio del AAD en el Worker.

-- 1. Calendario administrado. El nombre del OUT y los parámetros RPC cambian:
-- DROP exacto evita tanto el error de renombrar parámetros como sobrecargas.
DROP FUNCTION public.list_my_calendar_connections();
DROP FUNCTION public.upsert_my_calendar_connection(text, text, text, integer, text, text, text, text, jsonb);
DROP FUNCTION public.calendar_sync_finish(uuid, text, text, text, jsonb, text, boolean);

ALTER TABLE public.calendar_connection
  RENAME COLUMN hour_calendar_id TO managed_calendar_id;

CREATE OR REPLACE FUNCTION public.list_my_calendar_connections()
 RETURNS TABLE (
   id                  uuid,
   provider            text,
   account_email       text,
   managed_calendar_id    text,
   busy_calendar_ids   jsonb,
   available_calendars jsonb,
   alarm_mode          text,
   status              text,
   dirty               boolean,
   last_synced_at      timestamptz,
   last_error          text,
   created_at          timestamptz
 )
 LANGUAGE plpgsql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller uuid := public.current_user_id();
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT c.id, c.provider, c.account_email, c.managed_calendar_id,
           c.busy_calendar_ids, c.available_calendars, c.alarm_mode,
           c.status, c.dirty, c.last_synced_at, c.last_error, c.created_at
    FROM public.calendar_connection c
    WHERE c.user_id = v_caller
    ORDER BY c.created_at ASC;
END;
$function$;

CREATE OR REPLACE FUNCTION public.upsert_my_calendar_connection(
  p_provider               text,
  p_account_email          text,
  p_credentials_ciphertext text,
  p_key_version            integer DEFAULT 1,
  p_alarm_mode             text DEFAULT 'none',
  p_managed_calendar_id       text DEFAULT NULL,
  p_principal_url          text DEFAULT NULL,
  p_calendar_home_url      text DEFAULT NULL,
  p_available_calendars    jsonb DEFAULT '[]'::jsonb
)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller uuid := public.current_user_id();
  v_id     uuid;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  IF p_provider NOT IN ('icloud', 'google') THEN
    RAISE EXCEPTION 'invalid provider' USING ERRCODE = '22023';
  END IF;
  IF p_alarm_mode NOT IN ('none', 'day_before', '2h_before') THEN
    RAISE EXCEPTION 'invalid alarm_mode' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.calendar_connection (
    user_id, provider, account_email, credentials_ciphertext, key_version,
    alarm_mode, managed_calendar_id, principal_url, calendar_home_url,
    available_calendars, status, dirty, last_error
  )
  VALUES (
    v_caller, p_provider, lower(trim(p_account_email)), p_credentials_ciphertext, p_key_version,
    p_alarm_mode, p_managed_calendar_id, p_principal_url, p_calendar_home_url,
    COALESCE(p_available_calendars, '[]'::jsonb), 'ok', true, NULL
  )
  ON CONFLICT (user_id, provider) DO UPDATE SET
    account_email          = EXCLUDED.account_email,
    credentials_ciphertext = EXCLUDED.credentials_ciphertext,
    key_version            = EXCLUDED.key_version,
    alarm_mode             = EXCLUDED.alarm_mode,
    managed_calendar_id       = COALESCE(EXCLUDED.managed_calendar_id, public.calendar_connection.managed_calendar_id),
    principal_url          = COALESCE(EXCLUDED.principal_url, public.calendar_connection.principal_url),
    calendar_home_url      = COALESCE(EXCLUDED.calendar_home_url, public.calendar_connection.calendar_home_url),
    available_calendars    = COALESCE(EXCLUDED.available_calendars, public.calendar_connection.available_calendars),
    status                 = 'ok',
    dirty                  = true,
    last_error             = NULL
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.calendar_sync_finish(
  p_connection_id       uuid,
  p_status              text,
  p_sync_cursor         text,
  p_managed_calendar_id    text,
  p_available_calendars jsonb,
  p_error               text,
  p_clear_dirty         boolean
)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  UPDATE public.calendar_connection
  SET
    status              = p_status,
    sync_cursor         = COALESCE(p_sync_cursor, sync_cursor),
    managed_calendar_id    = COALESCE(p_managed_calendar_id, managed_calendar_id),
    available_calendars = COALESCE(p_available_calendars, available_calendars),
    last_error          = p_error,
    last_synced_at      = CASE WHEN p_status = 'ok' AND p_error IS NULL THEN now() ELSE last_synced_at END,
    dirty               = CASE WHEN p_clear_dirty THEN false ELSE dirty END,
    leased_until        = NULL
  WHERE id = p_connection_id;
$function$;

ALTER FUNCTION public.list_my_calendar_connections() OWNER TO postgres;
ALTER FUNCTION public.upsert_my_calendar_connection(text, text, text, integer, text, text, text, text, jsonb) OWNER TO postgres;
ALTER FUNCTION public.calendar_sync_finish(uuid, text, text, text, jsonb, text, boolean) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.list_my_calendar_connections() FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.list_my_calendar_connections() TO authenticated;
REVOKE ALL ON FUNCTION public.upsert_my_calendar_connection(text, text, text, integer, text, text, text, text, jsonb)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.upsert_my_calendar_connection(text, text, text, integer, text, text, text, text, jsonb)
  TO authenticated;
REVOKE ALL ON FUNCTION public.calendar_sync_finish(uuid, text, text, text, jsonb, text, boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.calendar_sync_finish(uuid, text, text, text, jsonb, text, boolean)
  TO service_role;

-- 2. La guarda de notas y las dos operaciones de fusión comparten un GUC.
-- CREATE OR REPLACE conserva identidades, dependencias y ACL existentes.

CREATE OR REPLACE FUNCTION public.guard_immutable_note_anchor()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_merge text;
BEGIN
  IF NEW.project_id     IS DISTINCT FROM OLD.project_id
  OR NEW.line_id        IS DISTINCT FROM OLD.line_id
  OR NEW.performance_id IS DISTINCT FROM OLD.performance_id
  OR NEW.date_id        IS DISTINCT FROM OLD.date_id THEN
    RAISE EXCEPTION 'note anchor is immutable — delete and rewrite'
      USING ERRCODE = '42501';
  END IF;
  -- La persona solo cambia dentro de una fusión (merge_workspace_person,
  -- undo_person_merge): entre sus dos personas, en su espacio, y nunca con
  -- un rol de PostgREST, que no puede poner `zerotour.person_merge`.
  IF NEW.person_id IS DISTINCT FROM OLD.person_id THEN
    v_merge := nullif(current_setting('zerotour.person_merge', true), '');
    IF v_merge IS NULL
       OR current_user IN ('authenticated', 'anon', 'service_role')
       OR NOT EXISTS (
         SELECT 1 FROM public.person_merge m
         WHERE m.id = v_merge::uuid
           AND m.workspace_id = NEW.workspace_id
           AND ARRAY[OLD.person_id, NEW.person_id] <@ ARRAY[m.keep_person_id, m.drop_person_id]
       ) THEN
      RAISE EXCEPTION 'note anchor is immutable — delete and rewrite'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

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
  IF public.current_user_id() IS NULL THEN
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
    public.current_user_id()
  )
  RETURNING id INTO v_merge;
  PERFORM set_config('zerotour.person_merge', v_merge::text, true);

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
      v_d.notes, v_d.custom_fields - 'merged_into', v_d.previous_slugs, public.current_user_id()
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

  PERFORM set_config('zerotour.person_merge', '', true);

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
  IF public.current_user_id() IS NULL THEN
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

  PERFORM set_config('zerotour.person_merge', m.id::text, true);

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

  UPDATE public.person_merge SET undone_at = now(), undone_by = public.current_user_id() WHERE id = m.id;
  PERFORM set_config('zerotour.person_merge', '', true);

  RETURN jsonb_build_object('merge_id', m.id, 'skipped', v_skipped, 'keep_kept', v_keep_kept);
END;
$function$;

-- 3. Identificadores de envío para dominios nuevos y existentes.
-- La misma columna sirve a outreach y audience; el sufijo se conserva.
UPDATE public.mail_domain
SET tenant_name = regexp_replace(tenant_name, '^hour-', 'zerotour-'),
    configuration_set = regexp_replace(configuration_set, '^hour-', 'zerotour-')
WHERE tenant_name LIKE 'hour-%' OR configuration_set LIKE 'hour-%';

CREATE OR REPLACE FUNCTION public.add_mail_domain(
  p_workspace_id    uuid,
  p_domain          text,
  p_provider        public.mail_sending_provider DEFAULT 'simulator',
  p_from_local_part text DEFAULT NULL,
  p_from_name       text DEFAULT NULL,
  p_purpose         public.mail_domain_purpose DEFAULT 'outreach'
) RETURNS public.mail_domain
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'extensions', 'pg_temp'
AS $$
DECLARE
  v_domain  extensions.citext := lower(btrim(coalesce(p_domain, '')));
  v_purpose public.mail_domain_purpose := coalesce(p_purpose, 'outreach');
  v_tenant  text := CASE v_purpose WHEN 'audience' THEN 'zerotour-aud-' ELSE 'zerotour-' END || p_workspace_id::text;
  v_row     public.mail_domain;
BEGIN
  IF public.current_user_id() IS NULL OR NOT public.is_workspace_admin(p_workspace_id) THEN
    RAISE EXCEPTION 'workspace admin required' USING ERRCODE = '42501';
  END IF;
  IF v_domain !~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$' OR length(v_domain) > 253 THEN
    RAISE EXCEPTION 'domain is not valid' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.mail_domain d
             WHERE d.domain = v_domain
               AND (d.workspace_id = p_workspace_id OR (d.provider = 'ses' AND coalesce(p_provider, 'simulator') = 'ses'))) THEN
    RAISE EXCEPTION 'domain is not available' USING ERRCODE = '23505';
  END IF;
  INSERT INTO public.mail_domain (
    workspace_id, provider, domain, tenant_name, configuration_set, from_local_part, from_name, created_by, purpose
  )
  VALUES (p_workspace_id, coalesce(p_provider, 'simulator'), v_domain, v_tenant, v_tenant,
          lower(coalesce(nullif(btrim(p_from_local_part), ''),
                         CASE v_purpose WHEN 'audience' THEN 'hola' ELSE 'difusion' END)),
          nullif(btrim(coalesce(p_from_name, '')), ''), public.current_user_id(), v_purpose)
  RETURNING * INTO v_row;
  RETURN v_row;
END;
$$;

-- 4. Atribución pública de la fuente comunitaria del directorio.
UPDATE public.venue_directory_source
SET name = 'Compañías en Zerø Tour',
    publisher = 'Comunidad Zerø Tour',
    source_url = 'https://app.zerotour.studio',
    attribution = 'Datos validados por compañías en Zerø Tour'
WHERE key = 'community';

-- 5. Mensajes operativos de la importación de WhatsApp.

CREATE OR REPLACE FUNCTION public.import_whatsapp_chat(
  p_workspace_id uuid,
  p_chat         jsonb,
  p_members      jsonb,
  p_messages     jsonb
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_caller   uuid := public.current_user_id();
  v_now      timestamptz := now();
  v_chat     public.channel_chat;
  v_chat_id  uuid := nullif(p_chat ->> 'id', '')::uuid;
  v_kind     text := p_chat ->> 'kind';
  v_title    text := nullif(btrim(left(coalesce(p_chat ->> 'title', ''), 200)), '');
  v_bbolo    uuid := nullif(p_chat ->> 'bound_bolo_id', '')::uuid;
  v_bconv    uuid := nullif(p_chat ->> 'bound_conversation_id', '')::uuid;
  v_buntil   date := nullif(p_chat ->> 'bound_until', '')::date;
  v_mb       jsonb;
  v_m        jsonb;
  v_p        jsonb;
  v_member   public.channel_chat_member;
  v_other    public.channel_chat_member;
  v_others   int;
  v_at       timestamptz;
  v_body     text;
  v_types    text;
  v_n        int;
  v_fp       text;
  v_msg      public.channel_message;
  v_new      boolean;
  v_conv     public.conversation;
  v_bolo     public.bolo;
  v_ok_conv  uuid[] := '{}';
  v_ok_bolo  uuid[] := '{}';
  v_conv_id  uuid;
  v_mark     uuid;
  v_state    text;
  v_reason   text;
  v_created  int := 0;
  v_skipped  int := 0;
  v_placed   int := 0;
BEGIN
  IF v_caller IS NULL OR NOT private.model_has_workspace_role(
       p_workspace_id, v_caller, ARRAY['owner', 'admin', 'member']::public.membership_role[]) THEN
    RAISE EXCEPTION 'workspace not found' USING ERRCODE = '42501';
  END IF;
  IF v_kind IS NULL OR v_kind NOT IN ('direct', 'group') THEN
    RAISE EXCEPTION 'chat kind must be direct or group' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(p_members) <> 'array' OR jsonb_typeof(p_messages) <> 'array' THEN
    RAISE EXCEPTION 'members and messages must be arrays' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(p_messages) > 1000 OR jsonb_array_length(p_members) > 300 THEN
    RAISE EXCEPTION 'too many messages or members in one call' USING ERRCODE = '22023';
  END IF;

  -- La atadura: un bolo vivo de este espacio cuyo tablón lees, o una
  -- conversación viva que editas.
  IF v_bbolo IS NOT NULL AND v_bconv IS NOT NULL THEN
    RAISE EXCEPTION 'a chat binds to a bolo or to a conversation, not both' USING ERRCODE = '22023';
  END IF;
  IF v_bbolo IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM public.bolo b WHERE b.id = v_bbolo AND b.workspace_id = p_workspace_id AND b.deleted_at IS NULL
         AND private.can_read_container_thread('bolo', b.id, NULL, v_caller)) THEN
    RAISE EXCEPTION 'bolo not found' USING ERRCODE = '42501';
  END IF;
  IF v_bconv IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM public.conversation c WHERE c.id = v_bconv AND c.workspace_id = p_workspace_id AND c.deleted_at IS NULL
         AND public.has_permission(c.project_id, 'edit:conversation')) THEN
    RAISE EXCEPTION 'conversation not found' USING ERRCODE = '42501';
  END IF;
  IF v_bbolo IS NULL THEN v_buntil := NULL; END IF;

  -- El chat: uno propio ya importado, o nuevo.
  IF v_chat_id IS NOT NULL THEN
    SELECT * INTO v_chat FROM public.channel_chat
    WHERE id = v_chat_id AND workspace_id = p_workspace_id AND owner_user_id = v_caller
    FOR UPDATE;
    IF v_chat.id IS NULL THEN
      RAISE EXCEPTION 'chat not found' USING ERRCODE = '42501';
    END IF;
    IF v_chat.excluded THEN
      RAISE EXCEPTION 'this chat is marked as not work' USING ERRCODE = '22023';
    END IF;
    UPDATE public.channel_chat
    SET kind = v_kind, title = coalesce(v_title, title),
        bound_bolo_id = v_bbolo, bound_conversation_id = v_bconv, bound_until = v_buntil,
        updated_at = now()
    WHERE id = v_chat.id
    RETURNING * INTO v_chat;
  ELSE
    INSERT INTO public.channel_chat (workspace_id, owner_user_id, kind, title, bound_bolo_id, bound_conversation_id, bound_until)
    VALUES (p_workspace_id, v_caller, v_kind, v_title, v_bbolo, v_bconv, v_buntil)
    RETURNING * INTO v_chat;
  END IF;

  -- Quién es quién: cada persona, del espacio.
  FOR v_mb IN SELECT * FROM jsonb_array_elements(p_members) LOOP
    IF nullif(btrim(coalesce(v_mb ->> 'label', '')), '') IS NULL THEN
      RAISE EXCEPTION 'a member needs its label' USING ERRCODE = '22023';
    END IF;
    IF nullif(v_mb ->> 'person_id', '') IS NOT NULL AND NOT EXISTS (
         SELECT 1 FROM public.workspace_person wp
         WHERE wp.workspace_id = p_workspace_id AND wp.person_id = (v_mb ->> 'person_id')::uuid AND wp.deleted_at IS NULL) THEN
      RAISE EXCEPTION 'person not found' USING ERRCODE = '42501';
    END IF;
    INSERT INTO public.channel_chat_member (chat_id, label, person_id, name, is_self)
    VALUES (v_chat.id, btrim(left(v_mb ->> 'label', 200)), nullif(v_mb ->> 'person_id', '')::uuid,
            coalesce(nullif(btrim(left(v_mb ->> 'name', 200)), ''), btrim(left(v_mb ->> 'label', 200))),
            coalesce((v_mb ->> 'is_self')::boolean, false))
    ON CONFLICT (chat_id, label) DO UPDATE
    SET person_id = excluded.person_id, name = excluded.name, is_self = excluded.is_self;
  END LOOP;

  IF (SELECT count(*) FROM public.channel_chat_member WHERE chat_id = v_chat.id AND is_self) > 1 THEN
    RAISE EXCEPTION 'only one member is you' USING ERRCODE = '22023';
  END IF;

  -- Privacidad en la base, no en el cliente (ADR-188 § 8, ADR-189 § 7): con
  -- una sola persona más, sea cual sea `kind`, no puede ser del equipo; un
  -- chat directo pide exactamente una persona más y que sea alguien.
  SELECT count(*) INTO v_others FROM public.channel_chat_member WHERE chat_id = v_chat.id AND NOT is_self;
  IF v_others = 1 THEN
    SELECT * INTO v_other FROM public.channel_chat_member WHERE chat_id = v_chat.id AND NOT is_self;
    IF v_other.person_id IS NOT NULL AND EXISTS (
         SELECT 1 FROM public.user_profile up
         JOIN public.membership ms ON ms.user_id = up.user_id AND ms.workspace_id = p_workspace_id
                                  AND ms.level = 'workspace' AND ms.accepted_at IS NOT NULL
         WHERE up.person_id = v_other.person_id) THEN
      RAISE EXCEPTION 'a direct chat with your own team is talked in Zerø Tour' USING ERRCODE = '22023';
    END IF;
  END IF;
  IF v_kind = 'direct' AND (v_others <> 1 OR v_other.person_id IS NULL) THEN
    RAISE EXCEPTION 'a direct chat needs the other person to be someone in Zerø Tour' USING ERRCODE = '22023';
  END IF;

  FOR v_m IN SELECT * FROM jsonb_array_elements(p_messages) LOOP
    v_at := (v_m ->> 'at')::timestamptz;
    IF v_at IS NULL OR v_at > statement_timestamp() + interval '5 minutes' THEN
      RAISE EXCEPTION 'occurred_at is missing or in the future' USING ERRCODE = '22023';
    END IF;
    v_n := coalesce((v_m ->> 'n')::int, 0);
    IF v_n < 1 OR v_n > 10000 THEN
      RAISE EXCEPTION 'a message needs its order among equals' USING ERRCODE = '22023';
    END IF;
    IF jsonb_typeof(coalesce(v_m -> 'attachments', '[]'::jsonb)) <> 'array'
       OR jsonb_array_length(coalesce(v_m -> 'attachments', '[]'::jsonb)) > 20
       OR jsonb_typeof(coalesce(v_m -> 'placements', '[]'::jsonb)) <> 'array'
       OR jsonb_array_length(coalesce(v_m -> 'placements', '[]'::jsonb)) > 4 THEN
      RAISE EXCEPTION 'at most 20 attachments and 4 placements per message' USING ERRCODE = '22023';
    END IF;
    IF length(coalesce(v_m ->> 'body', '')) > 20000 THEN
      RAISE EXCEPTION 'body too long' USING ERRCODE = '22023';
    END IF;
    v_body := nullif(btrim(coalesce(v_m ->> 'body', '')), '');
    SELECT coalesce(string_agg(left(a ->> 'type', 20), ',' ORDER BY ord), '') INTO v_types
    FROM jsonb_array_elements(coalesce(v_m -> 'attachments', '[]'::jsonb)) WITH ORDINALITY AS t(a, ord);
    v_fp := private.whatsapp_fingerprint(v_at, v_m ->> 'body', v_types, v_n);

    SELECT * INTO v_member FROM public.channel_chat_member
    WHERE chat_id = v_chat.id AND label = btrim(left(coalesce(v_m ->> 'label', ''), 200));
    IF v_member.chat_id IS NULL THEN
      RAISE EXCEPTION 'a message from someone not in the chat' USING ERRCODE = '22023';
    END IF;

    v_msg := NULL;
    INSERT INTO public.channel_message (
      workspace_id, chat_id, fingerprint, occurred_at, direction,
      sender_label, sender_person_id, sender_name, body, metadata, created_by
    ) VALUES (
      p_workspace_id, v_chat.id, v_fp, v_at,
      CASE WHEN v_member.is_self THEN 'outbound' ELSE 'inbound' END::public.conversation_event_direction,
      v_member.label, v_member.person_id, v_member.name, v_body,
      jsonb_strip_nulls(jsonb_build_object(
        'attachments', CASE WHEN v_types <> ''
                            THEN (SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
                                           'type', left(a ->> 'type', 20), 'name', left(a ->> 'name', 200))))
                                  FROM jsonb_array_elements(v_m -> 'attachments') a) END,
        'edited', CASE WHEN (v_m ->> 'edited') = 'true' THEN true END)),
      v_caller
    )
    ON CONFLICT (workspace_id, fingerprint) DO NOTHING
    RETURNING * INTO v_msg;

    v_new := v_msg.id IS NOT NULL;
    IF v_new THEN
      v_created := v_created + 1;
    ELSE
      -- Ya estaba (lo trajo antes quien llama u otra persona): no se vuelve a
      -- guardar, pero sus colocaciones sí se escriben.
      SELECT * INTO v_msg FROM public.channel_message
      WHERE workspace_id = p_workspace_id AND fingerprint = v_fp;
      v_skipped := v_skipped + 1;
    END IF;

    FOR v_p IN SELECT * FROM jsonb_array_elements(coalesce(v_m -> 'placements', '[]'::jsonb)) LOOP
      v_state := coalesce(v_p ->> 'state', 'placed');
      v_reason := coalesce(v_p ->> 'reason', 'person_choice');
      IF v_state NOT IN ('placed', 'guess')
         OR v_reason NOT IN ('chat_binding', 'single_candidate', 'most_recent', 'person_choice') THEN
        RAISE EXCEPTION 'bad placement state or reason' USING ERRCODE = '22023';
      END IF;

      IF v_p ->> 'surface' = 'conversation' THEN
        v_conv_id := nullif(v_p ->> 'conversation_id', '')::uuid;
        IF v_conv_id IS NULL OR NOT v_conv_id = ANY (v_ok_conv) THEN
          SELECT * INTO v_conv FROM public.conversation
          WHERE id = v_conv_id AND workspace_id = p_workspace_id AND deleted_at IS NULL
          FOR UPDATE;
          IF v_conv.id IS NULL OR NOT public.has_permission(v_conv.project_id, 'edit:conversation') THEN
            RAISE EXCEPTION 'conversation not found' USING ERRCODE = '42501';
          END IF;
          v_ok_conv := array_append(v_ok_conv, v_conv.id);
        END IF;
        -- Ya colocado aquí: nada que hacer.
        CONTINUE WHEN EXISTS (
          SELECT 1 FROM public.message_placement mp
          WHERE mp.message_id = v_msg.id AND mp.surface = 'conversation'
            AND mp.conversation_id = v_conv_id AND mp.removed_at IS NULL);
        -- La marca de bolo, sólo un bolo de esa conversación.
        v_mark := nullif(v_p ->> 'bolo_id', '')::uuid;
        IF v_mark IS NOT NULL AND NOT EXISTS (
             SELECT 1 FROM public.bolo b WHERE b.id = v_mark AND b.conversation_id = v_conv_id AND b.deleted_at IS NULL) THEN
          v_mark := NULL;
        END IF;

        INSERT INTO public.message_placement (
          workspace_id, message_id, owner_user_id, surface, conversation_id, bolo_id, state, reason, candidates, placed_by)
        VALUES (
          p_workspace_id, v_msg.id, v_msg.created_by, 'conversation', v_conv_id, v_mark, v_state, v_reason,
          CASE WHEN v_state = 'guess' AND jsonb_typeof(v_p -> 'candidates') = 'array'
               THEN ARRAY(SELECT x::uuid FROM jsonb_array_elements_text(v_p -> 'candidates') x LIMIT 20)
               ELSE '{}' END,
          v_caller);

        INSERT INTO public.conversation_event (
          workspace_id, conversation_id, occurred_at, kind, source, direction,
          body, participants, provenance, external_ref, metadata, created_by, channel_message_id
        ) VALUES (
          p_workspace_id, v_conv_id, v_msg.occurred_at, 'message', 'whatsapp', v_msg.direction,
          NULL, '[]'::jsonb,
          jsonb_build_object('connector', 'whatsapp_import'),
          'wa:' || v_fp || '#' || v_conv_id::text,
          jsonb_strip_nulls(jsonb_build_object(
            'via', 'whatsapp',
            'chat_id', v_msg.chat_id,
            'placement', CASE WHEN v_state = 'guess' THEN 'guess' END,
            'bolo_id', v_mark)),
          v_caller, v_msg.id
        )
        ON CONFLICT (workspace_id, source, external_ref) WHERE external_ref IS NOT NULL DO NOTHING;

      ELSIF v_p ->> 'surface' = 'bolo_team' THEN
        SELECT * INTO v_bolo FROM public.bolo
        WHERE id = nullif(v_p ->> 'bolo_id', '')::uuid AND workspace_id = p_workspace_id AND deleted_at IS NULL;
        IF v_bolo.id IS NULL OR NOT (v_bolo.id = ANY (v_ok_bolo)
                                     OR private.can_read_container_thread('bolo', v_bolo.id, NULL, v_caller)) THEN
          RAISE EXCEPTION 'bolo not found' USING ERRCODE = '42501';
        END IF;
        v_ok_bolo := array_append(v_ok_bolo, v_bolo.id);
        CONTINUE WHEN EXISTS (
          SELECT 1 FROM public.message_placement mp
          WHERE mp.message_id = v_msg.id AND mp.surface = 'bolo_team' AND mp.removed_at IS NULL);
        INSERT INTO public.message_placement (
          workspace_id, message_id, owner_user_id, surface, bolo_id, state, reason, placed_by)
        VALUES (p_workspace_id, v_msg.id, v_msg.created_by, 'bolo_team', v_bolo.id, 'placed', v_reason, v_caller);
      ELSE
        RAISE EXCEPTION 'placement surface must be conversation or bolo_team' USING ERRCODE = '22023';
      END IF;
      v_placed := v_placed + 1;
    END LOOP;
  END LOOP;

  -- El último contacto, una vez por conversación: lo que esta tanda colocó.
  UPDATE public.conversation c
  SET last_contacted_at = greatest(coalesce(c.last_contacted_at, e.last_at), e.last_at),
      first_contacted_at = coalesce(c.first_contacted_at, e.first_at)
  FROM (
    SELECT ce.conversation_id, max(ce.occurred_at) AS last_at, min(ce.occurred_at) AS first_at
    FROM public.conversation_event ce
    WHERE ce.conversation_id = ANY (v_ok_conv) AND ce.source = 'whatsapp'
      AND ce.created_by = v_caller AND ce.recorded_at = v_now
    GROUP BY ce.conversation_id
  ) e
  WHERE c.id = e.conversation_id;

  RETURN jsonb_build_object('chat_id', v_chat.id, 'created', v_created, 'skipped', v_skipped, 'placed', v_placed);
END;
$$;

NOTIFY pgrst, 'reload schema';
