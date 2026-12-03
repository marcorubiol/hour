-- 217 · El sol, para decidir dónde poner el espectáculo (ADR-328; Marco, 2026-12-02).
--
-- Tres datos nuevos, todos aditivos:
--
--   1. `project.outdoor boolean NOT NULL DEFAULT false`: el espectáculo es de
--      calle (al aire libre). Por defecto no.
--   2. `performance.outdoor boolean` (nula): la excepción de una función. NULL
--      = como su espectáculo; `false` = la de calle que en invierno entra en
--      sala; `true` = la de sala que una noche sale a la plaza. Una sola regla
--      decide, en `$lib/outdoor.ts` (`isOutdoor`): la función si lo dice, si no
--      su espectáculo. La usan la vista del sol (217) y el tiempo (216).
--   3. `performance.audience_facing smallint` (nula, 0..359): hacia dónde mira
--      el público, en grados de brújula desde el norte (90 = este). La pone
--      quien edita la función, arrastrando la flecha sobre el plano del sol.
--
-- RLS Y GRANTS. `performance` tiene RLS por fila (`edit:performance`) y las
-- columnas nuevas heredan esas políticas. Pero su SELECT de `authenticated`
-- es POR COLUMNAS (20260720172431, la trampa de 20260829120000): una columna
-- que no se nombra en el grant no existe para PostgREST y leerla tumba el
-- endpoint entero (403). Por eso el GRANT SELECT de abajo. El UPDATE de
-- `performance` sigue siendo de tabla. `project` tiene SELECT de tabla y su
-- escritura va por `update_project` (SECURITY DEFINER, owner/admin/member del
-- espacio), que aprende la clave `outdoor`: CREATE OR REPLACE con la firma y
-- el cuerpo de la base viva (20261119110000) más esa clave; quién llama, con
-- `public.current_user_id()` (ADR-318) en vez de `auth.uid()`.
-- `anon` no tiene nada sobre ninguna de las dos; la hoja pública no cambia.
-- Los triggers de las dos tablas (audit, guard_*, set_updated_at, slug) no
-- enumeran columnas.
--
-- Orden de despliegue: puede ir antes o después del código. Sin la migración,
-- la API lee sin las columnas (42703) y responde «no es al aire libre».
--
-- Rollback:
--   ALTER TABLE public.performance DROP COLUMN outdoor, DROP COLUMN audience_facing;
--   ALTER TABLE public.project DROP COLUMN outdoor;
--   y `update_project` de 20261119110000.

-- ── 1 · las columnas ─────────────────────────────────────────────────────────
ALTER TABLE public.project
  ADD COLUMN outdoor boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.project.outdoor IS
  'ADR-328: espectáculo al aire libre (de calle). Las funciones lo heredan salvo performance.outdoor.';

ALTER TABLE public.performance
  ADD COLUMN outdoor boolean,
  ADD COLUMN audience_facing smallint,
  ADD CONSTRAINT performance_audience_facing_range CHECK (audience_facing IS NULL OR audience_facing BETWEEN 0 AND 359);

COMMENT ON COLUMN public.performance.outdoor IS
  'ADR-328: excepción de la función a project.outdoor; NULL = como su espectáculo.';
COMMENT ON COLUMN public.performance.audience_facing IS
  'ADR-328: hacia dónde mira el público, grados de brújula desde el norte (0..359); NULL = sin decidir.';

-- ── 2 · lectura por columnas (ver «RLS Y GRANTS») ────────────────────────────
GRANT SELECT (outdoor, audience_facing) ON public.performance TO authenticated;

-- ── 3 · update_project aprende `outdoor` ─────────────────────────────────────
CREATE OR REPLACE FUNCTION public.update_project(p_project_id uuid, p_patch jsonb)
 RETURNS project
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller  uuid := public.current_user_id();
  v_project public.project;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'no session user — RPC requires authenticated caller'
      USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.project p
    JOIN public.membership m ON m.workspace_id = p.workspace_id AND m.level = 'workspace'
    WHERE p.id = p_project_id
      AND p.deleted_at IS NULL
      AND m.user_id     = v_caller
      AND m.accepted_at IS NOT NULL
      AND m.workspace_role IN ('owner', 'admin', 'member')
  ) THEN
    RAISE EXCEPTION 'caller lacks permission to edit project %', p_project_id
      USING ERRCODE = '42501';
  END IF;

  IF p_patch ? 'name' AND length(trim(coalesce(p_patch->>'name', ''))) = 0 THEN
    RAISE EXCEPTION 'name cannot be empty' USING ERRCODE = '22023';
  END IF;

  IF p_patch ? 'preparation'
     AND jsonb_typeof(p_patch->'preparation') <> 'null'
     AND (jsonb_typeof(p_patch->'preparation') <> 'object'
          OR jsonb_typeof(p_patch->'preparation'->'items') IS DISTINCT FROM 'array') THEN
    RAISE EXCEPTION 'preparation must be an object with an items array' USING ERRCODE = '22023';
  END IF;

  -- 217 (ADR-328): «al aire libre» es sí o no, nunca nulo.
  IF p_patch ? 'outdoor' AND jsonb_typeof(p_patch->'outdoor') IS DISTINCT FROM 'boolean' THEN
    RAISE EXCEPTION 'outdoor must be a boolean' USING ERRCODE = '22023';
  END IF;

  UPDATE public.project p SET
    name        = CASE WHEN p_patch ? 'name'        THEN trim(p_patch->>'name')                   ELSE p.name        END,
    description = CASE WHEN p_patch ? 'description' THEN NULLIF(trim(p_patch->>'description'), '') ELSE p.description END,
    accent      = CASE WHEN p_patch ? 'accent'      THEN NULLIF(trim(p_patch->>'accent'), '')     ELSE p.accent      END,
    initials    = CASE WHEN p_patch ? 'initials'    THEN NULLIF(trim(p_patch->>'initials'), '')   ELSE p.initials    END,
    outdoor     = CASE WHEN p_patch ? 'outdoor'     THEN (p_patch->>'outdoor')::boolean           ELSE p.outdoor     END,
    custom_fields = CASE
      WHEN NOT (p_patch ? 'preparation') THEN p.custom_fields
      WHEN jsonb_typeof(p_patch->'preparation') = 'null' THEN coalesce(p.custom_fields, '{}'::jsonb) - 'preparation'
      ELSE coalesce(p.custom_fields, '{}'::jsonb) || jsonb_build_object('preparation', p_patch->'preparation')
    END,
    updated_at  = now()
  WHERE p.id = p_project_id AND p.deleted_at IS NULL
  RETURNING * INTO v_project;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'project % not found', p_project_id USING ERRCODE = 'P0002';
  END IF;

  RETURN v_project;
END;
$function$
;
