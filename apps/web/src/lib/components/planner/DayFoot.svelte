<script module lang="ts">
  /** One upcoming thing, page-shaped: the page picks and labels them. */
  export type DayNextVM = {
    id: string;
    /** «19 jul» — the day it happens, already localized. */
    day: string;
    /** «show» / «show?» — certainty is in the word, geometry has no room here. */
    kind: string;
    name: string;
    city: string | null;
    country: string | null;
    project: {
      name: string;
      slug: string | null;
      initials?: string | null;
      accent?: string | null;
    } | null;
    href: string | null;
    held: boolean;
  };
</script>

<script lang="ts">
  /**
   * THE DAY'S FOOT — notes and next, one band, two columns (the design's
   * `.ag3day__marg`, risen from the right margin into the flow: notes get a
   * reading measure, next gets the narrow column).
   *
   * The lids fold, and A CLOSED LID STILL SAYS WHAT IT KEEPS («notes · 3»,
   * «next · 19 jul», «empty») — written law. Notes here are MY post-its
   * (ADR-093): always private, so the only word the writer needs is
   * `private` — before you write, the one thing to know is who will read
   * it. The team's signed notes are comms, and comms is not built.
   *
   * A lid with nothing to keep and nothing to do is not drawn (ADR-154):
   * «Después» without next things, like «pasos» without steps, and «Notas»
   * with none when the writer cannot be drawn. With nothing in either
   * column, no foot.
   *
   * `row` (ADR-342): the foot of the open day. No lids and no «después»: the
   * steps that wait on the day, the notes, and the writer as one row, its
   * placeholder naming the day and «privada» at its end.
   */
  import { tick } from 'svelte';
  import type { NoteEvent } from '$lib/month-events';
  import { dayStepsShown } from '$lib/day-open';
  import { appLocale, t } from '$lib/i18n';
  import { accentVarFor } from '$lib/utils/accent';
  import IdentityMark from '$lib/components/IdentityMark.svelte';
  import PlannerSteps, { type StepVM } from '$lib/components/planner/PlannerSteps.svelte';

  interface Props {
    notes: NoteEvent[];
    /** Absent feed (pre-migration DB) ⇒ the writer is not drawn. */
    canWrite: boolean;
    onCreate: (body: string) => Promise<boolean>;
    onDelete: (id: string) => void;
    next: DayNextVM[];
    /** The next steps that wait on this day (ADR-138 § 6); none, no lid. */
    steps?: StepVM[];
    stepsWord?: string;
    notesWord?: string;
    nextWord?: string;
    emptyWord?: string;
    privateWord?: string;
    placeholder?: string;
    deleteLabel?: string;
    /** The open day's foot: one row, no lids (ADR-342). */
    row?: boolean;
    /** «15 pasos más»: the open day lists a few steps; the rest come on a touch. */
    moreWord?: (n: number) => string;
  }

  let {
    notes,
    canWrite,
    onCreate,
    onDelete,
    next,
    steps = [],
    stepsWord = t('planner.steps', appLocale()),
    notesWord = t('planner.agenda_notes', appLocale()),
    nextWord = t('planner.day_next', appLocale()),
    emptyWord = t('planner.lid_empty', appLocale()),
    privateWord = t('planner.note_private', appLocale()),
    placeholder = t('planner.note_placeholder', appLocale()),
    deleteLabel = t('planner.note_delete', appLocale()),
    row = false,
    moreWord = (n: number) => t('planner.day_steps_more', appLocale(), { n }),
  }: Props = $props();

  let notesOpen = $state(true);
  let nextOpen = $state(true);
  let stepsOpen = $state(true);
  let draft = $state('');
  /* The open day never buries its note under a list (revisión 234, B1): a few
     steps, and «N pasos más» brings the rest where they are, once. */
  let allSteps = $state(false);
  let stepsCut = $derived(row && !allSteps ? dayStepsShown(steps) : { shown: steps, more: 0 });
  let stepsBox = $state<HTMLElement>();
  async function moreSteps() {
    const at = stepsCut.shown.length;
    allSteps = true;
    await tick();
    stepsBox?.querySelectorAll<HTMLElement>('li > *')[at]?.focus();
  }
  let pending = $state(false);

  async function save() {
    const body = draft.trim();
    if (!body || pending) return;
    pending = true;
    const ok = await onCreate(body);
    pending = false;
    if (ok) draft = '';
  }
  function onKeydown(e: KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void save();
    }
  }
</script>

{#snippet noteList()}
  {#each notes as n (n.id)}
    <div class="df__note">
      <p class="df__note-body">{n.body}</p>
      <button type="button" class="df__note-x" aria-label={deleteLabel} onclick={() => onDelete(n.id)}
        >×</button
      >
    </div>
  {/each}
{/snippet}

{#if row}
  {#if steps.length > 0}<div bind:this={stepsBox}><PlannerSteps steps={stepsCut.shown} label={stepsWord} /></div>{/if}
  {#if stepsCut.more > 0}<button type="button" class="df__more" data-testid="day-open-steps-more" onclick={moreSteps}>{moreWord(stepsCut.more)}</button>{/if}
  {@render noteList()}
  {#if canWrite}
    <label class="df__row">
      <textarea class="df__input" rows="1" {placeholder} bind:value={draft} disabled={pending} onkeydown={onKeydown}></textarea>
      <span class="df__aud">{privateWord}</span>
    </label>
  {/if}
{:else if canWrite || notes.length > 0 || steps.length > 0 || next.length > 0}
<div class="df">
  {#if canWrite || notes.length > 0}
  <section class="df__col df__col--notes">
    <!-- The lid: fold state + the count, one row, one button. -->
    <button type="button" class="lid" aria-expanded={notesOpen} onclick={() => (notesOpen = !notesOpen)}>
      <span class="lid__w">{notesWord}</span>
      <span class="lid__n">{notes.length === 0 ? emptyWord : notes.length}<span class="lid__sign" aria-hidden="true">{notesOpen ? '▴' : '▾'}</span></span>
    </button>
    {#if notesOpen}
      {#if canWrite}
        <div class="df__writer">
          <textarea
            class="df__input"
            rows="1"
            {placeholder}
            bind:value={draft}
            disabled={pending}
            onkeydown={onKeydown}
          ></textarea>
          <p class="df__aud">{privateWord}</p>
        </div>
      {/if}
      {@render noteList()}
    {/if}
  </section>
  {/if}

  {#if steps.length > 0 || next.length > 0}
  <section class="df__col df__col--next">
    {#if steps.length > 0}
      <button type="button" class="lid" aria-expanded={stepsOpen} onclick={() => (stepsOpen = !stepsOpen)}>
        <span class="lid__w">{stepsWord}</span>
        <span class="lid__n">{steps.length}<span class="lid__sign" aria-hidden="true">{stepsOpen ? '▴' : '▾'}</span></span>
      </button>
      {#if stepsOpen}<PlannerSteps {steps} label={stepsWord} />{/if}
    {/if}
    {#if next.length > 0}
    <button type="button" class="lid" aria-expanded={nextOpen} onclick={() => (nextOpen = !nextOpen)}>
      <span class="lid__w">{nextWord}</span>
      <span class="lid__n">{next[0].day}<span class="lid__sign" aria-hidden="true">{nextOpen ? '▴' : '▾'}</span></span>
    </button>
    {/if}
    {#if nextOpen && next.length > 0}
      {#each next as it (it.id)}
        <svelte:element
          this={it.href ? 'a' : 'div'}
          class="df__nx"
          class:df__nx--held={it.held}
          {...it.href ? { href: it.href } : {}}
        >
          <span class="df__nx-meta">
            {#if it.project}<IdentityMark
                mini
                accent={accentVarFor(it.project)}
                name={it.project.name}
                initials={it.project.initials}
              />{/if}
            <span class="df__nx-kind">{it.kind}</span>
            <span class="df__nx-day">{it.day}</span>
          </span>
          <span class="df__nx-n">{it.name}</span>
          {#if it.city}<span class="df__nx-c">{it.city}{#if it.country}
              <em>{it.country}</em>{/if}</span
          >{/if}
        </svelte:element>
      {/each}
    {/if}
  </section>
  {/if}
</div>
{/if}

<style>
  @layer components {
    .df {
      display: grid;
      /* Notes carry prose — the reading measure; next is the narrow column. */
      grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr);
      gap: var(--space-l);
      margin-block-start: var(--space-m);
    }
    .df__col {
      min-inline-size: 0;
    }
    /* The lid lives in `styles/lid.css`: one fold mechanism for the whole
       tool, shared with the running order. */
    /* ── Notes · mine, always private (ADR-093) ──────────────────────── */
    .df__writer {
      padding-block: var(--space-s) var(--space-2xs);
    }
    .df__input {
      display: block;
      inline-size: 100%;
      padding: 0;
      border: 0;
      background: none;
      resize: none;
      font-family: var(--font-display);
      font-style: italic;
      font-size: var(--text-s);
      line-height: 1.45;
      color: var(--text-color);
      field-sizing: content;
    }
    .df__input:focus {
      outline: none;
    }
    .df__input::placeholder {
      color: var(--text-faint);
    }
    /* Who will read it — the one thing to know before writing. */
    .df__aud {
      margin: var(--space-2xs) 0 0;
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      letter-spacing: var(--tracking-xl);
      text-transform: uppercase;
      color: var(--text-faint);
    }
    /* The open day's note: one row of 44 px, «privada» at its end. */
    .df__row {
      display: flex;
      align-items: center;
      gap: var(--space-s);
      min-block-size: var(--day-open-row);
      cursor: text;
    }
    .df__row .df__input {
      flex: 1;
    }
    .df__row .df__aud {
      margin: 0;
    }
    .df__note {
      position: relative;
      padding-block: var(--space-xs);
    }
    .df__note + .df__note {
      border-block-start: var(--line-hairline) dotted var(--border-color-light);
    }
    .df__note-body {
      margin: 0;
      padding-inline-end: var(--space-m);
      font-size: var(--text-s);
      line-height: 1.45;
      color: var(--text-color);
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    .df__note-x {
      position: absolute;
      inset-inline-end: 0;
      inset-block-start: var(--space-xs);
      padding: 0;
      border: 0;
      background: none;
      font-size: var(--text-xs);
      line-height: 1;
      color: var(--text-faint);
      cursor: pointer;
      opacity: 0;
      transition: opacity var(--duration-fast);
    }
    .df__note:hover .df__note-x,
    .df__note-x:focus-visible {
      opacity: 1;
    }
    /* Without hover, the way to delete is always there (revisión 234, C2). */
    @media (hover: none) {
      .df__note-x {
        opacity: 1;
      }
    }
    /* «N pasos más»: the steps the open day does not list yet, a row of 44 px. */
    .df__more {
      display: flex;
      align-items: center;
      inline-size: 100%;
      min-block-size: var(--day-open-row);
      padding: 0;
      border: 0;
      background: none;
      font: inherit;
      font-size: var(--text-s);
      color: var(--text-muted);
      cursor: pointer;
    }
    .df__more:hover {
      color: var(--heading-color);
    }
    .df__note-x:hover {
      color: var(--text-color);
    }
    /* A folded «pasos» lid above «después»: two lids, not one thick rule. */
    .lid + .lid {
      margin-block-start: var(--space-s);
    }
    /* ── Next · the days after this one, briefly ─────────────────────── */
    .df__nx {
      display: block;
      padding-block: var(--space-xs);
      text-decoration: none;
      color: inherit;
      min-inline-size: 0;
    }
    .df__nx + .df__nx {
      border-block-start: var(--line-hairline) dotted var(--border-color-light);
    }
    .df__nx-meta {
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      letter-spacing: var(--tracking-l);
      text-transform: uppercase;
      color: var(--text-faint);
    }
    .df__nx--held .df__nx-kind {
      font-style: italic;
    }
    .df__nx-n {
      display: block;
      margin-block-start: var(--line-hairline);
      font-family: var(--font-display);
      font-size: var(--text-m);
      color: var(--text-color);
      text-wrap: pretty;
    }
    .df__nx--held .df__nx-n {
      font-style: italic;
      color: var(--text-muted);
    }
    a.df__nx:hover .df__nx-n {
      text-decoration: none;
    }
    .df__nx-c {
      display: block;
      font-size: var(--text-xs);
      color: var(--text-faint);
    }
    .df__nx-c em {
      font-style: normal;
      letter-spacing: var(--tracking-l);
      margin-inline-start: var(--space-xs);
    }
    @media (max-width: 47.999rem) {
      .df {
        grid-template-columns: 1fr;
      }
    }
  }
</style>
