-- Rollback for 20261202110000_note_unplaced.sql
-- Drop place_note and the partial index. Only re-apply NOT NULL on note.on_day
-- after assigning or deleting any rows with on_day IS NULL.

DROP FUNCTION IF EXISTS public.place_note(uuid, date);
DROP INDEX IF EXISTS public.note_author_unplaced_idx;
-- Restore create_note from 20260731120000_note_absorbs_person_note.sql if needed.
-- UPDATE public.note SET on_day = created_at::date WHERE on_day IS NULL;
-- ALTER TABLE public.note ALTER COLUMN on_day SET NOT NULL;
