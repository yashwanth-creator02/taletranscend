// Regression: an author-controlled heading must never become markup in the reader's TOC panel.
// Reproduces the exploit end to end: chapter text -> sanitizeHtml -> heading id read back from the
// DOM -> renderTocPanel. The author types no quote characters; "&quot;" is decoded by the parser.
import { describe, it, expect } from 'vitest';
import { renderTocPanel } from '../templates.js';
import { sanitizeHtml, escapeHtml } from '@/utils';

function processHeading(line) {
  // mirrors reader/content.js::_processContent for "## " headings
  const title = line.slice(3);
  const id = title.toLowerCase().replace(/\s+/g, '-');
  return `<h3 id="${escapeHtml(id)}">${escapeHtml(title)}</h3>`;
}

describe('reader TOC: heading ids are inert', () => {
  it('does not turn a crafted heading into an event-handler attribute', () => {
    const article = document.createElement('article');
    article.innerHTML = sanitizeHtml(
      processHeading('## a&quot;onmouseover=&quot;alert(document.domain)')
    );
    const sections = [...article.querySelectorAll('h3')].map((h) => ({
      id: h.id,
      level: 3,
      title: h.textContent,
    }));

    const html = renderTocPanel(
      [{ id: 'c1', title: 'One', index: 0, sections }],
      'c1',
      {},
      '',
      'Tale',
      { userId: 'u', taleId: 't' }
    );
    const host = document.createElement('div');
    host.innerHTML = html;
    const btn = host.querySelector('.toc-section-btn');

    expect([...btn.attributes].some((a) => a.name.startsWith('on'))).toBe(false);
    // the section id survives intact as DATA
    expect(btn.dataset.sectionId).toBe('a&quot;onmouseover=&quot;alert(document.domain)');
  });
});
