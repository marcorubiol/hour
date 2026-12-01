-- Tarea 183: qué enseña la tarjeta plegada de Hoy (Marco, 29-11, validación § 19).
--
-- Un estándar por compañía («el hotel nunca») y, si hace falta, un ajuste por
-- bolo, elegidos desde la propia tarjeta (patrón de ADR-221: una lista que se
-- apaga). Cada clave es un bloque real de la tarjeta (`$lib/card-prefs`):
--   hotel   el hotel: su acción, su nota, sus filas de «mañana», su dato
--   notes   las notas del momento
--   travel  billetes y paradas de los tramos, paradas del día, «También hoy»
--   venue   la sala (contacto) y la carga y descarga
--   crew    quién va, sin contestar, en la lista
-- Un valor ausente es el de serie (el de la app, no se guarda aquí).
--
-- 1. `workspace.card_display_prefs` y `bolo.card_display_prefs`: jsonb nulo
--    (NULL = de serie / hereda la compañía), objeto o NULL por CHECK.
-- 2. `private.card_display_prefs_clean(jsonb)`: deja solo las claves
--    conocidas con valor booleano; vacío = NULL.
-- 3. `public.get_card_display_prefs(p_workspace_id, p_performance_id)`: lo
--    que lee la tarjeta. Sin función, cualquier miembro aceptado (también
--    `guest`) lee el estándar; con función, esta tiene que ser del espacio
--    pedido y de un proyecto vivo. `bolo` no se lee sin `read:money` (RLS) y
--    `performance.bolo_id` no se concede a propósito (20260829120000): el
--    ajuste del bolo se lee por la función que el lector ya ve, y el id del
--    bolo sale solo para quien puede editarlo.
-- 4. `public.set_workspace_card_display_prefs`: owner/admin del espacio.
-- 5. `public.set_bolo_card_display_prefs`: `edit:performance` en el proyecto
--    del bolo (es la tarjeta de sus funciones, no dinero); NULL vuelve al
--    estándar de la compañía.
--
-- Usuario: `public.current_user_id()` (ADR-318).
--
-- ADITIVA según § 34: dos columnas nulas nuevas y funciones nuevas, sin tocar
-- firmas existentes.
--
-- Rollback:
--   DROP FUNCTION IF EXISTS public.set_bolo_card_display_prefs(uuid, jsonb);
--   DROP FUNCTION IF EXISTS public.set_workspace_card_display_prefs(uuid, jsonb);
--   DROP FUNCTION IF EXISTS public.get_card_display_prefs(uuid, uuid);
--   DROP FUNCTION IF EXISTS private.card_display_prefs_clean(jsonb);
--   ALTER TABLE public.bolo DROP COLUMN IF EXISTS card_display_prefs;
--   ALTER TABLE public.workspace DROP COLUMN IF EXISTS card_display_prefs;

-- ── 1 · columnas ──────────────────────────────────────────────────────────
ALTER TABLE public.workspace
  ADD COLUMN card_display_prefs jsonb,
  ADD CONSTRAINT workspace_card_display_prefs_object
    CHECK (card_display_prefs IS NULL OR jsonb_typeof(card_display_prefs) = 'object');

COMMENT ON COLUMN public.workspace.card_display_prefs IS
  'Tarea 183: what the folded Hoy card shows for this company ({hotel,notes,travel,venue,crew}: boolean). NULL = the app default. Written by set_workspace_card_display_prefs (owner/admin).';

ALTER TABLE public.bolo
  ADD COLUMN card_display_prefs jsonb,
  ADD CONSTRAINT bolo_card_display_prefs_object
    CHECK (card_display_prefs IS NULL OR jsonb_typeof(card_display_prefs) = 'object');

COMMENT ON COLUMN public.bolo.card_display_prefs IS
  'Tarea 183: per-bolo override of the folded Hoy card, layered over the company standard. NULL = inherit. Written by set_bolo_card_display_prefs (edit:performance).';

-- ── 2 · limpieza ──────────────────────────────────────────────────────────
CREATE FUNCTION private.card_display_prefs_clean(p_prefs jsonb)
RETURNS jsonb
LANGUAGE sql IMMUTABLE
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT CASE
    WHEN p_prefs IS NULL OR jsonb_typeof(p_prefs) <> 'object' THEN NULL
    ELSE NULLIF(
      coalesce(
        (SELECT jsonb_object_agg(e.key, e.value)
           FROM jsonb_each(p_prefs) AS e
          WHERE e.key IN ('hotel', 'notes', 'travel', 'venue', 'crew')
            AND jsonb_typeof(e.value) = 'boolean'),
        '{}'::jsonb),
      '{}'::jsonb)
  END;
$$;
REVOKE ALL ON FUNCTION private.card_display_prefs_clean(jsonb) FROM PUBLIC;

-- ── 3 · lectura ───────────────────────────────────────────────────────────
CREATE FUNCTION public.get_card_display_prefs(p_workspace_id uuid, p_performance_id uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_caller     uuid := public.current_user_id();
  v_workspace  uuid := p_workspace_id;
  v_project    uuid;
  v_bolo_id    uuid;
  v_bolo       public.bolo;
  v_edit_bolo  boolean := false;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'get_card_display_prefs requires an authenticated caller' USING ERRCODE = '42501';
  END IF;

  IF p_performance_id IS NOT NULL THEN
    SELECT p.project_id, pr.workspace_id, p.bolo_id
      INTO v_project, v_workspace, v_bolo_id
      FROM public.performance p
      JOIN public.project pr ON pr.id = p.project_id AND pr.deleted_at IS NULL
     WHERE p.id = p_performance_id
       AND p.deleted_at IS NULL
       -- The workspace the card asks about must be the performance's own.
       AND (p_workspace_id IS NULL OR pr.workspace_id = p_workspace_id);
    -- Same answer for a performance that is not there, belongs to another
    -- workspace or a deleted project, and one you cannot read.
    IF v_project IS NULL OR NOT public.has_permission(v_project, 'read:performance') THEN
      RAISE EXCEPTION 'performance not found' USING ERRCODE = '42501';
    END IF;
    IF v_bolo_id IS NOT NULL THEN
      SELECT * INTO v_bolo FROM public.bolo b WHERE b.id = v_bolo_id AND b.deleted_at IS NULL;
      v_edit_bolo := v_bolo.id IS NOT NULL AND public.has_permission(v_bolo.project_id, 'edit:performance');
    END IF;
  -- A day with no gig: any accepted member reads the company standard, a
  -- guest too (read-only: can_edit_* come out false, no bolo).
  ELSIF NOT private.model_has_workspace_role(v_workspace, v_caller, NULL) THEN
    RAISE EXCEPTION 'workspace not found' USING ERRCODE = '42501';
  END IF;

  RETURN jsonb_build_object(
    'workspace_id', v_workspace,
    'workspace', (SELECT w.card_display_prefs FROM public.workspace w WHERE w.id = v_workspace AND w.deleted_at IS NULL),
    'bolo', v_bolo.card_display_prefs,
    'bolo_id', CASE WHEN v_edit_bolo THEN v_bolo.id END,
    'can_edit_workspace', private.model_has_workspace_role(v_workspace, v_caller, ARRAY['owner', 'admin']::public.membership_role[]),
    'can_edit_bolo', v_edit_bolo
  );
END;
$$;
REVOKE ALL ON FUNCTION public.get_card_display_prefs(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_card_display_prefs(uuid, uuid) TO authenticated;

-- ── 4 · estándar de la compañía ───────────────────────────────────────────
CREATE FUNCTION public.set_workspace_card_display_prefs(p_workspace_id uuid, p_prefs jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_caller uuid := public.current_user_id();
  v_prefs  jsonb := private.card_display_prefs_clean(p_prefs);
BEGIN
  IF v_caller IS NULL
     OR NOT private.model_has_workspace_role(p_workspace_id, v_caller, ARRAY['owner', 'admin']::public.membership_role[]) THEN
    RAISE EXCEPTION 'caller lacks permission to edit workspace %', p_workspace_id USING ERRCODE = '42501';
  END IF;

  UPDATE public.workspace SET card_display_prefs = v_prefs, updated_at = now()
   WHERE id = p_workspace_id AND deleted_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'workspace not found' USING ERRCODE = '42501';
  END IF;
  RETURN v_prefs;
END;
$$;
REVOKE ALL ON FUNCTION public.set_workspace_card_display_prefs(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_workspace_card_display_prefs(uuid, jsonb) TO authenticated;

-- ── 5 · ajuste del bolo ───────────────────────────────────────────────────
CREATE FUNCTION public.set_bolo_card_display_prefs(p_bolo_id uuid, p_prefs jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_caller  uuid := public.current_user_id();
  v_project uuid;
  v_prefs   jsonb := private.card_display_prefs_clean(p_prefs);
BEGIN
  SELECT b.project_id INTO v_project FROM public.bolo b WHERE b.id = p_bolo_id AND b.deleted_at IS NULL;
  -- No existence oracle: a bolo you cannot edit is the same as none.
  IF v_caller IS NULL OR v_project IS NULL OR NOT public.has_permission(v_project, 'edit:performance') THEN
    RAISE EXCEPTION 'caller lacks permission to edit bolo %', p_bolo_id USING ERRCODE = '42501';
  END IF;

  UPDATE public.bolo SET card_display_prefs = v_prefs, updated_at = now() WHERE id = p_bolo_id;
  RETURN v_prefs;
END;
$$;
REVOKE ALL ON FUNCTION public.set_bolo_card_display_prefs(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_bolo_card_display_prefs(uuid, jsonb) TO authenticated;
