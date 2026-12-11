#!/usr/bin/env node
/**
 * Measures WCAG 2.2 AA target size (2.5.8, 24x24 CSS px) and the house `.btn`
 * contract (components.css: min-height 44px) on every interactive element of
 * each page. Complements audit-contrast.mjs: same harness, geometry instead of
 * colour, so the audit's touch-target numbers are a command rather than a
 * one-off measurement.
 *
 *   node scripts/audit-targets.mjs
 *   node scripts/audit-targets.mjs --pages index,shelf --json
 *
 * Links flowing inside a sentence are exempt per 2.5.8's inline exception; they
 * are counted separately so the exemption hides nothing.
 *
 * Exits 1 when a page has a violation, so it can gate CI.
 */
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';

const port = Number(readFileSync(new URL('../.dev-port', import.meta.url), 'utf8').trim() || 5173);
const base = process.env.AUDIT_BASE ?? `http://127.0.0.1:${port}`;

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? fallback : args[i + 1];
};
const pages = flag(
  'pages',
  'index,library,shelf,toc,profile,tale,reader,settings,login,contribution'
).split(',');
const asJson = args.includes('--json');

/** Runs in the page: geometry of every visible interactive element. */
function measure() {
  const MIN = 24; // WCAG 2.5.8 AA
  const BTN = 44; // components.css .btn default
  const BTN_SM = 36; // components.css .btn-sm, the one sanctioned smaller step

  const path = (el) => {
    const parts = [];
    for (
      let node = el;
      node && node !== document.body && parts.length < 4;
      node = node.parentElement
    ) {
      parts.unshift(
        node.tagName.toLowerCase() +
          (node.className && typeof node.className === 'string'
            ? '.' + node.className.trim().split(/\s+/).slice(0, 2).join('.')
            : '')
      );
    }
    return parts.join(' > ');
  };

  // 2.5.8 inline exception: an anchor that flows inside a sentence, where its
  // size is constrained by the surrounding line-height.
  const isInlineText = (el) => {
    if (el.tagName !== 'A') return false;
    if (getComputedStyle(el).display !== 'inline') return false;
    const parentText = [...el.parentElement.childNodes]
      .filter((n) => n.nodeType === 3)
      .map((n) => n.textContent.trim())
      .join('');
    return parentText.length > 0;
  };

  const violations = [];
  const inlineExempt = [];
  const srOnly = [];
  let checked = 0;

  const selector =
    'a[href], button, input:not([type="hidden"]), select, textarea, [role="button"], [role="tab"], [role="switch"]';

  for (const el of document.body.querySelectorAll(selector)) {
    const style = getComputedStyle(el);
    if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) === 0)
      continue;
    if (el.closest('[aria-hidden="true"]')) continue;
    const box = el.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) continue;

    const label = (el.getAttribute('aria-label') || el.textContent || el.value || '')
      .trim()
      .slice(0, 40);
    const record = {
      w: Math.round(box.width * 10) / 10,
      h: Math.round(box.height * 10) / 10,
      label,
      selector: path(el),
    };

    // Visually-hidden affordances are keyboard/AT targets, not pointer ones:
    // they are exempt from 2.5.8 only if focusing them reveals a real target.
    // Measured below by actually focusing them.
    if (el.classList.contains('sr-only')) {
      srOnly.push({ ...record, el });
      continue;
    }

    if (isInlineText(el)) {
      inlineExempt.push(record);
      continue;
    }
    checked++;

    // The .btn contract: .btn is 44px, .btn-sm/.btn--sm is the one sanctioned 36px step.
    const isBtn = el.classList.contains('btn');
    const isBtnSm = el.classList.contains('btn-sm') || el.classList.contains('btn--sm');
    const floor = isBtn ? (isBtnSm ? BTN_SM : BTN) : MIN;
    if (box.height + 0.5 < floor || box.width + 0.5 < MIN) {
      violations.push({ ...record, floor });
    }
  }

  // Focus each sr-only target and check it actually becomes usable.
  for (const entry of srOnly) {
    entry.el.focus();
    const box = entry.el.getBoundingClientRect();
    const style = getComputedStyle(entry.el);
    const usable = box.width + 0.5 >= MIN && box.height + 0.5 >= MIN && style.clip === 'auto';
    if (!usable) {
      violations.push({
        w: Math.round(box.width * 10) / 10,
        h: Math.round(box.height * 10) / 10,
        label: entry.label,
        selector: `${entry.selector} (focused sr-only)`,
        floor: MIN,
      });
    }
    entry.el.blur();
  }

  return {
    checked,
    inlineExempt: inlineExempt.length,
    srOnly: srOnly.length,
    violations,
  };
}

const browser = await chromium.launch();
const results = {};
let total = 0;

for (const page of pages) {
  const context = await browser.newContext();
  // Without tt_has_visited every page redirects a fresh context to login.html,
  // so the whole run would measure the login gate once per page name.
  await context.addInitScript(() => localStorage.setItem('tt_has_visited', 'true'));
  const tab = await context.newPage();
  await tab.goto(`${base}/${page}.html`, { waitUntil: 'load' });
  await tab.waitForTimeout(600); // let anonymous auth settle and render the first state
  const result = await tab.evaluate(measure);
  results[page] = result;
  total += result.violations.length;
  await context.close();
}

await browser.close();

if (asJson) {
  console.log(JSON.stringify({ base, total, results }, null, 2));
} else {
  console.log(`base: ${base}\n`);
  for (const [page, r] of Object.entries(results)) {
    console.log(
      `${page.padEnd(13)} ${String(r.violations.length).padStart(3)} fail  ${String(r.checked).padStart(4)} checked  ${r.inlineExempt} inline-exempt  ${r.srOnly} sr-only`
    );
    for (const v of r.violations.slice(0, 8)) {
      console.log(`   ${v.w}x${v.h} (need ${v.floor}h)  "${v.label}"  ${v.selector}`);
    }
    if (r.violations.length > 8) console.log(`   ... ${r.violations.length - 8} more`);
  }
  console.log(`\ntotal: ${total}`);
}

process.exit(total > 0 ? 1 : 0);
