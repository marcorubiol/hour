-- Purga única de `audit_log` (ADR-316), a mano y por lotes.
--
-- CUÁNDO: después del gate de 20261130200000_audit_log_retention (backup,
-- plan, apply). Necesita `private.audit_exempt_workspace`, y con el trigger
-- ya puesto las suites no vuelven a llenar la tabla mientras se purga.
--
-- CÓMO: con psql, fuera de una transacción (el bloque hace COMMIT por lote;
-- el editor SQL de Supabase lo envuelve todo en una y fallaría):
--
--   psql "$SUPABASE_DB_URL" --no-psqlrc -v ON_ERROR_STOP=1 -f build/runbooks/audit-log-purge-20261130.sql
--
-- QUÉ BORRA: las filas de los espacios exentos (`playwright` y el de
-- external@hour.test) y las de más de 90 días de cualquier espacio. Lo
-- demás se queda.
--
-- POR QUÉ ASÍ: una sola pasada por la clave primaria (UUID v7, en orden de
-- llegada) en ventanas de 5.000 filas, cada una en su transacción y con una
-- pausa entre ventanas. Así el heap se lee una vez: borrar «5.000 de
-- playwright» con LIMIT volvería a pasar en cada lote por las filas ya
-- borradas. Unas 30 ventanas para ~150.000 filas; con 5 s de pausa, unos
-- 3 minutos más lo que tarde cada lote. Si el Disk IO vuelve a ir justo, subir
-- la pausa: se puede cortar (Ctrl-C) y relanzar cuando sea, lo hecho queda.
--
-- CUÁNTO LIBERA (estimación de `pg_stats`, análisis del 21-11; el recuento
-- exacto se pasó de tiempo el 30-11 con el Disk IO agotado):
--   · total 140.380 a 150.979 filas, 196 MB (169 MB de heap, 27 de índices).
--   · `playwright` 94,7 % y `950352b3` 0,08 %: unas 143.000 filas.
--   · de lo demás (~6.600 filas), lo de antes del 01-09 también sale.
--   → quedan menos de 6.600 filas, unos 6 a 8 MB: se liberan ~188 MB.
--   El recuento exacto, si se quiere antes (solo lectura, recorre el índice
--   de espacio), es la consulta comentada al final.
--
-- DESPUÉS, VACUUM FULL: un DELETE no devuelve espacio al disco; un VACUUM
-- normal lo deja libre dentro de la tabla, pero las filas que quedan están
-- repartidas por todo el fichero y apenas encoge. El tamaño que cuenta el
-- plan Free (pg_database_size) solo baja reescribiendo la tabla. Con ~7 MB
-- vivos tarda segundos, pero bloquea la tabla entera mientras: las escrituras
-- auditadas esperan. Hacerlo a una hora tranquila, justo tras la purga.

\timing on
SET statement_timeout = '120s';

DO $$
DECLARE
  v_cutoff  timestamptz := now() - interval '90 days';
  v_pause   double precision := 5;        -- segundos entre ventanas
  v_window  integer := 5000;              -- filas por ventana
  v_last    uuid := '00000000-0000-0000-0000-000000000000';
  v_ids     uuid[];
  v_n       integer;
  v_total   bigint := 0;
  v_batches integer := 0;
BEGIN
  LOOP
    SELECT array_agg(id ORDER BY id) INTO v_ids
    FROM (
      SELECT id FROM public.audit_log WHERE id > v_last ORDER BY id LIMIT v_window
    ) w;
    EXIT WHEN v_ids IS NULL;
    v_last := v_ids[array_length(v_ids, 1)];

    DELETE FROM public.audit_log a
    WHERE a.id = ANY (v_ids)
      AND (
        a.workspace_id IN (SELECT e.workspace_id FROM private.audit_exempt_workspace e)
        OR a.created_at < v_cutoff
      );
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_total := v_total + v_n;
    v_batches := v_batches + 1;
    RAISE NOTICE 'ventana %: % borradas (% en total), hasta id %', v_batches, v_n, v_total, v_last;
    COMMIT;
    PERFORM pg_sleep(v_pause);
  END LOOP;
  RAISE NOTICE 'hecho: % filas borradas en % ventanas', v_total, v_batches;
END;
$$;

-- Devolver el espacio y rehacer las estadísticas.
SET statement_timeout = 0;
VACUUM (FULL, ANALYZE, VERBOSE) public.audit_log;

SELECT pg_size_pretty(pg_total_relation_size('public.audit_log')) AS audit_log,
       pg_size_pretty(pg_database_size(current_database())) AS base;

-- Recuento exacto previo (solo lectura; opcional, quitar el comentario):
-- SELECT coalesce(w.slug, '(sin espacio)') AS espacio, count(*) AS filas,
--        count(*) FILTER (WHERE a.created_at < now() - interval '90 days') AS de_mas_de_90_dias
-- FROM public.audit_log a LEFT JOIN public.workspace w ON w.id = a.workspace_id
-- GROUP BY 1 ORDER BY 2 DESC;
