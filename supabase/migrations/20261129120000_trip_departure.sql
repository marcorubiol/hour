-- «¿A qué hora salís?» y «Salimos ahora» (repaso 29-11, ADR-296).
--
-- Marco, de gira: «Mi viaje sale como "todo el día", pero no es verdad: lo
-- único que no había decidido es a qué hora salimos.» Un toque pone la hora
-- de salida (el viaje y su primer tramo); el día del viaje, «Salimos ahora»
-- apunta la salida real y avisa en el tablón del bolo, sin alarma.
--
--   · `date.departed_at` / `departed_by`: la salida real, y quién la dijo.
--   · `date.arrive_eta`: la llegada estimada del primer tramo (o del viaje sin
--     tramos), calculada al poner la salida (la ruta con tráfico, si no la
--     duración escrita). Una estimación, no la hora escrita del tramo.
--   · `trip_departure`: la hora planeada la pone quien edita el viaje
--     (`edit:performance`, la regla de `date_update`); la salida real, también
--     quien va en ese viaje (dijo «voy»; si nadie contestó al viaje, quien va
--     a su función). Solo el día del viaje, y con una hora de hasta 12 h antes.
--   · `trip_departure_undo`: «Deshacer» del aviso, por quien lo hizo, en los
--     10 minutos siguientes. Lo de antes se guarda en el servidor
--     (`private.trip_departure_undo`), nunca lo manda el cliente: quien va y no
--     edita no puede escribir otras horas por ahí.
-- Ninguna posición del móvil llega a la base: la detección compara en el
-- dispositivo y solo manda la hora que la persona confirma.

ALTER TABLE public.date
  ADD COLUMN departed_at timestamptz,
  ADD COLUMN departed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN arrive_eta  timestamptz;

COMMENT ON COLUMN public.date.departed_at IS 'ADR-296: la salida real del viaje («Salimos ahora»), null sin salir.';
COMMENT ON COLUMN public.date.arrive_eta IS 'ADR-296: llegada estimada del primer tramo al poner la salida; una estimación, no una hora escrita.';

CREATE TABLE private.trip_departure_undo (
  date_id    uuid PRIMARY KEY REFERENCES public.date(id) ON DELETE CASCADE,
  by_user    uuid NOT NULL,
  at         timestamptz NOT NULL DEFAULT now(),
  before     jsonb NOT NULL,
  -- Lo que la salida dejó: el deshacer solo vuelve atrás si sigue así (nadie lo ha cambiado después).
  after      jsonb NOT NULL,
  message_id uuid
);
REVOKE ALL ON private.trip_departure_undo FROM PUBLIC, anon, authenticated;

-- ¿Va esta persona en este viaje? Dijo «voy» al viaje; o nadie dijo «voy» al
-- viaje y ella va a su función (dijo «voy» o está en el reparto). Quien dijo
-- «no voy» al viaje, nunca.
CREATE OR REPLACE FUNCTION private.trip_goer(p_date_id uuid, p_person uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT p_person IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.date d
    WHERE d.id = p_date_id AND d.deleted_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM public.commitment_person cp
                      WHERE cp.date_id = d.id AND cp.person_id = p_person AND cp.state = 'not_going')
      AND (
        EXISTS (SELECT 1 FROM public.commitment_person cp
                WHERE cp.date_id = d.id AND cp.person_id = p_person AND cp.state = 'going')
        OR (NOT EXISTS (SELECT 1 FROM public.commitment_person cp WHERE cp.date_id = d.id AND cp.state = 'going')
            AND d.performance_id IS NOT NULL
            AND (EXISTS (SELECT 1 FROM public.commitment_person cp
                         WHERE cp.performance_id = d.performance_id AND cp.person_id = p_person AND cp.state = 'going')
                 OR EXISTS (SELECT 1 FROM public.crew_assignment ca
                            WHERE ca.performance_id = d.performance_id AND ca.person_id = p_person AND ca.deleted_at IS NULL)))));
$$;
REVOKE ALL ON FUNCTION private.trip_goer(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- El reloj del viaje: el de su salida (la zona del primer tramo), si no la
-- sala, si no el espacio. Una gira por Canarias o Portugal sale a su hora.
CREATE OR REPLACE FUNCTION private.trip_timezone(p_date public.date)
RETURNS text
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT coalesce(
    (SELECT nullif(s.depart_tz, '') FROM public.travel_stage s WHERE s.date_id = p_date.id ORDER BY s.position LIMIT 1),
    (SELECT nullif(v.timezone, '') FROM public.venue v WHERE v.id = p_date.venue_id),
    (SELECT nullif(w.timezone, '') FROM public.workspace w WHERE w.id = p_date.workspace_id),
    'Europe/Madrid');
$$;
REVOKE ALL ON FUNCTION private.trip_timezone(public.date) FROM PUBLIC, anon, authenticated;

-- El día del viaje, en su reloj: el guardado si es «todo el día».
CREATE OR REPLACE FUNCTION private.trip_day(p_date public.date)
RETURNS date
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT CASE WHEN p_date.all_day THEN (p_date.starts_at AT TIME ZONE 'UTC')::date
              ELSE (p_date.starts_at AT TIME ZONE private.trip_timezone(p_date))::date END;
$$;
REVOKE ALL ON FUNCTION private.trip_day(public.date) FROM PUBLIC, anon, authenticated;

-- Lo que la pantalla necesita saber antes de enseñar los botones.
CREATE OR REPLACE FUNCTION public.trip_departure_rights(p_date_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_date   public.date;
  v_person uuid;
  v_tz     text;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_date FROM public.date WHERE id = p_date_id AND deleted_at IS NULL;
  IF v_date.id IS NULL OR NOT public.has_permission(v_date.project_id, 'read:performance') THEN
    RETURN NULL;
  END IF;
  SELECT person_id INTO v_person FROM public.user_profile WHERE user_id = v_caller;
  v_tz := private.trip_timezone(v_date);
  RETURN jsonb_build_object(
    'edit', public.has_permission(v_date.project_id, 'edit:performance'),
    'go', public.has_permission(v_date.project_id, 'edit:performance') OR private.trip_goer(v_date.id, v_person),
    'tz', v_tz,
    'day', private.trip_day(v_date),
    'today', (now() AT TIME ZONE v_tz)::date,
    'undo', EXISTS (SELECT 1 FROM private.trip_departure_undo u
                    WHERE u.date_id = v_date.id AND u.by_user = v_caller AND u.at > now() - interval '10 minutes'));
END;
$$;

-- Lo que una salida toca, para deshacerla y para saber si alguien lo cambió después.
CREATE OR REPLACE FUNCTION private.trip_departure_snapshot(p_date public.date, p_leg public.travel_stage)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT jsonb_build_object(
    'starts_at', p_date.starts_at, 'ends_at', p_date.ends_at, 'all_day', p_date.all_day,
    'departed_at', p_date.departed_at, 'departed_by', p_date.departed_by, 'arrive_eta', p_date.arrive_eta,
    'leg', CASE WHEN p_leg.id IS NULL THEN NULL
      ELSE jsonb_build_object('id', p_leg.id, 'depart_at', p_leg.depart_at, 'arrive_at', p_leg.arrive_at) END);
$$;
REVOKE ALL ON FUNCTION private.trip_departure_snapshot(public.date, public.travel_stage) FROM PUBLIC, anon, authenticated;

-- LA SALIDA. `p_real` = «salimos ahora» (o «sí, salimos a las 9h05»).
CREATE OR REPLACE FUNCTION public.trip_departure(
  p_date_id uuid,
  p_at      timestamptz,
  p_eta     timestamptz DEFAULT NULL,
  p_real    boolean DEFAULT false
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_date   public.date;
  v_leg    public.travel_stage;
  v_person uuid;
  v_name   text;
  v_edit   boolean;
  v_tz     text;
  v_day    date;
  v_multi  boolean;
  v_before jsonb;
  v_arrive timestamptz;
  v_start  timestamptz;
  v_end    timestamptz;
  v_bolo   uuid;
  v_thread uuid;
  v_msg    public.message;
  v_body   text;
  v_route  text;
  v_perf   uuid;
  v_hours  boolean;
  v_after  jsonb;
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

  -- «Salimos ahora» dos veces (otro móvil, la detección): la primera manda,
  -- nada se mueve ni se repite en el tablón, y su «Deshacer» sigue valiendo.
  IF p_real AND v_date.departed_at IS NOT NULL THEN
    RETURN jsonb_build_object(
      'id', v_date.id, 'starts_at', v_date.starts_at, 'ends_at', v_date.ends_at, 'all_day', v_date.all_day,
      'departed_at', v_date.departed_at, 'arrive_eta', v_date.arrive_eta, 'posted', false, 'already', true);
  END IF;

  v_tz := private.trip_timezone(v_date);
  v_day := private.trip_day(v_date);
  v_multi := v_date.ends_at IS NOT NULL AND CASE WHEN v_date.all_day
    THEN (v_date.ends_at AT TIME ZONE 'UTC')::date > v_day
    ELSE (v_date.ends_at AT TIME ZONE v_tz)::date > v_day END;

  IF p_real THEN
    IF (now() AT TIME ZONE v_tz)::date <> v_day THEN
      RAISE EXCEPTION 'only on the day of the trip' USING ERRCODE = '22023';
    END IF;
    IF p_at > now() + interval '5 minutes' OR p_at < now() - interval '12 hours' THEN
      RAISE EXCEPTION 'a departure is now or a little before' USING ERRCODE = '22023';
    END IF;
  ELSIF (p_at AT TIME ZONE v_tz)::date <> v_day THEN
    RAISE EXCEPTION 'the departure is on the day of the trip' USING ERRCODE = '22023';
  END IF;
  IF p_eta IS NOT NULL AND (p_eta <= p_at OR p_eta > p_at + interval '2 days') THEN
    RAISE EXCEPTION 'the arrival comes after the departure' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_leg FROM public.travel_stage WHERE date_id = v_date.id ORDER BY position LIMIT 1 FOR UPDATE;
  -- Un viaje de varios días sin tramos: su hora va en un tramo. Que han
  -- salido sí se puede decir: solo la salida real, sin tocar sus días.
  v_hours := NOT (v_leg.id IS NULL AND v_multi);
  IF NOT v_hours AND NOT p_real THEN
    RAISE EXCEPTION 'a trip of several days takes its hour from a leg' USING ERRCODE = '22023';
  END IF;

  v_before := private.trip_departure_snapshot(v_date, v_leg);

  -- El primer tramo sale a esa hora. Su llegada escrita se queda (es la cita
  -- del destino, ADR-277), salvo si ya no cabe: entonces conserva la duración,
  -- o toma la llegada estimada.
  IF v_hours AND v_leg.id IS NOT NULL THEN
    v_arrive := v_leg.arrive_at;
    IF v_arrive IS NOT NULL AND v_arrive <= p_at THEN
      v_arrive := CASE WHEN v_leg.depart_at IS NOT NULL AND v_leg.arrive_at > v_leg.depart_at
                       THEN p_at + (v_leg.arrive_at - v_leg.depart_at) ELSE p_eta END;
      -- Sin duración escrita, la llegada estimada: un tramo que tenía llegada
      -- solo se queda sin ella si no hay ni duración ni estimación (una llegada
      -- anterior a la salida no cabe: CHECK de travel_stage).
    END IF;
    UPDATE public.travel_stage SET depart_at = p_at, arrive_at = v_arrive, updated_at = now() WHERE id = v_leg.id;
  END IF;

  -- Un viaje de un día toma sus horas de sus tramos (ADR-260 § 5) y deja de
  -- ser «todo el día»; sin tramos, empieza a la salida y acaba a la llegada estimada.
  IF v_hours AND NOT v_multi THEN
    IF v_leg.id IS NOT NULL THEN
      -- `tripSpan`: de la primera salida a la última hora escrita (llegada o salida).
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

  -- Al resto de quien va: una línea en el tablón del bolo, sin alarma (como
  -- «Llego tarde», ADR-270 § 2). Una línea de la persona, no del sistema.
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
      -- La función, solo si cuelga de este bolo y está viva (`guard_message`):
      -- un viaje atado a un bolo y a una función de otro avisa igual.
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
  -- Lo viejo se va (una fila por viaje; pasado el plazo ya no sirve).
  DELETE FROM private.trip_departure_undo WHERE at < now() - interval '1 day';
  INSERT INTO private.trip_departure_undo (date_id, by_user, at, before, after, message_id)
  VALUES (v_date.id, v_caller, now(), v_before, v_after, v_msg.id)
  ON CONFLICT (date_id) DO UPDATE SET by_user = excluded.by_user, at = excluded.at, before = excluded.before,
    after = excluded.after, message_id = excluded.message_id;

  RETURN jsonb_build_object(
    'id', v_date.id, 'starts_at', v_date.starts_at, 'ends_at', v_date.ends_at, 'all_day', v_date.all_day,
    'departed_at', v_date.departed_at, 'arrive_eta', v_date.arrive_eta, 'posted', v_msg.id IS NOT NULL);
END;
$$;

-- «Deshacer»: lo de antes, guardado aquí, por quien lo hizo y en diez minutos.
CREATE OR REPLACE FUNCTION public.trip_departure_undo(p_date_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_undo   private.trip_departure_undo;
  v_b      jsonb;
  v_date   public.date;
  v_leg    public.travel_stage;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_date FROM public.date WHERE id = p_date_id AND deleted_at IS NULL FOR UPDATE;
  IF v_date.id IS NULL OR NOT public.has_permission(v_date.project_id, 'read:performance') THEN
    RAISE EXCEPTION 'trip not found' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_undo FROM private.trip_departure_undo
  WHERE date_id = p_date_id AND by_user = v_caller AND at > now() - interval '10 minutes' FOR UPDATE;
  IF v_undo.date_id IS NULL THEN
    RAISE EXCEPTION 'nothing to undo' USING ERRCODE = '22023';
  END IF;
  -- Alguien lo ha cambiado después (quien edita movió el viaje o el tramo):
  -- el deshacer no pisa su cambio.
  SELECT * INTO v_leg FROM public.travel_stage WHERE id = (v_undo.after->'leg'->>'id')::uuid;
  IF private.trip_departure_snapshot(v_date, v_leg) IS DISTINCT FROM v_undo.after THEN
    RAISE EXCEPTION 'changed since' USING ERRCODE = '22023';
  END IF;
  v_b := v_undo.before;
  UPDATE public.date SET
    starts_at = (v_b->>'starts_at')::timestamptz,
    ends_at = (v_b->>'ends_at')::timestamptz,
    all_day = (v_b->>'all_day')::boolean,
    departed_at = (v_b->>'departed_at')::timestamptz,
    departed_by = (v_b->>'departed_by')::uuid,
    arrive_eta = (v_b->>'arrive_eta')::timestamptz
  WHERE id = p_date_id;
  IF v_b->'leg' IS NOT NULL AND jsonb_typeof(v_b->'leg') = 'object' THEN
    UPDATE public.travel_stage SET
      depart_at = (v_b->'leg'->>'depart_at')::timestamptz,
      arrive_at = (v_b->'leg'->>'arrive_at')::timestamptz,
      updated_at = now()
    WHERE id = (v_b->'leg'->>'id')::uuid AND date_id = p_date_id;
  END IF;
  IF v_undo.message_id IS NOT NULL THEN
    UPDATE public.message SET deleted_at = now() WHERE id = v_undo.message_id AND author_id = v_caller AND deleted_at IS NULL;
  END IF;
  DELETE FROM private.trip_departure_undo WHERE date_id = p_date_id;
  SELECT * INTO v_date FROM public.date WHERE id = p_date_id;
  RETURN jsonb_build_object(
    'id', v_date.id, 'starts_at', v_date.starts_at, 'ends_at', v_date.ends_at, 'all_day', v_date.all_day,
    'departed_at', v_date.departed_at, 'arrive_eta', v_date.arrive_eta);
END;
$$;

REVOKE ALL ON FUNCTION public.trip_departure_rights(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.trip_departure(uuid, timestamptz, timestamptz, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.trip_departure_undo(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.trip_departure_rights(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.trip_departure(uuid, timestamptz, timestamptz, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.trip_departure_undo(uuid) TO authenticated;
