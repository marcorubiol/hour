/**
 * Creation store (ADR-056) — one home for opening the creation dialogs from
 * anywhere in the shell: home cards, ⌘K actions, empty states, the lenses'
 * own buttons. The dialogs themselves are mounted ONCE in /app/+layout.svelte;
 * this context only carries the open-state + presets, so pages never mount
 * their own copies (one implementation, philosophy.md).
 *
 * Containers: line/template picker, project, space. Since the ⌘K «crear»
 * actions (ADR-139 «después»), also what goes INTO them: the quick add
 * (`CreateEventDialog`: a performance and every date type), a task (Hoy's
 * `TaskComposer`, in a dialog) and a conversation
 * (`CreateConversationDialog`, the lens's own «Añadir conversación»), and
 * a person or an organization on their own (`CreatePersonDialog`,
 * `CreateOrganizationDialog`, 136), and contacts from a sheet
 * (`ContactImportDialog`, 138). Since 163, what used to be made only on its
 * own screen: an expense and a deal (Cuentas'), a call (Conversaciones') and
 * a private note (the Planner's margin, ADR-093).
 *
 * What a preset leaves out, the shell deduces from the pinned scope
 * (`scopeCreatePresets`). The day is the one thing the shell cannot know: a
 * page that shows days (the Planner) lends its view's day with `hostEvents`,
 * and without one the quick add proposes today.
 */

import { getContext, setContext } from 'svelte';
import type { TravelDirection } from '$lib/date';
import type { QuickType } from '$lib/quick-add';

const KEY = Symbol('creation');

/** What a door already knows when it opens the quick add. */
export interface EventPreset {
  /** YYYY-MM-DD; absent = the host's view day, else today. */
  date?: string | null;
  /** absent = the draft's own type. */
  type?: QuickType | null;
  /** A lane's project: wins over the scope's. */
  projectId?: string | null;
  /** The line it goes into (a line's Planner module). `null` = none, said
      on purpose (a bolo's «+ función»); absent = the scope's. */
  lineId?: string | null;
  /** The bolo it hangs from, with its venue and city (a bolo's record). */
  boloId?: string | null;
  /** ADR-244: pre-filled trip direction and endpoints («Añadir ida» / «Añadir vuelta»). */
  travelDirection?: TravelDirection | null;
  originCity?: string | null;
  destinationCity?: string | null;
  /** Typed in ⌘K: the quick add's title. */
  title?: string | null;
}

/** What a page that shows days lends while mounted (the Planner). Read
 *  through getters, so the shell sees the page's live values. */
export interface EventHost {
  /** The day a door without one proposes: the view's (`defaultCreateDay`). */
  day: () => string;
  /** The availability and team feeds answer: an unavailability can be written. */
  readonly canUnavailable: boolean;
}

class CreationStore {
  lineOpen = $state(false);
  projectOpen = $state(false);
  workspaceOpen = $state(false);
  eventOpen = $state(false);
  taskOpen = $state(false);
  conversationOpen = $state(false);
  personOpen = $state(false);
  organizationOpen = $state(false);
  importOpen = $state(false);
  expenseOpen = $state(false);
  dealOpen = $state(false);
  callOpen = $state(false);
  noteOpen = $state(false);

  /** Presets consumed by the dialogs when opening from a scoped surface. */
  lineWorkspaceId = $state<string | null>(null);
  lineProjectId = $state<string | null>(null);
  projectWorkspaceId = $state<string | null>(null);
  /** Opened from Hoy's start list (137): it stays where it is, and the notice offers «Abrir». */
  projectStay = $state(false);
  event = $state<EventPreset>({});
  taskTitle = $state('');
  /** The conversation's «who» (its organization) and the tag it is born with. */
  conversationWho = $state('');
  conversationTag = $state<string | null>(null);
  /** The project and line a page already is (a line's module). */
  conversationProjectId = $state<string | null>(null);
  conversationLineId = $state<string | null>(null);
  /** Typed in ⌘K: the new person's or organization's name (136). */
  personName = $state('');
  organizationName = $state('');
  /** An expense's anchor (`bolo:<id>`, `line:<id>`), currency and description; absent, the dialog's own. */
  expense = $state<{ anchor?: string; currency?: string; description?: string }>({});
  /** A deal's project (Cuentas' scope, `?new_bolo=`), currency and venue. */
  deal = $state<{ projectId?: string | null; currency?: string; venue?: string }>({});
  /** Typed in ⌘K: who the call was with. */
  callSearch = $state('');
  /** The note's text and its day (YYYY-MM-DD). */
  note = $state<{ body: string; day: string | null }>({ body: '', day: null });

  /** Raw: a page's getters must stay getters, not a proxy's snapshot. */
  eventHost = $state.raw<EventHost | null>(null);

  openLine(preset?: { workspaceId?: string; projectId?: string }) {
    this.lineWorkspaceId = preset?.workspaceId ?? null;
    this.lineProjectId = preset?.projectId ?? null;
    this.lineOpen = true;
  }

  openProject(preset?: { workspaceId?: string; stay?: boolean }) {
    this.projectWorkspaceId = preset?.workspaceId ?? null;
    this.projectStay = preset?.stay ?? false;
    this.projectOpen = true;
  }

  openWorkspace() {
    this.workspaceOpen = true;
  }

  /** The quick add. The day is settled NOW: the host reads its screen. */
  openEvent(preset: EventPreset = {}) {
    this.event = { ...preset, date: preset.date ?? this.eventHost?.day() ?? null };
    this.eventOpen = true;
  }

  openTask(preset?: { title?: string | null }) {
    this.taskTitle = preset?.title?.trim() ?? '';
    this.taskOpen = true;
  }

  openConversation(preset?: {
    who?: string | null;
    tag?: string | null;
    projectId?: string | null;
    lineId?: string | null;
  }) {
    this.conversationWho = preset?.who?.trim() ?? '';
    this.conversationTag = preset?.tag ?? null;
    this.conversationProjectId = preset?.projectId ?? null;
    this.conversationLineId = preset?.lineId ?? null;
    this.conversationOpen = true;
  }

  /** A person on their own, without a conversation (136). */
  openPerson(preset?: { name?: string | null }) {
    this.personName = preset?.name?.trim() ?? '';
    this.personOpen = true;
  }

  /** An organization on its own, without a conversation (136). */
  openOrganization(preset?: { name?: string | null }) {
    this.organizationName = preset?.name?.trim() ?? '';
    this.organizationOpen = true;
  }

  /** Contacts from a sheet (138): Conversaciones' «+» and ⌘K. */
  openImport() {
    this.importOpen = true;
  }

  /** An expense (Cuentas' «Añadir gasto», 163): the anchors are the scope's. */
  openExpense(preset: { anchor?: string; currency?: string; description?: string | null } = {}) {
    this.expense = { ...preset, description: preset.description?.trim() || undefined };
    this.expenseOpen = true;
  }

  /** A deal, a bolo by hand (Cuentas' «Nuevo bolo», 163). */
  openDeal(preset: { projectId?: string | null; currency?: string; venue?: string | null } = {}) {
    this.deal = { ...preset, venue: preset.venue?.trim() || undefined };
    this.dealOpen = true;
  }

  /** A call (Conversaciones' «+ → Llamada», 163). */
  openCall(preset?: { search?: string | null }) {
    this.callSearch = preset?.search?.trim() ?? '';
    this.callOpen = true;
  }

  /** A private note (ADR-093, 163): on the host's day, else today. */
  openNote(preset?: { body?: string | null; day?: string | null }) {
    this.note = { body: preset?.body?.trim() ?? '', day: preset?.day ?? this.eventHost?.day() ?? null };
    this.noteOpen = true;
  }

  /** A page lends its day while mounted; the returned function takes it back. */
  hostEvents(host: EventHost): () => void {
    this.eventHost = host;
    return () => {
      if (this.eventHost === host) this.eventHost = null;
    };
  }
}

export { CreationStore };

export function provideCreation(): CreationStore {
  const store = new CreationStore();
  setContext(KEY, store);
  return store;
}

export function useCreation(): CreationStore {
  return getContext<CreationStore>(KEY);
}
