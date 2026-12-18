import { test, expect } from '@playwright/test';

test.describe('Service status page', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      try {
        localStorage.setItem('tt_has_visited', 'true');
      } catch {
        // Ignore storage restrictions.
      }
    });
  });

  test('renders the Firestore copy and a reset time from the stored context', async ({ page }) => {
    await page.addInitScript(() => {
      sessionStorage.setItem(
        'tt_quota_context',
        JSON.stringify({
          kind: 'quota',
          service: 'firestore',
          code: 'resource-exhausted',
          reason: 'resource-exhausted',
          detectedAt: Date.now(),
          resetAt: Date.now() + 3 * 60 * 60 * 1000,
          source: '/library.html',
        })
      );
    });

    await page.goto('/status.html?kind=quota&service=firestore', {
      waitUntil: 'domcontentloaded',
    });

    await expect(page.locator('#status-title')).toHaveText('Daily Firestore allowance reached');
    await expect(page.locator('#status-reset')).toBeVisible();
    await expect(page.locator('#status-reset')).toContainText(/Resets around/);
    await expect(page.locator('#status-reset')).toContainText(/PST|PDT|GMT/);
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator('h1')).toHaveAttribute('data-title-scale', 'page');
  });

  test('makes no request to Firebase services', async ({ page }) => {
    const hits = [];
    page.on('request', (request) => {
      if (
        /firestore\.googleapis\.com|identitytoolkit\.googleapis\.com|securetoken\.googleapis\.com|firebaseinstallations\.googleapis\.com|firebaseio\.com/.test(
          request.url()
        )
      ) {
        hits.push(request.url());
      }
    });

    await page.goto('/status?kind=quota&service=firestore', { waitUntil: 'networkidle' });

    expect(hits).toEqual([]);
  });

  test('a past reset time shows the restored copy', async ({ page }) => {
    await page.addInitScript(() => {
      sessionStorage.setItem(
        'tt_quota_context',
        JSON.stringify({
          kind: 'quota',
          service: 'firestore',
          code: 'resource-exhausted',
          reason: 'resource-exhausted',
          detectedAt: Date.now(),
          resetAt: Date.now() - 60_000,
          source: '/library.html',
        })
      );
    });

    await page.goto('/status.html?kind=quota&service=firestore', {
      waitUntil: 'domcontentloaded',
    });

    await expect(page.locator('#status-title')).toHaveText('The allowance should be restored');
    await expect(page.locator('#status-reset')).toContainText(/Was due around/);
  });

  test('Try again clears the context and guard, then returns to the source', async ({ page }) => {
    await page.addInitScript(() => {
      // Only seed on the status document; the destination load must not re-seed.
      if (location.pathname !== '/status.html') return;
      sessionStorage.setItem(
        'tt_quota_context',
        JSON.stringify({
          kind: 'quota',
          service: 'firestore',
          code: 'resource-exhausted',
          reason: 'resource-exhausted',
          detectedAt: Date.now(),
          resetAt: Date.now() + 3 * 60 * 60 * 1000,
          source: '/library.html?via=status',
        })
      );
      sessionStorage.setItem('tt_quota_shown', 'firestore:1');
    });

    await page.goto('/status.html?kind=quota&service=firestore', {
      waitUntil: 'domcontentloaded',
    });
    await page.locator('[data-status-retry]').click();

    await page.waitForURL('**/library.html?via=status');
    expect(new URL(page.url()).pathname).toBe('/library.html');
    const stored = await page.evaluate(() => ({
      context: sessionStorage.getItem('tt_quota_context'),
      guard: sessionStorage.getItem('tt_quota_shown'),
    }));
    expect(stored).toEqual({ context: null, guard: null });
  });
});
