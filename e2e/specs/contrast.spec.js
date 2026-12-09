// Measured-contrast spec for populated pages.
//
// scripts/audit-contrast.mjs measures the static shell of each page, which is
// enough for chrome but not for anything rendered from Firestore — tale cards,
// comment lists, chapter lists, the reader body. Those render only against a
// populated backend, so this spec runs against the Firebase emulators seeded
// by e2e/seed-emulator.mjs and refuses to measure anything else: a run whose
// project id is not a demo-* id could quietly be pointing production data at
// a contrast report and the failure list would be meaningless.
//
// Run under the emulators, the same way CI does:
//
//   npx firebase emulators:exec --only firestore,auth --project demo-taletranscend \
//     "node e2e/seed-emulator.mjs && npm run e2e -- e2e/specs/contrast.spec.js --project=chromium"
import { test, expect } from '@playwright/test';
import { measureContrast } from '../../scripts/lib/contrast.mjs';

const PROJECT_ID =
  process.env.VITE_FIREBASE_PROJECT_ID ?? process.env.GCLOUD_PROJECT ?? 'demo-taletranscend';
const EMULATOR_ON = process.env.VITE_FIREBASE_USE_EMULATOR === 'true';
const IS_DEMO = PROJECT_ID.startsWith('demo-');

const POPULATED = [
  {
    name: 'index (trending cards)',
    url: '/index.html',
    populated: '#trending-grid > .tale-card, #trending-grid > .home-tale-card',
  },
  {
    name: 'library (tale cards)',
    url: '/library.html',
    populated: '#cards-grid [data-id]',
  },
  {
    name: 'shelf (bookmarks)',
    url: '/shelf.html',
    populated: '#shelf-grid [data-id]',
    needsUserScope: true,
  },
  {
    name: 'toc (chronicle index)',
    url: '/toc.html',
    populated: '.toc-chronicle-item',
  },
  {
    name: 'tale (chapters and comments)',
    url: '/tale.html?id=seed-tale-01',
    reveal: '[data-tab="comments"]',
    populated: '#comments-list > *',
  },
  {
    name: 'reader (chapter body)',
    url: '/reader.html?taleId=seed-tale-01&chapterId=0',
    populated: '#article-body p, #article-body h2, #article-body h3',
  },
  {
    name: 'profile (identity pillar)',
    url: '/profile.html',
    populated: '.identity-card',
    needsUserScope: true,
  },
];

const THEMES = ['light', 'dark', 'transcendental'];

test.describe('Populated-page contrast (WCAG 2.2 AA)', () => {
  test.describe.configure({ timeout: 120_000 });

  test.skip(
    !(EMULATOR_ON && IS_DEMO),
    `refusing to measure against ${PROJECT_ID} — this spec only runs against the Firebase ` +
      `emulators. Start them and seed first: npx firebase emulators:exec --only firestore,auth ` +
      `--project demo-taletranscend "node e2e/seed-emulator.mjs && npm run e2e -- e2e/specs/contrast.spec.js"`
  );

  for (const theme of THEMES) {
    for (const { name, url, populated, reveal, needsUserScope } of POPULATED) {
      test(`${name} [${theme}]`, async ({ page }) => {
        await page.addInitScript((value) => {
          localStorage.setItem('tt_has_visited', 'true');
          localStorage.setItem('tt_app_theme', value);
        }, theme);
        await page.goto(url, { waitUntil: 'domcontentloaded' });

        if (needsUserScope) {
          await seedUserScope(page);
        }

        // Some content lives behind a tab; switching to it is part of reaching
        // the populated state, not an extra interaction under test.
        if (reveal) {
          await page.waitForSelector(reveal, { timeout: 20000 });
          await page.locator(reveal).first().click();
        }

        // Populated state first: measuring an empty shell would pass while
        // saying nothing about the cards a reader actually sees.
        await page.waitForSelector(populated, { timeout: 45000 });
        const count = await page.locator(populated).count();
        expect(count, `nothing rendered into ${populated}`).toBeGreaterThan(0);

        // Measure the settled paint: a running colour transition reports an
        // intermediate blend that no reader ever sees for long enough to read.
        await page.addStyleTag({
          content:
            '*, *::before, *::after { transition: none !important; animation: none !important; }',
        });
        await page.waitForTimeout(150);

        const failures = await measureContrast(page);
        await test.info().attach('contrast-failures', {
          body: JSON.stringify({ theme, url, failures }, null, 2),
          contentType: 'application/json',
        });
        for (const f of failures) {
          console.log(
            `${theme} ${name}: ${f.ratio}:1 (need ${f.required}) "${f.text}" ${f.color} on ${f.background} ${f.selector}`
          );
        }
        expect(failures).toEqual([]);
      });
    }
  }
});

/**
 * Bookmarks and the identity pillar are user-scoped, so they only render for
 * the anonymous uid the page signed in as. The page reports that uid in
 * appState; seed documents under it through the emulator's admin bypass, then
 * reload so the page fetches them.
 */
async function seedUserScope(page) {
  const uid = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const deadline = Date.now() + 15000;
        const tick = () => {
          if (window.__ttUserId) return resolve(window.__ttUserId);
          if (Date.now() > deadline) return resolve(null);
          setTimeout(tick, 100);
        };
        tick();
      })
  );
  if (!uid) test.skip(true, 'page never reported an anonymous uid; user-scoped set not seeded');

  const root = 'v1/taletranscend/projects/v1';
  const base = `http://127.0.0.1:8080/v1/projects/demo-taletranscend/databases/(default)/documents`;
  const patch = (path, fields) =>
    fetch(`${base}/${path}`, {
      method: 'PATCH',
      headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields }),
    });

  const now = new Date().toISOString();
  const profile = await patch(`${root}/users/${uid}`, userFields(now));
  if (!profile.ok) throw new Error(`seed user ${uid} failed: ${profile.status}`);

  const bookmark = await patch(`${root}/users/${uid}/bookmarks/seed-tale-01`, {
    taleId: { stringValue: 'seed-tale-01' },
    taleTitle: { stringValue: 'Ember Archive Tale 01' },
    authorName: { stringValue: 'Ember Scribe' },
    era: { stringValue: 'Second Age' },
    coverUrl: { stringValue: '' },
    chapterCount: { integerValue: '1' },
    synopsis: { stringValue: 'Seeded tale for the contrast harness.' },
    bookmarkedAt: { timestampValue: now },
    createdAt: { timestampValue: now },
  });
  if (!bookmark.ok) throw new Error(`seed bookmark failed: ${bookmark.status}`);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('body.booted', { timeout: 20000 });
}

function userFields(now) {
  const str = (value) => ({ stringValue: value });
  return {
    name: str('Ember Reader'),
    bio: str('Seeded reader for the contrast harness.'),
    role: str('reader'),
    createdAt: { timestampValue: now },
  };
}
