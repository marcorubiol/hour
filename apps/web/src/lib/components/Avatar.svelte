<script lang="ts">
  import { accentVar } from '$lib/utils/accent';
  import { initials as monogramInitials } from '$lib/monogram';
  import { appLocale, t } from '$lib/i18n';

  type Size = 'xs' | 's' | 'm' | 'l';
  type Tone =
    | 'neutral'
    | 'primary'
    | 'info'
    | 'success'
    | 'warning'
    | 'danger'
    /** A ring of the frame's raised paper with muted initials: the face
        that sits among the phone bar's controls (ADR-303). */
    | 'paper';

  interface Props {
    src?: string;
    alt?: string;
    name?: string;
    size?: Size;
    tone?: Tone;
    /** When set, fills the avatar with the workspace's hashed accent color
        (--accent-N). Overrides `tone`. */
    accentSlug?: string;
    /** A dot on the avatar's lower edge, in --success: «someone else is
        here» (ADR-204). Colour only, so whoever sets it says the same in
        words for a screen reader (the account trigger does, in its name). */
    signal?: boolean;
  }

  let {
    src,
    alt,
    name,
    size = 'm',
    tone = 'neutral',
    accentSlug,
    signal = false,
  }: Props = $props();

  // One rule for initials (S7, ADR-286): the outsiders' monogram's.
  let initials = $derived(name?.trim() ? monogramInitials(name).toUpperCase() : '?');
  let classes = $derived(
    accentSlug
      ? `avatar avatar--${size}`
      : `avatar avatar--${size} avatar--${tone}`,
  );
  let styleAttr = $derived(
    accentSlug
      ? `--avatar-bg: ${accentVar(accentSlug)}; --avatar-color: var(--bg);`
      : undefined,
  );
  let label = $derived(alt ?? name ?? t('ui.avatar', appLocale()));

  let imageFailed = $state(false);

  // Reset failure flag when src changes (allows retry on new url)
  $effect(() => {
    src;
    imageFailed = false;
  });
</script>

{#snippet face()}
  {#if src && !imageFailed}
    <img
      class={classes}
      style={styleAttr}
      {src}
      alt={label}
      onerror={() => (imageFailed = true)}
    />
  {:else}
    <span class={classes} style={styleAttr} role="img" aria-label={label}>
      {initials}
    </span>
  {/if}
{/snippet}

{#if signal}
  <span class="avatar-signal">
    {@render face()}
    <span class="avatar-signal__dot" aria-hidden="true"></span>
  </span>
{:else}
  {@render face()}
{/if}
