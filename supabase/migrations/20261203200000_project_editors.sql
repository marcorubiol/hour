-- 229 · Quién edita un espectáculo (ADR-334; Marco, 03-12: «la 1»).
--
-- Editan un espectáculo quienes tienen Coordinació o Direcció en él
-- (`edit:project_meta`, es decir `membership.can_edit_meta` en el nivel
-- proyecto) y el owner o admin del espacio, sin tope. El papel en la compañía
-- (`membership.roles`) y el rol `member` del espacio no dan poder sobre un
-- espectáculo (ADR-082, ADR-100 §4 y §6). Un invitado (`guest`) nunca edita
-- ni concede. Quien crea un espectáculo empieza con Direcció; el derecho lo da
-- o lo quita el admin o quien tiene Direcció en ese espectáculo (su techo
-- efectivo, no la etiqueta del paquete), y el último con Direcció no se baja.
--
-- Cierra las puertas que se lo saltaban:
--   1. `update_project`: pedía el rol del espacio (owner/admin/member); un
--      member sin membresía en el proyecto lo escribía a ciegas. Pasa a
--      `edit:project_meta`, la misma puerta que la política `project_update`
--      y el doc colaborativo (`lib/do/auth.ts`).
--   2. `create_line`: pedía el rol del espacio; pasa a lo mismo que su
--      política `line_insert` (`edit:performance` o `edit:project_meta`), con
--      un solo error para «no existe» y «sin permiso».
--   3. `create_project`: quien lo crea sin ser owner/admin queda con Direcció
--      (antes un member creaba un espectáculo que ni veía).
--   4. La capa de abajo: `grant_container_preset`, `revoke_membership` y
--      `set_membership_facet`, en el espectáculo y por debajo (línea, bolo,
--      función), con un paquete o una membresía que edita (o, en facetas,
--      Diners o Converses), piden poder dar el derecho en el espectáculo de la
--      cadena y no se lo dan a un `guest`; en el espectáculo y en la línea un
--      `guest` no da, no quita ni toca facetas (en su bolo, sí: ADR-142); el último con Direcció no se rebaja tampoco
--      por facetas; bajar de un paquete que edita borra los ajustes a mano que
--      den más (después de mirar el techo). `model_has_permission` y
--      `model_has_facet` no dan nada a un `guest` desde el espacio o el
--      espectáculo (el invitado de bolo lee por su bolo, ADR-142);
--      `create_workspace_invitation` y `accept_workspace_invitation` no dejan
--      entrar a un `guest` con Coordinació o Direcció; un `guest` no mueve
--      caducidades (`set_membership_expiry`).
--   5. Tareas y notas: `create_task`, `create_note`, `delete_task`,
--      `place_note` y las políticas `task_insert`, `task_update`, `note_insert` y `note_update`
--      exigen que cada ancla sea del mismo espacio y que quien escribe la vea
--      (`private.caller_sees_anchor`: espectáculo, línea, función también por
--      la cadena del bolo, fecha, conversación con la regla de
--      `conversation_select`, y persona con la de `workspace_person_select`
--      para un miembro interno). Un ancla borrada en blando sólo la pasa el
--      owner o admin, para editar o borrar lo que colgaba de ella.
--   6. `project`: sin INSERT, UPDATE, DELETE ni TRUNCATE directos para `authenticated`
--      y `anon` (la app crea y edita sólo por `create_project` y
--      `update_project`; un PATCH directo cambiaba `status` y `slug`).
--
-- Nuevo:
--   7. `project_editors(project)`: quién edita el espectáculo, si quien llama
--      puede editarlo y si puede dar o quitar el derecho, y (sólo a quien
--      puede) a quién se le puede dar.
--   8. `set_project_editor(project, user, preset)`: da Coordinació o Direcció,
--      o lo quita bajando a Equip (sigue viéndolo, sin los `override` que den
--      más que Equip), a un miembro del espacio; a un `guest` con fila sólo se
--      le quita.
--
-- ADITIVA según § 34: redefine funciones con su firma viva (sin sobrecargas),
-- añade funciones, endurece políticas y quita escrituras directas a `project`
-- que la app no usa. No borra datos ni quita membresías: quien hoy edita por
-- ser member deja de poder hasta que se le dé Coordinació. Antes de aplicar en
-- producción, la consulta de sólo lectura
-- `build/coordination/hoy-wow/permisos-antes-de-aplicar.sql` (fuera de git).
-- Orden: esta migración antes que el deploy del Worker.
--
-- Rollback: las definiciones de `update_project` (20261203100000),
-- `create_line` (20261110100000), `create_project` (20261011300000),
-- `create_task` y `delete_task` (20261022150000), `create_note`
-- (20261202110000), `grant_container_preset` y `revoke_membership`
-- (20261013200000), `model_has_permission` (20261013300000),
-- `create_workspace_invitation` (20261014200000), `model_has_facet`
-- (20261011100000), `set_membership_facet` (20261102180100),
-- `set_membership_expiry` y `accept_workspace_invitation` (20261022100000),
-- `place_note` (20261202110000); las políticas `task_insert`,
-- `task_update`, `note_insert` y `note_update` sin `caller_sees_anchor`;
-- GRANT INSERT, UPDATE, DELETE, TRUNCATE ON public.project TO authenticated, anon;
-- DROP FUNCTION public.set_project_editor(uuid, uuid, text),
-- public.project_editors(uuid), private.can_grant_project_editor(uuid, uuid),
-- private.other_project_director(uuid, uuid),
-- private.guard_last_project_director(uuid, uuid, uuid),
-- private.caller_sees_anchor(uuid, uuid, uuid, uuid, uuid, uuid, uuid).

-- ── 0 · ayudas ───────────────────────────────────────────────────────────────

-- ¿Es cada ancla de este espacio y la ve quien llama? Cada ancla nula vale.
-- La función también se ve por la cadena del bolo (performance_select); la
-- conversación, con la regla de `conversation_select` (privadas incluidas); la
-- persona, con la de `workspace_person_select` y sólo para un miembro interno
-- (un invitado no cuelga nada de una persona). Un ancla borrada en blando sólo
-- la pasa el owner o admin del espacio, para poder editar o borrar lo que
-- colgaba de ella; nunca un ancla de otro espacio.
CREATE OR REPLACE FUNCTION private.caller_sees_anchor(
  p_workspace_id uuid, p_project_id uuid, p_line_id uuid, p_performance_id uuid,
  p_date_id uuid, p_conversation_id uuid, p_person_id uuid
)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  WITH me AS (
    SELECT u.id AS uid,
           private.model_has_workspace_role(p_workspace_id, u.id, ARRAY['owner', 'admin']::public.membership_role[]) AS admin
    FROM (SELECT (SELECT public.current_user_id()) AS id) u
  )
  SELECT p_workspace_id IS NOT NULL AND me.uid IS NOT NULL
     AND (p_project_id IS NULL OR EXISTS (
           SELECT 1 FROM public.project p
           WHERE p.id = p_project_id AND p.workspace_id = p_workspace_id
             AND CASE WHEN p.deleted_at IS NULL
                      THEN private.model_can_access_project(p.id, me.uid)
                      ELSE me.admin END))
     AND (p_line_id IS NULL OR EXISTS (
           SELECT 1 FROM public.line l
           WHERE l.id = p_line_id AND l.workspace_id = p_workspace_id
             AND CASE WHEN l.deleted_at IS NULL
                      THEN private.model_can_access_project(l.project_id, me.uid)
                      ELSE me.admin END))
     AND (p_performance_id IS NULL OR EXISTS (
           SELECT 1 FROM public.performance f
           WHERE f.id = p_performance_id AND f.workspace_id = p_workspace_id
             AND CASE WHEN f.deleted_at IS NULL
                      THEN private.model_can_access_project(f.project_id, me.uid)
                           OR private.reads_performance_through_chain(f.id, me.uid)
                      ELSE me.admin END))
     AND (p_date_id IS NULL OR EXISTS (
           SELECT 1 FROM public."date" d
           WHERE d.id = p_date_id AND d.workspace_id = p_workspace_id
             AND CASE WHEN d.deleted_at IS NULL
                      THEN private.model_can_access_project(d.project_id, me.uid)
                      ELSE me.admin END))
     AND (p_conversation_id IS NULL OR EXISTS (
           SELECT 1 FROM public.conversation c
           WHERE c.id = p_conversation_id AND c.workspace_id = p_workspace_id
             AND (c.private_to IS NULL OR c.private_to = me.uid)
             AND CASE WHEN c.deleted_at IS NULL
                      THEN private.model_has_permission(c.project_id, 'read:conversation', me.uid)
                      ELSE me.admin END))
     AND (p_person_id IS NULL OR EXISTS (
           SELECT 1 FROM public.workspace_person wp
           WHERE wp.workspace_id = p_workspace_id AND wp.person_id = p_person_id
             AND CASE WHEN wp.deleted_at IS NULL
                      THEN private.model_has_workspace_role(p_workspace_id, me.uid,
                             ARRAY['owner', 'admin', 'member', 'viewer']::public.membership_role[])
                           AND ((p_workspace_id = ANY ((SELECT private.caller_conversation_workspaces())::uuid[])
                                 AND private.person_open_for_caller(p_workspace_id, p_person_id))
                                OR private.person_team_for_caller(p_workspace_id, p_person_id))
                      ELSE me.admin END))
  FROM me;
$function$;

REVOKE ALL ON FUNCTION private.caller_sees_anchor(uuid, uuid, uuid, uuid, uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.caller_sees_anchor(uuid, uuid, uuid, uuid, uuid, uuid, uuid) TO authenticated;

-- ¿Puede esta persona dar o quitar el derecho de editar este espectáculo?
-- Owner o admin del espacio, o quien tiene en él al menos lo que da Direcció
-- (el techo efectivo: una faceta rebajada lo quita aunque el paquete se llame
-- Direcció). Un invitado nunca.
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
      AND w.workspace_role <> 'guest'
      AND (w.workspace_role IN ('owner', 'admin')
           OR (EXISTS (
                 SELECT 1 FROM public.membership m
                 WHERE m.level = 'project' AND m.project_id = p.id AND m.user_id = p_user_id
                   AND m.accepted_at IS NOT NULL AND m.can_edit_meta)
               AND private.can_grant_preset('project', p.id, 'direccio', p_user_id)))
  );
$function$;

REVOKE ALL ON FUNCTION private.can_grant_project_editor(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- ¿Queda en el espectáculo otra persona con Direcció? Sólo cuentan los
-- miembros (`member`, `viewer`): el owner o admin lo edita por el espacio aunque
-- tenga fila, y un invitado no concede.
CREATE OR REPLACE FUNCTION private.other_project_director(p_project_id uuid, p_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.membership m
    JOIN public.membership w
      ON w.level = 'workspace' AND w.workspace_id = m.workspace_id AND w.user_id = m.user_id
     AND w.accepted_at IS NOT NULL AND w.workspace_role IN ('member', 'viewer')
    WHERE m.level = 'project' AND m.project_id = p_project_id
      AND m.user_id IS DISTINCT FROM p_user_id
      AND m.accepted_at IS NOT NULL AND m.can_edit_meta
      AND private.can_grant_project_editor(p_project_id, m.user_id)
  );
$function$;

REVOKE ALL ON FUNCTION private.other_project_director(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- El último con Direcció (sin ser admin) no se baja ni se quita: el
-- espectáculo quedaría sin nadie que lo lleve salvo el admin.
CREATE OR REPLACE FUNCTION private.guard_last_project_director(p_project_id uuid, p_target uuid, p_caller uuid)
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF p_target = p_caller
     AND NOT EXISTS (
       SELECT 1 FROM public.project p
       JOIN public.membership w
         ON w.level = 'workspace' AND w.workspace_id = p.workspace_id AND w.user_id = p_caller
        AND w.accepted_at IS NOT NULL AND w.workspace_role IN ('owner', 'admin')
       WHERE p.id = p_project_id)
     AND private.can_grant_project_editor(p_project_id, p_caller)
     AND NOT private.other_project_director(p_project_id, p_caller) THEN
    RAISE EXCEPTION 'the last Direcció of a project cannot step down' USING ERRCODE = '42501';
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION private.guard_last_project_director(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;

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

  -- 229 (ADR-334): Coordinació o Direcció en el espectáculo, u owner/admin del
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

  -- 229 (ADR-334): quien edita el espectáculo o sus funciones, como
  -- `line_insert`. «No existe» y «sin permiso», un solo error (sin oráculo).
  IF v_workspace_id IS NULL
     OR NOT (private.model_has_permission(p_project_id, 'edit:performance', v_caller)
             OR private.model_has_permission(p_project_id, 'edit:project_meta', v_caller)) THEN
    RAISE EXCEPTION 'project not found' USING ERRCODE = '42501';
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

  -- 229 (ADR-334): quien lo crea empieza con Direcció. Owner y admin ya lo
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

-- ── 4 · la capa de abajo: paquetes, membresías e invitaciones ────────────────

-- Un `guest` no edita desde una fila de proyecto aunque la tenga (p. ej. un
-- editor bajado a invitado): ni `edit:project_meta` ni `edit:performance`. El
-- invitado de un bolo no cambia: su acceso vive en la membresía de bolo, que
-- aquí no se mira (ADR-142), y en ese nivel no hay paquetes que editen.
CREATE OR REPLACE FUNCTION private.model_has_permission(p_project_id uuid, p_perm text, p_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT CASE
    WHEN p_perm = 'read:money'        THEN private.model_has_facet(p_project_id, 'diners',    'view', p_user_id)
    WHEN p_perm = 'edit:money'        THEN private.model_has_facet(p_project_id, 'diners',    'edit', p_user_id)
    WHEN p_perm = 'read:conversation' THEN private.model_has_facet(p_project_id, 'converses', 'view', p_user_id)
    WHEN p_perm = 'edit:conversation' THEN private.model_has_facet(p_project_id, 'converses', 'edit', p_user_id)
    WHEN p_perm IN ('read:performance', 'edit:performance', 'edit:project_meta') THEN
      p_user_id IS NOT NULL AND EXISTS (
        SELECT 1
        FROM public.project p
        JOIN public.membership w
          ON w.level = 'workspace'
         AND w.workspace_id = p.workspace_id
         AND w.user_id = p_user_id
         AND w.accepted_at IS NOT NULL
        WHERE p.id = p_project_id
          AND p.deleted_at IS NULL
          AND (
            w.workspace_role IN ('owner', 'admin')
            OR EXISTS (
              SELECT 1
              FROM public.membership m
              WHERE m.level = 'project'
                AND m.project_id = p.id
                AND m.user_id = p_user_id
                AND m.accepted_at IS NOT NULL
                AND CASE p_perm
                      WHEN 'read:performance'  THEN true
                      -- 229 (ADR-334): un invitado nunca edita el espectáculo
                      -- desde una fila de proyecto (sólo Coordinació y Direcció
                      -- editan en ese nivel, y no se dan a un invitado).
                      WHEN 'edit:performance'  THEN m.container_verb = 'edit' AND w.workspace_role <> 'guest'
                      WHEN 'edit:project_meta' THEN m.can_edit_meta AND w.workspace_role <> 'guest'
                    END
            )
          )
      )
    ELSE private.unknown_permission(p_perm)
  END;
$function$;

CREATE OR REPLACE FUNCTION public.grant_container_preset(p_level container_level, p_container_id uuid, p_user_id uuid, p_preset text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller       uuid := public.current_user_id();
  v_ws           uuid;
  v_id           uuid;
  v_role         public.membership_role;
  v_project      uuid;
  v_edits        boolean;
  v_target_edits boolean;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT c.workspace_id INTO v_ws
  FROM private.container_chain(p_level, p_container_id) c
  WHERE c.level = p_level;
  IF v_ws IS NULL THEN
    RAISE EXCEPTION 'container not found' USING ERRCODE = '42501';
  END IF;

  IF NOT private.can_grant_preset(p_level, p_container_id, p_preset, v_caller) THEN
    RAISE EXCEPTION 'you can only grant what you hold' USING ERRCODE = '42501';
  END IF;
  IF NOT private.model_has_workspace_role(v_ws, p_user_id) THEN
    RAISE EXCEPTION 'grantee is not a member of this workspace' USING ERRCODE = '42501';
  END IF;

  -- 229 (ADR-334): en un espectáculo o una línea, un invitado no da nada
  -- (aunque le quede una fila de editor); da, como mucho, en su bolo o su
  -- función. En el espectáculo y por debajo (línea, bolo, función), dar un
  -- paquete que edita o cambiar una membresía que edita lo hace sólo el admin
  -- o Direcció del espectáculo de la cadena; nunca a un invitado, y el último
  -- con Direcció no se baja. El invitado de un bolo sigue dando y quitando
  -- Mínim y Equip en su bolo (ADR-142 § 1 y § 7).
  IF p_level IN ('project', 'line')
     AND private.model_has_workspace_role(v_ws, v_caller, ARRAY['guest']::public.membership_role[]) THEN
    RAISE EXCEPTION 'a guest does not grant in a project' USING ERRCODE = '42501';
  END IF;
  IF p_level <> 'workspace' THEN
    SELECT c.id INTO v_project
    FROM private.container_chain(p_level, p_container_id) c WHERE c.level = 'project';
    v_edits := EXISTS (SELECT 1 FROM public.access_preset ap WHERE ap.key = p_preset AND ap.can_edit_meta);
    v_target_edits := EXISTS (
      SELECT 1 FROM public.membership m
      WHERE m.level = p_level AND m.user_id = p_user_id AND m.can_edit_meta
        AND private.membership_container_id(m) = p_container_id);
    IF v_edits OR v_target_edits THEN
      IF NOT private.can_grant_project_editor(v_project, v_caller) THEN
        RAISE EXCEPTION 'only an admin or Direcció of this project grants editing' USING ERRCODE = '42501';
      END IF;
      IF v_edits AND private.model_has_workspace_role(v_ws, p_user_id, ARRAY['guest']::public.membership_role[]) THEN
        RAISE EXCEPTION 'a guest does not edit a project' USING ERRCODE = '42501';
      END IF;
      IF p_level = 'project' AND p_preset <> 'direccio' THEN
        PERFORM private.guard_last_project_director(p_container_id, p_user_id, v_caller);
      END IF;
    END IF;
  END IF;

  -- En el espacio el paquete se traduce al rol (plan § 8.5): Direcció es admin
  -- (ADR-100 §4); cualquier otro quita admin. Sin facetas de espacio.
  IF p_level = 'workspace' THEN
    SELECT m.id, m.workspace_role INTO v_id, v_role
    FROM public.membership m
    WHERE m.level = 'workspace' AND m.workspace_id = v_ws AND m.user_id = p_user_id;
    IF v_role = 'owner' THEN
      RAISE EXCEPTION 'owner transfer is a separate operation' USING ERRCODE = '42501';
    END IF;
    UPDATE public.membership
    SET workspace_role = CASE
          WHEN p_preset = 'direccio' THEN 'admin'::public.membership_role
          WHEN workspace_role = 'admin' THEN 'member'::public.membership_role
          ELSE workspace_role
        END
    WHERE id = v_id;
    RETURN v_id;
  END IF;

  SELECT m.id INTO v_id FROM public.membership m
  WHERE m.level = p_level AND m.user_id = p_user_id
    AND private.membership_container_id(m) = p_container_id;

  IF v_id IS NULL THEN
    INSERT INTO public.membership (workspace_id, level, project_id, line_id, bolo_id, performance_id,
                                   user_id, container_verb, accepted_at, invited_by)
    VALUES (v_ws, p_level,
            CASE WHEN p_level = 'project' THEN p_container_id END,
            CASE WHEN p_level = 'line' THEN p_container_id END,
            CASE WHEN p_level = 'bolo' THEN p_container_id END,
            CASE WHEN p_level = 'performance' THEN p_container_id END,
            p_user_id,
            (SELECT ap.container_verb FROM public.access_preset ap WHERE ap.key = p_preset),
            now(), v_caller)
    RETURNING id INTO v_id;
  ELSIF NOT private.can_manage_membership(v_id, v_caller) THEN
    RAISE EXCEPTION 'you can only change what you could have granted' USING ERRCODE = '42501';
  ELSIF v_target_edits AND NOT v_edits THEN
    -- Dejar de editar es dejar de editar: fuera los ajustes a mano que den
    -- más que el paquete nuevo (después de mirar el techo de quien lo hace).
    DELETE FROM public.membership_facet mf
    WHERE mf.membership_id = v_id AND mf.source = 'override'
      AND NOT EXISTS (
        SELECT 1
        FROM public.access_preset_facet pf
        JOIN public.facet f ON f.key = pf.facet_key AND f.workspace_id IS NULL
        WHERE pf.preset_key = p_preset AND f.id = mf.facet_id
          AND (pf.verb = mf.verb OR pf.verb = 'edit'));
  END IF;

  PERFORM private.expand_preset(v_id, p_preset, v_caller);
  RETURN v_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.revoke_membership(p_membership_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller uuid := public.current_user_id();
  v_m      public.membership;
BEGIN
  SELECT * INTO v_m FROM public.membership WHERE id = p_membership_id;
  IF v_caller IS NULL OR v_m.id IS NULL OR NOT private.can_manage_membership(v_m.id, v_caller) THEN
    RAISE EXCEPTION 'membership not found' USING ERRCODE = '42501';
  END IF;
  IF v_m.level = 'workspace' THEN
    RAISE EXCEPTION 'a workspace membership is revoked with revoke_workspace_member' USING ERRCODE = '22023';
  END IF;
  -- 229 (ADR-334): quitar a quien edita un espectáculo, en él o por debajo,
  -- sólo el admin o Direcció del espectáculo de la cadena (un invitado no
  -- quita nada en un espectáculo ni en una línea); y el último con Direcció no
  -- se quita.
  IF v_m.can_edit_meta
     OR (v_m.level IN ('project', 'line')
         AND private.model_has_workspace_role(v_m.workspace_id, v_caller, ARRAY['guest']::public.membership_role[])) THEN
    IF NOT private.can_grant_project_editor(
         (SELECT c.id FROM private.container_chain(v_m.level, private.membership_container_id(v_m)) c
          WHERE c.level = 'project'), v_caller) THEN
      RAISE EXCEPTION 'membership not found' USING ERRCODE = '42501';
    END IF;
    IF v_m.level = 'project' THEN
      PERFORM private.guard_last_project_director(v_m.project_id, v_m.user_id, v_caller);
    END IF;
  END IF;
  DELETE FROM public.membership WHERE id = v_m.id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.create_workspace_invitation(p_workspace_id uuid, p_email text, p_role membership_role DEFAULT 'guest'::membership_role, p_project_id uuid DEFAULT NULL::uuid, p_project_role_code text DEFAULT NULL::text, p_expires_days integer DEFAULT 7, p_project_preset text DEFAULT NULL::text)
 RETURNS TABLE(id uuid, email text, role membership_role, project_id uuid, project_role_code text, expires_at timestamp with time zone, token text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
DECLARE
  v_caller uuid := (SELECT public.current_user_id());
  v_email text := lower(btrim(p_email));
  v_token text;
  v_invitation public.workspace_invitation%ROWTYPE;
BEGIN
  IF v_caller IS NULL OR NOT public.is_workspace_admin(p_workspace_id) THEN
    RAISE EXCEPTION 'workspace admin required' USING ERRCODE = '42501';
  END IF;
  IF v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
    RAISE EXCEPTION 'valid email required' USING ERRCODE = '22023';
  END IF;
  IF p_role = 'owner' THEN
    RAISE EXCEPTION 'owner transfer is a separate operation' USING ERRCODE = '22023';
  END IF;
  IF p_expires_days < 1 OR p_expires_days > 30 THEN
    RAISE EXCEPTION 'expiry must be between 1 and 30 days' USING ERRCODE = '22023';
  END IF;
  IF (p_project_id IS NULL) <> (p_project_role_code IS NULL) THEN
    RAISE EXCEPTION 'project and project role must be supplied together'
      USING ERRCODE = '22023';
  END IF;
  IF p_project_preset IS NOT NULL AND (
       p_project_id IS NULL
       OR NOT EXISTS (SELECT 1 FROM public.access_preset ap WHERE ap.key = p_project_preset)
     ) THEN
    RAISE EXCEPTION 'project preset needs a project and must exist' USING ERRCODE = '22023';
  END IF;
  -- 229 (ADR-334): un invitado no entra con Coordinació ni Direcció.
  IF p_role = 'guest' AND EXISTS (
    SELECT 1 FROM public.access_preset ap WHERE ap.key = p_project_preset AND ap.can_edit_meta
  ) THEN
    RAISE EXCEPTION 'a guest does not edit a project' USING ERRCODE = '22023';
  END IF;
  IF p_project_id IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM public.project p
    JOIN public.workspace_role wr
      ON wr.workspace_id = p.workspace_id
     AND wr.code = p_project_role_code
     AND wr.archived_at IS NULL
    WHERE p.id = p_project_id
      AND p.workspace_id = p_workspace_id
      AND p.deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'project role does not belong to this workspace'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.workspace_invitation wi
  SET revoked_at = now()
  WHERE wi.workspace_id = p_workspace_id
    AND lower(wi.email::text) = v_email
    AND wi.accepted_at IS NULL
    AND wi.revoked_at IS NULL;

  v_token := replace(replace(rtrim(encode(gen_random_bytes(32), 'base64'), '='), '+', '-'), '/', '_');
  INSERT INTO public.workspace_invitation (
    workspace_id, email, role, project_id, project_role_code, project_preset, token_hash,
    invited_by, expires_at
  ) VALUES (
    p_workspace_id, v_email, p_role, p_project_id, p_project_role_code,
    CASE WHEN p_project_id IS NOT NULL THEN coalesce(p_project_preset, 'minim') END,
    encode(digest(v_token, 'sha256'), 'hex'), v_caller,
    now() + make_interval(days => p_expires_days)
  )
  RETURNING * INTO v_invitation;

  RETURN QUERY SELECT
    v_invitation.id,
    v_invitation.email::text,
    v_invitation.role,
    v_invitation.project_id,
    v_invitation.project_role_code,
    v_invitation.expires_at,
    v_token;
END;
$function$;

-- Facetas: un invitado no las tiene por el espacio ni por el espectáculo.
CREATE OR REPLACE FUNCTION private.model_has_facet(p_project_id uuid, p_facet text, p_verb access_verb, p_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT p_user_id IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.project p
    JOIN public.membership w
      ON w.level = 'workspace'
     AND w.workspace_id = p.workspace_id
     AND w.user_id = p_user_id
     AND w.accepted_at IS NOT NULL
    WHERE p.id = p_project_id
      AND p.deleted_at IS NULL
      AND (
        w.workspace_role IN ('owner', 'admin')
        -- 229 (ADR-334): un invitado no tiene facetas por el espacio ni por el
        -- espectáculo (un editor bajado a invitado no conserva dinero ni
        -- conversaciones). El invitado de un bolo lee por su membresía de bolo
        -- (`model_has_facet_at`, ADR-142), que aquí no se mira.
        OR (w.workspace_role <> 'guest' AND EXISTS (
          SELECT 1
          FROM public.facet f
          JOIN public.membership m
            ON m.user_id = p_user_id
           AND m.accepted_at IS NOT NULL
           AND ((m.level = 'project' AND m.project_id = p.id)
             OR (m.level = 'workspace' AND m.workspace_id = p.workspace_id))
          JOIN public.membership_facet mf ON mf.membership_id = m.id AND mf.facet_id = f.id
          JOIN public.facet_level fl ON fl.facet_id = f.id AND fl.level = m.level
          WHERE f.key = p_facet
            AND (f.workspace_id IS NULL OR f.workspace_id = p.workspace_id)
            AND (mf.verb = 'edit' OR mf.verb = p_verb)
        ))
      )
  );
$function$;

-- Facetas a mano: las mismas reglas que los paquetes.
CREATE OR REPLACE FUNCTION public.set_membership_facet(p_membership_id uuid, p_facet_id uuid, p_verb access_verb DEFAULT NULL::access_verb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller  uuid := public.current_user_id();
  v_m       public.membership;
  v_project uuid;
  v_key     text;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_m FROM public.membership WHERE id = p_membership_id;
  IF v_m.id IS NULL OR NOT private.can_manage_membership(v_m.id, v_caller) THEN
    RAISE EXCEPTION 'membership not found' USING ERRCODE = '42501';
  END IF;
  IF v_m.level = 'workspace' AND NOT EXISTS (
    SELECT 1 FROM public.facet f WHERE f.id = p_facet_id AND f.workspace_id IS NULL AND f.key = 'audience'
  ) THEN
    RAISE EXCEPTION 'workspace-level facets are not decided yet' USING ERRCODE = '0A000';
  END IF;

  -- 229 (ADR-334): en un espectáculo o una línea un invitado no toca facetas
  -- (en su bolo o su función, sí, dentro de su techo). En el espectáculo y por
  -- debajo, tocar las de una membresía que edita, o dar o quitar Diners o
  -- Converses, lo hace sólo el admin o Direcció del espectáculo de la cadena.
  -- Y el último con Direcció no se rebaja ninguna faceta de su paquete.
  IF v_m.level <> 'workspace' THEN
    SELECT c.id INTO v_project
    FROM private.container_chain(v_m.level, private.membership_container_id(v_m)) c
    WHERE c.level = 'project';
    SELECT f.key INTO v_key FROM public.facet f WHERE f.id = p_facet_id;
    IF v_m.level IN ('project', 'line')
       AND private.model_has_workspace_role(v_m.workspace_id, v_caller, ARRAY['guest']::public.membership_role[]) THEN
      RAISE EXCEPTION 'a guest does not change facets in a project' USING ERRCODE = '42501';
    END IF;
    IF (v_m.can_edit_meta OR v_key IN ('diners', 'converses'))
       AND NOT private.can_grant_project_editor(v_project, v_caller) THEN
      RAISE EXCEPTION 'only an admin or Direcció of this project changes that' USING ERRCODE = '42501';
    END IF;
    IF v_m.level = 'project' AND p_verb IS DISTINCT FROM 'edit' AND EXISTS (
         SELECT 1 FROM public.access_preset_facet pf
         JOIN public.facet f ON f.key = pf.facet_key AND f.workspace_id IS NULL
         WHERE pf.preset_key = 'direccio' AND f.id = p_facet_id) THEN
      PERFORM private.guard_last_project_director(v_project, v_m.user_id, v_caller);
    END IF;
  END IF;

  IF p_verb IS NULL THEN
    DELETE FROM public.membership_facet
    WHERE membership_id = v_m.id AND facet_id = p_facet_id;
    RETURN;
  END IF;

  IF NOT private.model_has_facet_at(v_m.level, private.membership_container_id(v_m), p_facet_id, p_verb, v_caller) THEN
    RAISE EXCEPTION 'you can only grant what you hold' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.membership_facet (membership_id, facet_id, verb, source, granted_by)
  VALUES (v_m.id, p_facet_id, p_verb, 'override', v_caller)
  ON CONFLICT (membership_id, facet_id) DO UPDATE SET
    verb       = EXCLUDED.verb,
    source     = 'override',
    granted_by = EXCLUDED.granted_by;
END;
$function$;

-- Caducidades: un invitado no las mueve.
CREATE OR REPLACE FUNCTION public.set_membership_expiry(p_membership_id uuid, p_expires_at timestamp with time zone)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller uuid := (SELECT public.current_user_id());
  v_m      public.membership;
BEGIN
  SELECT * INTO v_m FROM public.membership WHERE id = p_membership_id;
  IF v_caller IS NULL OR v_m.id IS NULL OR NOT private.can_manage_membership(v_m.id, v_caller) THEN
    RAISE EXCEPTION 'membership not found' USING ERRCODE = '42501';
  END IF;
  -- 229 (ADR-334): un invitado no mueve ninguna caducidad, ni la suya ni la
  -- de otro invitado (aunque le quede una fila por encima del bolo).
  IF private.model_has_workspace_role(v_m.workspace_id, v_caller, ARRAY['guest']::public.membership_role[]) THEN
    RAISE EXCEPTION 'membership not found' USING ERRCODE = '42501';
  END IF;
  IF v_m.level <> 'bolo' THEN
    RAISE EXCEPTION 'only a bolo membership expires' USING ERRCODE = '22023';
  END IF;
  -- La fecha la mueve quien está por encima del bolo (proyecto o línea) o el
  -- admin; ser del espacio sin más no cuenta. can_manage_membership deja tocar una de bolo a quien tiene lo
  -- mismo en el bolo (Mínim con Mínim): sin esto, el técnico de una noche se
  -- quitaría la fecha, o dos invitados se la ampliarían el uno al otro.
  IF NOT EXISTS (
    SELECT 1 FROM private.chain_memberships('bolo', v_m.bolo_id, v_caller) c
    WHERE c.level IN ('project', 'line')
       OR (c.level = 'workspace' AND c.workspace_role IN ('owner', 'admin'))
  ) THEN
    RAISE EXCEPTION 'membership not found' USING ERRCODE = '42501';
  END IF;
  UPDATE public.membership
  SET expires_at = p_expires_at, expires_with_bolo = false
  WHERE id = v_m.id;
END;
$function$;

-- Invitaciones: quien queda como invitado no entra editando.
CREATE OR REPLACE FUNCTION public.accept_workspace_invitation(p_token text)
 RETURNS TABLE(workspace_id uuid, workspace_slug text, workspace_name text, role membership_role)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
#variable_conflict use_column
DECLARE
  v_caller uuid := (SELECT public.current_user_id());
  v_invitation public.workspace_invitation%ROWTYPE;
  v_workspace public.workspace%ROWTYPE;
  v_accepted timestamptz;
  v_project_membership uuid;
  v_bolo_membership public.membership%ROWTYPE;
  v_bolo_membership_id uuid;
BEGIN
  SELECT wi.* INTO v_invitation
  FROM public.workspace_invitation wi
  JOIN auth.users au  -- auth-directo: la invitación se casa con el correo confirmado de la cuenta, que sólo vive ahí
    ON au.id = v_caller
   AND au.email_confirmed_at IS NOT NULL
   AND lower(au.email::text) = lower(wi.email::text)
  WHERE wi.token_hash = encode(digest(p_token, 'sha256'), 'hex')
    AND wi.accepted_at IS NULL
    AND wi.revoked_at IS NULL
    AND wi.expires_at > now()
  FOR UPDATE;

  IF v_invitation.id IS NULL THEN
    RAISE EXCEPTION 'invitation unavailable' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_workspace
  FROM public.workspace w
  WHERE w.id = v_invitation.workspace_id AND w.deleted_at IS NULL;
  IF v_workspace.id IS NULL THEN
    RAISE EXCEPTION 'invitation unavailable' USING ERRCODE = '42501';
  END IF;

  IF v_invitation.bolo_id IS NOT NULL AND (
       NOT EXISTS (SELECT 1 FROM public.bolo b WHERE b.id = v_invitation.bolo_id AND b.deleted_at IS NULL)
       OR NOT private.can_grant_preset('bolo', v_invitation.bolo_id, v_invitation.bolo_preset,
                                       v_invitation.invited_by)
     ) THEN
    RAISE EXCEPTION 'invitation unavailable' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.membership AS m (
    workspace_id, level, user_id, workspace_role, accepted_at, invited_by
  ) VALUES (
    v_invitation.workspace_id, 'workspace', v_caller, v_invitation.role, now(),
    v_invitation.invited_by
  )
  ON CONFLICT (workspace_id, user_id) WHERE level = 'workspace' DO UPDATE
  SET workspace_role = CASE
        WHEN m.accepted_at IS NULL THEN EXCLUDED.workspace_role
        ELSE m.workspace_role
      END,
      accepted_at = coalesce(m.accepted_at, EXCLUDED.accepted_at),
      invited_by = coalesce(m.invited_by, EXCLUDED.invited_by)
  RETURNING m.accepted_at INTO v_accepted;

  -- 229 (ADR-334): quien queda como invitado (lo era ya, o lo invitan así) no
  -- entra con Coordinació ni Direcció.
  IF v_invitation.project_id IS NOT NULL
     AND private.model_has_workspace_role(v_invitation.workspace_id, v_caller, ARRAY['guest']::public.membership_role[])
     AND EXISTS (SELECT 1 FROM public.access_preset ap
                 WHERE ap.key = coalesce(v_invitation.project_preset, 'minim') AND ap.can_edit_meta) THEN
    RAISE EXCEPTION 'a guest does not edit a project' USING ERRCODE = '42501';
  END IF;

  UPDATE public.membership m
  SET accepted_at = v_accepted
  WHERE m.workspace_id = v_invitation.workspace_id
    AND m.user_id = v_caller
    AND m.level <> 'workspace'
    AND m.accepted_at IS NULL;

  IF v_invitation.project_id IS NOT NULL THEN
    SELECT m.id INTO v_project_membership
    FROM public.membership m
    WHERE m.level = 'project' AND m.project_id = v_invitation.project_id AND m.user_id = v_caller;

    IF v_project_membership IS NULL THEN
      INSERT INTO public.membership (
        workspace_id, level, project_id, user_id, roles, container_verb, accepted_at, invited_by
      ) VALUES (
        v_invitation.workspace_id, 'project', v_invitation.project_id, v_caller,
        ARRAY[v_invitation.project_role_code]::text[],
        (SELECT ap.container_verb FROM public.access_preset ap
         WHERE ap.key = coalesce(v_invitation.project_preset, 'minim')),
        v_accepted, v_invitation.invited_by
      )
      RETURNING id INTO v_project_membership;
      PERFORM private.expand_preset(v_project_membership,
                                    coalesce(v_invitation.project_preset, 'minim'),
                                    v_invitation.invited_by);
    ELSE
      UPDATE public.membership m
      SET roles = (
            SELECT array_agg(DISTINCT role_code ORDER BY role_code)
            FROM unnest(m.roles || ARRAY[v_invitation.project_role_code]::text[]) AS role_code
          )
      WHERE m.id = v_project_membership;
    END IF;
  END IF;

  -- Invitación de bolo (20261022100000): membresía de bolo con su paquete, que
  -- caduca con el bolo. Si ya la tenía y sigue viva, no se toca (ni se rebaja
  -- ni se le pone fecha); si había caducado, vuelve con este paquete.
  IF v_invitation.bolo_id IS NOT NULL THEN
    SELECT m.* INTO v_bolo_membership
    FROM public.membership m
    WHERE m.level = 'bolo' AND m.bolo_id = v_invitation.bolo_id AND m.user_id = v_caller;

    IF v_bolo_membership.id IS NULL THEN
      INSERT INTO public.membership (
        workspace_id, level, bolo_id, user_id, container_verb, accepted_at, invited_by, expires_with_bolo
      ) VALUES (
        v_invitation.workspace_id, 'bolo', v_invitation.bolo_id, v_caller,
        (SELECT ap.container_verb FROM public.access_preset ap WHERE ap.key = v_invitation.bolo_preset),
        v_accepted, v_invitation.invited_by, true
      )
      RETURNING id INTO v_bolo_membership_id;
      PERFORM private.expand_preset(v_bolo_membership_id, v_invitation.bolo_preset, v_invitation.invited_by);
    ELSIF coalesce(private.membership_ends_at(v_bolo_membership) <= now(), false) THEN
      UPDATE public.membership m
      SET expires_at = NULL, expires_with_bolo = true, accepted_at = v_accepted
      WHERE m.id = v_bolo_membership.id;
      PERFORM private.expand_preset(v_bolo_membership.id, v_invitation.bolo_preset, v_invitation.invited_by);
    END IF;
  END IF;

  -- ADR-107: la invitación salió de una ficha. La cuenta pasa a ser esa
  -- persona solo si aún no es ninguna y nadie más la ha reclamado: no se
  -- reescribe el person_id de ninguna fila. Si la cuenta ya es otra persona,
  -- la invitación se acepta igual y el dossier queda sin enlazar.
  IF v_invitation.person_id IS NOT NULL THEN
    UPDATE public.user_profile up
    SET person_id = v_invitation.person_id
    WHERE up.user_id = v_caller
      AND up.person_id IS NULL
      AND EXISTS (
        SELECT 1 FROM public.workspace_person wp
        WHERE wp.workspace_id = v_invitation.workspace_id
          AND wp.person_id = v_invitation.person_id
          AND wp.deleted_at IS NULL
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.user_profile other
        WHERE other.person_id = v_invitation.person_id
      );
  END IF;

  UPDATE public.workspace_invitation
  SET accepted_at = now(), accepted_by = v_caller
  WHERE id = v_invitation.id;

  RETURN QUERY SELECT
    v_workspace.id,
    v_workspace.slug,
    v_workspace.name,
    (
      SELECT m.workspace_role
      FROM public.membership m
      WHERE m.level = 'workspace' AND m.workspace_id = v_workspace.id AND m.user_id = v_caller
    );
END;
$function$;

-- ── 5 · tareas y notas: sólo de lo que quien escribe ve, y de su espacio ────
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
  -- 229 (ADR-334): y nadie cuelga una tarea de lo que no ve.
  IF v_workspace_id IS NULL OR NOT public.is_workspace_internal_member(v_workspace_id)
     OR NOT private.caller_sees_anchor(v_workspace_id, p_project_id, p_line_id, p_performance_id,
                                       NULL, p_conversation_id, NULL) THEN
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

  -- 229 (ADR-334): nadie cuelga una nota de lo que no ve.
  IF v_workspace_id IS NULL OR NOT public.is_workspace_member(v_workspace_id)
     OR NOT private.caller_sees_anchor(v_workspace_id, p_project_id, p_line_id, p_performance_id,
                                       p_date_id, NULL, p_person_id) THEN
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

CREATE OR REPLACE FUNCTION public.delete_task(p_task_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller uuid := public.current_user_id();
  v_task   public.task;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_task
  FROM public.task
  WHERE id = p_task_id AND deleted_at IS NULL;

  -- 20261022150000: un guest no borra tareas.
  -- 229 (ADR-334): ni nadie la de lo que no ve.
  IF v_task.id IS NULL OR NOT public.is_workspace_internal_member(v_task.workspace_id)
     OR NOT private.caller_sees_anchor(v_task.workspace_id, v_task.project_id, v_task.line_id,
                                       v_task.performance_id, NULL, v_task.conversation_id, NULL) THEN
    -- Not-found and no-membership collapse (no existence oracle).
    RAISE EXCEPTION 'task not found' USING ERRCODE = '42501';
  END IF;

  UPDATE public.task SET deleted_at = now()
  WHERE id = p_task_id AND deleted_at IS NULL;
END;
$function$;

-- Mover una nota de día: sólo si su autor aún ve su ancla.
CREATE OR REPLACE FUNCTION public.place_note(p_note_id uuid, p_on_day date)
 RETURNS note
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller uuid := public.current_user_id();
  v_note   public.note;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_on_day IS NULL THEN
    RAISE EXCEPTION 'on_day is required' USING ERRCODE = '22023';
  END IF;

  UPDATE public.note
  SET on_day = p_on_day
  WHERE id = p_note_id
    AND author_id = v_caller
    AND deleted_at IS NULL
    AND public.is_workspace_member(workspace_id)
    -- 229 (ADR-334): sólo una nota de lo que su autor aún ve.
    AND private.caller_sees_anchor(workspace_id, project_id, line_id, performance_id, date_id, NULL, person_id)
  RETURNING * INTO v_note;

  IF v_note.id IS NULL THEN
    RAISE EXCEPTION 'note not found' USING ERRCODE = '42501';
  END IF;

  RETURN v_note;
END;
$function$;

-- La otra puerta: INSERT y UPDATE directos por PostgREST.
DROP POLICY IF EXISTS task_insert ON public.task;
CREATE POLICY task_insert ON public.task FOR INSERT TO authenticated
  WITH CHECK (
    workspace_id = public.current_workspace_id()
    AND public.is_workspace_internal_member(workspace_id)
    AND created_by = (SELECT public.current_user_id())
    AND private.caller_sees_anchor(workspace_id, project_id, line_id, performance_id, NULL, conversation_id, NULL)
  );

DROP POLICY IF EXISTS task_update ON public.task;
CREATE POLICY task_update ON public.task FOR UPDATE TO authenticated
  USING (
    deleted_at IS NULL
    AND public.is_workspace_internal_member(workspace_id)
    AND private.caller_sees_anchor(workspace_id, project_id, line_id, performance_id, NULL, conversation_id, NULL)
  )
  WITH CHECK (
    public.is_workspace_internal_member(workspace_id)
    AND private.caller_sees_anchor(workspace_id, project_id, line_id, performance_id, NULL, conversation_id, NULL)
  );

DROP POLICY IF EXISTS note_insert ON public.note;
CREATE POLICY note_insert ON public.note FOR INSERT TO authenticated
  WITH CHECK (
    workspace_id = public.current_workspace_id()
    AND public.is_workspace_member(workspace_id)
    AND author_id = (SELECT public.current_user_id())
    AND private.caller_sees_anchor(workspace_id, project_id, line_id, performance_id, date_id, NULL, person_id)
  );

DROP POLICY IF EXISTS note_update ON public.note;
CREATE POLICY note_update ON public.note FOR UPDATE TO authenticated
  USING (
    deleted_at IS NULL
    AND author_id = (SELECT public.current_user_id())
    AND public.is_workspace_member(workspace_id)
  )
  WITH CHECK (
    author_id = (SELECT public.current_user_id())
    AND public.is_workspace_member(workspace_id)
    AND private.caller_sees_anchor(workspace_id, project_id, line_id, performance_id, date_id, NULL, person_id)
  );

-- ── 6 · project_editors: quién edita, y si quien mira puede ──────────────────
CREATE OR REPLACE FUNCTION public.project_editors(p_project_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller       uuid := public.current_user_id();
  v_ws           uuid;
  v_can_grant    boolean;
  v_caller_admin boolean;
  v_last_me      boolean;
  v_editors      jsonb;
  v_candidates   jsonb;
BEGIN
  SELECT p.workspace_id INTO v_ws
  FROM public.project p WHERE p.id = p_project_id AND p.deleted_at IS NULL;
  IF v_caller IS NULL OR v_ws IS NULL
     OR NOT private.model_can_access_project(p_project_id, v_caller) THEN
    RAISE EXCEPTION 'project not found' USING ERRCODE = '42501';
  END IF;

  v_can_grant := private.can_grant_project_editor(p_project_id, v_caller);
  v_caller_admin := private.model_has_workspace_role(v_ws, v_caller, ARRAY['owner', 'admin']::public.membership_role[]);
  -- El último con Direcció no se puede quitar a sí mismo.
  v_last_me := v_can_grant AND NOT v_caller_admin
               AND NOT private.other_project_director(p_project_id, v_caller);

  -- Cada miembro del espacio con lo que tiene en este espectáculo: los que lo
  -- editan (y un invitado con fila de editor, para poder quitársela), y (sólo
  -- a quien puede dar el derecho) a quién se le puede dar.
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
      -- Lo que de verdad puede: un invitado con fila no edita; da permiso quien
      -- tiene el techo de Direcció.
      'edits', e.is_admin OR e.workspace_role <> 'guest',
      'grants', e.is_admin OR private.can_grant_project_editor(p_project_id, e.user_id),
      'is_me', e.user_id = v_caller,
      'can_remove', v_can_grant AND NOT e.is_admin
                    AND NOT (e.user_id = v_caller AND v_last_me)
                    AND private.can_manage_membership(e.membership_id, v_caller)
    ) ORDER BY e.is_admin DESC, coalesce(e.preset = 'direccio', false) DESC, e.name NULLS LAST, e.user_id)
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

-- ── 7 · set_project_editor: dar o quitar el derecho ──────────────────────────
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
  v_row    uuid;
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
  IF v_role IS NULL THEN
    RAISE EXCEPTION 'grantee is not a member of this workspace' USING ERRCODE = '42501';
  END IF;
  -- Un invitado nunca edita el espectáculo; si tiene fila de editor (lo
  -- bajaron a invitado), sólo se le quita.
  IF v_role = 'guest' AND p_preset <> 'equip' THEN
    RAISE EXCEPTION 'a guest does not edit a project' USING ERRCODE = '42501';
  END IF;
  IF v_role IN ('owner', 'admin') THEN
    RAISE EXCEPTION 'an owner or admin already edits every project' USING ERRCODE = '22023';
  END IF;

  SELECT m.id INTO v_row
  FROM public.membership m
  WHERE m.level = 'project' AND m.project_id = p_project_id AND m.user_id = p_user_id
    AND m.can_edit_meta;
  IF p_preset = 'equip' THEN
    IF v_row IS NULL THEN
      RAISE EXCEPTION 'not an editor of this project' USING ERRCODE = '22023';
    END IF;
    -- Quitar es quitar: `grant_container_preset` borra los ajustes a mano que
    -- den más que Equip, después de mirar el techo de quien lo hace.
  END IF;

  -- El techo del delegante y quién puede cambiar una membresía ajena.
  RETURN public.grant_container_preset('project', p_project_id, p_user_id, p_preset);
END;
$function$;

REVOKE ALL ON FUNCTION public.set_project_editor(uuid, uuid, text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.set_project_editor(uuid, uuid, text) TO authenticated;

-- ── 8 · project: sin escrituras directas ─────────────────────────────────────
-- La app crea por `create_project` y edita por `update_project` (SECURITY
-- DEFINER); el Worker de colaboración escribe `notes` con la service role. El
-- UPDATE directo de PostgREST dejaba a Coordinació cambiar `status` y `slug`,
-- que `update_project` excluye a propósito, y el INSERT directo creaba un
-- espectáculo sin Direcció para quien lo crea. Las políticas `project_insert`
-- y `project_update` quedan sin puerta que guardar. TRUNCATE, tampoco.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.project FROM authenticated, anon;
