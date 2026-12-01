-- Rollback for 20261202130000_retire_fiscal_identity.sql
DROP FUNCTION IF EXISTS public.retire_fiscal_identity(uuid);
