-- Rollback de 20261130200000_audit_log_retention (ADR-316).
-- Vuelve a auditar todos los espacios y quita la purga. Lo ya purgado no
-- vuelve: está en la copia previa al apply (backup del gate) si hiciera falta.
-- Antes de esto, desplegar un Worker sin la llamada a `audit_log_purge_expired`
-- (o aceptar que el cron registre `audit_log_purge_failed` una vez al día).

BEGIN;
DROP TRIGGER IF EXISTS audit_log_skip_exempt ON public.audit_log;
DROP FUNCTION IF EXISTS private.audit_log_skip_exempt();
DROP FUNCTION IF EXISTS public.audit_log_purge_expired(integer);
DROP TABLE IF EXISTS private.audit_exempt_workspace;
COMMIT;
