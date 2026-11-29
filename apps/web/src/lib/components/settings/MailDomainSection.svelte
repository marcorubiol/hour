<script lang="ts">
  /**
   * Ajustes · Correo · Dominio de envío (envío en bloque, fase 2; plan § 5 y
   * § 10). El admin da de alta el dominio y el remitente (`difusion@dominio`
   * por defecto, ADR-110 § 3), copia los registros DNS y pulsa «Comprobar».
   * Los demás ven el dominio y su estado.
   *
   * Mientras el envío sea simulado (ADR-111) la pantalla lo dice arriba: no
   * sale ningún correo real. Palabras de § 3.3: nunca el nombre del servicio
   * que envía.
   *
   * Dos propósitos (ADR-173 § 5): «Dominio para la difusión» y «Dominio para
   * el público» (un subdominio, `publico.<dominio>` por defecto, remitente
   * `hola@`), cada uno con sus registros y su estado.
   */
  import BlockHead from '$lib/components/BlockHead.svelte';
  import { createMutation, createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { fetchJSON, mutateJSON, ApiError } from '$lib/api';
  import { copyText } from '$lib/clipboard';
  import { dayMonthYearTs } from '$lib/datetime';
  import { appLocale, t } from '$lib/i18n';
  import Button from '$lib/components/Button.svelte';
  import Field from '$lib/components/Field.svelte';
  import Badge from '$lib/components/Badge.svelte';
  import MailoutTestMode from '$lib/components/MailoutTestMode.svelte';
  import { addToast } from '$lib/components/Toast.svelte';
  import SavedMark from '$lib/components/SavedMark.svelte';
  import { SaveFlash } from '$lib/save-flash.svelte';
  import {
    domainState,
    senderAddress,
    type DnsRecord,
    type MailDomainItem,
    type MailDomainPurpose,
    type MailDomainsResponse,
    type MailDomainState,
  } from '$lib/mailout';

  interface Props {
    workspaceId: string | undefined;
  }
  let { workspaceId }: Props = $props();

  const locale = appLocale();
  const queryClient = useQueryClient();

  const query = createQuery(
    ownedStore(() => ({
      queryKey: ['mailout-domains', workspaceId] as const,
      enabled: Boolean(workspaceId),
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<MailDomainsResponse>(`/api/mailout/domains?workspace_id=${workspaceId}`, signal),
    })),
  );

  let data = $derived($query.data);
  let domains = $derived(data?.items ?? []);
  let canManage = $derived(data?.can_manage ?? false);
  let simulated = $derived(data ? data.mode === 'simulator' || domains.some((d) => d.provider === 'simulator') : false);

  const STATE_LABEL: Record<MailDomainState, string> = {
    verified: 'mailout.state_verified',
    pending: 'mailout.state_pending',
    failed: 'mailout.state_failed',
  };
  const STATE_TONE: Record<MailDomainState, 'success' | 'warning' | 'danger'> = {
    verified: 'success',
    pending: 'warning',
    failed: 'danger',
  };
  const PURPOSE_LABEL: Record<DnsRecord['purpose'], string> = {
    dkim: 'mailout.purpose_dkim',
    mail_from: 'mailout.purpose_mail_from',
    dmarc: 'mailout.purpose_dmarc',
  };
  const ERRORS: Record<string, string> = {
    domain_taken: 'mailout.error_taken',
    invalid: 'mailout.error_invalid',
    invalid_body: 'mailout.error_invalid',
    domain_in_use: 'mailout.error_in_use',
    mailout_not_configured: 'mailout.not_configured',
  };

  function failed(err: unknown) {
    const code = err instanceof ApiError ? String(err.body?.error ?? '') : '';
    addToast({
      tone: 'danger',
      title: t('mailout.action_failed', locale),
      message: ERRORS[code] ? t(ERRORS[code], locale) : err instanceof Error ? err.message : String(err),
    });
  }

  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: ['mailout-domains'] });
  }

  // ── Alta, una por propósito ──
  const PURPOSES: MailDomainPurpose[] = ['outreach', 'audience'];
  const DEFAULT_LOCAL: Record<MailDomainPurpose, string> = { outreach: 'difusion', audience: 'hola' };
  let domainInput = $state<Record<MailDomainPurpose, string>>({ outreach: '', audience: '' });
  let localInput = $state<Record<MailDomainPurpose, string>>({ ...DEFAULT_LOCAL });
  let nameInput = $state<string | null>(null);
  let nameShown = $derived(nameInput ?? data?.workspace_name ?? '');
  let byPurpose = $derived(
    Object.fromEntries(PURPOSES.map((p) => [p, domains.filter((d) => (d.purpose ?? 'outreach') === p)])) as Record<
      MailDomainPurpose,
      MailDomainItem[]
    >,
  );
  /** El subdominio que se propone para el público: `publico.` delante del de la difusión. */
  // A placeholder says what goes in, never a value that looks filled in (136).
  const DOMAIN_PLACEHOLDER: Record<MailDomainPurpose, string> = {
    outreach: 'mailout.domain_placeholder',
    audience: 'mail.domain_audience_placeholder',
  };
  // Each sender says whose it is, and the audience one how it is seen (136).
  const SENDER_LABEL: Record<MailDomainPurpose, string> = {
    outreach: 'mailout.sender_label_outreach',
    audience: 'mail.sender_label_audience',
  };
  const SENDER_HINT: Record<MailDomainPurpose, string> = {
    outreach: 'mailout.sender_hint',
    audience: 'mail.sender_audience_hint',
  };

  const add = createMutation({
    mutationFn: (purpose: MailDomainPurpose) =>
      mutateJSON<{ item: MailDomainItem }>('POST', '/api/mailout/domains', {
        workspace_id: workspaceId,
        purpose,
        domain: domainInput[purpose],
        from_local_part: localInput[purpose].trim() || DEFAULT_LOCAL[purpose],
        from_name: nameShown.trim() || null,
      }),
    onSuccess: (_r, purpose) => {
      domainInput[purpose] = '';
      nameInput = null;
    },
    onError: failed,
    onSettled: invalidate,
  });

  // ── Comprobar ──
  const check = createMutation({
    mutationFn: (id: string) => mutateJSON<{ item: MailDomainItem | null }>('POST', `/api/mailout/domains/${id}/check`),
    onSuccess: (r) => {
      const ok = r?.item?.verified_at;
      addToast({
        tone: ok ? 'success' : 'warning',
        message: t(ok ? 'mailout.verified_toast' : 'mailout.pending_toast', locale),
      });
    },
    onError: failed,
    onSettled: invalidate,
  });

  // ── Remitente ──
  let senderDraft = $state<Record<string, { local: string; name: string }>>({});
  function draftOf(d: MailDomainItem) {
    return senderDraft[d.id] ?? { local: d.from_local_part, name: d.from_name ?? data?.workspace_name ?? '' };
  }
  function editDraft(d: MailDomainItem, patch: Partial<{ local: string; name: string }>) {
    senderDraft = { ...senderDraft, [d.id]: { ...draftOf(d), ...patch } };
  }
  function senderDirty(d: MailDomainItem): boolean {
    const s = senderDraft[d.id];
    if (!s) return false;
    return s.local.trim() !== d.from_local_part || s.name.trim() !== (d.from_name ?? data?.workspace_name ?? '');
  }

  const savedSender = new SaveFlash();

  /** The sender is one value in two fields: it is saved when the caret
      leaves the pair, not between them. */
  function commitSender(ev: FocusEvent, d: MailDomainItem) {
    const group = ev.currentTarget as HTMLElement;
    if (group.contains(ev.relatedTarget as Node | null)) return;
    if (senderDirty(d) && !$saveSender.isPending) $saveSender.mutate(d);
  }

  const saveSender = createMutation({
    mutationFn: (d: MailDomainItem) => {
      const s = draftOf(d);
      // El nombre del espacio es el de por defecto: guardarlo igual es null.
      const name = s.name.trim();
      return mutateJSON('PATCH', `/api/mailout/domains/${d.id}`, {
        from_local_part: s.local.trim().toLowerCase(),
        from_name: name && name !== data?.workspace_name ? name : null,
      });
    },
    onSuccess: (_r, d) => {
      const { [d.id]: _gone, ...rest } = senderDraft;
      senderDraft = rest;
      // In place, like the rest of Ajustes (ADR-139 p7): «guardado» in its row.
      savedSender.show(d.id);
    },
    onError: failed,
    onSettled: invalidate,
  });

  const remove = createMutation({
    mutationFn: (id: string) => mutateJSON('DELETE', `/api/mailout/domains/${id}`),
    onError: failed,
    onSettled: invalidate,
  });

  let copied = $state<string | null>(null);
  async function copy(key: string, value: string) {
    if (await copyText(value)) {
      copied = key;
      setTimeout(() => {
        if (copied === key) copied = null;
      }, 1500);
    }
  }
</script>

{#if workspaceId}
  <section class="set-group" data-testid="mailout-domain">
    <BlockHead title={t('mailout.domain_kicker', locale)} count={t('mailout.domain_title', locale)} />
    <p class="md-intro">{t('mailout.domain_intro', locale)}</p>

    {#if simulated}
      <div class="md-sim">
        <MailoutTestMode title={t('mailout.simulated_title', locale)} body={t('mailout.simulated_body', locale)} />
      </div>
    {/if}
    {#if data && !data.configured && canManage}
      <p class="md-off">{t('mailout.not_configured', locale)}</p>
    {/if}

    <div class="set-group__body">
      {#if $query.isLoading}
        <p class="muted">{t('mailout.loading', locale)}</p>
      {:else}
        {#each PURPOSES as purpose (purpose)}
          <div class="md-purpose" data-purpose={purpose} data-testid={`mailout-domain-${purpose}`}>
            <h3 class="block-title block-title--s">{t(`mail.domain_purpose_${purpose}`, locale)}</h3>
            {#if purpose === 'audience'}<p class="set-row__hint">{t('mail.domain_purpose_audience_hint', locale)}</p>{/if}
            {#each byPurpose[purpose] as d (d.id)}
              {@render domainBlock(d)}
            {/each}

            {#if byPurpose[purpose].length === 0 && !canManage}
              <p class="muted">{t('mailout.admin_only', locale)}</p>
            {/if}

            {#if byPurpose[purpose].length === 0 && canManage}
              {@render addForm(purpose)}
            {/if}
          </div>
        {/each}
      {/if}
    </div>
  </section>
{/if}

{#snippet addForm(purpose: MailDomainPurpose)}
  <form
    class="md-add"
    onsubmit={(e) => {
      e.preventDefault();
      $add.mutate(purpose);
    }}
  >
    <div class="set-row">
      <div class="set-row__lead">
        <label class="set-row__label" for={`md-domain-${purpose}`}>{t('mailout.domain_label', locale)}</label>
        <div class="set-row__hint">{t(purpose === 'audience' ? 'mail.domain_audience_hint' : 'mailout.domain_hint_generic', locale)}</div>
      </div>
      <div class="set-row__ctrl">
        <Field id={`md-domain-${purpose}`}>
          <input
            id={`md-domain-${purpose}`}
            type="text"
            inputmode="url"
            autocomplete="off"
            spellcheck="false"
            maxlength="253"
            placeholder={t(DOMAIN_PLACEHOLDER[purpose], locale)}
            bind:value={domainInput[purpose]}
            disabled={$add.isPending || !data?.configured}
          />
        </Field>
      </div>
    </div>
    <div class="set-row">
      <div class="set-row__lead">
        <label class="set-row__label" for={`md-local-${purpose}`}>{t(SENDER_LABEL[purpose], locale)}</label>
        <div class="set-row__hint">{t(SENDER_HINT[purpose], locale)}</div>
      </div>
      <div class="set-row__ctrl"><div class="md-sender">
        <Field id={`md-name-${purpose}`}>
          <input
            id={`md-name-${purpose}`}
            type="text"
            maxlength="100"
            aria-label={t('mailout.sender_name', locale)}
            placeholder={t('mailout.sender_name', locale)}
            value={nameShown}
            oninput={(e) => (nameInput = e.currentTarget.value)}
            disabled={$add.isPending || !data?.configured}
          />
        </Field>
        <div class="md-addr">
          <Field id={`md-local-${purpose}`}>
            <input
              id={`md-local-${purpose}`}
              type="text"
              maxlength="64"
              autocomplete="off"
              spellcheck="false"
              bind:value={localInput[purpose]}
              disabled={$add.isPending || !data?.configured}
            />
            {#snippet suffix()}@{domainInput[purpose].trim().toLowerCase() || t('mailout.your_domain', locale)}{/snippet}
          </Field>
        </div>
      </div></div>
    </div>
    <div class="md-actions">
      <Button size="s" type="submit" disabled={!domainInput[purpose].trim() || $add.isPending || !data?.configured}>
        {t('mailout.add_domain', locale)}
      </Button>
    </div>
  </form>
{/snippet}

{#snippet domainBlock(d: MailDomainItem)}
  {@const state = domainState(d)}
  <div class="set-row" data-testid="mailout-domain-row">
    <div class="set-row__lead">
      <div class="set-row__label">{t('mailout.domain_label', locale)}</div>
      <div class="set-row__hint">
        {#if d.checked_at && state !== 'pending'}{t('mailout.checked_at', locale, { when: dayMonthYearTs(d.checked_at) })}{/if}
      </div>
    </div>
    <div class="set-row__ctrl md-domain">
      <span class="md-domain__name">{d.domain}</span>
      <span data-testid="mailout-domain-state"><Badge tone={STATE_TONE[state]}>{t(STATE_LABEL[state], locale)}</Badge></span>
    </div>
  </div>

  <div class="set-row">
    <div class="set-row__lead">
      <div class="set-row__label">{t(SENDER_LABEL[d.purpose ?? 'outreach'], locale)}</div>
      <div class="set-row__hint">{t(SENDER_HINT[d.purpose ?? 'outreach'], locale)}</div>
    </div>
    <div class="set-row__ctrl"><div class="md-sender" onfocusout={(ev) => commitSender(ev, d)}>
      {#if canManage}
        <Field id={`md-name-${d.id}`}>
          <input
            id={`md-name-${d.id}`}
            type="text"
            maxlength="100"
            aria-label={t('mailout.sender_name', locale)}
            value={draftOf(d).name}
            oninput={(e) => editDraft(d, { name: e.currentTarget.value })}
          />
        </Field>
        <div class="md-addr">
          <Field id={`md-local-${d.id}`}>
            <input
              id={`md-local-${d.id}`}
              type="text"
              maxlength="64"
              aria-label={t(SENDER_LABEL[d.purpose ?? 'outreach'], locale)}
              autocomplete="off"
              spellcheck="false"
              value={draftOf(d).local}
              oninput={(e) => editDraft(d, { local: e.currentTarget.value })}
            />
            {#snippet suffix()}@{d.domain}{/snippet}
          </Field>
        </div>
        <SavedMark shown={savedSender.is(d.id)} />
      {:else}
        <span class="md-ro">{d.from_name ?? data?.workspace_name ?? ''} &lt;{senderAddress(d.from_local_part, d.domain)}&gt;</span>
      {/if}
    </div></div>
  </div>

  <div class="md-records">
    <div class="md-records__head">
      <p class="set-row__label">{t('mailout.records_title', locale)}</p>
      <p class="set-row__hint md-records__hint">{t('mailout.records_hint', locale)}</p>
    </div>
    <div class="md-table" role="table" aria-label={t('mailout.records_title', locale)}>
      <div class="md-tr md-tr--head" role="row">
        <span role="columnheader">{t('mailout.col_type', locale)}</span>
        <span role="columnheader">{t('mailout.col_name', locale)}</span>
        <span role="columnheader">{t('mailout.col_value', locale)}</span>
      </div>
      {#each d.dns_records as r, i (i)}
        {@const value = r.priority ? `${r.priority} ${r.value}` : r.value}
        <div class="md-tr" role="row" data-testid="mailout-dns-record">
          <span role="cell" class="md-type">
            <span>{r.type}</span>
            <span class="md-purpose">{t(PURPOSE_LABEL[r.purpose], locale)}</span>
          </span>
          <span role="cell" class="md-mono">
            {r.name}
            <button type="button" class="md-copy" onclick={() => copy(`${d.id}-${i}-n`, r.name)}>
              {copied === `${d.id}-${i}-n` ? t('mailout.copied', locale) : t('mailout.copy', locale)}
            </button>
          </span>
          <span role="cell" class="md-mono">
            {value}
            <button type="button" class="md-copy" onclick={() => copy(`${d.id}-${i}-v`, r.value)}>
              {copied === `${d.id}-${i}-v` ? t('mailout.copied', locale) : t('mailout.copy', locale)}
            </button>
          </span>
        </div>
      {/each}
    </div>
  </div>

  {#if canManage}
    <div class="md-actions">
      {#if state !== 'verified'}
        <Button size="s" disabled={$check.isPending} onclick={() => $check.mutate(d.id)}>
          {t('mailout.check', locale)}
        </Button>
      {/if}
      <Button size="s" variant="secondary" tone="warn" disabled={$remove.isPending} onclick={() => $remove.mutate(d.id)}>
        {t('mailout.remove', locale)}
      </Button>
    </div>
  {/if}
{/snippet}

<style>
  @layer components {
    .md-purpose {
      display: flex;
      flex-direction: column;
      gap: var(--space-s);
    }
    .md-purpose + .md-purpose {
      padding-block-start: var(--space-m);
      border-block-start: var(--border);
    }
    .md-intro {
      margin: 0 0 var(--space-s);
      color: var(--text-muted);
      font-size: var(--text-s);
      line-height: 1.55;
      max-inline-size: 60ch;
    }
    .md-sim {
      margin: 0 0 var(--space-m);
    }
    .md-off {
      margin: 0 0 var(--space-m);
      color: var(--text-muted);
      font-size: var(--text-s);
    }
    .md-domain {
      align-items: center;
    }
    .md-domain__name {
      font-size: var(--text-s);
      font-weight: 500;
      overflow-wrap: anywhere;
    }
    .md-sender {
      display: flex;
      flex-direction: column;
      align-items: stretch;
      gap: var(--space-xs);
      inline-size: 100%;
    }
    .md-sender > :global(button) {
      align-self: flex-start;
    }
    .md-ro {
      font-size: var(--text-s);
      overflow-wrap: anywhere;
    }
    .md-records {
      padding-block: var(--space-m);
      border-block-end: var(--line-hairline) solid var(--border-color-light);
    }
    .md-records__head p {
      margin: 0;
    }
    .md-records__hint {
      max-inline-size: 60ch;
      margin-block-end: var(--space-s);
    }
    .md-table {
      display: grid;
      grid-template-columns: max-content minmax(0, 1fr) minmax(0, 1.3fr);
      font-size: var(--text-xs);
    }
    .md-tr {
      display: contents;
    }
    .md-tr > [role='cell'],
    .md-tr > [role='columnheader'] {
      padding: var(--space-xs) var(--space-s) var(--space-xs) 0;
      border-block-start: var(--line-hairline) solid var(--border-color-light);
      min-inline-size: 0;
    }
    .md-tr--head > [role='columnheader'] {
      color: var(--text-faint);
      border-block-start: 0;
    }
    .md-type {
      display: flex;
      flex-direction: column;
      gap: var(--space-2xs);
    }
    .md-purpose {
      color: var(--text-faint);
    }
    .md-mono {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: var(--space-2xs);
      font-family: var(--font-mono, ui-monospace, monospace);
      overflow-wrap: anywhere;
      word-break: break-all;
    }
    .md-copy {
      appearance: none;
      padding: 0;
      border: 0;
      background: none;
      color: var(--text-muted);
      font: inherit;
      font-family: var(--font-sans);
      font-size: var(--text-xs);
      text-decoration: underline;
      text-underline-offset: 2px;
      cursor: pointer;
    }
    .md-copy:hover {
      color: var(--text-color);
    }
    .md-actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-xs);
      padding-block: var(--space-m);
    }
    .muted {
      margin: 0;
      color: var(--text-faint);
      font-size: var(--text-xs);
    }
    /* En una columna estrecha (el móvil, o 768 y 900 con el raíl y el menú de
       Ajustes) la tabla pasa a fichas: tipo arriba, nombre y valor debajo. */
    @container set-page (width < 31rem) {
      .md-table {
        grid-template-columns: minmax(0, 1fr);
      }
      .md-tr--head {
        display: none;
      }
      .md-tr > [role='cell'] {
        border-block-start: 0;
        padding-block: var(--space-2xs);
      }
      .md-tr > .md-type {
        flex-direction: row;
        gap: var(--space-xs);
        padding-block-start: var(--space-s);
        border-block-start: var(--line-hairline) solid var(--border-color-light);
      }
    }
  }
</style>
