-- Synthetic, deterministic staging fixture for the RLS contract.
-- Auth identities are deliberately created first through the Auth Admin API
-- (`provision-auth.mjs`); never insert directly into auth.users.

begin;

do $$
begin
  if (select count(*) from auth.users where email in ('playwright@zerotour.test', 'limited@zerotour.test', 'external@zerotour.test')) <> 3 then
    raise exception 'All three staging Auth fixture users must exist before loading SQL fixtures';
  end if;
end
$$;

-- THIS FIXTURE OWNS ITS WORLD, so it first removes what the signup trigger
-- made for its three users (_tasks.md § 39). `handle_new_user` gives every
-- new login a personal account and workspace, and since
-- 20260730164435_bind_auth_user_trigger that trigger is in the migrations, so
-- a rebuilt staging runs it for each fixture user. This file was written
-- before that and builds its own five spaces with fixed ids; with the
-- trigger's three on top, the shape check counted 7 and cross-tenant would see
-- a space nobody seeded. The fixed ids are excluded so a re-run on a loaded
-- base keeps the fixture's own rows. Workspaces go first: `workspace.account_id`
-- does not cascade, and everything hanging from a workspace does.
delete from public.workspace w
where w.id not in (
    '20000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000002',
    '20000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000004',
    '20000000-0000-4000-8000-000000000005'
  )
  and exists (
    select 1
    from public.membership m
    join auth.users u on u.id = m.user_id
    where m.level = 'workspace'
      and m.workspace_id = w.id
      and u.email in ('playwright@zerotour.test', 'limited@zerotour.test', 'external@zerotour.test')
  );

delete from public.account a
where a.id not in (
    '10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002',
    '10000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000004',
    '10000000-0000-4000-8000-000000000005'
  )
  and exists (
    select 1
    from public.account_membership m
    join auth.users u on u.id = m.user_id
    where m.account_id = a.id
      and u.email in ('playwright@zerotour.test', 'limited@zerotour.test', 'external@zerotour.test')
  );

insert into public.account (id, slug, name, kind, billing_email)
values
  ('10000000-0000-4000-8000-000000000001', 'playwright-acc', 'Playwright Account', 'personal', 'playwright@zerotour.test'),
  ('10000000-0000-4000-8000-000000000002', 'mamemi-acc', 'Synthetic MaMeMi Account', 'team', null),
  ('10000000-0000-4000-8000-000000000003', 'marco-rubiol-acc', 'Synthetic Marco Account', 'personal', null),
  ('10000000-0000-4000-8000-000000000004', 'demo-acc', 'Invisible Demo Account', 'team', null),
  ('10000000-0000-4000-8000-000000000005', 'external-acc', 'External Staging Account', 'personal', 'external@zerotour.test')
on conflict (id) do update set name = excluded.name, updated_at = now(), deleted_at = null;

insert into public.account_membership (account_id, user_id, role, accepted_at, revoked_at)
select
  '10000000-0000-4000-8000-000000000001',
  id,
  'owner',
  '2026-01-01T00:00:00Z',
  null
from auth.users
where email = 'playwright@zerotour.test'
on conflict (account_id, user_id) do update
set role = excluded.role, accepted_at = excluded.accepted_at, revoked_at = null;

insert into public.account_membership (account_id, user_id, role, accepted_at, revoked_at)
select '10000000-0000-4000-8000-000000000005', id, 'owner', '2026-01-01T00:00:00Z', null
from auth.users
where email = 'external@zerotour.test'
on conflict (account_id, user_id) do update
set role = excluded.role, accepted_at = excluded.accepted_at, revoked_at = null;

insert into public.workspace (id, slug, name, kind, account_id, domain, city)
values
  ('20000000-0000-4000-8000-000000000001', 'playwright', 'Playwright Staging', 'personal', '10000000-0000-4000-8000-000000000001', 'mixed', 'Testville'),
  ('20000000-0000-4000-8000-000000000002', 'muk-cia', 'Synthetic Muk Cia', 'team', '10000000-0000-4000-8000-000000000002', 'theatre', 'Testville'),
  ('20000000-0000-4000-8000-000000000003', 'marco-rubiol', 'Synthetic Marco Workspace', 'personal', '10000000-0000-4000-8000-000000000003', 'other', 'Testville'),
  ('20000000-0000-4000-8000-000000000004', 'demo', 'Invisible Demo Workspace', 'team', '10000000-0000-4000-8000-000000000004', 'other', 'Testville'),
  ('20000000-0000-4000-8000-000000000005', 'external-space', 'External Staging Space', 'personal', '10000000-0000-4000-8000-000000000005', 'other', 'Testville')
on conflict (id) do update
set name = excluded.name, domain = excluded.domain, city = excluded.city, updated_at = now(), deleted_at = null;

-- The fixture user belongs to its own space only (_tasks.md § 31). The
-- synthetic `muk-cia` and `marco-rubiol` stand in for real tenants it must
-- never see; its difusión set lives in `playwright-difusion.sql`. The delete
-- drops the admin rows an older version of this file wrote.
-- El acceso vive en `membership` (y `membership_facet`), la única fuente desde
-- el contract de permisos (20261013300000).
delete from public.membership m
using auth.users u
where u.id = m.user_id
  and u.email = 'playwright@zerotour.test'
  and m.workspace_id in ('20000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000003');

insert into public.membership (workspace_id, level, user_id, workspace_role, accepted_at)
select fixture.workspace_id, 'workspace', users.id, fixture.role::public.membership_role, fixture.accepted_at
from (
  values
    ('playwright@zerotour.test', '20000000-0000-4000-8000-000000000001'::uuid, 'owner', '2026-01-01T00:00:00Z'::timestamptz),
    ('limited@zerotour.test', '20000000-0000-4000-8000-000000000001'::uuid, 'member', '2026-01-04T00:00:00Z'::timestamptz),
    ('external@zerotour.test', '20000000-0000-4000-8000-000000000005'::uuid, 'owner', '2026-01-01T00:00:00Z'::timestamptz)
) as fixture(email, workspace_id, role, accepted_at)
join auth.users users on users.email = fixture.email
on conflict (workspace_id, user_id) where level = 'workspace' do update
set workspace_role = excluded.workspace_role, accepted_at = excluded.accepted_at;

-- `zzz-e2e-collab` lleva el id y el nombre que tiene en producción
-- (019f21d2-…, «ZZZ e2e collab»): los specs E2E los nombran tal cual, y desde
-- el 30-11 corren contra esta base local, no contra producción.
insert into public.project (id, workspace_id, slug, name, status, created_by)
values
  ('019f21d2-7482-77e6-9ad9-27d881cff305', '20000000-0000-4000-8000-000000000001', 'zzz-e2e-collab', 'ZZZ e2e collab', 'active', (select id from auth.users where email = 'playwright@zerotour.test')),
  ('30000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001', 'zzz-rls-foreign-project', 'ZZZ RLS Foreign Project', 'active', (select id from auth.users where email = 'playwright@zerotour.test')),
  ('30000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000002', 'mamemi', 'Synthetic MaMeMi Project', 'active', (select id from auth.users where email = 'playwright@zerotour.test'))
on conflict (id) do update set name = excluded.name, status = excluded.status, updated_at = now(), deleted_at = null;

-- limited: intérprete en zzz-e2e-collab (la etiqueta), ve la producción y nada
-- más (Mínim sin paquete: lo que daba el rol performer antes de la fase 3).
insert into public.membership (workspace_id, level, project_id, user_id, roles, container_verb, accepted_at)
select
  '20000000-0000-4000-8000-000000000001',
  'project',
  '019f21d2-7482-77e6-9ad9-27d881cff305',
  id,
  array['performer']::text[],
  'view',
  '2026-01-04T00:00:00Z'
from auth.users
where email = 'limited@zerotour.test'
on conflict (project_id, user_id) where level = 'project' do update
set roles = excluded.roles,
    container_verb = excluded.container_verb,
    can_edit_meta = false,
    preset = null,
    accepted_at = excluded.accepted_at;

delete from public.membership_facet mf
using public.membership m, auth.users u
where m.id = mf.membership_id
  and u.id = m.user_id
  and u.email = 'limited@zerotour.test'
  and m.level = 'project'
  and m.project_id = '019f21d2-7482-77e6-9ad9-27d881cff305';

insert into public.line (id, workspace_id, project_id, name, kind, slug, created_by)
values
  ('40000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '019f21d2-7482-77e6-9ad9-27d881cff305', 'ZZZ E2E Main Line', 'tour', 'zzz-e2e-main-line', (select id from auth.users where email = 'playwright@zerotour.test')),
  ('40000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000002', 'ZZZ RLS Foreign Line', 'campaign', 'zzz-rls-foreign-line', (select id from auth.users where email = 'playwright@zerotour.test')),
  ('40000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000003', 'Difusión 2026/27', 'campaign', 'difusion-2026-27', (select id from auth.users where email = 'playwright@zerotour.test'))
on conflict (id) do update
set name = excluded.name, kind = excluded.kind, slug = excluded.slug, updated_at = now(), deleted_at = null;

insert into public.person (id, email, full_name, slug, created_by)
values (
  '50000000-0000-4000-8000-000000000001',
  'playwright@zerotour.test',
  'Playwright Staging Admin',
  'playwright-staging-admin',
  (select id from auth.users where email = 'playwright@zerotour.test')
)
on conflict (id) do update set full_name = excluded.full_name, updated_at = now(), deleted_at = null;

insert into public.user_profile (user_id, full_name, person_id)
select id, 'Playwright Staging Admin', '50000000-0000-4000-8000-000000000001'
from auth.users where email = 'playwright@zerotour.test'
on conflict (user_id) do update set full_name = excluded.full_name, person_id = excluded.person_id;

insert into public.user_profile (user_id, full_name)
select id, 'Limited Staging Performer'
from auth.users where email = 'limited@zerotour.test'
on conflict (user_id) do update set full_name = excluded.full_name;

insert into public.workspace_person (
  workspace_id, person_id, slug, full_name, email, profile_sync_enabled,
  profile_shared_fields, profile_shared_at, created_by
)
values (
  '20000000-0000-4000-8000-000000000001',
  '50000000-0000-4000-8000-000000000001',
  'playwright-staging-admin',
  'Playwright Staging Admin',
  'playwright@zerotour.test',
  true,
  array['full_name']::text[],
  now(),
  (select id from auth.users where email = 'playwright@zerotour.test')
)
on conflict (workspace_id, person_id) do update
set full_name = excluded.full_name, email = excluded.email, deleted_at = null;

insert into public.person (id, email, full_name, slug, created_by)
select
  md5('zerotour-staging-person-' || n)::uuid,
  ('synthetic-' || lpad(n::text, 3, '0') || '@example.test')::citext,
  'Synthetic Contact ' || lpad(n::text, 3, '0'),
  'synthetic-contact-' || lpad(n::text, 3, '0'),
  (select id from auth.users where email = 'playwright@zerotour.test')
from generate_series(1, 154) as n
on conflict (id) do update set full_name = excluded.full_name, updated_at = now(), deleted_at = null;

insert into public.workspace_person (
  workspace_id, person_id, slug, full_name, email, created_by
)
select
  '20000000-0000-4000-8000-000000000002',
  md5('zerotour-staging-person-' || n)::uuid,
  'synthetic-contact-' || lpad(n::text, 3, '0'),
  'Synthetic Contact ' || lpad(n::text, 3, '0'),
  ('synthetic-' || lpad(n::text, 3, '0') || '@example.test')::citext,
  (select id from auth.users where email = 'playwright@zerotour.test')
from generate_series(1, 154) as n
on conflict (workspace_id, person_id) do update
set full_name = excluded.full_name, email = excluded.email, updated_at = now(), deleted_at = null;

-- ADR-102: the conversation is with an organization and the person is its
-- primary contact. One organization per contact.
insert into public.workspace_organization (id, workspace_id, slug, name, created_by)
select
  md5('zerotour-staging-organization-' || n)::uuid,
  '20000000-0000-4000-8000-000000000002',
  'synthetic-venue-' || lpad(n::text, 3, '0'),
  'Synthetic Venue ' || lpad(n::text, 3, '0'),
  (select id from auth.users where email = 'playwright@zerotour.test')
from generate_series(1, 154) as n
on conflict (id) do update set name = excluded.name, updated_at = now(), deleted_at = null;

update public.workspace_person wp
set organization_id = md5('zerotour-staging-organization-' || n)::uuid
from generate_series(1, 154) as n
where wp.workspace_id = '20000000-0000-4000-8000-000000000002'
  and wp.person_id = md5('zerotour-staging-person-' || n)::uuid;

insert into public.conversation (
  id, workspace_id, project_id, organization_id, next_action_note,
  created_by, slug, line_id
)
select
  md5('zerotour-staging-conversation-' || n)::uuid,
  '20000000-0000-4000-8000-000000000002',
  '30000000-0000-4000-8000-000000000003',
  md5('zerotour-staging-organization-' || n)::uuid,
  'Synthetic staging fixture',
  (select id from auth.users where email = 'playwright@zerotour.test'),
  'synthetic-conversation-' || lpad(n::text, 3, '0'),
  '40000000-0000-4000-8000-000000000003'
from generate_series(1, 154) as n
on conflict (id) do update
set organization_id = excluded.organization_id,
    line_id = excluded.line_id, updated_at = now(), deleted_at = null;

insert into public.conversation_contact (workspace_id, conversation_id, person_id, is_primary, created_by)
select
  '20000000-0000-4000-8000-000000000002',
  md5('zerotour-staging-conversation-' || n)::uuid,
  md5('zerotour-staging-person-' || n)::uuid,
  true,
  (select id from auth.users where email = 'playwright@zerotour.test')
from generate_series(1, 154) as n
on conflict (conversation_id, person_id) do update
set is_primary = true, until = null, updated_at = now();

-- ADR-087: the fee lives on the bolo (the deal). The performance (the function)
-- links to it via bolo_id and carries no fee.
insert into public.bolo (
  id, workspace_id, project_id, line_id, venue_name, status,
  fee_amount, fee_currency, created_by
)
values (
  '71000000-0000-4000-8000-000000000001',
  '20000000-0000-4000-8000-000000000001',
  '019f21d2-7482-77e6-9ad9-27d881cff305',
  '40000000-0000-4000-8000-000000000001',
  'Synthetic Venue',
  'confirmed',
  2500.00,
  'EUR',
  (select id from auth.users where email = 'playwright@zerotour.test')
)
on conflict (id) do update
set venue_name = excluded.venue_name, status = excluded.status,
    fee_amount = excluded.fee_amount, fee_currency = excluded.fee_currency,
    updated_at = now(), deleted_at = null;

insert into public.performance (
  id, workspace_id, project_id, line_id, bolo_id, performed_at, venue_name, status,
  created_by, slug
)
values (
  '70000000-0000-4000-8000-000000000001',
  '20000000-0000-4000-8000-000000000001',
  '019f21d2-7482-77e6-9ad9-27d881cff305',
  '40000000-0000-4000-8000-000000000001',
  '71000000-0000-4000-8000-000000000001',
  '2030-06-15',
  'Synthetic Venue',
  'confirmed',
  (select id from auth.users where email = 'playwright@zerotour.test'),
  'zzz-e2e-1'
)
on conflict (id) do update
set venue_name = excluded.venue_name, status = excluded.status,
    bolo_id = excluded.bolo_id, updated_at = now(), deleted_at = null;

-- Envío en bloque (plan § 11): el espacio de los tests solo envía al
-- simulador de correo.
update public.workspace set mailout_simulator_only = true
where id = '20000000-0000-4000-8000-000000000001';

commit;

-- La auditoría no guarda lo de las suites (ADR-316). La migración marca el
-- espacio `playwright` por slug, pero en una base nueva ese espacio lo crean
-- estos fixtures DESPUÉS de las migraciones: se marca aquí también.
insert into private.audit_exempt_workspace (workspace_id, reason)
select w.id, 'suites E2E y RLS' from public.workspace w where w.slug = 'playwright'
on conflict do nothing;
