// Child pages are entered from a parent and carry their own sticky header plus
// a back control. They must never mount the global nav, and must never load the
// global-nav stylesheet that styles it.

import { test, expect } from '@playwright/test';

const CHILD_PAGES = [
  { path: '/profile.html', back: '#profile-back-btn' },
  { path: '/shelf.html', back: '#btn-back' },
  { path: '/contribution.html', back: '#btn-back' },
  { path: '/tale.html?id=tale-008', back: '#btn-back-nav' },
];

for (const { path, back } of CHILD_PAGES) {
  test(`${path} mounts no global nav and keeps its own back control`, async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('tt_has_visited', 'true'));
    await page.goto(path, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('body.booted', { timeout: 20000 });

    expect(new URL(page.url()).pathname, `redirected to ${page.url()}`).not.toBe('/login.html');

    await expect(page.locator('#app-nav')).toHaveCount(0);
    await expect(page.locator('#app-dock')).toHaveCount(0);
    await expect(page.locator(back)).toBeVisible();

    const navRules = await page.evaluate(() =>
      [...document.styleSheets].some((sheet) => {
        try {
          return [...sheet.cssRules].some((rule) => rule.selectorText?.includes('.app-nav'));
        } catch {
          return false;
        }
      })
    );
    expect(navRules).toBe(false);
  });
}
