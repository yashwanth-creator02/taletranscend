// Hosting parity: the same URL must reach the same page on every layer that routes it.
//
// Routes are declared in four places that cannot import each other - the client route
// table (src/utils/routes.js), Firebase Hosting, Vercel, and the Vite dev server. They have
// drifted before (/sitemap worked in dev and on Vercel but 404ed on Firebase, the
// production host). This test fails the moment they disagree.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ROUTES, getRouteByUrl } from '../../src/utils/routes.js';
import { ERROR_CODES } from '../lib/error-codes.mjs';
import { cleanUrlPage } from '../lib/clean-urls.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const readJson = (f) => JSON.parse(fs.readFileSync(path.join(root, f), 'utf8'));
const firebase = readJson('firebase.json').hosting;
const vercel = readJson('vercel.json');

/** URL path -> page that must be served (no extension). */
const EXPECTED = {
  '/status': 'status',
  '/sitemap': 'toc',
  '/toc/anything': 'toc',
  '/library/anything': 'library',
  '/shelf/anything': 'shelf',
  '/contribution/anything': 'contribution',
  '/profile/anything': 'profile',
  '/settings/anything': 'settings',
  '/login/anything': 'login',
  '/tales/the-tale': 'tale',
  '/tale/the-tale': 'tale',
  '/tales/the-tale/read/0': 'reader',
  '/tales/the-tale/chapters/2': 'reader',
  '/tales/the-tale/fragment/1': 'reader',
  '/chapter/1': 'reader',
  '/fragments/1': 'reader',
  '/reader/anything': 'reader',
};

/**
 * Catch-all subpaths (e.g. /library/anything) exist only as server rewrites; the client route
 * table intentionally recognises exact page URLs, so it is not asked about these.
 */
const SERVER_ONLY = new Set(
  Object.keys(EXPECTED).filter(
    (u) =>
      /^\/(toc|library|shelf|contribution|profile|settings|login|tale)\/[^/]+$/.test(u) &&
      u !== '/tales/the-tale'
  )
);

const page = (dest) => dest.replace(/^\//, '').replace(/\.html$/, '');

function firebaseGlob(source) {
  const rx = source
    .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '<<ANY>>')
    .replace(/\*/g, '[^/]+')
    .replace(/<<ANY>>/g, '.*');
  return new RegExp(`^${rx}$`);
}

function vercelPattern(source) {
  const rx = source.replace(/\/:path\*/g, '(?:/.*)?').replace(/:[A-Za-z]+/g, '[^/]+');
  return new RegExp(`^${rx}$`);
}

const resolveFirebase = (url) =>
  page(firebase.rewrites.find((r) => firebaseGlob(r.source).test(url))?.destination ?? '');
const resolveVercel = (url) =>
  page(vercel.rewrites.find((r) => vercelPattern(r.source).test(url))?.destination ?? '');

describe('hosting parity', () => {
  for (const [url, expected] of Object.entries(EXPECTED)) {
    it(`${url} -> ${expected} everywhere`, () => {
      expect(resolveFirebase(url), 'firebase.json').toBe(expected);
      expect(resolveVercel(url), 'vercel.json').toBe(expected);
      if (!SERVER_ONLY.has(url)) {
        expect(page(getRouteByUrl(url)?.file ?? ''), 'src/utils/routes.js').toBe(expected);
      }
    });
  }

  it('Firebase serves every error page the site ships', () => {
    for (const code of ERROR_CODES) {
      expect(resolveFirebase(`/${code}`), `/${code}`).toBe(String(code));
      expect(fs.existsSync(path.join(root, `src/views/${code}.html`))).toBe(true);
    }
  });

  it('the client route table recognises every shipped error code', () => {
    for (const code of ERROR_CODES) {
      expect(getRouteByUrl(`/${code}`)?.id, `/${code}`).toBe('404');
    }
  });

  it('every client route points at a real view file', () => {
    for (const route of ROUTES) {
      expect(fs.existsSync(path.join(root, 'src/views', route.file)), route.file).toBe(true);
    }
  });

  it('ships the static status page and serves it from the Vite dev server', () => {
    expect(fs.existsSync(path.join(root, 'src/views/status.html'))).toBe(true);
    expect(cleanUrlPage('/status')).toBe('/status.html');
    expect(cleanUrlPage('/status/')).toBe('/status.html');
    expect(cleanUrlPage('/429')).toBe('/429.html');
    expect(cleanUrlPage('/statusx')).toBeNull();
  });
});

// Header rules are matched against the request path before rewrites, and a later rule
// overrides an earlier one for the same key (checked against the live site). HTML must
// never be cached: a clean URL like /library that keeps Firebase's default 1 h cache
// serves a page whose hashed assets are gone after the next deploy.
describe('hosting caching', () => {
  const cacheControl = (url) => {
    let value;
    for (const rule of firebase.headers) {
      if (!firebaseGlob(rule.source).test(url)) continue;
      const header = rule.headers.find((h) => h.key === 'Cache-Control');
      if (header) value = header.value;
    }
    return value ?? '';
  };

  it('revalidates HTML reached through a clean URL or a rewrite', () => {
    for (const url of ['/', ...Object.keys(EXPECTED)]) {
      expect(cacheControl(url), url).toBe('no-cache');
    }
  });

  it('leaves hashed assets and the service worker cacheable', () => {
    expect(cacheControl('/assets/vendor-core-abc123.js')).toContain('immutable');
    expect(cacheControl('/sw.js')).toBe('no-cache');
  });
});
