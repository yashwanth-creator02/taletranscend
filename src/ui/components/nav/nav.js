// src/ui/components/nav/nav.js
//
// ┌─────────────────────────────────────────────────────────────────┐
// │  TaleTranscend — Shared Navigation Component                    │
// │                                                                 │
// │  Public API:                                                    │
// │    hydrateNav()   — Wire listeners + auth to template markup    │
// │    destroyNav()   — Tear everything down (tests / full teardown) │
// │                                                                 │
// │  The markup itself is not built here. It lives in                │
// │  src/views/shell.html and is inlined into index/library/toc by   │
// │  scripts/vite-plugin-shell-template.mjs before the first paint.  │
// │                                                                 │
// │  Usage (every shell page entry file):                            │
// │    import { hydrateNav } from '@ui/components/nav/nav.js';      │
// │    hydrateNav();                                                │
// └─────────────────────────────────────────────────────────────────┘
//
// Internal architecture:
//   nav.config.js          — Link/command data (pure config)
//   nav.state.js           — Shared mutable state singleton
//   nav.utils.js           — Pure helper functions
//   nav.templates.js       — Runtime account/user markup builders
//   nav.command-palette.js — Palette open/close/filter/execute
//   nav.interactions.js    — Event listeners, scroll, auth sync

import { auth, onAuthStateChanged } from '@fb/index.js';
import { initAppTheme } from '@config/theme.config.js';

import { navState } from './nav.state.js';
import { renderIcons } from './nav.utils.js';
import { attachGlobalListeners, detachGlobalListeners, updateNavUser } from './nav.interactions.js';
import { updateNavActiveLinks } from '@/utils/router.js';
import { createLogger } from '@/utils';

const log = createLogger('Nav');

/** Element ids the shell template must provide. */
const SHELL_IDS = ['app-nav', 'app-dock', 'nav-command-palette', 'nav-notifications-container'];

/* ─────────────────────────────────────────────
   Public lifecycle API
   ───────────────────────────────────────────── */

/**
 * Brings the template-rendered app shell to life.
 *
 * Order of operations:
 *   1. Synchronize & apply global application theme
 *   2. Mark the active nav link for the current URL
 *   3. Initialise Lucide icons within the shell markup
 *   4. Attach global event listeners (click, keydown, scroll)
 *   5. Subscribe to Firebase auth state — swaps user area on resolve
 *
 * Safe to call multiple times: the second call is a no-op while the shell
 * is hydrated. A missing template is a build-configuration error, so it is
 * logged rather than thrown — the page still renders its content.
 */
export function hydrateNav() {
  initAppTheme();

  if (navState.hydrated) return;

  const missing = SHELL_IDS.filter((id) => !document.getElementById(id));
  if (missing.length > 0) {
    log.warn('Shell template missing', { missing });
    return;
  }

  log.info('Hydrating Navigation');

  updateNavActiveLinks(window.location.href);
  renderIcons();
  attachGlobalListeners();

  navState.unsubscribeAuth?.();
  navState.unsubscribeAuth = onAuthStateChanged(auth, updateNavUser);

  // Only once every step above has run: a throw midway must leave the shell
  // retryable rather than permanently half-wired.
  navState.hydrated = true;
}

/**
 * Tears down the navigation component completely.
 *
 * - Unsubscribes from Firebase auth
 * - Removes global event listeners + scroll handler
 * - Removes the shell DOM nodes
 * - Resets shared state so a fresh document can hydrate again
 *
 * Only tests and full teardowns call this; the shell markup belongs to the
 * document, so a re-hydrate needs the template back in the DOM first.
 */
export function destroyNav() {
  log.info('Destroying Navigation');
  navState.unsubscribeAuth?.();
  navState.unsubscribeAuth = null;

  detachGlobalListeners();

  for (const id of SHELL_IDS) document.getElementById(id)?.remove();

  navState.currentUser = null;
  navState.commandPaletteOpen = false;
  navState.commandFocusedIndex = -1;
  navState.commandFilteredItems = [];
  navState.hydrated = false;
}
