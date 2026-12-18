// Document outline across every page.
//
// Four guarantees, each of which a screen-reader user depends on:
//
//   1. Exactly one h1 in the DOM. Zero leaves the page unnamed in the
//      outline; two make it ambiguous.
//   2. Every h1 declares its role with data-title-scale. "page" marks a hero
//      title, "inline" one that belongs to its context (a toolbar label, a
//      person's name, a reader-controlled article title), "hidden" a
//      screen-reader-only one. An undeclared h1 fails, so an exception has to
//      be written down rather than merely omitted.
//   3. No visible heading skips a level going down. h1 -> h3 is a skip;
//      h2 -> h1 is not.
//   4. Where the h1 is visible it is the largest heading on the page - a
//      title that renders smaller than its sections reads as a caption.
//   5. Every "page" h1 resolves to the same computed size at the same
//      viewport: one `.page-title` step, not eleven near-misses.
//
// Login and the error shell are checked by 1-4 only; their h1 is a card
// title and a status numeral, not a hero.
import { test, expect } from '@playwright/test';

const PAGES = [
  'index',
  'library',
  'shelf',
  'toc',
  'tale',
  'reader',
  'profile',
  'settings',
  'login',
  'contribution',
  'status',
  '404',
];

const TITLE_SCALES = ['page', 'inline', 'hidden'];

const VIEWPORTS = [
  { name: 'mobile', width: 390, height: 844 },
  { name: 'desktop', width: 1280, height: 800 },
];

const PAGE_QUERY = {
  tale: '?id=seed-tale-01',
  reader: '?tale=seed-tale-01&chapter=0',
};

for (const viewport of VIEWPORTS) {
  test.describe(`Document outline [${viewport.name}]`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });
    test.describe.configure({ timeout: 240_000 });

    test('outline and title scale', async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem('tt_has_visited', 'true'));

      const problems = [];
      const titleSizes = {};

      for (const name of PAGES) {
        // A page that decides it has nothing to show (the reader without a
        // seeded tale) navigates away mid-load, and under parallel load that
        // aborts the first goto. Retry once, then judge what actually landed:
        // a page that redirected is asserting nothing about its own outline.
        const url = `/${name}.html${PAGE_QUERY[name] ?? ''}`;
        for (let attempt = 0; ; attempt += 1) {
          try {
            await page.goto(url, { waitUntil: 'domcontentloaded' });
            break;
          } catch (error) {
            if (attempt >= 1 || !/ERR_ABORTED/.test(error.message)) throw error;
          }
        }
        if (new URL(page.url()).pathname !== `/${name}.html`) continue;
        await page.waitForFunction(() => document.body.classList.contains('booted'), {
          timeout: 20000,
        });

        const page_ = await page.evaluate(() => {
          const all = [...document.querySelectorAll('h1, h2, h3, h4, h5, h6')];
          const visible = all.filter((el) => el.getClientRects().length > 0);
          const px = (el) => parseFloat(getComputedStyle(el).fontSize);
          const h1s = all.filter((el) => el.tagName === 'H1');
          const h1 = h1s[0];

          return {
            h1Count: h1s.length,
            h1Scale: h1 ? h1.getAttribute('data-title-scale') : null,
            h1Visible: h1 ? h1.getClientRects().length > 0 : false,
            h1Size: h1 ? px(h1) : 0,
            largestOther: Math.max(0, ...visible.filter((el) => el !== h1).map(px)),
            outline: visible.map((el) => ({
              level: Number(el.tagName[1]),
              text: (el.textContent || '').trim().slice(0, 40),
            })),
          };
        });

        if (page_.h1Count !== 1) {
          problems.push(`${name}: ${page_.h1Count} h1 elements`);
        }
        if (!TITLE_SCALES.includes(page_.h1Scale)) {
          problems.push(`${name}: h1 has data-title-scale="${page_.h1Scale}"`);
        }
        if (page_.h1Visible && page_.h1Size < page_.largestOther) {
          problems.push(
            `${name}: h1 at ${page_.h1Size}px is smaller than a ${page_.largestOther}px heading`
          );
        }
        if (page_.h1Scale === 'page') {
          titleSizes[name] = page_.h1Size;
        }

        let previous = 0;
        for (const heading of page_.outline) {
          if (previous && heading.level > previous + 1) {
            problems.push(`${name}: h${previous} -> h${heading.level} ("${heading.text}")`);
          }
          previous = heading.level;
        }
      }

      const distinct = [...new Set(Object.values(titleSizes))];
      if (distinct.length > 1) {
        problems.push(
          `page titles differ: ${Object.entries(titleSizes)
            .map(([n, size]) => `${n} ${size}px`)
            .join(', ')}`
        );
      }
      if (Object.keys(titleSizes).length < 2) {
        problems.push('no shared page-title scale was measured');
      }

      await test.info().attach('page-title-sizes', {
        body: JSON.stringify(titleSizes, null, 2),
        contentType: 'application/json',
      });
      expect(problems).toEqual([]);
    });
  });
}
