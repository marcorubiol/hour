<script lang="ts">
  /**
   * SystemMark: marca interna de propuesta de Zerø Tour («/· Pulso Zerø», ADR-347).
   *
   * El tajo a -45 deg de /Tour acompañado del punto de destino en la base:
   * señala en toda la app lo que Zerø Tour pone delante y aun no es tuyo
   * (horarios fantasma, tipo de organizacion, salida, alojamiento sugerido).
   * Sin caja circular ni cuadrada y sin letras para no colisionar con el
   * sistema de marcas de identidad (ADR-177, ADR-324, ADR-326).
   */
  interface Props {
    size?: number;
    class?: string;
  }
  let { size = 14, class: className = '' }: Props = $props();
</script>

<svg
  class="zmark {className}"
  width={size}
  height={size}
  viewBox="0 0 16 16"
  fill="none"
  aria-hidden="true"
>
  <path
    d="M2.5 13L11.5 4"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
  />
  <circle cx="12.2" cy="11.8" r="1.9" fill="currentColor" />
</svg>

<style>
  @layer components {
    .zmark {
      display: block;
      flex: none;
    }
  }
</style>
