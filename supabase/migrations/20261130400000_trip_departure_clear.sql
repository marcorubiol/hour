-- Quitar la salida (Marco, 30-11, usando la hoja en producción).
--
-- «Tengo que poder borrar, con confirmación, cosas que ahora no se pueden: la
-- salida y las paradas.» Puesta la hora de salida de un viaje (o la salida
-- real, pasado el deshacer de diez minutos), no había forma de quitarla.
--
--   · `trip_departure_clear(p_date_id, p_real)`:
--       - `p_real = false`, la hora planeada: el primer tramo se queda sin hora
--         de salida (su llegada escrita se queda: es la cita) y el viaje de un
--         día vuelve a tomar sus horas de sus tramos; si ninguno tiene hora, o
--         no tiene tramos, vuelve a «todo el día» (el hueco, ADR-310). La
--         llegada estimada se va con ella. Solo quien edita el viaje
--         (`edit:performance`, la regla de `trip_departure`), y solo sin
--         salida real (primero se quita esa).
--       - `p_real = true`, la salida real: `departed_at` y `departed_by`
--         vuelven a null; las horas se quedan. Quien la puso o quien edita el
--         viaje (ADR-297 § 4). La línea del tablón no se toca: es historia
--         de la conversación, como un mensaje.
--     Deja lo de antes en `private.trip_departure_undo` (con `cleared` en
--     `before`), así el «Deshacer» de siempre (`trip_departure_undo`, quien
--     lo hizo, diez minutos, si nadie lo cambió después) lo devuelve.
--   · `trip_departure_rights`: `undo` solo dice el deshacer de una salida
--     puesta, no el de una quitada (la pantalla dice «Deshacer» en la línea
--     «Salís a las…»; el de quitar vive en su propia línea); y `unset`, si
--     quien mira puede quitar la salida real (así la caché del dispositivo
--     no necesita `departed_by`). Misma firma.
--
-- ROLLBACK (sin datos que perder):
--   1. DROP FUNCTION public.trip_departure_clear(uuid, boolean);
--   2. Volver a crear `public.trip_departure_rights` con el cuerpo de
--      `20261129120000_trip_departure.sql` (CREATE OR REPLACE, misma firma;
--      sus GRANT se conservan).
--   Una fila de deshacer con `cleared` que quede, el deshacer viejo la lee
--   igual (ignora la clave) durante sus diez minutos.

CREATE OR REPLACE FUNCTION public.trip_departure_rights(p_date_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_caller uuid := public.current_user_id();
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
    -- Quién puede quitar la salida real: quien la dijo o quien edita.
    'unset', v_date.departed_at IS NOT NULL
             AND (public.has_permission(v_date.project_id, 'edit:performance') OR v_date.departed_by = v_caller),
    'undo', EXISTS (SELECT 1 FROM private.trip_departure_undo u
                    WHERE u.date_id = v_date.id AND u.by_user = v_caller AND u.at > now() - interval '10 minutes'
                      AND NOT coalesce((u.before->>'cleared')::boolean, false)));
END;
$$;

CREATE OR REPLACE FUNCTION public.trip_departure_clear(p_date_id uuid, p_real boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_caller uuid := public.current_user_id();
  v_date   public.date;
  v_leg    public.travel_stage;
  v_edit   boolean;
  v_tz     text;
  v_day    date;
  v_multi  boolean;
  v_before jsonb;
  v_after  jsonb;
  v_start  timestamptz;
  v_end    timestamptz;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_date FROM public.date WHERE id = p_date_id AND deleted_at IS NULL FOR UPDATE;
  IF v_date.id IS NULL OR NOT public.has_permission(v_date.project_id, 'read:performance') THEN
    RAISE EXCEPTION 'trip not found' USING ERRCODE = '42501';
  END IF;
  IF v_date.kind <> 'travel_day' THEN
    RAISE EXCEPTION 'only a trip has a departure' USING ERRCODE = '22023';
  END IF;
  v_edit := public.has_permission(v_date.project_id, 'edit:performance');
  SELECT * INTO v_leg FROM public.travel_stage WHERE date_id = v_date.id ORDER BY position LIMIT 1 FOR UPDATE;
  v_before := private.trip_departure_snapshot(v_date, v_leg);

  IF p_real THEN
    -- La salida real: quien la puso, o quien edita el viaje.
    IF v_date.departed_at IS NULL THEN
      RAISE EXCEPTION 'the trip has not left' USING ERRCODE = '22023';
    END IF;
    IF NOT v_edit AND v_date.departed_by IS DISTINCT FROM v_caller THEN
      RAISE EXCEPTION 'only who said it left, or who edits the trip' USING ERRCODE = '42501';
    END IF;
    UPDATE public.date SET departed_at = NULL, departed_by = NULL WHERE id = v_date.id;
  ELSE
    -- La hora planeada: quien edita el viaje, y sin salida real.
    IF NOT v_edit THEN
      RAISE EXCEPTION 'only who edits the trip' USING ERRCODE = '42501';
    END IF;
    IF v_date.departed_at IS NOT NULL THEN
      RAISE EXCEPTION 'it already left: take off the departure first' USING ERRCODE = '22023';
    END IF;
    v_tz := private.trip_timezone(v_date);
    v_day := private.trip_day(v_date);
    v_multi := v_date.ends_at IS NOT NULL AND CASE WHEN v_date.all_day
      THEN (v_date.ends_at AT TIME ZONE 'UTC')::date > v_day
      ELSE (v_date.ends_at AT TIME ZONE v_tz)::date > v_day END;
    IF (v_leg.id IS NULL OR v_leg.depart_at IS NULL) AND (v_date.all_day OR v_multi) AND v_date.arrive_eta IS NULL THEN
      RAISE EXCEPTION 'the trip has no departure hour' USING ERRCODE = '22023';
    END IF;

    IF v_leg.id IS NOT NULL THEN
      UPDATE public.travel_stage SET depart_at = NULL, updated_at = now() WHERE id = v_leg.id;
    END IF;
    -- Un viaje de un día vuelve a tomar sus horas de sus tramos (ADR-260 § 5);
    -- sin ninguna, o sin tramos, vuelve a «todo el día»: el hueco.
    IF NOT v_multi THEN
      SELECT min(s.depart_at), max(greatest(s.arrive_at, s.depart_at))
        INTO v_start, v_end
      FROM public.travel_stage s WHERE s.date_id = v_date.id;
      IF v_start IS NULL THEN
        UPDATE public.date
        SET all_day = true, starts_at = (v_day::text || 'T00:00:00Z')::timestamptz, ends_at = NULL
        WHERE id = v_date.id;
      ELSE
        UPDATE public.date
        SET all_day = false, starts_at = v_start, ends_at = CASE WHEN v_end > v_start THEN v_end ELSE NULL END
        WHERE id = v_date.id;
      END IF;
    END IF;
    UPDATE public.date SET arrive_eta = NULL WHERE id = v_date.id;
  END IF;

  SELECT * INTO v_date FROM public.date WHERE id = v_date.id;
  SELECT * INTO v_leg FROM public.travel_stage WHERE id = v_leg.id;
  v_after := private.trip_departure_snapshot(v_date, v_leg);
  DELETE FROM private.trip_departure_undo WHERE at < now() - interval '1 day';
  INSERT INTO private.trip_departure_undo (date_id, by_user, at, before, after, message_id)
  VALUES (v_date.id, v_caller, now(), v_before || jsonb_build_object('cleared', true), v_after, NULL)
  ON CONFLICT (date_id) DO UPDATE SET by_user = excluded.by_user, at = excluded.at, before = excluded.before,
    after = excluded.after, message_id = excluded.message_id;

  RETURN jsonb_build_object(
    'id', v_date.id, 'starts_at', v_date.starts_at, 'ends_at', v_date.ends_at, 'all_day', v_date.all_day,
    'departed_at', v_date.departed_at, 'arrive_eta', v_date.arrive_eta);
END;
$$;

REVOKE ALL ON FUNCTION public.trip_departure_clear(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.trip_departure_clear(uuid, boolean) TO authenticated;
