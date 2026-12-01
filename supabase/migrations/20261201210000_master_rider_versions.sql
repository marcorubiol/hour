-- Tarea 199: rider maestro versionado, ficha pública del espectáculo e
-- historial por sala (Marco, 01-12).
--
-- 1. `public.project_rider_version`: el rider maestro del espectáculo, una
--    fila por versión (v1, v2, v3...), inmutable: no hay UPDATE ni DELETE
--    para nadie salvo service_role. Lo lee quien lee las funciones del
--    proyecto (`read:performance`). Se escribe SOLO por
--    `publish_project_rider_version`, que bloquea la fila del proyecto
--    (`FOR UPDATE`) y numera `MAX(version) + 1`: dos publicaciones a la vez
--    nunca chocan.
-- 2. `public.project_public_share`: el enlace público y revocable de la
--    ficha del espectáculo (uno activo por proyecto). RLS forzada deny-all,
--    como `user_availability_share`: solo por RPC. `get_public_show(token)`
--    (anon) devuelve un JSON saneado: nombre del espectáculo y de la
--    compañía, titular, nota técnica pública, contacto técnico y el rider
--    vigente con su historial. Nunca notas internas, dinero, caché, equipo
--    ni personas, ni la ruta interna de un fichero privado (que lleva el id
--    del espacio): solo `has_private_file`. La ruta la lee el Worker con
--    `get_public_show_file(token)`, que es solo de service_role.
-- 3. `public.performance_rider_event`: qué versión del rider se envió a cada
--    función (`sent`) y las adaptaciones de sala (`adaptation`), con su
--    historial. Se lee como la función (`read:performance` de su proyecto) y
--    se escribe SOLO por `record_performance_rider_event` (`edit:performance`),
--    que toma la versión del servidor, nunca del cliente.
--
-- Escribir el rider o el enlace pide `edit:performance`, el mismo permiso que
-- colgar un material (`create_asset_version`).
--
-- ADITIVA según § 34: tres tablas nuevas y funciones nuevas, sin tocar firmas
-- existentes.
--
-- Rollback:
--   DROP FUNCTION IF EXISTS public.record_performance_rider_event(uuid, text, text);
--   DROP FUNCTION IF EXISTS public.get_public_show_file(text);
--   DROP FUNCTION IF EXISTS public.get_public_show(text);
--   DROP FUNCTION IF EXISTS public.revoke_project_public_share(uuid);
--   DROP FUNCTION IF EXISTS public.upsert_project_public_share(uuid, text, text, text, boolean);
--   DROP FUNCTION IF EXISTS public.get_project_public_share(uuid);
--   DROP FUNCTION IF EXISTS public.publish_project_rider_version(uuid, text, text, text, text);
--   DROP FUNCTION IF EXISTS private.rider_file_url_ok(text, uuid);
--   DROP TABLE IF EXISTS public.performance_rider_event;
--   DROP TABLE IF EXISTS public.project_public_share;
--   DROP TABLE IF EXISTS public.project_rider_version;

-- ── 1 · project_rider_version ─────────────────────────────────────────────
CREATE TABLE public.project_rider_version (
  id          uuid PRIMARY KEY DEFAULT public.uuid_generate_v7(),
  workspace_id uuid NOT NULL REFERENCES public.workspace(id) ON DELETE CASCADE,
  project_id  uuid NOT NULL REFERENCES public.project(id) ON DELETE CASCADE,
  version     integer NOT NULL CHECK (version >= 1),
  title       text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 200),
  summary     text CHECK (summary IS NULL OR length(summary) <= 4000),
  file_url    text CHECK (file_url IS NULL OR length(file_url) <= 2048),
  change_note text CHECK (change_note IS NULL OR length(change_note) <= 1000),
  created_by  uuid REFERENCES public.user_profile(user_id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, version)
);

COMMENT ON TABLE public.project_rider_version IS
  'Tarea 199: versioned master rider of a project (show). Immutable history: written only by publish_project_rider_version, never updated or deleted by the app.';

CREATE INDEX project_rider_version_workspace_idx ON public.project_rider_version (workspace_id);

ALTER TABLE public.project_rider_version ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_rider_version FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.project_rider_version FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.project_rider_version TO authenticated;
GRANT ALL ON TABLE public.project_rider_version TO service_role;

CREATE POLICY project_rider_version_select ON public.project_rider_version
  FOR SELECT TO authenticated
  USING (public.has_permission(project_id, 'read:performance'));

-- ── 2 · project_public_share ──────────────────────────────────────────────
CREATE TABLE public.project_public_share (
  id            uuid PRIMARY KEY DEFAULT public.uuid_generate_v7(),
  workspace_id  uuid NOT NULL REFERENCES public.workspace(id) ON DELETE CASCADE,
  project_id    uuid NOT NULL REFERENCES public.project(id) ON DELETE CASCADE,
  token         text NOT NULL UNIQUE,
  headline      text CHECK (headline IS NULL OR length(headline) <= 200),
  public_notes  text CHECK (public_notes IS NULL OR length(public_notes) <= 4000),
  contact_email text CHECK (contact_email IS NULL OR length(contact_email) <= 254),
  revoked_at    timestamptz,
  created_by    uuid REFERENCES public.user_profile(user_id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.project_public_share IS
  'Tarea 199: revocable public link to the show sheet (title, company, public technical note, current master rider). One active per project. Deny-all RLS; accessed only through SECURITY DEFINER RPCs.';

CREATE UNIQUE INDEX project_public_share_one_active_per_project
  ON public.project_public_share (project_id)
  WHERE revoked_at IS NULL;

CREATE INDEX project_public_share_workspace_idx ON public.project_public_share (workspace_id);

ALTER TABLE public.project_public_share ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_public_share FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.project_public_share FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.project_public_share TO service_role;

CREATE TRIGGER project_public_share_set_updated_at
BEFORE UPDATE ON public.project_public_share
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ── 3 · performance_rider_event ───────────────────────────────────────────
CREATE TABLE public.performance_rider_event (
  id               uuid PRIMARY KEY DEFAULT public.uuid_generate_v7(),
  workspace_id     uuid NOT NULL REFERENCES public.workspace(id) ON DELETE CASCADE,
  performance_id   uuid NOT NULL REFERENCES public.performance(id) ON DELETE CASCADE,
  rider_version_id uuid REFERENCES public.project_rider_version(id) ON DELETE SET NULL,
  kind             text NOT NULL CHECK (kind IN ('sent', 'adaptation')),
  version_number   integer CHECK (version_number IS NULL OR version_number >= 1),
  note             text CHECK (note IS NULL OR length(note) <= 1000),
  created_by       uuid REFERENCES public.user_profile(user_id) ON DELETE SET NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  CHECK (kind <> 'adaptation' OR length(btrim(COALESCE(note, ''))) > 0)
);

COMMENT ON TABLE public.performance_rider_event IS
  'Tarea 199: per-performance rider history: which master version was sent to the venue (sent) and venue-specific technical adaptations (adaptation). Written only by record_performance_rider_event.';

CREATE INDEX performance_rider_event_performance_idx
  ON public.performance_rider_event (performance_id, created_at DESC);
CREATE INDEX performance_rider_event_workspace_idx ON public.performance_rider_event (workspace_id);
CREATE INDEX performance_rider_event_version_idx
  ON public.performance_rider_event (rider_version_id)
  WHERE rider_version_id IS NOT NULL;

ALTER TABLE public.performance_rider_event ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.performance_rider_event FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.performance_rider_event FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.performance_rider_event TO authenticated;
GRANT ALL ON TABLE public.performance_rider_event TO service_role;

CREATE POLICY performance_rider_event_select ON public.performance_rider_event
  FOR SELECT TO authenticated
  USING (public.has_permission(private.project_id_of_performance(performance_id), 'read:performance'));

-- ── 4 · El enlace de un fichero del rider ─────────────────────────────────
-- Un enlace http(s), o un fichero privado subido a ESTE espacio
-- (`/api/files/ws/<espacio>/asset/<sha>.<ext>`), con la forma exacta de
-- `PRIVATE_FILE_RE` (`$lib/server/files.ts`), sensible a mayúsculas: el
-- Worker solo sirve esa forma, y una variante en mayúsculas esquivaría la
-- comparación exacta de `file_url` con la que se autoriza la lectura. Nada
-- más: ni `javascript:`, ni el fichero de otro espacio.
CREATE FUNCTION private.rider_file_url_ok(p_url text, p_workspace_id uuid)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'pg_temp'
AS $function$
  SELECT p_url IS NULL
    OR p_url ~ '^https?://[^\s]+$'
    OR p_url ~ ('^/api/files/ws/' || p_workspace_id::text || '/asset/[0-9a-f]{32}\.(jpg|png|pdf)$');
$function$;

REVOKE ALL ON FUNCTION private.rider_file_url_ok(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.rider_file_url_ok(text, uuid) TO authenticated, service_role;

-- ── 5 · publish_project_rider_version ─────────────────────────────────────
CREATE FUNCTION public.publish_project_rider_version(
  p_project_id  uuid,
  p_title       text,
  p_summary     text DEFAULT NULL,
  p_file_url    text DEFAULT NULL,
  p_change_note text DEFAULT NULL
)
 RETURNS public.project_rider_version
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller    uuid := public.current_user_id();
  v_workspace uuid;
  v_title     text := NULLIF(btrim(p_title), '');
  v_file      text := NULLIF(btrim(p_file_url), '');
  v_next      integer;
  v_row       public.project_rider_version;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  -- La fila del proyecto es el cerrojo: dos publicaciones a la vez esperan
  -- una a la otra y nunca numeran la misma versión.
  SELECT workspace_id INTO v_workspace
  FROM public.project
  WHERE id = p_project_id AND deleted_at IS NULL
  FOR UPDATE;

  IF v_workspace IS NULL OR NOT public.has_permission(p_project_id, 'edit:performance') THEN
    RAISE EXCEPTION 'edit:performance required to publish a rider' USING ERRCODE = '42501';
  END IF;
  IF v_title IS NULL OR length(v_title) > 200 THEN
    RAISE EXCEPTION 'title is required (1-200 characters)' USING ERRCODE = '22023';
  END IF;
  IF NOT private.rider_file_url_ok(v_file, v_workspace) THEN
    RAISE EXCEPTION 'file_url must be an http(s) link or a file of this workspace' USING ERRCODE = '22023';
  END IF;

  -- Un fichero privado es del espectáculo que lo cuelga. El nombre es el
  -- hash del contenido, así que una ruta conocida de otro espectáculo del
  -- espacio no se puede volver a colgar aquí: lo leería quien lee ESTE
  -- rider (y la ficha pública, sin cuenta). Se rechaza si otro espectáculo
  -- la tiene como rider, o como material (vivo o borrado) sin que este
  -- espectáculo tenga un material vivo con ella. El Worker comprueba además
  -- que quien publica la subió o ya la puede leer (`canUseRiderFile`).
  IF v_file LIKE '/api/files/%' THEN
    IF EXISTS (
      SELECT 1 FROM public.project_rider_version r
      WHERE r.file_url = v_file AND r.project_id <> p_project_id
    ) THEN
      RAISE EXCEPTION 'file_url belongs to another show' USING ERRCODE = '42501';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.asset_version a
      WHERE a.url = v_file
        AND private.project_id_of_asset_version(a.project_id, a.line_id, a.performance_id) IS DISTINCT FROM p_project_id
    ) AND NOT EXISTS (
      SELECT 1 FROM public.asset_version a
      WHERE a.url = v_file
        AND a.deleted_at IS NULL
        AND private.project_id_of_asset_version(a.project_id, a.line_id, a.performance_id) = p_project_id
    ) THEN
      RAISE EXCEPTION 'file_url belongs to another show' USING ERRCODE = '42501';
    END IF;
  END IF;

  SELECT COALESCE(MAX(version), 0) + 1 INTO v_next
  FROM public.project_rider_version
  WHERE project_id = p_project_id;

  INSERT INTO public.project_rider_version (
    workspace_id, project_id, version, title, summary, file_url, change_note, created_by
  ) VALUES (
    v_workspace, p_project_id, v_next, v_title,
    NULLIF(btrim(p_summary), ''), v_file, NULLIF(btrim(p_change_note), ''), v_caller
  )
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$function$;

REVOKE ALL ON FUNCTION public.publish_project_rider_version(uuid, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.publish_project_rider_version(uuid, text, text, text, text) TO authenticated, service_role;

-- ── 6 · El enlace público: gestión ────────────────────────────────────────
CREATE FUNCTION public.get_project_public_share(p_project_id uuid)
 RETURNS SETOF public.project_public_share
 LANGUAGE plpgsql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF public.current_user_id() IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  IF NOT public.has_permission(p_project_id, 'read:performance') THEN
    RETURN;
  END IF;
  RETURN QUERY
    SELECT s.*
    FROM public.project_public_share s
    WHERE s.project_id = p_project_id
      AND s.revoked_at IS NULL
    LIMIT 1;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_project_public_share(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_project_public_share(uuid) TO authenticated, service_role;

CREATE FUNCTION public.upsert_project_public_share(
  p_project_id    uuid,
  p_headline      text DEFAULT NULL,
  p_public_notes  text DEFAULT NULL,
  p_contact_email text DEFAULT NULL,
  p_rotate        boolean DEFAULT false
)
 RETURNS public.project_public_share
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller    uuid := public.current_user_id();
  v_workspace uuid;
  v_headline  text := NULLIF(btrim(p_headline), '');
  v_notes     text := NULLIF(btrim(p_public_notes), '');
  v_email     text := NULLIF(btrim(p_contact_email), '');
  v_share     public.project_public_share;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT workspace_id INTO v_workspace
  FROM public.project
  WHERE id = p_project_id AND deleted_at IS NULL
  FOR UPDATE;

  IF v_workspace IS NULL OR NOT public.has_permission(p_project_id, 'edit:performance') THEN
    RAISE EXCEPTION 'edit:performance required to share the show sheet' USING ERRCODE = '42501';
  END IF;
  IF v_headline IS NOT NULL AND length(v_headline) > 200 THEN
    RAISE EXCEPTION 'headline too long' USING ERRCODE = '22023';
  END IF;
  IF v_notes IS NOT NULL AND length(v_notes) > 4000 THEN
    RAISE EXCEPTION 'public_notes too long' USING ERRCODE = '22023';
  END IF;
  IF v_email IS NOT NULL AND (length(v_email) > 254 OR v_email !~ '^[^@\s?&#]+@[^@\s?&#]+\.[^@\s?&#]+$') THEN
    RAISE EXCEPTION 'contact_email is not an email' USING ERRCODE = '22023';
  END IF;

  IF COALESCE(p_rotate, false) THEN
    -- Rotar: el enlace anterior muere antes de emitir el nuevo.
    UPDATE public.project_public_share
    SET revoked_at = now()
    WHERE project_id = p_project_id AND revoked_at IS NULL;
  ELSE
    UPDATE public.project_public_share
    SET headline = v_headline, public_notes = v_notes, contact_email = v_email
    WHERE project_id = p_project_id AND revoked_at IS NULL
    RETURNING * INTO v_share;
    IF v_share.id IS NOT NULL THEN
      RETURN v_share;
    END IF;
  END IF;

  INSERT INTO public.project_public_share (
    workspace_id, project_id, token, headline, public_notes, contact_email, created_by
  ) VALUES (
    v_workspace,
    p_project_id,
    -- 24 bytes aleatorios en base64 URL-safe sin relleno: 32 caracteres.
    replace(replace(rtrim(encode(extensions.gen_random_bytes(24), 'base64'), '='), '+', '-'), '/', '_'),
    v_headline, v_notes, v_email, v_caller
  )
  RETURNING * INTO v_share;

  RETURN v_share;
END;
$function$;

REVOKE ALL ON FUNCTION public.upsert_project_public_share(uuid, text, text, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_project_public_share(uuid, text, text, text, boolean) TO authenticated, service_role;

CREATE FUNCTION public.revoke_project_public_share(p_project_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF public.current_user_id() IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  IF NOT public.has_permission(p_project_id, 'edit:performance') THEN
    RAISE EXCEPTION 'edit:performance required to revoke the show sheet' USING ERRCODE = '42501';
  END IF;

  UPDATE public.project_public_share
  SET revoked_at = now()
  WHERE project_id = p_project_id AND revoked_at IS NULL;
END;
$function$;

REVOKE ALL ON FUNCTION public.revoke_project_public_share(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.revoke_project_public_share(uuid) TO authenticated, service_role;

-- ── 7 · get_public_show (anon + authenticated, por token) ─────────────────
CREATE FUNCTION public.get_public_show(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_share     public.project_public_share;
  v_project   text;
  v_workspace text;
  v_current   jsonb;
  v_history   jsonb;
BEGIN
  IF p_token IS NULL OR length(p_token) < 20 OR length(p_token) > 128 THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_share
  FROM public.project_public_share
  WHERE token = p_token AND revoked_at IS NULL;

  IF v_share.id IS NULL THEN
    RETURN NULL;
  END IF;

  -- Solo los nombres: ni descripción interna, ni notas, ni estado, ni slug.
  SELECT p.name, w.name INTO v_project, v_workspace
  FROM public.project p
  JOIN public.workspace w ON w.id = p.workspace_id AND w.deleted_at IS NULL
  WHERE p.id = v_share.project_id AND p.deleted_at IS NULL;

  IF v_project IS NULL THEN
    RETURN NULL;
  END IF;

  -- Un fichero privado nunca sale por aquí: su ruta lleva el id del espacio
  -- y la clave en R2, y anon puede llamar a esta RPC directamente por
  -- PostgREST. Solo `has_private_file`; el Worker lo sirve por
  -- `/api/public/show/<token>/file` (`get_public_show_file`).
  SELECT jsonb_build_object(
    'version', r.version,
    'title', r.title,
    'summary', r.summary,
    'file_url', CASE WHEN r.file_url LIKE '/api/files/%' THEN NULL ELSE r.file_url END,
    'has_private_file', COALESCE(r.file_url LIKE '/api/files/%', false),
    'change_note', r.change_note,
    'created_at', r.created_at
  )
  INTO v_current
  FROM public.project_rider_version r
  WHERE r.project_id = v_share.project_id
  ORDER BY r.version DESC
  LIMIT 1;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'version', h.version,
    'title', h.title,
    'change_note', h.change_note,
    'created_at', h.created_at
  ) ORDER BY h.version DESC), '[]'::jsonb)
  INTO v_history
  FROM (
    SELECT r.version, r.title, r.change_note, r.created_at
    FROM public.project_rider_version r
    WHERE r.project_id = v_share.project_id
    ORDER BY r.version DESC
    LIMIT 20
  ) h;

  RETURN jsonb_build_object(
    'project_name', v_project,
    'workspace_name', v_workspace,
    'headline', v_share.headline,
    'public_notes', v_share.public_notes,
    'contact_email', v_share.contact_email,
    'current_rider', v_current,
    'history', v_history
  );
END;
$function$;

COMMENT ON FUNCTION public.get_public_show(text) IS
  'Tarea 199: the public show sheet behind a project_public_share token: show and company names, public headline/notes/contact, current master rider and its version history. Never internal notes, money, crew, people, or a private file path (only has_private_file). NULL for an unknown or revoked token.';

ALTER FUNCTION public.get_public_show(text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.get_public_show(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_show(text) TO anon, authenticated, service_role;

-- ── 7b · get_public_show_file (solo service_role) ─────────────────────────
-- La ruta interna del fichero privado del rider vigente de un enlace activo,
-- para que el Worker lo sirva por `/api/public/show/<token>/file`. NULL si el
-- token no vale, está revocado, el espectáculo o el espacio están borrados,
-- o el rider vigente no es un fichero privado de su espacio.
CREATE FUNCTION public.get_public_show_file(p_token text)
 RETURNS text
 LANGUAGE sql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT cur.file_url
  FROM public.project_public_share s
  JOIN public.project p ON p.id = s.project_id AND p.deleted_at IS NULL
  JOIN public.workspace w ON w.id = p.workspace_id AND w.deleted_at IS NULL
  CROSS JOIN LATERAL (
    SELECT r.file_url, r.workspace_id
    FROM public.project_rider_version r
    WHERE r.project_id = s.project_id
    ORDER BY r.version DESC
    LIMIT 1
  ) cur
  WHERE p_token IS NOT NULL
    AND length(p_token) BETWEEN 20 AND 128
    AND s.token = p_token
    AND s.revoked_at IS NULL
    AND cur.file_url LIKE '/api/files/%'
    AND cur.workspace_id = p.workspace_id
    AND private.rider_file_url_ok(cur.file_url, p.workspace_id);
$function$;

COMMENT ON FUNCTION public.get_public_show_file(text) IS
  'Tarea 199: the private file path of the current master rider behind an active public share token. service_role only (the Worker serves it); anon sees only has_private_file in get_public_show.';

ALTER FUNCTION public.get_public_show_file(text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.get_public_show_file(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_show_file(text) TO service_role;

-- ── 8 · record_performance_rider_event ────────────────────────────────────
-- `sent`: la última versión del rider maestro, enviada a esta función.
-- `adaptation`: una adaptación de sala (nota obligatoria), atada a la versión
-- que tiene la sala (la última enviada) o, si no se envió ninguna, a la
-- última del maestro.
CREATE FUNCTION public.record_performance_rider_event(
  p_performance_id uuid,
  p_kind           text,
  p_note           text DEFAULT NULL
)
 RETURNS public.performance_rider_event
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller    uuid := public.current_user_id();
  v_workspace uuid;
  v_project   uuid;
  v_note      text := NULLIF(btrim(p_note), '');
  v_ver_id    uuid;
  v_ver_num   integer;
  v_row       public.performance_rider_event;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('sent', 'adaptation') THEN
    RAISE EXCEPTION 'kind must be sent or adaptation' USING ERRCODE = '22023';
  END IF;

  SELECT workspace_id, project_id INTO v_workspace, v_project
  FROM public.performance
  WHERE id = p_performance_id AND deleted_at IS NULL;

  IF v_project IS NULL OR NOT public.has_permission(v_project, 'edit:performance') THEN
    RAISE EXCEPTION 'edit:performance required to record the rider' USING ERRCODE = '42501';
  END IF;
  IF v_note IS NOT NULL AND length(v_note) > 1000 THEN
    RAISE EXCEPTION 'note too long' USING ERRCODE = '22023';
  END IF;

  IF p_kind = 'sent' THEN
    SELECT id, version INTO v_ver_id, v_ver_num
    FROM public.project_rider_version
    WHERE project_id = v_project
    ORDER BY version DESC
    LIMIT 1;
    IF v_ver_id IS NULL THEN
      RAISE EXCEPTION 'the show has no master rider yet' USING ERRCODE = 'P0002';
    END IF;
  ELSE
    IF v_note IS NULL THEN
      RAISE EXCEPTION 'an adaptation needs a note' USING ERRCODE = '22023';
    END IF;
    SELECT e.rider_version_id, e.version_number INTO v_ver_id, v_ver_num
    FROM public.performance_rider_event e
    WHERE e.performance_id = p_performance_id AND e.kind = 'sent'
    ORDER BY e.created_at DESC, e.id DESC
    LIMIT 1;
    IF v_ver_num IS NULL THEN
      SELECT id, version INTO v_ver_id, v_ver_num
      FROM public.project_rider_version
      WHERE project_id = v_project
      ORDER BY version DESC
      LIMIT 1;
    END IF;
  END IF;

  INSERT INTO public.performance_rider_event (
    workspace_id, performance_id, rider_version_id, kind, version_number, note, created_by
  ) VALUES (
    v_workspace, p_performance_id, v_ver_id, p_kind, v_ver_num, v_note, v_caller
  )
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$function$;

REVOKE ALL ON FUNCTION public.record_performance_rider_event(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_performance_rider_event(uuid, text, text) TO authenticated, service_role;
