@_context.md
@vault/_context.md

Si tu herramienta no ha expandido los `@` de arriba, lee antes de trabajar `_context.md` (en la raíz de este repo) y
`vault/_context.md` (el contexto del proyecto en el vault, si existe en tu máquina). El núcleo del sistema llega por
`~/Developer/AGENTS.md`. No hay `CLAUDE.md` a propósito: si existe uno (o un `CLAUDE.local.md`), Claude Code deja de
leer los `AGENTS.md`.

## Carriles

Las rutas de checkout bajo `~/Developer/zero-tour` son el destino del corte de identidad (ADR-346). Hasta mover el
repositorio, usar la ruta efectiva de `git rev-parse --show-toplevel` y la ficha de carril entregada al arrancar.

Lo propio de Zerø Tour para la skill `carriles` (la sesión principal lleva la skill `coordinador`, ficha en § Producto):
- **Cola de trabajo:** `_tasks.md` es la única cola activa y no se duplica; el coordinador la lee y la actualiza, no la
  sustituye. Decisiones en `_decisions.md`; estado general en `_context.md`.
- **Estado de coordinación:** `build/coordination/` (en `.gitignore`: este repo es público, el estado no va a git).
  `STATUS.md` lo lleva el coordinador; cada carril lleva `<rama con - en vez de />.md`. En una sesión en la nube esa
  carpeta se pierde al acabar la sesión: allí, el coordinador deja lo que importe en `_tasks.md`.
- **Carriles:** máximo 3 en paralelo; dos que tocan el mismo fichero van uno detrás de otro.
- **Rama principal:** `main` es producción; sólo el coordinador integra y empuja. Los carriles trabajan en
  `claude/<nombre>`.
- **Las suites no corren contra producción** (Marco, 30-11: ese día agotaron el Disk IO de `lqlyorlccnniybezugme` y lo
  tumbaron). RLS y E2E van contra la Supabase local de las suites (`pnpm test:db`, `_context.md § Cómo se corren las
  suites`), el E2E con `vite dev`; `apps/web/tests/suite-target.ts` aborta si apuntan a otra base o al origen de
  producción. Contra producción solo corre el humo de solo lectura tras desplegar (`PW_PRODUCTION_SMOKE=1`). No quitar
  ni rodear esa guarda.
- **Entornos que se bloquean:** una sola sesión a la vez contra `zerotour-suites` (cada `pnpm test:db` la rehace) y contra
  producción (el humo).
- **Checkout principal:** `/Users/marcorubiol/Developer/zero-tour`.
- **Puerta** (verde antes de integrar y empujar): `pnpm --filter web check` 0/0 y `pnpm --filter web test:unit`;
  si toca schema o permisos, `pnpm --filter web test:rls` (local tras `pnpm test:db`, y el job `rls` del CI); si toca
  pantalla, el E2E de lo que toca contra `vite dev` y la Supabase local, y tras el deploy a producción, el humo. Una migración a producción sigue su gate propio (`_tasks.md § 34`: backup, staging si es destructiva,
  plan, apply). Si cambia la forma de lo que guarda la caché del dispositivo (respuesta de API, clave de consulta,
  queryFn), sube `CACHE_SCHEMA` en el mismo commit (ADR-158).
- **Repo público:** sí. No escribas en git nada que no pueda ser público (claves, estado interno de carriles).
- **Varias sesiones, un checkout.** Marco corre más de una sesión contra el checkout principal: un fichero sucio en
  `git status` a menudo no es tuyo. Añadir por ruta, nunca `git add -A`; los carriles trabajan en su worktree.
- **El estado se comprueba, no se lee.** Antes de desplegar o migrar: `/health/live` (SHA, `dirty`), `gh run list
  --workflow=production-migrate.yml` y la lista de migraciones de la base. `_tasks.md` y `_context.md` se quedan atrás, y
  la cola tiene bloqueos fantasma (tareas `[ ]` ya hechas): antes de tratar algo como abierto, mirar el árbol, el
  CHANGELOG y si el ADR que cita tiene su nota de sustituido.
- **Despliegues agrupados (Marco, 30-11).** Un despliegue al final de cada bloque de trabajo, no uno por PR: cada
  despliegue que toca la caché del dispositivo obliga a abrir en frío. Excepción: un arreglo urgente. Y nada de medir
  ni correr suites largas contra producción sin tope de peticiones (el 30-11 tumbó el Disk IO).

## Producto
- Skill: coordinador al día con: 2026-11-01.1.
- Checkout principal: `/Users/marcorubiol/Developer/zero-tour`
- Estado: `/Users/marcorubiol/Developer/zero-tour/build/coordination/STATUS.md`
- Roadmap: `_tasks.md` · CHANGELOG: `CHANGELOG.md` (raíz, por meses) · Tareas: `_tasks.md`
- Versión: Zerø Tour no tiene versiones; un destino es una sección de `_tasks.md` («AHORA», «Producto — después», un `§`) y
  el tamaño se mide en carriles.
- Autonomía: la de la regla 3; un bug se integra después de que Marco valide su línea.
- Drop: https://claude.ai/artifact/31K3hLooqc7ak2JujNNHS7 · tipos: `bug` (roto), `x` (interfaz confusa o mejorable),
  `idea` · Mesa: proyectos/zero-tour (https://claude.ai/artifact/NsscS7X5U6ixvvFB8Fmnmj)
- Diferencias: no hay `ROADMAP.md` (Marco, 2026-10-09): el roadmap y la lista de tareas son el mismo `_tasks.md`, que
  el Drop publica como `roadmap.md`; lo aparcado vive en sus secciones de después, no en «Sin versión». Un commit que
  solo toca la cola o el CHANGELOG va directo a `main` con push en el mismo paso. Lo cerrado de la cola está en
  `_notes/tasks-archive.md` (2026-10-14): antes de proponer algo, buscarlo ahí y en `CHANGELOG.md`.
