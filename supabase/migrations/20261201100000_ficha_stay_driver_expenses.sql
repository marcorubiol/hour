-- Ficha abierta v4 · campos faltantes (habitaciones y quién paga el hotel,
-- quién conduce en un tramo), gastos abiertos a todo el equipo del proyecto
-- (ver y añadir sin `read:money`) y hoja técnica / materiales en la función.
--
--   1. `stay`: columnas `rooms` (habitaciones) y `paid_by` (quién paga el
--      hotel); `private.stay_fill` las limpia y `get_public_roadsheet` las
--      lleva en `stays` para quien viaja.
--   2. `travel_stage`: `driver_person_id` (persona con dossier en el espacio)
--      y `driver_name` (nombre libre si conduce alguien sin dossier);
--      `create_travel_stage` y `update_travel_stage` los aceptan al final con
--      DEFAULT NULL (sin sobrecarga); `private.performance_trips_jsonb` los
--      expone en los tramos.
--   3. `expense`: todo el equipo con `read:performance` ve los gastos y puede
--      añadir uno (+ subir su ticket en `/api/files/ws/:ws/receipt`), además de
--      borrar o corregir los suyos; `set_expense_reimbursed` y editar gastos
--      ajenos siguen en `edit:money`. `expense.project_id` cubre una función o
--      viaje sin bolo ni línea; `create_expense` acepta `p_performance_id` y
--      `p_project_id`, y `list_expenses_for_scope` acepta `p_performance_ids`
--      con paridad exacta con `expense_select`.
--   4. `create_asset_version`: acepta `p_performance_id` (al final, DEFAULT
--      NULL) para colgar hojas técnicas / riders enviados (`outbound`) o
--      recibidos (`inbound`) directamente en la función; `can_edit_workspace_performance`
--      permite subir PDFs privados de uso `asset`.

-- ── 1 · stay: rooms y paid_by ────────────────────────────────────────────────

ALTER TABLE public.stay
  ADD COLUMN IF NOT EXISTS rooms text CHECK (char_length(rooms) <= 300),
  ADD COLUMN IF NOT EXISTS paid_by text CHECK (char_length(paid_by) <= 200);

COMMENT ON COLUMN public.stay.rooms IS
  'Room breakdown for the stay (e.g. "2 dobles + 1 individual").';
COMMENT ON COLUMN public.stay.paid_by IS
  'Who pays the hotel (e.g. "Sala", "Compañía", "Festival").';

CREATE OR REPLACE FUNCTION private.stay_fill()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  SELECT workspace_id INTO NEW.workspace_id FROM public.project WHERE id = NEW.project_id;
  IF NEW.workspace_id IS NULL THEN
    RAISE EXCEPTION 'project not found' USING ERRCODE = '23503';
  END IF;
  IF NEW.date_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.date WHERE id = NEW.date_id AND project_id = NEW.project_id
  ) THEN
    RAISE EXCEPTION 'the trip belongs to another project' USING ERRCODE = '23514';
  END IF;
  IF NEW.performance_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.performance WHERE id = NEW.performance_id AND project_id = NEW.project_id
  ) THEN
    RAISE EXCEPTION 'the performance belongs to another project' USING ERRCODE = '23514';
  END IF;
  NEW.name := btrim(NEW.name);
  NEW.address := nullif(btrim(coalesce(NEW.address, '')), '');
  NEW.city := nullif(btrim(coalesce(NEW.city, '')), '');
  NEW.phone := nullif(btrim(coalesce(NEW.phone, '')), '');
  NEW.rooms := nullif(btrim(coalesce(NEW.rooms, '')), '');
  NEW.paid_by := nullif(btrim(coalesce(NEW.paid_by, '')), '');
  NEW.notes := nullif(btrim(coalesce(NEW.notes, '')), '');
  RETURN NEW;
END;
$$;

-- ── 2 · travel_stage: driver_person_id y driver_name ─────────────────────────

ALTER TABLE public.travel_stage
  ADD COLUMN IF NOT EXISTS driver_person_id uuid REFERENCES public.person(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS driver_name text CHECK (char_length(driver_name) <= 120);

CREATE INDEX IF NOT EXISTS travel_stage_driver_person_id_idx
  ON public.travel_stage (driver_person_id) WHERE driver_person_id IS NOT NULL;

COMMENT ON COLUMN public.travel_stage.driver_person_id IS
  'Team person driving this leg (must have a live dossier in the workspace).';
COMMENT ON COLUMN public.travel_stage.driver_name IS
  'Free-text driver name when not linked to a person dossier.';

CREATE OR REPLACE FUNCTION private.travel_stage_driver(p_person_id uuid, p_workspace_id uuid)
RETURNS uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  IF p_person_id IS NULL THEN
    RETURN NULL;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.workspace_person
    WHERE person_id = p_person_id AND workspace_id = p_workspace_id AND deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'driver not available' USING ERRCODE = '22023';
  END IF;
  RETURN p_person_id;
END;
$$;

REVOKE ALL ON FUNCTION private.travel_stage_driver(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

DO $$
DECLARE fn record;
BEGIN
  FOR fn IN
    SELECT oid::regprocedure::text AS signature
    FROM pg_proc
    WHERE pronamespace = 'public'::regnamespace
      AND proname IN ('create_travel_stage', 'update_travel_stage')
  LOOP
    EXECUTE format('DROP FUNCTION IF EXISTS %s', fn.signature);
  END LOOP;
END;
$$;

CREATE FUNCTION public.create_travel_stage(
  p_date_id          uuid,
  p_mode             public.transport_mode DEFAULT 'other',
  p_from_city        text DEFAULT NULL,
  p_from_country     text DEFAULT NULL,
  p_from_place       text DEFAULT NULL,
  p_to_city          text DEFAULT NULL,
  p_to_country       text DEFAULT NULL,
  p_to_place         text DEFAULT NULL,
  p_depart_at        timestamptz DEFAULT NULL,
  p_arrive_at        timestamptz DEFAULT NULL,
  p_reference        text DEFAULT NULL,
  p_notes            text DEFAULT NULL,
  p_depart_tz        text DEFAULT NULL,
  p_arrive_tz        text DEFAULT NULL,
  p_from_venue_id    uuid DEFAULT NULL,
  p_to_venue_id      uuid DEFAULT NULL,
  p_driver_person_id uuid DEFAULT NULL,
  p_driver_name      text DEFAULT NULL
) RETURNS public.travel_stage
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_caller   uuid := public.current_user_id();
  v_date     public.date;
  v_position integer;
  v_row      public.travel_stage;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_date
  FROM public.date WHERE id = p_date_id AND deleted_at IS NULL
  FOR UPDATE;

  IF v_date.id IS NULL OR NOT public.has_permission(v_date.project_id, 'edit:performance') THEN
    RAISE EXCEPTION 'date % not found', p_date_id USING ERRCODE = '42501';
  END IF;

  IF v_date.kind <> 'travel_day' THEN
    RAISE EXCEPTION 'only a travel_day has stages' USING ERRCODE = '22023';
  END IF;

  SELECT coalesce(max(position), 0) + 1 INTO v_position
  FROM public.travel_stage WHERE date_id = p_date_id;

  INSERT INTO public.travel_stage (
    workspace_id, project_id, date_id, position, mode,
    from_city, from_country, from_place,
    to_city, to_country, to_place,
    depart_at, arrive_at, depart_tz, arrive_tz,
    from_venue_id, to_venue_id,
    driver_person_id, driver_name,
    reference, notes, created_by
  ) VALUES (
    v_date.workspace_id, v_date.project_id, p_date_id, v_position,
    coalesce(p_mode, 'other'),
    nullif(btrim(coalesce(p_from_city, '')), ''),
    nullif(upper(btrim(coalesce(p_from_country, ''))), ''),
    nullif(btrim(coalesce(p_from_place, '')), ''),
    nullif(btrim(coalesce(p_to_city, '')), ''),
    nullif(upper(btrim(coalesce(p_to_country, ''))), ''),
    nullif(btrim(coalesce(p_to_place, '')), ''),
    p_depart_at, p_arrive_at,
    public.travel_stage_zone(p_depart_tz),
    public.travel_stage_zone(p_arrive_tz),
    public.travel_stage_venue(p_from_venue_id, v_date.workspace_id),
    public.travel_stage_venue(p_to_venue_id, v_date.workspace_id),
    private.travel_stage_driver(p_driver_person_id, v_date.workspace_id),
    nullif(btrim(coalesce(p_driver_name, '')), ''),
    nullif(btrim(coalesce(p_reference, '')), ''),
    nullif(btrim(coalesce(p_notes, '')), ''),
    v_caller
  )
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

CREATE FUNCTION public.update_travel_stage(
  p_stage_id         uuid,
  p_mode             public.transport_mode,
  p_from_city        text DEFAULT NULL,
  p_from_country     text DEFAULT NULL,
  p_from_place       text DEFAULT NULL,
  p_to_city          text DEFAULT NULL,
  p_to_country       text DEFAULT NULL,
  p_to_place         text DEFAULT NULL,
  p_depart_at        timestamptz DEFAULT NULL,
  p_arrive_at        timestamptz DEFAULT NULL,
  p_reference        text DEFAULT NULL,
  p_notes            text DEFAULT NULL,
  p_depart_tz        text DEFAULT NULL,
  p_arrive_tz        text DEFAULT NULL,
  p_from_venue_id    uuid DEFAULT NULL,
  p_to_venue_id      uuid DEFAULT NULL,
  p_driver_person_id uuid DEFAULT NULL,
  p_driver_name      text DEFAULT NULL
) RETURNS public.travel_stage
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_project_id   uuid;
  v_workspace_id uuid;
  v_row          public.travel_stage;
BEGIN
  IF public.current_user_id() IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT s.project_id, s.workspace_id INTO v_project_id, v_workspace_id
  FROM public.travel_stage s
  JOIN public.date d ON d.id = s.date_id AND d.deleted_at IS NULL
  WHERE s.id = p_stage_id;

  IF v_project_id IS NULL OR NOT public.has_permission(v_project_id, 'edit:performance') THEN
    RAISE EXCEPTION 'stage % not found', p_stage_id USING ERRCODE = '42501';
  END IF;

  UPDATE public.travel_stage SET
    mode             = coalesce(p_mode, 'other'),
    from_city        = nullif(btrim(coalesce(p_from_city, '')), ''),
    from_country     = nullif(upper(btrim(coalesce(p_from_country, ''))), ''),
    from_place       = nullif(btrim(coalesce(p_from_place, '')), ''),
    to_city          = nullif(btrim(coalesce(p_to_city, '')), ''),
    to_country       = nullif(upper(btrim(coalesce(p_to_country, ''))), ''),
    to_place         = nullif(btrim(coalesce(p_to_place, '')), ''),
    depart_at        = p_depart_at,
    arrive_at        = p_arrive_at,
    depart_tz        = public.travel_stage_zone(p_depart_tz),
    arrive_tz        = public.travel_stage_zone(p_arrive_tz),
    from_venue_id    = public.travel_stage_venue(p_from_venue_id, v_workspace_id),
    to_venue_id      = public.travel_stage_venue(p_to_venue_id, v_workspace_id),
    driver_person_id = private.travel_stage_driver(p_driver_person_id, v_workspace_id),
    driver_name      = nullif(btrim(coalesce(p_driver_name, '')), ''),
    reference        = nullif(btrim(coalesce(p_reference, '')), ''),
    notes            = nullif(btrim(coalesce(p_notes, '')), '')
  WHERE id = p_stage_id
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.create_travel_stage(
  uuid, public.transport_mode, text, text, text, text, text, text,
  timestamptz, timestamptz, text, text, text, text, uuid, uuid, uuid, text
) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.create_travel_stage(
  uuid, public.transport_mode, text, text, text, text, text, text,
  timestamptz, timestamptz, text, text, text, text, uuid, uuid, uuid, text
) TO authenticated;

REVOKE ALL ON FUNCTION public.update_travel_stage(
  uuid, public.transport_mode, text, text, text, text, text, text,
  timestamptz, timestamptz, text, text, text, text, uuid, uuid, uuid, text
) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.update_travel_stage(
  uuid, public.transport_mode, text, text, text, text, text, text,
  timestamptz, timestamptz, text, text, text, text, uuid, uuid, uuid, text
) TO authenticated;

-- Propagar driver en `private.performance_trips_jsonb` y rooms/paid_by en `get_public_roadsheet`.
CREATE OR REPLACE FUNCTION private.performance_trips_jsonb(
  p_performance_id uuid,
  p_include_meta   boolean DEFAULT false,
  p_bolo_only      boolean DEFAULT false
) RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_perf         public.performance;
  v_live_bolo_id uuid;
  v_perf_tz      text;
  v_prev_day     date;
  v_next_day     date;
  v_result       jsonb;
BEGIN
  SELECT * INTO v_perf
    FROM public.performance p
   WHERE p.id = p_performance_id
     AND p.deleted_at IS NULL;

  IF v_perf.id IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;

  IF v_perf.bolo_id IS NOT NULL THEN
    SELECT b.id INTO v_live_bolo_id
      FROM public.bolo b
     WHERE b.id = v_perf.bolo_id
       AND b.deleted_at IS NULL;
  END IF;

  IF v_perf.line_id IS NOT NULL THEN
    SELECT max(p.performed_at) INTO v_prev_day
      FROM public.performance p
     WHERE p.line_id = v_perf.line_id
       AND p.project_id = v_perf.project_id
       AND p.deleted_at IS NULL
       AND p.status <> 'cancelled'
       AND p.performed_at < v_perf.performed_at;
    SELECT min(p.performed_at) INTO v_next_day
      FROM public.performance p
     WHERE p.line_id = v_perf.line_id
       AND p.project_id = v_perf.project_id
       AND p.deleted_at IS NULL
       AND p.status <> 'cancelled'
       AND p.performed_at > v_perf.performed_at;
  END IF;

  SELECT nullif(pv.timezone, '') INTO v_perf_tz
    FROM public.venue pv
   WHERE pv.id = v_perf.venue_id
     AND pv.deleted_at IS NULL;

  WITH trips AS (
    SELECT
      d.*,
      k.first_day,
      greatest(k.first_day, coalesce(k.end_day, k.first_day)) AS last_day
    FROM public.date d
    LEFT JOIN public.venue tv ON tv.id = d.venue_id AND tv.deleted_at IS NULL
    CROSS JOIN LATERAL (
      SELECT coalesce(nullif(tv.timezone, ''), v_perf_tz, 'UTC') AS tz
    ) z
    CROSS JOIN LATERAL (
      SELECT
        CASE WHEN d.all_day THEN (d.starts_at AT TIME ZONE 'UTC')::date
             ELSE (d.starts_at AT TIME ZONE z.tz)::date END AS first_day,
        CASE WHEN d.ends_at IS NULL THEN NULL
             WHEN d.all_day THEN (d.ends_at AT TIME ZONE 'UTC')::date
             ELSE (d.ends_at AT TIME ZONE z.tz)::date END AS end_day
    ) k
    WHERE d.project_id = v_perf.project_id
      AND d.kind = 'travel_day'
      AND d.status <> 'cancelled'
      AND d.deleted_at IS NULL
  ),
  bound AS (
    SELECT t.*, 'bolo'::text AS link_source
      FROM trips t
     WHERE v_live_bolo_id IS NOT NULL
       AND t.bolo_id = v_live_bolo_id
    UNION ALL
    SELECT t.*, 'line'::text AS link_source
      FROM trips t
     WHERE NOT p_bolo_only
       AND v_perf.line_id IS NOT NULL
       AND t.line_id = v_perf.line_id
       AND t.bolo_id IS NULL
       AND (v_prev_day IS NULL OR t.last_day > v_prev_day)
       AND (v_next_day IS NULL OR t.first_day < v_next_day)
       AND (v_prev_day IS NULL OR (v_perf.performed_at - t.last_day) <= (t.first_day - v_prev_day))
       AND (v_next_day IS NULL OR (t.first_day - v_perf.performed_at) <= (v_next_day - t.last_day))
  ),
  suggested AS (
    SELECT t.*, 'suggested'::text AS link_source
      FROM trips t
     WHERE NOT p_bolo_only
       AND NOT EXISTS (SELECT 1 FROM bound b WHERE b.link_source = 'bolo')
       AND t.bolo_id IS NULL
       AND (v_perf.line_id IS NULL OR t.line_id IS DISTINCT FROM v_perf.line_id)
       AND t.first_day <= v_perf.performed_at
       AND t.last_day >= v_perf.performed_at - 1
  ),
  picked AS (
    SELECT * FROM bound
    UNION ALL
    SELECT * FROM suggested
  )
  SELECT COALESCE(
    jsonb_agg(
      (
        jsonb_build_object(
          'id', d.id,
          'title', d.title,
          'starts_at', d.starts_at,
          'ends_at', d.ends_at,
          'all_day', d.all_day,
          'travel_direction', d.travel_direction,
          'origin_city', d.origin_city,
          'destination_city', d.destination_city,
          'tz', (SELECT nullif(tv.timezone, '') FROM public.venue tv WHERE tv.id = d.venue_id AND tv.deleted_at IS NULL),
          'stages', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
              'mode', ts.mode, 'from_city', ts.from_city, 'from_place', ts.from_place,
              'to_city', ts.to_city, 'to_place', ts.to_place,
              'depart_at', ts.depart_at, 'arrive_at', ts.arrive_at,
              'depart_tz', ts.depart_tz, 'arrive_tz', ts.arrive_tz,
              'driver_person_id', ts.driver_person_id,
              'driver_name', coalesce(
                nullif(btrim(ts.driver_name), ''),
                (SELECT wp.full_name FROM public.workspace_person wp
                 WHERE wp.workspace_id = d.workspace_id AND wp.person_id = ts.driver_person_id
                   AND wp.deleted_at IS NULL LIMIT 1)
              ),
              'reference', ts.reference)
              ORDER BY ts.depart_at, ts.position)
            FROM public.travel_stage ts
            WHERE ts.date_id = d.id AND ts.depart_at IS NOT NULL), '[]'::jsonb),
          'going', COALESCE((
            SELECT jsonb_agg(wp.full_name ORDER BY wp.full_name)
            FROM public.commitment_person c
            JOIN public.workspace_person wp
              ON wp.workspace_id = d.workspace_id AND wp.person_id = c.person_id
             AND wp.deleted_at IS NULL
            WHERE c.date_id = d.id AND c.state = 'going'
              AND nullif(btrim(wp.full_name), '') IS NOT NULL), '[]'::jsonb)
        )
        || CASE WHEN p_include_meta THEN jsonb_build_object(
             'status', d.status,
             'link_source', d.link_source
           ) ELSE '{}'::jsonb END
      )
      ORDER BY d.starts_at, d.id
    ),
    '[]'::jsonb
  ) INTO v_result
  FROM picked d;

  RETURN v_result;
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
             'created_at', n.created_at, 'minutes', n.minutes,
             'milestone', CASE WHEN n.milestone_at IS NULL THEN NULL ELSE jsonb_build_object(
               'kind', n.milestone_kind, 'label', n.milestone_label, 'at', n.milestone_at) END,
             'seen_at', n.seen_at,
             'seen_by', (SELECT nullif(btrim(up.full_name), '') FROM public.user_profile up
                         WHERE up.user_id = n.seen_by))
           FROM public.roadsheet_late_notice n
           WHERE n.share_id = v_share.id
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

-- ── 3 · expense: todo el equipo ve y añade gastos ────────────────────────────

ALTER TABLE public.expense
  ADD COLUMN IF NOT EXISTS project_id uuid REFERENCES public.project(id) ON DELETE CASCADE;

ALTER TABLE public.expense
  DROP CONSTRAINT IF EXISTS expense_exactly_one_parent;

ALTER TABLE public.expense
  ADD CONSTRAINT expense_exactly_one_parent
  CHECK (num_nonnulls(bolo_id, line_id, project_id) = 1);

CREATE INDEX IF NOT EXISTS expense_project_idx
  ON public.expense (project_id)
  WHERE deleted_at IS NULL AND project_id IS NOT NULL;

CREATE OR REPLACE FUNCTION private.project_id_of_expense(p_expense_id uuid)
RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public', 'extensions', 'pg_temp'
AS $$
  SELECT COALESCE(
    (SELECT e.project_id FROM public.expense e WHERE e.id = p_expense_id),
    (SELECT b.project_id FROM public.bolo b JOIN public.expense e ON e.bolo_id = b.id WHERE e.id = p_expense_id),
    (SELECT l.project_id FROM public.line l JOIN public.expense e ON e.line_id = l.id WHERE e.id = p_expense_id)
  );
$$;

DROP POLICY IF EXISTS expense_select ON public.expense;
CREATE POLICY expense_select ON public.expense
  FOR SELECT TO authenticated
  USING (
    deleted_at IS NULL
    AND (
      public.has_permission(private.project_id_of_expense(id), 'read:money')
      OR public.has_permission(private.project_id_of_expense(id), 'read:performance')
    )
  );

DROP POLICY IF EXISTS expense_insert ON public.expense;
CREATE POLICY expense_insert ON public.expense
  FOR INSERT TO authenticated
  WITH CHECK (
    workspace_id = public.current_workspace_id()
    AND (
      public.has_permission(
        COALESCE(
          expense.project_id,
          (SELECT b.project_id FROM public.bolo b WHERE b.id = expense.bolo_id),
          (SELECT l.project_id FROM public.line l WHERE l.id = expense.line_id)
        ), 'edit:money')
      OR public.has_permission(
        COALESCE(
          expense.project_id,
          (SELECT b.project_id FROM public.bolo b WHERE b.id = expense.bolo_id),
          (SELECT l.project_id FROM public.line l WHERE l.id = expense.line_id)
        ), 'read:performance')
    )
  );

DROP POLICY IF EXISTS expense_update ON public.expense;
CREATE POLICY expense_update ON public.expense
  FOR UPDATE TO authenticated
  USING (
    deleted_at IS NULL
    AND (
      public.has_permission(private.project_id_of_expense(id), 'edit:money')
      OR (created_by = public.current_user_id() AND public.has_permission(private.project_id_of_expense(id), 'read:performance'))
    )
  )
  WITH CHECK (
    public.has_permission(
      COALESCE(
        expense.project_id,
        (SELECT b.project_id FROM public.bolo b WHERE b.id = expense.bolo_id),
        (SELECT l.project_id FROM public.line l WHERE l.id = expense.line_id)
      ), 'edit:money')
    OR (
      created_by = public.current_user_id()
      AND public.has_permission(
        COALESCE(
          expense.project_id,
          (SELECT b.project_id FROM public.bolo b WHERE b.id = expense.bolo_id),
          (SELECT l.project_id FROM public.line l WHERE l.id = expense.line_id)
        ), 'read:performance')
    )
  );

CREATE OR REPLACE FUNCTION public.delete_expense(p_expense_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_caller     uuid := public.current_user_id();
  v_project_id uuid;
  v_created_by uuid;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT
    COALESCE(e.project_id, b.project_id, l.project_id),
    e.created_by
  INTO v_project_id, v_created_by
  FROM public.expense e
  LEFT JOIN public.bolo b ON b.id = e.bolo_id
  LEFT JOIN public.line l ON l.id = e.line_id
  WHERE e.id = p_expense_id AND e.deleted_at IS NULL;

  IF v_project_id IS NULL THEN
    RAISE EXCEPTION 'expense not found' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.has_permission(v_project_id, 'edit:money')
    OR (v_created_by = v_caller AND public.has_permission(v_project_id, 'read:performance'))
  ) THEN
    RAISE EXCEPTION 'permission required to delete this expense' USING ERRCODE = '42501';
  END IF;

  UPDATE public.expense
  SET deleted_at = now()
  WHERE id = p_expense_id AND deleted_at IS NULL;
END;
$$;

DO $$
DECLARE fn record;
BEGIN
  FOR fn IN
    SELECT oid::regprocedure::text AS signature
    FROM pg_proc
    WHERE pronamespace = 'public'::regnamespace
      AND proname IN ('create_expense', 'list_expenses_for_scope')
  LOOP
    EXECUTE format('DROP FUNCTION IF EXISTS %s', fn.signature);
  END LOOP;
END;
$$;

CREATE FUNCTION public.create_expense(
  p_bolo_id           uuid DEFAULT NULL::uuid,
  p_line_id           uuid DEFAULT NULL::uuid,
  p_category          public.expense_category DEFAULT 'other'::public.expense_category,
  p_description       text DEFAULT NULL::text,
  p_amount            numeric DEFAULT NULL::numeric,
  p_currency          text DEFAULT 'EUR'::text,
  p_incurred_on       date DEFAULT NULL::date,
  p_notes             text DEFAULT NULL::text,
  p_counterparty      text DEFAULT NULL::text,
  p_paid_by_person_id uuid DEFAULT NULL::uuid,
  p_receipt_url       text DEFAULT NULL::text,
  p_performance_id    uuid DEFAULT NULL::uuid,
  p_project_id        uuid DEFAULT NULL::uuid
) RETURNS public.expense
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller            uuid := public.current_user_id();
  v_workspace_id      uuid;
  v_project_id        uuid;
  v_target_bolo_id    uuid := NULL;
  v_target_line_id    uuid := NULL;
  v_target_project_id uuid := NULL;
  v_perf_bolo_id      uuid;
  v_perf_line_id      uuid;
  v_description       text := nullif(btrim(coalesce(p_description, '')), '');
  v_currency          text := upper(nullif(btrim(coalesce(p_currency, '')), ''));
  v_expense           public.expense;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  IF num_nonnulls(p_bolo_id, p_line_id, p_performance_id, p_project_id) <> 1 THEN
    RAISE EXCEPTION 'exactly one of bolo_id, line_id, performance_id or project_id is required' USING ERRCODE = '22023';
  END IF;
  IF v_description IS NULL THEN
    RAISE EXCEPTION 'description cannot be empty' USING ERRCODE = '22023';
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'amount must be greater than zero' USING ERRCODE = '22023';
  END IF;
  IF v_currency IS NULL OR v_currency !~ '^[A-Z]{3}$' THEN
    RAISE EXCEPTION 'currency must be a 3-letter code' USING ERRCODE = '22023';
  END IF;

  IF p_bolo_id IS NOT NULL THEN
    SELECT workspace_id, project_id INTO v_workspace_id, v_project_id
    FROM public.bolo WHERE id = p_bolo_id AND deleted_at IS NULL;
    v_target_bolo_id := p_bolo_id;
  ELSIF p_line_id IS NOT NULL THEN
    SELECT workspace_id, project_id INTO v_workspace_id, v_project_id
    FROM public.line WHERE id = p_line_id AND deleted_at IS NULL;
    v_target_line_id := p_line_id;
  ELSIF p_performance_id IS NOT NULL THEN
    SELECT workspace_id, project_id, bolo_id, line_id
    INTO v_workspace_id, v_project_id, v_perf_bolo_id, v_perf_line_id
    FROM public.performance WHERE id = p_performance_id AND deleted_at IS NULL;
    IF v_project_id IS NOT NULL THEN
      IF v_perf_bolo_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.bolo WHERE id = v_perf_bolo_id AND deleted_at IS NULL
      ) THEN
        v_target_bolo_id := v_perf_bolo_id;
      ELSIF v_perf_line_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.line WHERE id = v_perf_line_id AND deleted_at IS NULL
      ) THEN
        v_target_line_id := v_perf_line_id;
      ELSE
        v_target_project_id := v_project_id;
      END IF;
    END IF;
  ELSE
    SELECT workspace_id, id INTO v_workspace_id, v_project_id
    FROM public.project WHERE id = p_project_id AND deleted_at IS NULL;
    v_target_project_id := p_project_id;
  END IF;

  IF v_project_id IS NULL THEN
    RAISE EXCEPTION 'parent not found' USING ERRCODE = '42501';
  END IF;
  IF NOT (
    public.has_permission(v_project_id, 'edit:money')
    OR public.has_permission(v_project_id, 'read:performance')
  ) THEN
    RAISE EXCEPTION 'permission required to record an expense' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.expense (
    workspace_id, bolo_id, line_id, project_id, category, description, amount,
    currency, incurred_on, notes, counterparty, created_by, paid_by_person_id, receipt_url
  ) VALUES (
    v_workspace_id, v_target_bolo_id, v_target_line_id, v_target_project_id,
    p_category, v_description,
    round(p_amount, 2), v_currency,
    coalesce(p_incurred_on, CURRENT_DATE),
    nullif(btrim(coalesce(p_notes, '')), ''),
    nullif(btrim(coalesce(p_counterparty, '')), ''),
    v_caller,
    p_paid_by_person_id,
    nullif(btrim(coalesce(p_receipt_url, '')), '')
  ) RETURNING * INTO v_expense;

  RETURN v_expense;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_expense(
  uuid, uuid, public.expense_category, text, numeric, text, date, text, text, uuid, text, uuid, uuid
) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.create_expense(
  uuid, uuid, public.expense_category, text, numeric, text, date, text, text, uuid, text, uuid, uuid
) TO authenticated;

CREATE FUNCTION public.list_expenses_for_scope(
  p_project_ids     uuid[] DEFAULT NULL,
  p_workspace_ids   uuid[] DEFAULT NULL,
  p_line_ids        uuid[] DEFAULT NULL,
  p_bolo_ids        uuid[] DEFAULT NULL,
  p_category        public.expense_category DEFAULT NULL,
  p_limit           integer DEFAULT 200,
  p_performance_ids uuid[] DEFAULT NULL
) RETURNS SETOF public.expense
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_projects uuid[];
BEGIN
  IF public.current_user_id() IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  IF p_limit < 1 OR p_limit > 500 THEN
    RAISE EXCEPTION 'limit must be between 1 and 500' USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE(array_agg(DISTINCT pid), '{}'::uuid[])
  INTO v_projects
  FROM (
    SELECT unnest(public.accessible_project_ids('read:money')) AS pid
    UNION
    SELECT unnest(public.accessible_project_ids('read:performance')) AS pid
  ) u;

  RETURN QUERY
  SELECT e.*
  FROM public.expense e
  WHERE e.deleted_at IS NULL
    AND (p_category IS NULL OR e.category = p_category)
    AND (
      (e.project_id IS NOT NULL AND e.project_id = ANY (v_projects))
      OR EXISTS (
        SELECT 1
        FROM public.line l
        WHERE l.id = e.line_id
          AND l.deleted_at IS NULL
          AND l.project_id = ANY (v_projects)
      )
      OR EXISTS (
        SELECT 1
        FROM public.bolo b
        WHERE b.id = e.bolo_id
          AND b.deleted_at IS NULL
          AND b.project_id = ANY (v_projects)
      )
    )
    AND (
      (
        coalesce(cardinality(p_project_ids), 0) = 0
        AND coalesce(cardinality(p_workspace_ids), 0) = 0
        AND coalesce(cardinality(p_line_ids), 0) = 0
        AND coalesce(cardinality(p_bolo_ids), 0) = 0
        AND coalesce(cardinality(p_performance_ids), 0) = 0
      )
      OR e.workspace_id = ANY (coalesce(p_workspace_ids, '{}'::uuid[]))
      OR e.line_id = ANY (coalesce(p_line_ids, '{}'::uuid[]))
      OR e.bolo_id = ANY (coalesce(p_bolo_ids, '{}'::uuid[]))
      OR e.project_id = ANY (coalesce(p_project_ids, '{}'::uuid[]))
      OR EXISTS (
        SELECT 1 FROM public.line l
        WHERE l.id = e.line_id
          AND l.project_id = ANY (coalesce(p_project_ids, '{}'::uuid[]))
      )
      OR EXISTS (
        SELECT 1 FROM public.bolo b
        WHERE b.id = e.bolo_id
          AND b.project_id = ANY (coalesce(p_project_ids, '{}'::uuid[]))
      )
      OR (
        coalesce(cardinality(p_performance_ids), 0) > 0
        AND EXISTS (
          SELECT 1
          FROM public.performance pf
          WHERE pf.id = ANY (p_performance_ids)
            AND pf.deleted_at IS NULL
            AND (
              (pf.bolo_id IS NOT NULL AND e.bolo_id = pf.bolo_id)
              OR (pf.bolo_id IS NULL AND pf.line_id IS NOT NULL AND e.line_id = pf.line_id)
              OR (pf.bolo_id IS NULL AND pf.line_id IS NULL AND e.project_id = pf.project_id)
            )
        )
      )
    )
  ORDER BY e.incurred_on DESC, e.created_at DESC
  LIMIT p_limit;
END;
$$;

REVOKE ALL ON FUNCTION public.list_expenses_for_scope(
  uuid[], uuid[], uuid[], uuid[], public.expense_category, integer, uuid[]
) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.list_expenses_for_scope(
  uuid[], uuid[], uuid[], uuid[], public.expense_category, integer, uuid[]
) TO authenticated;

CREATE OR REPLACE FUNCTION public.can_add_workspace_expense(p_workspace_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT p_workspace_id IS NOT NULL
    AND public.current_user_id() IS NOT NULL
    AND (
      public.can_edit_workspace_money(p_workspace_id)
      OR EXISTS (
        SELECT 1 FROM public.project p
        WHERE p.workspace_id = p_workspace_id
          AND p.deleted_at IS NULL
          AND public.has_permission(p.id, 'read:performance')
      )
    );
$$;

REVOKE ALL ON FUNCTION public.can_add_workspace_expense(uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.can_add_workspace_expense(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.can_edit_workspace_performance(p_workspace_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT p_workspace_id IS NOT NULL
    AND public.current_user_id() IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM public.project p
      WHERE p.workspace_id = p_workspace_id
        AND p.deleted_at IS NULL
        AND public.has_permission(p.id, 'edit:performance')
    );
$$;

REVOKE ALL ON FUNCTION public.can_edit_workspace_performance(uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.can_edit_workspace_performance(uuid) TO authenticated;

-- ── 4 · asset_version: hojas técnicas / riders también en la función ─────────

DO $$
DECLARE fn record;
BEGIN
  FOR fn IN
    SELECT oid::regprocedure::text AS signature
    FROM pg_proc
    WHERE pronamespace = 'public'::regnamespace
      AND proname = 'create_asset_version'
  LOOP
    EXECUTE format('DROP FUNCTION IF EXISTS %s', fn.signature);
  END LOOP;
END;
$$;

CREATE FUNCTION public.create_asset_version(
  p_line_id        uuid DEFAULT NULL,
  p_kind           public.asset_kind DEFAULT 'other',
  p_url            text DEFAULT NULL,
  p_direction      public.asset_direction DEFAULT 'outbound',
  p_notes          text DEFAULT NULL,
  p_performance_id uuid DEFAULT NULL
) RETURNS public.asset_version
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_caller       uuid := public.current_user_id();
  v_workspace_id uuid;
  v_project_id   uuid;
  v_url          text := nullif(btrim(coalesce(p_url, '')), '');
  v_asset        public.asset_version;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  IF num_nonnulls(p_line_id, p_performance_id) <> 1 THEN
    RAISE EXCEPTION 'exactly one of line_id or performance_id is required' USING ERRCODE = '22023';
  END IF;

  IF v_url IS NULL THEN
    RAISE EXCEPTION 'url cannot be empty' USING ERRCODE = '22023';
  END IF;

  IF p_direction = 'adapted' THEN
    RAISE EXCEPTION 'adapted versions need a source — not supported yet' USING ERRCODE = '22023';
  END IF;

  IF p_line_id IS NOT NULL THEN
    IF p_direction = 'inbound' THEN
      RAISE EXCEPTION 'inbound versions attach to a performance, not a line'
        USING ERRCODE = '22023';
    END IF;
    SELECT workspace_id, project_id INTO v_workspace_id, v_project_id
    FROM public.line
    WHERE id = p_line_id AND deleted_at IS NULL;
  ELSE
    SELECT workspace_id, project_id INTO v_workspace_id, v_project_id
    FROM public.performance
    WHERE id = p_performance_id AND deleted_at IS NULL;
  END IF;

  IF v_project_id IS NULL THEN
    RAISE EXCEPTION 'parent not found' USING ERRCODE = '42501';
  END IF;

  IF NOT public.has_permission(v_project_id, 'edit:performance') THEN
    RAISE EXCEPTION 'edit:performance required to register a material'
      USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.asset_version (
    workspace_id, line_id, performance_id, kind, direction, url, notes, uploaded_by
  ) VALUES (
    v_workspace_id, p_line_id, p_performance_id, p_kind, p_direction, v_url,
    nullif(btrim(coalesce(p_notes, '')), ''),
    v_caller
  )
  RETURNING * INTO v_asset;

  RETURN v_asset;
END;
$$;

REVOKE ALL ON FUNCTION public.create_asset_version(
  uuid, public.asset_kind, text, public.asset_direction, text, uuid
) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.create_asset_version(
  uuid, public.asset_kind, text, public.asset_direction, text, uuid
) TO authenticated;
