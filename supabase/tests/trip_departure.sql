-- Local check of 20261129120000_trip_departure (ADR-296). Run with env/q.sh -f;
-- it rolls back. Needs the Cia Demo seed. It makes its own trip today
-- (Barcelona → Zaragoza, «todo el día», one car leg without hour, tied to
-- zaragoza-2 and its bolo) and another without legs. In the seed Anouk is a
-- bare member who reads no project: the test gives her a read membership of
-- Vol Ras inside the transaction.
--   1. Marco (edits) pone la salida a las 9h: el tramo sale a las 9h, el viaje
--      deja de ser «todo el día», con la llegada estimada; ninguna línea en el tablón.
--   2. Deshacer: vuelve «todo el día» y el tramo sin hora. Dos veces, no.
--   3. Anouk (va, no edita) no puede poner la hora planeada; sí «salimos ahora»:
--      la salida real, quién, y una línea suya en el tablón del bolo.
--   4. Deshacer de Anouk: la línea se borra, la salida real vuelve a null.
--      Marco no deshace lo de Anouk.
--   5. «Salimos ahora» con una hora de mañana o de hace 13 h, no; una llegada
--      antes de la salida, no; la hora planeada otro día, no.
--   6. Júlia dijo «no voy»: no puede decir que salen. Sin nadie con «voy» en el
--      viaje, quien va a la función sí.
--   7. Un viaje sin tramos: empieza a la salida y acaba a la llegada estimada.
--   8. Los permisos que lee la pantalla.
BEGIN;
INSERT INTO public.membership (workspace_id, level, project_id, user_id, container_verb, accepted_at)
VALUES ('01a2227d-ee64-7d2c-b3b4-720222709430', 'project', 'aa5089af-9905-4e33-883c-a0430a8bf15b',
        '25757e7d-723e-49df-9994-c4918219547b', 'view', now());

DO $$
DECLARE
  v_ws    uuid := '01a2227d-ee64-7d2c-b3b4-720222709430';
  v_proj  uuid := 'aa5089af-9905-4e33-883c-a0430a8bf15b';
  v_perf  uuid := '69a40bc9-f264-4e17-ae6c-096876c19944';
  v_bolo  uuid := 'd6f6b4bc-cd1b-4b32-9b98-39afd71d05e5';
  v_marco_p uuid := '76b53eaf-3e72-4bac-a1be-fe3ef5c2e194';
  v_anouk_p uuid := 'b44a1538-3810-4d88-91b0-8a4c5ec4fa3e';
  v_marco uuid := '0849feff-2df6-46f9-8d49-bc1e8adc5e79';
  v_anouk uuid := '25757e7d-723e-49df-9994-c4918219547b';
  v_trip  uuid := gen_random_uuid();
  v_bare  uuid := gen_random_uuid();
  v_leg   uuid;
  v_tz    text := 'Europe/Madrid';
  v_nine  timestamptz := ((current_date::text || ' 09:00')::timestamp AT TIME ZONE 'Europe/Madrid');
  v_r     jsonb;
  v_d     public.date;
  v_s     public.travel_stage;
  v_n     int;
  v_failed boolean;
  v_julia uuid;
BEGIN
  INSERT INTO public.date (id, workspace_id, project_id, kind, status, title, starts_at, all_day, origin_city, destination_city, performance_id, bolo_id)
  VALUES (v_trip, v_ws, v_proj, 'travel_day', 'confirmed', 'Zzz furgo', (current_date::text || 'T00:00:00Z')::timestamptz, true,
          'Barcelona', 'Zaragoza', v_perf, v_bolo);
  INSERT INTO public.travel_stage (workspace_id, project_id, date_id, position, mode, from_place, from_city, to_place, to_city)
  VALUES (v_ws, v_proj, v_trip, 1, 'car', 'Pujades 100', 'Barcelona', 'Teatro de las Esquinas', 'Zaragoza') RETURNING id INTO v_leg;
  INSERT INTO public.commitment_person (workspace_id, project_id, date_id, person_id, state)
  VALUES (v_ws, v_proj, v_trip, v_marco_p, 'going'), (v_ws, v_proj, v_trip, v_anouk_p, 'going');

  -- ── 1. Marco pone las 9h ──
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_marco, 'role', 'authenticated')::text, true);
  v_r := public.trip_departure(v_trip, v_nine, v_nine + interval '3 hours 40 minutes');
  SELECT * INTO v_d FROM public.date WHERE id = v_trip;
  SELECT * INTO v_s FROM public.travel_stage WHERE id = v_leg;
  ASSERT v_s.depart_at = v_nine AND v_s.arrive_at IS NULL, '1. the leg leaves at 9h';
  ASSERT NOT v_d.all_day AND v_d.starts_at = v_nine, '1. no longer all day: ' || v_r::text;
  ASSERT v_d.arrive_eta = v_nine + interval '3 hours 40 minutes' AND v_d.departed_at IS NULL, '1. the estimate, no real departure';
  ASSERT NOT (v_r->>'posted')::boolean, '1. a plan says nothing on the board';

  -- ── 2. Deshacer ──
  PERFORM public.trip_departure_undo(v_trip);
  SELECT * INTO v_d FROM public.date WHERE id = v_trip;
  SELECT * INTO v_s FROM public.travel_stage WHERE id = v_leg;
  ASSERT v_d.all_day AND v_d.arrive_eta IS NULL AND v_s.depart_at IS NULL, '2. back to all day';
  v_failed := false;
  BEGIN PERFORM public.trip_departure_undo(v_trip); EXCEPTION WHEN invalid_parameter_value THEN v_failed := true; END;
  ASSERT v_failed, '2. nothing to undo twice';

  -- ── 3. Anouk ──
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_anouk, 'role', 'authenticated')::text, true);
  v_failed := false;
  BEGIN PERFORM public.trip_departure(v_trip, v_nine); EXCEPTION WHEN insufficient_privilege THEN v_failed := true; END;
  ASSERT v_failed, '3. who goes does not plan the hour';
  v_r := public.trip_departure(v_trip, now() - interval '10 minutes', now() + interval '3 hours', true);
  SELECT * INTO v_d FROM public.date WHERE id = v_trip;
  ASSERT v_d.departed_at IS NOT NULL, '3. the real departure';
  ASSERT v_d.departed_by = v_anouk AND NOT v_d.all_day, '3. who said it';
  ASSERT (v_r->>'posted')::boolean, '3. a line on the bolo board';
  SELECT count(*) INTO v_n FROM public.message m JOIN public.thread t ON t.id = m.thread_id
  WHERE t.bolo_id = v_bolo AND m.author_id = v_anouk AND m.body LIKE 'Salimos a las %llegamos hacia las % (Barcelona → Zaragoza)' AND m.deleted_at IS NULL;
  ASSERT v_n = 1, '3. «Salimos a las … · llegamos hacia las … (Barcelona → Zaragoza)»';

  -- ── 4. Marco no deshace lo de Anouk; ella sí ──
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_marco, 'role', 'authenticated')::text, true);
  v_failed := false;
  BEGIN PERFORM public.trip_departure_undo(v_trip); EXCEPTION WHEN invalid_parameter_value THEN v_failed := true; END;
  ASSERT v_failed, '4. only who did it undoes it';
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_anouk, 'role', 'authenticated')::text, true);
  PERFORM public.trip_departure_undo(v_trip);
  SELECT * INTO v_d FROM public.date WHERE id = v_trip;
  ASSERT v_d.departed_at IS NULL AND v_d.all_day, '4. undone';
  SELECT count(*) INTO v_n FROM public.message m JOIN public.thread t ON t.id = m.thread_id
  WHERE t.bolo_id = v_bolo AND m.author_id = v_anouk AND m.body LIKE 'Salimos a las %' AND m.deleted_at IS NULL;
  ASSERT v_n = 0, '4. the line goes with it';

  -- ── 5. Horas fuera de sitio ──
  v_failed := false;
  BEGIN PERFORM public.trip_departure(v_trip, now() + interval '1 day', NULL, true); EXCEPTION WHEN invalid_parameter_value THEN v_failed := true; END;
  ASSERT v_failed, '5. not tomorrow';
  v_failed := false;
  BEGIN PERFORM public.trip_departure(v_trip, now() - interval '13 hours', NULL, true); EXCEPTION WHEN invalid_parameter_value THEN v_failed := true; END;
  ASSERT v_failed, '5. not 13 hours ago';
  v_failed := false;
  BEGIN PERFORM public.trip_departure(v_trip, now(), now() - interval '1 hour', true); EXCEPTION WHEN invalid_parameter_value THEN v_failed := true; END;
  ASSERT v_failed, '5. the arrival after the departure';
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_marco, 'role', 'authenticated')::text, true);
  v_failed := false;
  BEGIN PERFORM public.trip_departure(v_trip, v_nine + interval '1 day'); EXCEPTION WHEN invalid_parameter_value THEN v_failed := true; END;
  ASSERT v_failed, '5. the planned hour on the trip''s day';

  -- ── 6. «No voy», y sin nadie con «voy» ──
  SELECT person_id INTO v_julia FROM public.workspace_person WHERE workspace_id = v_ws AND person_id <> v_marco_p AND person_id <> v_anouk_p LIMIT 1;
  ASSERT NOT private.trip_goer(v_trip, v_julia), '6. someone not going is not a goer';
  INSERT INTO public.commitment_person (workspace_id, project_id, date_id, person_id, state) VALUES (v_ws, v_proj, v_trip, v_julia, 'not_going');
  ASSERT NOT private.trip_goer(v_trip, v_julia), '6. «no voy» never';
  DELETE FROM public.commitment_person WHERE date_id = v_trip AND state = 'going';
  INSERT INTO public.commitment_person (workspace_id, project_id, performance_id, person_id, state)
  VALUES (v_ws, v_proj, v_perf, v_anouk_p, 'going') ON CONFLICT DO NOTHING;
  IF EXISTS (SELECT 1 FROM public.commitment_person WHERE performance_id = v_perf AND person_id = v_anouk_p AND state = 'going') THEN
    ASSERT private.trip_goer(v_trip, v_anouk_p), '6. nobody said «voy» to the trip: who goes to the show';
  END IF;

  -- ── 7. Sin tramos ──
  INSERT INTO public.date (id, workspace_id, project_id, kind, status, title, starts_at, all_day, origin_city, destination_city)
  VALUES (v_bare, v_ws, v_proj, 'travel_day', 'confirmed', 'Zzz sin tramos', (current_date::text || 'T00:00:00Z')::timestamptz, true, 'Barcelona', 'Zaragoza');
  PERFORM public.trip_departure(v_bare, v_nine, v_nine + interval '3 hours');
  SELECT * INTO v_d FROM public.date WHERE id = v_bare;
  ASSERT v_d.starts_at = v_nine AND v_d.ends_at = v_nine + interval '3 hours' AND NOT v_d.all_day, '7. from the departure to the estimate';

  -- ── 8. Lo que lee la pantalla ──
  v_r := public.trip_departure_rights(v_trip);
  ASSERT (v_r->>'edit')::boolean AND (v_r->>'go')::boolean AND v_r->>'tz' = v_tz, '8. Marco edits: ' || v_r::text;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_anouk, 'role', 'authenticated')::text, true);
  v_r := public.trip_departure_rights(v_trip);
  ASSERT NOT (v_r->>'edit')::boolean, '8. Anouk does not edit: ' || v_r::text;
  RAISE NOTICE 'trip_departure: all checks passed';
END;
$$;
ROLLBACK;
