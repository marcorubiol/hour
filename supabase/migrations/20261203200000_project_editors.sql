-- 227 · Quién edita un espectáculo (ADR-333; Marco, 03-12: «la 1»).
--
-- Editan un espectáculo quienes tienen Coordinació o Direcció en él
-- (`edit:project_meta`, es decir `membership.can_edit_meta` en el nivel
-- proyecto) y el owner o admin del espacio, sin tope. El papel en la compañía
-- (`membership.roles`) y el rol `member` del espacio no dan poder sobre un
-- espectáculo (ADR-082, ADR-100 §4 y §6). Quien crea un espectáculo empieza
-- con Direcció; el derecho lo da o lo quita el admin o quien ya tiene
-- Direcció en ese espectáculo.
--
-- Cierra las puertas que se lo saltaban:
--   1. `update_project`: pedía el rol del espacio (owner/admin/member); un
--      member sin membresía en el proyecto lo escribía a ciegas. Pasa a
--      `edit:project_meta`, la misma puerta que la política `project_update`
--      y el doc colaborativo (`lib/do/auth.ts`). Firma y cuerpo de la base viva
--      (20261203100000) salvo esa comprobación.
--   2. `create_line`: pedía el rol del espacio; pasa a lo mismo que su
--      política `line_insert` (`edit:performance` o `edit:project_meta`).
--   3. `create_project`: no daba membresía a quien lo crea, así que un member
--      creaba un espectáculo que ni veía (comprobado en local el 03-12). Ahora
--      quien lo crea sin ser owner/admin queda con Direcció (owner y admin ya
--      lo editan todo; no se les añade fila).
--   4. `create_task` y `create_note` aceptaban colgar una tarea o una nota de
--      un espectáculo, línea, función o fecha que quien escribe no ve. Ahora
--      exigen verlo (`private.caller_sees_anchor`). Lo mismo en las políticas
--      `task_insert` y `note_insert`: `authenticated` tiene INSERT de tabla en
--      `task` y `note`, así que PostgREST directo era la otra puerta.
--
-- Nuevo:
--   5. `project_editors(project)`: quién edita el espectáculo, si quien llama
--      puede editarlo y si puede dar o quitar el derecho, y (sólo a quien
--      puede) a quién se le puede dar. La ficha lo usa en vez del rol del
--      espacio.
--   6. `set_project_editor(project, user, preset)`: da Coordinació o Direcció,
--      o lo quita bajando a Equip (sigue viéndolo), a un miembro del espacio
--      (member o viewer; un invitado de bolo nunca). Sólo admin o Direcció del
--      espectáculo; encima, el techo de `grant_container_preset` (ADR-085, 104).
--
-- ADITIVA según § 34: redefine funciones con su firma viva (sin sobrecargas),
-- añade tres funciones y endurece dos políticas de INSERT. No borra datos ni
-- quita membresías: quien hoy edita por ser member deja de poder hasta que se
-- le dé Coordinació. Antes de aplicar en producción, la consulta de sólo
-- lectura `build/coordination/hoy-wow/permisos-antes-de-aplicar.sql` (fuera de
-- git) dice a quién afecta.
--
-- Rollback: las definiciones de `update_project` (20261203100000),
-- `create_line` (20261110100000), `create_project` (20261011300000),
-- `create_task` (20261022150000) y `create_note` (20261202110000); las
-- políticas `task_insert` y `note_insert` sin `caller_sees_anchor`;
-- DROP FUNCTION public.set_project_editor(uuid, uuid, text),
-- public.project_editors(uuid), private.can_grant_project_editor(uuid, uuid),
-- private.caller_sees_anchor(uuid, uuid, uuid, uuid).

-- ── 0 · ayudas ───────────────────────────────────────────────────────────────

-- ¿Ve quien llama el contenedor del que cuelga algo? Cada ancla nula vale;
-- la de una función también se ve por la cadena del bolo (performance_select).
CREATE OR REPLACE FUNCTION private.caller_sees_anchor(
  p_project_id uuid, p_line_id uuid, p_performance_id uuid, p_date_id uuid
)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT (p_project_id IS NULL
          OR private.model_can_access_project(p_project_id, (SELECT public.current_user_id())))
     AND (p_line_id IS NULL OR EXISTS (
           SELECT 1 FROM public.line l
           WHERE l.id = p_line_id AND l.deleted_at IS NULL
             AND private.model_can_access_project(l.project_id, (SELECT public.current_user_id()))))
     AND (p_performance_id IS NULL OR EXISTS (
           SELECT 1 FROM public.performance f
           WHERE f.id = p_performance_id AND f.deleted_at IS NULL
             AND (private.model_can_access_project(f.project_id, (SELECT public.current_user_id()))
                  OR private.reads_performance_through_chain(f.id, (SELECT public.current_user_id())))))
     AND (p_date_id IS NULL OR EXISTS (
           SELECT 1 FROM public."date" d
           WHERE d.id = p_date_id AND d.deleted_at IS NULL
             AND private.model_can_access_project(d.project_id, (SELECT public.current_user_id()))));
$function$;

REVOKE ALL ON FUNCTION private.caller_sees_anchor(uuid, uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.caller_sees_anchor(uuid, uuid, uuid, uuid) TO authenticated;

-- ¿Puede esta persona dar o quitar el derecho de editar este espectáculo?
-- Owner o admin del espacio, o Direcció en el espectáculo.
CREATE OR REPLACE FUNCTION private.can_grant_project_editor(p_project_id uuid, p_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT p_user_id IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.project p
    JOIN public.membership w
      ON w.level = 'workspace' AND w.workspace_id = p.workspace_id
     AND w.user_id = p_user_id AND w.accepted_at IS NOT NULL
    WHERE p.id = p_project_id AND p.deleted_at IS NULL
      AND (w.workspace_role IN ('owner', 'admin')
           OR EXISTS (
             SELECT 1 FROM public.membership m
             WHERE m.level = 'project' AND m.project_id = p.id AND m.user_id = p_user_id
               AND m.accepted_at IS NOT NULL AND m.can_edit_meta AND m.preset = 'direccio'))
  );
$function$;

REVOKE ALL ON FUNCTION private.can_grant_project_editor(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- ── 1 · update_project: el permiso del espectáculo, no el rol del espacio ─────
CREATE OR REPLACE FUNCTION public.update_project(p_project_id uuid, p_patch jsonb)
 RETURNS project
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller  uuid := public.current_user_id();
  v_project public.project;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'no session user — RPC requires authenticated caller'
      USING ERRCODE = '42501';
  END IF;

  -- 227 (ADR-333): Coordinació o Direcció en el espectáculo, u owner/admin del
  -- espacio; el rol `member` del espacio ya no basta.
  IF NOT private.model_has_permission(p_project_id, 'edit:project_meta', v_caller) THEN
    RAISE EXCEPTION 'caller lacks permission to edit project %', p_project_id
      USING ERRCODE = '42501';
  END IF;

  IF p_patch ? 'name' AND length(trim(coalesce(p_patch->>'name', ''))) = 0 THEN
    RAISE EXCEPTION 'name cannot be empty' USING ERRCODE = '22023';
  END IF;

  IF p_patch ? 'preparation'
     AND jsonb_typeof(p_patch->'preparation') <> 'null'
     AND (jsonb_typeof(p_patch->'preparation') <> 'object'
          OR jsonb_typeof(p_patch->'preparation'->'items') IS DISTINCT FROM 'array') THEN
    RAISE EXCEPTION 'preparation must be an object with an items array' USING ERRCODE = '22023';
  END IF;

  -- 217 (ADR-328): «al aire libre» es sí o no, nunca nulo.
  IF p_patch ? 'outdoor' AND jsonb_typeof(p_patch->'outdoor') IS DISTINCT FROM 'boolean' THEN
    RAISE EXCEPTION 'outdoor must be a boolean' USING ERRCODE = '22023';
  END IF;

  UPDATE public.project p SET
    name        = CASE WHEN p_patch ? 'name'        THEN trim(p_patch->>'name')                   ELSE p.name        END,
    description = CASE WHEN p_patch ? 'description' THEN NULLIF(trim(p_patch->>'description'), '') ELSE p.description END,
    accent      = CASE WHEN p_patch ? 'accent'      THEN NULLIF(trim(p_patch->>'accent'), '')     ELSE p.accent      END,
    initials    = CASE WHEN p_patch ? 'initials'    THEN NULLIF(trim(p_patch->>'initials'), '')   ELSE p.initials    END,
    outdoor     = CASE WHEN p_patch ? 'outdoor'     THEN (p_patch->>'outdoor')::boolean           ELSE p.outdoor     END,
    custom_fields = CASE
      WHEN NOT (p_patch ? 'preparation') THEN p.custom_fields
      WHEN jsonb_typeof(p_patch->'preparation') = 'null' THEN coalesce(p.custom_fields, '{}'::jsonb) - 'preparation'
      ELSE coalesce(p.custom_fields, '{}'::jsonb) || jsonb_build_object('preparation', p_patch->'preparation')
    END,
    updated_at  = now()
  WHERE p.id = p_project_id AND p.deleted_at IS NULL
  RETURNING * INTO v_project;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'project % not found', p_project_id USING ERRCODE = 'P0002';
  END IF;

  RETURN v_project;
END;
$function$;

-- ── 2 · create_line: lo mismo que la política line_insert ────────────────────
CREATE OR REPLACE FUNCTION public.create_line(p_project_id uuid, p_name text, p_accent text DEFAULT NULL::text, p_description text DEFAULT NULL::text, p_kind line_kind DEFAULT 'other'::line_kind, p_modules jsonb DEFAULT NULL::jsonb)
 RETURNS public.line
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller       uuid := public.current_user_id();
  v_workspace_id uuid;
  v_accent       text;
  v_description  text;
  v_line_id      uuid;
  v_slug         text;
  v_line         public.line;
BEGIN
  -- p_modules is accepted and ignored (95): the column is gone and a line
  -- draws its kind's modules (ADR-166). Kept so the signature stays the live one.
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'no session user — RPC requires authenticated caller'
      USING ERRCODE = '42501';
  END IF;

  IF p_name IS NULL OR length(trim(p_name)) = 0 THEN
    RAISE EXCEPTION 'name cannot be empty' USING ERRCODE = '22023';
  END IF;

  SELECT workspace_id INTO v_workspace_id
  FROM public.project
  WHERE id = p_project_id AND deleted_at IS NULL;

  IF v_workspace_id IS NULL THEN
    RAISE EXCEPTION 'project % not found', p_project_id
      USING ERRCODE = '42501';
  END IF;

  -- 227 (ADR-333): quien edita el espectáculo o sus funciones, como `line_insert`.
  IF NOT (private.model_has_permission(p_project_id, 'edit:performance', v_caller)
          OR private.model_has_permission(p_project_id, 'edit:project_meta', v_caller)) THEN
    RAISE EXCEPTION 'caller lacks permission to add a line to project %', p_project_id
      USING ERRCODE = '42501';
  END IF;

  v_accent      := NULLIF(trim(p_accent), '');
  v_description := NULLIF(trim(p_description), '');

  v_line_id := public.uuid_generate_v7();
  v_slug := coalesce(nullif(left(public.slugify(trim(p_name)), 57), ''), 'line');
  v_slug := rtrim(v_slug, '-');
  IF public.is_reserved_slug(v_slug) OR EXISTS (
    SELECT 1 FROM public.line
    WHERE workspace_id = v_workspace_id AND slug = v_slug AND deleted_at IS NULL
  ) THEN
    v_slug := v_slug || '-' ||
      substring(replace(v_line_id::text, '-', '') FROM 1 FOR 6);
  END IF;

  INSERT INTO public.line (
    id, slug, workspace_id, project_id, name, kind, accent, description,
    created_by
  )
  VALUES (
    v_line_id, v_slug, v_workspace_id, p_project_id, trim(p_name), p_kind,
    v_accent, v_description, v_caller
  )
  RETURNING * INTO v_line;

  RETURN v_line;
END;
$function$;

-- ── 3 · create_project: quien lo crea empieza con Direcció ───────────────────
CREATE OR REPLACE FUNCTION public.create_project(p_workspace_id uuid, p_name text, p_accent text DEFAULT NULL::text, p_description text DEFAULT NULL::text, p_slug text DEFAULT NULL::text)
 RETURNS project
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller      uuid := public.current_user_id();
  v_slug        text;
  v_accent      text;
  v_description text;
  v_project     public.project;
  v_membership  uuid;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'no session user — RPC requires authenticated caller'
      USING ERRCODE = '42501';
  END IF;

  IF p_name IS NULL OR length(trim(p_name)) = 0 THEN
    RAISE EXCEPTION 'name cannot be empty' USING ERRCODE = '22023';
  END IF;

  IF NOT private.model_has_workspace_role(p_workspace_id, v_caller, ARRAY['owner', 'admin', 'member']::public.membership_role[]) THEN
    RAISE EXCEPTION 'caller is not a member of workspace % with sufficient role', p_workspace_id
      USING ERRCODE = '42501';
  END IF;

  v_slug := COALESCE(NULLIF(trim(p_slug), ''), public.slugify(p_name));
  IF v_slug IS NULL OR v_slug = '' THEN
    v_slug := 'project-' || substr(gen_random_uuid()::text, 1, 8);
  END IF;

  IF public.is_reserved_slug(v_slug) THEN
    v_slug := v_slug || '-' || substr(gen_random_uuid()::text, 1, 4);
  END IF;

  WHILE EXISTS (
    SELECT 1 FROM public.project
    WHERE workspace_id = p_workspace_id
      AND slug = v_slug
      AND deleted_at IS NULL
  ) LOOP
    v_slug := v_slug || '-' || substr(gen_random_uuid()::text, 1, 4);
  END LOOP;

  v_accent      := NULLIF(trim(p_accent), '');
  v_description := NULLIF(trim(p_description), '');

  INSERT INTO public.project (
    workspace_id, slug, name, status, accent, description, created_by
  )
  VALUES (
    p_workspace_id, v_slug, trim(p_name), 'active', v_accent, v_description, v_caller
  )
  RETURNING * INTO v_project;

  -- 227 (ADR-333): quien lo crea empieza con Direcció. Owner y admin ya lo
  -- editan todo por el espacio: no se les añade fila.
  IF NOT private.model_has_workspace_role(p_workspace_id, v_caller, ARRAY['owner', 'admin']::public.membership_role[]) THEN
    INSERT INTO public.membership (workspace_id, level, project_id, user_id, container_verb, accepted_at, invited_by)
    VALUES (p_workspace_id, 'project', v_project.id, v_caller, 'edit', now(), v_caller)
    RETURNING id INTO v_membership;
    PERFORM private.expand_preset(v_membership, 'direccio', v_caller);
  END IF;

  RETURN v_project;
END;
$function$;

-- ── 4 · create_task y create_note: sólo de lo que quien escribe ve ───────────
CREATE OR REPLACE FUNCTION public.create_task(p_title text, p_note text DEFAULT NULL::text, p_due_at date DEFAULT NULL::date, p_from_at date DEFAULT NULL::date, p_lead_days integer DEFAULT NULL::integer, p_workspace_id uuid DEFAULT NULL::uuid, p_project_id uuid DEFAULT NULL::uuid, p_line_id uuid DEFAULT NULL::uuid, p_performance_id uuid DEFAULT NULL::uuid, p_conversation_id uuid DEFAULT NULL::uuid)
 RETURNS task
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller       uuid := public.current_user_id();
  v_title        text := nullif(btrim(coalesce(p_title, '')), '');
  v_workspace_id uuid;
  v_parents      int  := num_nonnulls(p_project_id, p_line_id, p_performance_id, p_conversation_id);
  v_task         public.task;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  IF v_parents > 1 THEN
    RAISE EXCEPTION 'at most one of project_id / line_id / performance_id / conversation_id'
      USING ERRCODE = '22023';
  END IF;

  IF v_parents = 1 AND p_workspace_id IS NOT NULL THEN
    RAISE EXCEPTION 'workspace_id only applies to a task with no parent'
      USING ERRCODE = '22023';
  END IF;

  IF v_parents = 0 AND p_workspace_id IS NULL THEN
    RAISE EXCEPTION 'workspace_id is required for a task with no parent'
      USING ERRCODE = '22023';
  END IF;

  IF v_title IS NULL THEN
    RAISE EXCEPTION 'title cannot be empty' USING ERRCODE = '22023';
  END IF;

  IF p_lead_days IS NOT NULL AND (p_lead_days < 0 OR p_lead_days > 365) THEN
    RAISE EXCEPTION 'lead_days must be between 0 and 365' USING ERRCODE = '22023';
  END IF;

  IF p_from_at IS NOT NULL AND p_due_at IS NOT NULL AND p_from_at > p_due_at THEN
    RAISE EXCEPTION 'from_at cannot be after due_at' USING ERRCODE = '22023';
  END IF;

  IF p_project_id IS NOT NULL THEN
    SELECT workspace_id INTO v_workspace_id
    FROM public.project WHERE id = p_project_id AND deleted_at IS NULL;
  ELSIF p_line_id IS NOT NULL THEN
    SELECT workspace_id INTO v_workspace_id
    FROM public.line WHERE id = p_line_id AND deleted_at IS NULL;
  ELSIF p_performance_id IS NOT NULL THEN
    SELECT workspace_id INTO v_workspace_id
    FROM public.performance WHERE id = p_performance_id AND deleted_at IS NULL;
  ELSIF p_conversation_id IS NOT NULL THEN
    SELECT workspace_id INTO v_workspace_id
    FROM public.conversation WHERE id = p_conversation_id AND deleted_at IS NULL;
  ELSE
    v_workspace_id := p_workspace_id;
  END IF;

  -- 20261022150000: un guest no crea tareas (no las lee).
  -- 227 (ADR-333): y nadie cuelga una tarea de lo que no ve.
  IF v_workspace_id IS NULL OR NOT public.is_workspace_internal_member(v_workspace_id)
     OR NOT private.caller_sees_anchor(p_project_id, p_line_id, p_performance_id, NULL) THEN
    -- Not-found and no-membership collapse (no existence oracle).
    RAISE EXCEPTION 'parent not found' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.task (
    workspace_id, project_id, line_id, performance_id, conversation_id,
    title, note, due_at, from_at, lead_days, created_by
  ) VALUES (
    v_workspace_id, p_project_id, p_line_id, p_performance_id, p_conversation_id,
    v_title, nullif(btrim(coalesce(p_note, '')), ''), p_due_at, p_from_at,
    p_lead_days, v_caller
  )
  RETURNING * INTO v_task;

  RETURN v_task;
END;
$function$;

CREATE OR REPLACE FUNCTION public.create_note(p_body text, p_on_day date, p_workspace_id uuid DEFAULT NULL::uuid, p_project_id uuid DEFAULT NULL::uuid, p_line_id uuid DEFAULT NULL::uuid, p_performance_id uuid DEFAULT NULL::uuid, p_date_id uuid DEFAULT NULL::uuid, p_person_id uuid DEFAULT NULL::uuid)
 RETURNS note
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller       uuid := public.current_user_id();
  v_body         text := nullif(btrim(coalesce(p_body, '')), '');
  v_workspace_id uuid;
  v_anchors      int  := num_nonnulls(p_project_id, p_line_id, p_performance_id, p_date_id, p_person_id);
  v_note         public.note;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  IF v_anchors > 1 THEN
    RAISE EXCEPTION 'at most one of project_id / line_id / performance_id / date_id / person_id'
      USING ERRCODE = '22023';
  END IF;

  IF v_body IS NULL THEN
    RAISE EXCEPTION 'body cannot be empty' USING ERRCODE = '22023';
  END IF;

  IF p_project_id IS NOT NULL THEN
    SELECT workspace_id INTO v_workspace_id
    FROM public.project WHERE id = p_project_id AND deleted_at IS NULL;
  ELSIF p_line_id IS NOT NULL THEN
    SELECT workspace_id INTO v_workspace_id
    FROM public.line WHERE id = p_line_id AND deleted_at IS NULL;
  ELSIF p_performance_id IS NOT NULL THEN
    SELECT workspace_id INTO v_workspace_id
    FROM public.performance WHERE id = p_performance_id AND deleted_at IS NULL;
  ELSIF p_date_id IS NOT NULL THEN
    SELECT workspace_id INTO v_workspace_id
    FROM public."date" WHERE id = p_date_id AND deleted_at IS NULL;
  ELSIF p_person_id IS NOT NULL THEN
    IF p_workspace_id IS NULL THEN
      RAISE EXCEPTION 'workspace_id is required for a note about a person'
        USING ERRCODE = '22023';
    END IF;
    SELECT wp.workspace_id INTO v_workspace_id
    FROM public.workspace_person wp
    WHERE wp.workspace_id = p_workspace_id
      AND wp.person_id = p_person_id
      AND wp.deleted_at IS NULL;
  ELSE
    IF p_workspace_id IS NULL THEN
      RAISE EXCEPTION 'workspace_id is required for a note with no anchor'
        USING ERRCODE = '22023';
    END IF;
    v_workspace_id := p_workspace_id;
  END IF;

  IF p_workspace_id IS NOT NULL AND p_person_id IS NULL AND v_anchors = 1 THEN
    RAISE EXCEPTION 'workspace_id only applies to a note with no anchor, or one about a person'
      USING ERRCODE = '22023';
  END IF;

  -- 227 (ADR-333): nadie cuelga una nota de lo que no ve.
  IF v_workspace_id IS NULL OR NOT public.is_workspace_member(v_workspace_id)
     OR NOT private.caller_sees_anchor(p_project_id, p_line_id, p_performance_id, p_date_id) THEN
    RAISE EXCEPTION 'anchor not found' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.note (
    workspace_id, author_id, project_id, line_id, performance_id, date_id,
    person_id, on_day, body
  ) VALUES (
    v_workspace_id, v_caller, p_project_id, p_line_id, p_performance_id,
    p_date_id, p_person_id, p_on_day, v_body
  )
  RETURNING * INTO v_note;

  RETURN v_note;
END;
$function$;

-- La otra puerta: INSERT directo por PostgREST.
DROP POLICY IF EXISTS task_insert ON public.task;
CREATE POLICY task_insert ON public.task FOR INSERT TO authenticated
  WITH CHECK (
    workspace_id = public.current_workspace_id()
    AND public.is_workspace_internal_member(workspace_id)
    AND created_by = (SELECT public.current_user_id())
    AND private.caller_sees_anchor(project_id, line_id, performance_id, NULL)
  );

DROP POLICY IF EXISTS note_insert ON public.note;
CREATE POLICY note_insert ON public.note FOR INSERT TO authenticated
  WITH CHECK (
    workspace_id = public.current_workspace_id()
    AND public.is_workspace_member(workspace_id)
    AND author_id = (SELECT public.current_user_id())
    AND private.caller_sees_anchor(project_id, line_id, performance_id, date_id)
  );

-- ── 5 · project_editors: quién edita, y si quien mira puede ──────────────────
CREATE OR REPLACE FUNCTION public.project_editors(p_project_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller     uuid := public.current_user_id();
  v_ws         uuid;
  v_can_grant  boolean;
  v_editors    jsonb;
  v_candidates jsonb;
BEGIN
  SELECT p.workspace_id INTO v_ws
  FROM public.project p WHERE p.id = p_project_id AND p.deleted_at IS NULL;
  IF v_caller IS NULL OR v_ws IS NULL
     OR NOT private.model_can_access_project(p_project_id, v_caller) THEN
    RAISE EXCEPTION 'project not found' USING ERRCODE = '42501';
  END IF;

  v_can_grant := private.can_grant_project_editor(p_project_id, v_caller);

  -- Cada miembro del espacio con lo que tiene en este espectáculo: los que lo
  -- editan, y (sólo a quien puede dar el derecho) a quién se le puede dar.
  WITH people AS (
    SELECT w.user_id, w.workspace_role, m.id AS membership_id, m.preset,
           coalesce(m.can_edit_meta, false) AS edits_show,
           w.workspace_role IN ('owner', 'admin') AS is_admin,
           up.person_id, up.full_name AS name
    FROM public.membership w
    LEFT JOIN public.membership m
      ON m.level = 'project' AND m.project_id = p_project_id
     AND m.user_id = w.user_id AND m.accepted_at IS NOT NULL
    LEFT JOIN public.user_profile up ON up.user_id = w.user_id
    WHERE w.level = 'workspace' AND w.workspace_id = v_ws AND w.accepted_at IS NOT NULL
  )
  SELECT
    coalesce(jsonb_agg(jsonb_build_object(
      'user_id', e.user_id,
      'person_id', e.person_id,
      'name', e.name,
      -- 'space': owner o admin, edita todo el espacio; 'show': por su paquete aquí.
      'via', CASE WHEN e.is_admin THEN 'space' ELSE 'show' END,
      'workspace_role', e.workspace_role,
      'preset', e.preset,
      'is_me', e.user_id = v_caller,
      'can_remove', v_can_grant AND NOT e.is_admin
                    AND private.can_manage_membership(e.membership_id, v_caller)
    ) ORDER BY e.is_admin DESC, e.preset = 'direccio' DESC, e.name NULLS LAST, e.user_id)
    FILTER (WHERE e.is_admin OR e.edits_show), '[]'::jsonb),
    coalesce(jsonb_agg(jsonb_build_object(
      'user_id', e.user_id,
      'person_id', e.person_id,
      'name', e.name,
      'preset', e.preset
    ) ORDER BY e.name NULLS LAST, e.user_id)
    FILTER (WHERE v_can_grant AND e.workspace_role IN ('member', 'viewer') AND NOT e.edits_show), '[]'::jsonb)
  INTO v_editors, v_candidates
  FROM people e;

  RETURN jsonb_build_object(
    'project_id', p_project_id,
    'can_edit', private.model_has_permission(p_project_id, 'edit:project_meta', v_caller),
    'can_grant', v_can_grant,
    'editors', v_editors,
    'candidates', v_candidates
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.project_editors(uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.project_editors(uuid) TO authenticated;

-- ── 6 · set_project_editor: dar o quitar el derecho ──────────────────────────
CREATE OR REPLACE FUNCTION public.set_project_editor(p_project_id uuid, p_user_id uuid, p_preset text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller uuid := public.current_user_id();
  v_ws     uuid;
  v_role   public.membership_role;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  -- Dar: Coordinació o Direcció. Quitar: Equip (sigue viendo el espectáculo).
  IF p_preset IS NULL OR p_preset NOT IN ('coordinacio', 'direccio', 'equip') THEN
    RAISE EXCEPTION 'preset must be coordinacio, direccio or equip' USING ERRCODE = '22023';
  END IF;

  SELECT p.workspace_id INTO v_ws
  FROM public.project p WHERE p.id = p_project_id AND p.deleted_at IS NULL;
  IF v_ws IS NULL OR NOT private.can_grant_project_editor(p_project_id, v_caller) THEN
    RAISE EXCEPTION 'only an admin or Direcció of this project grants editing' USING ERRCODE = '42501';
  END IF;

  SELECT w.workspace_role INTO v_role
  FROM public.membership w
  WHERE w.level = 'workspace' AND w.workspace_id = v_ws AND w.user_id = p_user_id
    AND w.accepted_at IS NOT NULL;
  -- Un invitado de bolo nunca edita el espectáculo.
  IF v_role IS NULL OR v_role = 'guest' THEN
    RAISE EXCEPTION 'grantee is not a member of this workspace' USING ERRCODE = '42501';
  END IF;
  IF v_role IN ('owner', 'admin') THEN
    RAISE EXCEPTION 'an owner or admin already edits every project' USING ERRCODE = '22023';
  END IF;
  IF p_preset = 'equip' AND NOT EXISTS (
    SELECT 1 FROM public.membership m
    WHERE m.level = 'project' AND m.project_id = p_project_id AND m.user_id = p_user_id
      AND m.can_edit_meta
  ) THEN
    RAISE EXCEPTION 'not an editor of this project' USING ERRCODE = '22023';
  END IF;

  -- El techo del delegante y quién puede cambiar una membresía ajena.
  RETURN public.grant_container_preset('project', p_project_id, p_user_id, p_preset);
END;
$function$;

REVOKE ALL ON FUNCTION public.set_project_editor(uuid, uuid, text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.set_project_editor(uuid, uuid, text) TO authenticated;
