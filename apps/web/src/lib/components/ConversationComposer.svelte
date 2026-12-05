<script module lang="ts">
  import type { ChannelId } from '$lib/channels';
  /** Adónde va lo que se escribe al pie de una conversación: un canal hacia fuera, el equipo o apuntarlo. */
  export type ComposerTarget = ChannelId | 'team' | 'log';

  type Drafts = Record<ComposerTarget, string>;
  interface Unsent {
    drafts: Drafts;
    /** El asunto tocado a mano, y para qué correo. */
    subject: { for: string; text: string } | null;
    /** Abierto como correo. */
    full: boolean;
  }
  /**
   * Lo escrito a medias, por conversación, mientras dure la pestaña: cambiar
   * de conversación en la lista no lo pierde, y una nota a medias vuelve a
   * abrir en nota (ADR-177 § 6). En memoria y nada más: un borrador no es un
   * dato del espacio. Es de quien lo escribió: con otra sesión se vacía.
   */
  const unsent = new Map<string, Unsent>();
  let unsentOwner = '';

  /** Lo de quien mira; si ha cambiado (cerró sesión y entró otro), nada. */
  function unsentFor(convId: string, who: string): Unsent | undefined {
    if (who !== unsentOwner) {
      unsent.clear();
      unsentOwner = who;
    }
    return unsent.get(convId);
  }

  /**
   * Salió: ese destino ya no está a medias. Desde el `onSuccess`, que llega
   * aunque el campo ya no esté (se cambió de conversación con el envío en
   * curso): lo enviado no puede volver como borrador y salir dos veces.
   */
  function forgetUnsent(convId: string, target: ComposerTarget) {
    const u = unsent.get(convId);
    if (!u) return;
    u.drafts[target] = '';
    if (target === 'mail') {
      u.subject = null;
      u.full = false;
    }
    if (!u.drafts.mail.trim() && !u.drafts.team.trim() && !u.drafts.log.trim()) unsent.delete(convId);
  }
</script>

<script lang="ts">
  /**
   * El campo de escribir de una conversación (punto 110): uno solo, con tres
   * destinos, que funde «Escribir correo», el compositor del hilo del equipo
   * y «Apuntar llamada».
   *  - «Correo a <contacto principal>», el de por defecto (Marco, 2026-11-02):
   *    un correo es un borrador con asunto y firma que sale por un buzón
   *    conectado (ADR-099, ADR-100), así que Intro hace salto de línea y
   *    ⌘/Ctrl+Intro envía. Responde al último correo de fuera con su asunto;
   *    «Abrir como correo» lo despliega entero (de, para, asunto, materiales,
   *    textos guardados, firma).
   *  - «Nota del equipo»: un mensaje del hilo del equipo (ADR-106), que se ve
   *    intercalado en el hilo. Intro envía, como en un grupo.
   *  - «Apuntar llamada»: un `conversation_event` que no se manda a nadie
   *    (ADR-098), con su tipo y su día.
   * Los destinos hacia fuera son los canales conectados (`$lib/channels`,
   * ADR-184): hoy, el correo. A la derecha, lo que se queda en casa.
   * Quién lo lee se dice antes de escribir (ADR-177 § 6): cada destino cambia
   * el color, la frase de encima y el verbo del botón, que nunca es «Enviar» a
   * secas. Al abrir sale el destino de esta conversación, no el último que se
   * usó en otra: correo, o lo que se dejó a medias. Sin buzón que envíe (o sin
   * email del contacto) lo dice y cae al siguiente, la nota, mientras no se
   * haya elegido otro a mano.
   */
  import { tick, untrack } from 'svelte';
  import { createMutation, createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { fetchJSON, mutateJSON } from '$lib/api';
  import { refreshAfterWrite } from '$lib/query-refresh';
  import { LOCALE_TAG, t, voiceHere, type Locale } from '$lib/i18n';
  /* The voice of where this sits: its record's space, or the screen's (tarea 142). */
  const voice = voiceHere();
  import Button from '$lib/components/Button.svelte';
  import Field from '$lib/components/Field.svelte';
  import Input from '$lib/components/Input.svelte';
  import Menu from '$lib/components/Menu.svelte';
  import Select from '$lib/components/Select.svelte';
  import { addToast } from '$lib/components/Toast.svelte';
  import { messageFailed } from '$lib/components/MessageItem.svelte';
  import { EVENT_BODY_MAX, eventKindLabel, type ConversationEventCreate, type ConversationEventItem } from '$lib/conversation';
  import ContactLogFields from '$lib/components/ContactLogFields.svelte';
  import { callInFuture, contactEvent, freshContactLog, hasWho, type ContactLog } from '$lib/call-log';
  import { MAIL_BODY_MAX, insertBlock, materialLine, replySubject, type MailAccountsResponse } from '$lib/mail';
  import { kindLabel, type MaterialItem } from '$lib/material';
  import { sortTexts, workspaceTextsQueryOptions, type WorkspaceText } from '$lib/workspace-texts';
  import { safeHref } from '$lib/utils/safe-url';
  import { MESSAGE_MAX, audienceLine, type MessageCreate, type ThreadAudience } from '$lib/threads';
  import { messageAppName, senderName } from '$lib/conversation-thread';
  import { localeDayMonth } from '$lib/datetime';
  import { session } from '$lib/session.svelte';
  import { CHANNELS } from '$lib/channels';
  import ThreadIcon, { type ThreadIconName } from '$lib/components/ThreadIcon.svelte';

  interface Props {
    conversation: { id: string; workspace_id: string; line_id: string | null; can_edit: boolean };
    workspaceSlug: string;
    /** A quién sale un correo: el contacto principal (`mail_send_authorize`). */
    recipient: { full_name: string; email: string } | null;
    /** Quién no lee una nota: sus contactos, o la organización sin ellos. */
    outsiders: string[];
    /** Los buzones del espacio; undefined mientras se leen. */
    mail: MailAccountsResponse | undefined;
    /** El correo al que se responde: el último de fuera, o el que se eligió con «Responder». */
    replyTo: ConversationEventItem | null;
    locale: Locale;
    /** Ya salió: el dueño recarga lo suyo y baja al final del hilo. */
    onsent: (target: ComposerTarget) => void;
  }

  let {
    conversation: conv,
    workspaceSlug,
    recipient,
    outsiders,
    mail,
    replyTo,
    locale,
    onsent,
  }: Props = $props();

  const queryClient = useQueryClient();
  // Página y vistazo pueden dibujar la misma ficha: ids propios de esta.
  const uid = $props.id();
  const ids = { body: `${uid}-body`, subject: `${uid}-subject`, from: `${uid}-from`, to: `${uid}-to`, hint: `${uid}-hint`, reads: `${uid}-reads` };

  /**
   * Un borrador por destino: lo escrito para el equipo no se vuelve cuerpo de
   * un correo al cambiar de destino (ni al pulsar «Responder»).
   */
  // El dueño dibuja uno por conversación (`{#key}`): se lee al nacer.
  const convId = untrack(() => conv.id);
  const saved = unsentFor(convId, session.user?.sub ?? '');
  let drafts = $state<Drafts>({ mail: '', team: '', log: '', ...saved?.drafts });
  $effect(() => {
    if (drafts.mail.trim() || drafts.team.trim() || drafts.log.trim())
      unsent.set(convId, { drafts: { ...drafts }, subject: subjectEdit, full });
    else unsent.delete(convId);
  });
  /** El de esta conversación: sin permiso, el equipo; si quedó algo a medias, eso; si no, el correo. */
  let target = $state<ComposerTarget>(
    untrack(() =>
      !conv.can_edit ? 'team' : drafts.team.trim() ? 'team' : drafts.log.trim() && !drafts.mail.trim() ? 'log' : 'mail',
    ),
  );
  let body = $derived(drafts[target]);
  let field = $state<HTMLTextAreaElement>();
  /** Se eligió destino a mano: la falta de buzón ya no lo mueve. */
  let chosen = $state(false);

  /** Correo sólo sale con `edit:conversation` (`mail_send_authorize`): sin él, el equipo. */
  $effect.pre(() => {
    if (!conv.can_edit && target !== 'team') target = 'team';
  });

  /** ⌘ en un Mac, Ctrl en el resto: lo que el atajo de enviar dice. */
  const mod = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.userAgent) ? '⌘' : 'Ctrl';
  /** A touch screen has no keyboard shortcut to tell (Neon M3). */
  const touch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
  /** «Abrir como correo»: de, para, asunto, insertar y firma a la vista. */
  let full = $state(saved?.full ?? false);

  export function focus(next?: ComposerTarget) {
    if (next) choose(next);
    void tick().then(() => field?.focus());
  }

  function choose(next: ComposerTarget) {
    chosen = true;
    fellBack = false;
    if (next === 'log' && target !== 'log' && !logFirst) beforeLog = target;
    target = next;
  }

  /**
   * «Comentar al equipo» desde una entrada del hilo (ADR-185): el campo pasa
   * al equipo con la cita de esa entrada en su primera línea.
   */
  export function cite(line: string) {
    const rest = drafts.team.startsWith('> ') ? drafts.team.slice(drafts.team.indexOf('\n') + 1 || drafts.team.length) : drafts.team;
    drafts.team = `${line}\n${rest}`;
    focus('team');
  }

  // ── Correo ──────────────────────────────────────────────────────────────
  let sendable = $derived((mail?.items ?? []).filter((a) => a.status === 'active'));
  let mailBlocked = $derived<'no_mailbox' | 'no_email' | null>(
    !mail ? null : sendable.length === 0 ? 'no_mailbox' : !recipient?.email ? 'no_email' : null,
  );
  /**
   * Sin buzón que envíe (o sin email del contacto), lo que se hace con una
   * sala es apuntar lo que se dijo por otro sitio (C6, ADR-264): el campo
   * es «Apuntar», primero, y el equipo una pestaña al final. Nunca con algo
   * escrito para el correo.
   */
  let logFirst = $derived(conv.can_edit && Boolean(mailBlocked));
  let fellBack = $state(false);
  $effect(() => {
    if (mailBlocked && !chosen && target === 'mail' && !drafts.mail.trim()) {
      log = { ...freshContactLog('email'), direction: 'inbound' };
      beforeLog = 'log';
      target = 'log';
      fellBack = true;
    }
  });
  /** Sin buzón, lo que más se apunta: un correo o un mensaje, antes que una llamada. */
  const SAID_KINDS = ['email', 'message', 'call', 'meeting', 'note'] as const;

  let accountPick = $state('');
  let fromAccount = $derived.by(() => {
    if (accountPick && sendable.some((a) => a.id === accountPick)) return accountPick;
    const preferred = replyTo?.mail_account_id;
    if (preferred && sendable.some((a) => a.id === preferred)) return preferred;
    return sendable.find((a) => a.scope === 'personal')?.id ?? sendable[0]?.id ?? '';
  });
  let from = $derived(sendable.find((a) => a.id === fromAccount) ?? null);
  let signature = $derived(from ? (mail?.signatures?.[from.scope] ?? '') : '');

  /**
   * El asunto: el de la respuesta mientras no se toque; abierto como correo,
   * se edita. Lo escrito vale para el correo al que se respondía: con otro,
   * vuelve su asunto (una recarga del hilo no lo pisa, el id es el mismo).
   */
  let subjectEdit = $state<{ for: string; text: string } | null>(saved?.subject ?? null);
  let subject = $derived(
    subjectEdit && subjectEdit.for === (replyTo?.id ?? '') ? subjectEdit.text : replySubject(replyTo?.subject),
  );

  function accountLabel(a: (typeof sendable)[number]): string {
    return `${a.address} · ${a.scope === 'personal' ? t('mail.your_mailbox', locale) : t('mail.shared_mailbox', locale)}`;
  }

  const materialsQuery = createQuery(
    ownedStore(() => ({
      queryKey: ['line-materials', conv.line_id ?? ''] as const,
      enabled: Boolean(conv.line_id) && full,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<{ items: MaterialItem[] }>(`/api/lines/${conv.line_id}/materials`, signal),
    })),
  );
  let materialActions = $derived.by(() => {
    if ($materialsQuery.isPending) return [{ label: t('mail.material_loading', locale), disabled: true }];
    const items = ($materialsQuery.data?.items ?? []).filter((m) => safeHref(m.url));
    if (items.length === 0) return [{ label: t('mail.material_none', locale), disabled: true }];
    return items.map((m) => ({
      label: m.notes ? `${kindLabel(m.kind, locale)} · ${m.notes}` : kindLabel(m.kind, locale),
      onclick: () => void insertAtCaret(materialLine(kindLabel(m.kind, locale), m.url)),
    }));
  });
  const textsQuery = createQuery(ownedStore(() => workspaceTextsQueryOptions(conv.workspace_id, full)));
  let textActions = $derived.by(() => {
    if ($textsQuery.isPending) return [{ label: t('mail.text_loading', locale), disabled: true }];
    const items = sortTexts($textsQuery.data?.items ?? []);
    if (items.length === 0) return [{ label: t('mail.text_none', locale), disabled: true }];
    return items.map((x: WorkspaceText) => ({ label: x.title, onclick: () => void insertAtCaret(x.body) }));
  });

  /** En el cursor del texto (donde se dejó), en su propia línea. */
  async function insertAtCaret(insert: string) {
    const r = insertBlock(drafts.mail, insert, field?.selectionStart ?? drafts.mail.length, field?.selectionEnd ?? drafts.mail.length);
    drafts.mail = r.text;
    await tick();
    field?.focus();
    field?.setSelectionRange(r.caret, r.caret);
  }

  const sendMail = createMutation({
    mutationFn: () =>
      mutateJSON('POST', '/api/mail/send', {
        conversation_id: conv.id,
        account_id: fromAccount,
        subject: subject.trim(),
        body: drafts.mail,
        reply_to_event_id: replyTo?.id ?? null,
      }),
    onSuccess: () => {
      addToast({ tone: 'success', title: t('mail.sent', locale), message: subject });
      forgetUnsent(convId, 'mail');
      drafts.mail = '';
      full = false;
      subjectEdit = null;
      onsent('mail');
    },
    onError: (err) =>
      addToast({ tone: 'danger', title: t('mail.not_sent', locale), message: err instanceof Error ? err.message : String(err) }),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['conversation-events', conv.id] });
      void refreshAfterWrite(queryClient, ['conversations']);
    },
  });

  // ── Solo el equipo ──────────────────────────────────────────────────────
  // La misma lectura que el bloque del hilo: una clave por ancla y faceta.
  const audienceQuery = createQuery(
    ownedStore(() => ({
      queryKey: ['thread-audience', 'conversation', conv.id, ''] as const,
      enabled: target === 'team',
      staleTime: 5 * 60_000,
      retry: false,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<ThreadAudience>(`/api/threads/audience?anchor_kind=conversation&anchor_id=${conv.id}&facet_id=`, signal),
    })),
  );

  const postTeam = createMutation({
    mutationFn: (input: MessageCreate) => mutateJSON('POST', '/api/messages', input),
    onSuccess: () => {
      forgetUnsent(convId, 'team');
      drafts.team = '';
      onsent('team');
    },
    onError: (err) => messageFailed(err, 'threads.not_sent', locale),
  });

  // ── Apuntar ─────────────────────────────────────────────────────────────
  // «Llamada», saliente, hoy: lo que más se apunta a mano (la difusión que
  // sale por correo ya la trae el buzón).
  let log = $state<ContactLog>(freshContactLog());
  /** Mobile fold for «Apuntar» (181): 1-line summary by default on phones, expanded on tap. */
  let logDetailsOpen = $state(false);
  /** Dejar de apuntar: vuelve a donde se escribía. */
  let beforeLog: ComposerTarget = 'mail';
  function cancelLog() {
    logDetailsOpen = false;
    target = beforeLog;
    void tick().then(() => field?.focus());
  }
  let futureDay = $derived(callInFuture(log));
  let logSummary = $derived.by(() => {
    const what = log.kind === 'note' ? t('thread.ev_note', locale) : eventKindLabel(log.kind, locale);
    const via = log.kind === 'message' && log.via ? messageAppName(log.via, locale) : null;
    const who = !hasWho(log.kind)
      ? null
      : log.kind === 'call'
        ? t(log.direction === 'outbound' ? 'thread.log_dir_called' : 'thread.log_dir_they_called', locale)
        : log.kind === 'email' || log.kind === 'message'
          ? t(log.direction === 'outbound' ? 'thread.log_dir_wrote' : 'thread.log_dir_they_wrote', locale)
          : log.direction === 'outbound'
            ? t('thread.log_me', locale)
            : (name ? firstName(name) : t('thread.log_them', locale));
    const when = log.edited && log.day ? localeDayMonth(log.day, LOCALE_TAG[locale]) : t('thread.log_now', locale);
    return [what, via, who, when].filter(Boolean).join(' · ');
  });

  /** «Llamar» desde el teléfono del contacto: el destino pasa a apuntar la llamada. */
  export function startCall() {
    log = freshContactLog('call');
    focus('log');
  }

  const logEvent = createMutation({
    mutationFn: (event: ConversationEventCreate) =>
      mutateJSON<{ item: ConversationEventItem }>('POST', `/api/conversations/${conv.id}/events`, event),
    onSuccess: (data) => {
      forgetUnsent(convId, 'log');
      drafts.log = '';
      log = { ...log, edited: false };
      logDetailsOpen = false;
      target = beforeLog;
      // Sale ya en el hilo, sin esperar a la recarga (que llega después y manda).
      const item = data?.item;
      if (item) {
        queryClient.setQueryData<{ items: ConversationEventItem[]; last_read_at?: string | null }>(
          ['conversation-events', conv.id],
          (old) =>
            old && !old.items.some((e) => e.id === item.id)
              ? {
                  ...old,
                  items: [item, ...old.items].sort(
                    (a, b) =>
                      Date.parse(b.occurred_at) - Date.parse(a.occurred_at) ||
                      Date.parse(b.recorded_at) - Date.parse(a.recorded_at),
                  ),
                }
              : old,
        );
      }
      onsent('log');
    },
    onError: (err) =>
      addToast({
        tone: 'danger',
        title: t('conversations.not_recorded', locale),
        message: t('perf.try_again', locale, { error: err instanceof Error ? err.message : t('perf.unexpected', locale) }),
      }),
    onSettled: () => {
      void refreshAfterWrite(queryClient, ['conversation-events', conv.id]);
      void refreshAfterWrite(queryClient, ['conversations']);
      void queryClient.invalidateQueries({ queryKey: ['line-eng-stats'] });
    },
  });

  // ── Enviar ──────────────────────────────────────────────────────────────
  let busy = $derived($sendMail.isPending || $postTeam.isPending || $logEvent.isPending);
  let ready = $derived.by(() => {
    if (busy) return false;
    if (target === 'mail') return !mailBlocked && Boolean(fromAccount) && body.trim() !== '';
    if (target === 'team') return body.trim() !== '';
    return Boolean(log.day) && !futureDay;
  });

  async function submit(event?: SubmitEvent) {
    event?.preventDefault();
    if (!ready) return;
    if (target === 'mail') {
      // Sin asunto que heredar, el correo se abre entero para ponerlo.
      if (!subject.trim()) {
        full = true;
        await tick();
        document.getElementById(ids.subject)?.focus();
        return;
      }
      $sendMail.mutate();
    } else if (target === 'team') {
      $postTeam.mutate({
        anchor_kind: 'conversation',
        anchor_id: conv.id,
        facet_id: null,
        performance_id: null,
        body: drafts.team.trim(),
      });
    } else {
      $logEvent.mutate(contactEvent(log, drafts.log));
    }
  }

  /**
   * Intro en un campo de una línea (el asunto, el día) no envía nada: el
   * correo sale sólo desde el texto o el botón, y lo apuntado no se deshace.
   */
  let formEl = $state<HTMLFormElement>();
  $effect(() => {
    const guard = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && e.target instanceof HTMLInputElement) e.preventDefault();
    };
    formEl?.addEventListener('keydown', guard);
    return () => formEl?.removeEventListener('keydown', guard);
  });

  /** Intro envía en el equipo; en un correo y en lo apuntado es un salto de línea y ⌘/Ctrl+Intro envía. */
  function onKey(e: KeyboardEvent) {
    if (e.key !== 'Enter' || e.isComposing) return;
    if ((target === 'team' && !e.shiftKey) || e.metaKey || e.ctrlKey) {
      e.preventDefault();
      void submit();
    }
  }

  let name = $derived(recipient?.full_name ?? '');
  /** Quien escribió el correo al que se responde, si no es a quien sale la respuesta. */
  let replySender = $derived.by(() => {
    const who = senderName(replyTo?.mail_from);
    return who && who !== name && who.toLowerCase() !== recipient?.email.toLowerCase() ? who : '';
  });
  /** El verbo del botón: dice qué pasa al pulsarlo (ADR-177 § 6). */
  let verb = $derived(
    target === 'mail'
      ? name
        ? t('thread.mail_send', locale, { name: firstName(name) })
        : t('thread.mail_send_none', locale)
      : target === 'team'
        ? t('thread.team_send', locale)
        : t(`thread.log_send_${log.kind}`, locale),
  );
  /** El glifo del botón, el mismo que su pestaña. */
  let verbIcon = $derived<ThreadIconName>(
    target === 'team' ? 'team' : target === 'log' ? 'note' : (CHANNELS.find((c) => c.id === target)?.icon ?? 'mail'),
  );
  /** «Laia Puig y Jordi Sastre»: una lista en la lengua de quien mira. */
  function listed(names: string[]): string {
    return new Intl.ListFormat(LOCALE_TAG[locale], { type: 'conjunction' }).format(names);
  }
  /** «Laia», de «Laia Puig»: como se la nombra en un botón. */
  function firstName(full: string): string {
    return full.trim().split(/\s+/)[0] ?? full;
  }
  let placeholder = $derived(
    target === 'mail'
      ? replySender
        ? t('thread.mail_placeholder_reply_other', locale, { name, sender: replySender })
        : t(replyTo ? 'thread.mail_placeholder_reply' : 'thread.mail_placeholder', locale, { name })
      : target === 'team'
        ? t('thread.team_placeholder', locale)
        : t('thread.log_placeholder_said', locale),
  );
</script>

<form
  class="composer composer--{target}"
  onsubmit={submit}
  bind:this={formEl}
  data-testid="thread-composer"
>
  <div class="composer__targets" role="group" aria-label={t('thread.target_label', locale)}>
    {#if logFirst}
      <!-- Sin buzón, apuntar va primero (C6): es lo que se hace con una sala. -->
      <button
        type="button"
        class="composer__target hit"
        aria-pressed={target === 'log'}
        data-testid="composer-to-log"
        onclick={() => focus('log')}><ThreadIcon name="note" /><span>{t('thread.log_open', locale)}</span></button
      >
    {/if}
    {#if conv.can_edit}
      <span class="composer__group">{name ? t('thread.to_who', locale, { name: firstName(name) }) : t('thread.to_them', locale)}</span>
      {#each CHANNELS as ch (ch.id)}
        <button
          type="button"
          class="composer__target hit"
          aria-pressed={target === ch.id}
          data-testid="composer-to-{ch.id}"
          onclick={() => focus(ch.id)}
          ><ThreadIcon name={ch.icon} /><span class:visually-hidden--narrow={target !== ch.id}>{t(ch.label, locale)}</span></button
        >
      {/each}
      <span class="composer__sep" aria-hidden="true"></span>
    {/if}
    {#if !logFirst}<span class="composer__group">{t('thread.to_us', locale)}</span>{/if}
    <button
      type="button"
      class="composer__target hit"
      class:composer__target--apart={logFirst}
      aria-pressed={target === 'team'}
      data-testid="composer-to-team"
      onclick={() => focus('team')}
      ><ThreadIcon name="team" /><span class:visually-hidden--narrow={target !== 'team'}>{t('thread.to_team', locale)}</span></button
    >
    {#if conv.can_edit && !logFirst}
      <!-- Apuntar no es escribir a nadie: deja constancia de algo que ya pasó (ADR-185). -->
      <button
        type="button"
        class="composer__log-btn hit"
        aria-pressed={target === 'log'}
        data-testid="composer-to-log"
        onclick={() => (target === 'log' ? cancelLog() : focus('log'))}><ThreadIcon name="plus" />{t('thread.log_open', locale)}</button
      >
    {/if}
  </div>

  <!-- Quién lo lee, antes de escribir (ADR-177 § 6). -->
  <p class="composer__reads" id={ids.reads} data-testid="composer-reads">
    {#if target === 'mail'}
      {#if mailBlocked}
        {t('thread.mail_off', locale, { reason: t(`record.write_${mailBlocked}`, locale) })}
      {:else if recipient}
        {t('thread.mail_reads', locale, { address: recipient.email })}
      {/if}
    {:else if target === 'team'}
      {#if fellBack && mailBlocked}<span class="composer__off"
          >{t('thread.mail_off', locale, { reason: t(`record.write_${mailBlocked}`, locale) })}</span
        >{' '}{/if}<strong
        >{outsiders.length > 1
          ? t('thread.team_reads_who_other', locale, { names: listed(outsiders) })
          : t('thread.team_reads_who', locale, { name: outsiders[0] ?? '' })}</strong
      >
      {t('thread.team_reads', locale)}
    {:else}
      {t('thread.log_reads', locale)}
    {/if}
  </p>

  {#if target === 'mail' && full}
    <div class="composer__mail">
      <Select id={ids.from} label={t('mail.from', locale)} value={fromAccount} onchange={(e) => (accountPick = (e.currentTarget as HTMLSelectElement).value)}>
        {#each sendable as a (a.id)}
          <option value={a.id}>{accountLabel(a)}</option>
        {/each}
      </Select>
      <Field id={ids.to} label={t('mail.to', locale)} group>
        <span class="composer__to">{recipient?.full_name} &lt;{recipient?.email}&gt;</span>
      </Field>
      <Input
        id={ids.subject}
        label={t('mail.subject', locale)}
        value={subject}
        oninput={(e) => (subjectEdit = { for: replyTo?.id ?? '', text: (e.currentTarget as HTMLInputElement).value })}
        required
      />
    </div>
  {/if}

  {#if target === 'log'}
    <button
      type="button"
      class="composer__log-toggle hit"
      aria-expanded={logDetailsOpen}
      data-testid="composer-log-toggle"
      onclick={() => (logDetailsOpen = !logDetailsOpen)}
    >
      <span class="composer__log-sum">{logSummary}</span>
      <span class="composer__log-caret" aria-hidden="true">{logDetailsOpen ? '▴' : '▾'}</span>
    </button>
    <div class="composer__log" class:composer__log--open={logDetailsOpen} data-testid="composer-log">
      <ContactLogFields bind:log kinds={logFirst ? SAID_KINDS : undefined} them={name ? firstName(name) : null} locale={locale} />
    </div>
  {/if}

  <div class="composer__row">
    <textarea
      id={ids.body}
      rows="1"
      maxlength={target === 'team' ? MESSAGE_MAX : target === 'log' ? EVENT_BODY_MAX : MAIL_BODY_MAX}
      {placeholder}
      aria-label={placeholder}
      aria-describedby={`${ids.reads} ${ids.hint}`}
      disabled={target === 'mail' && Boolean(mailBlocked)}
      bind:value={drafts[target]}
      bind:this={field}
      onkeydown={onKey}
    ></textarea>
    <span class="composer__btns">
      {#if target === 'log' && !logFirst}
        <Button size="s" variant="quiet" onclick={cancelLog}>{t('create.cancel', locale)}</Button>
      {/if}
      {#if target === 'mail' && !mailBlocked}
        <Button size="s" variant="secondary" onclick={() => (full = !full)}>
          {full ? t('thread.close_mail', locale) : t('thread.open_as_mail', locale)}
        </Button>
      {/if}
      <Button size="s" type="submit" loading={busy} disabled={!ready}><ThreadIcon name={verbIcon} />{verb}</Button>
    </span>
  </div>

  {#if target === 'mail' && full}
    <div class="composer__insert">
      {#if conv.line_id}
        <Menu items={materialActions} align="start" label={t('mail.insert_material', locale)} triggerClass="btn--quiet btn--xs">
          {#snippet trigger()}{t('mail.insert_material', locale)}<span aria-hidden="true"> ▾</span>{/snippet}
        </Menu>
      {/if}
      <Menu items={textActions} align="start" label={t('mail.insert_text', locale)} triggerClass="btn--quiet btn--xs">
        {#snippet trigger()}{t('mail.insert_text', locale)}<span aria-hidden="true"> ▾</span>{/snippet}
      </Menu>
    </div>
    {#if signature}<p class="composer__sig">-- <br />{signature}</p>{/if}
  {/if}

  <p class="composer__hint" id={ids.hint} data-testid="write-why">
    {#if target === 'mail'}
      {#if mailBlocked}
        <!-- El porqué ya está encima; aquí, dónde se arregla. -->
        {#if mailBlocked === 'no_mailbox'}<a href={`/app/${workspaceSlug}/settings?section=mail`}
            >{t('record.write_to_settings', locale)}</a
          >{/if}
      {:else if from && subject.trim()}
        {t('thread.mail_hint', locale, { address: from.address, subject, mod })}
      {:else if from}
        {t('thread.mail_hint_new', locale, { address: from.address })}
      {/if}
    {:else if target === 'team'}
      <!-- «Solo lo ves tú» contradecía «para el equipo» en la misma caja (revisión 28-11): sólo con más de un lector. -->
      {#if $audienceQuery.data && $audienceQuery.data.count > 1}{audienceLine($audienceQuery.data, locale, voice())}{' · '}{/if}{t(
        'thread.team_hint',
        locale,
      )}
    {:else}
      {futureDay ? t('conversations.not_future', locale) : touch ? t('thread.log_hint_touch', locale) : t('thread.log_hint', locale, { mod })}
      {#if logFirst && mailBlocked === 'no_mailbox'}{' · '}<a href={`/app/${workspaceSlug}/settings?section=mail`}
          >{t('thread.log_connect', locale)}</a
        >{/if}
    {/if}
  </p>
</form>

<style>
  @layer components {
    .composer {
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
      container-type: inline-size;
    }
    .composer__targets {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-2xs) var(--space-xs);
    }
    /* Where a word can go (ADR-184): her channels on the left, what stays
       at home on the right, a hairline between; each with its glyph. The
       chosen one on a soft card, the others as quiet words beside it. */
    .composer__group {
      color: var(--text-faint);
      font-size: var(--text-xs);
    }
    .composer__sep {
      align-self: stretch;
      inline-size: var(--line-hairline);
      margin-inline: var(--space-xs);
      background: var(--border-color-dark);
    }
    .composer__target {
      display: inline-flex;
      align-items: baseline;
      gap: var(--space-xs);
      padding: var(--space-2xs) var(--space-s);
      color: var(--text-muted);
      background: none;
      border: var(--line-hairline) solid transparent;
      border-radius: var(--btn-border-radius);
      font: inherit;
      font-size: var(--text-s);
      cursor: pointer;
      transition:
        color var(--transition),
        border-color var(--transition);
    }
    .composer__target:hover {
      color: var(--heading-color);
    }
    .composer__target[aria-pressed='true'] {
      color: var(--heading-color);
      font-weight: 500;
      background: var(--thread-theirs-bg);
      border-color: var(--border-color-dark);
    }
    /* Equipo, at the end when apuntar goes first (C6): a quieter tab. */
    .composer__target--apart {
      margin-inline-start: auto;
      font-size: var(--text-xs);
    }
    /* «+ Apuntar», apart at the end of the row: not a place to write to,
       a record of something that already happened (ADR-185). */
    .composer__log-btn {
      display: inline-flex;
      align-items: baseline;
      gap: var(--space-xs);
      margin-inline-start: auto;
      padding: var(--space-2xs) var(--space-s);
      color: var(--text-muted);
      background: none;
      border: var(--line-hairline) dashed var(--border-color-dark);
      border-radius: var(--btn-border-radius);
      font: inherit;
      font-size: var(--text-s);
      cursor: pointer;
    }
    .composer__log-btn:hover,
    .composer__log-btn[aria-pressed='true'] {
      color: var(--heading-color);
      border-style: solid;
    }
    /* For the team the field is drawn apart, without colour (C6, ADR-264;
       the system's rule S1: what is the team's goes with a dashed edge, the
       amber is for what is late): what is written here stays home. */
    .composer--team {
      padding: var(--space-s);
      border: var(--line-hairline) dashed var(--border-color-dark);
      border-radius: var(--radius-l);
    }
    /* On a phone the row keeps one line: the word only on the chosen one
       (`.visually-hidden--narrow`, heard everywhere), no group words. */
    @media (max-width: 47.999rem) {
      .composer__group {
        display: none;
      }
    }

    /* Who reads it, said before writing: the note's in the team's amber, the
       same as a note in the thread, so the field already looks like what it
       becomes. */
    .composer__reads {
      margin: 0;
      color: var(--text-muted);
      font-size: var(--text-s);
    }
    .composer__reads strong {
      font-weight: 500;
    }
    .composer__off {
      color: var(--text-muted);
    }
    .composer__row {
      display: flex;
      align-items: flex-end;
      gap: var(--space-xs);
    }
    .composer__row textarea {
      flex: 1;
      min-inline-size: 0;
      field-sizing: content;
      min-block-size: var(--control-size-m);
      max-block-size: 40vh;
      resize: none;
    }
    /* Without field-sizing (Firefox, older Safari) the field does not grow
       with the text: give it room for a few lines, and let it be dragged. */
    @supports not (field-sizing: content) {
      .composer__row textarea {
        min-block-size: calc(var(--control-size-m) * 2);
        resize: vertical;
      }
    }
    .composer__btns {
      display: inline-flex;
      flex: none;
      gap: var(--space-xs);
    }
    /* The send button as tall as the empty field beside it: one row, one
       height; the field grows upward with the text, the button stays. */
    .composer__btns > :global(*) {
      min-block-size: var(--control-size-m);
    }
    /* On a phone the field takes the row; «Abrir como correo» goes under. */
    @container (max-width: 27.999rem) {
      .composer__row {
        flex-wrap: wrap;
      }
      .composer__btns {
        justify-content: flex-end;
        inline-size: 100%;
      }
    }

    .composer__mail,
    .composer__log {
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
    }
    /* Mobile fold for «Apuntar» (181): desktop always shows the fields inline;
       phones collapse them into a 1-line summary above the textarea until tapped. */
    .composer__log-toggle {
      display: none;
    }
    @media (max-width: 47.999rem) {
      .composer__log-toggle {
        display: inline-flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-s);
        inline-size: 100%;
        padding: var(--space-2xs) var(--space-xs);
        border: var(--line-hairline) solid var(--border-color-light);
        border-radius: var(--btn-border-radius);
        background: var(--bg-ultra-light);
        color: var(--text-muted);
        font: inherit;
        font-size: var(--text-xs);
        text-align: start;
        cursor: pointer;
      }
      .composer__log-toggle[aria-expanded='true'] {
        color: var(--heading-color);
        border-color: var(--border-color-dark);
      }
      .composer__log-sum {
        min-inline-size: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .composer__log-caret {
        flex: none;
        color: var(--text-faint);
      }
      .composer__log:not(.composer__log--open) {
        display: none;
      }
    }
    .composer__to {
      margin: 0;
      color: var(--text-muted);
      font-size: var(--text-s);
      overflow-wrap: anywhere;
    }
    .composer__insert {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2xs);
    }
    .composer__sig {
      margin: 0;
      color: var(--text-faint);
      font-size: var(--text-xs);
      white-space: pre-line;
    }
    .composer__hint {
      margin: 0;
      color: var(--text-faint);
      font-size: var(--text-xs);
    }
    .composer__hint a {
      color: var(--text-muted);
    }
  }
</style>
