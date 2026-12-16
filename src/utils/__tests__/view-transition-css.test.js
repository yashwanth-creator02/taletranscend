// Source contract for the cross-document View Transition CSS in base.css.
// A browser test can only observe the effect while a transition is mid-flight;
// this pins the invariants that make the effect exist at all: the opt-in sits
// inside `prefers-reduced-motion: no-preference` (so reduce never animates),
// each direction maps to the expected keyframe, and the shell chrome is named
// only behind @supports.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const css = readFileSync(join(process.cwd(), 'src/assets/css/base.css'), 'utf8');
const MEDIA = '@media (prefers-reduced-motion: no-preference)';

/** Brace depth between the no-preference block opening and `needle`: 1 = inside it. */
function depthInsideNoPreference(needle) {
  const index = css.indexOf(needle);
  if (index === -1) return -1;
  const media = css.lastIndexOf(MEDIA, index);
  if (media === -1) return -1;
  const between = css.slice(media + MEDIA.length, index);
  const opens = (between.match(/{/g) || []).length;
  const closes = (between.match(/}/g) || []).length;
  return opens - closes;
}

/** Declaration body of the first rule whose selector starts with `selector`. */
function declarations(selector) {
  const index = css.indexOf(selector);
  if (index === -1) return null;
  const open = css.indexOf('{', index);
  const close = css.indexOf('}', open);
  return css.slice(open + 1, close);
}

describe('cross-document view transition CSS', () => {
  it('opts in exactly once, inside the no-preference media query', () => {
    expect(css.match(/@view-transition/g)).toHaveLength(1);
    expect(depthInsideNoPreference('@view-transition')).toBe(1);
  });

  it('slides the new page in on forward', () => {
    const body = declarations("html[data-nav-dir='forward'] ::view-transition-new(root)");
    expect(body).toContain('tt-slide-in-right');
    expect(body).toContain('z-index: 2');
  });

  it('slides the old page out on back', () => {
    const body = declarations("html[data-nav-dir='back'] ::view-transition-old(root)");
    expect(body).toContain('tt-slide-out-right');
    expect(body).toContain('z-index: 2');
  });

  it('defines every keyframe it references', () => {
    for (const name of [
      'tt-slide-in-right',
      'tt-slide-out-right',
      'tt-dim-back',
      'tt-fade-in-plain',
    ]) {
      expect(css).toContain(`@keyframes ${name}`);
    }
  });

  it('names the shell chrome only behind @supports', () => {
    const start = css.indexOf('@supports (view-transition-name: app-nav)');
    expect(start).toBeGreaterThan(-1);
    expect(css.indexOf('#app-nav', start)).toBeGreaterThan(start);
    expect(css.indexOf('#app-dock', start)).toBeGreaterThan(start);
    expect(css).toMatch(/#app-nav\s*\{\s*view-transition-name: app-nav/);
    expect(css).toMatch(/#app-dock\s*\{\s*view-transition-name: app-dock/);
  });
});
