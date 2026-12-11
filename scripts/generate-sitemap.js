// scripts/generate-sitemap.js
// Generates a static public/sitemap.xml for SEO indexing and static hosting fallback.
//
// `<lastmod>` comes from the last commit that touched the source of each URL,
// not from the build date. A build date rewrites every date on every build, so
// the file was always dirty, always committed as churn, and told search engines
// that all 60-odd URLs changed today. Git is present in every place this runs
// (local, CI, Vercel); where it is not, the element is simply omitted, which is
// valid - `<lastmod>` is optional.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const publicDir = path.resolve(root, 'public');
const sitemapPath = path.resolve(publicDir, 'sitemap.xml');

const BASE_URL = 'https://taletranscend.web.app';

const CORE_ROUTES = [
  { path: '/', source: 'src/views/index.html', changefreq: 'daily', priority: '1.0' },
  { path: '/library', source: 'src/views/library.html', changefreq: 'daily', priority: '0.9' },
  { path: '/toc', source: 'src/views/toc.html', changefreq: 'daily', priority: '0.8' },
  { path: '/shelf', source: 'src/views/shelf.html', changefreq: 'weekly', priority: '0.7' },
  {
    path: '/contribution',
    source: 'src/views/contribution.html',
    changefreq: 'monthly',
    priority: '0.6',
  },
];

const KNOWN_TALES = [
  { id: 'gilgamesh', chapters: 3 },
  { id: 'alexandria-beacon', chapters: 2 },
  { id: 'cosmic-weaver', chapters: 4 },
  { id: 'lemuria-chart', chapters: 2 },
  { id: 'hall-of-two-truths', chapters: 3 },
];

/** Committer date (YYYY-MM-DD) of the last commit touching `file`, or null. */
export function lastCommitDate(file) {
  try {
    return (
      execFileSync('git', ['log', '-1', '--format=%cs', '--', file], {
        cwd: root,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim() || null
    );
  } catch {
    return null;
  }
}

function urlEntry(loc, changefreq, priority, lastmod) {
  const lines = [`    <loc>${loc}</loc>`];
  if (lastmod) lines.push(`    <lastmod>${lastmod}</lastmod>`);
  lines.push(`    <changefreq>${changefreq}</changefreq>`, `    <priority>${priority}</priority>`);
  return `  <url>\n${lines.join('\n')}\n  </url>`;
}

export function generateXml(dateFor = lastCommitDate) {
  const urls = [];

  for (const route of CORE_ROUTES) {
    urls.push(
      urlEntry(`${BASE_URL}${route.path}`, route.changefreq, route.priority, dateFor(route.source))
    );
  }

  // The tale list lives in this file, so this file is what changes when they do.
  const talesModified = dateFor('scripts/generate-sitemap.js');

  for (const tale of KNOWN_TALES) {
    urls.push(urlEntry(`${BASE_URL}/tales/${tale.id}`, 'weekly', '0.8', talesModified));
    urls.push(urlEntry(`${BASE_URL}/tale.html?id=${tale.id}`, 'weekly', '0.8', talesModified));

    for (let i = 0; i < tale.chapters; i++) {
      urls.push(
        urlEntry(`${BASE_URL}/tales/${tale.id}/read/${i}`, 'monthly', '0.7', talesModified)
      );
      urls.push(
        urlEntry(
          `${BASE_URL}/reader.html?id=${tale.id}&amp;chapter=${i}`,
          'monthly',
          '0.7',
          talesModified
        )
      );
    }
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join('\n')}
</urlset>
`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!fs.existsSync(publicDir)) {
    fs.mkdirSync(publicDir, { recursive: true });
  }
  fs.writeFileSync(sitemapPath, generateXml(), 'utf-8');
  console.log(`Successfully generated ${sitemapPath}`);
}
