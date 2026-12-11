/**
 * scripts/lib/css-token-literals.mjs
 *
 * The one place that decides "is this spacing/radius literal the same value as
 * a rung of the ladder?". Both the codemod and the lint rule use it, so a
 * literal the linter rejects is always one the codemod can rewrite - and a
 * declaration the codemod refuses to touch (mixed calc, negative value) is
 * never reported by the linter either.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = (() => {
  // fileURLToPath throws under Vitest, where import.meta.url is not a file URL;
  // scripts are always run from the repository root, which is also correct there.
  try {
    return join(fileURLToPath(new URL('.', import.meta.url)), '../..');
  } catch {
    return process.cwd();
  }
})();
const TOKENS = join(ROOT, 'src/assets/css/tokens.css');

/** px equivalents of a ladder family, keyed by number, valued by token name. */
function ladder(family, css) {
  const map = new Map();
  const re = new RegExp(`--${family}-([\\w-]+):\\s*([\\d.]+)(px|rem);`, 'g');
  let m;
  while ((m = re.exec(css))) {
    const n = Number.parseFloat(m[2]);
    if (Number.isNaN(n)) continue;
    const size = m[3] === 'rem' ? Math.round(n * 16000) / 1000 : n;
    if (!map.has(size)) map.set(size, `--${family}-${m[1]}`);
  }
  return map;
}

let cache = null;
function maps() {
  if (!cache) {
    const css = readFileSync(TOKENS, 'utf8');
    cache = { space: ladder('space', css), radius: ladder('radius', css) };
  }
  return cache;
}

export const SPACING_PROP =
  /^(?:padding|margin|gap|row-gap|column-gap|inset)(?:-(?:top|right|bottom|left|inline|block|x|y)(?:-(?:start|end))?)?$/;
export const RADIUS_PROP = /^border(?:-[a-z]+)?-radius$/;

const LITERAL = /^-?[\d.]+(?:px|rem)$/;
const SAFE_PART = /^(?:0|auto|inherit|initial|unset|revert|var\([^()]*\))$/;

/**
 * @returns {{ token: string, literal: string }[] | null} the replacements the
 * ladder offers for a declaration value, or null when the declaration must be
 * left exactly as written.
 */
export function tokeniseValue(prop, value) {
  const map = SPACING_PROP.test(prop)
    ? maps().space
    : RADIUS_PROP.test(prop)
      ? maps().radius
      : null;
  if (!map) return null;

  const parts = value.trim().split(/\s+/);
  if (!parts.every((p) => LITERAL.test(p) || SAFE_PART.test(p))) return null;
  if (parts.some((p) => p.startsWith('-'))) return null;

  const found = [];
  for (const part of parts) {
    if (!LITERAL.test(part)) continue;
    const n = Number.parseFloat(part);
    const size = part.endsWith('rem') ? Math.round(n * 16000) / 1000 : n;
    const token = map.get(size);
    if (token) found.push({ token, literal: part });
  }
  return found.length ? found : null;
}
