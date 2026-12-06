// Apply theme + mode BEFORE first paint to avoid FOIC.
//
// Served as a static file (script-src 'self' covers it) rather than inline:
// kit.csp does NOT scan the app.html template for inline scripts, so an
// inline block would be refused under our nonce/hash CSP on SSR pages. A
// static synchronous <script src> runs before the body paints just like the
// inline version did, with no CSP hash to keep in sync.
//
// Mirrors $lib/theme.svelte.ts. Two axes: data-theme (palette/fonts) +
// data-mode (light/dark). Mode: 'light' | 'dark' | 'system'. 'system' (or no
// saved value) follows prefers-color-scheme live; explicit light/dark wins.
(function () {
  // The dressing-room screen (214): a public sheet with `?pared=1` is dark
  // from the first paint, whatever the mode (tokens.css, `data-surface`), and
  // so is the phone's bar around it (the screen's ground, `--dark-base`, as
  // hex). Each bar keeps its own colour in `data-content`, for the page to
  // give back when it draws a sheet after all ($lib/wall-surface). Apart, so
  // blocked storage cannot stop it.
  try {
    if (location.pathname.indexOf('/public/roadsheet/') === 0 && /[?&]pared=1(&|$)/.test(location.search)) {
      document.documentElement.setAttribute('data-surface', 'wall');
      var metas = document.querySelectorAll('meta[name="theme-color"]');
      for (var i = 0; i < metas.length; i++) {
        metas[i].setAttribute('data-content', metas[i].getAttribute('content') || '');
        metas[i].setAttribute('content', '#1a1814');
      }
    }
  } catch (e) {}
  try {
    var root = document.documentElement;
    // Token themes (tarea 192): five user themes plus the hidden crash test `stress`.
    var theme = localStorage.getItem('zerotour_theme');
    if (
      theme === 'monocromo' ||
      theme === 'punk' ||
      theme === 'teatro' ||
      theme === 'custom' ||
      theme === 'stress'
    ) {
      root.setAttribute('data-theme', theme);
      if (theme === 'custom') {
        var hue = Number(localStorage.getItem('zerotour_theme_hue'));
        if (isFinite(hue)) root.style.setProperty('--theme-hue', String(((Math.round(hue) % 360) + 360) % 360));
      }
    } else if (theme) {
      localStorage.removeItem('zerotour_theme');
    }
    var saved = localStorage.getItem('zerotour_mode');
    var mode = saved === 'light' || saved === 'dark' ? saved : 'system';
    var dark =
      mode === 'dark' ||
      (mode === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    if (dark) root.setAttribute('data-mode', 'dark');
    // An app open (the home-screen icon lands on `/`, a reload on /app): the
    // boot skeleton shows until the frame has something to draw ($lib/boot).
    var path = location.pathname;
    if (path === '/' || path === '/app' || path.indexOf('/app/') === 0) root.setAttribute('data-boot', '');
  } catch (e) {}
})();

// NO ZOOM ON A FIELD IN SAFARI (24-11-2026, Marco: «en la página de login me
// sigue ampliando Safari»). The fields are 16 px on a touch screen (base.css),
// yet Safari still zooms in when its own page zoom («aA») is under 100 %, or
// a field's text lands a hair under 16 px. On iOS only, `maximum-scale=1`
// stops that zoom on focus; iOS keeps pinch-zoom for the person regardless
// (it ignores the limit for gestures since iOS 10). Not on Android, where
// Chrome would honour it and take pinch-zoom away.
(function () {
  try {
    var ua = navigator.userAgent;
    var ios = /iPhone|iPad|iPod/.test(ua) || (ua.indexOf('Macintosh') > -1 && navigator.maxTouchPoints > 1);
    var meta = ios ? document.querySelector('meta[name="viewport"]') : null;
    if (meta && meta.content.indexOf('maximum-scale') === -1) meta.content += ', maximum-scale=1';
  } catch (e) {}
  // The web fonts, without holding the first paint (app.html says why).
  try {
    var fonts = document.createElement('link');
    fonts.rel = 'stylesheet';
    fonts.href =
      'https://fonts.googleapis.com/css2?family=Outfit:wght@400&family=Newsreader:ital,opsz,wght@0,6..72,400..600;1,6..72,400..600&family=Inter:wght@400..600&family=JetBrains+Mono:wght@400;500&display=swap';
    document.head.appendChild(fonts);
  } catch (e) {}
})();

// A stale page reloads itself (20-11-2026, «la aplicación no me abre»).
//
// The service worker serves an app open (`/`, `/app…`) from the page it saved
// last time and fetches the new one behind it (stale-while-revalidate). That
// saved page was fetched in the background, so the code it names was never
// downloaded; after another deploy those hashed files are gone from the
// server and the open stops on the skeleton. When a module of the app fails
// to load, reload once: by then the service worker holds the current page.
// At most once every 30 s, so an offline open does not loop.
(function () {
  var KEY = 'zerotour_stale_reload';
  function moduleFailed(reason) {
    var m = String((reason && (reason.message || reason)) || '');
    return /dynamically imported module|Importing a module script failed|_app\/immutable/i.test(m);
  }
  function reloadOnce() {
    try {
      var last = Number(sessionStorage.getItem(KEY)) || 0;
      if (Date.now() - last < 30000) return false;
      sessionStorage.setItem(KEY, String(Date.now()));
    } catch (e) {
      return false;
    }
    location.reload();
    return true;
  }
  // Vite's preload helper: a route's code or its CSS failed to load.
  window.addEventListener('vite:preloadError', function (e) {
    if (reloadOnce()) e.preventDefault();
  });
  // The start script's own imports (entry/start, entry/app).
  window.addEventListener('unhandledrejection', function (e) {
    if (moduleFailed(e.reason)) reloadOnce();
  });
})();
