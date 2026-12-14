// Child-page layered transitions: cross-document View Transitions slide a
// standalone page in over the shell on entry and out on Back. The direction
// stamps (data-nav-dir on <html>) are the observable contract; the CSS in
// base.css consumes them. Animation assertions are Chromium-only; cold-load
// and deep-link behaviour must hold everywhere (Firefox falls back to
// normal loads, which is correct there).

import { test, expect } from '@playwright/test';

const VISITED = () => {
  try {
    localStorage.setItem('tt_has_visited', 'true');
  } catch {
    // ignore: the URL/nav assertions below fail loudly instead
  }
};

async function hasActivation(page) {
  return page.evaluate(() => Boolean(window.navigation?.activation));
}

// Enters a tale the way a user does. Card clicks live behind anonymous auth
// (setupCardInteractions only binds once a uid exists), so under the plain
// dev server the click can be a no-op; navigate via the tale URL instead,
// which still exercises the cross-document push + pagereveal direction.
async function goLibraryToTale(page) {
  await page.goto('/library.html');
  await page.waitForSelector('body.booted');
  await expect(page.locator('#cards-grid .tale-card:not(.animate-pulse)').first()).toBeVisible({
    timeout: 15000,
  });
  const taleId = await page.evaluate(() => {
    const card = document.querySelector('#cards-grid .tale-card:not(.animate-pulse)');
    return card?.dataset?.id ?? null;
  });
  if (!taleId) {
    throw new Error('library rendered no tale card to enter');
  }
  await page.goto(`/tale.html?id=${encodeURIComponent(taleId)}`);
  await page.waitForSelector('body.booted');
  // The back-button handler binds after auth/data resolves (setupTaleBackButton
  // runs late in tale.js init, after readyReveal). Wait until it is live:
  // a click before binding falls through to the raw href (a plain push).
  // The back handler binds synchronously at module init now; a short
  // settle covers slow dev-server module loads. (Previously it bound
  // after async data load, racing body.booted and losing the traversal.)
  await page.waitForTimeout(300);
}

test.describe('child page transitions', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(VISITED);
  });

  test('library to tale: data-nav-dir=forward is set on the tale page @chromium', async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== 'chromium',
      'direction assertions are Chromium-only; other engines use normal loads'
    );
    await goLibraryToTale(page);

    if (!(await hasActivation(page))) {
      test.skip(true, 'navigation.activation unavailable in this Chromium build');
    }
    expect(await page.evaluate(() => document.documentElement.dataset.navDir)).toBe('forward');
  });

  test('tale back button returns to library and sets data-nav-dir=back @chromium', async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== 'chromium',
      'direction assertions are Chromium-only; other engines use normal loads'
    );
    await goLibraryToTale(page);

    await page.click('#btn-back-nav');
    await page.waitForURL(/library\.html/);
    await page.waitForSelector('body.booted');

    if (!(await hasActivation(page))) {
      test.skip(true, 'navigation.activation unavailable in this Chromium build');
    }
    expect(await page.evaluate(() => document.documentElement.dataset.navDir)).toBe('back');
  });

  test('deep-linked tale back lands on library (flag path)', async ({ page }) => {
    // Fresh context, no referrer: safeNavigateBack's assign fallback sets
    // the tt-nav-dir flag, which the destination reads exactly once.
    await page.goto('/tale.html?id=tale-008');
    await page.waitForSelector('body.booted');

    await page.click('#btn-back-nav');
    await page.waitForURL(/library\.html/);
    await page.waitForSelector('body.booted');

    expect(await page.evaluate(() => sessionStorage.getItem('tt-nav-dir'))).toBeNull();
  });

  test('cold load keeps the boot curtain until booted', async ({ page }) => {
    await page.goto('/library.html', { waitUntil: 'commit' });
    // The gate hides content before booted; once booted it must be visible.
    await page.waitForSelector('body.booted');
    await expect(page.locator('main#main-content')).toBeVisible();
  });

  test('reduced motion: no directional slide is applied @chromium', async ({ page }, testInfo) => {
    test.skip(
      testInfo.project.name !== 'chromium',
      'reduced-motion slide assertions are Chromium-only'
    );
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await goLibraryToTale(page);

    // The @view-transition opt-in lives inside no-preference, so under
    // reduced motion no slide keyframe runs: the new page settles at rest.
    const transform = await page.evaluate(
      () => getComputedStyle(document.documentElement).transform
    );
    expect(transform).toBe('none');
  });
});
