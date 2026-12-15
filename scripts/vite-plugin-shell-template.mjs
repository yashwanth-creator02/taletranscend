// Build-time app-shell template inliner.
//
// `src/views/shell.html` is not a page. It holds the chrome every shell page
// shares, split into three marked segments, and this plugin inlines each
// segment into the shell pages at dev-serve and build time so the markup is in
// the first HTML paint instead of being injected by script after it.
//
// It also inlines two parser-blocking head scripts into *every* page, so they
// exist once in source instead of nineteen times across the views:
//   - boot-gate-inline.js   hides content until booted, reveals early on an
//                           internal cross-document navigation
//   - nav-direction-inline.js  stamps data-nav-dir before the first paint
// Both are minified here; they must run before the page's deferred module.
//
// A page keeps only `<main id="main-content">`; see
// docs/superpowers/specs/2026-12-12-app-shell-design.md.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const SHELL_PAGES = new Set(['index.html', 'library.html', 'toc.html']);

export const MARKERS = {
  head: ['<!-- shell-head:start -->', '<!-- shell-head:end -->'],
  top: ['<!-- shell:top:start -->', '<!-- shell:top:end -->'],
  bottom: ['<!-- shell:bottom:start -->', '<!-- shell:bottom:end -->'],
};

export function extractSegment(template, [start, end]) {
  const from = template.indexOf(start);
  const to = template.indexOf(end);
  if (from === -1 || to === -1 || to < from) {
    throw new Error(`shell.html is missing the ${start} / ${end} marker pair`);
  }
  if (template.indexOf(start, from + 1) !== -1 || template.indexOf(end, to + 1) !== -1) {
    throw new Error(`shell.html repeats the ${start} / ${end} marker pair`);
  }
  return template.slice(from + start.length, to).trim();
}

/** Replaces exactly once, or throws — a silent no-match would ship a bare page. */
function replaceOnce(html, pattern, build, where) {
  const matches = html.match(new RegExp(pattern.source, `${pattern.flags}g`));
  if (!matches || matches.length !== 1) {
    throw new Error(`shell injection expected one ${where} anchor, found ${matches?.length ?? 0}`);
  }
  return html.replace(pattern, build);
}

export function injectShell(html, filename, template, inlineScripts = {}) {
  const { gate = '', direction = '' } = inlineScripts;
  let out = html;

  // Parser-blocking head scripts run on every page, before the deferred module
  // and the first paint: the gate decides what the first paint shows, and the
  // direction stamp must exist before the new-page snapshot is captured.
  const block = [gate, direction]
    .filter(Boolean)
    .map((source) => `<script>${source.trim()}</script>`)
    .join('\n    ');
  if (block) {
    out = replaceOnce(out, /<\/head>/i, (m) => `${block}\n  ${m}`, '</head>');
  }

  if (!SHELL_PAGES.has(filename)) return out;

  const head = extractSegment(template, MARKERS.head);
  const top = extractSegment(template, MARKERS.top);
  const bottom = extractSegment(template, MARKERS.bottom);

  if (head) out = replaceOnce(out, /<\/head>/i, (m) => `${head}\n  ${m}`, '</head>');
  out = replaceOnce(out, /<body[^>]*>/i, (m) => `${m}\n${top}`, '<body>');
  out = replaceOnce(out, /<\/body>/i, (m) => `${bottom}\n  ${m}`, '</body>');
  return out;
}

export function shellTemplatePlugin({
  viewsDir = join(process.cwd(), 'src/views'),
  inlineDir = join(process.cwd(), 'src/utils'),
} = {}) {
  // Re-read per call so edits show up on the next dev request. esbuild is
  // imported lazily: it cannot load under a jsdom test environment, and the
  // shell-contract unit tests import injectShell from this module.
  let esbuild;
  const minify = async (source) => {
    esbuild ??= await import('esbuild');
    return esbuild
      .transformSync(source, { minify: true, target: 'es2020', loader: 'js' })
      .code.trim();
  };
  const read = () => readFileSync(join(viewsDir, 'shell.html'), 'utf8');
  const readScripts = async () => ({
    gate: await minify(readFileSync(join(inlineDir, 'boot-gate-inline.js'), 'utf8')),
    direction: await minify(readFileSync(join(inlineDir, 'nav-direction-inline.js'), 'utf8')),
  });

  return {
    name: 'taletranscend:shell-template',
    transformIndexHtml: {
      order: 'pre',
      async handler(html, ctx) {
        const filename = ctx.filename.replace(/\\/g, '/').split('/').pop();
        return injectShell(html, filename, read(), await readScripts());
      },
    },
  };
}
