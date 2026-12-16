import { defineConfig, devices } from '@playwright/test';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const DEV_PORT = (() => {
  const override = Number.parseInt(process.env.E2E_PORT ?? '', 10);
  if (Number.isInteger(override) && override > 0 && override < 65536) return override;
  try {
    const raw = fs.readFileSync(path.join(__dirname, '.dev-port'), 'utf-8').trim();
    const port = Number.parseInt(raw, 10);
    if (Number.isInteger(port) && port > 0 && port < 65536) return port;
  } catch {
    // ignore missing .dev-port
  }
  return 5173;
})();

const BASE_URL = `http://127.0.0.1:${DEV_PORT}`;

// Production-build runs (e2e/specs/production-build.spec.js) need a static
// server, not the dev one: only `vite preview` proves the head scripts land
// before first paint with real bundled CSS. `E2E_PREVIEW=1` switches the web
// server to the built `dist/`; build first with `npm run build`.
const PREVIEW_PORT = DEV_PORT + 1 <= 65535 ? DEV_PORT + 1 : 4173;
const BASE_URL_PREVIEW = `http://127.0.0.1:${PREVIEW_PORT}`;

export default defineConfig({
  testDir: './e2e',
  timeout: 30 * 1000,
  expect: { timeout: 5000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: 'html',
  use: {
    actionTimeout: 0,
    baseURL: process.env.E2E_PREVIEW ? BASE_URL_PREVIEW : BASE_URL,
    trace: 'on-first-retry',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'Mobile Chrome', use: { ...devices['Pixel 7'] } },
    { name: 'Mobile Safari', use: { ...devices['iPhone 14'] } },
  ],
  webServer: process.env.E2E_PREVIEW
    ? {
        command: `npx vite preview --host 127.0.0.1 --port ${PREVIEW_PORT}`,
        url: `${BASE_URL_PREVIEW}/library.html`,
        reuseExistingServer: !process.env.CI,
        timeout: 120 * 1000,
        env: { E2E_PREVIEW_PORT: String(PREVIEW_PORT) },
      }
    : {
        command: `npx vite --host 127.0.0.1 --port ${DEV_PORT}`,
        url: `${BASE_URL}/library.html`,
        reuseExistingServer: !process.env.CI,
        timeout: 120 * 1000,
      },
});
