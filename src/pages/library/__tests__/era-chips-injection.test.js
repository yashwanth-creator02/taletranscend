// Regression: a tale's `era` is author-controlled and was written unescaped into data-era="...".
import { describe, it, expect } from 'vitest';
import { buildEraChips } from '../ui.js';

describe('library era chips', () => {
  it('keeps a hostile era as data instead of letting it add attributes', () => {
    document.body.innerHTML = '<div id="era-filter-bar"></div>';
    const hostile = 'x" onmouseover="alert(document.domain)';
    buildEraChips(['Ancient', hostile]);

    const chips = [...document.querySelectorAll('#era-filter-bar button')];
    expect(chips).toHaveLength(3); // "All Scrolls" + 2
    for (const chip of chips) {
      expect([...chip.attributes].some((a) => a.name.startsWith('on'))).toBe(false);
    }
    expect(chips[2].dataset.era).toBe(hostile);
  });
});
