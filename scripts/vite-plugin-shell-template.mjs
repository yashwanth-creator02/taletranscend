// Build-time app-shell template inliner.
//
// `src/views/shell.html` is not a page. It holds the chrome every shell page
// shares, split into three marked segments, and this plugin inlines each
// segment into the shell pages at dev-serve and build time so the markup is in
// the first HTML paint instead of being injected by script after it.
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

export function injectShell(html, filename, template, navdirScript = '') {
  let out = html;

  // The direction stamp runs on every page (parser-blocking, before first
  // paint) so a cross-document View Transition snapshots the right direction
  // regardless of how slow the page's module bundle is to arrive.
  if (navdirScript) {
    const script = `<script>\n${navdirScript.trim()}\n    </script>`;
    out = replaceOnce(out, /<\/head>/i, (m) => `${script}\n  ${m}`, '</head>');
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
  navdirFile = join(process.cwd(), 'src/utils/nav-direction-inline.js'),
} = {}) {
  // Re-read per call so edits show up on the next dev request.
  const read = () => readFileSync(join(viewsDir, 'shell.html'), 'utf8');
  const readNavdir = () => readFileSync(navdirFile, 'utf8');

  return {
    name: 'taletranscend:shell-template',
    transformIndexHtml: {
      order: 'pre',
      handler(html, ctx) {
        const filename = ctx.filename.replace(/\\/g, '/').split('/').pop();
        return injectShell(html, filename, read(), readNavdir());
      },
    },
  };
}
