-- H3 (repaso 28-11, ADR-270): «Llego tarde» también desde la app.
--
-- Hasta hoy (121 B, ADR-183) un aviso solo salía de la hoja pública personal
-- de un técnico: necesitaba su enlace (`share_id`). Quien usa la app no lo
-- tenía, y si quien llega tarde es producción no había a quién avisar. Ahora
-- un aviso puede salir de la sesión (`source = 'app'`, `reporter_id`), para
-- quien está en la función o la produce. Lo ven, como siempre, quienes leen
-- la función (la banda de Hoy y la línea del grupo del bolo): producción si
-- avisa otro, y el resto del equipo si avisa producción. Nunca cambia una
-- hora: dice la nueva («llega a las 17:20»), sin alarma.

ALTER TABLE public.roadsheet_late_notice
  ALTER COLUMN share_id DROP NOT NULL,
  ADD COLUMN reporter_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.roadsheet_late_notice DROP CONSTRAINT roadsheet_late_notice_source;
ALTER TABLE public.roadsheet_late_notice ADD CONSTRAINT roadsheet_late_notice_source CHECK (
  (source = 'roadsheet_link' AND share_id IS NOT NULL)
  OR (source = 'app' AND share_id IS NULL AND reporter_id IS NOT NULL));

CREATE INDEX roadsheet_late_notice_reporter ON public.roadsheet_late_notice (reporter_id, performance_id, created_at)
  WHERE reporter_id IS NOT NULL;

-- Quién lo verá y a quién llamar. Producción = quien edita la función.
CREATE OR REPLACE FUNCTION private.late_app_context(p_perf public.performance, p_caller uuid)
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  WITH prod AS (
    -- El teléfono: el del perfil, si no el de su ficha en el espacio, si no el
    -- de su persona (como `roadsheet_late_notices`, revisión del 28-11).
    SELECT DISTINCT m.user_id, nullif(btrim(up.full_name), '') AS name,
      coalesce(
        nullif(btrim(up.phone), ''),
        (SELECT nullif(btrim(wp.phone), '') FROM public.workspace_person wp
         WHERE wp.workspace_id = p_perf.workspace_id AND wp.person_id = up.person_id AND wp.deleted_at IS NULL LIMIT 1),
        (SELECT nullif(btrim(pe.phone), '') FROM public.person pe WHERE pe.id = up.person_id)) AS phone,
      up.person_id
    FROM public.membership m
    JOIN public.user_profile up ON up.user_id = m.user_id
    WHERE m.level = 'workspace' AND m.workspace_id = p_perf.workspace_id AND m.accepted_at IS NOT NULL
      AND public.has_permission_for_user(p_perf.project_id, 'edit:performance', m.user_id)
  ),
  me AS (SELECT person_id FROM public.user_profile WHERE user_id = p_caller),
  going AS (
    SELECT DISTINCT cp.person_id FROM public.commitment_person cp
    WHERE cp.performance_id = p_perf.id AND cp.state = 'going'
    UNION
    SELECT ca.person_id FROM public.crew_assignment ca
    WHERE ca.performance_id = p_perf.id AND ca.deleted_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM public.commitment_person cp WHERE cp.performance_id = p_perf.id AND cp.state = 'going')
  )
  SELECT jsonb_build_object(
    'production', public.has_permission_for_user(p_perf.project_id, 'edit:performance', p_caller),
    'recipients', CASE WHEN public.has_permission_for_user(p_perf.project_id, 'edit:performance', p_caller)
      THEN coalesce((
        SELECT jsonb_agg(x.name ORDER BY x.name) FROM (
          SELECT DISTINCT private.roadsheet_person_name(p_perf.workspace_id, g.person_id) AS name
          FROM going g WHERE g.person_id IS DISTINCT FROM (SELECT person_id FROM me)) x
        WHERE x.name IS NOT NULL), '[]'::jsonb)
      ELSE coalesce((SELECT jsonb_agg(p.name ORDER BY p.name) FROM prod p WHERE p.name IS NOT NULL AND p.user_id <> p_caller), '[]'::jsonb)
    END,
    -- A quién llamar o escribir: la primera persona de producción con teléfono
    -- (si avisa otro); producción avisando no llama a nadie en concreto.
    'call', CASE WHEN public.has_permission_for_user(p_perf.project_id, 'edit:performance', p_caller) THEN NULL
      ELSE (SELECT jsonb_build_object('name', p.name, 'phone', p.phone) FROM prod p
            WHERE p.phone IS NOT NULL AND p.user_id <> p_caller ORDER BY p.name LIMIT 1) END);
$$;

-- El estado de «Llego tarde» para la tarjeta de Hoy: si se puede avisar hoy,
-- a quién llega, y el último aviso propio (con su «visto»).
CREATE OR REPLACE FUNCTION public.late_state(p_performance_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_caller uuid := auth.uid();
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
    'open', (now() AT TIME ZONE v_tz)::date = v_perf.performed_at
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
        AND (n.created_at AT TIME ZONE v_tz)::date = (now() AT TIME ZONE v_tz)::date
      ORDER BY n.created_at DESC, n.id DESC
      LIMIT 1));
END;
$$;

CREATE OR REPLACE FUNCTION public.report_late(p_performance_id uuid, p_minutes integer DEFAULT NULL, p_note text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_caller uuid := auth.uid();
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
  IF (now() AT TIME ZONE v_tz)::date <> v_perf.performed_at THEN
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
  WHERE s.performance_id = v_perf.id AND s.at > now()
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

  -- La nueva hora, sin alarma (Neon): «Marco llega a las 17:20 · prueba de sonido 17:00».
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
$$;

REVOKE ALL ON FUNCTION public.late_state(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.report_late(uuid, integer, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.late_app_context(public.performance, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.late_state(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.report_late(uuid, integer, text) TO authenticated;

-- La banda de Hoy: el último aviso de cada uno, también los de la app.
-- Firma copiada de la base viva (pg_get_functiondef).
CREATE OR REPLACE FUNCTION public.roadsheet_late_notices()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller uuid := auth.uid();
  v_out    jsonb;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'id', n.id,
           'created_at', n.created_at,
           'person_name', n.person_name,
           'person_role', n.person_role,
           -- El teléfono, sólo a quien puede leer la ficha de la persona (la
           -- regla de la RLS de workspace_person, ADR-124); si no, null.
           'phone', CASE WHEN private.workspace_person_readable_by_caller(n.workspace_id, n.person_id)
             THEN coalesce(
               (SELECT nullif(btrim(wp.phone), '') FROM public.workspace_person wp
                WHERE wp.workspace_id = n.workspace_id AND wp.person_id = n.person_id AND wp.deleted_at IS NULL LIMIT 1),
               (SELECT nullif(btrim(pe.phone), '') FROM public.person pe WHERE pe.id = n.person_id)) END,
           'minutes', n.minutes,
           'note', n.note,
           'milestone', CASE WHEN n.milestone_at IS NULL THEN NULL ELSE jsonb_build_object(
             'kind', n.milestone_kind, 'label', n.milestone_label, 'at', n.milestone_at) END,
           'moved_to', n.moved_to,
           'timezone', private.performance_timezone(pf.id),
           'performance', jsonb_build_object(
             'id', pf.id, 'slug', pf.slug, 'performed_at', pf.performed_at,
             'venue_name', coalesce(v.name, pf.venue_name), 'city', coalesce(v.city, pf.city),
             'workspace_slug', w.slug),
           'can_edit', public.has_permission(n.project_id, 'edit:performance'),
           -- H3: desde la app o desde la hoja; y «Visto» también para quien
           -- recibe el aviso que mandó producción desde la app.
           'source', n.source,
           'can_see', public.has_permission(n.project_id, 'edit:performance') OR n.source = 'app')
         ORDER BY n.created_at DESC), '[]'::jsonb)
  INTO v_out
  FROM public.roadsheet_late_notice n
  JOIN public.performance pf ON pf.id = n.performance_id AND pf.deleted_at IS NULL
  JOIN public.workspace w ON w.id = n.workspace_id
  LEFT JOIN public.venue v ON v.id = pf.venue_id AND v.deleted_at IS NULL
  WHERE n.seen_at IS NULL
    AND n.created_at > now() - interval '24 hours'
    AND n.workspace_id IN (
      SELECT m.workspace_id FROM public.membership m
      WHERE m.user_id = v_caller AND m.accepted_at IS NOT NULL)
    AND public.has_permission(n.project_id, 'read:performance')
    -- H3: el aviso propio desde la app no se avisa a uno mismo (la tarjeta
    -- de Hoy ya lo dice).
    AND n.reporter_id IS DISTINCT FROM v_caller
    -- Sólo el último aviso de cada persona en cada función (por su enlace o,
    -- desde la app, por quien lo dio).
    AND NOT EXISTS (
      SELECT 1 FROM public.roadsheet_late_notice later
      WHERE later.performance_id = n.performance_id
        AND (later.share_id = n.share_id OR later.reporter_id = n.reporter_id)
        AND (later.created_at, later.id) > (n.created_at, n.id));

  RETURN v_out;
END;
$function$;

-- «Visto»: producción, como siempre; y, de un aviso que producción mandó desde
-- la app, cualquiera de quienes lo reciben (quien lee la función y no lo
-- mandó). Firma copiada de la base viva.
CREATE OR REPLACE FUNCTION public.mark_roadsheet_late_seen(p_notice_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_project  uuid;
  v_source   text;
  v_reporter uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  SELECT n.project_id, n.source, n.reporter_id INTO v_project, v_source, v_reporter
  FROM public.roadsheet_late_notice n WHERE n.id = p_notice_id;
  IF v_project IS NULL OR NOT (
       public.has_permission(v_project, 'edit:performance')
       OR (v_source = 'app' AND v_reporter IS DISTINCT FROM auth.uid() AND public.has_permission(v_project, 'read:performance'))) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  UPDATE public.roadsheet_late_notice
  SET seen_at = now(), seen_by = auth.uid()
  WHERE id = p_notice_id AND seen_at IS NULL;
END;
$function$;
