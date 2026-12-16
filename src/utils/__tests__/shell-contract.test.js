// Source-level contract for the shared app shell.
// The shell pages (index, library, toc) must expose one #main-content swap root
// and must not carry chrome that the build-time shell template owns.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  SHELL_PAGES,
  MARKERS,
  extractSegment,
  injectShell,
} from '../../../scripts/vite-plugin-shell-template.mjs';
import { getRouteByUrl } from '../routes.js';

const viewsDir = join(process.cwd(), 'src/views');
const view = (name) => readFileSync(join(viewsDir, `${name}.html`), 'utf8');
const template = () => readFileSync(join(viewsDir, 'shell.html'), 'utf8');

const SHELL_IDS = [
  'app-boot-curtain',
  'app-nav',
  'nav-notifications-container',
  'app-dock',
  'nav-command-palette',
  'mythic-toast-hub',
];

describe('library swap root (A2)', () => {
  const html = view('library');

  it('uses main#main-content as the swap root', () => {
    expect(html.match(/id="main-content"/g)).toHaveLength(1);
    expect(html).toMatch(/<main[^>]*id="main-content"/);
  });

  it('keeps #library-main as an inner div scroll hook', () => {
    expect(html).toMatch(/<div[^>]*id="library-main"/);
    expect(html).not.toMatch(/<main[^>]*id="library-main"/);
  });

  it('keeps both modals inside the swap root', () => {
    const swapOpen = html.indexOf('id="main-content"');
    const swapClose = html.lastIndexOf('</main>');
    for (const id of ['confirm-modal', 'copy-link-modal']) {
      const idx = html.indexOf(`id="${id}"`);
      expect(idx).toBeGreaterThan(swapOpen);
      expect(idx).toBeLessThan(swapClose);
    }
  });
});

describe('shell template', () => {
  it('declares head, top and bottom segments with one copy of each shell id', () => {
    const html = template();
    for (const marker of [
      'shell-head:start',
      'shell-head:end',
      'shell:top:start',
      'shell:top:end',
      'shell:bottom:start',
      'shell:bottom:end',
    ]) {
      expect(html).toContain(marker);
    }
    for (const id of SHELL_IDS) {
      expect(html.match(new RegExp(`id="${id}"`, 'g')), id).toHaveLength(1);
    }
    expect(html.match(/class="skip-link"/g)).toHaveLength(1);
    expect(html).toContain('href="#main-content"');
  });

  it('carries no page-specific active state', () => {
    const html = template();
    expect(html).not.toContain('nav-link--active');
    expect(html).not.toContain('mobile-dock__item--active');
    expect(html).not.toContain('aria-current');
  });
});

describe('shell injection', () => {
  it('injects segments into every shell page', () => {
    for (const page of ['index', 'library', 'toc']) {
      const out = injectShell(view(page), `${page}.html`, template());
      for (const id of SHELL_IDS) {
        expect(out.match(new RegExp(`id="${id}"`, 'g')), `${page} ${id}`).toHaveLength(1);
      }
      expect(out.match(/id="main-content"/g)).toHaveLength(1);
    }
  });

  it('injects the direction stamp, but no chrome, into non-shell pages', () => {
    const html = view('profile');
    const out = injectShell(html, 'profile.html', template(), { direction: '/* navdir-stamp */' });
    expect(out.match(/\/\* navdir-stamp \*\//g)).toHaveLength(1);
    expect(out.indexOf('/* navdir-stamp */')).toBeLessThan(out.indexOf('</head>'));
    // Standalone pages own their own boot curtain, but never the shared chrome.
    for (const id of SHELL_IDS.filter((x) => x !== 'app-boot-curtain')) {
      expect(out, id).not.toContain(`id="${id}"`);
    }
  });

  it('leaves a page untouched when no direction script is supplied', () => {
    const html = view('profile');
    expect(injectShell(html, 'profile.html', template())).toBe(html);
  });

  it('injects one direction stamp into every shell page <head>', () => {
    for (const page of ['index', 'library', 'toc']) {
      const out = injectShell(view(page), `${page}.html`, template(), {
        direction: '/* navdir-stamp */',
      });
      expect(out.match(/\/\* navdir-stamp \*\//g), page).toHaveLength(1);
      expect(out.indexOf('/* navdir-stamp */'), page).toBeLessThan(out.indexOf('</head>'));
    }
  });

  it('injects the boot gate into every page, shell or standalone', () => {
    for (const page of ['index', 'library', 'toc', 'profile', 'login', '404']) {
      const out = injectShell(view(page), `${page}.html`, template(), { gate: '/* gate-stamp */' });
      expect(out.match(/\/\* gate-stamp \*\//g), page).toHaveLength(1);
      expect(out.indexOf('/* gate-stamp */'), page).toBeLessThan(out.indexOf('</head>'));
    }
  });

  it('injects both head scripts exactly once, gate before direction', () => {
    const out = injectShell(view('profile'), 'profile.html', template(), {
      gate: '/* gate-stamp */',
      direction: '/* navdir-stamp */',
    });
    expect(out.match(/\/\* gate-stamp \*\//g)).toHaveLength(1);
    expect(out.match(/\/\* navdir-stamp \*\//g)).toHaveLength(1);
    expect(out.indexOf('/* gate-stamp */')).toBeLessThan(out.indexOf('/* navdir-stamp */'));
  });

  it('no view carries its own copy of the head scripts', () => {
    // The gate and the direction stamp live in src/utils and are inlined by
    // the plugin. A copy in a view is drift waiting to happen.
    for (const file of readdirSync(viewsDir).filter((f) => f.endsWith('.html'))) {
      const source = readFileSync(join(viewsDir, file), 'utf8');
      expect(source, file).not.toContain('PageSwapEvent');
      expect(source, file).not.toContain('tt-nav-dir');
    }
  });

  it('fails loudly when the template has no markers', () => {
    expect(() => injectShell(view('index'), 'index.html', '<html></html>')).toThrow(/marker/i);
  });

  it('fails loudly when a marker pair is duplicated', () => {
    // shell.html is the file most often hand-edited; extracting silently from
    // the first pair would inject the wrong segment with no error.
    for (const pair of Object.values(MARKERS)) {
      const doubled = `x${pair[0]} one ${pair[1]} y${pair[0]} two ${pair[1]}z`;
      expect(() => extractSegment(doubled, pair), pair[0]).toThrow(/repeats/);
    }
  });

  it('covers exactly the shell pages', () => {
    expect([...SHELL_PAGES].sort()).toEqual(['index.html', 'library.html', 'toc.html']);
  });
});

describe('shell pages do not own chrome', () => {
  for (const page of ['index', 'library', 'toc']) {
    it(`${page} contains no shell-owned ids or mount call`, () => {
      const html = view(page);
      for (const id of SHELL_IDS) expect(html).not.toContain(`id="${id}"`);
      expect(html).not.toContain('class="skip-link"');
      expect(html).not.toContain('atmosphere-base');
      expect(html).not.toContain('particle-field');
      expect(html).not.toMatch(/initNav\s*\(/);
    });
  }

  // The mount call lives in page JS, not in the view markup.
  for (const entry of ['home/home.js', 'library/library.js', 'toc/toc.js']) {
    it(`${entry} hydrates and never builds the shell`, () => {
      const js = readFileSync(join(process.cwd(), 'src/pages', entry), 'utf8');
      expect(js).toContain('hydrateNav()');
      expect(js).not.toMatch(/\binitNav\s*\(/);
      expect(js).not.toMatch(/\bbuildNav\s*\(/);
    });
  }
});

describe('boot curtain gate', () => {
  it('lives only in the template', () => {
    for (const page of ['index', 'library', 'toc']) {
      const html = view(page);
      expect(html).not.toContain('app-boot-curtain');
      expect(html).not.toContain('Anti-FOUC');
    }
  });

  it('is injected into <head>, ahead of the curtain it hides', () => {
    for (const page of ['index', 'library', 'toc']) {
      const out = injectShell(view(page), `${page}.html`, template());
      const headEnd = out.indexOf('</head>');
      expect(out.indexOf('@keyframes boot-pulse'), page).toBeGreaterThan(-1);
      expect(out.indexOf('@keyframes boot-pulse'), page).toBeLessThan(headEnd);
      expect(out.indexOf("classList.add('booted')"), page).toBeLessThan(headEnd);
      expect(out.indexOf('id="app-boot-curtain"'), page).toBeGreaterThan(headEnd);
    }
  });
});

describe('route registry covers every view', () => {
  it('resolves each view file to a route', () => {
    const names = readdirSync(viewsDir)
      .filter((file) => file.endsWith('.html') && file !== 'shell.html')
      .map((file) => `/${file}`);
    for (const name of names) {
      const route = getRouteByUrl(name);
      expect(route, name).toBeTruthy();
      if (route.id !== '404') expect(route.file, name).toBe(name.slice(1));
    }
  });
});
