<script lang="ts">
  /**
   * Appearance settings (192): five token-only themes + light/dark/system mode
   * and a custom primary hue picker. Pure client preferences (`localStorage`).
   */
  import BlockHead from '$lib/components/BlockHead.svelte';
  import ThemeToggle from '$lib/components/ThemeToggle.svelte';
  import { appLocale, t } from '$lib/i18n';
  import { USER_THEMES, useTheme, type ThemeId } from '$lib/theme.svelte';

  const locale = appLocale();
  const theme = useTheme();

  type UserTheme = (typeof USER_THEMES)[number];

  const LABEL_KEYS: Record<UserTheme, string> = {
    'editorial-sobrio': 'settings.theme_standard',
    monocromo: 'settings.theme_mono',
    punk: 'settings.theme_punk',
    teatro: 'settings.theme_stage',
    custom: 'settings.theme_custom',
  };

  const SWATCH_VARS: Record<UserTheme, string> = {
    'editorial-sobrio': 'var(--swatch-editorial)',
    monocromo: 'var(--swatch-monocromo)',
    punk: 'var(--swatch-punk)',
    teatro: 'var(--swatch-teatro)',
    custom: 'var(--swatch-custom)',
  };

  const HUE_PRESETS = [275, 25, 150, 235, 70, 325] as const;

  function pickTheme(id: ThemeId) {
    theme.setTheme(id);
  }
</script>

<section class="set-group" data-testid="appearance-setting">
  <BlockHead title={t('settings.appearance_title', locale)} />
  <div class="set-group__body">
    <div class="set-row">
      <div class="set-row__lead">
        <div class="set-row__label">{t('shell.theme_mode', locale)}</div>
        <div class="set-row__hint">{t('settings.appearance_mode_hint', locale)}</div>
      </div>
      <div class="set-row__ctrl">
        <ThemeToggle />
      </div>
    </div>

    <div class="set-row">
      <div class="set-row__lead">
        <div class="set-row__label">{t('settings.theme_label', locale)}</div>
        <div class="set-row__hint">{t('settings.theme_hint', locale)}</div>
      </div>
      <div class="set-row__ctrl set-theme__ctrl">
        <div class="set-theme__list" role="radiogroup" aria-label={t('settings.theme_label', locale)}>
          {#each USER_THEMES as id (id)}
            {@const active = theme.theme === id}
            <button
              type="button"
              role="radio"
              aria-checked={active}
              class="set-theme__item"
              class:set-theme__item--active={active}
              onclick={() => pickTheme(id)}
              data-testid={`theme-option-${id}`}
            >
              <span class="set-theme__dot" style:background={SWATCH_VARS[id]} aria-hidden="true"></span>
              <span>{t(LABEL_KEYS[id], locale)}</span>
            </button>
          {/each}
        </div>

        {#if theme.theme === 'custom'}
          <div class="set-theme__custom">
            <label class="set-theme__slider-wrap">
              <span class="set-theme__slider-label">{t('settings.theme_hue', locale)}</span>
              <input
                type="range"
                min="0"
                max="359"
                step="1"
                value={theme.hue}
                class="set-theme__slider"
                oninput={(e) => theme.setHue(Number((e.currentTarget as HTMLInputElement).value))}
                data-testid="theme-hue-slider"
              />
              <span class="set-theme__deg">{theme.hue}°</span>
            </label>
            <div class="set-theme__presets">
              {#each HUE_PRESETS as h (h)}
                <button
                  type="button"
                  class="set-theme__preset"
                  class:set-theme__preset--active={Math.abs(theme.hue - h) <= 5}
                  aria-label={`${h}°`}
                  onclick={() => theme.setHue(h)}
                >
                  {h}°
                </button>
              {/each}
            </div>
          </div>
        {/if}
      </div>
    </div>
  </div>
</section>

<style>
  @layer components {
    .set-theme__ctrl {
      flex-direction: column;
      align-items: stretch;
    }

    .set-theme__list {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-xs);
    }

    .set-theme__item {
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
      min-block-size: var(--control-size-m);
      padding-block: var(--space-2xs);
      padding-inline: var(--space-s);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--btn-border-radius);
      background: var(--bg);
      color: var(--text-color);
      font-size: var(--text-s);
      cursor: pointer;
      transition: background var(--transition), border-color var(--transition);
    }

    .set-theme__item:hover {
      background: var(--bg-hover);
      border-color: var(--border-color-dark);
    }

    .set-theme__item--active {
      border-color: var(--text-color);
      background: var(--bg-light);
      font-weight: 500;
    }

    .set-theme__dot {
      inline-size: var(--dot-m);
      block-size: var(--dot-m);
      border-radius: var(--radius-round);
      border: var(--line-hairline) solid var(--border-color-dark);
      flex-shrink: 0;
    }

    .set-theme__custom {
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
      padding-block-start: var(--space-xs);
    }

    .set-theme__slider-wrap {
      display: flex;
      align-items: center;
      gap: var(--space-s);
    }

    .set-theme__slider-label {
      font-size: var(--text-xs);
      color: var(--text-muted);
    }

    .set-theme__slider {
      flex: 1 1 10rem;
      accent-color: var(--tone-primary-accent);
    }

    .set-theme__deg {
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      color: var(--text-muted);
      min-inline-size: 3ch;
      text-align: end;
    }

    .set-theme__presets {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-xs);
    }

    .set-theme__preset {
      padding: var(--space-2xs) var(--space-xs);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius);
      background: transparent;
      color: var(--text-muted);
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      cursor: pointer;
    }

    .set-theme__preset:hover,
    .set-theme__preset--active {
      border-color: var(--text-color);
      color: var(--text-color);
      background: var(--bg-hover);
    }
  }
</style>
