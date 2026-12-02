<script module lang="ts">
  import { addToast } from '$lib/components/Toast.svelte';
  import { viewerTimeZone } from '$lib/datetime';
  import { t, type Locale } from '$lib/i18n';

  /** Cmd/Ctrl+Intro envía; Intro solo es un salto de línea (un mensaje puede ser una lista). */
  export function sendOnModEnter(event: KeyboardEvent, action: () => void) {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      action();
    }
  }

  /** Lo que no salió, dicho una vez y con el error. */
  export function messageFailed(err: unknown, titleKey: string, locale: Locale) {
    addToast({
      tone: 'danger',
      title: t(titleKey, locale),
      message: t('perf.try_again', locale, {
        error: err instanceof Error ? err.message : t('perf.unexpected', locale),
      }),
    });
  }
</script>

<script lang="ts">
  import { departLineText } from '$lib/departure';
  /**
   * MessageItem: un mensaje de un hilo interno (ADR-106) en su lista. Autor,
   * hora, si se editó, de qué habla (una función del bolo) o qué es (la marca
   * «Solo el equipo» de la vista «hilo» de una conversación), y el texto. Lo
   * propio se corrige o se borra desde su menú.
   *
   * Es un `<li>`: lo pinta la lista de su hilo (ThreadBlock) o la línea de la
   * conversación, mezclado con lo hablado con fuera. Con `newBefore`, la raya
   * de «nuevos» va delante. Sin realtime: tras corregir o borrar, `onchange`
   * pide al dueño que recargue.
   *
   * Tres formas (punto 110), un solo dueño de corregir y borrar:
   *  - `row`: la fila del tablón, con su monograma;
   *  - `note`: la nota del equipo intercalada en el hilo de una conversación:
   *    una banda ámbar de lado a lado (ni de ellos ni de lo que les dijimos),
   *    con el candado y «solo el equipo», y la cita de la entrada de la que
   *    habla si la lleva en su primera línea («> …», ADR-185);
   *  - `bubble`: el mensaje de un grupo (el hilo de un bolo), en su lado.
   *
   * Una línea del sistema (121 B, ADR-183: «Pau llega tarde · desde su hoja»,
   * «Núria movió carga de 16:00 a 16:20») va centrada y sin menú, en cualquier
   * forma: no la escribió nadie del hilo, o es la huella de un cambio de hora.
   */

  import { createMutation } from '@tanstack/svelte-query';
  import { mutateJSON } from '$lib/api';
  import Avatar from '$lib/components/Avatar.svelte';
  import Button from '$lib/components/Button.svelte';
  import Dialog from '$lib/components/Dialog.svelte';
  import Menu from '$lib/components/Menu.svelte';
  import { MESSAGE_MAX, messageWhen, type ThreadMessage } from '$lib/threads';
  import ThreadIcon from '$lib/components/ThreadIcon.svelte';
  import { splitCite } from '$lib/conversation-thread';
  import { lateLineText } from '$lib/roadsheet-late';

  interface Props {
    message: ThreadMessage;
    /** El nombre de quien lo escribió (vacío: alguien que ya no comparte espacio). */
    author: string;
    /** Lo escribió quien mira: se corrige y se borra. */
    mine: boolean;
    /** De qué función habla, ya dicho («sáb 15 · 11h»). */
    about?: string;
    /** Qué es, cuando se mezcla con otras cosas: «Solo el equipo». */
    mark?: string;
    /** La raya de «nuevos» va justo delante. */
    newBefore?: boolean;
    look?: 'row' | 'note' | 'bubble';
    /** Cuándo, ya dicho por el hilo («8 oct · 10h14», o sólo la hora); sin él, el del tablón. */
    stamp?: string;
    /** Archivo de solo lectura (un hilo de faceta anterior, tarea 201): sin menú, ni corregir, ni borrar, ni fijar. */
    readonly?: boolean;
    /** Se acaba de llegar a él (un fijado tocado, un enlace): se ilumina un momento. */
    highlighted?: boolean;
    locale: Locale;
    onchange: () => void;
  }

  let {
    message: m,
    author,
    mine,
    about,
    mark,
    newBefore = false,
    look = 'row',
    stamp,
    readonly = false,
    highlighted = false,
    locale,
    onchange,
  }: Props = $props();

  // Un mensaje es un momento: se dice en la zona de quien lo lee.
  const viewerTz = viewerTimeZone();
  let by = $derived(author || t('threads.someone', locale));
  /** Una nota que cita una entrada del hilo la lleva en su primera línea, «> …» (ADR-185). */
  /* «Salimos a las 9h05…» (ADR-297) is written in Spanish, like «Llego tarde»: it is said again in the reader's language. */
  let quoted = $derived(look === 'note' ? splitCite(m.body) : { cite: null, text: departLineText(m.body, (k, v) => t(k, locale, v)) });
  let when = $derived(stamp ?? messageWhen(m.created_at, locale, viewerTz));

  let editing = $state(false);
  let draft = $state('');

  const editMutation = createMutation({
    mutationFn: (body: string) => mutateJSON('PATCH', `/api/messages/${m.id}`, { body }),
    onSuccess: () => {
      editing = false;
      onchange();
    },
    onError: (err) => messageFailed(err, 'threads.not_saved', locale),
  });

  const deleteMutation = createMutation({
    mutationFn: () => mutateJSON('DELETE', `/api/messages/${m.id}`),
    onSuccess: () => onchange(),
    onError: (err) => messageFailed(err, 'threads.not_deleted', locale),
  });

  const pinMutation = createMutation({
    mutationFn: (pinned: boolean) => mutateJSON('POST', `/api/messages/${m.id}/pin`, { pinned }),
    onSuccess: () => onchange(),
    onError: (err) => messageFailed(err, 'threads.not_saved', locale),
  });

  function startEdit() {
    if (readonly) return;
    editing = true;
    draft = m.body;
  }

  function saveEdit() {
    const text = draft.trim();
    if (!text || $editMutation.isPending) return;
    if (text === m.body) {
      editing = false;
      return;
    }
    $editMutation.mutate(text);
  }

  // Deleting asks first, in the app's own dialog (never the browser's).
  let confirmDelete = $state(false);
  function remove() {
    confirmDelete = true;
  }
  function confirmRemove() {
    confirmDelete = false;
    $deleteMutation.mutate();
  }
</script>

{#if newBefore}
  <li class="thread__new" aria-label={t('threads.new_divider', locale)}>
    <span>{t('threads.new_divider', locale)}</span>
  </li>
{/if}
{#if m.system}
<li class="msg msg--system" class:msg--highlight={highlighted} id={`msg-${m.id}`} data-testid="message-system">
  <p class="msg__system">
    {lateLineText(m.system, m.late, author, m.body, locale, viewerTz)} · <time datetime={m.created_at}>{when}</time>
  </p>
  {#if m.system === 'late_notice' && m.late?.note}<p class="msg__system-note">{m.late.note}</p>{/if}
</li>
{:else}
{#snippet editForm()}
  <form
    class="msg__edit"
    onsubmit={(e) => {
      e.preventDefault();
      saveEdit();
    }}
  >
    <textarea
      rows="2"
      maxlength={MESSAGE_MAX}
      aria-label={t('threads.edit_label', locale)}
      bind:value={draft}
      onkeydown={(e) => sendOnModEnter(e, saveEdit)}
    ></textarea>
    <div class="msg__edit-actions">
      <Button variant="quiet" size="xs" onclick={() => (editing = false)}>{t('threads.cancel', locale)}</Button>
      <Button type="submit" size="xs" loading={$editMutation.isPending} disabled={!draft.trim()}>
        {t('threads.save', locale)}
      </Button>
    </div>
  </form>
{/snippet}
<li
  class="msg msg--{look}"
  class:msg--mine={mine}
  class:msg--highlight={highlighted}
  id={`msg-${m.id}`}
  data-pinned={m.pinned_at ? '' : undefined}
>
  {#if look === 'bubble'}
    <!-- A messaging app's bubble: who on top (theirs only), the text, and the
         time tucked at the bottom-right corner, on the last line when it fits. -->
    <div class="msg__bubble">
      {#if !mine || m.pinned_at || about || mark}
        <p class="msg__head">
          {#if !mine}<span class="msg__by">{by}</span>{/if}
          {#if m.pinned_at}<span class="tag-chip" data-tone="blue">{t('threads.pinned', locale)}</span>{/if}
          {#if about}<span class="tag-chip" data-tone="blue">{about}</span>{/if}
          {#if mark}<span class="tag-chip">{mark}</span>{/if}
        </p>
      {/if}
      {#if editing}
        {@render editForm()}
      {:else}
        <p class="msg__text">{quoted.text}<span class="msg__meta"
            >{#if m.edited_at}<span>{t('threads.edited', locale)}</span>{/if}<time datetime={m.created_at}>{when}</time></span
          ></p>
      {/if}
    </div>
  {:else}
  {#if look === 'row'}<Avatar home size="xs" name={by} />{/if}
  <div class="msg__main">
    <p class="msg__head">
      {#if look === 'note'}<span class="msg__by msg__by--note"><ThreadIcon name="team" />{mark ? `${by}, ${mark}` : by}</span
        >{:else}<span class="msg__by">{by}</span>{/if}
      <time datetime={m.created_at}>{when}</time>
      {#if m.edited_at}<span>{t('threads.edited', locale)}</span>{/if}
      {#if m.pinned_at && look !== 'note'}<span class="tag-chip" data-tone="blue">{t('threads.pinned', locale)}</span>{/if}
      {#if about}<span class="tag-chip" data-tone="blue">{about}</span>{/if}
      {#if mark && look !== 'note'}<span class="tag-chip">{mark}</span>{/if}
    </p>
    {#if editing}
      {@render editForm()}
    {:else}
      {#if quoted.cite}<p class="msg__cite">{quoted.cite}</p>{/if}
      <p class="msg__text">{quoted.text}</p>
    {/if}
  </div>
  {/if}
  {#if !readonly && !editing && (look !== 'note' || mine)}
    <Menu align={look === 'bubble' ? 'start' : 'end'} triggerClass="kebab" label={t('threads.message_actions', locale)}>
      {#snippet trigger()}<span aria-hidden="true">⋯</span>{/snippet}
      {#snippet children({ close })}
        {#if look !== 'note'}
          <li role="none">
            <button
              type="button"
              role="menuitem"
              class="menu__item"
              disabled={$pinMutation.isPending}
              onclick={() => {
                close(false);
                $pinMutation.mutate(!m.pinned_at);
              }}
            >
              {t(m.pinned_at ? 'threads.unpin' : 'threads.pin', locale)}
            </button>
          </li>
        {/if}
        {#if mine}
          <li role="none">
            <button type="button" role="menuitem" class="menu__item" onclick={() => { close(false); startEdit(); }}>
              {t('threads.edit', locale)}
            </button>
          </li>
          <li role="none">
            <button type="button" role="menuitem" class="menu__item menu__item--danger" onclick={() => { close(false); remove(); }}>
              {t('threads.delete', locale)}
            </button>
          </li>
        {/if}
      {/snippet}
    </Menu>
  {/if}
</li>
{/if}

<Dialog bind:open={confirmDelete} size="s" title={t('threads.delete_title', locale)} description={t('threads.delete_confirm', locale)}>
  {#snippet actions()}
    <Button variant="quiet" onclick={() => (confirmDelete = false)}>{t('create.cancel', locale)}</Button>
    <Button tone="warn" onclick={confirmRemove}>{t('threads.delete', locale)}</Button>
  {/snippet}
</Dialog>

<style>
  @layer components {
    /* La raya de «nuevos»: una línea y su palabra, sin color de alarma. */
    .thread__new {
      display: flex;
      align-items: center;
      gap: var(--space-xs);
      color: var(--info, var(--text-muted));
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      letter-spacing: var(--mono-letter-spacing);
    }
    .thread__new::after {
      content: '';
      flex: 1;
      border-block-start: var(--line-hairline) solid currentColor;
      opacity: 0.4;
    }

    .msg {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      gap: var(--space-s);
      align-items: start;
    }
    /* Una línea del sistema: centrada, pequeña, en la mano del aviso. */
    .msg--system {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: var(--space-2xs);
      text-align: center;
    }
    .msg__system {
      margin: 0;
      color: var(--text-muted);
      font-size: var(--text-xs);
    }
    .msg__system-note {
      margin: 0;
      color: var(--text-muted);
      font-size: var(--text-xs);
      font-style: italic;
      overflow-wrap: anywhere;
    }
    .msg__main {
      display: flex;
      flex-direction: column;
      gap: var(--space-2xs);
      min-inline-size: 0;
    }
    .msg__head {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: var(--space-xs);
      margin: 0;
      color: var(--text-faint);
      font-size: var(--text-xs);
    }
    .msg__by {
      color: var(--heading-color);
      font-weight: 500;
    }
    .msg__text {
      margin: 0;
      color: var(--text-color);
      font-size: var(--text-s);
      white-space: pre-line;
      overflow-wrap: anywhere;
    }
    /* La nota del equipo en el hilo de una conversación (ADR-185): una banda
       ámbar de lado a lado, con su raya, que no es de ellos ni de lo que les
       dijimos; quién y el candado delante, la hora al final. */
    .msg--note {
      grid-template-columns: minmax(0, 1fr) auto;
      gap: var(--space-xs);
      align-self: stretch;
      padding: var(--space-xs) var(--space-s) var(--space-xs) var(--space-m);
      background: var(--thread-team-bg);
      /* The team's: no colour, a dashed edge and the lock (S1, ADR-284). */
      border: var(--line-hairline) dashed var(--thread-team-rule);
      border-radius: var(--radius-s);
    }
    .msg--note .msg__head time {
      margin-inline-start: auto;
      padding-inline-start: var(--space-m);
    }
    /* Lo que cita, encima del texto: apagado, con su raya, en una línea. */
    .msg__cite {
      margin: 0;
      padding-inline-start: var(--space-s);
      overflow: hidden;
      color: var(--text-muted);
      border-inline-start: var(--line) solid var(--thread-team-rule);
      font-size: var(--text-s);
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .msg__by--note {
      display: inline-flex;
      align-items: baseline;
      gap: var(--space-xs);
      color: var(--thread-team-fg);
    }
    .msg--note .msg__head {
      font-size: var(--text-s);
    }
    .msg--note .msg__text {
      font-size: var(--text-m);
    }
    /* Un grupo: cada mensaje en su lado, en su globo, como una app de
       mensajería. El rincón que apunta a quien lo dijo, más cerrado; la
       hora dentro, abajo a la derecha. */
    .msg--bubble {
      grid-template-columns: minmax(0, auto) auto;
      justify-content: start;
      align-items: center;
      gap: var(--space-2xs);
      max-inline-size: var(--thread-bubble-max);
      scroll-margin-block: var(--space-xl);
    }
    .msg--bubble.msg--mine {
      grid-template-columns: auto minmax(0, auto);
      justify-content: end;
      align-self: flex-end;
    }
    /* Mine: the menu on the inner side, before the bubble. */
    .msg--bubble.msg--mine > .msg__bubble {
      grid-column: 2;
      grid-row: 1;
    }
    .msg__bubble {
      display: flex;
      flex-direction: column;
      gap: var(--space-2xs);
      min-inline-size: 0;
      padding: var(--space-xs) var(--space-s);
      background: var(--thread-theirs-bg);
      border: var(--line-hairline) solid var(--thread-theirs-rule);
      border-radius: var(--thread-bubble-radius);
      border-start-start-radius: var(--thread-bubble-tail);
      transition: background-color var(--duration-slow) var(--ease-smooth);
    }
    .msg--mine .msg__bubble {
      background: var(--thread-ours-bg);
      border-color: var(--thread-ours-rule);
      border-start-start-radius: var(--thread-bubble-radius);
      border-start-end-radius: var(--thread-bubble-tail);
    }
    .msg--bubble .msg__head {
      gap: var(--space-2xs) var(--space-xs);
    }
    .msg--bubble .msg__by {
      font-size: var(--text-xs);
    }
    /* The time rides the last line when there is room, else drops under it,
       always to the right (the messaging-app corner). */
    .msg__meta {
      float: inline-end;
      display: inline-flex;
      gap: var(--space-2xs);
      margin-block-start: var(--space-2xs);
      margin-inline-start: var(--space-s);
      color: var(--text-faint);
      font-size: var(--text-xs);
      font-variant-numeric: tabular-nums;
      line-height: 1.2;
      white-space: nowrap;
    }
    /* The ⋯ appears where a hand is: hover or focus on a mouse, always (and
       quiet) on a touch screen. Open, it stays. */
    .msg--bubble :global(.kebab) {
      opacity: 0;
      transition: opacity var(--duration-fast) var(--ease-smooth);
    }
    .msg--bubble:hover :global(.kebab),
    .msg--bubble:focus-within :global(.kebab),
    .msg--bubble :global(.kebab[aria-expanded='true']) {
      opacity: 1;
    }
    @media (hover: none) {
      .msg--bubble :global(.kebab) {
        opacity: 0.6;
      }
    }
    /* Reached from a pin or a link: a wash that fades on its own. */
    .msg--highlight .msg__bubble,
    .msg--row.msg--highlight,
    .msg--note.msg--highlight,
    .msg--system.msg--highlight {
      animation: msg-highlight var(--duration-fresh) var(--ease-smooth);
    }
    .msg--row.msg--highlight {
      border-radius: var(--radius-s);
    }
    @keyframes msg-highlight {
      0%,
      40% {
        background-color: var(--suggest-wash);
        box-shadow: 0 0 0 var(--line-hairline) var(--suggest-edge);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .msg--highlight .msg__bubble,
      .msg--row.msg--highlight,
      .msg--note.msg--highlight,
      .msg--system.msg--highlight {
        animation: none;
        background-color: var(--suggest-wash);
      }
    }
    .msg__edit {
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
    }
    .msg__edit-actions {
      display: flex;
      justify-content: flex-end;
      gap: var(--space-xs);
    }
  }
</style>
