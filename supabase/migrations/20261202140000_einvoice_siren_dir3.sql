-- Factura electrónica España/Francia (tarea 180, ADR-271):
--   - Francia / Peppol BIS 3.0: `siren` (SIREN 9 dígitos o SIRET 14 dígitos) y
--     `peppol_endpoint` (`scheme:value`, p. ej. `0002:403032650` o `9920:ESB12345678`).
--   - España / FACe y e-FACT: códigos DIR3 del comprador público
--     (`dir3_accounting_office` 01, `dir3_managing_body` 02, `dir3_processing_unit` 03).
--
-- Aditiva (gate § 34):
--   1. Cinco columnas nullable en `public.fiscal_identity` con CHECK de formato.
--   2. `public.fiscal_identity_snapshot(uuid)` incluye las cinco columnas en la
--      foto congelada al emitir factura.
--   3. `public.set_organization_fiscal_identity(uuid, jsonb)` normaliza, valida
--      y guarda las cinco columnas; si una clave no viene en `p_fiscal` al editar
--      en sitio, conserva el valor existente.
--
-- Rollback: build/runbooks/rollback-20261202140000-einvoice-siren-dir3.sql.

-- ── 1 · columnas en fiscal_identity ────────────────────────────────────────
ALTER TABLE public.fiscal_identity
  ADD COLUMN siren text,
  ADD COLUMN peppol_endpoint text,
  ADD COLUMN dir3_accounting_office text,
  ADD COLUMN dir3_managing_body text,
  ADD COLUMN dir3_processing_unit text,
  ADD CONSTRAINT fiscal_identity_siren_format CHECK (
    siren IS NULL OR siren ~ '^[0-9]{9}([0-9]{5})?$'
  ),
  ADD CONSTRAINT fiscal_identity_peppol_endpoint_format CHECK (
    peppol_endpoint IS NULL OR peppol_endpoint ~ '^[0-9]{4}:[^[:space:]]{1,120}$'
  ),
  ADD CONSTRAINT fiscal_identity_dir3_accounting_format CHECK (
    dir3_accounting_office IS NULL OR dir3_accounting_office ~ '^[A-Z0-9]{1,20}$'
  ),
  ADD CONSTRAINT fiscal_identity_dir3_managing_format CHECK (
    dir3_managing_body IS NULL OR dir3_managing_body ~ '^[A-Z0-9]{1,20}$'
  ),
  ADD CONSTRAINT fiscal_identity_dir3_processing_format CHECK (
    dir3_processing_unit IS NULL OR dir3_processing_unit ~ '^[A-Z0-9]{1,20}$'
  );

COMMENT ON COLUMN public.fiscal_identity.siren IS
  'ADR-271 (Francia / Peppol): número SIREN (9 dígitos) o SIRET (14 dígitos), sin espacios ni guiones.';
COMMENT ON COLUMN public.fiscal_identity.peppol_endpoint IS
  'ADR-271 (Peppol BIS 3.0 / EN 16931): dirección electrónica explícita `scheme:value` (p. ej. 0002:403032650, 0009:40303265000018, 9920:ESB12345678).';
COMMENT ON COLUMN public.fiscal_identity.dir3_accounting_office IS
  'ADR-271 (FACe / e-FACT): código DIR3 de Oficina Contable (RoleTypeCode 01).';
COMMENT ON COLUMN public.fiscal_identity.dir3_managing_body IS
  'ADR-271 (FACe / e-FACT): código DIR3 de Órgano Gestor (RoleTypeCode 02).';
COMMENT ON COLUMN public.fiscal_identity.dir3_processing_unit IS
  'ADR-271 (FACe / e-FACT): código DIR3 de Unidad Tramitadora (RoleTypeCode 03).';

-- ── 2 · foto congelada al emitir ───────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fiscal_identity_snapshot(p_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT jsonb_build_object(
    'fiscal_identity_id', fi.id,
    'legal_name', fi.legal_name,
    'tax_id', fi.tax_id,
    'address_line_1', fi.address_line_1,
    'address_line_2', fi.address_line_2,
    'postal_code', fi.postal_code,
    'city', fi.city,
    'region', fi.region,
    'country', fi.country,
    'iban', fi.iban,
    'swift_bic', fi.swift_bic,
    'siren', fi.siren,
    'peppol_endpoint', fi.peppol_endpoint,
    'dir3_accounting_office', fi.dir3_accounting_office,
    'dir3_managing_body', fi.dir3_managing_body,
    'dir3_processing_unit', fi.dir3_processing_unit
  )
  FROM public.fiscal_identity fi
  WHERE fi.id = p_id AND fi.deleted_at IS NULL;
$function$;

-- ── 3 · escritura del pagador (organización) ──────────────────────────────
CREATE OR REPLACE FUNCTION public.set_organization_fiscal_identity(p_organization_id uuid, p_fiscal jsonb)
RETURNS public.fiscal_identity
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller          uuid := public.current_user_id();
  v_org             public.workspace_organization;
  v_fi              public.fiscal_identity;
  v_legal           text;
  v_country         text;
  v_siren           text;
  v_peppol          text;
  v_dir3_accounting text;
  v_dir3_managing   text;
  v_dir3_processing text;
  v_key             text;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  IF p_fiscal IS NULL OR jsonb_typeof(p_fiscal) <> 'object' THEN
    RAISE EXCEPTION 'fiscal must be a JSON object' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_org
  FROM public.workspace_organization
  WHERE id = p_organization_id AND deleted_at IS NULL
  FOR UPDATE;

  IF v_org.id IS NULL OR NOT public.can_edit_workspace_money(v_org.workspace_id) THEN
    RAISE EXCEPTION 'organization not found or edit:money required' USING ERRCODE = '42501';
  END IF;

  v_legal := btrim(coalesce(p_fiscal->>'legal_name', ''));
  IF v_legal = '' THEN
    RAISE EXCEPTION 'legal_name is required' USING ERRCODE = '22023';
  END IF;
  FOREACH v_key IN ARRAY ARRAY[
    'legal_name', 'tax_id', 'address_line_1', 'address_line_2', 'postal_code', 'city', 'region',
    'siren', 'peppol_endpoint', 'dir3_accounting_office', 'dir3_managing_body', 'dir3_processing_unit'
  ]
  LOOP
    IF length(coalesce(p_fiscal->>v_key, '')) > 300 THEN
      RAISE EXCEPTION '% is too long', v_key USING ERRCODE = '22023';
    END IF;
  END LOOP;

  v_country := upper(nullif(btrim(coalesce(p_fiscal->>'country', '')), ''));
  IF v_country IS NOT NULL AND v_country !~ '^[A-Z]{2}$' THEN
    RAISE EXCEPTION 'country must be an ISO alpha-2 code' USING ERRCODE = '22023';
  END IF;

  v_siren := nullif(regexp_replace(coalesce(p_fiscal->>'siren', ''), '[\s-]+', '', 'g'), '');
  IF v_siren IS NOT NULL AND v_siren !~ '^[0-9]{9}([0-9]{5})?$' THEN
    RAISE EXCEPTION 'siren must be 9 or 14 digits' USING ERRCODE = '22023';
  END IF;

  v_peppol := nullif(btrim(coalesce(p_fiscal->>'peppol_endpoint', '')), '');
  IF v_peppol IS NOT NULL AND v_peppol !~ '^[0-9]{4}:[^[:space:]]{1,120}$' THEN
    RAISE EXCEPTION 'peppol_endpoint must be scheme:value' USING ERRCODE = '22023';
  END IF;

  v_dir3_accounting := upper(nullif(regexp_replace(coalesce(p_fiscal->>'dir3_accounting_office', ''), '\s+', '', 'g'), ''));
  IF v_dir3_accounting IS NOT NULL AND v_dir3_accounting !~ '^[A-Z0-9]{1,20}$' THEN
    RAISE EXCEPTION 'dir3_accounting_office is invalid' USING ERRCODE = '22023';
  END IF;

  v_dir3_managing := upper(nullif(regexp_replace(coalesce(p_fiscal->>'dir3_managing_body', ''), '\s+', '', 'g'), ''));
  IF v_dir3_managing IS NOT NULL AND v_dir3_managing !~ '^[A-Z0-9]{1,20}$' THEN
    RAISE EXCEPTION 'dir3_managing_body is invalid' USING ERRCODE = '22023';
  END IF;

  v_dir3_processing := upper(nullif(regexp_replace(coalesce(p_fiscal->>'dir3_processing_unit', ''), '\s+', '', 'g'), ''));
  IF v_dir3_processing IS NOT NULL AND v_dir3_processing !~ '^[A-Z0-9]{1,20}$' THEN
    RAISE EXCEPTION 'dir3_processing_unit is invalid' USING ERRCODE = '22023';
  END IF;

  -- The organization's own identity, if it still has a live one; the guard
  -- already keeps it a receiver of this workspace.
  IF v_org.fiscal_identity_id IS NOT NULL THEN
    SELECT * INTO v_fi
    FROM public.fiscal_identity
    WHERE id = v_org.fiscal_identity_id
      AND workspace_id = v_org.workspace_id
      AND kind = 'receiver'
      AND deleted_at IS NULL
    FOR UPDATE;
  END IF;

  IF v_fi.id IS NULL THEN
    INSERT INTO public.fiscal_identity (
      workspace_id, kind, label, legal_name, tax_id, address_line_1, address_line_2,
      postal_code, city, region, country,
      siren, peppol_endpoint, dir3_accounting_office, dir3_managing_body, dir3_processing_unit,
      created_by
    ) VALUES (
      v_org.workspace_id, 'receiver', '', v_legal,
      nullif(btrim(coalesce(p_fiscal->>'tax_id', '')), ''),
      nullif(btrim(coalesce(p_fiscal->>'address_line_1', '')), ''),
      nullif(btrim(coalesce(p_fiscal->>'address_line_2', '')), ''),
      nullif(btrim(coalesce(p_fiscal->>'postal_code', '')), ''),
      nullif(btrim(coalesce(p_fiscal->>'city', '')), ''),
      nullif(btrim(coalesce(p_fiscal->>'region', '')), ''),
      v_country,
      v_siren, v_peppol, v_dir3_accounting, v_dir3_managing, v_dir3_processing,
      v_caller
    ) RETURNING * INTO v_fi;

    UPDATE public.workspace_organization
    SET fiscal_identity_id = v_fi.id
    WHERE id = v_org.id;
  ELSE
    -- Issued invoices froze their own snapshot: editing in place only reaches
    -- drafts, which is what a correction should do. Omitted e-invoice keys keep
    -- their stored value so older callers do not wipe them.
    UPDATE public.fiscal_identity SET
      legal_name             = v_legal,
      tax_id                 = nullif(btrim(coalesce(p_fiscal->>'tax_id', '')), ''),
      address_line_1         = nullif(btrim(coalesce(p_fiscal->>'address_line_1', '')), ''),
      address_line_2         = nullif(btrim(coalesce(p_fiscal->>'address_line_2', '')), ''),
      postal_code            = nullif(btrim(coalesce(p_fiscal->>'postal_code', '')), ''),
      city                   = nullif(btrim(coalesce(p_fiscal->>'city', '')), ''),
      region                 = nullif(btrim(coalesce(p_fiscal->>'region', '')), ''),
      country                = v_country,
      siren                  = CASE WHEN p_fiscal ? 'siren' THEN v_siren ELSE siren END,
      peppol_endpoint        = CASE WHEN p_fiscal ? 'peppol_endpoint' THEN v_peppol ELSE peppol_endpoint END,
      dir3_accounting_office = CASE WHEN p_fiscal ? 'dir3_accounting_office' THEN v_dir3_accounting ELSE dir3_accounting_office END,
      dir3_managing_body     = CASE WHEN p_fiscal ? 'dir3_managing_body' THEN v_dir3_managing ELSE dir3_managing_body END,
      dir3_processing_unit   = CASE WHEN p_fiscal ? 'dir3_processing_unit' THEN v_dir3_processing ELSE dir3_processing_unit END
    WHERE id = v_fi.id
    RETURNING * INTO v_fi;
  END IF;

  RETURN v_fi;
END;
$function$;
