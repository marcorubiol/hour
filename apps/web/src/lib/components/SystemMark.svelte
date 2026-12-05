<script lang="ts">
  /**
   * Isotipo provisional ø, compartido con static/icon.svg (ADR-346).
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
  <ellipse
    cx="8"
    cy="8"
    rx="4.4"
    ry="5.1"
    stroke="currentColor"
    stroke-width="1.7"
  />
  <path d="M3.3 13.3 12.7 2.7" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
</svg>

<style>
  @layer components {
    .zmark {
      display: block;
      flex: none;
    }
  }
</style>
