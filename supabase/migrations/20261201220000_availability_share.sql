-- Tarea 200: calendario de disponibilidad personal compartible (Marco, 01-12).
--
-- Un enlace personal, revocable y con caducidad, que enseña a quien lo abre
-- (público, otra compañía, un programador) solo qué días está ocupada la
-- persona y cuáles libres, y opcionalmente la ciudad («ocupado · Sevilla»).
-- Nunca qué hace: ni proyecto, ni sala, ni título, ni notas, ni caché, ni
-- espacio, ni correo.
--
-- 1. `public.user_availability_share`: el enlace (uno activo por persona),
--    con `show_city`. RLS forzada deny-all, igual que `user_calendar_feed`
--    (ADR-241): solo acceso por RPC.
-- 2. RPC de gestión para `authenticated`, siempre sobre
--    `public.current_user_id()` (ADR-318).
-- 3. `public.get_public_availability(p_token, p_from, p_to)`: anon y
--    authenticated. Cruza los espacios aceptados del dueño cuyo alcance de
--    calendario no es `'none'`, pero SOLO con lo suyo, sea cual sea su
--    alcance (`mine` siempre): funciones donde está en reparto o dijo «voy»
--    (`private.person_is_on_performance`), fechas con su «voy», y sus propios
--    bloqueos `availability_block` en firme (`certainty = 'unavailable'`).
--    Excluye lo cancelado, lo `proposed`, lo contestado `not_going` y lo de
--    un proyecto borrado. La
--    ciudad sale NULL desde SQL cuando `show_city = false`. La ventana se
--    recorta: desde el día 1 del mes actual como pronto, 366 días como mucho.
--
-- Días: la función, por su día guardado (`performed_at` es `date`, como
-- `perfDayKey`); una fecha de día entero, del día guardado de `starts_at` al
-- de `ends_at`; una fecha con hora, en la zona de su sala o de su espacio, y
-- solo abarca varios días si dura 24 h o más (`dateSpanDays`). Tope de 92
-- días por fila, el mismo guarda de erratas que el Planner.
--
-- ADITIVA según § 34: tabla nueva deny-all y funciones nuevas, sin tocar
-- firmas existentes.
--
-- Rollback:
--   DROP FUNCTION IF EXISTS public.get_public_availability(text, date, date);
--   DROP FUNCTION IF EXISTS public.revoke_my_availability_share();
--   DROP FUNCTION IF EXISTS public.update_my_availability_share(boolean);
--   DROP FUNCTION IF EXISTS public.create_my_availability_share(boolean);
--   DROP FUNCTION IF EXISTS public.get_my_availability_share();
--   DROP TABLE IF EXISTS public.user_availability_share;

-- ── 1 · user_availability_share ───────────────────────────────────────────
CREATE TABLE public.user_availability_share (
  id         uuid PRIMARY KEY DEFAULT public.uuid_generate_v7(),
  user_id    uuid NOT NULL REFERENCES public.user_profile(user_id) ON DELETE CASCADE,
  token      text NOT NULL UNIQUE,
  show_city  boolean NOT NULL DEFAULT false,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '1 year'),
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.user_availability_share IS
  'Tarea 200: personal shareable availability link (busy/free days, optional city; never what, where or with whom). Revocable, expiring, one active per user. Deny-all RLS; accessed only through SECURITY DEFINER RPCs.';

CREATE UNIQUE INDEX user_availability_share_one_active_per_user
  ON public.user_availability_share (user_id)
  WHERE revoked_at IS NULL;

CREATE INDEX user_availability_share_active_token_idx
  ON public.user_availability_share (token)
  WHERE revoked_at IS NULL;

ALTER TABLE public.user_availability_share ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_availability_share FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.user_availability_share FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.user_availability_share TO service_role;

CREATE TRIGGER user_availability_share_set_updated_at
BEFORE UPDATE ON public.user_availability_share
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ── 2 · RPC de gestión del enlace ─────────────────────────────────────────
CREATE FUNCTION public.get_my_availability_share()
 RETURNS SETOF public.user_availability_share
 LANGUAGE plpgsql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller uuid := public.current_user_id();
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT *
    FROM public.user_availability_share
    WHERE user_id = v_caller
      AND revoked_at IS NULL
      AND expires_at > now()
    ORDER BY created_at DESC
    LIMIT 1;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_my_availability_share() FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.get_my_availability_share() TO authenticated;

CREATE FUNCTION public.create_my_availability_share(p_show_city boolean DEFAULT false)
 RETURNS public.user_availability_share
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller uuid := public.current_user_id();
  v_share  public.user_availability_share;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  -- Dos POST a la vez se ponen en fila sobre la fila del perfil: el segundo
  -- espera, ve el enlace del primero, lo revoca y emite el suyo, sin chocar
  -- con el índice de «uno activo por persona» (23505).
  PERFORM 1 FROM public.user_profile WHERE user_id = v_caller FOR UPDATE;

  -- Rotar: el enlace anterior muere antes de emitir el nuevo.
  UPDATE public.user_availability_share
  SET revoked_at = now()
  WHERE user_id = v_caller
    AND revoked_at IS NULL;

  INSERT INTO public.user_availability_share (user_id, token, show_city, expires_at)
  VALUES (
    v_caller,
    -- 24 bytes aleatorios en base64 URL-safe sin relleno: 32 caracteres.
    replace(replace(rtrim(encode(extensions.gen_random_bytes(24), 'base64'), '='), '+', '-'), '/', '_'),
    COALESCE(p_show_city, false),
    now() + interval '1 year'
  )
  RETURNING * INTO v_share;

  RETURN v_share;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_my_availability_share(boolean) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.create_my_availability_share(boolean) TO authenticated;

CREATE FUNCTION public.update_my_availability_share(p_show_city boolean)
 RETURNS public.user_availability_share
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller uuid := public.current_user_id();
  v_share  public.user_availability_share;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  IF p_show_city IS NULL THEN
    RAISE EXCEPTION 'show_city must be true or false' USING ERRCODE = '22023';
  END IF;

  UPDATE public.user_availability_share
  SET show_city = p_show_city
  WHERE user_id = v_caller
    AND revoked_at IS NULL
    AND expires_at > now()
  RETURNING * INTO v_share;

  IF v_share.id IS NULL THEN
    RAISE EXCEPTION 'active availability share not found' USING ERRCODE = 'P0002';
  END IF;

  RETURN v_share;
END;
$function$;

REVOKE ALL ON FUNCTION public.update_my_availability_share(boolean) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.update_my_availability_share(boolean) TO authenticated;

CREATE FUNCTION public.revoke_my_availability_share()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller uuid := public.current_user_id();
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  UPDATE public.user_availability_share
  SET revoked_at = now()
  WHERE user_id = v_caller
    AND revoked_at IS NULL;
END;
$function$;

REVOKE ALL ON FUNCTION public.revoke_my_availability_share() FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.revoke_my_availability_share() TO authenticated;

-- ── 3 · get_public_availability (anon + authenticated, por token) ─────────
CREATE FUNCTION public.get_public_availability(
  p_token text,
  p_from  date DEFAULT CURRENT_DATE,
  p_to    date DEFAULT (CURRENT_DATE + 180)
)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_share  public.user_availability_share;
  v_user   uuid;
  v_person uuid;
  v_name   text;
  v_floor  date := date_trunc('month', CURRENT_DATE)::date;
  v_from   date;
  v_to     date;
  v_days   jsonb;
BEGIN
  IF p_token IS NULL OR length(p_token) > 128 THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_share
  FROM public.user_availability_share
  WHERE token = p_token
    AND revoked_at IS NULL
    AND expires_at > now();

  IF v_share.id IS NULL THEN
    RETURN NULL;
  END IF;
  v_user := v_share.user_id;

  -- Solo el nombre de pila (o el nombre visible si no hay), nunca el correo.
  SELECT
    up.person_id,
    COALESCE(
      NULLIF(btrim(up.first_name), ''),
      CASE WHEN up.full_name LIKE '%@%' THEN NULL ELSE NULLIF(btrim(up.full_name), '') END
    )
  INTO v_person, v_name
  FROM public.user_profile up
  WHERE up.user_id = v_user;

  -- Ventana recortada: nada antes del mes actual, como mucho 366 días.
  v_from := GREATEST(COALESCE(p_from, CURRENT_DATE), v_floor);
  v_from := LEAST(v_from, CURRENT_DATE + 730);
  v_to   := COALESCE(p_to, v_from + 180);
  IF v_to < v_from THEN v_to := v_from; END IF;
  IF v_to > v_from + 366 THEN v_to := v_from + 366; END IF;

  WITH included_spaces AS (
    SELECT w.id, w.timezone
    FROM public.membership m
    JOIN public.workspace w ON w.id = m.workspace_id AND w.deleted_at IS NULL
    WHERE m.user_id = v_user
      AND m.level = 'workspace'
      AND m.accepted_at IS NOT NULL
      AND (m.expires_at IS NULL OR m.expires_at > now())
      AND private.effective_calendar_scope(m.workspace_role, m.preset, m.view_scope, m.calendar_scope) <> 'none'
  ),
  perf_days AS (
    SELECT
      p.performed_at AS day,
      COALESCE(NULLIF(btrim(vn.city), ''), NULLIF(btrim(p.city), '')) AS city,
      0 AS rank,
      p.performed_at::timestamp AT TIME ZONE 'UTC' AS at
    FROM public.performance p
    JOIN included_spaces s ON s.id = p.workspace_id
    JOIN public.project pr ON pr.id = p.project_id AND pr.deleted_at IS NULL
    LEFT JOIN public.venue vn ON vn.id = p.venue_id AND vn.deleted_at IS NULL
    WHERE v_person IS NOT NULL
      AND p.deleted_at IS NULL
      AND p.status IN ('hold', 'hold_1', 'hold_2', 'hold_3', 'confirmed', 'done', 'invoiced', 'paid')
      AND p.performed_at BETWEEN v_from AND v_to
      AND private.person_is_on_performance(p.id, v_person)
      AND NOT EXISTS (
        SELECT 1 FROM public.commitment_person cn
        WHERE cn.performance_id = p.id AND cn.person_id = v_person AND cn.state = 'not_going'
      )
  ),
  date_rows AS (
    SELECT
      d.id,
      d.starts_at,
      d.kind,
      CASE WHEN d.all_day THEN (d.starts_at AT TIME ZONE 'UTC')::date
           ELSE (d.starts_at AT TIME ZONE COALESCE(vn.timezone, s.timezone, 'UTC'))::date END AS first_day,
      CASE
        WHEN d.ends_at IS NULL THEN NULL
        WHEN d.all_day THEN (d.ends_at AT TIME ZONE 'UTC')::date
        WHEN d.ends_at - d.starts_at < interval '24 hours' THEN NULL
        ELSE (d.ends_at AT TIME ZONE COALESCE(vn.timezone, s.timezone, 'UTC'))::date
      END AS last_day,
      COALESCE(
        NULLIF(btrim(vn.city), ''),
        CASE WHEN d.kind = 'travel_day' THEN NULLIF(btrim(d.destination_city), '') END,
        NULLIF(btrim(d.city), '')
      ) AS city
    FROM public.date d
    JOIN included_spaces s ON s.id = d.workspace_id
    LEFT JOIN public.project pr ON pr.id = d.project_id
    LEFT JOIN public.venue vn ON vn.id = d.venue_id AND vn.deleted_at IS NULL
    WHERE v_person IS NOT NULL
      AND d.deleted_at IS NULL
      AND (d.project_id IS NULL OR pr.deleted_at IS NULL)
      AND d.status <> 'cancelled'
      AND d.starts_at < (v_to + 2)::timestamp AT TIME ZONE 'UTC'
      AND COALESCE(d.ends_at, d.starts_at) > (v_from - 2)::timestamp AT TIME ZONE 'UTC'
      AND EXISTS (
        SELECT 1 FROM public.commitment_person cg
        WHERE cg.date_id = d.id AND cg.person_id = v_person AND cg.state = 'going'
      )
  ),
  date_days AS (
    SELECT g.day::date AS day, dr.city, 1 AS rank, dr.starts_at AS at
    FROM date_rows dr
    CROSS JOIN LATERAL generate_series(
      dr.first_day::timestamp,
      LEAST(GREATEST(COALESCE(dr.last_day, dr.first_day), dr.first_day), dr.first_day + 91)::timestamp,
      interval '1 day'
    ) AS g(day)
    WHERE g.day::date BETWEEN v_from AND v_to
  ),
  block_days AS (
    SELECT g.day::date AS day, NULL::text AS city, 2 AS rank, NULL::timestamptz AS at
    FROM public.availability_block b
    JOIN included_spaces s ON s.id = b.workspace_id
    CROSS JOIN LATERAL generate_series(
      GREATEST(b.starts_on, v_from)::timestamp,
      LEAST(b.ends_on, v_to, GREATEST(b.starts_on, v_from) + 366)::timestamp,
      interval '1 day'
    ) AS g(day)
    WHERE v_person IS NOT NULL
      AND b.deleted_at IS NULL
      AND b.person_id = v_person
      AND b.certainty = 'unavailable'
      AND b.starts_on <= v_to
      AND b.ends_on >= v_from
  ),
  all_days AS (
    SELECT * FROM perf_days
    UNION ALL SELECT * FROM date_days
    UNION ALL SELECT * FROM block_days
  ),
  per_day AS (
    SELECT
      day,
      -- La ciudad del día: la de la función si hay, si no la de la primera
      -- fecha con ciudad. NULL desde aquí si el dueño no la comparte.
      CASE WHEN v_share.show_city THEN
        (array_agg(city ORDER BY rank, at NULLS LAST) FILTER (WHERE city IS NOT NULL))[1]
      END AS city
    FROM all_days
    GROUP BY day
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object('date', to_char(day, 'YYYY-MM-DD'), 'status', 'busy', 'city', city)
      ORDER BY day
    ),
    '[]'::jsonb
  )
  INTO v_days
  FROM per_day;

  RETURN jsonb_build_object(
    'owner_name', v_name,
    'show_city', v_share.show_city,
    'from', to_char(v_from, 'YYYY-MM-DD'),
    'to', to_char(v_to, 'YYYY-MM-DD'),
    'days', v_days
  );
END;
$function$;

COMMENT ON FUNCTION public.get_public_availability(text, date, date) IS
  'Tarea 200: busy days (and city only when show_city) of the owner of an availability share token, across their workspaces, only their own commitments. Never project, venue, title, notes, fee, workspace or email. NULL for an unknown, revoked or expired token.';

ALTER FUNCTION public.get_public_availability(text, date, date) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.get_public_availability(text, date, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_availability(text, date, date) TO anon, authenticated, service_role;
