-- 149 resto + velocidad de RLS (InitPlan en políticas calientes).
--
-- 1. Seguridad (149 resto): `update_workspace_person` y
--    `set_workspace_person_organization` exigen ahora
--    `private.workspace_person_readable_by_caller(p_workspace_id, p_person_id)`
--    antes de tocar la fila o comprobar colisiones de email (misma regla que
--    `create_workspace_person` en 20261114100000 y que `workspace_person_select`).
--    Un miembro sin Converses que conozca un `person_id` privado recibe 42501
--    sin modificar ni recibir la ficha. Firmas idénticas (cero sobrecargas).
--
-- 2. Velocidad de RLS (InitPlan, mismo patrón que ADR-160 en `conversation_select`
--    y `mailout_select` en 20261120230000): sustituye `has_permission(project_id, …)`
--    evaluado fila a fila por
--    `project_id = ANY ((SELECT public.accessible_project_ids(…))::uuid[])`
--    en las políticas SELECT calientes de Planificador, Hoy y Cuentas
--    (`bolo`, `invoice`, `payment`, `performance`, `date`, `line`, `cast_member`,
--    `commitment_person`, `schedule_slot`, `stay`, `travel_stage`, `travel_stop`,
--    `travel_ticket`, `roadsheet_late_notice`, `project_rider_version`) y en
--    `conversation_update`. Semántica equivalente: `private.model_has_permission`
--    ya exige membresía aceptada de workspace y proyecto vivo.
--
-- ADITIVA / COMPATIBLE según § 34: mismas firmas y políticas equivalentes.
-- Rollback: build/runbooks/rollback-20261202-person-rpc-readable-and-rls-initplan.sql.

-- ── 1 · update_workspace_person: exige poder leer el dossier ─────────────────
CREATE OR REPLACE FUNCTION public.update_workspace_person(
  p_workspace_id uuid,
  p_person_id    uuid,
  p_full_name    text,
  p_email        text DEFAULT NULL,
  p_phone        text DEFAULT NULL,
  p_title        text DEFAULT NULL
) RETURNS public.workspace_person
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
DECLARE
  v_full_name text := nullif(btrim(coalesce(p_full_name, '')), '');
  v_email     extensions.citext := nullif(btrim(coalesce(p_email, '')), '')::extensions.citext;
  v_phone     text := nullif(btrim(coalesce(p_phone, '')), '');
  v_title     text := nullif(btrim(coalesce(p_title, '')), '');
  v_row       public.workspace_person;
BEGIN
  IF public.current_user_id() IS NULL
     OR NOT private.can_write_workspace_person(p_workspace_id)
     OR NOT private.workspace_person_readable_by_caller(p_workspace_id, p_person_id) THEN
    RAISE EXCEPTION 'person not found' USING ERRCODE = '42501';
  END IF;
  IF v_full_name IS NULL OR length(v_full_name) > 200 THEN
    RAISE EXCEPTION 'full_name is required' USING ERRCODE = '22023';
  END IF;
  IF v_email IS NOT NULL AND v_email::text !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RAISE EXCEPTION 'email is not valid' USING ERRCODE = '22023';
  END IF;
  IF length(v_phone) > 60 OR length(v_title) > 200 THEN
    RAISE EXCEPTION 'phone or title is too long' USING ERRCODE = '22023';
  END IF;
  IF v_email IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.workspace_person wp
    WHERE wp.workspace_id = p_workspace_id AND wp.email = v_email
      AND wp.person_id <> p_person_id AND wp.deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'another person in this workspace has that email' USING ERRCODE = '23505';
  END IF;

  UPDATE public.workspace_person wp
  SET full_name = v_full_name, email = v_email, phone = v_phone, title = v_title
  WHERE wp.workspace_id = p_workspace_id AND wp.person_id = p_person_id AND wp.deleted_at IS NULL
  RETURNING * INTO v_row;
  IF v_row.person_id IS NULL THEN
    RAISE EXCEPTION 'person not found' USING ERRCODE = '42501';
  END IF;
  RETURN v_row;
END;
$function$;

-- ── 2 · set_workspace_person_organization: exige poder leer el dossier ───────
CREATE OR REPLACE FUNCTION public.set_workspace_person_organization(
  p_workspace_id    uuid,
  p_person_id       uuid,
  p_organization_id uuid
) RETURNS public.workspace_person
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_row public.workspace_person;
BEGIN
  IF public.current_user_id() IS NULL
     OR NOT private.can_write_workspace_person(p_workspace_id)
     OR NOT private.workspace_person_readable_by_caller(p_workspace_id, p_person_id) THEN
    RAISE EXCEPTION 'person not found' USING ERRCODE = '42501';
  END IF;
  IF p_organization_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.workspace_organization o
    WHERE o.id = p_organization_id AND o.workspace_id = p_workspace_id AND o.deleted_at IS NULL
      AND private.workspace_organization_readable_by_caller(p_workspace_id, o.id)
  ) THEN
    RAISE EXCEPTION 'organization not found' USING ERRCODE = '42501';
  END IF;

  UPDATE public.workspace_person wp
  SET organization_id = p_organization_id
  WHERE wp.workspace_id = p_workspace_id AND wp.person_id = p_person_id AND wp.deleted_at IS NULL
  RETURNING * INTO v_row;
  IF v_row.person_id IS NULL THEN
    RAISE EXCEPTION 'person not found' USING ERRCODE = '42501';
  END IF;
  RETURN v_row;
END;
$function$;

-- ── 3 · RLS InitPlan: calcular proyectos permitidos una vez por consulta ─────

ALTER POLICY bolo_select ON public.bolo
  USING (
    deleted_at IS NULL
    AND project_id = ANY ((SELECT public.accessible_project_ids('read:money'::text))::uuid[])
  );

ALTER POLICY invoice_select ON public.invoice
  USING (
    deleted_at IS NULL
    AND (
      (project_id IS NOT NULL AND project_id = ANY ((SELECT public.accessible_project_ids('read:money'::text))::uuid[]))
      OR (project_id IS NULL AND public.is_workspace_admin(workspace_id))
    )
  );

ALTER POLICY payment_select ON public.payment
  USING (
    deleted_at IS NULL
    AND (
      (invoice_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.invoice iv
        WHERE iv.id = payment.invoice_id
          AND (
            (iv.project_id IS NOT NULL AND iv.project_id = ANY ((SELECT public.accessible_project_ids('read:money'::text))::uuid[]))
            OR (iv.project_id IS NULL AND public.is_workspace_admin(iv.workspace_id))
          )
      ))
      OR (bolo_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.bolo b
        WHERE b.id = payment.bolo_id AND b.deleted_at IS NULL
          AND b.project_id = ANY ((SELECT public.accessible_project_ids('read:money'::text))::uuid[])
      ))
      OR (line_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.line l
        WHERE l.id = payment.line_id AND l.deleted_at IS NULL
          AND l.project_id = ANY ((SELECT public.accessible_project_ids('read:money'::text))::uuid[])
      ))
      OR (project_id IS NOT NULL AND project_id = ANY ((SELECT public.accessible_project_ids('read:money'::text))::uuid[]))
    )
  );

ALTER POLICY performance_select ON public.performance
  USING (
    deleted_at IS NULL
    AND (
      project_id = ANY ((SELECT public.accessible_project_ids('read:performance'::text))::uuid[])
      OR private.performance_readable_through_chain_by_caller(id)
    )
  );

ALTER POLICY date_select ON public.date
  USING (
    deleted_at IS NULL
    AND project_id = ANY ((SELECT public.accessible_project_ids('read:performance'::text))::uuid[])
  );

ALTER POLICY line_select ON public.line
  USING (
    deleted_at IS NULL
    AND (
      project_id = ANY ((SELECT public.accessible_project_ids('read:performance'::text))::uuid[])
      OR project_id = ANY ((SELECT public.accessible_project_ids('edit:project_meta'::text))::uuid[])
    )
  );

ALTER POLICY cast_member_select ON public.cast_member
  USING (
    deleted_at IS NULL
    AND project_id = ANY ((SELECT public.accessible_project_ids('read:performance'::text))::uuid[])
  );

ALTER POLICY commitment_person_select ON public.commitment_person
  USING (
    project_id = ANY ((SELECT public.accessible_project_ids('read:performance'::text))::uuid[])
    AND (
      (performance_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.performance p
        WHERE p.id = commitment_person.performance_id AND p.deleted_at IS NULL
      ))
      OR (date_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.date d
        WHERE d.id = commitment_person.date_id AND d.deleted_at IS NULL
      ))
    )
  );

ALTER POLICY schedule_slot_select ON public.schedule_slot
  USING (
    project_id = ANY ((SELECT public.accessible_project_ids('read:performance'::text))::uuid[])
    AND (
      (performance_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.performance p
        WHERE p.id = schedule_slot.performance_id AND p.deleted_at IS NULL
      ))
      OR (date_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.date d
        WHERE d.id = schedule_slot.date_id AND d.deleted_at IS NULL
      ))
    )
  );

ALTER POLICY stay_select ON public.stay
  USING (
    project_id = ANY ((SELECT public.accessible_project_ids('read:performance'::text))::uuid[])
  );

ALTER POLICY travel_stage_select ON public.travel_stage
  USING (
    project_id = ANY ((SELECT public.accessible_project_ids('read:performance'::text))::uuid[])
    AND EXISTS (
      SELECT 1 FROM public.date d
      WHERE d.id = travel_stage.date_id AND d.deleted_at IS NULL
    )
  );

ALTER POLICY travel_stop_select ON public.travel_stop
  USING (
    (stage_id IS NOT NULL
      AND project_id = ANY ((SELECT public.accessible_project_ids('read:performance'::text))::uuid[])
      AND EXISTS (SELECT 1 FROM public.date d WHERE d.id = travel_stop.date_id AND d.deleted_at IS NULL))
    OR (stage_id IS NULL AND performance_id IS NOT NULL
      AND project_id = ANY ((SELECT public.accessible_project_ids('read:performance'::text))::uuid[])
      AND EXISTS (SELECT 1 FROM public.performance p WHERE p.id = travel_stop.performance_id AND p.deleted_at IS NULL))
    OR (stage_id IS NULL AND performance_id IS NULL
      AND created_by = (SELECT public.current_user_id())
      AND public.is_workspace_internal_member(workspace_id))
  );

ALTER POLICY travel_ticket_select ON public.travel_ticket
  USING (
    project_id = ANY ((SELECT public.accessible_project_ids('read:performance'::text))::uuid[])
    AND EXISTS (SELECT 1 FROM public.date d WHERE d.id = travel_ticket.date_id AND d.deleted_at IS NULL)
    AND (
      project_id = ANY ((SELECT public.accessible_project_ids('edit:performance'::text))::uuid[])
      OR created_by = (SELECT public.current_user_id())
      OR (person_id IS NOT NULL AND person_id = private.my_person_id())
      OR private.goes_on_trip(date_id)
    )
  );

ALTER POLICY roadsheet_late_notice_select ON public.roadsheet_late_notice
  USING (
    project_id = ANY ((SELECT public.accessible_project_ids('read:performance'::text))::uuid[])
  );

ALTER POLICY project_rider_version_select ON public.project_rider_version
  USING (
    project_id = ANY ((SELECT public.accessible_project_ids('read:performance'::text))::uuid[])
  );

ALTER POLICY conversation_update ON public.conversation
  USING (
    deleted_at IS NULL
    AND project_id = ANY ((SELECT public.accessible_project_ids('edit:conversation'::text))::uuid[])
    AND (private_to IS NULL OR private_to = (SELECT public.current_user_id()))
  )
  WITH CHECK (
    project_id = ANY ((SELECT public.accessible_project_ids('edit:conversation'::text))::uuid[])
  );
