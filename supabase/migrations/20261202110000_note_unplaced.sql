-- 163 Fase 3 · Apunte suelto sin día («Sin colocar», ADR-093 + Marco 16-11).
--
-- Un apunte suelto es una nota privada (`public.note`) sin día todavía
-- (`on_day IS NULL`). Se escribe desde ⌘K / «+» (Mayús+Intro o «Sin día») y
-- vive en la bandeja «Sin colocar» de Hoy hasta que se coloca en un día del
-- Planificador o se borra.
--
--   1. `public.note.on_day`: DROP NOT NULL.
--   2. Índice parcial `note_author_unplaced_idx` para la bandeja de Hoy.
--   3. `public.create_note(text, date, uuid, uuid, uuid, uuid, uuid, uuid)`:
--      misma firma exacta de 8 argumentos (cero sobrecargas); permite
--      `p_on_day IS NULL`.
--   4. `public.place_note(p_note_id uuid, p_on_day date)`: coloca una nota
--      propia en un día (`author_id = public.current_user_id()` y miembro del espacio).
--
-- ADITIVA según § 34: relaja NOT NULL, añade índice parcial y una función
-- nueva; `create_note` conserva la firma exacta y las consultas por rango
-- (`on_day >= ... AND on_day <= ...`) excluyen automáticamente las filas NULL.
-- Rollback: build/runbooks/rollback-20261202-note-unplaced.sql.

-- ── 1 · on_day nullable + índice parcial ─────────────────────────────────────
ALTER TABLE public.note
  ALTER COLUMN on_day DROP NOT NULL;

CREATE INDEX IF NOT EXISTS note_author_unplaced_idx
  ON public.note (author_id, created_at DESC)
  WHERE on_day IS NULL AND deleted_at IS NULL;

-- ── 2 · create_note: misma firma exacta, p_on_day opcional ───────────────────
CREATE OR REPLACE FUNCTION public.create_note(
    p_body text,
    p_on_day date,
    p_workspace_id uuid DEFAULT NULL::uuid,
    p_project_id uuid DEFAULT NULL::uuid,
    p_line_id uuid DEFAULT NULL::uuid,
    p_performance_id uuid DEFAULT NULL::uuid,
    p_date_id uuid DEFAULT NULL::uuid,
    p_person_id uuid DEFAULT NULL::uuid
) RETURNS public.note
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_caller       uuid := public.current_user_id();
  v_body         text := nullif(btrim(coalesce(p_body, '')), '');
  v_workspace_id uuid;
  v_anchors      int  := num_nonnulls(p_project_id, p_line_id, p_performance_id, p_date_id, p_person_id);
  v_note         public.note;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  IF v_anchors > 1 THEN
    RAISE EXCEPTION 'at most one of project_id / line_id / performance_id / date_id / person_id'
      USING ERRCODE = '22023';
  END IF;

  IF v_body IS NULL THEN
    RAISE EXCEPTION 'body cannot be empty' USING ERRCODE = '22023';
  END IF;

  IF p_project_id IS NOT NULL THEN
    SELECT workspace_id INTO v_workspace_id
    FROM public.project WHERE id = p_project_id AND deleted_at IS NULL;
  ELSIF p_line_id IS NOT NULL THEN
    SELECT workspace_id INTO v_workspace_id
    FROM public.line WHERE id = p_line_id AND deleted_at IS NULL;
  ELSIF p_performance_id IS NOT NULL THEN
    SELECT workspace_id INTO v_workspace_id
    FROM public.performance WHERE id = p_performance_id AND deleted_at IS NULL;
  ELSIF p_date_id IS NOT NULL THEN
    SELECT workspace_id INTO v_workspace_id
    FROM public."date" WHERE id = p_date_id AND deleted_at IS NULL;
  ELSIF p_person_id IS NOT NULL THEN
    IF p_workspace_id IS NULL THEN
      RAISE EXCEPTION 'workspace_id is required for a note about a person'
        USING ERRCODE = '22023';
    END IF;
    SELECT wp.workspace_id INTO v_workspace_id
    FROM public.workspace_person wp
    WHERE wp.workspace_id = p_workspace_id
      AND wp.person_id = p_person_id
      AND wp.deleted_at IS NULL;
  ELSE
    IF p_workspace_id IS NULL THEN
      RAISE EXCEPTION 'workspace_id is required for a note with no anchor'
        USING ERRCODE = '22023';
    END IF;
    v_workspace_id := p_workspace_id;
  END IF;

  IF p_workspace_id IS NOT NULL AND p_person_id IS NULL AND v_anchors = 1 THEN
    RAISE EXCEPTION 'workspace_id only applies to a note with no anchor, or one about a person'
      USING ERRCODE = '22023';
  END IF;

  IF v_workspace_id IS NULL OR NOT public.is_workspace_member(v_workspace_id) THEN
    RAISE EXCEPTION 'anchor not found' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.note (
    workspace_id, author_id, project_id, line_id, performance_id, date_id,
    person_id, on_day, body
  ) VALUES (
    v_workspace_id, v_caller, p_project_id, p_line_id, p_performance_id,
    p_date_id, p_person_id, p_on_day, v_body
  )
  RETURNING * INTO v_note;

  RETURN v_note;
END;
$$;

-- ── 3 · place_note: colocar un apunte en un día ──────────────────────────────
CREATE OR REPLACE FUNCTION public.place_note(p_note_id uuid, p_on_day date)
RETURNS public.note
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_caller uuid := public.current_user_id();
  v_note   public.note;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_on_day IS NULL THEN
    RAISE EXCEPTION 'on_day is required' USING ERRCODE = '22023';
  END IF;

  UPDATE public.note
  SET on_day = p_on_day
  WHERE id = p_note_id
    AND author_id = v_caller
    AND deleted_at IS NULL
    AND public.is_workspace_member(workspace_id)
  RETURNING * INTO v_note;

  IF v_note.id IS NULL THEN
    RAISE EXCEPTION 'note not found' USING ERRCODE = '42501';
  END IF;

  RETURN v_note;
END;
$$;

ALTER FUNCTION public.place_note(uuid, date) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.place_note(uuid, date) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.place_note(uuid, date) TO authenticated;
COMMENT ON FUNCTION public.place_note(uuid, date) IS
  '163 fase 3: assigns an on_day date to an author''s live note (e.g. moving a loose jot from «Sin colocar» onto a calendar day). Author-only (42501).';
