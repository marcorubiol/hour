-- Retirar datos fiscales (`retire_fiscal_identity`, _tasks.md § Producto — después).
--
-- El borrado blando directo de `public.fiscal_identity` por PostgREST falla con
-- 42501 porque la política `fiscal_identity_select` exige `deleted_at IS NULL`.
-- Esta RPC SECURITY DEFINER permite retirar una identidad fiscal (receptora de
-- organización o emisora de espacio/cuenta) comprobando el permiso adecuado,
-- soltando los punteros vivos (`workspace_organization.fiscal_identity_id`,
-- `workspace.fiscal_identity_id`, `account.default_fiscal_identity_id`) y
-- marcando `deleted_at = now()` sin tocar las facturas ya emitidas.
--
-- ADITIVA según § 34: una función nueva; cero cambios destructivos.
-- Rollback: build/runbooks/rollback-20261202-retire-fiscal-identity.sql.

CREATE OR REPLACE FUNCTION public.retire_fiscal_identity(p_fiscal_identity_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_caller uuid := public.current_user_id();
  v_fi     public.fiscal_identity;
  v_ok     boolean := false;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_fi
  FROM public.fiscal_identity
  WHERE id = p_fiscal_identity_id AND deleted_at IS NULL
  FOR UPDATE;

  IF v_fi.id IS NULL THEN
    RAISE EXCEPTION 'fiscal identity not found' USING ERRCODE = '42501';
  END IF;

  IF v_fi.workspace_id IS NOT NULL THEN
    IF v_fi.kind = 'receiver' THEN
      v_ok := public.can_edit_workspace_money(v_fi.workspace_id);
    ELSE
      v_ok := public.is_workspace_admin(v_fi.workspace_id);
    END IF;
  ELSIF v_fi.account_id IS NOT NULL THEN
    v_ok := public.is_account_admin(v_fi.account_id);
  END IF;

  IF NOT v_ok THEN
    RAISE EXCEPTION 'fiscal identity not found' USING ERRCODE = '42501';
  END IF;

  UPDATE public.workspace_organization
  SET fiscal_identity_id = NULL
  WHERE fiscal_identity_id = p_fiscal_identity_id;

  UPDATE public.workspace
  SET fiscal_identity_id = NULL
  WHERE fiscal_identity_id = p_fiscal_identity_id;

  UPDATE public.account
  SET default_fiscal_identity_id = NULL
  WHERE default_fiscal_identity_id = p_fiscal_identity_id;

  UPDATE public.fiscal_identity
  SET deleted_at = now()
  WHERE id = p_fiscal_identity_id AND deleted_at IS NULL;
END;
$$;

ALTER FUNCTION public.retire_fiscal_identity(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.retire_fiscal_identity(uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.retire_fiscal_identity(uuid) TO authenticated;
COMMENT ON FUNCTION public.retire_fiscal_identity(uuid) IS
  'Soft-deletes a live fiscal_identity and clears live pointers (workspace_organization, workspace, account) without altering issued invoice snapshots. Receiver: can_edit_workspace_money; workspace issuer: is_workspace_admin; account issuer: is_account_admin (42501).';
