// Source-level contract for the shared app shell.
// The shell pages (index, library, toc) must expose one #main-content swap root
// and must not carry chrome that the build-time shell template owns.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const view = (name) => readFileSync(join(process.cwd(), 'src/views', `${name}.html`), 'utf8');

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
