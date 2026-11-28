-- C4 del repaso del 28-11, revisión (ADR-265): «Dijo que sí» creaba el bolo y
-- después una función por fecha, en serie desde el navegador. Si una función
-- fallaba, el bolo quedaba a medias y reintentar creaba otro. Ahora es una
-- sola llamada que crea el bolo y sus funciones en una transacción: o todo, o
-- nada, y reintentar tras un fallo no duplica.
--
-- `public.said_yes(conversación, lugar, ciudad, estado, fechas, caché)`:
--   * SECURITY INVOKER: la conversación se lee con la RLS de quien llama; el
--     bolo y las funciones, por `create_bolo` y `create_performance`, con sus
--     puertas (`edit:money`, `edit:performance`).
--   * Estado: opción, 1.ª opción o confirmado. Fechas sin repetir, en orden.
--   * Devuelve `{ bolo_id, performances }`.
--
-- Según § 34: una función nueva, sin tablas. El Worker que la llama va
-- después. Rollback: DROP FUNCTION public.said_yes(uuid, text, text,
-- performance_status, date[], numeric).

CREATE OR REPLACE FUNCTION public.said_yes(
  p_conversation_id uuid,
  p_venue_name text,
  p_city text,
  p_status performance_status,
  p_days date[] DEFAULT NULL,
  p_fee_amount numeric DEFAULT NULL
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_c    public.conversation;
  v_bolo public.bolo;
  v_day  date;
  v_n    int := 0;
BEGIN
  IF p_status NOT IN ('hold', 'hold_1', 'confirmed') THEN
    RAISE EXCEPTION 'invalid status %', p_status USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_c FROM public.conversation WHERE id = p_conversation_id AND deleted_at IS NULL;
  IF v_c.id IS NULL THEN
    RAISE EXCEPTION 'conversation not found' USING ERRCODE = '42501';
  END IF;
  v_bolo := public.create_bolo(v_c.project_id, nullif(btrim(p_venue_name), ''), nullif(btrim(p_city), ''), NULL,
                               p_fee_amount, 'EUR', v_c.line_id, v_c.id, p_status);
  FOR v_day IN SELECT DISTINCT d FROM unnest(coalesce(p_days, '{}'::date[])) d WHERE d IS NOT NULL ORDER BY d LOOP
    PERFORM public.create_performance(v_c.project_id, v_day, nullif(btrim(p_venue_name), ''), nullif(btrim(p_city), ''),
                                      NULL, p_status, v_c.id, v_c.line_id, v_bolo.id);
    v_n := v_n + 1;
  END LOOP;
  RETURN jsonb_build_object('bolo_id', v_bolo.id, 'performances', v_n);
END;
$function$;

COMMENT ON FUNCTION public.said_yes(uuid, text, text, performance_status, date[], numeric) IS
  'ADR-265 (C4): «Dijo que sí»: el bolo de la conversación y una función por fecha, en una transacción, con las puertas de create_bolo y create_performance.';

REVOKE ALL ON FUNCTION public.said_yes(uuid, text, text, performance_status, date[], numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.said_yes(uuid, text, text, performance_status, date[], numeric) TO authenticated, service_role;
