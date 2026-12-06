<script lang="ts">
  /**
   * Isotipo de oficio de Zerø Tour: ruta en S entre dos hitos (matriz Zerø Sense).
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
  viewBox="0 0 24 24"
  fill="none"
  aria-hidden="true"
>
  <path
    d="M6.2 17.2 C 6.2 8.2, 17.8 15.8, 17.8 6.8"
    stroke="currentColor"
    stroke-width="2.4"
    stroke-linecap="round"
  />
  <circle cx="6.2" cy="17.2" r="2.7" fill="currentColor" />
  <circle cx="17.8" cy="6.8" r="2.5" stroke="currentColor" stroke-width="2.1" />
</svg>

<style>
  @layer components {
    .zmark {
      display: block;
      flex: none;
    }
  }
</style>
