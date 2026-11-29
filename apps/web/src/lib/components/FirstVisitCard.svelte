<script lang="ts">
  /**
   * FirstVisitCard: la tarjeta de bienvenida de una sección (ayuda contextual,
   * enfoque A). Dentro de la página, arriba, la primera vez: qué responde la
   * sección, «Entendido» y, si hay pasos, «Enséñame». Sale una vez por persona
   * (`help_seen`) y vuelve con el «?» del menú de la cuenta (ADR-203 § 1).
   *
   * «Enséñame» es el `Spotlight`: tres pasos como mucho sobre los bloques
   * marcados con `data-help-step`. Un paso cuyo bloque no está dibujado se
   * salta. Al acabar, o con «Entendido», queda vista.
   *
   * Debajo, «Qué es cada cosa»: lo que antes decía la «i» de cada cabecera,
   * bloque a bloque (ADR-145 § 2). Plegado la primera vez, para que la
   * bienvenida siga siendo corta; abierto cuando la trae el «?», que es
   * cuando se ha pedido ayuda. Es el `details` del navegador.
   */
  import { tick } from 'svelte';
  import { t, appLocale } from '$lib/i18n';
  import { SECTION_CONCEPTS, cardKey, cardVisible, conceptKeys, presentSteps, type HelpSection, type TourStep } from '$lib/help';
  import { help, ensureHelp, markHelpSeen } from '$lib/help-seen.svelte';
  import Spotlight from '$lib/components/Spotlight.svelte';

  interface Props {
    section: HelpSection;
    /** Los `data-help-step` de cada paso, en orden; sin ellos no hay «Enséñame». */
    steps?: readonly string[];
    /** Antes del recorrido: lleva la página a donde están los bloques (la Temporada del Planificador). */
    onbeforetour?: () => void | Promise<void>;
    /** Una línea más (o varias), ya traducida, para quien la necesita (en Cuentas: los datos fiscales, y quien administra). */
    note?: string | readonly (string | null)[] | null;
  }
  let { section, steps = [], onbeforetour, note = null }: Props = $props();

  const locale = appLocale();
  const id = $props.id();
  let key = $derived(cardKey(section));
  let notes = $derived((Array.isArray(note) ? note : [note]).filter((line): line is string => !!line));
  let visible = $derived(cardVisible(help, key));
  let terms = $derived(SECTION_CONCEPTS[section].map(conceptKeys));

  let headEl: HTMLElement | undefined = $state();
  let tour = $state<TourStep[] | null>(null);

  $effect(() => {
    void ensureHelp();
  });

  // The «?» opened it: the reader goes where it opened.
  $effect(() => {
    if (help.reopened === key) tick().then(() => headEl?.focus());
  });

  async function startTour() {
    await onbeforetour?.();
    await tick();
    const list = presentSteps(
      steps.map((target, i) => ({ target, text: t(`help.card.${section}_step_${i + 1}`, locale) })),
      (target) => document.querySelector(`[data-help-step="${target}"]`) !== null,
    );
    if (list.length === 0) return done();
    tour = list;
  }

  function done() {
    tour = null;
    markHelpSeen(key);
    // Back to the account menu, whose «?» brings it back (ADR-203 § 1), so
    // the keyboard is not dropped on the body: the one on screen (the top
    // bar's on a phone, the rail's beside it).
    tick().then(() =>
      [...document.querySelectorAll<HTMLElement>('[data-help-return]')]
        .find((el) => el.offsetParent !== null)
        ?.focus({ preventScroll: true }),
    );
  }
</script>

{#if tour}
  <Spotlight steps={tour} ondone={done} />
{:else if visible}
  <aside class="welcome" aria-labelledby={`${id}-h`} data-testid="first-visit-card" data-section={section}>
    <h2 class="welcome__title" id={`${id}-h`} tabindex="-1" bind:this={headEl}>{t(`help.card.${section}`, locale)}</h2>
    <p class="welcome__body">{t(`help.card.${section}_body`, locale)}</p>
    {#each notes as line (line)}<p class="welcome__body">{line}</p>{/each}
    {#if terms.length > 0}
      <details class="welcome__terms" open={help.reopened === key} data-testid="help-terms">
        <summary>{t('help.terms', locale)}</summary>
        <dl>
          {#each terms as term (term.title)}
            <div class="welcome__term">
              <dt>{t(term.title, locale)}</dt>
              <dd>{t(term.body, locale)}</dd>
              {#if term.lines}{#each term.lines as line (line.label)}<dd class="welcome__line"
                    ><b>{t(line.label, locale)}:</b> {t(line.text, locale)}</dd
                  >{/each}{/if}
              {#if term.more}<dd class="welcome__line">{t(term.more, locale)}</dd>{/if}
            </div>
          {/each}
        </dl>
      </details>
    {/if}
    <p class="welcome__acts">
      <button type="button" class="btn--primary btn--s" onclick={done}>{t('help.got_it', locale)}</button>
      {#if steps.length > 0}
        <button type="button" class="btn--secondary btn--s" onclick={startTour}>{t('help.show_me', locale)}</button>
      {/if}
    </p>
  </aside>
{/if}

<style>
  @layer components {
    /* The paper, the title and the body are the welcome's (base.css § Welcome),
       shared with Hoy's start list. */
    .welcome__title:focus {
      outline: none;
    }
    .welcome__title:focus-visible {
      outline: var(--focus-width) solid var(--focus-color);
      outline-offset: var(--focus-offset);
    }
    /* What each block is: the «i» of the heads, gathered (ADR-145 § 2). The
       term speaks like the block head it names; its text like the card's. */
    .welcome__terms {
      max-inline-size: 60ch;
    }
    .welcome__terms summary {
      color: var(--text-muted);
      font-size: var(--text-s);
      cursor: pointer;
    }
    .welcome__terms summary:hover {
      color: var(--text-color);
    }
    .welcome__terms dl {
      display: grid;
      gap: var(--space-s);
      margin: var(--space-s) 0 0;
    }
    .welcome__term dt {
      color: var(--heading-color);
      font-size: var(--text-s);
      font-weight: 600;
    }
    .welcome__term dd {
      margin: 0;
      color: var(--text-dark-muted);
      font-size: var(--text-s);
    }
    .welcome__line {
      margin-block-start: var(--space-2xs);
    }
    .welcome__line b {
      color: var(--text-color);
      font-weight: 600;
    }
  }
</style>
