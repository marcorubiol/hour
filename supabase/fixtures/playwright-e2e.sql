-- Lo que el espacio `playwright` de producción tenía y la base local de las
-- suites no (_tasks.md § 195). Desde el 30-11 el E2E corre contra
-- `zerotour-suites`, rehecha en cada `pnpm test:db`; estos specs se saltaban o
-- caían por falta de datos, no por el código.
--
-- SOLO LOCAL: lo carga `scripts/test-db.mjs` después de `staging.sql` y
-- `playwright-difusion.sql`. No se carga en producción.
--
-- Lo de fechas cerca de hoy (agenda, Hoy, el vistazo) va en el proyecto
-- `zzz-difusion`, NO en `zzz-e2e-collab`: `limited-role.test.ts` toma la
-- primera función y el primer bolo de `zzz-e2e-collab` sin orden, y
-- `hardening.test.ts` el primer bolo de ese proyecto; una fila más ahí
-- cambiaría a cuál apuntan. `limited@zerotour.test` no tiene acceso a
-- `zzz-difusion`, así que tampoco cambia lo que ve.
--
-- Las fechas se calculan al cargar (`current_date`): la base se rehace en cada
-- pasada, así que «dentro de dos días» es siempre dentro de dos días.

begin;

do $$
begin
  if not exists (select 1 from public.workspace where id = '20000000-0000-4000-8000-000000000001' and deleted_at is null) then
    raise exception 'staging.sql must be loaded before playwright-e2e.sql';
  end if;
  if not exists (select 1 from public.project where id = md5('zerotour-playwright-difusion-project')::uuid and deleted_at is null) then
    raise exception 'playwright-difusion.sql must be loaded before playwright-e2e.sql';
  end if;
end
$$;

-- venue-link.spec: la sala estable `ZZZ E2E Venue` (Testville). En producción
-- la creó la primera pasada con `create_venue`, idempotente por nombre+ciudad;
-- el spec la busca en el selector antes de crearla.
insert into public.venue (id, workspace_id, name, city, slug, created_by)
values (
  '80000000-0000-4000-8000-000000000001',
  '20000000-0000-4000-8000-000000000001',
  'ZZZ E2E Venue',
  'Testville',
  'zzz-e2e-venue',
  (select id from auth.users where email = 'playwright@zerotour.test')
)
on conflict (id) do update
set name = excluded.name, city = excluded.city, updated_at = now(), deleted_at = null;

-- line-detail.spec y conversation-season-lines.spec: la línea estable
-- `ZZZ E2E Modules` de `zzz-e2e-collab`, plantilla Booking (kind campaign).
-- Las líneas no se borran (ADR-048): en producción la creó la primera pasada.
insert into public.line (id, workspace_id, project_id, name, kind, slug, created_by)
values (
  '40000000-0000-4000-8000-000000000011',
  '20000000-0000-4000-8000-000000000001',
  '019f21d2-7482-77e6-9ad9-27d881cff305',
  'ZZZ E2E Modules',
  'campaign',
  'zzz-e2e-modules',
  (select id from auth.users where email = 'playwright@zerotour.test')
)
on conflict (id) do update
set name = excluded.name, kind = excluded.kind, slug = excluded.slug, updated_at = now(), deleted_at = null;

-- peek, mobile-guard, desk y planner-laws: algo que ver por delante. Un bolo
-- con caché, su función dentro de dos días y un ensayo mañana ligado a ella
-- («una fecha de una función enlaza con ella», peek.spec). Nada hoy: los specs
-- que plantan su propia función de hoy (ahora, roadsheet-late, sheet-*)
-- cuentan con un día de una sola cosa.
insert into public.bolo (
  id, workspace_id, project_id, line_id, venue_name, status,
  fee_amount, fee_currency, created_by
)
values (
  '71000000-0000-4000-8000-000000000011',
  '20000000-0000-4000-8000-000000000001',
  md5('zerotour-playwright-difusion-project')::uuid,
  md5('zerotour-playwright-difusion-line')::uuid,
  'ZZZ E2E Agenda Teatre',
  'confirmed',
  1800.00,
  'EUR',
  (select id from auth.users where email = 'playwright@zerotour.test')
)
on conflict (id) do update
set venue_name = excluded.venue_name, status = excluded.status,
    fee_amount = excluded.fee_amount, fee_currency = excluded.fee_currency,
    updated_at = now(), deleted_at = null;

insert into public.performance (
  id, workspace_id, project_id, line_id, bolo_id, performed_at, venue_name, city, country,
  status, created_by, slug
)
values (
  '70000000-0000-4000-8000-000000000011',
  '20000000-0000-4000-8000-000000000001',
  md5('zerotour-playwright-difusion-project')::uuid,
  md5('zerotour-playwright-difusion-line')::uuid,
  '71000000-0000-4000-8000-000000000011',
  current_date + 2,
  'ZZZ E2E Agenda Teatre',
  'Girona',
  'ES',
  'confirmed',
  (select id from auth.users where email = 'playwright@zerotour.test'),
  'zzz-e2e-agenda-1'
)
on conflict (id) do update
set performed_at = excluded.performed_at, venue_name = excluded.venue_name,
    status = excluded.status, bolo_id = excluded.bolo_id, updated_at = now(), deleted_at = null;

insert into public.date (
  id, workspace_id, project_id, line_id, performance_id, kind, status, title,
  starts_at, ends_at, city, country, created_by
)
values (
  '72000000-0000-4000-8000-000000000011',
  '20000000-0000-4000-8000-000000000001',
  md5('zerotour-playwright-difusion-project')::uuid,
  md5('zerotour-playwright-difusion-line')::uuid,
  '70000000-0000-4000-8000-000000000011',
  'rehearsal',
  'confirmed',
  'ZZZ E2E Ensayo',
  ((current_date + 1)::timestamp + time '10:00') at time zone 'Europe/Madrid',
  ((current_date + 1)::timestamp + time '14:00') at time zone 'Europe/Madrid',
  'Girona',
  'ES',
  (select id from auth.users where email = 'playwright@zerotour.test')
)
on conflict (id) do update
set starts_at = excluded.starts_at, ends_at = excluded.ends_at,
    performance_id = excluded.performance_id, status = excluded.status,
    updated_at = now(), deleted_at = null;

-- planner-laws y mobile-guard miden el Mes: algo dentro del mes en curso
-- aunque hoy sea su último día (las dos de arriba caerían en el siguiente).
-- El 15, o el 14 si hoy es 15: nunca hoy, por lo mismo que arriba.
insert into public.date (
  id, workspace_id, project_id, line_id, kind, status, title,
  starts_at, ends_at, city, country, created_by
)
values (
  '72000000-0000-4000-8000-000000000012',
  '20000000-0000-4000-8000-000000000001',
  md5('zerotour-playwright-difusion-project')::uuid,
  md5('zerotour-playwright-difusion-line')::uuid,
  'press',
  'confirmed',
  'ZZZ E2E Prensa',
  (date_trunc('month', current_date)::date + case when extract(day from current_date) = 15 then 13 else 14 end + time '11:00') at time zone 'Europe/Madrid',
  (date_trunc('month', current_date)::date + case when extract(day from current_date) = 15 then 13 else 14 end + time '12:30') at time zone 'Europe/Madrid',
  'Girona',
  'ES',
  (select id from auth.users where email = 'playwright@zerotour.test')
)
on conflict (id) do update
set starts_at = excluded.starts_at, ends_at = excluded.ends_at, status = excluded.status,
    updated_at = now(), deleted_at = null;

commit;
