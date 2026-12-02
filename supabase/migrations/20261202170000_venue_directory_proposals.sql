-- Directorio global de salas, fase 2 (decidido por Marco el 10-10):
--   1. Fuente comunitaria `community` en `venue_directory_source`.
--   2. `public.venue_directory_proposal`: propuestas de corrección sobre una
--      sala existente (`kind = 'correction'`) o de alta de sala nueva
--      (`kind = 'addition'`), siempre con fuente (`source_note`) y solo campos
--      de la entidad (nunca datos personales).
--   3. `public.venue_directory_proposal_vote`: validación entre compañías
--      distintas (1 voto por compañía, nunca la proponente).
--   4. `public.venue_directory_revision`: historial completo (`before_data` /
--      `after_data`) cada vez que una propuesta alcanza el umbral y se aplica,
--      sin pisar nunca el dato oficial en silencio.
--   5. Umbrales (Marco 10-10):
--      - Corrección: se aplica automáticamente con >= 2 compañías externas
--        confirmando.
--      - Sala nueva: entra en `venue_directory` con >= 2 compañías externas
--        confirmando (3 compañías en total contando la proponente).
--      - Con >= 2 rechazos de compañías distintas, la propuesta pasa a `rejected`.
--
-- Aditiva (gate § 34). Rollback: build/runbooks/rollback-20261202170000-venue-directory-proposals.sql.

-- ── 0 · Fuente comunitaria ──────────────────────────────────────────────────
INSERT INTO public.venue_directory_source (
  key, name, publisher, license, license_url, source_url, attribution, data_date, imported_at
) VALUES (
  'community',
  'Compañías en Hour',
  'Comunidad Hour',
  'CC0-1.0',
  'https://creativecommons.org/publicdomain/zero/1.0/',
  'https://hour.zerosense.studio',
  'Datos validados por compañías en Hour',
  CURRENT_DATE,
  now()
)
ON CONFLICT (key) DO NOTHING;

-- ── 1 · Tablas ──────────────────────────────────────────────────────────────
CREATE TABLE public.venue_directory_proposal (
  id                    uuid PRIMARY KEY DEFAULT public.uuid_generate_v7(),
  kind                  text NOT NULL CHECK (kind IN ('correction', 'addition')),
  directory_id          uuid REFERENCES public.venue_directory(id) ON DELETE CASCADE,
  proposer_workspace_id uuid NOT NULL REFERENCES public.workspace(id) ON DELETE CASCADE,
  proposer_user_id      uuid REFERENCES public.user_profile(user_id) ON DELETE SET NULL,
  payload               jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  source_note           text NOT NULL CHECK (char_length(btrim(source_note)) BETWEEN 2 AND 500),
  status                text NOT NULL DEFAULT 'pending'
                          CHECK (status IN ('pending', 'applied', 'rejected', 'withdrawn')),
  applied_directory_id  uuid REFERENCES public.venue_directory(id) ON DELETE SET NULL,
  applied_at            timestamptz,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT venue_directory_proposal_target CHECK (
    (kind = 'correction' AND directory_id IS NOT NULL)
    OR (kind = 'addition' AND directory_id IS NULL)
  )
);

COMMENT ON TABLE public.venue_directory_proposal IS
  'Directorio global de salas (fase 2): propuestas de corrección o alta de sala nueva con fuente, validadas por otras compañías antes de aplicarse.';

CREATE INDEX venue_directory_proposal_status_idx
  ON public.venue_directory_proposal (status, created_at DESC);

CREATE INDEX venue_directory_proposal_dir_idx
  ON public.venue_directory_proposal (directory_id)
  WHERE directory_id IS NOT NULL;

CREATE TRIGGER venue_directory_proposal_set_updated_at
  BEFORE UPDATE ON public.venue_directory_proposal
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.venue_directory_proposal_vote (
  id            uuid PRIMARY KEY DEFAULT public.uuid_generate_v7(),
  proposal_id   uuid NOT NULL REFERENCES public.venue_directory_proposal(id) ON DELETE CASCADE,
  workspace_id  uuid NOT NULL REFERENCES public.workspace(id) ON DELETE CASCADE,
  voter_user_id uuid REFERENCES public.user_profile(user_id) ON DELETE SET NULL,
  vote          text NOT NULL CHECK (vote IN ('confirm', 'reject')),
  note          text CHECK (note IS NULL OR char_length(note) <= 300),
  created_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT venue_directory_proposal_vote_one_per_ws UNIQUE (proposal_id, workspace_id)
);

CREATE INDEX venue_directory_proposal_vote_prop_idx
  ON public.venue_directory_proposal_vote (proposal_id);

CREATE TABLE public.venue_directory_revision (
  id           uuid PRIMARY KEY DEFAULT public.uuid_generate_v7(),
  directory_id uuid NOT NULL REFERENCES public.venue_directory(id) ON DELETE CASCADE,
  proposal_id  uuid REFERENCES public.venue_directory_proposal(id) ON DELETE SET NULL,
  action       text NOT NULL CHECK (action IN ('correction', 'addition', 'revert')),
  before_data  jsonb,
  after_data   jsonb NOT NULL,
  applied_by   uuid REFERENCES public.user_profile(user_id) ON DELETE SET NULL,
  applied_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX venue_directory_revision_dir_idx
  ON public.venue_directory_revision (directory_id, applied_at DESC);

-- ── 2 · RLS y permisos ──────────────────────────────────────────────────────
ALTER TABLE public.venue_directory_proposal      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.venue_directory_proposal      FORCE  ROW LEVEL SECURITY;
ALTER TABLE public.venue_directory_proposal_vote ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.venue_directory_proposal_vote FORCE  ROW LEVEL SECURITY;
ALTER TABLE public.venue_directory_revision      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.venue_directory_revision      FORCE  ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.venue_directory_proposal      FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.venue_directory_proposal_vote FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.venue_directory_revision      FROM PUBLIC, anon, authenticated;

-- Excluir IDs de usuario en lecturas comunitarias para mantener privacidad personal.
GRANT SELECT (
  id, kind, directory_id, proposer_workspace_id, payload, source_note,
  status, applied_directory_id, applied_at, created_at, updated_at
) ON TABLE public.venue_directory_proposal TO authenticated;

GRANT SELECT (
  id, proposal_id, workspace_id, vote, note, created_at
) ON TABLE public.venue_directory_proposal_vote TO authenticated;

GRANT SELECT (
  id, directory_id, proposal_id, action, before_data, after_data, applied_at
) ON TABLE public.venue_directory_revision TO authenticated;

GRANT ALL ON TABLE
  public.venue_directory_proposal,
  public.venue_directory_proposal_vote,
  public.venue_directory_revision
TO service_role;

CREATE POLICY venue_directory_proposal_select ON public.venue_directory_proposal
  FOR SELECT TO authenticated USING (true);

CREATE POLICY venue_directory_proposal_vote_select ON public.venue_directory_proposal_vote
  FOR SELECT TO authenticated USING (true);

CREATE POLICY venue_directory_revision_select ON public.venue_directory_revision
  FOR SELECT TO authenticated USING (true);

-- ── 3 · Helper privado de sanitización de payload ───────────────────────────
CREATE FUNCTION private.sanitize_directory_payload(p_raw jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_allowed text[] := ARRAY[
    'name', 'kind', 'designation', 'address', 'postal_code', 'city',
    'region', 'country', 'capacity', 'website', 'email', 'phone', 'timezone'
  ];
  v_kinds   text[] := ARRAY[
    'theatre', 'opera', 'concert_hall', 'auditorium', 'arena',
    'creation_centre', 'multipurpose', 'cultural_centre', 'other_stage'
  ];
  v_out     jsonb := '{}'::jsonb;
  v_key     text;
  v_val     jsonb;
  v_txt     text;
  v_cap     integer;
BEGIN
  IF p_raw IS NULL OR jsonb_typeof(p_raw) <> 'object' THEN
    RAISE EXCEPTION 'payload must be a JSON object' USING ERRCODE = '22023';
  END IF;

  FOR v_key, v_val IN SELECT key, value FROM jsonb_each(p_raw)
  LOOP
    IF NOT (v_key = ANY (v_allowed)) THEN
      RAISE EXCEPTION 'field % is not allowed in directory proposals', v_key USING ERRCODE = '22023';
    END IF;

    IF v_val = 'null'::jsonb THEN
      v_out := v_out || jsonb_build_object(v_key, NULL);
    ELSIF v_key = 'capacity' THEN
      v_cap := (v_val #>> '{}')::integer;
      IF v_cap IS NULL OR v_cap <= 0 OR v_cap > 250000 THEN
        RAISE EXCEPTION 'capacity must be a positive integer' USING ERRCODE = '22023';
      END IF;
      v_out := v_out || jsonb_build_object('capacity', v_cap);
    ELSE
      v_txt := nullif(btrim(v_val #>> '{}'), '');
      IF v_txt IS NOT NULL AND char_length(v_txt) > 200 THEN
        RAISE EXCEPTION 'field % exceeds 200 chars', v_key USING ERRCODE = '22023';
      END IF;
      IF v_key = 'kind' AND (v_txt IS NULL OR NOT (v_txt = ANY (v_kinds))) THEN
        RAISE EXCEPTION 'invalid venue kind' USING ERRCODE = '22023';
      END IF;
      IF v_key = 'country' THEN
        v_txt := upper(coalesce(v_txt, ''));
        IF v_txt !~ '^[A-Z]{2}$' THEN
          RAISE EXCEPTION 'country must be ISO-2' USING ERRCODE = '22023';
        END IF;
      END IF;
      v_out := v_out || jsonb_build_object(v_key, v_txt);
    END IF;
  END LOOP;

  RETURN v_out;
END;
$function$;

ALTER FUNCTION private.sanitize_directory_payload(jsonb) OWNER TO postgres;
REVOKE ALL ON FUNCTION private.sanitize_directory_payload(jsonb) FROM PUBLIC, anon, authenticated;

-- ── 4 · RPCs públicas autenticadas ──────────────────────────────────────────
CREATE FUNCTION public.propose_directory_change(
  p_workspace_id uuid,
  p_kind         text,
  p_payload      jsonb,
  p_source_note  text,
  p_directory_id uuid DEFAULT NULL
)
 RETURNS public.venue_directory_proposal
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller uuid := public.current_user_id();
  v_clean  jsonb;
  v_source text := nullif(btrim(coalesce(p_source_note, '')), '');
  v_row    public.venue_directory_proposal;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.membership m
    JOIN public.workspace w ON w.id = m.workspace_id AND w.deleted_at IS NULL
    WHERE m.user_id = v_caller
      AND m.workspace_id = p_workspace_id
      AND m.level = 'workspace'
      AND m.accepted_at IS NOT NULL
      AND (m.expires_at IS NULL OR m.expires_at > now())
  ) THEN
    RAISE EXCEPTION 'active workspace membership required' USING ERRCODE = '42501';
  END IF;

  IF p_kind NOT IN ('correction', 'addition') THEN
    RAISE EXCEPTION 'kind must be correction or addition' USING ERRCODE = '22023';
  END IF;

  IF v_source IS NULL OR char_length(v_source) < 2 OR char_length(v_source) > 500 THEN
    RAISE EXCEPTION 'source_note must be 2..500 chars' USING ERRCODE = '22023';
  END IF;

  v_clean := private.sanitize_directory_payload(p_payload);
  IF v_clean = '{}'::jsonb THEN
    RAISE EXCEPTION 'payload must include at least one field' USING ERRCODE = '22023';
  END IF;

  IF p_kind = 'correction' THEN
    IF p_directory_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.venue_directory WHERE id = p_directory_id
    ) THEN
      RAISE EXCEPTION 'directory venue not found' USING ERRCODE = '22023';
    END IF;
  ELSE
    IF p_directory_id IS NOT NULL THEN
      RAISE EXCEPTION 'addition proposal cannot specify directory_id' USING ERRCODE = '22023';
    END IF;
    IF nullif(btrim(coalesce(v_clean->>'name', '')), '') IS NULL
       OR nullif(btrim(coalesce(v_clean->>'country', '')), '') IS NULL THEN
      RAISE EXCEPTION 'addition proposal requires name and country' USING ERRCODE = '22023';
    END IF;
    IF NOT (v_clean ? 'kind') OR (v_clean->>'kind') IS NULL THEN
      v_clean := v_clean || jsonb_build_object('kind', 'other_stage');
    END IF;
  END IF;

  INSERT INTO public.venue_directory_proposal (
    kind, directory_id, proposer_workspace_id, proposer_user_id, payload, source_note
  ) VALUES (
    p_kind, p_directory_id, p_workspace_id, v_caller, v_clean, v_source
  )
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$function$;

ALTER FUNCTION public.propose_directory_change(uuid, text, jsonb, text, uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.propose_directory_change(uuid, text, jsonb, text, uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.propose_directory_change(uuid, text, jsonb, text, uuid) TO authenticated;

CREATE FUNCTION public.vote_directory_proposal(
  p_proposal_id  uuid,
  p_workspace_id uuid,
  p_vote         text,
  p_note         text DEFAULT NULL
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller      uuid := public.current_user_id();
  v_prop        public.venue_directory_proposal;
  v_note        text := nullif(btrim(coalesce(p_note, '')), '');
  v_confirms    integer;
  v_rejects     integer;
  v_entry       public.venue_directory;
  v_before      jsonb;
  v_after       jsonb;
  v_field_srcs  jsonb;
  v_key         text;
  v_new_name    text;
  v_new_city    text;
  v_search_key  text;
  v_applied_id  uuid := NULL;
  v_new_status  text;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_vote NOT IN ('confirm', 'reject') THEN
    RAISE EXCEPTION 'vote must be confirm or reject' USING ERRCODE = '22023';
  END IF;

  IF v_note IS NOT NULL AND char_length(v_note) > 300 THEN
    RAISE EXCEPTION 'note must be <= 300 chars' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.membership m
    JOIN public.workspace w ON w.id = m.workspace_id AND w.deleted_at IS NULL
    WHERE m.user_id = v_caller
      AND m.workspace_id = p_workspace_id
      AND m.level = 'workspace'
      AND m.accepted_at IS NOT NULL
      AND (m.expires_at IS NULL OR m.expires_at > now())
  ) THEN
    RAISE EXCEPTION 'active workspace membership required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_prop
  FROM public.venue_directory_proposal
  WHERE id = p_proposal_id
  FOR UPDATE;

  IF v_prop.id IS NULL THEN
    RAISE EXCEPTION 'proposal not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_prop.status <> 'pending' THEN
    RAISE EXCEPTION 'proposal is no longer pending' USING ERRCODE = '22023';
  END IF;

  IF v_prop.proposer_workspace_id = p_workspace_id THEN
    RAISE EXCEPTION 'proposing company cannot validate its own proposal' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.venue_directory_proposal_vote (proposal_id, workspace_id, voter_user_id, vote, note)
  VALUES (p_proposal_id, p_workspace_id, v_caller, p_vote, v_note)
  ON CONFLICT (proposal_id, workspace_id) DO UPDATE SET
    voter_user_id = EXCLUDED.voter_user_id,
    vote          = EXCLUDED.vote,
    note          = EXCLUDED.note,
    created_at    = now();

  SELECT
    count(*) FILTER (WHERE vote = 'confirm'),
    count(*) FILTER (WHERE vote = 'reject')
  INTO v_confirms, v_rejects
  FROM public.venue_directory_proposal_vote
  WHERE proposal_id = p_proposal_id;

  v_new_status := v_prop.status;

  -- Umbral (Marco 10-10): >= 2 compañías externas confirman -> se aplica con historial.
  IF v_confirms >= 2 THEN
    IF v_prop.kind = 'correction' THEN
      SELECT * INTO v_entry
      FROM public.venue_directory
      WHERE id = v_prop.directory_id
      FOR UPDATE;

      v_before := to_jsonb(v_entry);
      v_field_srcs := coalesce(v_entry.field_sources, '{}'::jsonb);
      FOR v_key IN SELECT jsonb_object_keys(v_prop.payload)
      LOOP
        v_field_srcs := v_field_srcs || jsonb_build_object(v_key, 'community');
      END LOOP;

      v_new_name := CASE WHEN v_prop.payload ? 'name' THEN coalesce(v_prop.payload->>'name', v_entry.name) ELSE v_entry.name END;
      v_new_city := CASE WHEN v_prop.payload ? 'city' THEN v_prop.payload->>'city' ELSE v_entry.city END;
      v_search_key := lower(btrim(regexp_replace(coalesce(v_new_name, '') || ' ' || coalesce(v_new_city, ''), '\s+', ' ', 'g')));

      UPDATE public.venue_directory
      SET name          = v_new_name,
          kind          = CASE WHEN v_prop.payload ? 'kind' THEN coalesce(v_prop.payload->>'kind', kind) ELSE kind END,
          designation   = CASE WHEN v_prop.payload ? 'designation' THEN v_prop.payload->>'designation' ELSE designation END,
          address       = CASE WHEN v_prop.payload ? 'address' THEN v_prop.payload->>'address' ELSE address END,
          postal_code   = CASE WHEN v_prop.payload ? 'postal_code' THEN v_prop.payload->>'postal_code' ELSE postal_code END,
          city          = v_new_city,
          region        = CASE WHEN v_prop.payload ? 'region' THEN v_prop.payload->>'region' ELSE region END,
          country       = CASE WHEN v_prop.payload ? 'country' THEN coalesce(v_prop.payload->>'country', country) ELSE country END,
          capacity      = CASE WHEN v_prop.payload ? 'capacity' THEN (v_prop.payload->>'capacity')::integer ELSE capacity END,
          website       = CASE WHEN v_prop.payload ? 'website' THEN v_prop.payload->>'website' ELSE website END,
          email         = CASE WHEN v_prop.payload ? 'email' THEN v_prop.payload->>'email' ELSE email END,
          phone         = CASE WHEN v_prop.payload ? 'phone' THEN v_prop.payload->>'phone' ELSE phone END,
          timezone      = CASE WHEN v_prop.payload ? 'timezone' THEN v_prop.payload->>'timezone' ELSE timezone END,
          search_key    = v_search_key,
          field_sources = v_field_srcs,
          last_seen_at  = now()
      WHERE id = v_prop.directory_id
      RETURNING * INTO v_entry;

      v_after := to_jsonb(v_entry);
      v_applied_id := v_entry.id;

      INSERT INTO public.venue_directory_revision (directory_id, proposal_id, action, before_data, after_data, applied_by)
      VALUES (v_entry.id, v_prop.id, 'correction', v_before, v_after, v_caller);
    ELSE
      v_new_name := v_prop.payload->>'name';
      v_new_city := v_prop.payload->>'city';
      v_search_key := lower(btrim(regexp_replace(coalesce(v_new_name, '') || ' ' || coalesce(v_new_city, ''), '\s+', ' ', 'g')));

      INSERT INTO public.venue_directory (
        source, source_id, name, kind, designation, address, postal_code,
        city, region, country, capacity, website, email, phone, timezone,
        search_key, sources
      ) VALUES (
        'community',
        'proposal:' || v_prop.id::text,
        v_new_name,
        coalesce(v_prop.payload->>'kind', 'other_stage'),
        v_prop.payload->>'designation',
        v_prop.payload->>'address',
        v_prop.payload->>'postal_code',
        v_new_city,
        v_prop.payload->>'region',
        v_prop.payload->>'country',
        (v_prop.payload->>'capacity')::integer,
        v_prop.payload->>'website',
        v_prop.payload->>'email',
        v_prop.payload->>'phone',
        v_prop.payload->>'timezone',
        v_search_key,
        jsonb_build_array(jsonb_build_object('source', 'community', 'source_id', 'proposal:' || v_prop.id::text))
      )
      RETURNING * INTO v_entry;

      v_applied_id := v_entry.id;

      INSERT INTO public.venue_directory_revision (directory_id, proposal_id, action, before_data, after_data, applied_by)
      VALUES (v_entry.id, v_prop.id, 'addition', NULL, to_jsonb(v_entry), v_caller);
    END IF;

    UPDATE public.venue_directory_proposal
    SET status               = 'applied',
        applied_directory_id = v_applied_id,
        applied_at           = now()
    WHERE id = p_proposal_id;
    v_new_status := 'applied';
  ELSIF v_rejects >= 2 THEN
    UPDATE public.venue_directory_proposal
    SET status = 'rejected'
    WHERE id = p_proposal_id;
    v_new_status := 'rejected';
  END IF;

  RETURN jsonb_build_object(
    'proposal_id', p_proposal_id,
    'status', v_new_status,
    'confirms', v_confirms,
    'rejects', v_rejects,
    'applied_directory_id', v_applied_id
  );
END;
$function$;

ALTER FUNCTION public.vote_directory_proposal(uuid, uuid, text, text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.vote_directory_proposal(uuid, uuid, text, text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.vote_directory_proposal(uuid, uuid, text, text) TO authenticated;

CREATE FUNCTION public.withdraw_directory_proposal(p_proposal_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller uuid := public.current_user_id();
  v_prop   public.venue_directory_proposal;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_prop
  FROM public.venue_directory_proposal
  WHERE id = p_proposal_id
  FOR UPDATE;

  IF v_prop.id IS NULL THEN
    RAISE EXCEPTION 'proposal not found' USING ERRCODE = 'P0002';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.membership m
    WHERE m.user_id = v_caller
      AND m.workspace_id = v_prop.proposer_workspace_id
      AND m.level = 'workspace'
      AND m.accepted_at IS NOT NULL
      AND (m.expires_at IS NULL OR m.expires_at > now())
  ) THEN
    RAISE EXCEPTION 'only proposing company can withdraw' USING ERRCODE = '42501';
  END IF;

  IF v_prop.status <> 'pending' THEN
    RAISE EXCEPTION 'proposal is no longer pending' USING ERRCODE = '22023';
  END IF;

  UPDATE public.venue_directory_proposal
  SET status = 'withdrawn'
  WHERE id = p_proposal_id;
END;
$function$;

ALTER FUNCTION public.withdraw_directory_proposal(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.withdraw_directory_proposal(uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.withdraw_directory_proposal(uuid) TO authenticated;
