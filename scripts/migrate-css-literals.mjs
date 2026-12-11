#!/usr/bin/env node
/**
 * scripts/migrate-css-literals.mjs
 *
 * Rewrites spacing and radius literals to the token that already carries the
 * same value. It only ever replaces a literal whose value is byte-for-byte
 * equal to a rung of the ladder, so nothing about the rendering can change -
 * which is why this can run across every page stylesheet in one go.
 *
 * Dry run by default, everywhere:
 *   node scripts/migrate-css-literals.mjs
 *   node scripts/migrate-css-literals.mjs --file src/assets/css/pages/shelf.css
 *   node scripts/migrate-css-literals.mjs --write
 *
 * Left alone on purpose (and never reported by `lint:tokens` either):
 *   - values with no rung on the ladder (2px, 3px, 4px, 1.25rem, percentages)
 *   - negative values, which need calc() and read worse than the literal
 *   - declarations mixing a literal with calc()/clamp()/other functions
 *   - tokens.css (it is the ladder) and reader-themes.css (palettes)
 */

import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tokeniseValue } from './lib/css-token-literals.mjs';

const ROOT = (() => {
  // fileURLToPath throws under Vitest, where import.meta.url is not a file URL;
  // scripts are always run from the repository root, which is also correct there.
  try {
    return join(fileURLToPath(new URL('.', import.meta.url)), '..');
  } catch {
    return process.cwd();
  }
})();
const SKIP = new Set(['src/assets/css/tokens.css', 'src/assets/css/reader-themes.css']);

const args = process.argv.slice(2);
const write = args.includes('--write');
const only = args.includes('--file') ? args[args.indexOf('--file') + 1] : null;

const DECLARATION = /(^|[\s;{])([a-z-]+)\s*:\s*([^;{}]+);/g;

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === 'dist' || entry.startsWith('.')) continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (extname(full) === '.css') out.push(full);
  }
  return out;
}

export function migrate(source) {
  let count = 0;
  const next = source.replace(DECLARATION, (whole, lead, prop, value) => {
    const trimmed = value.trim();
    const found = tokeniseValue(prop, trimmed);
    if (!found) return whole;

    // Rebuilt part by part, never by substring: `1rem` is a substring of
    // `1.1rem`, and a substring replace turns 1.1rem into 1.var(--space-4).
    const byLiteral = new Map(found.map((f) => [f.literal, f.token]));
    const parts = trimmed.split(/\s+/).map((part) => {
      const token = byLiteral.get(part);
      if (!token) return part;
      count += 1;
      return `var(${token})`;
    });
    return `${lead}${prop}: ${parts.join(' ')};`;
  });
  return { next, count };
}

if (process.argv[1] && process.argv[1].endsWith('migrate-css-literals.mjs')) {
  let files = walk(join(ROOT, 'src/assets/css'));
  if (only) {
    const want = only.split('\\').join('/');
    files = files.filter((f) => relative(ROOT, f).split('\\').join('/') === want);
    if (files.length === 0) {
      console.error(`no such stylesheet: ${only}`);
      process.exit(1);
    }
  }

  let total = 0;
  for (const file of files) {
    const rel = relative(ROOT, file).split('\\').join('/');
    if (SKIP.has(rel)) continue;
    const source = readFileSync(file, 'utf8');
    const { next, count } = migrate(source);
    if (!count) continue;
    total += count;
    console.log(`${write ? 'wrote ' : 'would change '}${rel}  (${count} literal(s))`);
    if (write) writeFileSync(file, next);
  }

  console.log(`\n${total} literal(s) ${write ? 'migrated' : 'mapped to a token'}`);
  if (!write) console.log('Dry run. Re-run with --write to apply.');
}
