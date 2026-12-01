-- Pin important messages in internal threads (Task 196, Marco 2026-12-01).
-- Any participant who can read the thread can pin/unpin a live message so it
-- surfaces as «Información importante» at the top of the Open Ficha and the
-- thread, replacing separate private-note boxes.

ALTER TABLE public.message
  ADD COLUMN IF NOT EXISTS pinned_at timestamptz,
  ADD COLUMN IF NOT EXISTS pinned_by uuid REFERENCES public.user_profile (user_id) ON DELETE SET NULL;

COMMENT ON COLUMN public.message.pinned_at IS
  'When this message was pinned as important info for its thread/ficha (NULL = not pinned).';
COMMENT ON COLUMN public.message.pinned_by IS
  'User who pinned the message (SET NULL if their login is later deleted).';

CREATE INDEX IF NOT EXISTS message_thread_pinned_idx
  ON public.message (thread_id, pinned_at DESC)
  WHERE deleted_at IS NULL AND pinned_at IS NOT NULL;

CREATE OR REPLACE FUNCTION public.pin_message(p_message_id uuid, p_pinned boolean)
RETURNS public.message
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_caller uuid := public.current_user_id();
  v_row    public.message;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  IF p_pinned IS NULL THEN
    RAISE EXCEPTION 'p_pinned is required' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_row
  FROM public.message
  WHERE id = p_message_id
    AND deleted_at IS NULL
    AND system IS NULL
  FOR UPDATE;

  IF v_row.id IS NULL
     OR NOT private.can_read_thread(v_row.thread_id, v_caller) THEN
    RAISE EXCEPTION 'message % not found', p_message_id USING ERRCODE = '42501';
  END IF;

  UPDATE public.message
  SET pinned_at = CASE WHEN p_pinned THEN now() ELSE NULL END,
      pinned_by = CASE WHEN p_pinned THEN v_caller ELSE NULL END
  WHERE id = v_row.id
    AND deleted_at IS NULL
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

COMMENT ON FUNCTION public.pin_message(uuid, boolean) IS
  'Pin or unpin a live message in a thread the caller can read (Task 196).';

REVOKE ALL ON FUNCTION public.pin_message(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pin_message(uuid, boolean) TO authenticated;
