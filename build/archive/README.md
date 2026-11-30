# `build/archive/`

Documentación histórica y artefactos terminados. Nada de esta carpeta es una
instrucción vigente ni crea trabajo por sí solo.

## Reglas

1. No ejecutar prompts o runbooks archivados.
2. Para reactivar una idea, contrastarla primero con `_context.md`, `_tasks.md`,
   el código y el schema vivo; crear un documento activo nuevo.
3. No “actualizar” el texto histórico para que parezca actual. Añadir una nota
   fechada o escribir un documento vivo nuevo.
4. Migraciones y ADR no se archivan aquí: son evidencia estructural y
   cronológica permanente.

## Índice

### Fundación e importación

| Archivo | Qué conserva |
|---|---|
| `2026-04-bootstrap.md` | Bootstrap Astro/Supabase inicial, anterior a SvelteKit |
| `2026-04-reset-v2-prompt-original.md` | Prompt original de reset v2 |
| `2026-05-reset-v2-prompt-postreview.md` | Versión posterior/revisada del prompt |
| `2026-05-import-plan.md` | Plan ejecutado de importación de contactos |
| `2026-05-url-architecture-dossier.md` | Dossier que sustentó ADR-022 |
| `2026-05-director-prompt.md` | Prompt de estrategia ligado al workflow/herramientas de mayo |
| `2026-05-design-system-prompt.md` | Prompt visual basado en la navegación House/Room ya retirada |
| `2026-07-17-architecture-snapshot.md` | Arquitectura obsoleta tras identidad, Planner y hardening |

### Planificación histórica

| Archivo | Qué conserva |
|---|---|
| `2026-07-roadmap-snapshot.md` | Roadmap por fases 0.0–1; dejó de ser fiable como cola |

### Builds ejecutados

| Archivo | Qué conserva |
|---|---|
| `2026-07-hall-prompt.md` | Hall status sentence |
| `2026-07-task-model-prompt.md` | Entidad y API de tareas |
| `2026-07-desk-prompt.md` | Desk v2, feed mixto |
| `2026-07-desk-design-prompt.md` | Contrato visual de Desk v2 |
| `2026-07-rename-conversation-prompt.md` | Rename engagement→conversation |
| `2026-07-calendar-model-prompt.md` | Modelo que acabó en Planner v2 |
| `2026-07-calendar-ui-prompt.md` | UI Calendar v2 previa al rename Planner |
| `2026-07-planner-design-prompt.md` | Iteración visual Calendar/Planner |
| `2026-07-calendar-v2-api-contract.md` | Contrato as-built del build Calendar v2 |

### Operaciones ya ejecutadas

| Archivo | Qué conserva |
|---|---|
| `2026-07-calendar-v2-apply-runbook.md` | Apply/merge/deploy completado |
| `2026-07-identity-migration-apply-runbook.md` | Apply de identidad/hardening completado |

### Movidos en la limpieza del 2026-11-30

Los ADR y otros documentos históricos los citan por su ruta vieja (columna «Antes»); `_decisions.md` no se reescribe.

| Archivo | Antes | Por qué está aquí |
|---|---|---|
| `2026-07-conversations-prompt.md` | `build/conversations-prompt.md` | Conversations v1.5, ejecutado el 2026-07-20 (`ad1b580`) |
| `2026-07-conversations-design-prompt.md` | `build/conversations-design-prompt.md` | Diseño de v1.5, ejecutado; la lista se rehízo después (ADR-176) |
| `2026-07-money-model-prompt.md` | `build/money-model-prompt.md` | Money v2 (modelo), ejecutado el 2026-07-20 (`3b7c95e`) |
| `2026-07-money-prompt.md` | `build/money-prompt.md` | Money v2 (lente), ejecutado; la lente es hoy Cuentas (ADR-119) |
| `2026-07-money-design-prompt.md` | `build/money-design-prompt.md` | Diseño de Money v2, ejecutado |
| `2026-07-bolo-money-v3-prompt.md` | `_notes/build-prompt-bolo-money-v3.md` | Money v3 (el bolo), ejecutado en julio |
| `2026-07-screens-inventory.md` | `build/screens-inventory.md` | Checklist de pantallas de julio sin marcar; rutas y nombres viejos (Money, `/h/desk`) |
| `2026-07-strategy-session-prompt.md` | `build/strategy-session-prompt.md` | Prompt de apertura sin uso; la sesión principal la lleva la skill `coordinador` |
| `2026-07-line-detail-prototype.html` | `app design/line-detail-prototype.html` | Prototipo suelto de la ficha de línea, sin referencias |
| `2026-07-planner-v3-inventory.json` | `_notes/planner-v3-inventory.json` | Inventario del rediseño Planner v3, en producción desde agosto |
| `2026-10-comms-paper-draft.md` | `build/comms-paper-draft.md` | Borrador de comms del 10-10, superado por ADR-099 y siguientes y ADR-188 |
| `2026-07-phase0-seed.sql` | `build/seed.sql` | Semilla del reset v2, sin referencias; la viva es `supabase/seed.sql` |
| `2026-04-auth-hooks.sql` | `build/auth-hooks.sql` | Snapshot de abril; el hook vivo sale de `supabase/migrations/` |

## Volver al presente

- Estado: [`../../_context.md`](../../_context.md)
- Cola: [`../../_tasks.md`](../../_tasks.md)
- Arquitectura: [`../architecture.md`](../architecture.md)
- Operaciones activas: [`../runbooks/`](../runbooks/)
