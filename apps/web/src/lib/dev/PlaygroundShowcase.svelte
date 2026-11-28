<script lang="ts">
  import Slip from '../components/planner/Slip.svelte';
  import type { Slip as SlipVM, SlipKind } from '../month-events';
  import Button from '../components/Button.svelte';
  import LinkButton from '../components/LinkButton.svelte';
  import Input from '../components/Input.svelte';
  import Checkbox from '../components/Checkbox.svelte';
  import Radio from '../components/Radio.svelte';
  import Chip from '../components/Chip.svelte';
  import Badge from '../components/Badge.svelte';
  import Avatar from '../components/Avatar.svelte';
  import Select from '../components/Select.svelte';
  import Segmented from '../components/Segmented.svelte';
  import Textarea from '../components/Textarea.svelte';
  import Dialog from '../components/Dialog.svelte';
  import Toast, { addToast } from '../components/Toast.svelte';
  import Tooltip from '../components/Tooltip.svelte';
  import Menu, { type MenuAction } from '../components/Menu.svelte';
  import Pill from '../components/Pill.svelte';
  import TagChip from '../components/TagChip.svelte';
  import StateBadge from '../components/StateBadge.svelte';
  import ThemeToggle from '../components/ThemeToggle.svelte';
  import ProductionStub from '../components/ProductionStub.svelte';
  import JsonKV from '../components/JsonKV.svelte';
  import { accentVar } from '$lib/utils/accent';

  let counter = $state(0);
  let asyncLoading = $state(false);
  let liveText = $state('');
  let priceValue = $state('');
  let agreeChecked = $state(false);
  let selectedColor = $state('primary');
  let activeFilter = $state<'all' | 'live' | 'kept' | 'parked'>('all');
  let tags = $state(['draft', 'urgent', '2026-27']);

  function removeTag(tag: string) {
    tags = tags.filter((t) => t !== tag);
  }
  let termsAccepted = $state(false);
  let termsSubmitAttempted = $state(false);
  let termsError = $derived(
    termsSubmitAttempted && !termsAccepted
      ? 'You must accept to continue.'
      : undefined
  );

  async function fakeAsync() {
    asyncLoading = true;
    await new Promise((r) => setTimeout(r, 1200));
    asyncLoading = false;
  }

  // Select demo state
  let seasonValue = $state('2026-27');
  let priorityValue = $state('');
  let regionValue = $state('eu');
  let closedSeasonValue = $state('');
  let closedSeasonError = $derived(
    closedSeasonValue === '2024-25' || closedSeasonValue === '2025-26'
      ? 'This season is closed.'
      : undefined
  );
  const seasons = [
    { value: '2024-25', label: '2024-25' },
    { value: '2025-26', label: '2025-26' },
    { value: '2026-27', label: '2026-27' },
    { value: '2027-28', label: '2027-28' },
  ];
  const priorities = [
    { value: 'low', label: 'Low' },
    { value: 'normal', label: 'Normal' },
    { value: 'high', label: 'High' },
    { value: 'critical', label: 'Critical', disabled: true },
  ];

  // Dialog demo state
  let formOpen = $state(false);
  let formType = $state('performance');
  let formProject = $state('sirena');
  let formDirection = $state('outbound');
  let formMulti = $state(false);
  let dialogBasicOpen = $state(false);
  let dialogConfirmOpen = $state(false);
  let dialogLargeOpen = $state(false);
  let dialogResult = $state<string | null>(null);

  // Menu demo
  const menuItems: MenuAction[] = [
    { label: 'Edit', onclick: () => addToast({ tone: 'info', message: 'Edit clicked' }) },
    { label: 'Duplicate', onclick: () => addToast({ tone: 'info', message: 'Duplicate clicked' }) },
    { label: 'Archive', onclick: () => addToast({ tone: 'warning', message: 'Archived' }) },
    { label: 'Pin', disabled: true },
    { label: 'Delete', danger: true, onclick: () => addToast({ tone: 'danger', message: 'Deleted' }) },
  ];
  /* ── THE SLIP · the four certainties, in one place ─────────────────────
     The point of this block is the COMPARISON: four certainties side by side
     is the only way to see whether the geometry really states them, which is
     the invariant the whole Planner v3 design hangs on (ADR-095 §0). */
  const SLIP_PROJ = {
    id: 'p1',
    slug: 'mamemi',
    name: 'MaMeMi',
    accent: null,
    initials: 'MM',
    workspace_id: 'ws1',
  };
  function mkSlip(over: Partial<SlipVM> = {}): SlipVM {
    return {
      id: 's1',
      kind: 'show',
      cert: 'confirmed',
      name: 'Teatre Principal',
      lead: null,
      subtitle: null,
      city: 'Terrassa',
      country: 'ES',
      time: { primary: '20h', end: null, secondary: null },
      project: SLIP_PROJ,
      hold: null,
      href: null,
      title: 'Teatre Principal — confirmed · 20h',
      ...over,
    };
  }
  const SLIP_KIND = (k: SlipKind) =>
    ({ show: 'show', rehearsal: 'rehearsal', residency: 'residency', travel_day: 'travel', press: 'press', day_off: 'day off', other: 'other' })[k] ?? k;
  /* `state = opt || hold` in the prototype — and nothing else. A PROPOSED slip
     carries no word either: the `?` on the kind word already says it, and a
     second `option` under it is the same fact twice, forty pixels apart. */
  const SLIP_STATE = (s: SlipVM) => {
    if (s.cert === 'released') return 'let go';
    if (s.cert === 'hold') return '1st hold · expires Mon';
    return null; // firm and proposed both say nothing — ADR-095 §4
  };
  const SLIP_CELLS = [143, 126, 85];

</script>

<main class="playground">
  <header class="playground__header">
    <h1>Component Playground</h1>
    <p class="text--s text--dark-muted">
      Dev-only. Hot reload from <code>src/components/</code>.
    </p>
  </header>


  <section class="playground__section">
    <h2 class="h3">Slip — the four certainties (ADR-095)</h2>
    <p class="text--s text--dark-muted">
      Geometry states the certainty. Firm carries no word at all; held and
      proposed carry the grain and lean; released is struck and dotted.
    </p>
    <div class="playground__slips">
      {#each ['confirmed', 'hold', 'proposed', 'released'] as const as cert (cert)}
        <div class="playground__cell" style="inline-size: 143px">
          <Slip
            slip={mkSlip({ cert })}
            kindLabel={SLIP_KIND}
            stateLabel={SLIP_STATE}
            stateUrgent={cert === 'hold'}
            showCountry={false}
          />
        </div>
      {/each}
    </div>

    <h2 class="h3">Slip — bare, on a card that is not its own (Desk «next up», the rail)</h2>
    <p class="text--s text--dark-muted">
      No paper of its own: the doubt stays in the words, the ground is the card's.
    </p>
    <div class="playground__slips">
      {#each ['confirmed', 'hold', 'proposed'] as const as cert (cert)}
        <div class="playground__cell playground__cell--wash" style="inline-size: 320px" data-testid="bare-{cert}">
          <Slip
            slip={mkSlip({ cert, name: 'Sala Apolo', city: 'Barcelona', country: 'ES' })}
            kindLabel={SLIP_KIND}
            stateLabel={SLIP_STATE}
            showCountry
            ground="bare"
            size="l"
            guess={cert !== 'confirmed'}
            cast={[]}
            noCastWord="no cast"
          />
        </div>
      {/each}
    </div>

    <h2 class="h3">Slip — the cell decides what it can afford</h2>
    <p class="text--s text--dark-muted">
      Measured, never declared: 143px (sidebar closed) keeps the second clock,
      126px drops it, 85px is the brief's narrow cell.
    </p>
    <div class="playground__slips">
      {#each SLIP_CELLS as w (w)}
        <div class="playground__cell" style="inline-size: {w}px">
          <Slip
            slip={mkSlip({
              name: 'Teatre Nacional de Catalunya',
              city: 'London',
              country: 'GB',
              time: { primary: '19h', end: '20h30', secondary: '20h–21h30 here' },
            })}
            kindLabel={SLIP_KIND}
            stateLabel={SLIP_STATE}
            showCountry={true}
          />
        </div>
      {/each}
    </div>

    <h2 class="h3">Slip — a gig keeps its step over every other kind</h2>
    <div class="playground__slips">
      {#each ['show', 'rehearsal', 'travel_day', 'press'] as const as k (k)}
        <div class="playground__cell" style="inline-size: 143px">
          <Slip
            slip={mkSlip({
              kind: k,
              name: k === 'show' ? 'Teatre Principal' : 'Sala d’assaig',
              time: k === 'travel_day' ? null : { primary: '10h', end: null, secondary: null },
            })}
            kindLabel={SLIP_KIND}
            stateLabel={SLIP_STATE}
          />
        </div>
      {/each}
    </div>
  </section>

  <section class="playground__section">
    <h2 class="h3">Button — variants</h2>
    <div class="playground__row">
      <Button variant="primary">Primary</Button>
      <Button variant="secondary">Secondary</Button>
      <Button variant="quiet">Quiet</Button>
    </div>
  </section>

  <section class="playground__section">
    <h2 class="h3">Button — warn modifier (combinable)</h2>
    <p class="text--s text--dark-muted">
      <code>tone="warn"</code> repaints text + border to danger; combinable
      with any variant for destructive secondary actions.
    </p>
    <div class="playground__row">
      <Button variant="secondary" tone="warn">Leave workspace</Button>
      <Button variant="secondary" tone="warn" size="s">Cancel plan</Button>
      <Button variant="quiet" tone="warn">Delete</Button>
    </div>
  </section>

  <section class="playground__section">
    <h2 class="h3">Button — sizes</h2>
    <div class="playground__row">
      <Button size="xs">XS</Button>
      <Button size="s">S (default)</Button>
    </div>
    <div class="playground__row">
      <Button variant="secondary" size="xs">XS</Button>
      <Button variant="secondary" size="s">S</Button>
    </div>
  </section>

  <section class="playground__section">
    <h2 class="h3">Button — states</h2>
    <div class="playground__row">
      <Button>Default</Button>
      <Button disabled>Disabled</Button>
      <Button loading>Loading</Button>
      <Button variant="secondary" disabled>Disabled outline</Button>
      <Button variant="secondary" loading>Loading outline</Button>
    </div>
  </section>

  <section class="playground__section">
    <h2 class="h3">Button — snippets (lead, tail)</h2>
    <div class="playground__row">
      <Button>
        {#snippet lead()}<span aria-hidden="true">←</span>{/snippet}
        Back
      </Button>
      <Button>
        Continue
        {#snippet tail()}<span aria-hidden="true">→</span>{/snippet}
      </Button>
      <Button variant="secondary">
        {#snippet lead()}<span aria-hidden="true">+</span>{/snippet}
        Add item
      </Button>
      <Button variant="secondary">
        Filter
        {#snippet tail()}<span aria-hidden="true">▾</span>{/snippet}
      </Button>
    </div>
  </section>

  <section class="playground__section">
    <h2 class="h3">Button — interactive</h2>
    <div class="playground__row">
      <Button onclick={() => counter++}>Click ({counter})</Button>
      <Button variant="secondary" onclick={() => (counter = 0)}>Reset</Button>
      <Button loading={asyncLoading} onclick={fakeAsync}>
        Async (1.2s)
      </Button>
    </div>
  </section>

  <section class="playground__section">
    <h2 class="h3">LinkButton</h2>
    <div class="playground__row">
      <LinkButton href="/login">Internal</LinkButton>
      <LinkButton href="https://astro.build" target="_blank" variant="secondary">
        External
        {#snippet tail()}<span aria-hidden="true">↗</span>{/snippet}
      </LinkButton>
      <LinkButton href="/h/conversations">Conversations</LinkButton>
    </div>
  </section>

  <section class="playground__section">
    <h2 class="h3">Input — basics</h2>
    <Input label="Email" name="email" type="email" placeholder="you@hour.com" />
    <Input
      label="Password"
      name="password"
      type="password"
      placeholder="••••••••"
      required
    />
    <Input
      label="Search"
      name="search"
      type="search"
      placeholder="Search conversations..."
    />
  </section>

  <section class="playground__section">
    <h2 class="h3">Input — size modifiers</h2>
    <p class="text--s text--dark-muted">
      <code>.input--short</code> caps at 160px (pronouns, short fields).
      <code>.input--tight</code> 80px (time, codes, short numerics).
    </p>
    <div class="playground__row playground__row--start">
      <input
        class="input--short"
        type="text"
        placeholder="he/him"
        aria-label="Pronouns"
      />
      <input
        class="input--tight"
        type="text"
        value="22:00"
        aria-label="Time"
      />
      <input
        class="input--tight"
        type="text"
        value="08:00"
        aria-label="Time"
      />
    </div>
  </section>

  <section class="playground__section">
    <h2 class="h3">Input — states</h2>
    <Input label="Default" placeholder="Type something" />
    <Input
      label="With helper"
      placeholder="..."
      helper="Lowercase letters and dashes only."
    />
    <Input
      label="With error"
      placeholder="..."
      value="invalid email"
      error="Email format is invalid."
    />
    <Input
      label="Disabled"
      placeholder="Cannot edit"
      disabled
      value="locked content"
    />
    <Input label="Loading" placeholder="Checking availability..." loading />
  </section>

  <section class="playground__section">
    <h2 class="h3">Input — prefix / suffix</h2>
    <Input label="Price" type="number" placeholder="0" bind:value={priceValue}>
      {#snippet prefix()}€{/snippet}
      {#snippet suffix()}/mo{/snippet}
    </Input>
    <Input label="URL slug" placeholder="my-show">
      {#snippet prefix()}hour.zerosense.studio/h/marco-rubiol/{/snippet}
    </Input>
    <Input label="Search" type="search" placeholder="Find a person...">
      {#snippet prefix()}<span aria-hidden="true">⌕</span>{/snippet}
    </Input>
  </section>

  <section class="playground__section">
    <h2 class="h3">Input — interactive (bind)</h2>
    <Input label="Live value" bind:value={liveText} placeholder="Type here" />
    <p class="text--s text--dark-muted">
      Current value: <code>{liveText || '(empty)'}</code>
    </p>
  </section>

  <section class="playground__section">
    <h2 class="h3">Checkbox — basics</h2>
    <Checkbox label="I accept the terms" />
    <Checkbox label="Send me updates" checked />
    <Checkbox label="Indeterminate (e.g. select all)" indeterminate />
    <Checkbox label="Disabled" disabled />
    <Checkbox label="Disabled checked" disabled checked />
  </section>

  <section class="playground__section">
    <h2 class="h3">Checkbox — with helper / error</h2>
    <Checkbox
      label="Enable two-factor auth"
      helper="Recommended for security."
    />
    <Checkbox
      label="I accept the terms"
      bind:checked={termsAccepted}
      error={termsError}
    />
    <div class="playground__row">
      <Button
        size="s"
        onclick={() => (termsSubmitAttempted = true)}
      >
        Try submit
      </Button>
      <Button
        variant="secondary"
        size="s"
        onclick={() => {
          termsSubmitAttempted = false;
          termsAccepted = false;
        }}
      >
        Reset
      </Button>
    </div>
    <p class="text--s text--dark-muted">
      Click "Try submit" without ticking → error appears. Tick the box → error
      clears (because the parent re-evaluates).
    </p>
  </section>

  <section class="playground__section">
    <h2 class="h3">Checkbox — interactive (bind)</h2>
    <Checkbox label="Toggle me" bind:checked={agreeChecked} />
    <p class="text--s text--dark-muted">
      Status: <code>{agreeChecked ? 'on' : 'off'}</code>
    </p>
  </section>

  <section class="playground__section">
    <h2 class="h3">Radio — group</h2>
    <Radio
      name="palette"
      value="primary"
      label="Primary"
      bind:group={selectedColor}
    />
    <Radio
      name="palette"
      value="success"
      label="Success"
      bind:group={selectedColor}
    />
    <Radio
      name="palette"
      value="warning"
      label="Warning"
      bind:group={selectedColor}
    />
    <Radio
      name="palette"
      value="danger"
      label="Danger"
      bind:group={selectedColor}
      disabled
    />
    <p class="text--s text--dark-muted">
      Selected: <code>{selectedColor}</code>
    </p>
  </section>

  <section class="playground__section">
    <h2 class="h3">Badge — tones</h2>
    <p class="text--s text--dark-muted">
      Static visual indicators. Square (radius-s), no interactive states.
    </p>
    <div class="playground__row">
      <Badge>Neutral</Badge>
      <Badge tone="primary">Primary</Badge>
      <Badge tone="info">Info</Badge>
      <Badge tone="success">Success</Badge>
      <Badge tone="warning">Warning</Badge>
      <Badge tone="danger">Danger</Badge>
    </div>
  </section>

  <section class="playground__section">
    <h2 class="h3">Badge — sizes</h2>
    <div class="playground__row">
      <Badge size="xs" tone="primary">XS</Badge>
      <Badge size="s" tone="primary">S (default)</Badge>
      <Badge size="m" tone="primary">M</Badge>
    </div>
  </section>

  <section class="playground__section">
    <h2 class="h3">Badge — conversation status (real domain)</h2>
    <p class="text--s text--dark-muted">
      Mirrors the pills shown in the Conversations lens.
    </p>
    <div class="playground__row">
      <Badge tone="info">Contacted</Badge>
      <Badge tone="warning">In conversation</Badge>
      <Badge tone="neutral">Hold</Badge>
      <Badge tone="success">Confirmed</Badge>
      <Badge tone="danger">Declined</Badge>
      <Badge tone="primary">Recurring</Badge>
    </div>
  </section>

  <section class="playground__section">
    <h2 class="h3">Badge — with lead icon (status dot)</h2>
    <div class="playground__row">
      <Badge tone="success">
        {#snippet lead()}<span class="dot" aria-hidden="true"></span>{/snippet}
        Live
      </Badge>
      <Badge tone="info">
        {#snippet lead()}<span class="dot" aria-hidden="true"></span>{/snippet}
        Kept
      </Badge>
      <Badge tone="neutral">
        {#snippet lead()}<span class="dot" aria-hidden="true"></span>{/snippet}
        Parked
      </Badge>
      <Badge tone="warning">
        {#snippet lead()}<span class="dot" aria-hidden="true"></span>{/snippet}
        Pending
      </Badge>
      <Badge tone="danger">
        {#snippet lead()}<span class="dot" aria-hidden="true"></span>{/snippet}
        Blocked
      </Badge>
    </div>
  </section>

  <section class="playground__section">
    <h2 class="h3">Chip — filter pills (interactive, selected)</h2>
    <div class="playground__row">
      <Chip
        tone="neutral"
        selected={activeFilter === 'all'}
        onclick={() => (activeFilter = 'all')}
      >
        All
      </Chip>
      <Chip
        tone="success"
        selected={activeFilter === 'live'}
        onclick={() => (activeFilter = 'live')}
      >
        Live
      </Chip>
      <Chip
        tone="info"
        selected={activeFilter === 'kept'}
        onclick={() => (activeFilter = 'kept')}
      >
        Kept
      </Chip>
      <Chip
        tone="neutral"
        selected={activeFilter === 'parked'}
        onclick={() => (activeFilter = 'parked')}
      >
        Parked
      </Chip>
    </div>
    <p class="text--s text--dark-muted">
      Active filter: <code>{activeFilter}</code>
    </p>
  </section>

  <section class="playground__section">
    <h2 class="h3">Chip — removable</h2>
    <div class="playground__row">
      {#each tags as tag (tag)}
        <Chip
          tone="neutral"
          onRemove={() => removeTag(tag)}
          removeLabel={`Remove ${tag}`}
        >
          {tag}
        </Chip>
      {/each}
      {#if tags.length === 0}
        <Button
          variant="secondary"
          size="s"
          onclick={() => (tags = ['draft', 'urgent', '2026-27'])}
        >
          Reset tags
        </Button>
      {/if}
    </div>
  </section>

  <section class="playground__section">
    <h2 class="h3">Avatar — sizes</h2>
    <div class="playground__row">
      <Avatar size="xs" name="Marco Rubiol" />
      <Avatar size="s" name="Marco Rubiol" />
      <Avatar size="m" name="Marco Rubiol" />
      <Avatar size="l" name="Marco Rubiol" />
    </div>
  </section>

  <section class="playground__section">
    <h2 class="h3">Avatar — initials & tones</h2>
    <div class="playground__row">
      <Avatar name="Marco Rubiol" tone="primary" />
      <Avatar name="Anouk" tone="success" />
      <Avatar name="Pau Riba" tone="info" />
      <Avatar name="MaMeMi" tone="warning" />
      <Avatar name="X" tone="danger" />
      <Avatar tone="neutral" />
    </div>
  </section>

  <section class="playground__section">
    <h2 class="h3">Avatar — with image</h2>
    <div class="playground__row">
      <Avatar
        src="https://i.pravatar.cc/150?img=12"
        alt="Marco"
        size="m"
      />
      <Avatar
        src="https://i.pravatar.cc/150?img=47"
        alt="Anouk"
        size="m"
      />
      <Avatar
        src="https://broken-link.test/missing.png"
        name="Fallback Person"
        alt="Broken image fallback (browser shows alt or empty)"
      />
    </div>
  </section>

  <section class="playground__section">
    <h2 class="h3">As form submit</h2>
    <form
      class="form"
      onsubmit={(e) => {
        e.preventDefault();
        counter += 10;
      }}
    >
      <input type="text" placeholder="Type something" />
      <Button type="submit" variant="primary">Submit (+10)</Button>
    </form>
  </section>

  <section class="playground__section">
    <h2 class="h3">Select — basics</h2>
    <Select
      label="Season"
      name="season"
      options={seasons}
      bind:value={seasonValue}
    />
    <Select
      label="Priority"
      name="priority"
      placeholder="Choose a priority…"
      options={priorities}
      bind:value={priorityValue}
      helper="Critical is reserved for ops issues."
    />
    <p class="text--s text--dark-muted">
      Season: <code>{seasonValue}</code> · Priority:
      <code>{priorityValue || '(none)'}</code>
    </p>
  </section>

  <section class="playground__section">
    <h2 class="h3">Select — states</h2>
    <Select
      label="With error (pick a closed season)"
      placeholder="Pick one…"
      options={seasons}
      bind:value={closedSeasonValue}
      error={closedSeasonError}
      helper="2024-25 and 2025-26 are closed."
    />
    <Select
      label="Disabled"
      options={seasons}
      value="2025-26"
      disabled
    />
    <Select label="Required" options={seasons} required value="" placeholder="Choose…" />
  </section>

  <section class="playground__section">
    <h2 class="h3">Select — options via snippet</h2>
    <Select label="Region" name="region" bind:value={regionValue}>
      <option value="eu">Europe</option>
      <option value="na">North America</option>
      <option value="sa">South America</option>
      <option value="as">Asia</option>
      <option value="oc">Oceania</option>
    </Select>
    <p class="text--s text--dark-muted">
      Region: <code>{regionValue}</code>
    </p>
  </section>

  <section class="playground__section">
    <h2 class="h3">Dialog</h2>
    <p class="text--s text--dark-muted">
      Native &lt;dialog&gt;. ESC closes, backdrop click closes (toggle in
      "Confirm"), focus trap is browser-provided.
    </p>
    <div class="playground__row">
      <Button onclick={() => (dialogBasicOpen = true)}>Open basic</Button>
      <Button variant="secondary" onclick={() => (dialogConfirmOpen = true)}>
        Confirm action
      </Button>
      <Button variant="secondary" onclick={() => (dialogLargeOpen = true)}>
        Large
      </Button>
    </div>
    {#if dialogResult}
      <p class="text--s text--dark-muted">
        Last decision: <code>{dialogResult}</code>
      </p>
    {/if}
  </section>

  <Dialog bind:open={dialogBasicOpen} title="Conversation details" description="Quick info shown in a modal.">
    <p>
      The road sheet for this gig is still pending. Confirm dates and venue
      contacts before sending the contract.
    </p>
    {#snippet actions()}
      <Button variant="secondary" size="s" onclick={() => (dialogBasicOpen = false)}>
        Close
      </Button>
    {/snippet}
  </Dialog>

  <Dialog
    bind:open={dialogConfirmOpen}
    title="Delete conversation?"
    description="This action cannot be undone."
    closeOnBackdrop={false}
    size="s"
  >
    <p>
      The conversation and all attached notes will be removed. This affects 1 row
      across 2 reports.
    </p>
    {#snippet actions()}
      <Button
        variant="secondary"
        size="s"
        onclick={() => {
          dialogConfirmOpen = false;
          dialogResult = 'cancelled';
        }}
      >
        Cancel
      </Button>
      <Button
        size="s"
        onclick={() => {
          dialogConfirmOpen = false;
          dialogResult = 'deleted';
          addToast({ tone: 'danger', title: 'Deleted', message: 'Conversation removed.' });
        }}
      >
        Delete
      </Button>
    {/snippet}
  </Dialog>

  <Dialog bind:open={dialogLargeOpen} title="Long content" size="l">
    <p>
      A wider modal for richer content — tables, forms, road-sheet drafts. The
      panel keeps the same radius and shadow tokens as the small variant.
    </p>
    <p>
      Scroll-lock is applied to <code>html</code> while the dialog is open so
      the rest of the page stays still.
    </p>
    {#snippet actions()}
      <Button variant="secondary" size="s" onclick={() => (dialogLargeOpen = false)}>
        Done
      </Button>
    {/snippet}
  </Dialog>

  <section class="playground__section">
    <h2 class="h3">Form pieces — the closed set (ADR-139 p4)</h2>
    <p class="text--s text--dark-muted">
      A field is a row: mono label, value without a box, one hairline. Three
      buttons, two selectors, one box, the dialog's paper.
    </p>
    <div class="playground__row">
      <Button onclick={() => (formOpen = true)}>Open «Add to plan»</Button>
    </div>
  </section>

  <Dialog bind:open={formOpen} title="Add to plan" size="m">
    <Segmented
      ariaLabel="Type"
      options={[
        { value: 'performance', label: 'Performance' },
        { value: 'rehearsal', label: 'Rehearsal' },
        { value: 'travel', label: 'Travel' },
        { value: 'off', label: 'Day off' },
        { value: 'residency', label: 'Residency' },
        { value: 'press', label: 'Press' },
        { value: 'other', label: 'Other' },
      ]}
      bind:value={formType}
    />
    <Select
      label="Project"
      options={[
        { value: 'sirena', label: 'Sirena' },
        { value: 'obra', label: 'Obra de prueba' },
      ]}
      bind:value={formProject}
    />
    <Input label="Title" placeholder="Optional" />
    <Input label="Venue" value="Teatre Municipal de Girona" />
    <Input label="Date" type="date" value="2026-11-14" />
    <Input label="Starts" type="time" value="20:00" />
    <Segmented
      label="Direction"
      options={[
        { value: 'outbound', label: 'Outbound' },
        { value: 'return', label: 'Return' },
        { value: 'leg', label: 'Leg' },
      ]}
      bind:value={formDirection}
    />
    <Input label="Hold notice" type="number" value="30" error="Between 0 and 365.">
      {#snippet suffix()}days before{/snippet}
    </Input>
    <Checkbox label="Several days" bind:checked={formMulti} />
    <Checkbox label="Option" helper="Not confirmed yet: it stays light on the calendar." />
    <Textarea label="Notes" placeholder="Anything the team should know" maxlength={280} />
    {#snippet lead()}
      <Button variant="quiet">Mark unavailability →</Button>
    {/snippet}
    {#snippet actions()}
      <Button variant="quiet" onclick={() => (formOpen = false)}>Cancel</Button>
      <Button onclick={() => (formOpen = false)}>Create performance</Button>
    {/snippet}
  </Dialog>

  <section class="playground__section">
    <h2 class="h3">Toast — tones</h2>
    <p class="text--s text--dark-muted">
      Stack lives bottom-right (fixed). Auto-dismiss after 4s; click × to remove
      sooner.
    </p>
    <div class="playground__row">
      <Button
        size="s"
        variant="secondary"
        onclick={() =>
          addToast({ tone: 'info', title: 'Heads up', message: 'New version available.' })}
      >
        Info
      </Button>
      <Button
        size="s"
        variant="secondary"
        onclick={() =>
          addToast({ tone: 'success', title: 'Saved', message: 'Conversation updated.' })}
      >
        Success
      </Button>
      <Button
        size="s"
        variant="secondary"
        onclick={() =>
          addToast({ tone: 'warning', title: 'Slow response', message: 'Worker took >2s.' })}
      >
        Warning
      </Button>
      <Button
        size="s"
        variant="secondary"
        onclick={() =>
          addToast({ tone: 'danger', title: 'Error', message: 'Could not save: 500.' })}
      >
        Danger
      </Button>
      <Button
        size="s"
        variant="secondary"
        onclick={() =>
          addToast({ tone: 'info', message: 'Sticky message — manual dismiss.', duration: 0 })}
      >
        Sticky
      </Button>
    </div>
  </section>

  <section class="playground__section">
    <h2 class="h3">Tooltip — positions</h2>
    <p class="text--s text--dark-muted">
      Hover or focus a button to reveal. Default delay 300ms.
    </p>
    <div class="playground__row" style="padding-block: var(--space-l)">
      <Tooltip text="Above the trigger" position="top">
        <Button variant="secondary" size="s">Top</Button>
      </Tooltip>
      <Tooltip text="To the right" position="right">
        <Button variant="secondary" size="s">Right</Button>
      </Tooltip>
      <Tooltip text="Below the trigger" position="bottom">
        <Button variant="secondary" size="s">Bottom</Button>
      </Tooltip>
      <Tooltip text="To the left" position="left">
        <Button variant="secondary" size="s">Left</Button>
      </Tooltip>
      <Tooltip text="No delay" position="top" delay={0}>
        <Button variant="secondary" size="s">Instant</Button>
      </Tooltip>
    </div>
  </section>

  <section class="playground__section">
    <h2 class="h3">Menu — actions (array)</h2>
    <p class="text--s text--dark-muted">
      Arrow keys, Home/End, Esc; click outside closes.
    </p>
    <div class="playground__row">
      <Menu items={menuItems} />
      <Menu items={menuItems} align="end">
        {#snippet trigger()}
          Actions
          <span aria-hidden="true">▾</span>
        {/snippet}
      </Menu>
    </div>
  </section>

  <section class="playground__section">
    <h2 class="h3">Menu — custom items (snippet)</h2>
    <Menu align="start">
      {#snippet trigger()}
        Filter
        <span aria-hidden="true">▾</span>
      {/snippet}
      {#snippet children({ close })}
        <li role="none">
          <button
            type="button"
            role="menuitem"
            class="menu__item"
            onclick={() => {
              activeFilter = 'all';
              close();
            }}
          >All shows</button>
        </li>
        <li role="none">
          <button
            type="button"
            role="menuitem"
            class="menu__item"
            onclick={() => {
              activeFilter = 'live';
              close();
            }}
          >Live only</button>
        </li>
        <li role="none">
          <button
            type="button"
            role="menuitem"
            class="menu__item"
            onclick={() => {
              activeFilter = 'kept';
              close();
            }}
          >Kept only</button>
        </li>
      {/snippet}
    </Menu>
    <p class="text--s text--dark-muted">
      Filter via menu: <code>{activeFilter}</code>
    </p>
  </section>

  <!-- ─── v0.5 primitives (editorial refresh) ─────────────────────── -->

  <section class="playground__section">
    <h2 class="h3">Pill — lens / filter selector</h2>
    <p class="text--s text--dark-muted">
      Single-control toggle. Default size for lens nav (topbar); <code>size="sm"</code> for filter chips.
    </p>
    <div class="playground__row">
      <Pill active>Today</Pill>
      <Pill>Calendar</Pill>
      <Pill>Conversations</Pill>
      <Pill>Money</Pill>
    </div>
    <div class="playground__row">
      <Pill size="sm" active>all</Pill>
      <Pill size="sm">sound</Pill>
      <Pill size="sm">lighting</Pill>
      <Pill size="sm">distribution</Pill>
    </div>
    <div class="playground__row">
      <Pill all>All</Pill>
    </div>
  </section>

  <section class="playground__section">
    <h2 class="h3">TagChip — pastel task tags</h2>
    <p class="text--s text--dark-muted">
      Mono 10px tag chips. Tone via <code>data-tone</code> swap.
    </p>
    <div class="playground__row">
      <TagChip label="#travel" tone="teal" />
      <TagChip label="#press" tone="blue" />
      <TagChip label="#contract" tone="amber" />
      <TagChip label="#billable" tone="green" />
      <TagChip label="#creative" tone="purple" />
      <TagChip label="#show" tone="red" />
      <TagChip label="#admin" tone="neutral" />
    </div>
  </section>

  <section class="playground__section">
    <h2 class="h3">StateBadge — lifecycle indicator</h2>
    <p class="text--s text--dark-muted">
      Border-only, mono lowercase. For status as anotación contextual
      (Project header, run/show meta). Distinct from <code>.badge--*</code>
      which is filled and louder.
    </p>
    <div class="playground__row">
      <StateBadge label="proposed" tone="neutral" />
      <StateBadge label="1st hold" tone="info" />
      <StateBadge label="confirmed" tone="success" />
      <StateBadge label="invoiced" tone="warning" />
      <StateBadge label="paid" tone="faint" />
      <StateBadge label="cancelled" tone="danger" />
    </div>
  </section>

  <section class="playground__section">
    <h2 class="h3">Kbd — keyboard hint utility</h2>
    <p class="text--s text--dark-muted">
      <code>&lt;kbd class="kbd"&gt;</code> — mono 11px with subtle bottom bevel.
    </p>
    <div class="playground__row">
      <kbd class="kbd">⌘K</kbd>
      <kbd class="kbd">⇧⌘P</kbd>
      <kbd class="kbd">esc</kbd>
      <kbd class="kbd">⏎</kbd>
    </div>
  </section>

  <section class="playground__section">
    <h2 class="h3">Eyebrow — kicker label utility</h2>
    <p class="text--s text--dark-muted">
      <code>.eyebrow</code> — mono uppercase, letter-spacing tracked. Sits
      above section titles or in metadata rows.
    </p>
    <div class="playground__col">
      <p class="eyebrow">This week</p>
      <h3 style="margin: 0; font-family: var(--font-display); font-size: var(--text-xxl); font-weight: 400; letter-spacing: -0.02em;">
        Everything on your plate
      </h3>
    </div>
  </section>

  <section class="playground__section">
    <h2 class="h3">ThemeToggle — mode cycle (live)</h2>
    <p class="text--s text--dark-muted">
      Single button cycling Light → Auto → Dark. <code>variant="plain"</code>
      drops the border chrome for menu contexts.
    </p>
    <div class="playground__row">
      <ThemeToggle />
      <ThemeToggle variant="plain" />
    </div>
  </section>

  <section class="playground__section">
    <h2 class="h3">Accent palette — hash by slug</h2>
    <p class="text--s text--dark-muted">
      Eight neutral accent hues. Helper
      <code>accentVar(slug)</code> maps a slug → <code>var(--accent-N)</code>
      via FNV-1a hash; same slug always lands on the same color across
      sessions and devices.
    </p>
    <div class="playground__accents">
      {#each ['mamemi', 'marco-rubiol', 'kairos', 'fulana', 'avi-daki', 'tamarit', 'aarhus', 'igualada'] as slug (slug)}
        <div class="playground__accent" style={`--c: ${accentVar(slug)}`}>
          <span class="playground__accent-rail" aria-hidden="true"></span>
          <span class="playground__accent-name">{slug}</span>
        </div>
      {/each}
    </div>
  </section>

  <section class="playground__section">
    <h2 class="h3">ProductionStub — performance production block (Phase 0.2)</h2>
    <p class="text--s text--dark-muted">
      Venue + dual-timezone schedule (D-PRE-10) + generic jsonb sections.
      Fixture mirrors the demo MAD show straddling the 2026-10-25 DST switch.
    </p>
    <ProductionStub
      venue={{
        name: 'Teatro Circo Price',
        city: 'Madrid',
        country: 'ES',
        address: 'Ronda de Atocha 35',
        capacity: 600,
        timezone: 'Europe/Madrid',
      }}
      loadInAt="2026-10-24T11:00:00Z"
      soundcheckAt="2026-10-24T15:00:00Z"
      startAt="2026-10-24T18:30:00Z"
      loadoutAt="2026-10-24T21:00:00Z"
      wrapAt="2026-10-24T23:30:00Z"
      logistics={{
        parking: '2 vans, dock B',
        accommodation: { hotel: 'NH Atocha', nights: 2 },
        travel: ['van from BCN', 'return 25 Oct'],
      }}
      hospitality={{ per_diem: '30 EUR', dietary: 'one vegan, one gluten-free' }}
      technical={{ power: '32A three-phase', stage: '12×10m' }}
      viewerTz="Europe/London"
    />
  </section>

  <section class="playground__section">
    <h2 class="h3">JsonKV — generic jsonb reader</h2>
    <JsonKV
      value={{
        access_codes: { stage_door: '4471#' },
        freight: 'lift 2000kg',
        contacts: [{ role: 'production', email: 'prod@venue.example' }],
        visa_flags: null,
      }}
    />
  </section>
</main>

<Toast />

<style>
  .playground__slips {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-s);
    align-items: flex-start;
    margin-block: var(--space-xs) var(--space-m);
  }
  /* The host owns `container-type` — that is what lets the CELL decide what a
     slip can afford, exactly as the month grid will. */
  .playground__cell {
    container-type: inline-size;
    padding: var(--space-xs);
    border: var(--line-hairline) dashed var(--border-color-light);
    border-radius: var(--radius-s);
  }
  .playground__cell--wash {
    border-style: solid;
    border-color: var(--suggest-edge);
    background: var(--suggest-wash);
  }

  @layer components {
    .playground {
      padding: var(--space-l);
      max-inline-size: var(--content-width);
      margin-inline: auto;
      display: flex;
      flex-direction: column;
      gap: var(--space-xl);
    }
    .playground__header {
      padding-block-end: var(--space-m);
      border-block-end: var(--divider);
    }
    .playground__section {
      display: flex;
      flex-direction: column;
      gap: var(--space-s);
    }
    .playground__row {
      display: flex;
      gap: var(--space-s);
      align-items: center;
      flex-wrap: wrap;
    }

    /* Status dot — uses --badge-accent declared by each tone. */
    .dot {
      inline-size: 0.5em;
      block-size: 0.5em;
      background: var(--badge-accent, currentColor);
      border-radius: 50%;
      display: inline-block;
    }


    /* v0.5 helpers */
    .playground__row--start {
      justify-content: flex-start;
    }
    .playground__col {
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
    }
    .playground__accents {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(10rem, 1fr));
      gap: var(--space-s);
    }
    .playground__accent {
      display: grid;
      grid-template-columns: var(--dot-s) 1fr;
      gap: var(--space-s);
      align-items: center;
      padding: var(--space-s);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius);
      background: var(--bg-ultra-light);
    }
    .playground__accent-rail {
      inline-size: var(--dot-s);
      block-size: var(--control-size-xs);
      background: var(--c, var(--text-faint));
      border-radius: var(--radius-xs);
    }
    .playground__accent-name {
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      color: var(--text-color);
    }
  }
</style>
