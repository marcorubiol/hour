-- K2 (repaso 28-11) · Facturas rectificativas y los campos fiscales que
-- faltaban. ADR-271.
--
-- Una factura emitida no se toca (20261128170000): se corrige con una
-- rectificativa (RD 1619/2012, art. 15), que es otra factura, con su propia
-- serie correlativa por emisor y año («REC 2026-0001»), que dice a cuál
-- rectifica (número y fecha), por qué y de qué modo:
--   · por diferencias: lleva solo lo que cambia (−1.000 si el caché bajó mil;
--     todo en negativo si la operación se anula entera).
--   · por sustitución: lleva la factura entera, corregida, y sustituye a la
--     original (sirve para corregir datos, como el NIF del cliente).
-- El motivo, con los códigos de Verifactu (R1 a R4; R5 es para simplificadas,
-- que Hour no hace), y qué se corrige con el código de Facturae (01 a 16, 80 a
-- 85: «16» la base imponible, «07» el NIF del receptor…), que el formato pide
-- cerrado.
--
--   1. Columnas: `rectifies_invoice_id`, `rectification_mode`,
--      `rectification_code`, `rectification_subject`, `rectification_reason`,
--      y `operation_date` (la
--      fecha de la operación cuando no es la de expedición, art. 6.1.f).
--   2. `doc_type` admite 'rectificativa'; la serie admite 'rectificativa',
--      ligada a la identidad fiscal emisora como la legal.
--   3. Los impuestos de una rectificativa por diferencias pueden ir en
--      negativo: el signo se mide contra la base, no contra cero.
--   4. `next_invoice_number`: misma firma; REC para la rectificativa.
--   5. `issue_invoice`: la rectificativa pide lo mismo que la factura, más que
--      su original siga emitida y que el emisor sea el mismo. Fija
--      `operation_date` con la última función del bolo si no es hoy.
--   6. `create_rectificativa`: hace el borrador de la rectificativa desde una
--      factura emitida, con los impuestos de la original sobre la base nueva.
--   7. `set_invoice_tax_lines`: cambiar los impuestos de un borrador (antes de
--      emitir se ve la factura y se puede pasar, por ejemplo, a inversión del
--      sujeto pasivo para un teatro de otro país de la UE).
--
--   8. `create_invoice_from_bolo` (misma firma): el concepto de la línea se
--      separa con « · », como el resto de Hour, no con la raya larga.
--
-- Rollback: DROP de las dos funciones nuevas; volver a las definiciones de
-- 20261128170000 (issue_invoice) y 20260722104500 (next_invoice_number); los
-- CHECK a su forma anterior (no debe quedar ninguna rectificativa); DROP de
-- las columnas.

-- ── 1 · Columnas ──────────────────────────────────────────────────────────
ALTER TABLE public.invoice
  ADD COLUMN rectifies_invoice_id uuid REFERENCES public.invoice (id),
  ADD COLUMN rectification_mode text,
  ADD COLUMN rectification_code text,
  ADD COLUMN rectification_subject text,
  ADD COLUMN rectification_reason text,
  ADD COLUMN operation_date date;

COMMENT ON COLUMN public.invoice.rectifies_invoice_id IS
  'The issued invoice this rectificativa corrects (RD 1619/2012 art. 15). Set only by create_rectificativa.';
COMMENT ON COLUMN public.invoice.rectification_mode IS
  'difference (lleva solo lo que cambia, Verifactu I) or substitution (sustituye a la original, Verifactu S).';
COMMENT ON COLUMN public.invoice.rectification_code IS
  'Verifactu TipoFactura of the rectificativa: R1 (art. 80 Uno, Dos y Seis LIVA, o error fundado en derecho), R2 (art. 80.Tres), R3 (art. 80.Cuatro), R4 (resto).';
COMMENT ON COLUMN public.invoice.rectification_subject IS
  'What is corrected, as Facturae 3.2.2 ReasonCode: 01-16 (the field: 07 NIF del receptor, 16 base imponible…) or 80-85.';
COMMENT ON COLUMN public.invoice.operation_date IS
  'Fecha de la operación when it is not the issue date (RD 1619/2012 art. 6.1.f): the last function of the bolo, set by issue_invoice.';

ALTER TABLE public.invoice DROP CONSTRAINT invoice_doc_type_valid;
ALTER TABLE public.invoice ADD CONSTRAINT invoice_doc_type_valid
  CHECK (doc_type IN ('factura', 'proforma', 'rectificativa'));

ALTER TABLE public.invoice ADD CONSTRAINT invoice_rectificativa_shape CHECK (
  (doc_type = 'rectificativa'
    AND rectifies_invoice_id IS NOT NULL
    AND rectification_mode IN ('difference', 'substitution')
    AND rectification_code IN ('R1', 'R2', 'R3', 'R4')
    AND rectification_subject ~ '^(0[1-9]|1[0-6]|8[0-5])$'
    AND length(btrim(coalesce(rectification_reason, ''))) BETWEEN 1 AND 500)
  OR
  (doc_type <> 'rectificativa'
    AND rectifies_invoice_id IS NULL
    AND rectification_mode IS NULL
    AND rectification_code IS NULL
    AND rectification_subject IS NULL
    AND rectification_reason IS NULL)
);

CREATE INDEX invoice_rectifies_idx ON public.invoice (rectifies_invoice_id)
  WHERE rectifies_invoice_id IS NOT NULL;

-- ── 2 · La serie de las rectificativas ────────────────────────────────────
ALTER TABLE public.invoice_number_series DROP CONSTRAINT invoice_series_scope_kind_valid;
ALTER TABLE public.invoice_number_series ADD CONSTRAINT invoice_series_scope_kind_valid
  CHECK (scope_kind IN ('legal', 'proforma', 'rectificativa'));
ALTER TABLE public.invoice_number_series DROP CONSTRAINT invoice_series_scope_shape;
ALTER TABLE public.invoice_number_series ADD CONSTRAINT invoice_series_scope_shape CHECK (
  (scope_kind IN ('legal', 'rectificativa') AND fiscal_identity_id IS NOT NULL AND scope_ref = fiscal_identity_id)
  OR (scope_kind = 'proforma' AND fiscal_identity_id IS NULL AND scope_ref = workspace_id)
);

-- ── 3 · El signo de un impuesto, contra su base ───────────────────────────
ALTER TABLE public.invoice_tax_line DROP CONSTRAINT invoice_tax_line_amount_sign;
ALTER TABLE public.invoice_tax_line ADD CONSTRAINT invoice_tax_line_amount_sign CHECK (
  (kind = 'exempt' AND amount = 0)
  OR (kind = 'add' AND amount * base_amount >= 0)
  OR (kind = 'withhold' AND amount * base_amount <= 0)
);

-- ── 4 · next_invoice_number ───────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.next_invoice_number(p_workspace_id uuid, p_doc_type text, p_fiscal_identity_id uuid, p_year integer)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_scope_kind text := CASE p_doc_type WHEN 'factura' THEN 'legal' WHEN 'rectificativa' THEN 'rectificativa' ELSE 'proforma' END;
  v_prefix     text := CASE p_doc_type WHEN 'factura' THEN 'FAC' WHEN 'rectificativa' THEN 'REC' ELSE 'PRO' END;
  v_scope_ref  uuid := CASE WHEN v_scope_kind = 'proforma' THEN p_workspace_id ELSE p_fiscal_identity_id END;
  v_seq        integer;
BEGIN
  IF p_doc_type NOT IN ('factura', 'proforma', 'rectificativa') THEN
    RAISE EXCEPTION 'doc_type must be factura, proforma or rectificativa' USING ERRCODE = '22023';
  END IF;
  IF v_scope_kind <> 'proforma' AND p_fiscal_identity_id IS NULL THEN
    RAISE EXCEPTION 'a legal invoice requires an issuer fiscal identity' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.invoice_number_series (
    workspace_id, scope_kind, fiscal_identity_id, scope_ref, year, next_seq
  ) VALUES (
    p_workspace_id, v_scope_kind,
    CASE WHEN v_scope_kind = 'proforma' THEN NULL ELSE p_fiscal_identity_id END,
    v_scope_ref, p_year, 2
  )
  ON CONFLICT (scope_kind, scope_ref, year) DO UPDATE
    SET next_seq = public.invoice_number_series.next_seq + 1, updated_at = now()
  RETURNING next_seq - 1 INTO v_seq;

  RETURN v_prefix || ' ' || p_year::text || '-' || lpad(v_seq::text, 4, '0');
END;
$function$;

-- ── 4b · Lo que vale una factura después de sus rectificativas ────────────
-- The first invoice of a chain of rectificativas.
CREATE OR REPLACE FUNCTION private.invoice_root(p_id uuid)
RETURNS uuid
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  WITH RECURSIVE up AS (
    SELECT i.id, i.rectifies_invoice_id, 0 AS depth FROM public.invoice i WHERE i.id = p_id
    UNION ALL
    SELECT i.id, i.rectifies_invoice_id, up.depth + 1
    FROM public.invoice i JOIN up ON i.id = up.rectifies_invoice_id
    WHERE up.depth < 50
  )
  SELECT id FROM up WHERE rectifies_invoice_id IS NULL LIMIT 1;
$$;

-- What stands of an invoice after its issued rectificativas (the same rule as
-- `foldRectifications` in the app): a substitution replaces the base and the
-- payer, a difference adds to the base. `p_except` leaves one out (the one
-- being issued).
CREATE OR REPLACE FUNCTION private.invoice_standing(p_root uuid, p_except uuid DEFAULT NULL)
RETURNS TABLE (subtotal numeric, payer_snapshot jsonb)
LANGUAGE plpgsql
STABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_sub  numeric;
  v_snap jsonb;
  r      record;
BEGIN
  SELECT i.subtotal, i.payer_snapshot INTO v_sub, v_snap FROM public.invoice i WHERE i.id = p_root;
  FOR r IN
    WITH RECURSIVE down AS (
      SELECT i.id, i.status, i.issued_on, i.number, i.rectification_mode, i.subtotal, i.payer_snapshot
      FROM public.invoice i WHERE i.rectifies_invoice_id = p_root AND i.deleted_at IS NULL
      UNION ALL
      SELECT i.id, i.status, i.issued_on, i.number, i.rectification_mode, i.subtotal, i.payer_snapshot
      FROM public.invoice i JOIN down d ON i.rectifies_invoice_id = d.id
      WHERE i.deleted_at IS NULL
    )
    SELECT * FROM down
    WHERE down.status IN ('issued', 'paid') AND down.id IS DISTINCT FROM p_except
    ORDER BY down.issued_on, down.number
  LOOP
    IF r.rectification_mode = 'substitution' THEN
      v_sub := r.subtotal;
      v_snap := r.payer_snapshot;
    ELSE
      v_sub := v_sub + r.subtotal;
    END IF;
  END LOOP;
  RETURN QUERY SELECT round(v_sub, 2), v_snap;
END;
$$;

REVOKE ALL ON FUNCTION private.invoice_root(uuid) FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION private.invoice_standing(uuid, uuid) FROM PUBLIC, anon, service_role;

-- ── 5 · issue_invoice ─────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.issue_invoice(p_invoice_id uuid)
 RETURNS invoice
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller    uuid := auth.uid();
  v_inv       public.invoice;
  v_orig      public.invoice;
  v_ws        public.workspace;
  v_issuer_id   uuid;
  v_payer_id    uuid;
  v_issuer_snap jsonb;
  v_payer_snap  jsonb;
  v_year        integer;
  v_number      text;
  v_missing     text[];
  v_operation   date;
  v_today       date;
  v_st_sub      numeric;
  v_st_snap     jsonb;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_inv
  FROM public.invoice
  WHERE id = p_invoice_id AND deleted_at IS NULL
  FOR UPDATE;

  IF v_inv.id IS NULL OR NOT (
    (v_inv.project_id IS NOT NULL AND public.has_permission(v_inv.project_id, 'edit:money'))
    OR (v_inv.project_id IS NULL AND public.is_workspace_admin(v_inv.workspace_id))
  ) THEN
    RAISE EXCEPTION 'invoice not found or edit:money required' USING ERRCODE = '42501';
  END IF;

  IF v_inv.status <> 'draft' THEN
    RAISE EXCEPTION 'only a draft invoice can be issued' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_ws FROM public.workspace WHERE id = v_inv.workspace_id;
  -- The day on the space's wall clock, not the server's UTC: at 00:30 in
  -- Madrid on 1 January the invoice is of the new year and its series.
  v_today := (now() AT TIME ZONE coalesce(nullif(v_ws.timezone, ''), 'Europe/Madrid'))::date;

  -- Issuer: per-workspace override wins, else the account default.
  v_issuer_id := coalesce(
    v_ws.fiscal_identity_id,
    (SELECT a.default_fiscal_identity_id FROM public.account a WHERE a.id = v_ws.account_id)
  );
  v_payer_id := v_inv.payer_fiscal_identity_id;

  -- Re-validate ownership at the snapshot boundary (defence-in-depth).
  IF v_issuer_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.fiscal_identity fi
    WHERE fi.id = v_issuer_id AND fi.kind = 'issuer' AND fi.deleted_at IS NULL
      AND (fi.workspace_id = v_inv.workspace_id OR fi.account_id = v_ws.account_id)
  ) THEN
    v_issuer_id := NULL;
  END IF;
  IF v_payer_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.fiscal_identity fi
    WHERE fi.id = v_payer_id AND fi.kind = 'receiver' AND fi.deleted_at IS NULL
      AND fi.workspace_id = v_inv.workspace_id
  ) THEN
    v_payer_id := NULL;
  END IF;

  v_issuer_snap := CASE WHEN v_issuer_id IS NOT NULL
    THEN public.fiscal_identity_snapshot(v_issuer_id) ELSE NULL END;
  v_payer_snap := CASE WHEN v_payer_id IS NOT NULL
    THEN public.fiscal_identity_snapshot(v_payer_id) ELSE NULL END;

  IF v_inv.doc_type IN ('factura', 'rectificativa') THEN
    IF v_issuer_snap IS NULL THEN
      RAISE EXCEPTION 'set a valid issuer fiscal identity before issuing a factura' USING ERRCODE = '22023';
    END IF;
    IF v_payer_snap IS NULL THEN
      RAISE EXCEPTION 'a factura requires a valid receiver fiscal identity' USING ERRCODE = '22023';
    END IF;
    -- K2 (RD 1619/2012 art. 6.1): name, NIF and address of both parties.
    v_missing := private.fiscal_snapshot_missing(v_issuer_snap);
    IF cardinality(v_missing) > 0 THEN
      RAISE EXCEPTION 'the issuer fiscal data is incomplete: %', array_to_string(v_missing, ', ')
        USING ERRCODE = '22023', HINT = 'issuer_incomplete';
    END IF;
    v_missing := private.fiscal_snapshot_missing(v_payer_snap);
    IF cardinality(v_missing) > 0 THEN
      RAISE EXCEPTION 'the payer fiscal data is incomplete: %', array_to_string(v_missing, ', ')
        USING ERRCODE = '22023', HINT = 'payer_incomplete';
    END IF;
  END IF;

  -- A rectificativa: its original is still an issued invoice of the same
  -- issuer (a correlative series is per issuer, and so is what it corrects).
  IF v_inv.doc_type = 'rectificativa' THEN
    SELECT * INTO v_orig FROM public.invoice
    WHERE id = v_inv.rectifies_invoice_id AND deleted_at IS NULL;
    IF v_orig.id IS NULL OR v_orig.status NOT IN ('issued', 'paid') THEN
      RAISE EXCEPTION 'the invoice to rectify is not an issued invoice' USING ERRCODE = '22023';
    END IF;
    IF v_orig.issuer_fiscal_identity_id IS DISTINCT FROM v_issuer_id THEN
      RAISE EXCEPTION 'a rectificativa is issued by the same issuer as the invoice it corrects'
        USING ERRCODE = '22023', HINT = 'issuer_changed';
    END IF;
    -- Nothing to correct is not a rectificativa: by difference, a zero; by
    -- substitution, the same base and the same payer as what stands now.
    SELECT s.subtotal, s.payer_snapshot INTO v_st_sub, v_st_snap
    FROM private.invoice_standing(private.invoice_root(v_inv.id), v_inv.id) s;
    IF (v_inv.rectification_mode = 'difference' AND v_inv.subtotal = 0)
       OR (v_inv.rectification_mode = 'substitution'
           AND v_inv.subtotal = v_st_sub
           AND (v_payer_snap - 'fiscal_identity_id') IS NOT DISTINCT FROM (v_st_snap - 'fiscal_identity_id')) THEN
      RAISE EXCEPTION 'this rectificativa changes nothing of what stands' USING ERRCODE = '22023', HINT = 'no_change';
    END IF;
  END IF;

  -- The date of the operation, when it is not today: the last function of
  -- the invoice's bolos (a rectificativa keeps its original's).
  v_operation := coalesce(
    v_inv.operation_date,
    v_orig.operation_date,
    (SELECT max((pf.performed_at AT TIME ZONE coalesce(nullif(v_ws.timezone, ''), 'Europe/Madrid'))::date)
       FROM public.invoice_line il
       JOIN public.performance pf ON pf.bolo_id = il.bolo_id AND pf.deleted_at IS NULL AND pf.status <> 'cancelled'
      WHERE il.invoice_id = v_inv.id)
  );
  IF v_operation = v_today THEN
    v_operation := NULL;
  END IF;

  -- Number is assigned only after every guard passes — no burnt correlatives.
  -- K2: the invoice is dated the day it is issued (fecha de expedición).
  v_year := extract(year FROM v_today)::integer;
  v_number := public.next_invoice_number(v_inv.workspace_id, v_inv.doc_type, v_issuer_id, v_year);

  UPDATE public.invoice SET
    status                    = 'issued',
    number                    = v_number,
    issued_on                 = v_today,
    operation_date            = v_operation,
    due_on                    = CASE WHEN due_on < v_today THEN v_today ELSE due_on END,
    expected_on               = CASE WHEN expected_on < v_today THEN v_today ELSE expected_on END,
    issuer_fiscal_identity_id = v_issuer_id,
    issuer_snapshot           = v_issuer_snap,
    payer_snapshot            = v_payer_snap,
    updated_at                = now()
  WHERE id = v_inv.id
  RETURNING * INTO v_inv;

  RETURN v_inv;
END;
$function$;

-- ── 6 · create_rectificativa ──────────────────────────────────────────────
-- p_subtotal is the base the invoice SHOULD have had (0 to cancel it whole).
-- By difference the rectificativa carries p_subtotal − what stands now (the
-- original and the rectificativas already issued, `invoice_standing`); by
-- substitution, p_subtotal itself, or what stands when it is null (a data
-- correction that keeps the amount). The taxes are the original's, on the new
-- base. The payer is the original's organization with its fiscal record as it
-- is now (a corrected NIF is what a substitution is for).
CREATE OR REPLACE FUNCTION public.create_rectificativa(
  p_invoice_id uuid,
  p_mode text,
  p_code text,
  p_subject text,
  p_reason text,
  p_subtotal numeric
)
 RETURNS invoice
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller uuid := auth.uid();
  v_orig   public.invoice;
  v_inv    public.invoice;
  v_base   numeric;
  v_total  numeric;
  v_desc   text;
  v_bolo   uuid;
  v_t      record;
  v_amount numeric;
  v_root   uuid;
  v_standing numeric;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  IF p_mode NOT IN ('difference', 'substitution') THEN
    RAISE EXCEPTION 'mode must be difference or substitution' USING ERRCODE = '22023';
  END IF;
  IF p_code NOT IN ('R1', 'R2', 'R3', 'R4') THEN
    RAISE EXCEPTION 'code must be R1, R2, R3 or R4' USING ERRCODE = '22023';
  END IF;
  IF coalesce(p_subject, '') !~ '^(0[1-9]|1[0-6]|8[0-5])$' THEN
    RAISE EXCEPTION 'subject must be a Facturae reason code' USING ERRCODE = '22023';
  END IF;
  IF length(btrim(coalesce(p_reason, ''))) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'a rectificativa needs a reason' USING ERRCODE = '22023';
  END IF;
  IF p_subtotal < 0 OR (p_subtotal IS NULL AND p_mode = 'difference') THEN
    RAISE EXCEPTION 'the corrected base cannot be negative or missing' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_orig FROM public.invoice
  WHERE id = p_invoice_id AND deleted_at IS NULL
  FOR UPDATE;

  IF v_orig.id IS NULL OR NOT (
    (v_orig.project_id IS NOT NULL AND public.has_permission(v_orig.project_id, 'edit:money'))
    OR (v_orig.project_id IS NULL AND public.is_workspace_admin(v_orig.workspace_id))
  ) THEN
    RAISE EXCEPTION 'invoice not found or edit:money required' USING ERRCODE = '42501';
  END IF;
  IF v_orig.doc_type NOT IN ('factura', 'rectificativa') OR v_orig.status NOT IN ('issued', 'paid') THEN
    RAISE EXCEPTION 'only an issued invoice is rectified' USING ERRCODE = '22023';
  END IF;
  v_root := private.invoice_root(v_orig.id);
  -- One open correction per chain: a second draft would race for the same base.
  IF EXISTS (
    SELECT 1 FROM public.invoice r
    WHERE r.doc_type = 'rectificativa' AND r.status = 'draft' AND r.deleted_at IS NULL
      AND r.workspace_id = v_orig.workspace_id
      AND private.invoice_root(r.id) = v_root
  ) THEN
    RAISE EXCEPTION 'this invoice already has a draft rectificativa' USING ERRCODE = '22023', HINT = 'draft_exists';
  END IF;

  SELECT s.subtotal INTO v_standing FROM private.invoice_standing(v_root) s;
  v_base := round(CASE WHEN p_mode = 'difference' THEN p_subtotal - v_standing ELSE coalesce(p_subtotal, v_standing) END, 2);
  IF p_mode = 'difference' AND v_base = 0 THEN
    RAISE EXCEPTION 'a rectificativa by difference needs a different amount; to correct data, substitute'
      USING ERRCODE = '22023', HINT = 'no_difference';
  END IF;

  SELECT il.description, il.bolo_id INTO v_desc, v_bolo
  FROM public.invoice_line il WHERE il.invoice_id = v_orig.id
  ORDER BY il.created_at LIMIT 1;

  INSERT INTO public.invoice (
    workspace_id, project_id, status, doc_type, country, subtotal, total, currency,
    payer_organization_id, payer_fiscal_identity_id, operation_date, created_by,
    rectifies_invoice_id, rectification_mode, rectification_code, rectification_subject, rectification_reason
  ) VALUES (
    v_orig.workspace_id, v_orig.project_id, 'draft', 'rectificativa', v_orig.country, v_base, v_base,
    v_orig.currency, v_orig.payer_organization_id,
    coalesce(
      (SELECT fi.id FROM public.workspace_organization o
         JOIN public.fiscal_identity fi ON fi.id = o.fiscal_identity_id
          AND fi.workspace_id = o.workspace_id AND fi.kind = 'receiver' AND fi.deleted_at IS NULL
        WHERE o.id = v_orig.payer_organization_id AND o.deleted_at IS NULL),
      v_orig.payer_fiscal_identity_id
    ),
    v_orig.operation_date, v_caller,
    v_orig.id, p_mode, p_code, p_subject, btrim(p_reason)
  ) RETURNING * INTO v_inv;

  -- A substitution that keeps the amount is the invoice again, every line of
  -- it (a fee and its per diems stay apart). Otherwise one line with what
  -- changes (a difference) or the new base (a substitution of the amount).
  IF p_mode = 'substitution'
     AND v_base = (SELECT coalesce(sum(il.line_total), 0) FROM public.invoice_line il WHERE il.invoice_id = v_orig.id) THEN
    INSERT INTO public.invoice_line (workspace_id, invoice_id, bolo_id, description, quantity, unit_amount)
    SELECT v_orig.workspace_id, v_inv.id, il.bolo_id, il.description, il.quantity, il.unit_amount
    FROM public.invoice_line il WHERE il.invoice_id = v_orig.id ORDER BY il.created_at;
  ELSE
    INSERT INTO public.invoice_line (workspace_id, invoice_id, bolo_id, description, quantity, unit_amount)
    VALUES (v_orig.workspace_id, v_inv.id, v_bolo, coalesce(v_desc, v_orig.number), 1, v_base);
  END IF;

  v_total := v_base;
  FOR v_t IN
    SELECT label, kind, rate_pct, exempt_reason, ordinal
    FROM public.invoice_tax_line WHERE invoice_id = v_orig.id ORDER BY ordinal
  LOOP
    v_amount := CASE v_t.kind
      WHEN 'add'      THEN round(v_base * v_t.rate_pct / 100, 2)
      WHEN 'withhold' THEN -round(v_base * v_t.rate_pct / 100, 2)
      ELSE 0
    END;
    v_total := v_total + v_amount;
    INSERT INTO public.invoice_tax_line (
      workspace_id, invoice_id, label, kind, rate_pct, base_amount, amount, exempt_reason, ordinal
    ) VALUES (
      v_orig.workspace_id, v_inv.id, v_t.label, v_t.kind, v_t.rate_pct, v_base, v_amount, v_t.exempt_reason, v_t.ordinal
    );
  END LOOP;

  UPDATE public.invoice SET total = v_total WHERE id = v_inv.id RETURNING * INTO v_inv;
  RETURN v_inv;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_rectificativa(uuid, text, text, text, text, numeric) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.create_rectificativa(uuid, text, text, text, text, numeric) TO authenticated;

-- ── 7 · set_invoice_tax_lines ─────────────────────────────────────────────
-- The taxes of a draft, replaced whole and the total recomputed: the same
-- validation as create_invoice_from_bolo. Not on an issued invoice (its guard
-- refuses it anyway).
CREATE OR REPLACE FUNCTION public.set_invoice_tax_lines(p_invoice_id uuid, p_tax_lines jsonb)
 RETURNS invoice
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller uuid := auth.uid();
  v_inv    public.invoice;
  v_elem   jsonb;
  v_label  text;
  v_kind   text;
  v_rate   numeric;
  v_reason text;
  v_amount numeric;
  v_total  numeric;
  v_ordinal integer := 0;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(coalesce(p_tax_lines, '[]'::jsonb)) <> 'array' THEN
    RAISE EXCEPTION 'tax_lines must be a JSON array' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_inv FROM public.invoice
  WHERE id = p_invoice_id AND deleted_at IS NULL
  FOR UPDATE;

  IF v_inv.id IS NULL OR NOT (
    (v_inv.project_id IS NOT NULL AND public.has_permission(v_inv.project_id, 'edit:money'))
    OR (v_inv.project_id IS NULL AND public.is_workspace_admin(v_inv.workspace_id))
  ) THEN
    RAISE EXCEPTION 'invoice not found or edit:money required' USING ERRCODE = '42501';
  END IF;
  IF v_inv.status <> 'draft' THEN
    RAISE EXCEPTION 'only a draft changes its taxes' USING ERRCODE = '22023', HINT = 'invoice_final';
  END IF;

  DELETE FROM public.invoice_tax_line WHERE invoice_id = v_inv.id;
  v_total := v_inv.subtotal;

  FOR v_elem IN SELECT value FROM jsonb_array_elements(coalesce(p_tax_lines, '[]'::jsonb))
  LOOP
    v_label  := btrim(coalesce(v_elem->>'label', ''));
    v_kind   := coalesce(v_elem->>'kind', '');
    v_rate   := coalesce((v_elem->>'rate_pct')::numeric, 0);
    v_reason := nullif(btrim(coalesce(v_elem->>'exempt_reason', '')), '');
    IF v_label = '' OR length(v_label) > 60 THEN
      RAISE EXCEPTION 'tax line label is required' USING ERRCODE = '22023';
    END IF;
    IF v_kind NOT IN ('add', 'withhold', 'exempt') THEN
      RAISE EXCEPTION 'tax line kind must be add, withhold or exempt' USING ERRCODE = '22023';
    END IF;
    IF v_rate < 0 OR v_rate > 100 THEN
      RAISE EXCEPTION 'tax line rate must be between 0 and 100' USING ERRCODE = '22023';
    END IF;
    IF v_kind = 'exempt' AND v_reason IS NULL THEN
      RAISE EXCEPTION 'an exempt tax line needs a reason' USING ERRCODE = '22023';
    END IF;
    v_amount := CASE v_kind
      WHEN 'add'      THEN round(v_inv.subtotal * v_rate / 100, 2)
      WHEN 'withhold' THEN -round(v_inv.subtotal * v_rate / 100, 2)
      ELSE 0
    END;
    v_total := v_total + v_amount;
    INSERT INTO public.invoice_tax_line (
      workspace_id, invoice_id, label, kind, rate_pct, base_amount, amount, exempt_reason, ordinal
    ) VALUES (
      v_inv.workspace_id, v_inv.id, v_label, v_kind, v_rate, v_inv.subtotal, v_amount, v_reason, v_ordinal
    );
    v_ordinal := v_ordinal + 1;
  END LOOP;

  UPDATE public.invoice SET total = v_total WHERE id = v_inv.id RETURNING * INTO v_inv;
  RETURN v_inv;
END;
$function$;

REVOKE ALL ON FUNCTION public.set_invoice_tax_lines(uuid, jsonb) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.set_invoice_tax_lines(uuid, jsonb) TO authenticated;

-- ── 8 · create_invoice_from_bolo: « · » en el concepto ────────────────────
CREATE OR REPLACE FUNCTION public.create_invoice_from_bolo(p_bolo_id uuid, p_tax_lines jsonb DEFAULT '[]'::jsonb, p_number text DEFAULT NULL::text, p_due_on date DEFAULT NULL::date, p_notes text DEFAULT NULL::text, p_expected_on date DEFAULT NULL::date, p_payment_condition text DEFAULT NULL::text, p_doc_type text DEFAULT NULL::text, p_payer_fiscal_identity_id uuid DEFAULT NULL::uuid, p_country text DEFAULT NULL::text, p_payer_organization_id uuid DEFAULT NULL::uuid)
 RETURNS invoice
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller uuid := auth.uid();
  v_bolo public.bolo;
  v_ws public.workspace;
  v_project_name text;
  v_first_date date;
  v_inferred_org uuid;
  v_payer_org uuid;
  v_payer_fi uuid;
  v_doc_type text;
  v_country text;
  v_subtotal numeric;
  v_total numeric;
  v_desc text;
  v_invoice public.invoice;
  v_elem jsonb;
  v_label text;
  v_kind text;
  v_rate numeric;
  v_reason text;
  v_amount numeric;
  v_ordinal integer := 0;
  v_tax_rows jsonb := '[]'::jsonb;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(coalesce(p_tax_lines, '[]'::jsonb)) <> 'array' THEN
    RAISE EXCEPTION 'tax_lines must be a JSON array' USING ERRCODE = '22023';
  END IF;
  IF p_country IS NOT NULL AND upper(btrim(p_country)) !~ '^[A-Z]{2}$' THEN
    RAISE EXCEPTION 'country must be an ISO alpha-2 code' USING ERRCODE = '22023';
  END IF;
  IF p_payment_condition IS NOT NULL AND length(p_payment_condition) > 2000 THEN
    RAISE EXCEPTION 'payment_condition is too long' USING ERRCODE = '22023';
  END IF;
  IF p_doc_type IS NOT NULL AND p_doc_type NOT IN ('factura', 'proforma') THEN
    RAISE EXCEPTION 'doc_type must be factura or proforma' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_bolo
  FROM public.bolo
  WHERE id = p_bolo_id AND deleted_at IS NULL;

  IF v_bolo.id IS NULL THEN
    RAISE EXCEPTION 'bolo not found' USING ERRCODE = '42501';
  END IF;
  IF NOT public.has_permission(v_bolo.project_id, 'edit:money') THEN
    RAISE EXCEPTION 'edit:money required' USING ERRCODE = '42501';
  END IF;
  IF v_bolo.fee_amount IS NULL THEN
    RAISE EXCEPTION 'bolo has no fee: set the fee first' USING ERRCODE = '22023';
  END IF;
  IF p_expected_on IS NOT NULL AND p_expected_on < CURRENT_DATE THEN
    RAISE EXCEPTION 'expected_on cannot precede issued_on' USING ERRCODE = '22023';
  END IF;

  IF p_payer_organization_id IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM public.workspace_organization o
    WHERE o.workspace_id = v_bolo.workspace_id
      AND o.id = p_payer_organization_id
      AND o.deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'payer organization is not in the bolo workspace' USING ERRCODE = '42501';
  END IF;

  IF p_payer_fiscal_identity_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.fiscal_identity fi
    WHERE fi.id = p_payer_fiscal_identity_id
      AND fi.workspace_id = v_bolo.workspace_id
      AND fi.kind = 'receiver'
      AND fi.deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'receiver fiscal identity is not a workspace receiver' USING ERRCODE = '42501';
  END IF;

  -- doc_type: explicit param wins; else derive from the workspace invoicing_mode
  -- (interno → proforma, legal/off → factura).
  SELECT * INTO v_ws FROM public.workspace WHERE id = v_bolo.workspace_id;
  v_doc_type := coalesce(
    p_doc_type,
    CASE WHEN v_ws.settings->>'invoicing_mode' = 'interno' THEN 'proforma' ELSE 'factura' END
  );

  -- country: the tax regime this document is snapshotted under. The app passes
  -- the resolved regime; fall back to the bolo's, then the workspace's.
  v_country := upper(nullif(btrim(coalesce(p_country, v_bolo.country, v_ws.country, '')), ''));

  SELECT name INTO v_project_name FROM public.project WHERE id = v_bolo.project_id;

  -- The deal may span several functions; date the line by the earliest one.
  SELECT min(pf.performed_at) INTO v_first_date
  FROM public.performance pf
  WHERE pf.bolo_id = v_bolo.id AND pf.deleted_at IS NULL;

  -- ADR-099 §4: nothing is inferred from someone else's private conversation.
  -- The same criterion as the conversation_select policy.
  SELECT organization_id INTO v_inferred_org
  FROM public.conversation
  WHERE id = v_bolo.conversation_id AND deleted_at IS NULL
    AND (private_to IS NULL OR private_to = v_caller);

  -- ADR-102 decision 5: the payer is the organization.
  v_payer_org := coalesce(p_payer_organization_id, v_inferred_org);
  IF v_payer_org IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.workspace_organization o
    WHERE o.workspace_id = v_bolo.workspace_id AND o.id = v_payer_org AND o.deleted_at IS NULL
  ) THEN
    v_payer_org := NULL;
  END IF;

  -- Explicit receiver wins; else the organization's own, if still live.
  v_payer_fi := p_payer_fiscal_identity_id;
  IF v_payer_fi IS NULL AND v_payer_org IS NOT NULL THEN
    SELECT fi.id INTO v_payer_fi
    FROM public.workspace_organization o
    JOIN public.fiscal_identity fi
      ON fi.id = o.fiscal_identity_id
     AND fi.workspace_id = o.workspace_id
     AND fi.kind = 'receiver'
     AND fi.deleted_at IS NULL
    WHERE o.id = v_payer_org;
  END IF;

  v_subtotal := v_bolo.fee_amount;
  v_total := v_subtotal;

  -- Validate + compute each generic tax line. The per-country preset (app layer)
  -- decided which lines apply; the core just signs each and sums the total.
  FOR v_elem IN SELECT value FROM jsonb_array_elements(coalesce(p_tax_lines, '[]'::jsonb))
  LOOP
    v_label  := btrim(coalesce(v_elem->>'label', ''));
    v_kind   := coalesce(v_elem->>'kind', '');
    v_rate   := coalesce((v_elem->>'rate_pct')::numeric, 0);
    v_reason := nullif(btrim(coalesce(v_elem->>'exempt_reason', '')), '');

    IF v_label = '' THEN
      RAISE EXCEPTION 'tax line label is required' USING ERRCODE = '22023';
    END IF;
    IF v_kind NOT IN ('add', 'withhold', 'exempt') THEN
      RAISE EXCEPTION 'tax line kind must be add, withhold or exempt' USING ERRCODE = '22023';
    END IF;
    IF v_rate < 0 OR v_rate > 100 THEN
      RAISE EXCEPTION 'tax line rate must be between 0 and 100' USING ERRCODE = '22023';
    END IF;
    IF v_kind = 'exempt' AND v_reason IS NULL THEN
      RAISE EXCEPTION 'an exempt tax line needs a reason' USING ERRCODE = '22023';
    END IF;

    v_amount := CASE v_kind
      WHEN 'add'      THEN round(v_subtotal * v_rate / 100, 2)
      WHEN 'withhold' THEN -round(v_subtotal * v_rate / 100, 2)
      ELSE 0
    END;
    v_total := v_total + v_amount;

    v_tax_rows := v_tax_rows || jsonb_build_object(
      'label', v_label, 'kind', v_kind, 'rate_pct', v_rate,
      'base_amount', v_subtotal, 'amount', v_amount,
      'exempt_reason', v_reason, 'ordinal', v_ordinal
    );
    v_ordinal := v_ordinal + 1;
  END LOOP;

  v_desc := concat_ws(
    ' · ',
    coalesce(v_project_name, 'Performance'),
    nullif(concat_ws(', ', v_bolo.venue_name, v_bolo.city), ''),
    to_char(v_first_date, 'YYYY-MM-DD')
  );

  INSERT INTO public.invoice (
    workspace_id, project_id, number, due_on, expected_on, payment_condition,
    status, doc_type, country, subtotal, total,
    currency, payer_organization_id, payer_fiscal_identity_id, notes, created_by
  ) VALUES (
    v_bolo.workspace_id,
    v_bolo.project_id,
    nullif(btrim(coalesce(p_number, '')), ''),
    p_due_on,
    p_expected_on,
    nullif(btrim(coalesce(p_payment_condition, '')), ''),
    'draft',
    v_doc_type,
    v_country,
    v_subtotal,
    v_total,
    coalesce(v_bolo.fee_currency, 'EUR'),
    v_payer_org,
    v_payer_fi,
    nullif(btrim(coalesce(p_notes, '')), ''),
    v_caller
  ) RETURNING * INTO v_invoice;

  INSERT INTO public.invoice_line (
    workspace_id, invoice_id, bolo_id, description, quantity, unit_amount
  ) VALUES (
    v_bolo.workspace_id, v_invoice.id, v_bolo.id, v_desc, 1, v_subtotal
  );

  INSERT INTO public.invoice_tax_line (
    workspace_id, invoice_id, label, kind, rate_pct, base_amount, amount, exempt_reason, ordinal
  )
  SELECT
    v_bolo.workspace_id, v_invoice.id,
    e->>'label', e->>'kind', (e->>'rate_pct')::numeric,
    (e->>'base_amount')::numeric, (e->>'amount')::numeric,
    e->>'exempt_reason', (e->>'ordinal')::integer
  FROM jsonb_array_elements(v_tax_rows) AS e;

  RETURN v_invoice;
END;
$function$;
