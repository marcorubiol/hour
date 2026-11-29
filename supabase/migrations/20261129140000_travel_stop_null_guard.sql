-- Una sesión sin persona quitaba paradas ajenas (agujero de 20261129100000).
--
-- `private.may_change_travel_stop` compara `added_by = private.my_person_id()`.
-- Para un login sin persona en `user_profile` (`my_person_id()` es NULL) y una
-- parada con `added_by`, esa comparación da NULL, no false; el OR y el AND
-- de la función devuelven NULL, `NOT NULL` es NULL y el `IF ... THEN RAISE` de
-- `remove_travel_stop` y `set_travel_stop_note` no salta: borraba o cambiaba
-- la nota. Comprobado en producción el 29-11 con el login externo de los
-- tests RLS (de otro espacio, sin persona): `set_travel_stop_note` 200 y
-- `remove_travel_stop` 204 sobre una parada privada de `playwright`.
--
-- `remove_travel_ticket` (20261128190000) tiene el mismo patrón dentro del
-- espacio: un miembro que lee el viaje, sin editarlo y sin persona, quitaba
-- el billete de otro (al de otro espacio lo paraba el `NOT has_permission`
-- de lectura, que no es NULL).
--
-- Arreglo: la función de permiso nunca devuelve NULL (coalesce) y cada
-- comprobación de las RPC usa `IS NOT TRUE`, que trata NULL como «no».
-- Firmas y cuerpos copiados de 20261129100000 y 20261128190000, las últimas
-- que las definen; CREATE OR REPLACE con la misma firma conserva los grants.

CREATE OR REPLACE FUNCTION private.may_change_travel_stop(p_stop public.travel_stop)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT coalesce(auth.uid() IS NOT NULL AND (
    p_stop.created_by = auth.uid()
    OR (p_stop.added_by IS NOT NULL AND p_stop.added_by = private.my_person_id())
    OR (p_stop.project_id IS NOT NULL AND public.has_permission(p_stop.project_id, 'edit:performance'))
  ) AND (
    -- Y la ve: una privada solo su dueño (lo de arriba ya lo exige para él).
    p_stop.project_id IS NULL OR public.has_permission(p_stop.project_id, 'read:performance')
  ), false);
$$;

CREATE OR REPLACE FUNCTION public.set_travel_stop_note(p_stop_id uuid, p_note text)
RETURNS public.travel_stop
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_row public.travel_stop;
BEGIN
  SELECT * INTO v_row FROM public.travel_stop WHERE id = p_stop_id FOR UPDATE;
  IF v_row.id IS NULL OR private.may_change_travel_stop(v_row) IS NOT TRUE THEN
    RAISE EXCEPTION 'stop % not found', p_stop_id USING ERRCODE = '42501';
  END IF;
  IF char_length(coalesce(p_note, '')) > 500 THEN
    RAISE EXCEPTION 'note too long' USING ERRCODE = '22023';
  END IF;
  UPDATE public.travel_stop SET note = nullif(btrim(coalesce(p_note, '')), '') WHERE id = v_row.id
  RETURNING * INTO v_row;
  RETURN v_row;
END;
$$;

CREATE OR REPLACE FUNCTION public.remove_travel_stop(p_stop_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_row public.travel_stop;
BEGIN
  SELECT * INTO v_row FROM public.travel_stop WHERE id = p_stop_id FOR UPDATE;
  IF v_row.id IS NULL OR private.may_change_travel_stop(v_row) IS NOT TRUE THEN
    RAISE EXCEPTION 'stop % not found', p_stop_id USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.travel_stop WHERE id = v_row.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.remove_travel_ticket(p_ticket_id uuid)
RETURNS TABLE (file_url text, still_used boolean)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_row public.travel_ticket;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_row FROM public.travel_ticket t WHERE t.id = p_ticket_id FOR UPDATE;

  IF v_row.id IS NULL
     OR public.has_permission(v_row.project_id, 'read:performance') IS NOT TRUE
     OR (
       public.has_permission(v_row.project_id, 'edit:performance')
       OR v_row.created_by = auth.uid()
       OR (v_row.person_id IS NOT NULL AND v_row.person_id = private.my_person_id())
     ) IS NOT TRUE THEN
    RAISE EXCEPTION 'ticket % not found', p_ticket_id USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.travel_ticket t WHERE t.id = v_row.id;
  RETURN QUERY SELECT v_row.file_url,
    EXISTS (SELECT 1 FROM public.travel_ticket t WHERE t.file_url = v_row.file_url);
END;
$$;
