-- Local check of 20261128190000_travel_ticket (G4, ADR-291). Run with
-- env/q.sh -f; it rolls back. Needs the Cia Demo seed and its commitments
-- (Anouk goes on «Barcelona → Zaragoza», not on the van; Marco owns the space
-- and does not go). In the seed Anouk is a bare member who reads no project:
-- the test gives her a read membership of Vol Ras inside the transaction.
--   1. A traveller adds her own ticket (no person given: hers), not someone else's.
--   2. Production adds one for Pau and one for the whole group.
--   3. A traveller sees every ticket of her trip; nobody outside sees them.
--   4. Not on the van: no upload, no ticket.
--   5. Removing: hers yes, Pau's no (not even without a person); the file
--      still used or not.
--   6. The upload asks with the folder's space: another space's says no.
--   7. Whose a ticket is when the person goes: production picks, a traveller hers.
--   8. Merging Júlia into Pau moves her tickets: the same file as Pau's goes
--      (his stays), another file stays as his; undoing gives hers back.
-- Repeatable: it clears the two legs' tickets first (inside the transaction).
BEGIN;
DELETE FROM public.travel_ticket
WHERE stage_id IN ('01a2227d-eed5-761b-ae28-dbb0a2f16113', '01a2227d-eed6-7c78-bacc-e3e6a21685e5');
INSERT INTO public.membership (workspace_id, level, project_id, user_id, container_verb, accepted_at)
VALUES ('01a2227d-ee64-7d2c-b3b4-720222709430', 'project', 'aa5089af-9905-4e33-883c-a0430a8bf15b',
        '25757e7d-723e-49df-9994-c4918219547b', 'view', now());
DO $$
DECLARE
  v_ws    uuid := '01a2227d-ee64-7d2c-b3b4-720222709430';
  v_train uuid := '01a2227d-eed5-761b-ae28-dbb0a2f16113';
  v_van   uuid := '01a2227d-eed6-7c78-bacc-e3e6a21685e5';
  v_anouk uuid := 'b44a1538-3810-4d88-91b0-8a4c5ec4fa3e';
  v_pau   uuid := 'cd07fb43-dc41-4af4-b57a-a346ddcdab3c';
  v_url_a text := '/api/files/ws/' || v_ws || '/ticket/' || repeat('a', 32) || '.pdf';
  v_url_p text := '/api/files/ws/' || v_ws || '/ticket/' || repeat('b', 32) || '.jpg';
  v_url_g text := '/api/files/ws/' || v_ws || '/ticket/' || repeat('c', 32) || '.pdf';
  v_t public.travel_ticket;
  v_mine uuid;
  v_paus uuid;
  v_n int;
  v_failed boolean;
  v_rm record;
BEGIN
  -- ── Anouk (performer, goes on the train) ──
  PERFORM set_config('request.jwt.claims', '{"sub":"25757e7d-723e-49df-9994-c4918219547b","role":"authenticated"}', true);
  ASSERT public.can_add_travel_ticket(v_train, v_ws), 'Anouk can add on her train';
  ASSERT NOT public.can_add_travel_ticket(v_van, v_ws), 'Anouk cannot add on the van';
  -- 6. Her leg, another space's folder: no.
  ASSERT NOT public.can_add_travel_ticket(v_train, gen_random_uuid()), 'not into another space''s folder';
  -- 7. What she is for the train: a traveller.
  ASSERT public.travel_ticket_role(v_train) = 'traveller', 'Anouk is a traveller';
  ASSERT public.travel_ticket_role(v_van) IS NULL, 'nothing on the van';
  v_t := public.add_travel_ticket(v_train, v_url_a);
  ASSERT v_t.person_id = v_anouk, 'no person given: hers';
  v_mine := v_t.id;
  v_failed := false;
  BEGIN
    PERFORM public.add_travel_ticket(v_train, v_url_p, v_pau);
  EXCEPTION WHEN insufficient_privilege THEN v_failed := true;
  END;
  ASSERT v_failed, 'Anouk cannot add Pau''s';
  v_failed := false;
  BEGIN
    PERFORM public.add_travel_ticket(v_van, v_url_a);
  EXCEPTION WHEN insufficient_privilege THEN v_failed := true;
  END;
  ASSERT v_failed, 'Anouk cannot add on the van';

  -- ── Marco (owner, does not go) ──
  PERFORM set_config('request.jwt.claims', '{"sub":"0849feff-2df6-46f9-8d49-bc1e8adc5e79","role":"authenticated"}', true);
  ASSERT public.travel_ticket_role(v_train) = 'production', 'Marco produces';
  v_t := public.add_travel_ticket(v_train, v_url_p, v_pau);
  v_paus := v_t.id;
  v_t := public.add_travel_ticket(v_train, v_url_g, NULL);
  ASSERT v_t.person_id IS NULL, 'the group''s';
  -- Twice the same: one row.
  PERFORM public.add_travel_ticket(v_train, v_url_g, NULL);
  ASSERT (SELECT count(*) FROM public.travel_ticket WHERE stage_id = v_train) = 3, 'three tickets';
  v_failed := false;
  BEGIN
    INSERT INTO public.travel_ticket (workspace_id, project_id, date_id, stage_id, file_url)
    SELECT workspace_id, project_id, date_id, id, '/api/files/ws/' || gen_random_uuid() || '/ticket/' || repeat('d', 32) || '.pdf'
    FROM public.travel_stage WHERE id = v_train;
  EXCEPTION WHEN check_violation THEN v_failed := true;
  END;
  ASSERT v_failed, 'a file of another space is refused';
END $$;

-- 3. What each one reads, under RLS.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"25757e7d-723e-49df-9994-c4918219547b","role":"authenticated"}', true);
DO $$ BEGIN
  ASSERT (SELECT count(*) FROM public.travel_ticket) = 3, 'Anouk reads the three tickets of her trip';
END $$;
SELECT set_config('request.jwt.claims', '{"sub":"0849feff-2df6-46f9-8d49-bc1e8adc5e79","role":"authenticated"}', true);
DO $$ BEGIN
  ASSERT (SELECT count(*) FROM public.travel_ticket) = 3, 'production reads them';
END $$;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
DO $$ BEGIN
  ASSERT (SELECT count(*) FROM public.travel_ticket) = 0, 'a stranger reads nothing';
END $$;
RESET ROLE;

-- 5. Removing.
DO $$
DECLARE
  v_failed boolean := false;
  v_rm record;
  v_paus uuid := (SELECT id FROM public.travel_ticket WHERE person_id = 'cd07fb43-dc41-4af4-b57a-a346ddcdab3c');
  v_mine uuid := (SELECT id FROM public.travel_ticket WHERE person_id = 'b44a1538-3810-4d88-91b0-8a4c5ec4fa3e');
BEGIN
  PERFORM set_config('request.jwt.claims', '{"sub":"25757e7d-723e-49df-9994-c4918219547b","role":"authenticated"}', true);
  BEGIN
    PERFORM public.remove_travel_ticket(v_paus);
  EXCEPTION WHEN insufficient_privilege THEN v_failed := true;
  END;
  ASSERT v_failed, 'Anouk cannot remove Pau''s';
  SELECT * INTO v_rm FROM public.remove_travel_ticket(v_mine);
  ASSERT v_rm.file_url LIKE '%aaaa.pdf' AND NOT v_rm.still_used, 'hers removed, file free';
END $$;
-- 5b. Without a person (`my_person_id()` NULL), reading the trip and not
--     editing it, Pau's is still not hers: before 20261129140000 the NULL
--     comparison with `person_id` let it through.
UPDATE public.user_profile SET person_id = NULL WHERE user_id = '25757e7d-723e-49df-9994-c4918219547b';
DO $$
DECLARE v_failed boolean := false;
BEGIN
  PERFORM set_config('request.jwt.claims', '{"sub":"25757e7d-723e-49df-9994-c4918219547b","role":"authenticated"}', true);
  BEGIN
    PERFORM public.remove_travel_ticket((SELECT id FROM public.travel_ticket WHERE person_id = 'cd07fb43-dc41-4af4-b57a-a346ddcdab3c'));
  EXCEPTION WHEN insufficient_privilege THEN v_failed := true;
  END;
  ASSERT v_failed, 'without a person, Anouk still cannot remove Pau''s';
END $$;
UPDATE public.user_profile SET person_id = 'b44a1538-3810-4d88-91b0-8a4c5ec4fa3e' WHERE user_id = '25757e7d-723e-49df-9994-c4918219547b';

-- 8. Merging people moves the tickets, and undoing gives them back.
DO $$
DECLARE
  v_ws    uuid := '01a2227d-ee64-7d2c-b3b4-720222709430';
  v_train uuid := '01a2227d-eed5-761b-ae28-dbb0a2f16113';
  v_pau   uuid := 'cd07fb43-dc41-4af4-b57a-a346ddcdab3c';
  v_julia uuid := '525e9980-ec66-4b35-acae-d07eb38b3276';
  v_same  text := '/api/files/ws/01a2227d-ee64-7d2c-b3b4-720222709430/ticket/' || repeat('b', 32) || '.jpg';
  v_hers  text := '/api/files/ws/01a2227d-ee64-7d2c-b3b4-720222709430/ticket/' || repeat('e', 32) || '.pdf';
  v_merge jsonb;
BEGIN
  PERFORM set_config('request.jwt.claims', '{"sub":"0849feff-2df6-46f9-8d49-bc1e8adc5e79","role":"authenticated"}', true);
  -- Pau already has «b» (step 2). Júlia: the same «b» and her own «e».
  PERFORM public.add_travel_ticket(v_train, v_same, v_julia);
  PERFORM public.add_travel_ticket(v_train, v_hers, v_julia);
  v_merge := public.merge_workspace_person(v_ws, v_pau, v_julia);
  ASSERT (SELECT count(*) FROM public.travel_ticket WHERE person_id = v_julia) = 0, 'nothing left on Júlia';
  ASSERT (SELECT count(*) FROM public.travel_ticket WHERE person_id = v_pau AND file_url = v_same) = 1, 'one «b» for Pau';
  ASSERT (SELECT count(*) FROM public.travel_ticket WHERE person_id = v_pau AND file_url = v_hers) = 1, 'her «e» is Pau''s';
  PERFORM public.undo_person_merge((v_merge ->> 'merge_id')::uuid);
  ASSERT (SELECT count(*) FROM public.travel_ticket WHERE person_id = v_julia) = 2, 'undo: Júlia has both again';
  ASSERT (SELECT count(*) FROM public.travel_ticket WHERE person_id = v_pau) = 1, 'undo: Pau has his «b» only';
  RAISE NOTICE 'travel_ticket: all checks passed';
END $$;
ROLLBACK;
