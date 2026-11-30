-- Rollback de 20261130300000_current_user_id_wrapper (ADR-318).
-- Devuelve `public.current_user_id()` a como la dejó el checkpoint del 20-07:
-- SECURITY DEFINER y EXECUTE solo para `authenticated`. No hay datos que
-- recuperar. Antes de correrlo, comprobar que ninguna política ni función la
-- usa para anon o service_role (para ellos volvería a dar «permission denied»):
--   SELECT polname FROM pg_policy WHERE pg_get_expr(polqual, polrelid) LIKE '%current_user_id%'
--     OR pg_get_expr(polwithcheck, polrelid) LIKE '%current_user_id%';

BEGIN;

CREATE OR REPLACE FUNCTION public.current_user_id()
  RETURNS uuid
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO 'public', 'extensions', 'pg_temp'
AS $$
  SELECT auth.uid();
$$;

REVOKE ALL ON FUNCTION public.current_user_id() FROM PUBLIC, anon, service_role;
GRANT ALL ON FUNCTION public.current_user_id() TO authenticated;
COMMENT ON FUNCTION public.current_user_id() IS NULL;

DELETE FROM supabase_migrations.schema_migrations WHERE version = '20261130300000';
COMMIT;
