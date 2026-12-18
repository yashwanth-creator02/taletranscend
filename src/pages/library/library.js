// src/pages/library/library.js
// Library page with Previous/Next pagination.

import '@css/base.css';
import '@css/nav.css';
import '@css/components.css';
import '@css/pages/library.css';

import { initAuth } from '@fb/index.js';
import { hydrateNav } from '@ui/components/nav/nav.js';
import { initIcons } from '@ui/icons.js';
import { initPageReveal, readyReveal, createLogger, navigateTo, routeError } from '@/utils';

const log = createLogger('Library');

import { loadTalesPage, nextPage, prevPage } from './content.js';
import {
  applyAllFilters,
  setupSearch,
  setupEraFilter,
  setupToneFilter,
  setupLengthFilter,
  setupSidebarFilter,
} from './filters.js';
import { setupSidebarToggle, updateSidebarUser, showGridSkeleton, showGridError } from './ui.js';
import { setupCardInteractions } from './interactions.js';
import { libraryState } from './state.js';
import { appState } from '@state/index.js';

hydrateNav();
initPageReveal();
log.debug('Module initialized');

let initialLoadPromise = null;

export async function initLibraryPage() {
  // A soft return swaps the whole main element, so every node below - grid, era
  // bar, pagination - is fresh DOM: nothing memoised about the first load is
  // still on screen.
  const isReentry = Boolean(initialLoadPromise);

  setupSidebarToggle();
  setupSearch();
  setupToneFilter();
  setupLengthFilter();
  setupSidebarFilter();

  if (!isReentry) showGridSkeleton();

  initIcons();
  setupPagination();

  const submitBtn = document.getElementById('btn-submit-tale');
  if (submitBtn) {
    submitBtn.addEventListener('click', () => {
      navigateTo('contribution.html');
    });
  }

  const currentUid = appState.userId || libraryState.userId;
  if (currentUid) {
    libraryState.userId = currentUid;
    updateSidebarUser(appState.profile || { uid: currentUid });
    setupCardInteractions(currentUid);
  }

  if (!initialLoadPromise) {
    initialLoadPromise = (async () => {
      try {
        await loadTalesPage(1);

        if (!libraryState.eraChipsBuilt) {
          setupEraFilter(libraryState.allTales);
          libraryState.eraChipsBuilt = true;
        }

        await applyAllFilters({ showSkeleton: false });
        updatePaginationUI();
        readyReveal();
        initIcons();
      } catch (err) {
        log.error('Init failed:', err);
        if (!routeError(err, { serviceHint: 'firestore' })) {
          showGridError();
        }
        readyReveal();
      }
    })();
  } else {
    // Re-render from the tales already in memory instead of returning the
    // resolved first-load promise and leaving the swapped grid on skeletons.
    setupEraFilter(libraryState.allTales);
    libraryState.eraChipsBuilt = true;
    await applyAllFilters({ showSkeleton: false });
    updatePaginationUI();
    readyReveal();
    initIcons();
  }

  return initialLoadPromise;
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    initLibraryPage();
  });
} else {
  initLibraryPage();
}

initAuth(async (user) => {
  libraryState.userId = user.uid;
  updateSidebarUser(user);
  setupCardInteractions(user.uid);

  if (initialLoadPromise) {
    await initialLoadPromise;
    await applyAllFilters({ showSkeleton: false });
    initIcons();
  } else {
    await initLibraryPage();
  }
});

function scrollToCardsTop() {
  const main = document.getElementById('library-main');
  if (main) {
    main.scrollTo({ top: 0, behavior: 'smooth' });
  } else {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}

function setupPagination() {
  const prevBtn = document.getElementById('pagination-prev');
  const nextBtn = document.getElementById('pagination-next');

  if (prevBtn) {
    prevBtn.addEventListener('click', async () => {
      if (libraryState.currentPage <= 1 || libraryState.isLoading) return;

      setPaginationLoading(true);
      await prevPage();
      await applyAllFilters({ showSkeleton: true });
      updatePaginationUI();
      scrollToCardsTop();
      setPaginationLoading(false);
      initIcons();
    });
  }

  if (nextBtn) {
    nextBtn.addEventListener('click', async () => {
      log.debug(
        'Next clicked. Current page:',
        libraryState.currentPage,
        'Loading:',
        libraryState.isLoading
      );
      if (libraryState.isLoading) {
        log.debug('Blocked by isLoading');
        return;
      }

      const maxPage = Math.ceil(libraryState.totalTales / libraryState.talesPerPage);
      log.debug('Max page:', maxPage);
      if (libraryState.currentPage >= maxPage) {
        log.debug('Blocked by maxPage');
        return;
      }

      setPaginationLoading(true);
      log.debug('Loading page:', libraryState.currentPage + 1);
      await nextPage();
      log.debug('Page loaded. New state page:', libraryState.currentPage);
      await applyAllFilters({ showSkeleton: true });
      updatePaginationUI();
      scrollToCardsTop();
      setPaginationLoading(false);
      initIcons();
    });
  }
}

function updatePaginationUI() {
  const prevBtn = document.getElementById('pagination-prev');
  const nextBtn = document.getElementById('pagination-next');
  const pageInfo = document.getElementById('pagination-info');

  const maxPage = Math.max(1, Math.ceil(libraryState.totalTales / libraryState.talesPerPage));

  if (prevBtn) {
    prevBtn.disabled = libraryState.currentPage <= 1;
    prevBtn.classList.toggle('opacity-50', libraryState.currentPage <= 1);
    prevBtn.classList.toggle('cursor-not-allowed', libraryState.currentPage <= 1);
  }

  if (nextBtn) {
    nextBtn.disabled = libraryState.currentPage >= maxPage;
    nextBtn.classList.toggle('opacity-50', libraryState.currentPage >= maxPage);
    nextBtn.classList.toggle('cursor-not-allowed', libraryState.currentPage >= maxPage);
  }

  if (pageInfo) {
    pageInfo.textContent = `Page ${libraryState.currentPage} of ${maxPage} (${libraryState.totalTales} tales)`;
  }
}

function setPaginationLoading(loading) {
  const prevBtn = document.getElementById('pagination-prev');
  const nextBtn = document.getElementById('pagination-next');

  if (prevBtn) prevBtn.disabled = loading;
  if (nextBtn) nextBtn.disabled = loading;
}
