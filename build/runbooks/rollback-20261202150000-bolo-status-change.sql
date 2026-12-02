-- Rollback de 20261202150000_bolo_status_change.sql.

DROP TRIGGER IF EXISTS bolo_record_status_change ON public.bolo;
DROP FUNCTION IF EXISTS private.record_bolo_status_change();
DROP TABLE IF EXISTS public.bolo_status_change;
