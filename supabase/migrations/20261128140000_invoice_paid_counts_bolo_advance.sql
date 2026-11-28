-- Una factura pasa a pagada cuando sus cobros MÁS el anticipo de su bolo cubren
-- su total (revisión de Cuentas 28-11, B1; ADR-258 § 3, ADR-086 D3).
--
-- El anticipo a la firma se apunta contra el bolo (aún no había factura). La
-- app ya lo resta de lo que falta de la factura (`boloCredits`, A2), así que lo
-- que se propone cobrar después es el total menos el anticipo. Hasta ahora el
-- disparador solo sumaba los cobros con `invoice_id`: Zaragoza (5.512 €, con
-- 1.560 € de anticipo) quedaba «emitida» con todo cobrado.
--
-- Regla, la misma que `boloCredits`: el anticipo cuenta para una factura cuyas
-- líneas son todas de un mismo bolo; son los cobros vivos con `bolo_id` de ese
-- bolo y sin `invoice_id`. Y un cobro de bolo que se apunta o se quita después
-- de emitir también recalcula las facturas de su bolo.
--
-- Lo pagado de una factura se calcula en un solo sitio, `invoice_paid_amount`,
-- que leen el disparador que deriva el estado y el guardián que impide ponerlo a
-- mano (`guard_derived_invoice_paid_status`): si no dijeran lo mismo, el
-- guardián rechazaría lo que el disparador deriva. Las dos de siempre conservan
-- su firma (trigger, sin argumentos), copiada de la base viva.

CREATE OR REPLACE FUNCTION public.invoice_paid_amount(p_invoice_id uuid)
 RETURNS numeric
 LANGUAGE plpgsql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_paid numeric;
  v_bolo uuid;
  v_bolos integer;
  v_credit numeric := 0;
BEGIN
  SELECT coalesce(sum(amount), 0) INTO v_paid
  FROM public.payment
  WHERE invoice_id = p_invoice_id AND deleted_at IS NULL;

  -- The invoice is wholly of one bolo: that bolo's advance pays it too.
  SELECT count(DISTINCT il.bolo_id), min(il.bolo_id::text)::uuid
    INTO v_bolos, v_bolo
  FROM public.invoice_line il
  WHERE il.invoice_id = p_invoice_id;

  IF v_bolos = 1 AND NOT EXISTS (
    SELECT 1 FROM public.invoice_line il
    WHERE il.invoice_id = p_invoice_id AND il.bolo_id IS NULL
  ) THEN
    SELECT coalesce(sum(amount), 0) INTO v_credit
    FROM public.payment
    WHERE bolo_id = v_bolo AND invoice_id IS NULL AND deleted_at IS NULL;
  END IF;

  RETURN v_paid + v_credit;
END;
$function$;

REVOKE ALL ON FUNCTION public.invoice_paid_amount(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.guard_derived_invoice_paid_status()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_paid numeric;
BEGIN
  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;

  v_paid := public.invoice_paid_amount(NEW.id);

  IF NEW.status = 'paid' AND v_paid < NEW.total THEN
    RAISE EXCEPTION 'paid status derives from active payments' USING ERRCODE = '22023';
  END IF;
  IF OLD.status = 'paid'
     AND NEW.status NOT IN ('paid', 'cancelled')
     AND v_paid >= NEW.total THEN
    RAISE EXCEPTION 'paid status derives from active payments' USING ERRCODE = '22023';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.sync_one_invoice_payment_status(p_invoice_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_invoice public.invoice;
  v_paid numeric;
BEGIN
  SELECT * INTO v_invoice
  FROM public.invoice
  WHERE id = p_invoice_id AND deleted_at IS NULL
  FOR UPDATE;

  IF v_invoice.id IS NULL THEN
    RETURN;
  END IF;

  v_paid := public.invoice_paid_amount(p_invoice_id);

  IF v_invoice.status = 'issued' AND v_paid >= v_invoice.total THEN
    UPDATE public.invoice SET status = 'paid' WHERE id = p_invoice_id;
  ELSIF v_invoice.status = 'paid' AND v_paid < v_invoice.total THEN
    UPDATE public.invoice SET status = 'issued' WHERE id = p_invoice_id;
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.sync_one_invoice_payment_status(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.sync_invoice_payment_status()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_invoice_id uuid := coalesce(NEW.invoice_id, OLD.invoice_id);
  v_bolo_id uuid := coalesce(NEW.bolo_id, OLD.bolo_id);
  v_doc uuid;
BEGIN
  IF v_invoice_id IS NOT NULL THEN
    PERFORM public.sync_one_invoice_payment_status(v_invoice_id);
  ELSIF v_bolo_id IS NOT NULL THEN
    -- An advance on the bolo moved: its issued or paid invoices recount.
    FOR v_doc IN
      SELECT DISTINCT il.invoice_id
      FROM public.invoice_line il
      JOIN public.invoice iv ON iv.id = il.invoice_id
      WHERE il.bolo_id = v_bolo_id
        AND iv.deleted_at IS NULL
        AND iv.status IN ('issued', 'paid')
    LOOP
      PERFORM public.sync_one_invoice_payment_status(v_doc);
    END LOOP;
  END IF;

  RETURN coalesce(NEW, OLD);
END;
$function$;
