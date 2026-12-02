-- Fotos y símbolo de las marcas (ADR-327; tareas 203, 204 primera parte y 207).
--
-- 1. `user_profile.avatar_url` (ya existía, sin escritor): ahora solo admite la
--    ruta de Hour de TU cara (`/api/files/u/<tu id>/face/<sha>.jpg`, R2
--    privado). Nada de una URL de fuera: un avatar ajeno sería un píxel espía
--    en el navegador de cada compañero. NOT VALID: no revisa filas viejas.
-- 2. `workspace_person.face_url`: la cara de una persona de fuera, del dossier
--    del espacio (nunca de `person`, la identidad portable). La escribe
--    `set_workspace_person_face`, con la misma puerta que el resto del dossier.
-- 3. `workspace.mark_url`: el símbolo de la compañía (PNG con transparencia,
--    público como el logo de los correos). Lo cambia quien administra el
--    espacio (`workspace_update`, grant por columna).
--
-- ADITIVA según § 34: columnas nulas nuevas, una función nueva y un CHECK
-- NOT VALID sobre una columna que nadie escribía. Rollback al pie.

-- ── 1 · tu foto ──────────────────────────────────────────────────────────
ALTER TABLE public.user_profile
  ADD CONSTRAINT user_profile_avatar_url_own CHECK (
    avatar_url IS NULL
    OR avatar_url ~ ('^/api/files/u/' || user_id::text || '/face/[0-9a-f]{32}\.jpg$')
  ) NOT VALID;

-- ── 2 · la cara de un contacto ──────────────────────────────────────────
ALTER TABLE public.workspace_person
  ADD COLUMN face_url text
  CONSTRAINT workspace_person_face_url_own CHECK (
    face_url IS NULL
    OR face_url ~ ('^/api/files/ws/' || workspace_id::text || '/face/[0-9a-f]{32}\.jpg$')
  );
COMMENT ON COLUMN public.workspace_person.face_url IS
  'ADR-327: the face of this person for this workspace, uploaded by hand (R2, private). Never on person. Written by set_workspace_person_face.';

CREATE OR REPLACE FUNCTION public.set_workspace_person_face(
  p_workspace_id uuid,
  p_person_id    uuid,
  p_face_url     text
) RETURNS public.workspace_person
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_row public.workspace_person;
BEGIN
  IF public.current_user_id() IS NULL
     OR NOT private.can_write_workspace_person(p_workspace_id)
     OR NOT private.workspace_person_readable_by_caller(p_workspace_id, p_person_id) THEN
    RAISE EXCEPTION 'person not found' USING ERRCODE = '42501';
  END IF;

  UPDATE public.workspace_person wp
  SET face_url = nullif(btrim(coalesce(p_face_url, '')), '')
  WHERE wp.workspace_id = p_workspace_id AND wp.person_id = p_person_id AND wp.deleted_at IS NULL
  RETURNING * INTO v_row;
  IF v_row.person_id IS NULL THEN
    RAISE EXCEPTION 'person not found' USING ERRCODE = '42501';
  END IF;
  RETURN v_row;
END;
$function$;

COMMENT ON FUNCTION public.set_workspace_person_face(uuid, uuid, text) IS
  'ADR-327: the face of a dossier (workspace_person.face_url). Same gate as update_workspace_person. NULL or empty clears it.';
REVOKE ALL ON FUNCTION public.set_workspace_person_face(uuid, uuid, text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.set_workspace_person_face(uuid, uuid, text) TO authenticated;

-- ── 3 · el símbolo de la compañía ───────────────────────────────────────
ALTER TABLE public.workspace
  ADD COLUMN mark_url text
  CONSTRAINT workspace_mark_url_own CHECK (
    mark_url IS NULL
    OR mark_url ~ ('^/m/ws/' || id::text || '/mark/[0-9a-f]{32}-[0-9]{1,5}x[0-9]{1,5}\.png$')
  );
COMMENT ON COLUMN public.workspace.mark_url IS
  'ADR-327: the company''s symbol, drawn in ink on its stage instead of its letters (R2, public). Owner/admin only (workspace_update).';
GRANT UPDATE (mark_url) ON TABLE public.workspace TO authenticated;

-- Rollback:
--   REVOKE UPDATE (mark_url) ON TABLE public.workspace FROM authenticated;
--   ALTER TABLE public.workspace DROP COLUMN mark_url;
--   DROP FUNCTION public.set_workspace_person_face(uuid, uuid, text);
--   ALTER TABLE public.workspace_person DROP COLUMN face_url;
--   ALTER TABLE public.user_profile DROP CONSTRAINT user_profile_avatar_url_own;
