// src/pages/reader/navigation.js
// Handles prev/next chapter navigation buttons and returning to the tale view.

import { readerState } from './state.js';
import { initIcons } from '@ui/icons.js';
import {
  navigateTo,
  escapeHtml as escapeHtml,
  taleUrl,
  readerUrl,
  createLogger,
  markNextNavigationBack,
} from '@/utils';

const log = createLogger('ReaderNavigation');

/**
 * Renders the previous/next chapter navigation buttons and wires their click handlers.
 *
 * @param {Object} nav - Navigation context from getChapter()
 * @param {boolean} nav.hasPrev
 * @param {boolean} nav.hasNext
 * @param {number|null} nav.prevIndex
 * @param {number|null} nav.nextIndex
 * @param {string|null} nav.prevTitle
 * @param {string|null} nav.nextTitle
 */
export function applyNavigation(nav) {
  const container = document.getElementById('chapter-nav');
  if (!container) return;

  log.debug('Applying navigation', nav);

  const prev = nav.hasPrev
    ? `
    <button class="chapter-nav-btn glass hover-lift group" data-nav-index="${nav.prevIndex}" type="button">
      <i data-lucide="chevron-left" class="shrink-0" style="width:20px;height:20px;color:var(--accent-tint);transition:transform 200ms"></i>
      <div class="min-w-0">
        <div class="chapter-nav-label">Previous &middot; Fragment ${nav.prevIndex + 1}</div>
        <div class="chapter-nav-title">${escapeHtml(nav.prevTitle || 'Untitled')}</div>
      </div>
    </button>`
    : '<div></div>';

  const next = nav.hasNext
    ? `
    <button class="chapter-nav-btn chapter-nav-btn--right glass hover-lift group" data-nav-index="${nav.nextIndex}" type="button">
      <div class="min-w-0">
        <div class="chapter-nav-label">Next &middot; Fragment ${nav.nextIndex + 1}</div>
        <div class="chapter-nav-title">${escapeHtml(nav.nextTitle || 'Untitled')}</div>
      </div>
      <i data-lucide="chevron-right" class="shrink-0" style="width:20px;height:20px;color:var(--accent-tint);transition:transform 200ms"></i>
    </button>`
    : `<div class="chapter-nav-end glass flex flex-wrap items-center justify-center gap-3 rounded-2xl p-4 text-xs" style="color:var(--reader-muted)">
        <span>End of ${escapeHtml(readerState.taleTitle)}</span>
        <button class="chapter-nav-end-link" type="button" data-back-to-tale>
          Back to tale
        </button>
      </div>`;

  container.innerHTML = prev + next;

  container.querySelectorAll('[data-nav-index]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextIndex = Number(btn.dataset.navIndex);
      navigateTo(readerUrl(readerState.taleId, nextIndex));
    });
  });

  container.querySelectorAll('[data-back-to-tale]').forEach((btn) => {
    btn.addEventListener('click', goBackToTale);
  });

  initIcons(container);
}

/**
 * Returns the user to the tale summary page.
 * Bug fix: was using hardcoded '/src/views/tale.html' absolute path.
 * Now uses a relative path that works regardless of deployment root.
 */
export function goBackToTale() {
  const taleId = readerState.taleId;
  // Traversal when the previous entry is this tale page: history.back()
  // lets direction detection (navigation.activation) drive the slide-out.
  // Referrer + history length are the available previous-entry evidence,
  // mirroring safeNavigateBack's guards in src/utils/navigation.ts.
  if (taleId && typeof document !== 'undefined') {
    const referrer = document.referrer || '';
    if (referrer && window.history && window.history.length > 1) {
      try {
        const referrerUrl = new URL(referrer, window.location.origin);
        const destinationUrl = new URL(taleUrl(taleId), window.location.origin);
        if (
          referrerUrl.origin === window.location.origin &&
          referrerUrl.pathname === destinationUrl.pathname
        ) {
          window.history.back();
          return;
        }
      } catch {
        // Malformed referrer: fall through to the marked push below.
      }
    }
  }

  // Push fallback is semantically "back": flag it so the destination
  // slides out instead of in.
  markNextNavigationBack();
  if (taleId) {
    navigateTo(taleUrl(taleId));
  } else {
    navigateTo('library.html');
  }
}
