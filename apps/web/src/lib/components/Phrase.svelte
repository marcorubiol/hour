<script lang="ts">
  /**
   * LA FRASE (ADR-310): el titular de la pieza llena, «Viaje a **Palma**». El
   * tipo en fino y tenue, el sitio con peso; sin sitio, el tipo solo y con
   * peso. Un solo hogar para la tarjeta de Hoy y la cabeza de la ficha: el
   * tamaño, la familia y el color los pone quien la aloja; aquí solo el
   * contraste de los dos pesos, que es lo que un tema quiere mover
   * (`--phrase-kind-weight`, `--phrase-place-weight`).
   *
   * Una opción se inclina (regla 18): la cursiva abraza palabra, «?» y sitio
   * en un solo trazo, y el «?» va pegado a la palabra («Función? en Girona»).
   */
  import type { Phrase } from '$lib/phrase';

  interface Props {
    phrase: Phrase;
    leans?: boolean;
  }

  let { phrase, leans = false }: Props = $props();

  let kind = $derived(leans ? phrase.kind.replace(/^(\S+)/, '$1?') : phrase.kind);
</script>

<span class="phrase" class:guess={leans}
  >{#if phrase.place}<span class="phrase__kind">{kind}</span> <span class="phrase__place">{phrase.place}</span
    >{:else}<span class="phrase__place">{kind}</span>{/if}</span
>

<style>
  @layer components {
    .phrase {
      text-transform: var(--heading-text-transform, inherit);
    }
    .phrase__kind {
      font-weight: var(--phrase-kind-weight);
      color: var(--text-muted);
    }
    .phrase__place {
      font-weight: var(--phrase-place-weight);
    }
  }
</style>
