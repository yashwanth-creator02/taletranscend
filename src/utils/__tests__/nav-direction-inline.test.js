// Contract for the parser-blocking head stamp (src/utils/nav-direction-inline.js).
// The file ships as a classic inline <script> injected into every page's <head>
// by scripts/vite-plugin-shell-template.mjs, so it must work with no imports and
// no module scope. These tests import it as a module purely to run the IIFE
// against jsdom globals and assert what it stamps.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const FILE = '../nav-direction-inline.js';

function activation(navigationType, fromIndex, entryIndex) {
  return {
    navigationType,
    from: fromIndex === undefined ? null : { index: fromIndex },
    entry: entryIndex === undefined ? null : { index: entryIndex },
  };
}

async function run(act) {
  if (act !== undefined) {
    Object.defineProperty(window, 'navigation', { value: { activation: act }, configurable: true });
  }
  vi.resetModules();
  await import(FILE);
  return document.documentElement.getAttribute('data-nav-dir');
}

describe('nav-direction-inline stamp', () => {
  beforeEach(() => {
    document.documentElement.removeAttribute('data-nav-dir');
    sessionStorage.clear();
  });

  afterEach(() => {
    delete window.navigation;
  });

  describe('traverse', () => {
    it('stamps back when the destination entry index is lower', async () => {
      expect(await run(activation('traverse', 3, 1))).toBe('back');
    });

    it('stamps forward when the destination entry index is higher', async () => {
      expect(await run(activation('traverse', 1, 3))).toBe('forward');
    });

    it('stamps nothing when indices are equal', async () => {
      expect(await run(activation('traverse', 2, 2))).toBeNull();
    });

    it('stamps nothing when either index is missing', async () => {
      expect(await run(activation('traverse', undefined, 0))).toBeNull();
      expect(await run(activation('traverse', 0, undefined))).toBeNull();
    });
  });

  describe('push and replace', () => {
    it('stamps forward for a push', async () => {
      expect(await run(activation('push', 1, 2))).toBe('forward');
    });

    it('stamps nothing for a replace (index unchanged, direction unknown)', async () => {
      expect(await run(activation('replace', 1, 1))).toBeNull();
    });

    it('still honours the back flag on a replace', async () => {
      sessionStorage.setItem('tt-nav-dir', 'back');
      expect(await run(activation('replace', 1, 1))).toBe('back');
    });

    it('stamps nothing for a reload', async () => {
      expect(await run(activation('reload', 1, 1))).toBeNull();
    });
  });

  describe('deep-link flag', () => {
    it('lets a stored back flag beat the activation type', async () => {
      sessionStorage.setItem('tt-nav-dir', 'back');
      expect(await run(activation('push', 1, 2))).toBe('back');
    });

    it('consumes the flag so it cannot mislabel a later navigation', async () => {
      sessionStorage.setItem('tt-nav-dir', 'back');
      await run(activation('push', 1, 2));
      expect(sessionStorage.getItem('tt-nav-dir')).toBeNull();
    });

    it('consumes a non-back flag without forcing a direction', async () => {
      sessionStorage.setItem('tt-nav-dir', 'forward');
      expect(await run(activation('reload', 1, 1))).toBeNull();
      expect(sessionStorage.getItem('tt-nav-dir')).toBeNull();
    });

    it('uses the flag even when the Navigation API is absent', async () => {
      sessionStorage.setItem('tt-nav-dir', 'back');
      expect(await run(undefined)).toBe('back');
      expect(sessionStorage.getItem('tt-nav-dir')).toBeNull();
    });
  });

  describe('safety', () => {
    it('stamps nothing and does not throw without the Navigation API', async () => {
      await expect(run(undefined)).resolves.toBeNull();
    });

    it('never overwrites a direction already stamped', async () => {
      document.documentElement.setAttribute('data-nav-dir', 'forward');
      sessionStorage.setItem('tt-nav-dir', 'back');
      expect(await run(activation('push', 1, 2))).toBe('forward');
    });

    it('tolerates an activation object with no usable shape', async () => {
      expect(await run({})).toBeNull();
      expect(await run(null)).toBeNull();
    });
  });
});
