/**
 * THE PHONE GUARD (ADR-248). Marco uses Zerø Tour every day on an iPhone, and the
 * small things that went wrong there (Safari zooming into the login, a
 * «Close» that read as «closed», a strip cut by the screen's edge, pills,
 * a day that opened something else) came back after each fix because no
 * test looked at a phone. This one does, at 390 px with a touch screen, and
 * only reads: it writes nothing.
 *
 * Since S11 (ADR-287) it also looks at the records and the vistazos (a
 * performance, a conversation, an organization, a person, a show, a line, a
 * trip's vistazo), and at every control a finger presses: 44 px or more,
 * counting the invisible reach a control draws around itself (`::after`,
 * base.css). A link inside a sentence is exempt, as WCAG exempts it.
 *
 * Runs against a deployed origin, like the rest of the suite.
 */
import { devices, expect, test, type Page } from '@playwright/test';
import { waitForLoaded } from './loaded';
import { openDayWith } from './agenda-open';

const EMAIL = process.env.PW_TEST_EMAIL ?? '';
const PASSWORD = process.env.PW_TEST_PASSWORD ?? '';
// The fixture's space; a local run against another dataset names its own (PW_SCOPE).
const SCOPE = `scope=${process.env.PW_SCOPE ?? 's:playwright'}`;
const LENSES = ['/app/today', '/app/planner', '/app/conversations', '/app/books'];

/** What is wrong with the page on a phone, in words (empty = nothing). */
async function phoneFaults(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const vw = window.innerWidth;
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
    };
    if (document.documentElement.scrollWidth > vw + 1) {
      out.push(`the page is ${document.documentElement.scrollWidth}px wide on a ${vw}px screen`);
    }
    for (const el of document.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=hidden]), textarea, select')) {
      if (!visible(el)) continue;
      const fs = parseFloat(getComputedStyle(el).fontSize);
      if (fs < 16) out.push(`a field at ${fs}px (Safari zooms under 16): ${el.outerHTML.slice(0, 80)}`);
    }
    for (const el of document.querySelectorAll('[class*="chip--"]')) {
      if (!visible(el)) continue;
      const r = parseFloat(getComputedStyle(el).borderTopLeftRadius);
      if (r > 8) out.push(`a pill (radius ${r}px): ${(el.textContent ?? '').trim().slice(0, 40)}`);
    }
    for (const el of document.querySelectorAll('main button, main a')) {
      if (!visible(el)) continue;
      const text = (el.textContent ?? '').trim();
      if (/^(Close|Cerrar|Tanca|Fermer)$/.test(text)) out.push(`a «${text}» on the page`);
    }
    // The sections at the foot are fixed, so a word past the edge does not
    // widen the page: each one is measured, whole and inside the screen.
    for (const a of document.querySelectorAll('[data-testid="lens-nav"] a')) {
      if (!visible(a)) continue;
      const word = a.querySelector('.lensswitch__word') ?? a;
      const r = word.getBoundingClientRect();
      if (r.left < 0 || r.right > vw + 0.5 || word.scrollWidth > word.clientWidth + 1) {
        out.push(`a section cut by the edge: ${(a.textContent ?? '').trim()}`);
      }
    }
    // A finger's reach (S11): the box, or the reach its ::after/::before draws.
    const reach = (el: Element) => {
      const r = el.getBoundingClientRect();
      let w = r.width;
      let h = r.height;
      // A pseudo's insets are from its containing block: the element when it
      // is positioned, else its nearest positioned ancestor (a stretched link).
      let cb: Element | null = el;
      while (cb && cb !== document.body && getComputedStyle(cb).position === 'static') cb = cb.parentElement;
      // The padding box (what absolute insets measure from), not the border box.
      const holder = (cb ?? el) as HTMLElement;
      const box = { width: holder.clientWidth || r.width, height: holder.clientHeight || r.height };
      for (const pseudo of ['::after', '::before']) {
        const s = getComputedStyle(el, pseudo);
        if (s.content === 'none' || s.content === 'normal' || s.position !== 'absolute') continue;
        const [t, b, l, rr] = [s.top, s.bottom, s.left, s.right].map(parseFloat);
        if (![t, b, l, rr].every(Number.isFinite)) continue;
        w = Math.max(w, box.width - l - rr);
        h = Math.max(h, box.height - t - b);
      }
      return { w, h };
    };
    // The thumb's island (ADR-305) lives outside `main`, and is touched most:
    // the chip, the field, your monogram at the capsule's end (drawn at 28,
    // ADR-306) and the «+», each with the finger's 44.
    // And the four sections under it.
    for (const el of document.querySelectorAll('main button, main a[href], main [role="button"], main summary, .shell__isle button, [data-testid="lens-nav"] a')) {
      if (!visible(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.width <= 2 || r.height <= 2) continue;
      const parent = el.parentElement;
      const inSentence =
        getComputedStyle(el).display === 'inline' &&
        parent !== null &&
        /^(P|LI|DD|TD|SPAN)$/.test(parent.tagName) &&
        (parent.textContent ?? '').trim().length > (el.textContent ?? '').trim().length + 3;
      if (inSentence) continue;
      const { w, h } = reach(el);
      if (w < 43.5 || h < 43.5) {
        out.push(`a control ${Math.round(w)}×${Math.round(h)} px: ${(el.textContent || el.getAttribute('aria-label') || el.className).toString().trim().slice(0, 40)}`);
      }
    }
    return out;
  });
}

test.describe('The phone (ADR-248)', () => {
  test.skip(!EMAIL || !PASSWORD, 'Set PW_TEST_EMAIL / PW_TEST_PASSWORD.');
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  for (const lens of LENSES) {
    test(`${lens} fits a phone: no field under 16 px, no pill, no «Close», nothing past the edge`, async ({ page }) => {
      await page.goto(`${lens}?${SCOPE}`);
      await waitForLoaded(page);
      expect(await phoneFaults(page)).toEqual([]);
    });
  }

  // S11 (ADR-287): the records and the vistazos, found from the lenses so the
  // fixture's own rows are the ones measured.
  const RECORDS: { name: string; from: string; link: RegExp }[] = [
    { name: 'a performance', from: '/app/planner?view=agenda', link: /\/performance\// },
    { name: 'a conversation', from: '/app/conversations', link: /\/conversation\// },
    { name: 'an organization', from: '/app/conversations', link: /\/organization\// },
    { name: 'a show', from: '/app/books', link: /\/project\/[^/?]+$/ },
    { name: 'a line', from: '/app/books', link: /\/line\// },
    { name: 'a vistazo', from: '/app/planner?view=agenda', link: /[?&]peek=/ },
  ];
  for (const r of RECORDS) {
    test(`${r.name} fits a phone and every control takes a finger`, async ({ page }) => {
      await page.goto(`${r.from}${r.from.includes('?') ? '&' : '?'}${SCOPE}`);
      await waitForLoaded(page);
      // The Agenda's records are in the open day (ADR-332 § 4): a row opens it.
      if (r.from.includes('view=agenda')) await openDayWith(page, r.link.source.includes('peek') ? 'a[href*="peek="]' : 'a[href*="/performance/"]');
      const hrefs = await page.locator('main a[href]').evaluateAll((as) => as.map((a) => a.getAttribute('href') ?? ''));
      const href = hrefs.find((h) => r.link.test(h));
      test.skip(!href, `no ${r.name} in the fixture's lens`);
      await page.goto(href!.includes('scope=') ? href! : `${href}${href!.includes('?') ? '&' : '?'}${SCOPE}`);
      await waitForLoaded(page);
      expect(await phoneFaults(page)).toEqual([]);
    });
  }

  test('in «Coming up» the date opens the Day and each thing its own pase (04-12)', async ({ page }) => {
    await page.goto(`/app/today?${SCOPE}`);
    await waitForLoaded(page);
    const tiles = page.getByTestId('desk-tile');
    if ((await tiles.count()) === 0) return;
    await expect(tiles.first()).not.toHaveAttribute('href', /./);
    await expect(tiles.first().getByTestId('desk-tile-day')).toHaveAttribute('href', /^\/app\/planner\?view=day&d=\d{4}-\d{2}-\d{2}$/);
    const row = tiles.first().getByTestId('desk-tile-row').first();
    if ((await row.count()) === 0) return;
    await expect(row).not.toHaveAttribute('href', /\/app\/planner\?view=day/);
  });

  test('what you see: rows drawn at 44, none on another, the chosen one in view and focused (ADR-313)', async ({ page }) => {
    await page.goto(`/app/today?${SCOPE}`);
    await waitForLoaded(page);
    await page.locator('.shell__isle').getByRole('button', { name: /^What you see: / }).click();
    const menu = page.locator('.menu:has(.pick__row)');
    await expect(menu).toBeVisible();
    const rows = await menu.locator('.pick__row').evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return { top: r.top, bottom: r.bottom, height: r.height, text: (el.textContent ?? '').trim().slice(0, 30) };
      }),
    );
    expect(rows.length).toBeGreaterThan(0);
    for (const [i, r] of rows.entries()) {
      expect(r.height, `«${r.text}» drawn at the finger's 44`).toBeGreaterThanOrEqual(43.5);
      if (i > 0) expect(r.top, `«${r.text}» does not ride on the row above`).toBeGreaterThanOrEqual(rows[i - 1].bottom - 0.5);
    }
    // It opens on what you see: focused, and inside the list's view.
    const chosen = menu.locator('[role="menuitemradio"][aria-checked="true"]');
    await expect(chosen).toBeFocused();
    await expect(chosen).toBeInViewport();
    expect(await phoneFaults(page)).toEqual([]);
  });

  test('a date opens in place: no Day screen and no Back (ADR-249)', async ({ page }) => {
    const day = new Date().toISOString().slice(0, 10);
    await page.goto(`/app/planner?view=day&d=${day}&${SCOPE}`);
    await waitForLoaded(page);
    // The person's own drawing (Agenda or Month), with that day open in it.
    await expect(page).toHaveURL(/view=(agenda|month)/);
    await expect(page.getByTestId('day-open').first()).toBeVisible();
    await expect(page.getByTestId('day-back')).toHaveCount(0);
    expect(await phoneFaults(page)).toEqual([]);
  });
});

// An iPhone's screen and user agent, in this project's browser (a describe
// cannot switch the browser type).
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const { defaultBrowserType: _browser, ...IPHONE } = devices['iPhone 13'];

test.describe('The login on an iPhone (ADR-248)', () => {
  test.use({ ...IPHONE, storageState: { cookies: [], origins: [] } });

  test('fields at 16 px and no zoom on focus', async ({ page }) => {
    await page.goto('/login');
    await expect(page.locator('input[type="email"]')).toBeVisible();
    expect(await phoneFaults(page)).toEqual([]);
    await expect(page.locator('meta[name="viewport"]')).toHaveAttribute('content', /maximum-scale=1/);
  });
});
