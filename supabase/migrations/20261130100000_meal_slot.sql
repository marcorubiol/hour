-- Dónde hemos quedado para comer es una parada más de la escaleta (ADR-308).
--
-- Decisión de Marco (30-11): la comida o la cena acordada no es un concepto
-- aparte, es un momento de la escaleta (`schedule_slot`, ADR-090) de tipo
-- comida, que apunta a un sitio: un sitio de la compañía (`company_place`,
-- ADR-276) o una dirección suelta.
--
-- EL TIPO NO PIDE MIGRACIÓN. `schedule_slot.kind` es texto con forma de
-- identificador (ADR-090: «adiós al enum»), como `doors` y `curfew`
-- (ADR-146). Los dos de comer son `lunch` (comida) y `dinner` (cena); la
-- pantalla los nombra en su idioma. Lo que falta es EL SITIO:
--
--   · `place_id` → `company_place` ON DELETE SET NULL: un sitio de la
--     compañía. Uno de una búsqueda («Comer») entra como sitio `visited`,
--     el que luego pregunta «¿Os gustó?»; de Google solo su id (sus
--     términos), así que el nombre se pide al mostrarlo.
--   · `address`: una dirección suelta, escrita a mano.
--   Como mucho uno de los dos. Cualquier momento podría llevarlo; la
--   pantalla solo lo ofrece en los de comer.
--
-- QUIÉN LO VE Y QUIÉN LO ESCRIBE: lo de la escaleta, sin cambios. Se lee con
-- `read:performance` sobre el padre (`schedule_slot_select`) y se escribe
-- solo por el doc colaborativo (la escaleta manda en el doc, ADR-090 P2),
-- que el Durable Object materializa con `replace_schedule_slots_for_user`
-- (puerta `edit:performance`). El nombre del sitio sigue la RLS de
-- `company_place` (miembros internos): un invitado de bolo ve «Cena 21h» y
-- no el sitio de la compañía. La tabla no tiene grants por columna (el
-- SELECT es de tabla), así que las dos columnas nuevas se leen sin más.
--
-- `private.replace_schedule_slots` (el cuerpo común de la materialización)
-- se redefine con LA MISMA FIRMA, copiada de la base viva con
-- `pg_get_functiondef`: lleva `place_id` y `address` del doc a la fila. Un
-- sitio que no existe o es de otro espacio (borrado entre medias, o un doc
-- con basura) se queda en NULL en vez de tumbar la materialización entera, y
-- una dirección mal formada igual. Si el doc no trae la clave (un Durable
-- Object anterior a este cambio), la fila conserva lo que tenía.
--
-- ADITIVA: no quita ni renombra nada que el Worker desplegado lea o escriba.
-- Orden de despliegue: esta migración → Worker `hour-collab` → Worker
-- `hour-web`.
--
-- ROLLBACK (ningún dato que perder salvo los sitios de las comidas; los
-- momentos se quedan, con su hora y su tipo):
--   1. Volver a crear `private.replace_schedule_slots` con el cuerpo de
--      `20261010220000_schedule_slot_live.sql` § 4 (CREATE OR REPLACE, misma
--      firma; sus REVOKE se conservan).
--   2. ALTER TABLE public.schedule_slot
--        DROP CONSTRAINT schedule_slot_one_place,
--        DROP COLUMN place_id,
--        DROP COLUMN address;
--      (el índice `schedule_slot_place_id_idx` cae con la columna).
--   El Worker `hour-collab` nuevo con la base vieja manda dos claves de más
--   en el jsonb, que la función vieja ignora: se puede revertir la base
--   antes que el Worker.

-- ── 1 · el sitio del momento ──────────────────────────────────────────────
ALTER TABLE public.schedule_slot
  ADD COLUMN place_id uuid REFERENCES public.company_place(id) ON DELETE SET NULL,
  ADD COLUMN address  text,
  ADD CONSTRAINT schedule_slot_address_format
    CHECK (address IS NULL OR (length(btrim(address)) BETWEEN 1 AND 300 AND position(E'\n' IN address) = 0)),
  ADD CONSTRAINT schedule_slot_one_place
    CHECK (num_nonnulls(place_id, address) <= 1);

CREATE INDEX schedule_slot_place_id_idx ON public.schedule_slot (place_id) WHERE place_id IS NOT NULL;

COMMENT ON COLUMN public.schedule_slot.kind IS
  'Optional machine kind (icons, road sheet role matrix). Legacy timeslots: load_in, soundcheck, start, loadout, wrap; named moments: doors, curfew (ADR-146); meals: lunch, dinner (ADR-308). A slot with a kind and no label is named from its kind.';
COMMENT ON COLUMN public.schedule_slot.place_id IS
  'ADR-308: where a moment happens, as a company place (the agreed meal: «Cena 21h · Le Bibent»). At most one of place_id and address. Its name follows company_place RLS.';
COMMENT ON COLUMN public.schedule_slot.address IS
  'ADR-308: where a moment happens, as a loose address typed by hand. At most one of place_id and address.';

-- ── 2 · la materialización lleva el sitio ─────────────────────────────────
-- Firma copiada de la base viva: (p_user_id uuid, p_target_table text,
-- p_target_id uuid, p_slots jsonb) RETURNS SETOF schedule_slot. El cuerpo
-- es el de `20261010220000` § 4 con el sitio añadido (marcado «ADR-308»).
CREATE OR REPLACE FUNCTION private.replace_schedule_slots(p_user_id uuid, p_target_table text, p_target_id uuid, p_slots jsonb)
 RETURNS SETOF schedule_slot
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_parent record;
  v_item   jsonb;
  v_ord    integer;
  v_id     uuid;
  v_ids    uuid[] := '{}';
  -- ADR-308: el sitio de este momento, ya comprobado, y si el doc lo dice.
  v_has_place boolean;
  v_place     uuid;
  v_address   text;
BEGIN
  SELECT * INTO v_parent
  FROM private.schedule_slot_parent_for(p_user_id, p_target_table, p_target_id);

  IF p_slots IS NULL OR jsonb_typeof(p_slots) <> 'array' THEN
    RAISE EXCEPTION 'slots must be a JSON array' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(p_slots) > 200 THEN
    RAISE EXCEPTION 'too many slots (max 200)' USING ERRCODE = '22023';
  END IF;

  -- Ids explícitos: sin repetidos, y ninguno de otra escaleta.
  SELECT coalesce(array_agg((e->>'id')::uuid), '{}') INTO v_ids
  FROM jsonb_array_elements(p_slots) e
  WHERE nullif(e->>'id', '') IS NOT NULL;

  IF cardinality(v_ids) <> (SELECT count(DISTINCT x) FROM unnest(v_ids) x) THEN
    RAISE EXCEPTION 'duplicate slot id' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.schedule_slot s
    WHERE s.id = ANY (v_ids)
      AND NOT ((p_target_table = 'performance' AND s.performance_id IS NOT DISTINCT FROM p_target_id)
            OR (p_target_table = 'date' AND s.date_id IS NOT DISTINCT FROM p_target_id))
  ) THEN
    RAISE EXCEPTION 'slot belongs to another running order' USING ERRCODE = '22023';
  END IF;

  -- Bajas.
  DELETE FROM public.schedule_slot s
  WHERE ((p_target_table = 'performance' AND s.performance_id = p_target_id)
      OR (p_target_table = 'date' AND s.date_id = p_target_id))
    AND NOT (s.id = ANY (v_ids));

  -- Altas y cambios, en orden. Las UNIQUE de `sort` son diferidas.
  FOR v_item, v_ord IN
    SELECT e, o FROM jsonb_array_elements(p_slots) WITH ORDINALITY AS t(e, o)
  LOOP
    IF jsonb_typeof(v_item) <> 'object' THEN
      RAISE EXCEPTION 'each slot must be an object' USING ERRCODE = '22023';
    END IF;
    IF nullif(v_item->>'at', '') IS NULL THEN
      RAISE EXCEPTION 'slot % has no at', v_ord USING ERRCODE = '22023';
    END IF;

    v_id := coalesce(nullif(v_item->>'id', '')::uuid, public.uuid_generate_v7());

    -- ADR-308: el sitio. Uno que no existe o es de otro espacio, NULL (no
    -- tumba la escaleta entera); una dirección mal formada, igual; los dos a
    -- la vez, gana el sitio de la compañía.
    v_has_place := v_item ? 'place_id' OR v_item ? 'address';
    v_place := NULL;
    v_address := NULL;
    IF coalesce(v_item->>'place_id', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      SELECT cp.id INTO v_place
      FROM public.company_place cp
      WHERE cp.id = (v_item->>'place_id')::uuid AND cp.workspace_id = v_parent.workspace_id;
    END IF;
    IF v_place IS NULL THEN
      v_address := nullif(btrim(coalesce(v_item->>'address', '')), '');
      IF v_address IS NOT NULL AND (length(v_address) > 300 OR position(E'\n' IN v_address) > 0) THEN
        v_address := NULL;
      END IF;
    END IF;

    INSERT INTO public.schedule_slot AS s (
      id, workspace_id, project_id, performance_id, date_id,
      label, kind, at, ends_at, sort, notes, created_by, place_id, address
    ) VALUES (
      v_id, v_parent.workspace_id, v_parent.project_id,
      CASE WHEN p_target_table = 'performance' THEN p_target_id END,
      CASE WHEN p_target_table = 'date' THEN p_target_id END,
      nullif(btrim(coalesce(v_item->>'label', '')), ''),
      nullif(btrim(coalesce(v_item->>'kind', '')), ''),
      (v_item->>'at')::timestamptz,
      nullif(v_item->>'ends_at', '')::timestamptz,
      v_ord,
      nullif(btrim(coalesce(v_item->>'notes', '')), ''),
      p_user_id,
      v_place,
      v_address
    )
    ON CONFLICT (id) DO UPDATE SET
      label    = EXCLUDED.label,
      kind     = EXCLUDED.kind,
      at       = EXCLUDED.at,
      ends_at  = EXCLUDED.ends_at,
      sort     = EXCLUDED.sort,
      notes    = EXCLUDED.notes,
      -- Sin la clave en el doc (un Durable Object de antes), lo que había.
      place_id = CASE WHEN v_has_place THEN EXCLUDED.place_id ELSE s.place_id END,
      address  = CASE WHEN v_has_place THEN EXCLUDED.address ELSE s.address END
    -- Solo si cambió algo: el doc se materializa a menudo y el audit_log no
    -- debe llenarse de no-cambios.
    WHERE (s.label, s.kind, s.at, s.ends_at, s.sort, s.notes)
          IS DISTINCT FROM
          (EXCLUDED.label, EXCLUDED.kind, EXCLUDED.at, EXCLUDED.ends_at, EXCLUDED.sort, EXCLUDED.notes)
       OR (v_has_place AND (s.place_id, s.address) IS DISTINCT FROM (EXCLUDED.place_id, EXCLUDED.address));
  END LOOP;

  RETURN QUERY
  SELECT * FROM public.schedule_slot
  WHERE (p_target_table = 'performance' AND performance_id = p_target_id)
     OR (p_target_table = 'date' AND date_id = p_target_id)
  ORDER BY sort;
END;
$function$;
