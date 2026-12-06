/**
 * Theme — two orthogonal axes.
 *
 *   theme  → palette / fonts / identity     ('editorial-sobrio', and 'stress')
 *   mode   → luminance scheme               ('light' | 'dark' | 'system')
 *
 * ONE STYLE (tarea 132): the account menu offers the mode only. The other
 * styles it used to list are gone; a browser that saved one of them falls
 * back to the default, silently, and its key is cleared. `stress` stays: it
 * is the crash test of the tokens (tokens.css § stress), set by hand and
 * never offered.
 *
 * 'system' follows `prefers-color-scheme` live (subscribes to changes).
 * Until the user picks anything explicit, the saved mode defaults to
 * 'system' so the OS preference is respected end-to-end.
 *
 * DOM is in sync via two attributes on <html>:
 *   data-theme="X"        (absent when theme === 'editorial-sobrio')
 *   data-mode="dark"      (absent when resolved mode is light)
 *
 * Persistence: two localStorage keys (`zerotour_theme`, `zerotour_mode`).
 * First-paint flip is done by the inline script in app.html — this
 * module keeps the store reactive after that.
 *
 * View Transitions API: any DOM swap is wrapped in
 * `document.startViewTransition()` when available for a smooth fade.
 */

import { getContext, onDestroy, setContext } from 'svelte';

export type ThemeMode = 'light' | 'dark' | 'system';
export type ThemeId = 'editorial-sobrio' | 'monocromo' | 'punk' | 'teatro' | 'custom' | 'stress';
type ResolvedMode = 'light' | 'dark';

const MODE_KEY = 'zerotour_mode';
const THEME_KEY = 'zerotour_theme';
const HUE_KEY = 'zerotour_theme_hue';
export const DEFAULT_THEME: ThemeId = 'editorial-sobrio';
export const DEFAULT_THEME_HUE = 275;

/** Themes offered in settings (192). `stress` stays hidden for testing. */
export const USER_THEMES: readonly Exclude<ThemeId, 'stress'>[] = [
	'editorial-sobrio',
	'monocromo',
	'punk',
	'teatro',
	'custom',
];

function systemPrefersDark(): boolean {
	if (typeof matchMedia === 'undefined') return false;
	return matchMedia('(prefers-color-scheme: dark)').matches;
}

function readSavedMode(): ThemeMode {
	if (typeof localStorage === 'undefined') return 'system';
	const raw = localStorage.getItem(MODE_KEY);
	if (raw === 'light' || raw === 'dark' || raw === 'system') return raw;
	return 'system';
}

/** The styles that exist. Anything else saved is a style that was removed. */
const THEMES = new Set<string>([...USER_THEMES, 'stress']);

/** A saved style that no longer exists is the default; its key goes. */
export function knownTheme(saved: string | null): ThemeId {
	return saved && THEMES.has(saved) ? (saved as ThemeId) : DEFAULT_THEME;
}

export function normalizeHue(raw: number | string | null | undefined): number {
	if (raw === null || raw === undefined || raw === '') return DEFAULT_THEME_HUE;
	const n = typeof raw === 'number' ? raw : Number(raw);
	if (!Number.isFinite(n)) return DEFAULT_THEME_HUE;
	const mod = Math.round(n) % 360;
	return mod < 0 ? mod + 360 : mod;
}

function readSavedTheme(): ThemeId {
	if (typeof localStorage === 'undefined') return DEFAULT_THEME;
	const saved = localStorage.getItem(THEME_KEY);
	const theme = knownTheme(saved);
	if (saved && theme !== saved) localStorage.removeItem(THEME_KEY);
	return theme;
}

function readSavedHue(): number {
	if (typeof localStorage === 'undefined') return DEFAULT_THEME_HUE;
	const saved = localStorage.getItem(HUE_KEY);
	return saved === null ? DEFAULT_THEME_HUE : normalizeHue(saved);
}

function resolveMode(mode: ThemeMode): ResolvedMode {
	return mode === 'system' ? (systemPrefersDark() ? 'dark' : 'light') : mode;
}

function applyMode(resolved: ResolvedMode): void {
	if (typeof document === 'undefined') return;
	if (resolved === 'dark') {
		document.documentElement.setAttribute('data-mode', 'dark');
	} else {
		document.documentElement.removeAttribute('data-mode');
	}
}

function applyTheme(theme: ThemeId): void {
	if (typeof document === 'undefined') return;
	if (theme && theme !== DEFAULT_THEME) {
		document.documentElement.setAttribute('data-theme', theme);
	} else {
		document.documentElement.removeAttribute('data-theme');
	}
}

function applyHue(hue: number): void {
	if (typeof document === 'undefined') return;
	document.documentElement.style.setProperty('--theme-hue', String(hue));
}

function startSwap(fn: () => void): void {
	const doc = document as Document & {
		startViewTransition?: (cb: () => void) => unknown;
	};
	if (typeof doc.startViewTransition === 'function') {
		doc.startViewTransition(fn);
	} else {
		fn();
	}
}

class ThemeStore {
	mode = $state<ThemeMode>('system');
	theme = $state<ThemeId>(DEFAULT_THEME);
	hue = $state<number>(DEFAULT_THEME_HUE);
	resolvedMode = $derived<ResolvedMode>(resolveMode(this.mode));

	constructor(initialMode: ThemeMode, initialTheme: ThemeId, initialHue: number) {
		this.mode = initialMode;
		this.theme = initialTheme;
		this.hue = initialHue;
	}

	setMode(mode: ThemeMode): void {
		this.mode = mode;
		if (typeof localStorage !== 'undefined') {
			localStorage.setItem(MODE_KEY, mode);
		}
		startSwap(() => applyMode(resolveMode(mode)));
	}

	setTheme(next: string): void {
		const theme = knownTheme(next);
		this.theme = theme;
		if (typeof localStorage !== 'undefined') {
			if (theme === DEFAULT_THEME) localStorage.removeItem(THEME_KEY);
			else localStorage.setItem(THEME_KEY, theme);
		}
		startSwap(() => {
			applyTheme(theme);
			if (theme === 'custom') applyHue(this.hue);
		});
	}

	setHue(next: number): void {
		const hue = normalizeHue(next);
		this.hue = hue;
		if (typeof localStorage !== 'undefined') {
			localStorage.setItem(HUE_KEY, String(hue));
		}
		applyHue(hue);
		if (this.theme !== 'custom') {
			this.setTheme('custom');
		}
	}

	/** Flip light ↔ dark based on what's currently visible (ignores 'system' saved state). */
	toggle(): void {
		this.setMode(this.resolvedMode === 'dark' ? 'light' : 'dark');
	}
}

const KEY = Symbol('theme');

export function provideTheme(): ThemeStore {
	const store = new ThemeStore(readSavedMode(), readSavedTheme(), readSavedHue());
	setContext(KEY, store);

	// When mode === 'system', subscribe to OS changes so the app flips live.
	if (typeof matchMedia !== 'undefined') {
		const mq = matchMedia('(prefers-color-scheme: dark)');
		const onSchemeChange = () => {
			if (store.mode === 'system') {
				startSwap(() => applyMode(systemPrefersDark() ? 'dark' : 'light'));
			}
		};
		mq.addEventListener('change', onSchemeChange);
		// setContext runs during component init, so onDestroy is valid here:
		// drop the listener when the providing component tears down.
		onDestroy(() => mq.removeEventListener('change', onSchemeChange));
	}

	return store;
}

export function useTheme(): ThemeStore {
	const store = getContext<ThemeStore | undefined>(KEY);
	if (!store) throw new Error('useTheme() called outside provideTheme()');
	return store;
}
