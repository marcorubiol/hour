-- K2 (repaso 28-11) · Verifactu, preparado sin enviar: el registro de
-- facturación de alta de cada factura, inalterable, con su huella SHA-256
-- encadenada a la anterior del mismo emisor. ADR-271.
--
-- Verifactu (RD 1007/2023, Orden HAC/1177/2024) obliga desde el 6-10-2028
-- (RDL 43/2026); hasta entonces es periodo de pruebas. Hour aún no envía nada
-- a la AEAT: guarda los registros, de modo que el envío, cuando llegue, sea
-- una integración y no una migración de datos.
--
-- La huella sigue la especificación de la AEAT para el registro de alta: los
-- campos en este orden, separados por «&», en UTF-8, SHA-256 y hexadecimal en
-- mayúsculas. Comprobado con los dos ejemplos de la especificación
-- (`$lib/verifactu.test.ts`):
--   IDEmisorFactura=<NIF>&NumSerieFactura=<número>&FechaExpedicionFactura=<dd-mm-aaaa>
--   &TipoFactura=<F1|R1..R4>&CuotaTotal=<IVA>&ImporteTotal=<base+IVA>
--   &Huella=<huella anterior o vacío>&FechaHoraHusoGenRegistro=<aaaa-mm-ddThh:mm:ss+hh:mm>
--
--   1. `invoice_record`: una fila por registro. Solo se añade (un trigger
--      rechaza UPDATE, DELETE y TRUNCATE para cualquiera); la cadena es por
--      cuenta de Hour y NIF emisor (`<account>:<NIF>`), con su número de orden, y guarda el texto exacto que se
--      firmó con la huella. `invoice_id` no es FK a propósito: el registro
--      sobrevive a lo que pase con la fila de la factura.
--   2. `invoice_record_on_issue`: al pasar una factura o rectificativa de
--      borrador a emitida, escribe su alta en la misma transacción. Cualquier
--      camino que emita pasa por aquí.
--   3. Lectura: owner y admin del espacio. Nadie escribe por PostgREST.
--
-- La CuotaTotal es la del IVA (las retenciones de IRPF no son cuota) y el
-- ImporteTotal es base más IVA, sin restar la retención [de memoria: verificar
-- con los Diseños de registro antes de enviar].
--
-- Rollback: DROP TRIGGER invoice_record_on_issue ON invoice; DROP TABLE
-- invoice_record (solo en local o staging: en producción los registros no se
-- borran).

-- ── 1 · invoice_record ────────────────────────────────────────────────────
CREATE TABLE public.invoice_record (
  id                        uuid PRIMARY KEY DEFAULT uuid_generate_v7(),
  workspace_id              uuid NOT NULL REFERENCES public.workspace (id),
  issuer_fiscal_identity_id uuid,
  chain_key                 text NOT NULL,
  seq                       integer NOT NULL CHECK (seq >= 1),
  kind                      text NOT NULL CHECK (kind IN ('alta', 'anulacion')),
  invoice_id                uuid NOT NULL,
  issuer_tax_id             text NOT NULL,
  invoice_number            text NOT NULL,
  invoice_issued_on         date NOT NULL,
  invoice_type              text NOT NULL CHECK (invoice_type IN ('F1', 'F2', 'R1', 'R2', 'R3', 'R4', 'R5')),
  rectification_mode        text CHECK (rectification_mode IN ('S', 'I')),
  total_tax                 numeric(12,2) NOT NULL,
  total                     numeric(12,2) NOT NULL,
  previous_record_id        uuid REFERENCES public.invoice_record (id),
  previous_hash             text,
  generated_at              text NOT NULL,
  hash_input                text NOT NULL,
  hash                      text NOT NULL CHECK (hash ~ '^[0-9A-F]{64}$'),
  created_at                timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT invoice_record_chain_unique UNIQUE (chain_key, seq),
  CONSTRAINT invoice_record_chain_link CHECK ((seq = 1) = (previous_hash IS NULL))
);

COMMENT ON TABLE public.invoice_record IS
  'Registro de facturación (Verifactu, RD 1007/2023): one append-only row per alta/anulación, SHA-256 chained per issuer NIF. Not sent to the AEAT yet (ADR-271).';

CREATE INDEX invoice_record_invoice_idx ON public.invoice_record (invoice_id);
CREATE INDEX invoice_record_workspace_idx ON public.invoice_record (workspace_id, created_at);

ALTER TABLE public.invoice_record ENABLE ROW LEVEL SECURITY;

CREATE POLICY invoice_record_select ON public.invoice_record
  FOR SELECT TO authenticated
  USING (public.is_workspace_admin(workspace_id));

REVOKE ALL ON TABLE public.invoice_record FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.invoice_record TO authenticated;

CREATE OR REPLACE FUNCTION private.guard_invoice_record_append_only()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'invoice records are append-only (Verifactu): % refused', TG_OP
    USING ERRCODE = '42501';
END;
$$;

REVOKE ALL ON FUNCTION private.guard_invoice_record_append_only() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER invoice_record_append_only
  BEFORE UPDATE OR DELETE ON public.invoice_record
  FOR EACH ROW EXECUTE FUNCTION private.guard_invoice_record_append_only();
CREATE TRIGGER invoice_record_no_truncate
  BEFORE TRUNCATE ON public.invoice_record
  FOR EACH STATEMENT EXECUTE FUNCTION private.guard_invoice_record_append_only();

-- ── 2 · El alta, al emitir ────────────────────────────────────────────────
-- «2026-11-28T19:20:30+01:00» on the space's wall clock.
CREATE OR REPLACE FUNCTION private.verifactu_timestamp(p_at timestamptz, p_tz text)
RETURNS text
LANGUAGE sql
STABLE
AS $$
  WITH t AS (
    SELECT (p_at AT TIME ZONE p_tz) AS local,
           (p_at AT TIME ZONE p_tz) - (p_at AT TIME ZONE 'UTC') AS off
  )
  SELECT to_char(local, 'YYYY-MM-DD"T"HH24:MI:SS')
      || CASE WHEN off < interval '0' THEN '-' ELSE '+' END
      || to_char(abs(extract(epoch FROM off))::int / 3600, 'FM00')
      || ':'
      || to_char((abs(extract(epoch FROM off))::int % 3600) / 60, 'FM00')
  FROM t;
$$;

-- The Spanish NIF as Verifactu wants it: no spaces or dashes, no «ES» prefix.
CREATE OR REPLACE FUNCTION private.verifactu_nif(p_tax_id text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT regexp_replace(regexp_replace(upper(coalesce(p_tax_id, '')), '[^0-9A-Z]', '', 'g'), '^ES(?=[0-9A-Z]{9}$)', '');
$$;

CREATE OR REPLACE FUNCTION private.invoice_record_on_issue()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_nif      text;
  v_tz       text;
  v_chain    text;
  v_prev     public.invoice_record;
  v_seq      integer;
  v_type     text;
  v_tax      numeric;
  v_total    numeric;
  v_at       text;
  v_input    text;
BEGIN
  IF NOT (OLD.status = 'draft' AND NEW.status = 'issued' AND NEW.doc_type IN ('factura', 'rectificativa')) THEN
    RETURN NEW;
  END IF;

  v_nif := private.verifactu_nif(NEW.issuer_snapshot->>'tax_id');
  IF v_nif = '' THEN
    RAISE EXCEPTION 'an invoice record needs the issuer NIF' USING ERRCODE = '22023', HINT = 'issuer_incomplete';
  END IF;
  SELECT coalesce(nullif(w.timezone, ''), 'Europe/Madrid'), w.account_id::text || ':' || v_nif
  INTO v_tz, v_chain
  FROM public.workspace w WHERE w.id = NEW.workspace_id;

  -- One chain per Hour account and issuer NIF, in order: two issues of the
  -- same chain queue here. Never per NIF alone: a NIF is typed text, and
  -- another account writing someone's NIF must not land in their chain (a
  -- multi-client SIF keeps each client's records apart).
  PERFORM pg_advisory_xact_lock(hashtextextended('invoice_record:' || v_chain, 0));
  SELECT * INTO v_prev FROM public.invoice_record
  WHERE chain_key = v_chain ORDER BY seq DESC LIMIT 1;
  v_seq := coalesce(v_prev.seq, 0) + 1;

  v_type := CASE WHEN NEW.doc_type = 'rectificativa' THEN NEW.rectification_code ELSE 'F1' END;
  SELECT coalesce(sum(amount) FILTER (WHERE kind = 'add'), 0) INTO v_tax
  FROM public.invoice_tax_line WHERE invoice_id = NEW.id;
  v_tax := round(v_tax, 2);
  v_total := round(NEW.subtotal + v_tax, 2);
  v_at := private.verifactu_timestamp(now(), v_tz);

  v_input := 'IDEmisorFactura=' || v_nif
    || '&NumSerieFactura=' || NEW.number
    || '&FechaExpedicionFactura=' || to_char(NEW.issued_on, 'DD-MM-YYYY')
    || '&TipoFactura=' || v_type
    || '&CuotaTotal=' || to_char(v_tax, 'FM9999999990.00')
    || '&ImporteTotal=' || to_char(v_total, 'FM9999999990.00')
    || '&Huella=' || coalesce(v_prev.hash, '')
    || '&FechaHoraHusoGenRegistro=' || v_at;

  INSERT INTO public.invoice_record (
    workspace_id, issuer_fiscal_identity_id, chain_key, seq, kind, invoice_id,
    issuer_tax_id, invoice_number, invoice_issued_on, invoice_type, rectification_mode,
    total_tax, total, previous_record_id, previous_hash, generated_at, hash_input, hash
  ) VALUES (
    NEW.workspace_id, NEW.issuer_fiscal_identity_id, v_chain, v_seq, 'alta', NEW.id,
    v_nif, NEW.number, NEW.issued_on, v_type,
    CASE NEW.rectification_mode WHEN 'substitution' THEN 'S' WHEN 'difference' THEN 'I' END,
    v_tax, v_total, v_prev.id, v_prev.hash, v_at, v_input,
    upper(encode(extensions.digest(convert_to(v_input, 'UTF8'), 'sha256'), 'hex'))
  );

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.invoice_record_on_issue() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER invoice_record_on_issue
  AFTER UPDATE OF status ON public.invoice
  FOR EACH ROW EXECUTE FUNCTION private.invoice_record_on_issue();

-- ── 3 · Lo que la hoja de una factura necesita saber ──────────────────────
-- For whoever reads the invoice (the same rule as `invoice_select`):
--   · `has_record`: whether it has its Verifactu alta (the QR prints only
--     then: an invoice issued before this migration has none);
--   · for a rectificativa, what stands of the invoice it corrects without it
--     (`standing_subtotal`, `standing_payer`): the «Emitir» sheet says when it
--     would change nothing, before issue_invoice refuses it;
--   · for a draft, the dates issue_invoice will write (`today` on the space's
--     clock, `operation_date` from the last live function of its bolos), so
--     the sheet shows them: the performance's bolo is behind read:money.
CREATE OR REPLACE FUNCTION public.invoice_issue_context(p_invoice_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_inv public.invoice;
  v_sub numeric;
  v_snap jsonb;
  v_tz text;
  v_today date;
  v_operation date;
BEGIN
  SELECT * INTO v_inv FROM public.invoice WHERE id = p_invoice_id AND deleted_at IS NULL;
  IF v_inv.id IS NULL OR NOT (
    (v_inv.project_id IS NOT NULL AND public.has_permission(v_inv.project_id, 'read:money'))
    OR (v_inv.project_id IS NULL AND public.is_workspace_admin(v_inv.workspace_id))
  ) THEN
    RETURN NULL;
  END IF;
  IF v_inv.doc_type = 'rectificativa' THEN
    SELECT s.subtotal, s.payer_snapshot INTO v_sub, v_snap
    FROM private.invoice_standing(private.invoice_root(v_inv.id), v_inv.id) s;
  END IF;
  IF v_inv.status = 'draft' THEN
    SELECT coalesce(nullif(w.timezone, ''), 'Europe/Madrid') INTO v_tz FROM public.workspace w WHERE w.id = v_inv.workspace_id;
    v_today := (now() AT TIME ZONE v_tz)::date;
    v_operation := coalesce(
      v_inv.operation_date,
      (SELECT max((pf.performed_at AT TIME ZONE v_tz)::date)
         FROM public.invoice_line il
         JOIN public.performance pf ON pf.bolo_id = il.bolo_id AND pf.deleted_at IS NULL AND pf.status <> 'cancelled'
        WHERE il.invoice_id = v_inv.id)
    );
    IF v_operation = v_today THEN v_operation := NULL; END IF;
  END IF;
  RETURN jsonb_build_object(
    'today', v_today,
    'operation_date', v_operation,
    'has_record', EXISTS (SELECT 1 FROM public.invoice_record r WHERE r.invoice_id = v_inv.id AND r.kind = 'alta'),
    'standing_subtotal', v_sub,
    'standing_payer', v_snap
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.invoice_issue_context(uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.invoice_issue_context(uuid) TO authenticated;
