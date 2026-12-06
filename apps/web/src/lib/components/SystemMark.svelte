<script lang="ts">
  /**
   * SystemMark: simbolo «Trayecto» de Zerø Tour (ADR-347).
   *
   * Mismo dibujo que `static/icon.svg` (el arco de salto de bolo a bolo que se
   * corta en el aire y el punto separado esperando en tierra), recortado sin
   * loseta para marcar a 12 px y 14 px lo que Zerø Tour propone (`Proposal` y
   * busqueda de alojamiento en `StayBlock`). Sin caja circular ni cuadrada y
   * sin letras (ADR-177, ADR-324, ADR-326).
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
  viewBox="3.5 3.6 17.2 15"
  fill="none"
  aria-hidden="true"
>
  <path
    d="M5.4 15Q9.8 3.9 14.2 8.8"
    stroke="currentColor"
    stroke-width="2.4"
    stroke-linecap="round"
  />
  <circle cx="17.6" cy="15" r="2.25" fill="currentColor" />
</svg>

<style>
  @layer components {
    .zmark {
      display: block;
      flex: none;
    }
  }
</style>
