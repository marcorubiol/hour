-- Rollback de 20261202140000_einvoice_siren_dir3.sql.
-- Restaura `fiscal_identity_snapshot` y `set_organization_fiscal_identity` y
-- elimina las cinco columnas de factura electrónica de `public.fiscal_identity`.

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
    'swift_bic', fi.swift_bic
  )
  FROM public.fiscal_identity fi
  WHERE fi.id = p_id AND fi.deleted_at IS NULL;
$function$;

CREATE OR REPLACE FUNCTION public.set_organization_fiscal_identity(p_organization_id uuid, p_fiscal jsonb)
RETURNS public.fiscal_identity
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller  uuid := public.current_user_id();
  v_org     public.workspace_organization;
  v_fi      public.fiscal_identity;
  v_legal   text;
  v_country text;
  v_key     text;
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
  FOREACH v_key IN ARRAY ARRAY['legal_name', 'tax_id', 'address_line_1', 'address_line_2', 'postal_code', 'city', 'region']
  LOOP
    IF length(coalesce(p_fiscal->>v_key, '')) > 300 THEN
      RAISE EXCEPTION '% is too long', v_key USING ERRCODE = '22023';
    END IF;
  END LOOP;
  v_country := upper(nullif(btrim(coalesce(p_fiscal->>'country', '')), ''));
  IF v_country IS NOT NULL AND v_country !~ '^[A-Z]{2}$' THEN
    RAISE EXCEPTION 'country must be an ISO alpha-2 code' USING ERRCODE = '22023';
  END IF;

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
      postal_code, city, region, country, created_by
    ) VALUES (
      v_org.workspace_id, 'receiver', '', v_legal,
      nullif(btrim(coalesce(p_fiscal->>'tax_id', '')), ''),
      nullif(btrim(coalesce(p_fiscal->>'address_line_1', '')), ''),
      nullif(btrim(coalesce(p_fiscal->>'address_line_2', '')), ''),
      nullif(btrim(coalesce(p_fiscal->>'postal_code', '')), ''),
      nullif(btrim(coalesce(p_fiscal->>'city', '')), ''),
      nullif(btrim(coalesce(p_fiscal->>'region', '')), ''),
      v_country,
      v_caller
    ) RETURNING * INTO v_fi;

    UPDATE public.workspace_organization
    SET fiscal_identity_id = v_fi.id
    WHERE id = v_org.id;
  ELSE
    UPDATE public.fiscal_identity SET
      legal_name     = v_legal,
      tax_id         = nullif(btrim(coalesce(p_fiscal->>'tax_id', '')), ''),
      address_line_1 = nullif(btrim(coalesce(p_fiscal->>'address_line_1', '')), ''),
      address_line_2 = nullif(btrim(coalesce(p_fiscal->>'address_line_2', '')), ''),
      postal_code    = nullif(btrim(coalesce(p_fiscal->>'postal_code', '')), ''),
      city           = nullif(btrim(coalesce(p_fiscal->>'city', '')), ''),
      region         = nullif(btrim(coalesce(p_fiscal->>'region', '')), ''),
      country        = v_country
    WHERE id = v_fi.id
    RETURNING * INTO v_fi;
  END IF;

  RETURN v_fi;
END;
$function$;

ALTER TABLE public.fiscal_identity
  DROP CONSTRAINT IF EXISTS fiscal_identity_siren_format,
  DROP CONSTRAINT IF EXISTS fiscal_identity_peppol_endpoint_format,
  DROP CONSTRAINT IF EXISTS fiscal_identity_dir3_accounting_format,
  DROP CONSTRAINT IF EXISTS fiscal_identity_dir3_managing_format,
  DROP CONSTRAINT IF EXISTS fiscal_identity_dir3_processing_format,
  DROP COLUMN IF EXISTS siren,
  DROP COLUMN IF EXISTS peppol_endpoint,
  DROP COLUMN IF EXISTS dir3_accounting_office,
  DROP COLUMN IF EXISTS dir3_managing_body,
  DROP COLUMN IF EXISTS dir3_processing_unit;
