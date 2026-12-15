// Child-page layered transitions: cross-document View Transitions slide a
// standalone page in over the shell on entry and out on Back. The direction
// stamps (data-nav-dir on <html>) are the input contract; the rules in
// base.css turn that into a slide. These tests assert both: the stamp the
// parser-blocking head script sets, and that the direction-keyed CSS rule is
// actually wired to the expected keyframe. Animation timing is Chromium-only;
// cold-load and deep-link behaviour must hold everywhere (Firefox falls back
// to normal loads, which is correct there).

import { test, expect } from '@playwright/test';

// Card clicks need an authenticated uid, which the dev server only resolves
// against the seeded Firebase emulators (same guard as e2e/specs/contrast.spec.js).
const PROJECT_ID =
  process.env.VITE_FIREBASE_PROJECT_ID ?? process.env.GCLOUD_PROJECT ?? 'demo-taletranscend';
const EMULATOR_ON = process.env.VITE_FIREBASE_USE_EMULATOR === 'true';
const SEEDED = PROJECT_ID.startsWith('demo-') && EMULATOR_ON;
const NEEDS_SEEDED =
  'needs seeded emulator data: npx firebase emulators:exec ... "node e2e/seed-emulator.mjs && npm run e2e"';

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

// Returns the cssText of the direction-keyed rule for `pseudo`, or null.
// Rules live inside `@media (prefers-reduced-motion: no-preference)`, so the
// walk recurses into grouping rules.
async function directionRule(page, dir, pseudo) {
  return page.evaluate(
    ({ d, p }) => {
      const walk = (rules) => {
        for (const rule of Array.from(rules || [])) {
          const sel = rule.selectorText || '';
          if (sel.includes('data-nav-dir') && sel.includes(d) && sel.includes(p)) {
            return rule.cssText;
          }
          if (rule.cssRules) {
            const hit = walk(rule.cssRules);
            if (hit) return hit;
          }
        }
        return null;
      };
      for (const sheet of Array.from(document.styleSheets)) {
        try {
          const hit = walk(sheet.cssRules);
          if (hit) return hit;
        } catch {
          // Cross-origin stylesheet: not ours.
        }
      }
      return null;
    },
    { d: dir, p: pseudo }
  );
}

// Enters a tale the way a user does. Card clicks live behind anonymous auth
// (setupCardInteractions only binds once a uid exists), so under the plain
// dev server the click can be a no-op; navigate via the tale URL instead,
// which still exercises the cross-document push + head stamp. The back
// handler binds synchronously at module init (src/pages/tale/tale.js), so no
// settle window is needed.
async function firstTaleId(page) {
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
  return taleId;
}

async function goLibraryToTale(page) {
  const taleId = await firstTaleId(page);
  await page.goto(`/tale.html?id=${encodeURIComponent(taleId)}`);
  await page.waitForSelector('body.booted');
}

test.describe('child page transitions', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(VISITED);
  });

  test('library to tale: forward stamp and forward slide CSS @chromium', async ({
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
    // The stamp is only useful if base.css turns it into a slide.
    const rule = await directionRule(page, 'forward', '::view-transition-new(root)');
    expect(rule).toContain('tt-slide-in-right');
  });

  test('tale back button returns to library with a back stamp and slide-out CSS @chromium', async ({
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
    const rule = await directionRule(page, 'back', '::view-transition-old(root)');
    expect(rule).toContain('tt-slide-out-right');
  });

  test('deep-linked tale back lands on library and consumes the flag', async ({ page }) => {
    // Fresh context, no referrer: safeNavigateBack's assign fallback sets
    // the tt-nav-dir flag, which the destination's head stamp reads once.
    // The id comes from the grid so the test holds under any seeded backend.
    const taleId = await firstTaleId(page);
    await page.goto(`/tale.html?id=${encodeURIComponent(taleId)}`);
    await page.waitForSelector('body.booted');

    await page.click('#btn-back-nav');
    await page.waitForURL(/library\.html/);
    await page.waitForSelector('body.booted');

    expect(await page.evaluate(() => sessionStorage.getItem('tt-nav-dir'))).toBeNull();
    // The flag must also have produced a back stamp where activation exists.
    if (await hasActivation(page)) {
      expect(await page.evaluate(() => document.documentElement.dataset.navDir)).toBe('back');
    }
  });

  test('card click enters the tale through the real router path @chromium', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'chromium', 'direction assertions are Chromium-only');
    test.skip(!SEEDED, NEEDS_SEEDED);

    await page.goto('/library.html');
    await page.waitForSelector('body.booted');
    const card = page.locator('#cards-grid .tale-card:not(.animate-pulse)').first();
    await expect(card).toBeVisible({ timeout: 15000 });

    await card.click();

    await page.waitForURL(/\/tales\/|tale\.html\?id=/, { timeout: 15000 });
    await page.waitForSelector('body.booted');
    if (await hasActivation(page)) {
      expect(await page.evaluate(() => document.documentElement.dataset.navDir)).toBe('forward');
    }
  });

  test('reveals at DOMContentLoaded even when tale data is slow @chromium', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'chromium', 'timing assertion is Chromium-only');
    test.skip(!SEEDED, NEEDS_SEEDED);

    await page.goto('/library.html');
    await page.waitForSelector('body.booted');
    const card = page.locator('#cards-grid .tale-card:not(.animate-pulse)').first();
    await expect(card).toBeVisible({ timeout: 15000 });

    // Hold every Firestore tale read for five seconds. The gate's 1.5s
    // fallback would reveal the page by then, so revealing faster proves the
    // same-origin DOMContentLoaded path ran — the snapshot is real content.
    await page.route('**/documents/**/public/data/tales/**', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 5000));
      await route.continue();
    });

    const start = Date.now();
    await card.click();
    await page.waitForSelector('body.booted', { timeout: 4000 });
    const elapsed = Date.now() - start;

    expect(elapsed).toBeLessThan(1400);
  });

  test('cold load keeps the boot curtain until booted', async ({ page }) => {
    await page.goto('/library.html', { waitUntil: 'commit' });
    // The gate hides content before booted; once booted it must be visible.
    await page.waitForSelector('body.booted');
    await expect(page.locator('main#main-content')).toBeVisible();
  });

  test('reduced motion: no directional slide animation runs @chromium', async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== 'chromium',
      'reduced-motion slide assertions are Chromium-only'
    );
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await goLibraryToTale(page);

    const state = await page.evaluate(() => ({
      reduce: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      slides: document
        .getAnimations()
        .map((a) => a.animationName || '')
        .filter((name) => name.startsWith('tt-slide')),
    }));
    expect(state.reduce).toBe(true);
    expect(state.slides).toEqual([]);
  });
});
