<script lang="ts">
  /**
   * Con quién se habla, cuando es de fuera (ADR-176; forma, ADR-177 § 3;
   * dibujo, ADR-324). Nunca letras: las letras son lo nuestro.
   *
   * · Una persona (o una organización que es una sola persona y se llama
   *   como ella, «por libre»: `chatWho`) es un círculo: su foto o la cara en
   *   calma (`Avatar`). Sin anillo, porque es de fuera; con él si es del
   *   equipo (`home`, el registro de llamadas).
   * · Una organización es un cuadrado gris con el dibujo de su TIPO
   *   (`organization.kind`): sala, festival, programadora, institución,
   *   agencia, otra compañía; sin tipo (u «otra»), la casa. Un dibujo por
   *   tipo, no por organización: dice qué es, y el nombre al lado dice cuál.
   *
   * La forma nunca va sola: quien lo aloja pone la palabra al lado («sala ·
   * Girona»). Decorativo: el nombre ya está al lado, así que va oculto al
   * lector. Su tamaño es `--chat-mono` (tokens.css); quien lo aloja puede
   * cambiarlo. Los trazos son los de la `h·` (`HourMark`): monolínea, 1,6 en 24.
   */
  import Avatar from '$lib/components/Avatar.svelte';

  interface Props {
    name: string | null | undefined;
    shape?: 'person' | 'organization';
    /** El tipo de la organización (`organization.kind`): elige el dibujo. */
    kind?: string | null;
    /** Del equipo: el anillo de casa (ADR-324). */
    home?: boolean;
    /** Una persona: su cara, si su dossier la tiene (ADR-325). */
    src?: string | null;
  }

  let { name, shape = 'organization', kind = null, home = false, src = null }: Props = $props();

  /** Un dibujo por tipo; lo que no tiene uno propio, la casa. */
  const DRAWINGS: Record<string, string> = {
    theatre:
      'M3 20V8.5C3 5.5 7 4 12 4s9 1.5 9 4.5V20M3 8.5c2 0 3 2.5 3 6.5M21 8.5c-2 0-3 2.5-3 6.5M8 20h8',
    festival: 'M3.5 19.5 12 5.5l8.5 14zM12 5.5V2.6l3 1.2-3 1.2M10.2 19.5l1.8-4.6 1.8 4.6',
    presenter: 'M4 9.5h16M8.5 3v4M15.5 3v4m-5.5 7 1.6 1.6L15 12.2M6 5h12a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z',
    institution: 'M3 9.5 12 4l9 5.5zM5.5 10v8M10 10v8M14 10v8M18.5 10v8M3.5 20h17',
    agency:
      'M5.5 8h13a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2zM9 8V6.2a1.7 1.7 0 0 1 1.7-1.7h2.6A1.7 1.7 0 0 1 15 6.2V8M3.5 13h17',
    company: 'M5.5 4.5h13v7a6.5 6.5 0 0 1-13 0zM9 9h.01M15 9h.01M9 13.2c1.6 1.4 4.4 1.4 6 0',
    other: 'M5 20V9l7-5 7 5v11zM10 20v-5h4v5',
  };
  let drawing = $derived(DRAWINGS[kind ?? ''] ?? DRAWINGS.other);
</script>

{#if shape === 'person'}
  <Avatar {src} {name} {home} measure="var(--chat-mono)" decorative />
{:else}
  <span class="mono" aria-hidden="true">
    <svg viewBox="0 0 24 24"><path d={drawing} /></svg>
  </span>
{/if}

<style>
  @layer components {
    /* The square: the same grey as a face without a photo, a corner that
       follows the theme (square in Punk), the drawing in the muted ink. */
    .mono {
      display: inline-grid;
      flex-shrink: 0;
      place-items: center;
      inline-size: var(--chat-mono);
      block-size: var(--chat-mono);
      border-radius: min(var(--radius-m), calc(var(--chat-mono) * 0.22));
      background: color-mix(in oklch, var(--text-color) 11%, var(--bg-ultra-light));
      color: var(--text-muted);
    }
    .mono svg {
      inline-size: 68%;
      block-size: 68%;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.6;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
  }
</style>
