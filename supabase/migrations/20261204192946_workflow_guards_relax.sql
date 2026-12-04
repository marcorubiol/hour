-- Relajar guardas rígidas de flujo operativo (04-12):
--   1. `public.set_commitment_person`: quien está en el reparto explícito de una
--      función puede responder «no voy» (`not_going`) a una convocatoria de Hoy
--      (ADR-235) sin borrarse del elenco permanente del espectáculo (`peopleOf`
--      conserva el reparto y expone `withdrawnIds`).
--   2. `private.roadsheet_person_role`: quien se apunta a una función con
--      «+ Voy» (`commitment_person.state = 'going'`) entra en el equipo de la
--      hoja (`tech_manager` si edita el espectáculo, `performer` si solo lo lee)
--      cuando no figura ya en `crew_assignment` ni reparto, para poder ser
--      «A quién llama la sala» y recibir enlace personal sin elevar permisos.
--   3. Noche operativa (`00:00–05:59` de `performed_at + 1`) en `late_state`,
--      `report_late`, `withdraw_roadsheet_late`, `get_public_roadsheet`,
--      `report_roadsheet_late`, `withdraw_public_roadsheet_late` y
--      `trip_departure` (además de viajes de varios días y excluir `load_in`
--      como hito de quien va como `performer`).
--
-- Todas las firmas copiadas literalmente de `pg_get_functiondef` sobre la base
-- reconstruida para evitar sobrecargas en PostgREST (300).

-- ── 1 · set_commitment_person ────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.set_commitment_person(p_target_table text, p_target_id uuid, p_person_id uuid, p_state commitment_state)
 RETURNS SETOF commitment_person
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_workspace_id uuid;
  v_project_id   uuid;
  v_self         boolean;
BEGIN
  IF public.current_user_id() IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  IF p_person_id IS NULL THEN
    RAISE EXCEPTION 'person_id cannot be null' USING ERRCODE = '22023';
  END IF;

  IF p_target_table = 'performance' THEN
    SELECT p.workspace_id, p.project_id INTO v_workspace_id, v_project_id
    FROM public.performance p
    WHERE p.id = p_target_id AND p.deleted_at IS NULL
    FOR UPDATE;
  ELSIF p_target_table = 'date' THEN
    SELECT d.workspace_id, d.project_id INTO v_workspace_id, v_project_id
    FROM public.date d
    WHERE d.id = p_target_id AND d.deleted_at IS NULL
    FOR UPDATE;
  ELSE
    RAISE EXCEPTION 'target_table must be performance or date' USING ERRCODE = '22023';
  END IF;

  IF v_project_id IS NULL THEN
    RAISE EXCEPTION '% % not found', p_target_table, p_target_id USING ERRCODE = '42501';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.user_profile up
    WHERE up.user_id = public.current_user_id() AND up.person_id = p_person_id
  ) INTO v_self;

  IF NOT public.has_permission(
    v_project_id, CASE WHEN v_self THEN 'read:performance' ELSE 'edit:performance' END
  ) THEN
    RAISE EXCEPTION '% % not found', p_target_table, p_target_id USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.workspace_person wp
    WHERE wp.workspace_id = v_workspace_id AND wp.person_id = p_person_id
      AND wp.deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'person is not in this workspace' USING ERRCODE = '22023';
  END IF;

  IF p_state IS NULL THEN
    DELETE FROM public.commitment_person c
    WHERE c.person_id = p_person_id
      AND ((p_target_table = 'performance' AND c.performance_id = p_target_id)
        OR (p_target_table = 'date' AND c.date_id = p_target_id));
    RETURN;
  END IF;

  IF p_target_table = 'performance' THEN
    RETURN QUERY
    INSERT INTO public.commitment_person AS c
      (workspace_id, project_id, performance_id, person_id, state, set_by)
    VALUES (v_workspace_id, v_project_id, p_target_id, p_person_id, p_state, public.current_user_id())
    ON CONFLICT (performance_id, person_id)
      DO UPDATE SET state = EXCLUDED.state, set_by = EXCLUDED.set_by
    RETURNING c.*;
  ELSE
    RETURN QUERY
    INSERT INTO public.commitment_person AS c
      (workspace_id, project_id, date_id, person_id, state, set_by)
    VALUES (v_workspace_id, v_project_id, p_target_id, p_person_id, p_state, public.current_user_id())
    ON CONFLICT (date_id, person_id)
      DO UPDATE SET state = EXCLUDED.state, set_by = EXCLUDED.set_by
    RETURNING c.*;
  END IF;
END;
$function$;

-- ── 2 · private.roadsheet_person_role ────────────────────────────────────────
CREATE OR REPLACE FUNCTION private.roadsheet_person_role(p_performance_id uuid, p_person_id uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT CASE
    WHEN EXISTS (
      SELECT 1 FROM public.crew_assignment ca
      WHERE ca.performance_id = p_performance_id AND ca.person_id = p_person_id AND ca.deleted_at IS NULL)
      THEN 'tech_manager'
    WHEN EXISTS (
      SELECT 1 FROM public.cast_override co
      WHERE co.performance_id = p_performance_id AND co.person_id = p_person_id AND co.deleted_at IS NULL)
      OR EXISTS (
      SELECT 1
      FROM public.performance pf
      JOIN public.cast_member cm ON cm.project_id = pf.project_id AND cm.deleted_at IS NULL
      WHERE pf.id = p_performance_id AND cm.person_id = p_person_id
        AND NOT EXISTS (
          SELECT 1 FROM public.cast_override co
          WHERE co.performance_id = pf.id AND co.deleted_at IS NULL AND co.replaces_person_id = cm.person_id))
      THEN 'performer'
    WHEN EXISTS (
      SELECT 1 FROM public.commitment_person cp
      WHERE cp.performance_id = p_performance_id AND cp.person_id = p_person_id AND cp.state = 'going')
      THEN CASE
        WHEN EXISTS (
          SELECT 1 FROM public.performance pf
          JOIN public.user_profile up ON up.person_id = p_person_id
          WHERE pf.id = p_performance_id
            AND public.has_permission_for_user(pf.project_id, 'edit:performance', up.user_id)
        ) THEN 'tech_manager'
        ELSE 'performer'
      END
  END;
$function$;

-- ── 3 · «Llego tarde» tras medianoche (noche operativa hasta las 6h) ─────────
CREATE OR REPLACE FUNCTION public.late_state(p_performance_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller uuid := public.current_user_id();
  v_perf   public.performance;
  v_person uuid;
  v_tz     text;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_perf FROM public.performance WHERE id = p_performance_id AND deleted_at IS NULL;
  IF v_perf.id IS NULL OR NOT public.has_permission(v_perf.project_id, 'read:performance') THEN
    RETURN NULL;
  END IF;
  SELECT person_id INTO v_person FROM public.user_profile WHERE user_id = v_caller;
  v_tz := private.performance_timezone(v_perf.id);

  RETURN private.late_app_context(v_perf, v_caller) || jsonb_build_object(
    'open', ((now() AT TIME ZONE v_tz)::date = v_perf.performed_at
             OR ((now() - interval '6 hours') AT TIME ZONE v_tz)::date = v_perf.performed_at)
            AND (private.roadsheet_person_role(v_perf.id, v_person) IS NOT NULL
                 OR EXISTS (SELECT 1 FROM public.commitment_person cp
                            WHERE cp.performance_id = v_perf.id AND cp.person_id = v_person AND cp.state = 'going')
                 OR public.has_permission(v_perf.project_id, 'edit:performance')),
    'last', (
      SELECT jsonb_build_object(
        'id', n.id, 'created_at', n.created_at, 'minutes', n.minutes, 'note', n.note,
        'milestone', CASE WHEN n.milestone_at IS NULL THEN NULL ELSE jsonb_build_object(
          'kind', n.milestone_kind, 'label', n.milestone_label, 'at', n.milestone_at) END,
        'seen_at', n.seen_at,
        'seen_by', (SELECT nullif(btrim(up.full_name), '') FROM public.user_profile up WHERE up.user_id = n.seen_by))
      FROM public.roadsheet_late_notice n
      WHERE n.performance_id = v_perf.id AND n.reporter_id = v_caller
        AND n.withdrawn_at IS NULL
        AND ((n.created_at AT TIME ZONE v_tz)::date = (now() AT TIME ZONE v_tz)::date
             OR ((n.created_at - interval '6 hours') AT TIME ZONE v_tz)::date = ((now() - interval '6 hours') AT TIME ZONE v_tz)::date)
      ORDER BY n.created_at DESC, n.id DESC
      LIMIT 1));
END;
$function$;

CREATE OR REPLACE FUNCTION public.report_late(p_performance_id uuid, p_minutes integer DEFAULT NULL::integer, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller uuid := public.current_user_id();
  v_perf   public.performance;
  v_person uuid;
  v_name   text;
  v_tz     text;
  v_note   text := nullif(btrim(coalesce(p_note, '')), '');
  v_slot   public.schedule_slot;
  v_notice public.roadsheet_late_notice;
  v_body   text;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_perf FROM public.performance WHERE id = p_performance_id AND deleted_at IS NULL FOR UPDATE;
  IF v_perf.id IS NULL OR NOT public.has_permission(v_perf.project_id, 'read:performance') THEN
    RAISE EXCEPTION 'performance not found' USING ERRCODE = '42501';
  END IF;
  SELECT up.person_id, nullif(btrim(up.full_name), '') INTO v_person, v_name FROM public.user_profile up WHERE up.user_id = v_caller;
  IF NOT (private.roadsheet_person_role(v_perf.id, v_person) IS NOT NULL
          OR EXISTS (SELECT 1 FROM public.commitment_person cp
                     WHERE cp.performance_id = v_perf.id AND cp.person_id = v_person AND cp.state = 'going')
          OR public.has_permission(v_perf.project_id, 'edit:performance')) THEN
    RAISE EXCEPTION 'only who goes or produces' USING ERRCODE = '42501';
  END IF;

  v_tz := private.performance_timezone(v_perf.id);
  IF (now() AT TIME ZONE v_tz)::date <> v_perf.performed_at
     AND ((now() - interval '6 hours') AT TIME ZONE v_tz)::date <> v_perf.performed_at THEN
    RAISE EXCEPTION 'only on the day of the performance' USING ERRCODE = '22023';
  END IF;
  IF p_minutes IS NOT NULL AND p_minutes NOT IN (10, 20, 30, 45) THEN
    RAISE EXCEPTION 'minutes must be 10, 20, 30 or 45' USING ERRCODE = '22023';
  END IF;
  IF v_note IS NOT NULL AND length(v_note) > 280 THEN
    RAISE EXCEPTION 'the note is 280 characters at most' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(*) FROM public.roadsheet_late_notice n
      WHERE n.reporter_id = v_caller AND n.performance_id = v_perf.id AND n.created_at > now() - interval '1 hour') >= 3 THEN
    RAISE EXCEPTION 'too many notices' USING ERRCODE = '53400';
  END IF;

  SELECT * INTO v_slot FROM public.schedule_slot s
  WHERE s.performance_id = v_perf.id
    AND s.at > now()
    AND (public.has_permission(v_perf.project_id, 'edit:performance')
         OR coalesce(private.roadsheet_person_role(v_perf.id, v_person), '') <> 'performer'
         OR coalesce(s.kind, '') <> 'load_in')
  ORDER BY s.at, s.sort LIMIT 1;

  INSERT INTO public.roadsheet_late_notice (
    workspace_id, project_id, performance_id, share_id, reporter_id, source, person_id, person_name, person_role,
    minutes, note, milestone_slot_id, milestone_kind, milestone_label, milestone_at)
  VALUES (
    v_perf.workspace_id, v_perf.project_id, v_perf.id, NULL, v_caller, 'app', v_person,
    coalesce(private.roadsheet_person_name(v_perf.workspace_id, v_person), v_name, '?'),
    CASE WHEN v_person IS NULL THEN NULL ELSE private.roadsheet_person_role_word(v_perf.id, v_person) END,
    p_minutes, v_note, v_slot.id, v_slot.kind, v_slot.label, v_slot.at)
  RETURNING * INTO v_notice;

  v_body := v_notice.person_name
    || CASE WHEN p_minutes IS NOT NULL AND v_slot.id IS NOT NULL
            THEN ' llega a las ' || to_char((v_slot.at + make_interval(mins => p_minutes)) AT TIME ZONE v_tz, 'HH24:MI')
                 || CASE WHEN p_minutes = 45 THEN ' o más' ELSE '' END
            WHEN p_minutes IS NOT NULL THEN ' llega unos ' || p_minutes || ' min tarde'
            ELSE ' llega tarde' END
    || CASE WHEN v_slot.id IS NOT NULL
            THEN ' · ' || private.moment_word_es(v_slot.kind, v_slot.label) || ' '
                 || to_char(v_slot.at AT TIME ZONE v_tz, 'HH24:MI')
            ELSE '' END
    || CASE WHEN v_note IS NOT NULL THEN E'\n' || v_note ELSE '' END;
  PERFORM private.post_late_line(v_notice.id, 'late_notice', v_caller, v_body);

  RETURN jsonb_build_object(
    'id', v_notice.id, 'created_at', v_notice.created_at, 'minutes', v_notice.minutes, 'note', v_notice.note,
    'milestone', CASE WHEN v_slot.id IS NULL THEN NULL ELSE jsonb_build_object(
      'kind', v_slot.kind, 'label', v_slot.label, 'at', v_slot.at) END,
    'seen_at', NULL, 'seen_by', NULL);
END;
$function$;

CREATE OR REPLACE FUNCTION public.report_roadsheet_late(p_token text, p_minutes integer DEFAULT NULL::integer, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_share  public.roadsheet_share;
  v_perf   public.performance;
  v_tz     text;
  v_note   text := nullif(btrim(coalesce(p_note, '')), '');
  v_role   text;
  v_slot   public.schedule_slot;
  v_notice public.roadsheet_late_notice;
  v_body   text;
BEGIN
  IF p_token IS NULL OR p_token !~ '^[0-9a-f]{40,128}$' THEN
    RAISE EXCEPTION 'link not usable' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_share
  FROM public.roadsheet_share
  WHERE token = p_token AND revoked_at IS NULL AND expires_at > now() AND person_id IS NOT NULL
  FOR UPDATE;
  IF v_share.id IS NULL THEN
    RAISE EXCEPTION 'link not usable' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_perf FROM public.performance WHERE id = v_share.performance_id AND deleted_at IS NULL;
  IF v_perf.id IS NULL THEN
    RAISE EXCEPTION 'link not usable' USING ERRCODE = '42501';
  END IF;
  v_role := private.roadsheet_person_role(v_perf.id, v_share.person_id);
  IF v_role IS NULL THEN
    RAISE EXCEPTION 'link not usable' USING ERRCODE = '42501';
  END IF;

  v_tz := private.performance_timezone(v_perf.id);
  IF (now() AT TIME ZONE v_tz)::date <> v_perf.performed_at
     AND ((now() - interval '6 hours') AT TIME ZONE v_tz)::date <> v_perf.performed_at THEN
    RAISE EXCEPTION 'only on the day of the performance' USING ERRCODE = '22023';
  END IF;

  IF p_minutes IS NOT NULL AND p_minutes NOT IN (10, 20, 30, 45) THEN
    RAISE EXCEPTION 'minutes must be 10, 20, 30 or 45' USING ERRCODE = '22023';
  END IF;
  IF v_note IS NOT NULL AND length(v_note) > 280 THEN
    RAISE EXCEPTION 'the note is 280 characters at most' USING ERRCODE = '22023';
  END IF;

  IF (SELECT count(*) FROM public.roadsheet_late_notice n
      WHERE n.share_id = v_share.id AND n.created_at > now() - interval '1 hour') >= 3 THEN
    RAISE EXCEPTION 'too many notices from this link' USING ERRCODE = '53400';
  END IF;

  -- El hito: el primer momento visible para su papel que aún no ha llegado.
  SELECT * INTO v_slot
  FROM public.schedule_slot s
  WHERE s.performance_id = v_perf.id
    AND s.at > now()
    AND (v_role <> 'performer' OR coalesce(s.kind, '') <> 'load_in')
  ORDER BY s.at, s.sort
  LIMIT 1;

  INSERT INTO public.roadsheet_late_notice (
    workspace_id, project_id, performance_id, share_id, person_id, person_name, person_role,
    minutes, note, milestone_slot_id, milestone_kind, milestone_label, milestone_at)
  VALUES (
    v_perf.workspace_id, v_perf.project_id, v_perf.id, v_share.id, v_share.person_id,
    coalesce(private.roadsheet_person_name(v_perf.workspace_id, v_share.person_id), '?'),
    private.roadsheet_person_role_word(v_perf.id, v_share.person_id),
    p_minutes, v_note, v_slot.id, v_slot.kind, v_slot.label, v_slot.at)
  RETURNING * INTO v_notice;

  v_body := v_notice.person_name || ' llega tarde'
    || CASE WHEN p_minutes = 45 THEN ', 45 min o más'
            WHEN p_minutes IS NOT NULL THEN ', unos ' || p_minutes || ' min'
            ELSE '' END
    || CASE WHEN v_slot.id IS NOT NULL
            THEN ' · ' || private.moment_word_es(v_slot.kind, v_slot.label) || ' '
                 || to_char(v_slot.at AT TIME ZONE v_tz, 'HH24:MI')
            ELSE '' END
    || ' · desde su hoja'
    || CASE WHEN v_note IS NOT NULL THEN E'\n' || v_note ELSE '' END;
  PERFORM private.post_late_line(v_notice.id, 'late_notice', NULL, v_body);

  RETURN jsonb_build_object(
    'id', v_notice.id,
    'created_at', v_notice.created_at,
    'minutes', v_notice.minutes,
    'note', v_notice.note,
    'milestone', CASE WHEN v_slot.id IS NULL THEN NULL ELSE jsonb_build_object(
      'kind', v_slot.kind, 'label', v_slot.label, 'at', v_slot.at) END,
    'seen_at', NULL,
    'seen_by', NULL);
END;
$function$;

CREATE OR REPLACE FUNCTION public.withdraw_public_roadsheet_late(p_token text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_share public.roadsheet_share;
  v_perf  public.performance;
  v_tz    text;
BEGIN
  IF p_token IS NULL OR p_token !~ '^[0-9a-f]{40,128}$' THEN
    RAISE EXCEPTION 'link not usable' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_share
  FROM public.roadsheet_share
  WHERE token = p_token AND revoked_at IS NULL AND expires_at > now() AND person_id IS NOT NULL;
  IF v_share.id IS NULL THEN
    RAISE EXCEPTION 'link not usable' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_perf FROM public.performance WHERE id = v_share.performance_id AND deleted_at IS NULL;
  IF v_perf.id IS NULL OR private.roadsheet_person_role(v_perf.id, v_share.person_id) IS NULL THEN
    RAISE EXCEPTION 'link not usable' USING ERRCODE = '42501';
  END IF;

  v_tz := private.performance_timezone(v_perf.id);

  UPDATE public.roadsheet_late_notice
  SET withdrawn_at = now()
  WHERE share_id = v_share.id
    AND withdrawn_at IS NULL
    AND ((created_at AT TIME ZONE v_tz)::date = (now() AT TIME ZONE v_tz)::date
         OR ((created_at - interval '6 hours') AT TIME ZONE v_tz)::date = ((now() - interval '6 hours') AT TIME ZONE v_tz)::date);
END;
$function$;

CREATE OR REPLACE FUNCTION public.withdraw_roadsheet_late(p_notice_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller uuid := public.current_user_id();
  v_n      public.roadsheet_late_notice;
  v_tz     text;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_n
  FROM public.roadsheet_late_notice
  WHERE id = p_notice_id;

  IF v_n.id IS NULL OR v_n.source <> 'app' OR v_n.reporter_id IS DISTINCT FROM v_caller THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;

  v_tz := private.performance_timezone(v_n.performance_id);

  UPDATE public.roadsheet_late_notice
  SET withdrawn_at = now()
  WHERE performance_id = v_n.performance_id
    AND reporter_id = v_caller
    AND withdrawn_at IS NULL
    AND (id = p_notice_id
         OR (created_at AT TIME ZONE v_tz)::date = (now() AT TIME ZONE v_tz)::date
         OR ((created_at - interval '6 hours') AT TIME ZONE v_tz)::date = ((now() - interval '6 hours') AT TIME ZONE v_tz)::date);
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_public_roadsheet(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_share public.roadsheet_share;
  v_result jsonb;
  v_contacts boolean;
  v_tz text;
  v_person_role text;
BEGIN
  SELECT * INTO v_share
  FROM public.roadsheet_share
  WHERE token = p_token AND revoked_at IS NULL
    AND expires_at > now();
  IF v_share.id IS NULL THEN
    RETURN NULL;
  END IF;

  -- ADR-329: la pantalla de camerino lee la escaleta, la obra y la sala. Nada más.
  IF v_share.role = 'wall' THEN
    SELECT jsonb_build_object(
      'role', 'wall',
      'performance', jsonb_build_object(
        'id', NULL, 'slug', NULL, 'performed_at', p.performed_at,
        'status', p.status, 'venue_name', p.venue_name, 'city', p.city,
        'country', p.country, 'shared_note', NULL,
        'logistics', '{}'::jsonb, 'hospitality', '{}'::jsonb, 'technical', '{}'::jsonb
      ) || private.performance_timeslots(p.id)
        || jsonb_build_object('schedule', COALESCE((
             SELECT jsonb_agg(jsonb_build_object(
               'kind', s.kind, 'label', s.label, 'at', s.at, 'ends_at', s.ends_at)
               ORDER BY s.sort)
             FROM public.schedule_slot s
             WHERE s.performance_id = p.id), '[]'::jsonb)),
      'project', (SELECT jsonb_build_object('name', pr.name, 'slug', NULL)
                  FROM public.project pr WHERE pr.id = p.project_id),
      'venue', (SELECT jsonb_build_object(
                  'name', vn.name, 'city', vn.city, 'country', vn.country,
                  'address', NULL, 'capacity', NULL,
                  'timezone', vn.timezone, 'contacts', NULL)
                FROM public.venue vn WHERE vn.id = p.venue_id AND vn.deleted_at IS NULL),
      'cast', '[]'::jsonb,
      'cast_overrides', '[]'::jsonb,
      'crew', '[]'::jsonb,
      'assets', '[]'::jsonb,
      'materials', '[]'::jsonb,
      'late_moves', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'kind', n.milestone_kind, 'label', n.milestone_label,
          'from', n.moved_from, 'to', n.moved_to, 'moved_at', n.moved_at)
          ORDER BY n.moved_at)
        FROM public.roadsheet_late_notice n
        WHERE n.performance_id = p.id AND n.moved_at IS NOT NULL), '[]'::jsonb),
      'trade', (SELECT w.trade FROM public.workspace w WHERE w.id = p.workspace_id)
    )
    INTO v_result
    FROM public.performance p
    WHERE p.id = v_share.performance_id AND p.deleted_at IS NULL;
    RETURN v_result;
  END IF;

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
      'shared_note', p.shared_note,
      'logistics', CASE WHEN v_share.role IN ('performer', 'tech_manager')
                        THEN p.logistics ELSE '{}'::jsonb END,
      'hospitality', CASE WHEN v_share.role = 'performer'
                          THEN p.hospitality ELSE '{}'::jsonb END,
      'technical', CASE WHEN v_share.role IN ('venue', 'tech_manager')
                        THEN p.technical ELSE '{}'::jsonb END
    ) || private.performance_timeslots(p.id)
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
  || CASE WHEN v_share.role IN ('performer', 'tech_manager')
          THEN jsonb_build_object('travel', private.performance_trips_jsonb(p.id, false, false))
          ELSE '{}'::jsonb END
  || CASE WHEN v_share.role IN ('performer', 'tech_manager')
          THEN jsonb_build_object('stays', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
              'name', st.name, 'address', st.address, 'city', st.city, 'phone', st.phone,
              'check_in', st.check_in, 'check_out', st.check_out,
              'check_in_time', st.check_in_time, 'check_out_time', st.check_out_time,
              'rooms', st.rooms, 'paid_by', st.paid_by,
              'notes', st.notes) ORDER BY st.check_in)
            FROM public.stay st
            WHERE st.project_id = p.project_id
              AND st.check_in <= p.performed_at AND st.check_out >= p.performed_at), '[]'::jsonb))
          ELSE '{}'::jsonb END
  || jsonb_build_object('late_moves', COALESCE((
       SELECT jsonb_agg(jsonb_build_object(
         'kind', n.milestone_kind, 'label', n.milestone_label,
         'from', n.moved_from, 'to', n.moved_to, 'moved_at', n.moved_at)
         ORDER BY n.moved_at)
       FROM public.roadsheet_late_notice n
       WHERE n.performance_id = p.id AND n.moved_at IS NOT NULL), '[]'::jsonb))
  || jsonb_build_object('trade', (SELECT w.trade FROM public.workspace w WHERE w.id = p.workspace_id))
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
  || CASE WHEN v_person_role IS NOT NULL THEN jsonb_build_object(
       'holder', jsonb_build_object(
         'name', private.roadsheet_person_name(p.workspace_id, v_share.person_id),
         'role', private.roadsheet_person_role_word(p.id, v_share.person_id)),
       'late', jsonb_build_object(
         'open', ((now() AT TIME ZONE v_tz)::date = p.performed_at
                  OR ((now() - interval '6 hours') AT TIME ZONE v_tz)::date = p.performed_at),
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
             'id', n.id,
             'created_at', n.created_at, 'minutes', n.minutes,
             'milestone', CASE WHEN n.milestone_at IS NULL THEN NULL ELSE jsonb_build_object(
               'kind', n.milestone_kind, 'label', n.milestone_label, 'at', n.milestone_at) END,
             'seen_at', n.seen_at,
             'seen_by', (SELECT nullif(btrim(up.full_name), '') FROM public.user_profile up
                         WHERE up.user_id = n.seen_by))
           FROM public.roadsheet_late_notice n
           WHERE n.share_id = v_share.id
             AND n.withdrawn_at IS NULL
             AND ((n.created_at AT TIME ZONE v_tz)::date = (now() AT TIME ZONE v_tz)::date
                  OR ((n.created_at - interval '6 hours') AT TIME ZONE v_tz)::date = ((now() - interval '6 hours') AT TIME ZONE v_tz)::date)
           ORDER BY n.created_at DESC, n.id DESC
           LIMIT 1)))
     ELSE '{}'::jsonb END
  INTO v_result
  FROM public.performance p
  WHERE p.id = v_share.performance_id AND p.deleted_at IS NULL;

  RETURN v_result;
END;
$function$;

-- ── 4 · trip_departure tras medianoche y en viajes de varios días ────────────
CREATE OR REPLACE FUNCTION public.trip_departure(p_date_id uuid, p_at timestamp with time zone, p_eta timestamp with time zone DEFAULT NULL::timestamp with time zone, p_real boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller  uuid := public.current_user_id();
  v_date    public.date;
  v_leg     public.travel_stage;
  v_person  uuid;
  v_name    text;
  v_edit    boolean;
  v_tz      text;
  v_day     date;
  v_end_day date;
  v_multi   boolean;
  v_before  jsonb;
  v_arrive  timestamptz;
  v_start   timestamptz;
  v_end     timestamptz;
  v_bolo    uuid;
  v_thread  uuid;
  v_msg     public.message;
  v_body    text;
  v_route   text;
  v_perf    uuid;
  v_hours   boolean;
  v_after   jsonb;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  IF p_at IS NULL THEN
    RAISE EXCEPTION 'a departure needs an hour' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_date FROM public.date WHERE id = p_date_id AND deleted_at IS NULL FOR UPDATE;
  IF v_date.id IS NULL OR NOT public.has_permission(v_date.project_id, 'read:performance') THEN
    RAISE EXCEPTION 'trip not found' USING ERRCODE = '42501';
  END IF;
  IF v_date.kind <> 'travel_day' THEN
    RAISE EXCEPTION 'only a trip has a departure' USING ERRCODE = '22023';
  END IF;
  SELECT up.person_id, nullif(btrim(up.full_name), '') INTO v_person, v_name FROM public.user_profile up WHERE up.user_id = v_caller;
  v_edit := public.has_permission(v_date.project_id, 'edit:performance');
  IF NOT v_edit AND NOT (p_real AND private.trip_goer(v_date.id, v_person)) THEN
    RAISE EXCEPTION 'only who edits the trip, or who goes on it saying it left' USING ERRCODE = '42501';
  END IF;

  IF p_real AND v_date.departed_at IS NOT NULL THEN
    RETURN jsonb_build_object(
      'id', v_date.id, 'starts_at', v_date.starts_at, 'ends_at', v_date.ends_at, 'all_day', v_date.all_day,
      'departed_at', v_date.departed_at, 'arrive_eta', v_date.arrive_eta, 'posted', false, 'already', true);
  END IF;

  v_tz := private.trip_timezone(v_date);
  v_day := private.trip_day(v_date);
  v_end_day := CASE
    WHEN v_date.ends_at IS NULL THEN v_day
    WHEN v_date.all_day THEN greatest(v_day, (v_date.ends_at AT TIME ZONE 'UTC')::date)
    ELSE greatest(v_day, (v_date.ends_at AT TIME ZONE v_tz)::date)
  END;
  v_multi := v_end_day > v_day;

  IF p_real THEN
    IF NOT ((now() AT TIME ZONE v_tz)::date BETWEEN v_day AND v_end_day
            OR ((now() - interval '6 hours') AT TIME ZONE v_tz)::date BETWEEN v_day AND v_end_day) THEN
      RAISE EXCEPTION 'only on the day of the trip' USING ERRCODE = '22023';
    END IF;
    IF p_at > now() + interval '5 minutes' OR p_at < now() - interval '12 hours' THEN
      RAISE EXCEPTION 'a departure is now or a little before' USING ERRCODE = '22023';
    END IF;
  ELSIF (p_at AT TIME ZONE v_tz)::date <> v_day
        AND ((p_at - interval '6 hours') AT TIME ZONE v_tz)::date <> v_day THEN
    RAISE EXCEPTION 'the departure is on the day of the trip' USING ERRCODE = '22023';
  END IF;
  IF p_eta IS NOT NULL AND (p_eta <= p_at OR p_eta > p_at + interval '2 days') THEN
    RAISE EXCEPTION 'the arrival comes after the departure' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_leg FROM public.travel_stage WHERE date_id = v_date.id ORDER BY position LIMIT 1 FOR UPDATE;
  v_hours := NOT (v_leg.id IS NULL AND v_multi);
  IF NOT v_hours AND NOT p_real THEN
    RAISE EXCEPTION 'a trip of several days takes its hour from a leg' USING ERRCODE = '22023';
  END IF;

  v_before := private.trip_departure_snapshot(v_date, v_leg);

  IF v_hours AND v_leg.id IS NOT NULL THEN
    v_arrive := v_leg.arrive_at;
    IF v_arrive IS NOT NULL AND v_arrive <= p_at THEN
      v_arrive := CASE WHEN v_leg.depart_at IS NOT NULL AND v_leg.arrive_at > v_leg.depart_at
                       THEN p_at + (v_leg.arrive_at - v_leg.depart_at) ELSE p_eta END;
    END IF;
    UPDATE public.travel_stage SET depart_at = p_at, arrive_at = v_arrive, updated_at = now() WHERE id = v_leg.id;
  END IF;

  IF v_hours AND NOT v_multi THEN
    IF v_leg.id IS NOT NULL THEN
      SELECT min(s.depart_at), max(greatest(s.arrive_at, s.depart_at))
        INTO v_start, v_end
      FROM public.travel_stage s WHERE s.date_id = v_date.id;
    ELSE
      v_start := p_at;
      v_end := p_eta;
    END IF;
    UPDATE public.date
    SET starts_at = v_start, ends_at = CASE WHEN v_end > v_start THEN v_end ELSE NULL END, all_day = false
    WHERE id = v_date.id;
  END IF;

  UPDATE public.date
  SET arrive_eta = p_eta,
      departed_at = CASE WHEN p_real THEN p_at ELSE departed_at END,
      departed_by = CASE WHEN p_real THEN v_caller ELSE departed_by END
  WHERE id = v_date.id;

  IF p_real THEN
    v_bolo := coalesce(v_date.bolo_id, (SELECT pf.bolo_id FROM public.performance pf WHERE pf.id = v_date.performance_id));
    IF v_bolo IS NOT NULL AND private.thread_container_workspace('bolo', v_bolo) IS NOT DISTINCT FROM v_date.workspace_id THEN
      INSERT INTO public.thread (workspace_id, bolo_id, facet_id, created_by)
      VALUES (v_date.workspace_id, v_bolo, NULL, v_caller)
      ON CONFLICT ON CONSTRAINT thread_anchor_key DO NOTHING;
      SELECT t.id INTO v_thread FROM public.thread t
      WHERE t.workspace_id = v_date.workspace_id AND t.project_id IS NULL AND t.line_id IS NULL
        AND t.bolo_id = v_bolo AND t.conversation_id IS NULL AND t.facet_id IS NULL;
      v_route := CASE WHEN v_date.origin_city IS NOT NULL AND v_date.destination_city IS NOT NULL
                      THEN v_date.origin_city || ' → ' || v_date.destination_city
                      ELSE coalesce(v_date.destination_city, v_date.title) END;
      v_body := 'Salimos a las ' || to_char(p_at AT TIME ZONE v_tz, 'FMHH24"h"MI')
        || CASE WHEN p_eta IS NOT NULL THEN ' · llegamos hacia las ' || to_char(p_eta AT TIME ZONE v_tz, 'FMHH24"h"MI') ELSE '' END
        || CASE WHEN v_route IS NOT NULL THEN ' (' || v_route || ')' ELSE '' END;
      v_body := replace(v_body, 'h00', 'h');
      SELECT pf.id INTO v_perf FROM public.performance pf
      WHERE pf.id = v_date.performance_id AND pf.bolo_id = v_bolo AND pf.deleted_at IS NULL;
      INSERT INTO public.message (thread_id, workspace_id, author_id, performance_id, body)
      VALUES (v_thread, v_date.workspace_id, v_caller, v_perf, v_body)
      RETURNING * INTO v_msg;
      UPDATE public.thread SET last_message_at = greatest(coalesce(last_message_at, v_msg.created_at), v_msg.created_at)
      WHERE id = v_thread;
      INSERT INTO public.thread_read (thread_id, user_id, last_read_at)
      VALUES (v_thread, v_caller, v_msg.created_at)
      ON CONFLICT (thread_id, user_id)
      DO UPDATE SET last_read_at = greatest(public.thread_read.last_read_at, excluded.last_read_at);
    END IF;
  END IF;

  SELECT * INTO v_date FROM public.date WHERE id = v_date.id;
  SELECT * INTO v_leg FROM public.travel_stage WHERE id = v_leg.id;
  v_after := private.trip_departure_snapshot(v_date, v_leg);
  DELETE FROM private.trip_departure_undo WHERE at < now() - interval '1 day';
  INSERT INTO private.trip_departure_undo (date_id, by_user, at, before, after, message_id)
  VALUES (v_date.id, v_caller, now(), v_before, v_after, v_msg.id)
  ON CONFLICT (date_id) DO UPDATE SET by_user = excluded.by_user, at = excluded.at, before = excluded.before,
    after = excluded.after, message_id = excluded.message_id;

  RETURN jsonb_build_object(
    'id', v_date.id, 'starts_at', v_date.starts_at, 'ends_at', v_date.ends_at, 'all_day', v_date.all_day,
    'departed_at', v_date.departed_at, 'arrive_eta', v_date.arrive_eta, 'posted', v_msg.id IS NOT NULL);
END;
$function$;
