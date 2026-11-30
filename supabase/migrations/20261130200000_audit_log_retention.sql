-- La auditoría no guarda lo de las suites y caduca a los 90 días (ADR-316).
--
-- Hecho (30-11): `public.audit_log` ocupaba 196 MB de los 273 MB de la base
-- (plan Free, 500 MB) y ese día se agotó el presupuesto de Disk IO. Según
-- `pg_stats` (análisis del 21-11), el 94,7 % de las filas es del espacio
-- `playwright`, donde escriben las suites E2E y RLS, que corren contra
-- producción.
--
-- Decisión de Marco (30-11):
--   1. Los espacios de prueba no se auditan.
--   2. La auditoría caduca a los 90 días.
--
-- 1 · ESPACIOS EXENTOS: una lista privada, no una columna de `workspace`.
--   No auditar es una decisión de la plataforma, no del espacio: una columna
--   de `workspace` saldría por PostgREST y habría que blindarla para que un
--   owner no apague su propia auditoría. `private.audit_exempt_workspace` no
--   la ve la API (esquema `private`), no cambia los tipos y solo se escribe
--   con una migración o a mano con la clave de la base.
--   Entran, con evidencia de las suites (`apps/web/tests`):
--     · `playwright`: el espacio del usuario del E2E y de RLS; el 94,7 %.
--     · `950352b3`: el espacio propio de `external@hour.test`, el invitado
--       de las suites, que escriben en él (etiquetas, ajustes).
--   No entran `muk-cia`, `marco-rubiol`, `testing` ni `demo` (de la cuenta
--   de Marco; ninguna suite escribe en él).
--
-- 2 · EL FILTRO: un trigger BEFORE INSERT en la propia `audit_log`.
--   La escriben tres funciones (`write_audit`, `write_audit_conversation_event`
--   y `private.audit_membership_facet`). Un solo punto en la tabla cubre las
--   tres y las que vengan, sin redefinir ninguna (ninguna firma cambia). Una
--   fila de un espacio exento se descarta (RETURN NULL); el resto, igual que
--   antes. Las filas sin espacio (borrados en cascada) siguen entrando y
--   caducan como todas.
--
-- 3 · LA CADUCIDAD: `audit_log_purge_expired(p_limit)`, solo service_role.
--   Borra hasta `p_limit` filas de más de 90 días, las más viejas primero, y
--   devuelve cuántas. La llama el cron del Worker una vez al día, en la
--   pasada de las 03:10 UTC, como `audience_purge_pending` (ADR-175): el
--   proyecto no usa pg_cron y Workers Free no admite más crons. `id` es UUID
--   v7 (los 48 primeros bits son el instante en ms), así que el corte se busca
--   por la clave primaria (`id < cota`) sin índice nuevo en `created_at`;
--   `created_at < corte` queda como guarda.
--
-- LA PURGA DE LO QUE YA HAY NO VA AQUÍ: `build/runbooks/audit-log-purge-20261130.sql`,
-- por lotes y a mano tras la copia, con su VACUUM FULL.
--
-- ADITIVA: nadie lee `audit_log` en la app (ni API ni pantallas), y ninguna
-- función de la base la lee ya (el relleno de `bolo.confirmed_at`, ADR del
-- 05-11, fue de una vez). Rollback: `build/runbooks/rollback-20261130-audit-log-retention.sql`.

-- ── 1 · espacios exentos ────────────────────────────────────────────────
CREATE TABLE private.audit_exempt_workspace (
  workspace_id uuid PRIMARY KEY REFERENCES public.workspace(id) ON DELETE CASCADE,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE private.audit_exempt_workspace ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.audit_exempt_workspace FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.audit_exempt_workspace FROM PUBLIC, anon, authenticated;

COMMENT ON TABLE private.audit_exempt_workspace IS
  'ADR-316: espacios de prueba cuyas filas no entran en audit_log. Sin políticas: solo la leen las funciones SECURITY DEFINER.';

-- Por slug el de las suites (existe con ese nombre en cada base) y por id el
-- de external@hour.test (su slug es aleatorio; en otra base no existe y no
-- entra nada).
INSERT INTO private.audit_exempt_workspace (workspace_id, reason)
SELECT w.id,
       CASE WHEN w.slug = 'playwright' THEN 'suites E2E y RLS'
            ELSE 'espacio propio de external@hour.test (suites)' END
FROM public.workspace w
WHERE w.slug = 'playwright'
   OR w.id = '019f80d2-8451-734a-94bb-1e71118e1e14'
ON CONFLICT DO NOTHING;

-- ── 2 · el filtro ───────────────────────────────────────────────────────
CREATE FUNCTION private.audit_log_skip_exempt()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM private.audit_exempt_workspace e WHERE e.workspace_id = NEW.workspace_id) THEN
    RETURN NULL;
  END IF;
  RETURN NEW;
END;
$$;
ALTER FUNCTION private.audit_log_skip_exempt() OWNER TO postgres;
REVOKE ALL ON FUNCTION private.audit_log_skip_exempt() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER audit_log_skip_exempt
  BEFORE INSERT ON public.audit_log
  FOR EACH ROW
  WHEN (NEW.workspace_id IS NOT NULL)
  EXECUTE FUNCTION private.audit_log_skip_exempt();

-- ── 3 · la caducidad ────────────────────────────────────────────────────
CREATE FUNCTION public.audit_log_purge_expired(p_limit integer DEFAULT 5000)
RETURNS integer
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_cutoff timestamptz := now() - interval '90 days';
  -- El UUID v7 más bajo del instante del corte: 48 bits de ms y el resto a 0.
  v_bound  uuid := (lpad(to_hex(floor(extract(epoch FROM v_cutoff) * 1000)::bigint), 12, '0')
                    || '00000000000000000000')::uuid;
  v_n      integer;
BEGIN
  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 50000 THEN
    RAISE EXCEPTION 'p_limit must be between 1 and 50000' USING ERRCODE = '22023';
  END IF;
  DELETE FROM public.audit_log
  WHERE id IN (
    SELECT a.id FROM public.audit_log a
    WHERE a.id < v_bound AND a.created_at < v_cutoff
    ORDER BY a.id
    LIMIT p_limit
  );
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END;
$$;
ALTER FUNCTION public.audit_log_purge_expired(integer) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.audit_log_purge_expired(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.audit_log_purge_expired(integer) TO service_role;

COMMENT ON FUNCTION public.audit_log_purge_expired(integer) IS
  'ADR-316: borra hasta p_limit filas de audit_log de más de 90 días, las más viejas primero. Solo service_role (cron diario del Worker).';

