#!/usr/bin/env node
/**
 * scripts/lint-tokens.mjs
 *
 * Fails the build if a raw colour literal appears anywhere it shouldn't.
 *
 * The design system is only "centralized" for as long as nobody re-inlines
 * `rgba(99, 102, 241, 0.12)` into a page stylesheet during a late-night fix.
 * This is the thing that keeps it true — a comment at the top of tokens.css
 * asking people nicely does not survive contact with a deadline.
 *
 * Two files are allowed to contain raw colour, for reasons documented at the
 * bottom of tokens.css:
 *   - tokens.css        the primitives themselves have to be written somewhere
 *   - reader-themes.css twelve complete alternative palettes
 */

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tokeniseValue } from './lib/css-token-literals.mjs';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');

const ALLOWLIST = new Set(['src/assets/css/tokens.css', 'src/assets/css/reader-themes.css']);

/** The ladder itself and the alternative palettes are not call sites. */
const SKIP_TOKEN_LITERALS = ALLOWLIST;

/** Colour literals. Space-separated `rgb(R G B / A)` is the token syntax, so
 *  it is deliberately not matched — only the legacy comma form and hex. */
const PATTERNS = [
  { re: /#[0-9a-fA-F]{3,8}\b/g, what: 'hex colour' },
  { re: /rgba\s*\(/g, what: 'rgba() literal' },
  { re: /hsla?\s*\(\s*\d/g, what: 'hsl() literal' },
];

/** Stock Tailwind palette utilities are the pre-bridge vocabulary: they are
 *  hard-coded to one theme's colours, so `text-slate-400` stays grey when the
 *  light theme needs dark ink. The bridge in base.css maps the semantic
 *  equivalents (`text-ink-soft`, `bg-surface-2`, `border-line`); every call
 *  site was migrated to it, and this stops the palette creeping back in.
 *  The lookbehind keeps project class names like `.hover-text-red` out of it. */
const PALETTE_RE =
  /(?<![\w-])(?:text|bg|border|ring|fill|stroke|divide|from|via|to)-(?:slate|zinc|gray|neutral|stone|indigo|amber|emerald|rose|red|orange|yellow|lime|green|teal|cyan|sky|blue|violet|purple|fuchsia|pink)-\d{2,3}(?:\/[\w.[\]]+)?/g;

function walk(dir, exts, out = []) {
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === 'dist' || entry.startsWith('.')) continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, exts, out);
    else if (exts.includes(extname(full))) out.push(full);
  }
  return out;
}

const violations = [];

for (const file of walk(join(ROOT, 'src'), ['.css'])) {
  const rel = relative(ROOT, file).split('\\').join('/');
  if (ALLOWLIST.has(rel)) continue;

  const lines = readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, i) => {
    // Skip comments — explaining a colour is not the same as using one.
    const code = line.replace(/\/\*.*?\*\//g, '');
    if (code.trim().startsWith('*') || code.trim().startsWith('/*')) return;
    if (code.includes('fonts.googleapis.com')) return;

    for (const { re, what } of PATTERNS) {
      re.lastIndex = 0;
      const match = re.exec(code);
      if (match) violations.push({ rel, line: i + 1, what, text: match[0] });
    }
  });
}

// Spacing and radius: a literal that is exactly a rung of the ladder must use
// the token, because the two values are identical and the literal is what
// drifts when the scale changes. Values with no rung stay literals - the ladder
// is not being grown to accommodate every one-off measurement, and a page that
// genuinely needs a new step adds it in tokens.css first, as with colour.
{
  const DECLARATION = /(^|[\s;{])([a-z-]+)\s*:\s*([^;{}]+);/g;
  for (const file of walk(join(ROOT, 'src/assets/css'), ['.css'])) {
    const rel = relative(ROOT, file).split('\\').join('/');
    if (SKIP_TOKEN_LITERALS.has(rel)) continue;

    const css = readFileSync(file, 'utf8');
    let m;
    while ((m = DECLARATION.exec(css))) {
      const found = tokeniseValue(m[2], m[3].trim());
      if (!found) continue;
      const line = css.slice(0, m.index + m[1].length).split('\n').length;
      for (const { token, literal } of found) {
        violations.push({
          rel,
          line,
          what: `${m[2]} literal with a token`,
          text: `${literal} -> var(${token})`,
        });
      }
    }
  }
}

// Font families follow the same rule as colour: the three stacks in tokens.css
// are the vocabulary, and a page declaring its own is how the app ended up with
// seven spellings of "serif" and a `var(--font-cinzel)` that was never defined.
// Only tokens.css may name a family.
{
  const FONT_FAMILY = /(^|[\s;{])font-family\s*:\s*([^;{}]+);/g;
  for (const file of walk(join(ROOT, 'src/assets/css'), ['.css'])) {
    const rel = relative(ROOT, file).split('\\').join('/');
    if (SKIP_TOKEN_LITERALS.has(rel)) continue;
    const css = readFileSync(file, 'utf8');
    let m;
    while ((m = FONT_FAMILY.exec(css))) {
      const value = m[2].trim();
      if (/^(?:var\(--[\w-]*font[\w-]*(?:,\s*[\w-]+)?\)|inherit|unset|initial)$/i.test(value))
        continue;
      violations.push({
        rel,
        line: css.slice(0, m.index + m[1].length).split('\n').length,
        what: 'font stack declared outside tokens.css',
        text: value.slice(0, 60),
      });
    }
  }
}

// Palette classes live in markup and in the JS that renders it, not in the
// stylesheets, so this check has to reach beyond `.css`. Block comments are
// blanked (preserving line numbers) because the migration notes name the old
// classes on purpose.
const blankComments = (text) =>
  text
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/^[ \t]*\/\/.*$/gm, (m) => ' '.repeat(m.length));

for (const file of walk(join(ROOT, 'src'), ['.css', '.html', '.js', '.ts'])) {
  const rel = relative(ROOT, file).split('\\').join('/');
  if (ALLOWLIST.has(rel)) continue;

  const lines = blankComments(readFileSync(file, 'utf8')).split('\n');
  lines.forEach((line, i) => {
    PALETTE_RE.lastIndex = 0;
    const match = PALETTE_RE.exec(line);
    if (match)
      violations.push({ rel, line: i + 1, what: 'Tailwind palette utility', text: match[0] });
  });
}

if (violations.length === 0) {
  console.log(
    '✓ token lint: no raw colour, spacing, radius or font literals outside the design system'
  );
  process.exit(0);
}

console.error(`\n✗ token lint: ${violations.length} raw colour literal(s) found\n`);
for (const v of violations) {
  console.error(`  ${v.rel}:${v.line}  ${v.what}  ${v.text}`);
}
console.error('\n  Use a token from src/assets/css/tokens.css instead.');
console.error('  If you need a colour that has no token yet, add it there first.\n');
process.exit(1);
