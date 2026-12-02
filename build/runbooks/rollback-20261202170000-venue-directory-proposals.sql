-- Rollback de 20261202170000_venue_directory_proposals.sql

BEGIN;

DROP FUNCTION IF EXISTS public.withdraw_directory_proposal(uuid);
DROP FUNCTION IF EXISTS public.vote_directory_proposal(uuid, uuid, text, text);
DROP FUNCTION IF EXISTS public.propose_directory_change(uuid, text, jsonb, text, uuid);
DROP FUNCTION IF EXISTS private.sanitize_directory_payload(jsonb);

DROP TABLE IF EXISTS public.venue_directory_revision;
DROP TABLE IF EXISTS public.venue_directory_proposal_vote;
DROP TABLE IF EXISTS public.venue_directory_proposal;

COMMIT;
