# Decisions Log — Hour

> **APPEND-ONLY HISTORY, NOT CURRENT STATUS.** Every entry was true or proposed
> in its dated context. Later ADRs may supersede names, routes or implementation
> status. Start with `_context.md` and `_tasks.md`; use this file to answer why.
> Executed prompts and old plans referenced below are indexed in `build/archive/`.

Chronological record of decisions taken during Hour's design and build.
Latest entries at the bottom. Each entry is an ADR (Architecture Decision Record) lite.

Format:
```
## [YYYY-MM-DD] — Short title
- Decision: what we chose
- Context: why this came up
- Alternatives considered (rejected): what else was on the table
- Rationale: why this wins
- Status: firm | provisional | deferred
```

---

## [2026-04-18] — Project scope: Phase 0 first, Phase 1 deferred
- **Decision**: Build Hour as a Phase 0 internal tool for MaMeMi (Marco + Anouk + ≤5 users, 1 organization). Phase 1 (SaaS with paying customers) decision deferred to month 6 checkpoint.
- **Context**: Marco has finite bandwidth across MaMeMi, agency, studio, personal life. Committing to SaaS product upfront risks overload and mission drift.
- **Alternatives**: (a) Start immediately as SaaS with marketing site + billing + tiers — rejected, premature optimization, no validated usage yet. (b) Skip multi-tenant architecture and just build a private tool — rejected, retrofitting tenancy later is a 6-month rewrite.
- **Rationale**: Phase 0 is valuable regardless of Phase 1 outcome. Marco was going to build this tool anyway for MaMeMi. Making it multi-tenant-ready costs ~2 extra lines per migration. If daily usage is real at month 6 and external demand exists unprompted → Phase 1 activates. Otherwise Hour stays private, nothing lost.
- **Status**: Firm.

## [2026-04-18] — Subdomain for Phase 0 deployment
- **Decision**: Deploy at `hour.zerosense.studio`.
- **Context**: Need a URL without committing to a full product brand name yet.
- **Alternatives**: Buy dedicated .com (candidates from naming research: Kairoz, Ensara, Voltari, Tessen, Noctari). Rejected for Phase 0 — brand decision should follow product validation, not precede it.
- **Rationale**: Subdomain decouples branding from build. Zero cost (assuming `zerosense.studio` is already Cloudflare-managed). Product name decision moves to Phase 1 kickoff if and when it happens.
- **Status**: Firm for Phase 0. Revisit if Phase 1 activates.

## [2026-04-18] — Stack choice for Phase 0
- **Decision**: Supabase Cloud (Postgres + Auth + RLS + Realtime) + Cloudflare Pages + Cloudflare R2 + pgmq (in-db queue) + Resend (transactional email) + Sentry (errors) + GitHub (source) + Astro with Svelte islands (frontend) + pnpm monorepo.
- **Context**: Need zero-cost infra for Phase 0, multi-tenant-ready from day 1, operable by one person.
- **Alternatives considered**:
  - Supabase self-host — rejected, ops overhead doesn't fit solo operator.
  - Vercel — rejected, no native R2 equivalent, egress more expensive.
  - Next.js — rejected, overkill for list/detail UI that is 80% of the app.
  - SvelteKit full-SPA — rejected, Astro islands is lighter and cache-friendlier.
  - Cloudflare D1 — rejected for main DB, RLS in Postgres is cleaner and Supabase gives more out of the box.
  - Supabase Storage — rejected for media, R2 zero-egress is decisive at scale.
- **Rationale**: Every component has a free tier sized adequately for Phase 0. Multi-tenant via Postgres RLS is production-grade. R2 is non-negotiable for a media-heavy app.
- **Status**: Firm for Phase 0.

## [2026-04-18] — Zero infra cost target for Phase 0
- **Decision**: Phase 0 runs entirely within free tiers. Only paid item: `zerosense.studio` domain renewal (~30€/year) if not already owned.
- **Context**: Internal tool, no external users, no validation that product justifies recurring spend yet.
- **Rationale**:
  - Supabase free: 500MB DB, 1GB storage, 2GB bandwidth/mo, 50k MAU — 100× headroom for Phase 0.
  - CF Pages free: unlimited bandwidth.
  - CF R2 free: 10GB storage + 10M class A + 1M class B requests — ample.
  - Resend free: 3k emails/mo, 100/day — magic link + team notifications fit.
  - Sentry free: 5k errors/mo.
  - GitHub private repo: free.
- **Status**: Firm. Re-evaluate any single component only if it overflows its free tier.

## [2026-04-18] — Multi-tenancy from day one
- **Decision**: All tenant-scoped tables carry `organization_id UUID NOT NULL` from the first migration. RLS policies enforce tenant isolation at DB level. Tenant context travels in the JWT `current_org_id` claim.
- **Context**: Even though Phase 0 has 1 organization, Phase 1 (if activated) cannot afford a retrofit.
- **Alternatives**: Single-tenant schema, add tenant column later — rejected, proven 6-month rewrite pattern.
- **Rationale**: Cost now is 2 extra lines per migration. Benefit is optionality to flip to SaaS without rebuilding.
- **Status**: Firm.

## [2026-04-18] — Primary key type: UUID v7
- **Decision**: All tenant-data PKs use UUID v7 (time-ordered).
- **Context**: Need PKs safe to expose, index-friendly, no enumeration vector.
- **Alternatives**: Sequential bigints (rejected — tenant enumeration leak), UUID v4 (rejected — fragmented B-tree hot-spotting at scale).
- **Rationale**: Time-ordered UUIDs preserve index locality (like bigints) while being safe to expose and unique across tenants.
- **Status**: Firm.

## [2026-04-18] — Competitive positioning vs Ares
- **Decision**: Hour does NOT build Spanish labor compliance features (prenòmines, altas/bajas Seg. Social, subvention statistics). That space stays with Ares, accounting software, or gestoría.
- **Context**: Ares covers that vertical well. Replicating would trap Hour in Spanish regulatory churn and block European ambition.
- **Alternatives**: Build own compliance (rejected — BOE trap), integrate with Ares API (deferred — no public API known).
- **Rationale**: Hour's value lives in Difusión + touring + technical production, not local payroll paperwork. Customers who need both can use Ares + Hour side-by-side. Eventual integration with gestoría software (Holded, Quipu) is Phase 2+.
- **Status**: Firm.

## [2026-04-18] — Indicative pricing tiers for Phase 1
- **Decision**: Target SaaS pricing (if Phase 1 activates): LITE 25€/mes, STANDARD 60€/mes, PRO 120€/mes. No setup fee. 14-day free trial. Optional paid migration service (200–500€) for teams coming from Excel/Ares/Notion.
- **Context**: Ares charges 30/60€/mes + 150€ setup. Need a pricing stance.
- **Rationale**:
  - LITE at 25€ undercuts Ares LITE (30€) with better base features.
  - STANDARD at 60€ matches Ares GENERAL but bundles Google Calendar sync (which Ares charges 15€ extra for).
  - PRO at 120€ targets companies with international touring + technical integrations — segment Ares does not serve.
  - No setup fee removes entry friction; Ares's 150€ fee is a growth blocker.
  - Optional migration service as one-off revenue without penalizing self-service onboarding.
- **Status**: Provisional. Confirm at Phase 1 kickoff with real customer conversations.

## [2026-04-18] — Build workflow — tool choice
- **Decision**: Claude Code (CLI, per Marco's preference — Desktop is equivalent, same engine) is the primary coding environment. Cowork is for strategy, research, briefings, and cross-app tasks. Memory lives in repo files (`build/*.md`), never in chat history.
- **Context**: Project will run for months. Need sustainable AI-collaboration workflow that doesn't depend on remembering what was said in which chat.
- **Alternatives**: All in Cowork (rejected — loses precision on long code sessions, no native git workflow). All in Claude Code (rejected — Cowork is better for strategic thinking, docs, cross-app tasks).
- **Rationale**:
  - Claude Code is project-based: auto-reads `CLAUDE.md` at root + domain + project, has persistent memory across sessions, supports parallel sessions, git-native (commits/branches/PRs), runs tests locally.
  - Cowork is session-based, sandboxed Linux VM, optimized for polished document creation and cross-app workflows.
  - Shared memory between them = files in the repo, not chat context.
- **Status**: Firm.

## [2026-04-18] — Chat structure with Claude
- **Decision**:
  1. **One long Cowork chat "Hour — Strategy"** for strategic thinking, planning, competitive analysis, architecture decisions.
  2. **Claude Code (CLI) in `hour/` repo** for all coding work.
  3. **Short ad-hoc Cowork chats** for one-off tasks (email draft, contract review, meeting briefing).
  4. **Separate `.zerø` Cowork integration** for daily briefings, tasks, Ørbit — kept distinct from Hour work.
  5. Standard opening instruction for any new chat: *"Read `CLAUDE.md` + `build/architecture.md` + `_decisions.md` + `build/competition.md` before responding."*
- **Context**: Avoid fragmenting knowledge across dozens of chats. Avoid losing context on long threads.
- **Rationale**: Fewer chats, each with clear purpose. Memory persists in files, not in Claude's memory of any single chat. Any new session can catch up in seconds by reading four markdown files.
- **Status**: Firm.

## [2026-04-18] — Project location (physical folder) — initial
- **Decision**: Phase 0 lives at `/Users/marcorubiol/Zerø System/01_STAGE/ZS_MaMeMi/build/`. When promoted to its own git repo, move to `02_STUDIO/Hour/` or `04_BACKSTAGE/Hour/` and update `.zerø` dashboard accordingly.
- **Context**: Hour was conceived inside the MaMeMi Difusión problem. By Marco's rule "a project lives where it's born", Hour inherits from STAGE for now.
- **Alternatives**: Start a fresh folder immediately — rejected, premature separation before we know if Hour outgrows the MaMeMi context.
- **Rationale**: Keep it simple. One folder for now. Move later if/when Phase 1 activates.
- **Status**: Superseded on 2026-04-18 by the next entry.

## [2026-04-18] — Project location (updated — supersedes previous)
- **Decision**: Hour lives at `03_AGENCY/Hour/` with build artifacts under `03_AGENCY/Hour/build/`. Separated from `ZS_MaMeMi/` the same day it was first scaffolded.
- **Context**: Marco reflected that bundling Hour inside MaMeMi didn't fit. He created `03_AGENCY/Hour/` and asked to relocate all `build/` files there.
- **Alternatives**: `02_STUDIO/Hour/` (Claude's proposal, by the "project lives where it's born" rule — Hour emerged out of the Difusión problem which lives in STAGE). Rejected by Marco.
- **Rationale**: Marco frames Hour primarily as a *vehicle/product for others*, not as a private creative tool. AGENCY is defined as "the vehicle, work for others" — that matches Hour's ambition. Also aligns with the planned multi-tenant SaaS direction if Phase 1 activates.
- **Status**: Firm.

## [2026-04-19] — GitHub repo location: personal user, private
- **Decision**: Repo lives at `github.com/marcorubiol/hour`, private, under Marco's personal GitHub account.
- **Context**: Milestone 5 (`git init` + first push) reached before a Phase 1 decision on branding or org structure.
- **Alternatives**: Create a `zerosense` GitHub org now and host the repo there — rejected. The org/brand decision belongs to Phase 1 kickoff, not to the push timing.
- **Rationale**: GitHub supports lossless repo transfer between user and org (history, issues, PRs, stars all preserved). Creating an org now under pressure from an unrelated milestone would force a premature brand/fiscal decision. Private is obvious for Phase 0 (internal code, no external users).
- **How to apply at Phase 1**: If Phase 1 activates and a `zerosense` org is created, use GitHub's "Transfer ownership" flow — keeps remote URL redirects active for grace period, no force-push required for clones.
- **Status**: Firm for Phase 0. Revisit at Phase 1 kickoff.

## [2026-04-19] — UUID v7 generation: PL/pgSQL function, not pg_uuidv7 extension
- **Decision**: Provide `uuid_generate_v7()` as a PL/pgSQL function built on `pgcrypto.gen_random_bytes()`. Remove `CREATE EXTENSION "pg_uuidv7"` from the first migration.
- **Context**: Original schema.sql (commit `dbd6eed`) requires the `pg_uuidv7` extension. Verified 2026-04-19 that Supabase Cloud does not whitelist this extension, and Postgres 17 (Supabase current) does not ship native `uuidv7()` (that arrived in PG18).
- **Alternatives considered**:
  - Wait for Supabase to whitelist `pg_uuidv7` — rejected, indefinite timeline, blocks deploy.
  - Wait for Supabase to upgrade to PG18 native `uuidv7()` — rejected, unconfirmed and blocks deploy.
  - Install the `cem@uuidv7` TLE package from database.dev — rejected, extra dependency for a ~10-line function.
  - Downgrade to UUID v4 via `uuid_generate_v4()` — rejected, loses index locality benefits already committed to in DECISIONS (2026-04-18 UUID v7 entry).
  - Use `gen_random_uuid()` (UUID v4) — same objection as above.
- **Rationale**: A ~10-line PL/pgSQL function using `pgcrypto` produces RFC 9562-compliant UUID v7 values on any Postgres 13+. Performance delta vs C extension is irrelevant at Phase 0 scale (1 org, ≤5 users). When Supabase adds `pg_uuidv7` or upgrades to PG18, swap the function body to call the native implementation — schema, PKs, and all FKs stay untouched because they reference the function name, not the implementation.
- **How to apply**: First migration creates the function. Schema migrations keep calling `uuid_generate_v7()` as default. Future migration can replace the function body once native support arrives.
- **Status**: Firm for Phase 0. Revisit when Supabase ships native UUID v7.

## ~~[2026-04-19] — Auth flow: magic-link only for Phase 0~~ (SUPERSEDED same day)
- ~~**Decision**: Supabase Auth with email magic-link as the only sign-in method. Email+password disabled. OAuth providers (Google, Apple) deferred to Phase 1.~~
- ~~**Context**: Phase 0 has ≤5 users (Marco, Anouk, up to 3 collaborators). First-time setup of `hour.zerosense.studio` required an auth choice.~~
- ~~**Alternatives considered**:~~
  - ~~Email + password — rejected, passwords to remember/rotate for 5 internal users is pure friction.~~
  - ~~Magic-link + Google OAuth from day one — rejected, OAuth adds callback URLs, token rotation, and a larger auth surface with no Phase 0 benefit (all 5 users have email).~~
  - ~~Passkey/WebAuthn — rejected, Supabase support is still preview-level and it's overkill for an internal tool.~~
- ~~**Rationale**: Magic link is zero-friction for trusted small teams. Resend's free tier (3k/month, 100/day) is ~100× what 5 users need. Adding OAuth when external users appear in Phase 1 is a dashboard toggle + config change, not a migration. Session length will be set to 30 days so mobile users don't re-auth daily.~~
- ~~**How to apply**: Bootstrap §2.1 enables Magic Link and disables Password in the Supabase dashboard. Site URL = `hour.zerosense.studio`, redirect = `http://localhost:4321/*` for dev.~~
- **Status**: **Superseded 2026-04-19 by "Auth flow: email+password with optional TOTP 2FA"** (below). Marco preferred a traditional account + password flow with opt-in 2FA over magic-link-only.

## [2026-04-19] — Auth flow: email+password with optional TOTP 2FA for Phase 0
- **Decision**: Supabase Auth with email+password as the primary sign-in method, TOTP (app authenticator) as an optional second factor that users can enroll themselves. OAuth providers (Google, Apple) deferred to Phase 1. Magic-link-only approach (earlier same-day ADR) rejected in favor of this.
- **Context**: Marco reconsidered the magic-link-only choice on 2026-04-19 during the Phase 0 Supabase dashboard setup. Preference: a traditional "make an account, log in with password, optionally turn on 2FA" flow, which is more familiar for the target Phase 1 audience (non-technical cultural programmers) and removes dependency on email deliverability for every login.
- **Alternatives considered (this pass)**:
  - Stay with magic-link-only — rejected, adds friction on every login (check email, click), hard requirement on Resend uptime for day-to-day access.
  - Password + SMS 2FA — rejected, costs money per SMS, vulnerable to SIM-swap, requires a paid SMS provider (Twilio) that conflicts with Phase 0 zero-cost target.
  - Password + email OTP as 2FA — rejected, redundant (email is already the account identifier and password recovery channel — adding it as 2FA adds zero real security).
  - Password + mandatory TOTP from day 1 — rejected for Phase 0, would block Marco/Anouk/collaborators from a simple signup flow; can be escalated to mandatory for admin roles in Phase 1 via AAL2 policies.
- **Rationale**: Email+password is the most familiar pattern for the target audience. Optional TOTP lets security-conscious users (Marco) harden their account without forcing every collaborator through an enrollment flow on day 1. TOTP specifically (not SMS, not email-OTP) is the industry-standard second factor — free (no SMS cost), phishing-resistant (codes don't leave the user's device), and already familiar to anyone who uses a banking app or GitHub.
- **How to apply**: Supabase dashboard settings (applied 2026-04-19):
  - Authentication → Sign In / Providers → Email: `Enable email provider` ON, `Confirm email` ON (verification email required before first login), `Secure email change` ON, `Minimum password length` raised to 8 from default 6, password complexity requirements enabled.
  - Authentication → Multi-Factor: TOTP enabled. UI in `apps/web/` will later expose self-service enrollment under account settings.
  - Authentication → URL Configuration: Site URL = `https://hour.zerosense.studio`, Redirect URLs = `https://hour.zerosense.studio/**` + `http://localhost:4321/**`.
  - Authentication → Sessions: kept at Free-plan defaults (JWT expiry 1h, refresh tokens persistent — time-box and inactivity timeout are Pro-plan features, not needed in Phase 0).
  - App code (not yet written): `signUp({ email, password })`, `signInWithPassword({ email, password })`, `auth.mfa.enroll()` / `challenge()` / `verify()` for 2FA. No call to `signInWithOtp` unless we later add a magic-link fallback.
- **Upgrade path at Phase 1**: (a) add OAuth providers (Google, Apple) as additional signup paths, (b) optionally enforce TOTP for admin roles via AAL2 RLS policies on sensitive tables.
- **Status**: Firm for Phase 0. Revisit if a customer explicitly demands passwordless or SSO in Phase 1.

## [2026-04-19] — Supabase region: eu-central-1 (Frankfurt)
- **Decision**: Create the Supabase Cloud project in `eu-central-1` (Frankfurt).
- **Context**: First-time Supabase project creation for Hour. Region is effectively immutable — changing later means a full export/import migration.
- **Alternatives considered**:
  - `eu-west-3` (Paris) — rejected, latency from Madrid is ~25ms vs Frankfurt's ~35ms, a difference imperceptible to users. Frankfurt has longer Supabase operational history and fewer reported incidents.
  - `us-east-1` (Virginia) — rejected, GDPR transit risk + 100ms+ latency penalty for zero benefit.
  - Any non-EU region — rejected, Hour targets European customers and must keep data inside the EU for GDPR.
- **Rationale**: Frankfurt is Supabase's most-used EU region, with the most mature infra. Latency difference with Paris is negligible. EU data residency satisfies GDPR without extra contractual work.
- **How to apply at Phase 1**: If customer acquisition reveals a meaningful user base outside Europe, evaluate a second Supabase project in that region rather than migrating the primary one.
- **Status**: Firm.

## [2026-04-19] — Frontend framework: Astro + Svelte islands
- **Decision**: Astro as the application shell, Svelte for interactive islands. Cloudflare adapter for deploy. Single Astro app at `apps/web/`.
- **Context**: First frontend scaffold needed before Cloudflare Pages setup. Framework choice shapes every future component.
- **Alternatives considered**:
  - SvelteKit (full SPA) — rejected for Phase 0, worse first paint for list/detail UI, heavier JS payload, overkill when most pages are server-rendered.
  - Next.js (React) — rejected, ~2× bundle size for equivalent UI, larger dependency surface, and Marco's existing tooling preference is Svelte-side.
  - HTMX + plain HTML — rejected, too skeletal for Supabase Realtime subscriptions and the drag-drop interactions planned for the task board.
- **Rationale**: 80% of Hour's UI is list/detail views (contacts, projects, events, tasks). Astro server-renders these by default; Svelte islands add interactivity only where needed (forms, drag-drop, realtime updates). Result: minimal client JS, SEO out of the box, fast first paint. When Phase 1+ needs a heavily interactive sub-app (Gantt-style production timeline, touring calendar), it can be a separate SvelteKit app in the monorepo.
- **How to apply**: Bootstrap §7 scaffolds `apps/web/` with `astro + @astrojs/svelte + @astrojs/cloudflare`. `output: 'server'` on Pages adapter to support auth callbacks and API routes.
- **Status**: Firm for Phase 0. Revisit if a sub-app needs full-SPA interactivity.

## [2026-04-19] — Node runtime: 22 LTS
- **Decision**: Node 22 as the runtime for local dev and Cloudflare Pages builds. Pinned via `NODE_VERSION=22` env var on Pages.
- **Context**: CF Pages needs an explicit Node version pin; default is old.
- **Alternatives considered**:
  - Node 20 LTS — rejected, still valid but more conservative. New project should start on the most recent Active LTS.
  - Node 24 (Current) — rejected, not LTS, not recommended for production.
- **Rationale**: Node 22 entered LTS in October 2024, Active support through October 2027. Native top-level `await`, stable `require(esm)`, and V8 12.4 perf improvements. Works out of the box with Astro, Svelte, Supabase SDK, and CF Pages.
- **Status**: Firm.

## [2026-04-19] — Custom fields: hybrid JSONB + definition table (deferred implementation)
- **Decision**: Hour will support per-organization custom fields on the main entities (`contact`, `project`, `event`) via a hybrid pattern: a `custom_field_definition` table per org defines schema (name, type, required, options, display order), and each entity carries a `custom_fields jsonb NOT NULL DEFAULT '{}'::jsonb` column that stores values. UI renders form fields dynamically from the definitions. GIN index on the JSONB column when filtering needs it.
- **Context**: B2B live-performing-arts organizations have widely different metadata needs on contacts and projects (sala vs festival vs programmer require different fields; SGAE/AIE contract flags, aforo, taquilla garantizada, ficha técnica links, etc). Without a custom fields system, users inflate the `notes` free-text field and lose structure, or we get an endless stream of "add column X" requests post-launch.
- **Alternatives considered**:
  - Native columns only — rejected, can't anticipate every tenant's needs, leads to bloated schema or escape-valve via `notes`.
  - Pure JSONB with no definitions — rejected, no validation, no dynamic UI, each org builds its own conventions and the data gets incoherent.
  - EAV (separate `custom_field` + `custom_field_value` tables) — rejected, join-heavy, N+1 risk, complex queries for a use case that rarely needs relational analytics across custom fields.
  - Per-tenant schema migrations (add columns per org) — rejected, operational nightmare at SaaS scale, breaks multi-tenant RLS.
- **Rationale**: Hybrid keeps native columns for universally needed fields (name, email, status, organization_id, etc.) where we need indexing, RLS filtering, and typed joins; puts the genuinely per-tenant stuff in JSONB where it flexes without migrations. The `custom_field_definition` table gives us dynamic form rendering + app-layer validation. GIN on JSONB handles the filtering needs of Phase 1 scale (thousands of rows per org, not millions). When a custom field "graduates" (becomes universal across tenants), it migrates from JSONB to a native column cleanly.
- **When to implement**: NOT Phase 0 (only Marco + Anouk, no demand). Implement when either (a) the first Phase 1 customer explicitly requests custom fields, or (b) we find ourselves adding native columns for single-tenant needs for the second time. Estimated cost when triggered: ~2 days for schema + RLS + dynamic form rendering.
- **Prep work done now (Phase 0)**: ~~none yet. Open question — whether to land the 3 `custom_fields` JSONB columns (contact / project / event) now as migration 0005 so adding the definition table and UI later is purely additive, or defer all of it. Pending Marco's decision.~~ → **Resolved 2026-04-19 (same day): JSONB columns landed.** See next ADR below.
- **UI corollary**: the same `form_schema`/definition pattern can drive native-field rendering too, but we won't go that route. Native entities (contact, project, event, rider) get hand-written forms for polished UX; only custom fields are schema-driven. Two form engines, converging at the composition layer.
- **Status**: Partially implemented — JSONB storage columns + GIN index present (migration 0005). `custom_field_definition` table and dynamic UI rendering still deferred to Phase 1 or on-demand.

## [2026-04-19] — Activate `custom_fields jsonb` columns in Phase 0
- **Decision**: Land migration `0005_custom_fields` now, which adds `custom_fields jsonb NOT NULL DEFAULT '{}'::jsonb` to `contact`, `project`, and `event`, plus a GIN index (`jsonb_path_ops`) on `contact.custom_fields`. The earlier ADR "Custom fields: hybrid JSONB + definition table (deferred implementation)" was marked as prep-work pending; this resolves it: the storage columns ship now, the `custom_field_definition` table and dynamic UI remain deferred.
- **Context**: The real import dataset (Mostra Igualada 2026 — 4 CSV exports + 1 PDF dossier) introduces two classes of metadata that do not justify native columns:
  1. **Provenance** — `Número Registre`, raw `Tipologia`, raw `Categoria procedència`, `ingested_at` timestamp. Per-batch, per-source, variable shape across future imports.
  2. **Qualitative enrichment** — the PDF dossier carries per-programmer `INTERÈS ARTÍSTIC` and `DESCRIPCIÓ` fields that won't exist in the next source.
   Storing these in `notes` collapses structure; creating columns per source bloats the schema and doesn't scale past the first festival.
- **Alternatives considered (at this decision point)**:
  - Store provenance in `notes` as free text — rejected, unsearchable and loses fidelity.
  - Create dedicated columns (`source_id INT`, `source_name TEXT`, etc.) — rejected, any second festival adds more columns, same anti-pattern the original ADR was trying to avoid.
  - Defer until Phase 1 — rejected, import-plan.md needs a home for provenance today, not in six months. Refactoring the import in-place later is more expensive than the zero-cost migration now.
  - Activate only on `contact` — rejected, consistent with the original design that named all three entities; `project` and `event` are also likely to pick up per-tenant metadata (e.g. custom project status codes, external-calendar sync cursors).
- **Rationale**: The zero-cost bet (one ALTER TABLE per tenant entity, one GIN index) was the gating question in the earlier ADR. The real first import provides the concrete justification to flip the switch. Keeping the `custom_field_definition` table and dynamic UI deferred respects the original ADR's cost/benefit position — tenant-configurable fields are not needed while MaMeMi is the only tenant.
- **How to apply**: Migration 0005 already applied via Supabase MCP. `build/schema.sql` reconciled. Import-plan.md §3.5 specifies the JSONB shape (`sources.<source_slug>` namespace for provenance; `dossier_2026` for PDF enrichment).
- **Consumer conventions**: Always merge with `jsonb ||` (never overwrite). Prefer namespaced keys (`sources.mostra_igualada_2026.*`, never root-level `registre`). Reserved root keys: `sources` and anything ending in `_*` for future internal uses.
- **Upgrade path**: When the first Phase 1 customer needs tenant-configurable fields, the `custom_field_definition` table + dynamic renderer is purely additive — no changes to the storage columns already in place.
- **Status**: Firm. Migration applied 2026-04-19.

## [2026-04-18] — Deferred to kickoff session
Items NOT yet decided, to address when starting schema work:

- ~~Frontend framework confirmation~~ — resolved 2026-04-19 (Astro + Svelte). See ADR above.
- ~~Auth flow: magic link only (Phase 0) vs + Google OAuth (Phase 1)~~ — resolved 2026-04-19 (magic-link only, later superseded by password+TOTP). See ADRs above.
- ~~Repo under Marco's GitHub user vs new `zerosense` org~~ — resolved 2026-04-19, see entry above.
- ~~Custom fields: whether to land the 3 `custom_fields` JSONB columns now (Phase 0) as prep~~ — resolved 2026-04-19 (landed). See ADR "Activate `custom_fields jsonb` columns in Phase 0" above.
- Staging deploy frequency: per-PR vs on-merge-only
- Ableton/Qlab integration depth (read-only metadata vs two-way sync) — Phase 1+ feature

## [2026-04-19] — Polymorphic core: workspace + project + engagement (supersedes organization/contact/event model)
- **Decision**: Rewrite the schema around three concentric entities —
  1. **`workspace`** (replaces `organization`) with `kind` ∈ { `personal`, `team` }. Every user gets a personal workspace by default; teams are workspaces shared by membership.
  2. **`project`** gains a `type` ∈ { `show`, `release`, `creation_cycle`, `festival_edition` }. Replaces the need for per-artefact tables (no separate `release`, `tour`, `campaign`).
  3. **`date`** is the universal child of a project with `kind` ∈ { `performance`, `rehearsal`, `residency`, `travel_day`, `press`, `other` }. Replaces `event`.
 
  Contacts are split into a three-layer model:
  - **`person`** — global, cross-workspace identity (one row per real human, deduped on email).
  - **`engagement`** — per (person × project × workspace) row carrying the professional relationship (role, status, first_contacted_at, last_contacted_at, provenance). Replaces `contact_project` and the `contact_tier`/`contact_project_status` enums.
  - **`person_note`** — workspace-scoped note on a person with `visibility` ∈ { `workspace`, `private` }. Enables the "mine vs ours" separation called out in the research (`99-patterns.md §3.1`).
 
  Per-project permissions go through a new **`project_membership`** with `role` ∈ { `lead`, `collaborator`, `viewer` } and `scope text[]` drawn from { `dates`, `engagements`, `documents`, `notes`, `finance` }. The workspace-level `membership` gains a `guest` role for external collaborators scoped to one project only.
 
  Anti-CRM vocabulary becomes canonical: use `date`, `hold`, `letter_of_interest`, `programmer`, `promoter`, `gig`, `engagement`. Prohibited in schema, code, and UI: `lead`, `pipeline`, `funnel`, `conversion`, `deal`, `prospect`. `difusion-2026-27` is **not** a schema entity — it is a filtered view over `date` rows of the MaMeMi show where `date.status ∈ { tentative, held }` and the season matches.
 
- **Context**: Marco uploaded a 10-file research dossier on Hour's target profiles (theatre company, indie band, production company, self-managed band, solo artist, freelance distribution agent, tour technician, manager/booking agent) plus a cross-cutting synthesis. The existing schema — organization / contact / contact_project / event — has **five structural fractures** against what the research shows is actually needed:
  1. The research (`99-patterns.md §3.1`) documents a clean "mine vs ours" contact split across every profile. The current `contact` table has no concept of visibility scope — anyone with workspace access sees every note on every contact. This is a showstopper for the freelance-distribution and manager/booking-agent profiles, where the contact book *is* the business asset.
  2. Profiles 5, 6, 7, 8 (solo artist, freelance distribution, tour technician, manager) each work across multiple principals in parallel. They need one identity that can switch or aggregate across workspaces. The current model treats `organization` as the only top-level scope and has no place for a personal workspace. Research §5 calls this the "multi-tenant freelance reality".
  3. The current `event` table is music-tour-centric. Theatre and dance profiles' calendars mix performances, residencies, rehearsals, travel days, and press days as first-class rows; releases and festival editions share the same calendar primitive. A polymorphic `date` with a `kind` enum is the right generalization (research §8 thesis validation).
  4. `project` has no `type` discriminator. A show, a record release, a creation cycle, and a festival edition are all "projects" but have different timelines and different child sets. A `type` enum closes this without multiplying entity tables.
  5. Per-project permissions don't exist — today's `membership` is all-or-nothing per workspace. The research's manager-booking-agent profile (profile 08) needs `guest` collaborators who see exactly one project and nothing else. `project_membership.scope text[]` is the minimal surface that covers this.
 
  Marco's anchor for scope: *"quiero que lo estuvieras escribiendo y pensando como si fuera la primera vez que lo escribas. Si se rompen cosas, se rompen cosas. Es lo menos importante ahora mismo... haz absolutamente todo lo que has dicho incluido la ola 3."* → all three waves (vocabulary rename, polymorphic structure, engagement + private layer) ship in Phase 0 as a single destructive reset. No data to preserve (0 auth.users, 0 real rows — only the `mamemi` organization stub from an earlier manual seed).
 
- **Alternatives considered**:
  - **Iterative migration (Wave 1 → 2 → 3 across weeks)** — rejected. Marco's explicit instruction was to treat it as a first-write; also, the intermediate states (e.g. `contact` + new `person` coexisting) would double the RLS surface for a stretch of days and invite inconsistencies.
  - **Keep `organization`, add `personal` as a kind** — rejected. The word "organization" is wrong for a solo artist's personal workspace; the research shows the vocabulary matters to the target audience. Rename to `workspace` is cheap at zero users.
  - **`campaign` entity for Difusión-2026-27** — rejected. Marco corrected the model: a season's booking outreach is a filter over the show's pending `date` rows, not a separate artefact. Introducing `campaign` would create exactly the duplication the research warns against.
  - **Keep `event` and add `type` enum** — rejected in favour of renaming to `date`. Theatre/dance vocabulary universally says "fecha" / "date"; "event" in this audience implies a programmer-side listing, which conflates two different concepts.
  - **Per-entity visibility flags (`note.is_private boolean`)** — rejected in favour of a `visibility` enum on `person_note`. Enum leaves room for `team`/`workspace`/`project`/`private` gradations later; boolean would force a future ALTER.
  - **Include DIY bands (profile 04 — self-managed band) in Phase 0 import/seed** — rejected per research §10. DIY bands' workflow centres on DAW/streaming/merchandise tooling Hour does not serve. Phase 0 personas are: small-medium theatre/dance/circus company, freelance distribution agent, manager/booking agent, solo artist. Phase 1 re-evaluates DIY bands separately.
 
- **Rationale**:
  - **Cost is lowest now.** Zero auth.users, zero real data rows. The destructive reset is one MCP migration (`DROP ... CASCADE` + recreate). A month from now the same refactor is a days-long data migration; a quarter from now it is a rewrite.
  - **Schema encodes the business model.** The three-layer contact split and the personal/team workspace distinction are not implementation details — they are the research's primary finding. Shipping a schema that can't express them would force a rewrite before the first external user.
  - **Polymorphism via `type` + `kind` enums keeps table count down.** Four project types × one `project` table is still simpler than four parallel tables with shared-but-slightly-different columns. `date.kind` does the same for the calendar layer.
  - **`scope text[]` on `project_membership` is expressive enough.** Research profile 08 (manager) gave the concrete constraint: "see this one project's dates and engagements, but not finance, and not other projects". A text array of capability tokens checked in RLS helper `has_project_access(project_id, scope)` covers that without adding a capability table.
  - **Anti-CRM vocabulary is a product decision.** The research profiles (esp. 01 theatre company and 05 solo artist) explicitly reject CRM framing in interviews. Enshrining the vocabulary in the schema makes it impossible to drift: a column called `engagement_status` will get translated to "estado" in the UI, never "stage in the pipeline".
 
- **Table changes (one destructive migration)**:
  - **CREATE**: `workspace`, `date`, `person`, `engagement`, `person_note`, `project_membership`.
  - **RENAME/RESHAPE**:
    - `organization` → `workspace` (add `kind workspace_kind NOT NULL`, drop `type org_type`).
    - `project` gains `type project_type NOT NULL`; `status` stays.
    - `membership` gains `guest` as a new `membership_role` value.
  - **DROP CASCADE**: `contact`, `contact_project`, `event`, `rider`, `file`, `note`, `task`, `crew_assignment`.
  - **SURVIVE intact**: `audit_log`, `user_profile`, `tag`, `tagging`.
 
- **Enum changes**:
  - **ADD**: `workspace_kind` (`personal`, `team`), `project_type` (`show`, `release`, `creation_cycle`, `festival_edition`), `date_kind` (`performance`, `rehearsal`, `residency`, `travel_day`, `press`, `other`), `date_status` (`tentative`, `held`, `confirmed`, `cancelled`, `performed`), `engagement_status` (`idea`, `proposed`, `discussing`, `held`, `confirmed`, `cancelled`, `declined`, `performed`, `dormant`), `project_member_role` (`lead`, `collaborator`, `viewer`), `person_note_visibility` (`workspace`, `private`).
  - **DROP**: `contact_project_status`, `contact_tier`, `event_status`, `event_type`, `file_status`, `linkable_entity`, `notable_entity`, `org_type`, `task_section`.
  - **ALTER**: `membership_role` gains `guest`. `project_status` stays.
 
- **RLS and auth-hook contract**:
  - Rename helper `current_org_id()` → `current_workspace_id()`; `current_user_role()` → `current_workspace_role()`. Claim name changes from `current_org_id` → `current_workspace_id` in the JWT; `custom_access_token_hook` updated accordingly.
  - New helper `has_project_access(project_id uuid, scope text)` reads `project_membership` joined to workspace membership; called from RLS policies on `date`, `engagement`, `person_note`, and future per-project tables.
  - `person` is **global** (no `workspace_id`); readable to any authenticated user who has at least one `engagement` referencing the person, writable by the user who created the row plus any workspace the person is currently engaged with. (Enforced via policy, not via ownership column.)
  - `person_note` with `visibility='private'` is readable only by the author; `visibility='workspace'` follows the workspace membership rules.
 
- **Seed after migration**:
  - One workspace: `Marco Rubiol` (kind=`personal`, slug=`marco-rubiol`). Membership: Marco as owner.
  - One project inside it: `MaMeMi` (type=`show`, status=`active`, slug=`mamemi`).
  - The 156 contacts from the Difusión-2026-27 CSV re-seed as `person` rows (global, deduped on email) + `engagement` rows (workspace=Marco Rubiol, project=MaMeMi, status=`proposed`).
  - `Difusión 2026-27` has **no** row in any table. It is a saved UI filter: project=MaMeMi AND engagement.status IN (`proposed`, `discussing`, `held`) AND season=`2026-27`.
 
- **Impact on existing artefacts**:
  - `build/schema.sql` — rewritten from scratch (Task #22).
  - `build/rls-policies.sql` — rewritten from scratch (Task #23).
  - `build/auth-hooks.sql` — claim renamed `current_org_id` → `current_workspace_id`; read-target table renamed `membership` stays (workspace-level `membership` retains the name).
  - `build/architecture.md`, `_context.md`, `bootstrap.md` — updated to reflect new model (Task #28).
  - `scripts/03_load_to_hour.py` — emits `person` + `engagement` pairs instead of `contact` + `contact_project` (Task #26).
  - `apps/web/src/api/prospects.ts` → rename to `engagements.ts` (Marco applies in Windsurf — Task #27).
  - db-types.ts regenerated post-migration (Task #27).
 
- **Supersedes**:
  - **"Multi-tenancy from day one" (2026-04-18)** — the *principle* stands (tenant isolation at DB level from day one), but the tenant column is now `workspace_id`, not `organization_id`, and the JWT claim is `current_workspace_id`. The "2 extra lines per migration" promise holds.
  - **"Activate `custom_fields jsonb` columns in Phase 0" (2026-04-19)** — JSONB columns carry over onto the new tables: `person.custom_fields`, `project.custom_fields`, `date.custom_fields`. GIN index follows (`person.custom_fields`). `engagement.custom_fields` added for provenance (replaces the old `contact_project` ad-hoc fields).
 
- **Does NOT supersede**:
  - UUID v7 PK choice — stands.
  - Stack (Supabase / CF Workers / R2 / Astro+Svelte) — stands.
  - Auth flow (email+password + optional TOTP) — stands.
  - Region (eu-central-1) — stands.
  - Subdomain (hour.zerosense.studio) — stands.
 
- **How to apply**: Tasks #22 → #28 execute in order. Migration is one MCP `apply_migration` call with `DROP ... CASCADE` + full recreate. Rollback plan: none needed (0 real users, 0 real data). If recreation fails, restore from the `initial_schema` + `rls_and_audit` + `hardening_search_paths` + `policy_consolidation_and_fk_indexes` migration chain already in history.
 
- **Research citations**: `research/99-patterns.md` §3.1 (mine vs ours contact split — architectural requirement), §5 (multi-tenant freelance reality — workspace kind=personal|team), §6.1 (Phase 0/1 must-have features), §8 (polymorphic project thesis validation), §10 (headline recommendations, incl. DIY band exclusion from Phase 0).
 
- **Status**: Firm. Scope locked: no DIY-band profile handling in Phase 0, no `campaign` entity, no separate release/tour/festival tables. Wave-by-wave iteration explicitly rejected in favour of a single destructive reset.

## [2026-04-19] — ADR-001 — Engagement is a distinct entity from Show
- **Context**: The polymorphic reset earlier today introduced a single `engagement` row per (person, project, workspace) to carry the booking relationship. A later director review found that "the conversation" and "the actual gig" have different lifecycles: one engagement can produce 0, 1, or N shows (recurring venues, tours, follow-ups, conversations that never materialize). Without an explicit `show` entity, confirmed gigs had no place to live except by overloading `engagement` or `date` with venue/fee columns — conflating two distinct concepts.
- **Decision**: `engagement` persists and is bound to (person × project × workspace), carrying anti-CRM status. `show` is a separate atomic entity bound to (project, performed_at, venue_id). Holds without a confirmed date live in `engagement` (status=`hold`); holds with a date live in `show` (status=`hold`/`hold_1/2/3`). Shows connect back to their originating engagement through an optional `show.engagement_id uuid null` FK — standalone shows (cold bookings) are valid, engagements without shows are valid.
- **Alternatives considered**:
  - Conflate engagement and show into one table — rejected, forces every confirmed gig to overwrite the conversation history; can't model recurring engagements (same programmer, multiple seasons).
  - Make engagement a child of show (N:1) — rejected, inverts the natural timeline (conversation precedes gig, not the other way around).
  - Keep engagement only, add venue/fee columns on engagement — rejected, leaves N-shows-per-engagement unrepresentable and pollutes the engagement status enum with execution states (done/invoiced/paid) that belong to the gig.
- **Rationale**: Two lifecycles, two entities. Engagement status is about conversation state (`contacted, in_conversation, hold, confirmed, declined, dormant, recurring`). Show status is about execution state (`proposed, hold, hold_1/2/3, confirmed, done, invoiced, paid, cancelled`). Clean separation keeps both enums short and meaningful.
- **Consequences**:
  - Schema: new `show` table with `engagement_id uuid null` FK. `engagement.date_id` dropped (the linkage now lives on the show side).
  - RLS: `show` and `engagement` have independent permission checks (`edit:show` vs `edit:engagement`).
  - Import: the Mostra 2026 loader creates `engagement` rows (status=`contacted`) but no shows. Shows land as Marco confirms dates manually.
  - UI: two distinct views — "conversaciones" (engagement list) vs "calendario" (show calendar). A show detail view shows the parent engagement if any.
  - Docs: ARCHITECTURE §6 entity map, import-plan §3.5, bootstrap §4 count.
- **Status**: Firm.

## [2026-04-19] — ADR-002 — `show.status` with simple and prioritized hold variants
- **Context**: The performing arts industry uses two distinct "hold" semantics: (a) theatre/dance — a programmer blocks a slot tentatively while they work out the season; two "simple holds" on the same slot can coexist until one resolves; (b) music industry — holds are explicitly ranked (`hold 1`, `hold 2`, `hold 3`) by priority, where the `hold 1` has first right to convert to confirmed. Modelling only one of these two conventions would force Phase 1 music-industry customers (Phase 1 target: solo artists, booking agents) into awkward workarounds, or force theatre users (Phase 0) to pick an arbitrary priority number.
- **Decision**: Single enum `show_status` with values in lifecycle order: `proposed, hold, hold_1, hold_2, hold_3, confirmed, done, invoiced, paid, cancelled`. `hold` is the simple theatre/dance variant. `hold_1/2/3` covers prioritized music-industry holds. No UNIQUE constraint on `(project_id, performed_at, venue_id)` — two simple holds on the same slot coexist until one resolves. The UI adapts its affordances by workspace settings (`settings.booking_mode ∈ {simple, prioritized}`), but the enum supports both.
- **Alternatives considered**:
  - Separate `is_held bool` + `hold_priority int null` columns — rejected, scatters the state across two columns, breaks the clean lifecycle order useful for queries like `WHERE status >= 'confirmed'`.
  - Per-workspace hold conventions with pluggable enum — rejected, Postgres enums can't be per-tenant without a `text` column that loses type safety.
  - Two enums (`show_status` + `hold_priority_enum`) — rejected, doubles the state space and makes transitions harder to reason about.
- **Rationale**: One enum, lifecycle-ordered, covers both conventions without forcing a choice at the schema level. The absence of the unique constraint is what makes simple holds workable — two coexisting holds on the same slot is a valid business state.
- **Consequences**:
  - Schema: `show.status` is `show_status` enum with 10 values. No UNIQUE `(project_id, performed_at, venue_id)`.
  - UI: needs a setting at workspace level to pick the default booking mode; hold pickers and conflict indicators depend on that setting.
  - Reports: "confirmed or later" queries use `status IN ('confirmed','done','invoiced','paid')`; "any hold" uses `status LIKE 'hold%'` (careful with Postgres enum — use `status IN ('hold','hold_1','hold_2','hold_3')` in practice).
  - Migration in Phase 1: adding a fourth hold priority (`hold_4`) is a single `ALTER TYPE` — trivial.
  - Docs: ARCHITECTURE §11 decisions table, bootstrap smoke test.
- **Status**: Firm.

## [2026-04-19] — ADR-003 — Money lives in three tables (invoice, payment, expense) + `invoice_line` bridge
- **Context**: An earlier draft put fee columns directly on `show` (`fee_amount`, `fee_currency`) with status flags `invoiced`, `paid`. That shape breaks on three real scenarios: (1) **partial payments** — a booking typically pays 30% advance + 70% on the day; the show can't carry one amount and one paid_at. (2) **Multi-show invoices** — a tour of 8 shows is billed as one invoice with 8 line items; the shows can't each hold a fragment of the invoice. (3) **Tax retentions** — Spanish invoices separate subtotal, IVA (VAT), and IRPF (withholding); the show row would balloon with tax columns that rarely apply.
- **Decision**: Three first-class tables plus one bridge:
  - `invoice` — header row (number, issued_on, status, subtotal, vat, irpf, total, payer_person_id). Can reference a project (`project_id null`) or stand alone (workspace-level invoicing).
  - `invoice_line` — line item (invoice_id, show_id null, description, quantity, unit_amount, line_total generated). Multiple lines per invoice; lines optionally reference shows (tour billing) or describe other work.
  - `payment` — abono against an invoice (invoice_id, amount, received_on, method, reference). N:1 with invoice — supports advance + rest.
  - `expense` — cost incurred (category, amount, incurred_on, receipt_url, paid_by_user_id, reimbursed). CHECK constraint: exactly one of `show_id` OR `line_id` is set (never both, never neither) — grounds every expense in a project via the show/line chain.
  - Fee columns stay on `show` (`fee_amount`, `fee_currency`) as the **intended** price. The `invoice_line.unit_amount` is the **billed** price; they should usually match but can diverge (discount, tax recalc).
  - Column-level gating for `show.fee_*`: a trigger `guard_show_fee_columns` (BEFORE UPDATE) requires `has_permission('edit:money')` when fee columns change; a SQL view `show_redacted` hides the fee columns when the caller lacks `read:money`. Policy on the base table stays simple (`edit:show`) and the fee gate lives in the trigger — same pattern as the other `guard_*` triggers.
- **Alternatives considered**:
  - Fee columns on show + status flags for invoice/paid — rejected, breaks on all three scenarios above.
  - Single `transaction` table polymorphic by `kind` — rejected, loses the structural difference between an invoice (has tax breakdown) and a payment (has method); polymorphic tables hide shape at the cost of query clarity.
  - External billing system (Holded/Quaderno) from day 1 — rejected, Phase 0 doesn't justify an external integration; the `build/architecture.md` §10 already scopes this out.
- **Rationale**: Three clean entities that map to how a production company actually tracks money. `invoice_line` lets one invoice bill N shows — the tour-as-one-invoice pattern is common enough to deserve schema support. The fee columns on `show` capture "what we agreed on", which is different from "what we billed" and "what was paid" — shadowing all three is necessary for reconciliation.
- **Consequences**:
  - Schema: 4 new tables (invoice, invoice_line, payment, expense) + `show.fee_amount` / `show.fee_currency`.
  - RLS: `read:money` / `edit:money` permissions gate all four tables. `show` read-path has a `show_redacted` view that masks fee when caller lacks `read:money`; write-path has the `guard_show_fee_columns` trigger that blocks fee UPDATE without `edit:money`.
  - UI: invoice editor supports N lines; payment list hangs off invoice detail; expense list lives on show/line detail with a total roll-up.
  - Reports: "facturado pero no cobrado" = `SUM(invoice.total - payments)`. "Ingresos reales por proyecto" = `SUM(payments on invoices where invoice.project_id=X)`.
  - Docs: ARCHITECTURE §6 entity map, bootstrap count, import-plan (not affected — loader doesn't create money rows).
  - Spanish gestoría integration (Phase 2+): `invoice.number` is free-text so any numbering scheme fits (Holded, manual, custom).
- **Status**: Firm for Phase 0. Revisit invoice_line shape if Phase 1 needs multi-currency lines within one invoice (currently `invoice.currency` applies to the whole invoice).

## [2026-04-19] — ADR-004 — Reset v2 executes before any real data
- **Context**: Seven decisions (ADR-001..007) ship as a bundle. They touch tables, enums, RLS helpers, and the import pipeline. The alternative — shipping them incrementally over weeks — would require writing data migrations (rename `contact_project` → `engagement`, add `line`, split show from engagement) that each carry risk and require rollback plans. Current DB state: 0 auth.users, 0 real business rows (only the earlier polymorphic reset's table skeletons; the loader has not run).
- **Decision**: One destructive reset. `build/schema.sql` and `build/rls-policies.sql` are rewritten from scratch (the files become the canonical readable copy of the new DB). The applied migration is `DROP SCHEMA public CASCADE; CREATE SCHEMA public;` followed by the full schema + RLS recreation. Marco signs up after the reset lands, the `custom_access_token_hook` is enabled manually, and only then the 156-contact loader runs against the new schema.
- **Alternatives considered**:
  - Incremental migrations — rejected, high coordination cost and no business value while the DB is empty.
  - Wave-by-wave rollout (rename first, then add tables, then RBAC) — same rejection as above, plus the intermediate states carry inconsistent RLS surfaces for days.
  - Branch DB and dual-write — rejected, pointless with zero data.
- **Rationale**: Zero data = zero data loss. The cost of the reset now is one migration; the cost of the same refactor in a month is a multi-day data migration; in a quarter, a rewrite. Ship the reset while the cost is still zero.
- **Consequences**:
  - Schema: supersedes parts of the earlier "Polymorphic core" ADR (table set and enums change; the three-layer contact model — person + engagement + person_note — survives unchanged).
  - Migration: single MCP `apply_migration` call replacing the prior history. No rollback plan needed.
  - Docs: every artefact under `build/*` gets a coherent "v2" stamp; README references bump.
  - Import pipeline: the loader ran pre-flight checks but never executed a real load; this is still the zero-loss window.
  - Bootstrap §4 table count shifts from 12 to 18.
- **Status**: Firm. Window closes the moment Marco signs up and runs the loader.

## [2026-04-19] — ADR-005 — `line` as its own table between project and show
- **Context**: A project is too coarse for many real groupings — a tour of 8 shows across Catalunya + Madrid + Valencia is one project (the MaMeMi show) but three distinct touring batches that each have a budget, a contact at a presenter, and a settlement window. Putting all 8 shows directly under the project loses that grouping; renaming `project` to mean "tour" breaks the polymorphic model. The research dossier profiles (tour manager, manager/booking agent) all manage tour-shaped objects.
- **Decision**: New table `line`, an optional middle layer: `(id, workspace_id, project_id, name, kind line_kind, territory, status, start_date, end_date, dossier_url, notes, custom_fields)`. `kind ∈ {tour, season, phase, circuit, residency, other}`. Show gets `line_id uuid null FK line` — shows without a line are valid (one-offs). Expense also gets `line_id uuid null FK` but with the CHECK `(show_id IS NOT NULL) XOR (line_id IS NOT NULL)` — an expense grounds in either a show or a line (tour-level hotel bills, season-level insurance), never both.
- **Alternatives considered**:
  - Use a tag on show (`tour: "Catalunya primavera 2026"`) — rejected, tags don't carry territory, dates, or dossier; and we already deferred the tag infrastructure to Phase 0.5.
  - Use `show.custom_fields.tour_name` — rejected, same problem, plus the grouping can't be queried or joined cleanly.
  - Create `tour`, `season`, `residency` as separate tables — rejected, multiplies schema for one structural pattern.
- **Rationale**: One table, one discriminator enum, covers all known grouping patterns in live-arts production. Optionality (`line_id nullable`) means small projects don't pay the overhead.
- **Consequences**:
  - Schema: new `line` table; `show.line_id` FK; `expense.line_id` FK with XOR CHECK against `show_id`.
  - RLS: `line` uses `edit:show OR edit:project_meta` — producers can manage lines without being project leads.
  - UI: a project with any line row shows a "tour/season" tab; without, the project shows flat show list.
  - Reports: "contribution margin per line" = `sum(invoice_lines on shows of line) - sum(expenses on line) - sum(expenses on shows of line)`.
  - Docs: ARCHITECTURE §6 entity map, bootstrap count, expense CHECK.
- **Status**: Firm.

## [2026-04-19] — ADR-006 — Editable role catalog (`workspace_role`) + granular RBAC + per-membership overrides
- **Context**: The v1 flat `membership_role` enum (`owner, admin, member, viewer, guest`) mixed two concerns: *workspace access level* (can I even enter this tenant?) and *what can I do inside a project* (can I edit shows? see money?). The research profiles (theatre company with external press, solo artist with a distribution collaborator) show real teams need fine-grained permissions per project — a press agent should read engagements but not money; a tour manager should edit shows but not manage memberships. Forcing every case into 5 flat roles misrepresents the real permission surface.
- **Decision**: Three-layer permission system, all living in the schema from day 1:
  1. **Workspace-level access (`workspace_membership.role`)**: keeps the flat `membership_role` enum as authority for *workspace entry*. `owner` and `admin` bypass all project-level permission checks (Phase 0: Marco and Anouk are owners and must see everything). The enum **is retained, not superseded** — `workspace_role` **complements** it, not replaces it.
  2. **Editable role catalog (`workspace_role` table)**: per-workspace list of named roles (`code, label, access_level, permissions text[], is_system bool, archived_at`). 15 system roles seeded on workspace creation via trigger `seed_system_roles_on_workspace` (owner, admin, producer, production_manager, tour_manager, distribution, director, author, technical_director, performer, light_design, sound_design, stage_design, costume_design, press). Users can add custom roles, archive unused ones, edit labels and permissions — even on system roles (system flag only prevents DELETE, not UPDATE).
  3. **Per-project assignment with overrides (`project_membership`)**: `roles text[]` (codes from `workspace_role` of the same workspace, validated by trigger), `permission_grants text[]` (extra perms on top), `permission_revokes text[]` (perms removed). Effective permissions = `union(role.permissions for role in roles) + grants - revokes`. Phase 0 UI only edits role presets; `permission_grants` / `permission_revokes` are schema-ready for Phase 0.5/1 when external collaborators need fine-tuning.

  Vocabulary of permissions is **closed and hardcoded** (not user-editable): 10 strings across 3 groups — read (`read:money, read:engagement, read:person_note_private, read:internal_notes`), edit (`edit:show, edit:engagement, edit:money, edit:project_meta, edit:membership`), admin (`admin:project`). The `owner` system role holds all 10 listed **explicitly** in its `permissions` array — no `*` wildcard, no magic. Helper `has_permission(project_id, perm)` does an exact-match scan over effective permissions; the only bypass is the workspace owner/admin fallback, which is explicit in the function body.
- **Alternatives considered**:
  - Keep the flat enum only — rejected, can't model press-reads-engagement-but-not-money without proliferating roles or adding side tables.
  - Full policy engine (Casbin / OPA) — rejected, operational overhead for a Phase 0 team of 2.
  - Wildcard `*` permission for owner — rejected, hides the permission surface behind magic; explicit list is auditable and makes migrations (add a permission) visible.
  - Make `workspace_role` global (not per-workspace) — rejected, each team wants to name roles their own way ("dramaturg" vs "literary manager"); per-workspace is the right scope.
- **Rationale**: The 10-permission vocabulary covers every access-control decision the Phase 0 and Phase 1 UI needs to make. `workspace_role` turns the vocabulary into team-editable presets. `project_membership.roles/grants/revokes` gives per-case flexibility without a UI for it yet. The owner/admin bypass keeps the Phase 0 team (Marco + Anouk) from tripping over their own permission checks while still enabling principled fine-grained access for external collaborators later.
- **Consequences**:
  - Schema: new `workspace_role` table, new enum `workspace_role_access_level`, `project_membership` refactored (drop role/scope, add roles/grants/revokes).
  - Triggers: `seed_system_roles_on_workspace` (AFTER INSERT on workspace, 15 rows with explicit permissions) and `validate_project_membership_roles` (BEFORE INSERT/UPDATE on project_membership, rejects unknown or archived codes).
  - RLS helper: new `has_permission(project_id, perm)` replaces most `current_workspace_role() IN (...)` checks. Explicit workspace owner/admin bypass documented in the function.
  - UI: Phase 0 only exposes role presets from the catalog; `permission_grants/revokes` exist but are not yet editable.
  - Auditability: `workspace_role` rows are in `audit_log`; role changes are traceable.
  - Docs: ARCHITECTURE §6 entity map, bootstrap helper count, plus this ADR as the canonical reference for the permission vocabulary.
- **Status**: Firm for the schema. UI for per-person overrides explicitly deferred (see "Deferred" section).

## [2026-04-19] — ADR-007 — Drop `project.type`; polymorphism comes from which subentities a project has
- **Context**: The earlier polymorphic reset added a `project.type` discriminator (`show | release | creation_cycle | festival_edition`). With `line`, `show`, and `date` now first-class children, the type tag becomes redundant: the adaptive UI can already tell what kind of project it is by looking at which child rows exist (any `line` rows → tour/season project; any `show` rows → performance project; only `date` rows → creation cycle; etc.). Maintaining a type tag in parallel with subentity presence creates two sources of truth that can drift (project marked `type=show` but has zero show rows).
- **Decision**: Drop `project.type` and the `project_type` enum entirely. Polymorphism is **emergent from subentity presence**, not declared up front. The UI inspects which children exist and adapts — "add a show", "add a tour", "log a rehearsal" — based on what the user does, not what the user declared.
- **Alternatives considered**:
  - Keep the type tag for quick filtering ("show me all releases") — rejected, the same filter works as "projects with `engagement` but no `show` yet" or via custom_fields conventions; not worth the type-drift risk.
  - Replace the enum with a view (`project_type_view`) that computes type from children — rejected, adds complexity for a UI affordance that doesn't need SQL-level support.
  - Keep type as a user-editable text field — rejected, invites inconsistent capitalisation and no-one will fill it out reliably.
- **Rationale**: Data model follows behaviour. If a project has shows, it's a show project — no additional declaration needed. Lets users mix (a creation cycle that also has a premiere tour without forcing "pick one").
- **Consequences**:
  - Schema: `project.type` column and `project_type` enum dropped. The `type` column in earlier migrations will be removed in the reset.
  - Import: `build/import/03_load_to_hour.py` no longer passes `type='show'` when upserting the mamemi project. Already flagged for Windsurf adjustment.
  - RLS: no change — project policies never branched on type.
  - UI: project detail is a single adaptive view; it shows the "Tour" tab only when `line` rows exist, the "Calendario" tab only when `show` or `date` rows exist, etc.
  - Partial supersession of the earlier "Polymorphic core" ADR — the three-layer contact model, workspace kind, and date/show split all stand; only the project type discriminator is retired.
  - Docs: ARCHITECTURE §6 entity map (remove `type` from project description), bootstrap (no `type` in seed SQL), import-plan §3.2.
- **Status**: Firm.

---

## Deferred

Explicit non-goals and schema-ready-but-UI-deferred items. Not addressed in the 2026-04-19 reset; captured here so they don't get lost.

### D1 — Tasks + Tags (Phase 0.5)
- **Scope**: `task` entity (polymorphic by `entity_type`, attaches to project/line/show/date/engagement or sits free at workspace level) with the `dispatch → queue → ping → deferred → shelf → trace` taxonomy already established in `_methød/markdown.md`. Tag vocabulary split in three groups: (a) event kinds — already covered by `date.kind` and `show.status`, no new column; (b) work categories — `#creative`, `#admin`, `#logistics`; (c) cross-cutting behaviour triggers — `#billable`, `#contract`, `#urgent`. Per-workspace tag catalog + polymorphic tagging join table restricted by a `taggable_entity` enum.
- **Why deferred**: Phase 0 runs without tasks (ad-hoc todos live in Marco's `.zerø` _tasks.md and in `engagement.next_action_*` if we add it back). Tags are a Phase 0.5 convenience; reintroducing them now bloats the reset scope.
- **Trigger to activate**: first external user, or first time Marco repeatedly needs to group persons/projects by a property that custom_fields can't cover cleanly.

### D2 — UI for per-person permission overrides
- **Scope**: Visual editor for `project_membership.permission_grants` / `permission_revokes`. Lets an admin grant "press agent sees money on this one project" or revoke "tour manager can't edit membership on this one tour".
- **Why deferred**: Schema supports it from day 1 (ADR-006); UI in Phase 0 only edits role presets because the team is Marco + Anouk and they don't need per-person fine-tuning. Phase 0.5 or Phase 1 when external collaborators join.
- **Trigger to activate**: first external collaborator who needs a permission the role preset doesn't cover.

### D3 — Task entity (Phase 0, pre-UI)
- **Scope**: `task` table with polymorphic association (`project_id`, `line_id`, `show_id`, `engagement_id` — all nullable, at most one set). `origin` field: `manual | protocol | ai`. Manual tasks ship in Phase 0; protocol-driven tasks (automated from engagement lifecycle rules) in Phase 0.5; AI-suggested tasks in Phase 1+.
- **Why included in Phase 0**: Without tasks, the Desk view (primary screen) has no actionable content. Tasks are the backbone of the daily workflow for every research profile.
- **Trigger for protocol layer**: after 3+ months of manual task usage reveals which patterns Marco actually repeats.

### D4 — Communication layer (Phase 1+)
- **Scope**: Unified communication view (email, text, WhatsApp, calls) contextualised by House/Room/engagement. Filterable by the same sidebar filters as all other lenses. Not a CRM "activity feed" — a conversation view tied to the engagement lifecycle.
- **Why deferred**: Requires email integration (IMAP or provider API), WhatsApp Business API, call logging. Heavy infrastructure for Phase 0.
- **Trigger to activate**: Phase 1 kickoff, or when Marco's daily workflow repeatedly requires switching between Hour and Gmail to track the same conversation.

## [2026-04-20] — ADR-008 — Product vocabulary: House · Room · Run · Gig + Desk lens
- **Context**: Schema entity names (`workspace`, `project`, `line`, `show`) are technically correct but don't resonate with performing-arts professionals. The research across all 8 profiles shows that vocabulary determines whether users feel the tool is "for them" or "borrowed from another sector." A naming session on 2026-04-19/20 explored 15+ alternatives for the 3-level hierarchy (project → line → show), testing each against all 8 research profiles. Key findings: (a) Room fits the show/piece better than the company — theatre people think in shows, not companies; (b) the company/collective level already exists as `workspace` but needed a name; (c) "gig" is the universal word for an individual performance event across all profiles; (d) the primary UI view needed its own name.
- **Decision**: Four-level product vocabulary mapping to existing schema entities, plus one UI lens name:
  - **House** = `workspace` = the company, collective, or personal brand. Organisational boundary. Examples: "MaMeMi", "La Veronal", "Marco Rubiol".
  - **Room** = `project` = the show, piece, album, or production. The creative/commercial unit. Examples: "De què parlem...", "Espectáculo A", "Album 3".
  - **Run** = `line` = a grouping of gigs within a room. A tour, season, festival circuit, residency block. Examples: "Gira Catalunya primavera", "Festival run summer 2026", "Residència Aarhus".
  - **Gig** = `show` = a single performance event at a venue on a date. The atomic unit. Examples: "Teatre de l'Aurora, 9 mayo, €2.400".
  - **Desk** = the primary UI lens (the "Today/Home" view). What's on your plate — tasks, upcoming gigs, pending money, waiting items. Named to extend the house metaphor (House → Room → Desk = where you sit to work).
- **Vocabulary coherence**: House, Room, and Desk share a spatial/domestic metaphor (the planning space). Run and Gig are action/sector-native words (the execution space). The split is intentional: planning happens inside the house; execution happens outside. Both register types are monosyllabic, physical, and informal.
- **Alternatives explored and rejected**:
  - *Project · Line · Show* — technically accurate but generic; "line" means nothing in performing arts vocabulary.
  - *Project · Block · Show* — "Block" is neutral but cold; no emotional resonance.
  - *Project · Season · Show* — "Season" doesn't fit short tours or residencies.
  - *Project · Leg · Show* — "Leg" only works for touring; excludes non-touring profiles.
  - *Work · Arc · Show* — "Work" is good but "Arc" is too literary for daily use.
  - *Piece · Wave · Gig* — "Wave" is poetic but operationally unclear.
  - *Score · Movement · Beat* — too musical; excludes theatre/dance profiles.
  - *World · Path · Stop* — "World" is grandiose for small projects.
  - *Desk · Thread · Spot* — "Desk" as top level conflicts with its better fit as the UI lens name.
  - *Room · Set · Gig* — "Set" has too much technical theatre baggage (stage set, set list, DJ set).
  - *Room · Run · Show* — "Show" is good but less universal and informal than "Gig"; Marco confirmed "Gig" resonates better.
  - 3-level model with Room = company — rejected by Marco; Room must be the show/piece, which elevated the workspace to a named entity (House).
  - Not naming the workspace level — rejected; the sidebar groups rooms by house, so the house needs a label.
  - *Now* for the primary lens — rejected, too urgent/pressured.
  - *Home* for the primary lens — rejected, confuses with homepage and with House.
  - *Plate* for the primary lens — rejected, too informal and not spatial.
- **Validation against all 8 research profiles**:
  - Profile 01 (theatre/dance co): House = La Calòrica, Rooms = each piece in repertoire, Runs = tours/seasons, Gigs = performances. ✓
  - Profile 02 (indie band): House = the band, Room = the album/show project, Runs = tour legs/festival circuits, Gigs = individual concerts. ✓✓ (native vocabulary)
  - Profile 03 (label/agency): Houses = workspace per artist on roster, Rooms = each artist's active projects, Runs = tour campaigns, Gigs = bookings. ✓
  - Profile 04 (DIY band): House = the band (single), Room = the show, Run = mini-tour, Gig = the gig. ✓ (excluded from Phase 0 but vocabulary fits)
  - Profile 05 (solo artist): House = personal brand, Room = each piece/monologue/choreography, Runs = touring blocks, Gigs = dates. ✓
  - Profile 06 (freelance distributor): Houses = each represented company (COLLABORATING in sidebar), Rooms = shows being distributed, Runs = seasonal campaigns, Gigs = booked dates. ✓✓ (multi-tenant native)
  - Profile 07 (tour technician): Houses = companies worked for (COLLABORATING), Rooms = shows assigned to, Runs = touring blocks, Gigs = individual show calls. ✓ (also full user, not just invitee)
  - Profile 08 (manager/booking agent): Houses = workspace per artist, Rooms = each artist's active projects, Runs = tours/festival circuits, Gigs = bookings. ✓
- **Schema mapping** (no schema changes required — this is a vocabulary layer):
  - `workspace` → House (UI label, API documentation, user-facing copy)
  - `project` → Room
  - `line` → Run
  - `show` → Gig
  - Code-level: schema retains technical names (`workspace`, `project`, `line`, `show`). Product vocabulary (House, Room, Run, Gig) appears in UI labels, API documentation, user-facing copy, and onboarding. Internal code may use either; public-facing always uses product vocabulary.
- **Consequences**:
  - UI: sidebar groups Rooms under House headers. Lenses (Desk, Calendar, Contacts, Money) respect active House/Room filter.
  - Onboarding: "Create your first House" → "Add a Room" → "Plan a Run" → "Book a Gig".
  - Documentation: all user-facing docs use product vocabulary. Technical docs (schema, RLS) keep DB names.
  - Marketing (Phase 1): vocabulary becomes brand identity — "the tool that speaks your language."
- **Status**: Firm.

## [2026-04-20] — ADR-009 — UI architecture: single view + filter sidebar + lens tabs
- **Context**: Traditional SaaS navigation uses separate pages per section (Contacts page, Calendar page, etc.). During UI exploration on 2026-04-19/20, Marco proposed a filter-first model inspired by the WPML Etch plugin he built: the main content area is always "the view," and it changes dynamically based on two axes of control — what type of information you see (lens) and what context you filter by (sidebar). This eliminates the "which page am I on?" problem and makes the sidebar a universal filter rather than navigation.
- **Decision**: Two-axis UI architecture with a **dual-mode sidebar** (filter in most lenses, destination in Desk):
  1. **Lenses** (sidebar, top section): Desk, Calendar, Contacts, Money — determines *what type* of content is displayed. Lenses live in the sidebar (not as top tabs) to allow unlimited future expansion (Comms, Archive, Files, Reports) without layout changes. Each lens shows the same data pool through a different presentation.
  2. **Sidebar entities** (sidebar, bottom section): flat list of Houses, each containing Rooms. No MY HOUSES / COLLABORATING separation — all houses listed equally regardless of user's role (owner, member, or guest). Role information lives inside house settings, not in navigation. Houses ordered by recent activity or user preference. Archived houses/rooms are collapsed but accessible (one click to reactivate). Room count badges show active gig count.
  3. **Dual-mode sidebar interaction** — the sidebar behaves differently depending on the active lens:
     - **Desk + nothing selected** = panoramic view ("Hello Marco, everything on your plate") — tasks, upcoming gigs, pending money, waiting items across all houses. Each item shows its House indicator (colored dot + name).
     - **Desk + House selected** = **House detail view** — the House's rooms, aggregate stats, recent activity. This is a destination, not a filter.
     - **Desk + Room selected** = **Room detail view** — the Room's full profile: runs, gigs, assets (riders, dossiers, QLab sessions, Ableton sessions, stage plots, photos, videos), team, about. Assets live here because they belong to the show/piece, not to the company or user. Assets can be Room-level (canonical, used for all gigs) or Gig-level (per-venue adaptations). This is a destination, not a filter.
     - **Calendar + House selected** = filter — only gigs from that House's rooms.
     - **Calendar + Room selected** = filter — only gigs from that Room.
     - **Contacts + House selected** = filter — only persons with engagements in that House.
     - **Contacts + Room selected** = filter — only persons with engagements in that Room.
     - **Money + House/Room selected** = filter — only invoices/expenses for that scope.
     Summary: **Desk treats sidebar selections as destinations (detail views). All other lenses treat sidebar selections as filters.**
  4. **Filters persist across lens switches** with context adaptation. If MaMeMi Room A is selected and you switch from Desk (showing Room A detail) to Calendar, the calendar shows only Room A's gigs. Switching back to Desk returns to Room A's detail view.
  5. **⌘K command palette** is a first-class navigation element from day 1. Must support: switching houses, switching rooms, jumping to a specific gig/person/run, switching lenses, executing actions (create gig, add task). Power users should be able to hide the sidebar entirely and navigate exclusively via ⌘K.
- **Sidebar layout**:
  ```
  Desk            ← active lens (highlighted)
  Calendar
  Contacts
  Money
  ────────────
  ● MaMeMi        ← houses, flat list, no ownership grouping
    Room A    3
    Room B    2
  ● Kairos
    Room C    1
  ● La Veronal
    Room X    5
  ● Co C [arch]
  ────────────
  Marco Rubiol
  ⌘K · search
  ```
- **Room detail view (Desk + Room selected)** has tabs within the content area:
  - **Work** — runs, gigs, tasks for this room
  - **Assets** — riders (versioned), dossiers (multi-language), stage/lighting/sound plots, QLab sessions, Ableton sessions, photos, videos, press kit. Each asset tracks: current version, upload date, uploader, last sent (to whom, when). Assets are Room-level by default; Gig-level variants exist for per-venue adaptations (e.g., "Rider adapted for Teatre Lliure").
  - **Team** — project_membership for this room
  - **About** — description, tags, creation date, status
- **Why assets live in Room, not as a lens**: Assets don't have a meaningful cross-house view. Nobody needs "all riders from all companies." A rider belongs to a show. A QLab session belongs to a show. Cross-cutting views (Calendar, Contacts, Money) are lenses; entity-bound content (assets, team) lives inside the entity's detail.
- **Alternatives considered**:
  - Separate pages per section (Contacts page, Calendar page, etc.) — rejected, creates "where am I?" confusion.
  - Sidebar as pure filter everywhere — rejected; Room detail (assets, team, about) doesn't make sense as filtered Desk content. The Room IS a destination when you need to manage its assets.
  - Sidebar as pure navigation everywhere — rejected; Calendar filtered by Room is not a "Room calendar page," it's the same calendar with a scope.
  - Lenses as top tabs instead of sidebar — rejected; tabs don't scale beyond 5-6 items. Sidebar scales to 8+ lenses. Also consolidates all controls in one panel.
  - MY HOUSES / COLLABORATING grouping in sidebar — rejected by Marco. The user's role doesn't affect how they navigate; all houses are peers in the sidebar.
  - No sidebar option as default — rejected, but ⌘K-only mode is supported for power users who prefer minimal UI.
- **Rationale**: The performing-arts professional works in two modes: (a) "everything at once" (Monday morning, what's on my plate across all houses) and (b) "deep in one show" (managing the assets and team of a specific piece). The dual-mode model supports both without page switches. Desk absorbs the "detail page" function, eliminating the need for separate project/show pages. ⌘K ensures keyboard-first users are never blocked by the UI structure.
- **Consequences**:
  - Frontend: single layout component with sidebar (lenses + houses) and content area. Content area renders based on `(active_lens, selected_entity)` tuple. Desk lens has three render modes: panoramic (nothing selected), house detail, room detail. Other lenses have one render mode each with optional filter.
  - State management: `(lens, house_id?, room_id?, run_id?)` in URL params. Persists across lens switches. Lens switch preserves entity selection but changes render mode.
  - Assets: stored in R2, metadata in a future `asset` table (or `file` table) with `room_id` + optional `gig_id`. Versioning is append-only (new version = new row with same `asset_group_id`, latest = highest `version`).
  - ⌘K: requires indexed search across houses, rooms, runs, gigs, persons, tasks, assets. Supabase full-text search or client-side index.
  - Responsive/mobile: sidebar collapses to a drawer; ⌘K becomes primary navigation on mobile.
  - Performance: panoramic Desk (no filter) must load efficiently across all houses — requires proper RLS + pagination.
- **Status**: Firm for the architecture. Lens list (Desk, Calendar, Contacts, Money) is firm for Phase 0. Future lenses (Comms, Archive) add a sidebar line each — no layout changes needed.

## [2026-04-20] — ADR-010 — View modes: calendar primary, kanban and timeline as complementary views

- **Context**: UX research (UX-PATTERNS-RESEARCH.md) showed that no competitor uses kanban for bookings — calendar + table is the validated pattern. However, Marco identifies a real use case: when you sit down to work on difusion, you want a board view of "what needs my attention" organized by status, not by date. Additionally, a timeline view is needed for visualizing task chains that cascade backwards from a date (e.g., a gig on May 5 auto-generates prep tasks going back weeks).
- **Decision**: Three complementary view modes available within relevant lenses:
  1. **Calendar** (primary) — the default. Shows dates, gigs, events on a time grid. Status encoded via color (contacted=neutral, in_conversation=warm, hold=amber, confirmed=green, declined=muted, dormant=gray). Minimum views: month + list. Year and week views in Phase 0.5.
  2. **Kanban/Board** (work mode) — available in Desk and Contacts lenses. Groups engagements/tasks by status columns. For when you sit down to work and need "what do I need to do?" not "what's happening when?". This is a work tool, not the primary navigation.
  3. **Timeline** (planning mode) — horizontal or vertical timeline showing cascading task chains. When a gig is created on a date, the system generates prep tasks backwards (send dossier → follow up → confirm details → send rider → etc.). Timeline makes these chains visible. Also useful for fair/event preparation chains.
- **Key principle**: these are views of the same data, not separate sections. Switching view mode doesn't change what data you see — it changes how you see it.
- **Status**: Firm on calendar as primary. Kanban and timeline are Phase 0.5 — they depend on the `task` entity (D3) which isn't built yet.

## [2026-04-20] — ADR-011 — Automatic task chains from events (protocol tasks)

- **Context**: Marco identifies a core workflow: when a potential gig is placed on May 5, a series of prep tasks should auto-generate backwards from that date (send dossier 8 weeks before, follow up 6 weeks before, confirm tech details 4 weeks before, send rider 2 weeks before, etc.). Same pattern applies to fairs: when a fair date is set, tasks generate for pre-fair outreach, attendee research, post-fair follow-ups.
- **Decision**: Implement "task protocols" — reusable templates that define chains of tasks with relative date offsets from a trigger event.
  - A protocol is a named sequence: e.g., "Difusion outreach" = [{task: "Send dossier", offset: -56d}, {task: "Follow up #1", offset: -42d}, {task: "Confirm tech", offset: -28d}, {task: "Send rider", offset: -14d}]
  - When a gig/date is created or moved, linked protocol tasks recalculate their dates automatically
  - Protocols are per-Room or per-House (some are show-specific, some are company-wide)
  - The `task` entity (D3) already specifies `origin: manual/protocol/ai` — protocol tasks have origin=protocol and link back to their source event
- **Depends on**: D3 (task entity)
- **Status**: Firm on concept. Protocol structure TBD when D3 is designed.

## [2026-04-20] — ADR-012 — Fair/event intelligence: attendee cross-referencing

- **Context**: When a fair (e.g., Mostra Igualada) approaches, Marco wants to: (1) import the list of attending professionals (CSV or even a screenshot processed by AI), (2) cross-reference against existing contacts in Hour, (3) see matches ("these 15 people you already know are attending"), (4) discover new contacts to reach out to. This is a core difusion workflow.
- **Decision**: Support fair attendee cross-referencing:
  - A "fair" is a special type of date/event with an attendee list
  - Attendee import: CSV upload (structured), image/screenshot upload (AI extraction via vision model)
  - Cross-reference engine: fuzzy match imported names/organizations against `person` table (name, organization, city)
  - Output: matched (existing engagement), unmatched (potential new contact), and confidence scores
  - Matched contacts get a flag: "Attending [Fair Name]" — visible in their engagement record and in the Contacts lens filter
- **DB implications**: May need a `fair` entity or a `date.kind = 'fair'` with an `attendees` junction table, or simpler: store attendee lists as engagement metadata. TBD during D3/schema work.
- **Depends on**: AI integration strategy, task entity (D3)
- **Status**: Concept firm. Implementation design pending.

## [2026-04-20] — ADR-013 — AI integration philosophy: invisible helper, never imposer

- **Context**: Marco wants AI deeply integrated but as a helper — it suggests, automates, surfaces information, but never takes over or forces decisions. Research pending (AI-RESEARCH.md) on how Linear, Notion, Height, Attio, etc. handle this.
- **Decision**: AI in Hour follows the "invisible helper" principle:
  - **Suggests, doesn't impose**: AI surfaces suggestions (next action, draft email, contact enrichment) as dismissible hints, never as mandatory steps
  - **Works in background**: enrichment, classification, summarization happen automatically but results appear as suggestions until confirmed
  - **Contextual, not chatbot**: AI appears inline where relevant (in an engagement card, in a task, in a contact profile), not as a separate "AI assistant" panel or chat window
  - **Examples of intended AI use**:
    - Auto-enrich new contacts (find organization, role, social links from name+email)
    - Suggest next action on an engagement based on status and time since last contact
    - Extract structured data from screenshots/PDFs (fair attendee lists, venue specs)
    - Draft follow-up emails based on engagement context and communication history
    - Detect scheduling conflicts and suggest alternatives
    - Summarize communication threads
  - **What AI should NOT do**: auto-send messages, auto-change statuses, auto-create gigs without confirmation, make decisions on behalf of the user
- **Status**: Philosophy firm. Feature list and implementation order pending AI research results.

## [2026-04-20] — ADR-014 — Theme: light mode primary, dark mode available

- **Context**: UX research showed dark mode is the industry default in booking/music tools. However, Marco explicitly prefers light mode as primary, with dark mode as a user-selectable option. His product, his call — and it differentiates from the dark-default competitors.
- **Decision**: Light theme is the default. Dark theme is available as user preference. No system-auto-detection for Phase 0 — explicit toggle.
- **Status**: Firm.

## [2026-04-20] — ADR-015 — Mobile: creation capabilities for distributors

- **Context**: UX research suggested mobile should be consumption-only. Marco corrects: if the user is a distributor or booking agent on the road (at a fair, in a meeting), they need to create contacts and update engagement statuses from mobile. "Consultation only" is too limiting.
- **Decision**: Mobile supports creation of core entities (contacts, engagements, status changes, notes, call logs) — not just viewing. Full complex workflows (invoice creation, protocol setup, asset management) remain desktop. Mobile creation is streamlined: minimal fields, smart defaults, expand later on desktop.
- **Status**: Firm.

## [2026-04-20] — ADR-016 — Calendar is native, not integration-dependent

- **Context**: Integration research (16-integration-ecosystem.md) prioritized Google Calendar sync as #1. Marco corrects: Hour must have its own calendar as a first-class feature. The user shouldn't need Google Calendar — they should have a complete calendar inside Hour. Google Calendar sync is an OPTIONAL integration for people who want it, not the foundation.
- **Decision**: Hour's calendar is native and self-sufficient. Users can manage all their dates, gigs, rehearsals, travel inside Hour without any external dependency. Google Calendar / .ics sync is available as an optional export/import — not required for core functionality.
- **Broader principle**: Hour should do everything it needs to do natively. Integrations are bridges to existing workflows, not crutches for missing features. Every integration adds complexity — add only when the value clearly outweighs the cost. "Lo más sencillo del mundo" is the north star.
- **Status**: Firm.

## [2026-04-20] — ADR-017 — Integration philosophy: simplicity over connectivity

- **Context**: Marco flags that adding integrations isn't always better. The tool should be simple first. Each integration adds UI, settings, edge cases, support burden. The temptation to "connect everything" can destroy the simplicity that makes a tool lovable.
- **Status**: Firm.

## [2026-04-20] — ADR-018 — Skin-ready architecture (design tokens from day 1)

- **Context**: During design exploration in Stitch (Google) and Claude, Marco produced multiple visual directions: "Analogue" (warm, amber, textured, backstage feel — appeals to technicians), "Modern" (clean, minimal, refined — appeals to distributors/agents), and a Desk mockup with serif headings and warm off-white that sits between both. Marco observes that different user profiles will gravitate toward different aesthetics. A skin/theme selector is inevitable, but premature for Phase 0.
- **Decision**:
  1. **All visual properties go through design tokens from day 1**: colors, typography (families, sizes, weights), border-radius, spacing scale, textures/noise, shadow styles, density levels. No hardcoded visual values in components.
  2. **Launch with ONE skin** (the warm default: light background, serif headings, subtle texture, color-for-state). Light + dark variants of this skin.
  3. **Skin selector is a Phase 1+ feature**: when user base reaches 30-50 and profile distribution is clear, introduce 2-3 skins (e.g., Backstage/amber for technicians, Studio/clean for distributors, Stage/dark for performers). Can tie to persona selection in onboarding.
  4. **Technical requirement**: switching skin = swapping a token file. No component changes, no layout changes. CSS custom properties or equivalent.
- **Rationale**: Preparing costs nothing (good CSS hygiene). Launching multiple skins multiplies testing, screenshots, docs. The token architecture is the investment; the skins are free once it exists.
- **Status**: Firm on token architecture. Skin selector deferred to Phase 1+.
- **Decision**: Integrations are evaluated with a high bar:
  1. Does this eliminate a painful manual step that happens daily? (not weekly, not monthly — daily)
  2. Can we solve it natively instead? (if yes, prefer native)
  3. Does it add complexity to the UI? (if yes, it better be worth it)
  - Phase 0: ZERO integrations. Everything native. Prove the tool works standalone.
  - Phase 1: Only integrations that early adopters explicitly request after using the tool.
  - The 5 integrations identified in research (16-integration-ecosystem.md) are a menu of options, not a roadmap. Each one must pass the bar above before building.
- **Status**: Firm.

## [2026-04-20] — ADR-019 — Decision windows as AI-inferred field, not standalone feature

- **Context**: Explored three creative differentiators for Hour vs the competition. One was "Decision Windows" — the idea that each programmer decides their next season's program at a specific time of year, and Hour could learn that pattern and surface optimal contact timing. Marco's reaction: this isn't a differentiator, it's a basic function of AI-as-helper. The AI should observe when you contacted someone, when they responded, when they closed — and fill in a `decision_window` field automatically. The user sees the data and decides.
- **Decision**: Decision windows are an AI-inferred field on `person` (or `engagement`), not a standalone feature or selling point. The AI observes contact/response/close patterns over seasons and surfaces the inferred window transparently. The user always sees the reasoning ("based on 2 seasons of contact history, this programmer decides between January and March").
- **Rejected framing**: Marketing it as a "strategic intelligence" differentiator. It's table stakes for an AI-assisted tool — the AI fills fields, the user decides.
- **Connects to**: ADR-013 (AI invisible helper philosophy). This is a concrete instance of "AI fills, user confirms."
- **Status**: Firm on the principle. Implementation deferred until enough seasonal data exists (2+ seasons of engagement history per programmer).

## [2026-04-20] — ADR-020 — "Generate dossier draft" from real data (Show Biography evolution)

- **Context**: The "Show Biography" differentiator (auto-generated history of a show: venues played, dates, press, festivals) resonated with Marco but he identified the real value: not the biography itself, but a **"Create draft ficha/dossier"** button that compiles real Hour data into a first draft of the show's difusion document. The dossier is what gets sent to programmers — today it's manually assembled once a year (if at all).
- **Decision**: Room detail view (Assets tab) will have a "Generate dossier draft" action that:
  1. Pulls real data from Hour: gig history (venues, cities, countries, dates), run summaries, engagement stats (X gigs in Y venues across Z countries), notable festivals/venues
  2. Combines with Room metadata: description, team credits, press links, photos
  3. Produces an editable first draft (not a final document) that Marco reviews, adjusts, and exports as PDF or shareable link
  4. The draft updates itself as new gigs are confirmed — but never overwrites manual edits (append-only suggestions: "3 new gigs since last export, add them?")
- **What this is NOT**: An auto-updating live page (the "biography" concept). It's a **draft generator** — a tool that saves hours of manual dossier assembly. The human always edits the final version.
- **Rejected alternative**: Structured rider matching (machine-readable rider fields that auto-match venue specs). Marco judged this doesn't work in the real world — technicians work with PDFs and phone calls, not structured data exchange.
- **Connects to**: ADR-013 (AI as invisible helper — draft generator is the "puntual and explicit" AI pattern, vs decision windows which is the "continuous and invisible" pattern).
- **Status**: Firm on concept. Implementation depends on having enough gig data in Hour to make the draft meaningful. Phase 0.5 at earliest.

## [2026-04-20] — ADR-021 — AI-touched fields: visual distinction + accept/dismiss UX

- **Context**: Marco identifies that if AI fills a field, the user must be able to see at a glance that it was the AI — not a human — who wrote that value. And depending on context, the user should explicitly accept or dismiss the suggestion before it becomes "real" data.
- **Decision**: Two tiers of AI contribution, each with its own visual and interaction pattern:
  1. **Low-stakes enrichment** (contact city inferred from organization, decision window inferred from history): the field shows the AI-suggested value with a **visual marker** (subtle styling distinction — e.g., different text treatment, small indicator icon). The value is usable immediately but visually flagged as "AI-suggested" until the user edits it or explicitly confirms it. No blocking modal, no mandatory accept step. If the user edits the field, the AI marker disappears — the human value replaces it.
  2. **High-stakes generation** (dossier draft, email draft, bulk status suggestions): requires an **explicit accept/dismiss** action before the content is saved or sent. The generated content appears in a review state — the user reads, edits if needed, and hits accept. Dismiss discards it. Nothing is committed without the user's explicit action.
- **Visual language**:
  - AI-suggested values get a consistent visual treatment across the entire app (same marker everywhere — not a different pattern per feature). Exact styling TBD during design phase, but the principle is: **one glance tells you "AI wrote this"**.
  - Once accepted (explicitly or by editing), the value becomes indistinguishable from human-entered data. No permanent "AI" badge — the point is trust, not traceability.
  - Data model: fields that support AI suggestions carry an `ai_suggested` metadata flag (in `custom_fields` or a parallel structure). Flag clears on human edit or explicit accept.
- **Connects to**: ADR-013 (invisible helper), ADR-019 (decision windows as AI-inferred field), ADR-020 (dossier draft as explicit generation).
- **Status**: Firm on the two-tier principle. Visual design and data model details deferred to implementation.

## [2026-04-24] — ADR-022 — URL architecture: three levels, canonical routes, shareable views

- **Context**: With the composable UI model defined in ADR-009 and refined 2026-04-24 (Plaza + Desk + Views + chip bar + multi-select), any combination of selections is potentially "app state". Open question was how to structure URLs: encode everything (noisy history, frágil sharing) or encode nothing (nothing shareable). The answer is neither — separate what deserves URL from what doesn't. The road sheet (ADR-023) surfaced the question concretely: it needs shareable URLs, including public signed links for external recipients.
- **Decision — three levels of URL-ness**:
  1. **Ephemeral session state — NOT in URL.** Plaza/Desk selections, chip bar state, scroll, hover, checkbox-on-hover state. Lives in memory + `localStorage`. If URL-encoded, every click pushes history and sharing URLs becomes fragile.
  2. **Canonical entity URLs — in URL, stable, shareable.** Each first-class entity has a canonical URL. Opening it reconstructs a reasonable state (selects entity in Plaza/Desk, activates the default lens for that entity type) but does NOT arrange the viewer's previous filters or chip bar. Use: *"mira esto"*.
  3. **View-state URLs — in URL, but only by explicit gesture.** When the user wants to share a specific filtered view (e.g., "Calendar of Ombra, May 2026, only confirmed"), a **"Copy link"** action serializes the filters into querystring. Never automatic. Master View (see `project_hour_layout_decisions.md`) stays in `localStorage` unless the user explicitly shares its URL.
- **URL schema**: `/h/:workspace-slug/:entity/:slug-or-id`.
  - Multi-tenant path prefix `/h/:workspace-slug/` — **not subdomain-per-tenant** in Phase 0. Subdomain can come later if Phase 1 demands.
  - Entities with canonical URLs in Phase 0: `house` (workspace), `room` (project), `run` (line), `gig` (show), `engagement`, `person`, `venue`, `asset`. Road sheet is a sub-view of `gig`, not its own route (see ADR-023): `/h/:workspace/gig/:slug/roadsheet`.
  - Slugs: human-readable where meaningful (`ombra/spring-2026-tour`), UUID v7 fallback when none exists. Unique per `(workspace, entity_type)`. Slug collision rules finalized at implementation.
- **Public access — signed links**: Phase 0 supports signed-token public URLs for road sheet only (partial D6 activation). Format `/public/roadsheet/:signed-token`. Other entities defer to full D6.
- **Role-aware URLs**: optional `?role=` query param filters visible fields via RLS-backed views. Same URL, different content by viewer role. Mechanism: Postgres RLS policies + read-only views layered on top of ADR-006's 10-permission RBAC.
- **Rejected alternatives**:
  - URL-encoding all UI state automatically (history pollution + fragile share URLs).
  - Subdomain-per-tenant in Phase 0 (cost + DNS complexity without real benefit yet).
  - Separate route per lens (`/h/:workspace/calendar/:id`) — breaks entity-as-canonical-URL.
  - Query-string-heavy URLs carrying chip bar multi-select by default (URLs > 400 chars, unreadable).
- **Connects to**: ADR-006 (RBAC enables role-filtered URLs), ADR-009 (URLs orthogonal to composable sidebar state), ADR-023 (road sheet uses this scheme), D6 deferred (public guest links — partially activated here for road sheet only).
- **Status**: Firm on the three-level principle and path-prefix multi-tenancy. Slug collision rules, full D6 activation, and Master View sharing-via-URL deferred to implementation.

### Addendum 2026-05-01 — re-evaluation before scaffold (closes "implementation finalized")

Triggered by Marco's pre-scaffold doubt (Phase 0.0 day 5). Five alternatives evaluated in `build/archive/2026-05-url-architecture-dossier.md`: status quo, subdomain `{w}.hour.app`, drop `/h/` prefix, slug global without entity, Linear-style entity-prefix-id. **Decision unchanged: keep `/h/[workspace]/[entity]/[slug]`.** Three operational closures:

1. **Reserved slugs (~70) listed and enforced.** Categories: router/system, Phase 1 marketing site, conventions, Hour product vocabulary, operational. Source of truth: `apps/web/src/lib/reserved-slugs.ts`. Validation runs (a) client-side in `+layout.svelte` of `/h/[workspace]/` (immediate redirect to `/`), (b) server-side in `slug_generator()` SQL function and at insert/update on `workspace.slug`. Without this list, every new root route in Phase 1 (pricing, docs, blog, signup...) burns a workspace slug retroactively — see Alt C analysis in dossier.

2. **Phase 0.0 entity scope.** Scaffold only `room`, `gig`, `engagement`, `person` placeholders now. Defer `run`, `venue`, `asset`, `invoice` route folders to their respective phases (0.2, 0.3, 0.5).

3. **Migration path to subdomain (Phase 1, not now).** If Phase 1 surfaces vanity workspaces (`mamemi.hour.app`) or marketing-site SEO collisions on the apex, the migration to subdomain is non-destructive: 301 from `/h/{w}/...` → `{w}.hour.app/...`, DB schema untouched, `previous_slugs` unaffected. Estimated cost <1 day on the Worker side (custom domain wildcard + `Host` parsing in `hooks.server.ts`). Documented here so future-self does not re-litigate the path-prefix choice.

**Open**: workspace switching when JWT claim points to a different workspace than the URL (Phase 0.4). Master View URL sharing (D-PRE-05, deferred to Phase 0.4). Public guest links full activation under `/public/[entity]/[token]` (D6, Phase 0.5).

## [2026-04-24] — ADR-023 — Road sheet: projection over `show` + asset versioning + role-filtered views

- **Context**: Open product question since 2026-04-20: how to model the "hoja de ruta" (per-gig consolidated document with venue specs, load-in/soundcheck/show times, backstage amenities, technical crew, travel + hotel, per diem, etc.). Three competing framings: lens of its own in top nav, part of Assets (Room tab), or detailed Calendar view. Resolved 2026-04-24 through three parallel agent investigations that converged:
  - **Schema audit** (agent A) of `reset_v2` identified 5 critical gaps that could be closed by extending `show` + two junctions, without a new `road_sheet` entity.
  - **Industry landscape** (agent B) across Master Tour, Prism.fm, Daysheets, TourPro, RoadOps, Overture, Stagent: no major tool treats road sheet as a first-class entity. Dominant pattern is hybrid — live view as source of truth + PDF export as distributable artifact. Role-based filtering is the norm, not the exception. No tool found uses a formal draft/locked/sent state machine; change propagation is via push-on-change.
  - **Real practice** (agent C) in MaMeMi / Komunumo / The Place: Marco already operates a distributed road sheet per gig — canonical rider PDF (Room-level), stage plot adapted per venue (Gig-level variant of the canonical), inbound docs returned by the venue (their tech sheet, bar plot), a working `notes.md` checklist, and email/WhatsApp coordination. The road sheet is not a single artifact but a constellation.
- **Decision — road sheet is NOT an entity**. It is a view composed over `show` + related junctions, filtered by viewer role.
  - **Extend `show`** with 5 timeslot columns (`load_in_at`, `soundcheck_at`, `show_start_at`, `loadout_at`, `wrap_at` — all `timestamptz`) + 3 consolidated `jsonb` columns (`logistics`, `hospitality`, `technical`) to absorb venue access codes, facilities (dressing rooms, showers), per-diem / catering / dietary, emergency info, merch policy, accommodation, parking notes, visa flags. GIN indexes on the jsonb columns. Rejected the audit agent's alternative of 10-12 explicit columns — jsonb is chosen for schema stability and evolution.
  - **New table `crew_assignment`**`(id, show_id, person_id, role text, contact_override jsonb, notes text)` — gig-specific crew roster with per-gig override of a `person`'s canonical contact (tour-specific mobile number, backup contact).
  - **New table `cast_override`**`(id, show_id, person_id, role, replaces_person_id uuid null, reason text)` — gig-specific cast changes (understudy, rotation) without polluting project-wide engagements. **Included in Phase 0** (not deferred).
  - **New table `asset_version`**`(id, gig_id null, line_id null, room_id null, kind enum, direction enum, adapted_from_id fk null, url text, uploaded_at timestamptz, uploaded_by uuid, notes text)`. `direction` enum: `outbound | inbound | adapted`. Tracks:
    - Canonical assets at Room level (rider, stage plot) — `direction='outbound'`.
    - Variants adapted per venue at Gig level — `direction='adapted'` with `adapted_from_id` FK back to canonical.
    - Inbound assets returned by the venue at Gig level (their tech sheet, bar plot, ContraRider) — `direction='inbound'`.
    - Export snapshots (road sheet rendered to PDF for distribution) — `kind='roadsheet_snapshot'`, `direction='outbound'`.
- **No formal state machine**. Drop draft → locked → sent. Industry evidence (ADR-022 research) shows push-on-change is the dominant pattern. "Export PDF" is an explicit user gesture that persists an `asset_version` snapshot; it does not "lock" the underlying data.
- **Role-based filtering** uses existing ADR-006 RBAC (10-permission + editable role catalog) + Postgres RLS + views. Road sheet is rendered differently for tour manager, performer, technical crew, and external venue viewer. No new permission vocabulary introduced.
- **UI location**: road sheet is a sub-view of Gig detail, accessed via `/h/:workspace/gig/:slug/roadsheet` (ADR-022). **Not** a top-nav lens.
- **Top-nav lens "Technical" rejected**. Closes the "Lens Technical y hojas de ruta" pendiente that was open since 2026-04-20. The contents that motivated a possible Technical lens are covered by: road sheet (gig-level, sub-view of Gig), Assets tab (room-level canonical assets), Calendar (timeline). The lens would have duplicated these.
- **Public external access**: road sheet supports signed public links in Phase 0 (partial D6 activation, per ADR-022). `?role=venue|performer|tech_manager` filters fields for specific shared recipients.
- **Bidirectional asset flow is explicit**: the inbound `asset_version(direction='inbound')` is a first-class part of the model, not an afterthought. It reflects how venues routinely return their own tech sheets and bar plots.
- **Rejected alternatives**:
  - Standalone `road_sheet` table — all three agent voices (schema, market, practice) argued against. Would duplicate data already expressible on `show` + junctions.
  - State machine with `approved_at` / `approved_by` — market does not do it; Marco does not do it; adds complexity without evidence of need. Approval can emerge later as a jsonb annotation if real need surfaces.
  - Explicit column-per-field on `show` (~10-12 columns) — schema rigidity without gain over 3 consolidated jsonb with GIN indexes.
  - Deferring `cast_override` — Marco confirmed it needs to be in Phase 0.
- **Connects to**: ADR-001 (engagement vs show), ADR-005 (line/run as own table), ADR-006 (RBAC enables role filtering), ADR-009 (UI architecture — sub-view of Gig detail), ADR-022 (URL scheme), D3 deferred (task entity — the `notes.md` checklist pattern implies tasks attached to Gig; integrates cleanly when D3 lands), D6 deferred (public guest links — partially activated here for road sheet only).
- **Status**: Firm on the principle and the table-level decisions (extend `show`, new junctions, no state machine, role-filtered views). Exact column names, enum values, and internal jsonb schemas finalized at implementation. Migration to be drafted as a single `reset_v2_roadsheet` migration covering all four schema changes.

## [2026-04-24] — ADR-024 — Slug naming: clean names forced + hard reject + rename redirect table

- **Context**: ADR-022 defines URL scheme `/h/:workspace-slug/:entity/:slug` but left slug rules "finalized at implementation". Marco's explicit preference is "clean URLs". Two strategies in tension: auto-dedupe with numeric suffix (`ombra-2`) vs. hard reject on collision (force rename at creation). An agent investigation (2026-04-24) surveyed how GitHub, Linear, Notion, Vercel, Supabase, Airtable, Figma, Cal.com, Slack, and Discord handle this.
- **Research finding**: **no major SaaS uses numeric-suffix auto-dedupe as its default UX.** Two dominant industry patterns emerged:
  - Hard reject at creation + redirect-on-rename (GitHub, Vercel, Cal.com, Slack, Notion custom slugs).
  - Opaque ID + cosmetic name (Supabase, Airtable, Figma, Linear issues, Discord).
  Numeric suffixes appear only as emergency fallback (Cal.com managed-event → `-personal-{id}`), never as the primary pattern.
- **Decision**: adopt the **"clean names forced + hard reject + redirect table"** strategy (GitHub/Slack model).
  1. **Hard reject at creation.** Modal on collision: *"A Room named 'Ombra' already exists. Try 'Ombra 2026' or 'Ombra Tour'."* Suggest candidate names, do not auto-append a number.
  2. **Rename preserves access.** Each entity stores a `previous_slugs text[]` column. Any old slug resolves to the current entity for at least 12 months (GitHub holds redirects indefinitely; Hour starts at 12 months and extends later if simple).
  3. **Redirect invalidates on slug reclaim.** When a new entity claims a freed slug, the old redirect stops resolving for the previous holder. Predictable; no dangling reservations.
  4. **Internal model**: every entity has an immutable `id uuid` primary key. All foreign keys reference `id`, never the slug. The slug is a mutable `text` column plus the `previous_slugs text[]` history. URL resolution: `(workspace_slug, entity_type, slug) → id`, with fallback through `previous_slugs` when the direct match misses.
  5. **Uniqueness scope**: per `(workspace_id, entity_type)` — not global. Two workspaces can each have a `room/ombra`.
- **Migration impact** (folds into `reset_v2_roadsheet.sql`): add `slug text NOT NULL` + `previous_slugs text[] NOT NULL DEFAULT '{}'` to `project` (Room), `line` (Run), `show` (Gig), `engagement`, `person`, `venue`, `asset_version`, `workspace`. Partial unique index on `(workspace_id, slug)` per entity table. `slug_generator(name)` SQL function: slugify + collision check within workspace scope; raises exception on collision (hard reject surfaced to UI as modal).
- **Rejected alternatives**:
  - Numeric suffix auto-dedupe (Strategy A) — telegraphs "I had an Ombra that failed" in every shared URL; industry rejects it.
  - Opaque-ID only (Supabase/Airtable model) — sacrifices human readability; Marco explicitly wants clean URLs.
  - Hybrid slug + opaque-ID tail (Notion/Linear model) — viable fallback if Hour ever regrets clean names; superset migration path, not the default.
- **Connects to**: ADR-022 (URL scheme — this closes the deferred slug rules).
- **Status**: Firm on strategy. Implementation details (exact regex for slugify, reserved slugs like `new`/`edit`/`settings`, redirect cache) finalized in Phase 0.0 when the migration ships.

## [2026-04-24] — ADR-025 — CRDT transport for collaborative editing: y-partykit on Cloudflare Durable Objects

- **Context**: ADR-023 road sheet requires collaborative editing of text-free fields (notes, description) without last-write-wins destroying concurrent edits. Tentative plan was Yjs + `y-supabase` + `y-indexeddb`. Agent investigation (2026-04-24) verified the state of the Yjs + Supabase ecosystem and compared alternatives.
- **Research findings**:
  - **`y-supabase` is abandoned.** All 12 versions published Feb 4–7 2023, still tagged `-alpha`, GitHub last push 2023-08-17, open issue #9 (2026-03-10) asking about maintenance/transfer has zero maintainer response at 6 weeks. Weekly downloads 640 vs. `yjs` 3.9M. Author explicitly said "nowhere near production ready."
  - **Supabase has no blessed Yjs pattern.** `pg_crdt` experiment shelved without follow-up; broadcast-as-Yjs-transport still "investigating" after ~4 years.
  - **PartyKit was acquired by Cloudflare in April 2024.** Now lives at `cloudflare/partykit`. Last push 2026-04-23. 1088 stars, first-class Yjs support (`withYjs` + `YServer`). Runs on Durable Objects — the same runtime Hour's Worker already uses. `y-partykit` weekly downloads 13.5k, maintained by Cloudflare directly.
- **Decision**: **adopt `y-partykit` on Cloudflare Durable Objects** as Hour's CRDT transport. Architecture:
  - **One Durable Object per collaborative document** — primarily per road sheet (`workspace_id/show_id/roadsheet`). Name encodes scope. DO persists Yjs state to its own storage + snapshots to Postgres `asset_version` or a dedicated `collab_snapshot` table every N updates.
  - **Client transport**: `y-partykit/provider` opens a WebSocket to the DO. Svelte island component wraps the input (`<YInput>`, `<YTextarea>`) and binds to a shared `Y.Doc`. `y-indexeddb` mirrors locally so offline edits survive and re-sync on reconnect.
  - **Authentication at connect time**: `onBeforeConnect` on the DO verifies the Supabase JWT (passed as `params.token`) using `cloudflare-worker-jwt`, then checks workspace membership via Supabase REST (service-role key) before accepting the WebSocket. RLS never sees Yjs binary — it gates the connection, not the doc.
  - **Awareness/presence** via Yjs awareness protocol on the same channel (not Supabase Presence). Used for "3 personas online + colored border on field in focus" per ROADMAP P10.
  - **Scope of CRDT**: only text-free fields (`show.notes`, `project.notes`, any jsonb text subfields flagged as collaborative). Structured fields (dates, selects, numbers, enums) stay on plain Supabase Realtime with last-write-wins. CRDT is not a hammer for everything.
- **Rejected alternatives**:
  - **`y-supabase`** — abandoned; unfixed concurrency bug (issue #2 "Updates will overwrite each other"); adopting = inheriting an orphaned project.
  - **Custom relay over Supabase broadcast** — no production open-source example exists; rate limits and message caps; would make Hour the maintainer of a CRDT transport layer (~60-120h + ongoing). Three independent "no" signals.
  - **HocusPocus** — Node.js only; would require a separate persistent server outside Cloudflare. Breaks Worker-only runtime constraint.
  - **`y-webrtc`** — P2P, no server persistence, NAT issues, no access control enforcement. Demo-grade.
  - **`y-websocket` + self-hosted Node** — wrong runtime, adds deploy target.
  - **Liveblocks Yjs** — fully managed and works, but paid beyond free tier (MAU cap, 8 GB) for overkill value at Hour's Phase 0 scale. Vendor lock.
  - **`y-durableobjects`** (napolab) — good fallback on same runtime, smaller community than PartyKit, no built-in auth helpers. Drop-in alternative if PartyKit ever goes sideways.
- **Effort estimate** (Svelte + Supabase dev new to Yjs): ~12-20 h to scaffold the Durable Object, wire auth gate, persist snapshots, and wire the Svelte client with `y-indexeddb`. Split: ~5-8 h in Phase 0.0 (DO scaffold + auth + persistence table schema) and ~8-12 h in Phase 0.2 (first collaborative field live on road sheet).
- **Connects to**: ADR-023 (road sheet — concrete CRDT path for collaborative fields), ADR-022 (Worker runtime — PartyKit runs inside the same Cloudflare account as `hour-web`).
- **Status**: Firm on path. Exact DO naming scheme, snapshot frequency, and Postgres persistence column design finalized in Phase 0.0 when the scaffold ships.

## [2026-05-01] — ADR-026 — Migrate from Astro 5 to SvelteKit 2 (reopens D-PRE-02)

- **Context**: D-PRE-02 (closed 2026-04-24) decided "do not migrate to SvelteKit", citing five operational reasons: (1) already on Astro, migration is churn; (2) Astro file-routing covers `/h/[workspace]/[entity]/[slug]` natively; (3) islands hydrate only where there's interaction; (4) CF Worker deploy already works with Astro adapter; (5) collaborative multiuser can be solved with stores inside islands + Realtime + CRDT, no SvelteKit needed. The caveat acknowledged in the same D-PRE-02: "if we eventually need a Figma-style collaborative visual canvas, islands falls short".

  An audit of `apps/web/` on 2026-05-01 revealed that the operational arguments for *not migrating* no longer hold at this size — and the audit caveat applies sooner than projected, because Phase 0.2 road sheet collaboration already needs cross-route shared state, presence, focus tracking and form-action progressive enhancement. These are the cases where SvelteKit cuts the cost in half.

- **Audit findings (`apps/web/` on 2026-05-01)**:
  - **4 pages**, all SSR (`output: 'server'`, no prerender). Zero SSG, the headline reason for choosing Astro.
  - **1 layout** (`Base.astro`, 30 LoC) — accepts `title`, renders `<slot/>`. Maps 1:1 to a SvelteKit `+layout.svelte`.
  - **1 API route** (`/api/engagements`, 141 LoC) — request/response plumbing, helpers (`pgGet`, `pgPostRpc`, `extractBearer`) reusable verbatim.
  - **5 Svelte components** (Button, Input, LinkButton, Checkbox, Radio) — Svelte 5 runes, reusable verbatim under SvelteKit.
  - **0 use of**: content collections, `astro:assets`, MDX, view transitions, middleware, prerender, image optimization, dynamic Astro components, slots beyond the trivial layout slot.
  - **`@astrojs/i18n`** configured with locales `en`/`es`, default `en` no prefix — minimal usage; will be reimplemented under SvelteKit with `@inlang/paraglide-sveltekit` (compile-time, type-safe, tree-shakeable).
  - **CF deploy**: `@astrojs/cloudflare` adapter with `output: 'server'` and `platformProxy.enabled: true`. The replacement is `@sveltejs/adapter-cloudflare` (first-class; `@sveltejs/adapter-cloudflare-workers` is deprecated). Same `wrangler.toml` bindings (R2 `MEDIA`, env vars, observability, `nodejs_compat`).
  - **% of UI logic in Astro vs Svelte**: ~5% Astro frontmatter (env access, redirects, layout slot), ~95% vanilla JS or Svelte. Astro is acting as a 30-line SSR envelope around Svelte islands.

- **Decision**: migrate `apps/web/` from Astro 5 to **SvelteKit 2.x with Svelte 5 + `@sveltejs/adapter-cloudflare`**. Reverts D-PRE-02. Done now while the surface area is minimal (4 pages, 1 layout, 1 API route, 5 primitives — all 2026-04-19 to 2026-05-01).

- **What SvelteKit gives that the current setup does not**:
  1. **Client-side routing.** Plaza → Room → Gig without full-page reload. Today every navigation re-renders from the Worker. This is the most palpable UX delta for any user of Hour.
  2. **Form actions with progressive enhancement.** Forms work without JS, enrich with JS. Aligns with offline/PWA strategy (Phase 0.0 work). Today this is hand-coded `addEventListener` + `fetch` in each page.
  3. **`load` functions with dependency tracking.** When data invalidates, dependent queries re-run. Today `/booking.astro` has 150+ lines of fetch+render manual; SvelteKit collapses to ~10 lines + `$page.data`.
  4. **`hooks.server.ts`** for global auth, cleaner than repeating `Astro.locals.runtime.env` access per endpoint.
  5. **Cross-route shared stores** without nanostore-cross-island workarounds. Naturalises D-PRE-05 (`$selection`, `$lens`, `$chipBar`, `$presence`).
  6. **End-to-end types via `$types`** between `+page.server.ts` and `+page.svelte`. Removes manual `db-types.ts` regeneration friction at the route boundary.
  7. **Smaller bundle** for an interactive shell (~15-30 KB Svelte runtime + route, vs Astro's island-per-component hydration footprint).
  8. **Streaming SSR** native — quick shell + data-in-streaming, useful for Plaza/Desk.

- **What Astro gives that we lose**: nothing in active use. Content collections, image optimization, MDX, view transitions, prerender — none of these are present in the codebase as of audit.

- **Rejected alternatives**:
  - **Stay on Astro** — D-PRE-02's position. Reasonable when "migrating is churn" actually meant tearing up dozens of files; today churn is 6-10 hours, no UI rework, no data model change. Trades a one-time cost for permanent friction in routing/state/forms.
  - **Hybrid (keep Astro shell, add SvelteKit subroute for the dashboard)** — rejected. Two routers, two adapters, two i18n setups. The cost of split exceeds the cost of clean migration at this size.
  - **Migrate later (Phase 0.2 or after Plaza)** — rejected. Each phase added increases the migration surface. Deferring is a bet that the stack doesn't matter; the audit shows it does.

- **Migration plan** (in worktree `migrate/sveltekit`, branched from main at `pre-sveltekit-migration` tag):
  1. Scaffold SvelteKit 2 + Svelte 5 + `adapter-cloudflare` + paraglide-sveltekit + Vitest. Drop `@astrojs/*` deps.
  2. Map `Base.astro` → `+layout.svelte`. Reuse `tokens.css` + `base.css` unchanged.
  3. Reuse 5 Svelte primitives unchanged.
  4. Migrate `/login`, `/booking`, `/index`, `/playground` → `+page.svelte` + `+page.server.ts` (where applicable). Replace inline fetch+render with `load()`. The `/booking` 306-LoC page becomes ~80 LoC + a clean Svelte table component.
  5. Migrate `/api/engagements.ts` → `+server.ts`. Helpers reused verbatim.
  6. Replace `@astrojs/i18n` with `@inlang/paraglide-sveltekit`. Same locales, same default-no-prefix scheme. Compile-time bundles.
  7. Update `wrangler.toml` build command (`vite build` instead of `astro build`). Output structure changes (no more `dist/_worker.js/index.js`); same bindings.
  8. Add Valibot at `+server.ts` boundaries (validate query/body in `/api/engagements`). Schema shared with future endpoints.
  9. Wire Sentry via `@sentry/sveltekit` with `handleError` in `hooks.client.ts` + `hooks.server.ts`.
  10. Install `@tanstack/svelte-query` + `QueryClientProvider` in layout — not used in Phase 0 routes (the new `load()` is enough), ready for Plaza/Desk in Phase 0.1 where server-state cache becomes load-bearing.
  11. Smoke test: `/login` → JWT → `/booking` shows 154 engagements with paging, exactly as before. Deploy to `hour-web` from feature branch.
  12. Merge to `main` when green.

- **Effort estimate**: ~6-10h focused. Cost is an order of magnitude lower than the value gained (every Phase 0.0-0.4 day is now built on the right substrate).

- **What this changes in the roadmap**:
  - `roadmap.md` Day 10 of Phase 0.0: replace `partykit.json + y-partykit` with `wrangler.jsonc DO + y-partyserver + withYjs(Server) + hibernation` (separate from this ADR; same edit).
  - `roadmap.md` Phase 0.1: add bullet on TanStack Query as the server-state cache for Plaza/Desk (no extra work — already wired).
  - `_context.md` Stack line: `Astro/Svelte` → `SvelteKit + Svelte 5`.

- **Connects to**: D-PRE-02 (reopens and reverts), D-PRE-03 (i18n migrates from `@astrojs/i18n` to `paraglide-sveltekit`), ADR-022 (URL routing — SvelteKit's `[workspace]/[entity]/[slug]` covers it natively), ADR-009 (sidebar/lens shell — easier under SvelteKit's shared-state model), ADR-025 (CRDT path unchanged but co-located cleaner under hooks.server).

- **Status**: Firm. Implementation in worktree `migrate/sveltekit`; merge to `main` when smoke tests pass and Marco approves.

## [2026-05-01] — Primary color: terracotta → plum
- **Decision**: Swap `--primary` from `oklch(0.52 0.141 29.7)` (#AB4235 terracotta) to `oklch(0.50 0.14 335)` (~#9D3F70 plum).
- **Context**: Surfaced while testing the Day 4-5 primitives (Select error state, focus outline, chip--selected) in `/playground`. Terracotta sits 5° from `--danger` (hue 25°), so primary surfaces — focus outline, `btn--primary`, `chip--selected`, link, selection bg — read as error-adjacent. Marco saw it on the Select with `error` and asked for an alternative that doesn't compete with the status palette.
- **Alternatives considered**: Indigo `oklch(0.50 0.16 282)`, Cobalt `oklch(0.48 0.15 258)`, Violet `oklch(0.50 0.17 295)`, Aubergine `oklch(0.42 0.10 318)`. All sit in the safe hue range 250°–340° (≥40° from each status: danger 25°, warning 75°, success 145°, info 220°).
- **Rationale**: Plum at 335° is 50° from danger by the long way around — outside every status hue, so primary surfaces stop competing with red/amber/green/blue badges. Keeps the warm/scenic register of the original terracotta (didn't jump to corporate cool blue). All shade derivatives, `--link-color`, `--focus-color`, `--selection-bg` follow automatically via `color-mix()` — single-line token swap, no other code change.
- **Status**: Provisional. Marco confirmed for now ("we move forward with this") but flagged it's not a brand decision. Re-evaluate when the visual design phase begins (Phase 0.4 polish, or earlier if the brand decision starts crystallizing in Phase 1 prep).

## [2026-05-01] — `person.slug` is GLOBAL UNIQUE (no workspace scoping)
- **Decision**: `person.slug` is enforced unique globally (`UNIQUE (slug) WHERE deleted_at IS NULL`), not per-workspace. The other 6 sluggable entities (workspace, project, line, show, engagement, venue) keep per-workspace scope.
- **Context**: Discovered mid-migration apply. `person` has no `workspace_id` column — by ADR-001 / anti-CRM vocabulary, person is "global, shared" (one record per real-world human, referenced from many workspaces via `engagement` + `crew_assignment` + `cast_override`). My initial migration assumed person was tenant-scoped and tried `CREATE UNIQUE INDEX person_slug_uidx ON person (workspace_id, slug)` → `column "workspace_id" does not exist`. The independent DB review missed it too (both of us anchored on the per-workspace pattern shared by the other entities).
- **Alternatives considered**:
  - Add `workspace_id` to person to match the others — rejected. Breaks the global-shared model; would force duplicate person rows per workspace.
  - Junction table `person_workspace_slug(person_id, workspace_id, slug)` to allow workspace-specific renames of the same global person — rejected for Phase 0. Adds complexity, no real use case until multi-workspace operations.
  - Opaque-id-only URL for person (`/h/[ws]/person/[uuid]`) — rejected. Marco wants clean URLs (ADR-024 spirit).
- **Rationale**: Global slug matches global model. URL `/h/[any-workspace]/person/centre-cultural` resolves consistently across workspaces — a feature, not a bug. Backfill collision-resolution (id-suffix) already produces 154 globally-unique slugs from the 154 imported persons. If two distinct persons in different workspaces ever share a name in the future, the second to be created gets the id-suffix (same mechanism as backfill).
- **Status**: Firm for Phase 0. Re-evaluate if Phase 1 multi-workspace operations surface cross-tenant slug rename pain.

## [2026-05-01] — Backup runs in GitHub Actions, not Cloudflare Worker cron
- **Decision**: Automated Supabase → R2 backup runs as a weekly GitHub Action, not a Cloudflare Worker scheduled handler.
- **Context**: `roadmap.md` Phase 0.0 originally specified "Worker cron + R2 + retention 12 weeks". Discovered while planning the script: Cloudflare Workers cannot execute native binaries (the runtime is V8/WASM only). `supabase db dump` is a native Go binary. There's no workable way to produce a real `pg_dump` from inside a Worker.
- **Alternatives considered**:
  - **Worker that hits Supabase via PostgREST and writes JSON-per-table to R2** — rejected. Captures data but not schema/functions/policies/triggers. Recoverable only if `schema.sql` + migrations stay versioned (they do), but a real `pg_dump` is more honest as a backup artifact.
  - **launchd on the mac** — rejected. Only runs when the laptop is awake; silent failure mode is too easy.
  - **GitHub Actions on cron** — chosen. Free for public/private repos under generous quotas (2000 min/mo), `supabase db dump` is just `apt-get install supabase` + a CLI call, push to R2 via `wrangler r2 object put` or `aws-sdk`. Secrets isolated in GH repo settings. Versioned in repo.
- **Rationale**: Real dump (schema + data + functions), free, versioned, and the failure mode is loud (GitHub mails on cron failures). Trades "everything in CF" for "the right tool for the job".
- **Status**: Firm. Implementation in next session (1-2h estimate).

## [2026-05-01] — Backup priority lowered ALTA → MEDIA (derived data)
- **Decision**: Until first non-derivable production data appears, automated backup is MEDIA priority, not ALTA. Re-promotes to ALTA when Phase 0.1-0.2 introduces user-edited content.
- **Context**: I had flagged "no automated backup of 154 production contacts" as an ALTA-priority asymmetric risk. Marco countered: those 154 came from a CSV + 3-stage pipeline (`build/import/01_normalize.py` → `02_enrich_from_pdf.py` → `03_load_to_hour.py`) that is in the repo. Recoverable in <30 min. The DB right now is **derived state**, not authoritative source.
- **Alternatives considered**: Keep ALTA-priority manual backups before every migration — rejected as unnecessary friction when source is versioned.
- **Rationale**: Zero-principle alignment — files survive, derived state is recoverable. Backup-of-derived-data is an anti-pattern when the source pipeline is in version control. The risk asymmetry argument only holds when destruction would lose work that can't be reproduced.
- **Triggers for re-promotion to ALTA**:
  - First `crew_assignment` created manually through UI (Phase 0.2 road sheet work).
  - First `show.notes` or `project.notes` edited via collaborative input (Phase 0.2 CRDT work).
  - First `asset_version` uploaded to R2 (Phase 0.5+).
  - Any custom field added to a person beyond the CSV-derived `custom_fields` blob.
- **Status**: Firm for Phase 0.0 / Phase 0.1 shell. Re-evaluate at every phase gate.

## [2026-05-02] — Phase 0.9 private beta gate before external known clients
- **Decision**: No external workspace before Phase 0.9 hardening complete. Phase 0.9 is a mandatory gate, not optional polish.
- **Context**: Goal changed from "launch SaaS at month 6" to "sell in <12 months, first clients known/assisted". The known clients will be hand-onboarded by Marco, not self-serve. This changes security priorities: external data before self-serve capability.
- **What Phase 0.9 includes**:
  - Session hardening: httpOnly Secure SameSite=Strict cookies (XSS mitigation)
  - Rate limiting: `/api/sentry-tunnel` and auth endpoints via Cloudflare KV
  - RLS regression suite: automated tests for tenant isolation guarantees
  - Restore drill: documented & tested restore from R2 backup to staging in <30 min
  - Admin/support minimum: UI to list workspaces, diagnose memberships, reset slugs
  - Structured logging: JSON logs with request_id correlation
  - Health checks: `/health/live` and `/health/ready` endpoints
  - Sentry PII scrub: hash email/user_id before ingest
- **Consequences**:
  - Phase 1 becomes "public/self-serve launch with billing", not "first hardening"
  - Timeline: Phase 0.9 happens when first external client is identified, not at fixed month
  - Pricing/self-serve onboarding deferred until Phase 0.9 validates demand
- **Status**: Firm.

## [2026-05-02] — Documentation source-of-truth cleanup
- **Decision**: Archive obsolete docs, update file tables, clarify onboarding order.
- **Changes**:
  - `bootstrap.md` marked HISTORICAL (Astro-based, pre-ADR-026)
  - `reset-v2-prompt.md` moved to `build/archive/`
  - `build/_context.md` file table updated with current migrations as canonical
  - `director-prompt.md` rewritten for SvelteKit stack and Phase 0.9
  - Onboarding docs order: `_context.md` → `roadmap.md` → `architecture.md` → `_decisions.md` → `runbooks/rollback.md`
- **Status**: Procedural, completed.

## [2026-05-02] — `/h/` subtree is client-only (`ssr = false`)
- **Decision**: `apps/web/src/routes/h/+layout.ts` exports `ssr = false`. The whole authenticated app shell renders client-only.
- **Context**: The `/h/` subtree is the auth-gated app. JWT lives in `localStorage` (Phase 0 reality, Phase 0.9 will migrate to cookies). The auth guard in `+layout.svelte` runs in `onMount`, so on SSR `localStorage` is unavailable and `authChecked=false` keeps `{#if}` closed — the server renders an empty shell anyway. We were paying for an SSR round-trip whose only output is `<head>` + an empty `<div>`.
- **Alternatives**: (a) Keep SSR + add `+layout.server.ts` cookie check — rejected, requires migrating session storage to cookies first (Phase 0.9 work, 4-6h). (b) Leave SSR on as default — rejected, wasted edge compute on every `/h/*` request for zero functional benefit.
- **Rationale**: App is internal, no SEO requirement, no anonymous render path. Client-only matches the app shape. One-line change, easy to revert.
- **Re-evaluate when**: Phase 0.9 ships httpOnly cookies. Server-side auth guards become possible and SSR can return if there's a concrete UX win (e.g. printable workspace dashboards).
- **Status**: Firm for Phase 0.

## [2026-05-02] — GitHub Actions weekly Supabase backup → R2
- **Decision**: `.github/workflows/backup.yml` runs every Sunday 03:00 UTC (and on `workflow_dispatch`). Dumps `public` schema (data + structure + roles) via Supabase CLI, gzips, pushes to R2 bucket `hour-backups/weekly/<UTC-stamp>/` with 12-week retention auto-prune.
- **Context**: Closes "Open debt #1" — backup automation. Worker cron path was rejected on 2026-05-01 (CF Workers can't execute native binaries). GitHub Actions is the right runner: pre-installed `aws` CLI, free tier covers a 20-min weekly job, secrets management built-in.
- **Activation pending**: requires four GitHub secrets (`SUPABASE_DB_URL`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_ENDPOINT`) and creation of bucket `hour-backups`. Runbook in `build/runbooks/backup.md`.
- **Re-evaluate when**: First non-derivable data lands (first manual `crew_assignment`, first uploaded `asset_version`, first human `person_note`). At that point a restore drill becomes ALTA.
- **Status**: Firm. Workflow committed, awaiting secret provisioning to actually run.

## [2026-05-02] — Playwright smoke as deploy gate scaffold
- **Decision**: Install `@playwright/test` as devDep. `apps/web/playwright.config.ts` + `apps/web/tests/smoke.spec.ts` cover the critical path: login → `/booking` shows engagements → sign out. Scripts `pnpm test:install` + `pnpm test:smoke`.
- **Context**: Before today, `pnpm check` and `pnpm build` were the only pre-deploy gates — neither catches functional regressions (and `pnpm check` was actually red on a stale type import this session also fixed). A 30-second smoke is enough to catch login/auth/RLS regressions on every deploy.
- **Activation pending**: requires a test user with `workspace_membership` in `hour-phase0`, plus `PW_TEST_EMAIL`/`PW_TEST_PASSWORD` in `.env.test` (gitignored). Test auto-skips when env is unset, so CI doesn't break until secrets are wired.
- **Rationale of "scaffold first, wire later"**: the cost of writing the test now is sunk; the cost of provisioning a test user can be deferred without losing the work.
- **Re-evaluate when**: Phase 0.2 introduces real-time collab — smoke probably needs to expand to cover multi-user scenarios.
- **Status**: Firm. Committed scaffold, awaiting test user.

## [2026-05-02] — Fix stale type imports in `/api/engagements`
- **Decision**: Renamed imports `Enum` → `Enums`, `Row` → `Tables` in `+server.ts`. The `db-types.ts` file (Supabase-generated) exports `Enums<>` and `Tables<>`, not the singular forms used.
- **Context**: `pnpm check` was failing on these two errors. They predate this session — likely a regression from a `supabase gen types` regeneration that renamed the canonical exports. Build wasn't affected (Vite is more permissive than svelte-check), so the deploy stayed green and the breakage went unnoticed.
- **Lesson**: `_context.md` claimed `pnpm check` was green; it wasn't. Worth wiring `pnpm check` into the smoke-test pipeline alongside Playwright so CI fails on type drift, not just functional drift.
- **Status**: Procedural fix.

## [2026-05-02] — ADR-027 — Phase 0 validates an integrated operating base before deep modules
- **Decision**: Phase 0 should validate Hour as a transversal operating system before deepening any single module. Hour is not "booking-first", "production-first", or "road-sheet-first" as product identity. Booking may be an entry point, but the MVP must prove that House, Room, people, engagements, gigs, venues, assets, road sheets, filters, lenses, and permissions work together coherently.
- **Context**: Product strategy review on 2026-05-02 identified that Hour's main risk is not whether one module can work, but whether the conceptual map and interrelations make sense for real performing-arts teams. Marco clarified that booking is only one entry leg; production is another critical leg, and the initial MVP must keep the whole system in view to avoid building a structurally wrong product.
- **Alternatives**: (a) Booking-first MVP — rejected because it could optimize the first entry point while weakening production, road sheet, and cross-lens structure. (b) Production-first MVP — rejected for the same reason. (c) Full-depth modules before beta — rejected because it delays learning and increases scope.
- **Rationale**: Hour's differentiation is not one isolated feature. Its value comes from connecting relationship memory, dates, production, assets, money, and external sharing around the same operational objects. Phase 0 should therefore be shallow but transversal: enough depth to use, enough breadth to validate the model.
- **Consequences**:
  - Roadmap language changes from modular MVPs to transversal MVPs.
  - Phase 0.1 validates the base map: House → Room → Run/Gig, scope, filters, URLs, and detail.
  - Phase 0.2 validates dates, road sheet, production and sharing as connected outputs of the same map.
  - Phase 0.3 completes the four base lenses: Desk, Calendar, Contacts, Money.
  - Contacts/engagement context should appear earlier as a thin slice even if the full Contacts lens remains in Phase 0.3.
  - The current vocabulary ADR-008 remains working vocabulary, but `Room` must be validated with real users before final UI-copy lock.
- **Status**: Firm for Phase 0.

## [2026-05-09] — Backup activated + three operational gotchas captured
- **Decision**: The 2026-05-02 backup workflow is now live. First successful run uploaded `data` (137 KB), `schema` (14 KB), `roles` (208 B) gzipped to `s3://hour-backups/weekly/2026-05-09T06-58-19Z/`. Total ~150 KB. Closes Open Debt #1 from the 2026-05-02 backlog.
- **Context**: Activation took four iterations because of three traps that aren't in any single Supabase doc. Capturing here so any future operator (or me in 6 months) doesn't re-discover them. The runbook (`build/runbooks/backup.md`) inlines all three at the secret table.
- **Three gotchas resolved**:
  1. **`gh` token needs `workflow` scope** to push files in `.github/workflows/`. Without it the push silently 403s and the workflow file gets reverted (this is exactly what produced commit `a65a982` "Remove backup workflow to resolve OAuth scope issue" on 2026-05-02). Fix: `gh auth refresh -h github.com -s workflow`.
  2. **DB password URL-encoding** — Go's `net/url` parser fails on `@`/`/`/`#`/`?`/`:` in the userinfo section. Symptom: `failed to parse as URL ... invalid userinfo`. Fix: rotate to alphanumeric password (chosen) or percent-encode special chars.
  3. **Connection mode** — the "Direct connection" URL (`db.<ref>.supabase.co:5432`) resolves IPv6-only and GitHub Actions runners are IPv4-only. Symptom: `Network is unreachable`. The "Session pooler" URL (`aws-0-eu-central-1.pooler.supabase.com:5432` with user `postgres.<ref>`) is IPv4-compatible and free — the "Enable IPv4 add-on" button in the Connect modal is a paid distraction we don't need. Transaction pooler (port 6543) is wrong because `pg_dump` uses prepared statements that Transaction mode breaks.
- **Why log this**: each of the three errors has a different root cause and a different fix; together they took ~25 min to chain through. Documenting them as a kit lets the next backup-related setup (e.g., adding a daily job in Phase 0.9, restore drill to staging) skip the rediscovery cost.
- **Re-evaluate when**: schema or workflow grows (e.g., per-day backups, multi-region). The pooler URL host might change region; secrets rotate quarterly per Phase 0.9 plan.
- **Status**: Firm. Backup is now operational on weekly cron + manual dispatch.

## [2026-05-09] — ADR-028 — `share`: per-engagement curated microsite as Phase 0.5 wedge feature
- **Decision**: Add `share` as a new entity in Phase 0.5 — a per-engagement curated microsite served via signed URL, presenting a show to one external programmer without requiring login. Lazy-created on first "share" click; show-driven branding with per-engagement subtitle override; assets are visual references to canonical `show.assets` plus engagement-scoped one-offs (no byte duplication); incoming email archived via BCC to a per-engagement address (Basecamp-style "loop in by email"); medium-grain view tracking (which assets were downloaded); link is eternal until manual revoke + rotable.
- **Context**: During *difusión* MaMeMi (154 active contacts for season 2026-27), Marco today juggles dossier delivery across email + WeTransfer + Drive ad-hoc per programmer. Idea surfaced 2026-05-09 to unify this surface inside Hour. Through 4 rounds of grilling, the idea narrowed from "shared bucket" to "curated micro-deal-room with versioning + email archive". Pattern equivalent outside performing arts: DocSend, Dock, Notion deal rooms.
- **Alternatives considered (rejected)**:
  - **Drive folder per engagement** — rejected, no version control surface, no curation layer, no analytics, brand-blind.
  - **Per-show only (no engagement variants)** — rejected, loses "this programmer sees these 4 assets, that one sees those 6" curation, which is the core value-add over Drive.
  - **Per-engagement only (no canonical show assets)** — rejected, would force re-uploading the same dossier 154 times.
  - **Login required for programmer (D6 guest membership)** — rejected for Phase 0.5, fricción of 30s registration kills the "open and see immediately" promise that competes with WeTransfer/Drive links.
  - **Real IMAP/Gmail integration** — rejected for Phase 0.5, blocks on full D4 (Communication layer); BCC-to-archive is the lighter wedge that captures 80% of value.
  - **Auto-create microsite on engagement creation** — rejected, would generate 154 empty stubs and pollute the model; lazy-on-share is cleaner and signals which engagements are "armed".
  - **Link expiry by default (30/90/180 days)** — rejected, performing-arts programmers respond on multi-month timelines; expiry creates fricción without preventing the real leak vector (programmer forwards link in WhatsApp). Manual revoke + rotation handles intentional cleanup; eternal default matches actual usage.
  - **Cero tracking (privacy-first)** — rejected, "did Ana open it? did she download the rider?" is exactly the commercial signal that justifies the feature over Drive. Tracking is server-side, programmer never sees a banner.
  - **Naming `pitch` / `dossier` / `microsite`** — rejected. `pitch` reads commercial; `dossier` already names a specific asset type; `microsite` is generic web-jargon. `share` is plain, action-oriented, anti-CRM, traduces EN/ES.
- **Rationale**:
  1. **Wedge value vs Drive**: curation (which assets per engagement) + version pinning (programmer always sees the version Marco decides) + branded landing presentation + activity tracking — together these are not "Drive with skin", they are a different category of artifact.
  2. **Reuses existing schema**: `asset_version` (direction=outbound) and R2 binding `MEDIA` already in place. Net new: `share` table, `share_item` selector table, `share_email` archive table, `share_view` analytics table, plus an `asset.scope` discriminator (or nullable `asset.engagement_id`).
  3. **Adelanta D6 (public guest links)** ya parcialmente cubierto para road sheet — generaliza el patrón.
  4. **Adelanta D4 (comms) parcialmente** sólo en el ingest side via BCC; envío activo y multi-canal sigue Phase 1.
  5. **Email ingest stack**: Cloudflare Email Workers (free, GA), parses incoming MIME with `postal-mime`, writes raw EML to R2 + indexed row in `share_email`. No third-party (Postmark/Mailgun) needed. Cierra el loop dentro del stack ya pagado/free.
  6. **Phase 0.5, no antes**: requiere Plaza+Desk operacionales primero (sin engagements enriquecidos por uso diario, no hay nada que merezca un microsite curado). Adelantarlo a 0.4 sería premature optimization de venta antes de validar uso interno.
- **Open questions deferred to spec time** (cuando arranque la implementación en Phase 0.5):
  - Schema: `asset.scope` enum vs `asset.engagement_id` nullable. Trade-off legibility vs flexibility.
  - Cardinality `share`↔`engagement`: 1:1 (un share por engagement) o 1:N (varios shares — ej. uno por show distinto si Marco vende 3 obras a la misma persona). Probable 1:N.
  - Email-to-share routing: parser regex sobre `eng-<token>@in.hour.zerosense.studio` o `share-<token>@...`.
  - Public route: `/s/<token>` (corto, opaco) vs `/h/<ws>/share/<slug>` (legible, leak-vector).
  - Tracking granularity: hash de IP (privacy-aware) vs raw IP (más útil para fraude). Probable hash.
  - Token rotation UX: invalida en background y muestra a Marco "share rotado, copia el nuevo link" + permite override "mantener link viejo activo otros 7 días" para no romper a la persona si ya estaba mirando.
- **Roadmap placement en ese momento**: Phase 0.5 — Deferred features. Coste estimado bruto 2-3 semanas (1 sem schema + UI interna + share button; 1 sem microsite público; 0.5-1 sem email ingest). Snapshot: `build/archive/2026-07-roadmap-snapshot.md`.
- **Re-evaluate when**: arranque Phase 0.5, o si en Phase 0.1-0.4 emerge necesidad real (Marco quiere mandar dossier a alguien y se da cuenta de que ya merece la pena). Si Phase 1 se acelera (cliente externo serio), evaluar adelantar a Phase 0.4 como wedge de venta.
- **Status**: Firm decision, deferred to Phase 0.5 implementation.

## [2026-05-14] — Visual design validation: two checkpoints, no formal "visual design phase"
- **Decision de aquel momento**: validar diseño visual en dos checkpoints. El prompt usado como referencia se conserva en `build/archive/2026-05-design-system-prompt.md`; su navegación House/Room fue superseded y no debe usarse como contrato actual.
- **Context**: Pregunta de Marco 2026-05-14 sobre cuándo validar diseño. Hoy el sistema visual existe solo en `/playground`; los primitivos en aislamiento mienten — un Button rodeado de chip bar + tree no se siente igual que en showcase. Plum trial declarado provisional en `_decisions.md` 2026-05-01, pendiente de re-evaluación en "visual design phase".
- **Alternatives considered (rejected)**:
  - **Visual design phase formal antes de Phase 0.1** — rechazado. Validar diseño visual sin Plaza/Desk vivos es validar en el vacío: solo puedes mirar primitivos aislados, que ya están auditados. Lo más caro de equivocar es la estructura informacional, no el color.
  - **Un solo checkpoint al final (antes de 0.4)** — rechazado. Tres lenses construidas sobre un sistema visual no validado = refactor caro. Si plum canta o la densidad agobia, mejor saberlo con 0.1 encima que con 0.3.
  - **Validación continua sin checkpoints explícitos** — rechazado. "Ojo crítico mientras construyes" es lo que hacemos ya; sin un momento formal acaba siendo polish reactivo, no pasada sistemática.
- **Rationale**:
  1. **Coste asimétrico**: cambiar tokens/palette/tipografía cuesta horas en Phase 0.1, días en Phase 0.3+. Validar temprano es barato; validar tarde no.
  2. **Primitivos en aislamiento mienten**: el `/playground` showcase no produce las mismas decisiones que pantallas reales con datos productivos.
  3. **Phase 0.4 ya tenía visual review implícito** (sección "Mobile polish" + "accessibility pass"); el checkpoint 2 lo formalizaba con el prompt hoy archivado.
  4. **Checkpoint 1 = 1 día de tweaks** sobre un sistema vivo. Coste mínimo, valor alto.
- **Re-evaluate when**: si en checkpoint 1 emerge que el sistema visual necesita rework profundo (no tweaks), congelar Phase 0.2 y abrir visual design phase formal antes de continuar. Hasta entonces, los dos checkpoints son suficientes.
- **Status**: Firm.

## [2026-05-14] — Naming gate adelantado del final de Phase 0.4 al final de Phase 0.1
- **Decision**: Mover el naming gate del producto (House, Room, Run, Gig, Desk, Plaza) del final de Phase 0.4 al final de Phase 0.1. El gate de 0.4 queda como **ratificación final**, no decisión. El gate de 0.1 es la decisión real.
- **Context**: Pregunta de Marco 2026-05-14 sobre cuándo se cementa el naming. Phase 0.1 va a meter "Room"/"Gig"/etc en URLs (`/h/:workspace/room/:slug`), endpoints (`/api/rooms`), componentes (`<RoomDetail>`) y copy. El roadmap original (línea 42) difería el gate al final de 0.4. Riesgo #14 en roadmap explícito: "`Room` no se entiende o se confunde con venue/sala".
- **Alternatives considered (rejected)**:
  - **Mantener el naming gate en 0.4** (status quo del roadmap) — rechazado. Para llegar a 0.4 hay que pasar por 0.2 y 0.3, que construyen 2 lenses más encima del naming. Si "Room" canta en 0.4, el refactor es 3× más caro que tras 0.1.
  - **Naming gate antes de Phase 0.1** — rechazado. Sin Plaza vivo con datos reales, el test es abstracto ("¿entiendes que Room = proyecto?") en lugar de situacional ("¿confundes esta `Room: Atrabilis` con sala/venue?"). El test en abstracto no aporta señal.
  - **Lock total del naming sin gate** — rechazado, contradice riesgo #14 explícitamente reconocido.
- **Rationale**:
  1. **Coste de cambio entre 0.1 y 0.9 es medio día**: buscar/reemplazar en routes, rename componentes, actualizar i18n keys. El schema NO cambia (ADR-008 separa nombres técnicos de producto). Entre 0.1 y 0.9 hay ~110-150h de trabajo y meses calendario donde cambiar naming es prácticamente gratis arquitectónicamente.
  2. **"Para siempre" empieza en Phase 0.9**, no en 0.1: clientes externos con URLs guardadas/bookmarks son el primer punto donde un cambio de naming rompe algo real. Hoy no hay externos.
  3. **Plaza vivo en 0.1 es el primer momento testeable** con personas reales (Anouk + 1-2 externos del circuito booking/producción).
  4. **Test específico de riesgo #14**: preguntar directamente "¿confundes Room con sala/venue?" en el contexto de pantalla, no en abstracto.
- **Cómo testear en checkpoint 1**:
  - Anouk delante de la app real (5 min): "¿qué crees que es esto?" señalando Plaza, Desk, Room en sidebar.
  - 1-2 personas externas con caso parecido (Electrico 28 si hay contacto, alguien que conozca booking/producción).
  - Pregunta explícita: "¿confundes Room con sala/venue?" (riesgo #14).
- **Re-evaluate when**: si checkpoint 1 valida el naming → ratificación silenciosa en checkpoint 2 (Phase 0.4). Si checkpoint 1 invalida algo → cambio antes de empezar Phase 0.2.
- **Status**: Firm.

## [2026-05-18] — ADR-032 — Add `account` layer above workspace (billing + entity-level tenancy)

- **Decisión**: añadir una tabla `account` (billing entity) por encima de `workspace`. Cada workspace pertenece a un account vía `workspace.account_id NOT NULL`. `account_membership` controla quién puede gestionar el account (crear workspaces dentro, manejar billing, invitar admins). El acceso "regular" a cada workspace sigue siendo via `workspace_membership` — un user atraviesa accounts distintos vía sus workspace_memberships.
- **Context**: Marco va a abrir Hour a clientes pronto y necesita el modelo "una entidad paga, N workspaces dentro" listo desde el principio. El modelo workspace-as-tenant que teníamos lo expresaba como "una factura por workspace", lo cual no encaja cuando una compañía o un freelance quiere meter varios proyectos bajo una suscripción única (caso Basecamp). La conversación 2026-05-18 evaluó tres opciones (A: solo Stripe, sin schema change; B: account explícito en schema; C: account anémico solo billing). Marco eligió B híbrido: Basecamp-like en facturación + Slack-like en identidad (un user puede ser miembro de workspaces en N accounts distintos simultáneamente, ver sidebar multi-house del boceto).
- **Modelo final**:
  ```
  account (billing entity, Basecamp-like)
    ↓ has_many
  workspace (= "Project" UI, RLS scope)
    ↓ has_many
  section (= "Line / Season / Campaign / ...")
    ↓ has_many
  show (atomic)
  ```
- **Cómo se aplica a casos reales** (research §5 multi-tenant freelance):
  - **Solo artist**: 1 account personal + 1 workspace propio. 1 factura.
  - **Theatre collective**: 1 account team + 1+ workspaces. La factura va al colectivo como entidad legal.
  - **Marco lanza Editorial Z**: segundo workspace dentro de su account personal. Misma factura, dos workspaces.
  - **Freelance distributor (Júlia)**: 1 account personal + invitada vía `workspace_membership` a N workspaces de N clientes. Cada cliente paga su account. Júlia ve todos los workspaces simultáneamente en sidebar (cross-account, Slack-like).
  - **Manager 3-8 artistas**: 1 account "Manager Inc" + N workspaces (uno por artista). Bulk billing.
  - **Agency con 20 clientes**: 1 account "Agency Inc" + 20 workspaces dentro. 1 factura grande.
- **Alternatives considered (rejected)**:
  - **A (solo Stripe, sin schema change)**: rechazado. El concepto "account" queda anémico — solo Stripe lo sabe, Hour interno no. Para admin UI futuro (gestionar workspaces del account, transferir workspace de un account a otro, listar workspaces que pago) hay que volver a tocar schema.
  - **C (account anémico solo billing, sin membership scope)**: rechazado. Si el account no tiene membership propia, no hay forma de expresar "Marco es admin de su account y puede crear workspaces ahí, pero Anouk no" — la autorización queda fuera del schema.
  - **Basecamp-strict (un user pertenece a UN account a la vez)**: rechazado. Contradice el sidebar multi-house del boceto. El research §5 lo descarta también: "the freelancer's personal workspace... client workspaces are 'rooms they visit'" — un user atraviesa accounts.
- **Mecánica del cambio** (migración `add_account_layer`, ver `build/migrations/2026-05-18_add_account_layer.sql`):
  - Nuevos enums: `account_kind` ('personal' | 'team'), `account_role` ('owner' | 'admin').
  - Nueva tabla `account` (slug + previous_slugs + name + kind + billing_email + country + timezone + settings + custom_fields + created/updated/deleted_at). Unique index global sobre `(slug) WHERE deleted_at IS NULL`. set_updated_at + validate_slug triggers. RLS FORCE.
  - Nueva tabla `account_membership` (account_id, user_id, role, invited_at, accepted_at, revoked_at). Composite PK. Index por user_id. RLS FORCE.
  - **`workspace.account_id uuid NOT NULL`** añadida con FK references account. Backfill: 3 accounts iniciales para los 3 workspaces existentes (marco-rubiol-acc, mamemi-acc, playwright-acc). Marco es owner de marco-rubiol-acc + mamemi-acc; playwright es owner de playwright-acc.
  - 4 RLS policies en `account` (select por membership aceptada; insert any authenticated; update solo owners; con check espejo del using).
  - 4 RLS policies en `account_membership` (select para propio user o admins/owners; insert para admins + bootstrap por self cuando account vacío; update para admins+owners; delete solo owners).
  - **`handle_new_user` trigger actualizado**: nuevos signups crean account personal PRIMERO + account_membership (owner) ANTES del workspace personal y su workspace_membership. Slug del account es `{user-slug}-acc` (sufijo `-acc` para evitar colisión con workspace slug).
  - Sin audit trigger en account/account_membership por ahora (write_audit espera workspace_id, account no lo tiene). Account-level audit llega cuando admin UI lo necesite (Phase 1).
- **Verificación post-migration**:
  - 3 accounts + 3 account_memberships + 3 workspaces, todos con account_id NOT NULL. Marco es owner de 2 accounts (personal + MaMeMi). Playwright es owner de 1 (playwright).
  - `pnpm check` 0/0/0, `pnpm build` verde, `pnpm test:smoke` pasa 1.8s. db-types.ts regenerado con `account` y `account_membership` types.
  - Frontend untouched — sidebar sigue mostrando workspaces. La capa account es invisible al user hoy; emerge solo cuando llegue Settings → Account management (Phase 1).
- **Lo que NO cambia ahora**:
  - UI: el sidebar muestra workspaces (los 3 actuales), no accounts. "Account" aparecerá user-facing solo cuando llegue Phase 1 admin UI.
  - RLS workspace-level: sin cambios. Todo el acceso a engagements/sections/shows sigue vía `workspace_membership` + `has_permission()`.
  - Code de aplicación: cero. La regeneración de db-types es la única huella en frontend.
- **Lo que queda preparado para Phase 1**:
  - Stripe wiring: añadir `account.stripe_customer_id text` + `account.stripe_subscription_id text` + `account.plan_tier text` cuando llegue billing. Cero refactor schema-level.
  - Admin UI: Settings → "Manage account" para owners (manage members, view billing, list workspaces of this account).
  - Workspace creation flow: cuando un usuario quiera crear un nuevo workspace, escoge a qué account adscribirlo (default: su personal). Si crea uno nuevo de tipo team, se crea otro account `kind='team'`.
- **Re-evaluate when**:
  - Si emerge que un workspace necesita pertenecer a múltiples accounts (caso atípico: agency Y cliente comparten un workspace y se reparten coste) — añadir tabla join `workspace_billing_split`. No previsto.
  - Si Phase 1 multi-workspace switching encuentra que el JWT `current_workspace_id` claim no escala bien con accounts grandes (10+ workspaces por user), reconsiderar el claim a `current_account_id` o equivalente.
- **Status**: Firm. Migración aplicada en producción 2026-05-18.

## [2026-05-18] — ADR-031 — Rename `line` → `section` y ampliar `kind` enum (Project intermedio del modelo)

- **Decisión**: renombrar la tabla `line` a `section` (y sus columnas `line_id` → `section_id` en `asset_version`, `expense`, `show`). Renombrar el enum `line_kind` → `section_kind` y añadirle cuatro valores (`creation`, `campaign`, `comms`, `misc`) además de los seis existentes (`tour`, `season`, `phase`, `circuit`, `residency`, `other`). El enum `line_status` se renombra a `section_status`. Esto consolida el "nivel intermedio entre Project y Show" del modelo conceptual decidido en la conversación 2026-05-18 — la sección es el contenedor abstracto, la variedad vive en el `kind`.
- **Context**: ADR-005 (2026-04-19) introdujo `line` con la semántica de touring (definido literal como "tour, season, festival circuit, residency block"). El boceto que Marco compartió 2026-05-18 reveló que el nivel intermedio que él imagina **también incluye cosas que no son touring**: "Next creation (untitled)" (fase de creación, sin shows), "Distribution 26/27" (campaign de difusión), "Communication & press" (campaign), "One-offs" (misc bucket). Forzar esos kinds dentro del nombre `line` chirría conceptualmente — el nombre es industry-slang de touring, no concepto abstracto.
- **Alternatives considered (rejected)**:
  - **Opción A: mantener `line`, solo expandir el enum** (`ALTER TYPE line_kind ADD VALUE 'creation', 'campaign', ...`). Cero rename. Rechazado: la palabra `line` chirría en código, docs, conversaciones por años; ahorrar 2h ahora a cambio de fricción mental crónica es un mal trade.
  - **Opción C: mantener `line` en schema, cambiar solo el UI label a "Section"**. Inconsistencia interna schema-vs-UI permanente. Rechazado: el coste del rename (2h) era pequeño relativo a la deuda mental.
  - **Modelo recursivo (parent_project_id en `project`)**: descartado anteriormente (la conversación lo evaluó). YAGNI, complica RLS y UI, Basecamp explícitamente no lo hace.
- **Rationale**:
  1. **Coherencia con la convención `date.kind` ya en el schema**. La tabla `date` se llama por el concepto abstracto (calendar primitive); su `kind` enum carga la variedad (`rehearsal`, `travel_day`, `press`, `other`). `section` aplica la misma lógica: tabla abstracta + enum cargando la diversidad.
  2. **Encaja la realidad del boceto sin forzarla**. Cinco tipos de section conviven naturalmente: SEASON, CREATION, CAMPAIGN, COMMS, MISC. Cada uno con sus shows o sin (campaign + comms + creation pueden no tener shows; season + tour normalmente sí).
  3. **El research de Basecamp valida la simplificación pero no la elimina del todo**. Basecamp colapsó Teams/HQ/Projects a UN concepto en 2022 porque su dominio no necesitaba intermedios con identidad. Hour SÍ los necesita (un season tiene miembros, budget, assets propios). Mantener tres niveles (Project + Section + Show) + tenant invisible es el equilibrio entre Basecamp-flat y over-engineering recursivo.
- **Mecánica del cambio aplicada** (migración `rename_line_to_section`, ver `build/migrations/2026-05-18_rename_line_to_section.sql`):
  - DROP de la view `show_redacted` (depende de `show.line_id`).
  - DROP de 10 RLS policies que referencian `line` directa o vía helper functions (3 de `line`, 4 de `asset_version`, 3 de `expense`).
  - DROP de 2 helper functions (`project_id_of_asset_version`, `project_id_of_expense`) que tenían `p_line_id` como parámetro.
  - `ALTER TABLE line RENAME TO section`.
  - `ALTER TABLE ... RENAME COLUMN line_id TO section_id` en 3 tablas (`asset_version`, `expense`, `show`).
  - `RENAME CONSTRAINT` de 3 FKs.
  - `ALTER TRIGGER ... RENAME` de 5 triggers (`line_audit` → `section_audit`, etc.).
  - `ALTER TYPE line_kind RENAME TO section_kind`; `ALTER TYPE line_status RENAME TO section_status`.
  - CREATE OR REPLACE de las 2 helper functions con `p_section_id` y referencia a `public.section`.
  - CREATE de las 10 RLS policies con nombres y referencias actualizadas.
  - CREATE OR REPLACE de la view `show_redacted` con `section_id` en lugar de `line_id`.
  - Separadamente (non-transactional): `ALTER TYPE section_kind ADD VALUE 'creation', 'campaign', 'comms', 'misc'`.
- **Verificación post-migration**:
  - Tabla `section` existe; tabla `line` desaparece.
  - 4 columnas `section_id` (3 tablas + 1 view); 0 columnas `line_id`.
  - Enum `section_kind` con 10 valores: tour, season, phase, circuit, residency, other, creation, campaign, comms, misc.
  - 154 engagements + project mamemi intactos. `pnpm check` 0/0/0; `pnpm build` verde; smoke test pasa en 2.3s.
- **Código afectado**:
  - `apps/web/src/lib/db-types.ts` regenerado vía Supabase MCP. 31 referencias a `section`, 0 a `line`.
  - No hay referencias a `line` en código de aplicación (el Phase 0.1 no había construido UI de runs/lines todavía). Cero edits manuales necesarios.
- **Nombre user-facing TBD**: schema dice `section`, pero el UI label cuando aterricen los componentes Phase 0.2+ puede ser "Season", "Phase", "Track" o "Section" mismo. Cada section render visualmente puede usar su `kind` como eyebrow (SEASON / CREATION / CAMPAIGN / etc.), como hace el boceto.
- **Supersedes**:
  - ADR-005 (línea: `line` como "tour, season, festival circuit, residency block"). Rationale del entity sigue válido pero el concepto se generaliza; el nombre cambia.
- **Re-evaluate when**:
  - Si emerge un kind nuevo que no encaja en los 10 actuales (ej. "fundraising", "research-residency"), añadir al enum sin renombrar la tabla.
  - Si Phase 0.5 trae task entity (D3) y las "sections" empiezan a usar tasks específicas, evaluar si el modelo recursivo (sub-sections) emerge como necesidad real. Hoy sin evidencia, no se construye.
- **Status**: **Superseded** por ADR-035 (2026-05-19). Naming gate vivido con UI productiva produjo lectura inversa: `line` funciona genéricamente, el chirría estaba sobre-estimado. Schema revertido a `line`. ADR-031 queda como histórico del proceso de validación.

## [2026-05-18] — ADR-030 — Naming gate close: lens primaria "Plaza" + project rename a "Difusión 2026-27"

- **Decisión** (dos cambios atómicos):
  1. **Lens primaria renombrada `Rooms` → `Plaza`**. Supersede parcialmente ADR-029 (la línea que decidió "Desk lens → Rooms lens"). El sidebar upper (componente `Plaza.svelte`) y la lens primaria se llaman ahora igual a propósito — son la misma idea conceptual desde dos ángulos: el sidebar es la navegación visual de la plaza, la lens es el modo de trabajar en ella.
  2. **Project `mamemi` display name renombrado "MaMeMi" → "Difusión 2026-27"**. Slug se mantiene como `mamemi` (no URL break). Workspace MaMeMi (House) y Room/project Difusión 2026-27 dejan de coincidir visualmente.
- **Context**: naming gate al final de Phase 0.1 (decisión 2026-05-14, adelantado del final de 0.4). Marco previewed la UI viva con datos productivos y cazó dos confusiones reales:
  - **Confusión 1 — "MaMeMi" significa cosas distintas en sitios distintos**. Aparecía 3 veces: como House (workspace team), como Room (project dentro), y como display name en sidebar lower + main header. Era un artefacto del seed inicial pre-ADR-029: cuando el workspace era `marco-rubiol` y el project se llamaba `MaMeMi`, el nombre era único. Tras la migración multi-workspace de ADR-029 ese nombre quedó duplicado.
  - **Confusión 2 — Tautología "Rooms lens + sidebar lists rooms"**. ADR-029 renombró la lens primaria de "Desk" a "Rooms" (porque "Desk sin task entity no aporta — strategy review §3"). Pero el sidebar Plaza ya **lista las rooms del usuario**. Tener una lens llamada "Rooms" mientras estás mirando el sidebar que lista las Rooms = redundancia visible que no aporta señal.
- **Por qué "Plaza" (no otro nombre)**:
  - **Era el nombre canónico desde ADR-009 + ADR-022**: "the composable UI model defined in ADR-009 and refined 2026-04-24 (Plaza + Desk + Views + chip bar + multi-select)". Plaza siempre fue el sidebar; ADR-029 lo mantuvo. Lo que se perdió en ADR-029 fue la lens: cambiándola a "Rooms" la saqué de la coherencia con Plaza, en vez de mantener un nombre que refleja el modo de trabajo en la plaza.
  - **Coherencia conceptual**: Plaza el componente + Plaza la lens describen la misma realidad operativa. Calendar / Contacts / Money son cortes transversales (tiempo / personas / dinero) del mismo mapa que la Plaza navega.
  - **Resuelve la tautología sin inventar un nombre nuevo** ("Work" / "Today" / "Plate" eran las alternativas evaluadas — todas más débiles porque cada uno carga semántica que Hour aún no entrega: tasks, urgencia, plato del día).
- **Por qué "Difusión 2026-27"** para el project name:
  - **Describe literalmente qué es**: bucket de los 154 contactos del circuito de difusión de la temporada 2026-27 (anti-CRM vocabulary, `engagement` rows con `custom_fields.season='2026-27'`).
  - **No genérico** (no "Temporada 2026-27" que daría igual) y no específico de un show (no "Ombra 2026" porque la difusión cubre todo el repertorio MaMeMi 2026-27).
  - **Phase 0.5+** Marco puede crear projects más finos ("Ombra", "Nocturnes") dentro del workspace MaMeMi cuando emerja la necesidad — el slug `mamemi` queda como el "catch-all de difusión" y los específicos vendrán al lado.
- **Alternatives considered (rejected)**:
  - **Mantener "Rooms" lens y aceptar la tautología** — rechazado por Marco frente a la UI viva, criterio del naming gate: si una persona externa se confunde, cambia. Marco cazó la confusión en sí mismo dentro de la sesión.
  - **Eliminar la lens primaria** (solo Calendar / Contacts / Money como modos, sin un "modo default") — rechazado. La lens primaria ancla el estado de la app cuando no estás filtrando por tiempo / personas / dinero. Sin ella, la pantalla queda sin etiqueta del modo activo.
  - **Renombrar el slug del project** (`mamemi` → `difusion-2026-27`) — diferido. El display name cambia (visible al usuario); el slug no se toca para no invalidar URLs guardadas, links potencialmente compartidos, o el Master View path de Marco. `previous_slugs[]` lo cubriría si en el futuro se rename, pero por ahora no compensa el coste.
- **Mecánica del cambio aplicada**:
  - **DB**: `UPDATE project SET name='Difusión 2026-27' WHERE slug='mamemi'` vía MCP. Audit trigger captura el cambio. Slug, workspace_id, y todas las FKs intactas.
  - **Código**: `apps/web/src/lib/stores/lens.svelte.ts` — type `Lens` cambia `'rooms'` → `'plaza'`, default también. `apps/web/src/routes/h/[workspace]/+layout.svelte` — `lensOptions[0]` cambia id+label, `provideLens('plaza')`. `apps/web/tests/smoke.spec.ts` — selector + variable rename.
  - **Display name** aparece consistente: sidebar Plaza shows "Difusión 2026-27" como room name, RoomStructure (sidebar lower) shows "Difusión 2026-27" via TanStack cache, Room detail h1 shows "Difusión 2026-27". Una sola fuente, tres consumidores.
- **Supersedes**:
  - ADR-029 línea "Lens primaria: Desk → Rooms". El resto de ADR-029 (shell user-scoped, lens nav top, RoomStructure replaces Desk component, empty home state) queda firme.
- **Re-evaluate when**:
  - Si "Plaza" se confunde en testing externo con Anouk / Electrico 28 / otros — improbable porque Plaza es palabra neutra (no compite con sala/venue, no carga semántica funcional como "Desk"), pero el gate de Phase 0.4 (checkpoint visual 2 + naming gate ratificación) lo confirma.
  - Si Phase 0.5 trae task entity (D3) — entonces "Desk" como nombre podría reaparecer como lens secundaria con sentido propio (Desk-with-actions). Plaza queda como modo de navegación, Desk como modo de trabajo accionable.
- **Status**: Firm. Cambios aplicados en producción 2026-05-18.

## [2026-05-18] — ADR-029 — Shell user-scoped: multi-workspace en sidebar + lens nav top + Desk lens → Rooms

- **Decisión**: el shell de la app se reestructura en torno a un **sidebar user-scoped** (no workspace-scoped) que muestra simultáneamente todas las Houses del usuario y, debajo de cada House, sus Rooms. La **lens nav pasa del sidebar al top del main** como pills horizontales (`Rooms` · `Calendar` · `Contacts` · `Money`). La primera lens se llama **`Rooms`** (no `Desk`). Cuando una Room está seleccionada, el **sidebar lower** muestra la estructura interna de esa Room (Runs colapsables → Gigs) — esto reemplaza el componente `<Desk>` que el roadmap original preveía. El URL sigue siendo path-prefix per workspace (`/h/[workspace]/[entity]/[slug]`, ADR-022 vigente); solo cambia que el sidebar transciende el URL.
- **Context**:
  - **Trigger 2026-05-18**: Marco compartió mockups (ver chat) con multi-house en sidebar, lens nav en top, y `Rooms` en vez de `Desk` como primera lens. Su instinto cazó tres incoherencias antes de implementarlas:
    1. ADR-009 dice "Sidebar entities (bottom): flat list of Houses → Rooms" en plural — sidebar siempre fue user-scoped por diseño, pero la implementación de Phase 0.0 lo construyó workspace-scoped por la simplicidad de path-prefix (ADR-022).
    2. Roadmap Phase 0.1 introducía dos componentes con el mismo nombre `Desk`: la lens (modo de vista) y el sidebar lower (tree Runs→Gigs). Collision de naming reconocido como riesgo #14.
    3. Lens nav vertical en sidebar es una elección no convencional sin justificación de research; top horizontal es lo que hacen Linear/Notion/GitHub y match con la recomendación "Desk skeleton + Rhythm soul" de `research/product/14-ux-proposals.md`.
  - **Respaldo en research** (no opinión, evidencia):
    - **`research/profiles/99-patterns.md §5`** "The multi-tenant freelance reality": "one human, multiple organisations, each with partial visibility... **the freelancer's personal workspace is Hour's home view for them, not a sidebar. Client workspaces are 'rooms they visit'.**" Es la arquitectura fundacional, no un add-on Phase 2 (recommendation #2 del strategy review).
    - **`research/product/20-product-strategy-review.md §3` (Desk)**: "Desk metaphor good only if it becomes actionable. **A Desk without tasks, next actions, waiting items, or due work is just navigation**." Sin task entity en Phase 0 (D3 deferred), `Desk` lens promete acción que no podemos delivery. `Rooms` describe lo que se ve sin prometer comportamiento.
    - **`research/product/14-ux-proposals.md` recommendation**: "Hybrid: Desk skeleton + Rhythm soul. Base structure: dual-mode sidebar + main panel. Inside the panel: **modes/lenses logic** (Rhythm) instead of fixed tabs." Lens nav en top del main es la forma idiomática de este patrón.
    - **`architecture.md §4`**: "The tenant is called a workspace (not 'organization') because it holds both personal setups (`kind='personal'`) and team setups (`kind='team'`) — **this matches the multi-hat freelance reality**". El schema ya soporta multi-workspace per user; solo la UI no lo aprovechaba.
- **Cambios concretos**:
  1. **DB (migration `phase_0_1_multi_workspace_split` aplicada 2026-05-18)**:
     - Workspace `marco-rubiol` (kind=`personal`) **se mantiene** como House personal de Marco.
     - Nueva workspace `mamemi` (kind=`team`) creada como House del colectivo. Marco owner + playwright admin (este último para no romper el smoke test).
     - Project `mamemi` + sus 154 engagements movidos de `marco-rubiol` a `mamemi`. Los triggers `guard_immutable_workspace_id` (project + engagement) se deshabilitan temporalmente durante la migración y se vuelven a habilitar.
     - El JWT `current_workspace_id` claim sigue inyectándose pero deja de ser la primary scoping mechanism — las RLS ya son membership-based (`is_workspace_member()` + `has_permission()`), así que multi-workspace queries funcionan sin refactor RLS adicional.
  2. **API**:
     - `/api/houses` ya devolvía membership-based — ahora devuelve 2 rows para Marco.
     - `/api/rooms` ya no filtra por current_workspace_id — devuelve projects de TODAS las workspaces del user. Sin refactor de código necesario; RLS lo gestiona.
  3. **UI shell**:
     - **Lens nav** mueve del sidebar al top del main. Pills horizontales. Cuatro lenses: `Rooms` · `Calendar` · `Contacts` · `Money` (extensible).
     - **Plaza** (sidebar upper) renderiza multi-house tree: cada House es un header + lista indentada de Rooms. Single-select sigue siendo per Room (vía URL).
     - **RoomStructure** (sidebar lower, componente nuevo): visible solo cuando hay Room seleccionada. Muestra Runs colapsables → Gigs. Empty state "Select a Room to see its structure".
     - **Empty home main**: cuando lens=`Rooms` y sin Room seleccionada → "Hello, Marco. What would you like to work on?" centrado.
     - **`<Desk>` componente del roadmap original**: NO se construye. Funcionalidad absorbida por `<RoomStructure>` + `Rooms` lens.
  4. **Naming**:
     - Lens primaria: `Desk` → `Rooms`. Cambia i18n keys, copy en sidebar/top, componentes referenciantes.
     - **`Desk` como término desaparece del producto en Phase 0**. Si emerge Desk-with-actions en Phase 0.5+ (task entity D3 cuando llegue), se decide entonces si vuelve como nombre de lens o tab.
  5. **Multi-select y "All" chip**: visualmente preparados (checkboxes en Houses+Rooms del sidebar, chip "All" arriba a la derecha) pero **sin funcionalidad real en este sprint**. Wiring real con chip bar D-PRE-05 va a Phase 0.2. "All" es indicador pasivo de "no filter active" por ahora.
- **Supersede**:
  - **ADR-008** "Product vocabulary": la línea "Plus **Desk** = the primary UI lens" queda obsoleta. Las cuatro lenses Phase 0 son `Rooms` · `Calendar` · `Contacts` · `Money`. House/Room/Run/Gig mantienen significado.
  - **ADR-009** "UI architecture": el dual-mode sidebar mantiene el espíritu (Plaza + RoomStructure son el dual mode) pero la lens nav YA NO vive en sidebar — vive en top. Texto del ADR-009 "Lenses (sidebar top)" queda obsoleto; el resto (Rooms lens + Room sidebar selected = destination; otras lenses = filter) sigue válido.
  - **Roadmap Phase 0.1**: trabajo #2 (`<Desk>` componente) se reemplaza por `<RoomStructure>`. Trabajos #6 (endpoints runs/gigs) y siguientes mantienen su orden pero se construyen sobre el shell nuevo.
- **Mantiene firme**:
  - **ADR-022** path-prefix URL `/h/[workspace]/...`. El URL sigue siendo per workspace; solo el sidebar transciende.
  - **ADR-027** "Phase 0 transversal MVP". Este cambio refuerza la tesis: la estructura completa (Houses, Rooms, lenses) se ve desde el primer momento.
  - **ADR-024** slug naming. Sin cambios en slugs.
  - **Person GLOBAL** (decisión 2026-05-01). Multi-workspace sidebar refuerza la utilidad de Person global: una persona puede aparecer en engagements de Houses distintas sin duplicarse.
- **Alternatives considered (rejected)**:
  - **Subdomain per workspace** (`mamemi.hour.zerosense.studio` + `marco-rubiol.hour.zerosense.studio`): rechazado por ahora, mismas razones que en `build/archive/2026-05-url-architecture-dossier.md` (infra cost desproporcionado para 2 workspaces). Migration path queda documentado para Phase 1 si llegan vanity domains.
  - **Mantener single-workspace per URL Y per sidebar** (status quo Phase 0.0 que construí): rechazado. Contradice `99-patterns §5` directamente. Para Marco mismo (case 05+08 del perfil research) Hour sería peor que su tooling actual.
  - **Renombrar workspace `marco-rubiol` a `mamemi` + crear nuevo `marco-rubiol-personal`**: rechazado por ser destructivo sin beneficio. La opción aplicada (mantener `marco-rubiol`, crear `mamemi` separado, mover project) es menos invasiva y refleja mejor la realidad: el workspace `marco-rubiol` siempre fue Marco personal por slug, solo tenía el proyecto MaMeMi dentro por inercia.
  - **Mantener `Desk` como nombre de la lens primaria + renombrar el componente sidebar lower**: rechazado. El strategy review §3 advierte que `Desk` sin task entity es navegación vacía. Aprovechamos el momento (sin clients externos) para alinear nombre con realidad de lo que entrega.
- **Re-evaluate when**:
  - Si en checkpoint 1 (final Phase 0.1) Anouk u otros confunden alguna parte del vocabulario nuevo, especialmente "House"/"Room"/"Rooms lens".
  - Si llegamos a Phase 0.5+ con task entity (D3) y emerge utilidad para una "Desk" lens con next actions reales — re-evaluar si vuelve, y bajo qué nombre.
  - Si Phase 1 multi-workspace con N>5 workspaces hace que el sidebar plano (todas las Houses + Rooms simultáneas) sea inmanejable — entonces evaluar colapsado por defecto, búsqueda, o vanity subdomains.
- **Status**: Firm. Migration aplicada en producción 2026-05-18.

## [2026-05-18] — ADR-033 · Vocabulario UI: revertir a industria-standard + design system v0.5
- **Decisión**: UI usa vocabulario industria-standard — sidebar items se etiquetan **Projects**, primera lens se renombra **Today** (era `Plaza`, antes `Rooms`, antes `Desk`). Sections se llaman **Lines** en copy. Shows mantiene **Shows**. Schema **no** cambia (sigue con `account`/`workspace`/`project`/`section`/`show` técnicos). Componentes internos mantienen `Plaza.svelte` (sidebar upper) y el sistema de pills se llama `Desk` conceptualmente — son nombres de implementación, no aparecen en copy visible al user.
- **En paralelo**: paleta plum (`oklch(0.50 0.14 335)`) se retira como primary brand color; `--primary` se reasigna a `var(--text-color)` (cool ink). El visual editorial-sobrio del design system v0.5 (Newsreader + Inter + JetBrains Mono, surfaces warm-cream, ink cool, state colors para lifecycle, tag tones pastel, 8 accents abstractos por hash de slug) reemplaza el visual plum-anchored.
- **Context**: Marco compartió un design system completo (HTML de referencia) + captura de la vista Today. El design no usa plum en ningún sitio visible y trata el vocabulario interno como industria-standard. El timing coincide con dos gates ya planificados:
  - **Checkpoint visual 1** (2026-05-14): "1 día con datos productivos para evaluar plum trial, densidad, jerarquía". Este refresh ES ese checkpoint.
  - **Naming gate** (2026-05-14): testear vocabulario House/Room/Run/Gig vs alternativas. El design system fuerza la decisión.
- **Trade-offs**: el vocabulario nuevo pierde diferenciación de marca (cualquier SaaS dice "Projects"), pero gana cero fricción cognitiva — Marco y Anouk no tienen que traducir cuando hablan con técnicos/programadores/colaboradores. El estudio de 8 perfiles en `research/` confirmó que el vocabulario propio sólo paga cuando hay un mental model distinto que defender; House/Room/Run/Gig no lo defendía, sólo redecoraba.
- **Cambios concretos en este sprint**:
  1. `apps/web/src/styles/tokens.css` — reescrito. Mantiene 3 categorías (philosophy.md). Surfaces+ink+state+accents+tag-tones del design system. Plum eliminado. Fuentes Newsreader/Inter/JetBrains Mono.
  2. `apps/web/src/app.html` — Google Fonts (Newsreader+Inter+JetBrains Mono) con preconnect+display=swap. Theme-color a `#f7f5ef`.
  3. `apps/web/src/lib/utils/accent.ts` — helper `accentIndex/accentVar/accentStyle` para mapping `slug → --accent-N` por hash FNV-1a determinístico.
  4. `apps/web/src/lib/stores/lens.svelte.ts` — `Lens` enum: `plaza` → `today`. Default `today`.
  5. `apps/web/src/routes/h/[workspace]/+layout.svelte` — `lensOptions` label `Plaza` → `Today`. Sidebar `label="Houses and rooms"` → `label="Projects"`.
  6. `apps/web/src/lib/components/Plaza.svelte` — copy: aria-label, empty/error states migran a "projects".
  7. Pendientes en Phase C-E del plan: nuevos primitivos (Pill/FilterChip/TagChip/RoleChip/StateBadge/Kbd), repaint shell (Phase D), vista Today (Phase E).
- **Supersede**:
  - **ADR-008** "Product vocabulary": House/Room/Run/Gig/Desk como vocabulario de UI queda obsoleto. Schema technical names sobreviven internamente.
  - **ADR-030** "Plaza lens": el rename `Rooms` → `Plaza` queda obsoleto. La lens ahora es `Today`. El componente `Plaza.svelte` mantiene su nombre interno por continuidad — coincidencia conceptual: la plaza es tu mapa de trabajo, today es el modo de trabajarlo.
  - **Paleta plum** (decisión 2026-05-01): retirada. Marcada en su momento como "provisional, re-evaluar checkpoint visual 1". Re-evaluación negativa.
- **Mantiene firme**:
  - **ADR-022** path-prefix URL. Las rutas `/h/[workspace]/room/[slug]/` se mantienen sin rename inmediato — coste 30 min con 301 redirect, se ejecuta cuando un user externo lo note (Phase 0.9+).
  - **ADR-029** shell user-scoped + lens nav top. Estructura intacta.
  - **ADR-031** schema rename `line` → `section` con kind enum 10 valores. Sin cambios.
  - **ADR-032** account layer above workspace. Sin cambios.
- **Asunción Phase 0**: la sidebar lista WORKSPACES (no schema `project`s). Hoy renderiza 2 reales (`marco-rubiol`, `mamemi`); los 5 items que muestra el design HTML son mockup conceptual para cuando el usuario crezca. La decisión "project schema como agrupación visible separada" se difiere hasta que Marco cree el primer schema `project` distinto del workspace homónimo.
- **Re-evaluate when**:
  - Si un cliente externo (Phase 1) pide vocabulario propio del sector — re-evaluar branding (no schema).
  - Si la vista Today con datos productivos resulta plana o sobre-densa tras 1 día de uso — ajustar typescale o density mode (cozy → spacious).
  - Si Marco crea primer schema `project` distinto del workspace homónimo y necesita representación visual separada — decidir entonces shape de sidebar (aplanar cross-workspace vs anidar).
- **Status**: Firm. Phase A+B aplicadas 2026-05-18. Phase C-E pendientes (~2-3 días).

## [2026-05-19] — ADR-039 · Keep `/h/` URL prefix (re-evaluated decision)
- **Decisión**: Mantener el prefix `/h/` en todas las URLs autenticadas del app (`/h/`, `/h/[ws]/`, `/h/[ws]/project/[slug]/`, etc.). Decisión revisitada al refactorizar el shell upstairs (ADR-038 sidebar filter system requería mover shell de `/h/[workspace]/+layout` a `/h/+layout`).
- **Context**: Durante la sesión 2026-05-19 mañana, surgió el problema de ambigüedad: `/h/[ws]/` significaba a la vez "browsing context" y "1 workspace selected". El refactor shell-up resolvía esa ambigüedad (`/h/` = empty selection, `/h/[ws]/` = workspace selected). Surgió la pregunta lateral: ¿aprovechamos para dropear el prefix `/h/` entero, ya que es vestigial desde que ADR-033 mató "House" como vocab?
- **Alternatives considered (rejected)**:
  - **Drop prefix entero** (URLs `/[ws]/`, `/[ws]/project/[slug]/`): rechazado. La subdomain `hour.zerosense.studio` ya namespacea el app, pero el dominio es provisional (brand decision deferred to Phase 1). Mantener `/h/` deja `/` libre para Phase 1 marketing/landing/docs/billing sin colisión.
  - **Rename prefix** (`/app/`, `/me/`, `/now/`): rechazado. `/app/` es SaaS-generic sin Hour-identity. `/me/` poético pero English-only (no traduce limpio a "mí" en URL). `/now/` ambiguo. Cambiar la letra sin cambiar el concept es churn cosmético.
- **Trade-offs**:
  - **Pro keep**: opcionalidad Phase 1 (`/` libre para marketing/docs/admin), separación cognitiva app/público/API, reserved-slug list queda contenida a app-level concerns en lugar de cubrir cada top-level route imaginable.
  - **Pro drop**: URLs 2 chars más cortas, subdomain ya namespacea (double-namespace), `h` es vestigial sin significado semántico.
  - Marco pushback: "no lo mantengamos por el coste del refactor, mantengámoslo si es realmente la mejor opción". Re-evaluación honesta confirma keep por opcionalidad, no por inercia.
- **Re-evaluate when**:
  - Phase 1 cierra dominio brand-pure (`hour.app`, etc.) con marketing pages reales. Con datos sobre qué rutas viven en `/`, evaluar si keep sigue siendo el mejor balance o si drop emerge como mejor opción.
  - Si el reserved-slug list (`apps/web/src/lib/reserved-slugs.ts`) empieza a explotar con cada nueva top-level route imaginable, replantear el modelo de namespacing.
- **Status**: Firm para Phase 0. Re-evaluate at Phase 1 brand+domain decision.

## [2026-05-19] — ADR-038 · Sidebar como filtro multi-select (Plaza = filter, LineList = always visible)
- **Decisión**: Plaza pasa de navegación jerárquica con un proyecto activo a **filtro multi-select** sobre workspaces × projects. LineList pasa de "lines del project activo o vacío" a **siempre visible**, filtrada por la selección activa. Selección persiste en URL (canonical paths cuando colapsa a un solo entity; query params `?ws=&project=` cuando es multi) + localStorage como fallback al aterrizar en `/h/` vacío.
- **Context**: Marco pidió 2026-05-19 mañana que la sidebar refleje el modelo mental "compañía → producción → fase de trabajo" como filter chain en vez de navegación exclusiva. El detail de project sigue existiendo pero emerge como CONSECUENCIA de tener un solo project en filter, no como ruta primaria. La idea de fondo: cuando hay nada filtrado, ves TODAS las lines de trabajo accesibles ordenadas por last-used. Cuando filtras workspace A + project B (de workspace C), ves la unión de sus lines.
- **Behavior matrix LineList**:
  | Filter state | Lines mostradas |
  |---|---|
  | Vacío | Todas accesibles por RLS, sort by last_navigated_at desc |
  | 1 workspace | Lines de proyectos de ese workspace |
  | 1 project | Lines de ese project |
  | N workspaces | Union de sus proyectos |
  | N projects | Union directa |
  | Mix workspace + project orthogonal | Union (proyectos del workspace + project explícito) |
- **URL design** (vote 3A 2026-05-19):
  - Canonical cuando la selección colapsa a un entity: `/h/[ws]/`, `/h/[ws]/project/[slug]/`, `/h/[ws]/project/[slug]/line/[line]/`.
  - Query params para multi: `/h/[ctx-ws]/?ws=a,b&project=c,d` (anchored en la workspace de browsing context — `/h/?...` no existe porque el shell vive en `[workspace]/+layout`).
  - Query params toman precedencia sobre canonical path al parsear (intent explícito gana).
- **Trade-offs**:
  - **Path workspace ≠ selected workspace**. El path `/h/[ws]/` es "browsing context" (qué workspace shell renderiza), no implica que ese workspace esté seleccionado. Marco confirmó 2026-05-19 que `/h/[ws]/` sin query params = "nothing selected" (no auto-selecciona workspace).
  - **Project slug ambiguity en URL multi**: si dos workspaces tienen un project con el mismo slug, `?project=mamemi` es ambiguo. Phase 0 no tiene colisiones; namespace tipo `?project=muk-cia:mamemi` se evalúa Phase 1 si ocurre.
  - **`last_navigated_at` global, no per-user**. Phase 0 con 1-5 users del mismo workspace es suficiente. Junction table `line_visit` si Phase 1 lo pide.
- **Schema entregado** (1 column + 1 RPC + 1 index nuevo):
  - `line.last_navigated_at timestamptz` nullable, backfilled con `updated_at` para baseline order.
  - Index `line_last_navigated_idx` partial WHERE deleted_at IS NULL.
  - RPC `touch_line_visit(p_line_id uuid)` SECURITY DEFINER, valida `is_workspace_member(workspace_id)` antes de tocar.
- **App-layer entregado**:
  - `selection.svelte.ts` rewrite a multi-select (workspaces Set, projects Set, projectWorkspaceMap, contextWorkspace, hydrateFromUrl, previewUrlAfterToggle*).
  - `Plaza.svelte` workspace + project rows como `<a>` con href computado por preview. Visual `--selected` (filled + primary tint). Chevron expand/collapse independiente. `--on-path` retirado (no semantic clear en multi-select).
  - `LineList.svelte` lee SelectionStore, resuelve slugs a IDs via cached projects/workspaces queries, fetch /api/lines con project_ids + workspace_ids. Render flat list con "in <project>" subtitle cuando hay >1 project en scope. Active line highlight por URL match.
  - `/api/lines` endpoint: project_id opcional, añadidos project_ids/workspace_ids/sort by last_navigated_at desc.
  - `/api/lines/visit` endpoint (POST): proxy a RPC touch_line_visit.
  - Line detail page: `$effect` que llama al endpoint visit cuando activeLine.id cambia.
  - `/h/+page.svelte` fallback: redirect a user's primer workspace preservando query params (cobertura de direct-hits y bookmarks que aterricen en /h/).
- **Migration SQL**: `build/migrations/2026-05-19_add_line_last_navigated_at.sql`.
- **Re-evaluate when**:
  - Si emerge friction en multi-select projects con slug colisiones cross-workspace (Phase 1) → namespace `?project=ws:slug`.
  - Si tracking global de last_navigated_at genera confusión con múltiples users del mismo workspace (Phase 0.5+) → junction `line_visit (line_id, user_id, at)`.
  - Si "current_workspace_id" claim del JWT diverge de la `contextWorkspace` (browsing path) → decidir cuál wins para API queries que dependen del claim.
- **Status**: Firm. Producción 2026-05-19.

## [2026-05-19] — ADR-034 · Tabla `cast_member` a nivel project (cast canónico + override por show)
- **Decisión**: Añadir tabla `cast_member` con scope `(workspace_id, project_id, person_id, role)`. El cast canónico de una producción vive aquí. Las sustituciones puntuales por show continúan en `cast_override` (`replaces_person_id` apunta al `person.id` previamente listado en `cast_member`). Crew sigue exclusivamente en `crew_assignment` (per-show, sin equivalente canónico a nivel project — el dominio lo trata como decisión per-gig).
- **Context**: Phase 0.2 arranca con road sheet. Marco aclara el dominio operativo: en cada producción se asigna un cast base que después puede reasignarse a nivel de show concreto. Mi lectura anterior (option B = todo dentro de `crew_assignment` con `role='performer'`) ignoraba ese modelo — colapsaba cast en una entidad show-scoped cuando la planificación real es project-scoped.
- **Alternatives considered (rejected)**:
  - **B: reusar `crew_assignment role='performer'`**: rechazado. Vivir show-scoped contradice el flujo real (planificar cast una vez, no 20 veces). Reusar la tabla ahorra schema pero obliga a inferir el cast canónico a partir de N rows duplicadas — operativa y conceptualmente sucio.
  - **Unificar `cast_override` dentro de `crew_assignment`** (añadir `replaces_person_id` + `reason` a crew, dropear `cast_override`): rechazado para Phase 0. Mezcla dos modelos (canónico project-scoped + override show-scoped) en una sola tabla. Si emerge la necesidad, se evalúa en Phase 0.5.
  - **Defer cast_member a Phase 0.5**: rechazado. El roadmap arranca road sheet AHORA con datos demo; sin tabla canónica la UI tendría que decidir entre falsear con `workspace_membership` o con N filas duplicadas en `crew_assignment`. Construirlo después de cargar datos cuesta migración; construirlo ahora con producción casi vacía cuesta una tabla.
- **Trade-offs**:
  - **Asimetría intencional cast (project-scoped) vs crew (show-scoped)**. El dominio la pide: cast se planifica una vez con sustituciones puntuales (los actores de la obra cambian raramente), crew se decide por show porque cambia con frecuencia (técnicos freelance distintos por ciudad). Documentado en COMMENT de tabla.
  - **`cast_override` queda como su propia tabla**. La duplicación parcial con `crew_assignment` (estructuralmente similares) se acepta por claridad semántica. Re-evaluar Phase 0.5 si emerge fricción.
  - **`role` freetext**, no enum. Mismo criterio que `crew_assignment.role`. Vocabulario evoluciona por producción (performer/dancer/musician/narrator/co-director); cerrar enum prematuro contradice la philosophy.md "una técnica para todo el dominio".
- **Schema entregado** (1 tabla nueva, 25 tablas totales):
  - `cast_member (id, workspace_id, project_id, person_id, role, joined_at?, left_at?, notes?, created_by, created/updated/deleted_at)`.
  - 4 índices (workspace/project/person + UNIQUE `(project_id, person_id, role)` WHERE deleted_at IS NULL).
  - 3 triggers (`set_updated_at`, `guard_immutable_workspace_id`, `write_audit`) mirroring `crew_assignment`.
  - RLS FORCE + 4 policies (SELECT/INSERT/UPDATE/DELETE) usando `has_permission(project_id, 'edit:show')` — misma gate que crew/show/date. Cast es parte de la data de producción, gobernada por la misma autoridad. Si Phase 0.5 introduce `edit:cast` granular, se actualiza.
- **Migration SQL**: `build/migrations/2026-05-19_add_cast_member.sql`. Aplicada vía Supabase MCP `apply_migration` 2026-05-19. Producción: 25 tablas, 78 RLS policies.
- **Re-evaluate when**:
  - Si Phase 0.5+ con E28 emerge necesidad de `cast_member` history (mismo person actor del 2025-26 al 2026-27 con cambio de rol) — añadir columna `role_history` o segunda tabla.
  - Si `cast_override + cast_member + crew_assignment` empieza a ser difícil de razonar al renderizar road sheet — evaluar unificación parcial.
  - Si `role` freetext genera fricción cross-workspace (Phase 1) por inconsistencias entre clientes — evaluar enum por workspace o vocabulario controlado.
- **Status**: Firm. Producción 2026-05-19.

## [2026-05-19] — ADR-036 · Rename `show` → `performance` + data reorg MüK Cia/MaMeMi (naming gate sesión 2026-05-19)
- **Decisión**: Dos cambios atómicos durante la pausa de naming de 2026-05-19:
  1. **Data reorg**: workspace `mamemi` renombrado a `muk-cia` (display "MüK Cia") + project display "Difusión 2026-27" revertido a "MaMeMi" (slug `mamemi` se queda) + nueva line `difusion-2026-27` (kind=campaign) dentro de MaMeMi. Razón: "MüK Cia" es la COMPAÑÍA, "MaMeMi" es UNA producción dentro de ella. El project anterior con name "Difusión 2026-27" conflataba la campaña operativa con la pieza artística.
  2. **Schema rename**: table `show` → `performance` (afecta crew_assignment.performance_id, cast_override.performance_id, asset_version.performance_id, date.performance_id, expense.performance_id, invoice_line.performance_id, enum `performance_status`, view `performance_redacted`, helper function `project_id_of_performance`, índices, triggers, FK constraints, collab_snapshot CHECK). Adicional: column `show.show_start_at` → `performance.start_at` (las otras 4 timeslots ya son específicas, prefijo redundante).
- **Context**: durante validación visual con datos productivos (sesión 2026-05-19), Marco usa "espectáculo/show" en castellano para referirse a la pieza artística (= producción = `project` en schema), no al gig atómico (= `show` en schema). Hour schema lo llamaba `show` por convención industria-touring (música/festival). Para una herramienta cross-arts (teatro/danza/música/performance art), `performance` es universal: traduce limpio a "actuación"/"función"/"performance" en ES, "performance" en EN sin escora de género.
- **Alternatives considered (rejected)**:
  - **`gig`**: rechazado por escora música/touring. Una compañía de teatro pura sentiría que la herramienta no es para ellos.
  - **Mantener `show` schema + UI label otra cosa**: rechazado. La ambigüedad reaparece cada vez que alguien lea código, db-types, logs, audit_log. Vale el coste de migración (~2h) para limpiar.
  - **Renombrar también el permiso `'edit:show'` a `'edit:performance'`**: rechazado para Phase 0. Es un código de permiso en el closed RBAC vocab (ADR-006), almacenado como string en workspace_role.permissions + project_membership.permission_grants/revokes. Renombrar requiere UPDATE masivo + lógica de migración. Se difiere a Phase 0.9 admin UI cuando exista la pantalla para visualizar/editar permisos.
- **Trade-offs**:
  - **Doble naming overhead en esta sesión** (line→section→line + show→performance). Costo aceptable porque ambos venían del mismo naming gate vivido con UI productiva. Phase 0 es el momento de hacerlo; Phase 0.9 con clientes externos sería 10× más caro.
  - **Permission code `'edit:show'` queda inconsistente** con el nombre de la tabla. Aceptado como deuda hasta Phase 0.9 admin UI. Documentado.
- **Schema entregado**:
  - 25 tablas totales (sin cambio de conteo). Tabla `show` → `performance` (3 demo performances + esquema vacío para muk-cia preservado).
  - 78 RLS policies (sin cambio de conteo — 18 policies recreadas con references a `performance` / `performance_id` / `project_id_of_performance`).
  - 6 FK columns renombrados: crew_assignment.performance_id, cast_override.performance_id, asset_version.performance_id, date.performance_id, expense.performance_id, invoice_line.performance_id.
  - Enum `performance_status` (era `show_status`) con sus 10 valores intactos (proposed/hold/hold_1/2/3/confirmed/done/invoiced/paid/cancelled).
  - View `performance_redacted` con la misma estructura (money-gating intacto).
  - Helper functions con parámetros renombrados (`p_performance_id`).
- **Migration SQL**: `build/migrations/2026-05-19_rename_show_to_performance.sql` (schema) + `build/migrations/2026-05-19_data_rename_muk_cia.sql` (data). Ambos aplicados vía Supabase MCP. Mirror inverso disponible si necesario.
- **Código aplicación**:
  - `apps/web/src/lib/db-types.ts` — sed targeted (`show_start_at` → `start_at` first, luego `show` → `performance` global). 0 refs show, 76 refs performance.
  - `apps/web/src/routes/api/shows/` → `apps/web/src/routes/api/performances/`. Endpoint internal types `ShowItem` → `PerformanceItem`, table name string `'show'` → `'performance'`, column `show_start_at` → `start_at` en select.
  - Plaza.svelte / RoomStructure.svelte / engagements/+server.ts intactos (no referencian show schema).
- **Supersede / mantiene**:
  - ADR-008 "Product vocabulary": el item House/Room/Run/Gig sigue obsoleto desde ADR-033. Performance se añade al vocabulario interno (no UI-facing aún).
- **Re-evaluate when**:
  - Si Phase 0.9 admin UI lo pide, renombrar permission code `'edit:show'` a `'edit:performance'` para consistencia visual.
  - Si emerge un cliente Phase 1 con vocabulario propio (ej. "función" en lugar de "performance"), evaluar UI label customizable por workspace (no schema).
- **Status**: Firm. Producción 2026-05-19.

## [2026-05-19] — ADR-037 · Cleanup ADR-008 vocab holdovers (room/gig/house) — align UI/URL/code with schema
- **Decisión**: Eliminar las últimas referencias al vocabulario ADR-008 (House/Room/Run/Gig) en UI, URL, endpoints y componentes internos. Schema ya no usa esos nombres desde hace tiempo; quedaba inconsistencia visible cada vez que alguien leía URLs, código, o nombres de componentes.
- **Cambios concretos**:
  - **URL**: `/h/[workspace]/room/[slug]/` → `/h/[workspace]/project/[slug]/`; `/h/[workspace]/gig/[slug]/` → `/h/[workspace]/performance/[slug]/`. 301 redirects en `hooks.server.ts` para bookmarks/links viejos (eliminable en Phase 0.2 cuando todas las refs hayan migrado).
  - **Endpoints**: `/api/rooms` → `/api/projects`; `/api/houses` → `/api/workspaces`. 301 redirects en `hooks.server.ts` (fetch los sigue transparentemente).
  - **Componente**: `RoomStructure.svelte` → `LineList.svelte` (nombre refleja qué hace: lista lines del project activo).
  - **Tipos internos**: `type House` → `type Workspace`, `type Room` → `type Project`, `HouseLite` → `WorkspaceLite`, `RoomItem` → `ProjectItem`, `HouseItem` → `WorkspaceItem`.
  - **Variables**: `houses` → `workspaces`, `rooms` → `projects`, `fetchRooms` → `fetchProjects`, `fetchHouses` → `fetchWorkspaces`, `housesQuery` → `workspacesQuery`, `roomsQuery` → `projectsQuery`, `activeRoomSlug` → `activeProjectSlug`, `firstRoomSlug` → `firstProjectSlug`, `activeRooms` → `activeProjects` field, `plaza__house-*` CSS classes → `plaza__workspace-*`.
  - **Smoke test**: URL `/h/mamemi/room/mamemi` → `/h/muk-cia/project/mamemi`.
- **Context**: Marco solicitó audit de naming durante sesión 2026-05-19 ("RoomStructure ahora mismo me está causando problemas de comprensión"). 5 desfases identificados en la tabla schema ↔ UI ↔ URL ↔ código: URL legacy room/gig, endpoint legacy houses/rooms, componente legacy RoomStructure, tipos internos House/Room. Phase 0 sin usuarios externos = momento ideal para limpiar antes que escale a semanas.
- **Trade-offs**:
  - **Settings page de Marco (uncommitted) usa los nombres viejos**. 301 redirects en hooks.server.ts hacen que siga funcionando sin tocar su archivo. Cuando Marco actualice settings, podemos eliminar los redirects.
  - **Historial git pierde la trazabilidad directa de "este archivo era RoomStructure"**. `git mv` preserva el rename como evento, pero `git log --follow` puede tener heuristics imprecisas con renames grandes. Aceptado.
- **No tocado en este pase** (deferido):
  - Permission code string `'edit:show'` (ADR-006 closed vocab) — deferido a Phase 0.9 admin UI.
  - Route segments `/engagement/`, `/person/` — ya consistentes con schema, no necesitan rename.
- **Migration**: solo código + URL hooks. Sin schema migration (cero cambios DB).
- **Verificación**: `pnpm check` 1276 files, 0 errors, 0 warnings.
- **Re-evaluate when**: si Phase 0.9 admin UI lo pide, eliminar los 301 redirects en hooks.server.ts (todas las refs migradas para entonces).
- **Status**: Firm. Producción 2026-05-19.

## [2026-05-19] — ADR-035 · Revert `section` → `line` (naming gate vivido con UI productiva supersede ADR-031)
- **Decisión**: Revertir el rename `line → section` aplicado el 2026-05-18 (ADR-031). El nivel intermedio entre Project y Show vuelve a llamarse `line` en schema (`line`, `line_id`, `line_kind`, `line_status`) y en UI ("Lines"). Los 4 enum values añadidos por ADR-031 (creation, campaign, comms, misc) se conservan dentro de `line_kind` — siguen siendo válidos para Hour cross-arts. El enum queda con 10 valores: tour, season, phase, circuit, residency, other, creation, campaign, comms, misc.
- **Context**: ADR-031 razonaba que "line" era industry slang exclusivo de touring y que kinds no-touring (creation/campaign/comms/misc) chirreaban semánticamente. 2026-05-19, con la demo data viva en la UI ("LINES" header en sidebar lower) y el contexto castellano de Marco, el chequeo real produjo la lectura inversa: **"línea de trabajo" funciona perfectamente para los 10 kinds** — tour 2026, residencia, nueva creación, campaña de difusión, comms. `line` es polisémico en castellano (línea de trabajo, línea de producción) y en inglés (line of work, production line, comms line), no exclusivo del touring. El naming gate del live-UI gana sobre el razonamiento abstracto de hace 24 horas.
- **Alternatives considered (rejected)**:
  - **Mantener `section` schema + revertir solo UI label** (separation ADR-008 style): rechazado por inconsistencia permanente. La UI lleva `line`, dev tools y db-types llevan `section` — fricción para cualquiera leyendo el código + Marco cuando vuelva a tocar schema. Coste de revertir ambos (~1h) menor que coste de vivir con la inconsistencia durante meses.
  - **Mantener `section` schema y aceptar que "Lines" UI fue un atajo**: rechazado por la misma razón. Si vamos con `line` en UI, schema debe seguir.
  - **Quitar los 4 enum values nuevos** (creation, campaign, comms, misc): rechazado. La cobertura cross-arts es buena y compatible con el rename. Los 4 valores entran en `line_kind` sin problema.
- **Trade-offs**:
  - **Doble migración registrada en historial** (ADR-031 add + ADR-035 revert). Costo cosmético; gana claridad: el naming gate funcionó como esperado (planificar, probar live, decidir). El historial muestra el proceso de validación, no un error a esconder.
  - **`line` polisémico en castellano** puede confundir si Marco trabaja con clientes anglo (UK, IE) donde "line" tiene mayor carga touring. Re-evaluable en Phase 1 si emergen clientes anglófonos.
- **Schema entregado**:
  - 25 tablas totales (sin cambio de conteo). Tabla `section` → `line` (data intacta, demo line "Gira otoño 2026" preservada).
  - 78 RLS policies (sin cambio de conteo — 10 policies recreadas con nombres line_*).
  - Enum `line_kind` con 10 valores (heredados del rename + 4 nuevos preservados).
- **Migration SQL**: `build/migrations/2026-05-19_revert_section_to_line.sql`. Aplicada vía Supabase MCP `apply_migration` 2026-05-19 (name: `revert_section_to_line`). Mirror inverso de `2026-05-18_rename_line_to_section.sql`.
- **Código aplicación**:
  - `apps/web/src/lib/db-types.ts` — `sed 's/section/line/g'` (36 → 0 refs section). Verificado con `pnpm check` 0/0 post-cambio.
  - `apps/web/src/routes/api/sections/` renombrado a `apps/web/src/routes/api/lines/`. Endpoint, type `SectionItem` → `LineItem`, query a tabla `'line'`.
  - `apps/web/src/lib/components/RoomStructure.svelte` — queryKey `['sections', ...]` → `['lines', ...]`, `fetchSections` → `fetchLines`, type `Section` → `Line`, URL `/api/sections` → `/api/lines`, comentarios actualizados.
- **Supersede**: ADR-031 marcado como superseded por este ADR. ADR-005 (definición original de line) vuelve a aplicar plenamente.
- **Re-evaluate when**: Si Phase 1 trae clientes anglófonos donde "line" tiene mayor carga touring específica y los kinds no-touring (creation/campaign) generan confusión real. Probable resolución entonces: mantener `line` schema + UI label per-workspace customizable.
- **Status**: Firm. Producción 2026-05-19.


## [2026-07-01] — ADR-040 · Adelantar el write path mínimo de engagement (status + next action) de Phase 0.5 a ahora
- **Decisión**: Construir ya el primer write path de la app — edición inline de `engagement.status` (menú sobre el badge) y de `next_action_at` + `next_action_note` (dialog) en `/booking`, con `PATCH /api/engagements/:id` detrás. Optimistic update con rollback + toast de error (el error→recovery loop que el roadmap exigía antes de cualquier PATCH, riesgo #5). El roadmap tenía "inline status change + PATCH" en Phase 0.5 item 3; se adelanta como excepción puntual, no como reordenación de fases.
- **Context**: Check-in estratégico 2026-07-01 tras ~6 semanas de pausa (última sesión de código 2026-05-19). Diagnóstico: Hour estaba construido pero no usado — la app era read-only y la difusión 2026-27 real (154 engagements cargados, su caso piloto) avanzaba fuera de Hour (email/notas). El pago de todo el trabajo transversal llegaba en Phase 0.2, pero sin escritura Hour no podía absorber ni una sola respuesta de programador. Riesgo identificado: herramienta interna construida para una temporada que le pasa por delante. El propio `_flux.md` (2026-05-18, TAM levers) dejaba la puerta abierta: "el roadmap difiere tasks a Phase 0.5+, Marco no está cerrado a adelantarlas si emerge fricción real".
- **Alternatives considered (rejected)**:
  - **Seguir el roadmap y arrancar Phase 0.2 (Calendar + road sheet colaborativo)**: rechazado como primer paso. ~45h focused antes de que Hour acepte una sola escritura; la difusión sigue fuera de la app todo ese tiempo.
  - **Full task entity (D3) adelantada**: rechazado — mucho más scope (entidad nueva, protocolos), y lo que la difusión necesita hoy es actualizar la conversación, no gestionar tareas.
  - **Write queue offline completo (roadmap 0.1 #9) en el mismo pase**: rechazado — los primitivos IndexedDB existen (`$lib/offline/db.ts`) pero el replay engine + conflict UI es Phase 0.2+ scope. El write path es online-only con rollback claro; deuda explícita.
- **Entregado**:
  - `pgPatch` en `$lib/supabase.ts` (mismo patrón que `pgGet`, `Prefer: return=representation`, 0 filas = not-found/RLS-denied indistinguible).
  - `$lib/engagement.ts` — vocabulario de status (labels + badge classes, antes duplicado en booking + RelationshipStub) + `EngagementPatchSchema` (Valibot whitelist: status/next_action_at/next_action_note; columnas RLS-sensibles no pueden colarse) + `EngagementItem`/`ENGAGEMENT_SELECT` compartidos por GET y PATCH.
  - `PATCH /api/engagements/[id]` — Bearer JWT, uuid check, whitelist, `deleted_at=is.null`, RLS (`has_permission(project_id,'edit:engagement')`) decide; respuesta = row + embeds (misma forma que la lista).
  - `/booking`: badge de status → trigger de `Menu` con los 7 estados; celda next action → dialog (Input date + textarea nota); `createMutation` con onMutate/onError/onSuccess/onSettled (snapshot + rollback + `addToast` danger + invalidate). **Eliminado el TEMP VISUAL MOCK que llevaba en producción desde Phase 0.1** — las primeras 7 filas de la lista real mostraban estados falsos ("Remove before deploy" nunca ejecutado).
  - `<Toast />` montado app-global en el layout raíz (antes solo existía en Playground). `Input` acepta `type="date"`.
  - Tests: 10 unit (schema whitelist + vocabulario), suite RLS `engagement-write.test.ts` (anon deny, unknown-id, no-op write real, soft-delete), e2e `engagement-write.spec.ts` (status round-trip + next action con restore exacto vía API). Las suites autenticadas skip sin `.env.test` (perdido en el recovery 2026-06-04 — recrear per runbook).
- **Verificación**: `pnpm check` 1290 files 0/0 · 24 unit tests verdes · build limpio · superficie de validación ejercida en dev (401/400 invalid_id/400 invalid_body/400 empty_patch/whitelist/401 PostgREST mapping) · sonda de sintaxis PATCH+embed contra PostgREST prod con anon key (200, 0 filas — forma válida, RLS deny correcto).
- **Trade-offs**: escrituras online-only (sin queue offline — deuda explícita a Phase 0.2+); `/booking` sigue siendo la superficie legacy fuera del shell `/h/` (la Contacts lens de Phase 0.3 la sustituirá y hereda este write path); un write test real bumpea `updated_at` + añade filas de audit_log (coste aceptado de testear escrituras de verdad).
- **Re-evaluate when**: al construir la Contacts lens (Phase 0.3) — el editor inline migra allí; y al llegar el write queue offline (Phase 0.2+) — la mutación ya está centralizada en un solo `createMutation`, el enqueue se inserta en `mutationFn`.
- **Status**: Firm. Producción 2026-07-01.

## [2026-07-02] — ADR-041 · Phase 0.2 read surface: Calendar lens + Performance detail + Road sheet read-only con matriz de roles provisional
- **Decisión**: Construir la superficie de LECTURA de Phase 0.2 completa — Calendar lens (`/h/[ws]/calendar`), Performance detail real (cierra #3+#5 de Phase 0.1: ProductionStub + schedule dual-timezone + team/dates/programmer/assets), y el road sheet como proyección role-filtered en `/h/[ws]/performance/[slug]/roadsheet` — dejando explícitamente FUERA la capa colaborativa (CRDT y-partyserver, Realtime, presence, chip bar/multi-select, link público firmado, e2e collab). Razón del corte: la capa colaborativa exige dos clientes autenticados vivos para verificarse honestamente y no hay credenciales de test en esta máquina (deuda `.env.test`); shippear CRDT sin verificar viola "verify before declaring done".
- **Matriz de roles del road sheet (la parte decisión-de-producto, PROVISIONAL hasta vivirla)**: ADR-023 dejó el mapping "finalized at implementation". Primera implementación en `$lib/roadsheet.ts § ROLE_SECTIONS`, filtrado SERVER-SIDE (las secciones ocultas nunca salen del servidor; un futuro link público D6 reutiliza el endpoint con rol fijado):
  - **full** (operador): todo.
  - **venue**: schedule, venue, technical, cast, crew (nombres+roles, sin contactos personales). SIN logistics — mezcla datos venue-facing (parking, freight) con internos de compañía (hotel, viajes) en un solo jsonb; hasta que las shapes se separen, conservador: no se le da.
  - **performer**: schedule, venue, logistics, hospitality, cast, crew (sin contactos personales).
  - **tech_manager**: schedule, venue, logistics, technical, cast, crew CON contactos, assets (solo metadata — las URLs son R2 keys sin serving público en Phase 0).
  - **Money NUNCA en un road sheet**, ningún rol — el dinero vive en la Money lens tras `read:money`. El bundle de detalle tampoco lleva fee: select explícito sin `fee_amount/fee_currency` (la puerta de dinero del read path es la view `performance_redacted`, no la saltamos por la tabla base).
- **Calendar lens**: dos fuentes (`performance.performed_at` día-nivel + `date.starts_at` timestamptz bucketed al día del viewer; all-day conserva su fecha). Filtro = selección del sidebar (ADR-038, mismo contrato que LineList: vacío = todo lo RLS-accesible; el segmento [ws] de la URL es browsing context, NO filtro — ADR-039; revisado y ratificado en review 2026-07-02). Selección sin resolver (proyecto parked, caches cargando) → feed deshabilitado, nunca fetch unfiltered silencioso. Ventana de dates ±1 día por el desfase UTC/viewer-tz en los bordes del grid. Pills del shell navegan (Today/Calendar); contacts/money siguen state-only hasta Phase 0.3; sync URL→lens con `untrack` para no matar las pills state-only.
- **Infra arreglada por el camino**:
  - **Leak de seguridad en producción encontrado y con fix preparado**: `performance_redacted` perdió `security_invoker=true` al recrearse en los renames del 2026-05-19 — anon leía TODAS las filas de la view (verificado live 2026-07-02; expuesto: solo datos demo, MaMeMi no tiene performances aún). Migración lista en `build/migrations/2026-07-02_fix_performance_redacted_security_invoker.sql` (ALTER VIEW + REVOKE anon) — **pendiente de aplicar en el SQL editor** (sin credenciales DB en esta máquina). Test canario `tests/rls/redacted-view.test.ts` la fija para siempre.
  - **Drift del rename en la infra collab**: `apps/collab` + `do/auth.ts` seguían hardcodeados a la tabla `show` (muerta desde ADR-036) — el DO no habría podido ni autorizar ni persistir snapshots de performances. Renombrado a `performance` (mecánico, typechecked; verificación live cuando el CRDT se wire en la siguiente sesión de 0.2).
  - Compartidos nuevos por filosofía (revisión adversarial 22 hallazgos confirmados, todos aplicados): `$lib/api.ts` (fetchJSON+clearAuthAndBounce — el anti-patrón nombrado; las 4 copias pre-existentes migran al tocarlas), `ScheduleTable.svelte`, `hasJsonContent` en JsonKV, `dayLabel` en datetime, contrato `:where([data-tone])` generalizado en base.css (era exclusivo de .state-badge; el comentario ya decía "used in calendar dots"), `toStore()` de Svelte en vez del puente writable+$effect artesanal.
- **Limitación conocida (no bug, decisión pendiente)**: `can_see_person` solo muestra persons con engagement compartido o creadas por el caller — un member sin esas condiciones ve '—' en cast/crew del road sheet. Probable evolución: "person visible si aparece en cast/crew de una performance que puedes leer". Anotado en `_notes/_flux.md`; decisión para cuando Anouk entre.
- **Re-evaluate when**: (1) la matriz de roles, tras la primera gira real con road sheets compartidos; (2) el corte CRDT, en cuanto exista `.env.test` (los 7 smoke checks de 2026-05-09 siguen siendo el plan, con DO names `performance:<id>`); (3) logistics/hospitality/technical jsonb shapes cuando se separen venue-facing vs internal.
- **Status**: Firm. Producción 2026-07-02.

## [2026-07-02] — ADR-042 · Notas colaborativas en vivo (CRDT) — Phase 0.2 completada
- **Decisión**: `performance.notes` y `project.notes` son campos colaborativos en vivo vía Yjs (ADR-025/D-PRE-07), editables desde las páginas de detalle con el componente `YNotes.svelte`. Verificado en producción con dos clientes reales (e2e `tests/collab.spec.ts` contra `hour.zerosense.studio`): convergencia bidireccional, presencia ("N here" + marco resaltado cuando otro edita, P10 simplificada), restore tras reload, snapshot persistido en `collab_snapshot` y **write-back de la columna `notes`** para que las superficies no-colaborativas (road sheet, endpoint de detalle) lean contenido actual. Con esto los 7 smoke checks del plan 2026-05-09 quedan verificados y **Phase 0.2 completa** (diferidos explícitos: link público firmado D6, cursor posicional 0.5, Realtime para campos estructurados cuando haya writes estructurados que sincronizar).
- **Arquitectura**:
  - Cliente: `YNotes.svelte` — Y.Doc + `YProvider` de y-partyserver (gotcha: con `prefix`, el path debe llevar el id; la room solo nombra el BroadcastChannel) + espejo `y-indexeddb` + binding textarea por diff prefijo/sufijo común. Params como función → el JWT se refresca en cada reconexión.
  - Gate de escritura en el upgrade: `authorizeCollab` ahora exige `has_permission(project_id, 'edit:show')` (performance) / `'edit:project_meta'` (project) además de membership — una conexión Yjs es un canal de ESCRITURA.
  - DO: seed desde la columna `notes` en el primer load (migración de texto pre-collab, sin pérdida), write-back best-effort tras cada snapshot, y self-heal del `workspace_id` en onSave.
- **Dos bugs de raíz encontrados y arreglados** (la razón de que el scaffold del 2026-05-09 nunca sincronizara de verdad — su "verificación" solo vio el handshake):
  1. **workerd entrega frames binarios como `Blob`** (default WHATWG en compatibility dates recientes) y y-partyserver 2.2.0 solo entiende ArrayBuffer/TypedArray → decodificaba un buffer vacío ("Unexpected end of array") y descartaba TODOS los mensajes. Fix: normalización Blob→ArrayBuffer en `onMessage` del DO. Candidato a upstream issue en y-partyserver.
  2. **El `SUPABASE_SECRET_KEY` almacenado no era una service key válida** (configurado 09-05, jamás validado — 200 + cero filas en una fila existente = rol degradado a anon). Marco lo re-emitió desde el dashboard (`sb_secret_...`). Además: `Authorization: Bearer sb_secret_` degrada el rol en el gateway — la persistencia autentica solo con `apikey`.
- **Re-evaluate when**: (1) upstream fix del Blob en y-partyserver → quitar el override; (2) al construir el road sheet editable completo (los jsonb siguen siendo last-write-wins vía PATCH, no CRDT — correcto per ADR-025 scope); (3) D6 link público reutiliza el endpoint roadsheet con rol fijado.
- **Status**: Firm. Producción 2026-07-02, verificado con e2e en vivo.

## [2026-07-02] — ADR-043 · Write path de performances: crear desde el calendario, editar status + schedule en el detalle
- **Decisión**: Adelantar el write path de performances (Phase 0.5 "cuando Marco confirme la primera fecha" — la difusión 2026-27 lo acerca): crear gigs desde la Calendar lens (botón "New performance" + "+" por día → dialog: project, fecha, venue, city, status) y editar en el detalle (status vía menú; performed_at + 5 timeslots + trío venue vía dialog "Edit details"). Fee y notes quedan fuera a propósito (edit:money/Money lens y el doc colaborativo ADR-042 son sus dueños).
- **RPC `create_performance`** (SECURITY DEFINER, patrón create_project/create_line): los INSERT directos son claim-bound (`workspace_id = current_workspace_id()`) y denegarían crear gigs en cualquier workspace que no sea la primera membership del caller — el RPC deriva el workspace del project, gatea con `has_permission(project_id, 'edit:show')`, valida que engagement/line pertenecen al project, y genera slug `slugify(venue|city|'gig')-YYYY-MM-DD` con sufijo numérico en colisión (ADR-002 permite holds coexistentes en el mismo slot). Migración `2026-07-02_create_performance_rpc.sql`, aplicada vía MCP.
- **Endpoints**: `POST /api/performances` (Valibot whitelist → RPC) y `PATCH /api/performances/:key` (status/performed_at/timeslots/venue-trío/links; los slug keys resuelven a id primero — las mutaciones PostgREST no filtran a través de joins). El CHECK de orden de timeslots es de pares ADYACENTES null-safe (schedules parciales legales) — violación mapeada a 400 con hint.
- **Semántica de tiempos**: datetime-local en la zona del VIEWER (helpers isoToLocalInput/localInputToIso), display dual-timezone D-PRE-10. Caveat documentado en el dialog; la zona del venue llegará con la entidad venue enlazada.
- **Review adversarial (parcial — un finder colgó y se paró el workflow; hallazgos del completado verificados a mano)**: (1) **[major] el PATCH permitía relinkear engagement_id/line_id cross-project/workspace** — el invariante del RPC no se re-aplicaba en update y las FKs no llevan scope; guard añadido en el handler (EXISTS del project). (2) **[vivo] `REVOKE FROM anon` era inefectivo** — el grant EXECUTE de PUBLIC por defecto seguía (verificado en proacl); corregido en vivo con el patrón de los hermanos (`REVOKE ALL FROM PUBLIC, anon, service_role; GRANT TO authenticated`, migración `fix_create_performance_grants`). (3) El mapeo de errores por substring del body podía false-positive con texto influido por el usuario — ahora `PostgrestError.code` parsea el JSON.
- **Verificación**: typecheck 0/0 · unit (schemas: whitelist, fechas imposibles, fee/notes nunca pasan) · e2e 2/2 local (crear desde calendario → detalle → status → schedule → persistencia + violación adyacente → 400) · 5/5 suite completa local.
- **Re-evaluate when**: entidad venue enlazable (el trío denormalizado pasa a ser fallback), delete/cancel flow (hoy `cancelled` es un status, no hay soft-delete desde UI), y el composite FK `(id, project_id)` como guard DB-side del relink si aparece otro caller.
- **Status**: Firm. Producción 2026-07-02.

## [2026-07-02] — ADR-044 · Contacts lens v1 — la difusión entra al shell
- **Decisión**: Primera pieza de Phase 0.3: la Contacts lens en `/h/[ws]/contacts` sustituye a `/booking` como superficie canónica de difusión. Lista de engagements filtrada por la selección del sidebar (ADR-038, unión; vacío = todo lo RLS-accesible), búsqueda free-text sobre persona/organización (debounced 300ms), filtro de status, y los editores inline de ADR-040 (status + next action) — todo dentro del shell con Plaza/LineList como filtro vivo. `/booking` queda como wrapper thin del mismo componente (bookmarks + memoria muscular), marcado legacy.
- **Cómo**: `GET /api/engagements` generalizado (project_slug ahora opcional sin default `mamemi`; + `project_ids`/`workspace_ids` unión OR + `q` con `person!inner` y `person.or=(full_name.ilike,organization_name.ilike)` — sintaxis sondada contra PostgREST antes de escribirla; el input de búsqueda se sanea de metacaracteres de patrón/lógica). Tabla + editores extraídos a `EngagementTable.svelte` (una implementación, dos consumidores). Tercera aparición del resolver selección→ids → extraído a `$lib/selection-filter.ts` (puro) y el calendario refactorizado sobre él. Shell: lenses routed generalizadas (`ROUTED_LENSES` calendar+contacts; Money sigue state-only hasta su página), sync URL→lens con untrack, `contacts` en el neutralMatch del parser de selección.
- **Alcance consciente v1**: sin detail panel de persona (la página person/[slug] sigue placeholder), sin filtros House/Room dedicados (el sidebar ES ese filtro), mobile = scroll horizontal de tabla (el mobile-first real de Contacts va con el pase 0.3/0.4). ILIKE directo Phase 0 (FT search a ~1000 entidades, roadmap).
- **Verificación**: typecheck 0/0/0 · build limpio · smoke ampliado (lens carga los 154 dentro del shell, búsqueda sin resultados → "No results" → clear → filas de nuevo, pills Contacts/Today navegan) · 5/5 e2e local.
- **Re-evaluate when**: Phase 0.3 completa (Money lens + person detail + tabs) — y si `/booking` ya no se usa tras unas semanas, eliminar el wrapper.
- **Status**: Firm. Producción 2026-07-02.

## [2026-07-02] — ADR-045 · Person detail — la ficha de contacto con notas
- **Decisión**: La página `/h/[ws]/person/[slug]` deja de ser placeholder: ficha completa del contacto — datos (mailto/tel/web), engagements cross-project con status y next action, **notas workspace-scoped con composer** (visibilidad workspace/private), y apariciones en cast/crew. Los nombres en la tabla de engagements (Contacts lens + /booking) enlazan a la ficha. Person es GLOBAL (sin workspace, vocabulario anti-CRM "person (global, shared)"); la nota se crea en el workspace del contexto de navegación.
- **RPCs**: `create_person_note` (el INSERT directo es claim-bound — cuarto caso del patrón; membership check explícito, visibility default workspace) y `delete_person_note` (author-scoped soft-delete). Endpoints: `GET /api/persons/:key` (uuid o slug global; person + engagements + notes + crew + cast en paralelo, RLS decide todo) y `POST /api/persons/:key/notes`.
- **Hallazgo RLS anotado para ojos frescos** (`_flux.md`): con el mismo autor y la misma policy UPDATE, `SET body=body` pasa pero `SET deleted_at=now()` viola RLS (reproducido en SQL puro con impersonación). El soft-delete cliente-directo está minado en toda la DB — los write paths actuales no lo usan, pero cualquier futuro delete vía PATCH lo pisará. Mientras: soft-deletes por RPC.
- **Verificación**: typecheck 0/0/0 · build · e2e nuevo (contacts → ficha → añadir nota → persiste → cleanup por RPC, self-cleaning) · suite completa 6/6 local + RLS 17/17.
- **Re-evaluate when**: botón de borrar nota en UI (el RPC ya existe), edición de datos de contacto (person es compartida cross-workspace — decisión de ownership pendiente), y el detalle de engagement enlazado desde la ficha.
- **Status**: Firm. Producción 2026-07-02.

## [2026-07-02] — ADR-046 · Money lens — las 4 lenses vivas
- **Decisión**: Money lens en `/h/[ws]/money`, cerrando el set de 4 (Today · Calendar · Contacts · Money — el system-completeness gate de Phase 0.3 ya tiene qué evaluar). Dos secciones: **Fees** (performances vía `performance_redacted` — LA puerta de dinero: fees NULL sin `read:money`, invoker semantics — con totales por bucket pipeline/invoiced/paid sobre lo listado y **editor de fee** por fila) e **Invoices** (read-only, RLS `read:money`; creación en Phase 0.5 — hoy 0 filas, empty state honesto). Filtro = selección del sidebar, como toda lens.
- **El fee se edita AQUÍ y solo aquí**: ADR-043 excluyó el fee del write path de performance a propósito; sin esto la lens nacía muerta (no había NINGÚN camino para poner un fee). `PATCH /api/money/performances/:id` toca solo `fee_amount/fee_currency`; el trigger `guard_show_fee_columns` exige `edit:money` (42501→403) encima del RLS `edit:show`.
- **View ampliada**: `performance_redacted` + columna `slug` (para enlazar al detalle; las views solo aceptan columnas al final) — recreada CON `security_invoker` + revoke anon reafirmados (lección del incidente del 19-05: nunca recrear esta view sin ellos; verificado anon → 401 tras aplicar).
- **Gotcha Svelte cazado por el e2e**: `Input type=number` con bind entrega number, no string — `.trim()` directo revienta y el save muere en silencio. Normalizar con `String(x ?? '')`.
- **Verificación**: typecheck 0/0/0 · build · e2e fee round-trip self-cleaning (set 1.234,56 → persiste → clear) · smoke con las 4 lenses navegadas · suite 7/7 local.
- **Re-evaluate when**: invoice creation (Phase 0.5) — la lens ya tiene el esqueleto; multi-currency real en los totales (hoy suma cruda — con una sola divisa en uso es honesto, con mezcla habría que agrupar por currency); fee editing masivo si la difusión lo pide.
- **Status**: Firm. Producción 2026-07-02.

## [2026-07-02] — ADR-047 · Road sheet público por link firmado (D6 parcial)
- **Decisión**: Activar el D6 parcial de ADR-022/023: links públicos revocables al road sheet, sin cuenta. Un share = tabla `roadsheet_share` (token 64 hex = 2×gen_random_uuid, performance, **rol público fijado** venue|performer|tech_manager, revoked_at) → URL `/public/roadsheet/:token`. La tabla es **deny-all vía PostgREST para TODOS los roles** (FORCE RLS sin policies, REVOKE a anon+authenticated): los tokens jamás son legibles por acceso a tabla; toda la gestión va por RPCs SECURITY DEFINER gateados con `edit:show` (`create/list/revoke_roadsheet_share`).
- **Cadena de saneado en dos capas**: (1) `get_public_roadsheet(token)` — el único RPC ejecutable por anon — devuelve el bundle SIN fee, SIN notes, SIN engagement/person internals (jamás entran al JSON, ni siquiera al Worker); (2) el endpoint `GET /api/public/roadsheet/:token` aplica el `buildRoadsheet` existente con el rol fijado del share — la matriz de ADR-041 filtra secciones y contactos server-side (contactos solo sobreviven para tech_manager). `cache-control: no-store`: la revocación muerde en el request siguiente. Token bogus → null, no error (sin oráculo).
- **UI**: sección "Public links" en el road sheet del operador (crear por rol, copiar URL, revocar) + página pública standalone (sin shell, noindex, print-friendly). El cuerpo del documento se extrajo a `RoadsheetView.svelte` — una implementación, dos consumidores (preview del operador y página pública).
- **Verificación**: ciclo completo probado primero en SQL (anon lee bundle sin fee, tabla denegada a anon Y authenticated, revoke mata el token), luego RLS suite 19/19 (test nuevo de lifecycle self-cleaning) y e2e nuevo contra producción: crear → abrir en contexto anónimo → revocar → link muerto. Suite completa 10/10 contra producción.
- **Re-evaluate when**: expiración por tiempo (hoy solo revocación manual — para un link que viaja por email quizá baste, pero un `expires_at` es barato); assets con URL servible (hoy solo metadata — R2 signed URLs serían el siguiente paso del D6); rate-limit del endpoint público si aparece abuso.
- **Status**: Firm. Producción 2026-07-02.

## [2026-07-02] — ADR-048 · Soft-delete cliente-directo es imposible por construcción (misterio RLS resuelto)
- **Decisión**: El "misterio" de ADR-045 queda resuelto con experimento decisivo, y se eleva a regla de arquitectura: **todo soft-delete va por RPC SECURITY DEFINER; jamás por PATCH directo del cliente.**
- **Mecanismo (confirmado empíricamente, no especulación)**: en este Postgres, la fila ACTUALIZADA debe seguir pasando alguna policy SELECT del que la actualiza. Nuestro patrón universal de SELECT es `deleted_at IS NULL` → poner `deleted_at=now()` hace la fila nueva invisible para su propio autor → 42501 "new row violates RLS". Prueba: creando una policy SELECT extra temporal (`author_id = auth.uid()`, sin filtro deleted_at) el MISMO update pasa; al quitarla vuelve a fallar. `SET body=body` pasa porque la fila nueva sigue visible.
- **Alcance**: sistémico — afecta a TODAS las tablas del schema (todas usan el patrón `deleted_at IS NULL` en SELECT). No es un bug de person_note ni de una policy concreta.
- **Alternativa descartada**: ampliar las policies SELECT con `OR author_id = auth.uid()` (dejaría filas borradas visibles a su autor en todos los reads — rompería listados y filtros en cascada). El patrón RPC ya es la casa (create_*/delete_person_note) y mantiene la simetría claim-bound-INSERT ↔ RPC.
- **Verificación**: repro + confirmación de mecanismo en SQL con impersonación (probe note self-cleaning). Botón de borrado de nota en la ficha de persona cerrado con esta base (endpoint `DELETE /api/persons/:key/notes/:id` → RPC author-scoped; el botón solo se pinta en notas propias vía `decodeJwtSub`), e2e person actualizado: el cleanup del test ES el click del botón.
- **Re-evaluate when**: si un upgrade de Postgres cambia la semántica de visibilidad post-UPDATE (el canary sería el test RLS de person_note), o si algún flujo pide "deshacer borrado" (los RPC podrían ganar un `restore_*` simétrico).
- **Status**: Firm. Producción 2026-07-02.

## [2026-07-02] — ADR-049 · Venue enlazable — el trío denormalizado se puede promover a entidad
- **Decisión**: La entidad `venue` (que existía en schema desde el principio, con RLS workspace-scoped) gana su write path y se puede enlazar desde el dialog de edición de la performance: select "Linked venue" (venues del workspace) + botón "Save fields as venue" que **promueve el trío denormalizado** (venue_name/city/country) a fila de venue y la enlaza. El trío queda como fallback de display — no se borra al enlazar (title y road sheet ya preferían `venue.name` con fallback al trío).
- **RPC `create_venue`** (quinto caso del patrón claim-bound INSERT): claim-independiente, gate = membership aceptada del workspace target (la misma audiencia que la policy `venue_insert`). **Idempotente sobre el índice único vivo `(workspace, lower(name), lower(city))`**: promover un trío que ya existe devuelve la fila existente en vez de error — el flujo "link what I typed" no puede fallar por duplicado y los tests no acumulan fixtures.
- **Guard de relink**: `venue_id` entra al whitelist del PATCH con el mismo guard que engagement/line pero a nivel workspace (venue no es project-scoped) — un venue de otro workspace → 400 `cross_workspace_link`.
- **Qué desbloquea**: timezone real del venue (dual-time del road sheet deja de depender de un campo suelto), address/capacity/contacts en el road sheet público (el RPC de ADR-047 ya los servía si existían), y el catálogo de salas reutilizable entre gigs.
- **Gotcha Svelte 5 cazado en producción**: un `toStore(() => ...)` que lee un `$derived` declarado MÁS ABAJO en el script ejecuta su callback al crearse → TDZ ReferenceError → el componente entero muere en blanco (la página renderizaba solo el sidebar). El typecheck no lo ve (TS no modela el orden de inicialización de runes). Regla: bloques que leen derived van DESPUÉS de su declaración.
- **Verificación**: RPC probado en SQL (create + idempotencia + cleanup) · typecheck 0/0 · e2e nuevo contra producción (promote → link persiste tras reload → unlink; el venue queda como fixture estable gracias a la idempotencia — borrarlo desde cliente es imposible por ADR-048) · suite completa 11/11 contra producción (un selector del spec de performance-write actualizado a `exact` por el botón nuevo).
- **Re-evaluate when**: página/lens de venues (hoy solo picker — editar address/timezone/contacts pide UI propia), autocompletar timezone por city al promover, y merge de venues duplicados si la importación de difusión los trae.
- **Status**: Firm. Producción 2026-07-02.

## [2026-07-02] — ADR-050 · Invoice creation — el fee se convierte en factura
- **Decisión**: Adelantar invoice creation (Phase 0.5) con el flujo natural del dominio: **la factura nace del fee de un gig**. Botón "Invoice" en cada fila de Fees con fee puesto → dialog (IVA %, IRPF %, número opcional, vencimiento, notas, preview del total) → RPC `create_invoice` crea el draft con UNA línea (descripción auto "Project — Venue, City — fecha", qty 1, unit = fee). **Semántica snapshot**: los importes copian el fee en el momento de crear — editar el fee después NO reedita la factura (una factura con importes vivos no es una factura).
- **RPC `create_invoice`** (sexto caso claim-bound INSERT): gate `has_permission(project,'edit:money')`, exige fee puesto (22023 con hint accionable), payer = persona del engagement del gig, forma fiscal española `total = subtotal + IVA − IRPF` (redondeo a 2 en SQL, el preview del cliente replica la misma fórmula). Gotcha: `invoice_line.line_total` es columna GENERATED — no se inserta. Numeración: campo libre opcional (serie de MüK fuera de Hour hoy; auto-numeración cuando haya una serie que respetar).
- **Lifecycle**: draft → issued → paid, cancelled desde cualquiera (menú en la lista, PATCH directo — la policy UPDATE de invoice ya gatea por edit:money, no es claim-bound, sin RPC). **Solo drafts se descartan** (`delete_invoice`, RPC por ADR-048): lo que salió de draft queda para el audit trail y sale por cancelled.
- **Verificación**: RPC probado en SQL (1000 + 21% − 15% = 1060.00 ✓, probe limpiado) · typecheck 0/0 · e2e money ampliado contra producción (fee → Invoice → preview 1,493.82 = matemática server · draft en lista · Discard → fuera · fee clear; self-cleaning) · suite completa 11/11 + unit 53/53 + RLS 19/19.
- **Re-evaluate when**: facturas multi-línea (varios gigs de una gira en una factura — el schema ya lo soporta, falta UI), auto-numeración por serie, PDF de factura (house-style), y el acople status factura ↔ status performance (hoy son independientes a propósito — sin magia).
- **Status**: Firm. Producción 2026-07-02.

## [2026-07-04] — ADR-056 · Line detail = composición de módulos; plantillas de line (el kind se vuelve preset)

> Numeración: esta entrada se escribió como ADR-055 en la sesión de diseño de la mañana; el cierre nivel 1 tomó 051-055 (055 = "Today"), así que se renumera a **ADR-056** (ratificado 2026-07-04 tarde). La resolución de nav embebida abajo (bullet "RESUELTO") evolucionó ese mismo día a su forma final → **ADR-057**.

- **Decisión**: La pregunta abierta "las lines cambian según su kind" (reconocida en el rationale de ADR-031 — "campaign + comms + creation pueden no tener shows" — pero nunca resuelta en UI) se responde con arquitectura de composición: **el line detail deja de ser página fija y pasa a ser una pila ordenada de módulos**, donde cada módulo es una vista de una entidad/lens existente scopada a la line — nunca un silo de datos propio. El `kind` deja de ser el selector primario: **crear una line = elegir plantilla** (tarjetas), y la plantilla fija kind + set de módulos por defecto. El dropdown de 10 kinds desaparece del alta; el kind queda como metadato (eyebrow/accent).
- **Catálogo de módulos v1** (regla anti-fragmentación: lo que aparece en un módulo DEBE aparecer en su lens global — módulo = mismo dato, scope line; lens = mismo dato, scope todo):

  | Módulo | Muestra | Vive de | Estado real |
  |---|---|---|---|
  | Calendar | performances + dates de la line (mes/lista) | `performance.line_id` ✓ · `date.line_id` ✓ | lens hecha → scoparla |
  | Contacts | engagements de la line + next actions | `engagement.line_id` **← columna nueva** | `EngagementTable` reusable |
  | Road sheets | índice de hojas de ruta de los bolos de la line | proyección de performance | vista nueva trivial |
  | Notes | doc colaborativo de la line | `line.notes` ✓ (ya existe) | YNotes hecho; falta target `'line'` en collab |
  | Materials | registro versionado de assets — qué versión se envió dónde | `asset_version.line_id` ✓ | sin UI; v1 = registro/links, upload R2 después |
  | Money | fees + facturas + gastos de la line (margen) | invoice vía performance · `expense.line_id` ✓ | lens hecha; **aquí aterriza la UI de expenses que falta** |
  | People | contact sheet de la line: equipo propio (cast+crew) + gente de sala por bolo (técnico/regidor/producción) | `cast_member` + `crew_assignment` ✓ · `venue.contacts` jsonb ✓ | derivado; edición de venue.contacts llega con cierre 1c |

  Planificado: **Tasks** (cuando D3 exista — el sistema de módulos le da hogar y justificación). Descartado como módulo: stats (van en el header de la line, 2-3 números por kind), comms (D4 será timeline dentro de Contacts, no módulo aparte).
- **Contacts ≠ People** (decisión de dominio, Marco 2026-07-04): Contacts = conversaciones de venta (mundo difusión). People = operativa (tu equipo en carretera + la gente de la sala — lo que una gira necesita de verdad). People absorbe el futuro módulo "Team".
- **Plantillas shipped** (hardcoded en `$lib/line-templates.ts`; tabla `line_template` workspace-scoped solo en Phase 1 cuando clientes creen las suyas):

  | Plantilla | kind | Módulos (orden) |
  |---|---|---|
  | Gira | tour | Calendar · Road sheets · People · Money · Materials · Notes |
  | Difusión | campaign | Contacts · Calendar · Materials · Notes |
  | Creación | creation | Calendar · Notes · Materials · Money |
  | Prensa & comms | comms | Contacts · Calendar · Materials · Notes |
  | Feria | campaign | Contacts · Calendar · Materials · Notes |
  | En blanco | other | Notes |

  Feria entra al catálogo inicial (research 99-patterns §1.6: pre/post-feria son los dos picos de trabajo del año, "modos de trabajo discretos" — da a D7 un hogar incremental; la difusión 2026-27 real pasa por ferias este otoño). Header con stats por kind: Difusión → funnel + acciones vencidas; Gira → próximo bolo + confirmados + € pipeline. Módulos editables por line tras crearla ("Add module", progressive disclosure).
- **Guardarraíl Airtable (límite duro)**: las plantillas componen módulos y labels — **jamás** campos, entidades ni estados custom. El research (99-patterns §1.3) documenta el ciclo de abandono de Airtable en 6 de 8 perfiles y veta el schema configurable explícitamente: "Hour should not offer a configurable schema". Composición sí, esquema no. Coherente con la constraint del roadmap ("no custom workflow builder") y con "no resolver con custom fields una necesidad core".
- **Cambios de modelo** (los únicos): (1) `engagement.line_id uuid NULL REFERENCES line` — backfill: los 154 engagements de `custom_fields->>season='2026-27'` → line `difusion-2026-27`; `custom_fields.season` queda como metadato; RLS intacta (las policies de engagement son por project); guard cross-project tipo ADR-043 cuando entre al whitelist del PATCH. (2) `line.modules jsonb` — array ordenado de claves de módulo; NULL = defaults por kind (las lines existentes no necesitan backfill). (3) Target `'line'` en el collab (union de persistence.ts + gate de auth reutilizando `edit:project_meta` del project padre).
- **Alternatives considered (rejected)**: páginas distintas por kind (N implementaciones — contra philosophy.md); vista hardcodeada por kind sin `line.modules` (no cubre editar módulos de una line ni plantillas de cliente Phase 1); schema configurable estilo Airtable (vetado por el research); módulo Contacts único con doble fuente engagements+sala (rompe la invariante módulo = una entidad).
- **Rationale**: (1) philosophy — una implementación (shell de composición + registro de módulos), variedad por composición; (2) el boceto de Marco 2026-05-18 (el origen de los 10 kinds en ADR-031) queda cubierto 1:1 por las plantillas; (3) research 99-patterns respalda el catálogo: §1.1 materiales versionados = dolor universal #1 de los 8 perfiles → Materials sube de prioridad; §6.1 must-haves ≈ este catálogo casi literal; (4) resuelve el "sobra" del dropdown de 10 kinds detectado en `_notes/research-redesign-gaps.md`; (5) las 4 lenses transversales quedan intactas (gate 0.3): el módulo nunca es dato nuevo, es scope nuevo.
- **Implementación** (pendiente — entra con el rediseño en curso): migración + shell de composición + plantillas **Gira y Difusión** primero (las dos con datos reales; 4 de 7 módulos son reúso scoped de componentes ya extraídos — EngagementTable, calendar grid, money table; los genuinamente nuevos son pequeños: Road sheets index, Materials registry, People). El resto de plantillas = presets const que se activan cuando esas lines existan de verdad. Dependencias: cierre 1c alimenta People (venue.contacts UI); Materials upload cuando llegue R2 UI; Tasks cuando D3.
- **Re-evaluate when**: (a) project detail tabs (hoy en Shelf) — probablemente este mismo sistema a nivel project, un solo sistema, no dos; (b) `venue.contacts` jsonb → filas `person` + junction si los técnicos de sala reaparecen entre venues/años y piden historial (mismo patrón promote que ADR-049); (c) vocabulario por plantilla (holds vs carta de interés, research §7) cuando entren perfiles música; (d) tabla `line_template` cuando clientes creen plantillas (Phase 1); (e) añadir `'fair'` al enum si Feria consolida y `campaign` queda impreciso (ADR-031 ya previó ampliar enum sin rename).
- **Lenses globales ↔ módulos — PREGUNTA ABIERTA, decide Marco durante el rediseño (corregido: una versión anterior de este bullet lo daba por decidido y era solo la recomendación de .zerø)**. Las dos posiciones:
  - *.zerø (mantener)*: módulo y lens comparten implementación (scope distinto, dos puertas al mismo dato); la lens responde lo cross-line — disponibilidad ("¿estamos libres el 14 de marzo?" — un ensayo también bloquea), agregados de dinero (pipeline/cobros/aging/trimestre), vistas cross-org del research (§3.3, §5).
  - *Marco (quitar Calendar y Money como lenses)*: en el rediseño en curso cada line tiene su pantalla; las lenses globales se perciben como "repetir lo mismo sin filtro ninguno". La **home es Today**: agenda de hoy + semana, cross-company, mezclando tasks / money / waiting / events con chip de workspace por fila, y **pins** ("pin a space or a line") como filtro — sin pin se ve todo, con pin solo lo pinchado. Sin sidebar permanente: los pins son la selección de ADR-038 con otra piel. (Maqueta enseñada en sesión 2026-07-04; las pills Calendar/Money aún salen en la captura solo porque está a medias.)
  - *Queda por resolver si se quitan*: (a) dónde vive la vista mes / planificación a 3-9 meses cross-line (los ciclos de venta del sector son 9-18 meses); (b) dónde viven los agregados de dinero — la agenda saca acciones ("Chase Aarhus €1,800") pero no el estado ("¿cuánto me deben?"); (c) las filas task/waiting de la maqueta presuponen la entidad task → adelantan D3. Opción sintética sobre la mesa: las pills como **modos de la misma home que obedecen los pins** (Agenda / Mes / Money, siempre filtrados) — disolvería la objeción "sin filtro" sin perder lo agregado. Ninguna de las tres salidas está decidida.
  - **RESUELTO 2026-07-04 (implementado)**: gana la opción sintética. **Fuera la fila de pastillas** (Today/Calendar/Contacts/Money). El **logo = Home = Agenda** (no hay pastilla de Home: repetía el logo). Un **único control segmentado `Agenda · Calendar · Money`** en el shell, activo por ruta, pin-scoped — Calendar y Money siguen existiendo como vistas transversales pero como *modos de una misma home*, no destinos que compiten con el logo. **"My home" (widgets custom) eliminado** — la Agenda ES la home. Contacts sale del nav (ruta viva para deep-link). Calendar mantiene el grid mensual real (responde "¿estamos libres?"); Money añade roll-up **por línea**. Ambos filtran por pins (space→workspace, line→project + narrowing por line_id). Store `home-mode` borrado. Verificado: typecheck 0 · smoke 1/1 · capturas.
  - **⚠️ EVOLUCIONÓ ese mismo 2026-07-04 (tarde)**: el control segmentado desapareció. Estado final "Adaptive Digest" — **cero botones de nav**, Calendar/Contacts/Money **solo por ⌘K**, vista Agenda dedicada. Registro autoritativo → **ADR-057**. Este bullet queda como historia de cómo se llegó ahí.
- **Status**: la parte de **nav** de este ADR está superada por **ADR-057** (forma final). Lo propio de ADR-056 (line detail = composición de módulos) — **implementado 2026-07-12** (divergencias y estado en ADR-058).

## [2026-07-04] — ADR-051 · Write path de engagements: capturar (y borrar) un contacto desde la UI

- **Decisión**: La difusión captura persona + conversación en un paso — "Add contact" en la Contacts lens (persona inline) y "Add to project" en la ficha de persona (persona existente). Un solo RPC atómico `create_engagement` cubre ambas formas: `p_person_id` (existente, gateado por `can_see_person` — no hay linkado ciego por uuid) o campos inline con **find-or-create por email** (person.email es citext UNIQUE global). Séptimo caso del patrón claim-bound INSERT (`engagement_insert` exige `workspace_id = current_workspace_id()`): SECURITY DEFINER + checks explícitos, gate `has_permission(project, 'edit:engagement')`.
- **Find-or-create por email — ratificado como diseño**: person es GLOBAL (comentario del schema: "one real human = one person row, deduped on email"). Un email conocido enlaza la persona existente aunque la creara otro workspace; en Phase 0 (Marco+Anouk) es lo deseado. Para SaaS es superficie de exposición (el engagement nuevo da visibilidad del file vía can_see_person) — re-evaluar en el gate de cliente externo. Persona reusada/resucitada: solo se rellenan campos VACÍOS (phone/org/title), nunca se pisa.
- **Resurrect en las dos capas**: (a) email de persona soft-deleted → resucita el file (re-sufija el slug si un vivo lo tomó — índice único parcial). (b) El UNIQUE (workspace, project, person) de engagement es TOTAL (incluye soft-deleted) → un engagement borrado bloquearía el trío para siempre; `create_engagement` lo resucita con status/next-action frescos (first_contacted_at conserva la historia). Duplicado VIVO → 23505 → 409 `engagement_exists` (sin merge silencioso: pisaría el status).
- **`delete_engagement`** (RPC, regla ADR-048): un contacto mal tecleado es la misma clase "creado por error" que un gig (ADR-052). Bloquea si hay performances vivas enlazadas (23503 → 409). Sin UI de borrado — existe para la API (self-cleaning e2e) y la simetría resurrect.
- **API**: `mutateJSON` (nuevo helper en `$lib/api`, hermano de `fetchJSON`) unifica el contrato de auth/error de las mutaciones (Bearer, 401→login, hint/detail/error, 204→null, ApiError con status); las 6 mutaciones del cierre lo usan — mata la duplicación que el review adversarial marcó y cierra el hueco de 401 en el write path.
- **Verificación**: migración aplicada + grants auditados (create/delete_engagement solo authenticated) · unit EngagementCreateSchema (7 casos) · RLS engagement-lifecycle (anon sin EXECUTE, project desconocido 403, resurrect, 409 duplicado) · e2e contact-create (alta + 409 + self-clean con recuperación pre-test) · typecheck 0/0 · suite global RLS 30/30 + unit 79/79 + e2e 14/14 contra producción.
- **Status**: Firm. Producción 2026-07-04.

## [2026-07-04] — ADR-052 · Delete de performance — los gigs por error se borran, los caídos se cancelan

- **Decisión**: `delete_performance` (RPC por ADR-048) + `DELETE /api/performances/:key` + zona danger con confirm en el dialog de edición. Semántica deliberada: **delete es para errores; un bolo que se cae es status `cancelled`** (el confirm lo dice). Facturas vivas no-cancelled BLOQUEAN el borrado (23503 → 409, hint: descarta el draft o cancela la factura) — un registro de dinero nunca queda colgando. Hijos (crew/cast_override/date/asset_version) intactos: inalcanzables vía bundle, restaurables a mano.
- **Convención de error consolidada**: 23503 = "bloqueado por estado referencial" (facturas vivas en delete_performance, performances vivas en delete_engagement) — tercer miembro del contrato junto a 42501 (forbidden/not-found sin oráculo) y 22023 (input inválido). delete_invoice (22023 para su guard de status propio) queda como está.
- **Self-cleaning e2e**: performance-write borra sus gigs (uno por UI confirm, resto por sweep API **acotado a workspace fixture + prefijo de venue** — el review cazó que un sweep por fecha sin filtro podía borrar datos reales de muk-cia, el test user es admin ahí). Serial mode en el describe (fullyParallel global). La acumulación e2e-venue-* y la purga manual del runbook desaparecen.
- **UI post-delete**: goto al calendario sin invalidar ['performance'] (evita el flash refetch-404) — patrón para futuros delete-then-navigate.
- **Verificación**: migración aplicada + grants auditados · RLS engagement-lifecycle (performance create→delete→gone, unknown-id 403) · e2e delete (UI confirm + sweep scoped a workspace+prefijo) · suite global verde contra producción.
- **Status**: Firm. Producción 2026-07-04.

## [2026-07-04] — ADR-053 · Venue editable — address, timezone, contacts

- **Decisión**: `PATCH /api/venues/:id` DIRECTO (sin RPC — `venue_update` RLS cubre workspace members y la fila sigue visible tras el update; la regla ADR-048 solo muerde soft-deletes) con whitelist valibot: name/city/country/address/capacity/timezone/contacts/notes. UI: botón "Edit venue…" junto al picker del dialog de edición de performance (dialog apilado). El timezone alimenta la dual-time del road sheet que ya existía (D-PRE-10) — 1c era la superficie de edición que faltaba, no el rendering.
- **Timezone**: validación por el medio nativo — `Intl.DateTimeFormat` lanza RangeError en zona desconocida (`isValidTimezone`, corre en workerd y browser); datalist con `Intl.supportedValuesOf('timeZone')`. Cero listas IANA embebidas que driftear.
- **Contacts**: jsonb array `{name!, role?, email?, phone?}` (máx 20) con editor de filas; se muestran en el bloque Production (ProductionStub, keyed por índice — dos contactos homónimos no crashean el each) y viajan al road sheet público (ADR-047 ya los incluía — lo que guardes aquí es visible para quien tenga el link, by design).
- **409 `venue_exists`**: colisión con el índice único vivo (workspace, lower(name), lower(city)).
- **Verificación**: unit venue.test (VenuePatchSchema, isValidTimezone, contacts) · e2e venue-link ampliado (editar timezone+contact, verificar en Production, reload) serial · suite global verde contra producción.
- **Status**: Firm. Producción 2026-07-04.

## [2026-07-04] — ADR-054 · Calendar feed ICS — los bolos confirmados son suscribibles

- **Decisión**: feed ICS por workspace con capability token (patrón ADR-047): tabla `calendar_share` deny-all + RPCs create/list/revoke gateados por membership + `get_public_calendar` anon que devuelve JSON saneado — performances **confirmed y más allá** (confirmed/done/invoiced/paid) + dates no-cancelled. NUNCA fee, NUNCA notes, NUNCA datos de persona. El Worker renderiza RFC 5545 (`$lib/ics.ts`, puro y testeado: CRLF, folding 75 octetos UTF-8-safe, escaping, DTEND exclusivo en all-day, UID estable `perf-<id>@hour.zerosense.studio`). `GET /api/public/calendar/:token` con `no-store` (la revocación muerde al siguiente poll). UI: dialog "Feed" en la Calendar lens — crear/copiar (https + webcal)/revocar por workspace.
- **Por qué**: un artista vive en su Google/Apple Calendar; sin feed suscribible los bolos se copian a mano y las fuentes divergen (`_notes/research-redesign-gaps.md` § 2). Probablemente la feature con más valor diario por hora de trabajo.
- **Eventos**: gig con `start_at` → evento con hora (fin = wrap_at solo si es posterior a start_at — con loadout NULL el CHECK permite wrap<start, que daría DTEND<DTSTART; si no, +2h); sin horas → all-day en performed_at. Holds NO salen (un calendario suscrito enseña compromisos, no tentativas). Workspace soft-deleted → el feed muere.
- **Gate de publicación**: crear/revocar exige rol de escritura (owner|admin|member) — un viewer/guest no debe acuñar un link anon permanente al calendario entero (verificación adversarial lo marcó; alineado con el gate edit:show del road sheet). list es cualquier miembro aceptado.
- **Verificación**: migración aplicada + grants auditados (get_public_calendar con anon; create/list/revoke solo authenticated; tabla deny-all RLS forzado) · unit ics.test (folding UTF-8, escaping, DTEND exclusivo incl. guard wrap_at<start_at, timed/all-day, money-free) · RLS calendar-share (deny-all tabla, feed anon saneado sin fee/notes/persona, non-member 403, revoke mata token) · suite global verde contra producción.
- **Status**: Firm. Producción 2026-07-04.

## [2026-07-04] — ADR-055 · Today responde "¿qué hago ahora?" — muere la convención 1-project-per-workspace

- **Decisión**: la Today lens deja de ser dashboard editorial con placeholders "—" y lidera con **next actions vencidas** (OVERDUE primero, en danger) y las de la semana, cross-workspace (query sin project_slug — la convención Phase-0 "1 project per workspace" se elimina; el orden del API `next_action_at.asc.nullslast` garantiza que lo vencido entra en la primera página). Filas → link a la ficha de la persona. Stats reales: active projects · confirmed · on hold (de performances upcoming, derivable desde ADR-041) · overdue · this week. "What's alive" con métricas reales por workspace (open actions / confirmed / on hold). Fuera los filter pills Role/Tag que no filtraban nada (estado muerto desde ADR-033). Today migrada a `fetchJSON` de `$lib/api` (borradas sus copias locales).
- **Por qué**: el oficio de la difusión ES el follow-up; si el recordatorio no te encuentra al abrir la app, los datos mueren (`_notes/research-redesign-gaps.md` § 3a). Today era la lens más floja de las cuatro.
- **Límite honesto**: counts sobre la primera página (100). Con next_action_at ordenado primero, el truncado solo miente si >100 conversaciones tienen next action — lejos del uso real; se re-evalúa con un summary endpoint si llega.
- **Relación con la pregunta abierta de lenses (decisión de diseño 2026-07-04)**: este 1e es el paso "Today lidera" de esa dirección, NO el rediseño completo (pins como filtro, posible retirada de Calendar/Money como lenses) — eso sigue abierto y lo decide Marco durante el rediseño.
- **Verificación**: typecheck 0/0 · [checkpoint visual pendiente — lo valida Marco al usarla].
- **Status**: Firm. Producción 2026-07-04.

## [2026-07-04] — ADR-057 · Nav "Adaptive Digest": cero botones, logo=Agenda, lenses por ⌘K, scope por pins

- **Decisión**: forma final de la nav (implementa el diseño "Hour Nav - Adaptive Digest" de claude.ai; cierra el "rediseño completo" que ADR-055 dejó abierto y supera el control segmentado intermedio de ADR-056):
  - **Cero botones de nav arriba.** El logo `hour` = Home = **Agenda**. No hay pastilla "Today"/"Home" (repetiría el logo). Calendar · Contacts · Money se alcanzan **solo por ⌘K** (grupo "Views": Agenda · Calendar · Contacts · Money). La barra de búsqueda se centra en el shell (grid `1fr auto 1fr`).
  - **Scope por pins** (sustituye el sidebar-filtro de ADR-038): pins `s:<slug>` (espacio) o `l:<lineId>` (línea); sin pins = todo lo que ve el user. Componente **`ScopeStrip`** en TODAS las lenses (home, agenda, calendar, money, contacts) — pastilla "All spaces" cuando no hay nada pineado; picker con fondo `--bg` (cream), botón PIN SPACE que pinea, click en el nombre expande sus líneas (no pinea). `resolveScope`/`inScope` en `$lib/nav.ts`; `ResolvedScope.projectIds` deriva de los proyectos de las líneas pineadas (un pin de línea alcanza engagements por su project — no llevan line_id).
  - **Home = próximos 7 días, capado a 10 filas**, con botón semitransparente "+ N more · next 7 days → Agenda". Timeline compartido en **`AgendaBoard.svelte`** (raíl de puntos, buckets OVERDUE→TODAY→…→NEXT WEEK, verbos por status, tags), parametrizado por `cap` + `next7Days`. **Vista nueva `/h/[ws]/agenda`** = el mismo board sin capar (todos los rangos), a la que lleva el botón.
  - **Contact multi-espacio** (surface del modelo ADR-051): `person` es identidad global deduplicada por email; pertenecer a un espacio = un engagement en uno de sus proyectos. "Add contact" toma un **conjunto de proyectos agrupados por espacio** (checkboxes) → N engagements. Creación **secuencial**: la 1ª inserción find-or-create la persona y devuelve su id; las siguientes enlazan ese `person_id` (contacto sin email no duplica persona; sin carrera sobre el email citext-unique). Toast resume created/already-there/failed.
- **Por qué**: cada line tendrá su pantalla (ADR-056), así que las lenses globales como destinos permanentes competían con el logo y se percibían como "lo mismo sin filtro". El logo llevando a la Agenda (la pregunta real: "¿qué hago ahora?") es el destino primario; el resto son saltos de ⌘K, no navegación siempre presente. Los pins son la selección de ADR-038 con otra piel, más ligera (sin sidebar permanente).
- **Supersede**: la parte de **nav** de ADR-029 (lens nav top) + ADR-033 (pills Today·Calendar·Contacts·Money) + ADR-038 (sidebar como filtro multi-select) + el control segmentado intermedio del bullet "RESUELTO" de ADR-056. El modelo de datos de ADR-038 (selección = unión de workspace/project ids) sobrevive dentro de `resolveScope`.
- **Nota de implementación (gotcha preservado)**: al montar el `Checkbox` compartido salió a la luz un fallo de **orden de capas CSS en dev** que afectaba a toda la app — Vite inyecta `@layer components` de cada componente antes de que base.css declare el orden, y CSS lo fija en la primera mención → `components` quedaba por debajo de `defaults`. Fix: declarar el orden en el `<head>` de `app.html`. Detalle completo en `_notes/sessions-log.md § 2026-07-04 (tarde)`.
- **Re-evaluate when**: (a) si aparece la entidad task (D3), decidir si la Agenda mezcla tasks con events; (b) si el mes/planificación cross-line a 3-9 meses necesita más que el grid de Calendar; (c) cuándo/si Contacts pasa a una vista por-persona (hoy lista engagements → un contacto en N espacios = N filas); (d) móvil (Phase 0.4) — la Agenda y la ScopeStrip necesitan su pasada responsive.
- **Verificación**: typecheck 0/0 · smoke 1/1 · sin errores de consola en home/agenda/calendar/money/contacts/settings/⌘K/diálogo new-performance · multi-espacio probado en vivo (1 persona, 2 engagements, 2 workspaces) y limpiado. En local; el deploy lo lanza Marco.
- **Status**: Firm + implementado 2026-07-04 (tarde), local. Commits: rediseño nav (`d68ceae`…`c9dfebd`) + `a01878f` + `3c4f91e` + `9ef65d4` + `c05d4a9`.

## [2026-07-12] — ADR-058 · Implementación de ADR-056: divergencias decididas al construir

> Sesión autónoma .zerø (ultracode) con grill previo de Marco (alcance completo, creación restaurada en 3 niveles, layout de pila, regla de asignación line_id, limpieza, proceso). ADR-056 pasa a **implementado**; esta entrada registra solo lo que se DECIDIÓ distinto o más fino que el texto de ADR-056.

- **`date.line_id` NO existe** (el catálogo de ADR-056 lo daba por hecho — error del ADR, verificado contra las migraciones). Decisión: el módulo Calendar muestra las dates unidas a los bolos de la line (join cliente por `performance_id`); las dates a nivel project quedan en la lens global. Añadir `date.line_id` sería otra migración — se re-evalúa si el uso real lo pide.
- **Plantillas en inglés; la de difusión se llama "Booking"** (glosa inglesa del propio proyecto — la ruta histórica `/booking`; el vocabulario anti-CRM veta lead/pipeline/funnel, no booking). Feria → kind `campaign` (no hay valor `fair` en el enum; ADR-031 ya previó ampliarlo si consolida). Keys: tour/booking/creation/press/fair/blank.
- **`create_line` generaba lines sin slug** — hallazgo del critic: la nav es slug-addressed (`lineUrl`), así que toda line creada por el RPC viejo era innavegable. Fix en la migración: slug `slugify(name)` + sufijo id-6hex en colisión (esquema ADR-024), backfill defensivo de slugs NULL, y la página resuelve slug-O-id como cinturón.
- **Leak de dinero cerrado en `GET /api/performances`**: seleccionaba `fee_amount/fee_currency` de la tabla BASE (gate = edit:show), saltándose `read:money`. Nadie renderizaba esos campos (verificado); se quitan del select. La puerta de dinero es `/api/money/performances` sobre `performance_redacted`, único camino (ADR-041/046).
- **Dos pares de RPCs nuevos** que el plan de ADR-056 escondía ("aquí aterriza la UI de expenses" implicaba write paths): `create_expense`/`delete_expense` (8º caso claim-bound; expense no tenía NINGÚN delete path) y `create_asset_version`/`delete_asset_version` (9º caso; direction `inbound`/`adapted` vetadas a scope line — el CHECK de la tabla las liga a performance/source). Endpoints: `/api/expenses(+/:id)`, `/api/lines/:id/materials(+/:assetId)`, `/api/lines/:id/people` (read-only, 3 queries paralelas).
- **€ del header y masked-vs-empty**: `performance_redacted` devuelve NULL tanto sin permiso como sin fee — indistinguibles. Decisión: el stat € solo se muestra si existe ≥1 fee no-null; el módulo Money enseña "Fees hidden or unset." en vez de un 0,00 fabricado. Un capability-flag explícito queda para cuando haya roles de verdad (Phase 0.9).
- **Stats del header por kind, con counts honestos**: booking = total (exactCount) + holds/confirmed (exactCount con limit=1) + vencidas (primera página ordenada por next_action_at — exacto salvo >100 vencidas); tour = próximo bolo + confirmed/holds + € pipeline (claves de query COMPARTIDAS con los módulos — cero fetches duplicados).
- **PATCH `/api/lines/:id` whitelist = `modules` a secas** (picklist cerrado, duplicados fuera). `notes` excluido (columna del collab), name/status/dates esperan una superficie de settings de line.
- **Creación restaurada donde se decidió en el grill**: picker de plantillas + New project/New space en dialogs montados UNA vez en el layout (contexto `creation.svelte.ts`), entradas en las space cards de la home (+ ghost card "New space") y grupo "New" en ⌘K. El picker de accents de Plaza se portó (única copia de esa UI); focus mode muere sin sucesor directo (los pins son el modelo).
- **Lines no tienen delete path** (sin policy DELETE; soft-delete por PATCH imposible por ADR-048) → los tests usan una fixture line ESTABLE (find-or-create), nunca por-run. Si algún día hace falta borrar lines, será `delete_line` RPC.
- **Review adversarial (completo en re-run, 33 agentes / 5 lentes): 20 confirmados, 8 refutados.** El HIGH real: el dialog de performance extraído conservaba cProject/cLine entre navegaciones de line (la instancia sobrevive al cambio de ruta) → un gig podía nacer en la line equivocada; ahora el preset del contexto SIEMPRE gana. También: `create_line` sin recovery de reserved-slugs — nombrar una line "Booking" (¡la etiqueta de su propia plantilla!) fallaba con error crudo (v3 aplicada: sufijo id-6hex + cap 57 chars); 23505→409 en POST /api/lines (la rama amable del dialog era inalcanzable); invalidaciones de stats/fees; endpoints de materials alineados con people; specs endurecidos contra mis-targeting sobre datos reales de muk-cia. Desviaciones aceptadas a Shelf: expenses módulo-only (anti-fragmentación pospuesta a la historia de agregados), totales cross-currency, duplicaciones de filosofía.
- **Status**: **en producción 2026-07-12** — migraciones aplicadas y verificadas (backfill 154, grants limpios), deploys hour-collab → hour-web, suite completa contra prod: unit 100/100 · RLS 38/38 · e2e 17/17 · collab line smoke (snapshot + write-back verificados). El desbloqueo llegó con la frase explícita de Marco (el clasificador de auto-mode no acepta autorización genérica para producción).

## [2026-07-12] — ADR-059 · Pasada de coherencia visual: contratos que faltaban en el sistema

> Sesión autónoma .zerø (ultracode) a petición de Marco ("muchísimas inconsistencias visuales — que todo se vea coherente"). Audit de 8 lentes (screenshots reales light+dark de 17 vistas + código) → 42 hallazgos consolidados, verificación adversarial → 41 aplicados, 1 a Shelf (F33 alturas de control). Esta entrada registra las DECISIONES de sistema; el detalle mecánico está en el commit y en `_notes/sessions-log.md § 2026-07-12 (noche)`.

- **El shell opta fuera del default de `<section>`**: el default global (`--section-padding-block` ≈ 72px + gutter) es ritmo editorial de documento, no de app — inyectaba ~200px de vacío entre módulos/secciones en TODAS las páginas de detalle y desalineaba el borde izquierdo 32px. Regla única `.shell__content :where(section:not(section section)) { padding: 0 }` en base.css; `.shell__content` pasa a poseer la distancia header→contenido (antes cada ruta la heredaba distinto — lotería). Login/público conservan el default. Alternativa rechazada: parchear página a página (whack-a-mole, filosofía al revés).
- **Dark re-deriva la escalera de sombras**: los pasos `*-ultra-light`/`*-dark`/`*-ultra-dark` se mezclaban hacia blanco/negro literales → en dark toda la familia pill (badges/chips/avatars/toasts/menu active) brillaba casi blanca. En `[data-mode="dark"]` los fills se hunden hacia `--base` (receta de los tag-tones, ~27-30% L) y las tintas suben hacia blanco (~80% L). Los pasos `-light`/`-semi-light` NO se voltean a propósito (--text-faint y bordes los consumen como "más claro que la tinta", que sigue siendo cierto). `--text-light` pasa a literal oscuro en dark (ticks de checkbox y texto de tooltip sobre fills claros).
- **El contrato de tonos de StateBadge estaba muerto**: los defaults vivían a especificidad de clase y el swap por `[data-tone]` a cero — el default ganaba siempre y TODOS los badges de lifecycle salían grises. Defaults movidos a `:where(.state-badge)` antes del contrato. Con el contrato vivo, cada superficie de status comunica estado por color otra vez (la regla ADR-033 "color = estado").
- **Un solo skin de campo** (`--field-*` en tokens): quedaban dos sistemas paralelos (defaults semánticos blancos/radius-6/focus tinta vs `.field__control` crema/radius-4/focus primary+ring). Canónico = el look de `.field__control` (mejor a11y, editorial). El roster semántico gana `datetime-local`/`time` y el input de timezone gana `type="text"` — cinco campos del dialog de performance renderizaban como controles nativos sin estilo.
- **`--h1` re-afinado al masthead real** (1.8→2.4rem) y los 10 mastheads con clamp() propio pasan a consumir el default de base.css; `--heading-letter-spacing` por fin se consume en el bloque de headings. Dos registros de ancho de página (`--page-width-reading` 46rem / `--page-width-wide` 64rem) sustituyen la lotería 40/44/46/48/56/57.5/64rem+920px; lenses siguen full-bleed a propósito.
- **Micro-componentes graduados a base.css/$lib** (la deuda "dedup filosofía" del Shelf + lo que el audit encontró de más): `AccentSwatchPicker` (3 copias × ~70 líneas), `$lib/money` (fmtFee/fmtMoney/fmtMoneyCompact/invoiceTone — el lens permitía 3 decimales por un maximumFractionDigits ausente), `.eyebrow--sub` (5 copias con weight/tracking a la deriva), `.link-arrow` (4 tratamientos del patrón "X →"), `.creator` (3 tratamientos del "+ New"), `.pill--mono` (6 reimplementaciones del micro-pill mono), `.table-wrap` con `container-type` (los caps de columna pasan a cqi — la columna NEXT ACTION era invisible en el módulo Contacts), `.status-caret` compartido. `dayMonth`/`dayMonthTs`/`dayMonthYear` en $lib/datetime matan 7 formateadores locales (en-US fuera; el de project tenía off-by-one UTC latente).
- **Una gramática de status por dominio, una geometría**: el chip de engagement ES el dropdown (chip+caret); performance lo copia (StateBadge como trigger del Menu vía `triggerAttrs`, muere el botón "status ▾" separado). Empty states: una voz inline (`--text-s`, `--text-faint`, roman) + gramática "No <thing> on this line yet. — hint."; la voz serif centrada de agenda/⌘K se queda (registro de página deliberado). Copy: jerga interna fuera de la UI (fases, "(ADR-025)"), el placeholder de engagement dice la verdad y vuelve a Contacts, los stubs de project listan las lines REALES (compartiendo la query cache del shell — decían "No lines yet" con dos lines vivas).
- **Chips sticky del line detail true-by-construction**: `--header-height: 3.6rem` declarado en `.shell` con `min-block-size` en la barra; chips y scroll-margins lo consumen (los 3.4/6.5rem estimados se metían 3px bajo la barra). Cierra el checkpoint visual pendiente del Queue.
- **Verificación**: svelte-check 0/0 · unit 100/100 · e2e local 15/15 + collab 2/2 contra prod (el DO no corre en dev local — fallo ambiental, no regresión) · re-screenshot de las 17 vistas light+dark y medición: vacío intra-módulo 72px→0, chips a 57.6px = altura real de barra. En local; el deploy lo lanza Marco.
- **Re-evaluate when**: F33 (token compartido de padding de control) cuando se toque la fila de filtros de contacts; `.set-seg` de settings quedó con selected gris (el segmented grande) — alinear a ink fill si chirría en uso.
- **Status**: Firm + implementado 2026-07-12 (noche), local, pendiente deploy.

## [2026-07-12] — ADR-060 · Home projects-first: el project entra en la nav (grid + pin `p:` + ⌘K)

> Primer feedback del gate 0.3 con uso real: "todo está pensado para trabajar como espacio; me falta poder ver el project" (Marco). Propuesta con maqueta, OK explícito ("adelante con esto"), implementación en la misma sesión.

- **Contexto**: los tres niveles del modelo (espacio → project → línea) tenían solo dos en la nav — pins `s:`/`l:` (ADR-057), home = tarjetas de espacio con las líneas planas dentro (projects de un mismo espacio se mezclaban), ⌘K sin projects, y el detalle de project solo alcanzable por el back-link del line detail. El backend ya pensaba en projects (engagements a nivel project, cast canónico ADR-034, `ResolvedScope.projectIds`, todas las lenses filtrando por `project_ids ∪ workspace_ids`) — la nav no. En el dominio, el project ES el espectáculo: la unidad de pensamiento.
- **Decisión**:
  - **Home = agenda + grid de projects** (una sección; muere el par Pinned/All-spaces con sus dos tarjetas casi duplicadas `lmini`/`spin` → una `pcard`). Tarjeta: chip mono del espacio con su accent dot (**espacio = contexto, no contenedor**), pin toggle (`pill--on` de base.css), nombre → detalle, stats honestos (conversations por exactCount + confirmed/holds de performances upcoming; ceros omitidos, "no activity yet" si nada), líneas dentro (glyph + stat + chip "pinned" si su línea lo está), "+ New line" con preset workspace+project. Espacios sin projects no pintan tarjeta; creación por ghost "+ New project" y "+ New space" en la cabecera de sección.
  - **Orden del grid**: pinned primero → project con línea pineada → resto por actividad desc (conversations+confirmed+holds). `project.updated_at` (el orden del API) se queda frío porque trabajar el show toca engagements/lines, nunca la fila del project — MaMeMi salía último con 154 conversaciones.
  - **Pin de project `p:<projectId>`** — tercer kind en `pins.svelte.ts`. `resolveScope(pins, workspaces, lineIndex, projectIndex)`: `projectIds` = unión de pins directos ∪ projects de líneas pineadas (la superficie de filtro de la API — cero cambios de backend); `projects` = SOLO pins directos, para la excepción del narrowing: **pin de línea = solo esa línea (calendar/money); pin de project = todo el project**. `scopeUnresolved` de calendar/money/contacts extendido a pins de project pendientes de cache.
  - **ScopeStrip**: chip de project (nombre · espacio, click → detalle) + picker en árbol espacio → projects → líneas (click en fila = pin; "pin space" explícito se mantiene). Label: "Bring forward — space, project or line".
  - **⌘K**: grupo "Projects — the shows" entre Lines y Spaces; placeholder "Jump to a project, line or space…"; `onPickProject` → detalle. Copy de la búsqueda del shell alineado.
  - **Calendar**: con 0 líneas y exactamente 1 project pineado, "New performance" presetea ese project.
- **Fixes de camino**: (1) project detail y line detail resolvían el project por slug SIN workspace — colisión cross-workspace latente (slugs únicos por (workspace, entity), ADR-024); ahora slug+workspace, y las líneas del detalle filtran por project id, no slug. (2) El detalle de project suelta su copia local pre-`$lib/api` de fetchJSON (deuda anotada en el header de api.ts) y comparte `activeProjectsQueryOptions` (nav-queries; la MISMA key que ya usaban dialog de creación, contacts y line detail — una cache, cero fetches duplicados).
- **Alternatives rejected**: agrupar el grid por espacio con headers (ruido con espacios vacíos; el chip por tarjeta hace el trabajo); mantener tarjetas de espacio pineadas en la home (el grid ya enseña sus projects — el pin de espacio queda como scope puro en la strip); ordenar por updated_at del API (miente sobre recencia real).
- **Verificación**: svelte-check 0/0 · unit **110/110** (+10 `nav.test.ts`: parsePin 3-way, buildProjectIndex, unión/dedupe de resolveScope, inScope con pin directo) · build limpio · **e2e 15/15 local** + 2 skipped (collab, solo-prod) con smoke actualizado (aria-label nuevo del ⌘K + aserción del grid) · capturas light/dark/pinned/picker/⌘K revisadas (datos reales: MaMeMi primero, 154 conversations · 8 confirmed · 1 hold).
- **Re-evaluate when**: (a) project detail = composición de módulos (re-evaluate a de ADR-056, sigue en Shelf) — la home ya le da entradas; (b) si el pop-in del orden por actividad molesta (los counts llegan tras el primer paint), fijar orden en el primer render; (c) `engagement.line_id` ya existe — si algún día el pin de línea debe filtrar contacts por línea exacta en vez de por project, el dato está.
- **Status**: Firm + implementado 2026-07-12 (noche 2), local, **pendiente deploy junto a ADR-059**.

## [2026-07-13] — ADR-061: Phase 0.9 hardening gate — httpOnly sessions, CSP, error mapper, Sentry PII, rate limit, health, CI
- **Decision**: Implement the full Phase 0.9 external-onboarding hardening gate in one pass, so Hour can open to a curated set of external (non-MüK) workspaces in the coming weeks. Scope chosen for **curated onboarding** (Marco creates each workspace), NOT public self-serve — that keeps the session model at httpOnly cookies + CSP rather than forcing a full `@supabase/ssr` adoption now.
- **Context**: Marco decided to open Hour to external users within weeks (was: internal MüK only). That flips the "before external beta" backlog (localStorage JWT, no CSP, PostgREST error leak, public Sentry endpoint, no CI) from deferred to blocking. Threat model shifts from all-trusted to partially-untrusted users (XSS, error-leak, quota-abuse become real).
- **What shipped**:
  - **httpOnly cookie sessions** (was: access+refresh in localStorage, no refresh flow). Login/refresh/logout/session/token run server-side under `/api/auth/*`. `hour_at` (httpOnly, Secure, SameSite=Strict, TTL=token exp, Path=/) + `hour_rt` (refresh, Path=/api/auth, 60d, rotated each use). `$lib/api.ts`: 401 → single-flight refresh → retry once → bounce. Identity from `$lib/session.svelte.ts` (server `/api/auth/session`), replacing every client-side JWT decode + every `localStorage.getItem('hour_jwt')` presence gate. `$lib/auth.ts extractAccessToken` reads Authorization header first (non-browser clients) then the cookie (browser). The ONLY JWT reaching JS is the ≤1h access token via `/api/auth/token`, for the two cross-origin consumers (Supabase Realtime + `has_permission` RPC) — bounds an XSS steal to the token TTL. Collab WS auth moved from `?token=<jwt>` (leaked into every edge log) to the cookie on the same-origin upgrade.
  - **CSP + security headers**: `kit.csp` mode auto (nonce on SSR, hash on prerendered `/offline`) + `hooks.server.ts` (x-content-type-options, referrer-policy, x-frame-options DENY, permissions-policy, COOP, HSTS non-dev) + same-origin CSRF floor on mutations + per-request `x-request-id`.
  - **Central PostgREST error mapper** `$lib/server/errors.ts` — ~30 endpoints stopped reflecting `err.body` (constraint names, RAISE messages, conflicting key values) to the browser; detail now goes to the structured server log, client gets stable codes. Public/roadsheet anon surface fully opaque.
  - **Sentry PII scrub**: `sendDefaultPii:false` client+server, capability-token URL scrub (`$lib/sentry-scrub.ts`), Replay masking explicit, `/api/sentry-test` dev-only (removed the `?force=1` prod escape hatch — was a quota-burn vector), tunnel rate-limited + size-capped + DSN-checked.
  - **Rate limiting** `$lib/server/rate-limit.ts` (KV fixed-window, fail-open, no-op without binding) on login/refresh/tunnel.
  - **Health checks** `/health/live` + `/health/ready` (Supabase auth/v1/health, 3s timeout). **Structured JSON logging** with request_id.
  - **CI** `.github/workflows/ci.yml` — secretless barrier (svelte-check + unit + build + collab tsc). RLS/e2e stay local (hit prod / need creds) until a staging Supabase branch exists.
- **Alternatives rejected**: (a) Full `@supabase/ssr` + cookie-based Supabase client — more surgery than curated onboarding needs; deferred to when public signup is real. (b) Keep JWT in localStorage + rely on CSP alone — leaves the refresh token permanently exfiltrable by XSS; the hybrid (httpOnly refresh + short-lived JS access token) is the defensible middle. (c) Cloudflare zone rate-limit rule (paid) / Durable-Object limiter (can't live in hour-web — adapter owns _worker.js) → KV counters instead.
- **Rationale**: RLS was already the real security boundary (existing + tested); this pass closes the client-side and transport-side gaps that a partially-untrusted user population opens. The two genuinely cheap high-leverage items (kill sentry-test, add CI) shipped alongside. Curated-onboarding scope keeps it to ~a focused build instead of a session-model rewrite.
- **Verificación**: svelte-check **0/0** (1473 files) · unit **110/110** · collab tsc clean · production **build OK** (caught + fixed: `%sveltekit.nonce%` literal — even in a comment — is incompatible with prerendering `/offline`; removed, kit.csp auto-hashes the inline theme script instead). Adversarial review (5 lenses → verify) run. **NOT yet run: RLS suite + e2e** (need `.env.test` + the login change verified in a browser — Marco runs before deploy). **NOT yet done entonces (manual; runbook actual `build/runbooks/beta-readiness.md`)**: create the `RATE_LIMIT` KV namespace + uncomment the wrangler binding; restore drill; point RLS suite at a staging branch; add a second non-admin fixture user (unlocks RLS scenarios 3/4/5).
- **Re-evaluate when**: public self-serve signup becomes real → migrate to `@supabase/ssr` httpOnly-cookie Supabase client + drop the `/api/auth/token` hole; or if the login rate-limit (10/300s per IP) locks out a shared-office NAT → widen or key differently.
- **Status**: Firm + implemented 2026-07-13, local, **pendiente de: verificación en navegador de Marco (login/refresh/collab) + RLS/e2e + KV namespace, luego deploy** (collab primero, luego web).

## [2026-07-14] — ADR-062 · Modelo de espacio: H1 (espacio = una entidad), el roster es espacios (no un nivel), + campos universales domain/city/logo
> Sesión con Marco montando la portada de espacio (`/h/[slug]/`). Al pensar los fields "en global" (contra los 8 arquetipos del research + `uploads/99-patterns.md`), salió la bifurcación de fondo: ¿un espacio es una entidad, o un contenedor con roster? Grounding: research §2.1 (show-vs-artist), §3.1 (contact book mine/ours), §5 (multi-tenant freelance).

- **Decision**:
  1. **Un espacio = una entidad** (organización o personal), tier de igual rango (§5). Los proyectos cuelgan directos del espacio. **No existe un nivel `acto`/roster** entre espacio y proyecto.
  2. **La multiplicidad ES espacios.** Distribuidor con 5 clientes = 5 espacios (de accounts distintos, es miembro invitado). Productora con 15 artistas = 15 espacios-artista (bajo un mismo account). Mismo primitivo; la agrupación la da el `account` (ADR-029: un usuario cruza N espacios de N accounts).
  3. **La vista-roster/portfolio = el `∑` cross-espacio** (`/h/`, ya sembrado como home sin espacio en el trabajo de esta semana). No es un contenedor de datos, es una VISTA. Sirve al distribuidor (sus clientes) y a la productora (su roster, filtrado por account) con el mismo mecanismo.
  4. **Campos de espacio por capas** (principio anti-Airtable §1.3: columna solo si universal+estable; `custom_fields` jsonb para la cola larga por arquetipo; `settings` jsonb para defaults):
     - Identidad (columnas): name·slug·accent·description ✅ + **`domain`** (enum disciplina) + **`city`** (home base) + **`logo_url`** → migración `2026-07-14_workspace_domain_city_logo`.
     - Fiscal (columnas, **diferido** al módulo Money/Fase 1): razón social·NIF/VAT·dirección·moneda·régimen. Viven en el espacio (es la entidad que factura).
  5. **`domain` conduce el vocabulario y los tipos de proyecto por-arquetipo** (§7): un espacio de música enseña "holds"/"difusión"; uno de teatro "carta de interés"/"distribución". Es el campo load-bearing — por eso enum opinado, no texto libre. El kicker del mockup ("Theatre company · Barcelona") = `domain` + `city`, no campos inventados.

- **Context**: La portada necesitaba saber qué campos son reales vs fabricados. Pensarlo global sacó la bifurcación. El espacio ya se comportaba como "una entidad entre muchas" en la nav recién construida (rail + home sin espacio + portada) → ya íbamos por H1 de facto.

- **Alternatives considered (rejected)**:
  - **H2 — espacio = contenedor con roster** (espacio→acto→proyecto→línea): mete un nivel siempre-uno para la mayoría (compañía/banda/solista = peso muerto), y **rompe al distribuidor** (§3.1: los datos de cliente A y B deben estar aislados; como "actos de un roster" del distribuidor se mezclarían). Rechazado.
  - **H3 — `acto` como tag/agrupación**: infra-modela al artista (que para agencias ES el objeto primario, §2.1). Rechazado.
  - **Nivel `acto` diferido** (primera propuesta de .zerø): innecesario. Marco señaló que un artista es *space-like* (nombre, disciplina, shows, contactos, caché, EPK propios) → **es un espacio**, no un sub-nivel. Correcto y más simple: el nivel `acto` no debe existir.

- **Rationale**: H1 es la columna vertebral que el research pide (el moat = "1 personal + N organizaciones", §5/§10.2) y lo que ya construimos. `domain` en el espacio (no en un acto) queda limpio incluso para una productora multi-disciplina (espacios con `domain` distinto). La única diferencia real distribuidor↔productora es el **default de compartición** (aislado vs compartido), y lo fija la propiedad del `account` + la frontera privado/compartido que de todos modos hay que tener (§3.1) — no un nivel de datos.

- **Re-evaluate when**: aparezca un caso que "otro espacio" no cubra (p. ej. un show co-producido por dos artistas de la misma productora que deba vivir "encima" de ambos) — improbable; hasta entonces, sin nivel `acto`. La identidad fiscal se columniza al arrancar Money. El enum `workspace_domain` se amplía con `ALTER TYPE ... ADD VALUE` si falta una disciplina.

- **Status**: Firm + implementado 2026-07-14. Migración `workspace_domain_city_logo` (columnas additive, nullable) + `update_workspace_rpc` (owner/admin, jsonb patch) + PATCH `/api/workspaces/[id]` + `EditWorkspaceDialog` (name·discipline·city·color·description; el lápiz del masthead lo abre, on-save invalida `['workspaces']`). La portada muestra `domain · city`; sin disciplina cae a la ciudad sola, y si no hay ni disciplina ni ciudad oculta el kicker (nada de fallback a `kind` — ejes ortogonales). MüK poblado (theatre/Barcelona). **Pendiente**: upload de `logo` (R2 + `img-src` CSP), poblar el resto de espacios, identidad fiscal (con Money), org-accounts formales (Fase 1), y la verificación en navegador de Marco (el PATCH autenticado no se conduce headless). `svelte-check 0/0` + build OK + dry-run del patch jsonb verificado.

## [2026-07-14] — ADR-063 · Modelo de estructura: lente (lee) vs módulo (edita en línea) vs tarea (verbo); 3 niveles de edición; la lente no posee lógica de edición (opción 2)

> Sesión con Marco afinando la nomenclatura de estructura tras unos días usando la app. Cierra la deriva de nav (ADR-009 → 057) dándole por fin definición canónica a los tres términos que se usaban sin definir. **La versión viva y completa está en `build/structure-model.md`** — esta entrada es el registro de la decisión; el doc es la referencia que no se debe perder.

- **Decisión** (los términos quedan fijos):
  - **Lente** = superficie de solo lectura / agregación. Cross-contenedor, scopeable por pins. **No posee lógica de edición propia.** El home `/h/` es la lente más ancha (ADR-062: "es una VISTA, no un contenedor").
  - **Módulo** = sección compositiva **solo a nivel línea**, elegida por el `kind`. Es la superficie de edición-en-contexto de la línea. **Nada por encima de la línea compone módulos.** Catálogo: Calendar · Contacts · Money · Notes · Materials · People · Road sheets (+ Tasks con D3).
  - **Tarea** = capa-verbo, no un dominio de dato. Polimórfica (project / línea / performance / engagement). Nunca lente. Se manifiesta como módulo + next-action inline en engagement (ya vivo) + feed de la lente Agenda.
  - **Contenido editable del espacio / del project** = campos propios del contenedor. **No son módulos.**
  - **Split**: se edita en un contenedor (3 niveles: espacio → project → línea/módulos); la lente solo muestra.
  - **Opción 2 (elegida)**: la lente puede *hospedar* el editor de la entidad inline (comodidad), pero no define edición propia. Reconcilia los editores inline de hoy en Money / Calendar / Contacts (ADR-046 / 043 / 044): son el editor de la entidad hospedado, no lógica de la lente.
- **Refina / resuelve**:
  - **ADR-056**: los assets canónicos (rider técnico, dossiers) y el cast son **contenido del project**, no del módulo de línea; el módulo Materials / People de la línea es vista/adaptación que lee del canónico del project (intención original de ADR-009).
  - **Re-evaluate (a) de ADR-057** ("¿project detail = composición de módulos?") → **No.** Project detail = su contenido + sus líneas + lentes scopeadas. Los módulos se quedan en la línea.
  - **Mata la lente Archive** (nunca especificada; placeholder de ADR-009).
- **Dirección (no implementada, a validar con uso)**: reducir a 3 lentes-concern — **Time** (Agenda + Calendar en una entrada, toggle lista↔grid; **NO borrar el grid** — hace detección de conflictos que la lista no), **People** (Contacts + comms como timeline por persona), **Money**. Cuarta lente **Work/Flow** solo si aterriza D3.
- **Por qué**: los tres términos se usaban sin definición canónica → cada rediseño los resignificaba y el modelo derivaba. Con el split lectura/edición + "módulos solo en línea" + "tarea = verbo" el modelo deja de derivar. Marco: unos días de uso real bastaron para ver los puntos de conflicto que lo motivan (no hizo falta el mes entero).
- **Re-evaluate when**: el uso real diga si Agenda y el grid de Calendar son la misma superficie (→ fusionar Time) o no (→ mantenerlas separadas); D3 (decidir Work/Flow + si Agenda mezcla tasks con events); aparezca un concern que no sea ni lectura transversal ni contenido de entidad.
- **Status**: **Firm** (el modelo). La reducción de lentes es **dirección**, no implementada. Doc vivo y canónico: `build/structure-model.md`.

## [2026-07-14] — ADR-064 · `workspace.kind` (personal/team) es vestigial: solo/compartido es emergente, mío/cliente es el account
> Sale de ADR-062/063 al arreglar el kicker del masthead: `kind` se colaba como etiqueta ("Personal/Team space") mezclando ejes. Marco: "¿hace falta esta diferenciación? ¿qué diferencia real hay?"

- **Decision**: `workspace.kind` NO es un tipo de espacio con valor de producto. Las distinciones reales viven en otro sitio:
  - **mío vs cliente** → propiedad del **`account`** (mi account personal lo posee = mío; invitado en un workspace de otro account = cliente). ADR-062/029.
  - **solo vs compartido** → **emergente** de `workspace_membership` (1 miembro vs N). Invitar a alguien lo hace compartido; es un hecho de membresía, no un cambio de tipo.
  - **casa del usuario** → el home sin espacio (`∑` / `/h/`, ADR-062) + el **account personal**.
  Se deja de decidir nada de producto sobre `workspace.kind`.

- **Context**: `kind` no gatea NADA de seguridad (la RLS es por membresía; verificado). Solo tenía dos usos, ambos cosméticos: el saludo del home (heurística "busca el workspace personal para sacar el nombre") y una etiqueta en settings ("Personal/Team workspace" + role-badges fabricados por kind). Además no está bien puesto: `create_workspace` mete `kind='personal'` fijo → que MüK/Demo sean `team` viene de otro camino. Y de nombre se solapa con `account.kind` (que sí es real).

- **El workspace personal NO es vestigial**: un artista solista usa su propio espacio como su acto. Ejemplo real: **"Marco Rubiol" es un proyecto de cançó d'autor**, un espacio de pleno derecho. Confirma ADR-062 (artista = espacio). Lo que sobra es el *tipo* `kind`, no el espacio.

- **Alternatives (rejected)**: (a) mantener personal/team como tipo visible — mezcla ejes ortogonales y confunde con `account.kind`. (b) auto-flip `kind` al invitar a alguien — parche sobre un campo que no debería decidir nada.

- **What changed (fix, 2026-07-14)**: quitada la dependencia de `kind` en los dos usos —
  - `HomeView` saludo: el nombre sale solo del usuario (display name → local part del email), sin buscar "workspace personal".
  - `settings` ("Workspaces & roles"): quitada la etiqueta "Personal/Team workspace" y los role-badges fabricados por kind (los roles reales necesitan el endpoint de members, pendiente).
  La **columna `kind` se deja inerte**, marcada para borrar en una limpieza (borrarla es migración + toca el auto-workspace de signup + la sección de roles de settings).

- **Re-evaluate when**: se rehaga el signup (¿sigue auto-creándose un workspace personal, o el usuario crea su primer espacio a mano?) y la sección "Workspaces & roles" de settings (wire a membresía real) → ahí `DROP COLUMN kind` + `DROP TYPE workspace_kind`.

- **Status**: Firm + usos arreglados 2026-07-14 (`svelte-check` 0/0). Columna `kind` inerte, pendiente de borrado en limpieza.

## [2026-07-14] — ADR-065 · Nomenclatura de la capa de lectura: Desk (home/digest) · Calendar · Contacts · Money; módulo cast/crew = Team

> Sesión con Marco afinando nombres tras fijar el modelo (ADR-063). Pone nombres definitivos al sub-punto "dirección Time/People/Money" de ADR-063. Versión viva: `build/structure-model.md § Read surfaces / § Lens set`.

- **Decisión**:
  - **Capa de nav = 1 home + 3 lentes**: **Desk** (home) · **Calendar** · **Contacts** · **Money** (las 3 lentes por ⌘K).
  - **Desk NO es una lente, es un *digest* cross-concern.** Una lente corta por UN concern (Calendar = fechas, Contacts = tu red, Money = dinero) y posee ese dominio. Desk cruza TODOS filtrando por urgencia ("qué me reclama + lo siguiente + tareas") y **no posee dato propio** — se calcula sobre las lentes + tareas. Por eso es el home (orientación) y no una 4ª lente en ⌘K; meterlo como lente sería error de categoría (un filtro-de-relevancia entre filtros-de-dominio). Detalle: `structure-model.md § Read surfaces`.
  - **Desk** (antes "Agenda"; antes el pill "Today" de ADR-033): revive el nombre de ADR-008 —diseñado para exactamente esto: "what's on your plate: tasks, upcoming gigs, pending money, waiting items"— descartado en su día por no haber entidad task, recupera su razón justo cuando las tareas vuelven. "Agenda" se descarta: en ES/CA/FR significa *calendario* y se confundía con la lente Calendar. "Today" descartado: la vista no es solo de hoy (tareas planificadas o no).
  - **Contacts** = tu red de booking / difusión — **personas Y organizaciones** (teatros, ayuntamientos, festivales): un contacto puede ser un individuo o una entidad. Comms se pliega dentro como timeline por contacto (dirección ADR-056).
  - **Se descarta la fusión "Time"** (Agenda+Calendar en una lente): con Desk claramente ≠ Calendar, la redundancia que la motivaba desaparece; quedan separadas (ahora/triage vs planificar), gap que D3 solo ensancha.
  - **Módulos de línea** (siguen a las lentes): módulo de difusión de la línea = **Contacts** (= la lente Contacts scopeada a la línea); módulo cast/crew = **Team** (cross-arts: cast+crew / músicos+equipo de gira). En Settings, el acceso de usuarios-de-la-app se llama **Members/Access**, no "Team".
- **Desvío "People" revertido (mismo día):** se probó nombrar la lente **People** (más cálida/clara) y renombrar el módulo de difusión a People + el de cast/crew a Team. Se revirtió al ver en la app real que la lente contiene **organizaciones** — *un teatro no es "people"*. "Contacts" cubre individuo Y organización; "People" era falso para media lista. La propia app lo delataba (contador "157 contacts"). **Team se queda** (buen nombre de por sí, independiente del desvío).
- **Por qué**: "Agenda" mentía (suena a calendario) → Desk. "People" mentía en la otra dirección (la lente tiene orgs) → Contacts. Team para cast/crew nombra bien "quién ejecuta el show" y no colisiona con Contacts. Módulos que siguen a lentes + "Desk = digest, no lente" = cero ambigüedad.
- **Set final**: **Desk** (home) · **Calendar** · **Contacts** · **Money**. Módulos de línea: Calendar · Contacts · Money · Notes · Materials · Team · Road sheets.
- **Re-evaluate when**: D3 (tasks) → si Desk necesita separar tasks de events, o si aparece la 4ª lente Work/Flow.
- **Status**: Firm + **renombres aplicados 2026-07-14, cero legacy** (`svelte-check` 0/0 · unit 110/110). Aplicado: ruta `/agenda`→`/desk` (301 redirect), lens store `today`→`desk`, ⌘K + labels + títulos (**Desk · Calendar · Contacts · Money**), `AgendaBoard`→`DeskBoard`, y el módulo cast/crew `PeopleModule`→`TeamModule` + su key `people`→`team` (código + DB). La lente de difusión **se mantiene en Contacts** (ruta `/contacts`, key de módulo `contacts`), tras revertir el desvío People. **Pendientes RESUELTOS 2026-07-16:** (1) la migración inversa `people`→`contacts` ya no hace falta — sondeada la DB, **0 líneas** con la key muerta (de las 6 visibles al usuario de test; la de `demo` queda fuera de su RLS); (2) desplegado y verificado esta noche (301 `/agenda`→`/desk` vivo, e2e 19/19 contra prod). Texto original del pendiente, como registro: (1) **migración inversa en DB** — la migración de esta mañana dejó la key de booking en `people`; el código ya volvió a `contacts`, así que hay que correr el swap inverso `people`→`contacts` (dejando `team`) para que la DB cuadre: `UPDATE line SET modules = (SELECT jsonb_agg(CASE elem #>> '{}' WHEN 'people' THEN to_jsonb('contacts'::text) ELSE elem END) FROM jsonb_array_elements(modules) AS elem) WHERE modules @> '["people"]';` (2) deploy + verificar navegador (rutas + 301 + road sheets intactos) + e2e. Doc vivo: `build/structure-model.md`; work-list de diseño: `build/screens-inventory.md`.

## [2026-07-16] — ADR-067 · URL architecture v2: espacio = short-id de máquina + alias opcional validado; lentes sin espacio; scope en query

> Numeración: nació como "ADR-066" en paralelo con el ADR-066 de provenance de deploys (misma noche, otra sesión); renumerado a 067 al detectar la colisión. El commit `4cda574` dice "(ADR-066)" en su mensaje — historia ya empujada, léase 067.

> Sesión con Marco explorando el modelo de URLs al preparar la apertura a más de un cliente (la gente ya puede crear espacios). Reabre ADR-022 y ADR-024 en UN punto — el segmento de espacio — y ratifica el resto. Principio que gobierna todo: **ids donde hay política, nombres donde hay dueño** — el path dice *qué miras*, la query dice *cómo lo miras*, y ningún nombre bonito es portador de identidad (los nombres se muestran, los ids resuelven).

- **Context**: el slug de workspace era único global elegido por el humano (`slugify(name)` en `create_workspace` y `handle_new_user`) → el único namespace *disputado* del sistema: dos compañías reales llamadas igual (dos "MOCIA") no podían tener ambas su nombre como dirección; first-come squatting; lista `RESERVED_WORKSPACE_SLUGS` en mantenimiento eterno (cada ruta top-level nueva compite con nombres de espacio). Además las rutas de lente (`/h/:ws/desk|calendar|contacts|money`) mentían: el segmento de espacio no filtraba nada (el scope son los pins, ADR-038/057) — "no sé dónde estoy". Trilema estructural: nombre-bonito-global / nadie-pierde / nadie-arbitra — elige dos. La única salida que disuelve la categoría entera de problemas: desacoplar identidad de nombre. Dentro de un espacio NO hay política (es tu casa): la unicidad intra-espacio de proyectos/líneas es *deseable* (hard reject ADR-024 se queda).
- **Decisión** (5 partes):
  1. **Segmento de espacio = short-id de máquina.** `workspace.slug` conserva columna y unicidad global, pero deja de elegirlo el humano: 8 chars hex de `gen_random_uuid()` en `create_workspace` + `handle_new_user` (el hex nunca colisiona con palabras de ruta). El nombre visible (`workspace.name`, sin UNIQUE) queda libre del todo: N compañías "MOCIA". Los 4 espacios existentes se **grandfathean** (conservan su slug humano; regenerable a mano si algún día se quiere pureza).
  2. **Alias opcional con flujo completo** (solicitud → validación → aprobación): `workspace.alias` (nullable, unique parcial, mismo formato que slug, reservados vetados, cross-check contra slugs vivos). Owner/admin del espacio lo solicita desde el editor del espacio → `workspace_alias_request` (pending, con `workspace_name` snapshot) → **platform admin** (`user_profile.is_platform_admin`) aprueba/rechaza (`review_workspace_alias`). El alias resuelve *inbound* (redirect a la forma canónica); **nunca se emite** en links internos ni en Copy link.
  3. **Canónica = forma id** — *por ahora* (decisión provisional de Marco, re-evaluar abajo). Todos los builders internos y el Copy link emiten slug (short-id o grandfathered). Razón: los alias son reasignables por diseño → un link compartido con alias podría acabar apuntando al espacio equivocado; con id canónico ningún enlace compartido puede traicionar.
  4. **Lentes sin espacio**: `/h` = **Desk home** (digest, ADR-065 "the home IS Desk") · `/h/desk` (vista completa sin cap) · `/h/calendar` · `/h/contacts` · `/h/money`. El segmento de espacio queda SOLO donde es verdad (la entidad vive en un espacio y el slug lo necesita para resolverse, ADR-024): portada `/h/:ws/`, entidades `/h/:ws/project/...`, settings. Rutas de lente viejas → redirect.
  5. **Scope en query**: `?scope=tok,tok` sincronizado en vivo (replaceState, sin spam de historial) en home + lentes; pins vacíos = sin param. La URL de lente es honesta Y compartible (barra de direcciones o botón Copy link = nivel 3 de ADR-022 activado en vivo). **Adenda (misma noche, propuesta de Marco): la URL habla slugs cualificados, el store guarda identidad.** Los tokens en la URL son legibles — `s:muk-cia` · `p:muk-cia/mamemi` · `l:muk-cia/mamemi/gira-26-27` (la cadena de contenedores de ADR-024 garantiza unicidad; mismo modelo mental que las URLs de entidad) — mientras `hour_pins`/localStorage sigue en UUIDs (el contrato del store: un rename jamás pudre estado guardado). La frontera de la URL traduce en ambos sentidos contra las caches de nav: uuid→cualificado al escribir (self-heal real ante renames: la barra se reescribe con el slug vivo), cualificado→uuid al leer. Tokens legacy con uuid (links ya copiados) resuelven para siempre; un token cualificado que no resuelve con las caches asentadas (link viejo tras rename/revoke) se descarta con gracia. Se descartó dar short-ids a project/line: habría exigido migración+backfill para un problema que las caches ya resuelven gratis.
- **Alternatives (rejected)**: (a) unicidad global + hard reject (status quo GitHub/Slack) — suficiente Phase 0, pero clientes ya crean espacios y el squatting/segunda-clase es real; (b) slug+discriminador `mocia-x7k2` — asimetría o ruido para todos; (c) ID opaco en TODAS las URLs (Supabase) — mata clean URLs también donde el nombre sí tiene dueño; (d) scope en el path (`/h/<scope>/desk`) — al cruzar a una entidad apila prefijos o rompe canonicidad (los slugs de entidad necesitan el espacio para resolverse) y el estado edición jamás va a URL: la promesa "URL = estado completo" es intermitente por construcción; (e) namespace de propietario `/h/@anna/mocia` — mete una persona en la URL de una compañía y la colisión vuelve a nivel org; (f) resolución per-user del slug — rompe exactamente para la persona núcleo de Hour (freelance en dos espacios homónimos) y una misma URL significaría cosas distintas por viewer.
- **Qué sobrevive de ADR-022/024**: los 3 niveles de URL-ness intactos (el scope-query es el nivel 3 activado); URLs canónicas de entidad intactas; slugs de proyecto/línea limpios, únicos por contenedor, hard reject + `previous_slugs` redirect en rename. `RESERVED_WORKSPACE_SLUGS` pasa de gate-de-signup a gate-de-alias (flujo poco frecuente y supervisado).
- **Re-evaluate when**: (1) **canónica id vs alias** — tras uso real con clientes: si los links compartidos con id generan fricción visible, reconsiderar emitir alias cuando exista (Marco: "por ahora id, ya veremos"); (2) self-serve del alias (validación automática) cuando el volumen de solicitudes moleste al flujo manual; (3) ~~acortar tokens de scope~~ — resuelto la misma noche por la adenda de slugs cualificados (punto 5); queda solo: si algún día duele que un link de scope compartido muera tras un rename, cablear `previous_slugs` en las caches de nav para rescate inbound.
- **Status**: live — implementación en curso 2026-07-16 (migración `2026-07-16_workspace_shortid_alias.sql` + rutas + shell).

---

## [2026-07-16] — ADR-066 · Provenance de deploys: se despliegan commits, no working trees (guard + build stamp en /health/live)

> Sale de un fallo real de esta sesión: se pidió "ponte al día y dime en qué punto estamos" y el informe salió **mal**, con confianza, porque los docs decían una cosa y producción hacía otra. No fue descuido de nadie al escribir: es una propiedad del tooling.

- **El problema**: `wrangler deploy` sube **lo que hay en disco**, no una ref de git. Nada ata un deployment a un commit. El 2026-07-14 se desplegó el trabajo de scope-v2 **sin commitear**: durante dos días git y prod contaron historias distintas, y `_context.md` listaba ADR-059/060/061 como "pendiente de deploy" cuando llevaban vivos desde entonces. El registro mintió, y cualquiera que lo leyera (persona o agente) heredaba la mentira. Coste medido: una sesión entera de análisis sobre una premisa falsa.
- **Decisión** — dos mitades, ambas en el repo:
  1. **Prevención** — `scripts/assert-clean-tree.mjs`, encadenado con `&&` dentro del script `deploy` de web y collab. Rechaza el árbol sucio; avisa si HEAD no está pusheado (un SHA que solo existe en una máquina no lo resuelve nadie). Excepción deliberada: `ALLOW_DIRTY_DEPLOY=1`.
  2. **Verificación** — `buildStamp()` en `apps/web/vite.config.ts` graba `{sha, dirty, builtAt}` en el bundle; `/health/live` lo sirve. "¿Qué hay en producción?" pasa a ser un curl. `dirty: true` marca honestamente un build salido de un árbol sucio (ese SHA no lo reproduce).
- **Por qué las dos**: el guard solo previene (y tiene escape hatch); el stamp solo diagnostica. Juntas cierran el lazo: no se puede desplegar sin commit, y si alguien fuerza la excepción, prod lo confiesa. Ninguna de las dos sola habría evitado el 07-14.
- **Por qué encadenado y no hook `predeploy`**: pnpm 10 **no ejecuta scripts `pre*`** por defecto (no hay `.npmrc` con `enable-pre-post-scripts`). Un hook habría sido un guard decorativo que nunca corre — el peor resultado posible, porque además tranquiliza.
- **Regla operativa**: **antes de creerte cualquier doc sobre qué está desplegado, `curl /health/live`.** El doc es una afirmación; el stamp es el hecho. Escrito también en `build/runbooks/beta-readiness.md § 2b`.
- **Alternativas descartadas**: taguear cada deploy en git (disciplina manual, se olvida — el mismo fallo con otro nombre); CI-only deploys (correcto a futuro, pero necesita staging + secretos, Phase 1); no hacer nada (el fallo ya se materializó una vez y costó una sesión).
- **Re-evaluate when**: cuando el deploy pase a CI (Phase 1) — ahí el guard se vuelve redundante porque CI solo despliega refs, pero el stamp sigue valiendo (y más, con varios entornos).

## [2026-07-17] — ADR-068 · Muere el pin manual y el digest cross-space: el scope se construye en rail + ⌘K, y todo camino de scope aterriza en /h/desk

> Sesión con Marco tras estrenar el hall (`/h` saluda). Al probar el flujo real: el digest cross-space (saludo + agenda capada + grid con chips PIN) resultó una página intermedia que duplicaba a Desk, y la UI de pin manual (chips en cards, ScopeStrip "All spaces", pin del breadcrumb) era una segunda manera de construir scope compitiendo con el rail — "esta funcionalidad ya no la tenemos ni la queremos".

- **Decisión**:
  1. **El digest cross-space desaparece.** `HomeView` pasa a ser **portada-only** (`/h/[ws]/`): masthead del espacio + su agenda 7-días + sus proyectos. El saludo/greeting de HomeView, el hint "pin what you live in" y el orden pinned-first mueren con él (orden = actividad).
  2. **El hall es la única home**: `/h` saluda y su puerta "posa'm al dia" va **directa a `/h/desk`** — Desk ES la superficie de ponerse al día (ADR-065), sin página intermedia.
  3. **Todo camino de scope aterriza en Desk**: las filas del rail (Everything, guardados, recents) y el Apply del ⌘K hacen `pins.set(...)` y, si no estás ya en una lente, `goto('/h/desk')`. Desde una lente, re-filtra en sitio. Un click de scope siempre ENSEÑA la vista scopeada.
  4. **Muere la UI de pin manual, entera**: chips PIN de las cards, `ScopeStrip` (borrado, 507 líneas), pin del breadcrumb (+ su campo en el store). **El STORE de pins sigue siendo el motor de scope** — rail, ⌘K, `?scope=` de la URL, resolución en lentes: todo intacto. Lo que muere es el gesto, no el modelo.
- **Por qué**: dos maneras de construir scope (pins manuales vs rail/⌘K) confundían — la nueva (rail) ganó por uso; y el digest era un Desk capado con otro nombre — dos superficies de catch-up es una de más. Menos superficies, mismos datos.
- **Supersede parcialmente** ADR-057/060 (la parte de "pins colocados sobre el contenido" como UI; el grid projects-first sobrevive en la portada) y la adenda hall de ayer (el reveal in-place duró un día; el store `hall.svelte.ts` que lo soportaba, borrado).
- **Re-evaluate when**: si con uso real se echa de menos pinnear una entidad *desde su página* (el gesto rápido "vivo en esto"), la vuelta barata es una acción en ⌘K contextual, no resucitar chips.
- **Status**: live — aplicado 2026-07-17 (svelte-check 0/0 · unit 110/110).
- **Status**: **live** — commit `314d066`. Pendiente de que llegue a producción con el próximo deploy de árbol limpio: hasta entonces `/health/live` responde `{"ok":true}` sin `version`, que es en sí el síntoma que cura.

## [2026-07-17] — ADR-069 · Norte del producto: la capa de IA proactiva es la finalidad; la UI es la superficie manual

> Declarado por Marco en la revisión conjunta 1 de la pasada diseño+datos (2026-07-17), como fundacional: *"todo lo que estamos construyendo es para que este flow funcione"*. Pidió explícitamente que quede en los archivos.

- **Decisión**: Hour se construye para que una IA con el contexto completo del estado (bolos, contactos, conversaciones, dinero, tareas) **facilite proactivamente**: detecte oportunidades y proponga acciones concretas, siempre con consentimiento. El ejemplo canónico (de Marco, verbatim en espíritu): *"he visto que tienes un bolo dentro de un mes en París y 20 contactos que normalmente están en París — ¿quieres que les enviemos un email?"*. La UI completa (lentes, módulos, detalle de entidad) es la superficie manual sobre los mismos datos — necesaria, pero no es la finalidad; es lo que hace el flow posible y auditable.
- **Implicaciones ya presentes en el modelo**:
  - `task.origin = 'ai'` (migración 2026-07-17): las propuestas de la IA aterrizan como tareas sugeridas, nunca como acciones ejecutadas por su cuenta.
  - La frase de estado del hall (`/h`) es la **primera superficie de voz de la IA**: computada por plantillas hoy, compuesta por IA después — siempre verdad derivada de datos, nunca decoración. Si un día miente, la confianza en toda la capa muere.
  - Patrón **consentimiento primero**: la IA propone ("¿quieres que…?"), el usuario aprueba, el sistema ejecuta. Mismo contrato que .zerø con Marco.
- **Qué reordena en el roadmap de datos** (`build/screen-data-spec.md § Schema gaps`): los dos gaps que más bloquean el flow suben de "mejora" a **camino crítico** — #2 log de conversación de engagement (la IA necesita la memoria de la negociación para proponer con criterio) y #1 organizaciones (razonar "contactos que suelen estar en París" pide red consultable de personas/orgs/lugares).
- **Alternativas descartadas**: app como herramienta manual pura (esa UI ya existe en decenas de tools; el diferencial es la capa que piensa contigo); IA como bolt-on al final (el modelo de datos tiene que diseñarse legible-por-IA desde ya — este ADR es criterio de priorización, no una feature futura).
- **Re-evaluate when**: al diseñar la primera feature de IA real: runtime (Workers AI vs API externa), coste, y privacidad de datos de terceros (los engagements contienen personas reales).
- **Status**: firm — es el criterio contra el que se priorizan producto y schema.
- **Amended 2026-07-18 (ADR-078 §7)**: paridad estricta de capacidades — la IA no tiene ningún write path que la UI no tenga; toda propuesta es ella rellenando los mismos formularios/entidades que el usuario puede rellenar a mano. *Si una propuesta de IA no se puede reproducir clicando, falta UI, no falta IA.*

## [2026-07-17] — ADR-070 · Modelo de tareas: anytime / from / due+lead — la urgencia es derivada y el lead lo propone la IA

> Sale de la revisión conjunta 1 (pantalla Desk — "la menos útil del uso real estos días"). Marco trae su modelo personal de tareas — el del Zerø System: Queue sin fecha, `@from:`, `@due:`, sección Deferred que auto-aflora — y Hour lo adopta: semánticas ya validadas por años de uso real, no un modelo inventado.

- **Decisión** — tres tipos de tarea + una regla de salida:
  1. **Anytime** (sin fechas): cola tranquila al final del Desk, nunca grita.
  2. **A partir de** (`from_at`): con from futuro la tarea **duerme** — invisible para el Desk, visible solo en la lista de su entidad marcada deferred. Al llegar la fecha aflora sola y pasa a ser "tarea que hay que hacer".
  3. **Antes de** (`due_at` + `lead_days`): la compleja. `lead_days` = "como máximo, cuántos días antes se vuelve urgente". **Nunca obligatorio**: la IA lo propone (título + contexto: "enviar rider" ≈ 3, "reservar furgoneta de gira" ≈ 30), el humano corrige con un toque. **NO hay taxonomía esfuerzo/energía** — un solo número; la capa de metadatos-de-pereza de los GTD-tools se evita a propósito.
- **Regla de salida en Desk**: una tarea aparece en `max(from_at, due_at − lead_days)`; escala a urgente al acercarse el due; pasado el due → OVERDUE. **La urgencia es siempre derivada, nunca un flag almacenado** — se recalcula sola al mover due o corregir lead.
- **Transparencia del lead IA**: la fila muestra "aflora el {día}" calculado y editable — lo que la IA decidió está a la vista, no escondido. Mismo contrato de confianza que la frase del hall y las propuestas `origin='ai'` (ADR-069): si la IA decide en silencio y falla, muere la fe en el Desk entero.
- **Schema delta** (primer gap materializado de la pasada diseño+datos): `task.from_at timestamptz` + `task.lead_days smallint` (+ CHECK `from_at <= due_at` cuando ambos). Todo lo demás es comportamiento, no schema.
- **Sin backfill**: los next-actions de engagement siguen siendo engagements esta fase — tasks los subsumirá cuando el modelo se pruebe en uso, no antes.
- **Status**: firm. Build despachado en tres prompts, hoy archivados: `build/archive/2026-07-task-model-prompt.md` (schema + API — va primero), `build/archive/2026-07-desk-prompt.md` (UI, depende del anterior), `build/archive/2026-07-desk-design-prompt.md` (diseño).

## [2026-07-17] — ADR-072 · Calendario: conflictos por personas, disponibilidad con estados, viajes y días-fuera — y la simetría con el individuo

> Numeración: nació como "ADR-071" en colisión con el ADR-071 de la task entity (misma noche, sesión paralela — segundo choque tras 066/067); renumerado a 072 al detectarlo, por ser el de menos referencias.
> Revisión conjunta 1, pantalla Calendar. Todo salido del uso real de Marco — gestionando su compañía Y siendo parte de otras — no de suposiciones. Detalle operativo: `build/screen-data-spec.md § Calendar` + `§ Schema gaps #5/#6/#8`.

- **Decisiones**:
  1. **Conflicto = personas compartidas, no fechas coincidentes.** Dos eventos el mismo día chocan solo si comparten gente (roster = `cast_member` del project − sustituciones + `cast_override` + `crew_assignment`). Degradación honesta: sin datos de equipo, "posible conflicto — sin datos", nunca choque confirmado (mismo contrato de verdad que la frase del hall).
  2. **Disponibilidad/blackout como entidad, dos niveles + certeza**: `availability_block` con `person_id` nullable (null = compañía entera) y `certainty` unavailable|tentative ("el 8 no sé si puedo, en duda"). Alimenta chips del calendario, motor de conflictos y las propuestas de fechas de la IA (ADR-069).
  3. **`date` cuelga en cascada — opción C** (project* + line? + performance?), elegida sobre solo-línea (fuerza contenedores opcionales), solo-proyecto (la carencia actual) y padre polimórfico (encarece queries/RLS sin comprar nada). Es el patrón que `performance` ya usa. Regla clave: **atar específico, ver agregado** — dónde se ata es dato, dónde se ve es vista. Migración: `date.line_id` + `travel_direction`.
  4. **Viajes ida/vuelta**: `date` kind `travel_day` + dirección (outbound|return|leg), ligados a su performance. **La IA los propone** desde home base (`workspace.city`/`person.city`, ya existen) + hora del bolo + montaje: "bolo a las 22h con 5h de montaje → sales por la mañana; a las 10h → sales el día antes". Propuestas con consentimiento, como todo (ADR-069).
  5. **Días-fuera (away-days) = SIEMPRE derivados, nunca almacenados**: bolo lunes + bolo miércoles a 1000 km ⇒ el martes estás fuera aunque no haya evento. Banda calculada en el calendario. Consumidor directo: **dietas** — días-fuera × personas en carretera ⇒ propuestas de `expense` categoría `per_diem` (el enum ya lo tenía). La tarifa vivirá con la identidad fiscal (gap #3).
  6. **Simetría de persona** (requisito de Marco: la herramienta debe servir a un actor/técnico gestionando su propio calendario): el modelo 1-5 ya es simétrico — los conflictos por personas cazan SU doble-booking entre compañías, el blackout personal es su disponibilidad, `person.city` su base. La pieza que faltaba y se descubrió en esta pasada: **nada une `auth.users` con `person`** → gap #8 (`user_profile.person_id`, claim por email). Sin ese puente, "mis bolos / mis conflictos / mi blackout" no resuelven.
- **Status**: firm — dirección de producto; las migraciones (#5, #6, #8) se consolidan con el resto de la pasada.

## [2026-07-17] — ADR-073 · Contacts: último contacto en la lente, organizaciones como afiliación datada, y las reglas del libro de contactos

> Revisión conjunta 1, lente Contacts — la que Marco menos ha vivido, así que el pase se hizo contra `research/profiles/` (06 distribuidora freelance + 99-patterns). Detalle: `build/screen-data-spec.md § Contacts` + `§ Schema gaps #1/#2`.

- **Decisiones**:
  1. **La lente muestra solo el último contacto** (una columna, estilo tranquilo); el historial completo vive en la ficha del contacto (necesita el log, gap #2). Write path mínimo ya construible: sello de `last_contacted_at` al cambiar status + gesto "contactado hoy"; `first_contacted_at` una sola vez.
  2. **Tags aparcadas** — `custom_fields.tags` era herencia del seed que nadie conocía; para la IA valen más los campos estructurados (org, ciudad, temporada). Se reabre solo con necesidad real.
  3. **Organizaciones (gap #1), dirección fijada**: actor jurídico ≠ `venue` (lugar físico); **la afiliación persona↔organización es DATADA** — los programadores cambian de teatro constantemente y la relación sigue a la persona (research 99-patterns). Cubre el caso Lyon/París: `person.city` (vive) + ciudad de su org (trabaja) = "dónde lo encuentro", sin tabla extra de sitios. Forma fina en S2 (engagement detail y facturas la necesitan).
  4. **Toggle de agrupación por contacto** (una fila por persona, proyectos como chips) además de por conversación.
  5. **Del research** (aportado por el pase crítico, aceptado vía "continue"): procedencia de feria + cola post-feria (entran en el log del gap #2: kind=meeting + referencia de evento + `direction` inbound|outbound); **frialdad calibrada por temporada** (ciclos de 9-18 meses — jamás urgencias semanales de CRM SaaS; dormant es reposo, no fracaso); **frontera dura del libro de contactos para la IA** — solo contactos del scope, borradores artesanales uno a uno, nunca blast (fijada en la spec como regla del norte ADR-069); el import (`build/import/`) es crítico de adopción — el empty state de la lente apunta ahí.
- **Status**: firm. Build v1 despachado (hoy `build/conversations-prompt.md` + `build/conversations-design-prompt.md`); el model-prompt (orgs + log) espera las formas de S2.

## [2026-07-17] — ADR-074 · Money: pagos registrados, dos verdades por factura (due vs expected) y el cobro en cascada como tarea

> Revisión conjunta 1, lente Money. El dolor del cobrador lo puso Marco desde los dos sombreros: compañía cobrando de ayuntamientos y freelance cobrando de compañías ("hay compañías que te pagan cuando ellas cobran"). Research 99-patterns §1.8: los retrasos de pago son frustración top-3 universal en los 8 perfiles. Detalle: spec § Money + § gaps #3/#9.

- **Decisiones**:
  1. **Pagos con UI**: registrar `payment` (importe, fecha, método, referencia); **"cobrada" SE DERIVA de Σ pagos** — estado derivado sobre flag manual, mismo principio que la urgencia de tareas (ADR-070).
  2. **Dos verdades por factura**: `due_on` (contractual) vs **`expected_on` (realista, gap #9)**. El aging se mide contra la esperada — "47 de 60, normal" calma; "92 de 60" escala y alimenta las alertas del Desk.
  3. **Cascada de expected_on**: comportamiento observado del pagador (media emisión→cobro del historial de payments — cero mantenimiento, el sistema aprende de cada pago registrado) → plazos declarados del pagador (org, gap #1, S2) → **condición en cascada**: se modela SOLO lo que tú sabes (nota de condición + fecha esperada + tarea de seguimiento automática con `from_at` que aflora en el Desk: "pregunta si ya han cobrado"). NO se modelan los cobros del pagador — sería ficción. El loop completo lo acabará llevando la IA (ADR-069).
  4. **Facturación real/PDF: ahora no** (Marco la tiene cubierta fuera) **pero llega "relativamente rápido"** → S2 debe dejar el gap #3 **diseñado y migrable** (identidad fiscal + series de numeración), no solo apuntado. El campo pagador entra ya en el diálogo (`payer_person_id` existía sin usarse; org-capaz tras S2).
  5. Gastos a nivel lente (API unión) + neto por línea + totales por divisa + desglose VAT/IRPF. **Agrupación primaria por línea se mantiene** (la línea es la unidad operativa; proyecto = pins).
  6. **Confirmado también aquí: gap #8 (usuario↔persona) — SÍ**, con la extensión de Marco: *"trabajo con dos compañías, cada una su app — yo veo las dos en la mía, siempre que me compartan"*. Regla del research §3.3: el invitado ve SU participación en cada workspace, nunca el detalle completo de otras orgs. Migración añadida al `calendar-model-prompt.md` (Migration C).
- **Status**: firm. Despachado: `money-model-prompt.md` (migración + APIs — primero) → `money-prompt.md` (UI) · `money-design-prompt.md` (diseño).

## [2026-07-17] — ADR-071 · Task entity construida: D3 + delta ADR-070 en vivo (schema, RLS, API, módulo Tasks, feed en Desk)

> Sesión .zerø autónoma (ultracode) paralela a la de diseño: Marco pidió "construye las tareas" y la sesión ejecutó D3; a mitad de la noche la sesión de diseño escribió ADR-069/070 y despachó `build/archive/2026-07-task-model-prompt.md` — que en un ~90% ya estaba construido. Este ADR registra la implementación y sus decisiones propias; el modelo conceptual es ADR-070.

- **Decisión (qué hay en vivo)**: tabla `task` (migraciones `2026-07-17_task_entity.sql` + `2026-07-17_task_from_lead.sql`, ambas aplicadas vía MCP y verificadas con sondas): padre polimórfico ≤1 de project/line/performance/engagement (ninguno = tarea libre de workspace), `title/note/due_at/from_at/lead_days/status(open|done)/origin(manual|protocol|ai)`, soft-delete, triggers de la casa (updated_at, audit, ws/creator inmutables) **+ padres inmutables** (relink = delete+recreate; cierra el hueco PostgREST-directo sin guardas de coherencia cross-workspace). RPCs `create_task`/`delete_task` (claim-bound + ADR-048; recreada sin overloads al añadir from/lead). API `/api/tasks` (GET/POST/PATCH/DELETE, patrón expense). `$lib/task.ts` con `taskSurfaceState()` — la regla de salida de ADR-070, pura, `now` inyectado, **días-calendario, nunca instantes** (un compare por instante marca overdue un due-today para cualquier viewer al oeste de UTC). UI: módulo **Tasks** en line detail (composer + lista + pliegue done; catálogo/plantillas tour·booking·creation — `MODULES_BY_KIND` intacto: las lines pre-ADR-056 no ganan módulos retroactivos) + sección Tasks en `/h/desk` (quick-add de tarea libre con selector de espacio; dormidas nunca pintan; orden overdue→urgent→open→anytime). Tests: unit 168 · RLS 66 (anon deny, claim-bound, guards exactos 400/22023 vs 403/42501, canario ADR-048, from/lead) · e2e `tasks.spec.ts` 3/3.
- **Acceso (decisión propia)**: RLS **workspace-scoped** (`is_workspace_member`, familia venue/person_note), NO `has_permission` — las tareas son verbos cross-dominio, la tarea libre no tiene project que gatear, y en Phase 0 todos los roles son admin. Gating por rol → lote de hardening 0.9.
- **Revisión adversarial** (4 lentes → verificación, 23 agentes): 14 confirmados, todos aplicados salvo 2 aceptados a Shelf — (a) tareas huérfanas cuando su padre se soft-borra (visibles sin contexto en Desk; volumen Phase 0 ínfimo, se completan/borran a mano); (b) promoción de estilos compartidos TaskBoard/DeskBoard a base.css (no tocar base.css con la pasada visual del shell en vuelo). Entre los aplicados: toggle optimista con rollback (el checkbox no-bound no revierte solo en error), payload del toggle desde el evento (doble click rápido enviaba done dos veces), overdue por día-calendario, composer del Desk con derived-con-override en vez de `$state`+`$effect`, `realIsoDate` a un solo hogar (`$lib/datetime`), vocabulario `desk__*` (no extender el muerto `agenda`), secciones propias con aria-label, statuses exactos en la suite RLS.
- **Fuera a propósito en ese momento**: taxonomía D1 + tags (Phase 0.5), protocol chains ADR-011 (necesitan uso manual primero), escritores `origin=protocol|ai`, **Desk v2** (feed mixto 4 fuentes, money alerts, performance anchors, inbox de consentimiento IA — prompt hoy archivado en `build/archive/2026-07-desk-prompt.md`), edición de from/lead en UI y unificación con `engagement.next_action_*` (ADR-070: sin backfill).
- **Nota de proceso**: dos sesiones .zerø trabajaron el mismo árbol en paralelo esta noche; convergieron (la de diseño citó la migración aplicada en ADR-069 y commiteó la base en `3a4e5d2`). El "Do NOT apply" del prompt se entendió como guarda para agentes externos sin MCP: esta sesión aplicó ambas migraciones por el cauce MCP de la casa, aditivas puras, con sondas de verificación.
- **Re-evaluate when**: (a) Desk v2 (el build despachado) — decidir si la sección v1 se disuelve en el feed mixto; (b) primer escritor `protocol`/`ai` — revisar el gate del RPC (hoy origin siempre manual); (c) si las huérfanas de padre borrado molestan en uso real → cascada de soft-delete en los delete_* de los padres.
- **Status**: live — en el árbol de trabajo, migraciones aplicadas en la DB de producción; pendiente de deploy del Worker (gate ADR-066 + veredicto de Marco).

## [2026-07-18] — ADR-075 · Rename completo: la lente Contacts pasa a Conversations y la entidad `engagement` pasa a `conversation`

> Reabre el naming de ADR-065 con causa: el uso real. Salió en la iteración de diseño del Desk — el módulo de línea decía "conversación" y la lente decía "Contacts", y Marco pidió el análisis greenfield: *"quiero la respuesta como si esta aplicación no estuviera construida"*.

- **Decisión**: rename completo, de una vez — UI, URL, API y base de datos:
  1. **Lente**: Contacts → **Conversations** (ES Conversaciones · CA Converses · FR Conversations — traduce limpio, criterio ADR-065). Ruta `/h/contacts` → `/h/conversations` con redirect 308 (patrón ADR-067). "Contactos" sobrevive donde es verdad: el toggle "por contacto" de la lente y la ficha de persona — es un *concepto* (la libreta = personas ∪ organizaciones), nunca una entidad.
  2. **Entidad**: `engagement` → **`conversation`** (tabla, columnas FK `engagement_id`, enum `engagement_status`, RPCs, políticas RLS, `/api/engagements` → `/api/conversations`, query keys, componentes).
- **Por qué greenfield**: `engagement` suspende el mismo examen que mató a `show` (ADR-036 — opacidad en castellano) y añade el homónimo de marketing. La palabra del dominio, del Desk (sus verbos son de conversación), del log del gap #2 y de la IA es *conversación*.
- **Por qué también la DB**: el norte ADR-069 exige un schema legible-por-IA — tabla `engagement` + producto "conversación" = un diccionario de traducción permanente para cada agente y cada prompt. Y nunca será más barato: un usuario real, cero clientes, precedente de éxito en casa (show→performance, ADR-036).
- **La cicatriz considerada**: line→section→line (ADR-035) se revirtió porque "section" era una palabra peor elegida deprisa; "conversación" sale del uso vivido y del sistema entero — riesgo distinto.
- **No se toca**: `person` (una persona es una persona), los ADRs históricos (historia es historia), las migraciones viejas.
- **`person` examinado en greenfield y CONFIRMADO** (Marco preguntó "¿cómo lo llamarías si hoy fuera el día uno?" — respuesta: igual). Tres razones para no reabrirlo nunca de gratis: (1) nombra un *hecho* (un ser humano) y no una *afirmación de relación* — la misma fila es programador pitcheado, actriz del cast, técnico de crew y pagador de factura, y solo "person" cubre las cuatro sin mentir; (2) el modelo ADR-075 define "contacto" como concepto (person ∪ organization desde tu libreta) — si la entidad se llamara `contact`, el concepto no podría definirse; (3) traduce perfecto en ES/CA/EN/FR sin homónimos. La única deuda greenfield no era el nombre sino la costura user↔person, que el gap #8 ya retrofita (`user_profile.person_id`).
- **Orden operativo en ese momento**: este rename iba ANTES que los builds de UI pendientes (`desk-prompt`, hoy `conversations-prompt`, `money-prompt`) para no construir sobre vocabulario muerto.
- **Addendum 2026-07-17 (ejecución — lo que el prompt no vio)**. Migración `build/migrations/2026-07-17_rename_engagement_to_conversation.sql`, aplicada y verificada contra el catálogo:
  1. **`edit:show` → `edit:performance` entra en el scope** (Marco, 2026-07-17: "renómbralo todo en la misma migración"). Dejar `edit:show` gateando la tabla `performance` mientras nacía `edit:conversation` habría dejado el vocabulario cerrado **medio migrado — peor que viejo entero**. Esto **supersedes la postergación explícita de ADR-036** ("se difiere a Phase 0.9 admin UI"): su motivo declarado —"requiere update masivo de workspace_role.permissions + project_membership"— no existe; son **46 filas** de `workspace_role` y **0** de `project_membership`. Radio real medido: 28 políticas en 8 tablas + 15 funciones. Seguro en caliente: los permisos **no** viajan en el JWT (`custom_access_token_hook` sólo sella `current_workspace_id`), así que `has_permission()` los lee vivos y nadie necesita re-login.
  2. **Sin redirects** (Marco): pre-pública ⇒ `/h/contacts` se **borra**, no se redirige, y el stub `/h/[workspace]/contacts` de ADR-067 se elimina. Sus 3 hermanos (desk·calendar·money) siguen vivos: asimetría consciente, no olvido — limpiarlos es decisión de ADR-067, no de ésta.
  3. **`is_reserved_slug` no era opcional**: reservaba `engagement` y `contacts` y **no** reservaba `conversations`. Sin tocarlo, un alias de espacio podía reclamar `conversations` y chocar con la lente. Ahora reserva `conversation` + `conversations` y suelta las muertas. (El espejo cliente `reserved-slugs.ts` sigue con drift previo: tiene `people`/`agenda` y un `desk` duplicado que el DB no tiene. No tocado — es anterior a esto.)
  4. **La vista `performance_redacted` se renombra en sitio** (`ALTER VIEW … RENAME COLUMN`), **no** con DROP+CREATE como hizo el precedente ADR-036 §20. Verificado en schema desechable: renombrar la columna base deja la vista publicando `SELECT conversation_id AS engagement_id` — invisible al grep; y un DROP+CREATE habría dejado que los default privileges de Supabase le devolvieran `SELECT` a **`anon`** sobre una vista que lo tiene revocado a propósito, además de tirar `security_invoker=true`. Misma trampa en las 4 RPC que hubo que dropear (cambio de nombre de parámetro): `CREATE OR REPLACE` preserva ACL, `DROP`+`CREATE` lo resetea a `EXECUTE TO PUBLIC` — re-granteadas explícitas.
  5. **i18n**: los labels de las 4 lentes salen del diccionario (`lens.*`, en/es/ca), ninguno hardcodeado. **No se crea `fr.json`**: el string FR que pedía el prompt es "Conversations" — idéntico al inglés, o sea que el fallback ya lo entrega; una locale francesa esparsa habría degradado toda la UI de un navegador francés a cambio de cero.
  6. **`_flux.md` / `_notes/` / `_decisions.md` / migraciones viejas / `schema.sql` / `rls-policies.sql`: intactos.** Los dos últimos se declaran a sí mismos snapshots congelados ("This file has NOT been rewritten in-place") y ya mentían sobre `show` desde ADR-036 — reescribirlos les haría afirmar un estado que nunca existió en su fecha. Deuda documental preexistente, anotada, no tocada.
- **Status**: firm. Build ejecutado 2026-07-17 (prompt hoy archivado en `build/archive/2026-07-rename-conversation-prompt.md`): migración aplicada y verificada contra el catálogo (14 sondas: 0 objetos `engagement` vivos, 28 políticas, `anon` sigue sin SELECT sobre `performance_redacted`, 0 RPC con EXECUTE a PUBLIC, 163 conversaciones y 3 enlaces de performance intactos). `svelte-check` 0/0 · unit 178/178 · RLS 66/66 contra el schema renombrado · e2e 22/22. - **⚠️ Producción rota hasta el deploy (estado conocido y aceptado, 2026-07-17).** Aplicar la migración sin desplegar deja el Worker vivo de `hour.zerosense.studio` sirviendo el cliente viejo contra el schema nuevo: comprobado — `/api/engagements` responde 401 (la ruta existe en el build desplegado) y `/api/conversations` da 404. Toda lectura autenticada de conversaciones falla en PostgREST (`Could not find the table 'public.engagement'`). Coste asumible: un solo usuario, cero clientes, Phase 0. **El cierre es un deploy atómico** (worker+cliente juntos), que exige commitear antes — el guard de árbol limpio de ADR-066 lo bloquea si no.

## [2026-07-18] — ADR-076 · La lente de tiempo: una puerta (Calendar), dos proyecciones de primera clase (rejilla-calendario y lista-agenda)

> Salió del mock del Desk (S2 de diseño): el lateral etiquetaba las filas de `date` como AGENDA mientras el nav decía Calendar, y la dualidad calendario/agenda llevaba toda la iteración reapareciendo. Marco pidió el análisis greenfield de la palabra en sí (mismo examen que ADR-036/075) y fijó de entrada que ambas vistas son seguras.

- **Decisiones**:
  1. **Una sola lente de tiempo en el nav, pill fijo "Calendar"** (ES Calendario · CA Calendari). El pill nunca cambia de palabra — el pill camaleónico que muta según la proyección queda vetado como anti-patrón UX (veto explícito de Marco).
  2. **Dos proyecciones de primera clase dentro**: rejilla (calendario) y lista (agenda), con selector visible y NOMBRADO (`rejilla ⇄ agenda`), nunca un icono enterrado. La palabra "agenda" vive en el producto un nivel por debajo del nav, nombrando exactamente lo suyo.
  3. **Primera clase = direccionable y persistente**: la proyección viaja en la URL (`?view=agenda` o ruta alias hacia la misma lente) y el estado se recuerda — quien vive en modo agenda abre en agenda. La degradación que preocupaba ("agenda como modo escondido") se resuelve con visibilidad + direccionabilidad, no con un slot de nav.
  4. **Regla de vocabulario de dos niveles** (generaliza lo que TAREAS ya demostraba): el lateral del Desk nombra *tipos de cosa* (CONVERSACIÓN · DINERO · TAREAS · AGENDA); el nav nombra *superficies*. No se exige 1:1 — la coherencia es que las palabras no se contradigan entre niveles. La fila AGENDA apunta a la proyección-agenda de esta lente.
- **Por qué (la palabra en sí, greenfield)**: *agenda* es contenido — lo que tengo, secuencial, posesivo, y no muestra el vacío; *calendario* es contenedor — el tiempo como mapa donde el vacío es información. En una herramienta de booking, media utilidad de la superficie es ver los huecos donde cabe un bolo: esa función la nombra calendario y la desmiente agenda. Además la jerarquía ya está aprendida: todo el software de calendario (Google/Apple) y el dietario físico anidan "agenda" como vista dentro de algo llamado calendario — no se inventa nada.
- **Rechazado**:
  - **Dos pills (Calendar + Agenda)**: mismo concern (el tiempo) con dos puertas; "Agenda" adyacente a "Desk" reabre la ambigüedad "¿qué tengo? ¿dónde miro?" que ADR-065 cerró; slot de nav permanente para una proyección.
  - **"Tiempo"/"Temps" como nombre de lente**: colisiona con el clima en ES/CA y es palabra-taxonomía, no lugar — resuelve el conflicto subiendo de abstracción, que empeora ambas lecturas.
  - **Renombrar la fila del Desk a CALENDARIO**: innecesario una vez la agenda es proyección con nombre — la etiqueta AGENDA es exacta (compromisos con hora) y apunta a su proyección.
- **Re-evaluate when**: (a) se construya la proyección agenda (hoy solo existe la rejilla — MonthGrid); si el uso real vive mayoritariamente en la lista, reconsiderar jerarquía; (b) el road sheet formalice su agenda-del-día (vista intrínseca al documento, fuera de esta lente); (c) si la fila AGENDA del Desk confunde en uso real pese al puente visual.
- **Status**: firm — asentado "por ahora" (Marco, 2026-07-18). Sin build despachado: aplica al construir la vista agenda y al vocabulario de los builds pendientes (`desk-prompt.md`).

## [2026-07-17] — ADR-077 · Cerrar la deuda de ADR-036: la palabra `show` muerta seguía viva en la DB, y el espejo de slugs reservados llevaba meses roto

> Salió del sweep de ADR-075: al mapear la superficie viva para el rename de `engagement`, aparecieron restos de un rename anterior — el de `show` → `performance` (ADR-036, 2026-05-19) — que llevaban dos meses ahí sin que nadie los viera. Marco, 2026-07-17: *"arregla la deuda"*.

- **Decisión**: cerrar de una vez, migración `build/migrations/2026-07-17_close_adr036_show_debt.sql` (aplicada y verificada).
  1. **`guard_show_fee_columns()` → `guard_performance_fee_columns()`**. ADR-036 §12 renombró el *trigger* (`performance_guard_fee_columns`) pero **no la función que ejecuta**. Peor que el nombre: su `RAISE` decía *"edit:money required to modify **show** fee columns"* — texto que ve el usuario, nombrando una entidad que no existe desde mayo. El trigger sigue a la función por oid, así que `ALTER FUNCTION … RENAME` basta; `CREATE OR REPLACE` después conserva el ACL.
  2. **`asset_version_inbound_has_show` → `asset_version_inbound_has_performance`**. Sólo el nombre; su cuerpo ya decía `performance_id` — Postgres lo reescribió por attnum al renombrar la columna, y **por eso** el nombre se quedó atrás. Mismo mecanismo que dejó la vista `performance_redacted` publicando `engagement_id` en ADR-075: *el rename de columna arregla los cuerpos y abandona los nombres*.
  3. **Dos COMMENTs** que nombraban la entidad muerta en prosa (`cast_member`, `performance.start_at`).
- **Espejo de slugs reservados**: `is_reserved_slug()` (DB) y `RESERVED_WORKSPACE_SLUGS` (`apps/web/src/lib/reserved-slugs.ts`) deben ser **el mismo conjunto** — el flujo de alias consulta los dos lados — y no lo eran: el cliente tenía `agenda` y `people` de más, más un `desk` duplicado. Ahora son idénticos (64 = 64, verificado por diff de conjuntos, no a ojo). `agenda` no es cosmético: ADR-076 la hace proyección de primera clase alcanzable por *"ruta alias hacia la misma lente"*, así que sin reservarla un espacio podía reclamarla y chocar con una ruta ya decidida. `people` queda reservada-pero-rechazada (ADR-065 eligió Conversations): guardar el nombre cuesta cero y libera cero.
- **Deuda documental medida contra el catálogo, no contra los docs**: `architecture.md` decía **22 tablas** y `show` por todas partes (su última revisión, 2026-05-02, es anterior a ADR-036); `build/README.md` llamaba "Canonical" a una migración de mayo; `roadmap.md` y `director-prompt.md` afirmaban 22 tablas a un agente. Real: **29 tablas · 1 vista · 59 funciones · 82 políticas RLS · 21 enums**. Corregidas las afirmaciones vivas; las fechadas (`## Status — …`, `build/_context.md` bajo su enmienda, `reset-v2-prompt.md`) se quedan — eran ciertas en su fecha.
- **Por qué importa más de lo que parece**: es el mismo argumento de ADR-069/075. Un trigger `guard_show_fee_columns` sobre una tabla `performance`, o un doc que jura 22 tablas cuando hay 29, es un diccionario de traducción que cada agente futuro tiene que aprender — y que ninguno puede verificar sin ir al catálogo. **La lección operativa**: un rename de tabla/columna en Postgres arregla los *cuerpos* (attnum) y abandona los *nombres* (constraints, funciones, triggers, columnas de vistas, mensajes de error). Buscar por nombre no basta: hay que barrer `pg_proc.prosrc`, `pg_get_constraintdef`, `pg_get_viewdef` y `pg_description`.
- **`schema.sql` / `rls-policies.sql`: NO tocados** — se autodeclaran snapshots congelados de 2026-05-01. Reescribirlos les haría afirmar un estado que nunca existió en su fecha. En su lugar, `build/README.md` ahora avisa explícitamente de que mienten y remite a `migrations/`.
- **Re-evaluate when**: (a) el próximo rename — que corra este mismo barrido de catálogo *antes* de darse por cerrado; (b) si `schema.sql` estorba más de lo que documenta, regenerarlo con `pg_dump --schema-only` y fecharlo (hoy es deuda anotada, no resuelta).
- **Status**: live — migración aplicada y verificada (0 objetos/cuerpos/comentarios nuestros con la palabra muerta; trigger religado; ACL intacto; las dos listas de slugs idénticas).

## [2026-07-18] — ADR-078 · Calendar v2 grillado: diálogo unificado, blackout sin porqué, dia off, inferencia en dos niveles y paridad estricta IA=UI

> Grill de Marco + .zerø sobre el mock "Hour Calendar Lens.html" (ejecución del planner-design-prompt, aún en refinamiento) contra los prompts despachados en S1. Resuelve las divergencias mock↔prompts y deja el model build despachable. Aquí se fijan modelo y contratos, no píxeles — el diseño final de Marco llega después.

- **Decisiones**:
  1. **Diálogo de creación unificado — el pill de tipo manda sobre la forma.** Cae el menú de dos opciones Performance | Date (calendar-prompt §3 viejo): un solo diálogo desde el "+" (celda o toolbar) con pills de tipo. Actuació monta la forma de performance **reutilizando** la de `PerformanceCreateDialog` (extraída a componente-forma compartido, no forkeada — un solo sitio donde vive "cómo se crea una performance"); el resto crea `date`, y solo esos tipos muestran el tercer nivel del cascade (colgar de una actuación).
  2. **Lista de pills: criterio fijado, lista final de Marco en la pasada de diseño.** Un tipo se gana pill si algo ramifica sobre él (render, lógica, campos propios); si no, es Altres + etiqueta. Candidata: Actuació · Assaig · Viatge · Dia off · Residència · Premsa? · Altres.
  3. **`day_off` entra en `date_kind`** (label "Dia off") — el día libre planificado estando fuera; vocabulario del propio sector (show day / travel day / day off), mismo principio anti-CRM que hold y bolo. Distinto del día-fuera derivado (§6): este es un hecho del plan de gira, aquel una inferencia.
  4. **Blackout SIN eje `kind`**: `availability_block` = persona? (null = compañía) + rango + `certainty` (unavailable|tentative) + nota libre. Dos razones: (a) ningún consumidor ramifica por el porqué — el motor de conflictos lee certainty, el render distingue scope y certeza; (b) privacidad de producto (Marco): "no estoy" es información completa; obligar (o invitar con pills) a clasificar el porqué presiona a explicar lo que socialmente no se debe. "Malaltia" además es temporalmente incoherente — un blackout se planifica, una enfermedad ocurre. Si las notas repiten patrón en uso real, promover a enum es aditivo y barato.
  5. **Blackout multi-espacio**: write-target = UN espacio siempre (campo Espacio, preseleccionado cuando el scope colapsa a uno; sin fan-out tipo "Add contact" — un blackout es un hecho sobre la gente de una compañía, no un anuncio). Select de persona = **el equipo del espacio** (`cast_member` ∪ `crew_assignment`, dedup), no el libro de contactos (en muk-cia son 154 programadores). En lectura, el motor ve todos los blackouts que RLS deja ver — cross-espacio gratis.
  6. **Inferencia de días-fuera en dos niveles**: **v1 = banda "fora" determinista entre viajes** — anada día X + tornada día Y de la misma línea (fallback: mismo project) ⇒ los días intermedios sin evento propio reciben banda calculada (`awayBands()`, función pura en `$lib/calendar.ts`, testeable). Solo visual en v1: no alimenta el motor de conflictos ni tiene edit affordance (los hechos editables son los viajes). **Nivel 2 (capa IA, ADR-069) = rellenar datos que faltan, no calcular por encima**: propone los viatges/dia off ausentes con consentimiento, y al aceptar alimentan la misma regla. Una sola regla de inferencia en el sistema — dos sistemas de inferencia compitiendo por pintar el calendario es la complejidad que Hour no quiere.
  7. **Paridad estricta IA=UI (amendment de ADR-069, declarada por Marco)**: la IA no tiene NINGÚN write path que la UI no tenga — toda propuesta es ella rellenando los mismos formularios/entidades que el usuario puede rellenar a mano; su única ventaja es que calcula. Test de regresión conceptual: *si una propuesta de IA no se puede reproducir clicando, falta UI, no falta IA.*
  8. **Etiqueta custom en Altres**: `custom_fields.label` (jsonb existente en `date`, cero migración), texto libre + autocompletar sobre el historial del workspace (DISTINCT — `GET /api/dates/labels`). Es "para siempre" en la práctica sin ningún concepto de gestionar etiquetas; una tabla de vocabulario solo cuando curar centralmente (renombrar en N filas) sea necesidad real.
  9. **Opció en dates**: el diálogo expone un pill "Opció" (on → `date_status='tentative'`, off → `'confirmed'`; cancelled/done son ciclo de vida, no estados de creación — el enum de 4 nunca se expone). Cubre reservas de residència (3 candidatas = 3 tentative; decidir = 1 confirmed + 2 cancelled) sin migración. La gramática contorno=posibilidad se extiende a los chips de date.
  10. **Proyección (cierra el cabo de ADR-076)**: URL canónica única `/h/calendar?view=agenda` — la ruta alias `/h/agenda` **NO se construye** (Marco: "no la necesitamos"; el slug sigue reservado para que ningún espacio lo reclame, ADR-077). Persistencia en **localStorage por dispositivo** — el default correcto es por form factor (ancho→mes, estrecho→agenda) y una preferencia de servidor pelearía contra eso; precedente commit `4436af8`. Resolución: `?view=` → localStorage → form factor.
  11. **Regla de entrada de hora (cierra el BUG VIVO de timezones para todas las puertas)**: la hora se teclea en hora LOCAL DEL LUGAR del bolo, con el campo etiquetado ("hora local de Tàrrega"; fallback `workspace.timezone` visible); la zona del que mira es cortesía de display. El fix vive en la forma compartida (§1) y todas las puertas lo heredan.
  12. **Toolbar**: ICS pasa a menú overflow "⋯" (acción de configurar una vez, no de cada día); stats del masthead se quedan (verdad-solo-datos: counts del mes visible, cada cifra mapea a filas reales; sin gate `read:money` — no hay nada monetario); filtro Tot | Holds | Confirmats client-side confirmado.
  13. **Secuencia**: model build **despachable YA** (independiente del diseño y de Desk v2). UI build **bloqueado** hasta (a) aterrizaje de Desk v2 (comparte `base.css`/tokens y hereda su sistema — sin builds paralelos pisándose) y (b) diseño convergido de Marco (en refinamiento). El design-prompt gana un bloque vinculante con estas decisiones para que el mock final nazca alineado.
- **Rechazado**: menú Performance | Date con dos diálogos (obliga a decidir vocabulario interno antes de ver la forma); `kind` en blackout (`vacation/unavailable/personal` — duplicaba el eje certainty y clasificaba el porqué); ruta alias `/h/agenda`; preferencia de proyección en `user_profile` (global, pelearía con el default por dispositivo); tabla de vocabulario de etiquetas en v1; exponer el enum de 4 estados en el diálogo de date.
- **Re-evaluate when**: (a) el uso real pida "assaig provisional" más allá del pill Opció; (b) las notas de blackout repitan un patrón → promover kind; (c) haga falta curar etiquetas centralmente → tabla de vocabulario; (d) la banda derivada deba alimentar el motor de conflictos como soft-blackout — decidir con datos reales delante; (e) el uso viva mayoritariamente en agenda → reconsiderar jerarquía de proyecciones (ADR-076 ya lo prevé).
- **Status en ese momento**: firm — modelo y contratos cerrados; los tres prompts se conservan hoy en `build/archive/2026-07-calendar-model-prompt.md`, `build/archive/2026-07-calendar-ui-prompt.md` y `build/archive/2026-07-planner-design-prompt.md`.
- **Status (build en ese momento)**: ejecutado 2026-07-18 en la rama `calendar-v2` (sesión autónoma, worktree `~/Developer/hour-calendar-v2`) — modelo + APIs + UI + tests + mock, DB viva intacta, sin mergear ni desplegar. Apply/merge/deploy se ejecutó después; el runbook y contrato se conservan en `build/archive/2026-07-calendar-v2-apply-runbook.md` y `build/archive/2026-07-calendar-v2-api-contract.md`.

## [2026-07-19] — ADR-079 · La lente de tiempo pasa de Calendar a Planner (EN Planner · ES/CA Planificador); el feed ICS conserva "calendar"

> Sesión con Marco puliendo el nombre de la lente de tiempo. Reabre el sub-punto de ADR-065 (que fijó "Calendar") y actualiza las rutas de ADR-076/078 (`/h/calendar` → `/h/planner`). Decisión de nombre, no de modelo — la lente y su motor no cambian, solo cómo se llaman.

- **Decisión**: la lente **Calendar → Planner**. Token interno `planner` (inglés, ADR-008: schema/código en inglés, labels libres). Labels por idioma: **EN Planner · ES Planificador · CA Planificador · FR Planning** (FR documentado, sin implementar — no hay `fr.json` todavía).
  - **Copy con registro flexionado**: la *etiqueta* de la sección es "Planificador" (formal, inequívoco), pero la *copy de acción* usa el contenido — "Añadir al plan" / "Afegeix al pla". No es incoherencia: el plan vive dentro del planificador; forzar "Añadir al planificador" suena a software de empresa. Inglés no parte (Planner / "Add to planner") porque la palabra es corta y funciona como verbo-destino. Precedente en el propio sistema: la lente "Desk", cuya copy nunca dice "desk" ("¿Qué hay que hacer?"). El token interno garantiza la coherencia por debajo; arriba, cada lengua respira.
- **Por qué**: "Planner" nombra el **acto** (planificar), no el widget (la rejilla) ni el contenido (bolos). Es **neutro al tipo de contenido** — un bolo, un viaje, un ensayo, un blackout y un día off caben todos sin que la palabra privilegie a ninguno (la grieta de "Calendar"/"Fechas"/"Programación": nombran el gig). Y afila el eje que ya sostiene el modelo (ADR-063/065/076): **Desk (el ahora) vs Planner (planificar)** — nombra el eje que las mantiene separadas. Desde ADR-076 la lente son DOS proyecciones (rejilla + agenda); "Calendar" nombraba solo una de ellas.
- **Scope — qué NO cambia**: el subsistema **iCalendar/ICS conserva "calendar"** (`calendar_share`, `/api/calendar-shares`, `/api/public/calendar`, `ics.ts`, RPCs `*_calendar_share` + `get_public_calendar`). Es un feed `.ics` que apps externas suscriben — "calendar" es verdad de interop ahí, igual que la entidad `date` conserva su nombre. Las copies que apuntan al calendario EXTERNO también ("Calendar feed…"). Nada de eso es la lente.
- **Implementación (ejecutada + desplegada 2026-07-19, commit `d977af0`)**: 11 capas — store `Lens` + one-shot localStorage `calendar`→`planner`; rutas `h/calendar`→`h/planner` (+ stub `[ws]`) con `git mv`; 301 en `hooks.server.ts` (`/h/calendar` y `/h/[ws]/calendar` → `/h/planner`, verificados en vivo); i18n en/es/ca (`lens.calendar`→`lens.planner`, namespace `calendar.*`→`planner.*`); motor `calendar.ts`→`planner.ts` + tipos `Calendar*`→`Planner*` + 8 imports; módulo `CalendarModule`→`PlannerModule` + registro `MODULE_KEYS`/labels + mapa del line-detail; cache keys TanStack `calendar-*`→`planner-*` (sin tocar `calendar-share`); reserved-slugs (+`planner`, `calendar` reserved-but-rejected). `svelte-check` 0/0 (1538) · unit 251/251. Migración `build/migrations/2026-07-19_rename_calendar_to_planner.sql`: reserva `planner` (mirror 65=65; la def viva no tenía drift) + swap del módulo `calendar`→`planner` en las **3 líneas** reales (verificado post-apply: 0 con `calendar`, 3 con `planner`). Deploy verde (`/health/live` sha `d977af0`).
- **Rechazado**: renombrar el ICS a `planner-share` (mentiría — es un iCalendar); "Añadir al planificador" en copy (clunky, tell de software de empresa); ES "Plan" corto (Marco eligió "Planificador" — inequívoco, y en catalán "Pla" es ambiguo con "pla" = plano/llano).
- **Re-evaluate when**: aterrice `fr.json` → `lens.planner`="Planning"; si el uso real pide que la copy también unifique en "planificador" (hoy: no); si algún prompt de diseño (`calendar-*-prompt.md`) se renombra a `planner-*` (pendiente, coordinar — son docs de diseño de Marco).
- **Status**: **live** — desplegado y verificado 2026-07-19 (301s + stamp + swap DB). Doc vivo: `build/structure-model.md` (lens set actualizado).

## [2026-07-19] — ADR-080 · Planner v2: cola de decisiones derivada, aviso por antelación, tres severidades nuevas y Carrils como tercera proyección

> Mini-grill sobre el prototipo interactivo de Marco (`Hour Views - Scope v2.html` en el proyecto de diseño — lente "Planner" con banda de decisiones + Carrils con Agrupa per). Mandato de Marco: "apúntalo todo, planifica e impleméntalo" (sesión autónoma, misma tarde que ADR-078).
>
> **Reconciliación de numeración (2026-07-19)**: este ADR se redactó como "ADR-079" en una sesión paralela a la que renombró la lente Calendar→Planner (que se quedó el 079 y ya está desplegada, `d977af0`). Renumerado a **ADR-080** al integrar. La feature se construyó sobre la ruta vieja `/h/calendar` y se rebasó encima del rename: el motor vive en `$lib/planner.ts`, la lente es `/h/planner`, los componentes en `$lib/components/planner/`. Las referencias "§ ADR-079" que queden en comentarios de código de esta feature refieren a este ADR-080 (escritas antes de la colisión).

- **Criterio rector (declarado por Marco, vara de este ADR y de los que vengan)**: *la herramienta es muy potente pero tiene que parecer muy sencilla* — cero configuración obligatoria, campos opcionales solo cuando pagan su sitio, todo lo demás derivado. Misma vara que mató el `kind` del blackout (ADR-078 §4).
- **Decisiones**:
  1. **Las "decisiones" son DERIVADAS — no hay entidad `decision`.** Una decisión es la proyección de un par de conflicto del motor donde hay opciones que confrontar. Nada que almacenar, sincronizar ni caducar: la cola siempre dice la verdad del momento. (Precedente: urgencia derivada, ADR-070.)
  2. **Aviso por antelación, no fecha pactada** (corrección de Marco al `hold_expires_on` propuesto): la urgencia se deriva de `start_at − aviso`. **`performance.hold_notice_days smallint NULL`** — NULL = default estándar (30), `0` = sin aviso, `N` = avisa N días antes del bolo. Sin página de settings; el campo aparece discreto en la forma/detalle solo con status hold\*. Copy honesta: "decidir abans de {start_at − aviso}". Urgent = hoy ≥ esa fecha.
  3. **Tres niveles nuevos de lectura del mismo día** (amplían ADR-072/078; el motor gana severidades):
     - **`double`** — mismo proyecto, dos performances el mismo día, ≥1 en hold: "el mateix espectacle, dos llocs" → decisión SIEMPRE (cierra el hueco as-built "same-project pairs never clash", que se pensó para bolo+viaje+assaig y tapaba el doble-booking).
     - `people` / `possible` (existentes) → decisión cuando ambos lados tienen opciones que confrontar.
     - **`concurrence`** — cross-project mismo día, ambos en hold, sin personas compartidas y con equipos conocidos: **se VE, no grita** (Marco). Sin marca en celda; listado silencioso al abrir la banda ("el mateix dia · sense fricció de persones"). No cuenta como "per decidir".
  4. **Banda de decisiones en la lente Calendar** (encima de la proyección, las tres): colapsada = una línea (la urgente si la hay, si no el recuento); abierta = cards "A ─ o ─ B" con contexto (persona compartida / sense equip / mateix espectacle), fecha grande, motivo, hint. **Cross-month**: la cola mira holds en [hoy, +90d], no solo el mes visible. Filtrada por scope como todo.
  5. **Acciones con paridad IA=UI estricta (ADR-069/078 §7) y sin estado nuevo**: "Confirma X" = PATCH status→confirmed del que confirmas — **nunca** toca el otro en el mismo gesto. Tras confirmar, el motor re-emite el par (confirmed vs hold) y la card muta sola a follow-up: "Ja has confirmat X — alliberar Y?" con [Allibera → status cancelled] [Mantén]. Todo derivado, dos gestos explícitos, cero writes silenciosos. "Deixa-ho obert" = colapsa la banda (estado de UI en localStorage), no persiste nada en DB.
  6. **Pulse strip en el masthead** (sustituye a los stats planos): `N per decidir · M urgent` (rojo, jump a la banda) `· propera: {data} {venue} · X confirmats · Y holds · Z persones fora · W viatges` — cada cifra mapea a filas fetched (per decidir/urgent sobre la ventana +90d; el resto sobre el mes visible).
  7. **Carrils = tercera proyección de primera clase** (amendment de ADR-076 §2: de dos a tres; el criterio que lo gobierna: *una proyección se gana el slot cuando responde una pregunta que las otras no pueden* — mes = dónde hay huecos · agenda = qué viene · carrils = quién/qué espacio carga el mes y el ritmo de gira). Cinta horizontal del mes con: carril por clave, línea de "avui", weekends sombreados, pips confirmado/hold, bandas de assaigs/blackouts en el carril, viajes como texto mono, **conector vertical rojo entre carriles** para conflictos cross-carril, scroll horizontal con auto-centrado en hoy.
  8. **Agrupa per: Espai · Projecte · Persona** — Persona = el Loom (hilo por persona del equipo: compromiso engorda el hilo con el color del proyecto, hold lo puntea, blackout lo rompe con "fora", conflicto = nudo rojo; personas sin datos = hilo fantasma "sense dades"). Datos del equipo: `/api/team` + rosters existentes. URL: `?view=carrils&group=espai|projecte|persona`, mismo esquema de persistencia que ADR-078 §10.
- **Rechazado**: entidad `decision` almacenada (estado que miente); `hold_expires_on date` como única vía (fecha pactada existe poco y obliga a rellenar; si algún día hace falta fecha dura, es aditiva); auto-liberar el otro hold al confirmar (write destructivo silencioso — viola consent-first); renombrar la lente a Planner (en evaluación aparte); `concurrence` como marca en celda (alarma lo que no alarma).
- **Re-evaluate when**: (a) el default 30 moleste en uso real → knob por workspace (aditivo); (b) los venues empiecen a dar fechas duras de hold → columna `hold_expires_on` opcional que GANA sobre el aviso; (c) Carrils per Persona se use más que per Espai → jerarquía del Agrupa; (d) la banda colapsada no baste como "Deixa-ho obert" → snooze por card (localStorage, nunca DB).
- **Status**: firm — build autónomo despachado en esta misma sesión (branch `planner-decisions`).
- **Status (build)**: ejecutado 2026-07-19 en la rama `planner-decisions` (worktree `~/Developer/hour-calendar-v2`, dos etapas) — etapa 1: motor de decisiones + banda + pulse + `hold_notice_days`; etapa 2: Carrils como tercera proyección (`?view=carrils&group=espai|projecte|persona`, misma cadena de persistencia; sin cambio del default por form factor). Carrils = `$lib/carrils.ts` (puro: resolver de grouping, stacking de intervalos, runs de assaig, modelo Loom — con tests) + `CarrilsStrip.svelte` (cinta del mes: columna de etiquetas sticky, pips con flip+clamp medidos post-render, bandas en-carril apiladas, conector rojo cross-carril que salta a la card de la banda, Loom con hilos/fora/nusos/fantasmas). Los 3 bugs de render del prototipo (colisiones de labels al final de mes, pills FORA solapadas, labels recortados a la izquierda) resueltos por construcción. Sin commits/deploy; gates check+unit+build verdes.
- **Status (review fixes, 2026-07-19, misma rama)**: seis correcciones de contrato tras el review del build — (1) el bundle de detalle tolera una DB pre-migración: `hold_notice_days` se selecciona con retry-sin-columna (42703) + flag `hold_notice_absent` que oculta el campo en el diálogo, manteniendo verdadero el contrato de ausencia opt-in del §2 (antes, la página de detalle y el road sheet 5xx-eaban en TODOS los bolos); (2) la banda también se monta cuando solo hay concurrences — §3 define el tier por "se VE", y sin marca de celda la banda es su única superficie (skin quiet, siguen sin contar como per decidir); (3) **regla `possible` + confirmed — desviación deliberada de la letra del §5**: un par `possible` (sin roster) solo es decisión mientras ambos lados son opciones abiertas; al confirmarse un lado, el par SALE de la cola en vez de mutar a release — sin datos de equipo no se puede afirmar fricción, y sugerir un cancel sería un prompt destructivo sobre datos desconocidos (el follow-up del §5 queda scoped a people|double; lectura estricta del §3 "opciones que confrontar"); (4) los blackouts dejan de ser input de `decisionsFor` — solo producen severidades single-event que la cola descarta; se elimina el fetch de availability de la ventana (una query por carga cuyo resultado era provably unused) y el comentario que lo justificaba en falso; (5) la ventana [hoy,+90d] pagina sobre el cap de 200 del API (cursor por día + dedupe) para que la cola y el "N per decidir" nunca infra-reporten en silencio (§1/§6); (6) `hold_notice_days` tiene UNA regla de validación cliente (`isValidHoldNotice` en `$lib/performance`) compartida por el form de creación y el diálogo de detalle — antes un dígito malo en el diálogo 400-eaba el PATCH entero y perdía todos los edits.
- **Status (cierre de sesión)**: build ejecutado 2026-07-18, en la MISMA sesión del grill (prolongada sobre la medianoche), rama `planner-decisions` (worktree `~/Developer/hour-calendar-v2`). Pendiente: apply (1 migración — `2026-07-18_hold_notice_days.sql`) + merge + deploy, a ejecutar por .zerø en sesión (no autónomo).

## [2026-07-19] — ADR-081 · Monograma de identidad de proyecto: reemplaza el dot de color (paleta 8→12, derivación OKLCH, editor a dos profundidades)

> Marco probó en el calendario un sistema de monogramas (máx. 3 letras sobre el color del proyecto, colores suaves, edición al momento) y le convenció como identidad global: *"utilizar el pequeño dot de color por este monograma en todos lados de la app"*. Mandato: "planea e implementa en autónomo". El monograma que enseñó **no existía en el repo** (rastreado todas las ramas + historia): la feature es greenfield sobre los primitivos que sí había (8 acentos OKLCH, `ScopeGlyph`, `Avatar` de 2 letras, `AccentSwatchPicker`).

- **Criterio rector**: el monograma es el **token de identidad del `project`** (la unidad de pensamiento del structure-model). Un átomo visual editable en un sitio que se propaga a todas las superficies. Redundant encoding: color + texto, no color solo — escala donde el dot se rompe (multi-tenant, >8 proyectos, la memoria color→proyecto deja de funcionar).
- **Decisiones**:
  1. **`IdentityMark` — un componente, tres variantes**: `compact` (tinte + monograma) · `full` (+ nombre) · `bare` (tinte sin letras, misma silueta). El `bare` es el fallback anti-dot para densidad extrema; **el dot redondo se retira** (Marco: "no me gusta el dot"). No es un componente nuevo por variante — inversión de control por contrato de variables (`--c` entra, `--mk-bg/-fg` se derivan dentro).
  2. **Derivación de color en el medio nativo (CSS, no JS)**: fondo = `color-mix(in oklch, var(--c) 16%, --bg-ultra-light)` (receta del tile de `ScopeGlyph`); texto = relative-color `oklch(from var(--c) 0.42 c h)` en light / `0.9` en dark → **contraste garantizado en los 12 tonos** fijando la L, sin comprobar color por color. Es lo que el dot (sin texto) no tenía que resolver y el monograma sí. Cero JS/`$effect`. **Rechazado OKHSL-en-JS** (no es función CSS nativa; `oklch(from)` sí, y el principio 1 de la filosofía manda derivar en la cascada). Validado en harness estático (12 tonos × light/dark).
  3. **Paleta 8→12 por índice, no color libre** (el diseño son swatches fijos, no un picker hex). CHECK relajado `^[1-8]$`→`^([1-9]|1[0-2])$` en `workspace`/`project`/`line`. Hues 9-12 (lima 125 · teal 185 · azure 235 · crimson 355) **provisionales**, elegidos en los huecos más anchos de los 8 — para tunear. **Efecto conocido**: ampliar el módulo del hash re-asigna los colores "auto" (accent NULL); los explícitos no se tocan.
  4. **Iniciales libres, case-sensitive, guardadas solo en `project.initials`** (space/line las derivan del nombre — una columna, un editor). `deriveInitials` es solo la *sugerencia*; el valor guardado pisa. **Colisión = match exacto case-sensitive** dentro del workspace → **avisa, no bloquea** (`MdM` ≠ `MDM` son dos monogramas válidos; el color los separa igual).
  5. **Editor a dos profundidades, un solo `update_project` RPC** (structure-model Option 2: la superficie *hospeda* el editor de la entidad, no lógica propia): **popover anclado** (tap monograma → iniciales + 12 colores al momento + enlace "Edit project →") + **`EditProjectDialog` completo** (nombre, monograma, color, descripción) para el resto. Popover **anclado, no modal** (patrón de `Menu.svelte`: wrapper relativo + panel absoluto + light-dismiss); el diálogo pesado para lo demás. En la página de detalle, donde ya estás dentro, el monograma abre el popover con la puerta al diálogo.
  6. **Dos capas de entrega**: Capa 1 (visual — `IdentityMark` en las superficies, iniciales *derivadas del nombre*, cero DB, desplegable sola) separada de Capa 2 (migración `project.initials` + CHECK 12 + `update_project` RPC + editor). Aísla lo visible de lo gated.
- **Rechazado**: mantener el dot; color libre hoy (pre-cableado en `accent.ts` para cuando se quiera); un editor de identidad *separado* del de proyecto (dos sitios que tocan color → drift, lo que el structure-model prohíbe); modal en vez de popover anclado (mata la edición "al momento").
- **Re-evaluate when**: (a) los 12 tonos no basten o alguno vibre → tunear hues 9-12; (b) se quiera color libre → relajar CHECK + picker hex (`accentVarFor` ya deja pasar hex/oklch literal); (c) las iniciales hagan falta guardadas en space/line → añadir columna (el space ya tiene identidad propia, ADR-062); (d) el "muy parecido" (colisión case-insensitive como aviso suave) se pida; (e) haya que mostrar la inicial *guardada* (no derivada) en los chips del calendario → añadir `initials` a los selects de los feeds de perf/date.
- **Status**: build autónomo en rama `feat/identity-monogram` (commits `5711adb` Capa 1 · `a32e40c` Capa 2 backend+diálogo · `778b247` popover). **Migración APLICADA y verificada en `hour-phase0`** (checks de acento a 12, `project.initials` + check, `update_project` presente). Gates: check 0/0 · build · unit 318. `db-types` hand-patched (regen pendiente, mismo patrón que la deuda de ADR-078).
- **Status (pendiente)**: sweep del resto de superficies (`CarrilsStrip`, `AgendaList`, `DeskBoard`, `HomeView`, cabeceras line/person/performance, settings, unificar `ScopeGlyph`, leyenda del planner); `initials` en los feeds del calendario; i18n (IDENTITAT/INICIALS); playground; merge + deploy. Nº de ADR sujeto a reconciliación si la sesión paralela toma 081 (precedente: 079→080).
- **Status (cierre de sesión)**: build ejecutado 2026-07-18, en la MISMA sesión del grill (prolongada sobre la medianoche), rama `planner-decisions` (worktree `~/Developer/hour-calendar-v2`). Pendiente: apply (1 migración — `2026-07-18_hold_notice_days.sql`) + merge + deploy, a ejecutar por .zerø en sesión (no autónomo).
- **Status (reconciliación 2026-07-20)**: reconciliado sobre `main` en la rama `feat/planner-identity` por cherry-pick de los commits de código. La migración ya estaba **aplicada en producción** y quedó absorbida en `supabase/migrations/20260720105713_remote_schema_checkpoint.sql`; **no se re-aplica**. La deuda de `db-types` hand-patched se cerró sola: `main` regeneró los tipos después del checkpoint y ya traen `project.initials`, el CHECK de 12 acentos y `update_project`. Gates sobre la rama reconciliada: check 0/0 · unit 348 · build · RLS 120/120. **Nota de arqueología**: la rama `feat/identity-monogram` que cita el Status anterior ya no existe como nombre — sus commits vivían contenidos en `feat/comms-threads` y desde hoy están en `main` vía `feat/planner-identity`.

## [2026-07-19] — ADR-082 · Modelo de personas, roles y acceso — el "quién es quién" (prerrequisito de la capa de comms)

> **ENMIENDA (2026-07-20)** — resultado del grill de acceso+comms del 2026-07-19/20 (registro completo: `_notes/spec-access-comms-decisions.md`). Corrige y precisa §4 (facetas) y §6 (login) de este ADR; el resto queda como está. **Sigue sin implementar: no toca schema.**
>
> **1 · Las facetas existen POR NIVEL de contenedor.** Las dos listas que ADR-082 y ADR-083 esbozaban nunca fueron dos listas: son una sola vista a dos alturas. Este ADR gateaba lo que vive arriba (el libro, los materiales), ADR-083 hablaba de lo que vive abajo (técnica, logística); Diners salía en las dos porque es la única que cruza todos los niveles.
>
> |  | espai | projecte | línia | bolo |
> |---|:--:|:--:|:--:|:--:|
> | Converses | ● | ● | ● | — |
> | Materials | — | ● | ● | ● |
> | Tècnica | — | ● | ● | ● |
> | Logística | — | — | ● | ● |
> | Full de ruta | — | — | — | ● |
> | Diners | ● | ● | ● | ● |
>
> **`General` NO está en la tabla.** No es faceta: es la membresía en el contenedor. El hilo general siempre existe y su audiencia es exactamente los miembros del contenedor; un "permiso de General" sería falso, porque nunca puede valer `res` para un miembro.
>
> **Ausente ≠ denegado.** Una faceta que no existe en un nivel no está "puesta a `res`": no está. La UI tiene que decirlo con esas palabras, o el usuario leerá una prohibición donde solo hay una dimensión inexistente.
>
> **La unión entre niveles no cambia** (§3 de este ADR, intacto). `Diners·veure` a nivel espai sigue concediéndolo en cada bolo. La tabla dice *dónde puede existir* una faceta; no altera cómo se suma el acceso.
>
> Elegido deliberadamente frente a una lista plana, decisión de Marco. Contabilidad honesta: **la ganancia ergonómica es modesta** (espai=2 filas, projecte=5, línia=6, bolo=6; línia y bolo solo difieren en Converses↔Full de ruta). **La ganancia real es de seguridad, no de brevedad:** no puedes conceder `Full de ruta` a nivel espai ni `Converses` en un bolo, porque la fila no está ahí para concederla.
>
> **2 · Renombres del preset, forzados por colisión.** `Convidat` → **`Mínim`**: "convidat" pasa a nombrar al invitado (una persona sin login, ver la enmienda a §6), y el preset más bajo no puede compartir palabra con él. `Producció` → **`Coordinació`**: `Producció` pasa a ser *faceta* (tabla arriba) y ya era *rol*; tres significados para una palabra es exactamente el fallo que §2 de este ADR quería evitar. Escalera final: **Mínim · Equip · Coordinació · Direcció**.
>
> **3 · Delegación acotada por el delegante, en tres ejes.** Solo puedes conceder lo que tienes: **faceta** (no concedes una que no tienes), **verbo** (con `veure` no concedes `veure+editar`), **nivel** (el tuyo o más estrecho, nunca más ancho). Dividendo: **esta regla sustituye a la capacidad separada de "invitar"** de ADR-083 §4. Un admin lo tiene todo, luego puede conceder todo; una road manager delega dentro de lo suyo. Una regla en vez de dos, y el caso de las 8am sobrevive: mete al técnico de la sala en Tècnica/Logística porque las tiene, y no puede meter a nadie en Diners porque no la tiene. Lo que la regla **no** acota es la cantidad — quien tiene acceso ancho puede crear muchos invitados; con caducidad y roster visible, aceptado para una compañía de 3-15. No construir para eso.
>
> **4 · Lo que tienes es el TECHO, nunca el DEFAULT.** El default de cualquier invitación es `Mínim`; cada faceta por encima se enciende a mano. Marco se negó a firmar un modelo donde invitar a alguien "al bolo" arrastrase Diners por herencia. Alguien de fuera *puede* acabar viendo el caché — nunca por herencia, solo porque quien tiene Diners lo dio deliberadamente, con línea de confirmación explícita.
>
> **5 · `Producció` NO es una faceta (decidido 2026-07-20, después de dibujarla).** Tres cosas la tumbaron, en orden de peso: (a) al escribir un hilo de Producció realista, todos sus mensajes se iban a técnica, logística o diners — nada perdía casa sin ella; (b) su contenido ya tiene destino (contratos→Diners, acreditaciones→Logística, materiales→Materials) y el residuo es delgado, y el modelo ya tiene nombre para el residuo: `General`; (c) **decisivo — en el código desplegado `production` es el CONTENEDOR de las otras**: `ProductionStub.svelte` es el bloque del bolo con venue + horarios + los tres jsonb *logistics / hospitality / technical*. Ponerla como hermana de Logística y Tècnica era un error de categoría contra código que ya corre. Sobrevive como **rol**, que es lo que siempre fue — "es un oficio clásico de teatro" argumenta a favor de un rol, nunca de una faceta de permisos. Barato de revertir: la lista de facetas es datos, una fila.

>
> **6 · Reversibilidad como requisito, no como detalle** (Marco, explícito). La tabla de niveles tiene que ser **filas, nunca código**: mover Tècnica de projecte a línia debe ser un `UPDATE`, no una migración y no un `if`. Lista de facetas, tabla de niveles y presets son datos. Lo que nunca puede ser gratis: una faceta solo significa algo si gatea una tabla, y ese enganche vive en las políticas RLS (hoy `read:money` aparece literalmente en ~11 sitios de `rls-policies.sql`). **Mover una faceta entre niveles: gratis. Añadir una faceta nueva: cuesta su política. Borrar una que ya se usó: cuesta su historial.**
>
> **7 · Coste de construcción, al registro.** **Ya existe:** `has_permission(project_id, text)` resuelve `union(roles.permissions) + permission_grants − permission_revokes`, con roles/grants/revokes como *datos* en `project_membership`. Eso es el motor preset+overrides de §4 de este ADR, ya desplegado. **No existe nada:** ningún nivel que no sea proyecto. `has_permission` recibe un `project_id` y nada más, y no hay membresía de workspace, de línia ni de performance. **La dimensión de nivel es el coste íntegro de esta enmienda.**

> **NAMING (2026-07-19, cierra el Abierto #1):** la etiqueta = **rol** · el acceso = **permisos** (antes «rol de acceso»). En el texto de abajo, léase «oficio» → **rol** y «rol»/«rol de acceso» → **permisos**. Aplica igual a ADR-083. Motivo: el cliente no técnico parsea «rol» como *lo que hace* (no como nivel de permisos, que es jerga de dev); *oficio* y *perfil* descartados — oficio por romántico y por viajar peor (la app ya es multilingüe), perfil por genérico y por chocar con «perfil de usuario». Coste asumido: el schema sigue llamando `role` al acceso (`workspace_role`, `membership_role`) → desajuste UI («permisos») vs schema (`role`), a documentar al implementar.

> Grill largo con Marco (2026-07-19) para madurar el modelo de personas ANTES de construir comunicación de equipo/bolo. Disparador: "programador no es un concepto en Hour" (es una `person` alcanzada por una conversación; `person` no tiene tipo, la organización es texto libre) + el choque de que "Conversations" ya está ocupada (ADR-075) cuando Marco quiere hablar CON el equipo, no solo registrar difusión. Raíz del "inmaduro": el control de acceso de hoy cuelga del login (`workspace/project_membership.user_id`) y está desconectado del mundo de contactos (`person` sin login) — dos mundos sin puente.

- **Decisiones** (modelo decidido en principio, SIN implementar):
  1. **Persona única.** Un `person` por humano (ya es global, sin `workspace_id`). El login es opcional y se engancha encima; se unifican "contacto" y "usuario" sobre `person`, no dos mundos.
  2. **Tres conceptos separados, no uno** (el error a evitar es fundirlos):
     - **Oficio** (etiqueta; nombre TBD *oficio* vs *perfil*) — lo que alguien HACE (sonidista, distribución, programador). Sin poder, pura etiqueta. **Múltiple** por persona (programador Y técnico de sonido de otra compañía a la vez). Estándar + custom; el custom es seguro precisamente porque no da acceso.
     - **Membresía** — en qué contenedores está (workspace / proyecto / bolo). Decide QUÉ VE.
     - **Rol de acceso** — un paquete de capacidades. Decide CUÁNTO puede dentro de lo que ve.
  3. **Visibilidad por contenedor (Solución A), no por tipo de conversación.** Ves los contenedores donde eres miembro, a los tres niveles. El alcance lo da el NIVEL donde se asigna el rol (idea de Marco), no un atributo del rol: el mismo rol va ancho a nivel workspace y estrecho a nivel bolo. Efectivo = **unión** de tus roles por contenedor; owner/admin del workspace = todo. NO se tipa la conversación por dominio — la separación sale de en qué contenedor/faceta vive. (Caso road manager: rol en un bolo sí, en otro no → ve lo de road manager solo donde lo es.)
  4. **Roles = pocas capacidades, generales; eje ver/editar por faceta.** No 30 permisos: un puñado de facetas (conversaciones, dinero, hoja de ruta, producción, materiales…), cada una en `ver | ver+editar` (editar implica ver; NO se juntan — el caso normal es ver-sin-editar). Rol = bundle de esas parejas; **override por persona** enciende/apaga una pareja suelta (patrón rol + grants/revokes, ya presente en `project_membership`). Capacidades peligrosas (borrar, membresías, facturación) bloqueadas/ocultas, fuera de la carta del cliente. **Dinero es su propia faceta y ahí lo sensible es el VER, no el editar.** Requisito duro: vista de "**permisos efectivos y de dónde salen**" (rol + overrides) — sin ella los overrides se pudren en el misterio de WordPress.
  5. **Organización = entidad; conversación anclada en org Y/O persona (al menos una).** Cubre: solo persona (freelance sin institución) · solo org (el Grec sin nombre aún — el "vacío" que Marco señaló) · las dos (Ana del Grec). **Persona↔org es una relación** (contextual, varias, con historia), no una columna en la persona — misma lógica que el rol/oficio. La persona es la cara; la org, el fondo que persiste.
  6. **Login solo para OPERADORES** (quien entra a operar en la herramienta). Contrapartes (programadores, teatros) NUNCA hacen login — son sujetos, reciben por link/email (ficha técnica, hoja de ruta). El operador (equipo propio, técnico que coordina por la herramienta) sí. **"Dar de alta"** = acto deliberado que cruza a un contacto de sujeto a operador; no automático. Se enlaza a la persona por INVITACIÓN; un alta fría que coincida por email NO se enlaza sola (seguridad). Enforce por **FLUJO/UX** ("invitar a operar" no existe en la ficha de un contacto de difusión), no por candado de tipo (no se reintroduce el tipado de personas). Consecuencia de negocio (Phase 1): contactos = datos gratis e ilimitados; operadores = plazas (seats), el eje de expansión.

- **Rechazado**:
  - *Tipo en la persona* (`person.kind`) — una persona es varias cosas a la vez y depende del contexto; el "qué es" se deduce de las relaciones que le apuntan.
  - *Un rol que fusiona oficio + acceso* — "lo que haces" y "lo que puedes ver" no van siempre juntos (sonidista freelance con crédito en convocatoria pero sin acceso al dinero; co-director con acceso sin oficio).
  - *Alcance dentro del rol* — a favor de "el alcance lo da el nivel donde asignas" (mismo rol ancho/estrecho por persona).
  - *Tipar conversaciones por dominio (Solución B)* — descartada de salida; solo se justificaría si un mismo contenedor mezclase dominios de verdad (no es el caso hoy).
  - *Roles componibles estilo WordPress delante del cliente* — el compositor de capacidades es power-user; para una compañía de teatro no técnica = no-uso + riesgo de fuga. Cliente = presets; composición = avanzado/Phase 1.
  - *Login para cualquier contacto / automático* — el programador nunca hace login.

- **Por qué**: el target es un EQUIPO (3-15 pers.), no un operador solo. El eje que importa no es "con quién hablas" (externo/interno) sino CONTEXTO (qué contenedor) × AUDIENCIA (rol/capacidad). Separar oficio (etiqueta sin poder) de acceso (poder, presets + overrides) mata las fugas. Visibilidad por contenedor + unión cubre "jefe ve todo / técnica ve lo suyo / road manager por bolo" con lo mínimo. Org-ancla llena el "vacío" de negociar sin nombre. Login-solo-operadores deja a las contrapartes como datos (base de la expansión por seats).

- **Abierto**: (1) nombre del oficio — *oficio* vs *perfil* (Marco cierra luego). (2) La capa de comms en sí (hilos sobre contenedores) — este ADR es su prerrequisito; sigue aparcada en `_notes/_flux.md § 2026-07-19` (las 3 formas: hilo polimórfico / puente-ingest / IA-generada).
- **Status**: **provisional — decidido en grill, SIN implementar.** No toca schema todavía. Este ADR es el mapa; construirlo es trabajo aparte.
- **Re-evaluate when**: al implementar (orden: identidad+oficio+membresía → roles/capacidades → org); o si un contenedor pasa a mezclar dominios de verdad → reabrir Solución B (tipado de conversación).

## [2026-07-19] — ADR-083 · Capa de comms — hilos sobre contenedores, sub-hilos = facetas, permisos de ADR-082 (resuelve el Abierto #2 de ADR-082)

> **ENMIENDA (2026-07-20)** — segunda vuelta del mismo grill, tras dibujar la capa (`_notes/spec-access-comms-decisions.md`, `app design/*.html`). Sigue SIN implementar y sin tocar schema.

- **1 · Una sola fórmula de audiencia — cae el §5.** La audiencia de cualquier hilo es `derived(facet, container) ∪ invited`. Vale igual para los hilos de faceta y para los libres: un hilo libre no tiene faceta, así que su conjunto derivado es vacío y queda solo la lista de invitados — que es exactamente el "participantes explícitos" del §5, sin mecanismo aparte. **Supera el reparto en dos modelos de audiencia del §5**; lo que allí eran dos reglas es un caso degenerado de una. Menos superficie, no más.
- **2 · Un invitat puede entrar en hilos de faceta, incluido Diners.** Marco levanta la restricción implícita de "solo hilos libres". No rompe la derivación: el invitado entra por el término `∪ invited`, el derivado sigue resolviéndose por permiso como siempre. El `invitat` (membresía sin login, con fecha de fin) se define en la enmienda de ADR-082; aquí solo importa que es un sumando de la audiencia, no una excepción a ella.
- **3 · Un hilo libre nunca hereda los invitados concedidos a nivel de faceta.** Siempre tiene su lista explícita propia. Es la única asimetría que sobrevive, y es deliberada: la herencia por faceta es lo que arrastraría a alguien de fuera a una conversación que nadie decidió darle.
- **4 · "Una sola lista para las tres cosas" (§4) ahora es literal — pero la lista es por nivel de contenedor.** Ordenar, ver y abrir siguen colgando de la misma lista de facetas; lo que cambia es que esa lista no es plana: qué facetas existen depende del nivel (espai / projecte / línia / bolo). Ver la enmienda de ADR-082 para la tabla y su regla de reversibilidad (filas, nunca código).
- **5 · `General` no es una faceta.** Es el hilo propio del contenedor: existe siempre y su audiencia son exactamente los miembros. Un "permiso de General" sería falso — no puede ser `res` para un miembro. Queda fuera de la tabla de facetas.
- **6 · La transparencia del §5 sobrevive en un sitio concreto: la línea de audiencia por hilo.** "Ho veuen 5 — per permís de logística", pegada al hilo, **nunca plegable**. Es donde hace falta la respuesta: justo antes de escribir. El roster completo de permisos pasa detrás de una puerta — se leen hilos cincuenta veces al día y se comprueba quién los ve tres veces al mes; esa frecuencia no justifica una columna permanente. La exigencia del §5 no se rebaja, se coloca.
- **7 · `Producció` queda FUERA de las facetas** (ver la enmienda de ADR-082 §5). Sobrevive como rol.


- **Abierto (añadido)**: ¿comms aparece en el Desk como quinta preocupación? Un run `MISSATGE` encaja en la gramática, pero pasar de 4 a 5 etiquetas cuesta calma y "todo lo no leído" convierte el Desk en una bandeja de entrada. Criterio propuesto si entra: **solo un mensaje que lleve una pregunta abierta dirigida a ti**.
- **Status de la enmienda**: **provisional — decidido en grill, SIN implementar.** El portón sigue en pie: usar la app una temporada real de difusión antes de construir nada de esto.

> **NAMING:** ver la nota de ADR-082 — la etiqueta se llama **rol** y el acceso **permisos**. Donde abajo diga «rol X abre sub-hilos», léase **permiso**.

> Continuación del mismo grill (2026-07-19), ya cerrado el modelo de acceso (ADR-082). Marco arrancó todo esto queriendo comunicación de equipo y por bolo (incl. "el día del bolo, un canal donde el equipo se habla"). Con el acceso decidido, media capa de comms cae sola: quién puede estar (operadores), quién ve (capacidades), participantes del bolo (derivables). Este ADR fija la FORMA; no toca schema.

- **Decisiones** (forma de comms, decidida en principio, SIN implementar):
  1. **Un solo mecanismo polimórfico.** Un "hilo" (cadena de mensajes) que cuelga de cualquier contenedor — bolo/performance, conversación de difusión, proyecto, compañía/workspace — igual que `task` ya es polimórfica. El log de difusión diseñado (`conversation_event`) pasa a ser "hilo colgado de una conversación"; el canal del bolo es "hilo colgado de un performance". **Supera** ADR-056/065 ("comms = timeline solo dentro de Contacts"), decidido cuando comms era solo difusión.
  2. **Asíncrono, estilo Slack, hub por contenedor.** No es chat en vivo (sin realtime/presencia/"está escribiendo"): persiste, se ordena, avisa. Cada contenedor = un hub. La jerarquía de contenedores (compañía → proyecto → bolo) ES la agrupación — no hay concepto separado de "canales". Realtime queda explícitamente FUERA.
  3. **Sub-hilos dentro de un contenedor = las FACETAS** (fijas, pocas: técnica / logística / dinero / general…) **+ sub-hilos "libres" con label definido** (mismo patrón que oficios/roles custom). El libre existe porque las compañías hablan de cosas que no encajan en ninguna faceta. (El caso road manager de ADR-082 EXIGE este nivel: dentro de un bolo, hilos separados por tema para poder gatear "road manager ve logística, no dinero".)
  4. **Permisos = los de ADR-082, sin sistema nuevo.** `ver | ver+editar` por sub-hilo (mismo eje); **"abrir/crear un sub-hilo" = una capacidad más** (gateada por rol — "el rol X abre sub-hilos, el técnico no"). La faceta hace **triple servicio**: ordena la conversación (sub-hilo), decide quién lo ve y quién lo abre. Una sola lista (la de facetas) para las tres cosas.
  5. **Audiencia — dos modelos según el tipo de hilo:**
     - **Fijos (faceta) → gateados por capacidad (automático).** Quién ve = derivado de la capacidad de la faceta + membresía del contenedor. Nadie se olvida; escala con los roles.
     - **Libres (ad-hoc) → participantes explícitos.** Sin faceta que los gatee, eliges quién entra al crearlo (por defecto: los del contenedor; se estrecha si se quiere).
     - **Transparencia para TODOS:** siempre se ve la lista resuelta ("esto lo ven estos N, por su rol") — el "veo quién entra" también en los automáticos. Es la "vista de permisos efectivos" de ADR-082 aplicada a hilos.
  6. **Difusión (hacia fuera) = puente, no host.** Programadores/teatros no son operadores (sin login, ADR-082) → se habla por email; Hour archiva vía BCC (ADR-028). Lo fuerza la regla de login, no es elección.
  7. **Canal automático del bolo (la chispa original) — no se "crea", EXISTE**, porque el bolo es un contenedor y todo contenedor tiene su hub con sus sub-hilos. Lo "automático" no es crearlo: es que Hour PROPONGA abrirlo / avisar a la crew asignada unos días antes (consent-first, ADR-069), no un blast solo. Participantes derivables del bolo (sus operadores asignados).

- **Rechazado**:
  - *Mecanismos separados* (log de difusión / chat de bolo / canal de compañía como tres sistemas) — a favor de uno polimórfico (visibilidad, participantes y archivado se escriben una vez).
  - *Chat en vivo* — compite con WhatsApp y pierde; mundo de construir (websockets, push) para 5 personas; el valor (lo hablado pegado al dato como memoria) el asíncrono lo da igual.
  - *Sub-hilos libres sin estructura (Slack puro)* — a favor de fijos=facetas + libre-con-label; los libres puros son el "¿en qué hilo escribo?".
  - *Audiencia explícita para TODO* (inversión que Marco propuso y descartamos juntos) — tira el modelo de roles, devuelve a gestión manual de accesos, y el peligro real en coordinación de bolo es quedarse CORTO (olvidar a alguien → se pierde info), no pasarse. Explícito se queda solo para los libres.

- **Por qué**: con el acceso ya decidido (ADR-082), comms es más pequeño de lo que parecía — enchufa en la misma máquina. Un mecanismo + hub por contenedor + sub-hilos=facetas reusa capacidades para ordenar, ver y abrir. El reparto de audiencia (auto para fijos, explícito para libres) coge lo bueno de cada uno: los fijos no se olvidan de nadie, los libres los controlas tú.

- **Abierto / diferido**: (1) **la lista de facetas** — ahora es la espina de TRES cosas (acceso + estructura de comms + permisos de comms); acertarla importa el triple. (2) Schema de hilo/mensaje. (3) Mecánica del ingest BCC (ADR-028). (4) Notificaciones. Realtime está descartado, no diferido.
- **Status**: **provisional — decidido en grill, SIN implementar.** Compañero de ADR-082; comms se apoya en el modelo de acceso. No toca schema. Resuelve el Abierto #2 de ADR-082.
- **Re-evaluate when**: al implementar (junto con ADR-082); si el asíncrono se queda corto (improbable); si los sub-hilos libres proliferan y hacen ruido.

## [2026-07-19] — ADR-084 · Cubo 2 del rediseño del Planner: bloques multi-día por serie, readiness explícito, vencimientos aparcados

> Cierre de las cuatro preguntas de modelo que quedaron abiertas al implementar el rediseño de las cards del Mes (Scope v2, Cubo 1). Marco decide; dos migraciones aditivas, sin backfill.

- **1 · Multi-día = N filas + `series_id`, no una fila con rango.** Un bloque de ensayos es una fila **por día**, todas compartiendo `date.series_id`. Aunque `date.ends_at` ya existía, una sola fila no puede decir lo que el dominio necesita: cada día tiene sus propias horas **y su propio estado**, porque se proponen cinco semanas y se confirman dos. `ends_at` conserva su función real (hora de fin *dentro* del día). El Planner pinta las filas consecutivas de una serie como una banda: el bloque es un *render* de las filas, nunca una entidad — nada que sincronizar, nada que caduque. Creación: una acción crea la semana entera de golpe (N filas, mismo `series_id`). Migración `2026-07-19_date_series.sql`.
- **2 · Vencimientos: APARCADO.** Se propuso proyectar sobre el Planner las tareas con `task.due_at` (que ya existe, sin schema nuevo). Marco: **las tareas no salen en el calendario, por ahora no** — "al menos no las tareas como tal". No se construye nada. Si el vencimiento vuelve a hacer falta, se replantea la forma antes que la implementación.
- **3 · El `✓` de logística son flags explícitos.** `performance.readiness jsonb` (`{"hotel":true,…}`), marcado por el operador. Descartado derivarlo de si hay texto en `logistics`/`technical`: mentiría en ambos sentidos (una nota "hotel: pendent" se leería como hecho). Un jsonb y no una columna por ítem, porque la lista crecerá (visa, transporte, contrato) y añadir uno no debe costar migración; el vocabulario de claves vive en `$lib/performance.ts`, igual que el de estados. Migración `2026-07-19_performance_readiness.sql`.
- **4 · Las fechas siguen naciendo tentativas.** Se propuso invertir el default a `confirmed` dejando lo tentativo explícito. **Rechazado por Marco:** las fechas nacen tentativas. Es coherente con §1 — primero se propone, después se confirma. `date_status DEFAULT 'tentative'` sin tocar.

- **Por qué**: las cuatro eran justamente las preguntas que tocaban schema, y por eso se separaron del reskin visual (Cubo 1). Las dos que sobreviven son aditivas y no requieren backfill: `series_id` NULL = fecha suelta, que es lo que son todas las filas existentes.
- **Status**: **APLICADO en producción 2026-07-20** (Marco autorizó explícitamente; verificado contra la base viva: 0 de 21 fechas y 0 de 29 performances tocadas). Migraciones: `date_series`, `performance_readiness`, `create_date_series` (RPC atómica), `workspace_booking_mode` (CHECK) y `update_workspace_booking_mode`. Construido encima: ticks de readiness (mostrar + marcar), banda multi-día en el Mes, rango horario, `BlockForm` con la regla de días. **Sin desplegar** — todo en la rama `feat/planner-mes-cards`.
- **Añadido durante la implementación (§5) — `booking_mode` de ADR-002, que estaba decidido y nunca construido.** Al preguntar Marco por qué la card decía "1st hold", el escaneo encontró que `settings.booking_mode ∈ {simple, prioritized}` se decidió con el enum de estados y no existía en código: la UI enseñaba el rango en todos los espacios, incluidos los de teatro que no llevan cola de prioridad. Ahora el rango solo se dice donde la convención es de prioridad; el estado guardado **no se reescribe** (una workspace que pase a `prioritized` recupera sus rangos intactos), y el modo se resuelve **por card** porque el Planner muestra varias workspaces a la vez.
- **Re-evaluate when**: si aparece un vencimiento que no es tarea de nadie (§2); si la lista de readiness crece hasta pedir entidad propia (§3); si crear fechas una a una y confirmarlas se vuelve trabajo pesado (§4).
- **Abierto**: revisar si usar `custom_fields` como vía de escape (precedente `season`) está bien hecho o es deuda — encargo de Marco, cuestión de método, independiente de esta feature.

- **Correcciones de Marco al probarlo (2026-07-20, mismo día):**
  1. **Un bloque es CARDINALIDAD, no un tipo.** Se construyó como pastilla «Block» con un selector de tipo dentro — la misma pregunta dos veces, y una taxonomía donde «bloque» convivía con «ensayo» como si fueran comparables. No lo son: uno es *qué es*, el otro *cuántos días dura*. La pastilla vuelve a ser el tipo y «varios días» es una casilla dentro del formulario de fecha. `BlockForm` desapareció; quedó `BlockDays`, un panel que solo responde «qué días».
  2. **Por defecto los siete días, no de lunes a viernes.** El default salió de copiar el ejemplo del mock; una compañía de artes escénicas trabaja fines de semana y una regla que los quita en silencio empieza equivocada. Estrechar es el acto deliberado.
  3. **La unidad es la SESIÓN, no el día — guard de una-fila-por-día ELIMINADO.** Un día de ensayo tiene mañana y tarde y se confirman por separado. El guard existía para proteger la banda, pero nunca la rompía: los bordes se derivan por pertenencia del DÍA, y el día sigue perteneciendo. Migración `2026-07-20_date_series_allow_multiple_slots.sql`.
  4. **Que una card sea pequeña no decide qué existe.** Regla de visualización, de Marco: un bolo → su hora; **dos funciones distintas el mismo día → los dos nombres y las dos horas, siempre** (nunca se colapsan); varias sesiones de *lo mismo* → primera hora + contador `+N`, y el hover lleva todas. Lo que separa los dos casos no es cuántas hay, es **si son la misma cosa**.
  5. **El horario interno del bolo no es un problema**: que el mes enseñe solo la hora de función es correcto — las cinco franjas de ADR-023 existen para el road sheet. Lo que sí falta es poder **añadir tipos de franja** (ver `_tasks.md`).

- **Status (reconciliación 2026-07-20)**: el código dejó de estar sin desplegar — los 29 commits de planner+identidad se reconciliaron sobre `main` en `feat/planner-identity`, separados de la capa de comms con la que compartían rama pero **ningún fichero**. Las cinco migraciones de este ADR (`date_series`, `performance_readiness`, `create_date_series` + los dos `CREATE OR REPLACE` posteriores, `workspace_booking_mode`, `update_workspace_booking_mode`) estaban **ya vivas en producción y absorbidas en el checkpoint de `main`**: se verificó contra la base viva (`date.series_id`, `project.initials`, `performance.readiness`, `workspace.settings->>'booking_mode'`, RPC `create_date_series`). No se traen a `build/migrations/` para no dejar SQL re-aplicable en el árbol; su historia está en el checkpoint. **Nota de arqueología**: la rama `feat/planner-mes-cards` que cita el Status anterior ya no existe como nombre (era un duplicado exacto de `feat/identity-monogram`); sus commits están en `main`.

## [2026-07-20] — ADR-085 · El invitat: membresía sin login, y delegación acotada por el delegante

> Continuación del grill de ADR-082/083, reabierto 2026-07-19/20 al dibujar la página de bolo. El disparador fue un accidente de diseño: la segunda pasada inventó un contacto de la sala participando en un hilo por link firmado, y Marco lo tomó como buena idea en vez de como error. Eso obligó a mirar qué separaba realmente "dentro" de "fuera" y a cerrar quién puede meter a quién. Registro de trabajo completo: `_notes/spec-access-comms-decisions.md` §3-§4 (fichero de staging, borrable una vez plegado aquí).

- **Decisiones** (decididas en grill, SIN implementar):
  1. **El `invitat` es una membresía con permisos, menos el login, más una fecha de fin.** No es un mecanismo nuevo: mismos contenedores, mismas facetas, mismo eje `res | veure | veure+editar`. Lo único que cambia es `login = no` + `ends_at`. Cuarto término del vocabulario de ADR-082, junto a rol / permisos / operador.
  2. **No debilita ADR-082 §6, lo hace literal.** *"Login solo para operadores"* sigue siendo cierto palabra por palabra. Lo que cae es el supuesto tácito que iba pegado —que **estar dentro exigía login**—, y que nunca se decidió: se asumió. El muro nunca fue la membresía; el muro es el login y la plaza.
  3. **Se llega por link firmado. Sin cuenta. No consume seat.** El modelo de negocio de Phase 1 (contactos gratis e ilimitados, operadores = plazas) queda intacto.
  4. **Escribe y es parte del hilo**, no espectador. **Ve el historial completo** de los hilos en los que está, incluidos los mensajes anteriores a su invitación: un sub-hilo es *una* conversación, y el historial parcial fabrica referencias a cosas que no puedes ver.
  5. **Se invita a FACETAS de un contenedor, no a hilos sueltos** — así los hilos futuros de esas facetas ya lo incluyen. **Un hilo libre NO hereda los invitados de las facetas**: un hilo libre tiene siempre su lista explícita.
  6. **Puede invitarse a hilos de faceta, Diners incluido.** Marco levantó la restricción anterior ("solo hilos libres"). No rompe la derivación de audiencia: la audiencia pasa a ser `derived(faceta, contenedor) ∪ invitats`, **una sola fórmula para los dos tipos de hilo**, donde el `derived` de un hilo libre es el conjunto vacío. **Es más simple que la versión de dos mecanismos que sustituye** (ADR-083 §5, que enunciaba dos modelos de audiencia según el tipo de hilo).
  7. **Revocar no es borrar.** Lo que escribió un invitado se queda en el hilo: es el registro de la compañía.
  8. **Acaba con la cosa, no con un reloj.** La invitación lleva siempre un final: por defecto derivado del contenedor cuando el contenedor tiene fecha (pasa el bolo → se cierra el acceso, con un margen de semanas para la cola de factura/fotos), elegido explícitamente cuando no la tiene (un hilo libre de proyecto). Revocable a mano en cualquier momento. **Rompe con el precedente de la casa** — `roadsheet_share` tiene `revoked_at` y no `expires_at` — deliberadamente: un documento de una dirección que envejece hasta la irrelevancia no es el mismo riesgo que un canal de escritura vivo desde una URL sin autenticar.
  9. **Siempre visible** en el "quién entra y por qué", con quién lo invitó y cuándo.
  10. **Delegación acotada por el delegante: solo puedes dar lo que tienes**, en los tres ejes — **faceta** (no puedes dar una faceta que no tienes), **verbo** (con `veure` no puedes dar `veure+editar`), **nivel** (tu nivel o más estrecho, nunca más ancho).
  11. **Lo que tienes es el TECHO, nunca el DEFAULT.** El default de cualquier invitación es el preset mínimo; cada faceta por encima se enciende a mano. Un invitado *puede* acabar viendo el caché — nunca por herencia, solo porque alguien que tiene Diners lo dio deliberadamente, con línea de confirmación explícita ("estàs donant la conversa econòmica a algú de fora de la companyia").
  12. **"Invitar" desaparece como capacidad separada.** La regla del techo la sustituye: un admin lo tiene todo, luego puede dar todo; una road manager delega dentro de lo suyo. Una regla en vez de dos, y el caso de las 8 de la mañana sobrevive — puede meter al técnico de la sala en Tècnica/Logística porque las tiene, y no puede meter a nadie en Diners porque no la tiene.

- **Rechazado**:
  - *Que el invitado solo pudiera entrar a hilos libres* — Marco lo levantó; la fórmula unificada de audiencia (§6) sale más barata que mantener dos mecanismos para evitar un caso que de todas formas hay que poder autorizar a mano.
  - *Invitado como espectador* (solo lectura por link) — si está en el hilo, está en la conversación; media presencia obliga a explicar por qué unos mensajes no se pueden responder.
  - *Historial parcial desde la fecha de invitación* — produce referencias huérfanas dentro de una misma conversación.
  - *Borrar lo escrito al revocar* — el registro es de la compañía, no del invitado.
  - *Invitación sin caducidad, siguiendo `roadsheet_share`* — ver §8; el precedente se rompe a propósito.
  - *Herencia de facetas al invitar "al bolo"* — Marco se negó a firmar un modelo donde invitar a alguien a un bolo pudiera arrastrar Diners.
  - *Una capacidad "invitar" gateada por permisos* — redundante con §10 (§12).
  - *Acotar la CANTIDAD de invitados* — quien tiene acceso ancho puede crear muchos. Con caducidad y roster visible, se acepta para una compañía de 3-15 personas. **No construir para esto.**

- **Por qué**: el modelo de ADR-082 confundía dos cosas distintas bajo una sola frontera — quién paga plaza y quién puede estar en una conversación. Separarlas cuesta un campo (`ends_at`) y un modo de acceso (link firmado), y a cambio hace representable lo que la coordinación de un bolo hace de verdad: a las 8 de la mañana el técnico de la sala está dentro de Tècnica y de Logística, no fuera con una copia PDF. La fórmula única de audiencia es el dividendo real: el `invitat` no añade un segundo camino de resolución, colapsa los dos que había en uno. Y la delegación acotada por el delegante es la única regla que hace segura la apertura: nadie puede filtrar hacia fuera lo que no ve hacia dentro, y como el default es el mínimo, la fuga por descuido no existe — solo la fuga deliberada, que es la que se puede confirmar por pantalla.

- **Abierto**: (1) **Revocar no tiene pantalla** — un operador deja de serlo al final de una gira: el acceso se cierra, la persona vuelve a contacto, todo lo que escribió se queda. Nadie lo ha diseñado; es la otra mitad de "dar de alta", y aplica igual a operadores y a invitados. (2) **Si `roadsheet_share` debe adoptar la regla de caducidad del invitado** — abierto, no ahora. (3) Schema: ni el `ends_at`, ni el link firmado, ni el nivel de contenedor existen; recuérdese que `has_permission` solo toma `project_id` y que no hay membresía de workspace/línia/performance — **la dimensión de nivel es el coste de construcción entero**. (4) La línea de audiencia por hilo ("Ho veuen 5 — per permís de logística") es lo que sostiene la transparencia de ADR-083 §5 cuando el roster pasa a estar detrás de una puerta: **no puede plegarse nunca**.
- **Status**: **provisional — decidido en grill, SIN implementar. Cero schema tocado.** Amplía ADR-082 (§2 el invitado como cuarto término; §6 aclarado, no revocado) y supera ADR-083 §5 (dos modelos de audiencia → una fórmula). **Sigue en pie el gate duro: usar la app durante una temporada real de difusión antes de construir nada de esto.**
- **Status (2026-07-20, tarde)**: Marco decide construir **hilos CON facetas** como primera vuelta, en vez de la rebanada fina sin facetas que se le propuso. Asumido a sabiendas: la tabla de facetas se construye antes de la temporada que debía validarla, y lo que lo hace tolerable es que la lista es **datos, no código** — corregirla es un `UPDATE`. Trabajo en rama aparte de la sesión paralela.
- **Re-evaluate when**: al implementar, junto con ADR-082/083 (orden: nivel de contenedor → invitat → link firmado); si aparece un invitado que necesita volver temporada tras temporada y la caducidad se vuelve fricción en vez de garantía; si el roster de invitados de una compañía crece hasta pedir gestión propia (hoy explícitamente no se construye para ello); si al diseñar la pantalla de revocar se descubre que operador e invitado no comparten la misma salida.

---

> **ADR-082/083/085 son canon aquí, y su implementación está bloqueada.** El
> pensamiento vive en `main` desde el 2026-07-20; lo que sigue fuera es solo el
> material de construcción: la migración `2026-07-20_comms_threads_and_membership.sql`
> (604 líneas, **sin aplicar**) y los 7 prototipos de `app design/`, ambos en la rama
> `feat/comms-threads`. Se dejaron fuera a propósito — SQL re-aplicable en el árbol
> invita al error, y los prototipos no entran en el build. Los dos bloqueantes de
> arquitectura están en `_tasks.md § Bloqueado`. El siguiente ADR nuevo es **087**.

## [2026-07-21] — ADR-086 · Money v3: el dinero deja de girar alrededor de la factura

> Estructura decidida en grill con Marco 2026-07-21. **NO implementado; diseño y
> build pendientes.** Detalle estructural completo, delta de schema y sección de
> futuro en `_notes/spec-money-v3-decisions.md`. Empezó como "cerrar identidad
> fiscal" (gap #3 de contenedores) y creció a un rediseño del dinero.

- **Decisión** (seis piezas):
  1. **Factura = módulo por espacio** (`workspace.settings.invoicing_mode` ∈
     off/interno/legal). Legal = **Factura**, interno = **Proforma**.
  2. **Identidad fiscal = tabla propia `fiscal_identity`** con dueño blando
     (cuenta por defecto, workspace override), congelada como snapshot en la
     factura. Dirección estructurada, IBAN+SWIFT. **Refina ADR-062.**
  3. **El dinero es el suelo, facturar es opcional encima.** `payment` se
     desacopla de `invoice`; el fee del bolo es el ancla; "cobrado" se deriva de
     pagos contra el fee. **Invierte la derivación de cobro de money v2 (ADR-074)**
     — por eso es v3.
  4. **Tamaño A ahora, B-ready por una espina estrecha** (scope·contraparte·
     categoría nullable). No se construye B (dinero a artistas, P&L). Guardia
     anti-sobre-construcción escrita en el spec.
  5. **Numeración auto-correlativa** en los dos modos, dos series separadas
     (Factura por `fiscal_identity`+año; Proforma por workspace+año), al emitir.
  6. **El receptor reutiliza `fiscal_identity`** (workspace-owned); la factura
     enlaza y congela emisor+receptor; difiere la entidad `organization` (gap #1).

- **Frontera de producto (gate)**: money v3 reabre en parte la frontera de
  `_context.md` ("Hour no es la gestoría"). El tamaño A es libro de dinero, no
  compliance; el tamaño B (nómina/intermittents, cierre) es otro producto y no se
  construye sin señal de uso real.

- **Futuro forward-compat (no build, nada puede cerrarlo)**: enlace fiscal entre
  empresas con consentimiento (patrón `person`/`workspace_person`); lo habilitan
  el dueño-blando de `fiscal_identity` + el snapshot de la factura.

- **Abierto**: (1) el **diseño** — house-style del PDF de factura/proforma,
  formularios de identidad fiscal, cambios de UI de Money; Marco lo hace en frío.
  (2) El **build** — delta de schema en el spec; backup/preflight + RLS
  proporcionales (payment/invoice, ~11 políticas de dinero).

- **Status**: **estructura cerrada, NO implementado.** Va **primero, antes de la
  revisión de contenedores** (el campo "identidad fiscal" de la portada queda
  absorbido aquí). El PDF "casi ya" lo pone en camino crítico. Sujeto a una
  lectura en frío de Marco; si cambia una pieza estructural se añade Status
  (append-only).

- **Re-evaluate when**: aparezca señal de uso real que pida el tamaño B; el enlace
  fiscal entre empresas se vuelva demanda; o la dirección estructurada necesite
  automatización (e-invoice Facturae/EN-16931).

- **Status 2026-07-23 — diseño + build implementados (local), no desplegados.**
  El **diseño** (Parts A/B/C) es código *presentational* en rutas dev
  (`/dev/invoice`, `/dev/facturacio`, `/dev/money`). El **build** son 5
  migraciones aditivas en `feat/money-v3-build`, **no-breaking** con la Money v2
  viva (RPCs extendidos solo con params opcionales al final; la derivación
  cobrado-vs-fee se añade junto a la de v2, no la sustituye todavía). Verificado
  en Supabase local: sin drift, `svelte-check` 0/0, unit 348/348, RLS 126/126
  (120 v2 + 6 v3), y una review adversarial de las migraciones (11 hallazgos
  confirmados, todos corregidos, incl. una escalada RLS de payment). Falta,
  gateado: staging/prod con backup/preflight, y el wire de `/h/money` al modelo
  v3 (que completa la inversión de ADR-074). No cambia ninguna pieza estructural
  de este ADR.

## [2026-07-23] — ADR-087 · El bolo es la unidad de dinero: conversación → bolo → función; money v3 se re-ancla del `performance` al `bolo`

> Cerrado en grill con Marco 2026-07-23, al wire-ar la lente Money. El propio
> grill destapó que el dinero de money v3 está anclado un nivel demasiado bajo.

- **Decisión (modelo):** el **bolo** (el trato con una sala) es la unidad de
  dinero, no la función. Esqueleto:
  - **Conversación** (difusión) → 1:N **Bolo**.
  - **Bolo** (trato: **una sala · caché · documento · cobrado · pendiente**) →
    1:N **Función** (`performance`).
  - **Función** = día · hora · road sheet · agenda. **No lleva dinero.**
  - El caché se negocia **por bolo** (Marco: "por bolo"), no por función; un
    bolo puede ser 1..N funciones (dos el sábado, una el domingo).
  - El bolo nace de una conversación confirmada **o** se crea a mano (opción c).

- **Qué muestra la lente Money (deriva del modelo):** arriba, la **posición
  general** (por moneda: pipeline · cobrado · **pendiente**); cuerpo = **bolos
  agrupados por obra** (nunca por línia); cada cabecera de obra lleva
  contratado · cobrado · pendiente; el **documento vive en el bolo** (chip que
  abre el PDF), no en una sección aparte; las funciones son sub-detalle del bolo
  (o solo en Planner). Se estrecha por pins (space/project/line). El "libro"
  aparece al bajar; ancho = agregado. **`pendiente = contratado (confirmado) −
  cobrado`**, con independencia de si hay factura.

- **Vocabulario:** `performance` **deja de ser "bolo/función atómica"** — se
  parte: `performance` = **función**; el **bolo** es entidad nueva. Refina
  `structure-model.md` (lo importante en Money es el bolo, la línia no agrega
  dinero).

- **Implementación elegida — P2 (padre nuevo), no P1 (promover):** se añade una
  entidad **`bolo`** por encima de `performance`; el **dinero sube al bolo**
  (caché, pago, factura, cobrado); `performance` se queda como la función
  (`bolo_id` FK; conserva `performed_at`, slots ADR-023, road sheet, planner).
  Backfill: cada `performance` existente → un bolo de N=1 (hereda venue/caché/
  proyecto/conversación; la función conserva fecha/agenda + recibe `bolo_id`).
  - **Rationale P2 sobre P1:** el scheduling (road sheet, planner, MonthGrid,
    slots) es **maduro, testeado y desplegado** (RLS 120/120, E2E 27/27); money
    v3 es **nuevo, sin desplegar, en rama `feat/money-v3-build`, sin mergear**.
    Disrupter el dinero (controlado, fuera de prod) es más barato y seguro que
    disrupter el scheduling. P2 es además más limpio: `performance` sigue siendo
    la función atómica que ya es.

- **Supersede / refina / absorbe:** **refina ADR-086** (el ancla de money v3
  pasa de `performance` a `bolo`: `fee_amount/currency` → `bolo`; `payment` y
  `invoice_line` referencian el bolo; `collected` = pagos-vs-caché-del-bolo;
  `list_money_performances` → una lista por bolo). **Absorbe** la tarea pendiente
  "multi-día para performances" (`series_id`): las varias funciones de un bolo
  la resuelven. **Refina** la vocab de `_context.md`/`structure-model.md`.

- **Blast-radius (P2, para el build):** *sube al bolo* — `performance.fee_amount/
  fee_currency/venue_name/city/country/conversation_id`, `create_invoice`,
  `issue_invoice`, `create_payment` (ancla), `create_expense` (ancla gig),
  `list_money_performances` (+`collected`), `update_performance_fee`,
  `invoice_line.performance_id`, `payment.performance_id`, y la UI `/h/money` +
  `MoneyModule` + `MoneyInvoices` + `RecordPaymentDialog` + `money.ts`/
  `moneybook.ts`/`invoice.ts`. *No se toca* — road sheet
  (`performance-bundle.ts`, `roadsheet`, `rosters`), `dates`, `planner`,
  `MonthGrid`, la agenda de `performance`.

- **Status:** **decidido, NO construido.** Gate: re-anclar money v3 al bolo
  **antes** de desplegarlo (nunca desplegar el ancla-por-función). Se construye
  sobre la rama `feat/money-v3-build` (revisando sus 5 migraciones sin desplegar,
  no añadiendo una capa encima). Prompt de handoff en
  `_notes/build-prompt-bolo-money-v3.md`.

- **Re-evaluate when:** aparezca un caché genuinamente por-función (una sala que
  paga por show, no por trato) — el bolo podría necesitar sub-importes por
  función; o un bolo multi-sala (un promotor contrata varias salas en un trato).
  Hoy: un bolo = una sala, un caché.

- **Status 2026-07-23 — re-ancla implementada (local), no desplegada.** Sobre
  `feat/money-v3-build`, revisando las 5 migraciones de money v3 (no una capa
  encima): nueva migración `20260722102000_money_v3_bolo.sql` (entidad `bolo`,
  `performance.bolo_id`, backfill N=1, caché fuera del `performance`) + las de
  invoice/payment revisadas al bolo. **Dinero al bolo:** `fee_amount/currency`,
  `payment.bolo_id`, `invoice_line.bolo_id`, y **también `expense.bolo_id`**
  (gasto de gig → bolo, resolviendo el "o a la función — decide" del blast-radius:
  el income es del trato y el coste también cuelga del bolo/línia; ninguna
  superficie de scheduling lee gastos por-función, así que no la toca).
  `list_money_performances` → `list_money_bolos`; `create_invoice` →
  `create_invoice_from_bolo`; `update_performance_fee` → `update_bolo_fee`;
  `create_bolo`/`delete_bolo` nuevos. Se **retiran** la vista
  `performance_redacted` y el trigger `guard_performance_fee_columns` (el gate
  `edit:money` del caché ahora vive en `update_bolo_fee`). Verificado en local:
  drift limpio, `svelte-check` 0/0, unit 357, RLS 127, build verde; review
  adversarial (4 lentes + verify) con 9 hallazgos corregidos, incl. una escalada
  RLS en `create_payment` (invoice+ancla ahora rechazado). **Abierto (no
  bloquea):** una función creada en Planner nace **sin** `bolo_id` — falta la UX
  de crear/enlazar deal↔funciones (hoy: `New deal` a mano en la lente + el
  backfill). No cambia el modelo de este ADR.

## ADR-088 — Grill 2026-07-23: las 4 lentes, Books, y el impuesto como adaptador de país

- **Contexto.** Sesión `/grill-me` sobre las tres dudas de Marco: (A) ¿son 4 las
  vistas, ni más ni menos?; (B) ¿son los nombres correctos y coherentes entre sí?;
  (C) ¿mostramos lo necesario? Foco: **Money**, la lente que menos convence (es la
  parte de artes escénicas que Marco nunca ha operado; el dinero se externaliza
  pronto a una gestoría, pero la titularidad es de la compañía). Detalle y fuentes
  (terminología del gremio, Verifactu ES, factura electrónica FR) en
  `_notes/grill-2026-07-23-lentes-y-money-books.md`. Refina ADR-065 (lens set),
  ADR-085 (facetas/escaleras), ADR-086 (money v3), ADR-087 (el bolo es el dinero).

- **A — Cuatro, ni más ni menos = 1 digest + 3 lentes.** *Más no:* difusión es una
  **persona** que cruza lentes (default-landing por rol), no un concern; los assets
  son acceso rápido (⌘K) + readiness (Desk) + entrar al contenedor, no una lente
  ("es un archivo" = almacenamiento, no dominio). *Menos no:* Money sobrevive como
  **costura de extensibilidad** (una lente empieza fina y profundiza sin tocar la
  nav), no por uso diario. **Desk no es una lente-par** — es el digest cross-concern;
  gana **pill propio** y sale del segmented "view as", que queda con las 3 lentes.

- **B — Fitness, no simetría.** Un nombre no debe *mentir* sobre su contenido (por
  eso muere "Fiscal" = palabra del gestor, y "Numbers" = deja de decir dinero y se
  necesita para una futura lente de datos). Desk · Planner · Conversations se
  quedan. **Money → concepto `accounts`; etiquetas EN `Books` · ES `Cuentas` ·
  FR/CA `Comptes`** — se traduce el *idiom* ("do the books / echar cuentas / faire
  les comptes"), no la palabra. La ruta física `/h/money` se conserva (rename a
  `accounts` = pase mecánico diferido; el usuario nunca ve la ruta).

- **C — Books se organiza alrededor del bolo.** Spine = filas de bolos, no
  secciones-tipo. Cabecera por moneda: **Vendido (Σ bruto)** lidera, luego Cobrado,
  y **Pendiente/Vencido** (owed — la cifra-acción, derivada de facturas emitidas sin
  cobrar vía aging) como número de acción; pipeline (holds) demovido. Neto-tras-tasas
  por bolo como compañero del bruto. Vencido → tarea a Desk. Entidad: `bolo` = 1 sala
  + 1 contrato + 1 fee/pagador/factura, 1..N funciones; discriminador "cambia el
  dinero o la sala → otro bolo"; **gira = `line.kind`, no un nivel** (una gira exige
  ≥3 municipios; un bolo de 2 funciones no lo es).

- **Alcance de la factura (proforma, no emisión legal).** Emitir la factura es
  trabajo de la compañía, pero hacerlo *desde Hour* la convierte en "software de
  facturación" → **Verifactu (ES, 2027, multa ≤50k€) / Factur-X·Chorus Pro (FR,
  2026-2027)**. Books llega hasta **proforma + radar de cobro + handoff** y **se para
  antes** de la emisión certificada: esa última milla es por-país y diferida.

- **El impuesto como adaptador de país (la decisión estructural).** El fiscal es
  *inherentemente* por-país (España IVA/IRPF ≠ Francia TVA multi-tipo). El eje de
  variación es cierto y con nombre → costura debida, pero como **frontera de datos,
  no framework**: (1) **núcleo universal, agnóstico de impuestos** — el bolo/fee/
  cobro no saben de fiscal; (2) **impuesto genérico** = tabla `invoice_tax_line`
  con `kind ∈ {add, withhold, exempt}`, tipo con signo, `total = subtotal + Σ`;
  la factura snapshotea su `country`; (3) el **preset** (qué líneas aplican) vive en
  la capa app, **solo España relleno** (`esTaxLines`: IVA add + IRPF withhold; exento
  con motivo para intracomunitario/export). Francia = otro preset + su emisión legal,
  **cero migración del núcleo**. Se **quitan** las columnas hardcodeadas
  `vat_pct/vat_amount/irpf_pct/irpf_amount` de `invoice`.

- **Status 2026-07-23 — implementado (local, no desplegado), plegado dentro de
  money-v3.** Sobre `feat/money-v3-build`: nueva migración
  `20260722104200_money_v3_invoice_tax.sql` (invoice.country, drop vat/irpf, tabla
  `invoice_tax_line` con RLS clon de `invoice_line`); `create_invoice_from_bolo`
  reescrita a `p_tax_lines jsonb` + `p_country` (núcleo firma+suma, cero IVA/IRPF);
  `db-types.ts` regenerado (diff quirúrgico); `money.ts` (`applyTaxLines`/`esTaxLines`;
  `MoneyInvoiceItem` sin vat/irpf, con country+tax_lines); vista `/h/money`
  (cabecera Vendido→Pendiente/Vencido vía aging, neto por bolo, diálogo vía preset);
  `MoneyInvoices` (render de tax_lines); APIs `/api/invoices` (+`[id]`); i18n
  Books/Cuentas/Comptes + `books.*`; `LensSwitcher` (Desk pill + 3 lentes).
  **Verificado local:** `db:reset` OK (migración+objetos confirmados en DB local:
  `invoice_tax_line` RLS force, `invoice.country` sí / `vat_pct` no, `v_country`
  assigned); `svelte-check` **0/0** (1825 ficheros); unit **368/368** (incl. tests de
  `applyTaxLines`/`esTaxLines` + regresión de redondeo). **Review adversarial**
  (4 dim × find+verify): 4 bugs reales cazados y corregidos — `v_country` NULL,
  redondeo TS≠SQL (1 cént IRPF), doble-conteo Cobrado/owed, `docs[0]` sin orden.
  **RLS pendiente:** la suite `test:rls` apunta vía `.env.test` a la DB **hosted v2**
  (los RPC de money-v3 → 404 allí) y `db:reset` local no siembra fixtures/usuarios;
  las 5 fallas son mismatch de entorno, no del cambio (p.ej. `payment.test` peta en un
  `list` *antes* de llamar al RPC editado). La suite RLS se valida en el entorno
  hosted-v3 (baseline CI); la policy de `invoice_tax_line` es clon fiel de
  `invoice_line`. **Follow-ups deliberados:** `InvoiceDocument.svelte`/`invoice.ts`
  (PDF imprimible) siguen con IVA/IRPF local — a tax_lines cuando se cablee a datos;
  UI de preset por-país (hoy inputs IVA/IRPF = preset ES); rename físico `accounts`.

- **Status 2026-07-23 (posterior) — DESPLEGADO.** El status de arriba («local, no
  desplegado») quedó superado ese mismo día: money v3 (ADR-086/087/088) se desplegó
  a producción. Runtime `a35e8c4`, `dirty:false`. Gate completo verde: backup a R2
  (run 30010780853) → staging baseline (run 30012286297) → prod migrate plan
  (run 30013059054) + apply (run 30013141085) → worker deploy. Evidencia y detalle
  en `_tasks.md § bloque 7` y `_context.md § Producción`.

## ADR-089 — El viaje es un trayecto multi-etapa: origen → destino + tramos, con documentos por tramo

- **Contexto.** Sesión 2026-07-23. El modelo trata el viaje (`date` con
  `kind='travel_day'`) como **una sola ciudad + `travel_direction`**
  (outbound/return/leg): `travelText` solo puede decir `→ Sevilla`, nunca
  `Barcelona → Sevilla` — el origen no existe como dato. Marco: un viaje tiene
  **origen y destino** (donde empieza y donde acaba) y **etapas multimodales** en
  medio (avión → taxi → metro), y **cada tramo debe aceptar documentos** (billete
  de avión en PDF, subible y descargable). Elegido en frío entre tres formas
  (solo extremos / etapas en JSON / **tabla completa**) → gana la tabla completa,
  con los 9 modos. Refina ADR-072 (hold grammar + `travel_direction`), ADR-078
  (dates y `awayBands()`), ADR-023 (road sheet), ADR-056 (materials/R2).

- **Decisión — viaje = extremos gruesos + tabla de tramos.**
  - **Extremos en `date`** (lo que pinta el card): `origin_city`,
    `origin_country`, `destination_city`, `destination_country`. Baratos y
    siempre presentes aunque el viaje no tenga desglose; el card muestra
    `origin → destination` (fallback a `city`/dirección para filas viejas).
  - **`travel_direction` se queda**: sigue alimentando `awayBands()` (ADR-078
    §6), así no se rompen los tramos "fuera". **Deuda anotada:** reconciliar
    dirección↔extremos (derivar la dirección desde los extremos + una base de la
    compañía) queda para después; hoy coexisten, el card usa extremos y away usa
    dirección.
  - **Tramos** — tabla `travel_stage` (1:N por viaje), la logística fina del road
    sheet, **opcional** (un viaje puede ser solo `A → B` sin desglose):
    `position`, `mode`, `from_city/from_country/from_place`,
    `to_city/to_country/to_place`, `depart_at`, `arrive_at`, `reference`, `notes`.
    `*_place` = aeropuerto/estación/hotel.

- **`transport_mode`** (enum nuevo) = `plane · train · bus · car · taxi · metro ·
  walk · ferry · other` — los cuatro grupos de Marco: básicos (avión/tren/bus/
  coche), urbanos/última milla (taxi/metro/a pie), marítimos (ferry), genérico.

- **Documentos por tramo — hallazgo y diferimiento (P3).** Cada tramo lleva 1..N
  documentos. **Hallazgo:** el bucket R2 `MEDIA` (`hour-media`) está **declarado**
  (`wrangler.jsonc`, `app.d.ts`) pero **sin una sola línea de uso** — Hour no tiene
  pipeline de subida/descarga real (materials y `expense.receipt_url` solo guardan
  una URL ya formada; ADR-056 "upload arrives with R2 UI", sin construir). Por
  tanto "documentos descargables por tramo" implica construir el **primer pipeline
  de archivos** de la app: upload→R2 con key scoped por workspace, download con
  auth + **RLS** (solo miembros del workspace), límites de mime/tamaño, bucket
  nunca público. Es **fundacional y reutilizable** (riders, fichas técnicas,
  recibos de gasto). Tabla `travel_stage_document` (`travel_stage_id`,
  `object_key`, `filename`, `mime`, `size_bytes`, `uploaded_by`). **Se difiere**
  a un bloque posterior; el modelo va primero ("modelo primero", Marco).

- **Postura de seguridad — clon de `date`/`bolo` (ADR-087).** `travel_stage`:
  RLS `ENABLE` + `FORCE`; `REVOKE ALL FROM PUBLIC, anon, service_role`; SELECT
  policy `has_permission(project_id, 'read:performance')` (el tramo hereda el
  proyecto del viaje); **escritura solo por RPCs SECURITY DEFINER**
  `create_travel_stage` / `update_travel_stage` / `delete_travel_stage`
  (+ reorder), gateados `edit:performance`; triggers `set_updated_at` +
  `write_audit`; FK `date_id → date ON DELETE CASCADE`, índices en `date_id`,
  `(date_id, position)`, `workspace_id`. Los **extremos de `date`** se escriben
  **extendiendo** `create_date` / `update_date` / `create_date_series` con
  params `origin/destination` (DROP+CREATE por cambio de firma, como el resto de
  money v3).

- **Alcance y secuencia.** **P1 (este ADR):** schema del modelo — enum, columnas
  en `date`, tabla `travel_stage` con RLS/RPCs, regen de tipos, tests RLS. **P2:**
  card `Barcelona → Sevilla` (`travelText`). **P3:** editor de tramos en el
  diálogo/detalle. **Diferido:** documentos (pipeline R2 + `travel_stage_document`),
  road sheet e ICS. Rama **`feat/travel-stages`** (no money-v3); migración
  **primero a `hour-staging`** (RLS 120/120 + los nuevos) → luego `hour-phase0`
  por `prod-migrate`, nunca DDL directo a prod sin OK + backup proporcional.

- **Status 2026-07-23 — decidido, no construido.** Modelo aprobado por Marco
  (elección de tabla completa + 9 modos). Migración, tipos y tests **por escribir**;
  nada aplicado a ninguna DB. Este ADR es el punto de revisión previo a la
  migración.

## ADR-090 — La escaleta es una lista de momentos colgada de la función o del día, y se rellena en vivo

- **Contexto.** Sesión 2026-07-25. Marco, diseñando unos desayunos, ve que Hour no
  debería solo **mostrar** lo planificado: la herramienta puede servir para **hacer
  el orden del día y rellenarlo al momento**, mientras ocurre. Y afina él mismo la
  hipótesis: no es una superficie nueva, es **el road sheet ampliado** — vas al día
  de ensayo y lo haces explícito hora a hora. Implicación de navegación: dentro de
  la **vista día** hace falta un scope más fino, una **vista de «momento»**.

  Contrastado con el código, la distancia son tres cosas concretas:
  1. La sección `schedule` del road sheet son **5 columnas fijas** en `performance`
     (`load_in_at`, `soundcheck_at`, `start_at`, `loadout_at`, `wrap_at`) con el
     CHECK `performance_timeslots_ordered`. Nadie añade «photo call» sin migración.
     Es el diagnóstico que la **tarea 17** ya tenía: *una lista disfrazada de
     columnas*. Este ADR la absorbe y le cambia la forma.
  2. El road sheet **solo existe para `performance`** (rutas y API cuelgan de
     `performance/[slug]/roadsheet`). Un ensayo no tiene ninguno. Por eso la tabla
     **no puede ser `performance_slot`**: nacería cerrando la puerta del ensayo.
  3. «Rellenarlo al momento» ya tiene precedente pero mínimo: la colab Yjs cubre
     **solo `notes`**, un único `Y.Text` (`apps/collab/src/roadsheet.ts`).

  Refina ADR-023 (road sheet como proyección y sus 5 franjas) y ADR-041 (matriz de
  campos por rol). Toca la tarea 17, que deja de ser autónoma.

- **Descartado — la escaleta como filas de `date` con `parent_date_id`.** Tentador:
  `date` ya tiene `starts_at`/`ends_at`/`all_day`/`kind`/`title`/`notes`, RPCs, RLS,
  series y auditoría; y **ya existe media convención**: un `date` con
  `performance_id` es el *gig slot* de esa función y Desk lo descarta para no
  duplicar fila (`apps/web/src/lib/desk-feed.ts:344`). Se descarta por el radio de
  explosión: cada consulta sobre `date` (MonthGrid, conflictos de planner, agenda,
  ICS, series) tendría que aprender a excluir hijos, y **hay prueba de que esa
  disciplina ya falla** — `month-events.ts` ni siquiera selecciona `performance_id`,
  así que el gig slot que Desk suprime, MonthGrid lo pintaría. Además `date_kind`
  es un ENUM, justo lo que la tarea 17 quiere dejar de ser, y `date` arrastra
  status, venue, season, series y `travel_direction` para decir «photo call 17:00».

- **Decisión — tabla `schedule_slot`, colgada de la función XOR del día.**
  Molde exacto de `travel_stage` (ADR-089). Radio de explosión cero sobre `date`.
  - `id`, `workspace_id`, `project_id` — **denormalizados**, para que la RLS no
    evalúe `has_permission()` por fila (lección del pase de endurecimiento
    2026-07-25).
  - `performance_id uuid NULL → performance ON DELETE CASCADE`
  - `date_id uuid NULL → date ON DELETE CASCADE`
  - `CHECK (num_nonnulls(performance_id, date_id) = 1)` — exactamente uno.
  - `label text` **libre** (adiós al enum: «photo call» sin migración),
    `kind text NULL` opcional para iconos y para la matriz por rol del road sheet,
    `at timestamptz`, `ends_at timestamptz NULL`, `sort smallint`, `notes text NULL`.
  - Escritura **solo por RPCs SECURITY DEFINER** (`create/update/delete/
    reorder_schedule_slot`), gate `edit:performance` — el mismo que `date` y `bolo`;
    triggers `set_updated_at` + `write_audit`; índices en `(performance_id, sort)`,
    `(date_id, sort)` y `workspace_id`.

- **Decisión — se rellena en vivo, y la escaleta nace colaborativa (Yjs).**
  Marco lo eligió **contra la recomendación** de empezar con filas + Realtime: el
  caso es varias personas anotando durante un ensayo, y migrar de filas a CRDT
  después es peor que nacer así. Cómo persiste una **lista** colaborativa, que es
  lo que hoy no existe:
  - **Mismo documento, campo nuevo.** El doc `performance:<id>` ya contiene
    `notes` (`Y.Text`); la escaleta es un **`Y.Array` `schedule`** de `Y.Map`
    (`id`, `label`, `kind`, `at`, `ends_at`, `notes`) en **ese mismo doc**: misma
    sala, misma autorización, misma alarma. `date` entra en `ALLOWED_TABLES` para
    abrir la sala `date:<id>` de los ensayos.
  - **El orden lo lleva el CRDT**, no un número: `sort` existe solo en las filas
    materializadas. Es la razón de ser de un `Y.Array` y evita las guerras de
    reordenación.
  - **Materialización** calcada de `writeNotesColumn`: un
    `replace_schedule_slots(target_table, target_id, slots jsonb)` que **diffea por
    el `id` del `Y.Map`** (alta/cambio/baja) en una sola transacción, con el mismo
    dirty-flag + reintento por alarma + flush de reactivación que ya protege a
    `notes`. Las **filas siguen siendo la proyección consultable** (road sheet,
    Desk, ICS, vista pública por token leen SQL, no Yjs) — exactamente la relación
    que `notes` ya tiene con su columna.
  - **Hidratación:** si no hay snapshot, el `Y.Array` se siembra desde las filas
    ordenadas por `sort`, igual que `notes` cae a `meta.notes`. Es lo que hace
    aparecer los 5 tramos backfilleados la primera vez que se abre el doc.
  - **Deuda aceptada, escrita:** si alguien escribe filas por RPC mientras el doc
    está vivo, el doc gana en la siguiente materialización y pisa el cambio.
    `notes` ya tiene exactamente ese riesgo; no se agrava, pero ahora aplica a
    datos estructurados. Import y backfill deben correr con el doc frío.

- **Decisión — las 5 columnas se backfillean y se van, en la misma migración.**
  Convivir sería dos verdades sobre a qué hora es el soundcheck. Se convierten en
  5 `schedule_slot` con su `kind` (`load_in · soundcheck · start · loadout · wrap`)
  y se eliminan las columnas y el CHECK `performance_timeslots_ordered`. Coste ya
  presupuestado en la tarea 17: road sheet (`apps/web/src/lib/roadsheet.ts:149`),
  `ProductionStub`, `ScheduleTable`, whitelist del PATCH y las **2 RPC del
  checkpoint** que serializan las 5 franjas a jsonb. **Ojo a `start_at`**: lo leen
  Desk, MonthGrid y tasks — es el que más superficie tiene, y el que decide si la
  migración es de una tacada o pide una columna derivada de transición.

- **Alcance y secuencia.** **P1:** migración — tabla, RLS, las 4 RPCs, backfill de
  las 5 franjas, drop de columnas y CHECK, regen de `db-types.ts`, tests RLS.
  **P2:** `Y.Array` + materialización en el worker de collab, `date` en
  `ALLOWED_TABLES`. **P3:** UI — la **vista de momento** dentro del día y el editor
  de escaleta. **Dependencia dura:** tocar el día de un **ensayo** desde la UI pasa
  por la **tarea 15** (editar una `date`, que no existe) — la misma que bloquea
  Travel v2 P3.

- **Status 2026-07-25 — decidido, no construido.** Modelo ratificado por Marco en
  las tres bifurcaciones (tabla nueva función-XOR-día · Yjs desde el principio ·
  backfill y fuera). Nada aplicado a ninguna DB; ni migración, ni tipos, ni tests.
  Este ADR es el punto de revisión previo a la migración. **No empieza hasta
  cerrar Travel v2**, que está EN CURSO y también sin schema escrito.

## ADR-091 — Los tokens de share se quedan recuperables: no se hashean

- **Contexto.** La auditoría de endurecimiento (2026-07-24) marcó como INFO que
  `calendar_share.token` y `roadsheet_share.token` se guardan **en claro**,
  mientras las invitaciones guardan solo `sha256`. Quedó como diferido. El
  2026-07-25, al ir a cerrarlo, el análisis dio la vuelta a la conclusión.

- **El beneficio real es ~cero contra la amenaza declarada.** El riesgo escrito
  era: «un compromiso de la BD o de un backup entrega enlaces directamente
  usables». Pero ese mismo dump contiene **los datos que el enlace expone**, en
  claro: 32 performances y 26 dates conviven con los 46 calendar shares y 105
  roadsheet shares. Hashear el token protege *el enlace a unos datos que el
  atacante ya tiene abiertos delante*. No es una defensa, es un gesto.

  La entropía nunca fue el problema: dos `gen_random_uuid()` concatenados
  (~244 bits) hacen la fuerza bruta irrelevante, y la revocación
  (`revoked_at`, honrada en cada lectura, `cache-control: no-store`) es el
  control que de verdad cierra un enlace.

- **El coste es una regresión de producto real.** La UI **lista los shares
  existentes y deja recopiar su URL** (`FeedDialog.svelte:116-120`, con botones
  https y webcal), y el endpoint lo documenta como intencionado: *«el token va
  incluido: el operador lo necesita para construir/copiar la URL — no es un
  secreto frente a él»*. Hashear obliga al patrón «cópialo ahora o piérdelo».
  Para un feed de calendario, que se re-suscribe desde varios dispositivos y
  se recupera meses después, eso es peor producto a cambio de nada.

- **Decisión.** Los tokens siguen en claro y recuperables. Los controles son la
  entropía y la revocación, no el secreto en reposo. **Esto no queda como
  diferido: queda decidido.**

- **Revisar si cambia alguna de estas premisas:**
  1. Un token llega a autorizar una **escritura**, o a abrir datos que **no**
     están en la misma base (hoy no: las dos proyecciones son de solo lectura
     y saneadas).
  2. Los backups salen a un tercero con menos confianza que la propia BD.
  3. Aparece una superficie de share con datos de terceros bajo RGPD donde el
     enlace en sí sea el dato sensible.

- **Status 2026-07-25 — decidido, nada que construir.** Cierra el diferido de
  la auditoría 2026-07-24. Ver también `20260724094000_rls_force_parity.sql`,
  donde quedó anotado el motivo original de aplazarlo.

## [2026-07-30] — ADR-092 · La persona es una dimensión de scope, no un contenedor; y un login se vuelve persona solo compartiendo

> Sesión de construcción sobre el rediseño del Planner. Marco, mirando el dial del
> Board (`workspace · project · person`): *"si la gente ya tiene scope propio, no
> tiene mucho sentido que existan estas líneas"*. De ahí salió la separación de
> abajo, y al construirla apareció que el enlace login↔persona nunca se había
> podido crear desde la app.

- **1 · Estrechar y agrupar no son la misma operación, y solo una exige partición.**
  `workspace` y `project` **parten** el conjunto: cada fila cae en un carril y solo
  uno. Una `person` **cubre**: la misma noche es de todos los que la tocan, y hay
  filas que no son de nadie. El comentario de `agRows()` en el prototipo ya lo decía
  y nadie había sacado la conclusión. Consecuencia: **una persona se puede pinar**
  (un filtro es un predicado, y «con Laia» es tan buen predicado como «de MüK»),
  pero **«las filas son personas» es una VISTA, no un valor de un dial** — si cambia
  qué es una fila, cambió el dibujo. Tercera vez que este proyecto encuentra dos
  cosas bajo una etiqueta (`span`, `rows by`, y ahora el dial del Board).
  > **Superseded by ADR-094 (2026-07-31), solo en la conclusión de mobiliario.**
  > El razonamiento partir-vs-cubrir se mantiene entero (y con él `inScope()`
  > container-only e `isEmpty`); lo que se cae es «no puede ser un dial». Sí
  > puede, si avisa de lo que cambia y guarda su valor en la URL — que es lo que
  > `carrilsGroup` ya hacía cuando se escribió esto.
- **2 · Token `pe:<personId>`, y `isEmpty` pasa a significar «ningún contenedor
  pinado».** Todo consumidor lee `isEmpty` como «no filtres por contenedor», así que
  contar el pin de persona ahí habría dejado en blanco Conversations, Books y el
  Desk. Las lentes que no entienden de personas **ignoran** el token: degradación
  honesta, no fallo. `inScope()` se queda container-only por contrato.
- **3 · La atribución puede ser inferencia, y tiene que decirlo.** Un bolo trae
  reparto real; una `date` no trae ninguno (no existe tabla date↔persona), así que
  sus personas se infieren del reparto canónico del proyecto. Dos reglas que tiran en
  direcciones opuestas a propósito: **un reparto explícito NUNCA se filtra por
  ausencias** (alguien repartido y fuera el mismo día es un *choque*, y esconderlo lo
  borraría de la única superficie que existe para cazarlo), y **la inferencia se para
  en la puerta de la ausencia** (quien está fuera no es candidato). Y `unknown` es
  una tercera palabra, distinta de «no hay nadie»: nadie puede imprimir «libre» sobre
  un dato que falta.
- **4 · Un login se vuelve persona SOLO compartiendo, y compartir es explícito.**
  `share_my_profile_with_workspace` ya existía, viva en producción y tipada, **sin un
  solo llamador de aplicación** — reclama un dossier por correo verificado, si no
  crea la `person`, escribe `user_profile.person_id` y hace upsert del dossier. Se le
  construye la puerta (`/api/me/profile-share` + Ajustes → Perfil) y **no** se
  engancha a aceptar una invitación: compartir escribe tu nombre en el espacio de
  otro, y hacerlo por haber aceptado una invitación es consentimiento por defecto,
  que es justo lo que ADR-085 se negó a firmar. Por defecto **solo el nombre**, más
  estrecho que el propio default de la RPC (nueve campos).
- **5 · Sin dossier no hay reparto, y sin reparto no hay eje.** `cast_member` y
  `crew_assignment` apuntan al dossier por clave compuesta `(workspace_id,
  person_id)`, así que compartir es el prerrequisito de poder estar en un reparto —
  y `/api/team` es cast ∪ crew, así que quien no está repartido no aparece. Esto
  convierte **el escritor de reparto (inexistente) en el eslabón que decide si el eje
  sirve**, no en un extra.
- **Rechazado**: contar el pin de persona en `isEmpty` (vacía tres lentes); filtrar el
  reparto explícito por ausencias (esconde el choque); excluir las filas inferidas del
  filtro (esconde los ensayos de la propia persona); crear la persona al aceptar una
  invitación (consentimiento por defecto); dar acento de color a una persona (el tono
  es identidad de proyecto — el glifo es tinta).
- **Abierto / decidido en diseño pero NO construido:** que la fila del Board sea
  **siempre un proyecto**, agrupado bajo cabecera de espacio, con el dial reducido a
  `project · person` o eliminado del todo. La línea **no** se gana carril (dentro de
  una obra, comparar «Gira» con «Creació» no es una pregunta que nadie haga, y dos
  giras simultáneas se contestan por persona). Depende del pase de diseño en curso.
- **Status**: **construido y commiteado (`7d03827`, `84758fc`), SIN desplegar**;
  prod sigue en `09f512a`. 2 migraciones aplicadas el mismo día
  (`20260730164435`, `20260730164608`). Gates: check 0/0 · unit 408/408 · build
  verde; RLS y E2E no corridas (credenciales de fixture rotas). Ver `_context.md` y
  `_tasks.md § bloque 8`.
- **Re-evaluate when**: (a) exista el escritor de reparto y el eje tenga datos reales;
  (b) el uso pida comparar personas a lo largo de un mes → entonces la quinta vista
  «las filas son personas» se gana su sitio; (c) haga falta reparto **por fecha** (un
  ensayo solo para tres músicos) → tabla nueva, y la inferencia deja de hacer falta.

> **Amended by ADR-147 (2026-10-30), solo en § 3.** La atribución ya no infiere: una persona está en una fila por
> reparto, por su propio «voy» o no está. El reparto del proyecto dice de quién es una fecha, no quién va. Sin
> inferencia no hay puerta de la ausencia que guardar; el reparto explícito sigue sin filtrarse por ausencias y
> `unknown` sigue sin poder leerse como «libre».

## [2026-07-31] — ADR-093 · La nota es privada; lo que ve el equipo es comunicación. Y `note` nace con la forma del mensaje

> Grill sobre el margen del Planner v3. Marco arrancó con *«estas notas deberían
> estar linkadas de alguna manera a Conversations»* y acabó girando la pregunta
> entera: *«a lo mejor el error es querer darle más peso a las notas del que
> deberían tener — que sean notas a nivel de cada persona, y el resto pase por
> comunicaciones»*. Lo que sigue es esa vuelta, cerrada.

- **1 · La nota no es del día: cuelga de un contenedor y ADEMÁS lleva un día.**
  Las cinco notas de ejemplo del propio prototipo lo demostraron — tres son de una
  función (el camión del Antic, el backline del OTO), una de una conversación (los
  domingos de la Nau Ivanow) y una de la disponibilidad de alguien. **Ninguna es
  del día**; el día es dónde estabas parado cuando la escribiste. Pero el margen
  tiene que existir en un día vacío (*«puedo abrir un día y, aunque no haya nada,
  decidir que tengo algo que escribir»*), así que el día no puede derivarse del
  contenedor: es una coordenada propia. **El contenedor dice de qué habla; `on_day`
  dice dónde vive.** El prototipo hacía lo contrario —clave `key(m,d)`, mes y día y
  nada más— y ese es el punto donde el diseño y el modelo no se hablaban.

- **2 · La visibilidad de una nota es SIEMPRE privada. Lo compartido es comms.**
  Ésta es la decisión grande y **supera la de Marco del 2026-07-29** («una nota del
  día puede ser privada O compartida, así que es una entidad con visibilidad y el
  margen es una pila de varios autores»). El argumento que la mató es el propio
  dibujo: aplicando el criterio «¿esto es privado?» a sus cinco notas de ejemplo,
  **ninguna lo es** — el camión, el rider y el ensayo libre de Anouk son cosas que
  alguien le está *diciendo* al equipo. **El margen nunca fue un sitio de notas: era
  una superficie de comunicación disfrazada de notas**, y por eso se caía solo hacia
  Conversations. Consecuencia inmediata: el margen del Planner v3 sale como **un
  post-it privado**, una caja de texto, sin firmas ni horas ni pila. Las notas del
  equipo no salen en el rediseño; esperan a comms.

- **3 · Y por eso NO se crea un segundo mecanismo de comunicación.** ADR-083 §1
  decidió un único mecanismo polimórfico y rechazó explícitamente los mecanismos
  separados. Una tabla de notas compartidas, firmadas y con audiencia habría sido
  ese segundo mecanismo, construido once días después de firmar que no. Una nota
  privada no compite: es un post-it, no un canal. **ADR-083 sale intacto y
  protegido, no superado.**

- **4 · La tabla es `note`, y nace con la forma que `message` va a necesitar.**
  Anclajes polimórficos al idioma de la casa —FKs anulables + `CHECK (…) <= 1`,
  copiado de `task_at_most_one_parent`, donde **cero padres es válido** y significa
  «de la compañía»—, más `author_id`, `on_day date NOT NULL`, `visibility` con
  `private` por defecto y `body`. Escalera: `project · line · performance · date ·
  person`. Sin `conversation_id` (es el ancla de comms, entra con comms) y sin
  `bolo_id` (nada del Planner lo dibuja).
  Se eligió **contra** un `container_type`/`container_id` suelto: sin FK no hay
  integridad ni cascada, y cada policy de RLS tendría que abrir un `CASE` — el
  último sitio del sistema donde conviene ser listo.
  Se eligió también **contra** una tabla desechable: es lo que `_notes/_flux.md
  § 291` ya recomendaba por escrito («diséñalo para generalizar a un thread/message
  polimórfico… coste casi cero»). Cuando llegue comms no se migra nada — se le añade
  audiencia e hilo, y la primera temporada de mensajes ya está escrita.
  **En pantalla es un post-it y nada más.** La tabla puede saber a qué aspira; la
  interfaz no debe prometerlo.

- **5 · `note` se come a `person_note`, y ahora, porque solo ahora es gratis.**
  `person_note` es campo por campo la misma tabla con el ancla fija, y tiene **cero
  filas** en producción pese a llevar tabla, RPC, endpoint, toggle de privacidad en
  la ficha de persona y un E2E verde. Absorberla hoy no es una migración: es un
  borrado y un re-apuntado. El día que alguien escriba la primera nota de dossier
  deja de ser gratis para siempre y quedan dos pilas firmadas para el resto de la
  vida del producto. La nota de dossier **también** pasa a privada-solo: una
  excepción el primer día mata la regla del §2.
  **Y arregla un bug latente**: `person_note_select` exige, en su rama privada,
  `read:person_note_private` sobre algún proyecto del workspace **para leer tu
  propia nota privada** — un miembro sin permisos de proyecto no ve lo que él mismo
  escribió. La policy nueva es `author_id = auth.uid()` + miembro del workspace, y
  nada más. La rama `visibility='workspace'` **no se escribe todavía**: una policy
  para un valor que nadie puede producir es superficie sin usuario.

- **6 · El margen no crea tareas en v1 — lo impide ADR-084 §2.** Marco preguntó si
  parte de esto son tareas; sí, y `task` ya existe con los mismos anclajes, `due_at`,
  `from_at`, `lead_days` y sitio en el Desk. Pero ADR-084 §2 decidió que **las tareas
  no salen en el calendario**. Una tarea creada desde el margen desaparecería del
  margen en el instante de crearla. Para tener tareas ahí hay que reabrir ADR-084
  primero; no se hace de tapadillo desde una caja de texto.

- **7 · La nota se ve en dos sitios: el margen y la ficha de persona.** Nada más. No
  se añade un bloque de notas a la página de función ni a la de línea: ahí ya viven
  `performance.notes` y `line.notes`, dos de los **diecisiete** campos de prosa que
  Hour ya tiene (dieciséis de ellos mudos: sin autor, sin hora, sin visibilidad).
  Poner una segunda caja al lado, sin que nadie lo haya pedido, es el ruido que esta
  decisión existe para quitar.

- **Rechazado**:
  - *Una tabla `day_note` anclada al día* — sería el sitio dieciocho para escribir
    prosa, y contradice el §1.
  - *Notas compartidas con pila de varios autores* (la decisión del 29) — es comms
    con otro nombre; ver §2.
  - *Hilos en el margen* (poder contestar a la nota de alguien) — si el valor que se
    busca es la respuesta, eso es comms y es un proyecto de otro tamaño: audiencias,
    facetas, permisos y notificaciones. Sin `parent_id` ni `thread_id` en v1.
  - *No construir margen y esperar a comms* — se pierde la temporada de aprendizaje
    que es justo el motivo por el que comms se dejó para el final.
  - *Conservar `person_note` en paralelo* — dos pilas firmadas es el mecanismo #2 por
    la puerta de atrás.

- **Por qué**: el margen dibujado prometía comunicación de equipo y el modelo no
  tenía dónde ponerla; construir esa promesa como «notas» habría duplicado la capa
  de comms antes de diseñarla. Recortar la nota a lo que de verdad es —privada, mía,
  anclada a algo, fechada— deja la promesa entera para comms, no crea mecanismo
  nuevo, y convierte la temporada que viene en el instrumento de especificación que
  Marco quería: **cada nota privada que escriba queriendo compartirla es una línea
  del spec de comms, y se queda en las filas.**

- **Abierto**: (1) el nombre `note` puede quedarse corto cuando la tabla lleve
  mensajes; renombrar con migración es barato y se decide entonces, no ahora.
  (2) El margen redibujado — se van firmas, horas, `noteStack` y el plegado
  `N more notes`; queda una caja. Diseño de Marco.
  (3) Si durante la temporada hace falta marcar «esto lo habría compartido», es un
  toggle sobre la columna que ya existe, sin migración.

- **Status**: **decidido en grill (2026-07-31), SIN implementar.** Toca schema: una
  migración aditiva (`note`) + una destructiva pequeña (`person_note` y su RPC, con
  cero filas). Va con backup/preflight y tests RLS, regla 8.

- **Re-evaluate when**: (a) al abrir comms — es cuando `note` gana audiencia e hilo y
  cuando se decide el nombre definitivo; (b) si al usarlo una temporada resulta que
  lo que se escribe en el margen es abrumadoramente del equipo y no privado →
  entonces el orden se invierte, comms va primero y el margen espera; (c) si hace
  falta anclar una nota a un `bolo` o a una `conversation` antes de comms.

> **REORDENA EL ROADMAP.** De este grill sale un dato que no estaba escrito en
> ningún documento: **comms es lo siguiente que Marco quiere construir**, y llevaba
> aparcado a propósito. En sus palabras: *«es la parte más importante, fue la razón
> por la cual empecé a hacer esta aplicación… lo he dejado al final para poder ver
> todo lo que aprendía durante el otro»*. ADR-082 y ADR-083 dejaron la capa
> diseñada y sin construir tras un portón («usar la app una temporada real de
> difusión antes»). Ese portón sigue en pie, pero deja de ser indefinido: **el
> Planner v3 es la temporada.**

## [2026-07-31] — ADR-094 · El eje de carriles es un dial, y su valor vive en la URL. Y ya estaba construido

> Marco, al reabrir el Planner v3: *«decidimos que iba a ser dial, pero yo pensaba
> que ya estaba decidido eso»*. Tenía razón en las dos mitades, y las dos
> importan: estaba decidido —al revés de como él lo recordaba— y además estaba
> **construido** desde ADR-080 §8, cosa que ADR-092 no vio al escribir lo suyo.

- **1 · Lo que había, contra lo que decía el papel.** `CarrilsGroup` es
  `'espai' | 'projecte' | 'persona'` (`$lib/carrils.ts`), la barra lo dibuja como
  dial («Agrupa per»), y su valor **ya se escribe en la URL**
  (`?view=carrils&group=persona`), sobrevive a la recarga, se comparte, y además
  cae a `localStorage` y a la navegación entrante. Con `group='persona'` la
  página no dibuja carriles de proyecto: dibuja **el Loom**, cuyas filas SON
  personas agrupadas bajo cabecera de proyecto o espacio. O sea que «las filas
  son personas» lleva meses siendo un valor de dial con estado en la URL.

- **2 · ADR-092 §1 queda superado en este punto, y solo en este.** Aquella
  decisión escribió que «las filas son personas» es una **vista, no un valor de
  un dial», y lo argumentó bien: `workspace` y `project` **parten** el conjunto,
  una `person` **cubre**. Ese razonamiento sigue siendo cierto y es la razón de
  que `inScope()` siga siendo container-only y de que `isEmpty` no cuente el pin
  de persona — nada de eso se toca. Lo que se cae es la **conclusión de
  mobiliario**: la objeción real nunca fue contra el widget, era contra que
  «persona» se colara sin avisar de que cambia tres comportamientos. Un dial
  puede avisar. Y el que ya existe, además, guarda su valor donde debe.

- **3 · Lo que el dial tiene que hacer explícito al girar a persona.** Los tres,
  porque son consecuencias de «cubrir» y no bugs: (a) una misma noche **sale en N
  filas** si la tocan N personas; (b) el `+` de una celda vacía **no sabe para qué
  proyecto** crea y tiene que preguntar; (c) el total de un carril **deja de
  sumar el mes** — cuenta compromisos, no cosas. Un dial que gire sin decir esto
  es exactamente lo que ADR-092 temía.

- **4 · El valor vive en la URL, no en el componente.** Ya es así y se ratifica:
  como estado efímero no sobreviviría a una recarga y el enlace copiado enseñaría
  otra cosa, en una herramienta donde copiar la vista es un gesto que ya existe.
  «Dial en el mueble, vista en el modelo.»

- **Rechazado**: sacar persona del dial y hacerla una quinta proyección hermana de
  month/agenda/carrils/day (es una variante del Board, no otra proyección — y
  habría que desmontar el Loom, que funciona); y dejarlo como dial efímero al
  estilo del prototipo (`calState.lanes`), que es un retroceso respecto de lo
  construido.

- **Abierto — y es lo único que queda de verdad:** qué **dibuja** el valor
  `persona`. Hoy dibuja el **Loom** (hilos por persona, agrupados). El prototipo
  del Planner v3 dibuja **carriles de Board** (filas duplicadas por persona, con
  su fila de «sin repartir»). No son el mismo dibujo y solo uno sobrevive. De
  paso se resuelve la deuda anotada en ADR-092: `personRowKeys()` y `noCastKey()`
  siguen **exportadas y sin usar** en `$lib/people` — son el resolutor de
  carriles del Board, o sea que si gana el Board se estrenan y si gana el Loom se
  borran. Depende del pase de UI, que depende del diseño.

- **Por qué**: porque el coste de esta decisión no era construir nada — era
  descubrir que ya estaba construido y que el documento decía lo contrario.
  Escribirlo evita el tercer viaje.

- **Status**: **ratificado, cero código.** El mecanismo (dial + URL +
  localStorage + navegación entrante) ya corría en producción antes de esta
  decisión. Supersedes ADR-092 §1 **solo** en la parte de mobiliario.

- **Re-evaluate when**: (a) el pase de UI elija entre Loom y carriles de Board;
  (b) el dial pase de tres valores a dos (ADR-092 dejó abierto reducirlo a
  `project · person`); (c) alguien pida comparar personas a lo largo de varios
  meses, que es cuando una proyección propia sí se gana el sitio.

## [2026-07-31] — ADR-095 · El Planner v3 se implementa entero, y estas son las decisiones que hacían falta para poder empezar

> Marco: *«aplica todo lo relacionado con planner, todas las visiones, el día, la
> agenda, el mes, la pizarra, todo, todo, todo, tal como está. La única adaptación
> que seguramente tendrás que hacer es sobre las notas»*. Y después:
> *«sé autónomo, pregunta solo lo que realmente no puedas contestarte solo»*.
> Este ADR es el resultado de contrastar el prototipo entero contra el repo —
> **321 leyes en seis dibujos**, inventariadas una a una con su ancla en ambos
> lados — y de decidir los choques que ese contraste destapó.

- **0 · La regla de lectura, porque el documento del diseño no es una
  especificación y lo dice él mismo.** `AGENDA-SYSTEM.md` lleva secciones
  marcadas *(historia)* que son decisiones superadas, y en un punto capital dice
  las dos cosas: en la línea 391 el Day es «la franja + el día en palabras» y en
  la 493 **«El Day es la franja, y nada más»**. Regla: **manda el código del
  prototipo, el `.md` lo explica**, y cuando el `.md` y el código discrepan se
  anota como trampa. Excepción única, el margen: ver §5.

- **1 · Cuatro vistas, un dial, y el dial NUNCA cambia qué es una fila.**
  Today (una fila es un hilo del día) · Agenda (un día) · Month (una semana) ·
  Board (una entidad, con dial `lanes by`). Es la misma ley que ADR-094 firmó
  ayer desde el otro lado, y confirma que el dial de carriles ya construido era
  la forma correcta. `window` desaparece como eje: no es una vista, es el
  horizonte del tablero.

- **2 · El Loom muere, y lo decide un dato, no un gusto.** `calLoom()` sigue en
  el prototipo y **no tiene ni un llamador**: el dibujo de hilos está muerto allí.
  Lo que el diseño dibuja con `by person` es **el mismo tablero** — mismas
  columnas, mismas celdas, mismas fichas — con una fila por persona bajo banda de
  proyecto. Esto contesta el «Abierto» de ADR-094 sin coste: se borra
  `loomThreads()` (412 líneas de `carrils.ts` y sus tests) y por fin se estrenan
  `personRowKeys()` y `noCastKey()`, exportadas y sin usar desde el 30 de julio.
  **Supersedes ADR-080 §8** en la parte del Loom; el dial y su valor en la URL
  siguen intactos.

- **3 · El Planner pierde su filtro de estado.** `CalFilter` (Tot · Holds ·
  Confirmats) y el filtro-por-leyenda salen. **Supersedes ADR-078 §12.** El
  motivo es de arquitectura, no de estética: la app ya tiene una máquina de
  estrechar y se llama scope, vive cien píxeles más arriba, y una segunda máquina
  para el mismo acto enseña que esta lente razona distinto del resto de la
  herramienta. Calm sobrevive como **palabra dibujada** (`calm · confirmed only`)
  del lado de los hechos, nunca como interruptor, y los contadores **no se
  mueven**: se parten en dos predicados, uno que cuenta la ventana y otro que
  dibuja.

- **4 · Un bolo confirmado no lleva palabra de estado, y en el mes tampoco pie de
  readiness. Supersedes ADR-084 §3 en el dibujo del mes.** La caja limpia, la
  tinta plena y la serif ya dicen «confirmado» tres veces; la palabra vive en la
  ficha y en el full de ruta, donde leen los de fuera. El pie `hotel · technical`
  contestaba una pregunta legítima («¿está resuelto?») en la celda que menos
  espacio tiene de toda la app (57px de caja inline). La pregunta no se pierde:
  se contesta donde hay ancho — la ficha ancha del tablero y el Day.

- **5 · El margen es la única parte que se construye distinta a propósito, y aquí
  la regla del §0 no sirve.** La sección «El margen es una pila, y cada nota dice
  quién la lee» **no** está marcada *(historia)* y el código del prototipo la
  cumple entera. No gana ninguno de los dos: gana **ADR-093**, que es de un día
  después y supera explícitamente la decisión del 2026-07-29. Se van la pila, las
  firmas, las horas, el botón `share` y el plegado `N more notes`; queda una caja.
  Consecuencias que hay que ejecutar y no olvidar:
  - **Dos aserciones del prototipo se borran conscientemente** (`calAudit` 25 «una
    nota dice quién puede leerla» y 26 «la pila se cuenta a sí misma»): portarlas
    sería reconstruir lo que ADR-093 mató.
  - La tercera (27, «un margen dibujado contiene algo») **sobrevive recortada**, y
    su cláusula de nota-de-equipo desaparece. Copiarla entera deja una regla que
    no puede dispararse nunca, que en palabras del propio fichero *«es un
    comentario»*.
  - `noteCount()` solo puede valer **0 o 1**, así que la tapa que cuenta
    (`notes · 4`) degenera a tell de presencia. El punto del mes sobrevive
    intacto: su ley ya era «dice QUE hay escritura, nunca cuánta».
  - La nota **no se guarda en cada tecla** (el prototipo lo hace contra
    `localStorage`, que es gratis; contra la red es una petición por pulsación).
    Se elige el guardado con debounce, y la ficha de persona se alinea con él.

- **6 · La decisión baja al margen, y `to decide` no se pliega. Supersedes
  ADR-080 §4** en el sitio del dibujo, no en su contenido. La objeción del repo
  —«la agenda solo enseña la tensión, nunca duplica la UI de escritura»— la
  contesta el propio diseño y mejor de lo que yo la habría contestado: *la ley de
  «nada se dice dos veces» es sobre **hechos**, porque un hecho solo hay que
  leerlo una vez; un **acto** no se lee, se ejerce, y el sitio de ejercerlo es
  donde ya estás mirando*. Tres puertas a un acto con **un solo despachador** no
  son tres máquinas, son una con tres pomos — la misma forma que ya tiene «añadir
  una fecha». Y la pregunta no lleva tapa: plegar la pregunta es el único pliegue
  que puede costarte una fecha.

- **7 · Una fecha se crea EN el sitio, y nace como hold.** La celda **es** la
  puerta (no un botón sobre su pie: `opacity:0` esconde una cosa, no impide que
  se pulse), la celda vacía de un carril es la mejor puerta de la app porque sabe
  el día **y** de quién es el carril, y `＋ date` cierra la fila de controles.
  Las tres puertas pasan por una sola función. Nace como hold porque nadie añade
  una noche a un calendario de gira por estar cerrada: la añades porque un teatro
  la ha pedido, y toda la gramática de certeza existe para cargar esa diferencia.

- **8 · Una sola medida, y mide el ELEMENTO.** Todos los umbrales salen del ancho
  propio del dibujo por `ResizeObserver`, nunca del viewport. Hoy conviven tres
  sistemas que miden la ventana (`matchMedia(560)`, `matchMedia(640)`, un
  `resize` en `CarrilsStrip`) y el Planner nunca es la ventana: es una columna
  dentro de un caparazón.

- **9 · El estado vive en la URL, y hoy no del todo.** Vista, dial **y la
  fecha**: `ym` es hoy `$state` del componente y `syncUrl()` no lo escribe, así
  que con el título convertido EN la fecha un enlace compartido manda otra vista.
  Los diales los escribe **solo la vista que los tiene** (una dirección con
  `lanes=` sobre el Month miente), y las direcciones viejas se traducen **una vez
  al entrar**. El vocabulario de la URL es estable e inglés; las etiquetas se
  traducen (ca/en/es), que es lo que Marco pidió: *«el sitio tiene que estar en
  los idiomas que tienen que estar»*.

- **Rechazado**: implementar dibujo a dibujo (las leyes cruzan las cuatro vistas,
  así que la ficha se escribiría cuatro veces — el diseño exige por ley que *la
  ficha del tablero SEA la del mes*); portar la pila de notas «porque está en el
  prototipo»; y mover la banda de decisiones al margen **sin** unificar antes el
  despachador, que es lo que produciría dos sitios que confirman el mismo bolo.

- **Status**: decidido 2026-07-31, **en construcción** en `feat/planner-v3`.
  Inventario completo de las 321 leyes con ancla a ambos lados en
  `_notes/planner-v3-inventory.json`.

- **Re-evaluate when**: (a) ADR-090 (`schedule_slot`) se construya — entonces el
  adaptador `runSheetSteps()` cambia por dentro y un paso puede llamarse «photo
  call»; (b) ADR-089 (Travel v2) dé el otro extremo de un trayecto, que es lo
  único que bloquea el slip de viaje a dos sitios; (c) comms abra, que es cuando
  `note` gana audiencia e hilo y el margen puede volver a ser una pila.

## [2026-08-10] — ADR-096 · El pulse es el rail: qué está pasando ahora y qué viene. Y la tira del Planner deja de llamarse así

> Marco, sobre el mock del rail: *«utiliza pulse para esto y rehaz lo otro con
> otro nombre. ESTO es el pulse»*. La palabra estaba ocupada por una tira de
> recuentos del masthead del Planner (ADR-080 §6) y por los fragmentos del
> lens-head del Desk; ninguna de las dos es un pulso — las dos son recuentos.

- **1 · El pulse es el bloque del rail, bajo el reloj.** Dos frases: `NOW`
  (qué estás haciendo, y hasta cuándo) y `NEXT` (qué viene: monograma, hora,
  call, y la sala en una línea propia). El reloj dice *cuándo* estás; el pulse
  dice *en qué* estás. Vive en `$lib/pulse.ts` (puro, `now` inyectado, sin
  palabras) + `shell/RailPulse.svelte` (fetch + traducción).

- **2 · El día son TRAMOS, no eventos.** Una escaleta es una lista de momentos
  sin duraciones, así que «qué está pasando» solo se lee en el hueco entre dos
  momentos: load-in 15h30 y soundcheck 17h significa que a las 16h la respuesta
  es *load-in*, sin que nadie guarde una duración. El último momento corre
  **blando** hasta el final de su día local: el pulse dice en qué estás y **no
  inventa la hora en que acaba** (`until` queda a null y el rail pinta una
  raya). Excepción: un momento que **es** el final (`wrap`) cierra la hoja en
  vez de abrir tramo — lo cazó su propio test, que decía «wrap» hasta
  medianoche. Es propiedad del vocabulario, no del módulo: cuando ADR-090
  (`schedule_slot`) libere los momentos, un slot tendrá que declarar si es
  terminal, y ese `Set` pasa a ser esa bandera.

- **3 · Ni un `*_at` se lee en el pulse: todo pasa por `runSheetSteps`**, la
  costura declarada de ADR-090. Y las palabras que devuelve son claves, nunca
  etiquetas: el rail traduce con el vocabulario que ya existe
  (`desk.anchor_*`, `planner.kind_*`), y `start` reusa `desk.anchor_show`
  porque un momento no puede tener dos nombres.

- **4 · El pulse es por persona, y por eso NO puede usar el filtro que usa
  todo lo demás.** `matchesPinnedPeople` colapsa `unknown` a «no» y descarta la
  fila; una vista que descarta esas filas **y luego dice «libre»** ha impreso
  «free» sobre un `unknown`, que es exactamente lo que `$lib/people` prohíbe
  por escrito. Así que el eje gana un cuarto estado —`PersonAttribution` =
  `explicit | inferred | unattributed | no`— y `matchesPinnedPeople` pasa a ser
  su proyección, no una segunda copia. El pulse descarta **solo** `no`: quedarse
  una fila de más hace más difícil decir «libre», que es el error que no cuesta
  nada. Sin esto, el rail de MüK Cia —que no tiene reparto— estaría en blanco,
  y en blanco se lee igual que «no hay nada».

- **5 · Nunca filtra por scope, y calma no lo toca.** Va **encima** de la lista
  de scopes a propósito: la lente estrecha lo que estás mirando; el pulse dice
  lo que te está pasando, mires donde mires. Y saber qué viene es lo contrario
  del ruido.

- **6 · No cambia de altura nunca.** Tres líneas siempre —cargando, vacío o
  lleno—, y lo que no tiene verdad pinta una raya. Un bloque que aparece y
  desaparece encima de la lista de scopes hace saltar el rail entero cada vez
  que una query aterriza, y el rail es mobiliario: tiene que estar donde estaba
  hace un segundo.

- **7 · La tira del Planner pasa a `stat_*`** (`planner.pulse_*` →
  `planner.stat_*`, `cal__pulse-decide` → `cal__stat--decide`). No es una
  palabra nueva: la mitad de esa tira ya se llamaba `stat` (`planner.stat_free`,
  `planner.stat_confirmed`, la clase `cal__stat`), así que el rename **cierra un
  nombre partido** en vez de abrir otro. «Tally» se descartó porque el Board ya
  lo usa (`laneTally`). El Desk pasa a `desk.digest_*`, que es la palabra con la
  que `_context.md` ya describe esa lente. **ADR-080 §6 no se reescribe** — sigue
  llamándola pulse strip, y el código lo anota donde estaba.

- **8 · La inferencia gana casa compartida.** El italic —la voz de «esto es una
  conjetura, no un hecho»— sale del Board y se define una vez en
  `styles/certainty.css` (`.guess`). El contorno punteado se queda en
  CarrilsStrip porque necesita una caja y solo ese dibujo la tiene.

- **9 · Y un guardián que faltaba:** `t()` acepta cualquier string, así que una
  clave que no existe se pinta a sí misma en pantalla, en minúsculas y con
  puntos, sin que salte ningún gate. Este rename lo demostró: un call site se
  quedó apuntando a una clave movida y lo cazó una captura, no la suite.
  `i18n/keys.test.ts` lee lo que la app pide de verdad (289 claves literales) y
  comprueba que los tres diccionarios saben contestar.

- **Coste**: el rail abre `['me']` y dos feeds propios (funciones desde hoy con
  `rosters=1`, fechas desde hace 14 días para pillar una residencia en curso);
  team y availability **solo** si el login es una persona. No comparte
  `['today-performances']` con el Hall y el Desk a propósito: ensanchar esa URL
  haría pagar el roster a tres superficies para beneficio de una.

- **Re-evaluate when**: (a) ADR-090 aterrice — entonces `TERMINAL_STEPS` deja de
  ser una constante y pasa a ser un campo del slot; (b) el reparto exista de
  verdad en producción — hoy casi todo resuelve `unattributed` y el eje de
  persona no estrecha nada, que es honesto pero no es lo que va a pasar; (c) el
  pulse quiera decir una llamada **por persona**, que hoy no existe en el modelo.

> **Addendum a ADR-096, el mismo día, después de ver el bloque con datos
> reales** (Marco: *«como es "other" no sé lo que es. creo que esa línea falta
> en todos los casos. además, Barcelona se ve grande. ¿y si copiamos los
> estilos de la card de month? en texto, no en background ni border»*).
>
> - **10 · Lo que viene es un SLIP, no una copia de sus estilos.** El pulse se
>   había resuelto su propio nombre —`venue_name ?? city ?? title`— y una
>   reunión de producción se dibujó como «Barcelona»: el título, que es lo
>   único que dice qué es, no llegaba a la pantalla. ADR-095 §0 ya tenía
>   escrito lo que cuesta una segunda opinión sobre una misma card. Así que
>   `PulseRef` deja de llevar `place`/`slug`/`project` y lleva **la fila**, y
>   el rail construye `performanceSlip`/`dateSlip` como el mes, el board, la
>   agenda y el día. Gratis vienen el título, la ciudad bajo el nombre sin
>   repetirla, el país, el rango `11h–20h`, el `href` y el grano del hold.
> - **11 · `ground: 'card' | 'bare'` en `Slip`.** Segundo eje, no un segundo
>   componente: `placing` decide dónde vive el reloj, `ground` decide si hay
>   papel debajo. El rail pidió «el texto de la card sin su caja» y eso es
>   exactamente un ground.
> - **12 · Y la altura estable no se consigue reservando líneas.** Tres
>   intentos: `3lh` reservaba **76px para una card de 38** (`lh` se resuelve
>   con la tipografía de ESTE elemento, y heredaba los 16px del body, no los
>   12.8 de la card); corregido eso quedaban 2px que no estaban en ninguna
>   altura —los cuatro hijos medían idéntico en los dos estados— sino en la
>   **línea base**: una fila alineada por baseline es tan alta como la ponen
>   las bases de sus hijos, y una raya sola no tiene la base donde la tiene la
>   cabecera de 9px de un slip. `align-self: start` en la segunda fila. Medido
>   con las dos peticiones abortadas a propósito, no a ojo.

> **Addendum 2 a ADR-096 (2026-08-11) — el archivo `hour_backup_20260720` se
> queda, y eso es una decisión, no un pendiente.**
>
> - **13 · Qué es y por qué no se toca.** Un esquema de copia que dejó el squash
>   del 2026-07-20 en la base de producción. Retiene `person_note_visibility` a
>   través de su copia de `person_note`, y por eso ese enum sigue vivo en
>   `public` (ver §12 y la migración, que lo dice donde ocurre). **Se queda por
>   tres razones:** una migración de feature no entra en un archivo a borrarlo;
>   el enum huérfano no cuesta nada —ninguna tabla viva lo usa, ninguna función
>   viva lo referencia, la migración lo comprueba en cada corrida y falla con
>   nombre y dirección si eso cambia—; y desde fuera del catálogo **no se puede
>   enumerar qué más contiene**, así que borrarlo sería destruir sin mirar.
> - **Cuándo revisarlo:** cuando alguien con acceso al catálogo pueda listar sus
>   tablas y confirmar que todas viven además en un backup de R2 recuperable.
>   Entonces es un `DROP SCHEMA ... CASCADE` con su propio backup y su propio
>   gate — nunca de paso, dentro de otra cosa.
> - **Lo que NO es:** no es deuda del Planner v3 ni del pulse, y no bloquea
>   nada. Está escrito aquí para que la próxima sesión encuentre una decisión y
>   no una pregunta.

> **Amended by ADR-202 (2026-11-13), solo en § 5.** El pulso sigue el ámbito como todo lo demás: acotado, el raíl y la
> pieza de Hoy dicen solo lo acotado. Lo tuyo de hoy que queda fuera se cuenta en una línea bajo la pieza, y los
> avisos (el técnico que llega tarde, una opción que vence hoy) no se acotan. «Calma no lo toca» ya estaba enmendado
> por ADR-139.

## [2026-09-26] ADR-097 · Travel v2 P1 contra el catálogo: una sola firma cambia, y cómo se comportan los tramos

- **Contexto.** Marco aprobó el modelo de ADR-089 el 2026-09-26 (rama
  `feat/travel-stages`, ensayo en staging). Al escribir la migración
  (`20260926100000_travel_stages.sql`) contra el catálogo, dos de las
  extensiones que el ADR daba por hechas no tenían sentido, y hubo que decidir
  cinco comportamientos que el ADR no decía.
- **Solo `create_date` cambia de firma.** `update_date` **no existe**: una
  fecha se edita por PATCH directo con la policy `date_update` y un GRANT de
  tabla, así que las columnas nuevas ya son editables; lo que falta es
  `DatePatchSchema`, que es P2. Y `create_date_series` **rechaza
  `travel_day`**, así que darle extremos sería un parámetro inservible.
- **Los cuatro parámetros nuevos van al final con DEFAULT NULL.** El Worker
  desplegado llama por nombre y sigue resolviendo a la función nueva: la base
  puede ir por delante del Worker sin romper el alta de fechas. Lo fija un
  test RLS.
- **Extremos solo en un viaje** (`date_travel_endpoints`), como ya pasa con
  `travel_direction`.
- **Un tramo se borra de verdad**, sin `deleted_at`: el `audit_log` guarda la
  fila, y un tramo borrado no tiene nada que recuperar que no esté allí.
- **Las posiciones son siempre 1..N.** Alta al final, reorden solo con la
  lista completa y sin repetidos, y el borrado cierra el hueco. La UNIQUE
  `(date_id, position)` es diferida porque reordenar pasa por estados
  intermedios con empates.
- **`update_travel_stage` sustituye el tramo entero**: lo que no se envía se
  vacía. El editor manda el tramo completo, y un parcial obligaría a
  distinguir «no lo toques» de «vacíalo».
- **Un viaje borrado se lleva sus tramos**: la policy exige el viaje vivo, y
  las RPC no alcanzan un tramo de un viaje borrado.
- **Es destructiva según § 34** por el DROP de `create_date`, que se hace por
  nombre preguntando al catálogo (la lección del 2026-08-10). Así que antes
  de producción van **staging e `inspect`**, obligatorios. El rollback está en
  `build/runbooks/rollback-20260926-travel-stages.sql`, probado en local: la
  vuelta deja la `create_date` anterior idéntica byte a byte.
- **Estado.** En la rama, sin aplicar a ninguna base hosted. Verificado en la
  base local: ida, vuelta e ida limpias, y 15 comprobaciones de humo como
  usuario autenticado. El test RLS (`tests/rls/travel-stage.test.ts`) está
  escrito y **no ha corrido**: va rojo contra cualquier base sin la
  migración.

## [2026-10-09] ADR-098 · `conversation_event`: el historial de una conversación, y cómo convive con los sellos de contacto

- **Contexto.** Anouk va a usar Hour para la difusión real de MüK Cia, y
  «Contacted today» pisaba la fecha anterior: Hour sabía el último contacto,
  no cuándo se mandó cada cosa (`_tasks.md § 40`). El contrato estaba
  congelado (`build/conversation-event-contract.md`) y se materializa tal
  cual en `20261009100000_conversation_event.sql`. Lo que el contrato no
  decía es cómo convive con el trigger `conversation_contact_timestamps`,
  que ya sellaba el último contacto en cada cambio de estado.
- **Un contacto es un evento.** «Contacted today» deja de existir como
  acción: el menú de estado dice «Log contact…» y abre el historial con el
  alta rápida en el día de hoy. La acción `contacted_today` del PATCH se
  retira, porque escribía el sello sin dejar rastro, que es justo lo que
  había que dejar de hacer. No se inventa un canal: el alta propone
  `email`/`Sent` (la difusión es correo) y la persona lo cambia si no es.
- **El último contacto lo escriben dos sitios, y no se contradicen.** Un
  evento de contacto lo mueve al máximo entre el sello actual y
  `occurred_at`, en la misma transacción, así que apuntar hoy algo de la
  semana pasada no lo hace retroceder. Un cambio de estado lo sigue sellando
  con la hora del servidor y **sin crear evento**: el estado no es una
  interacción con un canal, y su historia ya está en `audit_log`.
  `first_contacted_at` se rellena solo si está vacío, y el trigger ya lo
  protege después. El trigger no se toca.
- **La frontera se hereda literalmente.** La policy de lectura es un
  `EXISTS` sobre `conversation`, que corre con la RLS de la conversación del
  invocador: un evento se ve si y solo si se ve su conversación (con
  `read:conversation` y viva). La única escritura es
  `record_conversation_event`, con `edit:conversation`, y «no existe» y «no
  es tuyo» dan el mismo 42501.
- **Append-only de verdad.** `authenticated` tiene solo SELECT, y a tabla
  entera: sin grant por columnas no hay columna que se quede fuera de un
  `select` (la rotura de `performance` del 2026-08-29). Ni UPDATE ni DELETE:
  una corrección es otro evento. El camino de redacción del contrato es
  administrativo y no se construye aquí.
- **Lo que ocurrió no está en el futuro** (con cinco minutos de holgura para
  el reloj de un conector), y sin `occurred_at` el servidor pone la hora: la
  app manda un instante solo para un día que no es hoy, el mediodía local de
  ese día.
- **`external_ref` es idempotente**: la segunda captura del mismo original
  devuelve el evento ya guardado y no vuelve a tocar el contacto.
- **Aditiva según § 34**: una tabla, tres enums y una RPC; nada de
  `conversation` cambia. Rollback en
  `build/runbooks/rollback-20261009-conversation-event.sql`, probado en
  local (bajada y subida limpias). Lo que el rollback no deshace: los eventos
  apuntados entre medias, y los sellos que movieron.
- **La pantalla es la mínima**: el historial vive en un diálogo que se abre
  desde «Last contact» de la fila y desde «Log contact…», con el alta encima
  y la lista debajo. La ficha propia de la conversación sigue siendo un stub;
  cuando exista, el historial se muda allí.
- **Estado.** En la rama `claude/conversation-event`, sin aplicar a ninguna
  base hosted. Verificado en una base local reconstruida desde cero: RLS
  190/190 (los 179 de producción más los 11 de
  `tests/rls/conversation-event.test.ts`) y el E2E de conversaciones 5/5
  contra `vite dev` sobre esa base.

## [2026-10-11] ADR-099 · Comms: primer corte con el buzón sincronizado y los hilos con facetas, en dos carriles

**Contexto.** Borrador en papel `build/comms-paper-draft.md` (2026-10-10) y sesión de preguntas con Marco
(2026-10-11). Comms es la razón de ser de Hour (ADR-082, ADR-083, ADR-085); la temporada de difusión que pedía
ADR-085 empieza con Anouk.

**Decidido por Marco:**
1. **Difusión e hilos a la vez, en dos carriles.** El de hilos empieza por los permisos de faceta (punto 8).
2. **Sincronizar el buzón de cada persona en los dos sentidos**: conexión con Google o Microsoft (IMAP/SMTP para el
   resto); Hour lee lo enviado y lo recibido y puede enviar por ese mismo buzón, con su dirección y su firma. Sustituye
   la captura por copia oculta del borrador y deja sin objeto ADR-028 (dirección de captura por conversación). Un SMTP
   propio de Hour queda por investigar, para Hour y para las compañías, sabiendo que ellas quieren usar su correo.
3. **Solo entran los correos con contactos que ya están en Hour**, emparejados por dirección. El resto del buzón no se
   lee ni se guarda (minimización).
4. **Los ve todo el que ve la conversación en el espacio.** Una conversación puede marcarse **privada**: entonces solo
   la ve quien la marcó, y desaparece para los demás, también de los recuentos.
5. **Lo hablado con fuera es registro** (`conversation_event`, ADR-098), no mensajes de hilo; los hilos son lo que el
   equipo habla por dentro. **Provisional hasta que Marco lo vea en una maqueta** antes de construir.
6. **El tablón del día cuelga del bolo.** La maqueta enseña también la variante por faceta (comidas en el bolo, técnica
   en la función) para comparar.
7. **Sin invitados externos en el primer corte de hilos**: lo que se habla con fuera llega por el buzón sincronizado.
8. **Todo el sistema de permisos pasa al modelo nuevo** (los paquetes escriben las facetas), en expand/contract con
   ensayo en staging; una sola fuente de verdad sobre quién ve qué.
9. **Se conectan los dos tipos de buzón**: el de cada persona, y uno común del espacio que conecta un admin y comparte
   el equipo.

**Pendiente.** Si enviar desde el buzón conectado es comunicación comercial y qué exige la LSSI (consulta legal de
Marco, `research/product/22-venue-directory-personal-data-legal.md`). Registrar las apps OAuth en Google y Microsoft
(cuentas de Marco).

**Añadido el 2026-10-11, tras ver la maqueta (`claude/comms-mock`):**
- **Punto 5, cerrado: los dos.** El dato es el registro (`conversation_event`, ADR-098); la conversación ofrece dos vistas
  conmutables sobre lo mismo: registro con el hilo del equipo al lado, o todo junto en un hilo. Es presentación, no dos
  modelos.
- **Punto 6, cerrado: el tablón del día cuelga del bolo.**
- **Facetas configurables.** «Comidas» existe como faceta estándar. Hour siembra un juego de facetas estándar y cada
  espacio puede renombrarlas, desactivarlas y crear las suyas. Multilingüe: las estándar se traducen por clave en los
  cuatro idiomas de la app; las propias llevan el nombre que les dé el espacio, con traducciones opcionales por idioma.

## [2026-10-11] ADR-100 · Permisos: el modelo de facetas sustituye al de hoy (decisiones para las fases 2 y 3)

**Contexto.** ADR-099 punto 8 decidió pasar todo el sistema de permisos al modelo de facetas en expand/contract. La
fase expand está escrita y probada en local (`claude/permissions-facets`, `build/permissions-facets-plan.md`).
Marco aceptó las seis recomendaciones del plan (§ 8):

1. **Ver la producción de un proyecto es el acceso al contenedor** (`container_verb`), lo que da la membresía
   (ADR-082); Tècnica, Logística y Full de ruta gatean después los campos y los hilos que les tocan. No hay faceta
   «Planificació».
2. **No existe el miembro sin acceso al contenedor**: ser miembro es ver; en el contract `container_verb` es
   obligatorio.
3. **Invitar no es una capacidad**: manda el techo del delegante (ADR-085 §12); `edit:membership` y
   `can_manage_members` mueren en la fase 3.
4. **El rol del espacio se queda** como dimensión propia del nivel espacio (crear proyectos, directorio, tareas,
   sedes); Direcció en el espacio equivale a admin.
5. **El cuarto nivel es el bolo**, y Full de ruta existe además en la función (la hoja de ruta es de la función).
   `structure-model.md` se corrige.
6. **Paquetes:** Mínim ve el contenedor; Equip lo ve con Materials, Tècnica, Logística y Full de ruta; Coordinació
   edita todo y ve Diners y los metadatos; Direcció edita todo, Diners y miembros incluidos. Las facetas son
   configurables por espacio (ADR-099, añadido): los paquetes se expanden sobre las facetas estándar.

**Añadido el 2026-10-11, tras el carril del buzón de Google (`claude/mail-google`):**
- **Sincronización en segundo plano:** el cron del Worker usa la clave de servicio, acotada a las RPC `mail_*`, que
  comprueban el dueño de cada buzón. Excepción explícita a «el Worker nunca sustituye RLS», solo para el correo.
- **Buzón común:** envía quien puede editar la conversación.
- **Auditoría:** el texto de los correos no se copia a `audit_log`; queda que hubo un correo, no su cuerpo.
- **Conversación privada cuyo dueño sale del espacio:** sigue oculta para siempre (Marco: puede ser la conversación con
  una amiga programadora, que nadie más debe ver).
- **Contacto añadido más tarde:** se trae su correo de los últimos 12 meses.
- **Firma:** propia de Hour, no la de Gmail.
- **Privacidad por defecto (sustituye la primera frase del punto 4):** el admin del espacio elige si las conversaciones
  nuevas nacen privadas o compartidas, y cada persona cambia después las suyas; por defecto, privadas. Las
  conversaciones que ya existen siguen compartidas (las 154 de MüK Cia, entre ellas), para no quitar acceso sin avisar.

## [2026-10-11] ADR-101 · El marketing de Hour se centra en que la gente se dé de alta

Marco: lo que diferencia a Hour es que programadores y profesionales estén dados de alta en la plataforma por sí
mismos. El marketing se centra en eso, no en tener más datos de terceros. Encaja con el diseño legal del directorio
(`research/product/22-venue-directory-personal-data-legal.md`: una persona entra solo si se da de alta o reclama su
ficha, aceptando propuestas) y con la LSSI, que pide consentimiento previo para escribirles. Cómo se consiguen las altas está por
pensar; pedir a las instituciones que inviten a sus programadores queda descartado por ahora (Marco).
- **Firma (sustituye «una por buzón»; Marco, 2026-10-11):** la firma es de la persona en cada compañía (una por
  persona y espacio), vive en su perfil de ese espacio y no en Buzones. Hour siempre propone una, montada con su
  nombre, su rol en esa compañía y el nombre, la web y el teléfono de la compañía; se edita. El buzón común firma con
  la firma de la compañía.

## [2026-10-11] ADR-102 · La conversación de difusión es con la sala, no con una persona

Marco, tras el repaso del panel «Conversación» de la maqueta de comms
(`research/product/2026-10-11-comms-conversacion-repaso.md`, rama `claude/comms-conversation-review`):
- **Con la sala.** Una conversación de difusión es entre la compañía y la organización que programa (la sala o quien
  la programa), por proyecto. Las personas son sus contactos y cambian con el tiempo (Inés deja Pradillo, entra Jordi
  Sastre: es la misma conversación). Sustituye a `conversation.person_id` obligatorio y único por proyecto.
- **Antes del emparejado por buzón.** Un correo se asigna por su dirección a una persona y, por ella, a la
  conversación con su organización; por eso el modelo cambia antes de seguir con comms.
- **El panel sigue la dirección A** de ese informe: franja de estado (siguiente paso, turno, último contacto, quién la
  lleva) bajo el título y «En juego» (fechas, caché, sala, material) al lado del registro.
- Por diseñar en el plan de migración: el contacto con su rol y sus fechas, qué pasa con las conversaciones que hoy no
  tienen organización, y el gate de § 34 (es destructiva: staging e `inspect` obligatorios; las 154 conversaciones de
  `muk-cia` son reales).

**Añadido el 2026-10-11, respuestas de Marco al plan (`build/plans/2026-10-11-conversation-with-venue.md`):**
1. Sin conversación sin organización: con un programador independiente se crea una organización con su nombre.
2. El enlace de la organización con el directorio de salas, más adelante.
3. Una conversación por organización y proyecto.
4. Los correos de un contacto entran entre su fecha de entrada y de salida, **pero un correo posterior que sigue un
   hilo de esta conversación también entra** (Marco: el «gracias» de quien ya se fue). Regla propuesta, sin
   confirmar: una respuesta a un hilo que ya está en la conversación entra siempre; un hilo nuevo, solo dentro de las
   fechas.
5. **El pagador es la organización**, no el contacto principal. Toca Books: la factura apunta a la organización y sus
   datos fiscales.
6. Los posibles duplicados se revisan a mano antes de la fase 4, sin fusión automática.
7. El slug de la conversación pasa al de la organización; el antiguo sigue funcionando (`previous_slugs`).

**Añadido el 2026-10-13, fase 2b (Marco, opciones a):** edita los datos fiscales de una organización quien edita
Cuentas en algún proyecto del espacio (`can_edit_workspace_money`), no solo owner o admin. Se editan desde la ficha de
conversación y el borrador de Cuentas hasta que exista la ficha de organización (fase 3), adonde se mueve el mismo
componente. `create_invoice_from_bolo` sigue escribiendo `payer_person_id` hasta que la fase 4 lo borre. Migración
`20261012200000_invoice_payer_organization`.

## [2026-10-11] ADR-103 · Un `date` puede tener «quién va»; lo deducido se aprueba o se retira

Marco, a raíz del rail (una residencia salía entera en cursiva sin forma de resolverlo). Hoy un `date` (ensayo,
viaje, residencia) no tiene personas: quién va se deduce siempre del reparto del proyecto (`lib/people.ts`), y esa
deducción no se puede confirmar ni quitar.
- **La cursiva sigue diciendo «deducido»** (`styles/certainty.css`, INFERENCE), y desde hoy solo en el nombre
  (`e85dc1e`).
- **Lo deducido se aprueba o se retira.** Quien ve un compromiso deducido puede confirmarlo («voy», pasa a explícito
  y deja la cursiva) o retirarlo («no voy», deja de salirle). Desde el rail (NEXT) y desde la ficha.
- **`date` gana «quién va», opcional.** No es obligatorio rellenarlo: sin lista, un `date` sigue deduciéndose del
  reparto del proyecto como ahora. La lista solo existe cuando alguien confirma, retira o la edita en la ficha.
- Una función ya tiene su reparto; el mismo «voy / no voy» sobre una función deducida escribe en ese reparto.
- Por diseñar: el modelo (tabla de personas por `date` con su estado confirmado o retirado), sus permisos (quién puede
  confirmar o retirar a otra persona) y el editor en la ficha. Migración aditiva, gate de § 34.
- **Diseño decidido (Marco, 2026-10-12, sobre la propuesta):** una tabla `commitment_person` (persona × función XOR
  `date`, estado `going | not_going`), escrita solo por la RPC `set_commitment_person`. La palabra es por persona, no
  por fila: si Laia confirma, Pau sigue deducido. Permisos: cada uno confirma o retira lo suyo con poder leer el
  compromiso; quien edita el Planner (`edit:performance`) toca la lista de cualquiera desde la ficha. «No voy» no
  existe para quien está en el reparto explícito de una función: eso es editar el reparto; «no voy» solo resuelve lo
  deducido. Migración `20261012100000_commitment_person`.
- **«Voy» entra en el detector de conflictos (Marco, 2026-10-12, opción a).** Quien dijo «voy» está en el compromiso
  para el motor: choca con su ausencia, y dos compromisos con el mismo «voy» son un choque de personas. No es un
  reparto completo, así que nunca demuestra que dos compromisos no comparten a nadie.

> **Amended by ADR-147 (2026-10-30).** No hay nada deducido que aprobar: un `date` sin «voy» no es de nadie en
> particular, es una fecha de la compañía, y Hour no pregunta «¿vas?» ni en Hoy ni en el rail. «Voy / no voy» sigue
> en «Quién va» de la ficha, que ya no lista el reparto como deducido. `commitment_person`, su RPC y su lugar en el
> detector de conflictos no cambian.

## [2026-10-13] ADR-104 · Fase 3 de permisos: paquete en el espacio, quién quita y la invitación con paquete

Marco, sobre las tres dudas que dejó abiertas la fase 3 (`build/permissions-facets-plan.md § 8.6`); acepta las
recomendadas.
- **Paquete en el espacio:** solo Direcció tiene traducción (admin, ADR-100 §4). Otro paquete quita el admin y no da
  facetas de espacio: Converses o Diners en el espacio valdrían en todos los proyectos, y eso no está decidido.
- **Quién quita o rebaja una membresía ajena:** quien podría haberla dado (el techo del delegante, ADR-085 §10,
  aplicado también a quitar) o el admin del espacio. Cierra ADR-085, Abierto 1, salvo la pantalla.
- **Invitar a un proyecto:** la invitación lleva paquete (Mínim por defecto, ADR-085 §11) y el rol queda como
  etiqueta. Las invitaciones pendientes de antes de la fase 3 dan Mínim al aceptarse.

## [2026-10-13] ADR-105 · Contract de permisos: fuera `project.owner_id`, las facetas del espejo son «a mano»

Marco, sobre las dos dudas del contract (`build/permissions-facets-plan.md § 9.6`); acepta las recomendadas.
- **`project.owner_id` se borra.** Sin ADR, sin lector ni escritor y vacío en producción (SELECT 2026-10-13). Si
  algún día hace falta un responsable de proyecto, se decide entonces qué es.
- **Las facetas que dejó el espejo (`source = legacy`) pasan a `override`**: eran acceso dado a mano en el modelo
  viejo. `legacy` deja de ser un valor.
- Marco, el mismo día: no hay nadie en producción ni en beta, así que el contract borra lo viejo sin capas de
  compatibilidad ni rollback SQL; se vuelve con el backup.

## [2026-10-14] ADR-106 · Comms sube a Conversations, y los hilos internos con facetas: modelo y primer corte

**Contexto.** Plan del carril 2 de comms, `build/plans/2026-10-14-comms-threads.md` (rama
`claude/comms-threads-plan`, `601efdf`), sobre el modelo de facetas en producción desde el contract (ADR-105). Cierra
la entrada «ADR pendiente: comms sube a la lente Conversations» de `_tasks.md`. Marco acepta las seis recomendadas del
§ 5 del plan (2026-10-14).

**La lente.** Comms vive en Conversations, con dos proyecciones que no son secundarias una de la otra (patrón
ADR-076): «con quién hablas» (la difusión, la lista de hoy) y «de qué se habla» (los hilos internos por contenedor).
Hilo (N a N, sin estado) y conversación de difusión (1 a 1, con estado) no se fusionan: los une la lente.

**El modelo.**
- `thread`: un ancla (proyecto, línea, bolo o conversación, exactamente una) y una faceta opcional. Sin faceta es el
  General del contenedor (estar en el contenedor, enmienda de ADR-082); un hilo de conversación nunca lleva faceta.
  Un General y un hilo por faceta en cada contenedor. Nace perezoso: lo crea el primer mensaje.
- `message`: autor siempre un login (`auth.uid()` dentro de la RPC; sin invitados, ADR-099 §7), de qué función habla
  en un hilo de bolo (variante «a» de la maqueta, ADR-099 §6), borrado blando, sin copia a `audit_log`.
- `thread_read`: hasta dónde ha leído cada persona cada hilo.
- Lectura: hilo de conversación, quien lee la conversación (viva, Converses y su privacidad); General, quien tiene
  acceso al contenedor por la cadena; faceta, quien ve esa faceta por la cadena, con la faceta existente en el nivel y
  activa en el espacio. Los mensajes heredan la frontera del hilo.
- Escritura solo por RPC (`post_message`, `edit_message`, `delete_message`, `mark_thread_read`); la línea de
  audiencia la da `thread_audience`, y solo a quien ya lee el hilo. Sin realtime (ADR-083 §2).

**Las seis respuestas (la opción recomendada en todas):**
1. **El tablón y el dinero:** una RPC (`bolo_board`) da, desde una función, su tablón y las funciones hermanas del
   bolo (día, hora, sala) a quien tiene acceso a la función, sin caché, estado del trato ni pagador.
   `performance.bolo_id` sigue fuera del grant por columnas.
2. **Logística, Comidas y Full de ruta existen también en el proyecto** (filas nuevas de `facet_level`), y los paquetes
   de las membresías de proyecto se re-expanden: solo se añaden filas `preset`; las `override` no se tocan. El Equip de
   un proyecto las ve en sus bolos.
   Consecuencia: `can_grant_preset` y `can_manage_membership` piden esas tres facetas para delegar Equip, Coordinació o
   Direcció en un proyecto, así que una membresía de proyecto solo con overrides perdería delegar; la migración aborta
   si existe alguna (en producción, 0 el 2026-10-14, según la revisión del coordinador).
3. **Ver una faceta deja leer y escribir en su hilo**; editar gatea los datos de la faceta, no la palabra.
4. **`message` es tabla propia**; `note` sigue siendo el post-it privado (ADR-093) y no se toca.
5. **Primer corte de pantallas:** tablón del bolo en la ficha de la función, hilo del equipo de la conversación y
   «de qué se habla» en Conversations. El esquema admite hilos de proyecto y de línea sin migrar; la RPC solo abre
   bolo y conversación.
6. **No leídos por hilo y persona**, en el tablón y en Conversations; sin Desk, avisos ni correo.

**Fuera de este corte:** invitados y link firmado, hilos libres con lista de gente, hubs de espacio, proyecto y
línea, notificaciones, adjuntos y menciones, y las pantallas de membresías finas y de facetas por espacio.

## [2026-10-14] ADR-107 · Alta de alguien del equipo sin conversación, y la invitación que enlaza su dossier

**Contexto.** Una persona solo nacía de una conversación de difusión (`create_conversation`,
`add_conversation_contact`) o al compartir el perfil (`share_my_profile_with_workspace`). `person` no tiene grant de
INSERT y el reparto solo ofrecía dossiers existentes: Anouk, Anna, Manou, Adelie y Loïs se crearon por SQL. Marco
decide (2026-10-14) las tres recomendadas.

**Decisión.**
1. **Desde cada selector de personas.** Escribir un nombre que no es nadie ofrece «Añadir "nombre"». Hoy hay dos
   selectores: el reparto del proyecto (`CastPanel`) y «quién va» de una función o una fecha (`WhoGoes`). El equipo
   técnico (`crew_assignment`) no tiene selector ni RPC de escritura; cuando lo tenga, usa el mismo componente
   (`PersonPicker`). Quien dice «voy» entra en `/api/team` (sin proyecto: un «voy» no es el reparto ni alimenta la
   deducción).
2. **Solo el nombre.** `create_workspace_person(p_workspace_id, p_full_name, p_email, p_phone, p_title)`, con el patrón
   de `add_conversation_contact`: persona global anónima (`person-<12 hex>`, `Person <8 hex>`, sin email) y dossier
   local con el nombre real y slug único en el espacio. Mismo email en el espacio: devuelve ese dossier. Email,
   teléfono y cargo se rellenan después en la ficha (`update_workspace_person`; el slug no cambia, es la URL).
3. **La invitación sale de la ficha.** «Invitar a X» (solo admin del espacio, como `create_workspace_invitation`):
   `invite_workspace_person` crea la invitación y la marca con el dossier (`workspace_invitation.person_id`); un
   dossier sin email se queda el de la invitación. Al aceptarla, `accept_workspace_invitation` pone
   `user_profile.person_id` = ese dossier si la cuenta aún no es ninguna persona y nadie más lo ha reclamado.
   **Enlazar no es compartir:** no copia el perfil al dossier ni activa la sincronización; compartir sigue siendo el
   acto aparte de `share_my_profile_with_workspace`, que desde entonces actualiza este mismo dossier.

**Quién crea y edita un dossier** (`private.can_write_workspace_person`): owner, admin o member del espacio (lo mismo
que ya decían las políticas `workspace_person_insert/update`), o quien tiene `edit:performance` en algún proyecto vivo
del espacio. Es quien puede editar el reparto o el «quién va» de otros: el selector solo ofrece «Añadir» a quien
podría usar a la persona creada. Viewer y guest sin edición no crean.

**Sin reescribir historial.** Reparto, compromisos y notas cuelgan del `person_id` del dossier; el enlace solo escribe
`user_profile.person_id`, así que nada se mueve.

**Caso abierto (para Marco):** la cuenta que acepta ya es otra persona (compartió perfil en otro espacio, o ya tiene
dossier en este). Hoy la invitación se acepta y el dossier queda sin enlazar: dos `person_id` para el mismo ser
humano. Unirlos exige reescribir el `person_id` de filas existentes (fusión), y eso se decide aparte.

**Decidido (Marco, 2026-10-14):** el caso abierto se resuelve con una **fusión explícita que confirma un admin**: una
sola persona en el eje. Se construye aparte (`_tasks.md`); hasta entonces vale lo de arriba.

## [2026-10-14] ADR-108 · Datos personales en el directorio global: genérico para todos, persona solo si ella lo pide

**Contexto.** El directorio global de salas (fase 1 en producción desde el 2026-10-10) puede llevar personas de otras
entidades: programadores, técnicos. Tener sus datos en una base compartida pide base jurídica, informar y atender la
oposición, y la LSSI española pide consentimiento previo también entre empresas. Investigación en
`research/product/22-venue-directory-personal-data-legal.md` (no es asesoramiento jurídico).

**Decisión (Marco, 2026-10-14): el diseño A del informe.** La ficha global de una sala lleva solo los contactos de la
entidad (programación@, técnica@, teléfono de la sala). Una persona aparece solo si ella misma se da de alta o reclama
su ficha verificando con el email de su dominio, elige qué se ve y marca que acepta recibir propuestas y por qué canal.
El directorio de programadores es solo de quienes se dieron de alta. Las personas que cada compañía guarda en su
espacio siguen siendo privadas de ese espacio. No se lleva a un abogado por ahora; las 9 preguntas del informe
quedan para cuando haga falta.

**Cuidado.** Que Hour invite por email a una persona que no lo pidió puede ser comunicación comercial de Hour: se
invita por el email genérico de la sala o a través de la compañía que ya trata con ella.

## [2026-10-14] ADR-109 · Envío en bloque: Amazon SES con un tenant por compañía, cuenta de Hour o la propia

**Contexto.** El tercer conector de correo (`_tasks.md`, «Correo con el dominio propio de cada compañía») envía
campañas con el dominio de cada compañía. Informe: `research/infra/2026-10-11-envio-en-bloque.md`.

**Decisión (Marco, 2026-10-14).**
1. **Proveedor: Amazon SES**, en una región de la UE, con un tenant por compañía: reputación y pausa propias, de modo
   que una compañía con quejas no arrastra a las demás. Por coste (unos 55 $ al mes a 500.000 envíos, según el
   informe), datos en la UE y aislamiento. Descartados Emailit y Mailgun.
2. **Cuenta: las dos vías.** Por defecto envía la cuenta de Hour, con cada compañía aislada en su tenant; la compañía
   que quiera puede conectar su propia cuenta con su clave. Ante la LSSI responde la compañía, en cuyo nombre se envía
   (art. 20); ante el proveedor, el titular de la cuenta.

**Pendiente.** Plan escrito antes de código (DNS de cada compañía, baja en un clic, respuestas y eventos). La pregunta
de la LSSI entre empresas sigue abierta para el abogado.

## [2026-10-15] ADR-110 · Envío en bloque: palabras, base por dirección y protección de la cuenta

**Contexto.** Plan `build/plans/2026-10-14-bulk-send.md` (ADR-109: SES con un tenant por compañía). Marco contesta sus
seis preguntas (§ 12) el 2026-10-15: las recomendadas.

**Decisión.**
1. **Palabras.** La cosa entera es un **envío** (CA enviament, EN mailout, FR envoi), «envío de difusión» como título;
   `mailout` en código. «Campaña» sigue siendo lo que ya es, un tipo de línea (`line_kind = 'campaign'`). Cada pieza
   se nombra como dice el plan, § 3.3; «proveedor», «tenant» y «SES» no salen en la pantalla de una compañía.
2. **Base por dirección.** Una dirección solo recibe un envío si tiene una base apuntada (lo pidió, trato previo,
   genérico de la sala): Hour la propone cuando hay pruebas y quien envía la confirma. Sin base no sale. Nunca se
   envía desde el directorio global (ADR-108).
3. **Remitente** en el dominio principal de la compañía (`difusion@dominio`), con el MAIL FROM en `bounce.dominio`.
4. **Sin buzón conectado se puede enviar**, con aviso: las respuestas van a la dirección del remitente y no entran en
   Hour.
5. **Cuenta SES propia en la fase 5**, cuando una compañía la pida; hasta entonces todas en la cuenta de Hour.
6. **Protección de la cuenta de Hour:** tope diario por compañía (300 al principio, sin base medida, ajustable por
   Hour) y el primer envío real de cada compañía nueva lo revisa Marco.

La frontera de `service_role` se amplía de las RPC `mail_*` a las `mailout_*`, como dice el plan § 4.

## [2026-10-15] ADR-111 · Envío en bloque sin AWS por ahora: proveedor simulado

**Contexto.** El plan del envío en bloque (ADR-109, ADR-110) pedía una cuenta de AWS antes de la fase 2. Marco
(2026-10-15): no habrá cuenta de AWS por ahora; se sigue construyendo con el correo simulado.

**Decisión.** El envío habla con el proveedor a través de un adaptador. Hasta que haya cuenta, el único adaptador
activo es el **simulado**: misma interfaz que el de SES, no envía nada, da por verificado un dominio tras un paso
simulado, devuelve un Message-ID y produce eventos de entrega, rebote y queja simulados. El proveedor queda guardado
(`simulator` o `ses`) para que el cambio a SES sea de configuración y no de esquema. Las fases 2 y 3 se construyen y
se despliegan contra el simulado; ningún correo real sale de Hour mientras sea así, y la pantalla lo dice.

**Pendiente.** El adaptador de SES, la salida del sandbox (fase 4) y la cuenta propia (fase 5) esperan a la cuenta de
AWS. Los pasos de Marco en AWS (plan § 5) pasan de «antes de la fase 2» a «antes del primer envío real».

## [2026-10-15] ADR-112 · Envío en bloque, fase 1: lo que el esquema decide y el plan no decía

**Contexto.** Migración `20261015100000_mailout` (plan `build/plans/2026-10-14-bulk-send.md` § 4 y § 11, ADR-110,
y ADR-111: proveedor simulado mientras no haya cuenta de AWS). Al escribirla, el esquema real y el plan chocaban en
algunos puntos; aquí queda qué se hizo.

**Decisión.**
1. **`workspace` pasa a UPDATE por columnas para `authenticated`.** Tenía UPDATE a tabla entera (la policy deja al
   admin), así que `mailout_daily_cap`, `mailout_simulator_only` y la marca de revisión habrían sido escribibles por un
   admin con un PATCH. Ahora el grant nombra las columnas de antes más `privacy_url`; las de envío solo las escribe
   service_role. Una columna nueva de `workspace` que deba editar un admin hay que nombrarla en ese grant.
2. **Revisión del primer envío real (ADR-110 § 6): estado `review`.** `queue_mailout` deja en `review` el envío de un
   espacio sin `mailout_reviewed_at` cuando el dominio es de proveedor `ses` y el espacio no está en modo simulador; la
   cola no lo toma. `mailout_approve_review` (solo service_role) lo pone en cola y marca el espacio como revisado. Con
   el simulador no hay nada real que revisar.
3. **Proveedor por dominio** (ADR-111): `mail_domain.provider` (`simulator` por defecto, `ses`). Los nombres no dicen
   SES: `provider_message_id` en vez de `ses_message_id`. El estado del dominio lo escribe solo service_role también con
   el simulador. Un dominio es único por espacio y, con `ses`, único en toda la cuenta de Hour.
   `mail_domain.sending_account_id` llega con `mail_sending_account` en la fase 5.
4. **`mail_basis` la lee solo el admin**, como la supresión (el plan decía «miembros»): una base nombra la dirección de
   un contacto, y el contacto de una conversación privada no debe verse por otro camino. Quien envía ve la base de cada
   destinatario en `mailout_preview`.
5. **Tope diario:** ventana móvil de 24 horas, contando lo que está saliendo. Lo que pasa del tope se queda en cola.
   `mailout_claim` admite `p_mailout_id` para la primera pasada justo después de poner en cola (plan § 6) y para los
   tests, que así no tocan la cola de otros espacios.
6. **Modo simulador:** una dirección fuera de `@simulator.amazonses.com` tumba la puesta en cola entera (no se salta
   ese destinatario): es una barrera, no un filtro.
7. **Una conversación que se borró, o la privada de otra persona, al poner en cola** queda `skipped (unavailable)` en
   vez de bloquear el envío.
8. **Baja y vuelta como nota sin texto:** `conversation_event` `note`, `source = integration`, sin cuerpo, con
   `metadata.mailout` (`unsubscribed`, `resubscribed`, `complained`); la pantalla lo dice en su idioma.
   `mailout_unsubscribe` no devuelve nada; lo que enseñe la página de baja se decide en la fase 3.
9. **Exclusión a mano:** `suppress_mail_address` (admin) junto a `remove_mail_suppression`, que el plan ya tenía.
10. El correo genérico de una organización (`workspace_organization.email`) no se escribe por la API (no hay grant de
    UPDATE); los tests lo ponen con la clave de servicio. Cómo lo edita una compañía queda para la pantalla.

## [2026-10-15] ADR-113 · Las bases de cada dirección las lee solo el admin

**Contexto.** El plan del envío en bloque decía que cualquier miembro lee `mail_basis`. Al construir la fase 1 (rama
`claude/mailout-schema`) se vio que una base nombra la dirección de un contacto, y por ese camino se verían los de
conversaciones privadas ajenas.

**Decisión (Marco, 2026-10-15).** `mail_basis` la lee solo el admin del espacio, como la supresión. Quien envía ve la
base de cada destinatario en la vista previa (`mailout_preview`), que ya respeta lo que puede leer.

## [2026-10-15] ADR-114 · Envío en bloque, fase 2: dominio de envío con el adaptador simulado

**Contexto.** Plan `build/plans/2026-10-14-bulk-send.md` § 5 y § 11 (fase 2), ADR-111 (no hay cuenta de AWS: se
construye contra un proveedor simulado). Lo que el plan no fijaba:

**Decisión.**
1. **El remitente por defecto vive en el dominio** (`mail_domain.from_local_part`, `difusion` por defecto, y
   `from_name`, NULL = el nombre del espacio). Lo escribe el admin con `set_mail_domain_sender`; `create_mailout` lo
   copia al envío, que guarda el suyo. Va en la migración de la fase 1 (`20261015100000_mailout`), que aún no está
   aplicada en ningún sitio.
2. **Qué adaptador usa un dominio nuevo lo dice `MAILOUT_PROVIDER`** (var de Wrangler): `ses` solo cuando haya cuenta;
   sin ella, o con cualquier otro valor, el simulador. Un dominio se comprueba siempre con el adaptador de su fila: el
   que se dio de alta simulado sigue simulado cuando llegue la cuenta.
3. **El simulador** devuelve los registros que pediría SES (3 CNAME de DKIM con tokens deterministas, MX y SPF de
   `bounce.<dominio>`, DMARC sugerido) y da el dominio por verificado al pulsar «Comprobar», sin retardo ni DNS. El
   estado lo escribe la base como service_role (`mail_domain_record_status`), igual que hará SES.
4. **El adaptador de SES es un esqueleto**: sin `SES_ACCESS_KEY_ID`, `SES_SECRET_ACCESS_KEY` o `SES_REGION`, las rutas
   responden 503 `mailout_not_configured`; con ellas, falla al usarse hasta que se escriba con la cuenta.
5. **La pantalla dice que es simulado** («Modo de prueba: no sale ningún correo real») mientras el Worker esté en
   simulador o el espacio tenga un dominio simulado. Los valores de los registros DNS nombran `amazonses.com` porque
   son los registros reales; el texto de la pantalla nunca nombra el servicio.

## [2026-10-15] ADR-115 · Envío en bloque, fase 3: enviar contra el simulador

**Contexto.** Plan `build/plans/2026-10-14-bulk-send.md` § 6, § 7.1, § 8, § 10 y § 11 (fase 3); ADR-110 a ADR-114.
Se construye contra el proveedor simulado (ADR-111). Al escribirla, el esquema de la fase 1 y el plan no bastaban en
algunos puntos; aquí queda qué se hizo. Migración `20261016100000_mailout_send` (rollback en
`build/runbooks/rollback-20261016-mailout-send.sql`, probado ida y vuelta en local); no aplicada en producción.

**Decisión.**
1. **Los campos y el pie salen de la base por una sola función.** `mailout_claim` no devuelve el nombre del contacto,
   la sala, la ciudad ni las piezas del pie. `private.mailout_compose_rows` las da por destinatario, y la usan
   `mailout_send_context` (service_role, la cola) y `mailout_compose_preview` (quien lee el envío, solo los
   destinatarios de conversaciones que ve). El montaje del correo es un módulo puro compartido
   (`$lib/mailout-compose.ts`): la vista previa y la cola llaman a lo mismo.
2. **Campos:** `{nombre}` es el nombre de pila del contacto (o la primera palabra de su nombre); en el correo genérico
   de una organización, «equipo de {sala}» en el idioma del envío. `{sala}` es la organización; `{ciudad}`, la suya y
   si no la del contacto. Los nombres de los campos no se traducen. Un campo sin valor marca al destinatario («Faltan
   campos») y «Enviar» no se deja pulsar; si llega a la cola sin valor (el dato cambió después), falla sin reintento
   (`missing_fields:…`). Nunca sale vacío.
3. **Firma: la de la compañía** (el remitente es `difusion@` de la compañía, ADR-110 § 3): `workspace.mail_signature`
   o la que propone Hour para el buzón común. El pie va en el idioma del envío: quién escribe (compañía, ciudad, web),
   por qué le llega según la base congelada (sin base, sin frase), la baja en un clic y la política de privacidad si
   la hay.
4. **El registro de la conversación guarda el cuerpo con los campos y la firma, sin el pie**: el enlace de baja es de
   la sala, no del equipo. `mailout_record_sent` gana `p_subject` (el asunto con los campos de ese destinatario; sin
   él quedaba «Propuesta para {sala}» en el registro). Se rehízo la función: ningún Worker desplegado la llamaba. El
   correo enviado lleva en la conversación un enlace «del envío» a su pantalla; la baja, la vuelta y el «spam» salen
   como notas en el idioma de la pantalla.
5. **La cola:** cron `* * * * *` aparte del de la sincronización, que solo vacía la cola; y una primera pasada del
   envío recién puesto en cola con `ctx.waitUntil`. 10 correos por pasada (cada uno de 1 a 4 subpeticiones; con 10 la
   pasada queda por debajo de las 50 del plan Free de Workers; **suposición**: no se ha mirado el plan de Hour).
   Reintentos a 1, 5, 15 y 60 minutos (la base lo deja `failed` al quinto); contenido rechazado o campo sin valor, sin
   reintento. La supresión y la base se vuelven a mirar en `mailout_claim`, justo antes de tomar cada lote. Si el
   correo salió y lo que falla es apuntarlo, la fila no se toca (el arriendo caduca: el doble envío del plan § 6). La
   pausa por tenant (`SendingPausedException` → `paused`) espera a la fase 4: no hay RPC de máquina para pausar un
   envío y el simulador no pausa.
6. **El simulador** no envía nada: devuelve un id `sim-…`, un Message-ID `<sim-…@mailout.simulator.invalid>` y los
   eventos que daría el simulador de SES según la dirección (`bounce@` y `suppressionlist@` rebotan, `complaint@` se
   entrega y se marca como spam, cualquier otra se entrega), que la cola apunta con `mailout_record_event`. Cualquier
   otra dirección, también una real de una compañía con dominio simulado, solo queda como entregada.
7. **«Enviarme una prueba»** sale por el adaptador del dominio, al email de quien la pide, con «[Prueba]» (en el idioma
   del envío) y un enlace de baja de ejemplo; no deja registro. Con el simulador no sale nada y la pantalla lo dice.
8. **Baja:** `/u/<token>`, página con SSR y formulario normal (sin JavaScript). El GET no da de baja. Una sola acción
   POST: da de baja, salvo con `undo=1` (volver a recibirlos); SvelteKit no deja una acción por defecto junto a otras
   con nombre. La página se pinta en el idioma del envío (`mailout_unsubscribe_info`, anon, por token). **CSRF:** en
   un build de producción SvelteKit rechaza un formulario POST sin cabecera Origin, que es exactamente lo que manda
   Gmail en la baja de un clic (en `vite dev` no se ve). `kit.csrf.checkOrigin = false` (deprecado en favor de
   `trustedOrigins`, que no sabe decir «sin Origin»); el gancho de `hooks.server.ts` sigue cortando cualquier Origin
   ajeno. Comprobado con `wrangler dev` sobre el build: sin Origin 200 y supresión, con Origin ajeno 403. Si una
   versión de SvelteKit quita `checkOrigin`, la baja de un clic se resuelve en `worker-entry.js` antes de SvelteKit.
9. **Los enlaces de baja** apuntan a `https://hour.zerosense.studio` salvo `MAILOUT_LINK_ORIGIN` (solo en local).
10. **Pantalla:** Conversations tiene un modo selección («Seleccionar») con casillas sobre la lista filtrada y una
    barra «Escribir a N»; un envío es de un proyecto, así que con conversaciones de dos proyectos la barra lo dice y no
    deja seguir. Crea el borrador con el primer dominio verificado del espacio. La pantalla del envío guarda el
    borrador sola; la base se apunta desde la lista de destinatarios. De dónde van las respuestas se calcula como
    `queue_mailout` (buzón común, si no el personal); no se elige buzón en este corte. El módulo Conversations de un
    proyecto o línea no tiene todavía el modo selección.
11. **Tres piezas visuales pasan a `base.css`** al reutilizarse: `.block-head`, `.mail-card` y `.action-bar`; y el
    aviso de modo de prueba es un componente (`MailoutTestMode`) que comparten Ajustes y el envío.

## [2026-10-15] ADR-116 · Hilos, fase 4: «de qué se habla» lee por una RPC acotada al espacio

**Contexto.** Fase 4 del plan de hilos (`build/plans/2026-10-14-comms-threads.md`): la segunda proyección de la lente
Conversations (ADR-106). El plan la pintaba como lectura de `thread` por PostgREST, y su propio riesgo de coste ya
estaba apuntado: la política `thread_select` llama a una función SECURITY DEFINER opaca, así que el planificador no
puede acotar por espacio y evalúa la regla en cada hilo de la base antes de filtrar. Medido en local con 4.063 hilos
(40 legibles): 147 ms por la política, con todos los hilos recorridos; 20.040 hilos, 479 ms.

1. **Lectura por una RPC, `thread_feed(p_workspace_ids, p_project_ids, p_limit)`** (migración
   `20261017100000_thread_feed`, aditiva; rollback en `build/runbooks/rollback-20261017-thread-feed.sql`). Primero el
   corte, materializado: hilos con mensajes de los espacios donde quien llama es miembro aceptado, anclas de este
   corte (bolo y conversación) vivas y dentro del alcance de la barra lateral. Después la misma regla
   (`private.thread_readable`), no una copia. Medido: 14 ms con 0 hilos ajenos y 16 ms con 20.000; crece con los
   hilos que la persona lee (~0,27 ms cada uno: 400 legibles, ~110 ms). Si una compañía llega a miles de hilos con
   mensajes, el siguiente paso es acotar por fecha antes de evaluar la regla.
2. **Orden:** los que tienen nuevos arriba; después, por el último mensaje. «Nuevo» es la misma regla que
   `bolo_board`: ajeno y posterior a la lectura. Tope de 100 filas (máximo 200).
3. **Qué abre cada fila:** un hilo de bolo abre la ficha de una función del bolo (la próxima; si ya pasaron todas, la
   última) con `#board`; uno de conversación, la conversación con `#team`. La ficha baja sola hasta el hilo cuando se
   pinta (`scrollWhenNamed`), y estar a la vista lo marca leído, como en las fases 2 y 3. Un bolo sin funciones vivas
   no tiene ficha donde abrirse: sale sin enlace.
4. **Sin dinero:** del bolo solo sala, ciudad, primer y último día y la función que abre; nunca caché, estado ni
   pagador. El hilo Diners solo lo ve quien ve Diners (la regla es la de la política).
5. **La conversación se nombra** como su ficha: la organización o, si no hay, el contacto principal (su dossier en el
   espacio, si no la persona).
6. **La proyección va en la URL** (`/h/conversations?view=threads`) y se cambia con dos fragmentos en la línea de la
   cabecera de la lente, «Con quién hablas · De qué se habla», que sustituyen el marcador temporal «define esta
   lente». El fragmento activo va en tinta (`.lenshead__frag[aria-current]`, en `base.css`). La búsqueda, el filtro
   de estado, «Añadir» y el modo selección son de «con quién hablas»; «de qué se habla» es solo lectura: se escribe
   en la ficha.
7. Refresco al volver a la pestaña y cada 30 s, sin realtime (ADR-083 §2), como el tablón.

## [2026-10-16] ADR-117 · La pantalla principal de cada sección es un dashboard

**Contexto.** Marco (2026-10-15): la pantalla principal de cada sección tiene que funcionar como dashboard; Conversations
no lo parecía. Cuatro propuestas en `build/coordination/dashboards/` (fuera de git) y la página
https://claude.ai/artifact/LnpXVKt6g76PffrrR4uhVj. Marco (2026-10-16): el concepto funciona; se implementa la
recomendada de cada sección y se ajusta después de usarla.

**Decisión.**
1. Desk responde «qué pide atención hoy, de todo»; cada lente responde «cómo está su dominio». Bloques del dominio
   encima de la vista de trabajo, y cada bloque filtra la lista de debajo. Un bloque vacío se queda en una línea.
2. Conversations: turno y temperatura sobre la lista (te toca, la temporada, caliente, se enfría, último envío, del
   equipo). Planner: vista «Temporada» como portada (cifras, tira de 12 semanas, por decidir, sin cerrar, huecos,
   fuera); la nav abre siempre en ella. Cuentas: radar de cobro arriba y libro debajo (cuatro cifras, pide atención,
   lo que entra, libro con la ficha del bolo desplegable en sitio). Desk: cuatro bandas (lo siguiente, te espera, ha
   cambiado, la temporada), sin la agenda de 7 días.
3. **Temporada:** de septiembre a agosto por fecha de función, igual en toda la app; Conversations la acota además por
   la línea de difusión fijada. El Planner no usa temporada: su tira es un horizonte de 12 semanas desde hoy.
4. **Vencido:** contra la fecha esperada de cobro (el aging de Cuentas); Desk se alinea.
5. **Se enfría:** 21 días sin respuesta a nuestro correo; 30 sin actividad en una conversación abierta.
6. «Por cobrar» en Cuentas es solo lo facturado y no cobrado; lo contratado sin facturar va a la barra de temporada.
7. Primera versión sin migraciones donde se pueda; los valores de 3 a 5 son un punto de partida para ajustar con uso.

## [2026-10-16] ADR-118 · Dashboard de Conversations: lo que ADR-117 no decía y lo que costó leerlo

**Contexto.** Carril `claude/dash-conversations`: la propuesta A de Conversations (ADR-117) sin migración. Módulo puro
`$lib/conversation-overview.ts`, lecturas en `$lib/server/conversation-overview.ts`, `GET /api/conversations/overview`
y los filtros `?turno=`/`?temp=`/`?temporada=actual` en `GET /api/conversations`.

**Decisión.**
1. **Temporada de una conversación.** Es de la temporada de sus funciones (septiembre a agosto); sin funciones, de la
   temporada en curso (está en difusión). La fecha sale de `performance.conversation_id`: la de su bolo no se puede
   leer, porque `performance.bolo_id` sigue fuera del grant por columnas (ADR-106). Funciones canceladas fuera.
2. **Solo «La temporada» va por temporada y línea fijada.** Te toca, caliente y se enfría miran todo el alcance de la
   lista: una sala que escribe sobre la temporada siguiente también espera respuesta. Pulsar un tramo filtra la lista
   por ese estado con `?temporada=actual` (y las líneas fijadas), así que la cifra del tramo y la lista coinciden.
3. **Turno:** el último correo, mensaje o llamada con dirección; una nota no cuenta. Rechazada o en pausa no tienen
   turno. «Te toca» suma las respuestas pendientes (por días de espera, la más vieja primero) y los seguimientos de
   hoy o vencidos de las que no están cerradas.
4. **Se enfría** solo en contactada, en conversación, hold o recurrente; si te toca a ti, no se enfría (es tuya). Una
   contactada sin ningún evento (de antes del historial, ADR-098) cuenta su sello de contacto como nuestro último
   correo. **Suposición**: que «contactada» significa que escribimos nosotros.
5. **Último envío:** el más reciente en cola, saliendo, en pausa o hecho; respuestas = un correo de ellos posterior a
   la salida del suyo; bajas = suprimidas por baja desde la puesta en cola (`mailout_preview`).
6. **Del equipo** sale de `thread_feed` en la misma petición (los dos primeros con nuevos y cuántos son).
7. **Los filtros derivados** se calculan en el Worker con las mismas funciones que los bloques y solo la página se lee
   entera (`id=in.(…)`, como mucho 100): un bloque y su filtro no pueden contar distinto. Solo en la lente global; con
   `project_slug`, `line_id` o `season`, 400.
8. **«Escribir a estas»** pone el modo selección con las que se enfrían ya marcadas y filtra la lista por ellas; la
   barra de siempre dice si son de varios proyectos.
9. **Reloj:** los días se cuentan en la zona del Worker (UTC) en el servidor y en la del navegador en la columna
   Turno. Cerca de medianoche puede haber un día de diferencia; se acepta en esta versión.

**Medido (local, usuario owner, 6 eventos por conversación, páginas de 1.000, mediana de 5):**

| conversaciones | sin embebidos de evento | con `last_turn` + `last_in` |
|---|---|---|
| 150 | 76 ms | ~550 ms |
| 500 | 231 ms | 673 ms |
| 1.000 | 827 ms | 9.023 ms |
| 2.000 | 2.105 ms | corta por `statement_timeout` (8 s), también con páginas de 250 |

Con las 154 de MüK Cia basta. **No escala**: la política `EXISTS` de `conversation_event` (ADR-098) se evalúa por
evento. Siguiente paso, cuando haga falta: RPC `conversation_overview(p_workspace_ids, p_project_ids)` con
`DISTINCT ON (conversation_id)` sobre el índice `(conversation_id, occurred_at desc)` tras acotar por las
conversaciones legibles (el patrón de `thread_feed`, ADR-116). Aditiva, con tests RLS. No se hace en este carril.

## [2026-10-16] ADR-119 · La ruta de Cuentas es `/h/books` (enmienda ADR-088)

**Contexto.** ADR-088 B conservó la ruta física `/h/money` dando por hecho que nadie la ve. Se ve: en la barra del
navegador, en los enlaces que se comparten y en el ancla `#bolo-<id>` a la que llevan el selector de bolo, la ficha de
la función y Desk. Marco lo validó en el Drop (15-10): la ruta de Cuentas es `/h/books`, el nombre EN de la lente.

**Decisión.**
1. La lente vive en `/h/books`. `/h/money` responde 301 a `/h/books` con su query; el ancla no llega al servidor y el
   navegador la conserva al seguir la redirección. `/h/<espacio>/money` (marcadores de antes de ADR-067) va a
   `/h/books` directo.
2. El identificador interno de la lente pasa de `money` a `books` (`Lens`, selector de lentes, el shell); el valor
   `money` guardado en el navegador se migra en la primera lectura, como `contacts` y `calendar`.
3. No cambian: las rutas de API (`/api/money/...`), el permiso `read:money`, el módulo `money` de las líneas, las
   claves de diccionario `books.*` y `lens.money`, ni `lib/money.ts`. Son el dominio, no la ruta.
4. `books` queda reservado como slug de espacio; `money` sigue reservado.

## [2026-10-16] ADR-120 · Planner: la Temporada como portada, lo que el código obligó a decidir

**Contexto.** ADR-117 §2 manda la vista «Temporada» como portada del Planner, con horizonte de 12 semanas desde hoy y
la nav abriendo siempre en ella. Al construirla (rama `claude/dash-planner`) salieron decisiones que la propuesta no
cerraba.

**Decisión.**
1. **El motor sale de la página.** Conflictos, giras deducidas, censo y cola de decisiones viven en
   `$lib/planner-engine.svelte.ts` con la ventana como entrada (el mes, o la temporada). Mismo comportamiento: los E2E
   del Planner dan los mismos verdes y rojos con el código anterior y el nuevo contra la misma base.
2. **La vista se resuelve solo por la URL.** `?view=` explícito gana; todo lo demás abre `overview`. Se quitan la vista
   recordada en `localStorage` y el defecto por ancho (supera ADR-078 §10 en esa parte). Una URL sin `view` que llega
   estando ya en el Planner (la nav) también vuelve a la Temporada.
3. **La tira empieza el lunes de esta semana.** Los días ya pasados de la primera fila se dibujan atenuados y no
   cuentan: el censo va de hoy al domingo de la fila 12.
4. **Un choque «posible» (sin datos de equipo) no es un choque** en la portada: no lleva punto rojo, no se lista en
   «Choques» ni cuenta en las cifras. Sigue en la cola de «Por decidir» cuando son dos opciones.
5. **«¿Viaje?» se deduce comparando la ciudad de la función con `workspace.city`**, y se da por cubierto si cae en una
   gira deducida o hay un `travel_day` del mismo proyecto a un día o menos. Va en voz de inferencia (`.guess`, borde
   punteado) y nunca cuenta como «sin cerrar». Sin ciudad del espacio no se deduce nada.
6. **El feed de funciones de la temporada pertenece a la familia `calendar-performances`**, para que confirmar una
   opción desde la portada actualice la tira con el mismo optimista e invalidate que el cajón.
7. **Sin flechas ni «Ahora» en la Temporada**: es un horizonte desde hoy, no una ventana que se mueve. El teclado sigue
   el orden de las palabras: `1` es la Temporada.

**Re-evaluar cuando** haya coordenadas en `place`/`venue` (el viaje deja de ser deducido) o cuando Marco la use una
temporada real de difusión (umbral de huecos, 8 semanas de «sin cerrar»).

## [2026-10-17] ADR-121 · Desk como dashboard: lo que el código obligó a decidir

**Contexto.** Carril `claude/dash-desk`: la propuesta A de Desk (ADR-117) sin migración, con lo que dejaron en `main`
Conversations, Planner y Cuentas. Cuatro bandas: lo siguiente, te espera, ha cambiado, la temporada.

**Decisión.**
1. **Una verdad de «lo siguiente», dos dibujos.** Los feeds del pulse salen del rail a `$lib/pulse-feeds.svelte.ts`
   (mismas claves: `pulse-performances`, `pulse-dates`, equipo, disponibilidad) y la banda 1 es `computePulse` con el
   `Slip` de siempre (ADR-095 § 0). No sigue el ámbito, como el rail (ADR-096 § 5). Lo de después va en una línea si
   cae a dos días o menos de lo primero. Si lo siguiente está a más de 14 días, la banda dice «nada en las próximas dos
   semanas». «Quién va» no entra en esta versión: `WhoGoes` es un editor con selector de personas, no una línea de
   tarjeta; queda el «voy · no voy» del rail.
2. **«Te espera»** es `rankWaiting` en `$lib/desk-feed`: tramos vencido, hoy y el resto de la semana; detrás, los
   «voy · no voy» de 14 días (`goingAsks`: filas que te cuentan por inferencia y nadie ha contestado; la de la banda 1
   no se repite). Dentro de un tramo: dinero, llamada, voy, tarea, propuesta. Máximo 7. Lo de «cuando sea» y lo de
   más allá de la semana se queda en «Ver todo», que **sustituye** la lista corta por la lista por días (nunca las dos:
   una tarea dibujada dos veces son dos casillas con un nombre). Calma deja vencido y hoy.
3. **La agenda sale del Desk entera**, también el banner de función del día: `desk-feed` pierde funciones y fechas; la
   función de hoy solo sirve ya para el «revivir» de días tranquilos (`showToday`).
4. **Vencido** es `invoiceAging(...).state === 'past-expected'` (ADR-117 § 4) sobre facturas emitidas con algo por
   cobrar; los plazos observados del pagador se aprenden de las facturas del mismo ámbito, como en Cuentas. La fila
   enseña lo que falta por cobrar (no el total) y abre `/h/books#bolo-<id>`. Las facturas y los bolos se leen con las
   claves y URLs de Cuentas (`['invoices', …]`, `['money-bolos', …]`): una caché.
5. **«Ha cambiado» desde la última visita**, guardada en `localStorage` (`hour.desk.last-visit`) al salir del Desk o
   al ocultar la pestaña, no al entrar: recargar no borra lo que aún no has mirado. Sin visita, una semana atrás. Tres
   fuentes: hilos con nuevos cuyo último mensaje es posterior (`/api/threads`), salas cuyo último correo es suyo y
   posterior (las filas «caliente» del overview de Conversations con turno nuestro; el overview da las 6 más recientes)
   y el último envío mientras tiene 14 días o menos, se haya visto o no (sus respuestas siguen llegando). Máximo 5, la
   más nueva primero. Sin nada, la banda no se dibuja. Cobros y cambios de estado fuera: no hay registro de cambios de
   bolos ni de pagos que leer.
6. **Las puertas dicen la cifra de su lente.** Planner: confirmadas y en hold en la ventana de su portada
   (`seasonWindow`, 12 semanas desde hoy, ADR-120) y días de viaje; sin choques, que piden equipo y disponibilidad y el
   motor del Planner. Conversations: holds de la temporada, vivas y «te toca» del overview. Cuentas: «por cobrar» y
   «vencido» de `moneyPosition`, en EUR si lo hay; solo con `read:money` explícito.
7. **Una banda es una sección y no una página:** `section` de primer nivel lleva padding y gap en la capa `defaults`;
   las bandas lo anulan.

**Re-evaluar cuando** Marco lo use con datos reales (el umbral de 14 días, los 7 de «te espera», si la banda 1 repite
demasiado al rail en escritorio) o cuando exista la RPC `conversation_overview` (ADR-118), que haría barata la
lectura que la banda 3 y la puerta de Conversations hacen en cada visita.

## [2026-10-18] ADR-122 · Revisión del Planner: soltar va a la ficha, una fecha de varios días ocupa sus días, fuera el «Next» de la cabecera

**Contexto.** Tres revisiones del Planner (uso real, diseño, móvil y accesibilidad) del 2026-10-18, en
`build/coordination/review-planner/`. Marco tomó tres decisiones de producto; el carril `claude/planner-fixes` las
construyó junto con los arreglos y el código obligó a cerrar algunas más.

**Decisión (Marco).**
1. **«Soltado» sale de la fila de la Agenda.** Era el nombre de un estado puesto en un botón que cancelaba una
   función firme de un clic. Cancelar una función se hace en su ficha, desde el estado, y pide confirmación; la
   función cancelada queda en el calendario como memoria y se recupera cambiando el estado.
2. **Una fecha (`date`) cuyo `ends_at` cae en otro día ocupa todos sus días**: en `occupiedDays` (cifras y
   huecos), en las colocaciones de `Slip` (mes, agenda, día, tablero) y en la Temporada, igual que una función de
   varios días. Matiza ADR-084 §1: allí `ends_at` era la hora de fin dentro del día; una fila puede ahora durar
   días, y el bloque por serie sigue siendo la forma de proponer días con estados distintos.
3. **Fuera el «Next» de la cabecera del Planner.** Lo dice el rail (ADR-096); dos «next» con dos reglas en una
   pantalla se leían como un error.

**Decisión (lo que el código obligó a decidir).**
4. **Cuándo una fecha dura días:** si es de día entero y su último día (`ends_at`, que el diálogo guarda como
   `día T00:00Z`) es posterior al primero, o si es con hora, acaba otro día y dura 24 horas o más. Una noche que
   pasa de las 0h no es un segundo día. Un viaje no se expande: sus días son sus tramos (ADR-089), y copiar una
   ida emparejaría la gira consigo misma.
5. **Cómo se dibuja:** la página expande cada fecha de varios días en una fila por día al entrar
   (`expandDateSpans`), con ids `id#día` y una serie común (la suya o `span:id`), que el mes ya dibuja como banda.
   Todo lo que habla con el servidor pasa por `spanSourceId`. `GET /api/dates?spans=1` devuelve también las filas
   que empezaron antes de la ventana y siguen en ella; solo lo piden los feeds del Planner.
6. **Una propuesta es una opción en papel:** la Temporada la dibuja con la voz de opción y las cifras de opciones
   cuentan `hold` y `proposed`, como ya hacían la semana de la Agenda y el Tablero.
7. **El punto rojo de la Temporada es lo que cuenta «Choques» y nada más.** Un día con una decisión lleva su
   propia marca (anillo, «por decidir»). La frase de una decisión tiene un solo escritor (`DecisionBand`).
8. **El plazo de una opción:** día de la semana solo dentro de los seis días siguientes; más lejos, la fecha;
   vencido, «venció hace N días». En la línea de estado de una ficha estrecha, «venció 30 sept».
9. **La Temporada dibuja con `Slip`** en una colocación `compact` (monograma y lugar, una línea): una carta, N
   colocaciones (ADR-095 §0). Se fue su copia propia de firme, opción y ausencia.
10. **Una gira es todo el tramo entre ida y vuelta**, días con bolo incluidos, para la marca de la Temporada,
    «Fuera» y el «¿viaje?» (`tourTrips`). Las bandas de gira del mes siguen guardando solo las noches sin nada propio.
11. **Una sola tira de cifras:** la Temporada cuenta en la línea de ventana de la cabecera, con el estilo y las
    palabras del Mes («confirmados»). Las noches libres cuentan desde hoy y descuentan gira y cierres firmes de la
    compañía, en todas las vistas y en la semana de la Agenda. Sin datos (cargando o error), raya.
12. **La cabecera es mueble:** sus dos líneas se dibujan siempre (vacías si no hay nada que decir) y el hueco de
    las flechas se guarda, invisible e inerte, en la Temporada, para que las pestañas no se muevan entre vistas.
13. **Cambiar de vista añade entrada al historial** (`pushState` con el `search` como estado; dentro del Día, las
    flechas siguen reemplazando).
14. **En la Temporada se raya solo el cierre de la compañía**, y más tenue si es provisional; la ausencia de una
    persona va en «Fuera» y, si cuesta un bolo, en «Choques». Una ausencia provisional pregunta («¿fuera?»).

**Re-evaluar cuando** Marco lo use con datos reales: el umbral de 24 h para una fecha con hora, si el anillo de
decisión se lee junto al punto rojo, y si el Tablero en el móvil necesita más que estrechar los nombres.

## [2026-10-18] ADR-123 · Revisión del Planner, segunda tanda: el resto de uso, diseño, móvil y accesibilidad

**Contexto.** Marco pidió todo lo recomendado en los tres informes de `build/coordination/review-planner/`, no solo
lo grave (encargo del coordinador, 2026-10-18). Sigue a ADR-122.

**Decisión.**
1. **El título de un horizonte es su horizonte** (ADR-095 §9): la Temporada se titula «18 oct → 3 ene», la Agenda y
   el Tablero «Desde 18 oct». Ninguno se titula con un mes en el que no acaba.
2. **La Temporada no dibuja lo cancelado**: es un horizonte hacia delante. El Mes lo sigue guardando como memoria
   («soltado», tachado). Decidido ahora por escrito (diseño M1).
3. **La marca de proyecto no es un botón dentro de una carta que ya lo es** (accesibilidad, control anidado). El
   monograma se edita desde su proyecto o desde una carta que no es enlace.
4. **El grano es material de papel**: una carta sin papel (`ground: 'bare'`, el rail, el Desk) dice la duda con sus
   palabras y no lleva grano.
5. **Un token de objetivo táctil**, `--touch-target`: 0 con ratón, 44 px con puntero grueso, aplicado con relleno a
   los controles que lo piden (botones, cabecera del Planner, ámbito, puertas de lente, la nota de la Agenda).
6. **Hoy es un token** (`--today-ink`, `--today-weight`, `--today-wash`): tinta y peso en todas las rejillas; el
   lavado donde hay celda, salvo el Tablero (decisión de Marco, sin lavado).
7. **La línea de reparto tiene casa** (`styles/cast.css`): la dicen el Día y la Agenda.
8. **Una ausencia en la Agenda se dice una vez por tramo**, en su primer día visible; el carril lateral la lleva.
9. **El Mes deja de declararse `grid`**; dentro de los días de una vista, las flechas no mueven la ventana. La tira
   de la Temporada es una sola parada de tabulación con flechas dentro.
10. **Lo que no se hace, y por qué:** el país en el Mes y la Temporada sigue fuera (decisión escrita en `Slip`: la
    celda no da el ancho); el Tablero no lleva señal de «hay más» en su borde derecho (ley del Tablero: sin
    degradados); el umbral de distancia del «¿viaje?» espera a que haya coordenadas (ADR-120 §5).

**Re-evaluar cuando** Marco lo use en el teléfono: si 44 px hace la cabecera demasiado alta, el token baja a 24 px
(el mínimo AA) sin tocar ningún componente.

## [2026-10-18] ADR-124 · El directorio pide Converses y hereda la privacidad; una compartida la vuelve privada quien la creó

**Contexto.** Revisión de permisos de Conversations del 2026-10-18 (`build/coordination/review-conversations/permisos.md`,
hallazgos 1 y 2). `workspace_person` y `workspace_organization` se leían con `is_workspace_internal_member` (matriz RBAC
del 2026-07-20, anterior a las privadas): cualquier miembro recibía el directorio de salas y contactos, con emails,
también los de una conversación privada ajena, y un performer sin Converses la cartera entera de la compañía. Y
`guard_conversation_private` dejaba a cualquiera que edita Converses volver privada una conversación compartida, que
desaparecía para todos sin que nadie pudiera recuperarla (ADR-100). Marco decide (2026-10-18) cerrar el directorio con
el permiso de conversaciones y herencia de privacidad. Migraciones `20261018100000_directory_privacy`,
`20261018110000_conversation_private_guard` y `20261018120000_mailout_select_readable` (rollback en
`build/runbooks/rollback-20261018-*.sql`, probados ida y vuelta en local); no aplicadas en producción.

**Decisión.**
1. **Dos clases de dossier.** Es **del equipo** si está enlazado a una membresía aceptada (`user_profile.person_id`,
   ADR-107), a una invitación viva, o está en el reparto, el equipo técnico, un cambio de reparto, una disponibilidad
   o un compromiso; o si no es contacto de ninguna conversación (el alta sin conversación de ADR-107). Lo del equipo
   lo ve cualquier miembro interno, como antes: el reparto, «quién va», la hoja de ruta y la ficha de persona no se
   rompen para quien no lleva la difusión. El resto es **directorio**: lo ve quien tiene Converses (ver) en algún
   proyecto vivo del espacio, o el admin.
2. **Herencia de privacidad.** Un contacto que solo es contacto de conversaciones privadas de otra persona no lo ve
   nadie más, tampoco el admin (ADR-100: la privada no la ve nadie más). Una sala, igual: se oculta si todas sus
   referencias (conversaciones con ella y dossiers de ella) son privadas ajenas y no paga ninguna factura. Lo del equipo
   gana: un actor del reparto que además es contacto de una privada ajena se sigue viendo.
3. **Una conversación borrada sigue contando.** Borrar una privada no destapa su contacto ni su sala; un contacto de
   una compartida borrada sigue siendo del directorio.
4. **Las salas que no son directorio:** la organización de un dossier del equipo (la hoja de ruta nombra la empresa de
   un técnico) y la pagadora de una factura que quien llama lee (Diners), aunque no tenga Converses.
5. **La regla vive en la política**, por fila, en funciones `SECURITY DEFINER` que solo preguntan por quien llama
   (`private.workspace_person_readable_by_caller`, `private.workspace_organization_readable_by_caller`). Las RPC que ya
   leían el directorio por su cuenta (`mailout_preview`, `list_money_payer_organizations`, `thread_feed`, la creación
   de conversaciones) no cambian. Coste medido en local (178 conversaciones con sala y contacto embebidos): de ~75 a
   ~92 ms. Si una compañía llega a miles de contactos, el siguiente paso es una RPC del directorio con prefiltro, como
   ADR-116.
6. **Volver privada una compartida: solo quien la creó o el admin**, siempre para sí mismos. Revivir una borrada no
   cuenta (renace con el valor del espacio, ADR-100). Desmarcar sigue siendo solo de quien la marcó.
7. **Pantalla.** `conversation_access()` dice si quien llama lee o edita conversaciones en algún proyecto
   (`GET /api/conversations/access`, como `/api/money/access`). Sin `read`, la lente sale del selector y dice que no
   hay acceso; sin `edit`, no ofrece «Añadir», «Seleccionar», importar, «escribir a estas» ni el menú de estado, y no
   pide `/api/organizations`. La ficha enseña el interruptor de privada solo a quien puede usarlo (`can_set_private`) y
   pide confirmación al marcar.
8. **Un envío lo lee quien lo creó, o quien lee conversaciones del proyecto si el envío aún no tiene destinatarios o
   tiene al menos uno que puede leer** (hallazgo 3). Su asunto y su cuerpo son texto libre y pueden nombrar la sala de
   una privada ajena; un borrador vacío no nombra a nadie y sigue a la vista del equipo. «Último envío» del dashboard
   mira los cuatro más recientes y salta los que no tienen ningún destinatario legible.

**Fuera.** `person` (la identidad global) sigue con `can_see_person`: la de un contacto es anónima (ADR-107), pero la
regla no hereda la privacidad. La puerta de Conversations del Desk, que sigue apareciendo sin Converses, la lleva el
carril de Desk.

## [2026-10-18] ADR-125 · Cuentas: a qué se ata un cobro y en qué base cuentan las cifras

**Contexto.** Revisión de Cuentas del 2026-10-18 (uso, diseño, cifras y permisos; `build/coordination/review-books/`,
fuera de git): las cifras no cuadraban entre Cuentas, Documentos y Desk. El cobro desde Cuentas iba siempre al bolo y
nunca a la factura, el diálogo proponía el caché sin impuestos, y la base de «vendido» y «cobrado» no era la misma.
Marco (2026-10-18) decidió los dos primeros puntos; el resto lo decide el carril `claude/books-fixes` por lo que
recomendaron los informes, y Marco pidió aplicar todo lo recomendado. Una migración, solo para las funciones
canceladas (§ 12).

**Decisión.**
1. **Un cobro va contra la factura emitida del bolo si la hay** (Marco). Así la factura pasa a cobrada, la pauta
   observada del pagador aprende y Documentos, Desk y Cuentas ven el mismo pago. Sin documento emitido va contra el
   bolo, como hasta ahora. El diálogo propone lo que le falta a esa factura **con impuestos** y pone de pagador el de
   la factura, no la sala (`paymentProposal` en `$lib/money`). `list_money_bolos.collected` ya sumaba los pagos de las
   facturas del bolo: no hace falta tocar la RPC.
2. **Un documento de un trato sin confirmar no cuenta en «Por cobrar»** (Marco), proforma o factura, hasta que el trato
   se confirma (`boloMoney.owed` exige `isContracted`). Desk lo deja fuera de «te espera» por la misma regla.
3. **La cifra «Temporada» mide en una base:** el total de la factura emitida o cobrada donde la hay, el caché donde aún
   no. Un bolo cobrado entero es el 100 %, nunca el 121 % de su caché.
4. **Un borrador no es una factura.** Una función hecha con solo un borrador sigue «por facturar» y pide «Emitir»; un
   bolo futuro con borrador sigue en «Lo que entra» como contratado.
5. **Una factura sin ninguna fecha** (ni esperada, ni vencimiento, ni pauta del pagador) se espera a 60 días de la
   emisión (`DEFAULT_TERMS_DAYS`), con su voz: puede vencer.
6. **Dos documentos vivos en un bolo:** cada uno resta solo sus pagos. La RPC sigue sin impedir el segundo; impedirlo
   sería una migración, y la pantalla no ofrece hacer otro mientras hay uno vivo.
7. **Hoy es el día del reloj local**, no el de UTC.
8. **Los pagos de facturas canceladas siguen contando en lo cobrado:** el dinero entró. Decidido a propósito.
9. Un vencido con conversación se reclama desde la fila (abre la conversación); «Registrar pago» queda en la ficha.
10. Un formateador de dinero por idioma, con miles siempre, para Cuentas y Desk (`fmtMoney`, `fmtCurrency`).
11. **Una temporada se escribe «26-27»** en toda la app, como ya hacían Desk, Conversations y los nombres de línea.
12. **Las funciones canceladas no cuentan** para la fecha de un bolo ni para su número de funciones
    (`20261018130000_money_bolos_live_functions`, rollback en `build/runbooks/`): la primera función viva decide la
    temporada y el «por facturar». Un bolo con todas canceladas guarda su primera fecha. Migración sin aplicar en
    producción: va por su gate.
13. El selector de lentes guarda el sitio de Cuentas sin nombre mientras pregunta el acceso, y solo la enseña con un sí.

**Queda fuera.** Los pagos que ya se registraron contra el bolo de un bolo con factura siguen fuera de la factura:
Cuentas los cuenta, Documentos y Desk no. Reanclarlos es una migración de datos sobre producción, que pide su gate
(`_notes/tasks-archive.md § 34`) y una consulta antes para saber si hay alguno. Quedan para decisión de diseño: una
sola insignia de estado para las cuatro lentes y cuál de las dos cabeceras de bloque manda (cursiva o eyebrow).

**Re-evaluar cuando** Marco cobre una temporada real con esto (los 60 días por defecto, si «Reclamar» es la acción
que quiere en la fila) o cuando el modelo de facturación admita varias facturas por bolo a propósito.

## [2026-10-18] ADR-126 · Revisión de Conversations: el turno, «se enfría» en dos grupos y decidir desde la ficha

**Contexto.** Revisión de Conversations del 2026-10-18 (uso, diseño y móvil y accesibilidad;
`build/coordination/review-conversations/`, fuera de git). Marco pidió aplicar todo lo recomendado. El hallazgo 3 de
permisos («Último envío» con destinatarios ilegibles) ya lo cerró ADR-124 § 8. Carril `claude/conv-fixes`. Dos
migraciones aditivas, sin aplicar en producción: `20261018140000_conversation_reply_settled` y
`20261018150000_mail_ingest_auto` (rollback en `build/runbooks/rollback-20261018-*.sql`, probados ida y vuelta en
local). **El Worker de esta rama lee `conversation.reply_settled_at`: las dos migraciones van antes del deploy.**

**Decisión.**
1. **«Te toca» (enmienda ADR-118 § 3).** Una confirmada no tiene turno por correo: su último correo suele ser
   «perfecto, quedamos así»; lo que quede pendiente se apunta como seguimiento. Una respuesta se puede marcar «No pide
   respuesta» (fila del bloque y ficha): `conversation.reply_settled_at` guarda el instante de esa respuesta, no
   «ahora», y el turno vuelve a ser nuestro solo con una posterior. Las respuestas van **la más reciente arriba**; la
   espera larga la marca «tarde». Desk lee la misma cifra (`due.count`).
2. **«Sin respuesta» de la temporada** no cuenta los estados que ya son una respuesta: en conversación, hold,
   confirmada, rechazada, recurrente.
3. **Una respuesta automática no es una respuesta.** La sincronización del correo marca `metadata.auto` cuando llega
   con `Auto-Submitted` (distinto de `no`), `X-Autoreply`, `X-Autorespond` o `Precedence: auto_reply`; el turno,
   «caliente» y las respuestas de un envío la saltan. Lo ya sincronizado no lleva la marca.
4. **El estado de la lista va en la URL** (`?estado=`). El enlace de un bloque lleva solo su filtro, así que lo limpia;
   un tramo de la temporada lleva los dos y su chip los nombra («Hold · esta temporada»).
5. **La ficha decide:** estado, siguiente paso y turno en el lateral, con los mismos componentes que la lista
   (`ConversationStatusMenu`, `NextActionDialog`). `GET /api/conversations/:id` trae `last_turn`.
6. **Días de calendario** también en «hace N días» (`relativeContactDate`): un correo de ayer a las 16:00 es «ayer»
   a las 06:40. Una sola escala («hace 6 semanas») para todos los «cuánto» de la lente.
7. **Seguimientos con sitio:** «Te toca» guarda dos filas a los seguimientos vencidos (en el móvil, una).
8. **«Se enfría» en dos grupos (enmienda ADR-117 § 5 y ADR-118 § 4 y 8):** *paradas* (en conversación, hold: una a
   una, sin envío en bloque) y *sin respuesta al envío* (contactada, recurrente: segunda ronda). «Escribir a estas»
   marca solo la segunda ronda y hay un botón por proyecto cuando hay varios; la barra de selección ofrece
   «Quedarse con…» un proyecto. Un seguimiento vencido es tuyo y no se enfría. Una conversación abierta **sin
   ninguna fecha** (sin evento, sin sello de contacto, sin seguimiento) no se enfría ni te toca: no sabemos cuándo se
   habló. Se cuenta aparte, en una línea del dashboard («151 sin fecha de contacto») que filtra la lista
   (`?temp=sin-fecha`); en `muk-cia` son 151 de 152 (comprobado por el coordinador en producción). Filtros
   `?temp=ronda`, `?temp=parada` y `?temp=sin-fecha`.
9. **Las cifras del último envío llevan a alguien:** respuestas y rebotes filtran la lista
   (`?envio=<id>&r=respuestas|rebotes`), con la misma regla que la cifra. Una sola voz y un solo vocabulario para las
   cifras de un envío en el bloque y en su pantalla (`MailoutFigures`); el bloque dice «simulado» mientras lo sea.
10. **Lo visual sin decisión nueva:** los títulos de bloque de Conversations consumen la cabecera compartida
    (`.block-head` + `.eyebrow--sub`), como Cuentas; un fallo de lectura usa `.load-fail` de `base.css` (Desk y Cuentas
    siguen con su copia hasta la pasada de coherencia); el tono de cada estado vive en `base.css` (`--status`) para
    pastillas y barra; en oscuro los fondos de estado mezclan en `oklab`; tokens nuevos `--control-size-m` (barras de
    filtros) y `--stat-lead` / `--stat-inline` (cifras de dashboard).
11. **Accesibilidad:** el DOM del dashboard es el orden que se ve (sin `order` en el móvil): primero lo que pide
    acción (te toca, caliente, del equipo), después el estado (temporada, se enfría, envío). La barra de la temporada es
    un dibujo y la leyenda su control. Tras filtrar, el foco va al título de la lista. Un toast puede llevar una acción
    («Deshacer»).

**Fuera, y por qué.** Desk sigue con su banda de envío y su error propios: los lleva el carril de Desk (componente y
clase ya disponibles). La unificación de cabeceras de bloque de los cuatro dashboards (cursiva o eyebrow) es de la
pasada de coherencia. El asunto de un envío con campos (`Propuesta para {sala}`) se enseña tal cual: es la plantilla.
Que Safari con VoiceOver pierda la semántica de tabla en las tarjetas es una suposición del informe, sin WebKit aquí.

**Re-evaluar cuando** Marco lleve una temporada de difusión con esto: si «No pide respuesta» se usa poco (y conviene
inferirlo), si la confirmada debe volver a tener turno, y qué hacer con las «sin fecha de contacto» de `muk-cia`
(fecharlas en bloque o dejarlas aparte).

## [2026-10-18] ADR-127 · Revisión de Desk: lo que te contesta se queda hasta que respondes, la víspera es el día de la función y «Ha cambiado» no calla

**Contexto.** Revisión de Desk del 2026-10-18 (uso, diseño y móvil y accesibilidad; `build/coordination/review-desk/`,
fuera de git). Marco pidió aplicar todo lo recomendado, y validó en el Drop que «Ha cambiado» no desaparezca vacía y
diga si falla, y que la puerta de Conversations no salga a quien no tiene acceso (ADR-124). Carril `claude/desk-fixes`,
sobre `claude/conv-fixes` (reutiliza `MailoutFigures`, `.load-fail` y el toast con acción). Sin migración.

**Decisión.**
1. **Una sala que te contesta espera en «Te espera» hasta que respondes.** Las filas «te toca» del overview de
   Conversations con motivo `reply` (ADR-126 § 1) entran en el tramo de hoy, la más reciente arriba, con su «cuándo» en
   «ayer», «hace 3 días»; abren la conversación y sustituyen su llamada de próxima acción. «Ha cambiado» no repite una
   respuesta que ya está en «Te espera». Límite: el overview da las 5 primeras de «te toca»; con más, el resto se ve en
   la cifra de la puerta y en la lente.
2. **La víspera es el día de la función** (enmienda ADR-121 § 1). Si lo siguiente y lo de después caen el mismo día y
   lo segundo es una función, la tarjeta es la función (horas, hoja de ruta) y el viaje va encima, en una línea «Antes».
   La línea de antes o después dice qué es y si es firme con la voz del `Slip` («VIAJE a Girona · desde Barcelona»,
   «FUNCIÓN?» en cursiva para un hold). Lo siguiente a más de 14 días ya no es «nada»: la banda dice cuál y dónde.
3. **Vencido es solo lo que tenía vencimiento.** Una tarea con solo «desde» que ya ha aflorado es de hoy, sin fecha;
   una tarea dentro de su aviso entra en la semana con «vence 25 oct». Las propuestas de Hour (revivir, IA) no suman al
   título ni llevan fecha. Mientras carga o si falla, el título pinta una raya (ADR-096 § 6).
4. **«Ha cambiado» no desaparece** (enmienda ADR-121 § 5): sin nada, una línea («Nada nuevo desde tu última visita,
   hace 3 h»; sin visita guardada, «en la última semana»); si una fuente falla, lo dice. Un envío sin destinatarios no
   es novedad; el que lo es enseña las cifras de la lente (`MailoutFigures`) y abre el envío. Un hilo de bolo se llama
   «hilo del bolo».
   > **Amended by ADR-145 (2026-10-24), solo en § 4.** Sin nada, «Ha cambiado» no se pinta; con «Te espera» también
   > a cero, Hoy dice «Todo al día.» una vez. Si una fuente falla, se pinta y lo dice, como aquí.
5. **«Ver todo» no pierde nada** (enmienda ADR-121 § 2): los «¿vas?» viven en su día en la lista por días, el botón no
   lleva cifra (la única es «7 de 16») y «Más adelante» se despliega en sitio en vez de abrir una Agenda que no tiene
   tareas ni llamadas. En calma no se ofrece «Ver todo».
   > **Amended by ADR-147 y ADR-148 (2026-10-30), solo en § 2 y § 5.** No hay «¿vas?» en «Te espera» ni en la lista
   > por días (ADR-147). El viaje de la víspera ya no va encima de la tarjeta: es una línea «Antes» dentro de ella
   > (ADR-148).
6. **Una llamada abre la conversación**, no la ficha de la persona.
7. **Las puertas hablan como su lente** (enmienda ADR-121 § 6). Sin rótulo común de temporada: cada puerta lleva su
   ventana en su eyebrow (Planificador «próximas 12 semanas», Conversaciones «Temporada 26-27»). Planificador:
   «funciones confirmadas · N por decidir · N días de viaje». Conversaciones: «conversaciones en hold · N vivas · te
   toca en N»; «vivas» es un campo nuevo del overview (`live`, sin rechazadas ni en pausa; `total` sigue igual para la
   lente); «te toca» sin rojo y sin «en 0». Sin `read` en conversaciones la puerta no existe y el Desk no pide el
   overview (el flag de `LensSwitcher`).
8. **Quitar una tarea** quita la fila al momento y da un toast con «Deshacer»; el DELETE sale a los 5 s, o al salir del
   Desk. En táctil la × se ve siempre y tiene 44 px.
9. **Sistema visual.** `Slip` gana un eje `size` (`s`/`l`) en vez de reescalarse desde fuera; la cifra de las puertas
   baja a `--stat-lead`. Lo propuesto (tarjeta, «¿vas?», propuestas) usa tokens semánticos nuevos `--suggest-ink`,
   `--suggest-edge`, `--suggest-wash` sobre `--info`, nunca un acento de identidad. Un solo esqueleto, `.ghost-line` en
   `base.css` (el de Conversations, que pasa a consumirlo); fallos con `.load-fail`; botones con `btn--outline`. «Te
   espera» y las puertas alinean sus columnas con `subgrid`.
10. **Accesibilidad.** En el móvil el DOM es el orden que se ve (1, 2, 4, 3, sin `order`). El selector de lentes es un
    `nav` con enlaces y `aria-current`, no pestañas. `--text-xs` no baja de 11 px con puntero táctil. «Ver todo» deja el
    foco en la cabecera de su banda; las bandas se llaman solo por su nombre; el nombre de una tarea es la etiqueta de
    su casilla; «voy · no voy» es el mismo botón en tarjeta y fila, con el sujeto en su nombre accesible; el botón de
    calma se llama «calma» con `aria-keyshortcuts`. Escape cierra el compositor. Una palabra, «tarea», en botón,
    compositor y grupo.

**Fuera, y por qué.** La cabecera de bloque común de los cuatro dashboards (diseño M4, también el tracking escrito a
mano) es de la pasada de coherencia. Que la banda 1 repita al rail en escritorio (uso #14) es decisión de Marco; con el
punto 2 la tarjeta ya dice más que el rail la víspera de una función. Aceptar una propuesta de IA sigue sin persistir
(hueco conocido de ADR-069). La caja de ámbito ya va en una línea en el teléfono (carril del Planner, 18-10); el resto del cromo es del
shell.

**Re-evaluar cuando** Marco use el Desk una temporada de gira: si las respuestas en «Te espera» deben llevar «tarde»
como en Conversations, si 5 filas de «te toca» bastan, y si los 5 s de «Deshacer» son pocos.

## [2026-10-18] ADR-128 · Vocabulario: palabras de oficio, neutras donde existan y un ajuste por espacio para el resto

**Contexto.** Marco quiere alejar el vocabulario de Hour del de un CRM. Dos agentes (teatro y música en directo)
propusieron alternativas en castellano, catalán, francés e inglés, contrastadas con fuentes:
`build/coordination/wording/teatro.md` (§ 15) y `musica.md` (§ 32), fuera de git. Teatro y música piden palabras
distintas para unas pocas cosas.

**Decisión (Marco, 2026-10-18, opción b).**
1. **Neutras donde existan**, iguales para todos: Bolo, Temporada, Hoja de ruta, Opción (ES y CA; FR *option*; EN
   *hold*, con *pencil* como variante británica si hace falta), y fuera la temperatura y el turno de CRM: «caliente»,
   «se enfría», «te toca», «rechazada», «hacer seguimiento» pasan a palabras de oficio («sin noticias», «volver a
   escribir», «no esta vez»…), con la elección exacta por idioma tomada de los dos informes.
2. **Un ajuste por espacio, el oficio**, que cambia unas pocas etiquetas. Empieza con dos: **escena** (teatro, danza,
   circo, títeres, calle; por defecto) y **música en directo**. Lo cambia un admin en Ajustes. Añadir un tercero
   (comedia, por ejemplo) es añadir datos, no reescribir.
3. Lo que cambia con el oficio: el nombre de la lente de venta (escena: Difusión / Difusió / Diffusion / Booking;
   música: Contratación / Contractació / Booking / Booking), la unidad que se actúa (Función / Concierto…), quién
   actúa (Reparto / Formación…), el horario del día (Plan de trabajo / Escaleta…), quién compra (Programador /
   Promotor…). La entidad por dentro no cambia de nombre (`conversation`, `performance`, `bolo`).
4. **Errores que se corrigen elijas lo que elijas:** FR «cachet» es el salario del artista (lo que paga la sala es el
   *prix de cession*); CA «caixet»; ES «Load-in»; FR tutea («à toi / à eux») en una app que trata de *vous*;
   «hold» y «opción» mezclados.
5. Marco ve la lista final por oficio e idioma antes de desplegar.

## [2026-10-18] ADR-129 · El oficio por espacio: lo que el código obligó a decidir al aplicar ADR-128

**Contexto.** ADR-128 pide un ajuste por espacio (escena o música en directo) que cambie unas pocas etiquetas, y
palabras de oficio neutras para el resto. Al construirlo salieron decisiones que el ADR no tomaba.

**Decisión.**
1. **Dónde vive.** Columna `workspace.trade` (`stage` | `music`, `NOT NULL DEFAULT 'stage'`, CHECK), no una clave de
   `settings`: es un dato del espacio que la app lee siempre, como `domain`. Se escribe por `update_workspace`
   (owner/admin; `''` vuelve a `stage`) y entra en el grant de UPDATE por columnas. Migración
   `20261018160000_workspace_trade`, aditiva; los espacios con `domain = 'music'` nacen en `music`. Rollback en
   `build/runbooks/rollback-20261018-workspace-trade.sql`.
2. **No sustituye a la disciplina.** `domain` (teatro, danza, circo, música…) sigue siendo lo que la portada dice del
   espacio; su ayuda ya no promete «definir el vocabulario». El oficio es más grueso (danza, circo y teatro hablan
   igual) y se elige aparte, en Ajustes → Idioma y oficio. Lo cambia un admin; los demás lo ven.
3. **Cómo habla `t()`.** El diccionario lleva la palabra de escena en la clave y la de música en `clave@music`, al
   lado. `t()` busca la variante del oficio en contexto y, si no la hay, la clave. Escena es la base, no una variante:
   un oficio nuevo (comedia) hereda escena y solo escribe lo que cambia. Añadir uno es ampliar el CHECK, la lista
   `TRADES` y escribir sus variantes. El test de claves exige que una variante nombre un oficio conocido y una clave
   existente, y que conserve sus `{marcas}`.
4. **El oficio en contexto es el de la pantalla.** El shell lo fija con los espacios que se ven: el de la URL, o los
   de lo que está fijado en el ámbito, o todos si el ámbito está vacío. Si no coinciden, escena. Es una runa: al pasar
   de un espacio de música a uno de escena, las etiquetas ya pintadas cambian.
5. **Qué cambia con el oficio** (ADR-128 § 3), con las palabras de los dos informes: la lente de venta (Difusión /
   Difusió / Diffusion / Booking frente a Contratación / Contractació / Booking / Booking), la función (función,
   funció, représentation, performance frente a concierto, concert, concert, show), quién actúa (reparto,
   repartiment, distribution, cast frente a formación, formació, musiciens, band), el horario del día (plan de
   trabajo, pla de treball, planning de la journée, day schedule frente a escaleta, escaleta, y FR y EN iguales en los
   dos, porque ninguno de los informes da «conducteur» ni «running order» para el horario de un día) y quién compra
   (programador frente a promotor; FR organisateur, EN promoter).
6. **Neutras elegidas donde los informes no coinciden.** «Caliente» pasa a **Se mueve** (Es mou, Ça bouge, Moving):
   Hour mide si hubo movimiento reciente, no el interés, y «con interés» afirmaría lo que no sabe. «Te toca» pasa a la
   respuesta: **Esperan respuesta** como bloque, columna **Respuesta** con «debemos respuesta» y «esperamos
   respuesta» (los dos informes lo proponen entre sus opciones; la palabra «turno» desaparece). «Rechazado» pasa a
   **No esta vez** (FR *Pas cette fois*, que no dice «saison», que es de teatro; EN *Passed*). «En pausa» pasa a
   **Aparcado**, «Habitual» a **De la casa** (EN *Regular*, FR *Fidèle*), «En conversación» a **Hablando**.
   «Contactado» se queda: teatro propone «dossier enviado» y música «propuesto», ninguna vale para los dos y
   «propuesto» choca con el estado del bolo.
7. **Lo que no se toca aquí:** el nombre del bolo en francés (*cession*; los dos informes proponen *date*, que choca
   con la fecha del Planner y con el campo fecha) y en inglés (*Deal*, que el teatro británico usa). Queda para Marco.
   La hoja de ruta pública habla siempre como escena: no hay espacio en contexto y su RPC no devuelve el oficio.

**Consecuencias.** 141 claves cambian de texto en algún idioma, 85 tienen variante de música y 6 son nuevas (el
ajuste). La lista por idioma, con antes y después, está fuera de git en `build/coordination/wording/lista-final.md`.

## [2026-10-18] ADR-130 · Pasada de coherencia: una cabecera de bloque, una insignia de estado, un fallo, una carga y un título de pestaña

**Contexto.** Tras convertir las cuatro secciones en dashboards (ADR-117) y aplicar las revisiones de Desk,
Planner, Conversations y Cuentas (ADR-122 a 127), cada dashboard quedó con su propio título de bloque, su insignia, su
fallo y su carga (`build/coordination/review-desk/diseno.md` M4, M5, M7, M8; `review-conversations/diseno.md` M1, B4;
fuera de git). Marco (2026-10-18) decidió unificarlos: una sola versalita mono para los títulos de bloque y la insignia
de Conversations para todo estado. El Drop validó además que la pestaña decía «Hour, Sign in» con la sesión abierta.
Carril `claude/coherence`, sobre `claude/wording` (ADR-128, 129). Sin migración.

**Decisión.**
1. **Una cabecera de bloque** (`BlockHead.svelte` sobre `.block-head` + `.eyebrow--sub` de `base.css`): la versalita
   mono sobre una línea fina, la cifra detrás del título («Te toca · 3», mientras carga «· –») y la acción al final de
   la línea (`.block-head__act`). La cifra va dentro del encabezado y conserva su caja («7 de 16», «0 de 0 confirmadas
   · 8 semanas»); `alert` la pinta en peligro (el «Por decidir» del Planner). Desk (`.dband__h`), Planner (`.blk__t`,
   9,5 px fijos), Conversations y Cuentas la consumen; el tracking escrito a mano del Desk (`.desk__date`,
   `.bucket__label`) pasa a `.eyebrow--sub`. Una banda del Desk sigue llamándose solo por su nombre (`titleId`). La
   cursiva serif queda para el título de cada pantalla.
2. **Una insignia de estado**, la de Conversations: relleno suave en su tono, borde del mismo tono, fondos mezclados en
   `oklab` para el oscuro. `StateBadge` la dibuja para conversaciones, bolos, funciones, facturas, proyectos y líneas;
   la píldora de solo borde en minúscula (`.state-badge`) desaparece. El componente recibe un tono, nunca un color:
   `statusTone()` (conversación, nuevo), `performanceStatusTone()`, `invoiceTone()`. Los tonos por estado de
   conversación dejan de ser clases propias (`.badge--hold`…): `hold` es `neutral`, `dormant` el nuevo `faint`,
   `recurring` `primary`. La barra de la temporada sigue leyendo `--status` por `[data-conv-status]`. Un estado que
   abre menú es el disparador con las mismas clases y su nombre empieza por el estado, también en la función
   («confirmado, cambiar estado», clave `perf.status_menu`).
3. **Un fallo y una carga.** Un fallo de lectura es `.load-fail`: nuestra frase en la cursiva en peligro y
   «Reintentar» (`ui.retry`) al lado, nunca el texto del servidor (el Planner lo enseñaba en mono). En el Desk,
   «Reintentar» vuelve a leer solo las consultas que fallaron. Mientras carga, una cifra es una raya (`DASH` de
   `$lib/glyphs`, también en las puertas del Desk, que ponían «·», y en la temporada de Conversations) y una lista es
   `.ghost-line` (Cuentas decía «Cargando…»; el Planner, «–» en el cuerpo de cada bloque; enmienda ADR-096 § 6 en el
   cuerpo, no en la cifra).
4. **Las tiras de cifras**: un solo cuerpo, `.stat` en `base.css` (la display a `--stat-lead`, tabular), bajo una
   sola etiqueta, `.eyebrow--sub` (las puertas del Desk, las cuatro cifras de Cuentas, la temporada de Conversations).
   Una cifra dicha en línea con su palabra sigue siendo `MailoutFigures` a `--stat-inline`. En el Planner, «confirmados»
   concuerda con la función: «confirmadas» en escena, «confirmados» en música (ES, CA, FR), como ya decía la puerta del
   Desk.
5. **El título de la pestaña** lo pone cada pantalla con `docTitle()`: lo más concreto primero y «Hour» al final,
   unidos por « · » («Planificador · Hour», «Teatre de la Llum · Conversación · Hour»); el Hall, «Hour» solo. El Hall no
   ponía título y la pestaña conservaba el del login. Las palabras son las de la lente, así que el oficio (ADR-129) entra
   solo («Contratación · Hour» en música). Fuera las claves `desk.title` y `books.head_title`.
6. **Lo pequeño:** los botones del Desk usan el botón del sistema a su medida, sin relleno propio (M8); «hoy» lee
   `--today-*` también en «Te espera» y en la semana del Hall, que lo pintaban en `--primary`. `--accent-*` ya no se usa
   como color de interfaz en ningún dashboard (M7, resuelto por ADR-127 § 9).

**Fuera, y por qué.** Los botones de crear de cada cabecera («+ Tarea», «+ FECHA», «Añadir conversación», «Nuevo
bolo») siguen con cuatro tamaños y dos variantes: es una decisión de jerarquía, no de coherencia mecánica, y es de
Marco. El estado de un envío (`.mo__status`) es texto, no píldora, y se queda. Las pantallas que no son dashboard
(ficha de línea, de persona, módulos) siguen diciendo «Cargando…»: esta pasada era de los cuatro dashboards.

**Re-evaluar cuando** Marco use los cuatro una semana: si la cifra en la cabecera pesa poco en el Desk (antes iba a la
derecha) y si `faint` distingue lo cobrado de lo dormido en oscuro.

## [2026-10-18] ADR-131 · Un bolo se factura tras su última función; aceptar una propuesta de la IA se guarda

**Contexto.** Dos deudas que dejó la revisión de las cuatro secciones. `list_money_bolos.next_performed_at` era la
primera función viva (no la próxima) y Cuentas la usaba para decidir si el bolo estaba hecho: un bolo de tres
funciones salía «por facturar» tras la primera. En Desk, «Añadir» en una propuesta de la IA (`origin = 'ai'`) solo
recordaba la aceptación en la sesión, porque `origin` no estaba en el PATCH de tareas, y «Descartar» la marcaba
hecha: una propuesta rechazada acababa en la lista de lo hecho.

**Decisión.**
1. `list_money_bolos` devuelve `first_performed_at` (se renombra `next_performed_at`, que engañaba) y
   `last_performed_at`, las dos de funciones vivas; con todas canceladas, las de las canceladas, como hasta ahora
   (ADR-125). Cambia el tipo de retorno: DROP + CREATE con los grants de siempre
   (`20261018170000_money_bolos_last_function`). La migración y el deploy van seguidos: la app anterior lee el nombre
   viejo.
2. La primera función decide la temporada (ADR-117 § 3, sin cambio) y el orden; la última decide si el trato está
   hecho: «por facturar» y el mes en que entra el cobro contratado en lo que entra.
3. «Añadir» es `PATCH /api/tasks/:id { origin: 'manual' }`. El esquema del PATCH acepta `origin` solo hacia
   `manual`: aceptar no puede convertir una tarea en propuesta de la IA ni de un protocolo, y un `origin` distinto ya
   no se descarta en silencio, da 400. Sin migración: la política `task_update` ya deja editar la fila al miembro.
4. «Descartar» borra la propuesta (borrado blando, `delete_task`) con el «Deshacer» de quitar una tarea.

**Fuera.** Cualquier miembro puede crear por PostgREST directo una tarea con `origin = 'ai'` (la política de
inserción no mira `origin`; `POST /api/tasks` sí lo quita). No es un hueco de datos, solo de procedencia; se cierra
cuando exista la IA que propone, con su propia vía de escritura.

## [2026-10-18] ADR-132 · Cada espacio enciende o apaga sus tres lentes; apagar quita la entrada, no los datos

**Contexto.** Marco validó en el Drop (16-10) que cada espacio pueda activar y desactivar las tres lentes (ADR-088):
Planner, la lente de venta (Difusión en escena, Contratación en música, ADR-128 y 129) y Cuentas, porque no todas las
compañías lo usan todo (hay quien no factura en Hour). Precedentes: el oficio por espacio (ADR-129) y el acceso por
lente (ADR-124 § 7, `conversation_access` y `/api/money/access`). Carril `claude/lens-toggle`.

**Decisión.**
1. **Dónde vive.** Columna `workspace.lenses_off text[] NOT NULL DEFAULT '{}'` con CHECK contra `planner`,
   `conversations` y `books`: se guarda lo que el espacio NO usa, así que una lente que se añada mañana nace encendida
   en todos. Columna y no clave de `settings`, como `trade`: la app la lee siempre, en el mismo `/api/workspaces`. La
   escribe un owner/admin por `update_workspace` (`lenses_off`: array; `null` o `[]` encienden todas; la RPC quita
   repetidos y ordena) y entra en el grant de UPDATE por columnas. Migración `20261018180000_workspace_lenses`,
   aditiva, sin aplicar; rollback en `build/runbooks/rollback-20261018-workspace-lenses.sql`, probado ida y vuelta en
   local (la función vuelve idéntica a la de ADR-129). **Desk no es una lente y no se apaga**: el CHECK no la admite.
2. **Una lente sale si está encendida y además tienes acceso.** El selector, ⌘K y el Desk combinan las dos cosas: la
   regla de acceso de cada lente sigue igual (ADR-117, 124) y `lensOn()` se suma. Con varios espacios en el ámbito, una
   lente se ve si está encendida en alguno: un ámbito que mezcla un espacio que factura con otro que no sigue teniendo
   Cuentas. Mientras los espacios no responden, todas encendidas (solo un «apagada» explícito esconde, como el acceso).
   Las lentes en pantalla son estado del shell, como el oficio: el layout las fija con los mismos espacios
   (`workspacesOnScreen`), una runa en `$lib/lenses.svelte.ts`.
3. **Qué desaparece.** El enlace del selector; en ⌘K, el día escrito (lleva al Planner); en el Desk, la puerta de la
   lente y los enlaces a ella («Planner →», el día de una fecha, la etiqueta de un grupo de «Te espera»); los enlaces
   de vuelta a la lente desde la ficha de una conversación o de un envío, el «ver todas» de las conversaciones de una
   función, el enlace al bolo y el «crear bolo» desde una función, el día en el Planner desde Cuentas. Con Cuentas o
   la lente de venta apagadas, el Desk además deja de leer su dominio (cobros vencidos, llamadas, respuestas, lo que
   se mueve): son de esa lente. Con el Planner apagado, «Lo siguiente» y el «voy, no voy» se quedan, sin enlace al
   calendario: la función es también del proyecto y de su hoja de ruta, no solo del Planner.
4. **Qué no cambia.** Ningún dato se borra ni se oculta en la base: las fichas (función, conversación, bolo, proyecto)
   y sus módulos siguen abiertos, la RLS y las RPC son las mismas y la API sigue respondiendo. Es una decisión de
   interfaz, no un permiso; quien necesite que alguien no vea el dinero tiene el permiso de dinero (ADR-117).
5. **Por URL.** Si se entra en una lente apagada en todos los espacios en pantalla, el shell no pinta la lente: su
   cabecera con el selector y «La sección Cuentas está apagada en este espacio». A un admin le da el camino
   («Encenderla en Ajustes», `?section=lenses`); a los demás, los nombres de quien administra el espacio
   («pídeselo a …»). Esos nombres los da `workspace_admin_names(ws)`, SECURITY DEFINER, solo a un miembro interno y
   solo nombres (ni emails ni roles), porque la policy de `membership` no deja a un miembro ver más que su fila. Un
   invitado lee «pídeselo a quien administra el espacio».
6. **Ajustes → Secciones** (la palabra que la app ya usa para las lentes, `lens.nav_aria`): un interruptor por lente
   con su nombre de oficio. Lo cambia un admin; los demás lo ven sin poder tocarlo.

**Abierto, no construido.** Si además cada persona puede ocultarse una lente para sí (un técnico que no hace difusión).
Sería una preferencia de usuario, no del espacio, y se sumaría a esta regla (sale si el espacio la usa, tienes acceso
y no te la has ocultado); no tiene caso real todavía en Phase 0.

## [2026-10-19] ADR-133 · Desk: quién va en lo siguiente, choques en la puerta del Planner, cobros en «Ha cambiado»

**Contexto.** La revisión de Desk (ADR-121, 127) dejó tres cosas fuera: quién va en la tarjeta de lo siguiente, los
choques en la puerta del Planner y los cobros y cambios de estado en «Ha cambiado». Carril `claude/desk-rest`.

**Decisión.**
1. **Quién va.** La tarjeta de una función dice su reparto con la línea compartida (`Slip` `cast`, `styles/cast.css`),
   a tamaño de la tarjeta, y lleva «Quién va →» a `#who-goes` de la ficha, donde vive el editor (`WhoGoes` no cabe en
   una tarjeta). La regla es la del Día del Planner, ahora en `castNames` ($lib/people) para los dos: los nombres del
   reparto apuntado, y «sin reparto» en la voz callada si no hay nadie; nunca el equipo del proyecto como deducción
   (ley de `cast.css`). La deducción sobre ti sigue donde estaba: el nombre en cursiva del slip y el «¿vas?». Una
   fecha (viaje, prensa) no lleva reparto ni enlace, como en el Día. Los nombres salen del feed de equipo del Planner
   (misma clave); mientras no llega, no se dibuja la línea.
2. **Choques en la puerta.** La puerta cuenta lo que la Temporada lista bajo «Choques», con la misma regla, ahora en
   `clashesInSeason` ($lib/season) para los dos: conflictos del motor en la ventana desde hoy, sin `possible`, sin las
   severidades de la cola (`double`, `concurrence`) y sin los pares que la cola de decisiones ya tiene. El Desk crea el
   motor del Planner (`createPlannerEngine`) sobre las filas del pulso y lee las ausencias del feed de la Temporada
   (`seasonAvailabilityQueryOptions`, misma clave). Sale en rojo tras «por decidir · días de viaje» cuando hay alguno.
   De paso, confirmadas y por decidir son ahora las del censo del motor: una propuesta cuenta como opción, como en el
   Planner desde su revisión del 18-10 (la puerta contaba solo `hold`).
3. **Cobros.** Un pago es append-only y tiene su `created_at`: basta para «Cobrado 1.200 € · Kursaal · Manresa» sin
   migración. `GET /api/payments` acepta `recorded_since` y `others=1` (lo apuntado después, por otro que no seas tú;
   lo tuyo no es noticia, una importación sin firma sí) y devuelve `bolo_id`. Se nombra por su bolo, directo o por la
   factura, con los feeds de Cuentas ya en caché, y se acota al ámbito como ellos. Solo con `read:money` y Cuentas
   encendida.
4. **Cambios de estado: no.** Nada registra cuándo un bolo o una función cambió de estado ni desde cuál: `updated_at`
   se mueve con cualquier edición y `conversation_event` no tiene cambios de estado. «X pasa a confirmado» desde ahí
   sería inventarlo. Haría falta un historial: una tabla `status_event` (entidad, id, de, a, cuándo, quién) escrita
   por un trigger AFTER UPDATE OF status en `bolo` y `performance` (y `conversation` si se quiere), con RLS por la
   entidad. Es migración y queda fuera de este carril.

**Límite conocido.** El feed de funciones del pulso trae 200 desde hoy, sin paginar; la Temporada pagina. En una
compañía con más de 200 funciones en doce semanas la puerta contaría de menos. No es el caso en Phase 0.

## [2026-10-19] ADR-134 · Conversaciones, una lente con dos vistas: Difusión y Equipo (enmienda ADR-106, 116, 124 y 128)

**Contexto.** Con el vocabulario de oficio (ADR-128) la lente de conversaciones pasó a llamarse Difusión (o
Contratación en música), y lo que el equipo habla entre sí quedó escondido dentro, como su segunda proyección «de qué
se habla» (ADR-106, ADR-116). Marco validó en el Drop (18-10) separarlo en dos lentes; el carril `claude/team-place`
construyó Equipo como lente propia (`/h/team`, apagable con `team` en `lenses_off`), y antes de integrarla Marco
decidió otra cosa (19-10): una sola lente, Conversaciones, con dos vistas dentro. **Esta decisión sustituye la
separación en dos lentes, que se construyó y no llegó a integrarse.**

**Decisión.**
1. **La lente se llama Conversaciones** (Converses, Conversations, Conversations), igual en los dos oficios: es el
   concepto de Hour, hablar con salas, con el equipo o con quien sea. Enmienda ADR-128 § 3: la palabra de oficio
   (Difusión o Contratación) ya no nombra la lente, nombra su vista de venta (`conversations.view_sales`, con su
   variante `@music`). Donde la app decía la lente para hablar de conversaciones (la columna de la tabla, el bloque de
   la ficha de una persona o de una organización, la puerta del Desk), ahora dice Conversaciones.
2. **Dos vistas en la cabecera de la lente**, como los antiguos fragmentos «Con quién hablas · De qué se habla»:
   **Difusión** (Contratación en música; Difusió/Contractació, Diffusion/Booking, Booking/Booking), con el panel, la
   lista de salas, la ficha y el envío; y **Equipo** (Equip, Équipe, Team), con los hilos que quien mira puede leer
   (`thread_feed` sin cambios, ADR-116: los nuevos arriba, solo lectura, se escribe en la ficha).
3. **URL.** `/h/conversations` abre Difusión y `/h/conversations?view=team` abre Equipo, con el mismo alcance.
   `?view=threads` redirige con 301 a `?view=team` (conserva el resto de la query): una carga completa en
   `hooks.server.ts`, como `/h/money`, y una navegación dentro de la app en el `+page.ts` de la lente. Solo el `load`
   universal no basta: en una carga completa el shell se queda en blanco («replaceState before router is
   initialized»). No hay ruta `/h/team`.
4. **Sin Converses la lente sigue, por Equipo** (enmienda ADR-124 § sobre la lente). Un hilo se lee por su regla
   (ADR-106: la conversación, la cadena del contenedor o la faceta), no por Converses: quien no lee conversaciones
   puede leer el General de un bolo. Así que el selector ya no esconde Conversaciones por acceso; sin Converses la
   lente abre en Equipo, no enseña la vista Difusión ni «Añadir», «Seleccionar» o importar, y la línea «No tienes
   acceso a las conversaciones» desaparece. La puerta de Conversaciones del Desk sigue gateada por Converses: su cifra
   es de venta.
5. **Apagar la lente** (ADR-132) apaga las dos vistas: Conversaciones es una lente, no dos. Con ella apagada el Desk
   deja de leer también los hilos.
6. **Difusión pierde su bloque «Del equipo».** El dashboard de la vista de venta responde a cómo van las salas; lo
   del equipo está a un clic, en la cabecera. `/api/conversations/overview` deja de leer `thread_feed` (una RPC menos
   por carga). El hilo del equipo de cada sala sigue dentro de su ficha.
7. **Desk.** «Ha cambiado» sigue enseñando los hilos con nuevos; cuando hay alguno, su cabecera lleva «Equipo →» a
   la vista Equipo.
8. **De la versión en dos lentes no queda nada en el esquema.** La migración de `team` en `lenses_off` se retiró. Se
   queda, aparte, `20261019100000_reserve_books_slug`: `is_reserved_slug` reserva `books`, que el espejo de la app
   reservaba desde ADR-119 y la base no (un alias `books` pasaba la base y nunca resolvía). Aditiva, aborta si algún
   espacio usa ese alias; rollback en `build/runbooks/rollback-20261019-reserve-books-slug.sql`, probado ida y vuelta
   en local (la función vuelve idéntica). Independiente del Worker: se aplica antes o después del deploy.

**Enmienda.** ADR-106, «La lente»: siguen siendo dos proyecciones de una lente, ahora con nombre propio (Difusión y
Equipo). ADR-116 § 6: la proyección va en `?view=team` y los fragmentos se llaman Difusión · Equipo.

## [2026-10-19] ADR-135 · La temporada de Difusión se reparte por línea de trabajo

**Contexto.** Con ~160 salas de MüK Cia en una sola barra, «La temporada» de la vista Difusión (ADR-117, 118, 134)
no decía cómo iba cada campaña. Marco validó en el Drop (18-10) repartirla por línea («MaMeMi 26-27 Catalunya»…).
Carril `claude/season-lines`. Sin migración.

**Decisión.**
1. **Una barra por línea** (`conversation.line_id`, ADR-056/062), con su nombre, sus cifras («40 · 12 con respuesta»)
   y su leyenda de estados en una sola tira. La de más conversaciones arriba; a igual, por nombre. Cuenta cualquier
   línea a la que esté atada una conversación, sin mirar su tipo.
2. **«Sin línea»** agrupa las conversaciones sin línea, va siempre al final y nunca se esconde, aunque sea la mayor.
3. **Con una línea o ninguna, una barra**, como antes. La regla vive en el módulo puro (`seasonByLine` devuelve vacío
   con menos de dos grupos), no en la pantalla. Fijar una línea en el ámbito deja su temporada en una barra; fijar dos,
   dos barras (sin «sin línea», que el ámbito ya deja fuera).
4. **Filtrar.** Un tramo o un estado de la leyenda de una línea lleva a `?temporada=actual&estado=…&linea=<id>`; el
   nombre de la línea, a `?temporada=actual&linea=<id>` (todos sus estados). `linea=sin` son las de sin línea. `linea`
   solo vale junto a `temporada` y pasa por el mismo `applyListFilter` que el bloque, así que tramo y lista cuentan lo
   mismo. El chip nombra estado, línea y temporada; quitarlo quita los tres.
5. **El nombre** sale de un embebido `line:line_id(name)` en la lectura del dashboard; si no se puede leer, «Línea sin
   nombre».
6. **Carga sin saltos:** la carga dibuja tantas barras como líneas alcanza el ámbito (las fijadas, o todas las de los
   espacios y proyectos del ámbito; como mucho cuatro). Es una estimación: puede faltar el grupo «sin línea» o sobrar
   una línea sin nada esta temporada.
7. **Móvil:** las barras apiladas, una por línea, con el mismo orden; el nombre de la línea llega al tamaño del dedo.

**Re-evaluar cuando** Marco la use una campaña: si la nota global (contestadas / sin respuesta) sobra con las cifras
por línea, y si con muchas líneas hace falta plegar las pequeñas.

## [2026-10-19] ADR-136 · Planner: las flechas y «Ahora» van junto al título; las pestañas empiezan siempre a la izquierda (enmienda ADR-120 § 7, ADR-122 § 12 y la pasada de coherencia)

**Contexto.** Las flechas ‹ › y «Ahora» iban delante de las pestañas de vista. En la Temporada no existen (ADR-120
§ 7) y su hueco quedaba guardado, invisible e inerte, para que las pestañas no se movieran entre vistas (ADR-122 § 12,
ADR-123, ADR-130). En la Temporada ese hueco se veía como un vacío a la izquierda de las pestañas y se leía como un
fallo. Marco (19-10) eligió moverlas junto al título. Carril `claude/planner-arrows`. Sin migración.

**Decisión.**
1. **Las flechas y «Ahora» van junto al título**, que en Día, Agenda, Mes y Tablero es la ventana que mueven
   («Octubre 2026», «Lun 20 oct», «Desde 18 oct»). `LensHeader` recupera `titleAside`, fuera del `h1`; el Planner pone
   ahí `CalNav`. Mismos tamaños que tenían (28 px, 44 px con puntero grueso).
2. **Las pestañas empiezan siempre a la izquierda, en las cinco vistas, sin hueco reservado.** En la Temporada el
   título es su horizonte («19 oct → 10 ene») y no lleva flechas: no se dibujan ni se guarda su sitio. Supera la parte
   de ADR-122 § 12 que guardaba el hueco; la cabecera sigue siendo mueble en sus dos líneas.
3. **El título no salta**: en escritorio la fila del título mide lo mismo en las cinco vistas (42 px medidos) y las
   flechas no pasan de la altura del título.
4. **Móvil:** en una cabecera estrecha (menos de 34rem, medida con una container query sobre la cabecera, no el
   viewport: ADR-095 § 8) las flechas van siempre en su propia línea bajo el título, con objetivos de 44 px. Así una
   fecha larga y una corta las dejan en el mismo sitio y el título no se mueve. En la Temporada esa línea no existe.
5. **Teclado:** el foco sigue el orden visual: título y flechas, luego pestañas. Los atajos no cambian.

**Re-evaluar cuando** Marco lo use en el teléfono: si las flechas debajo del título en el Mes pesan más que al lado.

> **Amended by ADR-146 (2026-10-29), solo en § 1.** El botón «Ahora» se llama «Hoy» (Avui · Today · Aujourd’hui):
> «Ahora» es el modo del día de bolo de Hoy. La clase `.cal__now` y su lugar no cambian.

## [2026-10-19] ADR-137 · Nombres y entrada: se entra en Desk, Desk se traduce, Venues en inglés (enmienda ADR-062, 121, 128 y 134)

**Contexto.** Prueba de nombres del 19-10 con dos perfiles sin contexto (productora de teatro en castellano, tour
manager británico; `build/coordination/naming/`, fuera de git). Los dos entendieron Desk aparte por sí solo, y los dos
señalaron lo mismo como lo más confuso: al entrar caían en el Hall (reloj, saludo, «ponme al día») sin la barra de
secciones, y Desk quedaba un clic más allá. Dos portadas seguidas, contra el modelo (`build/structure-model.md`: Desk
es la casa, se llega por el logo). Marco decidió en el chat (19-10). Carril `claude/naming-entry`. Sin migración.

**Decisión.**
1. **Una sola portada: se entra en Desk.** `/h` redirige a `/h/desk` con su query (302: es la puerta de la app, no
   una ruta renombrada); una carga completa en `hooks.server.ts`, una navegación dentro de la app en
   `routes/h/+page.ts`, como `/h/money`. El reloj del rail (la puerta a casa) y el login llevan a `/h/desk`
   directamente; `/h` se queda para lo que ya enlaza allí (marcadores, la vuelta del OAuth del correo). Enmienda
   ADR-062 § 3: la vista `∑` sin espacio es Desk con «Todo», no otra página.
2. **Lo que hacía el Hall, dónde queda.** El saludo («Buenos días, Marco») va sobre el título de Desk, un paso por
   debajo de él, y la hora entra en la línea de la fecha («lunes · 19 oct · 09:41»). El reloj grande ya está en el
   rail (en el móvil, en la barra de arriba), en todas las pantallas. «Nueva nota» es el «+ Tarea» de Desk (el
   `?compose=1` del Hall nunca lo leyó nadie). «Ponme al día» desaparece: ya estás. La elección de espacio, «Todo»,
   los guardados y los recientes viven en el rail, que no cambia; ahora se iluminan también al entrar, porque Desk
   es una superficie con ámbito. Se borran, porque repetían lo que Desk ya dice: la línea de «dentro de 3 h ·
   Girona» y el resumen del día (son «Lo siguiente»), y la frase de estado (vencidas, abiertas, función de hoy: el
   título «1 vencida · 2 te esperan» y «Lo siguiente»). Con ella se va `hall-status.ts`. La propuesta de la IA, que
   el Hall reservaba como cuarto estado de la frase (ADR-069), ya vive en «Te espera». Enmienda ADR-121: la cabecera
   de Desk lleva saludo y hora; las bandas no cambian.
3. **Desk se traduce: Hoy, Avui, Aujourd’hui, Today.** Era la única palabra en inglés de la barra en castellano, y
   los dos revisores propusieron «Hoy»/«Today» sin hablarse. Se traduce lo que es, como Books (ADR-088 B), y no
   choca con «Agenda» (ADR-065). Cambia `lens.desk`: la barra, el título de la pestaña (ADR-130 § 5), el nombre
   accesible del reloj del rail y las frases que nombran la sección (Ajustes de secciones, el recordatorio de
   Cuentas, la ayuda del módulo de tareas). ⌘K no lista secciones, así que no tiene nada que cambiar. La ruta sigue
   siendo `/h/desk` y el código sigue diciendo `desk`.
4. **En inglés, la vista de venta de Conversaciones pasa de «Booking» a «Venues»**, en los dos oficios. En la misma
   barra «Books» y «Booking» se leen casi igual (lo vio el tour manager antes de abrir la app); si uno cambia, la
   vista y no la sección. Cambia también la cabecera del selector de objetivo de una tarea, que nombra esas mismas
   conversaciones. Las demás lenguas no cambian (enmienda ADR-128 § 3 y ADR-134 § 2 solo en inglés). «Booking» se
   queda donde nombra la actividad y no la vista: la plantilla de línea, el módulo de una línea, el permiso
   (`facet.converses`), el buzón compartido y el bloque de privacidad de Ajustes.
5. **«Te espera»: la fecha dice qué es** (chat 19-10). La columna de la derecha mezclaba cuándo te escribieron (una
   respuesta: «hace 6 días») y cuándo te toca (el resto: «22 oct», «hoy»). Ahora una respuesta dice «escribió hace
   6 días» y lo demás «para el 22 oct» o «para hoy»; «vence 25 oct» y «vencido» ya lo decían y se quedan. Una
   propuesta de Hour sigue sin fecha. En los cuatro idiomas (`desk.when_wrote`, `desk.when_for`,
   `desk.when_for_today`).

**Re-evaluar cuando** Marco entre en Desk una semana: si el saludo sobra cuando el título ya habla, y si hace falta la
hora en la cabecera con el reloj del rail al lado.

## [2026-10-19] ADR-138 · Conversaciones con etiquetas y tres capas de estado (enmienda ADR-084, 106, 117, 118, 127 y 134)

**Contexto.** Marco (chat 19-10): todas las conversaciones tienen que funcionar igual (salas, equipo, prensa,
coproducción) y Difusión o Equipo son etiquetas que filtran. Al mirar Teatre de la Llum vio el segundo problema: la
conversación decía «Confirmed», pero lo confirmado es una fecha, no la relación. Plan completo, con el estado de
producción leído y las alternativas: `build/plans/2026-10-19-conversations-tags.md`. Marco validó todo lo recomendado
(preguntas 1 a 10 del plan).

**Decisión.**
1. **Modelo (b): dos entidades, una lectura común.** La conversación con fuera y el hilo de equipo siguen siendo dos
   tablas con sus dos reglas de permisos (ADR-106: «los une la lente», llevado hasta el final). Las conversaciones
   llevan **varias etiquetas**: las estándar de Hour (Difusión, que en música se llama Contratación, Prensa, Coproducción y
   Distribución), y cada espacio puede renombrarlas, desactivarlas o crear las suyas. **Equipo** es un chip más en la
   misma fila, que no se pone ni se quita: lo tienen todos los hilos. **La etiqueta nunca decide permisos.**
2. **La lente abre en «Todas»**, con una fila de chips que sustituye a las vistas Difusión · Equipo (enmienda ADR-134
   § 2). `?view=team` redirige a `?etiqueta=team`. «Te espera» deja de ser solo de venta y vale para cualquier
   conversación. La temperatura, la temporada y el último envío siguen siendo cosa de Difusión (enmienda ADR-117 y
   118: el dominio es el chip).
3. **El trato vive en el bolo.** La conversación pierde `hold`, `confirmed` y `declined` como estados del trato. Su
   ficha lista sus bolos con fecha y estado, a través de una RPC sin caché ni pagador
   (`conversation_bolos`). Ese estado lo ve quien lee la conversación y tiene `read:performance` en el proyecto
   (enmienda ADR-106 § 1 solo en esto). El panel de Difusión y la puerta de Conversaciones en Desk cuentan bolos en
   opción, no conversaciones (enmienda ADR-127 § 7).
4. **El estado de la relación se deriva y no se guarda:** nunca contactada, contactada, en conversación, dormida (más de
   30 días sin actividad) o habitual (un bolo hecho en una temporada anterior, por organización). Solo hay uno manual,
   **«no esta vez»** (`not_now_at`, `not_now_until`), que sustituye a «rechazada». Caduca con una respuesta nueva o en
   la fecha puesta, y mientras dura saca la conversación de los envíos y de «se enfría». Las conversaciones de
   `muk-cia` que no tienen fecha de contacto quedan como «contactada, sin fecha»: no se inventa un contacto ni se
   borra.
5. **«Lo conozco» es personal y va con la persona de contacto** (`person_acquaintance`), junto a la nota privada
   (ADR-093). Cada marca nace privada y se comparte una a una. Hereda la privacidad del directorio (ADR-124) y nunca
   abre acceso a nada.
6. **Regla entre lentes:** cada lente es dueña de un tipo de cosa y las demás solo muestran de ella lo que ayuda a
   decidir allí, con un enlace de vuelta. En el Planner, lo que se hace cuelga del bolo y de sus funciones. Día y
   Agenda muestran en el margen los próximos pasos de las conversaciones y las tareas, de la misma fuente que «Te
   espera». Mes y Temporada, solo un número. ADR-084 § 2 («las tareas no salen en el calendario») se lee como «no son
   eventos de la rejilla»: el margen no es la rejilla.
7. **Envío en bloque a prensa: más adelante**, cuando haga falta de verdad.

**Fases.** Las del plan (§ 6 y § 8.7): E1 (expand de estado), E2 («lo conozco»), E3 (margen del Planner) y E4
(contract de estado, que es destructivo: pasa por staging y espera a una semana de uso de E1). Para las etiquetas: 1
(esquema), 2 (chips), 3 (lectura común) y 4 (etiquetas en Ajustes).

**Re-evaluar cuando** se use una temporada real: si el umbral de 30 días para «dormida» acierta, y si «habitual» por
temporada anterior encaja con cómo trabaja una sala de verdad.

**Enmienda a ADR-084 § 2 (E3, 2026-10-19).** «Las tareas no salen en el calendario» se lee como «no son eventos de la
rejilla». El margen de Día y Agenda no es la rejilla: allí salen las tareas con fecha y los próximos pasos de las
conversaciones, de la misma fuente que «Te espera» (`rankWaiting`), sin ocupar un día ni un hueco; Mes y Temporada
solo dan un número que abre el Día.

## [2026-10-19] ADR-139 · El segundo nivel con el lenguaje del primero, y calma como foco

**Contexto.** Marco (chat 19-10): el primer nivel es bonito; al entrar un nivel se vuelve feo y difícil, añadir un
evento se ve feo y calma no calma. Quiere que usar Hour sea fácil, cómodo y limpio, que lo importante se vea
enseguida y que den ganas de seguir. Cuatro revisiones (ojos nuevos, lenguaje visual, flujos, calma y densidad) y una
síntesis con opciones (`build/coordination/review-depth/`, fuera de git; artifact
https://claude.ai/artifact/3mfP91nKLzdU6gva6agkT6). Marco eligió el 19-10, 23:40, la opción recomendada en los siete.

**Decisión.**
1. **Dónde se abre (p1, A):** un vistazo lateral sobre la lente para cualquier cosa (fecha y bolo primero, que hoy no
   tienen dónde mirarse), con «abrir completa» que lleva a una página con la misma forma.
2. **La ficha (p2, A):** arriba, una línea de hechos editables en su sitio; debajo, una franja «Falta» con 0 a 3 cosas
   y su verbo; lo vacío en una línea; lo de consulta, plegado en «Detalles».
3. **Añadir al plan (p3, A):** alta rápida, un título y propiedades como fichas, sobre un esqueleto común Qué · Cuándo
   · Dónde · Más; un solo control de fecha; deducir antes de preguntar (proyecto, día, destino); quedarse en el Planner
   con aviso y deshacer. La línea que entiende texto, después.
4. **Formularios (p4, A):** el campo es una fila sin caja, igual al leer y al editar; juego cerrado: tres botones, dos
   selectores, una casilla, un vacío, el papel del diálogo y una cabecera de ficha compartida. Es la base de 2 y 3.
5. **Calma (p5, A):** una composición de foco por lente que oculta, no un gris; nunca apaga controles; se enciende con
   un trazo suave. El modo normal no cambia.
6. **Peso (p6, A):** tres capas en todas las pantallas (siempre, a un vistazo, a demanda); el ámbito solo cuando acota;
   el titular dice el día, no la deuda; el rojo una vez por bloque.
7. **Guardado (p7, A):** un solo modelo por sitio, en sitio o con botón, nunca mezclado; borrador en el marco del
   diálogo (Esc o clic fuera no tiran lo escrito); errores junto al campo.

**Orden.** Fase 1 piezas base y guardado (4 y 7); 2 la ficha (función y conversación primero); 3 el vistazo lateral;
4 el alta; 5 calma y peso. Después, lo que acelera (lenguaje natural, crear en la celda del Mes, ⌘K que crea).

**Re-evaluar cuando** Marco use una semana el segundo nivel nuevo: si el vistazo lateral sustituye de verdad a las
páginas, y si calma como foco se usa.

**Enmienda a ADR-096 § 5 (Marco, 2026-10-20).** «Calma no lo toca» deja de valer para «Siguiente»: en calma, el raíl
solo nombra lo confirmado (la familia `confirmed` con la que el Planner dibuja su papel); una opción, una propuesta o
una fecha tentativa espera fuera de calma. La regla vive en `lib/calm.ts` (`railNextShows`) y el raíl le pregunta.
«Ahora» no cambia, y con calma apagada el raíl es el de siempre. Sigue sin filtrar por ámbito.

> **Amended by ADR-145 (2026-10-24), solo en § 2 en las cuatro lentes.** En Hoy, el Planificador, Conversaciones y
> Cuentas, un bloque vacío no se pinta en vez de ocupar una línea; si la pantalla se queda sin ninguno, una sola línea.
> En las fichas, «lo vacío en una línea» sigue igual.

> **Amended by ADR-152 (2026-10-31), § 6.** «El ámbito solo cuando acota» ya no es una banda: el ámbito es una
> pastilla en la fila del título de cada lente («Todo» o el nombre de lo acotado), y añadir, guardar, copiar y limpiar
> esperan en el diálogo que abre.

## [2026-10-20] ADR-140 · Las secciones viven en el marco (enmienda la decisión del 18-07 y ADR-136 § 3)

**Contexto.** Marco (20-10) se pierde al entrar en una ficha: el selector Hoy · Planificador · Conversaciones ·
Cuentas desaparece, porque desde el 18-07 lo pintaba la cabecera de cada lente (`LensHeader`), junto al título. Y al
cambiar de lente la cabecera cambiaba de altura y el selector se movía bajo el cursor. Análisis con tres opciones en
`build/coordination/navigation/analisis.md` (fuera de git); Marco eligió la A. Carril `claude/lens-in-shell`. Sin
migración ni API.

**Decisión.**
1. **El selector se monta una vez, en la barra de arriba del shell** (`routes/h/+layout.svelte`), igual en todas las
   páginas de `/h`. No lo pinta ninguna página, así que no se mueve por construcción. `LensHeader` se queda con el
   título, `titleAside` (las flechas y «Ahora» del Planner, ADR-136) y el «?»; el saludo y el reloj de Hoy, el ámbito
   y las vistas siguen en su página, debajo. Enmienda la decisión del 18-07 (selector junto al título).
2. **En una lente marca esa lente con relleno (`aria-current="page"`); fuera de las lentes (ficha, proyecto, espacio,
   Ajustes) marca con un trazo suave, sin relleno, la lente de la que vienes** (`hour_lens`), descrita para un lector
   de pantalla («Vienes de esta sección», `aria-describedby`). La miga sigue diciendo de qué cuelga la cosa; el selector
   dice en qué sección estás.
3. **Escritorio: selector a la izquierda, búsqueda a la derecha junto a la cuenta.** La búsqueda encoge primero (sin
   `⌘K` y luego solo la lupa, por container query); de 48 a 64 rem (tableta con raíl) las pastillas pierden aire y la
   presencia queda en su punto. Sin solapes de 768 a 1440.
4. **Móvil (< 48 rem): una barra fija abajo con las cuatro palabras**, en la voz mono, sin iconos, con las mismas
   marcas (relleno y trazo), sobre `safe-area-inset-bottom`. Lo que ocupa abajo (`--shell-foot`) lo descuentan el
   contenido, los avisos, la barra de acciones y el foco. El vistazo y los diálogos, a pantalla completa o como hoja
   desde abajo, la tapan mientras están abiertos.
5. **El vistazo no tapa la barra en escritorio:** empieza debajo y el velo la deja limpia; un clic en ella cierra el
   vistazo y hace lo que dice (el modal la vuelve inerte, así que el clic se le entrega al cerrarlo).
6. Las lentes apagadas por espacio (ADR-132) y Cuentas sin acceso (ADR-117) siguen sin salir.

**Enmienda a ADR-136 § 3.** Sin el selector, la fila del título mide lo que su contenido (43 px medidos a 1440) y
sigue igual en las cinco vistas.

**Re-evaluar cuando** Marco lo use una semana en el teléfono: si la barra de abajo pesa, o si hace falta un
«volver» además del trazo.

**Enmienda a ADR-140 § 3 (Marco, 2026-10-20).** «El selector de lentes a la izquierda es contraintuitivo.» En
escritorio la barra es búsqueda a la izquierda, en el borde de la página, y lentes a la derecha, pegadas al borde
derecho: la caja del selector sigue idéntica en todas las páginas de cada ancho, ahora anclada a la derecha
(`scrollbar-gutter: stable` en `html`, para que una barra de desplazamiento no la mueva). La cuenta (el monograma y su
menú, que abre hacia arriba) y la presencia bajan al pie del raíl, como en Linear, Slack o Notion, pegadas abajo
aunque el raíl sea más largo que la pantalla; la presencia son puntos (uno por persona, tres como mucho) con el número
para lector de pantalla y en el tooltip. La búsqueda gana el sitio y conserva el `⌘K` de 1024 en adelante. Móvil
(< 48 rem) sin cambios: cuenta y presencia arriba, lentes en la barra de abajo. Hoy va primero y aparte (Marco,
20-10): un filete fino a la altura de la palabra (`--lens-apart-rule`, con `--lens-apart` de aire a cada lado) lo separa
de Planificador · Conversaciones · Cuentas, en escritorio y en la barra del móvil, porque es la portada y el resumen
(ADR-088), no una lente más; filete y no hueco porque en el móvil las celdas ya reparten el ancho y un hueco se
confunde con su aire. Decorativo (`aria-hidden`): el `nav` sigue con sus cuatro enlaces y el borde derecho no se mueve.

**Enmienda a ADR-135 (2026-10-22).** En el móvil, el panel de Difusión va plegado a la primera línea de cada bloque
(plan de la lista de Conversaciones § 3.3), así que la barra de las conversaciones sin línea queda dentro del pliegue
como las demás. En escritorio sigue sin ocultarse nunca. Marco: «lo que recomiendes».

## [2026-10-22] ADR-141 · La lista de Conversaciones: una fila, un orden, filtros y acciones en bloque (enmienda ADR-118, 134 y 138)

**Contexto.** Drop del 13-10: la lista no decía el estado real del trato, ni lo último, ni el contacto de verdad, y
cambiaba de forma al cambiar de chip (feed en «Todas», tabla de siete columnas en los demás, ordenada por próximo
paso). Plan con el estado del árbol y las alternativas: `build/plans/2026-10-22-conversations-list.md`. Marco aprobó
el 22-10 todas las recomendadas de su § 11 («apruebo todo»). Las fases 1 y 2 están en producción desde el 22-10 sin
migración (`1fc71c81`, `bafa5a26`).

**Decisión.**
1. **Una fila de dos líneas en todos los chips** (`ConversationRow`, que sustituye a `FeedLine` y usan la lista, el
   feed y los hilos del equipo). Primera línea para decidir: turno en mono (`TE TOCA`, `SEGUIMIENTO`, `LES TOCA`, o la
   faceta en un hilo), la sala con sus no leídos y «lo conozco», la relación derivada y, si hay, el bolo vivo más
   cercano con su primera fecha y «+N»; a la derecha, cuándo fue lo último. Segunda línea para recordar: el contacto
   principal con su papel (sin repetir el nombre de la sala), ciudad, proyecto y línea si el alcance tiene varios, lo
   último que se dijo (quién y qué) o el último envío que recibió, y el próximo paso. Lo vacío no se pinta. En tableta
   el bolo pasa a la línea de meta; en el móvil la fila es una tarjeta de líneas, sin `table`. Una sola densidad. Sale
   el conmutador «Por conversación · Por contacto» y su `localStorage`: agrupar por persona es cosa de la ficha de la
   persona. Enmienda ADR-134 § 2 y ADR-138 § 2 en la forma: las vistas y los chips filtran, la fila es la misma.
2. **Un orden por defecto para toda la lente, «lo que pide»:** no leídos, después te toca (las respuestas, la más
   reciente arriba; después los seguimientos, el más vencido primero), después lo último que se movió. Difusión deja
   de ordenar por próximo paso. Un menú «Orden» en la URL, `?orden=pide|movimiento|paso|nombre`, sin orden guardado en
   el navegador (`$lib/conversation-order.ts`). Los filtros de bloque (te toca, caliente, se enfría, un tramo de la
   temporada) siguen ordenando como su bloque. Enmienda ADR-118 en el orden de la lista; su § 7 (bloque y lista cuentan
   igual) no cambia.
3. **Filtros, todos en la URL:** etiqueta y relación, como antes; **línea** (`?linea=`) vale sola, sin
   `temporada=actual`; **envío** (`?envio=&r=`) con `todos` (recibieron, el valor por defecto), `respuestas`,
   `sin-respuesta` y `rebotes`, la misma regla que la cifra del envío (`MAILOUT_PICKS`). Sin vistas guardadas: la URL es
   la vista y se comparte copiándola.
4. **Acciones en bloque** sobre la selección, además de «Escribir a N» (que sigue siendo de venta y de un proyecto):
   «no esta vez» (con «hasta» opcional), etiquetar (poner o quitar una sin tocar las otras), siguiente paso (misma fecha
   y nota) y «no pide respuesta». Valen con cualquier chip de fuera, no con hilos del equipo. Por
   `POST /api/conversations/bulk`, con el JWT de quien llama y sin `service_role` ni RPC nueva: la RLS decide cada
   conversación y lo que no se puede tocar vuelve como fallo de esa fila. La pantalla parte la selección en trozos de
   20 (`BULK_MAX`, cuatro a la vez), no en peticiones de 500 como decía el plan: una petición del Worker no pasa de
   unas 50 subpeticiones y etiquetar es una RPC por conversación. Cada respuesta trae su `undo` y el aviso ofrece
   «Deshacer», que reaplica el valor anterior solo de las hechas. «Seleccionar las N que coinciden» marca todas las del
   filtro (`?ids_only=1`, como mucho 1.000, el tope de la lectura derivada); la barra guarda ids, no el filtro.
5. **Teclado en la lista:** flechas arriba y abajo, Intro abre el vistazo, `x` marca en modo selección y Esc sale.
6. **En el móvil el panel de Difusión va plegado** a la primera línea de cada bloque y la lista empieza en la primera
   pantalla (enmienda a ADR-135 del mismo día).
7. **«Quién la lleva» queda fuera.** No hay columna en `conversation`; con dos personas, quién la creó y la privacidad
   ya lo dicen. Se decide al abrir la beta, con equipos de verdad (sería `lead_user_id`, aditiva, que nunca da acceso).
8. **Pendiente, fase 3 del plan:** que la lista lea una sola fuente, `conversation_feed`, con relación, contacto,
   ciudad y los filtros de relación, línea y envío; la ruta derivada del Worker se queda para el panel. Migración
   aditiva por el gate de § 34, copiando la firma viva de la función.

**Re-evaluar cuando** se lleve una temporada de difusión con la lista nueva: si «lo que pide» esconde los seguimientos
detrás de muchas respuestas (el umbral del plan § 10), si falta una vista compacta de una línea, y si con más de dos
personas en la difusión hace falta «quién la lleva».

## [2026-10-22] ADR-142 · Invitar a un bolo: el equipo de una noche en el tablón (comms, carril 2; enmienda ADR-099 y ADR-100 § 1)

**Contexto.** El primer corte de hilos con facetas (ADR-099, ADR-106) está en producción, pero un técnico de una noche
no tenía cómo entrar en el tablón de su bolo sin entrar en el proyecto entero, y una membresía de bolo no dejaba leer
la ficha de sus funciones: el tablón era inalcanzable. Plan con las alternativas:
`build/plans/2026-10-22-comms-threads-facets.md`. Marco aprobó el 22-10 las cuatro recomendadas de su § 7 («apruebo
todo»). Las tres fases de construcción están en producción el 22-10: esquema (`20261022100000_bolo_membership`),
pantalla de acceso (`20261022150000_guest_no_task_availability_writes`, `20261022150100_bolo_access_for_screen`) y el
marco de `/h` para un guest (`37383873`, sin migración).

**Decisión.**
1. **Se invita al bolo con paquete, y «quién va» lo propone, no lo da** (alternativa a del plan). Una invitación de
   bolo (`workspace_invitation.bolo_id`, `bolo_preset`) no lleva proyecto, deja a la persona como `guest` del espacio y
   le da una membresía de bolo con **Mínim** (solo el General) o **Equip** (el tablón con Técnica, Logística, Comidas y
   Hoja de ruta). Coordinació y Direcció no existen a nivel de bolo. Bajo el tablón de la función, «Acceso al bolo» dice
   quién entra por el bolo, qué invitaciones esperan y quién va a una función sin leer el tablón («Pau va y no lo ve ·
   Invitar»); nunca se da acceso porque alguien va (ADR-103). Quitar del bolo (`revoke_membership`) y revocar una
   invitación los hace quien podría haberla dado o el admin.
2. **Caduca sola**: con `expires_with_bolo`, la membresía deja de valer al acabar el día siguiente a la última función
   viva del bolo, en la zona del espacio, calculado cada vez (si el bolo se mueve, el acceso se mueve con él); sin
   funciones con fecha no caduca hasta que se quite. «Cambiar la fecha» (`set_membership_expiry`) pone un último día a
   mano o ninguno, y entonces deja de seguir al bolo; solo lo hace quien está por encima del bolo (proyecto o línea) o
   el admin, no otro invitado. La caducidad se aplica en `private.chain_memberships`, el embudo de toda lectura por la
   cadena: una membresía caducada no da nada. El enlace de la invitación caduca a los 7 días y solo lo acepta su correo.
3. **La membresía de bolo lee sus funciones por la cadena, sin dinero.** `performance_select` suma
   `private.model_container_verb_at` (línea, bolo, función), lo que ya decía ADR-100 § 1 («ver la producción es el
   acceso al contenedor»), aplicado donde la cadena se quedaba corta. La función no lleva dinero (ADR-087),
   `performance.bolo_id` sigue fuera del grant por columnas y `bolo_select` sigue en `read:money`. `venue_select` suma
   solo la sala de esas funciones, nunca el directorio (ADR-124). La migración fotografió lo que leía cada membresía real
   antes y después y abortaba si cambiaba.
4. **Un guest no escribe tareas ni disponibilidad del espacio**, ni las suyas: no las lee (ADR-104) y ninguna pantalla
   suya las enseña. `task_insert/update`, `availability_block_insert/update` y sus cuatro RPC pasan de
   `is_workspace_member` a `is_workspace_internal_member`; `venue_insert/update`, igual. Para owner, admin, member y
   viewer no cambia nada. Cierra el hueco de la fase 1: un UPDATE ciego por PostgREST dejaba al técnico reescribir
   tareas que no veía.
5. **El marco de `/h` para un guest** (`$lib/workspace-role.ts`): «guest» es por espacio, no por persona (al darse de
   alta tiene su propio espacio). Cada puerta (crear proyecto, tarea, disponibilidad, feed de calendario, plan, ⌘K que
   crea) sale solo donde su rol escribe y apunta a ese espacio; Ajustes abre en su espacio propio y, en el de la
   compañía, solo enseña su perfil. Su función sale en el Planner y en Hoy, se ubica por el `workspace_id` de la propia
   función (el proyecto no le llega) y su ficha es de solo lectura. La pantalla nunca decide datos: solo evita ofrecer
   una puerta que daría 403.
6. **Hoy dice «Tablón · N nuevos»** en «Lo siguiente» cuando el tablón de esa función tiene nuevos, a cualquiera que lo
   lea, y abre la ficha en `#board`. Sin avisos ni correo.
7. **La regla del techo vale también para invitar al bolo** (ADR-085 § 10, ADR-100 § 3, ADR-104): crea la invitación
   (`create_bolo_invitation`) quien puede dar ese paquete en ese bolo, no solo el admin, y aceptarla vuelve a comprobar
   el techo de quien invitó. Así, **quien tiene Equip en el bolo, invitado incluido, puede invitar a otros con Equip.**
   Se acepta: es el mismo techo que en proyecto, y lo que da nunca pasa de lo que tiene.
8. **Hour no envía todavía el correo de invitación**, tampoco en las de espacio: crear la invitación deja un enlace
   para copiar y mandar a mano. Los avisos por correo quedan fuera de este corte.
9. **Lo siguiente es Facetas del espacio en Ajustes** (plan § 3.5, fase 4), por delante de los hilos de proyecto y
   línea y de los avisos por correo.

**Sabido y abierto:** el Tablero del Planner no enseña la función de un guest, porque agrupa por proyecto y el guest no
lo lee.

**Re-evaluar cuando** haya bolos en `muk-cia` y un técnico de verdad entre por una invitación: si el «día después de la
última función» es corto o largo, si invitar con Equip desde un invitado se usa o molesta, y si hace falta el correo
de invitación.

## [2026-10-22] ADR-143 · Fusión de persona: dos dossiers del mismo espacio en uno, solo admin, deshacer 30 días (enmienda ADR-107)

**Contexto.** ADR-107 dejó un caso abierto: la cuenta que acepta una invitación ya es otra persona, y el dossier de la
invitación queda sin enlazar, dos `person_id` para el mismo ser humano. Marco decidió el 14-10 que se resolviera con
una fusión explícita que confirma un admin. Plan con el estado de producción y las alternativas:
`build/plans/2026-10-22-person-merge.md`. Marco aprobó el 22-10 las seis recomendadas de su § 11 («apruebo todo»). Las
tres fases están en producción el 22-10: esquema y RPC (`20261022130000_person_merge`), la pantalla de fusión
(`4a8639b8`) y el aviso (`20261022180000_person_merge_notices`, `190d5ff0`).

**Decisión.**
1. **Se fusiona el dossier dentro de un espacio**, no la persona global ni un alias. Dos dossiers del mismo espacio,
   uno se queda (`keep`) y otro desaparece (`drop`): cada fila de ese espacio que apunta a `drop` pasa a `keep`
   (reparto, cambios de reparto, equipo técnico, disponibilidad, «voy», contactos de conversación, «lo conozco», notas,
   invitaciones, destinatarios de envío); `drop` se borra en blando con `merged_into`, su slug pasa a
   `keep.previous_slugs` y sigue abriendo la ficha, y la persona global no se toca. Otros espacios no cambian. Un choque
   de unicidad deja una sola fila (`retired`, o `merged` en la que absorbe, con su antes guardado). Si `keep` es la cuenta de
   alguien del espacio sin dossier en él, el dossier se crea con los datos de `drop`.
2. **Solo el admin del espacio** fusiona y deshace (`is_workspace_admin`), no quien puede crear dossiers: la fusión
   mueve notas ajenas y contactos de conversaciones. La persona fusionada no confirma. La persona de una cuenta siempre
   se queda: si `drop` tiene cuenta y `keep` no, se intercambian solos; si las dos tienen cuenta, se rechaza (22023).
   Un dossier que el admin no puede leer no se fusiona (42501, el mismo error que uno que no existe).
3. **La vista previa enseña lo que el admin ve, y lo que no ve se mueve sin contarse.** `preview_person_merge` es
   SECURITY INVOKER (cambio sobre el plan, que la hacía DEFINER): sus recuentos son exactamente lo que la RLS deja leer
   a quien llama (ADR-099 § 4), y las notas, solo las suyas. Notas privadas ajenas, «lo conozco» sin compartir y
   contactos de conversaciones privadas ajenas pasan a `keep` igual. La lista de lo movido (`person_merge_row`) no tiene
   grant a nadie, tampoco al admin, y nunca guarda el cuerpo de una nota. El guard de `note` deja cambiar `person_id`
   solo dentro de una fusión en curso y fuera de los roles de PostgREST.
4. **El admin elige nombre, email y teléfono** donde las dos fichas tienen valor; los campos vacíos de `keep` toman los
   de `drop`. Un dossier lleva un solo email: la confirmación dice que el otro «deja de traer correo a Hour». Varios
   emails por dossier, si hace falta, es otra tarea.
5. **Deshacer dura 30 días y se hace una vez** (`undo_person_merge`): revive `drop`, devuelve `keep` a como estaba y
   cada fila a su sitio. Lo creado sobre `keep` después se queda en `keep` y lo que se borró después se salta (la
   pantalla dice cuántas). Una fusión deshecha no se rehace: se fusiona otra vez. Si `keep` se fusionó después en otra,
   hay que deshacer esa antes. Tras fusionar, el aviso lleva «Deshacer»; la ficha que se queda dice «Fusionada con X el
   día · Deshacer la fusión» mientras quepa el plazo.
6. **El aviso de una invitación aceptada sin unir** sale en la ficha del dossier (la franja «Falta», ADR-139 § 2,
   «Unir con X») y en Ajustes › Equipo («Sin unir», junto a «Fusiones recientes» con su «Deshacer»), de la misma lectura
   (`list_unmerged_invitations`, solo admin), deducida sin columna nueva. No va a Hoy: no corre prisa y nada se rompe
   mientras no se une. «Unir» abre la fusión con las dos fichas ya elegidas.
7. **Una fusión deshecha no vuelve a avisar** (decisión del coordinador): `list_unmerged_invitations` deja fuera la
   invitación o la pareja que ya se fusionó una vez, aunque se deshiciera. Deshacer dice «no es la misma», y el aviso no
   insiste.
8. **Los pins del Planner siguen a la ficha que se queda:** un `pe:<drop>` guardado en el navegador se cambia por
   `pe:<keep>` al leerlo (`resolve_merged_persons`, que sigue la cadena hasta 8 saltos y solo resuelve hacia fichas que
   quien llama ya ve).

**Enmienda a ADR-107, «Caso abierto».** Queda resuelto así: aceptar la invitación sigue sin fusionar sola; el admin ve
el aviso y une con esta fusión. «Sin reescribir historial» deja de valer en ese caso: la fusión sí reescribe el
`person_id` de las filas del espacio, y `audit_log` conserva lo que pasó.

**Re-evaluar cuando** la primera persona real entre en dos espacios (Anouk en `muk-cia` y en el suyo): si el aviso en
la ficha y en Ajustes basta, si 30 días es el plazo, y si perder el segundo email pide varios emails por dossier.

## [2026-10-24] ADR-144 · Los datos se quedan en el dispositivo: Hour abre con lo último conocido y se borra al salir

**Contexto.** Cada apertura empezaba en blanco: la caché de TanStack Query vivía en memoria y moría con la pestaña, y
el marco de `/h` esperaba a `/api/auth/session` antes de pintar. Diagnóstico del 24-10
(`build/coordination/load-speed/diagnosis.md`, Chromium 1228 como iPhone 390×844, CPU ×4): en una reapertura el marco
pintaba a los 0,5 a 1,2 s y el contenido llegaba a los 0,9 a 3,7 s (Hoy: 3,1 a 3,7 s), siempre detrás de la cascada
de red. Medido de nuevo contra producción `7c1de016` antes de este cambio: contenido a los 1,5 a 3,4 s en slow4g (Hoy
3,1; Planner 1,7; Conversaciones 3,4; Cuentas 1,5) y a los 2,3 a 3,6 s en fast3g, con el marco pintado a los 0,6 a
1,2 s: entre 0,8 y 3,1 s de pantalla sin datos después del marco en cada reapertura, y lo mismo en la primera
apertura tras la hora.
Marco eligió el 24-10, de tres opciones, guardar todo en el dispositivo.

**Decisión.**
1. **Todas las respuestas de lectura se guardan en el dispositivo**, Cuentas incluida: la caché de consultas entera se
   deshidrata a IndexedDB (`hour-offline` › `query_cache`, un registro) y se hidrata antes de que monte la lente. La
   pantalla pinta lo último conocido y las consultas revalidan detrás (stale-while-revalidate, lo que TanStack ya hace
   cuando una consulta tiene datos). Implementación propia y pequeña sobre `dehydrate`/`hydrate`
   (`$lib/offline/query-cache.ts`), sin el paquete de persistencia: se necesitaba controlar el dueño, el borrado y el
   orden frente al probe de sesión. Sustituye al `read_cache` por URL de `$lib/offline/db.ts`, que nunca se usó
   (esquema v2).
2. **Qué no se guarda:** mutaciones, consultas que no han acabado bien y las que se marcan `meta: { persist: false }`.
   Los tokens no pasan por TanStack: siguen en memoria del módulo de sesión, como antes.
3. **Cuándo vale un registro** (el «buster»): el build que lo escribió (el SHA de `/health/live`; un build sucio solo
   vale para sí mismo), su usuario (`sub`), los espacios y el rol en cada uno, y una edad de 7 días como máximo (cada
   consulta también). Build o edad distintos: se borra al leerlo. Espacios o rol distintos solo se saben cuando la red
   responde: entonces se vacían todas las demás consultas y se vuelven a pedir. Escritura como mucho una vez por
   segundo y al pasar la app a segundo plano. `gcTime` de 24 h para que una consulta no vista en la sesión no se caiga
   del registro.
4. **El marco no espera a la sesión si hay registro:** guarda también el usuario de la sesión (`sub`, `email`, `name`,
   lo que devuelve el probe, nada secreto), pinta con él y deja el probe detrás; la apertura desde la pantalla de
   inicio (`/`) entra directa. El probe manda: si responde 401 (sin refresh posible), se borra todo y se va a
   `/login`; si no responde (sin red, 5xx, límite), se queda lo último conocido. Pintado desde la caché, las lecturas
   esperan al probe en vez de recoger un 401 cada una en la primera apertura de la hora.
5. **Se borra** (registro, memoria y usuario guardado) al cerrar sesión, cuando el servidor rechaza la sesión, al
   entrar como otro usuario (el login reclama el registro y lo borra si es de otro) y cuando cambia el build.
6. **Nada nuevo en pantalla:** lo restaurado puede tener unos segundos o días; no había un indicador de «actualizando»
   y no se añade uno. Las páginas que esperan a `isPending` pintan contenido al momento.
7. **Desactivado bajo navegador automatizado** (`navigator.webdriver`, como el service worker) salvo que la página lo
   pida (`hour.e2e.device-cache` en `localStorage`): una recarga en un E2E sigue probando lo que guardó el servidor.
   `tests/device-cache.spec.ts` lo activa y prueba pintar antes del probe, el borrado al salir y el cambio de usuario.

**Privacidad.** Contactos, conversaciones, cachés, facturas y cobros quedan en el teléfono o el ordenador en IndexedDB
**sin cifrar**, como en una app nativa: los protege el bloqueo del dispositivo y se borran al cerrar sesión. Un
dispositivo perdido sin código expone lo último visto hasta 7 días. Cifrar con una clave de sesión no protege nada
mientras la clave viva en el mismo navegador; se descartó.

**Alternativas.** (a) Todo menos el dinero: Cuentas seguiría abriendo en blanco y el dinero es lo que más se mira de
pasada; Marco no quiso partir la regla. (b) Nada en el dispositivo y solo arreglar endpoints y cascada (propuestas 2 y
3 del diagnóstico): baja el techo pero cada apertura sigue esperando a la red. Las dos siguen siendo compatibles con
esto: la 2 y la 3 aceleran la revalidación.

**Resultado medido** (mismo arnés; el después en `vite dev` contra la Supabase de producción, así que el FCP de dev no
se compara con el de producción: lo que se compara es contenido menos montaje):

| Contenido menos montaje (ms), reapertura / reapertura tras la hora | slow4g antes | slow4g después | fast3g antes | fast3g después |
|---|---|---|---|---|
| Producción `7c1de016` (antes) · Hoy | 2436 / 2399 | | 2462 / 3099 | |
| Producción · Planner | 1161 / 1162 | | 1378 / 1489 | |
| Producción · Conversaciones | 2746 / 1253 | | 1285 / 1221 | |
| Producción · Cuentas | 807 / 954 | | 1210 / 1191 | |
| `vite dev` · Hoy | 2283 / 2642 | 0 / 0 | 3022 / 2470 | 0 / 0 |
| `vite dev` · Planner | 1571 / 1136 | 0 / 0 | 2131 / 2210 | 0 / 0 |
| `vite dev` · Conversaciones | 1255 / 1305 | 0 / 0 | 1632 / 1671 | 0 / 1 |
| `vite dev` · Cuentas | 503 / 632 | (1316) / 0 | 1672 / 1746 | 0 / 0 |

Con la caché, el contenido está al montar la lente: en producción eso será el FCP de la reapertura, 0,6 a 1,2 s, en vez
de 1,5 a 3,6 s (estimado: el despliegue no se ha medido). Los 401 de la primera apertura tras la hora siguen siendo 3,
los del marco; las lecturas de la lente esperan al probe. El (1316) de Cuentas slow4g es un frío que no llegó a
cargar en `vite dev` (el arnés agotó su tiempo), así que no había nada guardado. Hoy necesitó un arreglo: sus cobros
se piden «desde tu última visita» y la clave cambia en cada apertura; ahora pinta con la respuesta anterior recortada
(`paymentsSinceEarlier`) mientras llega la nueva.

**Cómo se revierte.** Quitar `startQueryCache` de `src/routes/h/+layout.svelte` y el atajo de `src/routes/+page.svelte`
deja la app como antes (el marco vuelve a esperar al probe). Para borrar lo que ya está en los dispositivos, dejar
una versión con `wipeQueryCache()` al arrancar, o subir `DB_VERSION` y borrar `query_cache` en el `upgrade`. Un deploy
ya invalida todos los registros por el buster.

**Re-evaluar cuando** haya usuarios externos en la beta (si el borrado al salir basta para su política de datos) o
el registro de `muk-cia` pese lo bastante como para notarse al escribir.

> **Amended by ADR-146 (2026-10-29), solo en § 6 y solo en Ahora.** Ahora dice cuándo se actualizó lo que pinta, en
> una línea, sin red o con datos de más de una hora; y el marco precarga la hoja de ruta de las funciones de hoy y
> mañana, así que el dispositivo guarda también lo que aún no se ha abierto. Fuera de Ahora, § 6 sigue igual.

## [2026-10-24] ADR-145 · Densidad: un bloque vacío no se pinta, las «i» de cabecera van al «?», mono mayúsculas solo en cabeceras y una escala de móvil (enmienda ADR-127 § 4 y ADR-139 § 2)

**Contexto.** Marco (24-10): en el móvil todo pesa. Revisión de las cuatro pantallas a 390×844 contra producción, con
el usuario E2E (`build/coordination/density-review/review.md`, fuera de git, con capturas y JSON). La causa no es el
blanco y negro ni el copy: cada bloque se pinta entero aunque esté vacío y cuesta cuatro piezas (etiqueta en mono
mayúsculas, raya, «i», frase de vacío), y el contenido va a 11,7 px, casi igual que sus etiquetas. Cifras de la
revisión: alto total Hoy 844, Planner 1509, Difusión 5937, Cuentas 1058; de 14 a 18 estilos de texto por pantalla;
21 «i» en las cuatro (3 + 6 + 6 + 6); Planner con 6 bloques y 5 a cero, Difusión con 4 de 4; el marco fijo (barra,
fila «Ámbito», barra de lentes) se come 156 px, un 18 % de la pantalla. Marco aprobó las diez recomendaciones el 24-10.
Este ADR recoge las cinco transversales (1, 2, 6, 7 y 8 de la revisión); las de cada pantalla (3, 4, 5, 9 y 10) van
en sus carriles.

**Decisión.**
1. **Un bloque con nada dentro no se pinta** (escritorio y móvil): ni cabecera, ni raya, ni frase de vacío. La regla
   vive en `$lib/dashboard-blocks.ts` (`blockDrawn`, `screenQuiet`) y cada bloque de las cuatro lentes le pregunta.
   Un bloque cuya lectura falla sí se pinta, y dice que ha fallado (ADR-096 § 6). Mientras carga no se pinta (la lente
   lo dice en su `aria-busy`; casi siempre llega del dispositivo, ADR-144). Si una pantalla se queda sin ninguno, una
   sola línea: en Hoy, «Todo al día.» cuando «Te espera» y «Ha cambiado» están a cero. Se dejan de pintar a cero: Hoy
   «Te espera» y «Ha cambiado»; Planner «Por decidir», «Choques», «Sin cerrar» y «Fuera»; Difusión «Esperan respuesta»,
   «Se mueve», la temporada y «Sin noticias»; Cuentas «Lo que entra». Se quedan aunque estén a cero, porque su cero es
   el dato (la revisión los mantiene): las tres cifras de La temporada en Hoy, la rejilla del Planner, las cuatro
   cifras y «Pide atención» de Cuentas. Calma no cambia: es su propia composición y sus líneas dicen lo que oculta.
   Las fichas tampoco: allí «lo vacío en una línea» de ADR-139 § 2 sigue, porque el hueco es donde se escribe.
2. **Las «i» de cabecera de las cuatro lentes van al «?»** (escritorio y móvil). El «?» de cada lente abre su tarjeta
   con «Qué es cada cosa»: el texto de cada «i», bloque a bloque y en el orden de la pantalla
   (`SECTION_CONCEPTS` en `$lib/help.ts`), abierto cuando lo trae el «?» y plegado en la bienvenida de la primera vez.
   Salen las del ámbito, «Te espera», «Ha cambiado», «Por decidir», «Choques», «Sin cerrar», «Huecos», la leyenda de
   la rejilla (opción, deducida), las cuatro de Difusión, las tres cifras de Cuentas y la de «bolo» en su libro. La
   instrucción «pulsa una línea o un estado para filtrar» sale de la cabecera de la temporada y va también al «?».
   Se quedan las «i» de las fichas y los formularios (relación, «lo conozco», hoja de ruta, oficio...) y la de la
   pregunta «¿vas?» de Lo siguiente, que acompaña un dato y no una cabecera. La del filtro «Relación» de Difusión la
   quita el carril de los filtros de Difusión.
3. **Mono mayúsculas solo para la cabecera de bloque** (escritorio y móvil). La etiqueta de un campo (`.field__label`,
   formularios y fichas), «Ámbito» y el tipo de una pastilla del ámbito pasan a la letra del cuerpo, en su caja; la
   unidad de las cifras de Cuentas («EUR») también. Las filas («SIGUIENTE»), la tira de cifras del Planner y la fecha
   de Hoy las cortan sus carriles (la tira y la fecha desaparecen).
4. **Una escala de móvil** (solo bajo 48 rem; escritorio igual). En `tokens.css`, bajo 48 rem `--text-s` toma el
   paso del cuerpo (`--text-m`, 14 px) y los dos pasos más pequeños quedan en 11: contenido a 14, etiquetas a 11, y
   cinco tamaños (11 · 14 · 16,8 · 20,2 · 24,3) en vez de seis más una tira a 9,5 y 8,5.
5. **En el móvil, sin acotar, la fila «Ámbito» entra en la fila del título** (solo móvil): «Todo», en la pastilla
   discontinua de «+ acotar», va antes del «?» (`LensHeader`, `lenshead__scope`) y abre la misma paleta
   (`$lib/scope-door.ts`); la barra del ámbito no se pinta. Acotado, la barra vuelve, porque entonces dice algo
   (ADR-139 § 6). En escritorio la barra sigue donde estaba.

**Medido** (mismas cuatro pantallas, mismo usuario, 390 con táctil; antes en producción `972eb5db`, después en
`vite dev` contra la Supabase de producción; capturas en `build/coordination/density-review/shared/`, fuera de git):
Hoy 844 → 844 px (sin la fila del ámbito ni «Te espera» ni «Desde»), Planner 1509 → 1207, Difusión 5770 → 5535,
Cuentas 1058 → 981; «i» en `main` 3/7/6/5 → 0/0/1/0 (la que queda es la del filtro «Relación»). Estilos de texto
distintos en móvil: Hoy 10 → 6, Planner 15 → 14, Difusión 15 → 13, Cuentas 14 → 11. El objetivo de unos siete por
pantalla no se cumple aún en Planner, Difusión y Cuentas: lo que sobra es la tira de cifras, las filas de Difusión y las
cajas de Cuentas, que son de sus carriles.

**Cómo se revierte.** Cada punto por separado. 1: devolver los `{#if}` de cada bloque a su rama de vacío
(`EmptyLine`) y borrar `dashboard-blocks.ts`. 2: volver a pasar `concept` a cada `BlockHead` y los `ConceptHint` de
la leyenda, el ámbito y Cuentas; quitar `SECTION_CONCEPTS` y el `details` de `FirstVisitCard`. 3: devolver
`.field__label` al grupo de `.eyebrow` en `base.css`. 4: borrar el bloque «THE PHONE'S TYPE SCALE» de `tokens.css`.
5: borrar `lenshead__scope` (`LensHeader`, `base.css`), `scope-door.ts` y la regla que oculta `.shell__lenschrome` en
`ScopeBar`.

**Re-evaluar cuando** los carriles de cada pantalla estén dentro: contar otra vez los estilos por pantalla, y si con
calma y sin calma el vacío de Hoy en una línea se entiende.

**Fase 2: las pantallas (2026-10-24, carril `claude/density-screens`; puntos 5, 9 y 10 de la revisión).**
1. **Planner** (escritorio y móvil). Sale la tira de cifras de la Temporada («12 semanas · 0 funciones · ... · 79
   noches libres»): el título ya dice el horizonte y cada cifra es un bloque de debajo. Sin ella, en la Temporada el
   bloque de las dos líneas (cola y ventana) no se pinta salvo que calma o un reparto deducido tengan algo que decir;
   en Día, Agenda, Mes y Tablero sigue entero. Sus dos tamaños pasan a la escala (`--text-xs` y `--text-2xs`, antes 11
   y 9,5 px fijos). En una columna, sin nada que decidir, la rejilla ya no reserva la fila vacía de «Por decidir».
   **Solo móvil:** «＋» y «⋯» van en la fila de las vistas; las cinco palabras, «＋ FECHA» y «⋯» medían 373 px en una
   fila de 349, así que en el teléfono el botón queda en el cuadrado de «⋯» con su «＋» y la palabra «fecha» es su
   nombre, oído y no dibujado, y las vistas se acercan a `--space-s`. El tablero pone su dial debajo.
2. **Cuentas** (escritorio y móvil). Las cuatro cifras sin caja (etiqueta, cifra y, si hay, su frase); la moneda la
   escribe el idioma («0 €», `fmtCurrency`), no «EUR»; sin frase bajo un cero (por cobrar, por facturar y entra en 30
   días sin nada; la temporada sin vendido pierde frase, barra y leyenda). Un solo selector de temporada, el `select`
   nativo con el aspecto de la línea («temporada 26-27 ▾»), en vez de todas en fila y la obra detrás. «Lo que entra»
   ya no se pintaba vacío (§ 1). La rejilla 2×2 sigue solo en el móvil. **Solo móvil:** el importe de una fila del
   libro y de «Pide atención» pasa de mono a 14 a la letra del cuerpo con cifras tabulares (con la escala del § 4 pesaba
   más que la sala); la fecha sigue en mono a 11.
3. **Hoy** (escritorio y móvil). Fuera la línea fecha · hora (la dice el reloj de la barra) y «Planificador →» de Lo
   siguiente (la barra de secciones ya va ahí). Saludo y titular en una sola línea y un estilo, el saludo una tinta
   más clara («Buenas noches, Marco. Hoy no hay nada en el plan»); «+ Tarea» queda solo en la línea de debajo, y sin
   espacio donde escribir no hay línea. Las tres puertas de La temporada sin caja: filas con una raya entre ellas.
4. **Fuera de escala.** El triángulo de los estados (`.status-caret`, base.css) pasa de `0.8em` (8,8 px en cada fila
   de Difusión) a `--text-2xs`: en el móvil coincide con su insignia. Es una pieza compartida (tabla de
   conversaciones, ficha de función, temporada de Cuentas); solo cambia su tamaño.

**Medido** (mismo método que la fase 1: usuario E2E, antes en producción `7da9de0c`, después en `vite dev` contra la
Supabase de producción; `build/coordination/density-review/screens/`, fuera de git). Alto a 390: Hoy 844 → 844,
Planner 1207 → 1066, Difusión 2303 → 2303, Cuentas 981 → 896; a 1440: Planner 1269 → 1202, el resto en el alto de la
ventana. Estilos de texto en móvil: Hoy 6 → 6, Planner 14 → 13, Difusión 11 → 10, Cuentas 11 → 10; en escritorio
Hoy 10 → 9, Planner 15 → 14, Difusión 14 → 14, Cuentas 13 → 14 (el triángulo del selector). El objetivo de siete
solo lo cumple Hoy. Lo que queda por encima es de piezas que este carril no toca: en el Planner la rejilla (días de
la semana en mono mayúsculas frente a los números, el hoy en negrita, las cifras del título rectas) y la leyenda
bajo ella (fuera del diálogo «Leer las marcas» faltan gira, fuera y por decidir); en Cuentas las etiquetas y cifras
de `Chip`; en Difusión, sus filas.

**Cómo se revierte.** 1: devolver el bloque `{#if view === 'overview' ...}` de la línea de ventana y quitar
`factsDrawn` (`routes/h/planner/+page.svelte`), y la regla móvil de `CalToolbar` y `.ov__grid:not(:has(...))` de
`SeasonOverview`. 2 y 3: los `{#if}` y estilos de `routes/h/books/+page.svelte`, `routes/h/desk/+page.svelte`,
`DeskNext` y `DeskSeason`; las claves de i18n borradas (`books.season_word`, `books.fig_*_none`,
`planner.season_weeks`, `season_perf(s)`, `season_to_decide`, `season_unclosed`) están en la historia de git. 4: el
`font-size` de `.status-caret`.

> **Nota a ADR-144 § 3 (2026-11-01):** superseded by ADR-158. El registro ya no se ata al SHA del build sino a `CACHE_SCHEMA`, que se sube a mano cuando cambia la forma de lo guardado.

> **Nota a ADR-144 § 6 (2026-10-29):** sí hay un indicador de «actualizando», pero solo cuando la persona tira hacia abajo en el móvil (pull to refresh, `6872b3cf`). La pantalla sigue sin avisar cuando refresca sola detrás.

> **Amended by ADR-152 (2026-10-31), § 5.** «Todo» en la fila del título vale en todos los anchos, no solo en el
> móvil, y acotado la barra ya no vuelve: la misma pastilla dice lo acotado (una hoja en el móvil, un desplegable en
> escritorio). `ScopeBar` está borrado.

## [2026-10-29] ADR-146 · «Ahora»: el día de bolo en una pantalla, un modo de Hoy (enmienda ADR-136 § 1 y ADR-144 § 6)

**Contexto.** Marco trabaja de técnico en gira (Gota, Komunumo, Avi, MaMeMi) y pidió, sobre todo para el iPhone, un
botón o modo que enseñe solo lo que importa en ese momento. Investigación y wireframes en
`build/coordination/ahora-mode/` (`research.md`, `wireframes.html`, fuera de git). El motor ya existía: el pulso
(`$lib/pulse`) es de la persona y de todos sus espacios, la hoja de ruta proyecta por rol y los datos se quedan en el
dispositivo (ADR-144). Faltaba la pantalla, que el pulso leyera los tramos de viaje y que lo del día estuviera en el
teléfono sin haberlo abierto. Marco aprobó el 29-10 la v1 con las seis decisiones recomendadas. Carril `claude/ahora`.
Sin migración.

**Decisión.**
1. **Ahora es un modo de Hoy, no una lente.** Ruta `/h/desk?mode=ahora` (el estado va en la URL: recargar lo
   mantiene). El selector sigue marcando Hoy. En el móvil (< 48 rem) cubre el marco entero, barra de secciones
   incluida, como el vistazo y los diálogos (ADR-140 § 4), con «Salir» arriba y tres acciones abajo, a la altura del
   pulgar: **Llamar**, **Mapa** y **Hoja** (la hoja de ruta). En escritorio es la misma columna dentro de la página, a
   la medida de lectura, sin capa encima. Lo pinta `AhoraView.svelte`; la lógica es `$lib/ahora.ts` (pura, con
   tests).
2. **Se entra con un botón fijo y una sugerencia; nunca entra solo.** El botón «Ahora» va en la fila del título de Hoy
   (`titleAside`) mientras haya algo tuyo en las próximas 48 horas (lo vacío no se pinta, ADR-145 § 1). El día de bolo,
   «Lo siguiente» lleva una línea encima de su tarjeta («Hoy de bolo en Girona · Abrir Ahora →»). Se sale con «Salir»,
   que vuelve a Hoy. La app instalada abre directa en Ahora si se quedó abierto ese mismo día (`hour.ahora` en
   `localStorage`, leído por `/`); volver a Hoy lo olvida.
3. **Frescura sin red, y precarga.** Una sola línea («actualizado a las 9h40») solo cuando no hay red o lo más viejo
   en pantalla tiene más de una hora (`freshnessShown`). El marco de `/h` pide al abrir la app la hoja de ruta de cada
   función de hoy y mañana (`useAhoraPreload`), así que está en la caché del dispositivo aunque Ahora no se abra nunca;
   los tramos viajan con el feed de fechas del pulso (`/api/dates?stages=1`). Enmienda ADR-144 § 6 solo para Ahora.
4. **Hotel, aparcamiento y acceso de carga: claves fijas en `performance.logistics`, sin migración.** Canónicas
   `hotel`, `parking` y `load_access`. Se reconocen sin mayúsculas ni acentos, con las palabras que ya se escriben en
   «Detalles» en los cuatro idiomas: `hotel`, `accommodation`, `alojamiento`, `allotjament`, `hébergement`;
   `parking`, `aparcamiento`, `aparcament`, `estacionamiento`, `stationnement`; `load_access`, `acceso de carga`,
   `accés de càrrega`, `carga`, `càrrega`, `accès de chargement`, `chargement` (`LOGISTICS_KEYS` en `$lib/ahora.ts`).
   El valor puede ser texto o un objeto (se junta con «·»). Ahora las pinta en el bloque de la sala cuando están; el
   resto de líneas sigue en «Detalles».
5. **Se llama «Ahora», y el botón del Planificador que vuelve a hoy (ADR-136) pasa a «Hoy»** en los cuatro idiomas
   (`planner.now`: Hoy · Avui · Today · Aujourd’hui). Los specs lo buscan por clase (`.cal__now`), no por el texto: no
   cambian.
6. **Qué hoja de ruta lee.** Pide `full` en los espacios donde la persona es del equipo interno y `tech_manager` donde
   es invitada (`ahoraRoadsheetRole`). El servidor lo aplica (`roadsheetRoleFor` en el endpoint de la hoja de ruta):
   `full` solo lo recibe un owner, admin, member o viewer del espacio de la función; cualquier otro (un invitado de
   bolo, ADR-142, o un login sin fila de membresía) recibe el corte del técnico, sin notas internas ni programador. Los
   demás roles de vista previa pasan como se piden porque solo enseñan menos. Nunca hay dinero en ninguna.

**Lo que entra en la v1 (sin cambios de esquema).**
- **Ahora y lo siguiente con cuenta atrás en minutos**, redondeada hacia arriba y recalculada cada minuto. La cifra
  grande es la cuenta atrás a lo siguiente cuando falta una hora o menos («Función · en 30 min»); si no, lo que
  estás haciendo y hasta cuándo («Carga · hasta las 17h · prueba de sonido en 2 h 50 min»). El día es el de trabajo:
  lo tuyo de hoy, y cuando todo ha acabado, mañana; una sola línea de timeline con el viaje y el bolo en orden.
- **Los tramos del día** con salida, modo, origen y destino, llegada y su localizador (`reference`). **El pulso y «Lo
  siguiente» leen `travel_stage`**: un día de viaje se nombra por su primera salida (el tren de las 9h12, no «viaje»),
  dentro de un tramo el pulso dice el modo hasta la llegada, y la tarjeta de un viaje lista sus tramos. Un viaje ya
  llegado se pliega a una línea.
- **La sala** con su dirección y el enlace a Apple Maps (`maps.apple.com/?q=`, abre la app en el iPhone).
- **A quién llamar**: el primer contacto de `venue.contacts` cuyo `role` libre diga técnico (técnic, tech, regie,
  regidor, stage, luces, sonido...), si no producción, si no el principal (el primero), y entre ellos primero los que
  tienen teléfono (`venueCall`). Sin teléfono se nombra y no hay «Llamar».
- **La escaleta restante**, con lo pasado plegado. **Dos kinds nuevos de `schedule_slot`: `doors` y `curfew`**
  (`kind` es texto: sin migración). Tienen palabra en los cuatro idiomas (`desk.anchor_doors`, `desk.anchor_curfew`),
  la escaleta los ofrece al escribir y los reconoce («Puertas», «toc de queda»), el pulso los nombra y `curfew` cierra
  la hoja como `wrap`. En la tira del día son marcas sin rótulo, como un momento libre.
- **El equipo de hoy**: reparto y equipo de la hoja de ruta con teléfono a un toque, y quién ha dicho «voy»
  (`commitment_person`).
- **Detalles plegados**: técnica, logística, acogida y, para el equipo interno, las notas de la compañía.
- **Cada bloque lleva el monograma de la compañía**: Ahora cruza todos los espacios de Marco como el pulso.

**Después (fuera de la v1).** Hotel y aparcamiento estructurados (tabla `stay` o campos de `venue` para lo que se
repite en cada visita), billetes y rider en PDF (el pipeline de ficheros a R2 de ADR-089 y `travel_stage_document`),
«qué ha cambiado» desde la última vez que miraste, escribir sin red (cola limitada) y el aviso 30 minutos antes de la
llamada (Web Push).

**Enmienda a ADR-136 § 1.** El botón que devuelve el Planificador a hoy se llama «Hoy» (antes «Ahora»): «Ahora» es
ya este modo y la fila del pulso, con el mismo sentido.

**Enmienda a ADR-144 § 6.** En Ahora sí hay algo nuevo en pantalla: la línea de frescura, solo sin red o con datos
de más de una hora. Y la caché del dispositivo deja de ser solo lo que se pidió: el marco precarga la hoja de ruta de
las funciones de hoy y mañana. Fuera de Ahora no cambia nada.

**Verificado** (29-10, `vite dev` desde el worktree contra la Supabase de producción, Chromium 1228, usuario de los
fixtures con un día de bolo plantado en `playwright` y borrado después): capturas de los tres momentos (8h30 viaje,
14h10 carga, 20h00 media hora antes) a 390×844 táctil y a 1440 en `build/coordination/ahora-mode/build/` (fuera de
git). `tests/ahora.spec.ts` (entrar desde Hoy, bloques, recargar, «Salir», el móvil tapa la barra) 2/2 contra ese
origen. Unitarios: `ahora.test.ts`, y los nuevos de `pulse.test.ts`, `roadsheet.test.ts` y `running-order.test.ts`.

**Cómo se revierte.** Quitar el `{#if ahoraMode}` y el botón de `routes/h/desk/+page.svelte`, la prop `ahora` de
`DeskNext`, `useAhoraPreload` de `routes/h/+layout.svelte` y `landing()` de `routes/+page.svelte`; borrar
`AhoraView.svelte`, `$lib/ahora.ts` y `$lib/ahora-feeds.svelte.ts`. El `?stages=1` de `/api/dates` y la lectura de
tramos del pulso se pueden dejar o quitar por separado; `roadsheetRoleFor` conviene dejarlo (cierra `full` a un
invitado). Los kinds `doors` y `curfew` escritos ya quedan como texto: sin su palabra se leen como su clave.

**Re-evaluar cuando** Marco lo use en una gira de verdad: si la cuenta atrás de una hora es el corte justo, si el
botón en la fila del título se encuentra con una mano o tiene que ir a la barra de arriba, si el contacto deducido
acierta, y si hace falta la pantalla encendida (Wake Lock) o el aviso antes de la llamada.

> **Amended by ADR-148 (2026-10-30), solo en § 2.** La puerta de Ahora ya no va en la fila del título ni hay línea
> «Hoy de bolo en X · Abrir Ahora»: es un botón en el pie de la tarjeta de «Lo siguiente», junto a «Hoja de ruta»,
> mientras Ahora aplica (lo mismo que antes: algo tuyo en las próximas 48 horas). Sigue sin entrar solo.

> **Amended by ADR-202 (2026-11-13), en § 1 y § 2.** Ahora deja de ser una pantalla y no hay botón para entrar: el día
> de bolo la pieza de Hoy se abre con lo que enseñaba (el día, a quién llamar, carga, hotel, quién va, Llamar, Mapa y
> Hoja). § 3, § 4 y § 6 siguen: la precarga, las claves de logística y la hoja por rol. Si desaparece también en
> escritorio está abierto en ADR-202.

> **Amended by ADR-206 (2026-11-14), solo en el enlace del mapa.** «Mapa» y «Cómo llegar» abren la app de mapas que
> prefiere el dispositivo (Apple Maps, Google Maps o Waze); Apple solo es lo de antes de elegir y sin JS.

## [2026-10-30] ADR-147 · Hour deja de adivinar quién va (enmienda ADR-092 § 3 y ADR-103)

**Contexto.** Marco, 30-10, mirando Hoy: le preguntaba «¿vas?» por «Départ Manou (navette)», el viaje de otra persona,
porque está en el reparto de MaMeMi. Un `date` no tiene reparto, así que `peopleOf` metía a todo el reparto del
proyecto como «deducido» (ADR-092 § 3) y ADR-103 convertía cada deducción en una pregunta. El viaje de una persona se
volvía la pregunta de todos.

**Decisión.**
1. **Una persona está en una fila por un hecho o no está.** Por el reparto (el de una función: reparto del proyecto
   menos reemplazos, más cambios y su equipo), por su propio «voy», o nada. `peopleOf` ya no recibe el reparto del
   proyecto: `PersonLink` es `explicit | unknown` y `inferred` desaparece del eje de personas (el «deducida» de una
   gira sacada de dos tramos de viaje es otra cosa y sigue).
2. **Una fila sin nadie es una fecha de la compañía.** `unknown`, y para quien está fijado `unattributed`: se enseña
   sin preguntar y sin reclamarla como suya. Sigue sin poder leerse como «libre».
3. **El reparto del proyecto dice de quién es una fecha, no quién va.** `attributionFor` da `no` a una fecha de un
   proyecto en el que la persona no está (y a su propio «no voy», y a una función cuyo reparto no la nombra). Un
   proyecto sin nadie en el equipo es de todos. Un «voy» de otro en una fecha no la quita: la lista de una fecha es
   abierta, la de una función no.
4. **Un solo veredicto para todos.** `buildPersonAttribution` (sin `blocks`: sin inferencia no hay puerta de ausencia)
   lo leen el pulso, Ahora, «Lo siguiente» y el filtro de persona del Planificador, que ahora se queda lo que no es
   `no` y cuenta las fechas de la compañía con la cifra que ya existía («N por proyecto, sin reparto»,
   `planner.stat_unattributed`). Fuera `matchesPinnedPeople`, `buildPersonScope`, `linkOf`, `awayPersonIdsOn` y
   `awayIndex`. El feed de disponibilidad del pulso (`pulse-availability`) ya no se pide.
5. **El Tablero no adivina carriles.** Una fecha va al carril de quien dijo «voy»; sin nadie, al carril «sin reparto»
   de su proyecto. El trazo punteado y la cursiva del carril deducido se van con él.
6. **Hour no pregunta.** Fuera la banda «¿vas?» de «Te espera» (`goingAsks`, `goingItem`, `GOING_DAYS`, la
   preocupación `going`), la pregunta de la tarjeta de «Lo siguiente», la del rail y el aviso de primera vez
   `first_going`. La ayuda de «Lo deduce Hour» ya no menciona el reparto.
7. **«Voy / no voy» sigue en la ficha.** «Quién va» (`WhoGoes`) lista el reparto de una función y a quien dio su
   palabra, con «no voy» y «quitar»; «+ Voy» añade a cualquiera del espacio. Ya no lista el reparto del proyecto como
   deducido.

**Sin migración.** `commitment_person` y `set_commitment_person` no cambian.

**Cómo se revierte.** Volver `lib/people.ts`, `board-lanes.ts`, `pulse-feeds.svelte.ts`, `WhoGoes.svelte` y los
consumidores al commit anterior; las claves de i18n borradas están en el historial.

**Re-evaluar cuando** una fecha necesite reparto propio (un ensayo solo para tres músicos): entonces es una lista en
la ficha, como el de una función, no una deducción.

> **Amended by ADR-151 (2026-10-31), en § 2 y § 4.** Qué se queda depende de cada espacio: en «todo» toda la
> compañía, fechas sin nadie incluidas; en «lo mío» solo lo que es tuyo por reparto o «voy». Sin preferencia (una
> persona fijada en el Planificador) sigue esta regla.

## [2026-10-30] ADR-148 · Hoy en el móvil: la tarjeta primero (enmienda ADR-127 § 2 y ADR-146 § 2)

**Contexto.** Marco, 30-10: un día de bolo, la primera pantalla de Hoy a 390 decía lo mismo tres veces (el titular
«Hoy, función en X», la línea «Hoy de bolo en X · Abrir Ahora» y la tarjeta) y la tarjeta empezaba muy abajo, detrás
del saludo, una fila solo con «+ Tarea», «LO SIGUIENTE», esa línea y la del viaje «ANTES».

**Decisión.**
1. **El titular es el título de la tarjeta.** En el móvil (< 48 rem) el `h1` es solo el día («Hoy, función en
   Girona»), sin el saludo; en escritorio el saludo sigue delante, una tinta más suave, porque no repite el hecho.
   Cuando la tarjeta es de hoy, la cabecera «Lo siguiente» se oye pero no se ve en el móvil
   (`.visually-hidden--narrow`); en escritorio se queda, alineada con «La temporada».
2. **Fuera la línea «Hoy de bolo en X · Abrir Ahora».** La puerta de Ahora es un botón en el pie de la tarjeta, junto a
   «Hoja de ruta», con la misma regla que antes (algo tuyo en 48 horas). Ya no está en la fila del título.
3. **«+ Tarea» es un «+» en la fila del título**, en el aro del «?» (`.lenshead__act`, prop `tools` de `LensHeader`),
   con nombre accesible «Nueva tarea» (`desk.add_task`). Abre el mismo compositor en su sitio.
4. **El viaje de antes va dentro de la tarjeta**, como una línea «Antes» entre la función y sus horas.
5. Un día sin bolo Hoy pinta lo mismo, con la misma regla: si la tarjeta es de hoy, el titular la nombra y su cabecera
   no se repite en el móvil.

**Cómo se revierte.** Volver `routes/h/desk/+page.svelte`, `DeskNext.svelte`, `LensHeader.svelte` y las reglas de
`base.css` (`.lenshead__act`, `.visually-hidden--narrow`) al commit anterior.

**Re-evaluar cuando** Marco lo use en una gira: si el «+» se encuentra, y si la tarjeta de hoy necesita algo más del
titular en el escritorio.

> **Amended by ADR-202 (2026-11-13), en el móvil.** § 1: el titular está abierto (la cabecera sin validar; el boceto
> no tiene título). § 2: la puerta de Ahora desaparece con Ahora. § 3: el «+» queda en la fila del título hasta cerrar
> la cabecera (propuesto: a la cabecera de «Te espera»).

## [2026-10-31] ADR-149 · Hoy: la tarjeta es un día, lo siguiente son tres, las decisiones esperan y las puertas sin ceros (enmienda ADR-121 § 1, ADR-127 § 2 y § 7, ADR-148 § 4)

**Contexto.** Revisión de Hoy en el móvil (`build/coordination/hoy-review/proposal.md`, fuera de git, con capturas
antes y después en tres estados: día tranquilo, día de bolo y día de bolo cargado, este último también acotado a
`playwright` y a un proyecto). En un día cargado (tren a las 9h12, ensayo de otro proyecto a las 12h, función a las
20h30) Hoy perdía la función: la tarjeta era el tren, la línea de debajo el ensayo, y el titular decía «función en
Girona». La víspera de ADR-127 § 2 solo miraba las dos primeras cosas. Además Hoy no enseñaba lo que venía después de
la primera cosa, las decisiones del Planificador (dos opciones el mismo día) solo eran una cifra en su puerta, y las
puertas repetían ceros («0 por decidir · 0 días de viaje», «nada vencido») y lo que «Te espera» ya lista («N esperan
respuesta»). Carril `claude/hoy-next`. Sin migración ni endpoint.

**Decisión.**
1. **La tarjeta es un día** (`dayCard` en `$lib/pulse`). Es el próximo día en que tienes algo, titulado por su
   función si la tiene y si no por lo primero; lo demás de ese día va dentro como líneas con su hora, «Antes» lo que
   va antes de la función y «Luego» lo que va después. Generaliza la víspera de ADR-127 § 2 y la línea «Antes» de
   ADR-148 § 4. El orden es el del pulso, repetido quitando cada respuesta (`upcoming`): una sola regla para tarjeta,
   raíl y lista.
2. **«Después»: las tres siguientes de otros días**, una línea cada una (día, hora, tipo, sitio), bajo la tarjeta.
   Sustituye la línea «Luego» de 48 horas de ADR-121 § 1. En el móvil la palabra va en su propia fila para que el
   nombre tenga el ancho. Sin nada en 14 días, una sola frase: «Nada hasta el 15 ene 2031, en Testville →».
3. **Las decisiones esperan en «Te espera».** La cola de decisiones del Planificador (`decisionsFor`, el mismo motor
   que ya calculaba la puerta) entra como cuarto asunto, `decision`: «decidir · Kursaal o Apolo», o «liberar · Apolo»
   cuando un lado ya está confirmado. Espera el día en que hay que decidir (`decideBy`), y si no hay aviso el día del
   bolo; abre el Planificador en ese día. Pesa como una llamada. El margen del Planificador no las recibe (pide solo
   tareas y conversaciones). Sin el Planificador encendido, no hay.
4. **«Ha cambiado» sigue a «Te espera»**: en escritorio pasa a la columna izquierda bajo «Te espera», y en el móvil
   el orden es 1, 2, 3, 4 (antes 1, 2, 4, 3). Lo nuevo es para actuar; las puertas cierran la página.
5. **Las puertas sin ceros ni repeticiones** (enmienda ADR-127 § 7). La cifra grande se queda aunque sea cero
   (ADR-145 § 1); las pequeñas solo si no son cero: «por decidir», «días de viaje», «choques», «vivas», «vencido».
   Fuera «N esperan respuesta» de Conversaciones: esas respuestas ya son filas de «Te espera».

**Qué no cambia.** El titular (ADR-148), Ahora y su puerta (ADR-146), que la banda 1 no sigue el ámbito (ADR-096 § 5),
que Hour no pregunta quién va (ADR-147), calma. Un día tranquilo sigue con media pantalla vacía: no se rellena con
ceros.

**Lecturas.** Ninguna nueva: el pulso, el motor del Planificador y las facturas ya se leían en Hoy.

**Medido** (alto a 390 táctil, producción `5ca8d20f` antes y `vite dev` después, contra la Supabase de producción,
usuario de los fixtures, filas plantadas en `playwright` y borradas; la factura vencida solo existía en el navegador
de la captura): tranquilo 844 → 844; día de bolo 844 → 947; cargado 1002 → 1239, porque ahora están la función, las
tres siguientes y la decisión, que antes no se veían.

**Cómo se revierte.** Volver `routes/h/desk/+page.svelte`, `DeskNext.svelte`, `DeskSeason.svelte`, `DeskWaiting.svelte`
y `desk-feed.ts` al commit anterior; `upcoming` y `dayCard` de `$lib/pulse` pueden quedarse. Las claves borradas
(`desk.door_planner_sub`, `desk.door_conv_due`, `desk.door_money_none`) están en el historial.

**Re-evaluar cuando** Marco lo use una semana de gira: si tres en «Después» son pocas o muchas, si una opción que
sale en «Después» y como decisión en «Te espera» se lee como repetida, y si la banda 1 acotada a un proyecto debería
seguir el ámbito.

> **Notas de ADR-149 (2026-10-31):** enmienda ADR-121, ADR-127 y ADR-148 en lo que toca a Hoy: la tarjeta es un día, no la siguiente fila; «Ha cambiado» sigue a «Te espera»; las decisiones entran en «Te espera».

> **Amended by ADR-150 (2026-10-31), solo en § 1.** La tarjeta ya no es el día: el día es una agenda en orden y la
> tarjeta es lo de ahora (o lo siguiente) dentro de ella. «Después» sigue.

> **Amended by ADR-202 (2026-11-13), en el móvil.** § 2: «Después» pasa a ser «Coming up», una tira de fichas de día
> hasta dos semanas o diez fichas. § 4 y § 5: «Ha cambiado» y las puertas de «La temporada» salen del móvil; en
> escritorio, sin cambios por ahora.

## [2026-10-31] ADR-150 · Hoy: el día como agenda, lo de ahora abierto como tarjeta (enmienda ADR-149 § 1 y ADR-148 § 4)

**Contexto.** Marco, 31-10, eligió la opción D de `build/coordination/hoy-review/antes-opciones.html` (fuera de git):
la tarjeta-día de ADR-149 metía el tren y el ensayo dentro, bajo «Antes», y la tarjeta decía la sala en grande, que
un día de bolo ya sabes. Pidió dos cosas más: la línea grande de la tarjeta es lo que haces ahora y su hora, la sala y
la ciudad van pequeñas; y que sea igual en escritorio, no solo en el móvil. Carril `claude/hoy-agenda`. Sin migración
ni endpoint.

**Decisión.**
1. **El día es una agenda en orden** (`$lib/day-agenda`, pura y con tests): cada momento de la escaleta de una función,
   cada tramo de un viaje y cada fecha a su hora. Las filas son las del pulso (`pulseRows`, el eje de persona incluido),
   que ahora comparten el pulso, Ahora y Hoy. El día es hoy mientras algo de hoy siga en marcha o por venir; si no, el
   día de lo siguiente (el mismo `upcoming` de ADR-149).
2. **Lo de ahora, o lo siguiente, se abre como tarjeta** en su sitio de la agenda. Ahora y lo siguiente son los del
   pulso: un momento dura hasta el siguiente de su fila, un tramo hasta su llegada, una fecha hasta su fin; dentro de
   dos cosas gana la de dentro; el fin y el toque de queda cierran la hoja. La regla del titular es la de Ahora
   (ADR-146): a una hora o menos, la cuenta atrás a lo siguiente gana a lo que estás haciendo. Excepción: el fin de la
   hoja nunca quita la tarjeta a la función («Función · hasta las 22h», no «Fin en 60 min»).
3. **La línea grande es qué y cuándo**: «Carga · hasta las 17h» (su propio fin si es un momento real, aunque haya un
   ensayo en medio: ese es la fila siguiente), «Prueba de sonido en 40 min», «Función · 20h30», «Tren en 12 min». La
   cabecera dice «Ahora» cuando estás dentro y el día si no, más el proyecto. Debajo, en pequeño: sala y ciudad, la
   ruta de un tramo con su llegada y su localizador, o el sitio de una fecha.
4. **Acciones de la tarjeta**: Llamar, Mapa, Ahora y Hoja de ruta, de la función de la tarjeta o, si la tarjeta es un
   viaje o un ensayo, de la función principal del día (en el tren, la sala es adonde vas). Llamar y Mapa salen de la
   hoja de ruta que el marco ya precarga para Ahora (`ahoraRoadsheetQuery`, misma clave): ninguna lectura nueva.
   «Quién va →» y «Tablón · N nuevos» se quedan. Fuera la línea de reparto de la tarjeta: la tarjeta es un momento.
   En el móvil «Hoja de ruta» se lee «Hoja», como en Ahora, para que las cuatro quepan en una fila.
5. **Lo pasado se apaga** (una tinta más suave, sigue ahí). **La función principal se marca** (tinta del texto y peso
   500, sin estrella ni icono) aunque no sea la tarjeta; el titular la sigue nombrando («Hoy, función en Girona»).
6. **«Después» igual que ADR-149**, con el arreglo del móvil: a 390 la fila día + hora partía el nombre en dos líneas;
   ahora el día va en su línea y el nombre debajo con todo el ancho.
7. **Igual en escritorio.** Misma agenda y misma tarjeta en la columna izquierda de Hoy; la tarjeta ocupa el ancho de
   la columna y las acciones van en una fila con «Quién va».

**Qué no cambia.** El titular (ADR-148), Ahora (ADR-146), que la banda 1 no sigue el ámbito (ADR-096 § 5), que Hour
no pregunta quién va (ADR-147), «Te espera», «Ha cambiado» y las puertas (ADR-149).

**Verificado** (31-10, `vite dev` desde el worktree contra la Supabase de producción; antes, producción `c9e00c0a`;
usuario de los fixtures; día cargado plantado en `playwright` y borrado después: tren 9h12, carga 11h, ensayo de otro
proyecto 14h30, prueba 17h, función 20h30, fin 22h): capturas a las 9h, 13h y 20h, a 390 táctil y a 1440, en
`build/coordination/hoy-review/agenda/` (fuera de git). Unitarios: `day-agenda.test.ts`.

**Cómo se revierte.** Volver `DeskNext.svelte` y `routes/h/desk/+page.svelte` al commit anterior y recuperar `dayCard`
de `$lib/pulse` (y sus tests) del historial; `$lib/day-agenda` puede quedarse. Las claves `desk.next_before` y
`desk.next_then` están en el historial.

**Re-evaluar cuando** Marco lo use una gira: si la cuenta atrás de una hora quita demasiado pronto la tarjeta a lo que
estás haciendo, y si una agenda con dos funciones el mismo día necesita marcar las dos.

> **Enmienda a ADR-149 § 1 y ADR-148 § 4:** la tarjeta ya no es un día con «Antes» y «Luego» dentro; es lo de ahora,
> dentro de la agenda del día.

> **Amended by ADR-153 (2026-10-31), en § 1 y § 2.** El día de la agenda es solo hoy: si hoy no queda nada en marcha
> ni por venir, no hay agenda ni tarjeta, y lo siguiente es la primera fila de «Después», que el titular nombra.

> **Amended by ADR-202 (2026-11-13), en § 1, § 3, § 4 y § 6.** La agenda va dentro de la pieza llena del día, la única
> superficie llena de la pantalla. La línea grande pone qué y su hora al mismo tamaño, y la cuenta atrás baja a la
> segunda línea. Las acciones son Llamar, Mapa y Hoja a todo el ancho; sin Ahora. «Después» es «Coming up». Y en
> «Qué no cambia», la banda 1 ya sigue el ámbito.

## [2026-10-31] ADR-151 · «Lo mío / Todo» por espacio (enmienda ADR-147 § 2 y § 4)

**Contexto.** Marco, 31-10: un técnico de una compañía quiere ver lo suyo, y quien dirige quiere ver la compañía
entera. ADR-147 dejó una sola regla para todos: se enseña lo que no es `no` (tu reparto, tu «voy» y las fechas de la
compañía de tus proyectos). Marco eligió una preferencia por espacio frente a un interruptor global. Carril
`claude/hoy-agenda`.

**Decisión.**
1. **Cada membresía de espacio guarda «lo mío» o «todo»** (`membership.view_scope`, `mine | all | null`).
   «Lo mío»: solo las filas en las que estás, por reparto o por tu «voy». «Todo»: la compañía entera, las fechas sin
   nadie (ADR-147 § 2) y también las funciones y fechas de los demás.
2. **Lo leen las superficies personales y el Planificador**: Hoy (agenda, tarjeta, «Después» y el titular), Ahora, el
   pulso del raíl, y el Planificador sin una persona fijada. Conversaciones y Cuentas no lo leen: son los libros de la
   compañía. Una persona fijada a mano en el Planificador manda sobre la preferencia: miras a alguien, con la regla de
   ADR-147, y solo entonces cuenta «N por proyecto, sin reparto».
3. **Por defecto, el paquete de acceso**: Mínim y Equip → «lo mío»; Coordinació, Direcció y el owner → «todo». Sin
   paquete, el rol: admin y member → «todo», viewer y guest → «lo mío». Un espacio cuyo dato no ha llegado se lee
   como «todo», el lado que no esconde nada. La regla vive en `$lib/view-scope` (`defaultViewScope`), no en la base:
   cambiar un paquete cambia el defecto sin migrar. Elegir en Ajustes el valor del paquete guarda `null`.
4. **Sin control diario.** Se elige en Ajustes › Perfil, «Lo que ves», una línea por espacio con «Lo mío · Todo»
   (`ViewScopeSetting`): es una preferencia de la persona, así que va donde ya están sus espacios y la alcanza un
   invitado. No va en el selector de ámbito.
5. **Un solo punto de decisión.** `PersonAttributionScope.keeps` (`$lib/people`, `keepsRow`) dice si una fila se
   queda en su espacio; `pulseRows` (pulso, agenda de Hoy, Ahora) y el filtro del Planificador lo preguntan.

**Enmienda a ADR-147.** § 2: una fecha sin nadie se enseña solo en un espacio en «todo». § 4: el veredicto sigue
siendo uno, pero qué se queda depende del espacio: «todo» lo deja todo, «lo mío» solo `explicit`; sin preferencia
(una persona fijada) sigue «todo menos `no`».

**Migración escrita, sin aplicar:** `supabase/migrations/20261031100000_membership_view_scope.sql` (columna
`membership.view_scope` con CHECK, sin grant nuevo: `authenticated` lee `membership` entera; función nueva
`set_my_view_scope(uuid, text)`, SECURITY DEFINER, la propia membresía). Tipos a mano en `db-types.ts`. Mientras no se
aplique, `GET /api/workspaces` lee la fila propia con `select=*` y no recibe `view_scope`: todos ven su defecto, y
guardar en Ajustes falla (la RPC no existe).

**Verificado** sin la migración: unitarios (`view-scope.test.ts`, `workspace-role.test.ts`) y capturas con la
preferencia simulada en la respuesta de `/api/workspaces` (`vite dev`, Supabase de producción, día cargado en
`playwright`, 9h, 13h y 20h a 390 y 1440, `build/coordination/hoy-review/agenda/mine-*` y `todo-*`, fuera de git):
en «lo mío» se van el ensayo de otro proyecto y las funciones en opción sin reparto de «Después».

**Cómo se revierte.** Quitar `viewScope` de `createPulseFeeds` y del Planificador (vuelve ADR-147 tal cual), la línea
de Ajustes y `PUT /api/me/view-scope`; la columna y la función se borran con el rollback del fichero de migración.

**Re-evaluar cuando** entre la primera persona con Equip: si «lo mío» en el Planificador esconde un choque que debería
ver (el motor de conflictos ya solo lee lo que se queda), y si hace falta la preferencia también en el selector de
ámbito.

> **Seguimiento (2026-10-31, Marco, opción A en los dos detalles).** El «hasta» del pulso en el raíl adopta la regla
> de la tarjeta de Hoy (ADR-150 § 3): lo que estás haciendo acaba en su propio fin cuando es un momento real; un fin
> blando o una fila de todo el día dura hasta que empieza lo siguiente. El raíl y la tarjeta ya no se contradicen
> («carga hasta 14h30» frente a «hasta las 17h»). Y el titular de Hoy cuenta las filas de su propia agenda
> (`agendaRows` + `dayThings`), así que dice lo mismo que la lista de debajo y sigue «lo mío / todo». Una fila de
> todo el día cuenta en su día guardado (la regla del mes, `dateDayKey`); un viaje con tramos, el día en que sale un
> tramo. Test RLS de `set_my_view_scope` en `tests/rls/view-scope.test.ts`: va rojo hasta aplicar la migración.

> **Corrección (2026-10-31, E2E `bolo-guest-frame` contra `370bad9d`), en § 3.** Un invitado (rol `guest`, ADR-142)
> va por defecto a «todo», no a «lo mío», tenga el paquete que tenga su invitación. La RLS ya le da solo su bolo, así
> que «todo» es exactamente lo suyo; con «lo mío» su propia función desaparecía de Hoy porque el reparto no le nombra.
> Se descartó hacer «suyas» las funciones de un bolo por la membresía de bolo: duplicaría en el cliente lo que la RLS
> ya decide y pediría leer membresías de bolo en cada vista. El viewer sigue en «lo mío».

## [2026-10-31] ADR-152 · El ámbito es una pastilla en la fila del título (enmienda ADR-139 § 6 y ADR-145 § 5)

**Contexto.** Acotado, el ámbito ocupaba una caja de dos filas encima del titular en todas las lentes: «Ámbito», las
pastillas, «+ añadir» y, debajo o a la derecha, «Guardar alcance», «Copiar enlace» y «Limpiar». Unos 130 px en el
móvil para algo que se mira de vez en cuando. La caja (`ScopeBar`) viene de Scope v2 (2026-07-16, sin ADR propio);
ADR-139 § 6 la dejó solo cuando acota y ADR-145 § 5 llevó «Todo» a la fila del título solo en el móvil. Maqueta con
tres opciones en `build/coordination/hoy-review/ambito-opciones.html` (fuera de git); Marco eligió la A el 31-10,
para el móvil y el escritorio, en todas las lentes. Carril `claude/scope-pill`. Sin migración ni API.

**Decisión.**
1. **El ámbito es una pastilla en la fila del título de cada lente**, en el sitio de «Todo», antes del «+» de Hoy y
   del «?» (`ScopePill`, que pinta `LensHeader`). Igual en Hoy, Planificador, Conversaciones y Cuentas, a cualquier
   ancho. **La caja del ámbito desaparece en todos los anchos** (`ScopeBar` borrado).
2. **Sin acotar dice «Todo»**, en la pastilla discontinua de «+ acotar», y abre la paleta directamente: no hay nada
   que listar. **Acotada dice el nombre de lo acotado**, nunca otro nivel: el espacio («Txema Muñoz»), el proyecto
   («Gota»), la línea, la persona fijada; con varias cosas, la primera y «+N» («Txema Muñoz +1»). Un ▾ pequeño. Los
   nombres salen del mismo punto que antes (`tokenLabel` del marco); la regla del texto es `scopePillLabel`
   (`$lib/scope-door.ts`, con test). Un nombre largo se corta con puntos suspensivos y el entero va en el `title`.
3. **Al pulsarla se abre un diálogo:** en el móvil una hoja desde abajo (el marco de `.dialog` de siempre), en
   escritorio (desde 48 rem) un desplegable colgado de la pastilla, con su borde derecho en el de la pastilla y sin
   velo. Dentro: «Ámbito», cada cosa acotada con su glifo, su tipo y su ×; «+ añadir» (la paleta de siempre, sembrada
   con lo acotado); «☆ Guardar» (o «↺ Actualizar» y «☆ Guardar como nuevo» sobre un ámbito guardado que has tocado,
   o «× Borrar alcance» si coincide con uno guardado); «Copiar enlace»; «Limpiar». Copiar, añadir y limpiar cierran
   el diálogo; quitar la última cosa también, y la pastilla vuelve a «Todo».
4. **Accesible.** La pastilla es un botón con nombre «Ámbito: Txema Muñoz» (`aria-haspopup="dialog"`,
   `aria-expanded`); sin acotar, «Ámbito: Todo. Acotar». El diálogo es el `<dialog>` modal nativo, nombrado por su
   «Ámbito»: el foco entra en ese nombre (no en la primera ×, para que un Intro no quite nada), se queda dentro, Esc o
   un clic fuera lo cierran y el foco vuelve a la pastilla; si se cierra para abrir la paleta, el foco va a la paleta.
   Mientras está abierto la página no se desplaza, para que el desplegable no se separe de su pastilla.
5. **Lo que hace el ámbito sigue en el marco** (`routes/h/+layout.svelte`): nombres, guardar, actualizar, limpiar y
   la paleta. El marco lo entrega a la cabecera por contexto (`provideScopeDoor`, ahora un objeto en vez de solo el
   abridor), así que la cabecera no entra en el shell.

**Qué no cambia.** El raíl con sus ámbitos guardados y recientes, ⌘K, `?scope=` en la URL y su copia canónica, y que
Ahora (ADR-146) y el pulso no siguen el ámbito: Ahora no pinta cabecera de lente, así que tampoco pastilla. Fuera de
las lentes (ficha, proyecto, espacio, Ajustes) no había caja y sigue sin haber pastilla.

**Enmienda a ADR-139 § 6.** «El ámbito solo cuando acota» deja de ser una banda: acotado, lo dice una pastilla en la
fila del título y lo demás espera en su diálogo.

**Enmienda a ADR-145 § 5.** «Todo» en la fila del título deja de ser solo del móvil, y acotado la barra ya no vuelve:
la misma pastilla dice lo acotado en todos los anchos.

**Medido** (usuario E2E, espacio `playwright` y su proyecto «ZZZ e2e collab»; antes en producción `370bad9d`,
después en `vite dev` contra la Supabase de producción; capturas en `build/coordination/hoy-review/scope-pill/`,
fuera de git, con `before-report.json` y `after-report.json`). Dónde empieza la cabecera de la lente, igual en Hoy,
Planificador y Conversaciones: a 390 con táctil, sin acotar 78 → 78 px y acotado (espacio o proyecto) 159 → 78; a
1440, sin acotar 129 → 88 y acotado 154 → 88. El diálogo abierto: a 390 una hoja de 119 px pegada abajo, de 390 de
ancho; a 1440 un desplegable de 352 × 134 colgado de la pastilla. Al abrir, el foco está en «Ámbito».

**Cómo se revierte.** Recuperar `ScopeBar.svelte` y su montaje en `routes/h/+layout.svelte` de la historia de git,
el bloque `.lenshead__scope` de `base.css` y el abridor suelto de `scope-door.ts`; borrar `ScopePill.svelte`. Las
claves de i18n `shell.narrow`, `shell.save_scope` y `shell.update_scope` están en la historia.

**Re-evaluar cuando** Marco lo use una semana acotado en el teléfono: si una pastilla en la fila del título se nota
lo bastante como para no olvidar que está acotado (la opción B, la línea fina, era la más explícita).

> **Amended by ADR-178 (2026-11-05), § 2.** «Todo» ya no es la pastilla discontinua en cursiva: es el mismo control
> que la pastilla acotada, sin tinte y con su ▾, y abre la paleta como filtro («Ver solo…»). La barra de arriba y ⌘K
> la abren como búsqueda.

> **Superseded by ADR-202 (2026-11-13), § 1 a § 4 y «Qué no cambia».** No hay pastilla: buscar y acotar son un solo
> campo en toda la app, con lo acotado dentro como etiqueta con su ×. Dónde van guardados, recientes, «Guardar» y
> «Copiar enlace» está abierto en ADR-202. § 5 sigue: lo que hace el ámbito vive en el marco. Y el pulso ya sigue el
> ámbito.

## [2026-10-31] ADR-153 · Hoy: la tarjeta es para lo de hoy (enmienda ADR-150 § 1 y § 2)

**Contexto.** Marco, 31-10 (chat, validado): la tarjeta grande de Hoy es para lo de hoy; si hoy no queda nada, no
sale tarjeta. ADR-150 § 1 hacía del día de la agenda «hoy mientras algo de hoy siga en marcha o por venir; si no, el
día de lo siguiente», así que a las 23h, con un tren mañana a las 7h, Hoy abría la agenda de mañana con el tren como
tarjeta. Y el commit 5434d328 (31-10, E2E `bolo-guest-frame`) hizo que una fila de todo el día de un día por venir
también fuera la tarjeta, para que el invitado de un bolo con solo una opción el martes viera su función. Carril
`claude/hoy-card-today`. Sin migración ni endpoint.

**Decisión.**
1. **La agenda y su tarjeta son solo de hoy**, el día local del que mira (`viewerTz`). `agendaDay` devuelve hoy si
   algo de hoy sigue en marcha o por venir y, si no, nada: ya no recibe el día de lo siguiente. Hoy no enseña nunca
   la agenda de otro día. A medianoche el día nuevo ya es hoy, y su primera cosa es la tarjeta.
2. **Sin nada que quede de hoy, el titular lo dice y nombra lo siguiente**: «Hoy, nada · martes, función en Girona»;
   «Hoy, nada más · mañana, tren a Girona» si hoy hubo algo que ya pasó. El día es «mañana», el nombre del día hasta
   seis días, y día y mes más allá; un viaje con tramos se nombra por su medio y su destino, una opción lleva su «?».
   Claves `desk.day_none_then`, `desk.day_done_then`, `desk.day_next` y `desk.day_next_at` (ES, EN, CA, FR). Lo
   siguiente es la primera fila de «Después», como cualquier otra; en el móvil la cabecera de la banda se oye y no
   se ve, como cuando el titular nombra el día. A más de dos semanas manda la frase lejana de ADR-149 § 2 y el
   titular sigue diciendo «Hoy no hay nada en el plan».
3. **El invitado de bolo con solo una opción el martes** ve el titular y su fila en «Después», sin tarjeta; la fila
   abre la ficha, donde está el tablón. El test unitario de 5434d328 y `tests/bolo-guest-frame.spec.ts` piden ahora
   esto. Prueba de componente nueva: `DeskNext.svelte.test.ts`.
4. **Una cosa de hoy en marcha con lo siguiente a más de dos semanas** ya no pierde la tarjeta: la agenda de hoy se
   pinta y la frase lejana va debajo, en el sitio de «Después».

**Qué no cambia.** Ahora (ADR-146) y el raíl: el «hasta» del raíl sale de `computePulse` (seguimiento de ADR-151), no
de la tarjeta, así que no depende de que la haya. La tarjeta de un día de hoy, sus acciones y la cuenta atrás
(ADR-150 § 2 a § 7). «Después» sigue siendo las tres siguientes de otros días (ADR-149 § 2). `dayAgenda` sigue siendo
pura para cualquier día; solo Hoy deja de pedirle otro que no sea hoy.

**Verificado** (31-10, en el worktree): `pnpm --filter web check` 0/0 y `pnpm --filter web test:unit` verde, con los
casos nuevos en `day-agenda.test.ts` (a las 23h con un tren mañana a las 7h no hay día; a medianoche sí, y el tren es
la tarjeta; la opción del martes no es tarjeta el día antes y sí el martes) y `DeskNext.svelte.test.ts`. Sin captura
ni E2E: el worktree no tiene `.env` y el E2E corre contra un origen desplegado.

**Cómo se revierte.** Devolver a `agendaDay` su tercer argumento (el día de lo siguiente) y a `routes/h/desk/+page.svelte`
la llamada con `coming[0]?.day`, el filtro de `after` y el titular de antes; `DeskNext.svelte` al commit anterior.
Las cuatro claves nuevas pueden quedarse o borrarse.

**Re-evaluar cuando** Marco lo use una gira: si la noche antes de un viaje temprano echa de menos la tarjeta (el
localizador, la hora de salida grande), y si «Tablón · N nuevos» hace falta en una fila de «Después» para quien solo
tiene días por venir.

> **Amended by ADR-202 (2026-11-13), solo en § 2.** Sin nada que quede de hoy, lo dice la pieza de Hoy, hueca en su
> sitio, y nombra lo siguiente aunque también esté en «Coming up». El texto está abierto.

## [2026-11-01] ADR-154 · La pantalla no dice nada que no encaje con tu momento (enmienda ADR-080 § 3, ADR-145 fase 2 § 3, ADR-149 § 2 y ADR-150 § 6)

> **Amended by ADR-203 (2026-11-13), solo en § 4.** En «Coming up» la ficha de un día lleva también la opción por
> decidir, con su «?», aunque esté en «Te espera»: una ficha de calendario dice todo lo de su día.

**Contexto.** Marco, 01-11 (chat, validado punto a punto): el mismo criterio que ADR-153, aplicado al resto de Hoy y
al Planificador. Una pantalla que cuenta minutos que no importan, da instrucciones donde no hay nada, avisa de un
choque que solo sale de no saber quién va o repite una opción en dos sitios dice cosas que no encajan con el momento
de quien la mira. Carril `claude/hoy-coherence`. Sin migración ni endpoint.

**Decisión.**
1. **«Nada nuevo», sin minutos.** Por debajo de una hora desde la última visita, «Ha cambiado» vacío dice «Nada
   nuevo» (`desk.changed_none_recent`); desde una hora, como antes («…, hace 3 h»). Fuera `desk.ago_min`.
2. **Un vacío constata, no instruye.** «Nada pendiente en este ámbito.», «Nada que hacer en esta línea.», «Nada en
   las próximas 12 semanas.» (el «＋ fecha» de al lado se queda), «No hay facturas.»; los vacíos pierden «aún» y
   «todavía». La explicación vive en la «?». Los bloques que ADR-145 dibuja a cero siguen.
3. **No saber quién va no es un choque** (sigue ADR-147). Un par `possible` (un reparto vacío) ya no es decisión
   (`decisionsFor` lo descarta: baja «por decidir» en el Planificador y en Hoy, y sale de «Te espera») ni marca de
   choque en el Planificador (`clashVM` lo devuelve nulo). El hecho neutro es el «sin reparto» que la función ya
   dice donde se dibuja su reparto. El motor (`conflictsFor`) sigue dando `possible`; «Choques» de la Temporada y de
   Hoy ya no lo contaban (`clashesInSeason`).
4. **Una opción por decidir sale en «Te espera», no en «Después».** El lado en opción de una decisión que Hoy pide
   deja «Después» y el titular de ADR-153; el lado confirmado de un «liberar» se queda. Solo filtra lo que «Te espera»
   ya lista (mismo ámbito, Planificador encendido).
5. **«Después» en el móvil: el nombre primero**, entero en su renglón, y día y hora debajo (enmienda ADR-150 § 6).
6. **Hoy sin saludo** también en escritorio: el título es el día (enmienda ADR-145 fase 2 § 3). Fuera
   `desk.greeting_*` y la lectura de `/api/me` que solo servía al nombre.
7. **Un plazo pasado dice qué toca**: «plazo pasado: confirma o libera» (compacto, «plazo pasado»), no cuántos días
   hace. Fuera `planner.deadline_past_one` y `deadline_past_on`.
8. **Los atajos no se anuncian en la pantalla**: fuera «Mayús+← →» de `planner.no_more_plan` y `planner.step_hint`
   del título de las flechas. El atajo sigue.
9. **Texto**: sin raya como separador en la app (dos puntos, punto o «·»); «Nada este mes.»; «pedido, sin
   confirmar»; una sola forma de carga, «Cargando…» (la puerta de la Agenda sigue en minúscula: alterna con «↑ meses
   anteriores» en el mismo botón). Sin «cosas» en las cuentas: «y 2 más», «3 hasta el martes».
10. **Un «voy» no se contradice.** En Día y Agenda del Planificador una función sin reparto en ficha dice quién dijo
    «voy» («vas tú», o «tú · Ana») en vez de «sin reparto» (`goesNames` en `$lib/people`, con los `commitments` que
    el feed ya trae). El reparto en ficha manda; nadie se adivina (ADR-147).
11. **Un cero se dice pequeño y en tinta suave**; la cifra grande es para lo que hay. Una sola pieza,
    `.figure--zero` (`base.css`, capa `utilities`): las puertas de «La temporada» en Hoy (siguen siendo puertas;
    enmienda ADR-145 § 1 en lo que toca a esas cifras), las cifras de la portada del espacio y las de la ficha de
    línea. En el Planificador en calma, «Nada confirmado.» en vez de «0 confirmadas».
12. **Un pliegue sin nada que guardar ni que hacer no se dibuja.** En el Día, «Después» sin próximos (como «pasos»)
    y «Notas» sin notas cuando no se puede escribir; Escaleta y Tramos vacíos para quien no puede editarlos. Con
    permiso, siguen. En calma, la línea «… esperan fuera de calma» solo desde 1 (fuera `desk.calm_rest_zero`). En
    la portada del espacio, «Próximos 7 días» sin nada no se dibuja (fuera `desk.week_empty`). En Cuentas, «Pide
    atención» a cero pierde cabecera y cifra y deja solo su línea, para que la rejilla no se descuadre. El diálogo
    de añadir gasto pierde su subtítulo (fuera `books.expense_desc`).
13. **La ayuda de Hoy no promete preguntas** que Hour ya no hace (ADR-147): fuera «Si Hour cree que vas, te lo
    pregunta aquí» de `help.card.desk_step_1`.
14. **Un aviso lleva a donde se arregla, y lo normal no se anuncia.** Añadir en una línea una conversación que ya
    existe: «Ya tiene una conversación en este proyecto…» con «Abrir» cuando el 409 trae su id (el choque de la
    organización); sin «Búscala en la tabla». Un envío sin buzón enlaza a Ajustes, Buzones. El recordatorio de un
    cobro dice su día («Recordatorio en Hoy el 12 nov.»). Fuera la fase de un documento registrado
    («la subida llega en la fase 0.3+»). Estar solo no es noticia: la presencia del marco no se dibuja con una
    persona, y las notas en directo sin nadie más no dicen «en directo» (`data-collab-status` sigue).
15. **Ajustes y Ahora, lo mismo.** «Este espacio no tiene tu nombre» (no «aún no eres persona»); revocar un
    acceso dice lo que pasa: deja de entrar enseguida (las políticas leen `membership` en cada lectura, no el JWT);
    «Un monograma.» sin promesa; fuera «Alt y las flechas la mueven» de las etiquetas; la hora local del espacio
    solo se avisa cuando su reloj no es el tuyo (la regla de `dualTime`); en Ahora, sin nada de la sala en ficha,
    no hay cabecera «Sala» y queda la línea de quién y dónde.
16. **Sin promesas ni atajos en la pantalla.** Fuera «Microsoft y otros proveedores, más adelante» y «Por ahora se
    registran enlaces»; fuera «Alt y las flechas» también en el orden de los hilos; «Cuándo volver a escribir
    (opcional)». Las claves sin uso `overview.season_hint*` se borran.

**Qué no cambia.** La tarjeta de Hoy (ADR-150, 153): ya no pinta reparto desde ADR-150 § 4. Calma: su «Todo al
día…» no coincide con ningún título que diga «nada te espera» (esas claves no tienen uso).

**Cómo se revierte.** Cada punto por separado, desde el historial de `claude/hoy-coherence`: 3 en `planner.ts`
(`decisionsFor`), `DecisionBand.svelte`, `AgendaList.svelte` y `routes/h/planner/+page.svelte`; 4, 1 y 6 en
`routes/h/desk/+page.svelte`; 5 en `DeskNext.svelte`; 7 en `performance.ts`; 8 en `CalNav.svelte`; 10 en
`people.ts` y `routes/h/planner/+page.svelte`; 11 en `.figure--zero` y sus usos; 12 en `DayFoot.svelte`,
`RunningOrder.svelte`, `TravelStages.svelte`, `DeskWaiting.svelte`, `DeskBoard.svelte`, `HomeView.svelte` y
`routes/h/books/+page.svelte`; 14 en `line/ConversationsModule.svelte`, `mailout/[id]/+page.svelte`,
`MoneyInvoices.svelte`, `PerformanceRecord.svelte`, `PresenceBadge.svelte` y `YNotes.svelte`; 15 en
`EditDateDialog.svelte`, `CreateEventDialog.svelte`, `ConversationTagsSection.svelte` y `AhoraView.svelte`. Las claves borradas
están en el historial.

**Re-evaluar cuando** Marco lo use una gira: si echa de menos ver dos opciones de proyectos distintos el mismo día
sin reparto (entonces es un hecho en la celda, no una decisión), y si una opción que solo sale en «Te espera» se
pierde de vista en «Después».

## [2026-11-01] ADR-155 · Planificador: la Temporada aparte, tres dibujos y el Día como lupa (enmienda ADR-095 § 1 y ADR-120 § 7)

**Contexto.** Marco, 01-11: las cinco vistas del Planificador parecen muchas, pero todas sirven. Análisis del carril
`claude/planner-views` (fuera de git): la barra ponía cinco palabras iguales para tres cosas distintas, un panel
(Temporada), tres dibujos de las mismas filas (Agenda, Mes, Tablero) y una lupa (Día), que las otras cuatro ya abren al
pulsar un día y que Hoy cubre para hoy (ADR-150). Marco eligió la opción A de cuatro. Sin migración.

**Decisión.**
1. **La barra dice cuatro palabras: Temporada | Agenda · Mes · Tablero.** Una raya fina separa la portada de los tres
   dibujos. El orden no cambia con el estado y las teclas lo siguen: `1` a `4`.
2. **El Día sale de la barra.** Se abre pulsando un día en cualquier dibujo, desde Hoy, ⌘K o Cuentas, como hasta ahora.
   Mientras estás en él, «Día» es la palabra encendida al final de la fila, con una × que lo cierra. `?view=day` sigue
   siendo su dirección.
3. **Cerrar el Día vuelve al dibujo del que venías** (un paso atrás en el historial, que deja ese dibujo como estaba).
   Si no hay dibujo detrás (un enlace, Hoy, ⌘K, una recarga), abre la Agenda en ese día. `Esc` hace lo mismo que la ×.
   El dibujo de origen viaja en el estado de la entrada del historial (`plannerFrom`), no en la URL: un enlace copiado
   no dice de dónde venías.
   **En el móvil** (menos de 48rem), dentro del Día la fila deja solo «Temporada | Día ×» y los botones de crear y
   del menú: los tres dibujos se esconden porque la salida es la ×, y así la fila no desborda (Marco, 01-11).
4. **La Temporada sigue siendo la portada** (ADR-117 § 2, ADR-120 § 2). Marco lo preguntó; se mantiene porque responde
   lo que ninguna otra pantalla responde al entrar y porque la puerta de Hoy enseña sus cifras.

**Qué no cambia.** Las cinco vistas y lo que dibujan, la vista por la URL (ADR-120 § 2), el dial del Tablero
(ADR-094), las flechas junto al título (ADR-136).

**Cómo se revierte.** Volver `CalToolbar.svelte` y la página del Planificador al commit anterior; las claves
`planner.day_close` pueden quedarse.

**Re-evaluar el 23-11** (la entrada de `_tasks.md`): si alguien entra siempre en la Temporada y salta en seguida a otro
dibujo, que cada uno abra en el suyo (opción D, una preferencia junto a `membership.view_scope`).

## [2026-11-01] ADR-156 · Lo que sobra fuera, el bolo desde la conversación y Ajustes en una sección menos (enmienda ADR-139 § 2, ADR-141 § 1 y ADR-145 § 2)

**Contexto.** Tanda «haría / quitaría» del 01-11, puntos 51 a 61, con el OK de Marco en el chat al coordinador; aquí
los que hace la rama `claude/batch-51` (51, 53, 55, 56, 58, 59, 60, 61). 52, 54, 57 y 62 van aparte. Sin migración:
la API de bolos ya aceptaba `conversation_id` y ninguna pantalla lo mandaba.

**Decisión.**
1. **(51) El bolo nace de la conversación** (ADR-138 § 3, ADR-102). En la ficha de conversación, bajo sus bolos,
   «+ Opción con esta sala» crea un bolo en `hold` con el proyecto, el `conversation_id`, la sala y la ciudad de la
   organización; la fecha se pone después en el Planificador. Sale a quien puede editar la conversación y tiene
   proyecto; la base sigue exigiendo `edit:money`, y un 403 lo dice en palabras. En «Nuevo trato» de Cuentas, un
   selector opcional con las conversaciones del proyecto elegido manda `conversation_id`, y al elegir una rellena la
   sala y la ciudad que estén vacías.
2. **(53) «Falta» de la función: lo que bloquea antes que lo que prepara** (enmienda ADR-139 § 2 en el orden): opción
   que vence, sin bolo, hoja de ruta sin compartir, nadie va y, al final, las marcas de preparación (hotel, técnica…).
   Sigue el tope de tres.
3. **(55) Las conversaciones del proyecto con la fila de la lente** (ADR-141 § 1): `RelationshipStub` pinta
   `ConversationRow` (la sala primero, turno, relación, bolo, lo último, cuándo y el paso), la fila es el enlace a la
   ficha y el orden es «lo que pide» (`orden=pide`). Sin raya de relleno: sin nombre, «Conversación». La franja «Falta»
   del proyecto lee su propia página en el orden del paso (`projectStepsQueryOptions`), porque `lineMissing` necesita
   ese orden para saber si la página tiene todos los pasos vencidos: dos peticiones en vez de una.
4. **(56) La ayuda dice lo que se ve.** «Te espera»: tareas, respuestas, dos opciones el mismo día por decidir y
   cobros vencidos, por días, sin «si vas a las funciones de los próximos 14 días» (ADR-147 § 6, ADR-149 § 3). El
   paso 1 de Hoy: la agenda de hoy con lo de ahora abierto y «Después» (ADR-150, ADR-153). «Lo deduce Hour» sin
   «Confírmalo o corrígelo». Fuera las variantes `@music` que ya decían lo mismo.
5. **(58) Fuera «Aquí vivirán los riders, dosieres y planos…»** de la portada del proyecto (ADR-154 § 16) y sus claves.
6. **(59) Ajustes: «Visibilidad y privacidad» y «Oficio» son una sección, «Oficio y privacidad»** (id `space`,
   `SpaceSection.svelte`). `?section=privacy` y `?section=languages` caen en ella (`sectionFrom`). Quedan siete
   secciones, no seis: el encargo contaba ocho a seis, y juntar estas dos quita una.
7. **(60) Fuera la compatibilidad muerta**: el reintento con 42703 de `GET /api/dates` y `GET /api/dates/:id` (un solo
   `DATE_SELECT`; una columna que falte es un error), `hold_notice_absent` del bundle de la función (el aviso de la
   opción se pide siempre) y `PerfChip.svelte`, sin ningún import.
8. **(61) La «i» del filtro «Relación»** de Conversaciones se va: lo que significa cada relación ya estaba en el «?»
   de la lente (`SECTION_CONCEPTS.conversations`, ADR-145 § 2).

**Qué no cambia.** La API de bolos, el permiso `edit:money`, el texto de cada relación, lo que guarda cada ajuste.

**Cómo se revierte.** Cada punto es su commit en `claude/batch-51`. Las claves i18n borradas (`project.assets*`,
`settings.nav_privacy`, `settings.nav_languages`, `settings.priv_*`, `settings.lang_*` y las dos `@music`) están en
el historial.

**Re-evaluar cuando** Marco abra opciones desde la conversación una temporada: si «+ Opción» debe preguntar la fecha
en el mismo gesto, y si quien no tiene `edit:money` debería ni ver el botón (hoy no hay en el cliente un permiso de
dinero que leer).

## [2026-11-01] ADR-157 · La velocidad de apertura en el móvil queda vigilada: peso, tiempo y teléfonos reales

**Contexto.** ADR-158 hizo que la caché del dispositivo sobreviva a un deploy. Con él entraron dos piezas que no
quedaron escritas: un diccionario por idioma (el inglés en cada página, el del navegador cargado en el `+layout.ts`
raíz antes del primer render; para es, 99 → 63 kB br) y la hoja de Google Fonts servida por el service worker (su
caché HTTP dura 24 h y bloquea el primer pintado: 170 a 275 ms medidos en frío). Marco pidió el 01-11, por HOUR COOR,
que algo avise si la apertura vuelve a empeorar: «optimízalo» no se sostiene si nadie ve que empeora, y la lentitud de
octubre no la vio nadie hasta que él la notó en el teléfono.

**Decisión.** Tres capas, cada una con su tope:
1. **Peso** (`src/lib/load-budget.test.ts`, en `test:unit`). La carga inicial de `/h/desk` (la entrada, los tres
   nodos de ruta, sus imports estáticos, el CSS y el diccionario es) en brotli no pasa de **450 kB**. El build del
   01-11 daba 427 kB en 173 ficheros (139 JS, 34 CSS); sobre `a744db9d`, con la ficha de organización, ya da 444. Solo juzga un build fresco: en `test:unit` se salta si no hay
   build o si es más viejo que `src/`, y el deploy lo corre tras `vite build` con `LOAD_BUDGET_REQUIRED=1`, donde
   saltarse es fallar. Como el guard de tokens: si salta, se aligera la carga; el tope solo sube por una decisión que
   lo valga, dicha en el commit.
2. **Tiempo** (`tests/open-speed.spec.ts`, con la suite normal contra un origen desplegado). 390 de ancho, CPU ×4, 4G
   lenta (150 ms, 1,6 Mbps); mediana de 3 hasta el primer contenido de Hoy (la ley de `tests/loaded.ts`). Topes:
   **frío 9 s, caliente 1,2 s, tras subir `CACHE_SCHEMA` 4,5 s**. Medido con el propio spec contra producción
   `95288d0b` el 01-11: frío 7361 y 6918 ms, caliente 780 y 911, tras el esquema 2571 y 2551 (3933 en una pasada
   anterior). El frío es frío de verdad (un perfil nuevo baja unos 550 kB de JS); tras el esquema mandan dos endpoints
   de unos 1,7 s (`/api/conversations?limit=100`, `/api/conversations/overview`). El margen es para la red y el
   servidor de un día, no para una app más lenta. Solo lee; traza apagada, porque grabarla es lo que se mediría.
3. **Teléfonos reales** (Sentry, sin dependencia nueva). La transacción de carga de página ya llevaba LCP, FCP, TTFB y
   CLS. Se añade `hoy.content` (ms desde el inicio del documento hasta que Hoy deja de estar `aria-busy`, solo cuando
   la apertura aterriza en Hoy: `/`, `/h` o `/h/desk`) y el atributo `hoy.from_device` (si pintó desde la caché del
   dispositivo). Muestreo: la carga de página al **50 %**, el resto al 10 % como antes. Una transacción del cliente
   lleva la ruta como patrón (`/h/[workspace]/…`) y sus spans solo la forma de la URL (`GET /api/team`,
   `/api/persons/*`, `/_app/immutable/…`): sin consulta, ids ni slugs; fuera también la URL de la imagen del LCP
   (`scrubTransaction` en `$lib/sentry-scrub`). Las del servidor siguen con `scrubSentryEvent`. Esto cambia lo que
   producción manda a Sentry: Marco lo ve antes de integrar.

**Alternativas.** Lighthouse en CI: no hay CI que despliegue, y mide una página sin sesión. Solo Sentry: avisa tarde
y con pocos usuarios no tiene muestra. Solo el spec: no ve el teléfono de Marco ni la red real.

**Cómo se revierte.** Borrar los dos tests y el paso de `LOAD_BUDGET_REQUIRED` del script `deploy`; en
`hooks.client.ts`, `tracesSampleRate: 0.1` y `beforeSendTransaction: scrubSentryEvent`; quitar `markHoyContent` de
`routes/h/desk/+page.svelte` y `$lib/vitals.ts`.

## [2026-11-01] ADR-158 · La caché del dispositivo sobrevive a un deploy: versión de esquema explícita (enmienda ADR-144 § 3)

**Contexto.** ADR-144 § 3 ataba el registro de IndexedDB al SHA del build: cualquier deploy lo borraba. Del 24-10 al
01-11 se integraron 18 ramas y casi todas se desplegaron, varias el mismo día, así que la primera apertura después de
cada deploy volvía a esperar la cascada de red entera, que es justo lo que ADR-144 quería quitar. Solo 4 de esas 18
tocaron `routes/api` o `lib/server`: las demás no cambiaban la forma de ningún dato guardado. Marco notó el 01-11 que
la app «tarda demasiado en el contenido» al abrirla en el móvil.

**Decisión.**
1. **El registro vale por versión de esquema, no por build.** `CACHE_SCHEMA` en `$lib/offline/query-cache.ts` es una
   constante que se sube a mano, en el mismo commit, cuando cambia la forma de lo que guarda una consulta: los campos o
   el anidado de una respuesta, una clave de consulta que pasa a significar otra cosa, o lo que un `queryFn` hace con
   la respuesta antes de devolverla. Un deploy que solo toca pantallas, estilos o textos deja la caché viva. En la
   duda, se sube: cuesta una apertura lenta por dispositivo. El comentario de la constante lo dice donde se define.
   Un registro escrito antes de esto (con `build` y sin `schema`) se borra una vez.
2. **Red de reserva:** el marco de `/h` va dentro de un `<svelte:boundary>`. Si algo revienta al pintar en una apertura
   que restauró datos del dispositivo, se borra el registro y se recarga una vez desde la red (`recoverFromRestoredCrash`,
   una sola vez por pestaña). Cualquier otro error sigue como sin la red. El boundary solo atrapa lo que revienta, no
   un dato de otra forma que pinta mal sin error: por eso la protección principal es la versión explícita.
3. Lo demás de ADR-144 no cambia: usuario, espacios y rol, edad de 7 días, borrado al salir, consultas que revalidan
   detrás.

**Alternativas.** (a) Seguir con el SHA: correcto pero inútil con varios deploys al día. (b) Un hash de `routes/api`
y `lib/server` en el build: no ve los `queryFn` que transforman la respuesta, que viven en 53 componentes. (c) Solo el
boundary: no ve los datos que pintan mal sin error.

**Riesgo.** Olvidar subir `CACHE_SCHEMA` deja ver, durante la primera revalidación tras un deploy, datos con la forma
anterior; si eso revienta, la red recarga; si no revienta, se corrige al llegar la respuesta nueva.

**Medido** (01-11, producción `95288d0b`, Chromium 1228 como iPhone 390×844, CPU ×4, slow4g, `/h/desk` con el
usuario del E2E, mediana de 5; contenido = `main` sin `aria-busy="true"`): primera apertura tras un build nuevo
(registro con otro buster) **2674 ms**; reapertura con el registro válido **660 ms** (desde `/`, 588). Con esta
decisión, un deploy que no sube `CACHE_SCHEMA` abre como la reapertura: unos 2 s menos en la primera apertura tras
cada uno (14 de las 18 integraciones del 24-10 al 01-11 no tocaron API ni servidor). El techo de la apertura sin registro
lo ponen `/api/conversations?limit=100` y `/api/conversations/overview` (unos 1,7 s de servidor cada uno).

**Cómo se revierte.** Volver a `buildIdOf()` como buster en `query-cache.ts` y quitar el boundary de
`routes/h/+layout.svelte`.

## [2026-11-01] ADR-159 · La ficha de organización (fase 3 de ADR-102)

**Contexto.** Una conversación de difusión es con la organización (ADR-102), pero la organización no tenía ficha:
sus datos fiscales se editaban desde la ficha de conversación y sus conversaciones solo se encontraban buscando su
nombre. Punto 52 de la tanda del 2026-11-01. Marco eligió la opción A del dibujo
(https://claude.ai/artifact/MJWNSfWn8ekTudpWXp389i) el 01-11. Carril `claude/org-record-c981e6`. Sin migración.

**Decisión.**
1. **Una ficha en `/h/<espacio>/organization/<slug>`**, con la forma de toda ficha (ADR-139 p2) y en una columna,
   porque la misma ficha se pinta en el vistazo (`?peek=organization/<espacio>/<slug>`), que es estrecho. Cabecera:
   tipo (sin «otra»), ciudad, correo y web. «Falta»: los datos fiscales cuando paga algún bolo vivo y quien mira
   puede escribirlos (el pagador es la organización, ADR-102 § 5), y los pasos vencidos de sus conversaciones; tres
   como mucho (`$lib/organization-record`).
2. **Sus conversaciones de todos los proyectos del espacio, con la fila de la lista** (`ConversationTable` con
   `organizationId`, ADR-141), titulada por el proyecto: la sala ya es la página. «Añadir a un proyecto» crea la
   conversación con la organización en un proyecto del ámbito que aún no la tenga.
3. **Sus bolos** (`conversations_bolos`, sin dinero): los que vienen primero, después los pasados, los cancelados
   fuera. **Sus contactos**: los de sus conversaciones y quien la tiene en su dossier, una vez cada persona; quien
   se fue, detrás y en tinta suave con su último día. **Datos fiscales**: el mismo `OrganizationFiscal`, que deja la
   ficha de conversación (lo que ADR-102 fase 2b dejó escrito). Dirección y teléfono, plegados en «Detalles».
4. **Cómo se llega.** ⌘K: una organización abre siempre su ficha, y sus conversaciones salen en su grupo (antes, con
   una conversación abría esa; con varias, una búsqueda). El título de la ficha de conversación, cuando es el nombre
   de la sala, enlaza a su ficha (`RecordHead` `titleHref`). La ficha de bolo dice «Paga <organización>» con enlace.
   En la ficha de persona, su organización pasa de texto a enlace.
5. **Lecturas.** `GET /api/organizations/:id_o_slug?workspace_id=` (organización, conversaciones para «Falta»,
   contactos, dossiers, bolos) y el filtro `organization_id` en la ruta simple de `/api/conversations`, con la
   RLS de siempre: una conversación privada de otro no sale, ni sus bolos ni sus contactos.

**Qué no cambia.** Los datos propios de la organización (nombre, tipo, ciudad, correo) no se editan desde la ficha:
`workspace_organization` solo tiene `SELECT` para `authenticated` y escribirla pide una RPC nueva (migración por el
gate de § 34). Queda en `_tasks.md` como siguiente paso.

**Cómo se revierte.** Borrar `routes/h/[workspace]/organization/`, `OrganizationRecord.svelte`,
`organization-record.ts` y el GET de `routes/api/organizations/[id]`; quitar `organization` de `$lib/peek` y
`PeekHost`, `titleHref` de `RecordHead` y `ConversationRecord`, el «Paga» de `BoloRecord` y el enlace de
`PersonRecord`; devolver `OrganizationFiscal` al pliegue de la ficha de conversación y `paletteFindRows` a su regla
anterior (en el historial).

**Re-evaluar cuando** se lleve una temporada de difusión con la ficha: si hace falta editar la organización desde
ella, y si con muchas conversaciones la lista pide el orden de la lente en vez del del módulo.

## [2026-11-01] ADR-160 · La lectura de conversaciones resuelve los permisos una vez por consulta, no por fila

**Contexto.** Sin caché del dispositivo, Hoy espera a `GET /api/conversations?limit=100&lean=1` y a
`GET /api/conversations/overview`: unos 1,7 s de servidor cada uno, medidos desde el navegador el 01-11 con el usuario
del E2E (ADR-157). Las dos leen `conversation` con embebidos de `conversation_event` (dos por fila: el turno y la
última respuesta), `conversation_contact` y `conversation_tagging`. La política `conversation_select`
(20261011200000) llama a `has_permission(project_id, 'read:conversation')` en cada fila, y las políticas de las tres
tablas hijas son `EXISTS (… conversation …)`, que la reaplican. Postgres no recuerda una función STABLE entre filas.

Medido por HOUR COOR el 01-11 en producción, con OK de Marco, solo lecturas, como el usuario de Marco (`muk-cia`, 309
conversaciones, 152 visibles):
- `pg_stat_statements`: las lecturas de lista de `conversation` tardan de 1,4 a 1,7 s de media en la base, con miles de
  llamadas.
- La política actual sola (§ 1 de `build/runbooks/explain-20261101-conversation-reads.md`): 1559 ms en frío y 335 en
  caliente. Todo se va en el filtro `has_permission` por fila: el Index Scan de `conversation_workspace_idx` pasa por las
  309 filas.
- El predicado de esta decisión, como `postgres` con las claims del usuario: 181 ms en frío y 44 en caliente, por
  `conversation_project_idx` (Index Cond), con el InitPlan evaluado una vez. Las dos formas devuelven las mismas 152
  filas.

**Decisión.**
1. `conversation_select` compara con `accessible_project_ids('read:conversation')` evaluado una vez por consulta
   (`project_id = ANY (((SELECT …))::uuid[])`), el patrón de 20260724093000. Borrado y privada no cambian
   (20261101110000_conversation_select_once).
2. Es equivalente: `accessible_project_ids(p)` son los proyectos vivos donde `has_permission(id, p)`, y
   `has_permission` ya exige proyecto vivo. Lo sujeta `tests/rls/conversation-select-once.test.ts`: con y sin
   Converses, ver la fila es lo que dice `has_permission`; una privada de otra persona no se ve y la propia sí; la
   conversación de un proyecto borrado no se ve, ni la de otro espacio; y las tablas hijas siguen a su conversación.
3. Las políticas de las tablas hijas no se tocan. Aplican esta política dentro de su `EXISTS`, y el InitPlan no
   depende de la fila de fuera, así que se calcula una vez por consulta y no por fila hija. Esto es lo esperado, no
   está medido. Se comprueba tras el apply con la § 3 del runbook; si alguna sigue pagando por fila, una migración
   aparte le da la misma forma.
4. Sin cambios en la app: la forma de las respuestas no cambia y `CACHE_SCHEMA` no se toca. Va junto con lo único que
   se pudo arreglar sin migración: `/overview` pide los bolos en paralelo con las filas, no detrás.

**Límite.** `accessible_project_ids` recorre todos los proyectos vivos de la base y llama a `has_permission` en cada
uno. Con unas decenas, poco; con muchos espacios, el InitPlan crecerá. Antes de la beta, que lo acote a los espacios
de quien llama.

**Alternativas.** (a) Una RPC para la lista: deshace el contrato de PostgREST que comparten la lista, la ficha y el
PATCH. (b) Índices parciales sobre `conversation_event` para los dos embebidos: no tocan el coste, que está en la
política. (c) Cachear `has_permission` en la sesión: Postgres no lo ofrece para funciones.

**Política viva, comprobada el 01-11** por HOUR COOR en `pg_policies` (§ 5 del runbook): `conversation_select` es
`((deleted_at IS NULL) AND has_permission(project_id, 'read:conversation') AND ((private_to IS NULL) OR (private_to =
(SELECT auth.uid()))))`, la de 20261011200000, y las tres hijas son `EXISTS (SELECT 1 FROM conversation c WHERE c.id =
<hija>.conversation_id)`. La migración solo cambia el término de `has_permission`.

**Cómo se aplica.** Gate de `_tasks.md § 34`, con OK de Marco: backup, plan y apply. Después, `test:rls` entero y la
medición por HTTP de los dos endpoints.

**Cómo se revierte.** `build/runbooks/rollback-20261101-conversation-select-once.sql`.

## [2026-11-01] ADR-161 · Llamar desde la conversación, fuera «Se mueve» y la portada del espacio sin cifras (enmienda ADR-154 § 11, § 12 y § 16)

**Contexto.** Tanda del 01-11, puntos 67, 69 y 70, con el OK de Marco al coordinador. Rama `claude/batch-67`. Sin
migración ni endpoint nuevo.

**Decisión.**
1. **(67) «Llamar» en la ficha de conversación.** Con teléfono en el dossier del contacto principal, los hechos lo
   pintan como enlace `tel:`. Al tocarlo, además de llamar, se abre «Anotar contacto» con tipo llamada, saliente y
   hoy (`ConversationHistory` acepta `initialKind`, `email` por defecto). Sin teléfono no se pinta nada.
2. **(69) Fuera «Se mueve»** del panel de Difusión, con su esqueleto de carga, su «i» en la ayuda de la lente
   (`SECTION_CONCEPTS.conversations`) y sus claves (`overview.hot_empty`, `overview.turn_ours`,
   `overview.turn_theirs`, `help.concept.hot*`). El filtro `?temp=caliente` de la lista se queda, con su chip
   (`overview.hot`). **La parte `hot` de la respuesta del panel se queda**: Hoy la lee para las respuestas nuevas de
   «Ha cambiado» (`changesSince`), así que quitarla sería quitar eso también. Como la forma no cambia,
   `CACHE_SCHEMA` no se sube.
3. **(70) La portada del espacio es cabecera y proyectos.** Fuera las cuatro cifras (proyectos, confirmadas,
   opciones, conversaciones) y «Próximos 7 días»: Hoy y las lentes ya lo dicen. Fuera también las dos lecturas que
   solo servían a eso: la de conversaciones (que, con la clave `['conversations','today']` de «Te espera» y otra
   URL sin `lean`, pisaba la caché de Hoy) y el recuento de conversaciones por proyecto. Las tarjetas dicen y
   ordenan por confirmadas y opciones por venir. Enmienda ADR-154 § 11 (ya no hay cifras de la portada a las que
   aplicar `.figure--zero`) y § 12 (la regla del «Próximos 7 días» vacío deja de tener objeto).
4. **Ninguna otra clave de consulta repetida con otra URL.** Revisadas las claves literales del cliente: la única
   colisión era la del punto 3.
5. **Sin promesa de importar** (ADR-154 § 16): el vacío de Conversaciones dice «Trae tu agenda.» y ya no «Importa la
   hoja de cálculo que ya usas…». Comprobado que no hay importación de hojas de cálculo en el código (ni ruta ni
   componente ni dependencia de CSV o XLSX). Fuera `conversations.empty_body`.

**Qué no cambia.** La respuesta de `GET /api/conversations/overview`, el filtro caliente de la lista, la edición del
espacio, las tarjetas de proyecto con sus líneas.

**Cómo se revierte.** Cada punto es su commit en `claude/batch-67`. Las claves borradas (`hall.stat_projects`,
`hall.stat_confirmed`, `hall.stat_holds`, `hall.stat_conversations`, `hall.stat_conv_one`, `hall.stat_conv_many`,
`hall.next7` y las del punto 2 y 5) están en el historial.

**Re-evaluar cuando** Marco use la portada del espacio una temporada: si echa de menos algo de lo que viene en ese
espacio, y si «Llamar» debe ofrecer también el teléfono de otros contactos de la conversación.

## [2026-11-01] ADR-162 · Calendario suscrito legible y proforma imprimible

**Contexto.** Puntos 71 y 72 de la tanda del 2026-11-01. El feed ICS (ADR-054) escribía las descripciones en inglés
fijo con la hora en crudo (`Status: confirmed`, `Load in: 2026-03-14T15:00:00+00:00`). Una proforma sólo se veía como
fila de Cuentas: no había documento que mandar. Carril `claude/batch-71`. Sin migración.

**Decisión.**
1. **El feed habla como Hour** (`$lib/ics`). Cada momento de la escaleta en su línea, con la palabra del diccionario y
   el reloj del Planner en la zona de la sala, o la del espacio si la sala no tiene (`carga 15h`, `fin 0h30`). Sin
   línea de estado: todo lo que sale es confirmado o más, y lo de más (facturado, cobrado) es dinero, que el feed no
   enseña. Las fechas dicen su tipo en el idioma y `· opción` mientras no están confirmadas. Entre partes de un título,
   ` · `, nunca una raya.
2. **El idioma va en el enlace.** El espacio no tiene idioma propio y una app de calendario no manda el suyo: el feed
   lee `?lang=` (y `&trade=music`), que `FeedDialog` pone con el idioma de quien copia el enlace; si no, el
   `Accept-Language`; si no, inglés. Los enlaces ya suscritos siguen en inglés hasta copiar uno nuevo.
3. **Cada evento enlaza a Hour**, en `URL:` y en la descripción: la función a su ficha
   (`/h/<espacio>/performance/<slug>`, si tiene slug); una fecha, que no tiene página, a su día en el Planner.
4. **La escaleta entera, cuando el feed la traiga.** `get_public_calendar` sólo manda las cinco franjas
   (`private.performance_timeslots`): puertas, toque de queda y las franjas libres no salen. `buildCalendar` ya lee un
   `schedule` opcional (`kind`, `label`, `at`) y lo prefiere; falta la migración que lo añada a la función.
5. **Proforma imprimible.** «Imprimir · guardar PDF» en cada proforma de Cuentas (lista de documentos y hoja del
   bolo) abre `/proforma/<id>`, fuera del marco como la hoja de ruta pública: número, fecha, vencimiento, emisor,
   pagador con sus datos fiscales, líneas, impuestos, total, forma de pago (con IBAN del emisor) y notas, con
   `@media print`. El PDF lo guarda el navegador: sin librería ni R2. `GET /api/invoices/:id/proforma` lee todo con el
   JWT de quien mira, así que `read:money` lo pone la RLS. Una factura responde 409: imprimir una factura emitida roza
   Verifactu (ADR-087).
6. **No se inventa un dato fiscal.** Emisor: el snapshot si la proforma se emitió; si no, el que congelaría
   `issue_invoice` (el del espacio, si no el de la cuenta). Lo que falta sale en un hueco discreto en pantalla que no
   se imprime: «Faltan datos: NIF, dirección», «este espacio aún no tiene datos fiscales de emisor» o «hay datos
   fiscales, pero no los puedes ver» (el emisor de cuenta sólo lo leen sus admins).

**Qué no cambia.** El JSON de `get_public_calendar`, el feed sin dinero ni notas, las facturas.

**Pide migración (no hecha).** (a) `schedule` en `get_public_calendar`: un `jsonb_agg` de `schedule_slot`
(`kind`, `label`, `at` ordenado por `sort`) por función, misma firma (copiarla de la base viva). (b) Idioma del
espacio: hoy no existe; o una columna `workspace.locale` que el feed mande, o mandar `workspace.trade` en el feed para
no depender del `&trade=` del enlace. (c) Los tramos de viaje como eventos propios. (d) No hay pantalla para dar de
alta los datos fiscales del emisor: sin ella, toda proforma sale con el hueco del emisor.

**Cómo se revierte.** Devolver `ics.ts`, el endpoint del feed y `FeedDialog` a su versión anterior; borrar
`routes/proforma/`, `routes/api/invoices/[id]/proforma/`, `$lib/proforma` y los dos enlaces de Cuentas; las claves
`ics.*` y `proforma.*` de los diccionarios.

**Re-evaluar cuando** exista el alta de emisor o el idioma del espacio.

## [2026-11-01] ADR-163 · El contrato del bolo y la caducidad del enlace público de la hoja de ruta

**Contexto.** Dos huecos que ya tenían dueño. ADR-087 define el bolo como «1 sala + 1 contrato + 1 fee», pero el
contrato no tenía campos: un trato confirmado para dentro de una semana sin firmar no lo veía nadie. Y ADR-047 dejó
apuntado que el enlace público de la hoja de ruta (`roadsheet_share`) no caducaba nunca: reenviado, abría la hoja de
una función de hace un año. Puntos 66 y 68 de la tanda del 2026-11-01, con OK de Marco. Carril `claude/bolo-contract`.
Migraciones `20261101120000_bolo_contract` y `20261101130000_roadsheet_share_expiry`, escritas y sin aplicar (gate de
§ 34).

**Decisión.**
1. **El contrato son dos fechas en el bolo**: `contract_sent_at` y `contract_signed_at`. Sin enviar, enviado o firmado
   (`contractState`), con un CHECK que impide «firmado sin enviar» o firmado antes de enviar. Viven donde vive el
   caché y con la misma puerta: `bolo` se lee con `read:money` y se escribe por `update_bolo_contract`, con la forma
   de `update_bolo_fee` (`edit:money`, 42501 único). `list_money_bolos` las devuelve.
2. **En la ficha del bolo, el bloque «Contrato»**: el paso en que está, su fecha y el siguiente paso para marcarlo
   («Marcar enviado», «Marcar firmado») más «Deshacer», que retrocede un paso. Es la única escritura de la ficha del
   bolo: el dinero se sigue escribiendo en Cuentas (ADR-043), pero el contrato no es dinero y no pide diálogo.
3. **«Pide atención»**: un bolo confirmado con función de hoy a 14 días vista (`CONTRACT_DUE_DAYS`) y el contrato
   sin firmar pide atención en Cuentas (tipo `contract`, entre los datos fiscales y el caché que falta) y, por la
   misma función (`boloMissing` = `attentionItems`), en la «Falta» de la ficha del bolo, donde el verbo marca el
   siguiente paso. Una gira ya empezada sin contrato firmado también pide. **No se lleva a la «Falta» de la función**:
   leer el bolo pide `read:money` y la función no lo lleva (§ 36, ADR-142 § 3).
4. **El enlace público caduca.** `roadsheet_share.expires_at` (NOT NULL) es el primer instante en que el enlace ya no
   abre. Por defecto, la regla de la invitación de bolo (ADR-142 § 2): el principio del segundo día tras la última
   función viva del bolo de la función o, si no cuelga de un bolo, tras la propia función, en la zona del espacio
   (`private.roadsheet_share_default_expiry`, que usa `private.bolo_access_ends_at`). A diferencia de la membresía,
   **se calcula al crear el enlace y se guarda**: si el bolo se alarga después, el enlace no le sigue y se alarga a
   mano. `get_public_roadsheet` no devuelve nada con un enlace caducado, igual que con uno revocado.
5. **«Cambiar la fecha»** en la pantalla de enlaces: cada enlace dice «caduca el 13 mar» (o «caducó el …») y deja
   elegir el último día que abre (`set_roadsheet_share_expiry`, la puerta de `revoke_roadsheet_share`); un último día
   anterior a hoy se niega (para cortarlo, revocar). La lista sigue enseñando los caducados para poder alargarlos, y
   la «Falta» de la función ya no cuenta un enlace caducado como compartido.
6. **Los enlaces que ya existían** se rellenaron en la migración con la misma regla. Los de funciones ya pasadas
   quedaron caducados en el acto: es lo que se buscaba. Quien necesite uno, lo alarga.

**Qué no entra.** Hashear el token (ADR-047, sigue en `_tasks.md`). Avisar por correo de un contrato sin firmar.

**Cómo se revierte.** Las cabeceras de las dos migraciones llevan su rollback: volver a aplicar `list_money_bolos`
de `20261018170000`, `create_roadsheet_share` de `20260720105713` y `get_public_roadsheet` de `20261010180000`,
borrar las dos RPC y el helper nuevos y las tres columnas. En la app: el tipo `contract` de `attentionItems`, el
bloque de `BoloRecord`, el PATCH `contract` de `/api/money/bolos/[id]`, el PATCH de `…/roadsheet/shares/[id]` y la
fecha de la pantalla de enlaces. `CACHE_SCHEMA` pasó de 1 a 2.

## [2026-11-01] ADR-164 · La ficha de sala, fuera «Hotel» y «Técnica» de la función, «Con…» en su cabecera y funciones y bolos en ⌘K (supersede ADR-084 § 3; enmienda ADR-159 § 4)

**Contexto.** Puntos 73 a 76 de la tanda del 2026-11-01, encargados por el coordinador con OK de Marco. Carril
`claude/batch-73`, sobre `claude/desk-weight`. Sin migración.

**Decisión.**
1. **Ficha de sala en `/h/<espacio>/venue/<slug o id>`**, la sala física y no la organización que la programa
   (ADR-159). Misma forma que toda ficha (ADR-139 p2), una columna, y también en el vistazo
   (`?peek=venue/<espacio>/<slug>`, cargada en perezoso como las demás). Cabecera: ciudad, dirección, aforo, zona
   horaria y «Con <organización>» por cada organización de las conversaciones de sus funciones. Cada dato se edita
   donde se lee: abre el único editor de sala, `VenueEditDialog`, extraído de la ficha de función, que lo sigue
   abriendo («Editar sala…»). «Falta»: la zona horaria cuando hay algo por venir allí. Bloques: por venir, contactos
   (el teléfono es un `tel:`, el correo un `mailto:`), notas y pasadas, con la fila común de función
   (`PerformanceRows`). Lectura: `GET /api/venues/:id_o_slug?workspace_id=` (la sala, un slug antiguo por
   `previous_slugs`, y sus funciones con proyecto y organización). Se llega desde la función (su título, que es la
   sala, enlaza a la ficha) y desde ⌘K. Desde la ficha de organización no: no hay relación entre `venue` y
   `workspace_organization` en la base; la ficha de sala sí enlaza a quien programa allí.
2. **«Hotel» y «Técnica» dejan de ser marcas de preparación** (supersede ADR-084 § 3). Desde ADR-146 § 4 el hotel es
   una línea de `performance.logistics`, y la técnica tiene su bloque; una casilla aparte pedía en «Falta» lo que ya
   está escrito al lado. Fuera de «Falta», fuera la sección «Preparación» de los Detalles (nadie la leía: el pie de
   la tarjeta del Mes ya no la pintaba), fuera de «sin cerrar» de la Temporada y fuera del PATCH. `READINESS_KEYS`
   desaparece. `performance.readiness` se queda en la base, sin lectores.
3. **El bloque «Programador» sale de los Detalles de la función.** En su lugar, un hecho de la cabecera, «Con
   <organización>» (si no, la del contacto, si no el contacto), que abre la conversación de la función (ADR-138 § 6:
   lo de difusión vive en Conversaciones; la función solo enlaza). El bundle ya traía el id y el slug.
4. **⌘K encuentra salas, funciones y bolos** por sala, ciudad, organización (las conversaciones de las
   organizaciones encontradas) y fecha (la que la paleta lee entera, `parseDayQuery`, viaja como `day`). Una sala y
   una función abren su ficha; un bolo, que no tiene página, su vistazo. El bolo se lee de su tabla, cuya política
   pide `read:money`: quien no lee dinero no ve ninguno. `CACHE_SCHEMA` pasa de 2 a 3: la respuesta de la búsqueda y los
   feeds de función cambian de forma.

**Cómo se revierte.** Borrar `routes/h/[workspace]/venue/`, `VenueRecord.svelte`, `PerformanceRows.svelte`,
`venue-record.ts` y el GET de `routes/api/venues/[id]`; quitar `venue` de `$lib/peek` y `PeekHost`. Lo de § 2 y § 3,
en el historial del carril (las claves `hotel` y `technical` siguen en la columna).

**Re-evaluar cuando** una sala acumule muchas funciones (la lista pediría paginar), o si aparece una relación real
entre sala y organización que merezca columna.

## [2026-11-01] ADR-165 · Hoy: liberar en la fila y decidir en el vistazo; fuera Master View y las redirecciones viejas (enmienda ADR-149 § 3)

**Contexto.** Encargo de HOUR COOR con OK de Marco (01-11), tareas 54, 57 y 77 de `_tasks.md`. Una decisión de «Te
espera» solo abría el Planificador en su día: para soltar una opción había que ir allí, abrir la función y elegir el
estado. Master View («recuerda la última página», Ajustes › Perfil) hacía que el arranque no fuera siempre Hoy,
contra ADR-137, y su clave quedaba en el navegador. Las redirecciones de ADR-067, ADR-119 y ADR-138 § 2 llevaban
semanas sin enlaces internos que las usaran, y nadie usa la app (ADR-139 en adelante, memoria «no users»). Carril
`claude/batch-54`. Sin migración.

**Decisión.**
1. **«liberar · Apolo» se contesta en la fila** (enmienda ADR-149 § 3). La fila lleva «Confirmar» y «Liberar», los
   dos verbos de la ficha de la función (`changeStatus` de `PerformanceRecord`: `confirmed` y `cancelled`), con el
   mismo PATCH de estado. No se pregunta antes: el aviso trae «Deshacer», como las acciones en bloque, y deshacer
   vuelve al estado que tenía (una opción, nunca una función firme: lo que se libera es siempre el lado abierto).
   La ficha sigue preguntando antes de cancelar; esa pregunta es para una función confirmada.
2. **«decidir · Kursaal o Apolo» abre el vistazo** de la opción que vence primero (`dueOption` en `$lib/planner`:
   el lado en opción con el `decideBy` más temprano, que el mismo día es el de más aviso; sin aviso en ninguno, el
   primero). Para saberlo el pulso pide `notice=1` (`hold_notice_days`), y con eso la fecha en que espera la decisión
   en Hoy deja de suponer el aviso estándar. Sin página de la función a mano, el Planificador en su día, como antes.
3. **Fuera Master View.** Se entra siempre en Hoy (ADR-137); `?next=` del login sigue mandando. El arranque de `/h`
   borra `hour_master_view_path` y `hour_master_view_enabled` del `localStorage`. El ámbito no se toca:
   `membership.view_scope` («Lo mío / Todo» por espacio) y la pastilla siguen persistiendo como hoy.
4. **Fuera las redirecciones viejas**: los stubs `/h/money`, `/h/[ws]/money`, `/h/[ws]/desk` y `/h/[ws]/planner`;
   en `hooks.server.ts`, `/calendar` → `/h/planner`, `/money` → `/h/books` y `?view=team|threads` →
   `?etiqueta=team` (también la de cliente, `routes/h/conversations/+page.ts`, y `legacyViewRedirect`). Su spec
   (`money.spec.ts`) se va con ellas. `/h/[ws]/agenda` sigue, ahora directo a `/h/desk` (antes iba a un stub). La
   lente del vistazo (`isLensPath`) ya no reconoce `/h/<espacio>/<lente>`. Fuera también `?season=` de
   `/api/conversations`: ninguna pantalla lo pasaba.
5. `CACHE_SCHEMA` sube de 3 a 4: el pulso trae un campo más y `/api/conversations` uno menos.

**Qué no cambia.** El resto de ADR-149 § 3 (la decisión espera el día de `decideBy`, pesa como una llamada, el margen
del Planificador no la recibe). Las redirecciones de vocabulario de ADR-008 (`room`, `gig`, `/api/houses`).

**Cómo se revierte.** Volver `DeskWaiting.svelte`, `desk-feed.ts`, `routes/h/desk/+page.svelte` y `pulse-feeds` al
commit anterior; `dueOption` puede quedarse. Master View, los stubs, las redirecciones y el spec están en el
historial (`git show <commit>^`).

**Re-evaluar cuando** Marco libere una opción de verdad desde Hoy: si «Liberar» sin pregunta se siente seguro con el
«Deshacer» de 8 s, y si «Confirmar» en la fila debería avisar del otro lado ya confirmado.

## [2026-11-01] ADR-166 · La hoja de ruta lleva el viaje del día; los módulos de una línea son los de su tipo (enmienda ADR-041 y ADR-056)

**Contexto.** Puntos 80 y 81 de la tanda del 2026-11-01, con OK de Marco. Un técnico en ruta abre la hoja de ruta y
no ve cómo llega: los tramos solo estaban en Ahora (ADR-146). Y la página de línea dejaba añadir, quitar y mover
módulos (ADR-056), una composición que nadie usa y que la doctrina de lentes fijas ya no defiende («persona-fit =
rol, no composición»). Carril `claude/batch-80`.

**Decisión.**
1. **Una sección «Viaje» en la hoja de ruta interna** (`ROLE_SECTIONS`, `$lib/roadsheet`), para `full`, `performer` y
   `tech_manager`; nunca para `venue`: el viaje de la compañía no es asunto de la sala (la misma regla que
   `logistics`, ADR-041). Va después de la sala.
2. **Qué viaje es «de esta función».** Un `date` de tipo `travel_day` del mismo proyecto que la función, no
   cancelado, que toca el día de la función o la víspera. Tocar: empieza uno de esos dos días, o empezó antes y sigue
   en marcha la víspera. Los días se leen con el reloj de la sala del viaje y, si no tiene, con el de la sala de la
   función (UTC si ninguna tiene zona); un viaje de día entero guarda sus días, como en el Planificador. La vuelta del
   día siguiente no entra: es de la hoja siguiente o de nadie. Vive en `tripsOfPerformance`, pura.
3. **Se leen y se dibujan como en Ahora.** El endpoint de la hoja (`GET /api/performances/:key/roadsheet`) lee la fila
   `date` con sus tramos (`travel_stage`, en su orden) y los «voy» (`commitment_person`), lo mismo que
   `/api/dates?stages=1`, solo cuando el rol lleva la sección. Se pintan los tramos con hora, en orden de salida:
   hora · modo · `origen → destino` · llega · localizador. La hora de salida, en la zona de la salida; la de llegada,
   en la de llegada; un extremo sin zona usa la de la sala del viaje, y si no, la de quien mira. Un viaje sin tramos
   con hora es una línea `origen → destino`. Las notas del tramo no viajan.
4. **Nadie se adivina (ADR-147).** «Quién va» de un viaje es solo quien dijo «voy», por el nombre de su dossier en el
   espacio; sin nadie, es un viaje de la compañía y no lleva nombres. El reparto de la función no se copia al viaje.
5. **La hoja pública no cambia.** `get_public_roadsheet` no lee viajes; `travel` es opcional en `Roadsheet` y la
   pública no lo trae. Llevarlo ahí pide una migración: que la función lea los `travel_day` del proyecto en esa
   ventana con sus `travel_stage` (sin `notes`) y los «voy» con el nombre del dossier, solo para los roles públicos
   `performer` y `tech_manager`, y la misma regla del punto 2 en SQL (o devolver la ventana ancha y cortar aquí).
6. **Los módulos de una línea son los de su tipo, en orden fijo** (`MODULES_BY_KIND`, `modulesForKind` en
   `$lib/line-templates`). Fuera el menú «Añadir módulo» y el de cada módulo (subir, bajar, quitar). Tareas entra en
   los tres conjuntos de trabajo después del Planificador, donde las plantillas ya lo ponían (ADR-071): gira, difusión
   y creación. Una plantilla elige el tipo y el tipo los módulos; la plantilla ya no lleva lista propia.
7. **`line.modules` se queda en la base y se ignora.** Nadie lo lee ni lo escribe: `GET /api/lines` deja de
   seleccionarlo, `POST /api/lines` deja de aceptarlo (lo quita como cualquier campo desconocido) y no pasa
   `p_modules` a `create_line`, y `PATCH /api/lines/:id`, que solo existía para escribirlo, se borra (responde 404).
   Sin migración.
8. **ADR-145 § 1 en la página de línea.** Un módulo que es solo lectura no se pinta vacío: Hojas de ruta (una
   proyección de las funciones de la línea) desaparece, también de las anclas, mientras la línea no tiene funciones.
   Los módulos donde se escribe (Conversaciones, Tareas, Materiales, Dinero, Equipo, Notas, Planificador) siguen con
   su línea de vacío, porque el hueco es donde se escribe (la excepción de las fichas del mismo § 1).
9. **Caché del dispositivo.** La hoja de ruta guardada gana `travel` y la lista de líneas pierde `modules`:
   `CACHE_SCHEMA` pasa de 4 a 5 (ADR-158).

**Cómo se revierte.** Volver `$lib/roadsheet.ts`, `RoadsheetView.svelte`, el endpoint de la hoja,
`$lib/line-templates.ts`, `CreateLineDialog.svelte`, la página de línea y `routes/api/lines/` al commit anterior; la
columna sigue en la base con lo que tenía. Las claves de i18n borradas están en el historial.

**Re-evaluar cuando** un técnico pida en la hoja la vuelta del día siguiente, o una compañía necesite de verdad otra
pila de módulos para un tipo: entonces es otro tipo de línea, no una composición a mano.


## [2026-11-01] ADR-167 · Pasada visual: «Liberar» solo, lo vacío no se dibuja, una fila de conversación y ⌘K en una vuelta (enmienda ADR-165 § 1, ADR-140, ADR-122 § 12 y ADR-145 § 1)

**Contexto.** Encargo de HOUR COOR con OK de Marco (01-11): capturas de producción a 1440 y 390 con bandas vacías,
columnas sin contenido, separadores sueltos y textos cortados; «Confirmar» en las filas «liberar» de Te espera;
⌘K lento; y lo de paso de `_tasks.md` (topes de 100, rayas en textos, un comentario viejo). Carril
`claude/batch-visual`. Sin migración. Capturas de antes y después en local (vite dev contra la Supabase local con
la base al día y un usuario de prueba en el espacio `playwright`).

**Decisión.**
1. **Te espera: la fila «liberar» lleva solo «Liberar»** (enmienda ADR-165 § 1). Confirmar es la otra mitad de la
   decisión y se hace en la ficha o en el vistazo, no desde una fila que nombra lo que sobra. Fuera las claves
   `desk.decision_confirm`, `desk.decision_confirm_aria` y `desk.decision_confirmed`. El aviso con «Deshacer» no
   cambia.
2. **Lo que no tiene nada que decir no se dibuja, y una columna existe si alguna fila la usa.**
   - Planificador: las dos líneas de hechos (cola y ventana) ya no son mueble en ninguna vista (enmienda ADR-122
     § 12 y ADR-145 § 1, que solo lo quitaba en Temporada): una línea vacía no ocupa sitio y, sin las dos, se va el
     bloque con su regla. Era la banda de ~70 px bajo el título de Agenda y lo que hacía saltar la barra de vistas
     entre Temporada y las demás. Una línea de censo está mientras carga (dice «–»), así que al llegar las filas no
     se mueve nada.
   - Agenda: el margen (15rem y su regla) se dibuja cuando la ventana tiene algo en él (tarjeta de decisión, pasos,
     notas o una nota a medio escribir); sin nada, el diario ocupa la medida. El «＋» de nota se queda en la esquina
     del día, en su línea de fecha, y en el móvil ya no es una línea propia bajo cada día.
   - Temporada: sin nada que decidir, la rejilla toma el ancho; las listas de abajo se reparten entre las que hay.
   - Tablero: un tramo plegado que abre mes lleva el mes encima, como la cabecera de un día («mar1-11» era el mes y
     el rango pegados); el hueco del monograma es un mínimo (un «ZEC» invadía el nombre a 390) y el recuento del
     carril vuelve al móvil.
   - Ficha (cualquiera): la línea de hechos y la banda «Falta» sin contenido no se pintan; eran ~30 px de márgenes
     sobre los 44 del ritmo de la ficha.
   - Fila de conversación: sin turno en ninguna fila de la lista, no hay columna de turno (15ch vacíos a la
     izquierda); se decide por lista, nunca por fila, para que las columnas sigan alineadas. Una lista que elige
     mantiene su forma. El paso («24 oct · llamar») tiene un solo dibujo, `.crow-next` en `base.css`: la lente lo
     pinta como botón, la portada del proyecto como texto; antes la portada lo ponía en grande y caía debajo.
   - La ficha de organización ya no repite «1 conversación» bajo su cabecera (`counted` en `ConversationTable`).
3. **Separadores y signos.** El «·» de la línea de hechos cierra el elemento anterior en vez de abrir el siguiente:
   una línea que parte acaba en él y la siguiente no empieza suelta. Svelte 5 quita el espacio al principio de una
   etiqueta, así que `<span> · {x}</span>` salía pegado («Venue 010· ZZZ»); se escribe `{' · '}{x}` (⌘K y seis
   sitios más). El pliegue (`lid`) dice su estado con ▾/▴ aparte de lo que guarda: «vacío −» se leía como un guion
   suelto. El selector de temporada de Cuentas mide lo que muestra y su ▾ va al tamaño de la línea.
4. **El selector de lentes no marca ninguna fuera de una lente** (enmienda ADR-140): en una ficha o en Ajustes el
   trazo de «vienes de aquí» se leía como «estás aquí». Fuera `--lens-origin-stroke` y `lens.origin_note`.
5. **Etiquetas de la ficha de conversación.** La regla ya es una (ADR-139 p4, ADR-145 § 3): versalita mono para la
   cabecera de un bloque (Falta, Etiquetas, Equipo, Detalles), la etiqueta de campo para el nombre de un dato. Los
   `dt` de Bolos, Último contacto y Planificador pasan a `.field__label` en vez de un estilo propio.
6. **Hoy › La temporada.** La cifra se alinea con la primera línea de su texto (baseline), no centrada contra dos.
   «0 bolos en opción» y el «1 opción» del Tablero no miden lo mismo: la puerta cuenta bolos (tratos) de Difusión en
   la temporada, como la lente (ADR-138 § 3, ADR-118 § 7); el Tablero, funciones en opción por carril. No se igualan:
   la puerta nombra lo que mide, «Difusión · Temporada 26-27».
7. **⌘K en una vuelta a la base.** Medido en local: el endpoint responde en 55-80 ms y las filas salen ~180 ms
   después de la última tecla, así que en producción lo que pesa son los viajes a Supabase, no el debounce (150 ms)
   ni el render. `/api/search` hacía dos o tres vueltas seguidas: funciones y bolos «por organización» esperaban a
   las organizaciones encontradas. Ahora son un filtro sobre la conversación embebida
   (`conversation!inner(organization…!inner())`) en la primera vuelta, en paralelo con todo; solo una fecha escrita
   añade la cadena de sus bolos. Las organizaciones ya no traen sus conversaciones (nadie leía `conversation_ids`).
   Sin medición en producción: si sigue pasando de 1 s, mirar en los logs de PostgREST cuál de las nueve consultas
   tarda (sospechosa: `conversation_search` con la RLS por fila).
8. **Topes.** `/api/conversations` acepta hasta `CONVERSATIONS_WHOLE` = 500 (antes 100) y lo piden las lecturas que
   necesitan un espacio entero: Te espera, las conversaciones de un trato nuevo y los pasos de una línea. El espacio
   real más grande ya tiene 154, así que Te espera podía perder lo que esperaba; 500 es el mismo techo que el feed de
   bolos de Cuentas: una petición, tres veces lo de hoy. La lente sigue paginando de 50.
9. **Textos.** Fuera las rayas largas de las cadenas de `en.json` (39) y de `RoadsheetView` (dos marcas de vacío
   pasan a `DASH`, el motivo de un sustituto va tras dos puntos). Nuevo bolo abre en tamaño `m`: en `s` se cortaban
   el proyecto y el texto de ayuda del caché.
10. **Caché del dispositivo.** La búsqueda cambia de forma (sin `conversation_ids`) y el trato nuevo cambia de clave:
    `CACHE_SCHEMA` pasa de 5 a 6 (ADR-158).

**Cómo se revierte.** Cada punto es CSS o una cadena en su componente, salvo § 7 (`routes/api/search/+server.ts` y
`$lib/palette-search.ts`) y § 8 (`CONVERSATIONS_WHOLE` en `$lib/conversation.ts`); volver esos ficheros al commit
anterior. Sin datos que deshacer.

**Re-evaluar cuando** un espacio pase de 500 conversaciones (Te espera necesitará su propia lectura, no la lista), o
cuando el margen de la Agenda tenga que existir vacío porque se escriba en él a menudo.

> **Nota (2026-11-02, `_tasks.md` § 109, Marco en el drop 02-11), solo en § 2, Planificador.** La línea de ventana
> se dibuja siempre, en las cuatro vistas y con la altura de una línea aunque esté vacía (un Día sin nada): sin ella
> la barra de vistas subía al pasar de Mes o Tablero a Temporada o Agenda. Cambia lo que dice, no el sitio. Mes y
> Tablero, como estaban. Temporada: su recuento (confirmadas, opciones, noches libres) de la temporada visible, el
> censo que el motor ya tenía; no repite lo que dicen sus bloques (ADR-145 fase 2). Agenda: nombra su horizonte
> («desde hoy», o «abierta el 12 nov, no hoy») y «sin final», sin contar (ADR-095). La línea de la cola sigue sin
> dibujarse vacía.
> Lo mismo para ‹ › «Hoy» (02-11, E2E a 390 px): en una cabecera estrecha bajan a una línea propia bajo el título, y
> Temporada, sin ellas, subía la barra 30 px; Temporada guarda su sitio, invisible e inerte (ADR-136 sigue: no hay
> nada que mover allí).

## [2026-11-01] ADR-168 · Cuentas para la gestoría: emisor en Ajustes, caché propuesto, trimestre en CSV; fuera «Roles que asumo» y «(opcional)»

**Contexto.** Cinco mejoras validadas por Marco el 01-11 (`_tasks.md` 82, 87, 85, 91, 46) y una sexta (79) que pide
schema. Sin migraciones en esta tanda.

**Decisión.**

1. **Fuera «Roles que asumo» (82).** El bloque de Ajustes › Espacios era estado local de pantalla (un `SvelteSet` con
   los sombreros de Marco, sin lectura ni escritura): no filtraba nada. Se van el bloque, su estado, su CSS y sus
   claves de i18n (`settings.roles_*`, `settings.hat_*`). La columna de la base no se toca.
2. **Obligatorio con «*», opcional sin marca (46).** Es la convención de la casa (`Field` pinta el «*» con
   `required`). Se quitan las seis marcas «(opcional)» que había, cinco etiquetas y un placeholder
   (`perf.venue_placeholder`), en los cuatro idiomas; `books.fee_optional` y `books.reference_opt` quedaban iguales que
   `books.fee` y `books.reference` y se borran. Llevan `required` los cuatro obligatorios sin marca: `pay-amount`,
   `deal-project`, `exp-amount`, `exp-anchor`. La descripción del gasto no: sin ella se escribe `books.expense_default`.
3. **El emisor se da de alta en Ajustes › Espacio (87).** Quien factura es el espacio: el bloque «Datos fiscales del
   emisor» lee y escribe `/api/workspaces/:id/fiscal`, con la misma resolución que `issue_invoice` y la proforma (el
   emisor propio del espacio, si no el de la cuenta). Guardar escribe siempre el del espacio: con uno, un PATCH de esa
   fila; sin él, un INSERT de una `fiscal_identity` del espacio `kind='issuer'` y `update_workspace` con
   `fiscal_identity_id` (ADR-086 D2). Ambas vías ya existían (policies `fiscal_identity_insert/update` de owner/admin,
   que los tests de RLS ejercitan): sin migración. El de la cuenta no se edita desde aquí; si es el que rige, el
   formulario sale relleno con él y el bloque dice que al guardar el espacio tendrá los suyos. Las dos escrituras no
   son atómicas: si la segunda falla, queda una fila huérfana sin uso (no hay borrado de `fiscal_identity`, ver
   `_tasks.md`); se acepta por ahora.
4. **Un solo bloque fiscal.** `OrganizationFiscal.svelte` pasa a ser `FiscalIdentity.svelte`: recibe `endpoint`,
   `queryKey` y `fields` (los del pagador, `RECEIVER_FISCAL_FIELDS`, o los del emisor, `ISSUER_FISCAL_FIELDS`, que
   añaden IBAN y BIC porque la proforma los imprime en «Forma de pago»). El cuerpo de escritura vive una vez en
   `$lib/server/fiscal.ts`.
5. **La proforma dice qué falta y enlaza (87).** El hueco del emisor (sin datos, o «Faltan datos: NIF…») lleva
   «Completar en Ajustes» a `/h/<espacio>/settings?section=space#fiscal`, que abre el formulario. No lo lleva si el
   dato existe y quien mira no lo puede leer, ni en una proforma emitida (imprime su copia congelada). La respuesta de
   `/api/invoices/:id/proforma` gana `workspace_slug`.
6. **Nuevo bolo propone el caché del último de la obra (85).** El del último bolo creado de ese proyecto con caché y
   no cancelado (el id es UUIDv7: el mayor es el más nuevo), con su moneda. Es relleno: se ve como «El del último bolo
   de esta obra» bajo el campo, se cambia a mano, y cambiar de obra solo lo sustituye mientras nadie lo ha tocado.
   `lastBoloFee` en `$lib/money`, pura; lee el feed de bolos de esa obra con la clave del libro.
7. **El trimestre para la gestoría en CSV (91).** «Exportar trimestre» en la cabecera de Cuentas abre el trimestre
   (por defecto el recién cerrado durante el primer mes del siguiente, que es cuando vencen las declaraciones; si no,
   el que corre). `GET /api/money/quarter` lee bajo RLS las facturas emitidas en él (`doc_type='factura'`, emitidas,
   cobradas o anuladas; nunca proformas ni borradores) y los cobros recibidos en él, del ámbito de la lente; el CSV se
   escribe en el navegador en el idioma de la persona (`$lib/quarter-export`).
   - **Columnas:** Tipo · Fecha · Número · Cliente · NIF · Base imponible · IVA % · Cuota IVA · IRPF % · Retención IRPF
     · Total · Moneda · Cobrado · Estado de cobro · Fecha de cobro. Las nueve primeras tras «Tipo» son las del libro
     registro de facturas emitidas que lleva una gestoría: de ahí salen el IVA repercutido y las retenciones
     soportadas de las declaraciones trimestrales. Cliente y NIF son los congelados en la factura al emitirla (`payer_snapshot`), no los de
     hoy. Las tres últimas dicen cómo está cobrada cada factura, de cualquier fecha.
   - **Filas:** una por factura, luego una por cobro del trimestre (Tipo «Cobro», con el número de su factura si la
     tiene). Sirve al criterio de caja y enseña los cachés cobrados sin factura, que una gestoría quiere ver.
   - **Formato de la hoja española:** `;` entre columnas, coma decimal sin separador de miles, fechas dd/mm/aaaa,
     UTF-8 con BOM para que Excel lea los acentos, CRLF.
   - Varios tipos de IVA en una factura salen juntos («21+10») con la cuota sumada; una exenta dice «exenta».
8. **Caché del dispositivo.** La proforma guardada gana `workspace_slug`: `CACHE_SCHEMA` sube (ADR-158).

**Lo que no entra: gastos adelantados (79).** `expense` ya tiene `paid_by_user_id` y `reimbursed`, pero «lo pagó»
apunta a `auth.users`: solo nombra a quien tiene login, y quien adelanta gastos en una gira (gasolina, dietas) es casi
siempre alguien del equipo sin login, un `person`. «Se debe al equipo» por persona necesita `paid_by_person_id`, una
fecha de devolución y que `create_expense` lo acepte. Pide migración; está escrita en el informe de la tanda y se hace
aparte.

**Cómo se revierte.** Volver al commit anterior `WorkspacesSection.svelte`, `SpaceSection.svelte`,
`FiscalIdentity.svelte` (a `OrganizationFiscal.svelte`), la proforma y su endpoint, `routes/h/books/+page.svelte`, y
borrar `routes/api/workspaces/[id]/fiscal`, `routes/api/money/quarter` y `$lib/quarter-export.ts`. Las
`fiscal_identity` de emisor creadas se quedan; `workspace.fiscal_identity_id` se vacía con `update_workspace`.

**Re-evaluar cuando** una gestoría pida su formato de importación concreto (A3, Sage, Holded): entonces es un exportador
por programa, no columnas nuevas en este CSV.

## [2026-11-01] ADR-169 · La puerta en cuatro idiomas, copiar de otra función, materiales en el correo, mover a la línea en bloque y el DNS del dominio de envío comprobado solo

**Contexto.** Puntos 94, 83, 89, 93 y 45 de la tanda del 2026-11-01, con OK de Marco. Sin migraciones: lo que pide
schema queda escrito aquí y en el informe del carril, no aplicado. Carril `claude/batch-flows`.

**Decisión.**
1. **La puerta habla el idioma de quien entra (94).** Login, alta e invitación salen en los cuatro idiomas de la app.
   El idioma es, por orden: el elegido en la propia puerta (un selector con cada idioma en su lengua), si no el del
   navegador, si no inglés. La elección es la cookie `hour_locale` (un año, no httpOnly: es una preferencia), no
   localStorage, para que el servidor la lea y la puerta se pinte ya en ese idioma (`+page.server.ts` de `/login` e
   `/invite`, `requestLocale`). `appLocale()` la lee primero, así que la elección se queda al entrar: todas las
   pantallas que leían `navigator.language` a mano pasan por `appLocale()`. Las claves `login.*` dejan de ser solo
   inglesas; la guarda de claves ya no las exime. `user_profile.locale` sigue sin cablear.
2. **«Copiar de otra función» (83)**, en «Detalles» de la ficha, para quien edita la función. Elige otra función
   del espacio, las del mismo proyecto primero y la de día más cercano antes; nunca ella misma ni una cancelada.
   Copia técnica, logística y acogida (un PATCH) y el plan de trabajo (la escaleta), cada parte que la otra tenga.
   La escaleta se escribe en el doc colaborativo de la función, como cualquier edición (ADR-090 P2), con las mismas
   horas de reloj en el día de destino y en su zona; lo que pasa de medianoche sigue al día siguiente.
   **Nada se pisa sin preguntar:** si esta función ya tiene alguna de las partes elegidas, el diálogo pregunta en la
   pantalla: «mantener y añadir lo que falta» (por defecto: las claves que no tiene, los momentos que no tiene) o
   «reemplazar». Puro en `$lib/performance-copy`.
3. **Materiales de la línea en el correo (89).** Al redactar desde una conversación con línea, «Enlazar un material»
   inserta en el cursor una línea `Tipo: url` con un material de la línea (la misma lectura y clave que el módulo
   Materiales). **Los textos guardados del espacio no existen en la base** (solo hay firmas: `mail_account.signature`,
   `membership.mail_signature`, `workspace.mail_signature`), así que esa mitad espera una migración: una tabla
   `workspace_text` (espacio, título, cuerpo) con RLS de lectura para miembros y escritura para admins.
4. **«Mover a la línea…» en bloque (93).** Nueva acción `line` de `POST /api/conversations/bulk`: una línea o `null`
   (fuera de toda línea). La línea tiene que ser del proyecto de cada conversación, como pide el PATCH de la ficha
   (ADR-056): la que es de otro proyecto falla con `other_project` y el resto sigue. Se deshace como las demás; y un
   deshacer que pone una línea pasa la misma comprobación, para que no sea un camino alrededor de la guarda.
5. **El cron de 10 minutos comprueba el DNS de los dominios de envío (45).** Los dominios sin verificar de un
   servicio real (no el simulador, que comprobando se da por verificado), sin fallo, y dados de alta hace menos de
   72 h se comprueban por el mismo camino que «Comprobar» (`checkDomain` + `recordDomainStatus`). Pasadas las 72 h
   dejan de comprobarse y la pantalla sigue ofreciendo «Comprobar». Un dominio que falla no corta los demás, y la
   pasada va aparte de la sincronización de buzones del mismo cron. La lista sale de una RPC de máquina
   (`mail_domain_pending_checks`), la frontera de ADR-110; **esa RPC es una migración pendiente**: hasta aplicarla,
   la pasada no hace nada y deja `mail_domain_recheck_unavailable` en el log.
6. **Caché del dispositivo:** nada cambia de forma (el bloque responde lo mismo, los materiales usan su clave de
   siempre, la puerta y el diálogo de copia no pasan por la caché). `CACHE_SCHEMA` no sube.

**Cómo se revierte.** Cada punto es un commit de la rama. La cookie se ignora sola si se quita su lectura en
`appLocale`; la acción `line` y la RPC de dominios no dejan datos que limpiar.

**Re-evaluar cuando** `user_profile.locale` se cablee (manda sobre la cookie dentro de la app), o los textos
guardados tengan su tabla.

## [2026-11-01] ADR-170 · Gastos adelantados con «Se debe al equipo» y la sala que sabe quién la programa (cierra «Lo que no entra» de ADR-168; enmienda ADR-043 y ADR-164 § 1)

**Contexto.** Pantallas de 79 y 92 (`_tasks.md` § AHORA). Las migraciones ya están en producción:
`20261102100000_expense_paid_by_person` (`expense.paid_by_person_id`, `reimbursed_on`, `create_expense` con
`p_paid_by_person_id`, `set_expense_reimbursed`) y `20261102130000_venue_organization` (`venue.organization_id`, FK
compuesta al mismo espacio y guard de organización viva). Sin migración en este carril.

**Decisión.**

1. **Un solo «+ Gasto».** `ExpenseDialog` es el único formulario de gasto: lo abren Cuentas (con todas las anclas del
   ámbito), el módulo Dinero de la línea, la ficha del bolo y Ahora. Quien conoce su bolo o su línea la pasa fija
   (`lockAnchor`): se ve, no se elige. Las dos copias que había (Cuentas y la línea) se van; el diálogo une sus campos
   (contraparte de Cuentas y notas de la línea).
2. **«Lo pagó» es una persona, no un login (79).** Un `PersonPicker` con el equipo del espacio del ancla y, al
   escribir, el directorio de ese espacio (la búsqueda del ⌘K); un nombre que no es nadie se crea ahí (ADR-107), así
   que el guard (23514) siempre encuentra el dossier. Vacío es «lo pagó la compañía», dicho bajo el campo. Cambiar de
   ancla a otro espacio vacía la persona.
3. **«Se debe al equipo» en Cuentas › Gastos.** Encima de la lista: por persona, sus gastos adelantados sin devolver,
   el más antiguo primero, y su total por moneda (nunca se suman monedas); la persona a la que más se debe, primero.
   Cada gasto lleva «Devuelto», que escribe con `POST /api/expenses/:id/reimbursed` (`set_expense_reimbursed`, con el
   día de hoy) y ofrece deshacer. Puro en `owedToTeam` (`$lib/expense`). La lista, la ficha del bolo y la línea dicen
   en cada fila «lo pagó X» y, si ya está, «devuelto el …».
4. **«Devuelto» deja el PATCH.** Lleva su día y la base exige los dos juntos (`reimbursed_on` solo con
   `reimbursed`), así que va por su RPC; `ExpensePatchSchema` pierde `reimbursed` y gana `paid_by_person_id`.
5. **`GET /api/expenses` nombra a quien pagó.** Cada fila gana `paid_by_name`, leído bajo RLS del dossier de esa
   persona en el espacio del gasto (una lectura más, solo si hay alguno). Un dossier oculto o borrado deja el nombre
   null y la pantalla dice «alguien del equipo».
6. **Ficha del bolo y Ahora escriben un gasto (enmienda ADR-043).** El dinero se sigue leyendo y cobrando en Cuentas,
   pero el gasto del día (gasolina, dietas) se apunta donde se está: «+ Gasto» en el bloque Gastos de la ficha del
   bolo y como cuarta acción de pulgar en Ahora, con el bolo de la función del día ya puesto. Las dos siguen a la lente
   Cuentas; Ahora además solo cuando el enlace función → bolo es legible (`read:money`). `create_expense` sigue pidiendo
   `edit:money`.
7. **La sala sabe quién la programa (92, enmienda ADR-164 § 1).** `VenueEditDialog` gana «La programa», un desplegable
   con las organizaciones del espacio de la sala (el diálogo recibe `workspaceId`); se envía solo si cambia, así una
   sala cuya organización se borró después guarda lo demás. La ficha de sala la muestra primero en su cabecera, «La
   programa X» con enlace a su ficha (y ya no se repite entre los «Con…» de sus funciones); sin ella, quien edita ve
   «¿Quién la programa?», que abre el editor. `GET /api/venues/:key` devuelve `organization` (viva, del espacio) y la
   ficha de organización lista «Salas que programa» (`GET /api/organizations/:key` gana `venues`).
8. **Caché del dispositivo:** las filas de gastos, las salas (`VENUE_COLS` con `organization_id`), la ficha de sala y la
   de organización cambian de forma: `CACHE_SCHEMA` sube de 7 a 8 (ADR-158).

**Cómo se revierte.** Volver al commit anterior `ExpenseDialog`, Cuentas, `MoneyModule`, `BoloRecord`, `AhoraView`,
`VenueEditDialog`, `VenueRecord`, `OrganizationRecord` y sus endpoints, y borrar `routes/api/expenses/[id]/reimbursed`.
Los datos escritos (personas que pagaron, devoluciones, organizaciones de sala) se quedan en columnas que ya existían.

**Re-evaluar cuando** se pague a alguien varios gastos de una vez (una transferencia): entonces «Devolver todo» por
persona, con un solo día, en vez de gasto a gasto.

## [2026-11-01] ADR-171 · Pantallas de la fusión de organizaciones (84) y de los textos guardados (89)

**Contexto.** Las migraciones `20261102140000_organization_merge` y `20261102120000_workspace_text` están en
producción desde el 01-11 sin pantalla. Carril `claude/screens-84-89`. Cierra la mitad que ADR-169 § 3 dejó
pendiente.

**Decisión.**
1. **«Fusionar con…» en la ficha de organización (84)**, junto a «Editar», solo para el admin del espacio
   (`can_merge` en `GET /api/organizations/:key`, el mismo `is_workspace_admin` que la ficha de persona). El flujo es
   el de la fusión de persona: elegir la otra (por nombre, con la lista de organizaciones del espacio), vista previa
   con los recuentos que la RLS deja ver (conversaciones, bolos, contactos, salas, facturas), «Se queda» para elegir
   cuál (por defecto la más antigua), confirmar, aviso con «Deshacer». La ficha que se quedó dice cada fusión que
   absorbió con su «Deshacer la fusión» durante 30 días, y el slug de la que desapareció abre la que se quedó
   (`previous_slugs`, como en persona). No hay campos que elegir: la RPC rellena lo vacío y suma las notas, y la
   pantalla lo dice.
2. **El choque de proyecto se dice con las conversaciones que chocan.** Si las dos tienen conversación en el mismo
   proyecto (con la misma privacidad, los índices únicos de `conversation`), la vista previa lo cuenta y la ruta
   lista las parejas que quien llama ve, cada una con su proyecto y un enlace a cada conversación; «Fusionar» queda
   apagado. Si el rechazo llega solo al fusionar (una conversación privada de otra persona que la vista previa no
   ve), el diálogo dice eso. Fusionar dos conversaciones sigue sin existir.
3. **Ajustes › Equipo, el mismo sitio que las fusiones de persona:** el bloque pasa a ser `MergesSection` y, detrás
   de «Fichas de persona», dibuja «Organizaciones» con sus fusiones recientes y el mismo «Deshacer». Rutas:
   `GET/POST /api/organization-merges`, `DELETE /api/organization-merges/:id`,
   `GET /api/workspaces/:id/organization-merges`. Los tratamientos de fusión (el diálogo y la línea de «fusionada»)
   tienen casa propia, `styles/merge.css`, que comparten persona y organización.
4. **Textos guardados (89):** Ajustes › Espacio los lista por título (crear, editar y borrar en un diálogo; borrar
   con dos pulsaciones, como una fecha). Escribe quien tiene `edit:conversation` en algún proyecto vivo del espacio
   (`can_edit` en `GET /api/workspaces/:id/texts`, que lo pregunta con `has_permission` proyecto a proyecto, hasta
   50); leen los miembros internos. Borrar va por `delete_workspace_text`.
5. **«Insertar texto» en el redactor del correo de la conversación**, junto a «Enlazar un material»: inserta el
   cuerpo del texto en el cursor, en su propia línea (`insertBlock`, el mismo camino que el material). Sale aunque la
   conversación no tenga línea; sin textos, el menú dice dónde se crean. Una consulta por espacio
   (`['workspace-texts', id]`) para Ajustes y el redactor.
6. **Caché del dispositivo:** la ficha de organización trae `can_merge` y `merges`; `CACHE_SCHEMA` sube a 8 en el carril y queda en 9 al integrarse detrás de ADR-170, que también lo subió a 8.

**Cómo se revierte.** Cada punto es de este carril y no deja datos propios: quitar las pantallas deja las RPC y las
tablas como estaban. Una fusión hecha se deshace desde la ficha o Ajustes durante 30 días.

**Re-evaluar cuando** exista fusionar dos conversaciones (el choque dejaría de bloquear), o el redactor pase a texto
enriquecido (insertar en el cursor cambia de forma).

## [2026-11-01] ADR-172 · La plantilla del correo de difusión: logo del espacio, imagen del espectáculo y el primer fichero en R2

**Contexto.** Encargo de Marco (2026-11-01): una plantilla fija por espacio para los correos del envío en bloque, no
un editor. El plan (`build/plans/2026-10-14-bulk-send.md` § 3.4 y § 5) dejaba el HTML como gemelo mínimo «sin imágenes
ni estilos en este corte». `workspace.logo_url` existía desde ADR-062 sin subida; `MEDIA` (R2) estaba declarado sin
una línea que escribiera en él. Carril `claude/mail-template`.

**Decisión.**
1. **El texto manda.** La versión de texto plano no cambia en nada. El HTML lleva el mismo texto (cuerpo, firma y pie,
   las mismas piezas) dentro de una caja de correo robusta: tablas, estilos en línea, 600 px de ancho máximo, sin
   hojas de estilo, sin texto escondido, sin imagen-cartel. Con las imágenes bloqueadas se lee entero; cada imagen
   lleva `alt`, ancho y alto. Pesa unos 4 KB.
2. **La plantilla es una pieza aparte** (`$lib/mail-template.ts`): recibe el texto ya montado y lo viste; no sabe de
   campos, bases ni envíos. El compositor (`mailout-compose.ts`) le pasa las piezas y una `MailTemplate` (logo,
   imagen). Un editor de correos «bonitos» (invitaciones) sería otra plantilla con la misma entrada, sin tocar el
   compositor. Los colores y px del HTML son literales a propósito: es HTML de correo, no un componente de la app, y
   la guarda de tokens (que solo lee `<style>` de `.svelte` y `src/styles`) no lo toca.
3. **Cabecera: el logo del espacio**, que sube un admin en Ajustes › Este espacio. Sin logo, el correo no lleva
   cabecera (no se pinta el nombre: ya lo dice el remitente). La firma es la de siempre (`company_signature` o la
   propuesta), sin duplicar.
4. **Imagen del espectáculo, opcional, elegida al redactar:** tras el cuerpo y antes de la firma, a 600 px si llena
   la caja, enlazada al dosier si hay enlace. Los materiales de la línea son enlaces (ADR-056), no imágenes que Hour
   pueda servir, así que la imagen se sube en la pantalla del envío; el enlace se escribe o se toma con un clic de
   los materiales de la línea (dosier, vídeo, ficha técnica, rider). Texto alternativo por defecto: el nombre del
   proyecto.
5. **El primer fichero en R2: imágenes públicas por URL estable de la app.** `public/ws/<espacio>/<logo|mail>/<sha>-
   <ancho>x<alto>.<png|jpg>` en `MEDIA`, servido sin sesión por `GET /m/ws/…` (cache inmutable, `nosniff`); ninguna
   otra clave del bucket es alcanzable por ahí. El nombre es el hash del contenido y su tamaño: la URL no cambia
   mientras la imagen no cambie, y la plantilla declara el tamaño sin leer la imagen. Solo PNG y JPEG, reconocidos
   por sus bytes; la pantalla reduce antes de subir (logo a 480×128 en PNG, foto a 1200 de ancho en JPEG) y el
   servidor pone el tope (200 KB el logo, 600 KB la foto). En la base se guarda la ruta (`/m/…`); el correo la hace
   absoluta con `MAILOUT_LINK_ORIGIN`, la vista previa con el origen de la página. Quitar un logo o una imagen no
   borra el fichero (su ruta es su contenido; puede estar en correos ya enviados).
6. **Esquema** (`20261102170000_mail_template`, aditiva, probada en local dentro de una transacción revertida; **no
   aplicada en producción**): `mailout.image_url`, `image_alt`, `image_link_url`, con CHECK de que la imagen es una
   ruta de Hour de ese mismo espacio y el enlace http(s). `set_mailout_image` (quien edita el envío, solo en
   borrador; el PATCH del borrador la llama solo si la imagen cambió). `mailout_template` (service_role): la cola
   lee por envío el nombre, el logo y la imagen; si no puede leerla, el correo sale igual sin imágenes (la plantilla
   viste, no decide si un correo sale), así que desplegar antes de aplicar la migración no rompe la cola. El logo no
   pide esquema: `workspace.logo_url` ya está en el grant de UPDATE por columnas y en `update_workspace`.
7. **La vista previa** del envío enseña «Con plantilla» (el HTML en un iframe sin scripts) cuando hay logo o imagen,
   y «Solo texto» si no; quien mira cambia de una a otra.
8. **Caché del dispositivo:** el detalle del envío trae el logo del espacio y las columnas de imagen; `CACHE_SCHEMA`
   sube de 10 a 11 (ADR-158).

**Cómo se revierte.** Quitar el argumento `template` de `composeMailout` deja el HTML sin imágenes; las columnas y las
RPC son aditivas (rollback: `DROP FUNCTION set_mailout_image, mailout_template` y las tres columnas). Lo subido a R2
queda bajo `public/ws/` y se puede borrar por prefijo.

**Re-evaluar cuando** llegue el editor de correos para invitaciones (otra plantilla sobre la misma entrada), o cuando
los materiales tengan ficheros en R2 (la imagen del espectáculo podría elegirse de ellos en vez de subirse aparte).

## [2026-11-01] ADR-173 · El público y sus invitaciones: las nueve respuestas del plan y la invitación también a profesionales

**Contexto.** Plan `build/plans/2026-11-01-audience.md` (punto 98: invitar, con el público con consentimiento
primero; opción A de `research/2026-11-email-builder.md`). Marco contesta en el chat el 2026-11-01 las nueve preguntas
de su § 8, todas con la opción recomendada, y añade: «invitar también es para pros». Una invitación a un estreno, a
una muestra o a una función también va a programadoras, salas y festivales, que hoy están en la difusión. Se apoya en
ADR-108 a 115 (envío en bloque) y ADR-172 (plantilla del correo).

**Decisión.**
1. **Palabras:** «Público» la vista, «lista» cada una, «apuntarse» el alta, «invitación» el correo; en código
   `audience`, `audience_subscription` y `mailout` con `kind = 'invitation'`. «Campaña» sigue siendo un tipo de línea.
2. **Varias listas por espacio**, cada una con su texto de consentimiento versionado.
3. **Navegación:** una tercera vista de Conversaciones, «Público» (`/h/conversations?view=audience`), junto a Difusión
   y Equipo (ADR-134). El conjunto de lentes sigue cerrado (ADR-065).
4. **Acceso:** una faceta nueva, «Público», a nivel de espacio, con ver o ver y editar; la prueba del consentimiento
   con IP y el borrado de datos, solo admin. La frontera de service_role (`architecture.md` § 7) se amplía de `mail_*`
   y `mailout_*` a las RPC de máquina `audience_*`, en el mismo módulo del servidor.
5. **Identidad del público:** un subdominio de la compañía, `publico.<dominio>` por defecto, con su tenant
   (`hour-aud-<workspace_id>`), su tope diario y su revisión del primer envío real. Sin dominio propio no hay
   invitaciones al público: Hour no presta el suyo (ADR-108).
6. **Importar una lista:** base declarada por importación (lo aceptaron, con la fuente escrita; o fueron clientes),
   con la declaración guardada; la primera importación de cada espacio la revisa Marco. No se manda confirmación a
   una lista importada.
7. **Una persona del público no se enlaza con un contacto del espacio:** son registros aparte; la ficha del contacto
   dice «también está apuntada a {lista}» a quien puede leer las dos cosas.
8. **Se construye ya contra el simulador** (ADR-111): fases 1 a 3; ninguna lista se abre a gente real hasta SES.
9. **La invitación usa las tablas del envío:** `mailout.kind` y un destinatario que apunta a una suscripción o a una
   conversación. Una cola, un ritmo de SES, un endpoint de eventos.
10. **Invitar también es para profesionales** (plan § 2.5 y § 5.6). Una invitación tiene dos orígenes de
    destinatarios, juntos o por separado: las suscripciones confirmadas de una lista y conversaciones de la difusión.
    - **El origen lo dice la fila:** `mailout_recipient` lleva `conversation_id` o `audience_subscription_id`, nunca
      los dos; baja, pie, historial, tope e identidad miran eso, no `mailout.kind`. La lista de una invitación es
      opcional; `queue_mailout` exige al menos un origen.
    - **Base de un profesional:** la de `mail_basis`, con la misma puerta del envío (ADR-110 § 2): sin base no sale.
      Se trata la invitación como comunicación comercial (LSSI art. 20.1 y 21) y el interés legítimo no se usa como
      base para el correo: no hay tipo nuevo en `mail_basis_kind`. Qué tipos valen es la pregunta 10, abierta; lo
      dudoso, para el abogado (plan § 3.7, punto 9).
    - **Identidad de un profesional:** el dominio de la difusión y su tenant (`difusion@<dominio>`), no el subdominio
      del público: es el remitente que conocen, sus respuestas entran en la conversación por la regla del hilo, y el
      volumen es el de la difusión. **Techo de diseño: la plantilla del 97** (ADR-172); el editor de la fase 5 solo
      llega a la rama del público. Cuentan en el tope de la difusión. Cada destinatario lleva su identidad congelada
      (`mailout_recipient.mail_domain_id`); una invitación pide solo los dominios de los orígenes que usa.
    - **Historial:** un profesional deja `conversation_event` en su conversación como un correo del envío (mueve
      `last_contacted_at`, no el estado), con «de la invitación "{asunto}"»; su baja es la de la difusión. Una persona
      del público no deja `conversation_event`.
    - **Cómo se eligen:** desde Conversaciones, con el modo selección del envío (ADR-115 § 10): «Invitar a N» junto a
      «Escribir a N»; y desde la invitación, «Añadir profesionales». De cualquier proyecto del espacio que quien pone
      en cola pueda editar (`edit:conversation`), porque al estreno de una obra nueva se invita a quien programó las
      anteriores. Nunca el directorio global ni una dirección a mano (ADR-108).
    - **Deduplicación:** un correo por dirección y por invitación; si una dirección está en los dos orígenes, gana el
      profesional (dominio de la difusión, su base, su conversación) y la suscripción no lleva fila en esa invitación.
      La supresión del espacio vale para los dos; la baja de una lista no impide la invitación como profesional.
    - **Campos:** en una invitación `{sala}` y `{ciudad}` son los de la función a la que se invita, para los dos
      orígenes.

**Pendiente.** Pregunta 10 del plan (qué bases de `mail_basis` dejan invitar a un profesional; recomendada: las tres
de la difusión). Lo del abogado (plan § 3.7). Siguiente paso: la fase 1 (esquema y RPC, un carril); las fases 2 y 3
después, en paralelo.

**Cómo se revierte.** Nada construido aún. La rama profesional de una invitación se quita sin tocar el resto: sin
`conversation_id` en los destinatarios de `kind = 'invitation'`, la invitación vuelve a ser solo del público.

**Re-evaluar cuando** conteste el abogado (las bases de la pregunta 10 y si una invitación a un profesional es
comunicación comercial), o si una compañía manda invitaciones a cientos de profesionales: entonces la rama
profesional pesa en el dominio de la difusión como el público, y se mira si pasa al subdominio.

> **Nota a ADR-173 (2026-11-01):** pregunta 10 del plan decidida por Marco: invitan a un profesional las tres bases de la difusión (lo pidió, trato previo, genérico de la sala), con el pie que dice cuál; si el abogado excluye un tipo, sale de la propuesta y de la invitación a la vez.

## [2026-11-02] ADR-174 · Cuarta base, «contacto profesional del sector», y el diseño para los dos orígenes

**Contexto.** ADR-110 § 2 y ADR-173 § 10 dejan salir a un profesional sólo con una de tres bases (lo pidió, trato
previo, genérico de la sala). Marco (2026-11-02): en las artes en vivo, escribir a programadoras, salas y festivales
para invitarles a ver una obra es parte del trabajo y lo hace todo el mundo; Hour no puede bloquearlo. Y el diseño de
una invitación tiene que servir para el público y para los profesionales, no sólo para el público.

**Decisión (Marco, 2026-11-02).**
1. **Cuarta base en `mail_basis_kind`: `sector`** («contacto profesional del sector»; CA «contacte professional del
   sector», EN «industry contact», FR «contact professionnel du secteur»). La declara quien envía con un clic sobre una
   dirección de una conversación de difusión; Hour no la propone sola. Vale para el envío de difusión y para la rama
   profesional de una invitación, porque `mail_basis` es una sola por dirección. Lleva su pie («Te escribimos porque
   trabajas en programación o difusión de artes en vivo»), la baja de un clic y la supresión del espacio como las
   otras tres. Se guarda quién la declaró y cuándo.
2. **La responsabilidad es de la compañía**, en cuyo nombre se envía (ADR-109), como con las otras bases. Queda para
   el abogado (plan del público § 3.7): si entre empresas del sector basta esta base o pide algo más; si dice que no,
   la base deja de ofrecerse y las direcciones que sólo la tienen quedan `no_basis`, sin migración de datos.
3. **El diseño sirve a los dos orígenes.** Se supera el techo de ADR-173 § 10 («la plantilla del 97 y nada más» para
   los profesionales): el editor del 99 llega a la rama profesional igual que al público. Una invitación diseñada sale
   diseñada a todos sus destinatarios, cada uno desde su identidad. Las reglas de palabras del envío (asunto concreto,
   pocos enlaces, sin acortadores ni adjuntos) siguen para los dos.

**Lo que cuesta.** Un correo de diseño desde el dominio de la difusión pesa más en su reputación que la plantilla de
texto (plan § 5.2 y § 5.6) [S: sin medida propia]. Se acepta; si las quejas o los rebotes de una invitación diseñada
pausan la difusión, se mira de nuevo.

**Supera** ADR-173 § 10 en la base de un profesional («no hay tipo nuevo en `mail_basis_kind`») y en el techo de
diseño; el resto de ADR-173 sigue.

**Cómo se revierte.** Quitar `sector` de lo que se ofrece y de lo que acepta la puerta (`queue_mailout`,
`mailout_claim`); el valor del enum puede quedarse. El diseño se vuelve a limitar en el editor sin tocar datos.

> **Nota a ADR-173 (2026-11-02):** la fase 1 (en producción, `72f34a1d`) se aparta del plan en esto, revisado y aceptado por HOUR COOR:
> 1. `mailout_recipient.mail_domain_id` admite NULL con un CHECK «en cola o saliendo, con dominio» (los borradores tienen destinatarios antes de dominio y los 1012 destinatarios previos no tienen dominio).
> 2. Sin `CHECK (kind = 'invitation' OR mail_domain_id IS NOT NULL)`: un borrador de difusión ya podía no tener dominio.
> 3. `CHECK (audience_mail_domain_id IS NULL OR audience_id IS NOT NULL)` en vez de la igualdad; `queue_mailout` exige los dos.
> 4. RPC de máquina `audience_confirmation_token`: el alta a mano no devuelve el token a quien apunta.
> 5. Una dirección de baja que vuelve a apuntarse sigue de baja hasta confirmar; una petición sin correo (24 h o 3 en total) no deja evento.
> 6. Una queja del público, además de la exclusión del espacio, pasa la suscripción a `unsubscribed` (`complained`).
> 7. El calentamiento (§ 5.3) es de la fase 4, no de `mailout_claim`.
> 8. La baja por token apunta el canal `page`.
> 9. Deduplicación: el profesional gana sólo si sale; si queda saltado, la suscripción confirmada va como público. La unicidad `(mailout_id, address)` pasa a índice único parcial `WHERE status <> 'skipped'`.
> 10. «Volver a apuntarme» del público va por la RPC de máquina `audience_resubscribe` con IP, agente y texto vigente; sólo levanta exclusiones nacidas de esa suscripción.

## [2026-11-02] ADR-175 · El alta pública del público (fase 2): cómo saca el E2E el enlace de confirmación y lo que se fijó al construir

**Contexto.** Fase 2 del plan `build/plans/2026-11-01-audience.md` (§ 3.2, § 3.3, § 3.5, § 7): formulario público,
versión para iframe, confirmación, correo de confirmación, purga diaria y rama del público en la baja. El plan dejó
marcada [S] una pregunta: con el simulador no llega ningún correo, y la base guarda solo el hash del token, así que el
E2E no tiene de dónde sacar el enlace de `/c/<token>`. Propuesta del plan: que el endpoint lo devuelva en espacios
`mailout_simulator_only`. Carril `claude/audience-signup`.

**Decisión.**
1. **El endpoint público no devuelve nunca el enlace, tampoco en el simulador.** El E2E (`tests/audience-signup.spec.ts`,
   en `playwright`) prueba el alta en dos partes: por la página, que la respuesta es la de siempre y que la
   suscripción queda `pending` con `confirm_provider_message_id` del simulador (el correo salió por el adaptador); y,
   para confirmar, pide su propio token a `audience_subscribe` con la clave de servicio, como la pide el formulario,
   y abre `/c/<token>` como la persona. Razones: una rama de prueba en una ruta pública sin sesión es código de
   producción que reparte el secreto de la prueba del consentimiento, y el formulario necesitaría además leer el modo
   simulador de cada espacio; la construcción del enlace queda cubierta por los unit (`confirmUrl`, el texto del
   correo por idioma). Lo que no prueba el E2E: el enlace que lleva el correo; lo prueban los unit (`sendConfirmation`
   pone en el enlace el token que recibe, y `signup` le pasa el que da la RPC).
2. **Alta y confirmación son acciones de formulario de SvelteKit en el Worker**, sin `/api`: funcionan sin
   JavaScript, como `/u/<token>`. Formulario e iframe son la misma página con otro canal (`form`, `embed`). El iframe
   guarda como web de origen el Referer del primer GET, solo si es de otro origen (un POST, un error o el cambio de
   idioma llevan el de Hour), y la arrastra en un campo oculto, en la respuesta de un error y en los enlaces de idioma.
   Según la política de Referer de esa web llega la página entera o solo su origen (con la de por defecto,
   `strict-origin-when-cross-origin`, solo el origen).
3. **Ruta de entrega de la confirmación** (migración `20261102200000`): el primer dominio verificado de propósito
   `audience` y, en un espacio `mailout_simulator_only`, solo direcciones `@simulator.amazonses.com`, como ya cumple
   `queue_mailout` para las invitaciones. Sin ruta, `audience_subscribe` (redefinida desde la base viva) no escribe
   nada ni emite token, con la misma respuesta a la persona: un espacio de prueba nunca manda un correo real, y un
   alta que no puede salir no gasta el cupo (24 horas, tres en total). `audience_confirmation_context` (nueva, de
   máquina) da a quién, en qué idioma y por qué identidad, con la misma ruta. Si el proveedor no acepta el correo,
   `audience_confirmation_failed` (nueva) anula el token y devuelve el cupo. Se eligió esto y no impedir abrir la
   lista sin dominio verificado porque cubre también el fallo del proveedor y no toca `set_audience_status`. Plantilla del 97 con el logo del espacio;
   sin `List-Unsubscribe`: sin confirmar no hay suscripción de la que darse de baja, y el correo dice que, si no fue
   ella, no haga nada. Los
   eventos del simulador se apuntan por `provider_message_id`, como casaría un rebote real.
4. **Límites del Worker**, además de los de la base (un correo por dirección y lista cada 24 horas, tres en total):
   10 altas y 30 confirmaciones por IP cada 10 minutos (KV, `rate-limit.ts`; una IPv6 cuenta por su /64), y el campo
   trampa `website`. La trampa, una clave mal formada, una lista cerrada, sin ruta o una dirección ya confirmada dan la
   misma respuesta que un alta nueva. Límites sabidos: el KV no es atómico (una ráfaga simultánea pasa entera; los
   topes de la base siguen); y un iframe con `sandbox` sin `allow-same-origin` manda `Origin: null` y
   `hooks.server.ts` lo rechaza con 403 (el código para copiar de la fase 3 no debe llevar `sandbox`).
5. **`/public/audience/<clave>/embed` es la única ruta enmarcable:** `frame-ancestors *` y sin `x-frame-options`, en
   `hooks.server.ts` por ruta exacta (`$lib/server/frame.ts`); el resto sigue en `'none'` y `DENY`.
6. **Purga diaria** a las 03:17 UTC (`17 3 * * *`), `audience_purge_pending` desde `worker-cron.ts`.
7. **La baja del público** (`/u/<token>`): baja de la lista; después, «no recibir nada más» (`mailout_unsubscribe_everything`)
   y «volver a apuntarme» por la RPC de máquina `audience_resubscribe` con IP y agente. Si la lista ya no admite la
   vuelta, la página lo dice; si la dirección sigue excluida por otra baja (la de la difusión), también. La rama
   profesional no cambia. «No recibir nada más» (redefinida desde la base viva) ya no convierte una exclusión por
   rebote o manual en `unsubscribe`, así que «volver a apuntarme» no borra un rebote.
8. **Rastro en el navegador:** los tokens de `/c/` y `/u/` se borran de las URL de los eventos de Sentry, y esas dos
   páginas cargan Sentry de cliente sin Replay (las grabaciones no pasan por `beforeSend`). El iframe no carga Sentry
   de cliente, ni service worker, ni IndexedDB en la web de otro (`$lib/public-route.ts`).

**Cómo se revierte.** Quitar las rutas `public/audience` y `c`, el disparador del cron y la rama `list` de `/u`; las
RPC nuevas se borran con `DROP FUNCTION` (`audience_confirmation_context`, `audience_confirmation_failed`,
`private.audience_confirmation_route`) y las dos redefinidas vuelven al cuerpo de `20261102180100_audience.sql`.

**Re-evaluar cuando** llegue SES (fase 4): la confirmación sale ya por el adaptador y el dominio del público, pero el
E2E contra correo real pediría leer un buzón de prueba.

**Nota (2026-11-02, límite de crons):** la purga diaria (`audience_purge_pending`) no tiene cron propio. Cloudflare
rechazó el tercero (`17 3 * * *`, error 10072: Workers Free admite 5 crons por cuenta), así que va dentro de la pasada
de `*/10 * * * *`, la de las 03:10 a 03:19 UTC. Es idempotente, una pasada doble no rompe nada. Si la cuenta pasa a
Workers Paid, puede volver a ser un cron propio.

## [2026-11-02] ADR-176 · Conversaciones con forma de mensajería: dos vistas, Envíos y la lista de chats

**Contexto.** Marco (drop 02-11, punto 110): «el diseño general de conversaciones no funciona. no sé dónde mirar, no
sé qué es conversación y qué no es conversación». El diagnóstico y las tres direcciones están en
`research/product/2026-11-02-conversaciones-diseno.md` (rama `claude/conversations-design-review`). Marco eligió la
dirección A, «hablar y enviar», y la segunda vuelta con su modelo mental: «estamos acostumbrados a apps tipo WhatsApp,
Telegram y demás». Conversación es lo que va y vuelve con alguien; lo que sale a muchos no lo es. Este ADR recoge la
parte de la lente (la vista Envíos y la lista); la ficha como hilo es de otro carril y lleva su propia enmienda a
ADR-099.

**Decisión (Marco, 2026-11-02; construido en el carril de la lista).**
1. **Dos vistas en la cabecera de la lente, por el verbo:** Conversaciones (lo que va y vuelve) y Envíos
   (`?view=envios`, lo que sale a muchos). La lente sigue siendo una y se llama Conversaciones.
2. **Envíos:** difusión e invitaciones en una sola lista, lo que va a salir (borradores) y lo último arriba, con a
   quién, estado y cifras (respuestas, bajas, rebotes), de 20 en 20 (`GET /api/mailout?list=1`; las cifras salen de
   `mailout_preview`, la misma lectura que tenía «Último envío»). Filtro Todos · Difusión · Invitaciones
   (`?tipo=`). Las respuestas de un envío se leen en Conversaciones (`?envio=…&r=respuestas`): un envío no es un
   chat. Arriba, la temporada de Difusión por línea (ADR-135), con «ver las N en Conversaciones»; al lado, las listas
   del público. «Nuevo envío» pregunta: difusión abre la selección de Conversaciones con la etiqueta de Difusión;
   invitación crea el borrador en un espacio cuyo público edita quien llama.
3. **La lista como lista de chats.** Cada fila: monograma y nombre de la organización (ADR-102; un hilo de bolo,
   monograma de trazo discontinuo, porque es un grupo), cuándo, lo último que se dijo (el asunto mientras
   `conversation_feed` no traiga el texto), cuántos sin leer, y una línea de contexto: el turno (sólo «te toca» en
   tinta), el proyecto si el ámbito tiene varios, la etiqueta y la relación o el bolo. La etiqueta deja de ser una
   píldora en cada fila. El hilo del equipo de una sala no es una fila: sus nuevos se suman a su conversación.
4. **Chips con cifra encima de la lista: Todo · Te toca · Se enfría · Equipo.** Filtran la misma lista y ninguno
   cambia la pantalla (`?turno=nuestro`, `?temp=fria`, `?etiqueta=team`, los enlaces que ya usaba el Desk). Etiqueta,
   relación, línea, temperatura (caliente, ronda, parada, sin fecha), envío y orden van en «Filtrar ▾», aparte y con
   otra forma, siempre en la URL. Orden por defecto «lo que pide».
5. **El panel de arriba se pliega en los chips.** Te toca y Se enfría eran cifras que filtraban la lista (ADR-117
   § 1); ahora son exactamente eso. La temporada se muda a Envíos y «Último envío» desaparece (los envíos tienen su
   vista). El bloque «Esperan respuesta» con su «No pide respuesta» de fila se va con el panel: esa acción sigue en
   la ficha y en la selección.
6. **Escritorio a dos paneles** (desde 75 rem): la lista a su medida y la conversación abierta al lado
   (`?abierta=<espacio>/<id>`), con la ficha como la dibuja el vistazo. Es el vistazo de ADR-139 p1, fijo en esta
   lente. Más estrecho, la fila abre la página de la conversación; en el móvil la lista ocupa la pantalla entera y la
   conversación se abre encima. Sin deslizar filas en el móvil.
7. **Selección y alta en la cabecera:** «Seleccionar» y «Añadir conversación». Las acciones en bloque no cambian;
   «Escribir a N» e «Invitar a N» siguen siendo de la etiqueta de Difusión (ADR-138 § 7). En el móvil «Seleccionar»
   no se ofrece en este corte (la pulsación larga del diseño queda para después) y «Añadir» es «+».
8. **Redirecciones:** `?etiqueta=audience` y `?view=audience` llevan a Envíos. `?etiqueta=<clave>` sigue filtrando
   por esa etiqueta; `?etiqueta=team` es el chip Equipo.

**Qué enmienda.**
- **ADR-134 § 2:** las vistas de la cabecera son Conversaciones · Envíos. § 1 (el nombre de la lente) no cambia.
- **ADR-138 § 1 y 2:** la fila de chips de etiquetas desaparece; las etiquetas pasan a «Filtrar» y Equipo a chip de la
  lista. «El panel sigue al chip» se sustituye por «el chip filtra, la pantalla no cambia». § 3 a 7 no cambian: la
  etiqueta sigue sin decidir permisos.
- **ADR-117 § 2 y ADR-118, para Conversaciones:** el dashboard se pliega en chips con cifra; la temporada va a
  Envíos; «Último envío» sale. El Desk no cambia.
- **ADR-173 § 3:** Público deja de ser una vista; sus listas van a Envíos, al lado de la lista, y sus invitaciones
  dentro de ella. `GET /api/audience` ya no devuelve las últimas invitaciones.
- **ADR-139 p1:** en esta lente, en escritorio ancho, el vistazo es el segundo panel fijo y no un diálogo.
- **No cambian, se apoyan:** ADR-102 (la fila es la organización), ADR-098, ADR-142 (quién lee un hilo de bolo).

**Lo que queda.** La vista previa del texto en la fila (redefinir `conversation_feed` para dar un trozo del último
evento y del último mensaje del hilo de la sala): migración de función, con el gate de § 34, la firma de la base viva,
tests RLS y `CACHE_SCHEMA`. Abrir un hilo de bolo como grupo y la selección por pulsación larga en el móvil van con la
ficha y con su carril.

**Cómo se revierte.** Volver a la cabecera con la fila de chips y a `ConversationOverview` desde git (los componentes
borrados: `ConversationOverview`, `ThreadFeed`, `ThreadFeedRow`); sin migración. `CACHE_SCHEMA` sube con la vuelta.

## [2026-11-03] ADR-177 · Hour de un vistazo: la gramática común (de fuera, nuestro, cuándo) y el monograma de persona

**Contexto.** Tras el 110 (ADR-176), Marco pidió aplicar sus conceptos a cada pantalla para que la app se entienda de
un vistazo. Un informe por pantalla (`build/coordination/app-at-a-glance/`, fuera de git) y una mesa entre su autor y
una persona usuaria final (`app-at-a-glance/mesa/conclusiones.md`, firmada por la usuaria) lo bajaron a pocas reglas.
Dato que manda: en `muk-cia` hay 152 conversaciones, casi todas sin contacto ni historia; 123 de 155 organizaciones son
una persona sola; ninguna tiene tipo ni ciudad (la ciudad está en la persona). Marco validó el conjunto el 2026-11-03.

**Decisión.**
1. **Tres clases de cosas, iguales en toda la app.** De fuera (sala, festival, ayuntamiento, programadora), nuestro
   (espacio, espectáculo, línea, el grupo del equipo de un bolo) y cuándo (función o fecha, con el día y el mes). El
   dinero no es una clase: es el hueco de la cifra en la fila. El bolo lleva el glifo del eje que falte en esa pantalla.
2. **Palabras antes que glifos.** Cada contacto de fuera lleva tipo y lugar al lado («Teatre de la Llum · sala ·
   Girona», «Marta Vidal · por libre · Lleida»); sin tipo, sólo la ciudad, nunca «otro». La ciudad se toma de la
   persona si la organización no la tiene. Una persona de fuera lleva su casa («técnico de Teatre de la Llum»); una del
   equipo, su papel («luces»).
3. **Monogramas (Marco).** Redondo = persona; cuadrado = organización, lo nuestro y el cuándo. El color dice nuestro
   frente a de fuera: personas y organizaciones de fuera en gris; personas del equipo con el color del espacio; lo
   nuestro con su `IdentityMark`. El grupo del equipo de un bolo lleva el `IdentityMark` de su espectáculo, no trazo
   discontinuo. Una organización que es una sola persona y se llama como ella se enseña como persona (redonda, «por
   libre»). La forma nunca va sola: siempre con la palabra.
4. **Los dos ejes.** El ámbito es dónde estás (barra lateral); el contacto es con quién (fila y ficha). Cada fila
   enseña el eje que no está fijado. Ficha de sala y ficha de espectáculo son espejo: los mismos bloques, girados. La
   persona no tiene espejo (ADR-102): su ficha es «dónde sale».
5. **El turno en palabras distintas:** «Nos toca responder» (a la compañía) frente a «esperando su respuesta»; «Se
   enfría» pasa a «Sin noticias».
6. **Quién lo lee, antes de escribir.** Cada destino del cuadro de escribir cambia color, frase y verbo: «Sale por
   correo a …» con «Enviar correo a Laia»; nota en ámbar con «Laia no lo ve» y «Guardar nota»; nunca «Enviar» a
   secas. Al abrir, el destino por defecto de esa conversación, no la última pestaña usada. El grupo del bolo dice
   quién lo lee con nombre y papel, y que la sala no está.
7. **La barra lateral sin el título «Ámbitos»:** la lista sola («Todo · MaMeMi · Ona»).
8. **Lo que no cambia:** Hoy conserva sus bandas (ADR-117, 121; sólo cambia la fila de «Te espera»); Cuentas conserva
   sus cuatro cifras grandes; sin cifra en las pestañas de lente; el dinero se escribe en Cuentas (ADR-043).

**Qué enmienda.**
- **ADR-176 § 4:** los chips a 0 no se enseñan; «Sin contactar» es chip cuando domina; «Se enfría» pasa a «Sin
  noticias» y «Te toca» a «Nos toca»; «Filtrar» suma Zona y Tipo, y hay orden por ciudad.
- **ADR-176 § 5:** «No pide respuesta» vuelve a la fila como «Ya está», de un toque, con deshacer y una línea de
  «cómo» opcional; en el hilo queda «Núria: ya está · hoy».
- **ADR-176, monograma (`ChatMonogram`):** de cuadrado único a redondo para persona y cuadrado para organización.

**Queda fuera.** La persona contacto de varias organizaciones a la vez (la programadora de tres festivales) se aparca
hasta un caso real: hoy `workspace_person.organization_id` es uno. ADR-176 § 2 (la temporada en Envíos) no cambia.

## [2026-11-05] ADR-178 · Buscar frente a acotar: la barra busca y la pastilla filtra (enmienda ADR-152)

**Contexto.** Marco, 05-11 (tarea 125): la barra «Busca o salta a un proyecto o línea…» y la pastilla «Todo» abrían
la misma paleta, vacía, y las dos solo acotaban el ámbito; ninguna saltaba. Elegir un proyecto lo añadía a «Construyendo»
en vez de abrir su ficha, y abrir era la acción secundaria («abrir ↗» o ⌘↵). Y la pastilla «Todo», discontinua y en
cursiva, se leía como un estado y no como algo que se pulsa. El estándar (Linear, GitHub, Notion) separa las dos cosas:
la barra busca y salta; el filtro vive en su propio control. Sin migración ni API; ninguna forma de la caché cambia.

**Decisión.**
1. **Una paleta, dos puertas** (`CommandPalette`, prop `mode`; lo que hace cada gesto en cada puerta es
   `$lib/palette-mode`, con test). La barra de arriba, ⌘K y el botón del raíl la abren como **búsqueda**; la pastilla
   del ámbito («Todo» y «+ añadir» de su diálogo), como **filtro**.
2. **Búsqueda.** Elegir una fila (clic o ↵) abre su ficha: el espacio, el proyecto, la línea, la persona; contactos,
   conversaciones, lugares, funciones, bolos, días y «crear» hacen lo que ya hacían. Junto a lo que se puede acotar
   (espacio, proyecto, línea, persona) va «acotar» como acción secundaria (⇧↵ con el teclado): deja el ámbito en esa
   sola cosa, sustituyendo lo que hubiera, y cierra. Sin bandeja «Construyendo» ni «Aplicar»: combinar es del filtro.
   El › para entrar en un espacio o un proyecto sigue igual.
3. **Filtro.** Encabezado «Ver solo…» (también nombra el diálogo). Por dentro es el constructor de ADR-152 sin cambios:
   la fila se añade o se quita, «abrir ↗» es la secundaria, ⇧↵ o «Aplicar» lo fijan.
4. **La pastilla es un control.** Sin acotar, «Todo» va con su ▾, en la letra del cuerpo y derecha, con borde
   continuo y sin tinte (el tinte queda para cuando acota); `aria-haspopup="dialog"` siempre. Su nombre accesible no
   cambia («Ámbito: Todo. Acotar»).
5. **Textos.** El diálogo de búsqueda se llama «Buscar» y su campo dice «Busca un proyecto, una línea, una persona, un
   contacto…»; el botón del raíl pasa de «explorar y combinar» a «buscar». La clave `palette.aria` («Construir un
   alcance») se borra; los E2E que la nombraban buscan ahora el diálogo «Search».

**Qué no cambia.** ⌘K, el raíl con sus ámbitos, `?scope=`, el diálogo de la pastilla acotada (ADR-152 § 3 y § 4) y
lo que se busca en el servidor (`palette-search`).

**Cómo se revierte.** Quitar `mode` de `CommandPalette` (vuelve a ser el constructor siempre) y `$lib/palette-mode`;
recuperar `.lensscope--all` discontinua en cursiva y las claves `palette.aria` y `shell.browse` de la historia.

**Re-evaluar cuando** Marco lo use: si «acotar» desde la búsqueda debería sumar a lo acotado en vez de sustituirlo.

> **Superseded by ADR-202 (2026-11-13), en § 1 y § 4.** Una puerta, no dos: buscar y acotar son un solo campo y la
> pastilla desaparece. La búsqueda y su «acotar» como acción secundaria (§ 2) siguen.

## [2026-11-05] ADR-179 · Conversaciones: el turno se dice una vez (diseño de la lente; enmienda ADR-176 y ADR-177)

**Contexto.** Marco, 05-11: «el diseño de Conversaciones no es una cosa suficientemente buena». Diagnóstico (carril
`claude/conv-design`, boceto en el artifact «Conversaciones, boceto»): el turno, la razón de la lista, se leía lo
último, en mono mayúsculas en la tercera línea y repetido en cada fila; mono en mayúsculas en todas partes; filas de
tres líneas (87 px); la columna derecha con fecha, cifra y «Ya está» en tres alturas; cuatro formas de marcar la
selección en una pantalla; la ficha vacía sin decir nada; la banda de temporada en caja con la leyenda repetida.
Marco eligió la dirección A con todo lo recomendado. Sin migración, API ni forma de caché.

**Decisión.**
1. **Todo va en dos secciones:** «Nos toca · N» y «Lo demás · N» (`ConversationFeed`). El turno se dice en el rótulo;
   la fila no lo repite (sí el seguimiento, que dice por qué nos toca sin que nos hayan escrito). Bajo el chip «Nos
   toca» lo dice el chip. Con una etiqueta acotada, el turno sigue en la fila.
2. **La fila de chat, dos líneas** (`ChatRow`): nombre con qué es y dónde, y cuándo; quién y lo último, y la cifra de
   nuevos. Columna derecha de dos huecos en la misma vertical. Una tercera línea, en la letra del cuerpo y pequeña,
   sólo con lo que la lista no dice ya: etiqueta, proyecto o línea sólo si las filas los mezclan (o en una búsqueda),
   el bolo. Monograma de 2 rem con iniciales en sans.
3. **«Ya está» en el hueco de la hora:** con puntero, al pasar o al enfocar la fila; en pantalla táctil, siempre. Es
   un botón callado (`btn--quiet btn--xs`), no una caja.
4. **Tres papeles de selección, una forma cada uno:** navegar entre lentes, la píldora en tinta (sin cambio); las
   vistas de una lente, pestaña con raya (`.viewtabs`, base.css); los filtros de una lista, caja suave con su cifra
   (`.listfilter`, base.css: chips de Conversaciones y tipos de Envíos).
5. **Mono en mayúsculas sólo en el rótulo de una sección**, nunca dentro de una fila (ADR-145 § 3, llevado a la fila).
6. **Buscar en la lista** es la lupa con «Buscar» en la fila de los filtros, sin caja; crece al tomar el foco o con
   texto. En el móvil, la lupa sola. La barra de arriba sigue siendo la búsqueda de la app (ADR-178).
7. **La ficha vacía resume:** «Nos toca en N.», la que más espera (la primera de `due.rows`, ya ordenada) y «Abrir …»;
   sin nada pendiente, «Nada nos espera.».
8. **Envíos:** secciones «Por salir» (borrador, revisión, cola, pausa) y «Enviados»; fila de dos líneas (asunto y
   fecha o estado; tipo, a quién, estado si no lo dice la sección, cifras). La temporada sin caja: la clave de colores
   una vez, barras de 6 px de croma más baja, las cifras de cada barra en palabras y «Ver las N» al pie.

**Qué enmienda.** ADR-176 § 3 (la línea de contexto ya no lleva el turno en Todo ni la etiqueta siempre) y § 4 (los
chips se dibujan como filtro, no como píldora). ADR-177 § 5 en la lista: «Nos toca» es rótulo de sección.

**Cómo se revierte.** Revertir el commit del carril: sólo presentación, sin datos.

## [2026-11-05] ADR-180 · El correo de un envío, la carta entera; y la pantalla con «Así le llega» al lado (enmienda ADR-172 y 104)

**Contexto.** Marco, 05-11: «miremos lo de enviar los emails». Diagnóstico y boceto («Correos de envíos, boceto»):
la identidad salía dos veces (firma y pie), la baja enseñaba la URL entera, a una persona suscrita en otro idioma el
campo de fecha le salía en el suyo dentro de una frase en el del texto, la invitación no tenía la función a la vista,
la imagen cortaba la carta entre la despedida y la firma, sin modo oscuro ni texto de previsualización; y en la
pantalla la vista previa quedaba unos 700 px bajo el primer campo y lo que impedía enviar estaba repartido. Marco
eligió A, «la carta entera», con lo recomendado. Sin migración ni API.

**Decisión.**
1. **La difusión sigue siendo una carta** (texto primero, el texto plano es el correo).
2. **Quién, una vez:** el pie no repite la compañía si la firma ya la nombra; una firma guardada sin el nombre lo
   devuelve al pie (`footerWho`).
3. **La baja con palabras en el HTML** («Daros de baja en un clic · Privacidad», `footerHtml`); el texto plano sigue
   llevando la URL. Cabeceras de RFC 8058 sin cambio.
4. **La imagen va tras la firma**, como postdata enlazada al dossier.
5. **La invitación lleva un bloque de la función** montado de los datos (obra; cuándo, con día y hora; dónde; «Se
   confirma respondiendo a este correo»), en el HTML y en el texto plano, tras el cuerpo. Sin día, no hay bloque.
6. **Dos idiomas, cada uno en lo suyo** (enmienda 104): lo que va dentro del texto (sus campos, el bloque de la
   función, el `lang` del HTML) en el idioma del texto; el pie (por qué le llega, la baja), en el de la suscripción.
7. **Modo oscuro:** `color-scheme: light dark` y una hoja corta con clases para los clientes que la leen (enmienda
   ADR-172, que pedía cero hojas: es la única); el logo lleva fondo claro propio en oscuro.
8. **Texto de previsualización** oculto: la primera frase tras el saludo.
9. **La pantalla del envío:** escribir y a quién a la izquierda, «Así le llega» a la derecha, fija, con Con
   plantilla o Solo texto, Escritorio o Móvil y Claro u Oscuro; en el móvil, pestañas Escribir · Vista previa · A
   quién. La barra de enviar dice lo que falta (dominio, la base de N, asunto y texto), cada cosa con su camino. Los
   campos se insertan con su nombre legible. «Respuestas a» sin dominio ya no deja una dirección vacía.

**Queda fuera.** La baja por un dominio de la compañía en vez de `hour.zerosense.studio`; «Añadir al calendario» en
la invitación (un .ics servido); marcar en la vista previa lo que sale de un campo.

**Cómo se revierte.** Revertir los commits del carril; sólo presentación y composición, sin datos.

## [2026-11-05] ADR-181 · El correo de cada día lleva nombre en el remitente y cita lo que responde

**Contexto.** Marco, 05-11, al ver los correos: «quiero saber cómo se ven los emails a diario también». El correo uno
a uno que sale desde una conversación (ADR-099, por el Gmail conectado, texto plano) salía con la dirección sola en
el remitente, y una respuesta enlazaba el hilo por cabeceras pero no citaba el mensaje al que respondía: quien lo lee
fuera del hilo no ve a qué se contesta. Marco: «sí, hazlo».

**Decisión.**
1. **El remitente lleva nombre:** la persona y su compañía en su buzón («Marco Rubiol · MüK Cia»), la compañía en el
   común (`senderName`); sin nombre que poner, la dirección sola, como antes. Codificado como palabra MIME y sin
   saltos de línea.
2. **Una respuesta cita lo que responde,** como un cliente de correo: «El mar, 3 nov 2026, 10:14, Laia Puig escribió:»
   y cada línea con «> », a lo sumo 30 líneas, en el idioma de quien escribe (`replyQuote`). El autor es el contacto
   si el correo citado entró, quien escribe si salió de aquí.
3. **El registro guarda sólo lo escrito,** sin la cita: el historial ya tiene el correo citado.
4. **Sigue en texto plano.** Es correo de persona a persona; no pasa por la plantilla de los envíos (ADR-180).

**Sin verificar.** Cómo pinta cada cliente el nombre y la cita: no se ha enviado ningún correo real.

**Cómo se revierte.** Revertir el commit; sin datos ni migración.

## [2026-11-05] ADR-182 · «Apuntar llamada» desde la cabecera de Conversaciones (121 A)

**Contexto.** Marco, 05-11 (tarea 121, boceto «Hour 121», sección A, con las recomendaciones elegidas): apuntar una
llamada desde el móvil sin buscar antes la conversación. Hasta ahora sólo se podía desde el cuadro de escribir de una
ficha abierta: primero encontrar la conversación, luego «Apuntar». Lo que se recuerda al colgar es con quién.

**Decisión.**
1. **La puerta:** «Apuntar llamada», un botón con palabras (no un glifo) en la cabecera de la lente Conversaciones,
   sólo allí y en la vista de chats (no en Equipo ni en Envíos), para quien edita conversaciones. En el móvil queda
   entre el título y el «+»; en escritorio, junto a «Añadir conversación».
2. **¿Con quién?:** una búsqueda sobre las personas (dossier del espacio, nombre o email) y las organizaciones de los
   espacios en pantalla (`GET /api/conversations/call-targets`, con la RLS de quien busca), en dos grupos, cada fila
   con tipo y lugar (ADR-177 § 2: la casa de la persona, «por libre», el tipo de la organización) y cuántas
   conversaciones tiene y de qué proyectos. Sin texto, las organizaciones de las últimas conversaciones con contacto.
   Una organización que es una sola persona y se llama como ella sale sólo como esa persona. Las personas del equipo
   (reparto, técnica o «voy», como `/api/team`) salen pero no se eligen: una llamada interna no es una conversación,
   va en el grupo del bolo; la fila lo dice.
3. **Qué conversación:** las de una persona son las suyas como contacto y las de su casa (la conversación es con la
   organización). Con varias, la última tocada (el último contacto o la última escritura, la más tarde), con el cambio a
   la vista en el mismo paso. Sin ninguna, el mismo paso pregunta «¿De qué espectáculo?» entre los activos de su
   espacio (preelegido si hay uno) y la conversación se abre por el `POST /api/conversations` de «Añadir conversación»
   (con `person_id` u `organization_id`; un 409 con `conversation_id` usa esa). Abrir una pide un proyecto hoy
   (`create_conversation`), así que el paso existe.
4. **Qué se guarda:** «La llamé yo / Me llamó», cuándo (ahora; «Cambiar» abre día y hora, y una hora que no ha llegado
   no se acepta) y la nota. Es el mismo `conversation_event` que apunta el cuadro de escribir (`kind='call'`,
   `direction`, `occurred_at` sólo si se cambió, si no lo sella el servidor), por el mismo
   `POST /api/conversations/:id/events`: cuenta para el turno igual. Debajo, «Después: esperando su respuesta» o
   «nos toca responder», mientras la hora sea ahora.
5. **Deshacer sin borrar historia:** el historial no se borra (ADR-098, no hay DELETE de un evento), así que la llamada
   espera el plazo del aviso (`CREATED_TOAST_MS`) antes de escribirse, como la nota de «Ya está» (ADR-177).
   El aviso dice «Llamada con X apuntada.» con «Deshacer» y «Ver conversación». Deshacer no la escribe y, si se abrió
   una conversación para ella, la borra; «Ver conversación» la escribe y abre la ficha. Se escribe también al apuntar
   otra, al salir de la lente y al cerrar sesión; cerrar o recargar la pestaña la envía con `keepalive`
   (`$lib/call-log-pending`).

**Queda fuera.** El monograma de una persona del equipo con el color del espacio (ADR-177 § 3): `ChatMonogram` sólo
sabe gris; la fila del equipo sale en gris con «del equipo». La puerta en Hoy (Marco eligió sólo Conversaciones). Leer
el registro de llamadas del teléfono (la web no puede).

**Sin migración.** Ninguna forma de la caché cambia: la búsqueda es una clave nueva y no se guarda en el dispositivo.

**Cómo se revierte.** Revertir el commit: quita el botón, el diálogo, la ruta `call-targets` y sus claves; sin datos.
## [2026-11-05] ADR-183 · «Llego tarde» en la hoja de ruta del técnico: enlace por persona, aviso sin cambiar horas

**Contexto.** Tarea 121 B. Marco eligió el 2026-11-05 (boceto 121, sección B) la opción recomendada en las cuatro
preguntas: enlace por persona, el aviso no cambia ninguna hora, producción lo ve en Hoy y en el grupo del bolo, y
correo a quien produce la función mientras no haya push. La hoja pública es anónima (ADR-047): el token es la
capacidad, y hasta hoy era por papel, así que la hoja no sabía quién la abría.

**Decisión.**
1. **Enlace personal = enlace de papel + persona.** `roadsheet_share.person_id` (nullable); los de papel no cambian.
   `create_roadsheet_share_for_person(función, persona)` pone el papel desde el equipo: equipo técnico de la función,
   `tech_manager`; reparto, `performer`; fuera, 22023. Se crea desde «Enlaces personales» en la página de la hoja de
   ruta, uno por persona del equipo. Caduca como los demás (ADR-163 § 2).
2. **«Llego tarde» sólo en un enlace personal y sólo el día de la función**, en la zona de la sala (si no, la del
   espacio). Minutos 10, 20, 30, 45+ o «No sé»; una línea opcional de 280 caracteres. Dice quién lo recibe con nombre
   (ADR-177 § 6) y que no cambia ninguna hora. Después, el aviso queda arriba con su estado («Núria lo ha visto») y
   «Cambiar», que avisa otra vez.
3. **Escritura.** `report_roadsheet_late(token, minutos, nota)`, SECURITY DEFINER, la única puerta: el cliente no
   manda ids; la base resuelve enlace, persona y función y rechaza (42501) un enlace inexistente, revocado,
   caducado, de papel o de alguien que ya no está en la función; fuera del día, 22023; más de 3 avisos por enlace en
   una hora, 53400, con la fila del enlace bloqueada. El Worker añade 10 por hora y por IP. Tabla
   `roadsheet_late_notice` con RLS forzada: anon nada, authenticated sólo SELECT con `read:performance`. Auditada
   por `write_audit` con `source = 'roadsheet_link'` y sin actor.
4. **El hito** es el primer momento de la escaleta que aún no ha llegado al avisar; la hora estimada, la del hito
   más los minutos.
5. **Producción.** Banda «Llega tarde» arriba de Hoy y de Ahora con el último aviso de cada enlace de las últimas
   24 h sin «Visto»: «Mover <hito> a HH:MM» (sólo con `edit:performance`; pide confirmación), «Llamar» y «Visto»
   (también sólo con `edit:performance`).
   Producción es quien puede editar la función: Hour no tiene papel de «productor» por función ni por bolo.
6. **Mover una hora** pasa por el documento de collab (ADR-090 P2: el documento manda), compare-and-set de ese
   momento solo; los demás no se mueven. Su final sigue donde estaba salvo que el nuevo inicio lo pase (entonces
   conserva la duración). La base sólo apunta el movimiento que el aviso propone (`record_roadsheet_late_move`), una
   vez. Todas las hojas enseñan «cambiado hoy a las HH:MM · antes HH:MM» en ese momento mientras su hora sea la que
   dejó el aviso.
7. **Grupo del bolo.** El aviso deja una línea de sistema sin autor y el movimiento otra con quien movió
   (`message.system`, `message.late_notice_id`); la pantalla las dice en el idioma de quien lee y `body` guarda el
   respaldo en castellano. Sin bolo vivo, no hay línea.

**Lo que no entra.** El correo a producción: Hour no tiene hoy un camino de correo transaccional (SES es un esqueleto,
ADR-111; el correo de Gmail es el buzón de cada persona). Queda pendiente de ese camino. «Ya he llegado» del boceto
tampoco: el aviso se cierra con «Visto». No avisa a la sala ni hace push.

**Seguridad (revisión antes de aplicar, 2026-11-05).**
- Un enlace personal vale lo que su persona en la función hoy: si ya no está, `get_public_roadsheet` devuelve NULL
  (como un token inválido); si está, manda su papel de hoy, no el guardado. Borrar la persona borra sus enlaces
  (`person_id` con `ON DELETE CASCADE`, no `SET NULL`, que los volvería enlaces de papel anónimos).
- `roadsheet_late_notices()` sólo da el teléfono a quien puede leer la ficha de la persona
  (`private.workspace_person_readable_by_caller`, ADR-124); a un miembro sólo de proyecto, null.
- «Visto» (`mark_roadsheet_late_seen`) pide `edit:performance`, no `read:performance`; la banda no enseña el botón a
  quien no edita.
- El rollback revoca los enlaces personales antes de quitar la columna.

**Cómo se revierte.** `build/runbooks/rollback-20261106-roadsheet-late-notice.sql` (borra avisos y líneas, revoca
los enlaces personales) y revertir el commit del Worker. Orden al desplegar: migración antes que el Worker
(la lectura de mensajes embebe `late_notice_id`).

## [2026-11-05] ADR-184 · La conversación abierta: el lado dice quién, tres pesos con su glifo, los detalles siempre a un toque y el campo por canales

**Contexto.** Marco, 05-11: «mira cuánto espacio desperdiciado en la parte derecha». El panel de una conversación
abierta centraba lo apuntado en una columna estrecha, la carta iba a un lado, la nota del equipo a la izquierda y el
envío a la derecha: cuatro geometrías para un hilo. Cada evento ocupaba tres líneas con su separador de día en mono
mayúsculas; «TEAM ONLY» en mono en cada nota; la cabecera con tres puertas a los detalles («Details», la línea de
contactos y «Close» en su propia fila); los hechos en dos líneas con el turno el último; «Te toca responder» y «No
pide respuesta» cuando la lista ya dice «Nos toca» y «Ya está» (ADR-177 § 5). Boceto en el artifact «Hour, panel de
una conversación: boceto», con cuatro vueltas: Marco eligió A, pidió que juntase todo lo que se habla (correo,
mensaje, llamada), que se distinguiera mejor (con glifos y jerarquía), nada en el centro que no se entienda, los
detalles siempre accesibles (aunque sea por encima) y el campo pensado para cualquier plataforma que pida una
compañía. Sin migración, API ni forma de caché.

**Decisión.**
1. **El lado dice quién.** Lo que llegó de fuera, a la izquierda; todo lo nuestro (correo enviado, llamada que
   hicimos, reunión, apunte, envío, el equipo), a la derecha. El centro es sólo del tiempo: la raya de nuevos y un
   silencio de una semana o más («2 semanas», «3 meses»). `sideOf` y `THREAD_GAP_DAYS` en `$lib/conversation-thread`.
2. **Tres pesos.** Lo hablado con ellos (correo del buzón, correo apuntado, llamada, mensaje, reunión): burbuja, el
   texto en la letra del cuerpo; lo suyo en papel blanco, lo nuestro en un azul muy suave (`--thread-ours-bg`), la
   esquina de su lado más cerrada. El equipo: burbuja ámbar con el candado y «Nombre, solo el equipo». Lo nuestro
   sin destinatario (apunte, envío, aviso de un envío): una línea pequeña sin burbuja.
3. **Glifo y palabra.** Cada entrada empieza por su glifo y por qué fue y de quién: «Llamada de Elena», «Reunión con
   Elena», «Correo de Marco · apuntado», «Apunte». Sin nombre conocido, sólo la palabra («Llamada»). Los glifos viven
   en `ThreadIcon` (un trazo, el tamaño del texto; la forma nunca va sola, ADR-177 § 3).
4. **El tiempo una vez.** Sin separadores de día: la fecha va en cada entrada, y sólo la hora si la anterior es del
   mismo día y del mismo lado.
5. **Cabecera de una fila**: la vuelta (móvil), el monograma, el nombre con sus contactos y el proyecto, «Detalles» y
   «Cerrar» (éste, en la misma fila cuando la ficha va al lado de la lista; sale de la barra del panel). La pregunta
   del tipo (115) va en la línea de contactos, donde irá la respuesta; en una ficha estrecha, en su propia línea
   bajo los hechos. **Los hechos en una línea, el turno primero**: «Nos toca responder · hace 2 semanas  Ya está»,
   el estado (en la voz de la línea, no en la palabra mono de las fichas: `.fact-word` se redefine aquí), los
   bolos, el siguiente paso y «Privada» apagada.
6. **Los detalles siempre a un toque.** Con la ficha a 64rem o más, columna fija a la derecha (`--chat-details-inline`,
   20rem; en su página, pegada al desplazar). Por debajo, «Detalles» en la cabecera los abre encima del hilo, fijos
   al borde derecho de la ventana (`--chat-details-over`, 22rem; en el móvil, la pantalla entera); «Cerrar» o Esc
   los quitan y la conversación sigue donde estaba. Sustituye al diálogo de detalles.
7. **El campo, por canales.** El campo no sabe de correo: dibuja la lista de canales conectados del espacio
   (`$lib/channels`: nombre y glifo, a qué dato del contacto va, si está conectado). Hoy hay uno, el correo. A la
   izquierda, «A Laia» y sus canales; a la derecha, tras una raya, «Nosotros»: Equipo y Apuntar, que existen
   siempre. Un canal sin conector no aparece (Hour no promete lo que no hace); sin la dirección del contacto, sale
   apagado y dice qué falta (lo de hoy con el correo, `mail_send_authorize`). El botón lleva el glifo del canal y su
   verbo (ADR-177 § 6). En el móvil, la palabra sólo en el elegido. Telegram, WhatsApp o el que pida una compañía
   entran con su ficha en `$lib/channels`, su glifo en `ThreadIcon` y su conector; con más de tres hacia fuera, los
   demás irán en «Más ▾», que acaba en «Conectar un canal…» (boceto), a construir con el segundo canal.

**Qué enmienda.** ADR-176, la ficha como chat: la carta de lado y la línea centrada pasan a burbuja y línea pequeña
por peso, y la nota del equipo cambia de lado. ADR-177 § 6: los destinos del campo llevan glifo y se agrupan
(«Correo a Laia» pasa a «A Laia · Correo»; «Nota del equipo», a «Equipo»). `--thread-ours-bg` pasa del crema
hundido al azul suave también en el grupo del bolo (`MessageItem`, burbujas propias).

**La medida de la página no cambia (Marco, 05-11).** `--page-width` (1240, una medida para toda la app desde el
31-07) deja a 2000 px el panel al lado de la lista en unos 50rem: ahí los detalles se abren encima, nunca al lado.
Marco eligió dejarlo así antes que quitar la medida en la vista de dos paneles.

**Cómo se revierte.** Revertir el commit del carril: sólo presentación, sin datos ni caché.

## [2026-11-06] ADR-185 · El equipo en la misma historia, en banda; «+ Apuntar» aparte (enmienda ADR-184)

**Contexto.** Marco, 06-11, sobre lo construido en ADR-184: «la parte del log no acaba de funcionar, y lo del equipo
tampoco». La nota del equipo iba a nuestro lado, en burbuja ámbar, junto a lo que le dijimos a la sala: el lado
derecho mezclaba «lo que le dijimos» con «lo que hablamos entre nosotros». «Apuntar» era una pestaña del mismo campo
que los canales hacia la sala, y no es escribir a nadie. Cuatro opciones en el artifact «Hour, el equipo y lo
apuntado en una conversación: 4 opciones» (A al margen, B dos pestañas, C colgando de cada entrada, D banda e
interruptor). Un agente independiente lo miró desde el oficio y las herramientas parecidas (Front, Missive, Help
Scout, Intercom: una sola línea de tiempo, la nota marcada por color y no por posición; HubSpot: «Log call» y «Log
meeting» como acción aparte) y recomendó D con dos ajustes; Marco aprobó todo lo recomendado.

**Decisión.**
1. **El equipo en la misma historia, en banda.** La nota del equipo deja de tener lado: banda ámbar de lado a lado,
   con su raya, el candado y «Nombre, solo el equipo». Quien vuelve tras semanas lee una sola historia: lo que pasó
   con la sala y lo que opinó el equipo, en orden.
2. **Una nota puede citar la entrada de la que habla.** «Comentar al equipo» en cada burbuja (al pasar o al enfocar
   con puntero; siempre en pantalla táctil) pasa el campo al equipo con la cita en su primera línea («> Reunión con
   Elena · 29 sept · 11h: Café en la sala…»); en el hilo la cita se dibuja encima del texto, apagada y con su raya.
   Va en el texto de la nota (`citeLine`, `splitCite`), sin columna nueva: fuera del hilo se lee como texto normal.
   Si hiciera falta saltar a la entrada citada, entonces una columna `message.cites_event_id`.
3. **Que nada salga a la sala por error.** No hay interruptor: el destino es la pestaña del campo (como el modo
   «Note» de Help Scout e Intercom). En el equipo el campo entero se vuelve ámbar y el botón dice «Guardar para el
   equipo»; hacia la sala, «Enviar correo a Laia».
4. **«+ Apuntar» aparte.** Sale de las pestañas: un botón al final de la fila abre encima del campo qué fue (llamada,
   reunión, mensaje, correo, apunte, con su glifo), quién empezó (yo o ella; sin «quién» para una reunión o un
   apunte), cuándo (ahora u otro día) y qué se dijo; el botón dice «Apuntar llamada». Al apuntar o cancelar, el campo
   vuelve a donde se escribía. Es el mismo registro que «Apuntar llamada» de la cabecera (ADR-182).
5. **Lo apuntado, sin forma aparte.** Burbuja normal en el lado de quien empezó, con «· lo apuntó Anouk» (o «·
   apuntado» si no se sabe quién). Nada de borde discontinuo: se lee como borrador o pendiente, lo contrario de
   «esto pasó».

**Qué enmienda.** ADR-184 § 2 (la nota del equipo, de burbuja a nuestro lado a banda sin lado) y § 7 (Apuntar deja
de ser destino del campo). El verbo del equipo pasa de «Guardar nota» a «Guardar para el equipo».

**Sin migración, API ni forma de caché.**

**Cómo se revierte.** Revertir el commit del carril: sólo presentación; las notas con cita se siguen leyendo, con
su primera línea «> …» como texto.

## [2026-11-06] ADR-186 · Un mensaje apuntado dice por qué app: «WhatsApp de Elena»

**Contexto.** Marco, 06-11: «quiero que se distinga». Hour no está conectado a WhatsApp; un WhatsApp sólo entra si
alguien lo apunta, y hasta ahora el registro guardaba «mensaje» sin la app: el hilo decía «Mensaje de Elena» igual
para un WhatsApp, un SMS o un Telegram.

**Decisión.**
1. Al apuntar un mensaje («+ Apuntar», ADR-185), una fila más: **por dónde**, WhatsApp, SMS, Telegram u otra, cada
   una con su glifo (WhatsApp de por defecto, lo que más se usa con una sala).
2. Se guarda en `conversation_event.metadata.via` por el `p_metadata` que `record_conversation_event` ya aceptaba:
   **sin migración**. La ruta construye el `metadata`; quien llama sólo manda `via` (`MESSAGE_APPS`), y sólo cuenta
   para un mensaje. La lectura lo trae como `via` (`CONVERSATION_EVENT_FULL_SELECT`); `CACHE_SCHEMA` sube a 27.
3. En el hilo, «WhatsApp de Elena», «SMS de Anouk», «Telegram de Elena», con su glifo (los de WhatsApp y Telegram
   son dibujos propios, no las marcas). «Otra» o un mensaje antiguo sin app siguen como «Mensaje de …».
4. Cuando un canal se conecte (ADR-184 § 7), su conector escribirá el mismo `metadata.via`: el hilo no cambia.

**Cómo se revierte.** Revertir el commit; los eventos con `metadata.via` se siguen leyendo como «Mensaje».

## [2026-11-07] ADR-187 · Un correo entra donde toca: hilo, un solo candidato o el más reciente como suposición (127)

**Contexto.** `mail_ingest_message` creaba un evento en cada conversación elegible donde la contraparte era contacto,
con el cuerpo copiado: la misma persona, contacto de una sala en dos proyectos, veía cada correo en las dos
conversaciones. Es el primer trozo del diseño de colocación de mensajes (tarea 126, ADR en borrador aparte, todavía en
iteración con Marco). Marco, 07-11: arreglarlo ya con las reglas 1 a 3 de ese diseño, y con dos o más candidatos, «la
más reciente».

**Decisión.**
1. **Hilo:** un correo que sigue un hilo que ya está en una o más conversaciones (mismo `provider_thread_id` en el mismo
   buzón, o In-Reply-To/References a un correo suyo) entra solo en esas, aunque la contraparte sea contacto de otras
   por fechas.
2. **Un solo candidato:** sin hilo, si la contraparte era contacto ese día de una sola conversación, entra ahí.
3. **Dos o más candidatos sin hilo:** entra en la de actividad más reciente (`last_contacted_at`, sin fecha al final;
   desempate por id), con `metadata.placement = 'guess'` y `metadata.candidates` (los ids, del más reciente al más
   antiguo). Se ve y cuenta para el turno; no se duplica. Cuando exista «Por colocar», esas marcas son lo que pregunta.
   Las respuestas siguen al hilo (regla 1), así que una suposición arrastra su conversación.
4. La regla «chat atado» del diseño no aplica al correo: no existe atadura.

**Qué enmienda.** ADR-102, añadido 4: la regla de fechas e hilo sigue, pero ya no suma conversaciones; elige.

**Sin cambios de API ni de caché** (la lectura no trae `placement`). Migración
`20261107100000_mail_ingest_placement` sobre la firma viva; sin datos que migrar (en producción, 1 correo sincronizado,
ninguno en dos conversaciones).

**Cómo se revierte.** `build/runbooks/rollback-20261107-mail-ingest-placement.sql` vuelve a la definición anterior; los
eventos que entraron entre medias se quedan donde están.

## [2026-11-07] ADR-188 · Dónde va cada mensaje: guardar una vez, colocar en cero o más sitios (comms, todos los canales; tarea 126)

**Contexto.** Marco, 07-11: «cada persona está atada a diferentes shows, eso significa que cada mensaje tiene que
estar donde toca; quizá hay mensajes que no están en ningún sitio o algunos mensajes que están en dos bolos». Un
mensaje llega a una persona, no a un show, y una persona es contacto de varias conversaciones (ADR-102: la
conversación es con la organización, por proyecto). Hasta el ADR-187 el correo entraba copiado en todas las
conversaciones donde la contraparte era contacto, y lo que no tocaba a ninguna se tiraba. Con WhatsApp, Telegram y SMS
eso no aguanta: más volumen, chats sin asunto ni hilo, canales personales. Diseño y boceto en el carril de colocación
(https://claude.ai/artifact/HqxFwoaN5ir7tsjAqohYH5); Marco cerró las cuatro preguntas el 07-11 (1a, 2b, 3a, 4a).
El ADR-187 ya aplica este diseño al correo.

**Decisión (Marco, 2026-11-07; sin construir salvo el ADR-187).**
1. **El mensaje se guarda una vez** (`channel_message`), con su canal, su chat y sus partes; su remitente se resuelve
   a una persona del espacio por `person_handle` (correo, número, id), o queda «número sin nombre». El cuerpo no se
   copia por sitio.
2. **Cero o más colocaciones** (`message_placement`), en dos superficies: en una conversación, con marca de bolo
   opcional, y en el tablón de un bolo, para grupos atados al bolo. **La marca de bolo no amplía la audiencia**: lo que
   dice la programadora no sale en el tablón del técnico. Dos bolos de la misma conversación son un sitio con dos
   marcas, y el mensaje sale una vez. La colocación en una conversación es su `conversation_event` (sin cuerpo,
   apuntando al mensaje): quien lee el registro (turno, «se enfría», `conversation_feed`) no cambia.
3. **Sin sitio no es un sitio.** Un mensaje sin colocación viva sale en la ficha de su persona, como vista; nada
   cuelga de la persona (ADR-092 intacto). No pregunta.
4. **Reglas, en orden:** (1) hilo o tanda: hereda las colocaciones de lo que sigue; (2) chat atado: va donde está
   atado; (3) un solo candidato (contacto en esa fecha de una sola conversación viva): va ahí; (4) ningún candidato:
   sin sitio; (5) dos o más: a la de actividad más reciente, como suposición. Las cuatro primeras son deterministas.
5. **Lo dudoso se ve ya, como suposición, y «Por colocar» pide confirmarlo** (Marco, 1a). Cuenta para el turno desde
   que llega: una respuesta de la sala no espera escondida. Confirmar no cambia nada; mover lo cambia de sitio. La
   sugerencia de la tarjeta sale primero de una regla barata (proyecto, ciudad o fecha de un bolo nombrados) y, si no
   decide, de un modelo pequeño (del orden de céntimos al mes por compañía). «Por colocar» es un chip con cifra en la
   cabecera de Conversaciones, solo cuando hay algo; no va al Desk. Al confirmar un chat, Hour ofrece atarlo («lo de
   Elena, a Kosmos hasta el 15 de marzo»).
6. **Se coloca la tanda, no el mensaje:** las respuestas siguen a su hilo de correo; en un chat directo, los mensajes
   a menos de 3 horas entre sí van juntos (umbral a ajustar con el uso).
7. **Marca de bolo solo si es segura** (Marco, 3a): sola cuando la conversación tiene un único bolo en curso (del
   trato a la última función, más el margen de ADR-142); con varios, sin marca y sin preguntar. Se añade a mano desde
   el mensaje.
8. **Canales personales: entra todo chat con alguien que ya es contacto en Hour, como el correo** (Marco, 2b; amplía
   ADR-099 §3 a todos los canales). Un chat se saca con «No es de trabajo», y desde entonces no se lee. Un chat 1 a 1
   con alguien del propio espacio no se lee nunca: lo de dentro se habla en Hour. Un número desconocido en un chat
   directo no se guarda (Hour solo dice cuántos hay, con «Añadir contacto»); en un grupo que ya entra, sí, como «número
   sin nombre».
9. **Un grupo atado a un bolo caduca con el bolo** (Marco, 4a), como la membresía de ADR-142 §2: al acabar el día
   siguiente a la última función, lo nuevo del grupo vuelve a preguntar «¿a qué bolo?».
10. **Ver = dueño del canal + audiencia de cada sitio donde está colocado.** Un mensaje sin sitio de un canal personal
    solo lo ve su dueño; de uno común, quien lo comparte. Colocar es publicar: pide editar el sitio y ser dueño del
    mensaje o compartir su canal.
11. **Mover queda en `audit_log`** (quién, qué mensaje, de dónde a dónde, motivo; nunca el cuerpo, ADR-100). Quitar la
    última colocación lo devuelve a sin sitio; nunca se borra.

**Esquema en borrador** (sin migración): `channel_account` (generaliza `mail_account`: tipo, alcance personal o común,
dueño), `channel_chat` (id externo, directo o grupo o hilo de correo, `excluded` por «No es de trabajo», atadura a una
conversación o a un bolo con caducidad), `person_handle` (persona, tipo, valor normalizado, único por espacio),
`channel_message` (una vez; idempotente por cuenta e id externo), `channel_message_party` (de, para, cc, miembro de
grupo) y `message_placement` (mensaje, conversación o bolo, superficie, estado `placed | guess`, motivo, candidatos,
quién y cuándo, retirada). Detalle en la nota del carril (`colocacion-mensajes-diseno.md`).

**Qué enmienda.** ADR-102, añadido 4 (fechas e hilo pasan a ser las reglas 1 y 3, para todos los canales); ADR-099 §3
(el filtro «solo contactos» vale para todos los canales, con «No es de trabajo» como salida por chat). Generaliza el
ADR-187 (correo) a todos los canales. No cambian, se apoyan: ADR-083, ADR-092, ADR-093, ADR-099 §4-5, ADR-100,
ADR-106, ADR-142, ADR-186.

**Rechazado.**
- *El mensaje vive con la persona y cada conversación lo filtra* (sin colocaciones): no puede decir «esto no es de
  aquí», repite cada mensaje en todas las conversaciones de la persona y no controla la audiencia mensaje a mensaje.
- *Duplicar el mensaje por sitio* (el correo antes del ADR-187).
- *Lo dudoso espera sin publicarse* (1b): si nadie mira la bandeja, el mensaje no existe.
- *Solo entra el chat que alguien declara de trabajo* (2a): Marco prefiere la regla del correo.
- *Preguntar la marca de bolo siempre* (3b) y *atar un grupo para siempre* (4b).
- *«Por colocar» dentro de cada ficha, sin bandeja*: lo que espera es invisible desde la lista.
- *Una «colocación en persona»*: haría de la persona un contenedor (ADR-092).

**Consecuencia sabida (2b).** Con un canal personal, un chat con alguien que es contacto y también amigo entra entero,
y si esa persona solo está en una conversación, sus mensajes se colocan solos ahí, a la vista de quien lee esa
conversación. La salida es «No es de trabajo» en el chat y quitar lo colocado; conviene que la primera vez que un chat
personal entra, Hour lo diga una vez.

**Supuestos abiertos (carril de captura).** Leer chats sueltos y no la cuenta entera; ids estables de chat y de
mensaje; traer historial de un contacto nuevo. En el primer escalón (importar el «Exportar chat», compartir a Hour,
tarea 128) el sitio se elige al importar o compartir, con estas mismas reglas como propuesta.

**Status.** Decidido, sin construir salvo el correo (ADR-187). Comms sigue tras el portón de Marco; la captura de
WhatsApp (128) va detrás de este ADR. **Re-evaluar cuando** haya un segundo canal conectado y una temporada con dos
proyectos vivos en las mismas salas: cuántas suposiciones se mueven, si el umbral de tanda aguanta, y si la regla 2b
mete demasiado de lo personal.

## [2026-11-08] ADR-191 · Importar al público: la declaración la exige la base y la de clientes dice «puedo demostrarlo» (105)

**Contexto.** ADR-173 § 6 y plan del público § 3.6: una importación lleva una base declarada y la declaración
guardada. En la fase 1, la casilla de la declaración vivía en la pantalla y en el endpoint (`statement_accepted`), pero
`import_audience` no la recibía: una llamada directa a la RPC importaba sin aceptar nada. Y la declaración de clientes
(`relationship`) era sólo «Han sido clientes de {compañía}», sin «puedo demostrarlo» y sin decir que el trato fue
directo, que es lo que el plan marca como dudoso (si vendió la sala o una ticketera, LSSI 21.2 probablemente no aplica).

**Decisión.**
1. **La base exige la declaración**: `import_audience` lleva `p_statement_accepted boolean DEFAULT false` y sin `true`
   no importa nada (22023), con las dos bases. La lectura conservadora de la tarea: la de consentimiento ya decía «puedo
   demostrarlo» pero tampoco se comprobaba en la base.
2. **Texto de clientes, versión 2**: «Han sido clientes de {compañía}: compraron o contrataron directamente a
   {compañía}, no a una sala ni a una ticketera. Puedo demostrar que estas personas han sido clientes de {compañía}.»
   (ca, en, fr en el mismo sentido). El de consentimiento no cambia.
3. **Se guarda la versión**: `audience_import.statement_version` (1 las de antes, 2 desde esta migración), junto a lo que
   ya había: quién (`declared_by`), cuándo (`declared_at`) y el texto exacto en su idioma (`statement_text`).
4. Firma nueva: se borra la vieja en la misma migración (`20261108110000`) para no dejar sobrecarga.

**Pendiente.** La redacción, para el abogado (plan § 3.7, puntos 2 y 4). Si cambia, sube `statement_version`.

**Cómo se revierte.** `build/runbooks/rollback-20261108-audience-import-statement.sql`, después de desplegar la app
anterior.

## [2026-11-07] ADR-189 · Importar un chat de WhatsApp: se lee en el dispositivo, se coloca por tandas, el núcleo del ADR-188 (tarea 128)

**Contexto.** Fase 1 de la captura de mensajes (investigación https://claude.ai/artifact/TNyuNaqjjUeYtdCEdctKoh):
el «Exportar chat» de WhatsApp, sin riesgo y válido para cualquier teléfono, mientras la fase 2 (WhatsApp Business en
coexistencia) espera a que Marco pase el número. Diseño y boceto: https://claude.ai/artifact/4Frz7DNPTCju9i9aXmxefb.
Marco, 07-11 (vía HOUR COOR): 1a, 2a, 3a; en 4, lo que dice el ADR-188 (el tablón del bolo).

**Decisión.**
1. **Esquema: el núcleo del ADR-188 ya, recortado (1a).** `channel_chat` (de quien importa: directo o grupo, título,
   `excluded`, atadura a un bolo con caducidad o a una conversación), `channel_chat_member` (quién es quién, recordado
   para la siguiente importación), `channel_message` (una vez, con huella única por espacio) y `message_placement`
   (conversación con marca de bolo opcional, o tablón del bolo; `placed | guess`, motivo y candidatos; auditado, sin
   cuerpo). El chat no se audita: su título (el nombre de una persona o de un grupo) no va a `audit_log`. La
   colocación en una conversación es su `conversation_event` (`source='whatsapp'`, `kind='message'`,
   `metadata.via='whatsapp'`, `channel_message_id`) **sin cuerpo**: el cuerpo vive en el mensaje y la ficha lo lee por
   el embebido. Quienes leen el registro lo leen igual que un mensaje apuntado, así que **importar mueve el turno, «se
   enfría» y el último contacto, pero sólo si lo importado es más nuevo que lo ya registrado en esa conversación**
   (Marco, 07-11): el último contacto es el máximo (una vez por conversación y tanda) y el turno sale del evento más
   reciente; lo más antiguo queda en la historia y no mueve nada. Quedan para 126 o la fase 2:
   `channel_account`, `person_handle` (el número se casa con `workspace_person.phone`), mover o quitar colocaciones y
   «Por colocar».
2. **Se lee en el dispositivo.** El .zip (iPhone o Android) se abre en el navegador (`$lib/zip-read`, sin librería) y
   el texto se lee ahí (`$lib/whatsapp-export`): fechas por idioma (día/mes o mes/día deducido del archivo entero, con
   conmutador si nada lo decide), 12 y 24 horas, multilínea, adjuntos por nombre u omitidos, mensajes del sistema
   fuera. A Hour viajan las huellas (para saber qué ya está) y al final sólo lo confirmado.
3. **La huella** es el minuto (UTC), el texto (NFC, espacios ASCII juntados) con el tipo de lo adjunto y el orden entre
   iguales; sin el autor ni los segundos. La calcula la base (`private.whatsapp_fingerprint`); el dispositivo calcula
   la misma sólo para preguntar qué ya está, y la respuesta se limita a lo propio y a lo colocado donde quien pregunta
   lee. El mismo chat exportado por dos personas o desde dos teléfonos no se guarda dos veces: si la huella choca, el
   mensaje no se vuelve a guardar pero las colocaciones de quien importa sí se escriben. Reimportar sólo trae lo nuevo,
   y el chat se reconoce por las huellas que comparte, no por su título.
4. **Quién es quién:** por número (los nueve últimos dígitos), luego por nombre sin acentos (igual, o todas las
   palabras del export dentro del nombre de Hour, con una sola persona que encaje); lo recordado del mismo chat manda.
   «Tú» se adivina por el nombre del perfil o se elige. La dirección la pone la base por quién es quién.
5. **Dónde va: las reglas del ADR-188 por tandas de 3 horas**, como propuesta editable antes de escribir: grupo atado
   (a su tablón, hasta el día siguiente a la última función; luego sin sitio), un solo candidato, la más reciente como
   suposición (`guess`, con candidatos), sin sitio. Marca de bolo sólo con un único bolo en curso. Un grupo propone el
   bolo cuya sala o ciudad nombra su título.
6. **Lo que no tiene sitio no entra salvo que se marque (2a)**: importar pone un historial entero delante, y años de
   chat con un contacto que también es amigo no deben quedarse guardados sin mirarlos. Si entra, sin colocación: sólo
   lo ve quien importó. Enmienda el ADR-188 § 3 sólo para la importación.
7. **Privacidad, en la base y no en el cliente:** un chat con una sola persona más que es del propio espacio no se
   importa, se diga directo o grupo; un chat directo pide exactamente una persona más y que sea alguien (un número
   desconocido no entra; en un grupo, sí, como «número sin nombre»). Topes también en la base: 1000 mensajes por
   llamada, 4 colocaciones y 20 adjuntos por mensaje. Lo
   leen quien lo importó y la audiencia de cada sitio (ADR-188 § 10). Sin IA. Adjuntos: sólo nombre y tipo.
8. **El grupo atado a un bolo va a su tablón (4)**: un bloque «Grupo de WhatsApp» en el General del bolo, plegado a los
   últimos, para quien lee el tablón (`GET /api/whatsapp/bolo/:id`).
9. **La puerta:** «Importar chat» en la cabecera de Conversaciones (escritorio y tableta). En el móvil entra por el
   atajo «Mandar a Hour» del iPhone (3a): guarda el archivo en Archivos › Hour y abre
   `/h/conversations?importar`, que abre la hoja; el selector lo muestra en Recientes. Nada nuevo en el servidor (sin
   token ni subida). Pasos en `build/whatsapp-shortcut.md`.
10. **Importar espera el plazo de «Deshacer»** (como ADR-182) y se escribe en tandas de 500 por
    `import_whatsapp_chat`, idempotente; el último contacto de cada conversación se mueve una vez por tanda. Una
    pestaña cerrada dentro del plazo no escribe nada: reimportar lo completa.
11. `conversation_feed`: lo que importó quien mira no le cuenta como no leído (como lo apuntado). `CACHE_SCHEMA` 28.

**Migración** `20261108100000_whatsapp_import` (aditiva; `conversation_feed` con la firma viva de 19 y su cuerpo vivo
salvo una línea). Rollback: `build/runbooks/rollback-20261108-whatsapp-import.sql` (copia el cuerpo a los eventos antes
de quitar los mensajes, sin auditar ese paso para que el cuerpo no acabe en `audit_log`).

**Rechazado.**
- *Sólo `conversation_event` con el cuerpo copiado* (1b): no recuerda el chat, no guarda lo que no tiene sitio, no
  tiene tablón y habría que migrarlo en la fase 2.
- *Lo que no tiene sitio entra siempre* (2b).
- *Subida con token desde el atajo* (3b): el chat entero en el servidor sin revisar y tokens que crear y revocar.
- *El grupo a la conversación con marca de bolo* (4b): el técnico no lee la conversación.
- *Parsear en el servidor*: el chat entero saldría del dispositivo antes de decidir nada.

**Status.** Construido en `claude/wa-import-54cc4b`, sin aplicar ni desplegar. Tests del parser, del zip y de la
propuesta; RLS (`tests/rls/whatsapp-import.test.ts`) y E2E (`tests/whatsapp-import.spec.ts`) escritos sin correr.
**Re-evaluar cuando** se use con chats de verdad: cuántas tandas sin sitio se marcan, si el emparejado por nombre
acierta, y si hace falta la puerta en el móvil sin atajo.

## [2026-11-07] ADR-190 · La invitación con diseño: Templatical en el envío, compilado en el navegador, texto derivado y pie de Hour (tarea 99)

**Contexto.** Tarea 99: correos «bonitos», tipo Mailchimp, para las invitaciones al público y a profesionales
(ADR-173 § 10, ADR-174 § 3). Boceto del carril («Invitaciones con cartel», https://claude.ai/artifact/UhgwbreoQXiqsCiURaNMPh)
con dos caminos: A, bloques fijos propios dentro de la carta; B, el editor de Templatical incrustado
(`research/2026-11-email-builder.md`). Marco eligió B (2026-11-07). ADR-180 sigue: a una sala se le escribe como una
persona.

**Decisión.**
1. **Solo la invitación elige formato:** «Carta» (por defecto, ADR-180 tal cual) o «Con diseño». La difusión no tiene
   el selector y la base lo impide (`mailout_design_invitation`). Una invitación diseñada sale diseñada a todos sus
   destinatarios, público y profesionales (ADR-174 § 3), cada uno desde su identidad.
2. **El editor es Templatical** (`@templatical/editor` 0.56.1, FSL-1.1-MIT, que permite embeberlo en un producto de
   pago; pasa a MIT a los dos años de cada versión), en una capa a toda pantalla que se carga al abrirla
   (`MailDesignEditor.svelte`). Entra solo por `$lib/templatical.ts`, que lleva el aviso que pide su cláusula de
   redistribución (copyright y enlace a los términos) como comentario `/*! @license */`, conservado en el chunk que se
   sirve. Cerrado a lo que Hour quiere:
   - paleta: sección, título, párrafo, imagen, botón, separador, espacio (`DESIGN_BLOCKS`); sin HTML, vídeo, redes,
     menú, tabla ni cuenta atrás;
   - ajustes del documento: fondo, color del texto y de los enlaces, tipografía; ni ancho, ni idioma, ni texto de
     previsualización (los pone Hour); sin fuentes web;
   - imágenes: se suben por la ruta de ADR-172 (`/api/mailout/[id]/image` → `/m/ws/<espacio>/mail/…`); sin
     biblioteca; en el diseño van relativas y se hacen absolutas al montar el correo;
   - campos: los de la carta (`{nombre}`, `{sala}`…), como fichas del editor;
   - la interfaz, con los tokens de Hour por `var()` (las variables cruzan el Shadow DOM) y en el idioma de la app.
3. **Se compila en el navegador.** «Listo» pide el MJML a Templatical (`@templatical/renderer`, MIT) y lo pasa a HTML
   con `mjml-browser` (MIT, con `cheerio` 1.0.0-rc.12). En el Worker no: el plan Free da 10 ms de CPU por petición
   (la compilación en frío midió unos 15 ms en Node) y añadiría unos 560 KB gzip al Worker. El editor y el compilador
   solo se descargan al abrir el editor.
4. **El servidor no se fía del navegador.** El diseño solo entra por `PATCH /api/mailout/[id]` con `design`, que
   comprueba que quien llama edita el envío (`canEditMailout`), lee el cuerpo con tope (400 KB) antes de parsearlo y:
   - comprueba el JSON (`mail-design.ts`): solo los bloques de la paleta, sección sin secciones dentro, imágenes de
     Hour y de ese espacio, enlaces http(s) o mailto; 200 KB **en bytes UTF-8**, que es lo que cuenta la base;
   - limpia el HTML con un parser y listas blancas, nunca listas negras (`mail-sanitize.ts`, htmlparser2 8.0.2, que
     ya traía cheerio): etiquetas, atributos y esquemas por lista; enlaces decodificados y sin espacios ni controles
     antes de mirar el esquema; `<img>`, fondos y enlaces a imágenes solo de `/m/ws/<espacio>/mail/<sha>-<w>x<h>.<ext>`
     de ese espacio; el CSS, en hojas y en línea, con un analizador propio (reglas, `@media`, declaraciones):
     selectores solo de las clases que escriben MJML y Templatical (`mj-…`, `tpl-…`) y `a` para el color de los
     enlaces, sin tipos, combinadores ni `:last-child`, de modo que la hoja del diseño no puede alcanzar el pie (el
     reset de MJML con `body`, `p`, `img`, `table` lo pone Hour como hoja propia); propiedades por lista, cada una con
     sus valores acotados (márgenes y rellenos no negativos y con tope, `outline` solo `none`, bordes, alturas, anchos
     y `border-spacing` con tope, `mso-*` por lista exacta); funciones solo `url()` de Hour y `rgb()`, comillas solo
     en `url()` y en nombres de fuente, ningún `//` fuera de `url()` y ningún `<` en la salida;
     comentarios solo los condicionales de Outlook de MJML, con lo de dentro por lista, emparejados y con sus etiquetas
     equilibradas en todo el documento (si no cuadran se quitan todos). La salida se escribe entera, bien formada, con
     un solo `<head>` y un solo `<body>`. Los casos de las dos revisiones de seguridad del 2026-11-08 son tests; el
     HTML real de MJML con todos los bloques (fixture) sale sin perder nada y limpiarlo dos veces da lo mismo;
   - **deriva el texto plano del JSON**, que pasa a ser el `body` del envío. Así el texto plano, los campos que faltan,
     el historial de la conversación y la puerta de `queue_mailout` salen de lo mismo que en una carta. Un diseño sin
     texto no se guarda;
   - y una sola RPC de máquina, `set_mailout_design` (solo service_role; con el JWT no se puede llamar), guarda diseño,
     HTML y `body` en una sentencia, antes de `update_mailout`: si este falla, queda sin guardar el asunto o el
     remitente (el guardado automático lo reintenta), nunca un diseño con otro texto. Un PATCH sin `design` con un
     diseño puesto vuelve a sacar el `body` del diseño guardado. El cuerpo de la petición se lee del flujo con tope.
   El servidor no comprueba que el HTML corresponda al JSON: con la lista blanca y las imágenes acotadas, un HTML que
   no corresponda solo puede enseñar lo que su autor podía escribir igual, y lo que queda en la conversación sale del
   JSON. **Al montar cada correo se vuelve a limpiar** lo que diga la base (`mailTemplate`, una vez por envío en la
   cola): lo que sale siempre pasó por el parser.
5. **El pie lo pone Hour**, fuera del diseño y sin poder quitarse: la compañía siempre (no hay firma), por qué le
   llega, la baja con palabras y la privacidad (`footerTable`, el mismo pie que la carta), más `lang` del idioma del
   texto y el texto de previsualización. Va como último hijo de `<body>`, después del HTML ya limpio y cerrado, así
   que no puede quedar dentro de un comentario ni de un elemento abierto; sobre una banda blanca propia, con clases
   `hour-foot-…` que el diseño no puede llevar ni nombrar en un selector, y con cada elemento fijado en línea con
   `!important` (que gana a cualquier `!important` de una hoja) en tamaño y alto de letra, color, `display`,
   `visibility`, alturas, recortes, `zoom`, `transform`, sangrías, fondo (transparente dentro de la banda), bordes
   (salvo su raya) y `border-spacing`; `<html>` y `<body>` igual. Medido en Chromium: los ataques de las revisiones
   segunda y tercera (17 casos: tapar con `outline`, teñir el fondo, subirlo con márgenes negativos, alejarlo con
   bordes, alturas o `border-spacing`) dejan el enlace de baja visible, del mismo tamaño y encima de todo. Arranca a 10 px, el margen de los bloques de
   Templatical, alineado con el texto (Marco, 2026-11-08).
6. **Oscuro:** el diseño no lleva la hoja de ADR-180; cada cliente pinta los colores de quien lo diseñó a su manera.
7. **Datos** (migración `20261108120000_mailout_design`, preparada, sin aplicar): `mailout.design` (jsonb, la fuente)
   y `mailout.design_html` (lo compilado y limpio, con los campos sin poner), las dos o ninguna; `set_mailout_design`
   (solo service_role, solo en borrador, solo invitación, guarda también el `body`); `mailout_template` devuelve `design_html` para
   la cola (se borra y se crea: cambia lo que devuelve; firma de la base viva). Se aplica **antes** del deploy: la
   pantalla lee `design` en su SELECT. La cola sin la columna manda la carta con el texto derivado.
8. **Caché del dispositivo:** el detalle del envío trae el diseño; `CACHE_SCHEMA` 29.

**Rechazado.**
- *A, bloques fijos propios* (el boceto): Marco eligió B.
- *Compilar MJML en el Worker:* CPU y tamaño, punto 3.
- *Guardar solo el HTML:* el JSON es lo que se vuelve a editar y de donde sale el texto plano.
- *El texto plano del HTML:* sale del JSON, que es estructura; del HTML saldrían restos de maquetación.
- *Biblioteca de medios, bloques guardados, plantillas por espacio:* otro paso, si se echan de menos.

**Lo que cuesta.** Una dependencia de código disponible no OSI y de un solo mantenedor; su salida es MJML estándar y el
renderizador es MIT. El diseño desde el dominio de la difusión pesa más en su reputación (ADR-174, «Lo que cuesta»).

**Sin verificar.** Ningún correo real enviado: cómo lo pintan Gmail, Apple Mail y Outlook. La subida de imágenes desde
el editor (en local no hay R2). El E2E (`tests/mailout-design.spec.ts`) y el RLS (`tests/rls/mailout-design.test.ts`)
están escritos sin correr: piden la migración aplicada. Los permisos de `set_mailout_design` se comprobaron en la
Supabase local (JWT 403, service_role sí).

**Cómo se revierte.** Revertir los commits del carril y aplicar `build/runbooks/rollback-20261108-mailout-design.sql`
(borra los diseños; las invitaciones en borrador vuelven a carta con su texto derivado).

**Re-evaluar cuando** se envíen las primeras invitaciones diseñadas (quejas, rebotes, Promociones), si Templatical se
para o cambia de licencia, o si Workers pasa a plan de pago (compilar en el servidor).

## [2026-11-10] ADR-192 · Cada persona abre el Planificador en su dibujo (tarea 129; enmienda ADR-117 § 2 y ADR-155 § 4)

**Contexto.** ADR-155 dejó para el 23-11 re-evaluar si cada uno debía abrir en su dibujo (opción D). Marco lo adelantó
el 10-11 y eligió la D: una preferencia junto a `membership.view_scope` (ADR-151). Carril `claude/129-planner-view`.

**Decisión.**
1. **La vista de entrada es el último dibujo que la persona eligió en la barra** (Temporada, Agenda, Mes, Tablero), por
   membresía de espacio: `membership.planner_view`, `overview | agenda | month | board | null`. El Día no: es una lupa.
   `null` es el defecto de siempre, la Temporada; elegir la Temporada guarda `null` (como el defecto de ADR-151 § 3).
2. **Se guarda al elegir, sin ajuste aparte.** Un clic en la barra o las teclas `1` a `4` escriben; volver atrás,
   cerrar el Día (que abre la Agenda) o el tour, no. La escritura no bloquea: la caché de `['workspaces']` cambia al
   momento y los `PUT /api/me/planner-view` van detrás; si fallan, la próxima visita abre donde abría.
3. **Una dirección con `?view=` manda.** Sin ella (la puerta de la barra lateral, un enlace sin vista, una recarga
   sin vista) se abre el dibujo guardado y se escribe en la dirección. Hasta que llega la lista de espacios se pinta la
   Temporada; si llega con otro dibujo guardado y la persona no ha elegido nada, se cambia una vez.
4. **Varios espacios en pantalla.** El Planificador mira a la vez todos los espacios del ámbito. Elegir escribe en
   cada espacio en pantalla cuyo valor difiere; leer toma el primero de ellos (orden de la lista) que guarda uno. Sin
   ámbito, los espacios de la persona coinciden porque se escriben juntos; solo una visita acotada a un espacio los
   separa, y entonces gana el primero, de forma determinista.
5. **La Temporada sigue siendo el defecto** de quien no ha elegido nada (ADR-155 § 4); deja de ser obligatoria al
   entrar. Enmienda ADR-117 § 2: «una portada que recuerda el último dibujo deja de ser portada» se acepta como coste,
   porque quien quiere la portada la elige una vez y vuelve a ella.

**Migración escrita, sin aplicar:** `supabase/migrations/20261110110000_membership_planner_view.sql` (columna con
CHECK, `set_my_planner_view(uuid, text)` SECURITY DEFINER sobre la propia membresía, copia de `set_my_view_scope` tal
como está en la base viva; sin grant de columna: `authenticated` lee `membership` entera). Va al gate de § 34 junto a
la del 95. Tipos a mano en `db-types.ts`. Mientras no se aplique, `GET /api/workspaces` (`select=*`) no trae
`planner_view`, todos abren en la Temporada como hoy y el PUT falla en silencio. `CACHE_SCHEMA` 29 → 30.

**Verificado:** `pnpm --filter web check` 0/0 y unitarios (`planner.test.ts`: entrada, escrituras, la URL manda;
`workspace-role.test.ts`). `tests/rls/planner-view.test.ts` va rojo hasta aplicar la migración. Sin E2E ni capturas.

**Cómo se revierte.** Volver `onSetView` y las teclas a `setView`, quitar `entryView` de la puerta y el efecto de
entrada del Planificador, y `PUT /api/me/planner-view`; columna y función, con el rollback del fichero de migración.

**Re-evaluar cuando** alguien con dos espacios diga que el Planificador «no abre donde lo dejó» (§ 4), o si hace falta
un sitio en Ajustes para verlo.

## [2026-11-11] ADR-193 · Revisión UX/UI del 11-11, tanda 1: una puerta por cosa (tareas 130, 131 y 132; enmienda ADR-182 § 1, ADR-152, ADR-178 § 1 y ADR-140)

Marco (chat, 2026-11-11): «todo lo recomendado» sobre las 40 propuestas de la revisión de producto y de interfaz
(`_tasks.md` § UX/UI 11-11). Esta entrada recoge lo que la primera tanda cambia de decisiones anteriores. En `main`
desde `bd08dbdf`.

1. **El ámbito tiene una sola puerta: la pastilla** (enmienda ADR-152 «Qué no cambia» y ADR-178 § 1). La barra lateral
   pierde «∑ Todo», la lista de ámbitos guardados y recientes, y la caja «⌘K · buscar». Guardados y recientes viven en
   el diálogo de la pastilla: pulsar una fila aplica ese ámbito, y un guardado se renombra ahí. La barra queda con
   reloj, calma, pulso y cuenta (`--rail-width` de 15.5rem a 14.5rem). La búsqueda se queda solo en la barra superior.
2. **La presencia se dice con palabras también en escritorio** («2 en línea»), no con puntos (enmienda ADR-140,
   añadido del 20-10).
3. **Conversaciones tiene un solo «+»** con menú: Conversación, Llamada e Importar chat, también en el móvil.
   «Apuntar llamada» deja de ser un botón propio de la cabecera y queda a un toque más (enmienda ADR-182 § 1).
4. **El turno de una conversación se calcula en un sitio** (`shownTurn`): lista, fila, «Te espera» de Hoy y ficha.
   Manda la regla de la lista (ADR-126 § 7, ADR-118 § 7): un siguiente paso nuestro vencido cuenta como «nos toca»
   aunque lo último lo hayamos escrito nosotros, y la ficha lo dice con esas palabras («Nos toca el siguiente paso
   del 09 nov, mientras esperamos su respuesta»).
5. **«Por facturar» no cambia de regla** (ADR-131: lo ya hecho sin factura); la cifra dice además lo confirmado que
   aún no ha pasado y cuántos bolos van sin fecha.
6. **Un solo estilo de tema**, con claro, auto y oscuro. Quien tenía otro guardado cae en el de defecto.
7. **Las fichas no marcan su sección en el selector** (ADR-167 § 4 se mantiene): la vuelta la da la miga, que ahora
   llevan también el envío y el tablón del bolo.
8. **El login no ofrece el alta** a quien llega sin invitación (`?mode=signup` sigue funcionando) y tiene
   recuperación de contraseña por el Worker (`build/runbooks/password-recovery.md`).

**Verificado:** `pnpm --filter web check` 0/0 y unitarios 2305 en `bd08dbdf`. Sin E2E ni RLS hasta el deploy; ocho
specs puestos al día sin correr.

**Re-evaluar cuando** alguien eche de menos los ámbitos a la vista (§ 1) o «Apuntar llamada» a un toque (§ 3).

> **Amended by ADR-202 (2026-11-13), solo en § 1.** La pastilla desaparece: lo acotado va dentro del campo de buscar.
> Dónde viven guardados y recientes queda abierto en ADR-202.
>
> **Amended by ADR-204 (2026-11-14), solo en § 2 y solo en el móvil.** En la cabecera del móvil la presencia es un
> punto sobre la cuenta y la cifra va dentro del menú de la cuenta. El pie del raíl sigue con las palabras.

## [2026-11-11] ADR-194 · Revisión UX/UI del 11-11, tanda 2: un camino y un patrón por gesto (tareas 134, 135 y 136; enmienda ADR-130 § 2, ADR-139, ADR-182 § 4, ADR-185 § 4, ADR-176, ADR-138 § 5, ADR-056, ADR-062 y ADR-102)

Marco (chat, 2026-11-11): «todo lo recomendado». Segunda tanda de la revisión (`_tasks.md` § UX/UI 11-11). En `main`
desde `2a34f3ec`.

1. **Borrar tiene una regla.** Lo que se puede deshacer se va al momento con «Deshacer» en el aviso (notas de persona
   y del Planificador, borrador de factura, cobro, reparto); el borrado real espera a que acabe el aviso
   (`lib/undo-remove.svelte.ts`). Lo irreversible o lo que llega a otros pide `ConfirmDialog` (fecha, invitación al
   bolo, enlaces de calendario y de hoja de ruta, baja de un suscriptor). El botón de dos toques desaparece. La fecha
   va con diálogo porque esconderla en todas las vistas mientras espera pide tocar cada consulta.
2. **Apuntar un contacto tiene dos puertas y una pieza** (`ContactLogFields`): «+ Apuntar» del cuadro de escribir y
   «+ → Llamada» de Conversaciones. Sale «Anotar contacto…» del menú de estado y el formulario del historial
   (enmienda ADR-182 § 4; «Otro día» admite hora, enmienda ADR-185 § 4).
3. **Las acciones de cabecera de ficha son botones de raya fina** en `RecordHead` (persona, organización, sala,
   función, fecha, espacio). El lápiz del espacio pasa a «Editar».
4. **El estado es una insignia también en la ficha** de función, fecha y bolo, con su menú donde se edita (enmienda
   ADR-130 § 2 y ADR-139). La conversación conserva su palabra (ADR-184 § 5). Cuentas dice «1.ª opción».
5. **Dos cortes con nombre** (`lib/breakpoints.ts`: móvil bajo 48rem, dos paneles desde 75rem) y un test que falla con
   un `@media` sin nombre ni comentario `cut:`. Login (55rem) y raíl (64rem) llevan su razón escrita.
6. **Una sola alta de función**: «Añadir al plan», abierta con lo que el contexto sabe (línea, bolo, sala). Fuera
   `PerformanceForm`. Una función nace como opción o confirmada (ADR-095 § 7); «propuesta» sigue en la ficha.
7. **La ficha de línea usa las filas de la sección** y su diálogo de alta (enmienda ADR-176/179). Ninguna fila escribe
   en línea: relación, siguiente paso e historial se editan en la ficha de la conversación, y la marca «lo conozco»
   se ve en la ficha de la persona (enmienda ADR-138 § 5). El módulo Planificador pierde «Lista / Mes» y enlaza al
   Planificador acotado (enmienda ADR-056).
8. **Un módulo vacío es una línea** con su acción, y el de solo lectura no se pinta (ADR-145 § 1, extendido a la línea).
9. **La disciplina del espacio deja de editarse y de mostrarse** (enmienda ADR-062); la columna se queda. «Opciones
   por orden» se queda en el diálogo del espacio; pendiente llevarla a Ajustes junto a «Oficio».
10. **Persona y organización se crean desde ⌘K.** Una organización puede nacer sin conversación (enmienda ADR-102):
    pide la migración `20261111130000_create_workspace_organization` (dos funciones nuevas, sin aplicar). Hasta
    entonces la interfaz no ofrece «Nueva organización» ni el campo organización (`/api/organizations/can-create`).
11. **Ajustes**: el control junto a su etiqueta, Facetas partida, firmas y remitentes con nombre propio.

**Verificado:** `check` 0/0 y unitarios 2345 en `2a34f3ec`. Sin E2E ni RLS; siete specs puestos al día sin correr y
`conversation-write` recompuesto al integrar. `tests/rls/create-workspace-organization.test.ts` irá rojo hasta aplicar.

**Cómo se revierte la migración:** `DROP FUNCTION public.create_workspace_organization(uuid, text, text, text, text);`
y `DROP FUNCTION public.set_workspace_person_organization(uuid, uuid, uuid);`.

**Re-evaluar cuando** alguien eche de menos editar el siguiente paso desde la fila (§ 7) o la tercera puerta de
apuntar (§ 2).

## [2026-11-11] ADR-195 · Una palabra por cosa (tarea 133; enmienda ADR-128 § 3 y ADR-155 en el nombre de la Temporada)

Marco (chat, 2026-11-11): la tabla de palabras, «tal cual». En `main` desde `0a7e9ac7`.

1. **En pantalla, una sola palabra por concepto**, en las cuatro lenguas: siguiente paso; ámbito; sala para donde se
   actúa y lugar para lo demás (`perf.venue` nueva); espectáculo para el proyecto (el código, las rutas y las claves
   siguen con `project`); cobro lo que entra y pago lo que sale; apuntar; correo; no disponible; sección; Empieza /
   Acaba; 1.ª opción; «Te espera» para lo de una persona y «Nos toca» para lo de la compañía; «Invitar al público».
2. **La vista de 12 semanas del Planificador se llama «Próximas semanas»**; «temporada» queda para el año de la
   compañía (septiembre a agosto, o el mes configurado) en Cuentas, Conversaciones y Ajustes.
3. **Por lengua:** en inglés «payment» vale para cobro y pago y el verbo es «log»; en francés «e-mail» en todo; «rider»
   y «admin» se quedan en inglés.
4. **El diccionario se vigila:** `apps/web/scripts/i18n-orphans.ts` y su test fallan con una clave que nada usa o que
   falta en una lengua. Fuera 236 claves muertas (de 3.579 a 3.343 por lengua).
5. **Abierto:** en un espacio de música el proyecto lee «espectáculo» igual que en escena, porque «concierto» ya es la
   función. Propuesta sin decidir: variante `@music` con «proyecto» / «project».

**Verificado:** `check` 0/0 y unitarios 2359. Sin E2E; cinco specs puestos al día sin correr (`line-detail`,
`palette-create`, `performance-write`, `money`, `scope-url`).

## [2026-11-12] ADR-196 · En música el proyecto se llama «proyecto» (cierra ADR-195 § 5)

Marco (chat, 2026-11-12): en un espacio de música el proyecto lee «proyecto», y en un espacio de escena sigue
leyendo «espectáculo». Cierra el punto abierto de ADR-195 § 5.

1. **Las cuatro palabras en música:** «proyecto» (ES), «project» (EN), «projecte» (CA), «projet» (FR). En escena se
   quedan «espectáculo», «show», «espectacle» y «spectacle».
2. **Cómo:** variantes `clave@music` (ADR-128) con el género, el número y los artículos ajustados («a l'espectacle»
   pasa a «al projecte»). 91 variantes nuevas por lengua y 2 corregidas por lengua (`planner.stat_unattributed@music`
   y `help.concept.lines_body@music`, que nombraban el espectáculo). Las mismas claves en las cuatro lenguas.
3. **No cambia:** el código, las rutas y los nombres de clave (siguen con `project`); los valores base; la función
   en música, que sigue siendo «concierto» (`@music` de `perf.*`, `planner.kind_show` y similares).

**Verificado:** `check` y unitarios en la puerta de la tarea. Sin E2E ni RLS.

## [2026-11-12] ADR-197 · Las opciones por orden siguen al oficio; el raíl tiene corte con nombre y en el móvil es una hoja corta (tarea 140; enmienda ADR-002 en el valor por defecto)

Marco (chat, 2026-11-11: «todo lo recomendado»; 2026-11-12: seguir con lo pendiente). En `main` desde `29d1fac0`.

1. **«Opciones por orden» vive en Ajustes › Este espacio, bajo «Oficio»**, como interruptor; sale del diálogo del
   espacio. Sin nada guardado manda el oficio: música por orden (`prioritized`), escena sin orden (`simple`), como
   reparte ADR-002. `settings.booking_mode` guarda solo la excepción: elegir lo que da el oficio borra la clave, y el
   espacio sigue al oficio si este cambia. La regla vive en `apps/web/src/lib/booking-mode.ts`. Sin migración.
2. **El corte del raíl es el tercer corte con nombre:** `WIDE_FROM = '64rem'` en `lib/breakpoints.ts`, vigilado por
   `breakpoints-guard.test.ts`. La única excepción `cut:` que queda es el login a 55rem.
3. **En el móvil el raíl es una hoja corta colgada del reloj:** alto según contenido, con el aspecto de un menú, sin
   oscurecer el fondo. Contiene la fecha, calma y el pulso. Se cierra con Escape, tocando fuera, al navegar, al salir
   con Tab y al girar el teléfono; no atrapa el foco, lo devuelve al reloj.

**Verificado:** `check` 0/0 y unitarios 2363. Sin E2E y sin verlo en pantalla. `CACHE_SCHEMA` 33.

> **Superseded by ADR-202 (2026-11-13), solo en § 3.** En el móvil no hay hoja colgada del reloj y el reloj no abre
> nada: tocarlo lleva a Hoy. La fecha va junto a la hora, calma a la barra de arriba, el pulso es la pieza de Hoy. § 1
> y § 2 siguen.

## [2026-11-13] ADR-198 · El primer día: «¿Cuál es tu proyecto?» y una lista de arranque en Hoy (tarea 137)

Marco (chat, 2026-11-13): boceto validado («Sí, constrúyela») y los textos de la primera pantalla. En `main` desde `9bd50d37`.

1. **Sin ningún espacio, el shell pinta el alta en la página**, en cualquier sección, no en un diálogo
   (`NewSpacePanel.svelte`). Pide nombre y oficio. Habla de tú y no dice «compañía», que deja fuera a quien hace
   música: «¿Cuál es tu proyecto?», «Dinos cómo se llama y creamos su espacio», botón «Crear espacio». La frase de
   debajo sigue al oficio elegido. En francés, de usted, como el resto del diccionario.
2. **En Hoy, una lista de arranque de tres pasos** (el espectáculo o proyecto, los contactos, la primera fecha), en el
   sitio de la bienvenida. Cada paso abre el diálogo de alta que ya existe y se tacha solo con los datos del espacio,
   venga de la puerta que venga. «Más tarde» por paso y «Ocultar» para todo, en `help_seen`. La ven owner o admin.
3. **Sin schema:** `GET /api/workspaces/[id]/start` hace seis lecturas de una fila con el JWT de quien pregunta. Las
   reglas, en `lib/first-day.ts`.
4. **Fuera por ahora:** el importador de contactos (138), invitar con cuenta, y un E2E que cree espacios.
5. **Abierto:** un cuarto paso para apuntar quién trabaja en el proyecto.

**Verificado:** `check` 0/0 y unitarios 2380. Sin E2E y sin verlo en pantalla.

## [2026-11-13] ADR-199 · Con oficios mezclados, cada cosa habla el de su espacio y el marco usa palabras neutras (tarea 142; enmienda ADR-129 § 4)

Marco (chat, 2026-11-13): tiene un espacio de música y otro de teatro, mundos separados, y los mira juntos con el
ámbito en «Todo». En `main` desde `46feef15`; lo de fila, ficha y diálogo, en producción desde `19ef8452`.

1. **El oficio sigue siendo del espacio**, sin schema. No pasa al proyecto: eso solo haría falta para mezclar música
   y escena dentro de un mismo espacio, y no hay caso.
2. **Cada fila, cada ficha y cada diálogo hablan el oficio de su espacio**, no el de la pantalla: `tradeFor(espacio)`
   como voz de `t()`; una ficha lo fija una vez con `setRecordSpace` y sus hijos leen `tHere()`; un diálogo usa
   `voiceFor` con el espacio elegido dentro.
3. **La voz de la pantalla vale `mixed`** cuando los espacios a la vista no coinciden (antes, escena). `t()` busca
   `clave@mixed` y, si no la hay, la clave sola. `mixed` no es un valor de `workspace.trade`.
4. **Palabras neutras del marco:** «Difusión y contratación»; «fechas confirmadas»; «Funciones y conciertos» y «Nueva
   función o concierto»; «proyecto»; «reparto o formación»; «fecha» para el día. «Actuación» no se usa: sería una
   palabra nueva, y es una palabra por cosa (ADR-195). 71 variantes `@mixed` por lengua.
5. **Fuera:** la hoja de ruta pública y la invitación, que hablan siempre escena (tarea 143, pide migración).

**Verificado:** `check` 0/0 y unitarios 2395; E2E contra `19ef8452` sin rojos de la app. Sin verlo con dos oficios a
la vista.

## [2026-11-13] ADR-200 · El primer día, corregido: el alta nombra su espacio personal y la lista lleva al equipo (tarea 137; enmienda ADR-198 § 1 y § 2)

Marco (chat, 2026-11-13): «Adelante con todo». En `main` desde `f03c6165`.

1. **Nadie llega sin espacio.** El alta de un usuario (`handle_new_user`) crea siempre una cuenta y un espacio
   `personal` con el nombre de la persona, en escena. ADR-198 § 1 daba por hecho lo contrario, y su pantalla no la
   veía un alta normal.
2. **«¿Cuál es tu proyecto?» sale también en el espacio personal intacto:** un solo espacio, `personal`, del que la
   persona es owner, sin proyecto, contacto, fecha ni equipo, y sin haberlo respondido o aplazado (`card:start_space`
   en `help_seen`). Al responder no crea otro espacio: pone nombre y oficio a ese; el slug no cambia (ADR-067). Lleva
   «Más tarde», para que nadie quede atrapado. Con cero espacios sigue creando uno.
3. **Cuarto paso de la lista: «Di quién trabaja contigo».** Apunta a quien trabaja en el proyecto en su reparto o
   formación, sin invitarle con cuenta. Hecho con cualquier fila viva de `cast_member` del espacio. Su puerta es la
   ficha del primer proyecto, en el bloque del reparto; sin proyecto, espera.
4. **El paso del equipo no levanta la lista en un espacio que ya funciona:** la lista sale si falta alguno de los tres
   primeros pasos; con ellos hechos o aplazados, el equipo solo la mantiene si esa persona ya la vio ahí con algo
   pendiente (`card:start_in_<espacio>`).

**Verificado:** `check` 0/0 y unitarios 2422. En producción, el único espacio personal intacto con un solo dueño es
`950352b3`, de un usuario de pruebas. Sin E2E y sin verlo en pantalla.

## [2026-11-13] ADR-201 · Importar contactos desde una hoja: guarda contactos, no abre conversaciones, y lo importado es directorio (tarea 138)

Marco (chat, 2026-11-13): «Adelante con todo», sobre el boceto y los cambios propuestos. En `main` desde `44cd3449`;
migración `20261113100000_contact_import` sin aplicar a producción.

1. **Importar guarda contactos y nada más:** la persona en el dossier del espacio, su organización y el vínculo. No
   abre conversaciones ni toca envíos: 500 filas no llenan Conversaciones de diálogos que nadie ha empezado. La zona,
   el idioma y el último contacto van a la nota, privada de quien importa (ADR-093).
2. **Lo importado es directorio, no equipo.** Una persona sin conversación contaba como equipo y la veía cualquier
   miembro; `private.person_is_team` excluye ahora lo que tiene `import_id`, salvo que algo la haga equipo de verdad
   (cuenta, reparto, equipo técnico). Importar, consultar y deshacer exigen el permiso de leer Conversaciones
   (ADR-124), no solo ser miembro.
3. **Entrada:** «Importar contactos» en el «+» de Conversaciones, junto a «Importar chat» (ADR-193 § 3: un solo «+»),
   y en ⌘K. CSV, XLSX (primera hoja) o pegado, leídos en el navegador. Tres pasos: Fichero, Columnas, Revisar.
4. **Duplicados:** mismo correo, misma persona; mismo nombre, misma organización; solo se rellena lo vacío. Tandas de
   200 filas, 2.000 por importación; una tanda repetida no escribe dos veces.
5. **Deshacer** durante 7 días, por quien importó o por owner o admin: borra solo lo que nació ahí, sigue sin tocar y
   no está enlazado en otro sitio; devuelve a vacío lo que rellenó; no borra notas privadas ajenas.
6. **Abierto:** la nota de una fila con solo organización.

**Verificado:** `check` 0/0 y unitarios 2458; staging reconstruida desde cero con la migración (run 43487613563): RLS
624 ok, `contact-import` 10/10. Sin aplicar a producción y sin verlo en pantalla.

## [2026-11-13] ADR-202 · Hoy en el móvil es el día, el ámbito acota todo y un solo campo para buscar y acotar (tareas 144, 145 y 146; enmienda ADR-096 § 5, ADR-146 § 1 y § 2, ADR-148, ADR-149, ADR-150, ADR-152, ADR-153 § 2, ADR-178 § 1 y § 4, ADR-193 § 1 y ADR-197 § 3)

**Contexto.** Marco, chat 13-11 (cinco vueltas sobre el boceto): Hoy en el móvil decía cinco bloques seguidos, el
día era el primero de una lista larga y «toda la información se ve demasiado igual». Eligió la B de tres jerarquías
y cerró el diseño salvo la cabecera y un texto. Boceto final https://claude.ai/artifact/7nR2kWXozyqZPQAPpDtgkV ,
fuentes en `build/coordination/hoy-movil/` (fuera de git). Las reglas de jerarquía que salen de aquí, para toda la
app: `build/design-system.md` (147, momento 1). **Sin construir.** Sin migración prevista (lectura del código, sin
verificar contra la base).

**Decidido por Marco.**
1. **Hoy en el móvil son tres bloques, en este orden:** el día, lo que viene («Coming up») y lo que espera. «Since…»
   (Ha cambiado) y «La temporada» salen del móvil (144 a, b). Los bloques no cambian de sitio.
2. **El día es la única superficie llena de la pantalla** (146, la B). Lo que viene son fichas de calendario; lo que
   espera va sobre el fondo. La superficie no es blanco ni negro puros: índigo oscuro en claro, una superficie más
   clara que el fondo en oscuro. **La agenda va dentro de la pieza llena**, no la pieza dentro de la agenda.
3. **Hoy es siempre la pieza grande.** Sin nada hoy, la pieza queda hueca en su sitio, lo dice y nombra lo siguiente,
   aunque también salga en lo que viene (146, segunda tanda b).
4. **La hora al tamaño de la cosa:** qué a la izquierda y su hora a la derecha, al mismo tamaño; la cuenta atrás en la
   segunda línea. Haciendo algo, la hora grande es hasta cuándo («→ 17h») y debajo cuánto queda.
5. **«Ahora» deja de ser una pantalla aparte.** El día de bolo la pieza de Hoy se abre con lo que enseñaba ese modo:
   el día entero, a quién llamar, la carga, el hotel, quién va, y Llamar, Mapa y Hoja a todo el ancho. El botón «Ahora»
   desaparece (144 c). El técnico invitado aterriza en Hoy (139).
6. **Lo que viene es una tira de fichas de día** (13-11 noche, b): número grande, día y mes al lado, una ficha por día
   con algo, dos cosas como mucho y «+1»; hasta dos semanas o diez fichas, y una ficha final «Planner →». En el móvil se
   desliza a la derecha, con la tercera asomando; en escritorio van una debajo de otra (c). Sin nada en dos semanas, la
   frase de siempre («Nada hasta…»). Sustituye a «Después»/«After».
7. **Lo que espera:** una pastilla por tipo con su cifra, que se queda siempre, y debajo las filas de más peso: tres un
   día normal, cinco un día sin nada (144 a). El tercer bloque no se llama «To do» (146).
8. **Las puertas son las piezas** (146, 1): cada ficha abre su día en el Planificador; cada pastilla, su lista
   (llamadas y respuestas en Conversaciones, el cobro en Cuentas, las tareas en la suya). Las cabeceras de bloque no
   llevan enlace escrito.
9. **El monograma del proyecto delante de cada cosa** (`IdentityMark` mini) en la pieza llena, el día y las fichas;
   en la ficha, encima de la palabra. Sustituye a los cuadraditos de color.
10. **La hora siempre a la vista y relativamente grande** (146, 2). Hora y fecha son una pieza, sin la palabra «Hoy»
    (segunda tanda a). **El reloj del móvil no abre nada:** fuera el ▾ y la hoja colgada del reloj; tocarlo lleva a
    Hoy. Lo que llevaba la hoja va a otro sitio: la fecha junto a la hora, calma a la barra de arriba, el pulso es la
    pieza de Hoy, la cuenta ya está arriba a la derecha. Se pierde ver el pulso sin salir de otra sección.
11. **Calma es una marca, la misma en todos los temas:** la onda que se aquieta (path
    `M1.5 8c1.1-3.6 2.9-3.6 4 0c.9 2.3 2.4 2.3 3.3 0H14.5`, viewBox 16, trazo `currentColor`, grosor por tema), en un
    círculo, lleno cuando está encendida. Fuente: `build/coordination/hoy-movil/calma-marcas.html`.
12. **Buscar y acotar en un solo campo, en toda la app** (146, 5). Sin acotar, «Search everything»; acotado, lo
    acotado va dentro como etiqueta con su × y el campo dice «Search» (a 390 px «Search in MaMeMi» se partía). La
    pastilla de ámbito de la fila del título desaparece en todas las lentes y anchos.
13. **El ámbito acota siempre y en todas partes** (145): también la agenda, la pieza y lo que viene de Hoy y el pulso
    del raíl de escritorio. Razón de Marco: quien lleva muchas compañías trabaja acotado a una y espera ver solo esa.
14. **Lo tuyo fuera del ámbito se cuenta, y los avisos no se acotan** (146, segunda tanda c). Una línea bajo la pieza
    cuando algo tuyo de hoy queda fuera («1 más hoy fuera de MaMeMi»), contando solo lo de la persona. El técnico que
    llega tarde y una opción que vence hoy salen siempre (`LateNoticeBand` ya ignora el ámbito).
15. **El escritorio no cambia en esta tarea** (144), salvo el campo único (§ 12), el ámbito (§ 13 y 14) y las fichas en
    columna (§ 6). Lo demás «tiene que funcionar también en escritorio, con su adaptación», que Marco no pide ver
    todavía (146, 4).

**Qué no cambia.** El menú de abajo del móvil (mono, mayúsculas, subrayado y separador tras Hoy, ADR-140). Lo que Ahora
precarga y lee (ADR-146 § 3, § 4 y § 6): la hoja de ruta de hoy y mañana en la caché, las claves de logística y el
corte de la hoja por rol. Lo pasado se apaga y la función principal se marca (ADR-150 § 5). Lo vacío no se pinta
(ADR-145 § 1), con la excepción de § 3. Hour no pregunta quién va (ADR-147). «Lo mío / Todo» por espacio (ADR-151).
`?scope=` en la URL y su copia canónica.

**Abierto (tu llamada, Marco).** No son reglas hasta que se cierren. **Cerrados los diez por ADR-203 (2026-11-13), con lo recomendado en cada uno.**
1. **La cabecera.** Propuesta del boceto, «vamos por el buen camino», sin validar del todo: fila 1, hora con fecha,
   calma y cuenta; fila 2, el campo a todo el ancho; el «+» baja a la cabecera de lo que espera y el «?» pasa al menú
   de la cuenta. Choca con 144 (d), que dejaba el título de la lente debajo a todo el ancho: el boceto final no tiene
   título. Recomendación: la del boceto, sin título; lo que decía el titular (ADR-148 § 1, ADR-153 § 2) ya lo dice la
   pieza.
2. **El texto de «Nothing today».** Recomendación: «Hoy, nada» y la línea «Lo siguiente: jueves 19 nov, función? en
   Vic», que reusa las claves de ADR-153 (`desk.day_none_then`, `desk.day_next`).
3. **El nombre del tercer bloque.** No es «To do»; hoy «Te espera» / «Waiting for you», que el boceto mantiene.
   Recomendación: «Te espera», ya en las cuatro lenguas y en ADR-195 § 1 como palabra fijada.
4. **Cuánto de Ahora cabe en la pieza.** El boceto lleva el día, cuatro hechos (sala, carga, hotel, quién va) y tres
   acciones. Fuera quedan la escaleta pasada plegada, los tramos con localizador, los detalles plegados y el tablón.
   Recomendación: lo del boceto, y «Hoja» como puerta a todo lo demás; mirarlo en una gira (re-evaluar).
5. **Plegables y qué hace calma en Hoy.** Propuesto: solo se pliega lo que espera (las pastillas se quedan, las filas
   se pliegan, plegado por defecto el día de bolo), y luego que calma sea ese plegado (deja el día, lo que viene y las
   pastillas). Recomendación: calma como único plegado; un interruptor menos, y ya hace eso en las demás pantallas.
6. **Guardados y recientes del ámbito, «Guardar» y «Copiar enlace».** Vivían en el diálogo de la pastilla (ADR-193
   § 1); sin pastilla ni hoja no tienen sitio. Recomendación: primeras filas de la paleta al enfocar el campo vacío, y
   «Guardar» y «Copiar enlace» como acciones de la etiqueta acotada.
7. **Ahora en escritorio.** 144 dice que el escritorio no cambia; § 5 quita Ahora como pantalla. Recomendación: Ahora
   desaparece también en escritorio, porque la pieza de Hoy es la misma en los dos (ADR-150 § 7), y `?mode=ahora` y
   `hour.ahora` redirigen a Hoy.
8. **Si el pulso permite contar «lo tuyo fuera del ámbito»** (§ 14). Sin comprobar. Lectura del código: los feeds del
   pulso (`pulse-feeds.svelte.ts`) se piden sin ámbito y se acotan en el cliente, así que la cifra saldría de la
   diferencia sin lectura nueva. Comprobarlo al construir.
9. **El día de bolo, lo que espera.** 144 (a) dice «una línea»; el boceto pinta solo las pastillas. Recomendación: las
   pastillas, que ya son esa línea.
10. **Una opción por decidir en lo que viene.** ADR-154 § 4 la quita de «Después» si ya está en «Te espera»; el boceto
    la pinta en las dos («Show?» en la ficha del 19 y «Decide on L'Atlàntida»). Recomendación: la ficha la lleva con su
    «?», porque una ficha de calendario dice todo lo de su día; enmendaría ADR-154 § 4.

**Lo que el boceto contradice y manda la cola.** En el teléfono acotado a MaMeMi la tira lleva una ficha de Gota (28
nov), fuera de orden: manda § 13. Las tiras llegan al 12 dic con la ficha final «after 27 Nov»: manda § 6, dos semanas.

**Para construir.** Tokens que faltan (la superficie llena, tres tamaños display con nombre, el grosor de una marca, el
ancho de una ficha): `build/design-system.md` § Tokens. `tests/ahora.spec.ts` y los specs de Hoy cambian.

**Re-evaluar cuando** Marco lo use una gira: si la tira choca con el gesto de volver en un iPhone real, si diez fichas
son muchas, y si perder el pulso desde otra sección (§ 10) se echa de menos.

> **Amended by ADR-205 (2026-11-14), solo en § 6.** En el móvil la tira lleva como mucho cuatro fichas de día y
> después la ficha final «Planner →». El escritorio sigue con hasta diez.


## [2026-11-13] ADR-203 · Hoy en el móvil: los diez puntos abiertos de ADR-202, cerrados (tareas 144, 145 y 146; enmienda ADR-154 § 4)

**Contexto.** ADR-202 dejó diez puntos en «Abierto», cada uno con una recomendación. Marco, chat 13-11, noche: «Todo
lo que recomiendas». Pasan a ser reglas. **Sin construir.**

**Decidido por Marco.**
1. **La cabecera es la del boceto, sin título de lente.** Fila 1: hora con fecha, calma y cuenta. Fila 2: el campo a
   todo el ancho. El «+» baja a la cabecera de «Te espera» y el «?» pasa al menú de la cuenta. Deja sin efecto 144 (d).
2. **Sin nada hoy, la pieza dice «Hoy, nada» y «Lo siguiente: …»**, con las claves de ADR-153 (`desk.day_none_then`,
   `desk.day_next`).
3. **El tercer bloque se llama «Te espera»** / «Waiting for you», la palabra fijada en ADR-195 § 1.
4. **De Ahora, en la pieza cabe lo del boceto:** el día, cuatro hechos (sala, carga, hotel, quién va) y tres acciones
   (Llamar, Mapa, Hoja). La escaleta pasada, los tramos con localizador, los detalles plegados y el tablón quedan
   detrás de «Hoja».
5. **Calma es el único plegado de Hoy:** deja el día, lo que viene y las pastillas, sin filas. «Te espera» no lleva
   plegable propio.
6. **Guardados y recientes del ámbito son las primeras filas de la paleta al enfocar el campo vacío;** «Guardar» y
   «Copiar enlace» son acciones de la etiqueta acotada.
7. **Ahora desaparece también en escritorio.** `?mode=ahora` y `hour.ahora` llevan a Hoy.
8. **La línea «N más hoy fuera de…» sale de la diferencia en el cliente**, sin lectura nueva, si al construir se
   confirma que los feeds del pulso se piden sin ámbito. Si no, se para y se pregunta.
9. **El día de bolo, «Te espera» son solo las pastillas.**
10. **Una opción por decidir sale en su ficha de «Coming up» con su «?»**, aunque también esté en «Te espera».
    Enmienda ADR-154 § 4.

**Re-evaluar cuando** Marco lo use una gira: si falta el título de la lente en Hoy y si lo que quedó detrás de «Hoja»
se echa de menos el día de bolo.


## [2026-11-14] ADR-204 · La presencia en el móvil es un punto sobre la cuenta (enmienda ADR-193 § 2, solo en el móvil)

**Contexto.** ADR-203 § 1 deja la fila 1 de la cabecera del móvil en hora con fecha, calma y cuenta, pero el «● 2 en
línea» seguía entre calma y la cuenta: una cuarta pieza. Era la duda 1 del carril del marco. Marco, chat 14-11, «La A»
sobre el artefacto de tres opciones (https://claude.ai/artifact/YEkwMXYMs5ZHPS1VYMfuP2).

**Decidido por Marco.**
1. **La fila 1 queda en tres piezas.** El «N en línea» sale de la cabecera del móvil.
2. **Con alguien más conectado, un punto en `--success` sobre el avatar de la cuenta**, abajo a la derecha, con un aro
   del color del fondo. Con nadie más, sin punto. Vive en el `Avatar` (`signal`), no en la cabecera.
3. **La cifra va dentro del menú de la cuenta**, bajo la cabecera con el nombre y antes de «Todos los ajustes», con el
   mismo punto y las mismas palabras que el raíl. Es texto, no una fila pulsable. Con nadie más, sin línea.
4. **El punto no es solo color:** el nombre accesible del disparador lleva la cifra («Abrir el menú de la cuenta, 2 en
   línea»).
5. **Escritorio no cambia:** el pie del raíl sigue con las palabras (ADR-193 § 2).

**De paso.** La ayuda de la presencia decía «en este espacio», pero la cifra suma todos los espacios de la persona
(`NetworkPresenceStore`), ella incluida. Ahora dice «en tus espacios», en las cuatro lenguas.

**Re-evaluar cuando** Marco lo use con el equipo conectado: si el punto sobre su propio avatar se lee como «estoy en
línea» en vez de «hay alguien más».


## [2026-11-14] ADR-205 · Lo que viene en el móvil son cuatro fichas y la puerta al Planificador (enmienda ADR-202 § 6, solo en el móvil)

**Contexto.** ADR-202 § 6 deja la tira de «Coming up» en hasta dos semanas o diez fichas de día, con una ficha final
«Planner →». Marco, mirando producción en su móvil, chat 14-11: «el coming up debería tener 3 o 4 máximo y después
ofrecer ir al planner».

**Decidido por Marco.**
1. **En el móvil la tira lleva como mucho cuatro fichas de día:** las cuatro primeras con algo dentro de las dos
   semanas, y después la ficha final «Planner →». Él dijo «3 o 4»; se fija 4 (`COMING_TILES_PHONE` en `$lib/hoy`).
2. **Con cuatro días o menos con algo, se pintan los que haya** y la ficha final igual.
3. **Lo que queda fuera no se cuenta en la ficha final:** «Planner →» es su puerta, sin cifra ni texto nuevo.

**Qué no cambia.** Una ficha por día, dos cosas como mucho y «+N». Sin nada en dos semanas, «Nada hasta…». El
escritorio: Marco solo habló del móvil, y la página ya sabe si es un teléfono (`MOBILE_QUERY`), así que la columna
sigue con hasta diez sin complicación. La lectura no cambia (`upcoming(…, 40)`), ni la caché.

**Re-evaluar cuando** Marco lo use una semana con la agenda llena: si cuatro son pocas o si tres bastan.


## [2026-11-14] ADR-206 · «Mapa» abre la app de mapas que prefiere el dispositivo (enmienda ADR-146, solo en el enlace del mapa)

**Contexto.** Desde ADR-146 el enlace del mapa era siempre Apple Maps (`maps.apple.com/?q=`): en un Android, o en un
iPhone con Google Maps o Waze, abría la app equivocada o la web. Marco, chat 14-11: «Cuando aprieto en maps, quiero
que me abra en mi app preferida». Entre tres vías (preguntar la primera vez, un ajuste, o las dos) eligió: «La 1, pero
que sea una cosa que se guarde cuando hacemos la 2».

**Decidido por Marco.**
1. **La primera vez se pregunta.** Sin preferencia guardada, «Mapa» (la pieza de Hoy) y «Cómo llegar» (la hoja de
   ruta, también la pública) abren una hoja corta, «Abrir con»: Apple Maps, Google Maps, Waze. El marco es `Dialog`,
   que en el móvil ya es una hoja desde abajo; se carga al pulsar, no va en la carga de Hoy.
2. **Lo elegido se guarda y abre el mapa en el mismo gesto.** Cada opción es un enlace real a su app (iOS bloquea una
   apertura que llega después de una espera); al pulsarla guarda la preferencia y cierra la hoja. Las siguientes
   veces el botón es un enlace directo a la app guardada, sin hoja.
3. **Se guarda en el dispositivo, no en la cuenta.** `localStorage`, clave `hour_maps_app` (`$lib/maps-app.svelte`),
   sin migración ni esquema y sin tocar la caché de consultas (`CACHE_SCHEMA` no sube). Así vale igual en la hoja de
   ruta pública, sin cuenta, y cada aparato guarda lo suyo.
4. **Se cambia en Ajustes y en la hoja de ruta.** En Ajustes, Perfil, «Abrir mapas con»: Preguntar, Apple Maps,
   Google Maps, Waze; «Preguntar» borra la preferencia. En la hoja de ruta, con una app guardada, una línea discreta
   bajo los botones: «Abre en Waze · Cambiar», que abre la misma hoja con la actual marcada. La hoja de elegir dice en
   una línea que se recuerda en el dispositivo y dónde se cambia (Ajustes en Hoy; «Cambiar» en la hoja de ruta).

**Los enlaces** (`mapsHref(parts, app)` en `$lib/ahora.ts`, con tests): Apple `https://maps.apple.com/?q=`, Google
`https://www.google.com/maps/search/?api=1&query=`, Waze `https://waze.com/ul?q=…&navigate=yes`. Los tres son
enlaces universales: abren la app si está instalada y la web si no.

**Mejora progresiva.** Antes de hidratar, sin JS o en un navegador sin `<dialog>`, el botón sigue siendo un enlace a
Apple Maps, como en ADR-146. Un clic con modificador (⌘, Ctrl, el botón central) sigue el enlace que enseña.

**Enmienda a ADR-146.** Solo en el enlace del mapa: ya no es siempre Apple Maps. El resto de ADR-146 no cambia.

**Re-evaluar cuando** alguien pida una cuarta app (Citymapper, OsmAnd) o quiera la preferencia en la cuenta para que
le siga entre aparatos.


## [2026-11-14] ADR-207 · El titular de la pieza de Hoy es de quién; con varias funciones, ninguna pesa más (enmienda ADR-202 § 4)

**Contexto.** El titular de la pieza llena decía la palabra del momento («Show», «Soundcheck»): no qué show era. El
proyecto solo salía en la sobrelínea, en mono pequeño. Y una opción pintaba su «?» derecho, fuera de la cursiva. Carril
de diseño del 14-11 con tres opciones (A proyecto, B sala, C palabra con el proyecto debajo):
https://claude.ai/artifact/TT3VSG3qmpdiZsjd9csq3s . Marco eligió la A: «la A pero si hay más de un show no podemos
darle más peso a uno que a otro».

**Decidido por Marco.**
1. **Una función hoy (o ninguna): el titular es el proyecto** del foco. Sin proyecto (un invitado que lee por el
   bolo), la sala y, si no, la ciudad, como el Planificador. A la derecha, la hora como antes (y «→ 17h» haciendo algo).
   La segunda línea es la palabra del momento, con su «?» si es una opción, y la sala · ciudad. La sobrelínea, el
   monograma y «Now» / «Next up», sin el nombre del proyecto.
2. **Dos o más funciones hoy: ninguna pesa más.** Las fechas que no son función no cuentan.
   - Titular: el proyecto si todas son del mismo; si no, «N funciones» en el oficio de sus espacios (`desk.shows_n`
     con `@music` y `@mixed`, ADR-196 y ADR-199).
   - Derecha: todas las horas al mismo tamaño («12h · 21h»); con tres o más, la primera y la última («12h … 22h»).
   - Segunda línea: «first in 2 h 10 min»; mientras suena una, «on now, until 14h». Deja de haber «→ 14h» grande.
     Suena la función misma, desde su hora propia: durante su carga, su prueba u otro momento de escaleta la pieza
     no dice «on now» ni «Now», sigue con «first in» / «next in» (Marco, 14-11).
   - Las filas pierden la negrita del foco; con varios proyectos, la fila de la hora propia de cada función dice su
     proyecto en vez de la palabra.
   - Map, Sheet, los datos del bolo y el tablón van a la que suena o a la siguiente que empieza, si no a la última
     (`piecePerformance` en `$lib/hoy`). Cada fila abre su ficha.
   - Una opción entre varias: cursiva y «?» solo en su fila; el titular no.
3. **Una opción se inclina entera:** `.guess` en el titular cuando el foco es una opción, y en cada fila un solo
   `.guess` que abraza palabra, «?» y sitio. La regla pasa a `build/design-system.md` (reglas 18 y 19).

**Cómo.** `showsDay` y `piecePerformance` en `$lib/hoy` (puros, con tests); `AgendaPoint.own` marca la hora propia de
cada función en `$lib/day-agenda`. La forma de los datos no cambia: sin migración y sin subir `CACHE_SCHEMA`.

**Decidido en la construcción, sin dibujo** (a revisar con Marco): con una función ya pasada, la segunda línea dice
«next in» en vez de «first in»; una función sin hora no suma hora a la derecha; con varios proyectos, los momentos de
escaleta (carga, prueba de sonido) y las fechas siguen diciendo su palabra, solo la fila de la hora propia de la
función dice el proyecto; el recuento de la segunda línea («2 shows · Madrid») cuando el titular es el proyecto,
como en el dibujo.

**Enmienda a ADR-202 § 4.** «Qué a la izquierda» pasa a «de quién a la izquierda»; la hora al tamaño de la cosa no
cambia. Fuera: la pieza hueca (`nextWords`) sigue sin nombrar el proyecto; el Planificador y «Coming up», igual.

## [2026-11-16] ADR-208 · La marca de calma es el reloj sin cifras, y al entrar en calma el reloj pasa por él (enmienda ADR-202 § 11)

**Contexto.** La marca de calma era una onda que se aquieta (ADR-202 § 11). Marco quiso una marca que viniera de la
hora, que es la marca de la app (el reloj del raíl y de la barra del móvil). Se miraron unas treinta, en cuatro rondas
(dos puntos, reloj de arena tumbado, péndulo, cruces con la onda). Marco planteó que en calma el reloj de la app se
quedara sin cifras. En contra: calma es el modo de trabajo, donde más se mira la hora, y un reloj a la vista es la ayuda
habitual para quien percibe mal el paso del tiempo (TDAH).

**Decidido por Marco (16-11, chat).**
1. **La marca de calma es el reloj sin cifras:** dos guiones y los dos puntos (`-:-`), en el mismo círculo y con los
   mismos dos estados (contorno, lleno en negativo). Sustituye a la onda. El grosor sigue siendo `--mark-stroke`.
2. **La hora no se quita nunca.** Al entrar en calma por una pulsación (el botón o la tecla `c`), el reloj de la app
   enseña `--:--` un segundo y la hora vuelve. Al salir de calma y al restaurar el estado guardado, nada.
3. **El reloj no cambia de ancho** mientras pasa: las cifras y los guiones comparten celda (`ClockFigures.svelte`).

**Descartado.** Calma sin hora mientras dure, y `10:--` (solo la hora, sin minutos): con una función a las 20:30 los
minutos importan.

## [2026-11-16] ADR-209 · El Planificador en tres dibujos: fuera «Próximas semanas», el Mes continuo (enmienda ADR-117 § 2, ADR-155 § 4 y ADR-195 § 2)

**Contexto.** Marco, en el carril de diseño «Mejoras visuales del planificador» (16-11): «le hemos dado un peso a las
semanas demasiado grande», «veo mucho la palabra week», en el teléfono «se ven las cosas peor», y «reducir vistas es
algo que deberíamos plantearnos muy seriamente; así reduciríamos a tres: agenda, mes y tablero». Dibujo validado:
https://claude.ai/artifact/FwnfMuB2nNmJbnbnW5ckRN («el concepto de todo me gusta»). Caso de prueba: unas 30 funciones
al mes de varias compañías que se solapan. Esta entrada es también la decisión pendiente de `_tasks.md` sobre cuántas
vistas tiene el Planificador (re-evaluar del 23-11).

**Decidido por Marco (16-11).**
1. **La barra son tres dibujos: Agenda, Mes, Tablero.** «Próximas semanas» deja de ser vista; su tira es el Mes
   continuo. Día y Temporada son zoom, fuera de la barra. Enmienda ADR-117 § 2 y ADR-155 § 1 y § 4: no hay portada.
2. **La palabra «semana» no aparece en ningún rótulo.** Fuera la columna de semana (Mes, Próximas semanas) y las
   bandas de semana (Agenda). La semana es una raya más fuerte antes del lunes, como ya hace el Tablero.
3. **Agenda:** solo días con algo, de arriba abajo; la ciudad como palabra fuerte, sala y hora debajo; el viaje es un
   tramo entre dos días; noches libres solo desde tres seguidas; mes fijo arriba; lo que falta por cerrar en las dos
   próximas semanas, en ámbar junto a la función; en el móvil los pasos vencidos de un día se pliegan en una línea.
4. **Mes:** continuo, no paginado, sin columna de semana. Monogramas siempre: con ciudad en escritorio, apilados en
   el móvil (dos y «+N»). Meses separados por tono (uno de cada dos sobre un fondo un punto más oscuro) y el día 1
   lleva el nombre del mes en vez del número («Diciembre» en escritorio, «dic» en el móvil). Huecos de tres noches o
   más, rayados y rotulados donde están. En el móvil, el día pulsado se lee entero.
5. **Tablero:** un solo nivel de filas. El dial elige si la fila es la compañía o la persona; lo otro es el monograma
   de la tarjeta; el nombre en una franja encima de la fila, igual en escritorio y en móvil. Por persona, cada
   persona una vez, dos confirmadas en la misma celda es el choque, y lo que no tiene reparto escrito va en una
   última fila «sin reparto».
6. **Día:** panel al lado en escritorio (junto a Agenda y Mes), hoja en el móvil; arriba la tira de los siete días
   de su semana con monogramas, que sustituye a ‹ ›; debajo una fila por cosa con su tira horaria, o «sin hora».
7. **Temporada:** los doce meses del año de la compañía, desde septiembre por defecto y configurable por espacio.
   En renglones (Marco, 16-11, `_tasks.md` § 162): cada mes una tira de 31 días con una fila por compañía y su
   monograma, días numerados encima, recuento con palabras; las franjas dentro del cuadrado, descartadas. Huecos
   rayados. Se entra con «Temporada» junto a «Hoy» en los tres dibujos y se sale con ×. Pulsar un mes abre el Mes. Enmienda ADR-195 § 2: el nombre «Próximas semanas» deja de hacer falta y
   «Temporada» nombra el año de la compañía, lo que ese ADR le reservaba.
8. **Línea de estado** bajo el título, igual en los tres dibujos: por decidir, choques y recuento. Hereda «Por
   decidir» y «Choques» de Próximas semanas; «Huecos» pasa al Mes y «Sin cerrar» a la Agenda.
9. **La línea de la hora actual no se pierde** (Marco, añadido al encargo): las maquetas no la dibujan por olvido.

ADR-192 (cada persona abre en su dibujo) sigue valiendo con tres dibujos.

**Construido en esta fase (rama `claude/planner-month`).**
- Barra de tres palabras; teclas `1` a `3`. `?view=overview` y un `planner_view = 'overview'` guardado caen en el Mes
  (alias, sin migración: el CHECK de la columna sigue admitiendo el valor). Sin vista guardada se abre el Mes, que
  se guarda como `null` (el defecto, como lo era la Temporada).
- Mes continuo (`monthSpanWeeks`): abre tres meses desde el de `ym` y crece un mes cada vez que el pie se acerca, hasta
  24. `ym` pasa a ser el mes que domina la pantalla (título, recuento y dirección, por `replaceState`); ‹ › llevan
  al día 1 del mes anterior o siguiente y amplían el papel si hace falta; «Hoy» lleva a hoy. Los feeds del mes
  paginan como los del libro y conservan el papel anterior mientras llega el nuevo (`CACHE_SCHEMA` 33 → 34).
- Celdas en la colocación compacta del Slip (monograma y ciudad; el monograma solo bajo 3,75 rem), tope de tres y
  «+N más»; en el móvil dos y «+N», y los pasos van al día pulsado. Tono `--month-alt-ground` en los meses pares;
  huecos con `--gap-hatch` y rotulados en su primera noche («4 noches libres», «4 libres»), por `gapWindows` desde
  hoy, con giras y cierres firmes fuera, y solo con dos extremos conocidos. El choque es un punto (rojo para
  personas y ausencias), uno solo en una celda estrecha.
- `PlannerStatus.svelte`: la línea de estado (por decidir abre el DecisionBand de siempre; choques abre la lista de
  `clashesInSeason` de hoy al final del papel; el recuento es el del mes en pantalla). Solo la usa el Mes.
- Fuera `SeasonOverview.svelte`, sus feeds y 25 claves de diccionario; `cellMark` y `UNCLOSED_WEEKS` de `$lib/season`.
- No se toca: la Agenda (sus bandas de semana siguen), el Tablero (con su línea de la hora), el Día, el monograma.

**Queda para las fases siguientes.** Agenda (con «Sin cerrar» y las bandas fuera: hasta entonces «Sin cerrar» y
«No disponible» no se listan en ninguna parte), Día al lado y su tira, Temporada, Tablero de un nivel, y la línea de
estado en Agenda y Tablero.

**Falta decidir (Marco).** «Por tono» por afinar: en oscuro el tono del mes alterno se ve poco. La versión 5 del
dibujo de la Temporada (números de día y recuento) está por ver antes de su fase.

**Cómo se revierte.** Revertir la rama: vuelve `SeasonOverview.svelte` con sus feeds y claves; ninguna migración.

## [2026-11-16] ADR-210 · El monograma es una ficha de tres: una casilla 5:3 en mono, igual en todos los tamaños (enmienda ADR-081 § 1, ADR-176 § 3 vía ADR-179 § 2 y ADR-177 § 3)

**Contexto.** Marco, sesión «Estandarizar monograma» (16-11, tarea 161): el monograma tenía tres siluetas, porque la
altura era fija y el ancho lo ponían las letras (una letra, un cuadrado; tres, una pastilla), y en una columna los
nombres no arrancaban en la misma vertical. Cinco opciones dibujadas en
https://claude.ai/artifact/RbkKihW7DFnfXPKhJFWUSD; Marco eligió la 3, «ficha de tres».

**Decidido por Marco (16-11).**
1. **Una casilla 5:3** (ancho = alto × 5/3), pensada para tres caracteres en mono; lo que no la llena se centra. La
   misma medida y proporción en todos los tamaños y con 1, 2 o 3 caracteres. `MONOGRAM_MAX` sigue en 3: ningún dato
   cambia.
2. **La variante sin letras (`bare`) también es 5:3.** Enmienda ADR-081 § 1: «misma silueta» era un cuadrado; ahora
   es la ficha.
3. **En Conversaciones la ficha crece con la fila:** 32 de alto y unos 53 de ancho (`--chat-mark`). Todas las filas,
   con proyecto o sin él, comparten esa columna; la raya entre filas y el sangrado de los bolos salen de ese ancho.
   El monograma de una persona u organización (`ChatMonogram`) se queda 32 × 32, centrado en la columna. Enmienda
   ADR-179 § 2 («monograma de 2 rem con iniciales en sans», que concretaba ADR-176 § 3): el del proyecto es la ficha
   en mono.
4. **Enmienda ADR-177 § 3:** «cuadrado = organización, lo nuestro y el cuándo» pasa a «cuadrado = organización; la
   ficha 5:3 = lo nuestro». Redondo sigue siendo persona.

**Construido (rama `claude/mark-five-three`).**
- `IdentityMark`: chip y celda del espacio con `inline-size: calc(var(--_m) * 5 / 3)`, sin ancho mínimo ni relleno;
  `--font-mono` a 500, sin tracking y `text-transform: none` (quien lo aloja ya no puede pasar «MdA» a «MDA»).
  Cuerpo `--_m × 0,54`; en mini, `min(--text-2xs, --_m × 0,75)`, porque × 0,54 daría 6,5 px y `--text-2xs` sube a
  11 en táctil y a 12 en «stress». Mini por token: `--mark-mini: 0.75rem` (12 × 20), que el guard ya ve.
- La dirección (espacio y proyecto) son dos fichas: 2 × 5:3 (40 en mini). **Donde no cabe, el sitio pide sólo el
  proyecto;** la ficha no encoge. Hoy no se pinta en ningún sitio, así que no hay código para esa regla.
- `run="down"`: la ficha gira sola porque está escrita en propiedades lógicas (12 de ancho y 20 de alto en mini).
- `CarrilsStrip`: el hueco de la marca del tablero sale de la ficha (`--mark-mini × 5/3`) en vez de 22 px a mano.
- `MonthGrid`: fuera `--mark: 0.875rem` y `.cal__markbtn`, restos sin uso.
- `planner-laws.spec`: la ley del mini comprueba 5:3 y que todas las fichas midan lo mismo.

**Cómo se revierte.** Revertir la rama: sólo CSS y un spec, sin migración ni forma de caché.

## [2026-11-16] ADR-211 · La Agenda nueva y una sola regla de «Falta» (fase 2 de la tarea 162 y tarea 164; enmienda ADR-095 § 0 en la fila de la Agenda, ADR-192 en el valor por defecto y ADR-209 § 1)

**Contexto.** Fase 2 del Planificador en tres dibujos (ADR-209, `_tasks.md § 162`): la Agenda del dibujo validado
(https://claude.ai/artifact/FwnfMuB2nNmJbnbnW5ckRN) sustituye al diario de bandas de semana. Con ella, la tarea 164
(Marco, 16-11): un punto ámbar en las fichas pequeñas de «Lo que viene» en Hoy, con una sola regla para ese punto,
el ámbar de la Agenda (ADR-209 § 3) y la tira «Falta» de la ficha de la función.

**Decidido.**
1. **La Agenda son los días con algo, de arriba abajo** (ADR-209 § 3). Un día tiene fila si tiene una función o una
   fecha que no es viaje, o un paso, una decisión o una nota en su margen. Cada cosa es una línea: monograma, la
   ciudad como palabra fuerte con la sala debajo (en una fecha, su tipo y su título), y la hora de la función al
   final; una opción va en cursiva con «?». En escritorio, una tercera línea dice quién va (`styles/cast.css`:
   nombres en mono pequeño, «sin reparto» si no hay nadie, nada si el feed no lo dice; Marco, 16-11); en el
   móvil la fila se queda en dos líneas. **El viaje es un tramo** entre dos días (raya discontinua y
   «viaje · origen → destino · hora»), no una fila. **Tres noches libres o más** son una línea en su primera
   noche, con la regla del Mes (`closedGapWindows` desde hoy). **La semana es una raya más fuerte** encima de la
   primera fila de una semana nueva; el cambio de mes es su nombre. «Semana» no se dice: fuera bandas, recuentos
   por semana y meses plegables. **El mes queda fijo arriba**: la fila del título se pega como en el Mes y nombra el
   mes de la primera fila bajo ella; la barra de vistas se va con el papel. Alguien con dos confirmadas el mismo
   día (o confirmado durante una ausencia): raya roja junto a las cosas del día y «alguien está en dos sitios».
   En el móvil los pasos de un día se pliegan en una línea («14 pasos ›») que se abre. Se conservan el margen de
   escritorio (pasos, decisiones, notas), el verbo «confirmar» de las opciones, la carga hacia atrás a propósito y
   el final del plan.
2. **La fila de la Agenda no es el Slip** (enmienda ADR-095 § 0 solo aquí): el dibujo ordena distinto (la ciudad
   primero, la hora en columna), así que la Agenda pinta los campos del Slip (`performanceSlip` / `dateSlip`, el
   mismo normalizador) en su propio orden. Un objeto de datos, dos colocaciones.
3. **«Falta» es una regla** (`missingSoon`, `$lib/record-missing`): la de `performanceMissing` (opción que vence
   esta semana, sin bolo, hoja de ruta sin compartir, nadie va) más **«confirmada sin hora»** (`no_time`, que
   antes solo miraba `unclosed` de `$lib/season`, borrado). Ventana: de hoy a 14 días. Hotel, técnica, el
   «¿viaje?» supuesto y las fechas que no son función no cuentan; «sin bolo» cuenta; un dato que el lector no ve
   no pide nada. La ficha suma «Sin hora» a su tira con el verbo «añadir» (lleva a la escaleta). En la Agenda,
   con las palabras de la ficha en ámbar junto a la sala, y «sin hora» en la columna de la hora. En Hoy, un punto
   en la ficha del día (cuenta también lo que el «+N» esconde), con nombre accesible «Falta algo»; en calma no se
   dibuja (`coming_missing`, como «Te espera», ADR-203 § 5). Una casa: `styles/missing.css` y `--missing-ink`
   (el ámbar de estado).
4. **La tarjeta de primera visita habla de la Agenda** y su recorrido empieza en ella (la lista, la línea de
   estado, la barra). **Sin vista guardada, el Planificador abre en la Agenda** (`PLANNER_DEFAULT_VIEW`; ADR-209 decía el Mes hasta
   esta fase). El defecto se guarda como `null`; elegir el Mes ahora guarda `month`. Quien tenía el Mes por
   defecto (null) pasa a abrir en la Agenda; sin migración.

**Construido (rama `claude/planner-agenda`).**
- `AgendaList.svelte` reescrito sobre `$lib/agenda-items` (puro, con tests); fuera `$lib/agenda-chunks` y las
  claves de semana, del conmutador de ausencias y de dirección de viaje. `travelOriginFinder` en
  `$lib/month-events`, el mismo para Mes y Agenda.
- La fila del pulso traía reparto (`?rosters=1`) y aviso de opción (`?notice=1`), no el bolo ni los enlaces de la
  hoja. `GET /api/performances?missing=1` añade `has_bolo` y `roadsheet_links` a las filas de ayer a 15 días
  (`$lib/server/missing-facts`), cada uno por su puerta: `list_performance_bolo_links` (`read:money`) y
  `list_roadsheet_shares` (`edit:performance`, una llamada por función confirmada en la ventana). Lo piden el pulso
  y el feed de la Agenda. `CACHE_SCHEMA` 34 → 35.
- `help.concept.unclosed` pasa a «Falta» y su texto deja de nombrar hotel y técnica.

**Calma (Marco, 16-11).** En calma el ámbar de la Agenda se sigue diciendo: lo que falta es obligación, no volumen;
solo el punto de Hoy se calla. El panel del Día al lado (fase 3) ocupará la columna que hoy lleva el margen.

**Cómo se revierte.** Revertir la rama: vuelven el diario de bandas y `agenda-chunks`; `CACHE_SCHEMA` sube otra vez
al revertir; ninguna migración.

## [2026-11-18] ADR-212 · La ficha de la función es un «pase»: la pieza llena y el talón «Listo N de M» (fase 1; amplía ADR-139 p2 y ADR-211 § 3)
Encargo y dibujo: `build/coordination/ficha-pase/brief.md` (Marco, 18-11).

1. **La pieza y el talón sustituyen a la línea de datos y a «Falta»** en la ficha de la función (`RecordPass.svelte`).
   La pieza es la única superficie `--surface-focus` de la pantalla (ADR-209): monograma, «Función · en N días», el
   **estado como etiqueta** que abre el menú de estados de siempre (mismo `data-testid="perf-status"`), la hora en
   Newsreader con la fecha encima en mono, el espectáculo, la sala y la ciudad, y las acciones (Llamar, Mapa, Hoja,
   solo con dato). Sin hora manda la fecha y «sin hora» va en ámbar. La fecha y el lugar siguen abriendo «Editar
   datos» hasta la fase 2. «Con <organización>» y el bolo se quedan en la línea bajo el título.
2. **`performanceReadiness`** (`record-missing.ts`) deriva las casillas de lo que la página ya lee: Estado
   (confirmada), Horas (`start_at`), Equipo (roster o un «voy») y Hoja (enlace vivo). Es la misma lectura que
   `performanceMissing`: lo que un lector no puede saber llega `null` y su casilla no se dibuja; Equipo y Hoja solo
   se piden a una confirmada, y Hoja solo dentro de `ROADSHEET_SHARE_DAYS`. Cancelada o pasada: sin talón.
3. **Hotel y Técnica quedan fuera de la barra** hasta que tengan estructura (Marco, 18-11): son JSON libres y una
   casilla verde por cualquier texto engaña.
4. **El tope de «Falta» sigue en tres líneas** (`MISSING_MAX`): la barra enseña todas las casillas; las líneas con
   verbo, tres. Cada casilla abierta tiene su línea; «sin bolo» (que no es casilla) cuenta en el mismo tope.
5. **«Hablar» no está en esta fase** (fase 3, con la hoja del tablón y el contador de sin leer).

**Cómo se revierte.** Revertir el PR: vuelven la línea de datos y `MissingBand` en la ficha. Sin esquema ni API;
`CACHE_SCHEMA` no cambia.

## [2026-11-18] ADR-213 · El día, parada a parada, y adiós a «Editar datos» (fase 2 del pase; excepción a ADR-090 por un toque explícito)
Encargo: `build/coordination/ficha-pase/brief.md`; respuestas de Marco a sus preguntas 1 y 3 (18-11).

1. **El plan de trabajo se dibuja como paradas en la ficha** (`RunningOrder`, eje `placing="stops"`; el Planificador
   sigue con `list`). Las filas son las de siempre, en el orden de la mano (ADR-090 P3), con la hora a la izquierda,
   un punto en una línea y la función como parada grande. La página teje paradas suyas, de solo lectura
   (`$lib/pass-stops`): la salida y la llegada de un viaje del mismo proyecto ese día (la primera salida y la última
   llegada del día, con enlace al viaje), la función con raya mientras ninguna fila es la función, y la noche (el
   hotel) cuando la logística lo dice. Cada dato cuelga de su parada: la dirección, la carga y el aparcamiento en la
   llegada (si no hay viaje, en la carga; si no, en la función), con «Mapa»; el contacto de la sala en la carga (si
   no, en la función), con «Llamar a …».
2. **Sin horas.** Sin filas, la línea es punteada y una tarjeta pide solo la hora de la función («Poner la hora»), que
   se escribe como su fila. Las paradas que tienen hora (las del viaje) van en su orden; las demás llevan raya.
3. **«Rellenar el día» (excepción a ADR-090, «nunca cinco huecos de relleno»).** Con la hora de la función puesta, se
   ofrece rellenar lo que falte de montaje (5 h antes), prueba (2 h antes) y desmontaje (2 h después). No escribe
   nada hasta que la persona lo pulsa, y antes enseña las horas para cambiarlas. Se puede descartar («ahora no»).
   Las horas son fijas: «como en tus últimos bolos» no tiene datos detrás todavía.
4. **Sin diálogo «Editar datos».** La fecha y el lugar se cambian en la pieza: la fecha con su campo, la sala, la
   ciudad y el país con los suyos cuando la función no está vinculada a una sala; cada cambio se guarda al hacerlo y
   la pieza dice «Guardado». Lo que no cabe en una fila (la sala vinculada, guardar como sala, editar la sala y el
   directorio) espera detrás de «Cambiar de sala…». El bolo, si no cuelga de ninguno, se elige desde su línea de
   «Falta» en un diálogo pequeño (con uno, sigue cambiándose desde su dato bajo el título). El aviso de una reserva
   se cambia en el pliegue de detalles. «Copiar de otra función» y «Borrar función…» van al pie.
5. Consulta nueva `performance-day-trips` (`/api/dates?stages=1` del día y el proyecto): `CACHE_SCHEMA` 35 → 36.
   Sin esquema ni API nuevos.

**Cómo se revierte.** Revertir el PR: vuelven la lista de horas, el diálogo «Editar datos» y la eliminación dentro de
él; `CACHE_SCHEMA` vuelve a subir.

## [2026-11-18] ADR-214 · «Hablar»: el tablón del bolo como hoja de la ficha (fase 3 del pase; amplía ADR-106)
Encargo: `build/coordination/ficha-pase/brief.md`; respuesta 4 de Marco (18-11): solo los hilos del equipo.

1. **«Hablar» es la acción clara del pase**, la primera de la fila, con el número de mensajes sin leer (la misma
   cuenta que «Tablón · N nuevos» de Hoy, `boardUnread`, y la misma consulta `bolo-board`). Sin bolo no hay tablón y
   el botón no se dibuja.
2. **El tablón se abre como hoja** (`Dialog`, que en el teléfono ya es una hoja desde abajo), sin salir de la ficha, y
   deja de estar como bloque en la página. `BoloBoard` gana el eje `placing` (`page` | `sheet`): en la hoja, arriba se
   elige el hilo (General y una pestaña por faceta que quien mira puede leer, cada una con sus nuevos) y debajo va uno
   solo, que siempre dice quién lo lee (la línea de audiencia de `ThreadBlock`). Se abre el primero con nuevos, si no
   el General. Solo se marca leído el hilo que se ve.
3. **Los enlaces al tablón (`#board`)** —el «Tablón» de Hoy, una fila de hilos, el aterrizaje de una invitación—
   abren la hoja al llegar.
4. Nadie de fuera del espacio: la hoja enseña los hilos que existen (pregunta 4, fuera de este encargo).

**Cómo se revierte.** Revertir el PR: el tablón vuelve a ser un bloque de la ficha. Sin esquema ni API;
`CACHE_SCHEMA` no cambia (misma clave y misma respuesta).

## [2026-11-18] ADR-215 · Lo que no es un show usa el mismo pase, encogido (fase 4 del pase)
Encargo: `build/coordination/ficha-pase/brief.md`, «No es un show».

1. **`DateRecord` dibuja `RecordPass`**: la pieza llena con el tipo y cuánto falta («Ensayo · en 3 días»), el estado
   como etiqueta que abre el menú de estados de la fecha, la hora (o el día cuando no tiene; un viaje sin hora no
   dice «sin hora» en ámbar, `timeOptional`), el proyecto y el lugar (en un viaje, origen → destino), y «Mapa» solo
   con lugar. Sin Llamar, Hoja ni Hablar: una fecha no tiene sala con contactos, hoja de ruta ni tablón.
2. **Tres casillas** (`dateReadiness`, junto a `dateMissing`): la hora, quién va (un «voy», ADR-147) y dónde. Un viaje
   pide sus tramos en lugar de la hora. Un día libre, una fecha pasada, cancelada o hecha: sin talón. Las líneas con
   verbo siguen en tres como máximo; «Por confirmar» (de `dateMissing`) va primero.
3. **El día, parada a parada** con el mismo `RunningOrder placing="stops"`, sin paradas añadidas ni tarjeta de la
   hora: una fecha no tiene función. Los viajes conservan sus tramos (`TravelStages`).
4. La línea de datos bajo el título se queda solo con la dirección de un viaje (ida, vuelta); la fecha, la hora, el
   lugar y el estado están en la pieza. `MissingBand` deja de dibujarse en la ficha de una fecha.

**Cómo se revierte.** Revertir el PR: vuelven la línea de datos y `MissingBand`. Sin esquema ni API; `CACHE_SCHEMA`
no cambia.

## [2026-11-18] ADR-216 · El pase en el vistazo de escritorio (fase 5 del pase)
Encargo: `build/coordination/ficha-pase/brief.md`, «Escritorio»; lámina «La ficha en escritorio» del lienzo.

1. **La misma columna, sin copia.** El vistazo de la derecha (`Peek`, ADR-139 p1) ya dibuja `PerformanceRecord` y
   `DateRecord`, que se miden sobre sí mismos (`container: record`), así que el pase entra tal cual: pieza llena,
   talón y paradas, como en el teléfono.
2. **Las paradas no dejan margen vacío.** La lista de horas ensancha su columna de hora a `11ch` cuando el contenedor
   pasa de 30rem; en el vistazo (36rem) eso dejaba la línea de paradas metida hacia dentro. Con `placing="stops"` la
   columna de hora mide siempre lo que su hora más ancha, así la línea cae en el mismo sitio en el teléfono, en el
   vistazo y en la página. La escaleta de siempre (Planificador, viajes) no cambia.
3. **«Hablar» desde el vistazo se abre en su misma columna.** `Dialog` gana `placing="side"`: en escritorio el papel
   ocupa la columna del vistazo, bajo la barra, con Hoy todavía a la vista a la izquierda; en el teléfono sigue siendo
   la hoja desde abajo. Desde la página completa, «Hablar» sigue centrado.

**Cómo se revierte.** Revertir el PR: vuelven la columna de hora de 11ch y el diálogo centrado. Sin esquema ni API;
`CACHE_SCHEMA` no cambia.

## [2026-11-19] ADR-217 · El pase se corrige: una cabecera, tamaño de móvil y talón dentro de la pieza
Encargo: `build/coordination/ficha-pase/brief.md`, «Corrección del 19-11». Marco vio el pase en producción y no
coincidía con el dibujo.

1. **Una sola cabecera.** `RecordHead` gana `slim`: solo las migas y los verbos en una línea; el `h1` queda para
   lectores de pantalla (la pieza dice el nombre a su manera). «Abrir la hoja de ruta» es el botón Hoja del pase.
   El bolo y «Con…» pasan al pliegue de detalles, junto con el equipo de la función.
2. **El pase no se estira.** `--pass-width` (380 px, en `tokens.css`); por debajo, todo el ancho. Botones a 44 px.
   La cifra es la hora (`--display-pass`, 68 px) con la fecha corta en mono encima; sin hora, «Vie 11»
   (`--display-pass-day`, 56 px) con «Diciembre · sin hora» en ámbar. Nunca la fecha larga con año (`dayParts`).
   El espectáculo a `--display-pass-show` (30 px), con sala y ciudad debajo, una línea cada una.
3. **El talón, dentro de la pieza oscura**, cortado por una perforación con dos muescas: segmentos de 6 px por
   casilla y una fila ámbar por lo que falta, con el verbo en un botón claro.
4. **El día, sin sección propia.** Con `placing="stops"` no hay tapa plegable: un rótulo en mono y, pegada, la línea.
   «Añadir un momento…» es la última parada. «Poner la hora» lleva la hora propuesta (20h30) y siempre está activo.
5. **Quién va, una fila callada** bajo el pase (`WhoGoes compact`): los nombres en una línea y un botón que abre la
   lista y el selector de siempre.
6. **Orden en una columna** (`.pass-grid`, base.css): pase, quién va, el día, notas, pliegues, pie. La rejilla de
   escritorio llega en el PR siguiente.

**Cómo se revierte.** Revertir el PR. Sin esquema ni API; `CACHE_SCHEMA` no cambia.

## [2026-11-19] ADR-218 · Una rejilla para el pase y para Hoy en escritorio
Encargo: `brief.md`, «Escritorio» y «Hoy en escritorio» (19-11).

1. **Una rejilla, dos sitios.** Pase fijo (`--pass-width`, 380 px), 56 px de aire (`--pass-gap`) y una columna de
   lectura de 500 px como máximo (`--read-width`), alineado a la izquierda y con tope de 1.000 px
   (`--pass-grid-max`). En la ficha es `.pass-grid` (base.css), que pasa a dos columnas cuando el propio registro
   mide 900 px (`@container record`); por debajo y dentro del vistazo, una columna de 480 px como máximo. En Hoy es
   `.desk__grid`, desde 64rem (el corte ancho de la app).
2. **Ficha, por columnas.** Izquierda: pase, quién va, notas. Derecha: el día, los pliegues y, al pie, copiar y borrar.
3. **Hoy.** Izquierda: la pieza «Lo siguiente» y «Te espera». Derecha: «Lo que viene» en vertical, un día por ficha
   (la cifra abre el día; cada renglón abre su pase; «Falta» en ámbar al pie), y «Ha cambiado» y «La temporada» como
   pliegues que dicen qué guardan. Sin carrusel en escritorio. En una columna el orden sigue siendo el del ojo
   (día, lo que viene, te espera, ha cambiado, temporada), dicho con `order` porque el DOM agrupa por columna.

**Pendiente de esta rejilla:** «+ Añadir» arriba a la derecha y las cifras de «Te espera» en una fila de cuatro no
están hechos (la lista de «Te espera» se queda como está).

**Cómo se revierte.** Revertir el commit. Sin esquema ni API; `CACHE_SCHEMA` no cambia.

## [2026-11-19] ADR-219 · Hoy es una sola vista; la pieza vacía habla de la agenda (enmienda ADR-203 § 2)

**Contexto.** Marco, 19-11: ¿deben ser Desk y Hoy dos vistas? ¿Y es honesto llamar «Hoy» a una pantalla que enseña
trabajo por hacer?

**Decidido por Marco.**
1. **Una sola vista, y se llama Hoy.** «Hoy» nombra el punto de partida, no un filtro: tu día delante y, debajo, todo
   lo que te espera. La versión estricta (solo el día, lo que viene y las cifras) ya existe y es calma (ADR-203 § 5).
   «Te espera» no se recorta a lo fechado hoy.
2. **La pieza vacía habla solo de la agenda:** «Hoy, nada en la agenda» y «Hoy, nada más en la agenda», en las cuatro
   lenguas (`desk.piece_none`, `desk.piece_done`). «Hoy, nada» encima de una lista de trabajo se contradecía.
3. **«Ha cambiado» y «La temporada» en escritorio** ya son pliegues al pie (ADR-218 § 3); no se tocan aquí.

**La ruta:** ADR-220.

**Cómo se revierte.** Revertir el commit: vuelven los dos textos. Sin esquema ni API; `CACHE_SCHEMA` no cambia.

## [2026-11-19] ADR-220 · La casa vive en `/h/today` (enmienda ADR-137 § 3 en la ruta)

**Contexto.** Marco, 19-11, tras ADR-219: si la vista se llama Hoy, que la dirección diga `desk` es el último resto
del nombre viejo.

**Decisión.**
1. **La ruta es `/h/today`.** `/h/desk` redirige con su query: 301 en `hooks.server.ts` para una carga completa y
   `routes/h/desk/+page.ts` para una navegación dentro de la app. `/h` sigue entrando en la casa (ADR-137 § 1).
2. **El código sigue diciendo `desk`:** la lente (`routedLensOf` lee `today` y devuelve `desk`), los componentes, las
   claves de texto y las de caché. Renombrarlo todo no cambia nada que se vea.
3. **`today` queda reservada como nombre de espacio,** en `reserved-slugs.ts` y en `is_reserved_slug` (migración
   `20261119100000`, aditiva; el 19-11 ningún espacio de producción usa `today`). `desk` sigue reservada.

**Orden al publicar.** La migración antes o a la vez que el deploy; con el deploy sin la migración, un alias `today`
pasaría la base y no resolvería (nadie lo usa hoy). Los specs del E2E ya nombran `/h/today`: se corren contra el
origen desplegado con este cambio.

**Cómo se revierte.** Revertir el commit y `build/runbooks/rollback-20261119-reserve-today-slug.sql`. Sin cambio de
API; `CACHE_SCHEMA` no cambia.

## [2026-11-19] ADR-221 · «Qué preparamos para una función»: la lista es de la compañía y lo abierto no se pinta de naranja (enmienda ADR-211 § 3 y ADR-212 «Listo N de M»)
Encargo: `ficha-pase/lista-preparacion.md` (Marco, 19-11: «lo quiero todo»), dibujo `W-lista-compania`. Cuatro fases en serie;
esta entrada fija la decisión entera y la fase 1 va construida.

1. **Sin premio ni deuda.** Fuera el contador «N de M» y «Listo para salir»: el talón del pase se titula «Por cerrar».
   Una cosa abierta es neutra (casilla de línea discontinua, fila con la tinta de la pieza y un fondo tenue). Sin verdes ni
   felicitaciones; sin nada abierto no hay lista.
2. **El ámbar es solo para lo que vence.** Una cosa abierta con prisa (de serie: la opción cuya fecha límite cae en la
   semana, y la hoja de ruta a 14 días: `isUrgentMissing`) lleva casilla y fila en ámbar, sube arriba y dice el motivo
   («La función es en 2 días»). «Sin hora», «Poner lugar», «Sin bolo», «Equipo» ya no son ámbar.
3. **Todo lo abierto a la vista:** sin tope de tres líneas en el pase de una función (`MISSING_MAX` sigue para persona,
   línea, conversación y fecha).
4. **Fuera del pase.** En Hoy, el punto de la ficha pequeña es gris y discontinuo («N por cerrar» para lector de pantalla)
   y la ficha ancha dice «N por cerrar» en gris; en la Agenda las palabras de lo abierto van en gris. Solo lo urgente va en
   ámbar y dice qué y cuándo («En 2 días: compartir la hoja»). Sustituye el «Falta» ámbar de ADR-211 § 3; la regla única
   (`missingSoon`) no cambia, solo cuenta todo y marca lo urgente.
5. **La lista (fases 2 a 4, por construir).** Una lista por **proyecto** (Marco, 19-11, sobre la propuesta de una sola por
   compañía), decidida en los ajustes del proyecto y válida para todas sus funciones. Cosas de la app (estado, hora, quién
   va, hoja; no se borran, pero **todas se pueden apagar**, también «confirmada» y «hora») y cosas a mano (nombre y casilla;
   crear, renombrar, borrar). Cada cosa: nombre, encendida, orden y días de prisa (vacío: nunca). Al ser por proyecto,
   desaparece «en qué proyectos no se pide». La excepción es un dato, solo en cosas a mano: «Hecho» o «Aquí no hace falta»
   en esa función; la app nunca pregunta. Datos propuestos sin migración: la lista en el JSON de ajustes del proyecto (el
   constructor comprueba que exista y quién lo edita) y el estado de cada cosa en `performance.custom_fields`; si no
   basta, migración con rollback y puerta RLS. Un proyecto sin lista usa la de serie.
6. **Lo que no es un show** (`DateRecord`) conserva sus tres casillas automáticas, con el mismo trato de color y sin lista
   configurable por ahora.

**Fase 2 (hecha, borrador): la lista por proyecto y sus ajustes.** La lista vive en `project.custom_fields.preparation`
(`{ items: [{ id, on }] }`, `$lib/preparation`); `update_project` aprende la clave `preparation` (migración
`20261119110000_project_preparation.sql`, aditiva, mismo permiso; `null` borra la lista). `GET /api/projects` la devuelve como
`preparation` (sube `CACHE_SCHEMA` a 37). Sin lista, o dañada, es la de serie; una lectura tolerante descarta ids
desconocidos y añade encendidas las cosas nuevas de la app. Los ajustes son una sección del diálogo «Editar proyecto»
(interruptor y subir/bajar por cosa, sin arrastrar). Pase, punto/línea de Hoy y palabras de la Agenda la respetan: una cosa
apagada no es casilla ni pide nada, y las casillas siguen el orden del proyecto; «sin bolo» no está en la lista y se pide
siempre.

**Fase 3 (hecha, borrador): las cosas a mano.** Cada proyecto puede añadir, renombrar, borrar, encender, apagar y ordenar cosas
suyas (id `m_…`, nombre de hasta 60 caracteres, hasta 20 en la lista) en «Editar proyecto». El estado de cada una en cada
función vive en `performance.custom_fields.preparation` (`{ estado: 'hecho' | 'no_aplica', por, cuando }`), escrito por la
RPC `set_performance_preparation` (migración `20261119120000_performance_preparation.sql`, aditiva: función nueva, permiso
`edit:performance`, `por` y `cuando` los pone la base) tras `PUT /api/performances/[key]/preparation`. En el pase: una
casilla por cosa abierta y una casilla en la barra, en el orden del proyecto; tocar el texto abre «Hecho» y «Aquí no hace
falta» (esta cierra solo esa función y no deja casilla en la barra); la línea callada «Cerrado: …» dice lo cerrado y cada
cosa de ella lo reabre. Se piden solo a una función confirmada y no pasada. Hoy cuenta las cosas a mano abiertas en «N por
cerrar» y la Agenda las nombra, en gris (el feed lleva `prep` con `?missing=1`). Borrar una cosa de la lista no borra lo
marcado en funciones pasadas: deja de leerse. **Pendiente:** la línea de lo cerrado dice cuándo pero no quién (`por` se
guarda como id de usuario y el equipo se lista por persona); y la línea «Cerrado» se queda aunque no quede nada abierto,
porque es lo único que permite reabrir.

**Fase 4 (hecha, borrador): los plazos de prisa.** Cada cosa lleva `days` en la lista: cuántos días antes de la función corre
prisa (vacío = nunca; la hoja de ruta, sin tocar, 14; «Estado» no lleva días, su prisa es la fecha límite de la opción). Una
cosa abierta es ámbar solo dentro de sus días: casilla, fila (arriba, con el motivo «La función es en 2 días») y, en Hoy, la
línea «En 2 días: poner la hora» (cuenta hasta la fecha límite si es una opción, vencida dice «Vencida»; en la Agenda, la
palabra en ámbar). Los días solo marcan la prisa; cuándo se pide cada cosa no cambia (la hoja, desde 14 días antes).
Editable en «Editar proyecto» (número por cosa; sin migración: `days` va en el JSON de la lista).

**Cómo se revierte.** Fase 1: revertir el commit; sin esquema ni API; `CACHE_SCHEMA` no cambia. Fase 2: revertir el commit y
aplicar `build/runbooks/rollback-20261119-project-preparation.sql` (restaura el cuerpo anterior de `update_project`; las
listas guardadas se quedan en `custom_fields` sin efecto). Fase 3: revertir el commit y aplicar
`build/runbooks/rollback-20261119-performance-preparation.sql` (borra la función; lo marcado se queda sin que nadie lo lea).
Fase 4: revertir el commit; sin esquema.

## [2026-11-19] ADR-223 · Una regla para navegar: tocas una cosa, se abre su pase; tocas una fecha, se abre el día

**Contexto.** Marco no sabía cuándo un toque abre el Día del Planificador y cuándo la ficha. En Hoy convivían tres respuestas: la tarjeta del móvil iba siempre al Día, el renglón del escritorio a la ficha y la pieza no se tocaba; ensayos y viajes iban al Día aunque tienen ficha (`?peek=date/<id>`).

**Decisión (aprobada por Marco el 19-11, «la regla entera»).** *Tocas una cosa* (función, ensayo, viaje, cualquier otra fecha), *se abre su pase* como vistazo (`PeekHost`, ADR-139), a pantalla entera en el móvil. *Tocas una fecha* (la cifra del día), *se abre el Día*. Al cerrar el pase se vuelve adonde se estaba. Las fases siguientes (Hoja fuera de Hoy y del Día, «volver», el Día que enseña y el pase que escribe) están en `build/coordination/navegacion/` y en el encargo del proyecto.

**Fase 1 (hecha, borrador): Hoy abre el pase.**
- Tarjeta de «Lo que viene» en el móvil: con una sola cosa, su pase; con varias, el Día (es la única pantalla que las enseña juntas; decisión del encargo, no de Marco). Escritorio sin cambios: la cifra al Día, cada renglón a su pase.
- Pieza de Hoy: el titular abre el pase de lo que manda (el punto en foco, si no la función principal del día). Con varias funciones el titular es del día y no es enlace. Llamar, Mapa y Hoja siguen como botones propios.
- `pulseSlip`: una fecha devuelve `?peek=date/<id>` sobre la página en que se está (con la lente Planificador o sin ella: el feed solo trae lo que la persona puede leer); sin dirección actual, el Día como antes.

**Sin cambios de datos.** Sin esquema, API ni `CACHE_SCHEMA`. Los E2E que leían la puerta de la tarjeta (`desk.spec.ts`, `pulse.spec.ts`) se reescriben.

**Cómo se revierte.** Revertir el commit.
## [2026-11-19] ADR-222 · El pase es la hoja de ruta: compartir vive en el pase (fase 1; enmienda ADR-212, ADR-047 y ADR-183 en el dónde)
Encargo de Marco, 19-11: el pase de la función (`PerformanceRecord`) y la hoja de ruta deben ser una sola cosa. Cuatro
fases en serie; esta entrada fija la dirección entera y la fase 1 va construida.

1. **El pase es el único registro.** No hay dos documentos (la ficha y la hoja) que se parecen: la hoja de ruta es el
   pase visto por quien no tiene cuenta.
2. **Fase 1 (hecha, borrador): compartir vive en el pase.** La acción «Hoja» pasa a «Compartir» y abre un diálogo
   («Compartir esta función») con `RoadsheetShare`: una fila por rol (sala, intérprete, dirección técnica) con una línea
   callada de lo que ve, un solo botón («Crear enlace» o «Copiar enlace»), «caduca el …» con «Cambiar» y «Revocar» (con
   confirmación); y, debajo, un enlace personal por persona del equipo (los únicos que pueden avisar «Llego tarde»). El
   verbo «compartir» de «Falta» abre el mismo diálogo. Al pie, «Ver la hoja de ruta» lleva a la página de siempre, donde
   queda la vista previa por rol. Quien no puede editar la función (un invitado de bolo) no recibe el editor, que
   respondería 403: conserva el enlace a la hoja. Un solo componente (`RoadsheetShare`) sirve al diálogo y a la página de la
   hoja; la consulta es la misma (`['roadsheet-shares', {ws, slug}]`, `{ items, team? }`). Se pierde el selector de rol que
   permitía crear un segundo enlace vivo del mismo rol; los enlaces ya existentes se siguen listando y revocando todos.
3. **Pendiente.** Fase 2: el enlace público dibuja el pase en lectura. Fase 3: un contacto de compañía para la sala y una
   nota compartida. Fase 4: se retiran `RoadsheetView` y la página del operador.

**Cómo se revierte.** Revertir el commit; sin esquema, API ni datos; `CACHE_SCHEMA` no cambia (misma clave y misma forma de
respuesta).

## [2026-11-19] ADR-224 · El enlace público y la vista previa dibujan el pase en lectura (fase 2 de ADR-222)
Segunda fase de «el pase es la hoja de ruta». El documento de la hoja deja de ser un componente propio.

1. **Un solo dibujo en lectura.** `PassSheet` (`components/record/`) dibuja el pase en modo lectura a partir de la misma
   proyección `Roadsheet` que el servidor ya filtra por rol (`ROLE_SECTIONS`; `/api/public/roadsheet/:token` y
   `/api/performances/[slug]/roadsheet`, sin cambios). Lo usan la página pública (`/public/roadsheet/<token>`, misma
   dirección, permiso y caducidad) y la vista previa por rol de la página del operador («Ver como»). Nada se oculta en el
   cliente: cada pliegue sale solo si su dato no es nulo. `RoadsheetView` se borra (ya nada lo usa).
2. **La pieza es la del registro.** `RecordPass` gana un modo `read` (sin etiqueta tocable, sin «se guarda solo», sin
   casillas): el talón es una línea mono, «Hoja de Pau Roca · luces» en el enlace personal y «Hoja para la sala» (o el rol)
   en los demás; los actos son «Llamar a …» y «Mapa» (más «Llego tarde» debajo, en el enlace personal y el día). El
   «Función · en 3 días» y la cifra de la hora salen de `$lib/pass-read`, que el registro también usa. El día va como
   línea de paradas de solo lectura (línea «ahora», horas movidas, dos zonas, viajes), con la función como parada grande.
   Debajo, pliegues con una línea de lo que guardan: contactos de la sala, logística, hospitalidad, técnica y materiales,
   «Quién va» (equipo) o «Quién viene» (sala), programador y notas (solo rol `full`). Al imprimir, la pieza va en blanco y
   los pliegues abiertos, sin botones.
3. **Lo que no entra:** «Por cerrar», Hablar, notas privadas, bolo y programa, dinero, nada editable. Un solo ámbar en la
   lectura: el aviso de hora movida. «Llego tarde» deja de ser ámbar (nada urgente que decir antes de pulsarlo).
4. **Anchos:** una columna, la pieza de 380 px y nunca se estira (tope 480 px en la página).
5. **Compartir:** el pie del diálogo pasa a «Ver como lo ve cada uno» (misma clave, mismo destino).
6. **Pendiente.** Fase 3: un contacto de compañía para la sala y una nota compartida (migración, `get_public_roadsheet`,
   RLS, `CACHE_SCHEMA`). Fase 4: la ruta de la página del operador redirige al pase cuando la vista previa viva en el
   diálogo; entonces se retira esa página.

**Cómo se revierte.** Revertir el commit (restaura `RoadsheetView`); sin esquema, API ni datos; `CACHE_SCHEMA` no cambia.

## [2026-11-19] ADR-225 · «Hoja ↗» sale de Hoy y del Día (fase 2 de ADR-223; la hoja es «Compartir» en el pase)

**Contexto.** Con «Compartir» dentro del pase (ADR-222) y el enlace público dibujando el pase (ADR-224), la hoja de ruta ya no es un sitio al que ir desde Hoy ni desde el Día: tenerlo allí repetía la puerta y confundía qué abre cada toque (ADR-223).

**Decisión.** Se quita «Hoja ↗» de la pieza de Hoy y de la tira del Día (`DeskDay.svelte`, `DayStrip.svelte`, y los datos `roadSheetHref` del Planificador). La pieza se queda con Llamar y Mapa, a partes iguales. La página interna `/h/<espacio>/performance/<slug>/roadsheet` no cambia (el pase la sigue usando).

**Sin cambios de datos.** Sin esquema, API ni `CACHE_SCHEMA`. Se borra el texto `desk.roadsheet` de los cuatro idiomas (`ahora.sheet` lo sigue usando el pase).

**Cómo se revierte.** Revertir el commit.

## [2026-11-19] ADR-226 · La sala puede llamar a la compañía y toda hoja lleva una nota para quien la recibe (fase 3 de ADR-222)
Tercera fase de «el pase es la hoja de ruta». Dos decisiones de Marco (19-11, al contestar las preguntas de la propuesta):
la sala necesita un teléfono al que llamar, y hace falta una nota que salga en todos los enlaces sin ser las notas internas.

1. **A quién llama la sala.** En el enlace de rol `venue`, «Llamar a …» deja de ser el técnico de la propia sala (no tiene
   sentido en su hoja) y es la compañía: por defecto su contacto público (`workspace.name` + `workspace.phone`, que ya
   existían); por función, un editor puede elegir a **una persona de su equipo** (`performance.venue_contact_person_id`),
   y entonces la sala ve el nombre de pila y el teléfono de esa persona, y solo de esa. Se elige en «Compartir», en la fila
   de la sala («La sala llama a: …» · «Cambiar»). Sin teléfono en ninguno de los dos, no hay botón.
2. **Excepción de privacidad, deliberada y estrecha.** Hasta ahora la sala veía de la compañía nombres y papeles, nunca un
   teléfono (ADR-041). Desde aquí le llega **un** nombre y **un** teléfono: el del contacto público del espacio (público
   ya) o el de la persona que un editor eligió para esa función. Nada más cambia: ni el correo de esa persona ni el
   teléfono de nadie más llegan a la sala, y los otros roles (intérprete, dirección técnica) no cambian. La base no se fía
   del cliente: la elección solo vale mientras la persona siga en el equipo de la función (`private.roadsheet_person_role`,
   la regla de los enlaces personales) y tenga nombre y teléfono; si no, la sala recibe el contacto de la compañía. Un
   `venue_contact_person_id` escrito saltándose la API (la FK no mira el equipo) no saca a nadie ajeno. El teléfono es el
   override de la fila de equipo (`crew_assignment.contact_override.phone`, ADR-023) y, si no, el de la ficha de la persona
   en el espacio (lo que el editor ve al elegir), no el de `person`, que la persona no ha compartido con el espacio (las
   filas de equipo y reparto de `get_public_roadsheet` leen `person.phone`, sin tocar; es una diferencia ya existente).
3. **La nota para quien recibe la hoja** (`performance.shared_note`, ≤ 2000). Sale en el pase en lectura de **todos** los
   enlaces, debajo de la pieza y antes de «El día», con su etiqueta mono. Se escribe en el pase, bajo «Notas», con una
   línea («Sale en todos los enlaces compartidos.»): campo simple que se guarda por PATCH al salir (no es el documento
   colaborativo de las notas). `performance.notes` sigue siendo interna y solo la lleva el rol `full`.
4. **Datos y permisos.** Migración `20261119150000_roadsheet_contact_shared_note.sql`: las dos columnas (CHECK de largo,
   FK `ON DELETE SET NULL` con su índice) y `get_public_roadsheet` con dos añadidos sobre el cuerpo vivo de
   `20261113110000` (`performance.shared_note` en todos los roles y `company_contact` `{kind, name, phone}` solo en `venue`).
   Sin políticas RLS nuevas: `performance` tiene RLS por fila y las columnas la heredan. **Pero el SELECT de
   `authenticated` sobre `performance` es por columnas** (20260720172431; la trampa de 20260829120000), de modo que la
   migración las añade al grant. El PATCH (`PerformancePatchSchema`) acepta `shared_note` (recorta; vacío = null) y
   `venue_contact_person_id` (uuid o null; 400 `not_in_team` si no es del equipo de la función, el mismo `team` de
   `/roadsheet/shares`); sin permiso nuevo (`edit:performance`). La vista previa del operador y la hoja `full` calculan el
   mismo contacto (`companyContactFor`). `GET /roadsheet/shares` dice a quién llama la sala, el contacto público y, por
   persona del equipo, solo si tiene teléfono (`has_phone`), nunca el número. Sube `CACHE_SCHEMA` a 38 (la respuesta de la
   función y la de los enlaces ganan campos).
5. **Orden de despliegue: indiferente.** El código tolera una base sin la migración: el endpoint público devuelve la hoja
   sin nota ni contacto (la RPC es jsonb y los campos faltan: null); el GET y el PATCH de la función caen a una lectura sin
   las columnas ante `42703` y responden `shared_note` y `venue_contact_person_id` a null; `GET /roadsheet/shares` ya
   tolera un fallo de lectura del equipo. Solo un PATCH que nombre las columnas falla (la función aún no existe). Lo normal:
   migración primero, luego el código; al revés, la nota y el contacto aparecen en cuanto se aplica.

**Cómo se revierte.** Revertir el commit (el editor deja de ofrecer los dos campos y la sala vuelve a llamar al técnico de la
sala) y aplicar `build/runbooks/rollback-20261119-roadsheet-contact-shared-note.sql`: restaura el cuerpo anterior de
`get_public_roadsheet` y borra las dos columnas con su índice y su grant, **perdiendo** las notas compartidas y los
contactos elegidos (el script dice cómo copiarlos antes). El código desplegado tolera la base sin ellas, así que el orden
tampoco importa al revertir. Pendiente de ADR-222: la fase 4 (limpieza de la página del operador).

## [2026-11-19] ADR-227 · «Lo que viene»: un solo ámbar por pantalla y el sitio manda (fase 1 de la revisión TDAH; enmienda ADR-211 § 3 y ADR-221 § 4)

**Contexto.** Con la hoja de ruta a 14 días (`ROADSHEET_SHARE_DAYS`), la columna de «Lo que viene» en escritorio enseñaba
siete líneas ámbar iguales, una por función: cumplía «ámbar solo para lo que vence» sobre el papel, pero en la pantalla
volvía a ser el naranja fijo que asusta. Y cada tarjeta titulaba con el tipo («función», «viaje»), que se repite, mientras
el sitio y la hora, que es lo que cambia, iban en pequeño. Encargo `revision-tdah/brief.md` (Marco, 19-11), lámina A.

**Decisión.**
1. **El sitio manda.** Cada cosa de una tarjeta titula con su sitio (o «a Donostia» en un viaje); debajo, en pequeño, la
   sigla, el tipo y la hora, o «sin hora» en gris. En el móvil y en el escritorio.
2. **Un solo ámbar.** De todas las funciones de las dos semanas, solo la que vence antes (`comingOpen`, `$lib/hoy`: la
   fecha de la prisa más cercana) lleva ámbar: borde de su tarjeta y su nombre corto («Hoja sin enviar»). Las demás
   tarjetas no dicen nada de lo que falta: fuera el punto gris de la ficha pequeña y el «N por cerrar» de la ancha.
3. **Dos líneas bajo la tira.** Una ámbar con cuándo, dónde, qué y su verbo («Pasado mañana, Donostia: compartir la hoja ·
   Compartir»), que abre el pase. Una gris con el punto discontinuo: «N funciones más con cosas por cerrar · ver», que abre
   la Agenda; sin nada urgente, «N funciones con cosas por cerrar». La cifra cuenta funciones, no cosas, y sale de todas
   las de las dos semanas, no solo de las tarjetas dibujadas, así que el móvil y el escritorio dicen lo mismo. Sin nada
   abierto no hay línea. En calma, ninguna de las dos (ADR-203 § 5).
4. **En el móvil, la tarjeta mide lo que dice:** sin la mitad vacía que dejaba la más alta de la tira.

**Pendiente.** El verbo abre el pase, no el diálogo «Compartir» directamente: eso toca `PerformanceRecord.svelte`, que
está abierto en otro hilo; queda para cuando se libere.

**Sin cambios de datos.** Sin esquema, API ni `CACHE_SCHEMA`. Textos nuevos en los cuatro idiomas; sale `desk.tile_open`.

**Cómo se revierte.** Revertir el commit.

## [2026-11-19] ADR-228 · «Volver» vuelve adonde estabas (fase 3 de ADR-223)

**Contexto.** La salida de la página completa del pase decía «Volver al planificador» y llevaba siempre al Planificador, aunque se viniera de Hoy o de un enlace.

**Decisión.** «Volver» usa el historial cuando la entrada anterior es de la app (las navegaciones por enlace de la app desde que cargó la página, `$lib/back`; el índice de `history.state` no sirve, SvelteKit lo inicia con una marca de tiempo); si no la hay (enlace directo, pestaña nueva) cae en Hoy (`/h/today`). El rótulo es «← Volver», sin nombrar sitio. Un clic con modificador (nueva pestaña) sigue yendo al enlace. El vistazo no cambia: ya se cierra sobre la lente (`closePeek`). La ficha de una fecha no tiene página completa, así que no cambia nada ahí.

**Alcance honesto.** Hoy «Volver» solo se dibuja en el estado de error o de «no existe» de la página del pase (`RecordState`); el pase cargado no lleva flecha propia (usa las migas). No he añadido una flecha nueva: si se quiere una fija en la cabecera del pase, es otra decisión de diseño.

**Sin cambios de datos.** Sin esquema, API ni `CACHE_SCHEMA`. Texto `perf.back_planner` sustituido por `perf.back` en los cuatro idiomas.

## [2026-11-19] ADR-229 · Lo vacío no se dibuja, y nombres claros (fase 3 de la revisión TDAH; enmienda ADR-208 y ADR-202 § 7)

Encargo `revision-tdah/brief.md`, fase 3 (Marco, 19-11).

1. **Una cifra a cero no se dice.** En el Mes, «0 confirmadas» y «0 opciones» desaparecen; la cifra que no se sabe aún
   sigue con su guion.
2. **El Tablero pliega los carriles sin nada.** Un carril sin ninguna fecha ni ausencia (`silence: 'dash'`) no se dibuja;
   al pie, una línea «N sin fechas» los abre y «Plegar N sin fechas» los cierra. Un espacio o proyecto abierto que se
   queda sin carriles tampoco se dibuja. Un grupo cerrado no cambia: su tapa ya los cuenta. El contador de carriles de la
   barra sigue contándolos todos.
3. **«Te espera» sin pastillas cuando no hacen falta** (`waitingDrawsPills`, `$lib/hoy`): con tres cosas o menos y todas
   dibujadas como filas, las pastillas repetían lo mismo; solo filas. Con las filas plegadas (calma, día de función) o con
   cuatro o más, las pastillas siguen. En Hoy, el título, las palabras, la última frase y el contexto de una fila de
   conversación van enteros en dos líneas antes del «…» (la lista de Conversaciones no cambia).
4. **Calma con su nombre** (enmienda ADR-208): el botón dice «Calma», con el radio de los botones, y se rellena al
   activarse. Su comportamiento no cambia.
5. **«Ir a hoy».** El botón del Planificador que salta a hoy dice «Ir a hoy» (`planner.now`), para que no haya dos «Hoy».
6. **«Siguiente» del Día era un error.** Leía la ventana de decisiones (`decisionsPerfQuery`), que solo filtra por los
   contenedores del ámbito, sin el filtro de persona ni la línea: el 19-11 nombraba Zaragoza (20) y Santander (21), dos
   funciones de Gota que el Mes y Hoy dejan fuera. Ahora pasa el mismo filtro que el papel (`perfInScope` y `keepsRow`).

**Sin cambios de datos.** Sin esquema, API ni `CACHE_SCHEMA`. Textos en los cuatro idiomas.

**Cómo se revierte.** Revertir el commit.

## [2026-11-19] ADR-233 · El Día enseña, el pase escribe (fase 4 de ADR-223; enmienda ADR-090 P3 «las horas se escriben en el día»)

**Contexto.** Las horas de una función o de un ensayo se escribían en dos sitios: bajo la tira del Día (`RunningOrder`) y en el pase. Con la regla «tocas una cosa, se abre su pase» (ADR-223) el Día pasa a enseñar y el pase a escribir.

**Decisión.** Bajo la tira del Día, cada función y cada fecha con orden o con tramos se dibuja como una pieza corta (`DayPiece`, 23,75 rem (380 px, `--pass-width`) y no se estira, como Hoy y el pase): qué es, su hora, dónde, y debajo sus paradas en lectura. Tocar la pieza abre su pase (vistazo). `RunningOrder` y `TravelStages` ganan `readonly` y el Día los monta así; se editan en el pase (y, para un viaje, en su ficha). Se quedan en el Día las notas, las ausencias y los choques: son del día, no de una cosa. Enmienda ADR-090 P3: las horas se escriben en el pase; el Día las enseña. Con un solo show el Día y el pase se parecen; no se redirige.

**«Editar» sale de la cabecera de la ficha de fechas** (ensayos, viajes), como pidió Marco el 19-11. No se pierde nada: los lápices de la fecha y del lugar del pase abren el mismo diálogo (título, tipo, serie, borrar).

**El dibujo.** La pieza sigue la lámina C de la revisión TDAH («Día, propuesta», aprobada por Marco): oscura como la de Hoy, con el monograma del proyecto y qué es («Ensayo?» si es opción), el nombre y la hora (o «sin hora»), la línea de abajo, las paradas en lectura y dos botones a `--radius`: «Poner hora» (solo sin hora) y «Abrir», los dos al pase. No está hecho aquí lo que esa lámina pide para días con muchas cosas (líneas agrupadas y filtros: fase 8 de la revisión TDAH) ni «+ Nota del día · + Fecha» ni «También hoy / Después».

**Sin cambios de datos.** Sin esquema, API ni `CACHE_SCHEMA`. E2E tocados: `date-edit.spec.ts` y `peek.spec.ts` (el lápiz de la fecha sustituye a «Edit»).

**Cómo se revierte.** Revertir el commit.

## [2026-11-20] ADR-230 · La vista previa por rol vive en «Compartir» y la página de la hoja redirige al pase (fase 4 de ADR-222)
Cuarta fase de «el pase es la hoja de ruta». Marco decidió (20-11) que la vista previa por rol deje de ser una página
del operador y viva dentro de «Compartir», en el pase.

**Contexto.** Tras ADR-224 la página `/h/<espacio>/performance/<slug>/roadsheet` solo hacía tres cosas: las pastillas
«Ver como», el pase en lectura para ese rol y la lista de enlaces (que ya estaba también en «Compartir»). Un editor
tenía dos sitios para compartir; quien no puede editar tenía un enlace plano a esa página.

**Decisión.**
1. **`RoadsheetPreview`** (`components/record/`): el selector «Ver como» (el `Segmented` de la app, no pastillas) y el
   `PassSheet` del rol elegido. Misma consulta que la página (`['roadsheet', { ws, slug, role }]`, mismo endpoint,
   `keepPreviousData`, el estado de carga y el reintento de `RecordState`). El servidor sigue cortando por rol: cambiar de
   rol vuelve a pedir; el navegador nunca guarda secciones ocultas.
2. **En «Compartir».** Un editor ve los enlaces y, debajo, una fila «Ver como» con los cuatro roles; elegir uno pone la
   vista previa en lugar de los enlaces, con «‹ Enlaces» para volver. Con vista previa el diálogo pasa de tamaño `s` a
   `m`. Quien no puede editar abre el mismo diálogo pero solo ve la vista previa (gestionar enlaces le daría 403): el
   bloque del diálogo ya no depende de `canEdit`, solo la lista de enlaces. Los dos enlaces planos que había para ellos
   (el verbo de «Falta» y el acto «Hoja» del pase) son ahora el botón que abre el diálogo.
3. **Por la dirección.** `/h/<espacio>/performance/<slug>?share=1` abre «Compartir» al cargar el pase (se lee una vez
   cuando la función está cargada, como `#board`; el parámetro se queda). Un enlace con `share` no abre el vistazo
   (`peekFromLink`): va a la página.
4. **La página antigua redirige.** `/roadsheet` pasa a 301 hacia el pase con `?share=1`: en una carga completa, en
   `hooks.server.ts` (la app no renderiza en servidor bajo `/h`, como `/h/desk`); dentro de la app, en el `+page.ts` de
   la ruta. `RoadsheetsModule` enlaza ya al pase con `?share=1`.
5. **Se borra** el código y los estilos de la página, incluidos sus estilos de impresión: la vista previa en el diálogo no
   se imprime; el enlace público sigue imprimiéndose como antes. Claves de texto retiradas (cuatro idiomas):
   `roadsheet.open`, `roadsheet.back`, `roadsheet.back@music`, `roadsheet.public_links`, `roadsheet.public_links_hint`,
   `ahora.sheet`, `pass.share_open_sheet`; nueva `pass.share_back`.

**Lo que no cambia.** Sin esquema, API, permisos ni migración. `CACHE_SCHEMA` se queda: la clave de consulta y la
respuesta son las mismas. El enlace público y sus roles, ni tocados. `Segmented` gana un `optionTestid` opcional.

**Pruebas.** `roadsheet-share.spec.ts` comprueba «Ver como» → vista previa → «‹ Enlaces» y que la página antigua cae en
el pase con el diálogo abierto; `ahora.spec.ts` sigue exigiendo que Hoy no lleve enlace a la hoja. E2E no corrido aquí.

**Cómo se revierte.** Revertir el commit: la página vuelve con su código, las claves y los enlaces planos; el hook
y el `+page.ts` de redirección se van con él.

## [2026-11-19] ADR-231 · Menos marco en el móvil (fase 4 de la revisión TDAH; enmienda ADR-096 y ADR-202 § 12)

Encargo `revision-tdah/brief.md`, fase 4 (Marco, 19-11). En el teléfono el marco se comía la pantalla antes de la
primera cosa útil.

1. **El buscador es un icono cuando no hay ámbito** (enmienda ADR-202 § 12). Sin nada acotado, el campo de la barra
   superior se queda en la lupa dentro de un círculo, entre la hora y tú, y la barra baja a una sola fila. Abre la misma
   paleta y su nombre accesible sigue siendo «Buscar en todo». Con ámbito vuelve a ser el campo: la etiqueta es lo que
   dice el ámbito. Desde 48 rem no cambia nada.
2. **La línea de estado del Planificador solo cuando pide algo.** En el teléfono, si no hay nada que decidir ni choques,
   la línea no se dibuja (igual en las tres vistas, así la barra de vistas no se mueve entre ellas).
3. **El Tablero sale del teléfono** (respuesta de Marco, 19-11). En el teléfono la barra ofrece Agenda y Mes; una
   dirección con `view=board` abre la Agenda (`boardOffPhone`, `$lib/planner`). Lo guardado no se toca: en el escritorio
   el Tablero sigue donde estaba.
4. **El Mes abre en la semana de hoy.** En el teléfono, al abrir el mes de hoy, la página baja hasta la fila de esta
   semana (una vez, sin animación); las semanas pasadas quedan arriba.
5. **Hoy sin el pulso en el carril** (enmienda ADR-096). Hoy ya es el pulso; el del carril izquierdo repetía lo mismo al
   lado. En las otras lentes sigue.

**Sin cambios de datos.** Sin esquema, API, textos nuevos ni `CACHE_SCHEMA`. No toca el service worker.

**Cómo se revierte.** Revertir el commit.

## [2026-11-20] ADR-232 · «Ahora no» y «Antiguo» en «Te espera» (fase 5 de la revisión TDAH; enmienda ADR-202 § 7)

Encargo `revision-tdah/brief.md`, fase 5 (Marco, 19-11). Una lista que solo crece riñe; una persona con TDAH necesita
poder decir «hoy no» sin borrar nada.

1. **«Ahora no».** Cada fila de «Te espera» lleva «ahora no» (con el ratón sale al pasar por la fila; en el teléfono
   está siempre, pequeño, bajo la fecha). Abre tres plazos: hasta mañana, tres días, una semana. La fila se va de la
   cabeza del bloque, de las pastillas, de la cuenta y de «Ver todo por días», y vuelve sola el día elegido.
2. **Es de quien aparta.** No se toca la conversación, la tarea ni la factura: para el resto del equipo la fila sigue
   donde estaba. Por eso no se reutiliza el «no esta vez» de Conversaciones (`not_now_until`), que cierra la relación
   para todo el espacio. Dato nuevo: `desk_set_aside` (una fila por persona, `{ id de la fila: día en que vuelve }`),
   solo legible por su dueño y escrita solo por `set_aside_desk_item`. Migración `20261120030000_desk_set_aside`,
   rollback `build/runbooks/rollback-20261120-desk-set-aside.sql`, RLS en `tests/rls/desk-set-aside.test.ts`.
3. **«Apartado · N»** al pie, plegado: cada fila dice cuándo vuelve y tiene «Traer ya». Al apartar, el aviso trae
   «Deshacer».
4. **«Antiguo · N».** Lo que lleva más de un mes esperando (su día, antes de hoy menos 30) baja a un pliegue al pie y
   sale de la cuenta y de las «vencidas» de la cabecera. Abierto, son las filas de siempre.
5. Los dos pliegues no se dibujan en calma ni en día de función (cuando el bloque no dibuja filas).

**Sin la tabla, la página es la de antes**: la lectura falla en silencio, no hay nada apartado y no se ofrece «ahora no»; así el código puede
llegar a producción antes que la migración. No cambia lo que guarda la caché (`CACHE_SCHEMA` igual: lo apartado se lee
aparte, como lo visto de la ayuda). No toca el service worker.

**Queda para la fase 5b**: lo que falta de la lista de preparación, agrupado por tarea, como fila de «Te espera».

**Cómo se revierte.** Revertir el commit; si la migración se aplicó, el rollback de arriba.

## [2026-11-20] ADR-234 · La pieza es tu día (fase 6 de la revisión TDAH; enmienda ADR-202 § 3 y § 7)

Encargo `revision-tdah/brief.md`, fase 6, lámina D (columnas 1 y 2). Una sola Hoy para todos: lo que cambia es lo que tu
día tiene para ti, no quién eres.

1. **Tu hora.** Si la lista de quién va te nombra (tu «voy», o el reparto cuando el dato llega), la hora grande es la
   primera parada del día de esa función, la misma para todos los que van (Marco, 19-11: «la primera parada del día»).
   La cabecera dice «Estás a las», el titular es esa parada («Montaje») y debajo, dónde y cuánto falta. Solo mientras la
   pieza está en la función y esa parada no ha llegado: un tren antes sigue siendo el titular, y con varias funciones
   el titular es el día (ADR-207). Pura en `yourStop` (`$lib/hoy`).
2. **«estás a las 16h»** en las fichas de «Lo que viene» y en la línea «Lo siguiente» de la pieza hueca, en vez de la
   hora de la función, cuando la lista te nombra.
3. **«Mañana · …» dentro de la pieza** cuando ya no queda nada de hoy por delante o lo de hoy no tiene horas: «Mañana ·
   sales a las 10h hacia Getxo» si mañana empieza con un viaje, si no qué es, dónde y a qué hora.
4. **Sin nada hoy, una pieza más pequeña** (enmienda ADR-202 § 3, «hoy es siempre la pieza grande»): sigue en su sitio
   y hueca, pero el titular baja de tamaño para que mande lo que espera.
5. **En día de función, «Te espera» es una línea** (enmienda ADR-202 § 7): «Te espera · 4 · ver». «ver» la abre con las
   tres filas de un día normal. En calma no cambia (sigue sin filas).

**Sin cambios de datos.** Sin esquema, API ni `CACHE_SCHEMA` (`/api/me` ya estaba en la caché de la sesión). Textos en
los cuatro idiomas. Arregla también `desk.spec` («See all»), que no se había actualizado con ADR-229.

**Cómo se revierte.** Revertir el commit.

## [2026-11-20] ADR-235 · «Te han convocado: Voy / No puedo» (fase 7 de la revisión TDAH; enmienda ADR-202 § 7)

Encargo `revision-tdah/brief.md`, fase 7.

1. **Una fila en «Te espera».** Si la lista de quién va de una función de los próximos catorce días te nombra y no has
   dicho ni «voy» ni «no puedo», «Te espera» tiene hoy una fila «contestar · Girona · vie 24 jul, 20h30», con «Te han
   convocado» y la compañía debajo. Dos botones en la fila: «Voy» y «No puedo». Contestar la cierra; el nombre abre la
   función. Pura en `buildDeskFeed` (`convocations`, `$lib/desk-feed`); qué funciones, en la página de Hoy.
2. **El mismo camino de siempre.** Contestar es `setCommitment` (`$lib/commitments`, el «voy» de ADR-147/151), con la
   palabra propia que esa RPC ya permite. Sin escritura nueva, sin RLS nueva.
3. **Solo funciones.** Las fechas (viajes, ensayos) aún no tienen lista de quién va en el feed; cuando la tengan, entran
   por el mismo `convocations`.

**Queda para después.** «Añadir a mi calendario» y «Días que no puedo» a un sitio visible del Planificador: tocan la
página del Planificador, que comparte ficheros con otros hilos; van en un PR aparte.

**Sin cambios de datos.** Sin esquema, API ni `CACHE_SCHEMA`. Textos en los cuatro idiomas.

**Cómo se revierte.** Revertir el commit.

## [2026-11-20] ADR-236 · Agenda: «N por cerrar» y un solo ámbar (fase 2 de la revisión TDAH; enmienda ADR-211 § 3)

Encargo `revision-tdah/brief.md`, fase 2, lámina C.

1. **«N por cerrar» en gris.** Cada función de la Agenda que tiene cosas abiertas en sus dos semanas dice «3 por cerrar»
   con el punto discontinuo, en vez de la lista («sin trato · hoja sin compartir»). La lista entera sigue en su pase.
2. **Un solo ámbar.** De todas las funciones que dibuja la Agenda, solo la primera cosa que vence se nombra, en ámbar y
   con cuándo: «HOJA SIN COMPARTIR · EN 3 DÍAS», y «+2 más» en gris si esa función tiene más. Es la regla de ADR-227
   para Hoy, aplicada a la Agenda. Pura en `$lib/agenda-missing`.
3. **Sin «＋» bajo cada día en el móvil.** Queda el «+ fecha» de arriba. En el escritorio, el «＋» de la nota sigue
   apareciendo al pasar por el día.
4. «Sin hora» sigue en la columna de la hora, como antes.

**Sin cambios de datos.** Sin esquema, API ni `CACHE_SCHEMA`. Textos en los cuatro idiomas. `planner-agenda.spec`
comprueba que hay un solo ámbar y que en el móvil no hay «＋».

**Cómo se revierte.** Revertir el commit.

## [2026-11-20] ADR-237 · Muchas cosas en un día: hasta tres enteras, desde la cuarta líneas (fase 8 de la revisión TDAH; amplía ADR-207)

Encargo `revision-tdah/brief.md`, fase 8, lámina D, columnas 3 y 4. El corte está en tres (Marco, 19-11:
«quiero coger tu recomendación en todo»). `DRAWN_WHOLE = 3` en `$lib/hoy`, el mismo número en Hoy y en el Día.

1. **Hoy.** Con más de tres funciones hoy, la pieza cuenta el día: «15 funciones», de la primera a la última hora, y
   debajo «3 en marcha · 9 ciudades». Dentro de la pieza, «Lo que queda de hoy · N» en líneas: lo que ya pasó se va,
   y «ver las 15» abre el Día. Amplía el modo de varias funciones de ADR-207 (`manyDay`), no lo duplica.
2. **«Lo que viene».** Una tarjeta de un día con más de tres cosas dice «15 funciones · 9 ciudades» en vez de dos y
   «+13», y abre el Día.
3. **El Día.** Con más de tres funciones, las piezas con su orden del día dejan paso a líneas agrupadas en mañana
   (antes de las 14h), tarde (antes de las 20h), noche y sin hora, con tres filtros: Todas, Te necesitan y Voy yo.
   «Te necesitan» es una opción por confirmar o algo por cerrar en sus dos semanas (la regla de ADR-211). «Voy yo» es
   la lista de quién va o tu «voy». Lo hecho (empezó hace más de dos horas) queda atenuado. Una línea abre su pase.
   Pura en `$lib/day-lines`.

**Queda para después.** Que la pieza nombre solo las funciones que te necesitan («alguien llega tarde», «3 nuevos» del
tablón): Hoy no lee todavía esas señales por función. Mientras tanto, lo que queda de hoy va completo, en líneas.

**Sin cambios de datos.** Sin esquema, API ni `CACHE_SCHEMA`. Textos en los cuatro idiomas.

**Cómo se revierte.** Revertir el commit.

## [2026-11-20] ADR-238 · «Te espera» no se pliega fuera de Calma, y en el teléfono respira (enmienda ADR-234 § 5 y ADR-203 § 9)

Marco, 20-11: «Cuando no está en modo calma, está el waiting for you, que lo podemos plegar y desplegar, creo que no
hace falta porque para eso tenemos el modo calma, para no enseñarlo. Y después mírate el formato teléfono […] queda
demasiado estrecho».

1. **Sin pliegue.** En día de función, «Te espera» ya no es la línea «Te espera · 4 · ver» (ADR-234 § 5) ni solo sus
   pastillas (ADR-203 § 9): dibuja sus filas como un día normal. Lo único que lo esconde es Calma. `waitingRowCount`
   pierde `gig`. Los pliegues «Apartado» y «Antiguo» (ADR-232) siguen: son lo que tú apartaste, no el bloque.
2. **En el teléfono, el nombre a todo lo ancho.** La fila es el verbo a la izquierda y, a su lado, el nombre entero;
   debajo, el contexto, el cuándo y los botones. Antes el cuándo era una tercera columna y el nombre se partía en tres
   líneas estrechas.
3. **Las pastillas en el teléfono son palabras en una línea** («1 reply · 1 task»), no cuatro baldosas de un cuarto de
   ancho: una sola pastilla era una cajita con «1» encima de «reply».

**Sin cambios de datos.** Sin esquema, API ni `CACHE_SCHEMA`.

**Cómo se revierte.** Revertir el commit.

## [2026-11-20] ADR-239 · La línea de estado del Planificador vuelve al teléfono (enmienda ADR-231 § 2)

ADR-231 quitó en el teléfono la línea de estado cuando no había nada que decidir ni choques. Pero cada dibujo lee su
propia ventana (la Agenda y el Tablero, la suya larga; el Mes, su mes), así que la Agenda podía tener un choque que el
Mes no veía: la línea salía en una y no en la otra, y la barra de vistas saltaba de 193 a 86 px al cambiar
(`planner-month.spec`, 390 px, contra producción el 20-11). La regla de la casa es que esa barra no se mueve nunca.

**Decisión.** En el teléfono la línea se dibuja siempre, como en el escritorio: una sola línea que se desliza, con lo
que pide algo primero. Cuesta una línea cuando no hay nada que pedir; a cambio, la barra no salta.

**Cómo se revierte.** Revertir el commit (vuelve el salto).

## [2026-11-20] ADR-240 · La sincronización con Google y Apple Calendar entra, cada persona con su cuenta (decisión de producto; sin código)

Marco, 20-11: «Apuntan en el roadmap la sincronización de Google y Apple Calendar. Estoy seguro que va a entrar.» Su
idea de la mañana: que los eventos se sincronicen con la cuenta de usuario que dedique cada uno, es decir, cada usuario
conecta su propia cuenta.

**Contexto.** La investigación (`research/product/16-integration-ecosystem.md` §2, §10) ya pone Google Calendar API v3 con
OAuth como integración de la fase 1 y Apple Calendar por suscripción `.ics`; `_decisions.md` (precios) dice que Google
Calendar sync va incluido en STANDARD. Lo que existe hoy es `calendar_share` (ADR-054): un feed `.ics` de solo lectura
**por espacio**, con token en claro (ADR-047) y sin caducidad. No refleja «lo mío» de una persona que trabaja en varios
espacios, ni escribe en Google.

**Decisión.**
1. **Entra en el roadmap** como tarea abierta en `_tasks.md` (Producto — después). Aún sin fase, orden ni estimación.
2. **El destinatario es la persona, no el espacio.** Cada usuario conecta su propia cuenta (Google) o se suscribe a su
   propio `.ics` (Apple u otro cliente) y recibe lo que le toca en todos sus espacios. El feed por espacio de ADR-054 se
   queda para compartir hacia fuera; no se sustituye.
3. **Google = escribir en su calendario** (API v3, OAuth, alcance mínimo); **Apple = `.ics` de suscripción por usuario**
   (solo lectura, token revocable y con caducidad). CalDAV de escritura y Outlook, fuera por ahora (la investigación
   pone Outlook en la fase 2).
4. **Lo que sale a un calendario externo** sigue la regla de ADR-054: nunca tarifas, notas ni datos de personas.
5. **Pendiente de decidir antes de construir:** las cinco preguntas de la tarea (consentimiento de Google, alcance,
   destinatario por función, plan que lo incluye, seguridad y desconexión).

**Sin cambios de código ni de datos.** Solo documentación. Sin esquema, API ni `CACHE_SCHEMA`.

**Cómo se revierte.** Revertir el commit.

## [2026-11-22] ADR-241 · Sincronización con Apple Calendar y Google Calendar (enmienda ADR-240 § 3)

Marco, 22-11 («Sí a todo» sobre el plan «Sincronización con Apple Calendar y Google Calendar»).

**Contexto.** ADR-240 dejó fuera el CalDAV de escritura y las cinco preguntas de alcance abiertas. Tras el diseño de
protocolo y modelo de eventos, Marco valida el plan entero en seis fases en serie (0 a 5): Hour manda sobre un
calendario propio «Hour» en la cuenta de la persona y lee ocupado del resto de sus calendarios; los cambios manuales
sobre fechas de Hour vuelven como propuesta en «Te espera», nunca por edición directa.

**Decisión (enmienda ADR-240 § 3 y cierra sus cinco preguntas salvo el plan de precios).**
1. **Apple entra con CalDAV de escritura** (Fase 2, tras probarlo en Fase 0 desde `workerd` contra iCloud), con
   contraseña de app cifrada en reposo (AES-256-GCM con clave propia en Wrangler, nunca en navegador ni logs). El
   `.ics` personal cruzando espacios se queda como Fase 1 y como salida sin credenciales (también para Outlook).
2. **Regla de conflicto única:** en el calendario «Hour» gana Hour (reemplaza cambios y repone borrados); en los otros
   calendarios de la persona, Hour solo lee ocupado (sin títulos ni lugares, Fase 3). Los cambios sobre fechas de Hour
   (ensayos, viajes; nunca funciones) aparecen como propuesta «Aplicar · Descartar» en «Te espera» (Fase 4).
3. **Qué sale en Fase 1 y posteriores:**
   - Funciones confirmadas y opciones (`hold`, `hold_1..3`), más funciones en las que la persona está convocada sin
     contestar («· por contestar», ADR-235), como `TENTATIVE`. Las canceladas y aquellas con «no puedo» (`not_going`)
     salen fuera.
   - Bloque de función: jornada entera (de la primera hora de la escaleta a la última, con la hora de función en el
     título cuando la jornada empieza antes).
   - Viajes: un evento por viaje de la primera salida a la última llegada, con tramos en la descripción. Días libres:
     día entero con `TRANSP:TRANSPARENT`.
   - Avisos (`VALARM`): ninguno por defecto; elección única («la víspera» o «2 h antes»).
   - Alcance por espacio: sigue `membership.view_scope` (ADR-151: «Lo mío» o «Todo»), con tercera opción «Nada»
     (`membership.calendar_scope`).
   - Seguridad (ADR-054): nunca dinero, notas internas, localizadores ni datos de otras personas.
4. **Google (Fase 5):** Calendar API v3 con OAuth separado del de Buzones (`calendar.app.created` + freebusy +
   `calendarlist.readonly`), `watch` + `syncToken` y pasada periódica de respaldo en los dos crons existentes.
5. **Fase 0 y Fase 1 en este corte:** sonda local `workerd` (`scripts/caldav-probe/`) y «Mi calendario» personal por
   suscripción `.ics` (migración `20261122100000_personal_calendar_feed.sql` pendiente de gate § 34, motor puro
   compartido `$lib/calendar-events.ts`, rutas `/api/me/calendar-feed`, `/api/me/calendar-scope` y
   `/api/public/my-calendar/[token]`, y `Ajustes › Calendario`). Sube `CACHE_SCHEMA` a 39 por `calendar_scope` en
   `/api/workspaces`.

**Cómo se revierte.** Revertir el commit; la migración `20261122100000` es aditiva y lleva rollback en cabecera.

## [2026-11-22] ADR-242 · El viaje se ata a su bolo (Fase 1: esquema, guarda y lectura de viajes por función)

Marco, 22-11 («Todo lo que tú recomiendas», sobre el encargo «el viaje se ata a su bolo» y las cuatro recomendaciones
validadas tras contrastarlo con `main`).

**Contexto.** Hasta ahora un viaje (`date` con `kind = 'travel_day'`) no guardaba a qué bolo sirve: `tripsOfPerformance`
(`apps/web/src/lib/roadsheet.ts`), `PerformanceRecord.svelte` y `get_public_roadsheet` adivinaban los viajes de la misma
obra que tocaban el día de la función o la víspera (ADR-166 § 2, ADR-213 § 1), dejando fuera la ida de dos días antes y
la vuelta del día siguiente. `date.performance_id` existe, pero atar al bolo (y no a la función) refleja el trato entero
cuando un bolo tiene varias funciones (p. ej. sábado y domingo con una sola ida y una sola vuelta). Además,
`performance.bolo_id` queda fuera del `GRANT SELECT` de `performance` por ser dato de dinero (`read:money`), y
`get_public_roadsheet` ya servía `travel` desde `20261102150000` con la regla vieja.

**Decisión (Fase 1 de 3; fases 2 y 3 en serie después del apply).**
1. **Esquema en `public.date`:** columna `bolo_id uuid NULL REFERENCES public.bolo(id) ON DELETE SET NULL`, `CHECK`
   `date_bolo_travel_only` (`bolo_id IS NULL OR kind = 'travel_day'`) e índice parcial `date_bolo_idx`
   (`deleted_at IS NULL AND bolo_id IS NOT NULL`). `date.performance_id` se mantiene sin borrar.
2. **Guarda en Postgres + permiso de escritura:** trigger `date_guard_bolo` (`private.guard_date_bolo_same_project`,
   `BEFORE INSERT OR UPDATE OF bolo_id, project_id`) y comprobación espejo en `create_date` y `PATCH /api/dates/[id]`.
   Atar un viaje a un bolo exige que el bolo esté vivo, pertenezca al mismo proyecto y que quien escribe tenga
   `read:money` (quien no ve el bolo no puede atar a él). Un único `42501` colapsa inexistente, ajeno y sin permiso
   (sin oráculo). En `PATCH /api/dates/[id]`, sacar `kind` de `travel_day` limpia `bolo_id = null`.
3. **`create_date` y `delete_bolo`:** `create_date` añade `p_bolo_id uuid DEFAULT NULL` al final de la firma (DROP por
   nombre consultando `pg_proc` para no dejar sobrecargas; compatible con el Worker desplegado). `delete_bolo` desata
   `public.date.bolo_id = NULL` antes del borrado blando.
4. **Relleno mínimo:** los viajes vivos con `performance_id` cuya función viva apunta a un bolo vivo del mismo proyecto
   copian ese `bolo_id`. Nada más se rellena ni se adivina (ADR-147).
5. **Una sola regla compartida de lectura (`private.performance_trips_jsonb`):** viajes de una función = atados a su
   bolo U atados a su línea sin bolo U (solo si no hay ninguno atado) sugeridos por día y víspera con `bolo_id IS NULL`
   (nunca roba un viaje atado a otro bolo).
   - `public.trips_for_performance(uuid)`: RPC `STABLE SECURITY DEFINER` para Fase 2 (pase y hoja interna). Cruza
     `performance.bolo_id` dentro de Postgres sin abrir `read:money` ni exponer `bolo_id`: con `read:performance`
     devuelve la unión completa; para invitados de bolo por cadena, solo los atados a su bolo; sin acceso, `[]`.
   - `public.get_public_roadsheet(text)`: actualizada con `CREATE OR REPLACE` en esta misma migración a la misma regla,
     solo para `performer` y `tech_manager`, sin `travel_stage.notes` y nunca para `venue`.
6. **Contratos del Worker en Fase 1:** `DateCreateSchema` y `DatePatchSchema` aceptan `bolo_id`; `DATE_SELECT` y
   `CACHE_SCHEMA` (40) no cambian hasta la Fase 2.

**Puerta § 34.** Destructiva solo por el `DROP` de `create_date` al cambiar de firma. Requiere backup, staging, plan y
apply por `production-migrate.yml` con OK expreso de Marco.

**Cómo se revierte.** En base: `build/runbooks/rollback-20261122-date-bolo-link.sql` (probado en local ida y vuelta).
En código: revertir el commit.

## [2026-11-23] ADR-243 · El viaje se ata a su bolo (Fase 2: lectura en el pase y en la hoja de ruta)

Marco, 22-11 (opción recomendada para la línea corta sobre las paradas y «Hazlo todo»).

**Contexto.** Con la Fase 1 (ADR-242) aplicada en producción (`20261122140000_date_bolo_link.sql`), la base ya expone
`date.bolo_id`, `public.trips_for_performance(uuid)` y la hoja pública actualizada. Faltaba que el pase de la función,
la hoja interna y el feed de fechas leyeran esos enlaces.

**Decisión (Fase 2 de 3).**
1. **`DATE_SELECT` y `CACHE_SCHEMA`:** `DATE_SELECT` (`apps/web/src/lib/server/date-select.ts`) añade `bolo_id`; sube
   `CACHE_SCHEMA` de 40 a 41 (ADR-158) en el mismo commit. `invalidateDateFeeds` invalida también `['performance-trips']`.
2. **Lectura unificada por función (`GET /api/performances/:key/trips` y hoja interna):** tanto el pase
   (`PerformanceRecord.svelte`) como `GET /api/performances/:key/roadsheet` llaman a `trips_for_performance` en
   Postgres. Así todo el equipo con `read:performance` (y los invitados de bolo para los viajes atados al bolo) ve los
   viajes del bolo y de la línea sin necesitar `read:money` y con la misma regla exacta que la hoja pública.
3. **`tripsOfPerformance` sigue pura** (`apps/web/src/lib/roadsheet.ts`): acepta `{ boloId, lineId }` opcionales y
   aplica la misma unión (bolo U línea sin bolo, y solo si no hay ninguno atado, día y víspera sobre viajes sin bolo
   marcados como `link_source = 'suggested'`).
4. **Viajes de otros días en el pase y en la hoja:**
   - En `pass-stops` siguen solo las salidas y llegadas del propio día de la función (`tripStops`).
   - Los viajes de otros días (ida de dos días antes, vuelta al día siguiente, o viajes sin tramos horarios) salen en
     una línea corta encima de las paradas (`otherDayTrips`, formato «Ida · jue 3 dic · Barcelona → Bilbao», abre el
     viaje en el vistazo), sin naranja ni contadores.
   - En `PassSheet.svelte` (hoja interna y pública), un tramo cuya salida cae en otro día muestra el día corto junto a
     la hora.

**Sin migración ni cambios de esquema.**

**Cómo se revierte.** Revertir el commit (la caché del dispositivo se invalida al bajar o subir `CACHE_SCHEMA`).

## [2026-11-23] ADR-244 · Los viajes de la gira salen solo en las funciones vecinas (enmienda ADR-242 § 5)

Revisión del 23-11 sobre ADR-242 y ADR-243, con el «sí» de Marco al arreglo.

**Contexto.** Con ADR-242, un viaje con `line_id` y sin `bolo_id` salía en **todas** las funciones de su línea, y con
uno solo se apagaba la sugerencia por día y víspera. En producción había 23 viajes así; en «Gira de otoño 2027», 12
viajes (de febrero a mayo) aparecían en cada una de sus 36 funciones. `date.line_id` era el marco del viaje
(ADR-072 § 3), no «sirve a todas las funciones».

**Decisión.**
1. Un viaje de línea sin bolo es de una función si cae entre la función anterior y la siguiente de la misma línea
   (días distintos del suyo; vivas y no canceladas) y no está más cerca de la vecina que de ella. Antes de la primera,
   de la primera; después de la última, de la última; entre dos, de la más cercana; a igual distancia, de las dos.
2. Solo un viaje atado al **bolo** apaga la sugerencia. Los viajes de la misma línea no se sugieren: los decide la
   ventana.
3. Cambia solo `private.performance_trips_jsonb` (migración `20261123100000_line_trips_window.sql`, misma firma), así
   que el pase, la hoja interna y la pública cambian a la vez. `tripsOfPerformance` la refleja con `linePrevDay` y
   `lineNextDay`.

Comprobado contra los datos de producción con una copia temporal de la función (solo lectura): en «Gira de otoño
2027» cada función pasa de 12 viajes a 0-2 (el de la víspera); en «Gira 2026-27» la ida de diciembre queda en la
función de diciembre y los viajes de febrero en la de febrero.

**Puerta § 34.** No destructiva (sin DROP, sin cambio de firma ni de datos): backup, plan y apply por
`production-migrate.yml` con OK de Marco. Test RLS `tests/rls/line-trips-window.test.ts`.

**Cómo se revierte.** `build/runbooks/rollback-20261123-line-trips-window.sql` (vuelve la función de `20261122140000`).

## [2026-11-23] ADR-245 · Atar el viaje a su bolo desde el pase (Fase 3 de «el viaje se ata a su bolo»)

Marco, 23-11 («Sí, por favor»), sobre el encargo `/mnt/project-files/viaje-bolo/brief.md` § Fase 3.

**Decisión.**
1. **En el pase de un viaje** (`DateRecord`), una línea «Del bolo» para quien lee los bolos del proyecto
   (`read:money`; sin filas, la ficha calla). Si el viaje no está atado y Hour encuentra su bolo, lo nombra con
   «Es de este bolo» (un toque); siempre hay un menú para elegir otro o dejarlo «Sin bolo».
2. **La sugerencia** (`suggestBoloForTrip`, `$lib/bolo-pick`, pura): una ida mira la primera función del bolo (el día
   del viaje o hasta 3 días después); una vuelta, la última (hasta 3 días antes); sin dirección, cualquiera de las dos
   a ±3 días, y un viaje en medio del bolo es suyo. Gana la más cercana; un empate o un bolo cancelado no sugiere
   nada. Nunca ata sola (ADR-147).
3. **En el pase de una función** con bolo, para quien lo lee y edita la función: cada viaje sugerido (también los del
   mismo día, que siguen en las paradas) lleva «Es de este bolo»; y «Añadir ida» / «Añadir vuelta» mientras el bolo no
   tenga una. Crean un viaje de día entero, provisional, ya atado al bolo y a la línea de la función, la víspera (ida,
   con la ciudad de la sala como destino) o el día siguiente (vuelta, como origen), y abren su pase para poner tramos
   y horas.
4. Sin esquema ni API nuevos (`POST /api/dates` y `PATCH /api/dates/:id` ya aceptan `bolo_id`); `CACHE_SCHEMA` no
   cambia. La ficha de función sigue sin elegir función para un viaje (`date.performance_id` queda como estaba).

**Cómo se revierte.** Revertir el commit.

## [2026-11-23] ADR-246 · El bolo del viaje al crearlo y al editarlo, e ida / vuelta desde la ficha del bolo (cierra ADR-245)

Marco, 23-11 («sí a todo»): portar lo que quedaba de la rama `claude/travel-bolo-write`, una versión anterior y
paralela de ADR-245, encima de main.

**Decisión.**
1. **Alta (`CreateEventDialog`, `quick-add.ts`):** un `travel_day` lleva el selector «De qué bolo» en lugar de «Unir a
   una función». Nunca adivina: solo propone el bolo que llega de la puerta (`presetBoloId`). Se envía `bolo_id`.
2. **Edición (`EditDateDialog`):** el mismo selector para `travel_day`, solo si se leen los bolos del proyecto. El
   PATCH lleva `bolo_id` solo si cambió (`boloPatch`), así que quien no lee dinero nunca toca el enlace.
3. **Ficha del bolo (`BoloRecord`):** «Añadir ida» y «Añadir vuelta» junto a «+ función». Abren el alta del viaje ya
   atado al bolo, con la víspera de la primera función o el día después de la última, y la ciudad del bolo como
   destino o como origen (`creation.openEvent` gana `travelDirection`, `originCity` y `destinationCity`).

**Sin migración ni cambio de `CACHE_SCHEMA`.** **Cómo se revierte.** Revertir el commit.

## [2026-11-24] ADR-247 · El día siempre igual: una caja por cosa, con cabecera en las funciones (enmienda ADR-233 y ADR-237)

**Contexto.** Al abrir un día salían tarjetas oscuras (`DayPiece`) con sus paradas y dos botones, «Poner hora» y «Abrir», que llevaban al pase. Marco (24-11): esa tarjeta es una vista de lectura, y la lectura no debe pedir «abrir para editar». Además el día cambiaba de forma a partir de la cuarta función (líneas por tramos con filtros, ADR-237).

**Decisión.** Lámina `dia-abrir/H-cabecera-recomendada.png`, elegida por Marco el 24-11.
1. El día es siempre igual, tenga una cosa o quince: la tira y, debajo, una caja blanca con borde por cosa (`DayBox`), por hora y lo que no tiene hora al final. Toda la caja abre su pase; sin `href`, no es enlace. Sin paradas ni botones: el detalle y la edición viven en el pase.
2. Cada caja: la hora (o «—»), el monograma de la obra, qué es («Función · Vic», «Ensayo?») y, en pequeño, el sitio y solo lo que no está cerrado (opción con su rango y plazo, propuesta, liberada). Nunca «Confirmada» ni el nombre de la compañía junto al monograma.
3. Una función lleva una franja oscura arriba (lo oscuro es función, como en la tira): la sala a la izquierda y, a la derecha, la primera parada del día cuando va antes de la función («CARGA 16H»), la hora a la que hay que estar, que antes daba la tarjeta.
4. Un choque se dice también dentro de la caja de cada cosa que toca (la línea de arriba, con su arreglo, se queda).
5. Los filtros Todas / Te necesitan / Voy yo salen solo cuando el día tiene cosas de más de una obra, no por número. Desaparecen los tramos mañana / tarde / noche.
6. 380 px (`--pass-width`) y no se estira.

Se borran `DayPiece` y los textos `planner.day_open`, `planner.day_set_hour` y `planner.day_part_*`. La vista de lectura es `PassSheet` (sin «Abrir» ni «Poner hora», ya era así).

**Sin cambios de datos.** Sin esquema, API ni `CACHE_SCHEMA`.

**Cómo se revierte.** Revertir el commit.

## [2026-11-24] ADR-248 · La app en el móvil, con la calidad de Hoy (enmienda ADR-223, ADR-139 p1, ADR-176 y ADR-202 § 6)

**Contexto.** Marco usa Hour a diario en el iPhone y, tras varios intentos, seguían fallando detalles. Repaso a 390 px con su sesión (24-11): al tocar un día de «Coming up» con una sola cosa se abría el vistazo de la función (tarjeta oscura con «Open in full · Close»), no el Día nuevo de ADR-247; «cerrar» decía tres cosas (el botón del vistazo, lo que falta y lo hecho); la pieza de Hoy decía «Going: Marco» y a la vez preguntaba «¿vas?» con la frase estrecha junto a los botones; Safari ampliaba el login; la tercera tarjeta de «Coming up» salía cortada; Conversaciones y Cuentas hablaban otro idioma (filas sin caja, «Contacted» en cada fila, pastillas, «Set fee» a todo el ancho nueve veces, «–» sueltos). Plan aprobado por Marco el 24-11 («hazlo todo»).

**Decisión.**
1. **Una fecha abre el día.** La tarjeta de «Coming up» en el móvil abre siempre el Día, con una cosa o con varias (fin de la excepción de ADR-223). Dentro, cada caja abre su pase.
2. **En el móvil no hay vistazo para lo que tiene página.** Función, conversación, persona, organización y sala abren su página (`peekOpensFrom(…, phone)`, `openPeek`, y una dirección con `?peek=` de esas cosas se reescribe a la página). Fecha y bolo, que no tienen página, siguen en vistazo. El escritorio no cambia.
3. **«‹ Back» es la única salida en el móvil**, arriba a la izquierda: en cada página de registro (`RecordHead`, vuelve por la historia; sin nada detrás, a Hoy), en el vistazo (en vez de «Close») y en el Día (en vez de «×»). El × del Día, también en escritorio, vuelve a la pantalla de la que venías si era de la app.
4. **Fuera «cerrar» de lo que falta:** «Still to do / Falta», «Done: / Hecho:», «N to do / faltan N», «cosas pendientes».
5. **Estar en la lista no es ir:** hasta que alguien dice «voy», la pieza nombra «On the list», no «Going». La pregunta va a todo el ancho y los dos botones debajo, sin «To close · yours».
6. **Nada escondido:** «Coming up» en el móvil, dos tarjetas por fila (fuera `--coming-tile-width`); «Old · 1 ↓» pasa a «Older (1) · show»; la franja oscura de una función en el Día nunca va vacía.
7. **Conversaciones como Hoy en el móvil:** una caja por conversación (el tinte de «Waiting for you»), el nombre entero hasta dos líneas, y la relación solo cuando no es «Contacted».
8. **Cuentas:** chips con el radio de botón en toda la app (`--chip-radius: var(--radius)`, 6 px); en «Needs attention» el verbo al final de la fila; sin «–» sin cifra; fechas «Thu 8 Oct».
9. **Zoom de Safari:** en iOS, `maximum-scale=1` en el viewport (`theme-init.js`); iOS deja pellizcar igualmente. No en Android.
10. **Guardián:** `tests/mobile-guard.spec.ts` abre las cuatro lentes, el Día y el login a 390 px táctil y falla con un campo de menos de 16 px, una pastilla, un «Close» o algo que pasa del borde. Solo lee.

**Sin cambios de datos.** Sin esquema, API ni `CACHE_SCHEMA`.

**Cómo se revierte.** Revertir los commits de la rama; cada fase es un commit.

## [2026-11-25] ADR-249 · En el móvil, una fecha se abre en el sitio (enmienda ADR-248 § 1 y § 3, ADR-247 y ADR-209)

**Contexto.** Tras ADR-248, tocar una fecha en el móvil abría la pantalla de Día con «‹ Back» a media pantalla y la barra marcando Planner. Marco (25-11-2026): «¿por qué necesito un Back cuando voy a una fecha?»; le estresa una pantalla «a la que solo se llega desde donde se llega». Añadir vistas a Planner (Day, Board) es «una barbaridad». Su Month ya abría el día bajo su semana, pero con una línea fina y «DAY →» a otra pantalla. Láminas en la carpeta del proyecto `navegacion-movil/` (5 a 9); eligió la 9 («Ok, adelante con esto»).

**Decisión.**
1. **En el móvil no hay pantalla de Día.** Planner se queda con Agenda y Month. Una dirección `?view=day&d=` (las fichas de «Coming up» de Hoy) abre la vista de entrada de la persona (ADR-192; si no hay, la Agenda) con ese día abierto, y la dirección pasa a `?view=<vista>&d=<día>`.
2. **Una fecha se abre en el sitio.** En Month, bajo su semana (`MonthGrid` `dayBody`/`pick`/`onPick`); en la Agenda, en lugar de la fila del día (`AgendaList` `openDay`/`dayBody`). El mismo bloque en los dos: un snippet de la página (`dayOpenCard`). Tocar otra vez la fecha lo pliega; tocar otro día lo cambia. Sin «fold», sin Back, sin «DAY →».
3. **El bloque.** Tarjeta teñida sin borde (`--bg-box`, la de «Waiting for you») con el título del día, el «+» si se puede planificar, los choques, la tira de horas solo con dos cosas o más con hora, una caja blanca por cosa en una línea (`DayBox compact`: hora, monograma, qué · dónde; la franja oscura de la función como cabeza de su caja), las ausencias y las notas del día.
4. **Elegir otra vista en la barra** empieza con el día cerrado (el Month vuelve a abrir hoy, como antes).
5. **Escritorio no cambia**: el Día sigue siendo la lente de ADR-155.

**Sin cambios de datos.** Sin esquema, API ni `CACHE_SCHEMA`. Las notas del día abierto usan la misma consulta que el Día (`planner-day-notes`).

**Cómo se revierte.** Revertir el commit.

## [2026-11-25] ADR-250 · La última casilla de «Coming up» es la tarjeta a Planner (enmienda ADR-205)

**Contexto.** En escritorio ancho «Coming up» es una rejilla de 3×2 y «Planner →» iba como enlace en la cabecera del bloque; con cinco fechas quedaba un hueco al final. En el móvil eran cuatro fichas en 2×2 y «Planner →» como fila discontinua a lo ancho debajo. Marco (25-11-2026): con cinco, una sexta tarjeta que lleve a Planner, «es más bonito»; en el móvil, tres y una cuarta tarjeta a Planner.

**Decisión.**
1. **La última casilla de la rejilla es la tarjeta a Planner**, con la lente Planner encendida: en el móvil (2×2) tres fichas de día y la tarjeta; en escritorio ancho (3×2) cinco y la tarjeta. Con menos fechas, la tarjeta va justo detrás de la última. `comingLimit` (`$lib/hoy`) resta esa casilla.
2. **Misma familia que las fichas**: caja blanca, raya fina, el mismo radio; la palabra «Planner →» en el centro. Sin ámbar ni cifra.
3. **Sustituye al «Planner →» de la cabecera** del bloque en escritorio: una sola puerta, en la rejilla.
4. Entre móvil y escritorio ancho (una columna, hasta diez fichas) sigue la fila baja y discreta al pie.
5. Si el día que vence (el ámbar) cae fuera, sigue ocupando la última ficha de día (ADR-227), no la casilla de Planner.

**Sin cambios de datos.** Sin esquema, API ni `CACHE_SCHEMA`.

**Cómo se revierte.** Revertir el commit.

## [2026-11-25] ADR-251 · También en el escritorio, una fecha se abre en el sitio (amplía ADR-249; enmienda ADR-155)

**Contexto.** Marco, 25-11-2026, tras ver ADR-249 en el móvil: «creo que es tan bueno que debería ser igual también en el escritorio. A lo mejor las tarjetas un poco más estrechas, centradas».

**Decisión.**
1. No hay pantalla de Día en ningún ancho. Una fecha se abre en el sitio: en el Month bajo su semana y en la Agenda en lugar de su fila, con la misma tarjeta de ADR-249.
2. En pantallas anchas (≥ 48rem) la tarjeta tiene el ancho de lectura de un móvil (36rem) y va centrada.
3. Desde el Board, un choque o una decisión, una fecha abre la Agenda con ese día abierto. `?view=day&d=` lleva a la vista de entrada de la persona (el Board se lee como Agenda) con ese día abierto.
4. El código de la lente Día queda sin uso; se quitará en una limpieza aparte.

**Sin cambios de datos.** Sin esquema, API ni `CACHE_SCHEMA`.

**Cómo se revierte.** Revertir el commit.

## [2026-11-25] ADR-252 · El día abierto: en Month bajo su día, en la Agenda a todo el ancho, y «todo el día» en vez de la raya (enmienda ADR-251 y ADR-249 § 3)

**Contexto.** Marco, viendo ADR-251 desplegado (25-11-2026): en Month «cada tarjeta debería estar justo debajo de su día»; la raya de una cosa sin hora «queda fatal», «tenemos que poner all day»; en la Agenda la tarjeta no se acaba de ver: «las notas a la derecha y lo de esto a la izquierda para ocupar todo el ancho».

**Decisión.**
1. **Month (desde 48rem):** la tarjeta (36rem como mucho) se centra en la columna de su día y no sale de la semana: la de un lunes empieza en el borde izquierdo, la de un domingo acaba en el derecho, la de un día de en medio queda bajo él. `MonthGrid` da la columna (`--pick-col`).
2. **Agenda (desde 48rem):** la tarjeta ocupa todo el ancho, en dos columnas: el día (cabecera, choques, tira de horas, cajas, ausencias) a la izquierda y notas y pasos (`DayFoot`) a la derecha (20rem).
3. **Sin hora:** una fecha o un viaje sin hora es de todo el día (`all_day`) y su caja lo dice («todo el día», `planner.all_day`); una función sin hora sigue sin ella («sin hora»). La columna de la hora de `DayBox compact` pasa de 2.75rem a 3.5rem y admite dos líneas.
4. En el móvil no cambia nada más que la palabra.

**Sin cambios de datos.** Sin esquema, API ni `CACHE_SCHEMA`.

**Cómo se revierte.** Revertir el commit.

## [2026-11-25] ADR-253 · En Month, el día abierto también a todo el ancho con las notas a la derecha (enmienda ADR-252 § 1)

**Contexto.** Marco, viendo ADR-252 desplegado (25-11-2026): «esta misma vista de que a la derecha están las notas, puede servir el calendario así, podemos hacer que cada día salga en el día completo o casi, cuando estoy en la visualización de mes».

**Decisión.** Desde 48rem, la tarjeta del día abierto en Month es la misma que en la Agenda: el ancho de la semana, con un margen pequeño a cada lado (`--space-s`), el día (cabecera, choques, tira de horas, cajas, ausencias) a la izquierda y notas y pasos a la derecha (20rem). Deja de colgar bajo la columna de su día (ADR-252 § 1): `MonthGrid` ya no da `--pick-col`. En el móvil no cambia nada.

**Sin cambios de datos.** Sin esquema, API ni `CACHE_SCHEMA`.

**Cómo se revierte.** Revertir el commit.

## [2026-11-28] ADR-254 · La tarjeta a Planner de «Lo que viene» es una puerta translúcida (enmienda ADR-250 § 2)

**Contexto.** Marco, 28-11-2026, usando la app de gira: la tarjeta que lleva al Planificador en Hoy pesa como una ficha de día; la quiere «más semitransparente o algo así».

**Decisión.** La casilla de Planner (escritorio ancho y móvil) conserva forma, raya y radio, pero lleva papel translúcido (`--door-paper`, el blanco al 40 %) y tinta apagada (`--door-ink`); al pasar el ratón, o al pulsar en el móvil, toma el papel entero y la tinta de título. Los tokens `--door-*` viven en `tokens.css` para cualquier tarjeta que solo lleva a una lente.

**Sin cambios de datos.** Sin esquema, API ni `CACHE_SCHEMA`.

**Cómo se revierte.** Revertir el commit.
## [2026-11-28] ADR-256 · Hoy, día de bolo: un solo «ahora», la tarjeta es tu día y «quién va» de una fuente (enmienda ADR-149, ADR-234 y ADR-146 § 4)

**Contexto.** Revisión de usabilidad «hoy, día de bolo» (28-11-2026, `build/coordination/revision-usabilidad-2811/hoy-dia-de-bolo.md`, H1, H2, H8): a las 15:15 la tarjeta decía «Dinar → 17h», el rail «carga hasta 17h» y la hoja pública «Dinar hasta las 16h»; a las 9:00 el titular era un metro al que Marco había dicho «no puedo»; «quién va» repetía nombres y el día de la función aún preguntaba «¿Vas?».

**Decisión.**
1. **Un solo «ahora» (H1).** Un momento de la escaleta dura hasta su final escrito (`schedule_slot.ends_at`) y, si no lo tiene, hasta el siguiente. Entre el final de uno y el siguiente, la tarjeta dice «Libre hasta las 17h». El rail deja de calcular su propio AHORA: lee el de la agenda del día (`agendaNow` en `$lib/day-agenda`), así que un momento libre («Dinar») es un momento también allí. Durante una función, SIGUIENTE nombra su próximo momento («Prueba de sonido 17h»), no la función con sus horas ya pasadas.
2. **La tarjeta es tu día (H2).** Un viaje al que dijiste «no puedo», o cuya lista de «voy» nombra a otros y no a ti, sale de tus filas de Hoy y del rail; la tarjeta lo resume en una línea, «También hoy: furgoneta (Bernat) · tren (4)». El titular solo puede ser algo tuyo. Un viaje que nadie ha contestado se queda: puede ser tuyo. El pase ordena las paradas de varios viajes por la hora.
3. **Quién va, de una fuente (H8).** En la tarjeta, «Confirmados» son quienes dijeron «voy» y «Sin contestar» la lista de la función sin respuesta, cada persona una vez. El día de la función ya no se pregunta «¿Vas?» (ni en la tarjeta ni en «Te espera»): la convocatoria se contesta antes. Enmienda ADR-234 en lo que preguntaba la pieza.
4. **«Te escribió» solo si te escribieron (H6).** Una conversación con el último mensaje tuyo dice «Esperando a {nombre}» y no cuenta en «respuestas».
5. **Puente del hotel (H3, sin migración).** Si la línea del hotel trae una dirección, se abre en el mapa, en la tarjeta y en el pase; un hotel de varias noches («3 nits») sigue en las funciones siguientes del mismo proyecto mientras duran. El hotel como dato sigue en la cola.

**Sin cambios de datos.** Sin esquema, API ni `CACHE_SCHEMA`.

**Cómo se revierte.** Revertir los commits de la rama `claude/hoy-dia-de-bolo`.

## [2026-11-28] ADR-257 · Un viaje se nombra por sus extremos y es una fila de su día en la Agenda (enmienda ADR-089 y ADR-211 § 1)

**Contexto.** Revisión de usabilidad «planificador y viajes» (28-11-2026, `build/coordination/revision-usabilidad-2811/planificador-viajes.md`, hallazgos 1 y 6). Un viaje se nombraba por su título y los dibujos le ponían «a» delante y «desde» debajo: «a Zaragoza → Barcelona», «a Furgoneta amb l'escenografia / desde Barcelona». En la Agenda un viaje era una línea entre días: el de un día sin otra cosa salía sin fecha, encima del día siguiente, y la vuelta de las 23h iba antes que la función de las 20h.

**Decisión.**
1. **El nombre de un viaje son sus extremos.** «Barcelona → Zaragoza», del origen (el escrito, si no el que deduce la hoja) y el destino (el escrito, si no la `city` de una fila vieja). El título, si lo hay, va como segunda línea, más callada. Si solo se sabe adónde va, «a Zaragoza». Solo sin destino el título es el nombre. Lo decide `dateSlip` (`Slip.subtitle`), así que el Mes, el Tablero, el día abierto, la Agenda y Hoy dicen lo mismo; `Slip.origin` desaparece.
2. **En la Agenda un viaje es una fila de su día**, colocada a su hora entre las demás cosas del día (`byClock`); un día con solo un viaje tiene su fila con su fecha. Desaparece la línea de tramo entre días (ADR-211 § 1).

**Sin cambios de datos.** Sin esquema, API ni `CACHE_SCHEMA`.

**Cómo se revierte.** Revertir los commits de la rama `claude/planificador-viajes`.

## [2026-11-28] ADR-258 · Conversaciones es la temporada en etapas (enmienda ADR-176 § 4 y 5, ADR-177 § 4 y 5)

**Contexto.** Revisión de usabilidad «Conversaciones» (28-11-2026, `build/coordination/revision-usabilidad-2811/conversaciones.md`, hallazgos H1, H2 y H6). Marco la puntuó con un 3 «porque no acabo de entenderlo». Cada sala llevaba a la vez cinco ejes (turno, relación, temperatura, bolo y siguiente paso) en cinco vocabularios; «Nos toca» contaba tratos cerrados y al entrar abría uno; lo que se persigue esta semana no se veía hasta el día que vencía. Marco piensa en una lista de salas que avanza por etapas: «escribí a 150; estas contestaron; a estas las persigo esta semana; estas ya son bolo». Eligió la opción A (C1).

**Decisión.**
1. **La lista se ordena en cinco etapas, cada una con su cifra:** Por escribir · Esperando · Hablando · Bolo · No esta vez (`?etapa=por-escribir|esperando|hablando|bolo|no-esta-vez`). Una sala está en una sola. La regla es `stageOf` (`$lib/conversation-stage`), con su espejo en SQL en `conversation_feed` (`stage` en cada fila, `p_stage` para filtrar; migración `20261128130000`): «no esta vez» en vigor > un bolo en opción o firme de esta temporada (su última función desde el inicio de la temporada del espacio, o sin fecha todavía) > han contestado alguna vez > les escribimos > nada. Un bolo propuesto todavía no es Bolo; uno de otra temporada tampoco: a esa sala se le vuelve a escribir. El panel (`/api/conversations/overview`) cuenta cada etapa y cuántas de ella nos tocan (`stages`).
2. **Sustituye los chips Todo · Sin contactar · Nos toca · Sin noticias.** Relación y temperatura dejan de ser filtros a la vista (salen de «Filtrar»): la etapa las dice. Sus parámetros (`?turno=`, `?temp=`, `?relacion=`) siguen filtrando los enlaces de Hoy, del Desk y de Envíos, y entonces la lista cruza las etapas: ninguna pestaña está puesta y cada fila nombra la suya. La búsqueda también cruza las etapas.
3. **Lo que te toca sube con un punto** de tinta delante de lo último dicho (una respuesta pendiente o un siguiente paso vencido, la regla de `shownTurn`); un paso vencido dice «Volver a escribir: <su nota>». La pestaña de una etapa con algo que te toca lleva el mismo punto. **El día de volver a escribir va a la derecha**, en el hueco de la hora: «mañana», el día de la semana si es de los seis siguientes («mar»), si no el día y el mes. El siguiente paso se llama siempre «Volver a escribir».
4. **Se entra en Hablando**, donde están las respuestas; vacía, en la primera etapa con algo. «No esta vez» va plegada (más callada, y sin pestaña si está vacía). El panel de al lado ya no abre ninguna conversación al entrar: dice cuántas te tocan y deja abrir la que más espera.
5. **Equipo** (los hilos de los bolos) no es una etapa: va aparte, al final de la fila de pestañas, sin color.

**Qué enmienda.** ADR-176 § 4 (los chips) y § 5 (el panel en reposo); ADR-177 § 4 y § 5 en lo que tocan a los chips («Sin contactar» como chip, «Nos toca» y «Sin noticias»). La relación (ADR-138 § 4) y la temperatura (ADR-117 § 5) siguen calculándose para Hoy, el Desk y Envíos.

**Datos.** Sin tablas: una función de lectura (`conversation_feed`, firma de 19 a 20). `CACHE_SCHEMA` sube (el panel trae `stages`; la lista, `stage`).

**Cómo se revierte.** Revertir los commits de C1 en la rama `claude/repaso-conversaciones` y la migración (DROP de la firma de 20 y el bloque de 20261103120000).

## [2026-11-28] ADR-259 · La fila dice lo que se dijo: el trozo del cuerpo (cierra lo que ADR-176 dejó pendiente)

**Contexto.** Revisión de usabilidad «Conversaciones» (28-11-2026, hallazgo H3). La segunda línea de la fila leía el asunto del último evento; lo apuntado a mano no tiene asunto, así que sin buzón ninguna fila decía qué contestaron. El PR #81 puso un puente (el Worker leía la primera línea de lo apuntado sin asunto, sólo en la lista común). Marco eligió la opción A (C2): «Xavier: Ens interessa el 12. Ens podeu enviar el rider…».

**Decisión.**
1. **La fila dice el trozo del cuerpo de lo último dicho**, antes que el asunto: quién («Tú», o su contacto si no se llama como la casa) y lo que dijo. Una llamada o una reunión lo dicen delante («Tú: Llamada · tornar a trucar dimarts»). Sin cuerpo, el asunto; sin nada, la clase. La regla de la fila es `saidLine` (`$lib/conversation-row`), la misma para la lista, Hoy y las fichas.
2. **El trozo lo calcula la base** (`private.said_snippet`, migración `20261128130100`): el cuerpo hasta la cita del mensaje anterior («>», «On … wrote:», «El … va escriure:», «-----Original Message-----»), sin el saludo de la primera línea («Hola Marco,»), en una línea y 160 caracteres como mucho. Llega en `conversation_feed` (`last.snippet`) y, para toda lectura por PostgREST, como campo calculado (`snippet:conversation_event_said` en el embebido `last_turn`). Un mensaje importado de un chat lee el cuerpo de su `channel_message`.
3. **Lo que te toca lo dice entero**, hasta dos renglones (con el punto de ADR-258).
4. Se quita el puente del PR #81 (`lastSnippets`).

**Datos.** Sin tablas: dos funciones nuevas y `conversation_feed` redefinida con la misma firma. `CACHE_SCHEMA` ya sube con ADR-258 en esta rama (la fila trae `snippet`).

**Cómo se revierte.** Revertir el commit de C2 y volver a correr la función de 20261128130000; `DROP FUNCTION public.conversation_event_said(public.conversation_event), private.said_snippet(text)`.

## [2026-11-28] ADR-260 · Apuntar una llamada acaba con «¿Y ahora?» (enmienda ADR-182)

**Contexto.** Revisión de usabilidad «Conversaciones» (28-11-2026, hallazgo H7). Apuntar «llamé y le vuelvo a llamar el martes» eran 9 clics, 2 textos y 2 pantallas: el diálogo no dejaba poner el día y anunciaba «esperando su respuesta» después de llamar tú. El PR #81 lo alivió llevando a la ficha con el siguiente paso abierto. Marco eligió la opción A (C5).

**Decisión.**
1. **El diálogo de llamada termina con «¿Y ahora?»**: «Espero que me llamen» (por defecto) o «Llamo yo» con atajos de día: mañana y los dos días laborables siguientes («mañana · lun 30 nov · mar 1 dic»), y «Otro día» con su fecha. Todo en la misma pantalla; ya no se salta a la ficha.
2. **Las dos dan por atendido lo de antes** (habéis hablado): `reply_settled_at` = el instante de la llamada. «Llamo yo» deja además el día como siguiente paso (`next_action_at`, nota «llamar»), que la fila enseña a la derecha («mar», ADR-258).
3. **Se escribe y se deshace con la llamada**: el cambio viaja en la llamada pendiente (`$lib/call-log-pending`, `after`) y se escribe tras ella con el instante que devuelve; «Deshacer» no escribe ninguno de los dos. Al cerrar la pestaña sale con `keepalive`.

**Sin cambios de datos.** Usa el PATCH de siempre. Sin `CACHE_SCHEMA`.

**Cómo se revierte.** Revertir el commit de C5.

## [2026-11-28] ADR-261 · Sin buzón, el campo de una conversación es «Apuntar»; el equipo, una pestaña aparte sin color (enmienda ADR-184 y ADR-185)

**Contexto.** Revisión de usabilidad «Conversaciones» (28-11-2026, hallazgo H8). Sin buzón conectado (el caso de hoy), el campo de abajo caía en la nota del equipo, en una caja ámbar grande («David Casas no lo ve», «Guardar para el equipo»), y apuntar lo que dijo la sala era un botón de raya discreto en la esquina. Marco eligió la opción A (C6): lo que haces con una sala es apuntar, no escribir al equipo.

**Decisión.**
1. **Sin buzón que envíe, o sin el correo del contacto, el campo es «Apuntar»**, la primera pestaña y la elegida: «Qué le dijiste o qué te dijo», con qué fue (correo, mensaje, llamada, reunión, apunte, en ese orden) y quién empezó dicho con el verbo («Le escribí · Me escribió», «Le llamé · Me llamó»). Por defecto, un correo suyo: lo que falta en la fila es lo que contestaron. Una sola frase de ayuda y, al pie, «Conectar un buzón». Con buzón, el orden de ADR-184 no cambia.
2. **Equipo pasa a una pestaña secundaria**, al final y más pequeña.
3. **El campo del equipo no lleva ámbar**: borde discontinuo, sin fondo (la regla S1 del repaso: el ámbar es para lo que falta y tiene prisa; lo del equipo va sin color).
4. «Quién empezó» con el verbo vale también en el diálogo de llamada (ADR-260): «Le llamé · Me llamó».

**Sin cambios de datos.** Sin API ni `CACHE_SCHEMA`.

**Cómo se revierte.** Revertir el commit de C6.

## [2026-11-28] ADR-262 · Un «sí» se convierte en bolo desde la conversación: «Dijo que sí» (enmienda ADR-138 § 3)

**Contexto.** Revisión de usabilidad «Conversaciones» (28-11-2026, hallazgo H5). «+ Opción con esta sala» era un enlace de 11 px escondido en Detalles que creaba a ciegas una opción sin fecha y sin deshacer; el aviso mandaba al Planificador, donde no aparecía. Un sí con fechas eran 9 a 10 clics y 3 pantallas, y el caché iba aparte. Marco eligió la opción A (C4).

**Decisión.**
1. **«Dijo que sí» es un botón a la vista en los hechos de la ficha** mientras la sala no tiene un bolo vivo (en opción o firme). En Detalles, el mismo diálogo como «+ Otro bolo con esta sala» cuando ya lo tiene.
2. **Abre un alta en una pantalla** (`SaidYesDialog`, `$lib/said-yes`) con la sala (lugar y ciudad de su organización), el espectáculo y el estado ya puestos (Confirmado; también opción o 1.ª opción), una o varias fechas y el caché. Al guardar, el bolo nace colgado de la conversación (`POST /api/money/bolos`) y cada fecha es una función suya (`POST /api/performances` con `bolo_id`, el mismo estado): sale en el Planificador y la sala pasa a la etapa Bolo (ADR-258). Sin fecha queda como opción, y el aviso enlaza a los bolos del espectáculo, nunca al Planificador.
3. **La ficha dice la etapa**, no la relación, en su línea de hechos («Bolo ▾», con el mismo menú de «No esta vez»).
4. Se quita la creación a ciegas («+ Opción con esta sala»).

**Sin cambios de datos.** Usa las altas de siempre (`create_bolo`, `create_performance`, con sus permisos: `edit:money` para el bolo). Sin `CACHE_SCHEMA`.

**Cómo se revierte.** Revertir el commit de C4.

## [2026-11-28] ADR-263 · Lo importado llega a la difusión con una pregunta (cierra la tarea 118; enmienda ADR-201 § 1)

**Contexto.** Revisión de usabilidad «Conversaciones» (28-11-2026, hallazgo H4). Importar una hoja de salas dejaba los contactos en el directorio: la lista de Conversaciones seguía igual y no se les podía escribir en bloque (ADR-201 § 1 lo decidió así para no llenar la lista sin preguntar). El primer gesto de un booker, «pego mi hoja y les escribo», acababa en un callejón. Marco eligió la opción A (C3).

**Decisión.**
1. **Al acabar de importar, una pregunta**: «¿Las añades a la difusión de <espectáculo>?» (con los espectáculos del espacio para elegir si hay varios), «Sí, añadirlas» y «Ahora no». Sólo si la importación trajo algo y el espacio tiene espectáculos.
2. **Sí abre una conversación por sala** en ese espectáculo (`POST /api/contact-imports/:id/difusion`, `$lib/contact-import-difusion`): una por organización nacida o completada en la importación, con su primer contacto importado como principal, y una por persona sin casa. Por el alta de siempre (`create_conversation`, con `edit:conversation`). Nacen sin contactar: en «Por escribir» (ADR-258). Las que ya tenían una en ese espectáculo se cuentan («2 ya estaban») y se dejan. Al final, «N conversaciones abiertas en Vol Ras, en «Por escribir». Verlas».
3. **Deshacer la importación** después de añadirlas deja lo que ya tiene conversación (`undo_contact_import` lo cuenta como tocado); las conversaciones se quedan.

**Sin cambios de datos.** Un endpoint nuevo sobre funciones existentes; sin migración ni `CACHE_SCHEMA`.

**Cómo se revierte.** Revertir el commit de C3.

## [2026-11-28] ADR-264 · Un envío que se entiende: una cifra, «por qué puedes escribirle» y nunca a lo cerrado (enmienda ADR-180)

**Contexto.** Revisión de usabilidad «Conversaciones» (28-11-2026, hallazgo H10). El borrador de un envío hablaba en jerga («Sin base · Apuntar base» dieciséis veces) y contaba cuatro cifras distintas («19 destinatarios», «1 / 17», «la base de 16», «0 listos»). «Hola {{nom}},» salía tal cual sin aviso. El atajo de elegir metía las 19 salas del espectáculo, también las confirmadas y cobradas. Marco eligió la opción A (C8); Neon añadió elegir por etapa y zona excluyendo siempre lo confirmado, cobrado o «no esta vez».

**Decisión.**
1. **Una cifra arriba: «16 listos de 19»**, encima de la lista y en la barra de enviar. Debajo, plegado, «Por qué no salen 3» con cada motivo y su cuenta.
2. **«Base» se dice «Por qué puedes escribirle»** (el botón de la fila, el diálogo, el estado «Falta por qué puedes escribirle» y lo que falta para enviar). Una acción en bloque en el desglose: «Es su correo profesional (16)» apunta `sector` a todos los que no lo tienen.
3. **Un campo que no existe** (`{nom}`, `{{nom}}`) se marca debajo del texto, además de en la vista previa, y **bloquea el envío** («Para enviar falta: un campo que no existe: {{nom}}»).
4. **Se elige por etapa y zona** en la lista (ADR-258; «Escribir a N» sale ya desde cualquier etapa, no sólo bajo la etiqueta Difusión) y **nunca se escribe a lo cerrado**: `POST /api/mailout` quita las salas con un bolo firme de esta temporada (confirmado, hecho, facturado, cobrado) y las de «no esta vez» (`$lib/mailout-pick`), y lo dice («8 se quedan fuera: confirmadas, cobradas o «no esta vez»»). Una opción sí recibe.

**Sin cambios de datos.** Sin migración. `POST /api/mailout` devuelve además `left_out`; sin `CACHE_SCHEMA` (no se guarda en la caché).

**Cómo se revierte.** Revertir el commit de C8.

## [2026-11-28] ADR-265 · Buscar lo dicho y la ciudad; Zona por provincias y regiones (enmienda ADR-177 § 4)

**Contexto.** Revisión de usabilidad «Conversaciones» (28-11-2026, hallazgo H9). La lupa de la lista no buscaba en lo dicho («rider», lo que pidió Kursaal ayer: «ninguna coincide») ni en la ciudad («Girona» encontraba el Municipal pero no Temporada Alta, que está en Salt). «Zona» era una ciudad exacta: «salas de Cataluña sin contactar» no se podía. Marco eligió la opción A (C7).

**Decisión.**
1. **La lupa busca también en lo dicho y en la ciudad**: el cuerpo y el asunto de la historia de cada conversación, el texto de un mensaje de chat importado, y la ciudad de la organización y de su contacto, además de lo de antes (nombre, contacto, correo, espectáculo, línea). Cruza las etapas (ADR-258). Con un índice de trigramas sobre `lower(conversation_event.body)`.
2. **Zona acepta una ciudad, una provincia o una región** («Cataluña», «Catalunya», «Girona», «Gerona», «Lleida»…; sin mayúsculas ni acentos, `private.zone_key`). Una fila entra si su ciudad es esa o si esa zona la contiene (`private.place_zone`: las capitales de provincia de España, las ciudades y pueblos con sala más comunes de Cataluña, el País Valencià, Euskadi, Navarra y las Illes Balears, y unas de Occitania e Île-de-France, con sus nombres en las lenguas de la gira). El campo lo dice («Ciudad, provincia o región: Cataluña, Girona, Lleida…») y sugiere las regiones y provincias. Con la etapa, «Por escribir» + «Cataluña» son las salas de Cataluña sin contactar.
3. **Los datos de zona salen de un guion** (`scripts/place-zones.py`) que genera el INSERT y los nombres que sugiere el campo (`$lib/zones.ts`). Una ciudad que no está, sólo se encuentra por su nombre. Lo siguiente, si hace falta: generar la tabla del nomenclátor de GeoNames que ya usa `/api/places` (sus códigos de provincia y comunidad), con cobertura completa.

**Datos.** Migración `20261128130200`: `private.zone_key`, la tabla de referencia `private.place_zone` (sin datos de ningún espacio, fuera de PostgREST), el índice y `conversation_feed` con la misma firma. Sin `CACHE_SCHEMA`.

**Cómo se revierte.** Revertir el commit de C7; volver a correr la función de 20261128130100; `DROP INDEX public.conversation_event_body_trgm_idx; DROP TABLE private.place_zone; DROP FUNCTION private.zone_key(text)`.
