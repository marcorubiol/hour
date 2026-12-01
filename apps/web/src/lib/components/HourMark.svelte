<script lang="ts">
  /**
   * HourMark — marca propia de propuesta de Hour («h˙ Editorial», Marco 01-12).
   *
   * Una `h` minúscula cursiva en eco del serif de Hour con un punto elevado a
   * la derecha: señala en toda la app lo que Hour propone y aún no está
   * escrito (horarios fantasma, alojamiento sugerido, actualizaciones de rider,
   * y futuras propuestas de IA). Sin contenedor circular ni cuadrado para no
   * colisionar con el lenguaje de avatares y monogramas (ADR-177).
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
    d="M4.2 2.4c-.3 3.6-.7 7.6-1 11.1M3.8 9.2c1.2-2.2 3.1-3.3 4.8-3.3 1.7 0 2.5 1.1 2.2 2.9l-.6 4.7"
    stroke="currentColor"
    stroke-width="1.6"
    stroke-linecap="round"
    stroke-linejoin="round"
  />
  <circle cx="12.6" cy="3.6" r="1.45" fill="currentColor" />
</svg>

<style>
  @layer components {
    .hmark {
      display: block;
      flex: none;
    }
  }
</style>
