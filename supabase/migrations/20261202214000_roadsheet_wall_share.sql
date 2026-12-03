-- 214 · La pantalla de camerino con su propio enlace (ADR-329, revisión 14).
--
-- La pared salía del mismo token que la hoja: una tableta del camerino con el
-- enlace de dirección técnica, o con el personal de alguien, enseñaba con
-- «Volver a la hoja» teléfonos, hotel, localizadores y «Llego tarde» en nombre
-- de quien fuera. Ninguno de los tres papeles sirve (todos llevan el reparto y
-- el equipo; `venue` además la técnica y a quién llama la sala), así que hay
-- un papel nuevo, `wall`, de mínimo privilegio:
--
--   1. `roadsheet_share.role` admite 'wall'. Un enlace personal nunca es de
--      pared (CHECK): `create_roadsheet_share_for_person` pone el papel desde
--      el equipo y nunca da 'wall', y así la base tampoco lo deja.
--   2. `create_roadsheet_share` lo acepta. Firma y cuerpo de la base viva
--      (`20261101130000`, la última que la define); sólo cambia la lista de
--      papeles, y quién llama sale de `public.current_user_id()` (la guarda de
--      migraciones nuevas, 20261130300000). Misma puerta (`edit:performance`) y
--      misma caducidad.
--   3. `get_public_roadsheet`: con un enlace de pared devuelve sólo la escaleta
--      de la función (sus horas y las que movió un «llego tarde»), la obra
--      (nombre) y la sala (nombre, ciudad, país, zona horaria): nada de
--      reparto, equipo, técnica, logística, hospitalidad, materiales, nota
--      compartida, viajes, hoteles, contactos ni dirección. Sin `holder` ni
--      `late`: «Llego tarde» exige `person_id` (report_roadsheet_late). Cuerpo
--      vivo de `20261202100000_late_notice_withdraw.sql`; el único cambio es
--      la rama `IF v_share.role = 'wall'` al principio.
--   4. `list_roadsheet_share_counts` no cuenta los enlaces de pared: un enlace
--      de camerino no comparte la hoja, así que no apaga «Hoja sin compartir»
--      (revisión v2 3). Firma y cuerpo de la base viva (`20261120230000`,
--      copiados con `pg_get_functiondef`); el único cambio es `rs.role <> 'wall'`.
--
-- Rollback: volver a aplicar `create_roadsheet_share` de 20261101130000,
-- `get_public_roadsheet` de 20261202100000 y `list_roadsheet_share_counts` de
-- 20261120230000; revocar los enlaces de pared
-- (`UPDATE roadsheet_share SET revoked_at = now() WHERE role = 'wall'`) o
-- borrarlos, y devolver el CHECK a ('venue', 'performer', 'tech_manager') y
-- quitar `roadsheet_share_wall_role_only`.

-- ── 1 · el papel ─────────────────────────────────────────────────────────────
ALTER TABLE public.roadsheet_share DROP CONSTRAINT roadsheet_share_role_check;
ALTER TABLE public.roadsheet_share ADD CONSTRAINT roadsheet_share_role_check
  CHECK (role = ANY (ARRAY['venue'::text, 'performer'::text, 'tech_manager'::text, 'wall'::text]));
ALTER TABLE public.roadsheet_share ADD CONSTRAINT roadsheet_share_wall_role_only
  CHECK (role <> 'wall' OR person_id IS NULL);
COMMENT ON CONSTRAINT roadsheet_share_wall_role_only ON public.roadsheet_share IS
  'ADR-329: a dressing-room screen link is never personal (it would carry «llego tarde» and a holder).';

-- ── 2 · crear un enlace de pared ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.create_roadsheet_share(p_performance_id uuid, p_role text) RETURNS public.roadsheet_share
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_caller uuid := public.current_user_id();
  v_project uuid;
  v_ws uuid;
  v_share public.roadsheet_share;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  IF p_role NOT IN ('venue', 'performer', 'tech_manager', 'wall') THEN
    RAISE EXCEPTION 'role must be venue|performer|tech_manager|wall' USING ERRCODE = '22023';
  END IF;

  SELECT project_id, workspace_id INTO v_project, v_ws
  FROM public.performance WHERE id = p_performance_id AND deleted_at IS NULL;
  IF v_project IS NULL THEN
    RAISE EXCEPTION 'performance not found' USING ERRCODE = '42501';
  END IF;
  IF NOT public.has_permission(v_project, 'edit:performance') THEN
    RAISE EXCEPTION 'edit:performance required' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.roadsheet_share (token, workspace_id, performance_id, role, created_by, expires_at)
  VALUES (
    replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
    v_ws, p_performance_id, p_role, v_caller,
    private.roadsheet_share_default_expiry(p_performance_id)
  )
  RETURNING * INTO v_share;
  RETURN v_share;
END;
$$;

-- ── 3 · lo que lee la pared ──────────────────────────────────────────────────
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

-- ── 4 · «Hoja sin compartir» no cuenta la pared ──────────────────────────────
CREATE OR REPLACE FUNCTION public.list_roadsheet_share_counts(p_performance_ids uuid[])
 RETURNS TABLE(performance_id uuid, live_count integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  WITH allowed AS (
    SELECT p.id
    FROM public.performance p
    WHERE p.id = ANY (coalesce(p_performance_ids, '{}'::uuid[]))
      AND p.deleted_at IS NULL
      AND p.project_id = ANY (public.accessible_project_ids('edit:performance'))
  )
  SELECT a.id AS performance_id,
         count(rs.id)::integer AS live_count
  FROM allowed a
  LEFT JOIN public.roadsheet_share rs
    ON rs.performance_id = a.id
   AND rs.role <> 'wall'
   AND rs.revoked_at IS NULL
   AND (rs.expires_at IS NULL OR rs.expires_at > now())
  GROUP BY a.id;
$function$;

COMMENT ON FUNCTION public.list_roadsheet_share_counts(uuid[]) IS
  'Count of active (non-revoked, non-expired) roadsheet shares per performance for callers holding edit:performance, without the dressing-room screen''s links (ADR-329: a wall link shares no sheet). Batched replacement for per-row list_roadsheet_shares calls in missing-facts.';
