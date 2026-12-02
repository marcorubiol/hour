<script lang="ts">
  /**
   * Avatar — a PERSON (ADR-324). A circle, never letters: letters are what
   * is ours (`IdentityMark`), and an outside organization is a square with
   * the drawing of its kind (`ChatMonogram`).
   *
   * · With a photo, the photo. Without one (or when it fails to load), the
   *   calm face: two closed eyes, no mouth — it says «a person» and «the
   *   face is missing» without guessing anyone's hair, skin, age or gender,
   *   and it does not stare back.
   * · `home`: someone of the house (you, the team of the space or of a
   *   bolo) wears the HOUSE RING — a slot of paper and a ring of ink, both
   *   proportional to the circle. Someone from outside goes without. With a
   *   photo or without, the ring is what says inside or out, in every theme.
   *
   * The ring is drawn OUTSIDE the circle (box-shadow); its slot takes the
   * paper the face sits on, `--avatar-paper` (the page by default), so a
   * host on another paper passes its own. People never go under 20px.
   */
  import { appLocale, t } from '$lib/i18n';

  type Size = '2xs' | 'xs' | 's' | 'm' | 'l';

  interface Props {
    /** The photo, when there is one (`user_profile.avatar_url`, later a
        contact's); without it, the calm face. */
    src?: string | null;
    alt?: string;
    /** Whose face: what a screen reader hears. */
    name?: string | null;
    size?: Size;
    /** A measure of the host's instead of a size step (`var(--chat-mono)`):
        the circle takes it as is. */
    measure?: string;
    /** Someone of the house: the ring (ADR-324). */
    home?: boolean;
    /** A dot on the avatar's lower edge, in --success: «someone else is
        here» (ADR-204). Colour only, so whoever sets it says the same in
        words for a screen reader (the account trigger does, in its name). */
    signal?: boolean;
    /** Beside the name already: hidden from assistive tech. */
    decorative?: boolean;
  }

  let { src = null, alt, name, size = 'm', measure, home = false, signal = false, decorative = false }: Props = $props();

  let label = $derived(alt ?? name ?? t('ui.avatar', appLocale()));
  let imageFailed = $state(false);

  // Reset the failure flag when src changes (a new url gets its chance).
  $effect(() => {
    src;
    imageFailed = false;
  });
  let photo = $derived(Boolean(src) && !imageFailed);
</script>

{#snippet face()}
  <span
    class={measure ? 'avatar' : `avatar avatar--${size}`}
    class:avatar--home={home}
    style={measure ? `--avatar-size: ${measure}` : undefined}
    role={decorative ? undefined : 'img'}
    aria-label={decorative ? undefined : label}
    aria-hidden={decorative || undefined}
  >
    {#if photo}
      <img class="avatar__photo" src={src} alt="" onerror={() => (imageFailed = true)} />
    {:else}
      <svg class="avatar__calm" viewBox="0 0 24 24" aria-hidden="true"
        ><path d="M6.9 11.2c.8.9 2.1.9 2.9 0M14.2 11.2c.8.9 2.1.9 2.9 0" /><circle cx="8.3" cy="14.6" r="1.1" /><circle
          cx="15.7"
          cy="14.6"
          r="1.1"
        /></svg
      >
    {/if}
  </span>
{/snippet}

{#if signal}
  <span class="avatar-signal">
    {@render face()}
    <span class="avatar-signal__dot" aria-hidden="true"></span>
  </span>
{:else}
  {@render face()}
{/if}
