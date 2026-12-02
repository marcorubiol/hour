-- Rollback de 20261202160000_date_poll.sql
-- Solo ejecutar si hay que retirar el sondeo de fechas candidatas.

BEGIN;

DROP FUNCTION IF EXISTS public.vote_public_date_poll(text, text, jsonb);
DROP FUNCTION IF EXISTS public.read_public_date_poll(text);
DROP FUNCTION IF EXISTS public.delete_date_poll(uuid);
DROP FUNCTION IF EXISTS public.close_date_poll(uuid, uuid);
DROP FUNCTION IF EXISTS public.revoke_date_poll_link(uuid);
DROP FUNCTION IF EXISTS public.rotate_date_poll_link(uuid, integer);
DROP FUNCTION IF EXISTS public.vote_date_poll(uuid, jsonb);
DROP FUNCTION IF EXISTS public.create_date_poll(uuid, text, jsonb, public.date_kind, uuid, text, boolean);

DROP TABLE IF EXISTS public.date_poll_vote;
ALTER TABLE IF EXISTS public.date_poll DROP CONSTRAINT IF EXISTS date_poll_chosen_option_fkey;
DROP TABLE IF EXISTS public.date_poll_option;
DROP TABLE IF EXISTS public.date_poll;

COMMIT;
