-- K6 (repaso 28-11) · Un gasto desde el móvil, en la sala: foto del ticket,
-- importe y una categoría grande. ADR-272.
--
--   1. Categorías nuevas: `fuel` (gasolina), `tolls` (peajes) y `meals`
--      (comida). Gasolina y peajes van separadas: se miran por separado (el
--      coche gasta, la autopista también) y Marco las nombró así.
--   2. `expense.receipt_url`: la foto o el PDF del ticket, guardado en R2 por
--      la pieza de ficheros privados (`/api/files`, `$lib/server/files.ts`).
--      Un CHECK admite solo una ruta de ficheros del MISMO espacio del gasto
--      (o un enlace http de antes): nadie cuelga en su gasto el fichero de
--      otro espacio.
--   3. `create_expense` acepta `p_receipt_url` (al final, con DEFAULT NULL: el
--      Worker desplegado, que llama sin él, resuelve a esta misma función).
--      La firma cambia, así que se borra la anterior y se crea la nueva.
--
-- Rollback: DROP FUNCTION create_expense(…, text) y volver a crear la de
-- 20261102100000; ALTER TABLE expense DROP CONSTRAINT expense_receipt_url_format.
-- Los valores del enum no se quitan (Postgres no lo permite sin rehacer el tipo).

ALTER TYPE public.expense_category ADD VALUE IF NOT EXISTS 'fuel' AFTER 'travel';
ALTER TYPE public.expense_category ADD VALUE IF NOT EXISTS 'tolls' AFTER 'fuel';
ALTER TYPE public.expense_category ADD VALUE IF NOT EXISTS 'meals' AFTER 'per_diem';

ALTER TABLE public.expense ADD CONSTRAINT expense_receipt_url_format CHECK (
  receipt_url IS NULL
  OR receipt_url ~ '^https?://'
  OR (
    receipt_url ~ '^/api/files/ws/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/receipt/[0-9a-f]{32}\.(jpg|png|pdf)$'
    AND split_part(receipt_url, '/', 5)::uuid = workspace_id
  )
);

COMMENT ON COLUMN public.expense.receipt_url IS
  'The ticket: a private file of this space (/api/files/ws/<workspace>/receipt/<sha>.<ext>, ADR-272), or a legacy http link.';

DROP FUNCTION IF EXISTS public.create_expense(uuid, uuid, public.expense_category, text, numeric, text, date, text, text, uuid);

CREATE FUNCTION public.create_expense(
  p_bolo_id uuid DEFAULT NULL::uuid,
  p_line_id uuid DEFAULT NULL::uuid,
  p_category expense_category DEFAULT 'other'::expense_category,
  p_description text DEFAULT NULL::text,
  p_amount numeric DEFAULT NULL::numeric,
  p_currency text DEFAULT 'EUR'::text,
  p_incurred_on date DEFAULT NULL::date,
  p_notes text DEFAULT NULL::text,
  p_counterparty text DEFAULT NULL::text,
  p_paid_by_person_id uuid DEFAULT NULL::uuid,
  p_receipt_url text DEFAULT NULL::text
)
 RETURNS expense
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller       uuid := auth.uid();
  v_workspace_id uuid;
  v_project_id   uuid;
  v_description  text := nullif(btrim(coalesce(p_description, '')), '');
  v_currency     text := upper(nullif(btrim(coalesce(p_currency, '')), ''));
  v_expense      public.expense;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  IF num_nonnulls(p_bolo_id, p_line_id) <> 1 THEN
    RAISE EXCEPTION 'exactly one of bolo_id or line_id is required' USING ERRCODE = '22023';
  END IF;
  IF v_description IS NULL THEN
    RAISE EXCEPTION 'description cannot be empty' USING ERRCODE = '22023';
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'amount must be greater than zero' USING ERRCODE = '22023';
  END IF;
  IF v_currency IS NULL OR v_currency !~ '^[A-Z]{3}$' THEN
    RAISE EXCEPTION 'currency must be a 3-letter code' USING ERRCODE = '22023';
  END IF;

  IF p_bolo_id IS NOT NULL THEN
    SELECT workspace_id, project_id INTO v_workspace_id, v_project_id
    FROM public.bolo WHERE id = p_bolo_id AND deleted_at IS NULL;
  ELSE
    SELECT workspace_id, project_id INTO v_workspace_id, v_project_id
    FROM public.line WHERE id = p_line_id AND deleted_at IS NULL;
  END IF;

  IF v_project_id IS NULL THEN
    RAISE EXCEPTION 'parent not found' USING ERRCODE = '42501';
  END IF;
  IF NOT public.has_permission(v_project_id, 'edit:money') THEN
    RAISE EXCEPTION 'edit:money required to record an expense' USING ERRCODE = '42501';
  END IF;

  -- 79: la persona sin dossier en el espacio la rechaza el guard (23514).
  -- K6: un ticket de otro espacio lo rechaza expense_receipt_url_format (23514).
  INSERT INTO public.expense (
    workspace_id, bolo_id, line_id, category, description, amount,
    currency, incurred_on, notes, counterparty, created_by, paid_by_person_id, receipt_url
  ) VALUES (
    v_workspace_id, p_bolo_id, p_line_id, p_category, v_description,
    round(p_amount, 2), v_currency,
    coalesce(p_incurred_on, CURRENT_DATE),
    nullif(btrim(coalesce(p_notes, '')), ''),
    nullif(btrim(coalesce(p_counterparty, '')), ''),
    v_caller,
    p_paid_by_person_id,
    nullif(btrim(coalesce(p_receipt_url, '')), '')
  ) RETURNING * INTO v_expense;

  RETURN v_expense;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_expense(uuid, uuid, public.expense_category, text, numeric, text, date, text, text, uuid, text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.create_expense(uuid, uuid, public.expense_category, text, numeric, text, date, text, text, uuid, text) TO authenticated;
