#!/usr/bin/env node
/**
 * Measures WCAG 2.2 AA contrast on every visible text node of each page, in a
 * chosen interface theme. The design audit's contrast numbers were measured by
 * hand once; this script makes the measurement repeatable so a regression is a
 * command, not a review comment.
 *
 *   node scripts/audit-contrast.mjs                      # light theme, default pages
 *   node scripts/audit-contrast.mjs --theme transcendental --pages index,library
 *   node scripts/audit-contrast.mjs --json                # machine-readable
 *
 * Exits 1 when a page has failures, so it can gate CI.
 *
 * The measurement itself lives in scripts/lib/contrast.mjs, shared with
 * e2e/specs/contrast.spec.js, which measures populated pages.
 */
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { measurePage } from './lib/contrast.mjs';

const port = Number(readFileSync(new URL('../.dev-port', import.meta.url), 'utf8').trim() || 5173);
const base = process.env.AUDIT_BASE ?? `http://127.0.0.1:${port}`;

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? fallback : args[i + 1];
};
const theme = flag('theme', 'light');
const pages = flag(
  'pages',
  'index,library,shelf,toc,profile,tale,reader,settings,login,contribution'
).split(',');
const asJson = args.includes('--json');

const browser = await chromium.launch();
const results = {};
let total = 0;

for (const page of pages) {
  const context = await browser.newContext();
  // Without tt_has_visited every page redirects a fresh context to login.html,
  // so the whole run would measure the login gate once per page name.
  await context.addInitScript((value) => {
    localStorage.setItem('tt_has_visited', 'true');
    localStorage.setItem('tt_app_theme', value);
  }, theme);
  const tab = await context.newPage();
  const errors = [];
  tab.on('pageerror', (e) => errors.push(String(e)));
  await tab.goto(`${base}/${page}.html`, { waitUntil: 'load' });
  await tab.waitForTimeout(600); // let anonymous auth settle and render the first state
  const result = await tab.evaluate(measurePage);
  results[page] = { ...result, errors: errors.length };
  total += result.failures.length;
  await context.close();
}

await browser.close();

if (asJson) {
  console.log(JSON.stringify({ theme, base, total, results }, null, 2));
} else {
  console.log(`theme: ${theme}   base: ${base}\n`);
  for (const [page, r] of Object.entries(results)) {
    const worst = r.failures.slice(0, 5);
    console.log(
      `${page.padEnd(13)} ${String(r.failures.length).padStart(3)} fail  ${String(r.checked).padStart(4)} checked  ${r.skipped} gradient-skipped  ${r.errors} js-errors`
    );
    for (const f of worst) {
      console.log(
        `   ${String(f.ratio).padStart(5)}:1 (need ${f.required})  "${f.text}"  ${f.color} on ${f.background}  ${f.selector}`
      );
    }
    if (r.failures.length > worst.length)
      console.log(`   ... ${r.failures.length - worst.length} more`);
  }
  console.log(`\ntotal: ${total}`);
}

process.exit(total > 0 ? 1 : 0);
