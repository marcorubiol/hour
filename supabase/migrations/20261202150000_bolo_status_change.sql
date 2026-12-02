-- Historial de cambios de estado de bolos (ADR-133):
--   1. Tabla `public.bolo_status_change` que registra cada transición real de
--      `bolo.status` (from_status -> to_status) con `changed_by` y `changed_at`.
--   2. Trigger `AFTER UPDATE OF status ON public.bolo` (SECURITY DEFINER, usando
--      `public.current_user_id()`) que inserta la fila automáticamente cuando
--      cambia el estado de un bolo vivo.
--   3. RLS FORCE: lectura gateada por `accessible_project_ids('read:money')`
--      (InitPlan, igual que `bolo_select`); sin escritura directa para
--      `authenticated` ni `anon` (solo el trigger escribe).
--
-- Aditiva (gate § 34). Rollback: build/runbooks/rollback-20261202150000-bolo-status-change.sql.

CREATE TABLE public.bolo_status_change (
  id           uuid PRIMARY KEY DEFAULT uuid_generate_v7(),
  workspace_id uuid NOT NULL REFERENCES public.workspace(id) ON DELETE CASCADE,
  project_id   uuid NOT NULL REFERENCES public.project(id) ON DELETE CASCADE,
  bolo_id      uuid NOT NULL REFERENCES public.bolo(id) ON DELETE CASCADE,
  from_status  public.performance_status NOT NULL,
  to_status    public.performance_status NOT NULL,
  changed_by   uuid REFERENCES public.user_profile(user_id) ON DELETE SET NULL,
  changed_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT bolo_status_change_diff CHECK (from_status IS DISTINCT FROM to_status)
);

COMMENT ON TABLE public.bolo_status_change IS
  'ADR-133: transiciones de estado de un bolo (proposed/hold/confirmed/cancelled), escritas solo por trigger. Alimenta «Ha cambiado» en Hoy y la historia de la ficha del bolo.';

CREATE INDEX bolo_status_change_ws_at_idx
  ON public.bolo_status_change (workspace_id, changed_at DESC);

CREATE INDEX bolo_status_change_bolo_at_idx
  ON public.bolo_status_change (bolo_id, changed_at DESC);

CREATE INDEX bolo_status_change_project_at_idx
  ON public.bolo_status_change (project_id, changed_at DESC);

ALTER TABLE public.bolo_status_change ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bolo_status_change FORCE ROW LEVEL SECURITY;

CREATE POLICY bolo_status_change_select ON public.bolo_status_change
  FOR SELECT TO authenticated
  USING (
    project_id = ANY ((SELECT public.accessible_project_ids('read:money'))::uuid[])
  );

REVOKE ALL ON TABLE public.bolo_status_change FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.bolo_status_change TO authenticated;

CREATE FUNCTION private.record_bolo_status_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  IF NEW.deleted_at IS NULL AND OLD.status IS DISTINCT FROM NEW.status THEN
    INSERT INTO public.bolo_status_change (
      workspace_id, project_id, bolo_id, from_status, to_status, changed_by, changed_at
    ) VALUES (
      NEW.workspace_id, NEW.project_id, NEW.id, OLD.status, NEW.status, public.current_user_id(), now()
    );
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.record_bolo_status_change() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER bolo_record_status_change
  AFTER UPDATE OF status ON public.bolo
  FOR EACH ROW
  WHEN (OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION private.record_bolo_status_change();
