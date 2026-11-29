-- Local check of 20261129100000_travel_stop (ADR-293). Run with env/q.sh -f;
-- it rolls back. Needs the Cia Demo seed and its commitments (Anouk goes on
-- the train «Barcelona → Zaragoza» and to zaragoza-1, not on the van; Marco
-- owns the space and goes on nothing). In the seed Anouk is a bare member who
-- reads no project: the test gives her a read membership of Vol Ras inside
-- the transaction.
--   1. Marco (edits the trip) apunta a Google place on the van: a leg stop with
--      only the place_id (the name he sends is dropped), his person as who.
--   2. Twice the same place on the same leg: one stop; a note fills an empty one.
--   3. Anouk goes on the train: her stop is on the leg. Not on the van: it
--      falls to zaragoza-1 (she goes to it), and without a performance to
--      her own day, private.
--   4. Reading: the team reads the leg and performance stops; a private one
--      only its owner.
--   5. The note: Anouk changes hers, not Marco's; Marco (edits) any.
--   6. Removing: Anouk hers, not Marco's; Marco any; a private one only its owner.
--   7. Without Google, the name and address the person wrote are kept.
BEGIN;
DELETE FROM public.travel_stop WHERE workspace_id = '01a2227d-ee64-7d2c-b3b4-720222709430';
INSERT INTO public.membership (workspace_id, level, project_id, user_id, container_verb, accepted_at)
VALUES ('01a2227d-ee64-7d2c-b3b4-720222709430', 'project', 'aa5089af-9905-4e33-883c-a0430a8bf15b',
        '25757e7d-723e-49df-9994-c4918219547b', 'view', now());

CREATE TEMP TABLE ids (k text PRIMARY KEY, v uuid) ON COMMIT DROP;
GRANT ALL ON ids TO authenticated;

DO $$
DECLARE
  v_ws    uuid := '01a2227d-ee64-7d2c-b3b4-720222709430';
  v_train uuid := '01a2227d-eed5-761b-ae28-dbb0a2f16113';
  v_van   uuid := '01a2227d-eed6-7c78-bacc-e3e6a21685e5';
  v_zgz   uuid := '42e24ea9-10a6-401e-82ba-a8675850f6af';
  v_marco uuid := '76b53eaf-3e72-4bac-a1be-fe3ef5c2e194';
  v_anouk uuid := 'b44a1538-3810-4d88-91b0-8a4c5ec4fa3e';
  v_r     jsonb;
  v_s     public.travel_stop;
  v_failed boolean;
BEGIN
  -- ── Marco (owner: edits the trip, goes on nothing) ──
  PERFORM set_config('request.jwt.claims', '{"sub":"0849feff-2df6-46f9-8d49-bc1e8adc5e79","role":"authenticated"}', true);
  v_r := public.pick_company_place(v_ws, current_date, now(), p_google_place_id => 'ChIJcasaPepe', p_name => 'Casa Pepe',
                                   p_address => 'Calle 1', p_stage_id => v_van);
  ASSERT v_r->>'stop' = 'leg', '1. Marco puts it on the van: ' || v_r::text;
  SELECT * INTO v_s FROM public.travel_stop WHERE id = (v_r->>'stop_id')::uuid;
  ASSERT v_s.google_place_id = 'ChIJcasaPepe' AND v_s.name IS NULL AND v_s.address IS NULL, '1. only the place_id is kept';
  ASSERT v_s.added_by = v_marco AND v_s.stage_id = v_van AND v_s.date_id IS NOT NULL AND v_s.project_id IS NOT NULL, '1. who and where';
  INSERT INTO ids VALUES ('marco_van', v_s.id);
  -- 2. Twice: one stop; the note fills it.
  v_r := public.pick_company_place(v_ws, current_date, now(), p_google_place_id => 'ChIJcasaPepe', p_note => 'Pedir mesa fuera', p_stage_id => v_van);
  ASSERT (v_r->>'stop_id')::uuid = v_s.id, '2. the same stop';
  ASSERT (SELECT count(*) FROM public.travel_stop WHERE stage_id = v_van) = 1, '2. one stop on the van';
  ASSERT (SELECT note FROM public.travel_stop WHERE id = v_s.id) = 'Pedir mesa fuera', '2. the note fills the empty one';
  -- A Google id that is a path is refused.
  v_failed := false;
  BEGIN
    PERFORM public.pick_company_place(v_ws, current_date, now(), p_google_place_id => '../x', p_stage_id => v_van);
  EXCEPTION WHEN check_violation THEN v_failed := true;
  END;
  ASSERT v_failed, 'a place id with a path is refused';
  -- Nothing to name: refused.
  v_failed := false;
  BEGIN
    PERFORM public.pick_company_place(v_ws, current_date, now(), p_name => '  ', p_stage_id => v_van);
  EXCEPTION WHEN invalid_parameter_value THEN v_failed := true;
  END;
  ASSERT v_failed, 'a stop needs a place or a name';
  -- Another space''s leg: not found.
  v_failed := false;
  BEGIN
    PERFORM public.pick_company_place(gen_random_uuid(), current_date, now(), p_name => 'X', p_stage_id => v_van);
  EXCEPTION WHEN insufficient_privilege THEN v_failed := true;
  END;
  ASSERT v_failed, 'not a member of that space';

  -- ── Anouk (goes on the train and to zaragoza-1, not on the van) ──
  PERFORM set_config('request.jwt.claims', '{"sub":"25757e7d-723e-49df-9994-c4918219547b","role":"authenticated"}', true);
  v_r := public.pick_company_place(v_ws, current_date, now(), p_name => 'Bar Ñ', p_address => 'Plaza 2', p_note => 'Abre a las 7', p_stage_id => v_train);
  ASSERT v_r->>'stop' = 'leg', '3. Anouk goes on the train: on the leg';
  SELECT * INTO v_s FROM public.travel_stop WHERE id = (v_r->>'stop_id')::uuid;
  -- 7. Without Google: her name and address.
  ASSERT v_s.name = 'Bar Ñ' AND v_s.address = 'Plaza 2' AND v_s.google_place_id IS NULL AND v_s.added_by = v_anouk, '7. her words';
  INSERT INTO ids VALUES ('anouk_train', v_s.id);
  v_r := public.pick_company_place(v_ws, current_date, now(), p_name => 'La Bodeguilla', p_stage_id => v_van, p_performance_id => v_zgz);
  ASSERT v_r->>'stop' = 'day', '3. not on the van: on zaragoza-1, where she goes: ' || v_r::text;
  ASSERT (SELECT performance_id FROM public.travel_stop WHERE id = (v_r->>'stop_id')::uuid) = v_zgz, '3. tied to the performance';
  INSERT INTO ids VALUES ('anouk_perf', (v_r->>'stop_id')::uuid);
  v_r := public.pick_company_place(v_ws, current_date, now(), p_name => 'Kebab', p_at => now() + interval '2 hours');
  ASSERT v_r->>'stop' = 'mine', '3. nothing else: her day, private';
  ASSERT (SELECT day FROM public.travel_stop WHERE id = (v_r->>'stop_id')::uuid) = current_date, '3. the day';
  INSERT INTO ids VALUES ('anouk_mine', (v_r->>'stop_id')::uuid);
END $$;

-- 4. Reading, under RLS.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"0849feff-2df6-46f9-8d49-bc1e8adc5e79","role":"authenticated"}', true);
DO $$ BEGIN
  ASSERT (SELECT count(*) FROM public.travel_stop) = 3, '4. Marco reads the van, the train and zaragoza-1, not Anouk''s private one';
  ASSERT NOT EXISTS (SELECT 1 FROM public.travel_stop WHERE id = (SELECT v FROM ids WHERE k = 'anouk_mine')), '4. not hers';
END $$;
SELECT set_config('request.jwt.claims', '{"sub":"25757e7d-723e-49df-9994-c4918219547b","role":"authenticated"}', true);
DO $$ BEGIN
  ASSERT (SELECT count(*) FROM public.travel_stop) = 4, '4. Anouk reads the four';
  -- The table is read-only: writing goes through the RPCs.
  BEGIN
    UPDATE public.travel_stop SET note = 'x';
    ASSERT false, 'no direct update';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
-- 5 and 6, Anouk: hers yes, Marco''s no.
DO $$
DECLARE v_failed boolean;
BEGIN
  ASSERT (public.set_travel_stop_note((SELECT v FROM ids WHERE k = 'anouk_train'), ' Mejor la terraza ')).note = 'Mejor la terraza', '5. her note';
  v_failed := false;
  BEGIN
    PERFORM public.set_travel_stop_note((SELECT v FROM ids WHERE k = 'marco_van'), 'x');
  EXCEPTION WHEN insufficient_privilege THEN v_failed := true;
  END;
  ASSERT v_failed, '5. not Marco''s note';
  v_failed := false;
  BEGIN
    PERFORM public.remove_travel_stop((SELECT v FROM ids WHERE k = 'marco_van'));
  EXCEPTION WHEN insufficient_privilege THEN v_failed := true;
  END;
  ASSERT v_failed, '6. not Marco''s stop';
  PERFORM public.remove_travel_stop((SELECT v FROM ids WHERE k = 'anouk_perf'));
  ASSERT NOT EXISTS (SELECT 1 FROM public.travel_stop WHERE id = (SELECT v FROM ids WHERE k = 'anouk_perf')), '6. hers goes';
END $$;
-- 5 and 6, Marco: any of the trip; never a private one of someone else.
SELECT set_config('request.jwt.claims', '{"sub":"0849feff-2df6-46f9-8d49-bc1e8adc5e79","role":"authenticated"}', true);
DO $$
DECLARE v_failed boolean;
BEGIN
  PERFORM public.set_travel_stop_note((SELECT v FROM ids WHERE k = 'anouk_train'), '');
  ASSERT (SELECT note FROM public.travel_stop WHERE id = (SELECT v FROM ids WHERE k = 'anouk_train')) IS NULL, '5. Marco empties it';
  PERFORM public.remove_travel_stop((SELECT v FROM ids WHERE k = 'anouk_train'));
  v_failed := false;
  BEGIN
    PERFORM public.remove_travel_stop((SELECT v FROM ids WHERE k = 'anouk_mine'));
  EXCEPTION WHEN insufficient_privilege THEN v_failed := true;
  END;
  ASSERT v_failed, '6. not Anouk''s private one';
END $$;
RESET ROLE;
DO $$ BEGIN
  ASSERT (SELECT count(*) FROM public.travel_stop WHERE workspace_id = '01a2227d-ee64-7d2c-b3b4-720222709430') = 2, 'the van and the private one stay';
  RAISE NOTICE 'travel_stop: all checks passed';
END $$;
ROLLBACK;
