// The property that matters: two builds produce the same file, so the sitemap
// is not dirty on every build, and no date is invented for a URL whose source
// has not changed.

import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { generateXml, lastCommitDate } from '../generate-sitemap.js';

// A source archive (zip download, some CI caches) has no history to read.
const hasGitHistory = (() => {
  try {
    return (
      execFileSync('git', ['log', '-1', '--format=%cs', '--', 'package.json'], {
        stdio: ['ignore', 'pipe', 'ignore'],
      })
        .toString()
        .trim().length > 0
    );
  } catch {
    return false;
  }
})();

describe('generate-sitemap', () => {
  it('is deterministic across builds', () => {
    expect(generateXml()).toBe(generateXml());
  });

  it('omits lastmod rather than inventing one when git is unavailable', () => {
    const xml = generateXml(() => null);
    expect(xml).not.toContain('<lastmod>');
    expect(xml).toContain('<loc>https://taletranscend.web.app/</loc>');
  });

  it('dates each URL from its own source, not from the build date', () => {
    const dates = {
      'src/views/index.html': '2026-01-02',
      'scripts/generate-sitemap.js': '2026-03-04',
    };
    const xml = generateXml((file) => dates[file] ?? null);
    expect(xml).toContain('<lastmod>2026-01-02</lastmod>');
    expect(xml).toContain('<lastmod>2026-03-04</lastmod>');
    // the home page and the tale list carry different dates
    const home = xml.slice(
      xml.indexOf('<loc>https://taletranscend.web.app/</loc>') - 40,
      xml.indexOf('/library')
    );
    expect(home).toContain('2026-01-02');
    expect(home).not.toContain('2026-03-04');
  });

  it.skipIf(!hasGitHistory)('reads a real commit date for a tracked file', () => {
    const date = lastCommitDate('package.json');
    expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(Number(date.slice(0, 4))).toBeGreaterThan(2000);
  });
});
