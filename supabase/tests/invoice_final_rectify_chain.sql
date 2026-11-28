-- Local check of 20261128170000…172000 after the review of 28-11 (run with
-- env/q.sh -f; it rolls back). Needs the Cia Demo seed (marco-local, the Girona
-- bolo and the Teatre de Salt organization with its fiscal data).
--   1. Merging organizations moves the payer of an ISSUED invoice; its
--      payer_snapshot stays as issued.
--   2. Two rectificativas in a row: each by difference against what stands
--      (the original plus the issued ones), not against the printed original;
--      a rectificativa that changes nothing is not issued.
--   3. The Verifactu chain key is <account>:<NIF>.
--   4. The issue date is the space's day (Europe/Madrid), not UTC's.
--   5. A substitution that keeps the amount copies every line.
BEGIN;
SELECT set_config('request.jwt.claims', '{"sub":"0849feff-2df6-46f9-8d49-bc1e8adc5e79","role":"authenticated"}', true);
DO $$
DECLARE
  v_ws uuid := '01a2227d-ee64-7d2c-b3b4-720222709430';
  v_salt uuid := '64b0d698-cdbd-48f4-9e1c-7e66fb17e6ae';
  v_keep uuid;
  v_inv public.invoice;
  v_r public.invoice;
  v_snap jsonb;
  v_chain text;
  v_failed boolean;
  v_merge jsonb;
BEGIN
  -- An issued factura of 3.000 to Teatre de Salt.
  v_inv := public.create_invoice_from_bolo('7cc914a5-a2fd-4c7b-aac9-c7d8a071bf8b', '[{"label":"IVA","kind":"add","rate_pct":21}]'::jsonb,
    NULL, NULL, NULL, NULL, NULL, 'factura', NULL, 'ES', v_salt);
  v_inv := public.issue_invoice(v_inv.id);
  ASSERT v_inv.status = 'issued' AND v_inv.subtotal = 3000, 'issued 3000';
  -- 4. The space's day.
  ASSERT v_inv.issued_on = (now() AT TIME ZONE 'Europe/Madrid')::date, 'issued on the Madrid day';
  -- 3. Its record, in the account's chain.
  SELECT r.chain_key INTO v_chain FROM public.invoice_record r WHERE r.invoice_id = v_inv.id;
  ASSERT v_chain = (SELECT w.account_id::text FROM public.workspace w WHERE w.id = v_ws) || ':' || private.verifactu_nif(v_inv.issuer_snapshot->>'tax_id'),
    'chain key is account:NIF, got ' || coalesce(v_chain, 'null');

  -- 2. «El caché era 2.500», then «era 2.000»: −500 and −500, not −500 and −1.000.
  v_r := public.create_rectificativa(v_inv.id, 'difference', 'R1', '16', 'caché 2.500', 2500);
  ASSERT v_r.subtotal = -500, 'first difference -500, got ' || v_r.subtotal;
  v_r := public.issue_invoice(v_r.id);
  v_r := public.create_rectificativa(v_inv.id, 'difference', 'R1', '16', 'caché 2.000', 2000);
  ASSERT v_r.subtotal = -500, 'second difference against what stands: -500, got ' || v_r.subtotal;
  v_r := public.issue_invoice(v_r.id);
  ASSERT (SELECT s.subtotal FROM private.invoice_standing(v_inv.id) s) = 2000, 'stands 2.000';
  -- A difference to what already stands is refused at creation.
  v_failed := false;
  BEGIN
    PERFORM public.create_rectificativa(v_inv.id, 'difference', 'R1', '16', 'nada', 2000);
  EXCEPTION WHEN sqlstate '22023' THEN v_failed := true;
  END;
  ASSERT v_failed, 'a zero difference is refused';
  -- A substitution with the same base and the same payer is created but not issued.
  v_r := public.create_rectificativa(v_inv.id, 'substitution', 'R1', '07', 'datos', NULL);
  ASSERT v_r.subtotal = 2000, 'substitution keeps what stands, got ' || v_r.subtotal;
  v_failed := false;
  BEGIN
    PERFORM public.issue_invoice(v_r.id);
  EXCEPTION WHEN sqlstate '22023' THEN v_failed := true;
  END;
  ASSERT v_failed, 'a rectificativa that changes nothing is not issued';
  PERFORM public.delete_invoice(v_r.id);
  -- M8: a substitution that keeps the amount copies every line (two here).
  ALTER TABLE public.invoice_line DISABLE TRIGGER invoice_line_guard_final;
  UPDATE public.invoice_line SET unit_amount = 2500 WHERE invoice_id = v_inv.id;
  INSERT INTO public.invoice_line (workspace_id, invoice_id, description, quantity, unit_amount)
  VALUES (v_ws, v_inv.id, 'Dietas', 1, 500);
  ALTER TABLE public.invoice_line ENABLE TRIGGER invoice_line_guard_final;
  v_r := public.create_rectificativa(v_inv.id, 'substitution', 'R1', '07', 'datos', 3000);
  ASSERT (SELECT count(*) FROM public.invoice_line WHERE invoice_id = v_r.id) = 2, 'substitution keeps both lines';
  PERFORM public.delete_invoice(v_r.id);
  ALTER TABLE public.invoice_line DISABLE TRIGGER invoice_line_guard_final;
  DELETE FROM public.invoice_line WHERE invoice_id = v_inv.id AND description = 'Dietas';
  UPDATE public.invoice_line SET unit_amount = 3000 WHERE invoice_id = v_inv.id;
  ALTER TABLE public.invoice_line ENABLE TRIGGER invoice_line_guard_final;
  -- «No se hizo»: everything that stands, back.
  v_r := public.create_rectificativa(v_inv.id, 'difference', 'R1', '16', 'anulada', 0);
  ASSERT v_r.subtotal = -2000, 'cancel takes back what stands, got ' || v_r.subtotal;
  PERFORM public.delete_invoice(v_r.id);

  -- 1. Merge Teatre de Salt into a new organization: the issued invoices move.
  INSERT INTO public.workspace_organization (workspace_id, slug, name)
  VALUES (v_ws, 'zzz-merge-keep', 'ZZZ merge keep') RETURNING id INTO v_keep;
  v_snap := v_inv.payer_snapshot;
  v_merge := public.merge_workspace_organization(v_ws, v_keep, v_salt);
  SELECT * INTO v_inv FROM public.invoice WHERE id = v_inv.id;
  ASSERT v_inv.payer_organization_id = v_keep, 'merge moved the issued invoice''s payer';
  ASSERT v_inv.payer_snapshot = v_snap, 'the printed payer stays as issued';
  ASSERT NOT EXISTS (SELECT 1 FROM public.invoice WHERE payer_organization_id = v_salt AND deleted_at IS NULL), 'nothing left on the dropped one';
  -- And undoing the merge moves it back.
  PERFORM public.undo_organization_merge((v_merge->>'merge_id')::uuid);
  SELECT * INTO v_inv FROM public.invoice WHERE id = v_inv.id;
  ASSERT v_inv.payer_organization_id = v_salt, 'undo moved it back';
  ASSERT v_inv.payer_snapshot = v_snap, 'still the printed payer';

  RAISE NOTICE 'invoice_final_rectify_chain: ok';
END $$;
ROLLBACK;
