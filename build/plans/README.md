# `build/plans/`

Planes escritos antes de construir, por fecha. Se quedan aquí aunque estén ejecutados porque los ADR y el código los
citan por esta ruta. El estado de abajo se comprobó el 2026-11-30 con la lista de migraciones de producción, `_tasks.md`
y `CHANGELOG.md`; si cambia, se cambia esta tabla, no la cabecera del plan.

| Plan | Estado (2026-11-30) |
|---|---|
| `2026-10-11-conversation-with-venue.md` | Ejecutado: las cuatro fases, contract en producción el 13-10 (ADR-102) |
| `2026-10-14-bulk-send.md` | En parte: envíos y diseño en producción; falta el envío real por SES (cuenta de AWS, ADR-111) |
| `2026-10-14-comms-threads.md` | Ejecutado el primer corte (`20261014100000_comms_threads`) |
| `2026-10-19-cleanup.md` | Ejecutado; `tokens.css` y su guarda lo citan |
| `2026-10-19-conversations-tags.md` | Ejecutado (`20261020160000_conversation_tags`) |
| `2026-10-22-comms-threads-facets.md` | Ejecutado salvo un punto: un invitado con Equip invita a otros (`_tasks.md`, Comms 2) |
| `2026-10-22-conversations-list.md` | Ejecutado (`20261022200000_conversation_feed_list`); la lista se rehízo después (ADR-176) |
| `2026-10-22-person-merge.md` | Ejecutado (`20261022130000_person_merge`, `20261022180000_person_merge_notices`) |
| `2026-11-01-audience.md` | Fases 1 a 3 y 5 en producción; queda la fase 4, el envío real por SES (`_tasks.md`, 98) |
| `2026-11-30-auth-interfaz.md` | En PR: interfaz de auth en la app y regla de la base (ADR-318); la migración `20261130300000`, sin aplicar |

Los planes ejecutados son historia: explican por qué, no qué hay hoy. Para lo que hay hoy, `_context.md`.
