-- K2 (repaso 28-11) · Una factura emitida no se edita: se corrige con una
-- rectificativa (RD 1619/2012, art. 15). Y no se emite sin los datos fiscales
-- de las dos partes (art. 6.1: nombre, NIF y domicilio de emisor y
-- destinatario). ADR-271.
--
-- Comprobado en la base local antes de esta migración:
--   · `update_invoice(id, {status:'draft'})` devolvía a borrador una factura
--     emitida, con su número, y `{status:'cancelled'}` la anulaba sin rastro.
--   · `invoice_tax_line` seguía con INSERT/UPDATE/DELETE para `authenticated`
--     (el endurecimiento del 24-07 cerró invoice, invoice_line y payment y se
--     dejó esta): con `edit:money` se podía poner a 0 el IVA de una emitida
--     por PostgREST.
--
-- Qué hace:
--   1. `guard_final_invoice`: en una factura legal (factura o rectificativa)
--      emitida, pagada, o anulada con número, nada de lo que se imprime
--      cambia (los punteros internos sí: la organización pagadora, que mueve
--      la fusión de organizaciones, y el proyecto), el estado solo va de emitida a pagada y vuelta (lo deriva el
--      cobro), y no se borra ni a medias (`deleted_at`). Vale para cualquier
--      camino, RPC o no. Solo `service_role` puede borrar la fila entera: la
--      limpieza de los tests RLS en el espacio de pruebas; la app nunca usa
--      esa clave para el dinero.
--   2. `guard_final_invoice_child`: lo mismo para sus líneas e impuestos.
--   3. Fuera los permisos de escritura que quedaban en `invoice_tax_line`.
--   4. `update_invoice`: en una factura legal ya no se vuelve a borrador; un
--      borrador se puede anular; una emitida solo admite `expected_on` (cuándo
--      espero cobrarla: es mío, no se imprime). La proforma sigue igual: no es
--      una factura.
--   5. `issue_invoice`: una factura no se emite si al emisor o al pagador les
--      falta nombre, NIF, dirección, código postal o ciudad. La proforma, sí.
--      Y la fecha de expedición es la del día en que se emite, no la del
--      borrador (el número y la fecha corren en el mismo orden).
--
-- Rollback: volver a las definiciones de 20261012200000 (update_invoice) y
-- 20260722104500 (issue_invoice), DROP de los dos triggers y sus funciones,
-- y GRANT INSERT, UPDATE, DELETE ON invoice_tax_line TO authenticated.

-- ── 1 · La factura emitida no cambia ──────────────────────────────────────
CREATE OR REPLACE FUNCTION private.invoice_is_final(p_doc_type text, p_status public.invoice_status, p_number text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT p_doc_type <> 'proforma'
     AND (p_status IN ('issued', 'paid') OR (p_status = 'cancelled' AND p_number IS NOT NULL));
$$;

CREATE OR REPLACE FUNCTION private.guard_final_invoice()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT private.invoice_is_final(OLD.doc_type, OLD.status, OLD.number) THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;

  IF TG_OP = 'DELETE' THEN
    -- The role PostgREST switched to, not the definer's.
    IF current_setting('role', true) = 'service_role' THEN
      RETURN OLD;
    END IF;
    RAISE EXCEPTION 'an issued invoice cannot be deleted: correct it with a rectificativa'
      USING ERRCODE = '22023', HINT = 'invoice_final';
  END IF;

  IF NOT (
    NEW.status = OLD.status
    OR (OLD.status = 'issued' AND NEW.status = 'paid')
    OR (OLD.status = 'paid' AND NEW.status = 'issued')
  ) THEN
    RAISE EXCEPTION 'an issued invoice cannot go back to draft or be cancelled: correct it with a rectificativa'
      USING ERRCODE = '22023', HINT = 'invoice_final';
  END IF;

  -- Everything but the collection status, the expected date, the internal
  -- bag and the internal links stays as it was issued. The payer
  -- organization and the project are pointers, not what the invoice prints
  -- (that is `payer_snapshot`, frozen): merging two organizations (ADR-084)
  -- and undoing it move them, and a project's ON DELETE SET NULL clears it.
  IF (to_jsonb(NEW) - ARRAY['status', 'expected_on', 'custom_fields', 'updated_at', 'payer_organization_id', 'project_id'])
     IS DISTINCT FROM
     (to_jsonb(OLD) - ARRAY['status', 'expected_on', 'custom_fields', 'updated_at', 'payer_organization_id', 'project_id']) THEN
    RAISE EXCEPTION 'an issued invoice cannot be edited: correct it with a rectificativa'
      USING ERRCODE = '22023', HINT = 'invoice_final';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.guard_final_invoice() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.invoice_is_final(text, public.invoice_status, text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION private.invoice_is_final(text, public.invoice_status, text) TO authenticated;

DROP TRIGGER IF EXISTS invoice_guard_final ON public.invoice;
CREATE TRIGGER invoice_guard_final
  BEFORE UPDATE OR DELETE ON public.invoice
  FOR EACH ROW EXECUTE FUNCTION private.guard_final_invoice();

-- ── 2 · Ni sus líneas ni sus impuestos ────────────────────────────────────
CREATE OR REPLACE FUNCTION private.guard_final_invoice_child()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_invoice_id uuid := CASE WHEN TG_OP = 'INSERT' THEN NEW.invoice_id ELSE OLD.invoice_id END;
  v_final boolean;
BEGIN
  -- A cascade from deleting the invoice finds no parent row: let it through.
  SELECT private.invoice_is_final(i.doc_type, i.status, i.number) INTO v_final
  FROM public.invoice i WHERE i.id = v_invoice_id;
  IF coalesce(v_final, false) THEN
    RAISE EXCEPTION 'the lines of an issued invoice cannot change: correct it with a rectificativa'
      USING ERRCODE = '22023', HINT = 'invoice_final';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.invoice_id IS DISTINCT FROM OLD.invoice_id THEN
    SELECT private.invoice_is_final(i.doc_type, i.status, i.number) INTO v_final
    FROM public.invoice i WHERE i.id = NEW.invoice_id;
    IF coalesce(v_final, false) THEN
      RAISE EXCEPTION 'the lines of an issued invoice cannot change: correct it with a rectificativa'
        USING ERRCODE = '22023', HINT = 'invoice_final';
    END IF;
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

REVOKE ALL ON FUNCTION private.guard_final_invoice_child() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS invoice_line_guard_final ON public.invoice_line;
CREATE TRIGGER invoice_line_guard_final
  BEFORE INSERT OR UPDATE OR DELETE ON public.invoice_line
  FOR EACH ROW EXECUTE FUNCTION private.guard_final_invoice_child();

DROP TRIGGER IF EXISTS invoice_tax_line_guard_final ON public.invoice_tax_line;
CREATE TRIGGER invoice_tax_line_guard_final
  BEFORE INSERT OR UPDATE OR DELETE ON public.invoice_tax_line
  FOR EACH ROW EXECUTE FUNCTION private.guard_final_invoice_child();

-- ── 3 · Impuestos solo por RPC, como el resto del dinero ──────────────────
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.invoice_tax_line FROM authenticated, anon;
-- TRUNCATE skips row triggers: nobody but the owner gets it on money tables.
REVOKE TRUNCATE ON TABLE public.invoice, public.invoice_line, public.payment FROM authenticated, anon;

-- ── 4 · update_invoice ────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.update_invoice(p_invoice_id uuid, p_patch jsonb)
 RETURNS invoice
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller uuid := auth.uid();
  v_inv    public.invoice;
  v_status text;
  v_org    uuid;
  v_org_fi uuid;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  IF p_patch IS NULL OR jsonb_typeof(p_patch) <> 'object' OR p_patch = '{}'::jsonb THEN
    RAISE EXCEPTION 'empty patch' USING ERRCODE = '22023';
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

  IF p_patch ? 'number' THEN
    RAISE EXCEPTION 'invoice numbers are assigned by issue_invoice(), not by hand'
      USING ERRCODE = '42501';
  END IF;

  -- K2: an issued legal invoice only takes the date I expect to collect it.
  IF private.invoice_is_final(v_inv.doc_type, v_inv.status, v_inv.number)
     AND (p_patch - 'expected_on') <> '{}'::jsonb THEN
    RAISE EXCEPTION 'an issued invoice cannot be edited: correct it with a rectificativa'
      USING ERRCODE = '22023', HINT = 'invoice_final';
  END IF;

  IF p_patch ? 'status' THEN
    v_status := p_patch->>'status';
    IF v_status = 'issued' THEN
      RAISE EXCEPTION 'issue an invoice through issue_invoice() so it gets a real correlative and frozen snapshots'
        USING ERRCODE = '42501';
    END IF;
    IF v_status = 'paid' THEN
      RAISE EXCEPTION 'paid is derived from payments, not set directly' USING ERRCODE = '42501';
    END IF;
    IF v_status NOT IN ('draft', 'cancelled') THEN
      RAISE EXCEPTION 'status must be draft or cancelled' USING ERRCODE = '22023';
    END IF;
  END IF;

  -- ADR-102 phase 2b: the payer organization, on a draft only (an issued
  -- invoice froze its payer). Setting it also sets the receiver fiscal
  -- identity to the organization's own (null if it has none, or on clear):
  -- re-setting the same organization after adding its fiscal data is how a
  -- draft picks them up before issue_invoice freezes them.
  IF p_patch ? 'payer_organization_id' THEN
    IF v_inv.status <> 'draft' THEN
      RAISE EXCEPTION 'the payer can only change on a draft' USING ERRCODE = '22023';
    END IF;
    v_org := nullif(p_patch->>'payer_organization_id', '')::uuid;
    IF v_org IS NOT NULL THEN
      SELECT o.id, fi.id INTO v_org, v_org_fi
      FROM public.workspace_organization o
      LEFT JOIN public.fiscal_identity fi
        ON fi.id = o.fiscal_identity_id
       AND fi.workspace_id = o.workspace_id
       AND fi.kind = 'receiver'
       AND fi.deleted_at IS NULL
      WHERE o.id = v_org
        AND o.workspace_id = v_inv.workspace_id
        AND o.deleted_at IS NULL;
      IF v_org IS NULL THEN
        RAISE EXCEPTION 'payer organization is not in the invoice workspace' USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;

  UPDATE public.invoice SET
    status = CASE WHEN p_patch ? 'status'
      THEN (p_patch->>'status')::public.invoice_status ELSE status END,
    due_on = CASE WHEN p_patch ? 'due_on'
      THEN nullif(p_patch->>'due_on', '')::date ELSE due_on END,
    expected_on = CASE WHEN p_patch ? 'expected_on'
      THEN nullif(p_patch->>'expected_on', '')::date ELSE expected_on END,
    payment_condition = CASE WHEN p_patch ? 'payment_condition'
      THEN nullif(btrim(coalesce(p_patch->>'payment_condition', '')), '') ELSE payment_condition END,
    payer_organization_id = CASE WHEN p_patch ? 'payer_organization_id'
      THEN v_org ELSE payer_organization_id END,
    payer_fiscal_identity_id = CASE WHEN p_patch ? 'payer_organization_id'
      THEN v_org_fi ELSE payer_fiscal_identity_id END,
    notes = CASE WHEN p_patch ? 'notes'
      THEN nullif(btrim(coalesce(p_patch->>'notes', '')), '') ELSE notes END
  WHERE id = v_inv.id
  RETURNING * INTO v_inv;

  RETURN v_inv;
END;
$function$;

-- ── 5 · issue_invoice: los datos fiscales de las dos partes ───────────────
CREATE OR REPLACE FUNCTION private.fiscal_snapshot_missing(p_snap jsonb)
RETURNS text[]
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT coalesce(array_agg(f ORDER BY o), ARRAY[]::text[])
  FROM unnest(ARRAY['legal_name', 'tax_id', 'address_line_1', 'postal_code', 'city']) WITH ORDINALITY AS t(f, o)
  WHERE p_snap IS NULL OR btrim(coalesce(p_snap->>f, '')) = '';
$$;

REVOKE ALL ON FUNCTION private.fiscal_snapshot_missing(jsonb) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION private.fiscal_snapshot_missing(jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.issue_invoice(p_invoice_id uuid)
 RETURNS invoice
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller    uuid := auth.uid();
  v_inv       public.invoice;
  v_ws        public.workspace;
  v_issuer_id   uuid;
  v_payer_id    uuid;
  v_issuer_snap jsonb;
  v_payer_snap  jsonb;
  v_year        integer;
  v_number      text;
  v_missing     text[];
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

  IF v_inv.doc_type = 'factura' THEN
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

  -- Number is assigned only after every guard passes — no burnt correlatives.
  -- K2: the invoice is dated the day it is issued (fecha de expedición), so
  -- the correlative and the dates run in the same order.
  v_year := extract(year FROM CURRENT_DATE)::integer;
  v_number := public.next_invoice_number(v_inv.workspace_id, v_inv.doc_type, v_issuer_id, v_year);

  UPDATE public.invoice SET
    status                    = 'issued',
    number                    = v_number,
    issued_on                 = CURRENT_DATE,
    due_on                    = CASE WHEN due_on < CURRENT_DATE THEN CURRENT_DATE ELSE due_on END,
    expected_on               = CASE WHEN expected_on < CURRENT_DATE THEN CURRENT_DATE ELSE expected_on END,
    issuer_fiscal_identity_id = v_issuer_id,
    issuer_snapshot           = v_issuer_snap,
    payer_snapshot            = v_payer_snap,
    updated_at                = now()
  WHERE id = v_inv.id
  RETURNING * INTO v_inv;

  RETURN v_inv;
END;
$function$;
