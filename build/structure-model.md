# Zerø Tour — Structure model (lenses · modules · entities)

> Status: **canonical**. This is the model we build against now. Not "final" (Phase 0 is
> still learning from real use), but from 2026-07-14 on every structural decision is measured
> against it. If code or another doc contradicts it, either this doc wins or the contradiction
> is a bug to reconcile — flag it, don't silently diverge.
> Recorded: 2026-07-14; reconciled 2026-07-20. Decision + rationale:
> `_decisions.md` § ADR-063/065/075/079. Current names are **Desk · Planner ·
> Conversations · Money**; the cast/crew module is **Team**. `calendar` survives
> only for iCalendar/ICS interoperability, not as a surface name.
> Amended 2026-07-20 — ADR-085 (access + comms grill): **two ladders, not one.** The
> "three levels" this doc stated were the *edit* levels, and that number was silently doing
> duty for scope and access too. The **performance is a scope level** — you grant access
> there and a conversation hangs there — while modules stay at the line. And **facet** joins
> the primitives: it is the cross-cutting dimension the model had no slot for. See
> § Two ladders and § Facet below.
> Amended 2026-07-23 — grill (lenses + money): **Money → Books** (concept `accounts`;
> labels EN Books · ES Cuentas · FR/CA Comptes — the *idiom* "do the books / echar
> cuentas / faire les comptes", not a literal). **Desk is the home/digest, not a peer
> lens** — it gets its own pill; the "view as" switcher holds only the three concern
> lenses. **The bolo is the money unit** (ADR-087), split from the función (calendar):
> bolo = 1 venue + 1 contract + 1 fee/payer/invoice, 1..N funciones; **gira is a
> `line.kind`, not a level.** Books ships as proforma + cobro-radar + handoff — it
> stops before certified legal issuance (Verifactu ES / Factur-X·Chorus Pro FR), the
> per-country last mile. Tax is a generic `invoice_tax_line` (add|withhold|exempt) +
> a per-country preset adapter (Spain filled). See
> `_notes/grill-2026-07-23-lentes-y-money-books.md` and `_decisions.md § ADR-088`.
> Amended 2026-07-30 — ADR-092 (**the person axis**): **narrowing is not the container
> ladder.** The pins that scope a lens now admit a fourth token, `pe:<personId>`, and a
> person is **not** a container — it holds nothing, it is *attached to* rows by rosters.
> This does **not** touch either ladder below: no permission hangs off a person, no
> conversation hangs off a person, and `inScope()` stays container-only. See § Narrowing
> vs the ladders.
> Read next to: `architecture.md` (data model / stack), `_decisions.md` (ADR log).

## The one idea

Zerø Tour is not a booking app, a CRM, a calendar or a road-sheet tool. It is **one operating base
where the same entities are seen through different concerns**. Everything on screen is either a
place where an entity is **edited in context** (a container) or a place where entities are
**read in aggregate** (a lens). Nothing is a data silo.

## Primitives

**Entity** — where data actually lives: workspace, project, line, performance, date, conversation,
person, venue, invoice, expense, asset, task… Both lenses and modules are *views* of entities.
Editing always lands on an entity, never on "the view".

**Container** — an entity that holds others and can be scoped into. Four scope levels, billing on top:

`account (billing) → workspace / space → project → line → performance · date`

- **Space (workspace)** = one entity, org or personal, equal rank (ADR-062). No `acto`/roster level.
  Projects hang directly off it.
- **Project** = the show / production. The unit of thought.
- **Line** = a *línea de trabajo* inside a project (tour, booking season, creation, press, fair…).
  Its `kind` drives what it shows.

**Lens** — a **read / aggregation** surface over **one concern** (a data domain: Planner / Conversations /
Money). Cross-container, scopeable by pins (all / space / project). Owns **no edit logic** — to change
something you jump to where the entity is authored. (The home is *not* a lens but the cross-concern
**Desk** digest at `/app/today`, where `/app` forwards (ADR-137/220) — see § Read surfaces. ADR-062: "a view, not a
container".)

**Module** — a **line-level** section. Compositional, chosen by the line's `kind`/template,
added / removed / reordered. The **edit-in-context** surface of a line. Modules exist *only* at the
line — nothing above the line composes modules.

**Facet / faceta** — a **small closed vocabulary that classifies content inside a container**.
It is the newest primitive (ADR-085) and it is the only one that runs *across* the container
ladder rather than sitting on it. A facet does **triple service** — it names a sub-thread of
the container's conversation, it is the unit of permission (`res | veure | veure+editar`), and
it is the marginalia label in the gutter. One list, three jobs.

Not a lens (a lens is a global read surface; a facet is local to a container), not a module
(modules compose and live only at the line; facets are a fixed vocabulary and exist at every
level), not an entity (a facet holds no data of its own — it classifies other things), not a
task (no verb).

**Which facets exist depends on the level** — that is the whole point, and it is a table, not
code (moving one has to be an `UPDATE`, never a migration):

|              | space | project | line | bolo | performance |
|--------------|:-----:|:-------:|:----:|:----:|:-----------:|
| Converses    |   ●   |    ●    |  ●   |  —   |      —      |
| Materials    |   —   |    ●    |  ●   |  ●   |      —      |
| Tècnica      |   —   |    ●    |  ●   |  ●   |      —      |
| Logística    |   —   |    ●    |  ●   |  ●   |      —      |
| Full de ruta |   —   |    ●    |  —   |  ●   |      ●      |
| Comidas      |   —   |    ●    |  —   |  ●   |      ●      |
| Diners       |   ●   |    ●    |  ●   |  ●   |      —      |

Corrected 2026-10-11 (ADR-100 §5, ADR-099 añadido): the fourth column is the bolo; Full de
ruta exists also at the performance; **Comidas** is a standard facet, at the bolo and at each
performance (Marco, 2026-10-11). The table lives in `facet_level`
(`20261011100000_permissions_facets_expand`). Logística, Full de ruta and Comidas also exist at
the project (ADR-106 § 2; table checked against the live `facet_level`, 2026-10-22).

**Facets are configurable per space** (ADR-099 añadido): Zerø Tour seeds the standard ones,
translated by key (`facet.<key>` in the four locales); each space can rename or deactivate
them and create its own, named by the space with optional translations. Deactivating hides a
facet from threads and the UI; it does not change who reads the data a facet gates. The access
presets (Mínim · Equip · Coordinació · Direcció, ADR-100 §6) expand over the standard facets
only; a space's own facets are granted by hand. The screen is Settings › Facets (comms carril 2,
phase 4): the vocabulary, what each preset gives, and the per-person adjustments.

`General` is **not** a facet: it is membership in the container. Its thread always exists and
its audience is exactly the container's members — so it can never be a permission row.
**Absent is not denied**: a facet that does not exist at a level is not "set to res", it is
not there, and the UI must say it in those words. **Diners is the only facet at every level
above the performance**, which is precisely why it is the sensitive one.

**Task** — the **verb layer**, not a concern-domain. Polymorphic: attaches to project / line /
performance / conversation — at most one; none = a free workspace task (D3 **live since 2026-07-17**,
ADR-070/071: anytime / from / due+lead, urgency always derived). Never a lens. Surfaces in three
places: inline as a conversation's next-action (live via `conversation.next_action_at`; no backfill —
ADR-070), as the Tasks line module, and as a feed into the Desk (the home). **Authoring**: a
parent-attached task is created where its parent lives (the module's composer); the FREE workspace
task has no container editor anywhere, so its authoring home is the Desk composer — a deliberate
extension of Option 2, recorded here so it reads as a decision, not drift.

## The split that resolves everything

|              | Purpose            | Owns edit logic? | Where                              |
|--------------|--------------------|------------------|------------------------------------|
| **Lens**     | read / aggregate   | No               | cross-container, pinned scope      |
| **Edit surface** | author in context | Yes           | space · project · line (modules)   |

## Two ladders

The word "level" was doing two jobs. They are different questions and they have different
answers:

| ladder | question | levels |
|---|---|---|
| **Edit** | where is content *authored*? | space · project · line → modules — **three** |
| **Scope / access** | where can you *scope into*, grant permissions, and hang a conversation? | space · project · line · **bolo** · performance |

Corrected 2026-10-11 (ADR-100 §5, ADR-099 §6): the fourth access level is the **bolo** (the
deal with a venue, 1..N performances, ADR-087), and the day's board hangs there. The
**performance** stays below it as the level of **Full de ruta** only, because the road sheet
belongs to the performance. The earlier text said «performance» for the fourth level; it was
written before ADR-087 split the bolo from the función.

You must be able to scope that low: a technician gets access **for one night**, and the crew
of that night talks in that gig's hub. That is the narrowest and most common grant there is.

**This does not touch the module rule.** A bolo or a performance carries access and a
conversation; it does **not** compose modules. Modules still exist only at the line. If modules ever appear at
the performance, that is drift — the two ladders are separate on purpose.

## Narrowing vs the ladders (ADR-092)

There is a third thing the word "scope" was quietly doing: **narrowing a view**. That is what
the pins do, and it is neither of the ladders above — it grants nothing and holds nothing.
Since 2026-07-30 it admits a token that is not a container at all: **a person**.

The distinction that makes this legal, and the one to hold on to:

| | partitions? | can it be a lane? | can it narrow? |
|---|---|---|---|
| space · project · line | yes — a row belongs to exactly one | yes | yes |
| **person** | **no** — a gig is a night for everyone who plays it, and some rows belong to nobody | **only as its own drawing** | **yes** |

**Narrowing does not care whether a dimension partitions the set; GROUPING does.** A filter is
a predicate — "with Laia" is as good a predicate as "of MüK". A lane is a claim about
structure, and drawing rows that cover rather than partition means the same night is drawn
several times, which is a different drawing, not a different filter. That is why a person may
be pinned but a "rows are people" view is a **view**, not a value of some grouping dial: if the
row changes, the drawing changed.

Three consequences worth stating so they are not rediscovered:

- **`isEmpty` means "no CONTAINER is pinned."** Every consumer reads it as "do not filter by
  container", so counting a person pin there would blank out Conversations, Books and the Desk
  — surfaces that have no idea what a person is. They ignore the person token; that is the
  honest degradation, not a bug.
- **Attribution is a fact or nothing (ADR-147).** A person is on a row by a roster (a
  `performance`'s cast) or by their own «voy» (`commitment_person`); nothing is inferred. A `date`
  carries nobody, and the project's cast says whose date it is, not who goes: a date with no «voy»
  is a company date (`unknown`, `unattributed` for whoever is pinned), shown without asking and
  never read as «free». One verdict for every reader: `buildPersonAttribution` in `$lib/people.ts`.
- **Being on the axis at all requires a roster row or one's own «voy».** Neither, no presence — which is why the
  cast write path (still missing) is the thing that makes this model usable, not more model.

**Editing happens at a container. Three edit levels:**
- **Space** — its own identity/fiscal content: name, domain, city, logo, accent, description;
  fiscal fields later (ADR-062).
- **Project** — the show's own content: name, status, about, **technical rider / canonical assets,
  cast**, poster / dossier.
- **Line → modules** — the furniture of its kind (ADR-166), scoped to the line.

**A lens only shows. Option 2 (chosen 2026-07-14):** a lens defines no editing of its own, but **may
host an entity's editor inline** for convenience. The editor it embeds is the entity's — the same one
reached from the module/container. So "edit lives at the container" holds even when the widget appears
in a lens. This reconciles today's inline edits in the Money / Planner / Conversations lenses
(ADR-046 / 043 / 044): those are the entity's editors *hosted*, not lens-owned logic.

## Read surfaces and modules — the categories

A **read surface** is anything that shows entities in aggregate. There are two kinds: a **concern-lens**
(one data domain, all of it — Planner / Conversations / Money) and the **Desk digest** (cross-concern, ranked
by what needs you now — the home; owns no data, computed over the lenses + tasks). Below, which concern
is a lens, a module, or both:

| Concern / surface               | Global read surface     | Module (line page)? | Note |
|---------------------------------|-------------------------|---------------------|------|
| **Desk** (the now)              | **digest** (not a lens) | no                  | cross-concern, ranked by urgency; the home; owns no data — a query over the others + tasks; no per-line form |
| Planner                         | lens                    | yes                 | Agenda (where it opens) · Month · Board, Day and Season as zoom (ADR-209, ADR-211); distinct from Desk (now/triage vs planning) |
| Conversations                   | lens                    | yes                 | your booking network — **people AND organizations** (a theatre is a contact, not a person); persons + conversations; comms folds in later |
| Money                           | lens                    | yes                 | fees, invoices, expenses |
| Team                            | — (module only)         | yes                 | cast + crew executing the line — **distinct from Conversations** (Conversations = who you book with; Team = who does the show) |
| Notes · Materials · Road sheets | — (module only)         | yes                 | entity-bound content; no meaningful global view (ADR-009). The road sheet itself is a projection of a performance and carries the day's trips (ADR-166) |

Rule of thumb: **single-concern transversal read → lens. Cross-concern "what needs me now" → the Desk
digest (not a lens). Entity-bound content → module only. Verb that hangs off objects → task.**

**A line's modules are its kind's, in a fixed order (ADR-166).** Nobody adds, removes or moves a module:
`MODULES_BY_KIND` (`$lib/line-templates`) is the stack: tour kinds Planner · Tasks · Road sheets · Team ·
Money · Materials · Notes; outreach kinds Conversations · Planner · Tasks · Materials · Notes; creation kinds
Planner · Tasks · Notes · Materials · Money; the rest Notes. A template picks the kind, the kind the modules.
`line.modules` stays in the database and is read by nobody. ADR-145 § 1 on the stack: a module that is only a
reading (Road sheets) is not drawn while empty; a module where one writes keeps its empty line.

## Canonical vocabulary (locked)

- **Lens / lente** — a global read surface. Never composed, always present, narrowed by pins.
- **Module / módulo** — a line-level section, fixed by the line's kind (ADR-166; no longer composable). The only place modules exist.
  Catalog: Planner · Conversations · Money · Notes · Materials · Team · Road sheets · Tasks (live, ADR-071).
  (Conversations module = the line's booking conversations — the Conversations lens scoped to it; Team = its cast/crew.)
- **Task / tarea** — the verb layer. Not a lens. Module + inline next-action + Desk feed.
- **Facet / faceta** — the closed vocabulary that classifies content inside a container.
  Sub-thread + permission unit + gutter label, one list. Exists per level (see § Primitives).
  **Not** a lens, **not** a module. `General` is not one of them.
- **Space / project edit content** — a container's own intrinsic editable fields. **Not** modules.

Do not blur these. If "module" starts appearing above the line **or at the performance**, or a
lens grows its own edit logic, or a task is treated as a fourth data-domain lens, or a facet
starts behaving like a module, or anything turns user-arranged — that's drift. Fix it
back to this doc.

## Lens set — settled 2026-07-14 (ADR-065)

The nav layer is **one home + three lenses**:

- **Desk** — the home / the "now": what needs me + what's next + tasks (planned or not). Reached by the
  logo (the rail's clock) and on sign-in: there is no page before it (ADR-137). Labelled by what it is in
  each language (Today · Hoy · Avui · Aujourd’hui); the route is `/app/today` (ADR-220, `/app/desk` redirects) and the code keeps `desk`. Revives the ADR-008 name (fits now that tasks return); replaces "Agenda", which reads as
  "calendar" in ES/CA/FR and blurred with the planning lens.
  **Ahora** (ADR-146) is a *mode* of the Desk, not a fifth lens: `/app/today?mode=ahora`, the gig day of the
  person across their spaces (now and next with a countdown, the trip's stages, the venue, who to call, the
  rest of the running order, today's crew). The selector keeps Desk marked; on a phone it covers the frame.
- **Planner** — planning / conflict-detection. A ⌘K lens. Its row reads Agenda · Month · Board (ADR-209):
  three drawings of the same rows, no portada; with nothing stored it opens in the Agenda (ADR-211). The
  Day is not a word of the row but the lens on one day, opened from a day of any drawing and closed back
  to it (`?view=day`).
- **Conversations** — your booking network: persons + conversations. **Not "People"** — the lens holds
  organizations too (theatres, town halls, festivals), and a theatre is not a person; a *contact* is
  whoever you deal with, individual or org. Comms folds in later as a per-contact timeline (ADR-056
  direction). A ⌘K lens.
- **Money** — fees / invoices / expenses; gated by `read:money`. A ⌘K lens.

Since 2026-10-19 (ADR-134) the Conversations lens has two views in its header: **Difusión** (the trade word,
Contratación in music: conversations with venues, dashboard, list, mailout) and **Equipo** (`?view=team`, the
internal threads the viewer can read). The lens keeps the name Conversaciones in every trade.

**Dropped: the "Time" merge** (Desk + Planner into one lens). Good naming dissolved it — with **Desk**
clearly ≠ **Planner**, the redundancy that motivated the merge is gone. They stay separate (the "now /
what do I do" vs planning), a gap D3 (tasks) only widens.

The task entity (D3) is live and did **not** create a Work/Flow lens: tasks remain
the verb layer and surface in Desk plus their parent context.

**Killed: the "Archive" lens** — never scoped, only a placeholder in ADR-009. Gone.

## Persona-fit = role, not composition

Different people need different views (a booker vs a finance person vs a tour manager). The need is
real — but it is met by **role**, never by a user-operated view builder. Access is live; role-based
default landing remains a product direction, not implemented truth:

- **Access (hard, security):** what a person can even see is RBAC (`read:money`, `read:conversation`, …
  — the 10-permission closed vocabulary, ADR-006). Money is **already fully RLS-gated by `read:money`**
  across fees, invoices and expenses (verified by the live policies and RLS suite;
  the historical `rls-policies.sql` snapshot is not authoritative) — a role without it cannot read money at the DB
  level, which is the real boundary. The UI must mirror it: a capability flag hides the Money lens (⌘K),
  the Money module and the € stats when the viewer lacks `read:money`. This is the "roles de verdad"
  capability flag ADR-058 deferred to Phase 0.9.
- **Emphasis (soft, cosmetic; pending):** what is front-and-center could be the **default landing lens keyed off role** —
  a difusión-only member lands on Conversations, not Desk; finance lands on Money. Everything else
  stays one ⌘K away. Not a per-user layout; a `default = f(role)`.

Why not composition: the lens set stays fixed and opinionated (the moat). Composing read-cards per
container reintroduces the "which view am I on" problem (ADR-009) and the Airtable-escape-hatch risk
(strategy review risk #7). Persona-fit = the system choosing per role, not the user building. If saved
views (serialized `{scope, lens, filter, sort}` — the D-PRE-05 "Master View" scaffold) later prove
necessary for light personalization, they are the ceiling — not a card builder.

## What this supersedes / refines

- **Refines ADR-056** — Materials and Team (cast/crew) as line modules stand, but **canonical assets
  (technical rider, dossiers) and cast are project-level edit content** (ADR-009's original intent). A
  line's Materials / Team module is a *scoped view / adaptation layer* reading from the project's canonical
  set — not the home of the canonical material.
- **Reframes ADR-046 / 043 / 044** — inline editing from the Money / Planner / Conversations lens is kept,
  understood as the entity's editor **hosted** by a read-only lens (option 2), not lens-owned edit logic.
- **Resolves ADR-057 re-evaluate (a)** ("is project detail a module composition?") → **No.** Project
  detail = its own edit content + its lines + scoped lenses. Modules stay at the line.
- **Confirms ADR-062** — space = one entity (edit surface #1); Desk is the cross-space digest. (`/app` was the Hall
  until ADR-137; it forwards to the Desk now.)
- **Closes** — the Archive lens (deleted).

## Re-evaluate when

- If Desk becomes unusably dense with tasks + events, re-evaluate their shared surface; do not infer a Work lens automatically.
- A concern appears that is neither a transversal read nor entity-bound content → the three-category
  table needs a fourth row.
