-- Poll de fechas candidatas (Doodle/When2meet integrado + enlace público revocable,
-- decidido por Marco el 02-12):
--   1. `public.date_poll`, `public.date_poll_option`, `public.date_poll_vote`:
--      sondeo de fechas candidatas para ensayo, residencia, prensa u otro evento,
--      con votos de miembros internos (`voter_user_id`) y participantes externos
--      sin cuenta (`voter_key = 'e:' || lower(btrim(voter_name))`).
--   2. RLS FORCE en las tres tablas: lectura autenticada por InitPlan
--      `accessible_project_ids('read:performance')`; sin escritura directa
--      (todas las mutaciones pasan por RPC SECURITY DEFINER); `public_token_hash`
--      revocado de SELECT para `authenticated` y `anon`.
--   3. RPCs autenticadas (`create_date_poll`, `vote_date_poll`,
--      `rotate_date_poll_link`, `revoke_date_poll_link`, `close_date_poll`,
--      `delete_date_poll`) usando siempre `public.current_user_id()`.
--      `close_date_poll(p_poll_id, p_option_id)` crea atómicamente la `date`
--      confirmada en el Planificador y la enlaza en `created_date_id`.
--   4. RPCs públicas por token firmado SHA-256 (`read_public_date_poll`,
--      `vote_public_date_poll`), accesibles a `anon` y `authenticated`:
--      solo exponen título, tipo, estado, nombre del proyecto, opciones y
--      votos públicos (nunca `workspace_id`, notas internas, correos ni IDs de
--      usuario), con tope de 60 votantes externos por sondeo.
--
-- Aditiva (gate § 34). Rollback: build/runbooks/rollback-20261202160000-date-poll.sql.

-- ── 1 · Tablas ──────────────────────────────────────────────────────────────
CREATE TABLE public.date_poll (
  id                      uuid PRIMARY KEY DEFAULT public.uuid_generate_v7(),
  workspace_id            uuid NOT NULL REFERENCES public.workspace(id) ON DELETE CASCADE,
  project_id              uuid NOT NULL REFERENCES public.project(id) ON DELETE CASCADE,
  line_id                 uuid REFERENCES public.line(id) ON DELETE SET NULL,
  kind                    public.date_kind NOT NULL DEFAULT 'rehearsal',
  title                   text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
  notes                   text CHECK (notes IS NULL OR char_length(notes) <= 2000),
  status                  text NOT NULL DEFAULT 'open'
                            CHECK (status IN ('open', 'closed', 'cancelled')),
  chosen_option_id        uuid,
  created_date_id         uuid REFERENCES public.date(id) ON DELETE SET NULL,
  has_public_link         boolean NOT NULL DEFAULT false,
  public_token_hash       text UNIQUE,
  public_token_expires_at timestamptz,
  public_token_revoked_at timestamptz,
  created_by              uuid REFERENCES public.user_profile(user_id) ON DELETE SET NULL,
  created_at              timestamptz NOT NULL DEFAULT now(),
  updated_at              timestamptz NOT NULL DEFAULT now(),
  deleted_at              timestamptz
);

COMMENT ON TABLE public.date_poll IS
  'Sondeo de fechas candidatas (Doodle/When2meet integrado). Al cerrar eligiendo una opción crea una fila confirmed en public.date. Admite votos internos y enlace público revocable (token SHA-256).';

CREATE INDEX date_poll_ws_status_idx
  ON public.date_poll (workspace_id, status, created_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX date_poll_project_idx
  ON public.date_poll (project_id, created_at DESC)
  WHERE deleted_at IS NULL;

CREATE TABLE public.date_poll_option (
  id         uuid PRIMARY KEY DEFAULT public.uuid_generate_v7(),
  poll_id    uuid NOT NULL REFERENCES public.date_poll(id) ON DELETE CASCADE,
  starts_at  timestamptz NOT NULL,
  ends_at    timestamptz,
  all_day    boolean NOT NULL DEFAULT true,
  label      text CHECK (label IS NULL OR char_length(label) <= 120),
  position   integer NOT NULL DEFAULT 0,
  CONSTRAINT date_poll_option_bounds CHECK (ends_at IS NULL OR ends_at >= starts_at)
);

CREATE INDEX date_poll_option_poll_pos_idx
  ON public.date_poll_option (poll_id, position, starts_at);

ALTER TABLE public.date_poll
  ADD CONSTRAINT date_poll_chosen_option_fkey
  FOREIGN KEY (chosen_option_id) REFERENCES public.date_poll_option(id) ON DELETE SET NULL;

CREATE TABLE public.date_poll_vote (
  id            uuid PRIMARY KEY DEFAULT public.uuid_generate_v7(),
  poll_id       uuid NOT NULL REFERENCES public.date_poll(id) ON DELETE CASCADE,
  option_id     uuid NOT NULL REFERENCES public.date_poll_option(id) ON DELETE CASCADE,
  voter_user_id uuid REFERENCES public.user_profile(user_id) ON DELETE CASCADE,
  voter_name    text NOT NULL CHECK (char_length(btrim(voter_name)) BETWEEN 1 AND 80),
  voter_key     text NOT NULL CHECK (char_length(voter_key) BETWEEN 3 AND 120),
  response      text NOT NULL CHECK (response IN ('yes', 'maybe', 'no')),
  note          text CHECK (note IS NULL OR char_length(note) <= 200),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT date_poll_vote_unique UNIQUE (option_id, voter_key)
);

CREATE INDEX date_poll_vote_poll_idx
  ON public.date_poll_vote (poll_id, option_id);

CREATE TRIGGER date_poll_set_updated_at
  BEFORE UPDATE ON public.date_poll
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ── 2 · RLS y permisos ──────────────────────────────────────────────────────
ALTER TABLE public.date_poll        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.date_poll        FORCE  ROW LEVEL SECURITY;
ALTER TABLE public.date_poll_option ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.date_poll_option FORCE  ROW LEVEL SECURITY;
ALTER TABLE public.date_poll_vote   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.date_poll_vote   FORCE  ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.date_poll        FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.date_poll_option FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.date_poll_vote   FROM PUBLIC, anon, authenticated;

-- Excluir explícitamente `public_token_hash` de SELECT para `authenticated`.
GRANT SELECT (
  id, workspace_id, project_id, line_id, kind, title, notes, status,
  chosen_option_id, created_date_id, has_public_link,
  public_token_expires_at, public_token_revoked_at,
  created_by, created_at, updated_at, deleted_at
) ON TABLE public.date_poll TO authenticated;
GRANT SELECT ON TABLE public.date_poll_option TO authenticated;
GRANT SELECT ON TABLE public.date_poll_vote   TO authenticated;

GRANT ALL ON TABLE public.date_poll, public.date_poll_option, public.date_poll_vote TO service_role;

CREATE POLICY date_poll_select ON public.date_poll
  FOR SELECT TO authenticated
  USING (
    deleted_at IS NULL
    AND project_id = ANY ((SELECT public.accessible_project_ids('read:performance'))::uuid[])
  );

CREATE POLICY date_poll_option_select ON public.date_poll_option
  FOR SELECT TO authenticated
  USING (poll_id IN (SELECT id FROM public.date_poll));

CREATE POLICY date_poll_vote_select ON public.date_poll_vote
  FOR SELECT TO authenticated
  USING (poll_id IN (SELECT id FROM public.date_poll));

-- ── 3 · RPCs autenticadas ───────────────────────────────────────────────────
CREATE FUNCTION public.create_date_poll(
  p_project_id       uuid,
  p_title            text,
  p_options          jsonb,
  p_kind             public.date_kind DEFAULT 'rehearsal',
  p_line_id          uuid DEFAULT NULL,
  p_notes            text DEFAULT NULL,
  p_with_public_link boolean DEFAULT false
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
DECLARE
  v_caller       uuid := public.current_user_id();
  v_workspace_id uuid;
  v_title        text := nullif(btrim(coalesce(p_title, '')), '');
  v_notes        text := nullif(btrim(coalesce(p_notes, '')), '');
  v_token        text := NULL;
  v_hash         text := NULL;
  v_expires      timestamptz := NULL;
  v_poll         public.date_poll;
  v_opt          jsonb;
  v_idx          integer := 0;
  v_starts       timestamptz;
  v_ends         timestamptz;
  v_all_day      boolean;
  v_label        text;
  v_options_out  jsonb;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  IF v_title IS NULL OR char_length(v_title) > 200 THEN
    RAISE EXCEPTION 'title must be 1..200 chars' USING ERRCODE = '22023';
  END IF;

  IF v_notes IS NOT NULL AND char_length(v_notes) > 2000 THEN
    RAISE EXCEPTION 'notes must be <= 2000 chars' USING ERRCODE = '22023';
  END IF;

  IF p_options IS NULL OR jsonb_typeof(p_options) <> 'array'
     OR jsonb_array_length(p_options) < 2
     OR jsonb_array_length(p_options) > 20 THEN
    RAISE EXCEPTION 'options must be an array of 2..20 candidate dates' USING ERRCODE = '22023';
  END IF;

  SELECT workspace_id INTO v_workspace_id
  FROM public.project
  WHERE id = p_project_id AND deleted_at IS NULL;

  IF v_workspace_id IS NULL OR NOT public.has_permission(p_project_id, 'edit:performance') THEN
    RAISE EXCEPTION 'edit:performance required to create a date poll' USING ERRCODE = '42501';
  END IF;

  IF p_line_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.line
    WHERE id = p_line_id AND project_id = p_project_id AND deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'line does not belong to project' USING ERRCODE = '22023';
  END IF;

  IF coalesce(p_with_public_link, false) THEN
    v_token   := encode(extensions.gen_random_bytes(32), 'hex');
    v_hash    := encode(extensions.digest(v_token, 'sha256'), 'hex');
    v_expires := now() + interval '60 days';
  END IF;

  INSERT INTO public.date_poll (
    workspace_id, project_id, line_id, kind, title, notes,
    has_public_link, public_token_hash, public_token_expires_at,
    created_by
  ) VALUES (
    v_workspace_id, p_project_id, p_line_id, coalesce(p_kind, 'rehearsal'),
    v_title, v_notes,
    v_token IS NOT NULL, v_hash, v_expires,
    v_caller
  )
  RETURNING * INTO v_poll;

  FOR v_opt IN SELECT value FROM jsonb_array_elements(p_options)
  LOOP
    IF jsonb_typeof(v_opt) <> 'object' OR (v_opt->>'starts_at') IS NULL THEN
      RAISE EXCEPTION 'each option requires starts_at' USING ERRCODE = '22023';
    END IF;
    v_starts  := (v_opt->>'starts_at')::timestamptz;
    v_ends    := nullif(btrim(coalesce(v_opt->>'ends_at', '')), '')::timestamptz;
    v_all_day := coalesce((v_opt->>'all_day')::boolean, true);
    v_label   := nullif(btrim(coalesce(v_opt->>'label', '')), '');
    IF v_ends IS NOT NULL AND v_ends < v_starts THEN
      RAISE EXCEPTION 'option ends_at must be >= starts_at' USING ERRCODE = '22023';
    END IF;
    IF v_label IS NOT NULL AND char_length(v_label) > 120 THEN
      RAISE EXCEPTION 'option label must be <= 120 chars' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.date_poll_option (poll_id, starts_at, ends_at, all_day, label, position)
    VALUES (v_poll.id, v_starts, v_ends, v_all_day, v_label, v_idx);
    v_idx := v_idx + 1;
  END LOOP;

  SELECT coalesce(jsonb_agg(
    jsonb_build_object(
      'id', o.id,
      'poll_id', o.poll_id,
      'starts_at', o.starts_at,
      'ends_at', o.ends_at,
      'all_day', o.all_day,
      'label', o.label,
      'position', o.position
    ) ORDER BY o.position, o.starts_at
  ), '[]'::jsonb)
  INTO v_options_out
  FROM public.date_poll_option o
  WHERE o.poll_id = v_poll.id;

  RETURN jsonb_build_object(
    'poll', jsonb_build_object(
      'id', v_poll.id,
      'workspace_id', v_poll.workspace_id,
      'project_id', v_poll.project_id,
      'line_id', v_poll.line_id,
      'kind', v_poll.kind,
      'title', v_poll.title,
      'notes', v_poll.notes,
      'status', v_poll.status,
      'chosen_option_id', v_poll.chosen_option_id,
      'created_date_id', v_poll.created_date_id,
      'has_public_link', v_poll.has_public_link,
      'public_token_expires_at', v_poll.public_token_expires_at,
      'created_by', v_poll.created_by,
      'created_at', v_poll.created_at,
      'updated_at', v_poll.updated_at
    ),
    'options', v_options_out,
    'public_token', v_token
  );
END;
$function$;

ALTER FUNCTION public.create_date_poll(uuid, text, jsonb, public.date_kind, uuid, text, boolean) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.create_date_poll(uuid, text, jsonb, public.date_kind, uuid, text, boolean) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.create_date_poll(uuid, text, jsonb, public.date_kind, uuid, text, boolean) TO authenticated;

CREATE FUNCTION public.vote_date_poll(
  p_poll_id uuid,
  p_votes   jsonb
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller   uuid := public.current_user_id();
  v_poll     public.date_poll;
  v_name     text;
  v_key      text;
  v_item     jsonb;
  v_opt_id   uuid;
  v_resp     text;
  v_note     text;
  v_count    integer := 0;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_votes IS NULL OR jsonb_typeof(p_votes) <> 'array'
     OR jsonb_array_length(p_votes) < 1
     OR jsonb_array_length(p_votes) > 20 THEN
    RAISE EXCEPTION 'votes must be a non-empty array (max 20)' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_poll
  FROM public.date_poll
  WHERE id = p_poll_id AND deleted_at IS NULL;

  IF v_poll.id IS NULL OR NOT public.has_permission(v_poll.project_id, 'read:performance') THEN
    RAISE EXCEPTION 'poll not found or access denied' USING ERRCODE = '42501';
  END IF;

  IF v_poll.status <> 'open' THEN
    RAISE EXCEPTION 'poll is no longer open' USING ERRCODE = '22023';
  END IF;

  SELECT coalesce(
    CASE WHEN up.full_name LIKE '%@%' THEN NULL ELSE nullif(btrim(up.full_name), '') END,
    nullif(btrim(up.first_name), ''),
    'Equipo'
  ) INTO v_name
  FROM public.user_profile up
  WHERE up.user_id = v_caller;
  v_name := left(coalesce(v_name, 'Equipo'), 80);
  v_key  := 'u:' || v_caller::text;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_votes)
  LOOP
    IF jsonb_typeof(v_item) <> 'object'
       OR (v_item->>'option_id') IS NULL
       OR (v_item->>'response') IS NULL THEN
      RAISE EXCEPTION 'each vote needs option_id and response' USING ERRCODE = '22023';
    END IF;
    v_opt_id := (v_item->>'option_id')::uuid;
    v_resp   := v_item->>'response';
    v_note   := nullif(btrim(coalesce(v_item->>'note', '')), '');

    IF v_resp NOT IN ('yes', 'maybe', 'no') THEN
      RAISE EXCEPTION 'response must be yes, maybe or no' USING ERRCODE = '22023';
    END IF;
    IF v_note IS NOT NULL AND char_length(v_note) > 200 THEN
      RAISE EXCEPTION 'note must be <= 200 chars' USING ERRCODE = '22023';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.date_poll_option
      WHERE id = v_opt_id AND poll_id = p_poll_id
    ) THEN
      RAISE EXCEPTION 'option does not belong to poll' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.date_poll_vote (poll_id, option_id, voter_user_id, voter_name, voter_key, response, note, updated_at)
    VALUES (p_poll_id, v_opt_id, v_caller, v_name, v_key, v_resp, v_note, now())
    ON CONFLICT (option_id, voter_key) DO UPDATE SET
      voter_name = EXCLUDED.voter_name,
      response   = EXCLUDED.response,
      note       = EXCLUDED.note,
      updated_at = now();
    v_count := v_count + 1;
  END LOOP;

  RETURN jsonb_build_object('saved', v_count, 'voter_key', v_key, 'voter_name', v_name);
END;
$function$;

ALTER FUNCTION public.vote_date_poll(uuid, jsonb) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.vote_date_poll(uuid, jsonb) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.vote_date_poll(uuid, jsonb) TO authenticated;

CREATE FUNCTION public.rotate_date_poll_link(
  p_poll_id  uuid,
  p_ttl_days integer DEFAULT 60
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
DECLARE
  v_caller  uuid := public.current_user_id();
  v_poll    public.date_poll;
  v_days    integer := least(greatest(coalesce(p_ttl_days, 60), 1), 180);
  v_token   text;
  v_hash    text;
  v_expires timestamptz;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_poll
  FROM public.date_poll
  WHERE id = p_poll_id AND deleted_at IS NULL;

  IF v_poll.id IS NULL OR NOT public.has_permission(v_poll.project_id, 'edit:performance') THEN
    RAISE EXCEPTION 'edit:performance required' USING ERRCODE = '42501';
  END IF;

  v_token   := encode(extensions.gen_random_bytes(32), 'hex');
  v_hash    := encode(extensions.digest(v_token, 'sha256'), 'hex');
  v_expires := now() + make_interval(days => v_days);

  UPDATE public.date_poll
  SET has_public_link         = true,
      public_token_hash       = v_hash,
      public_token_expires_at = v_expires,
      public_token_revoked_at = NULL
  WHERE id = p_poll_id;

  RETURN jsonb_build_object('public_token', v_token, 'expires_at', v_expires);
END;
$function$;

ALTER FUNCTION public.rotate_date_poll_link(uuid, integer) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.rotate_date_poll_link(uuid, integer) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.rotate_date_poll_link(uuid, integer) TO authenticated;

CREATE FUNCTION public.revoke_date_poll_link(p_poll_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller uuid := public.current_user_id();
  v_poll   public.date_poll;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_poll
  FROM public.date_poll
  WHERE id = p_poll_id AND deleted_at IS NULL;

  IF v_poll.id IS NULL OR NOT public.has_permission(v_poll.project_id, 'edit:performance') THEN
    RAISE EXCEPTION 'edit:performance required' USING ERRCODE = '42501';
  END IF;

  UPDATE public.date_poll
  SET has_public_link         = false,
      public_token_hash       = NULL,
      public_token_revoked_at = now()
  WHERE id = p_poll_id;
END;
$function$;

ALTER FUNCTION public.revoke_date_poll_link(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.revoke_date_poll_link(uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.revoke_date_poll_link(uuid) TO authenticated;

CREATE FUNCTION public.close_date_poll(
  p_poll_id   uuid,
  p_option_id uuid DEFAULT NULL
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller uuid := public.current_user_id();
  v_poll   public.date_poll;
  v_opt    public.date_poll_option;
  v_date   public.date;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_poll
  FROM public.date_poll
  WHERE id = p_poll_id AND deleted_at IS NULL
  FOR UPDATE;

  IF v_poll.id IS NULL OR NOT public.has_permission(v_poll.project_id, 'edit:performance') THEN
    RAISE EXCEPTION 'edit:performance required' USING ERRCODE = '42501';
  END IF;

  IF v_poll.status <> 'open' THEN
    RAISE EXCEPTION 'poll is already closed' USING ERRCODE = '22023';
  END IF;

  IF p_option_id IS NULL THEN
    UPDATE public.date_poll
    SET status = 'cancelled'
    WHERE id = p_poll_id;

    RETURN jsonb_build_object(
      'poll_id', p_poll_id,
      'status', 'cancelled',
      'chosen_option_id', NULL,
      'created_date_id', NULL
    );
  END IF;

  SELECT * INTO v_opt
  FROM public.date_poll_option
  WHERE id = p_option_id AND poll_id = p_poll_id;

  IF v_opt.id IS NULL THEN
    RAISE EXCEPTION 'option does not belong to poll' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.date (
    workspace_id, project_id, line_id, kind, status,
    title, starts_at, ends_at, all_day, custom_fields, created_by
  ) VALUES (
    v_poll.workspace_id,
    v_poll.project_id,
    v_poll.line_id,
    v_poll.kind,
    'confirmed',
    v_poll.title,
    v_opt.starts_at,
    v_opt.ends_at,
    v_opt.all_day,
    CASE WHEN v_poll.kind = 'other' AND v_opt.label IS NOT NULL
         THEN jsonb_build_object('label', v_opt.label)
         ELSE '{}'::jsonb END,
    v_caller
  )
  RETURNING * INTO v_date;

  UPDATE public.date_poll
  SET status           = 'closed',
      chosen_option_id = v_opt.id,
      created_date_id  = v_date.id
  WHERE id = p_poll_id;

  RETURN jsonb_build_object(
    'poll_id', p_poll_id,
    'status', 'closed',
    'chosen_option_id', v_opt.id,
    'created_date_id', v_date.id,
    'date', to_jsonb(v_date)
  );
END;
$function$;

ALTER FUNCTION public.close_date_poll(uuid, uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.close_date_poll(uuid, uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.close_date_poll(uuid, uuid) TO authenticated;

CREATE FUNCTION public.delete_date_poll(p_poll_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller uuid := public.current_user_id();
  v_poll   public.date_poll;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_poll
  FROM public.date_poll
  WHERE id = p_poll_id AND deleted_at IS NULL;

  IF v_poll.id IS NULL OR NOT public.has_permission(v_poll.project_id, 'edit:performance') THEN
    RAISE EXCEPTION 'edit:performance required' USING ERRCODE = '42501';
  END IF;

  UPDATE public.date_poll
  SET deleted_at              = now(),
      has_public_link         = false,
      public_token_hash       = NULL,
      public_token_revoked_at = coalesce(public_token_revoked_at, now())
  WHERE id = p_poll_id;
END;
$function$;

ALTER FUNCTION public.delete_date_poll(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.delete_date_poll(uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.delete_date_poll(uuid) TO authenticated;

-- ── 4 · RPCs públicas por token firmado (anon + authenticated) ──────────────
CREATE FUNCTION public.read_public_date_poll(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
DECLARE
  v_hash         text;
  v_poll         public.date_poll;
  v_project_name text;
  v_options      jsonb;
  v_votes        jsonb;
BEGIN
  IF p_token IS NULL OR p_token !~ '^[0-9a-fA-F]{64}$' THEN
    RETURN NULL;
  END IF;

  v_hash := encode(extensions.digest(lower(p_token), 'sha256'), 'hex');

  SELECT dp.* INTO v_poll
  FROM public.date_poll dp
  JOIN public.project pr ON pr.id = dp.project_id AND pr.deleted_at IS NULL
  WHERE dp.public_token_hash = v_hash
    AND dp.deleted_at IS NULL
    AND dp.has_public_link = true
    AND dp.public_token_revoked_at IS NULL
    AND (dp.public_token_expires_at IS NULL OR dp.public_token_expires_at > now());

  IF v_poll.id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT pr.name INTO v_project_name
  FROM public.project pr
  WHERE pr.id = v_poll.project_id;

  SELECT coalesce(jsonb_agg(
    jsonb_build_object(
      'id', o.id,
      'starts_at', o.starts_at,
      'ends_at', o.ends_at,
      'all_day', o.all_day,
      'label', o.label,
      'position', o.position
    ) ORDER BY o.position, o.starts_at
  ), '[]'::jsonb)
  INTO v_options
  FROM public.date_poll_option o
  WHERE o.poll_id = v_poll.id;

  SELECT coalesce(jsonb_agg(
    jsonb_build_object(
      'option_id', v.option_id,
      'voter_name', v.voter_name,
      'voter_kind', CASE WHEN v.voter_user_id IS NOT NULL THEN 'member' ELSE 'guest' END,
      'response', v.response,
      'updated_at', v.updated_at
    ) ORDER BY v.updated_at ASC
  ), '[]'::jsonb)
  INTO v_votes
  FROM public.date_poll_vote v
  WHERE v.poll_id = v_poll.id;

  RETURN jsonb_build_object(
    'title', v_poll.title,
    'kind', v_poll.kind,
    'status', v_poll.status,
    'project_name', v_project_name,
    'chosen_option_id', v_poll.chosen_option_id,
    'options', v_options,
    'votes', v_votes
  );
END;
$function$;

ALTER FUNCTION public.read_public_date_poll(text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.read_public_date_poll(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.read_public_date_poll(text) TO anon, authenticated, service_role;

CREATE FUNCTION public.vote_public_date_poll(
  p_token      text,
  p_voter_name text,
  p_votes      jsonb
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
DECLARE
  v_hash          text;
  v_poll          public.date_poll;
  v_name          text := nullif(btrim(coalesce(p_voter_name, '')), '');
  v_key           text;
  v_existing_ext  integer;
  v_is_existing   boolean;
  v_item          jsonb;
  v_opt_id        uuid;
  v_resp          text;
  v_note          text;
BEGIN
  IF p_token IS NULL OR p_token !~ '^[0-9a-fA-F]{64}$' THEN
    RAISE EXCEPTION 'poll link not found' USING ERRCODE = '42501';
  END IF;

  IF v_name IS NULL OR char_length(v_name) > 80 THEN
    RAISE EXCEPTION 'voter_name must be 1..80 chars' USING ERRCODE = '22023';
  END IF;

  IF p_votes IS NULL OR jsonb_typeof(p_votes) <> 'array'
     OR jsonb_array_length(p_votes) < 1
     OR jsonb_array_length(p_votes) > 20 THEN
    RAISE EXCEPTION 'votes must be a non-empty array (max 20)' USING ERRCODE = '22023';
  END IF;

  v_hash := encode(extensions.digest(lower(p_token), 'sha256'), 'hex');

  SELECT dp.* INTO v_poll
  FROM public.date_poll dp
  JOIN public.project pr ON pr.id = dp.project_id AND pr.deleted_at IS NULL
  WHERE dp.public_token_hash = v_hash
    AND dp.deleted_at IS NULL
    AND dp.has_public_link = true
    AND dp.public_token_revoked_at IS NULL
    AND (dp.public_token_expires_at IS NULL OR dp.public_token_expires_at > now())
  FOR UPDATE OF dp;

  IF v_poll.id IS NULL THEN
    RAISE EXCEPTION 'poll link not found' USING ERRCODE = '42501';
  END IF;

  IF v_poll.status <> 'open' THEN
    RAISE EXCEPTION 'poll is no longer open' USING ERRCODE = '22023';
  END IF;

  v_key := 'e:' || lower(v_name);

  -- Tope anti-abuso directo contra PostgREST: máximo 60 participantes externos por sondeo.
  SELECT EXISTS (
    SELECT 1 FROM public.date_poll_vote
    WHERE poll_id = v_poll.id AND voter_key = v_key
  ) INTO v_is_existing;

  IF NOT v_is_existing THEN
    SELECT count(DISTINCT voter_key) INTO v_existing_ext
    FROM public.date_poll_vote
    WHERE poll_id = v_poll.id AND voter_user_id IS NULL;

    IF v_existing_ext >= 60 THEN
      RAISE EXCEPTION 'external voter limit reached' USING ERRCODE = '53400';
    END IF;
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_votes)
  LOOP
    IF jsonb_typeof(v_item) <> 'object'
       OR (v_item->>'option_id') IS NULL
       OR (v_item->>'response') IS NULL THEN
      RAISE EXCEPTION 'each vote needs option_id and response' USING ERRCODE = '22023';
    END IF;
    v_opt_id := (v_item->>'option_id')::uuid;
    v_resp   := v_item->>'response';
    v_note   := nullif(btrim(coalesce(v_item->>'note', '')), '');

    IF v_resp NOT IN ('yes', 'maybe', 'no') THEN
      RAISE EXCEPTION 'response must be yes, maybe or no' USING ERRCODE = '22023';
    END IF;
    IF v_note IS NOT NULL AND char_length(v_note) > 200 THEN
      RAISE EXCEPTION 'note must be <= 200 chars' USING ERRCODE = '22023';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.date_poll_option
      WHERE id = v_opt_id AND poll_id = v_poll.id
    ) THEN
      RAISE EXCEPTION 'option does not belong to poll' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.date_poll_vote (poll_id, option_id, voter_user_id, voter_name, voter_key, response, note, updated_at)
    VALUES (v_poll.id, v_opt_id, NULL, v_name, v_key, v_resp, v_note, now())
    ON CONFLICT (option_id, voter_key) DO UPDATE SET
      voter_name = EXCLUDED.voter_name,
      response   = EXCLUDED.response,
      note       = EXCLUDED.note,
      updated_at = now();
  END LOOP;

  RETURN public.read_public_date_poll(p_token);
END;
$function$;

ALTER FUNCTION public.vote_public_date_poll(text, text, jsonb) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.vote_public_date_poll(text, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.vote_public_date_poll(text, text, jsonb) TO anon, authenticated, service_role;
