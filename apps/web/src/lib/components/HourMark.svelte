<script lang="ts">
  /**
   * HourMark — marca propia de propuesta de Hour («B · h· Pulso / La hora que viene», Marco + Opus 01-12).
   *
   * Una `h` monolínea cuya pata derecha se detiene en el arco y termina en un
   * punto: lo que Hour pone delante y aún no es tuyo (horarios fantasma,
   * alojamiento sugerido, actualizaciones de rider y futuras propuestas de IA).
   * Sin contenedor circular ni cuadrado para no colisionar con el lenguaje de
   * avatares y monogramas (ADR-177).
   */
  interface Props {
    size?: number;
    class?: string;
  }
  let { size = 14, class: className = '' }: Props = $props();
</script>

<svg
  class="hmark {className}"
  width={size}
  height={size}
  viewBox="0 0 16 16"
  fill="none"
  aria-hidden="true"
>
  <path
    d="M4 2.2v11.3M4 9.1a3.9 3.9 0 0 1 7.5-1.6"
    stroke="currentColor"
    stroke-width="1.7"
    stroke-linecap="round"
  />
  <circle cx="11.9" cy="12" r="1.55" fill="currentColor" />
</svg>

<style>
  @layer components {
    .hmark {
      display: block;
      flex: none;
    }
  }
</style>
