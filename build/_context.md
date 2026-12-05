# Zerø Tour: contexto de `build/`

> Este archivo no contiene un segundo estado del proyecto. El estado canónico vive en [`../_context.md`](../_context.md)
> y la cola en [`../_tasks.md`](../_tasks.md). Qué hay en esta carpeta y qué responde cada fichero:
> [`README.md`](README.md).

## Regla de lectura

No convertir una frase fechada de un prompt, plan, ADR o sesión en estado actual. Para afirmar qué está vivo,
comprobar código, Git, `/health/live`, la lista de migraciones de Supabase o los tests, y actualizar `_context.md` /
`_tasks.md`.

En `build/` no queda ningún prompt de construcción sin ejecutar (2026-11-30): los de Conversations v1.5 y Money v2
están en `archive/`. Los documentos del archivo pueden explicar una decisión, pero nunca se ejecutan sin que Marco los
reactive explícitamente y se reconcilien primero con el código.
