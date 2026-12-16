// The shell contract in e2e form: chrome stays mounted across shell pages, the
// standalone profile page is always a full load, and the palette works on both.
import { test, expect } from '@playwright/test';

const VISITED = () => {
  try {
    localStorage.setItem('tt_has_visited', 'true');
  } catch {
    // ignore: the URL assertions below fail loudly instead
  }
};

test.describe('shell soft navigation', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(VISITED);
  });

  test('keeps the chrome mounted and only swaps main content', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    // Prime both shell pages; the router only soft-navigates a target the
    // session has already loaded once.
    for (const path of ['/library.html', '/index.html']) {
      await page.goto(path);
      await page.waitForSelector('body.booted');
    }

    await page.evaluate(() => {
      window.__shellMarker = 'kept';
    });

    await page.click('#app-nav a[href="/library.html"]');
    await page.waitForURL('**/library.html');
    await expect(page.locator('#library-main')).toBeVisible();

    expect(await page.evaluate(() => window.__shellMarker)).toBe('kept');
    await expect(page.locator('#app-nav')).toHaveCount(1);
    await expect(page.locator('#app-dock')).toHaveCount(1);
    await expect(page.locator('main#main-content')).toHaveCount(1);

    // The swap replaces every node inside main, so the returned page has to
    // re-render itself: cards, not skeletons, and the era bar rebuilt.
    await expect(page.locator('#cards-grid .tale-card:not(.animate-pulse)').first()).toBeVisible({
      timeout: 15000,
    });
    await expect(page.locator('#cards-grid .animate-pulse')).toHaveCount(0);
    await expect(page.locator('#era-filter-bar [data-era]').first()).toBeVisible();

    await page.click('#app-nav a[href="/index.html"]');
    await page.waitForURL(/index\.html$/);
    expect(await page.evaluate(() => window.__shellMarker)).toBe('kept');

    // And the return trip back to Library repeats the soft path.
    await page.click('#app-nav a[href="/library.html"]');
    await page.waitForURL('**/library.html');
    await expect(page.locator('#cards-grid .tale-card:not(.animate-pulse)').first()).toBeVisible({
      timeout: 15000,
    });
  });

  test('drops the shell when a dock link leaves for a standalone page', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 780 });
    await page.goto('/library.html');
    await page.waitForSelector('body.booted');
    await page.evaluate(() => {
      window.__shellMarker = 'kept';
    });

    await page.click('#app-dock a[href="/shelf.html"]');
    await page.waitForURL('**/shelf.html');
    await page.waitForSelector('body.booted');

    // Full document load: the marker is gone and no chrome was carried over.
    expect(await page.evaluate(() => window.__shellMarker)).toBeUndefined();
    await expect(page.locator('#app-nav')).toHaveCount(0);
    await expect(page.locator('#app-dock')).toHaveCount(0);
    await expect(page.locator('#btn-back')).toBeVisible();
  });

  test('opens the command palette with Ctrl+K on shell and standalone pages', async ({ page }) => {
    for (const path of ['/index.html', '/profile.html']) {
      await page.goto(path);
      await page.waitForSelector('body.booted');
      await page.keyboard.press('Control+k');
      await expect(page.locator('#nav-command-palette')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.locator('#nav-command-palette')).toBeHidden();
    }
  });
});
