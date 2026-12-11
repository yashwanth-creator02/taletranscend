import { test, expect } from '@playwright/test';

/**
 * A class assembled in JavaScript only renders if the compiled stylesheet has
 * a rule for it. Nothing else catches a typo or a class dropped by Tailwind's
 * scanner: the element exists, the layout silently degrades, and no assertion
 * on text or ARIA notices. This walks the stylesheets the page actually loaded
 * and fails on a card class that has no rule at all.
 */

const PAGES = [
  { path: '/index.html', classes: ['home-tale-card'] },
  { path: '/library.html', classes: ['tale-card'] },
  { path: '/shelf.html', classes: ['shelf-card'] },
];

for (const { path, classes } of PAGES) {
  test(`${path} renders cards whose classes have stylesheet rules`, async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('tt_has_visited', 'true'));
    await page.goto(path, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.body.classList.contains('booted'), {
      timeout: 20000,
    });

    const missing = await page.evaluate((wanted) => {
      const selectorTexts = [];
      for (const sheet of document.styleSheets) {
        let rules;
        try {
          rules = sheet.cssRules;
        } catch {
          continue; // cross-origin sheet, not ours to inspect
        }
        const walk = (list) => {
          for (const rule of list) {
            if (rule.selectorText) selectorTexts.push(rule.selectorText);
            if (rule.cssRules) walk(rule.cssRules); // nested at-rules
          }
        };
        walk(rules);
      }
      return wanted.filter((cls) => !selectorTexts.some((sel) => sel.includes(`.${cls}`)));
    }, classes);

    expect(missing).toEqual([]);
  });
}
