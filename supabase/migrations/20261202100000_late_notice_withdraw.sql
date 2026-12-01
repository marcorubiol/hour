-- 181 · «Retirar aviso» en «Llego tarde» (ADR-183, ADR-270).
--
-- Si quien avisó que llegaba tarde ya no llega tarde (o pulsó por error),
-- puede retirar su aviso. No borra la fila (la auditoría la conserva):
-- marca `withdrawn_at = now()` en sus avisos abiertos del día para esa función.
--
--   1. `roadsheet_late_notice.withdrawn_at` (timestamptz, nullable).
--   2. `withdraw_roadsheet_late(p_notice_id uuid)`: sólo quien dio el aviso
--      desde la app (`source = 'app' AND reporter_id = public.current_user_id()`). Retira ese
--      aviso y cualquier aviso anterior abierto del mismo reporter en la misma
--      función hoy, para que no reaparezca un aviso más viejo al retirar.
--   3. `withdraw_public_roadsheet_late(p_token text)`: anónimo con el token
--      personal del enlace. Retira todos los avisos abiertos de ese enlace hoy.
--   4. `late_state(uuid)`, `roadsheet_late_notices()`, `roadsheet_late_move_plan(uuid)`
--      y `get_public_roadsheet(text)`: excluyen filas con `withdrawn_at IS NOT NULL`.
--      Firmas idénticas a la base viva (cero sobrecargas en PostgREST).
--
-- ADITIVA según § 34: columna nullable, dos funciones nuevas, cuatro CREATE OR
-- REPLACE con la misma firma y contrato compatible. El Worker actual sigue
-- funcionando mientras la migración entra.
-- Rollback: build/runbooks/rollback-20261202-late-notice-withdraw.sql.

-- ── 1 · columna ──────────────────────────────────────────────────────────────
ALTER TABLE public.roadsheet_late_notice
  ADD COLUMN IF NOT EXISTS withdrawn_at timestamptz;

COMMENT ON COLUMN public.roadsheet_late_notice.withdrawn_at IS
  '181: when the reporter withdrew their late notice. Withdrawn notices vanish from Hoy, late_state and get_public_roadsheet.';

-- ── 2 · retirar desde la app ─────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.withdraw_roadsheet_late(p_notice_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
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
    AND (id = p_notice_id OR (created_at AT TIME ZONE v_tz)::date = (now() AT TIME ZONE v_tz)::date);
END;
$$;
COMMENT ON FUNCTION public.withdraw_roadsheet_late(uuid) IS
  '181: withdraws an app-originated late notice (and any earlier open notice by the same reporter for that performance today). Reporter-only (42501).';
REVOKE ALL ON FUNCTION public.withdraw_roadsheet_late(uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.withdraw_roadsheet_late(uuid) TO authenticated;

-- ── 3 · retirar desde la hoja pública personal ───────────────────────────────
CREATE OR REPLACE FUNCTION public.withdraw_public_roadsheet_late(p_token text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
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
    AND (created_at AT TIME ZONE v_tz)::date = (now() AT TIME ZONE v_tz)::date;
END;
$$;
COMMENT ON FUNCTION public.withdraw_public_roadsheet_late(text) IS
  '181: withdraws today''s open late notices sent from a personal road sheet link. Token-only (42501 if invalid/revoked/expired/not in team).';
REVOKE ALL ON FUNCTION public.withdraw_public_roadsheet_late(text) FROM PUBLIC, service_role;
GRANT EXECUTE ON FUNCTION public.withdraw_public_roadsheet_late(text) TO anon, authenticated;

-- ── 4 · lecturas y plan de movimiento excluyen avisos retirados ──────────────
CREATE OR REPLACE FUNCTION public.late_state(p_performance_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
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
        AND n.withdrawn_at IS NULL
        AND (n.created_at AT TIME ZONE v_tz)::date = (now() AT TIME ZONE v_tz)::date
      ORDER BY n.created_at DESC, n.id DESC
      LIMIT 1));
END;
$$;

CREATE OR REPLACE FUNCTION public.roadsheet_late_notices()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller uuid := public.current_user_id();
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
           'source', n.source,
           'can_see', public.has_permission(n.project_id, 'edit:performance') OR n.source = 'app')
         ORDER BY n.created_at DESC), '[]'::jsonb)
  INTO v_out
  FROM public.roadsheet_late_notice n
  JOIN public.performance pf ON pf.id = n.performance_id AND pf.deleted_at IS NULL
  JOIN public.workspace w ON w.id = n.workspace_id
  LEFT JOIN public.venue v ON v.id = pf.venue_id AND v.deleted_at IS NULL
  WHERE n.seen_at IS NULL
    AND n.withdrawn_at IS NULL
    AND n.created_at > now() - interval '24 hours'
    AND n.workspace_id IN (
      SELECT m.workspace_id FROM public.membership m
      WHERE m.user_id = v_caller AND m.accepted_at IS NOT NULL)
    AND public.has_permission(n.project_id, 'read:performance')
    AND n.reporter_id IS DISTINCT FROM v_caller
    AND NOT EXISTS (
      SELECT 1 FROM public.roadsheet_late_notice later
      WHERE later.performance_id = n.performance_id
        AND later.withdrawn_at IS NULL
        AND (later.share_id = n.share_id OR later.reporter_id = n.reporter_id)
        AND (later.created_at, later.id) > (n.created_at, n.id));

  RETURN v_out;
END;
$function$;

CREATE OR REPLACE FUNCTION public.roadsheet_late_move_plan(p_notice_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_n public.roadsheet_late_notice;
BEGIN
  IF public.current_user_id() IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_n FROM public.roadsheet_late_notice WHERE id = p_notice_id;
  IF v_n.id IS NULL OR NOT public.has_permission(v_n.project_id, 'edit:performance') THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  IF v_n.milestone_slot_id IS NULL OR v_n.minutes IS NULL OR v_n.moved_at IS NOT NULL OR v_n.withdrawn_at IS NOT NULL THEN
    RAISE EXCEPTION 'nothing to move' USING ERRCODE = '22023';
  END IF;
  RETURN jsonb_build_object(
    'performance_id', v_n.performance_id,
    'slot_id', v_n.milestone_slot_id,
    'from', v_n.milestone_at,
    'to', v_n.milestone_at + make_interval(mins => v_n.minutes));
END;
$$;

-- Cuerpo vivo de 20261201100000_ficha_stay_driver_expenses.sql; único cambio:
-- `late.last` filtra `n.withdrawn_at IS NULL` e incluye `id`.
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
         'open', (now() AT TIME ZONE v_tz)::date = p.performed_at,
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
             AND (n.created_at AT TIME ZONE v_tz)::date = (now() AT TIME ZONE v_tz)::date
           ORDER BY n.created_at DESC, n.id DESC
           LIMIT 1)))
     ELSE '{}'::jsonb END
  INTO v_result
  FROM public.performance p
  WHERE p.id = v_share.performance_id AND p.deleted_at IS NULL;

  RETURN v_result;
END;
$function$;
