-- Local check of 20261128140000 (run with env/q.sh -f; it rolls back).
-- Zaragoza: fee 5.200, invoice 5.512 issued, advance 1.560 on the bolo; the
-- rest, 3.952, against the invoice makes it paid; removing it, issued again;
-- removing the advance with the rest in, issued again.
BEGIN;
DO $$
DECLARE
  v_bolo uuid := gen_random_uuid();
  v_ws uuid;
  v_project uuid;
  v_inv uuid := gen_random_uuid();
  v_rest uuid := gen_random_uuid();
  v_adv uuid := gen_random_uuid();
  v_status text;
BEGIN
  SELECT id, workspace_id INTO v_project, v_ws FROM public.project WHERE deleted_at IS NULL LIMIT 1;
  INSERT INTO public.bolo (id, workspace_id, project_id, venue_name, fee_amount, fee_currency, status)
  VALUES (v_bolo, v_ws, v_project, 'ZZZ test advance', 5200, 'EUR', 'done');
  INSERT INTO public.invoice (id, workspace_id, project_id, doc_type, status, issued_on, subtotal, total, currency)
  VALUES (v_inv, v_ws, v_project, 'proforma', 'issued', CURRENT_DATE, 5200, 5512, 'EUR');
  INSERT INTO public.invoice_line (workspace_id, invoice_id, bolo_id, description, quantity, unit_amount)
  VALUES (v_ws, v_inv, v_bolo, 'Caché', 1, 5200);
  INSERT INTO public.payment (id, workspace_id, bolo_id, amount) VALUES (v_adv, v_ws, v_bolo, 1560);
  SELECT status INTO v_status FROM public.invoice WHERE id = v_inv;
  ASSERT v_status = 'issued', 'advance alone: issued, got ' || v_status;
  INSERT INTO public.payment (id, workspace_id, invoice_id, amount) VALUES (v_rest, v_ws, v_inv, 3952);
  SELECT status INTO v_status FROM public.invoice WHERE id = v_inv;
  ASSERT v_status = 'paid', 'advance + rest: paid, got ' || v_status;
  UPDATE public.payment SET deleted_at = now() WHERE id = v_adv;
  SELECT status INTO v_status FROM public.invoice WHERE id = v_inv;
  ASSERT v_status = 'issued', 'advance removed: issued, got ' || v_status;
  UPDATE public.payment SET deleted_at = NULL WHERE id = v_adv;
  SELECT status INTO v_status FROM public.invoice WHERE id = v_inv;
  ASSERT v_status = 'paid', 'advance back: paid, got ' || v_status;
  UPDATE public.payment SET deleted_at = now() WHERE id = v_rest;
  SELECT status INTO v_status FROM public.invoice WHERE id = v_inv;
  ASSERT v_status = 'issued', 'rest removed: issued, got ' || v_status;
  RAISE NOTICE 'invoice_paid_counts_bolo_advance: ok';
END $$;
ROLLBACK;
