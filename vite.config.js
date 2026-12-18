// vite.config.js
//
// TaleTranscend is a multi-page app: independent HTML entry points that
// share a module graph. Two things in this file exist specifically to make
// that work correctly, and both were wrong before:
//
//  1. `root` is set to src/views. Without it, Vite mirrors the source tree
//     into the output, producing dist/src/views/library.html. Every rewrite
//     in firebase.json points at /library.html, so the deployed site served
//     404s for every route except the one Firebase happened to find. Setting
//     the root flattens the output to dist/library.html and makes the dev
//     server URLs identical to the production ones.
//
//  2. `rollupOptions.input` was nested inside itself — `input: { input: {…} }`.
//     Rollup read that as a single entry named "input" whose value was an
//     object, so the multi-page build silently collapsed.

import { defineConfig } from 'vite';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import tailwindcss from '@tailwindcss/vite';
import { visualizer } from 'rollup-plugin-visualizer';
import { VitePWA } from 'vite-plugin-pwa';
import { shellTemplatePlugin } from './scripts/vite-plugin-shell-template.mjs';
import { ERROR_CODES } from './scripts/lib/error-codes.mjs';
import { cleanUrlPage } from './scripts/lib/clean-urls.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Read this worktree's allocated dev port, if one has been assigned.
// Returns null when no allocation exists so Vite applies its own default.
function worktreePort() {
  const portFile = path.join(__dirname, '.dev-port');
  try {
    const raw = fs.readFileSync(portFile, 'utf-8').trim();
    const port = Number.parseInt(raw, 10);
    return Number.isInteger(port) && port > 0 && port < 65536 ? port : null;
  } catch {
    return null;
  }
}
const r = (p) => path.resolve(__dirname, p);

/** The static error pages. Single source: scripts/lib/error-codes.mjs. */
const ERROR_PAGES = ERROR_CODES.map(String);

/** Every HTML entry point. Adding a page means adding one line here. */
const PAGES = [
  'index',
  'library',
  'shelf',
  'reader',
  'tale',
  'contribution',
  'profile',
  'login',
  'settings',
  'toc',
  'status',
  ...ERROR_PAGES,
];

function hierarchicalRoutesPlugin() {
  return {
    name: 'hierarchical-routes-dev-rewrites',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const rawUrl = (req.url || '').split('?')[0];
        const query = (req.url || '').includes('?') ? '?' + (req.url || '').split('?')[1] : '';
        const url = rawUrl.replace(/^\/\.\./, '');

        const cleanTarget = cleanUrlPage(url);
        if (cleanTarget) {
          req.url = cleanTarget + query;
        } else if (/^\/tales\/[^/]+\/(?:read|chapters?|fragments?)(\/.*)?$/.test(url)) {
          req.url = '/reader.html' + query;
        } else if (/^\/(?:reader|chapters?|fragments?)(\/.*)?$/.test(url)) {
          req.url = '/reader.html' + query;
        } else if (/^\/tales\/[^/]+/.test(url)) {
          req.url = '/tale.html' + query;
        } else if (url === '/toc' || url === '/sitemap') {
          req.url = '/toc.html' + query;
        }
        next();
      });
    },
  };
}

export default defineConfig({
  appType: 'mpa',
  root: r('src/views'),
  publicDir: r('public'),
  envDir: __dirname,

  resolve: {
    alias: {
      '/pages': r('src/pages'),
      '@fb': r('src/firebase'),
      '@services': r('src/services'),
      '@state': r('src/state'),
      '@ui': r('src/ui'),
      '@pages': r('src/pages'),
      '@config': r('src/config'),
      '@css': r('src/assets/css'),
      '@': r('src'),
    },
  },

  server: {
    // Bind IPv4 explicitly. Vite's default host is `localhost`, which resolves
    // to ::1 on Windows, so 127.0.0.1 refused connections. Playwright targets
    // 127.0.0.1, so leaving this unset meant `reuseExistingServer` never saw a
    // running dev server and silently started a second one on the same port.
    host: '127.0.0.1',
    // Each worktree gets its own port so several dev servers can run side by
    // side. `python execution/setup_worktree.py` writes .dev-port in the git
    // common registry; fall back to 5173 when absent so a fresh clone still
    // starts. An explicit `--port` flag still wins.
    port: worktreePort(),
    strictPort: true,
    open: '/',
    // Entry HTML lives in src/views but imports from src/pages, which is
    // outside the Vite root. Without this the dev server refuses to serve
    // anything above the root directory.
    fs: { allow: [__dirname] },
  },

  build: {
    outDir: r('dist'),
    emptyOutDir: true,
    // Firebase Hosting fingerprints nothing itself, so hashed filenames are
    // what makes the immutable cache headers in firebase.json safe.
    assetsDir: 'assets',
    sourcemap: true,
    // Baseline 2023 — covers every browser that supports the CSS Color 4
    // `rgb(R G B / A)` syntax the token system is built on. Anything older
    // would render the entire app colourless, so there is no point shipping
    // JS it can run.
    target: 'es2022',
    cssTarget: 'chrome111',
    rollupOptions: {
      input: Object.fromEntries(PAGES.map((p) => [p, r(`src/views/${p}.html`)])),
      output: {
        // Firebase is ~450 KB and changes on a different cadence to app
        // code. Splitting it means a copy deploy does not invalidate the
        // largest chunk in the bundle for every returning visitor.
        manualChunks(id) {
          if (!id.includes('node_modules')) return;
          // Match whole package directories: a bare includes('idb') or includes('zod')
          // also captures any unrelated package whose path merely contains those letters.
          const inPackage = (...names) => names.some((n) => id.includes(`/node_modules/${n}/`));
          if (inPackage('firebase', '@firebase')) return 'vendor-firebase';
          if (inPackage('lucide')) return 'vendor-icons';
          if (inPackage('zod', 'dompurify', 'idb')) return 'vendor-core';
          return 'vendor';
        },
      },
    },
  },

  plugins: [
    hierarchicalRoutesPlugin(),
    shellTemplatePlugin(),
    tailwindcss(),

    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'TaleTranscend — The Eternal Archive of Myth & Memory',
        short_name: 'TaleTranscend',
        description: 'Read, write and preserve folklore, myth and oral tradition.',
        theme_color: '#030305',
        background_color: '#030305',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        categories: ['books', 'education', 'entertainment'],
        icons: [
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Code, styles and the HTML shells only. Covers and illustrations are
        // content, not shell: precaching them pushed the install payload past
        // 3 MB and delayed the first load for a benefit nobody sees offline.
        globPatterns: ['**/*.{js,css,html,ico,svg,woff2}'],
        // The reader is the one screen that must work offline, and its
        // chunk graph is the largest in the app. The default 2 MB ceiling
        // silently drops files above it from the precache manifest.
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        cleanupOutdatedCaches: true,
        navigateFallback: null,
        navigateFallbackDenylist: [/^\/__/, /\/[^/?]+\.[^/]+$/],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-stylesheets',
              expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-webfonts',
              expiration: { maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            urlPattern: /^https:\/\/api\.dicebear\.com\/.*/i,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'avatars',
              expiration: { maxEntries: 50, maxAgeSeconds: 60 * 60 * 24 * 30 },
            },
          },
          {
            // NetworkFirst, not CacheFirst: a stale tale is worse than a
            // slow one, and Firestore's own SDK cache already covers the
            // genuinely offline case.
            urlPattern: /^https:\/\/firestore\.googleapis\.com/,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'firestore-api',
              networkTimeoutSeconds: 5,
              expiration: { maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 7 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            urlPattern: /\.(?:png|jpg|jpeg|svg|gif|webp|avif)$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'images',
              expiration: { maxEntries: 120, maxAgeSeconds: 60 * 60 * 24 * 30 },
            },
          },
        ],
      },
    }),

    // Opt-in only. It was writing stats.html into the project root on every
    // single build, including CI.
    process.env.ANALYZE === 'true' &&
      visualizer({
        filename: r('dist/stats.html'),
        gzipSize: true,
        brotliSize: true,
        template: 'treemap',
      }),
  ].filter(Boolean),
});
