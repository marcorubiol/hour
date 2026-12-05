# `build/`: mapa de documentación

La portada del proyecto es [`../_context.md`](../_context.md), y su tabla «Dónde vive cada verdad» dice qué fichero
manda para cada pregunta. Esta carpeta agrupa documentos técnicos y de producto; no lleva una segunda narrativa de
estado. Repaso completo: 2026-11-30.

## Documentos vivos

| Archivo | Qué responde |
|---|---|
| `product-brief.md` | Qué es Zerø Tour en una página, para quien diseña sin conocerla |
| `architecture.md` | Stack, datos, seguridad y entornos (cabecera de julio; el estado operativo, en `_context.md`) |
| `structure-model.md` | Lentes, contenedores, módulos y tareas: el modelo contra el que se construye |
| `identity-access.md` | Identidad portátil, dossiers privados y ciclo de acceso |
| `design-system.md` | Reglas de jerarquía y composición (roles); los valores viven en `apps/web/src/styles/tokens.css` |
| `screen-data-spec.md` | Contrato de datos por pantalla, de julio; base de las revisiones 12 y 13 de `_tasks.md`, no estado actual |
| `conversation-event-contract.md` | Sobre común de `conversation_event` (materializado por ADR-098) |
| `permissions-facets-plan.md` | Plan del modelo de facetas; ejecutado entero, contract incluido (ver su nota del 30-11) |
| `whatsapp-shortcut.md` | Atajo de iPhone «Mandar a Zerø Tour» (ADR-189) |
| `competition.md` | Snapshot de competencia de abril; verificar precios antes de usarlos |
| `setup.md` | Desarrollo y deploy del stack actual |
| `plans/` | Planes de construcción por fecha; su estado, en [`plans/README.md`](plans/README.md) |

## Operaciones (`runbooks/`)

| Archivo | Para qué |
|---|---|
| `backup.md` | Backup y base del restore drill |
| `rebrand-zero-tour.md` | Corte de identidad: dominio, recursos, secretos, migración y verificación |
| `database-restore-drill.md` | Staging y ensayo de restauración |
| `database-baseline.md` | Levantar una base vacía desde `supabase/migrations/` |
| `beta-readiness.md` | Puerta de la beta privada (Phase 0.9) |
| `rollback.md` | Rollback del Worker |
| `test-user-setup.md` | Usuarios fixture de E2E y RLS |
| `password-recovery.md` | Lo que pide el panel de Supabase para recuperar la contraseña |
| `google-maps.md`, `maps-providers.md` | Claves de mapas (Google opcional; Geoapify y TomTom, ADR-294) |
| `explain-20261101-conversation-reads.md` | EXPLAIN de dos lecturas lentas; solo lectura |
| `rollback-<fecha>-<migración>.sql` | El rollback de cada migración aplicada por § 34 |

Cómo se corren las suites: `../_context.md § Cómo se corren las suites`. Los runbooks ejecutados se mueven a
`archive/`; un runbook activo describe una operación que todavía puede repetirse.

## Schema y migraciones

- `../supabase/migrations/` es la historia ejecutable de la base, desde el checkpoint del 2026-07-20. Lo aplicado en
  producción se mira con la lista de migraciones de la base, no en un documento.
- `migrations/` conserva el SQL anterior a ese checkpoint. `rls-policies.sql` es un snapshot de abril, no el schema
  vivo. `schema.sql` se borró el 2026-10-09; su historia está en git.
- `import/`: el pipeline de la importación de contactos de mayo (ejecutado; plan en
  `archive/2026-05-import-plan.md`).

## Historia

[`archive/README.md`](archive/README.md) indexa prompts, planes, contratos y procedimientos terminados, y dice de dónde
salió cada fichero movido. `../_notes/` conserva sesiones, reconciliaciones y pensamiento; `../_decisions.md`, los ADR.
Fuera de git, `coordination/` guarda el estado de los carriles y las capturas de cada revisión: no es fuente de verdad
de nada que no esté también en `_tasks.md`, `CHANGELOG.md` o un ADR.

**Regla:** memoria en archivos, pero una sola verdad actual: `_context.md` y `_tasks.md`.
