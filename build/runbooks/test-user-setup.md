# Zerø Tour — Playwright test user setup

The e2e suite (`tests/*.spec.ts`) and RLS suite (`tests/rls/*.test.ts`) use
local `zerotour-suites` only. `pnpm test:db` provisions it idempotently.

> **Desde el 2026-11-30 las suites no corren contra producción.** Corren
> contra la Supabase local de las suites: `pnpm test:db` crea allí los tres
> usuarios y los fixtures sin ningún paso a mano (`build/setup.md § 6`). Lo de
> abajo es el registro de cómo se montaron en producción, donde los usuarios
> siguen existiendo para el humo tras desplegar (`PW_PRODUCTION_SMOKE=1`, que
> lee sus contraseñas de `apps/web/.env.test`).

The fixture identifiers below use the new local contract (`@zerotour.test`).
The production users mentioned by the historical setup are not renamed by this
repository; read-only smoke credentials must match real hosted users at cutover.

## Fixture contract (historical acceptance as of 2026-07-20)

Three confirmed synthetic Auth users with deliberately different access:

- `playwright@zerotour.test` is the broad test operator. It is owner of its own
  `playwright` workspace and of nothing else. **Until § 31 (2026-10) it was
  also admin of `marco-rubiol` and `muk-cia`, which hold real data**; the
  conversations the suites read there were MüK Cia's real difusión list. Never
  give it access to a real workspace again: its difusión set is synthetic and
  lives in `playwright` (see below).
- `limited@zerotour.test` is a plain accepted `member` of `playwright` only. In
  project `zzz-e2e-collab` it has role `performer`, with no explicit grants or
  revokes. It has no personal account/workspace and no access to real data.
- `external@zerotour.test` starts with zero workspace/project access. The invitation
  lifecycle test grants guest/performer access, accepts it with this user's
  verified email, proves the narrow surface, then revokes it using the same JWT.

The `playwright` fixture workspace contains:

- project `zzz-e2e-collab` with gigs `zzz-e2e-1` / `zzz-e2e-2`. Write-path specs (conversation,
  performance, money/invoice, roadsheet share, venue link, collab) do
  their mutations here;
- project `zzz-rls-foreign-project` with line `ZZZ RLS Foreign Line`, which
  gives the date suite a stable cross-project line guard;
- project `zzz-difusion` with line `zzz-difusion-2026-27` and 24 synthetic
  conversations (`@example.test` contacts), loaded by
  `supabase/fixtures/playwright-difusion.sql`. Smoke, person, cross-tenant,
  conversation-write and line-modules read it. Idempotent: re-running it
  resets those rows.

The limited identity drives the negative authorization matrix: workspace
identity edits are denied, performer permissions are exact, grant/revoke
changes take effect against an already-issued JWT, fees stay redacted without
`read:money`, and another author's private note stays invisible. The live RLS
baseline is **120/120** with no skipped fixture cases.

The user's JWT claim `current_workspace_id` resolves to its FIRST
membership — which is why write paths that hit claim-bound INSERT
policies go through SECURITY DEFINER RPCs (see ADR-043/045/047/049/050).

`admin` for the broad fixture is intentional — `has_permission()` gives
owner/admin a bypass for any project permission, so tests are decoupled
from RBAC details. The limited fixture is the complementary RBAC regression.

**Fixed fixture state (2026-11-20)**: the RLS suite and the E2E specs that
touch the limited user reset it to known values at the start and at the end,
never to a baseline captured at the start (a run that died, or two runs at
once, made that baseline dirty): in `zzz-e2e-collab` the limited user has the
Mínim preset and no facet rows of its own, its workspace role is `member`, and
`workspace.new_conversations_private` is `true`. See `resetProjectAccess`,
`resetWorkspaceRole` and `resetNewConversationsPrivate` in
`tests/rls/_helpers.ts`. Facet settings touched by tests go back to Zerø Tour's
name, on, no own sort; `zzz_e2e_facet` goes back to bolo only.

**Fixture hygiene**: every spec is self-cleaning now. Since ADR-052 the
performance-write spec deletes its own gigs (one through the UI confirm
dialog, the rest via `DELETE /api/performances/:id`) — the old
`e2e-venue-*` accumulation and its manual SQL purge are gone (last
manual purge 2026-07-02, 20 rows; none needed since). The
conversation-create spec soft-deletes its conversation via
`DELETE /api/conversations/:id` and reruns resurrect it (ADR-051), so the
stable fixture person (`zzz-e2e-contact@zerotour.test`) never duplicates.
Leftovers only appear if a run dies mid-test; the next run's create is
either idempotent (venue), a resurrect (conversation), or swept by the
delete test's API sweep (performances on the run's fixture day).

## Steps

### 1. Create the auth users (Supabase Auth Admin or Dashboard)

Authentication → Users → **Add user** → "Create new user":
- Emails: `playwright@zerotour.test`, `limited@zerotour.test` and `external@zerotour.test`
- Passwords: generate independent strong values — save them for step 3
- Auto Confirm User: **YES** (otherwise the test would need to click an email link)

Never insert directly into `auth.users`. The current limited fixture was created
through the official Auth Admin API. Its password is also stored in macOS
If retaining fixture credentials in Keychain after cutover, use service
`Zerø Tour Test Fixtures`, account `limited@zerotour.test`. Existing entries
are not renamed by this repository. Local suites provision their own credentials.
The signup trigger created an empty personal account/workspace; that exact pair
was removed only after verifying it contained this sole user and zero projects.
If the fixture is rebuilt, repeat that safety check rather than deleting by a
name pattern.

### 2. Attach the two access-bearing identities (SQL Editor)

Paste in Supabase SQL Editor and run. Idempotent (`ON CONFLICT`), safe to re-run.

```sql
DO $$
DECLARE
  v_admin_id      uuid;
  v_limited_id    uuid;
  v_workspace_id  uuid;
  v_project_id    uuid;
BEGIN
  SELECT id INTO v_admin_id FROM auth.users WHERE email = 'playwright@zerotour.test';
  SELECT id INTO v_limited_id FROM auth.users WHERE email = 'limited@zerotour.test';
  IF v_admin_id IS NULL OR v_limited_id IS NULL THEN
    RAISE EXCEPTION 'Both confirmed fixture Auth users must exist first.';
  END IF;

  SELECT id INTO v_workspace_id FROM workspace WHERE slug = 'playwright';
  IF v_workspace_id IS NULL THEN
    RAISE EXCEPTION 'playwright workspace fixture is missing.';
  END IF;

  -- Its own space only (§ 31). It is the workspace owner there; the
  -- membership row is kept accepted so the auth hook issues the claim.
  UPDATE membership
     SET accepted_at = COALESCE(accepted_at, now())
   WHERE level = 'workspace' AND workspace_id = v_workspace_id AND user_id = v_admin_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'playwright@zerotour.test has no membership in its own workspace.';
  END IF;

  INSERT INTO membership (workspace_id, level, user_id, workspace_role, accepted_at)
  VALUES (v_workspace_id, 'workspace', v_limited_id, 'member', now())
  ON CONFLICT (workspace_id, user_id) WHERE level = 'workspace' DO UPDATE
    SET workspace_role = EXCLUDED.workspace_role,
        accepted_at = COALESCE(membership.accepted_at, now());

  SELECT id INTO v_project_id
  FROM project
  WHERE workspace_id = v_workspace_id AND slug = 'zzz-e2e-collab';
  IF v_project_id IS NULL THEN
    RAISE EXCEPTION 'zzz-e2e-collab project fixture is missing.';
  END IF;

  -- Performer as a label; sees the production and nothing else (no facets).
  INSERT INTO membership (workspace_id, level, project_id, user_id, roles, container_verb, accepted_at)
  VALUES (v_workspace_id, 'project', v_project_id, v_limited_id, ARRAY['performer'], 'view', now())
  ON CONFLICT (project_id, user_id) WHERE level = 'project' DO UPDATE
    SET roles = EXCLUDED.roles,
        container_verb = EXCLUDED.container_verb,
        can_edit_meta = false,
        preset = NULL;
  DELETE FROM membership_facet mf
  USING membership m
  WHERE mf.membership_id = m.id AND m.level = 'project'
    AND m.project_id = v_project_id AND m.user_id = v_limited_id;

  RAISE NOTICE 'Admin and limited fixtures wired';
END $$;
```

Expected: `NOTICE: Admin and limited fixtures wired`. No error rows.

Then load the synthetic difusión set (same SQL editor, or `psql -f`):
`supabase/fixtures/playwright-difusion.sql`.

`accepted_at` is required for the auth hook to inject `current_workspace_id` into the JWT and for `has_permission()`'s admin bypass to apply.

### 3. Local env file

Create `apps/web/.env.test` (gitignored). The RLS suite also needs the
Supabase coordinates:

```
PW_TEST_EMAIL=playwright@zerotour.test
PW_TEST_PASSWORD=<the password from step 1>
PW_LIMITED_EMAIL=limited@zerotour.test
PW_LIMITED_PASSWORD=<the independent limited-user password>
PW_EXTERNAL_EMAIL=external@zerotour.test
PW_EXTERNAL_PASSWORD=<the independent external-user password>
PUBLIC_SUPABASE_URL=https://lqlyorlccnniybezugme.supabase.co
PUBLIC_SUPABASE_ANON_KEY=<the sb_publishable_ key>
```

### 4. Install Chromium binary (one-time)

```
pnpm --filter web test:install
```

### 5. Run the suites

```
pnpm test:db                        # repo root: the local suites base, with fixtures
cd apps/web
pnpm test:unit                      # pure unit, no env needed
pnpm test:rls                       # RLS integration against the local suites base
pnpm exec playwright test           # e2e: vite dev against the local suites base
PW_PRODUCTION_SMOKE=1 PW_BASE_URL=https://appzerotour.zerosense.studio pnpm exec playwright test   # post-deploy smoke only
```

The suites read `.env.suites.local` (written by `pnpm test:db`), never
`.env` or `.env.test`, and abort if the base is not local or the origin is
production's (`tests/suite-target.ts`). The smoke opt-in reads `.env.test`
and runs `smoke.spec.ts` alone. The collab specs skip without `PW_BASE_URL`
because they need the real Worker + Durable Object. If the pinned
Playwright browser is missing, point
`PW_CHROMIUM` at any installed Chromium/Chrome-for-Testing binary
(escape hatch in `playwright.config.ts`).

## When the smoke fails

| Symptom | Likely cause |
|---|---|
| `0 contacts` instead of `<n> contacts` | Workspace membership missing `accepted_at`, or test user attached to wrong workspace. Re-run the SQL in step 2. |
| Redirect loop on `/login` | Wrong password in `.env.test`, or auth user not auto-confirmed (check Authentication → Users → email_confirmed_at). |
| Limited/external tests skip | The corresponding `PW_LIMITED_*` / `PW_EXTERNAL_*` values are missing from `.env.test`. |
| Date cascade has one skip | The stable `zzz-rls-foreign-project` project or its line is missing. |
| `connect ECONNREFUSED` to localhost | Forgot `pnpm build` before `pnpm test:smoke`. `vite preview` needs `dist/`. |
| 401 on `/api/conversations` | JWT not issuing `current_workspace_id` claim — check the Auth hook is enabled in Supabase Dashboard (Authentication → Hooks). |
| `Falta PUBLIC_SUPABASE_URL` / `no es la Supabase local` | Run `pnpm test:db` (Docker up); drop any `PUBLIC_SUPABASE_URL` exported in the shell. |

## When to re-run

- DB password rotated → no impact on test user (independent password).
- Either fixture password rotated → update `.env.test` (and the limited-user Keychain item).
- New project added to the workspace → no impact (admin bypass covers any project).

## Why synthetic test users (not Marco's account)

- Marco's password rotates (just did, 2026-05-09).
- Tests run against a known stable identity, not a personal account.
- A future leaked-credential rotation affects synthetic secrets, not Marco's production identity.
- Three access envelopes test successful operations, narrow guest/performer reads
  and real authorization denials before and after revocation.
