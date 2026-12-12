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

// ── Surface opacity ──────────────────────────────────────────────────────
// Every surface in the transcendental theme is a pane over the atmosphere, so
// an area fill that resolves to an opaque primitive is a regression to the
// solid slab this theme was built to remove. The page floor is the exception,
// as are the reader and login worlds (they own their palettes) and print.
//
// Scanned declaration by declaration, not line by line: a `background` whose
// value wraps onto following lines is the exact shape that hid two slabs.
{
  const WORLDS = new Set([
    'src/assets/css/pages/reader.css',
    'src/assets/css/pages/login.css',
    'src/assets/css/print.css',
  ]);
  const FLOOR = /^(?:html|body)\b/;
  const OPAQUE_ALIAS = /var\(--(?:bg-base|grey-950|grey-900|grey-850|surface-veil)\)/;
  // A backdrop has to be *dark* to count as opaque. A light composition is a
  // tint over a dark floor even at high alpha.
  const OPAQUE_COMPOSITION =
    /rgb\(var\(--(?:bg-base|bg-overlay|dark)-rgb\)\s*\/\s*(?:0?\.(?:8[5-9]|9\d?)|1(?:\.0+)?)\s*\)|rgb\(\s*\d+\s+\d+\s+\d+\s*\/\s*(?:0?\.(?:8[5-9]|9\d?)|1(?:\.0+)?)\s*\)/;

  // Ratchet: this list may only shrink. A key that stops covering a real
  // opaque declaration fails the lint, so the exemption cannot outlive its
  // reason.
  const EXEMPT = new Map([
    ['.skip-link', 'focus target that must stay opaque over arbitrary content'],
    ['.dev-badge', 'dev-only marker'],
    ['.atmosphere-base', 'the atmosphere is the ground the panes sit on'],
    ['.modal-overlay', 'dialog scrim: its job is to hide what is behind it'],
    ['.command-overlay', 'dialog scrim: its job is to hide what is behind it'],
    ['.hero-cover-backdrop-overlay', 'scrim that keeps hero text off the cover art'],
    ['.home-hero__glow', 'hero glow fading into the page floor'],
    ['.reliquary-item__pill', 'label scrim held over artwork so its text stays legible'],
    ['.shelf-card__media', 'scrim under cover art'],
  ]);

  const blankComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));

  // Prelude stack: a declaration block's full selector chain decides its theme,
  // not the last line before the brace.
  function blocks(css) {
    const out = [];
    const stack = [];
    let prelude = '';
    let quote = null;
    for (let i = 0; i < css.length; i++) {
      const ch = css[i];
      if (quote) {
        prelude += ch;
        if (ch === quote && css[i - 1] !== '\\') quote = null;
        continue;
      }
      if (ch === "'" || ch === '"') {
        quote = ch;
        prelude += ch;
        continue;
      }
      if (ch === '{') {
        stack.push({ prelude: prelude.trim(), from: i + 1 });
        prelude = '';
      } else if (ch === '}') {
        const top = stack.pop();
        if (top && !top.prelude.startsWith('@')) {
          out.push({
            chain: [...stack.map((b) => b.prelude), top.prelude],
            body: css.slice(top.from, i),
            offset: top.from,
          });
        }
        prelude = '';
      } else if (ch === ';') {
        prelude = '';
      } else {
        prelude += ch;
      }
    }
    return out;
  }

  function declarations(body) {
    const out = [];
    let depth = 0;
    let current = '';
    let start = 0;
    let quote = null;
    const push = () =>
      out.push({ text: current, at: start, props: [...current.matchAll(/--[\w-]+/g)] });
    for (let i = 0; i < body.length; i++) {
      const ch = body[i];
      if (quote) {
        current += ch;
        if (ch === quote && body[i - 1] !== '\\') quote = null;
        continue;
      }
      if (ch === "'" || ch === '"') {
        quote = ch;
        current += ch;
        continue;
      }
      if (ch === '(') depth++;
      else if (ch === ')') depth--;
      else if (ch === ';' && depth === 0) {
        push();
        current = '';
        start = i + 1;
        continue;
      }
      current += ch;
    }
    if (current.trim()) push();
    return out
      .map(({ text, at }) => {
        const colon = text.indexOf(':');
        if (colon < 0) return null;
        // The property is the token immediately before the colon, so a
        // surviving comment or a stray prefix cannot rename it.
        const head = text.slice(0, colon).trim();
        const match = /--[\w-]+$|[\w-]+$/.exec(head);
        return match ? { prop: match[0], value: text.slice(colon + 1).trim(), at, text } : null;
      })
      .filter(Boolean);
  }

  // A selector list is exempt only when every branch is: `body, .card` is not a
  // floor rule, and one transcendental branch is enough to make a slab.
  function branches(chain) {
    const parts = chain.filter((p) => !p.startsWith('@'));
    if (parts.length === 0) return [];
    const last = parts[parts.length - 1];
    const parents = parts.slice(0, -1);
    return last
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((branch) => [...parents, branch].join(' '));
  }

  const lineAt = (css, offset) => css.slice(0, offset).split('\n').length;
  const used = new Set();

  for (const file of walk(join(ROOT, 'src/assets/css'), ['.css'])) {
    const rel = relative(ROOT, file).split('\\').join('/');
    if (WORLDS.has(rel)) continue;

    const css = readFileSync(file, 'utf8');
    for (const block of blocks(blankComments(css))) {
      if (block.chain.some((p) => /^@-?\w*-?keyframes/.test(p))) continue;

      const contexts = branches(block.chain);
      if (contexts.length === 0) continue;
      const ownKey = (context) => [...EXEMPT.keys()].find((key) => context.includes(key));
      // The floor is the element itself, not an ancestor: 'body .card' is a card.
      const target = (context) =>
        context
          .split(/[\s>+~]+/)
          .filter(Boolean)
          .pop() || '';
      const exemptOf = (context) =>
        FLOOR.test(target(context)) ||
        /data-app-theme='(?:light|dark)'/.test(context) ||
        ownKey(context);

      for (const decl of declarations(block.body)) {
        if (!/^background(?:-color|-image)?$/.test(decl.prop)) continue;
        if (!OPAQUE_ALIAS.test(decl.value) && !OPAQUE_COMPOSITION.test(decl.value)) continue;

        const open = contexts.filter((context) => !exemptOf(context));
        const keys = contexts.map(ownKey).filter(Boolean);
        if (open.length === 0) {
          keys.forEach((key) => used.add(key));
          continue;
        }
        violations.push({
          rel,
          line: lineAt(css, block.offset + decl.at),
          what: 'opaque surface fill',
          text: `${open.join(', ')} -> ${decl.prop}: ${decl.value.replace(/\s+/g, ' ')}`,
        });
      }
    }
  }

  for (const key of EXEMPT.keys()) {
    if (!used.has(key)) {
      violations.push({
        rel: 'scripts/lint-tokens.mjs',
        line: 1,
        what: 'stale surface exemption',
        text: key,
      });
    }
  }
}

// The transcendental surface tokens themselves must stay translucent: an alias
// back to a grey primitive would silently turn every pane opaque again, in a
// file no page-level review would think to open. Every definition is checked,
// because a later duplicate is the one CSS actually uses.
{
  const rel = 'src/assets/css/tokens.css';
  const css = readFileSync(join(ROOT, rel), 'utf8');
  const TOKENS = [
    '--bg-elevated',
    '--bg-overlay',
    '--surface-1',
    '--surface-2',
    '--surface-3',
    '--surface-4',
    '--surface-gradient',
    '--surface-gradient-strong',
    '--card-elevated-bg',
    '--footer-bg',
    '--nav-bg',
    '--nav-bg-scrolled',
    '--toast-bg',
  ];
  const OPAQUE_VALUE =
    /^#|var\(--grey-|var\(--bg-base\)|rgb\([^)]*\/\s*(?:0?\.(?:8[5-9]|9\d?)|1(?:\.0+)?)\s*\)/;

  // Comments are blanked and the property is read as the trailing token, so a
  // comment containing a colon cannot rename `--bg-elevated` into nothing.
  const decls = (bodyText) =>
    bodyText
      .replace(/\/\*[\s\S]*?\*\//g, ' ')
      .split(';')
      .map((chunk) => {
        const colon = chunk.indexOf(':');
        if (colon < 0) return null;
        const prop = (/(--[\w-]+)\s*$/.exec(chunk.slice(0, colon)) || [])[1];
        return prop ? { prop, value: chunk.slice(colon + 1).trim() } : null;
      })
      .filter(Boolean);

  const start = css.indexOf("[data-app-theme='transcendental'] {");
  if (start === -1) {
    violations.push({
      rel,
      line: 1,
      what: 'transcendental block not found',
      text: "[data-app-theme='transcendental'] {",
    });
  } else {
    let depth = 0;
    let end = css.length;
    for (let i = css.indexOf('{', start); i < css.length; i++) {
      if (css[i] === '{') depth++;
      else if (css[i] === '}' && --depth === 0) {
        end = i;
        break;
      }
    }
    const block = css.slice(start + 1, end);
    for (const decl of decls(block)) {
      if (!TOKENS.includes(decl.prop)) continue;
      if (!OPAQUE_VALUE.test(decl.value)) continue;
      violations.push({
        rel,
        line: css.slice(0, start).split('\n').length,
        what: 'transcendental surface token is opaque',
        text: `${decl.prop}: ${decl.value.replace(/\s+/g, ' ')}`,
      });
    }
  }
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
