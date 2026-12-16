// Production-build timing proof for the cross-document transition machinery.
//
// Everything else runs against the Vite dev server, which injects styles as
// JS: the parser-blocking head scripts and the boot gate have never been
// proven against a real bundled CSS + deferred module, where first paint can
// precede module init. This spec serves the built `dist/` (`vite preview`)
// and asserts the two things the browser needs before it captures the new
// snapshot: `data-nav-dir` is already stamped, and the page has revealed.
//
// Run: npm run build, then E2E_PREVIEW=1 npm run e2e -- e2e/specs/production-build.spec.js

import { test, expect } from '@playwright/test';

test.skip(
  !process.env.E2E_PREVIEW,
  'set E2E_PREVIEW=1 and build first: npm run build && E2E_PREVIEW=1 npm run e2e -- e2e/specs/production-build.spec.js'
);

async function stateAtDomContentLoaded(page, url) {
  await page.addInitScript(() => {
    new Promise((resolve) => {
      if (document.readyState !== 'loading') resolve();
      else document.addEventListener('DOMContentLoaded', resolve, { once: true });
    }).then(() => {
      window.__ttAtDcl = {
        navDir: document.documentElement.dataset.navDir ?? null,
        booted: document.body.classList.contains('booted'),
        hasPageSwapEvent: 'PageSwapEvent' in window,
        scripts: Array.from(document.scripts)
          .filter((s) => !s.src)
          .map((s) => s.textContent),
      };
    });
  });
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  return page.evaluate(() => window.__ttAtDcl ?? null);
}

test.describe('production build transition timing', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      try {
        localStorage.setItem('tt_has_visited', 'true');
      } catch {
        // ignore: the assertions below fail loudly instead
      }
    });
  });

  test('library is already stamped at DOMContentLoaded @chromium', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'chromium', 'direction stamps are Chromium-only');
    const state = await stateAtDomContentLoaded(page, '/library.html');

    expect(state, 'page never reported its DOMContentLoaded state').not.toBeNull();
    expect(state.hasPageSwapEvent, 'cross-document transitions unsupported; stamp check moot').toBe(
      true
    );
    // The stamp is written by the parser-blocking head script, so it must be
    // present the moment DOMContentLoaded fires — before any module runs.
    // (`booted` is asserted separately: a cold load must keep the curtain.)
    expect(state.navDir, `navDir at DOMContentLoaded (${state.navDir})`).toBe('forward');
    expect(state.booted, 'a cold load must keep the curtain, not reveal early').toBe(false);
  });

  test('an internal navigation reveals by DOMContentLoaded @chromium', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'chromium', 'early reveal needs PageSwapEvent');
    test.skip(!process.env.E2E_PREVIEW, 'production server not selected');

    // Enter from another page of the same origin through a real link, so the
    // destination document carries a same-origin referrer (page.goto does not).
    await page.goto('/library.html', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('body.booted', { timeout: 15000 });

    await page.evaluate(() => {
      const a = document.createElement('a');
      a.href = '/tale.html?id=tale-008';
      document.body.appendChild(a);
      a.click();
    });
    await page.waitForFunction(
      () => document.body.classList.contains('booted'),
      { timeout: 1400 },
      'internal navigation never revealed inside the 1.5s fallback window'
    );
    const state = await page.evaluate(() => ({
      navDir: document.documentElement.dataset.navDir ?? null,
      booted: document.body.classList.contains('booted'),
      referrer: document.referrer,
    }));

    expect(state.referrer).toContain('/library.html');
    expect(state.booted, 'internal navigation must reveal at DOMContentLoaded').toBe(true);
    expect(state.navDir, `navDir after internal push (${state.navDir})`).toBe('forward');
  });

  test('a tale URL carries the inlined gate and stamp scripts @chromium', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'chromium', 'direction stamps are Chromium-only');
    const state = await stateAtDomContentLoaded(page, '/library.html');

    expect(state).not.toBeNull();
    expect(
      state.scripts.some((s) => s.includes('tt-nav-dir')),
      'direction stamp inlined'
    ).toBe(true);
    expect(
      state.scripts.some((s) => s.includes('PageSwapEvent') && s.includes('booted')),
      'boot gate inlined'
    ).toBe(true);
    // Minified: no comment lines survive the plugin's strip.
    expect(
      state.scripts.every((s) => !/\n\s*(?:\/\/|\/\*)/.test(s)),
      'head scripts minified'
    ).toBe(true);
  });
});
