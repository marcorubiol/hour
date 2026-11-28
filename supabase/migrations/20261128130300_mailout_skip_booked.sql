-- C8 del repaso del 28-11, revisión (ADR-267 § 4): «nunca se escribe a lo
-- confirmado» valía sólo al crear el borrador (`POST /api/mailout`). Un
-- borrador del lunes enviado el miércoles le llegaba a una sala que confirmó el
-- martes. Ahora lo mira también la base al poner en cola, como «no esta vez».
--
-- Qué cambia:
--   * `mailout_skip_reason` suma 'booked'.
--   * `private.conversation_booked(uuid)`: la conversación tiene un bolo firme
--     (confirmado, hecho, facturado, cobrado) de esta temporada: su última
--     función desde el inicio de la temporada de su espacio, o sin fecha. La
--     regla de `mailoutPickOut` ($lib/mailout-pick).
--   * `queue_mailout`: en un envío de difusión, esas destinatarias quedan
--     `skipped` con `booked`. La misma firma; cuerpo de partida, el vivo
--     (`pg_get_functiondef` de la base local, con todas las migraciones).
--
-- Según § 34: un valor de enum, una función de lectura y la redefinición de
-- una función. Puede ir antes que el Worker (el de ahora pinta el estado nuevo
-- con su clave de texto hasta que llegue el suyo).
--
-- Rollback: volver a correr `queue_mailout` desde su migración anterior y
-- DROP FUNCTION private.conversation_booked(uuid). El valor del enum se queda
-- (no se puede quitar sin rehacer el tipo; nada lo usa).

ALTER TYPE public.mailout_skip_reason ADD VALUE IF NOT EXISTS 'booked';

CREATE OR REPLACE FUNCTION private.conversation_booked(p_conversation_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.conversation c
    JOIN public.bolo b ON b.conversation_id = c.id AND b.workspace_id = c.workspace_id AND b.deleted_at IS NULL
    WHERE c.id = p_conversation_id
      AND b.status::text IN ('confirmed', 'done', 'invoiced', 'paid')
      AND coalesce((
            SELECT coalesce(max(pf.performed_at) FILTER (WHERE pf.status <> 'cancelled'), max(pf.performed_at))
            FROM public.performance pf
            WHERE pf.bolo_id = b.id AND pf.deleted_at IS NULL
          ), 'infinity'::date) >= private.workspace_season_start(c.workspace_id, current_date)
  );
$function$;

COMMENT ON FUNCTION private.conversation_booked(uuid) IS
  'ADR-267 (C8): la conversación tiene un bolo firme de esta temporada; la difusión no le llega (queue_mailout, skip_reason booked).';

REVOKE ALL ON FUNCTION private.conversation_booked(uuid) FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.queue_mailout(p_id uuid)
 RETURNS mailout
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
DECLARE
  v_m        public.mailout := private.mailout_for_caller(p_id, true);
  v_ws       public.workspace;
  v_domain   public.mail_domain;
  v_auddom   public.mail_domain;
  v_list     public.audience;
  v_reply    public.mail_account;
  v_from     extensions.citext;
  v_ready    integer;
  v_pros     boolean;
  v_subs     boolean;
  v_row      public.mailout;
BEGIN
  SELECT * INTO v_m FROM public.mailout WHERE id = v_m.id FOR UPDATE;
  IF v_m.status <> 'draft' THEN
    RAISE EXCEPTION 'only a draft can be queued' USING ERRCODE = '22023';
  END IF;
  IF v_m.subject IS NULL OR v_m.body IS NULL THEN
    RAISE EXCEPTION 'subject and body are required' USING ERRCODE = '22023';
  END IF;
  v_pros := EXISTS (SELECT 1 FROM public.mailout_recipient r
                    WHERE r.mailout_id = v_m.id AND r.conversation_id IS NOT NULL);
  IF v_m.kind = 'invitation' AND v_m.audience_id IS NULL AND NOT v_pros THEN
    RAISE EXCEPTION 'an invitation needs a list or professionals' USING ERRCODE = '22023';
  END IF;
  IF v_m.kind = 'outreach' OR v_pros THEN
    SELECT * INTO v_domain FROM public.mail_domain
    WHERE id = v_m.mail_domain_id AND workspace_id = v_m.workspace_id AND purpose = 'outreach';
    IF v_domain.id IS NULL OR v_domain.verified_at IS NULL THEN
      RAISE EXCEPTION 'the sending domain is not verified' USING ERRCODE = '22023';
    END IF;
  END IF;
  IF v_m.audience_id IS NOT NULL THEN
    SELECT * INTO v_list FROM public.audience WHERE id = v_m.audience_id;
    IF v_list.status = 'archived' THEN
      RAISE EXCEPTION 'this list is archived' USING ERRCODE = '22023';
    END IF;
    SELECT * INTO v_auddom FROM public.mail_domain
    WHERE id = v_m.audience_mail_domain_id AND workspace_id = v_m.workspace_id AND purpose = 'audience';
    IF v_auddom.id IS NULL OR v_auddom.verified_at IS NULL THEN
      RAISE EXCEPTION 'the audience sending domain is not verified' USING ERRCODE = '22023';
    END IF;
  END IF;
  SELECT * INTO v_ws FROM public.workspace WHERE id = v_m.workspace_id;

  -- Quien pone en cola tiene que ver cada conversación que recibe (y, en una
  -- invitación, editarla): la que se borró después, la privada de otra persona
  -- o la de un proyecto que no edita queda fuera (`unavailable`).
  UPDATE public.mailout_recipient r
  SET status = 'skipped', skip_reason = 'unavailable'
  WHERE r.mailout_id = v_m.id AND r.status = 'pending' AND r.conversation_id IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.conversation c
      WHERE c.id = r.conversation_id AND c.deleted_at IS NULL
        AND (c.private_to IS NULL OR c.private_to = auth.uid())
        AND (v_m.kind = 'outreach' OR public.has_permission(c.project_id, 'edit:conversation'))
    );

  -- «No esta vez» vigente (ADR-138 § 3): mientras dura, no recibe envíos.
  UPDATE public.mailout_recipient r
  SET status = 'skipped', skip_reason = 'not_now'
  WHERE r.mailout_id = v_m.id AND r.status = 'pending' AND r.conversation_id IS NOT NULL
    AND private.conversation_not_now(r.conversation_id);

  -- Un bolo firme de esta temporada (ADR-267, C8): la difusión no le llega a
  -- una sala confirmada, hecha, facturada o cobrada, aunque lo fuera después
  -- de crear el borrador. Las invitaciones sí (se invita a quien programa).
  UPDATE public.mailout_recipient r
  SET status = 'skipped', skip_reason = 'booked'
  WHERE v_m.kind = 'outreach'
    AND r.mailout_id = v_m.id AND r.status = 'pending' AND r.conversation_id IS NOT NULL
    AND private.conversation_booked(r.conversation_id);

  -- Los profesionales, como el envío: modo simulador, exclusión y base.
  IF v_ws.mailout_simulator_only AND EXISTS (
    SELECT 1 FROM public.mailout_recipient r
    WHERE r.mailout_id = v_m.id AND r.status = 'pending'
      AND r.address::text !~* '@simulator\.amazonses\.com$'
  ) THEN
    RAISE EXCEPTION 'this workspace only sends to the mail simulator' USING ERRCODE = '42501';
  END IF;

  UPDATE public.mailout_recipient r
  SET status = 'skipped', skip_reason = 'suppressed'
  WHERE r.mailout_id = v_m.id AND r.status = 'pending'
    AND EXISTS (SELECT 1 FROM public.mail_suppression s
                WHERE s.workspace_id = r.workspace_id AND s.address = r.address);

  UPDATE public.mailout_recipient r
  SET status = 'skipped', skip_reason = 'no_basis'
  WHERE r.mailout_id = v_m.id AND r.status = 'pending' AND r.conversation_id IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM public.mail_basis b
                    WHERE b.workspace_id = r.workspace_id AND b.address = r.address
                      AND b.withdrawn_at IS NULL);

  -- El público: las confirmadas de la lista ahora, sin importaciones en
  -- revisión. Una dirección que sale como profesional no lleva fila del
  -- público; si el profesional quedó fuera (sin base, «no esta vez», no
  -- disponible, duplicado), la suscripción sale por la suya: el
  -- consentimiento de la lista es independiente (plan § 2.3). La exclusión del
  -- espacio corta las dos.
  IF v_m.audience_id IS NOT NULL THEN
    INSERT INTO public.mailout_recipient (
      mailout_id, workspace_id, audience_subscription_id, address, display_name, address_kind,
      status, basis_kind, consent_event_id, mail_domain_id
    )
    SELECT v_m.id, v_m.workspace_id, s.id, s.address, s.name, 'subscriber',
           'pending', s.basis_kind, private.audience_basis_event(s.id), v_auddom.id
    FROM public.audience_subscription s
    LEFT JOIN public.audience_import i ON i.id = s.import_id
    WHERE s.audience_id = v_m.audience_id AND s.status = 'confirmed'
      AND (s.import_id IS NULL OR i.status = 'done')
      AND NOT EXISTS (SELECT 1 FROM public.mailout_recipient x
                      WHERE x.mailout_id = v_m.id AND x.address = s.address AND x.status <> 'skipped');

    IF v_ws.mailout_simulator_only AND EXISTS (
      SELECT 1 FROM public.mailout_recipient r
      WHERE r.mailout_id = v_m.id AND r.status = 'pending'
        AND r.address::text !~* '@simulator\.amazonses\.com$'
    ) THEN
      RAISE EXCEPTION 'this workspace only sends to the mail simulator' USING ERRCODE = '42501';
    END IF;

    UPDATE public.mailout_recipient r
    SET status = 'skipped', skip_reason = 'suppressed'
    WHERE r.mailout_id = v_m.id AND r.status = 'pending' AND r.audience_subscription_id IS NOT NULL
      AND EXISTS (SELECT 1 FROM public.mail_suppression s
                  WHERE s.workspace_id = r.workspace_id AND s.address = r.address);
  END IF;

  UPDATE public.mailout_recipient r
  SET status = 'queued', next_attempt_at = now(),
      basis_kind = CASE WHEN r.conversation_id IS NOT NULL
                        THEN (SELECT b.kind FROM public.mail_basis b
                              WHERE b.workspace_id = r.workspace_id AND b.address = r.address)
                        ELSE r.basis_kind END,
      mail_domain_id = CASE WHEN r.conversation_id IS NOT NULL THEN v_domain.id ELSE r.mail_domain_id END
  WHERE r.mailout_id = v_m.id AND r.status = 'pending';
  GET DIAGNOSTICS v_ready = ROW_COUNT;
  IF v_ready = 0 THEN
    RAISE EXCEPTION 'no recipient can receive this mailout' USING ERRCODE = '22023';
  END IF;
  v_pros := EXISTS (SELECT 1 FROM public.mailout_recipient r
                    WHERE r.mailout_id = v_m.id AND r.status = 'queued' AND r.conversation_id IS NOT NULL);
  v_subs := EXISTS (SELECT 1 FROM public.mailout_recipient r
                    WHERE r.mailout_id = v_m.id AND r.status = 'queued' AND r.audience_subscription_id IS NOT NULL);

  -- Respuestas: el buzón elegido si sigue activo; si no, el común del
  -- espacio; si no, el personal de quien envía; si no, el remitente.
  SELECT * INTO v_reply FROM public.mail_account a
  WHERE a.workspace_id = v_m.workspace_id AND a.status = 'active'
    AND (a.scope = 'workspace' OR a.owner_user_id = auth.uid())
  ORDER BY (a.id = v_m.reply_to_mail_account_id) DESC NULLS LAST, (a.scope = 'workspace') DESC, a.created_at
  LIMIT 1;
  -- El remitente del envío: el de la difusión si salen profesionales; si
  -- solo sale el público, el del dominio del público. Cada fila sale por el
  -- suyo (mailout_claim).
  v_from := CASE WHEN v_pros
                 THEN v_m.from_local_part || '@' || v_domain.domain::text
                 ELSE v_auddom.from_local_part || '@' || v_auddom.domain::text
            END::extensions.citext;

  UPDATE public.mailout
  SET status = CASE
        WHEN NOT v_ws.mailout_simulator_only
             AND ((v_pros AND v_domain.provider = 'ses' AND v_ws.mailout_reviewed_at IS NULL)
               OR (v_subs AND v_auddom.provider = 'ses' AND v_ws.invitation_reviewed_at IS NULL))
        THEN 'review' ELSE 'queued' END::public.mailout_status,
      from_address = v_from,
      reply_to_mail_account_id = v_reply.id,
      reply_to_address = coalesce(v_reply.address, v_from),
      queued_by = auth.uid(),
      queued_at = now()
  WHERE id = v_m.id
  RETURNING * INTO v_row;
  RETURN v_row;
END;
$function$;
