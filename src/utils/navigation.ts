// src/utils/navigation.ts
//
// Central URL resolution and page-transition helpers.
//
// Every internal link in the app goes through resolveHref(). That is what
// makes the routing shape a single decision rather than 60 scattered string
// literals — and it is why fixing the shape below was a one-line change.

import { initDevMode } from './dev.utils.ts';
import { createLogger } from './logger.ts';
import { installErrorBoundary, isErrorPagePath } from './error-navigation.ts';
import { initRouter, softNavigate, isSmallChange } from './router.js';
import { cacheService } from '@services/cache.service.js';
import { HAS_VISITED_KEY, getAuthMemory, rememberAuth } from '@services/auth-memory.storage.js';
import { initGlobalPaletteShortcut } from '@ui/components/nav/nav.global.js';
import { initScrollToTop } from '@ui/components/scrollToTop.js';

const log = createLogger('Navigation');

const TRANSITION_DURATION_MS = 220;

/**
 * Prefix applied to bare view names.
 *
 * This used to be `/src/views/`, which mirrored the source layout into the
 * URL bar: every link in the app pointed at
 * `taletranscend.web.app/src/views/library.html`. The rewrites in
 * firebase.json map `/library` → `/library.html`, so none of them ever
 * matched and the clean URLs they describe were unreachable.
 *
 * With Vite's root set to `src/views`, the build output is flat and this is
 * simply the site root.
 */
export const VIEWS_PATH = '/';

export { HAS_VISITED_KEY };

/**
 * Checks if the current visitor is a new user: someone who has never been
 * shown the login gate and has no remembered authentication on this browser.
 * In unit testing (Vitest), returns false by default unless ignoreTestEnv is set to true.
 *
 * The old implementation also probed localStorage for a `firebase:authUser`
 * key to detect an existing session. That key is the Firebase v8 format; this
 * app runs the modern SDK, which persists sessions in IndexedDB, so the probe
 * never matched. Session provenance is now recorded explicitly by
 * `rememberAuth()` instead — see src/services/auth-memory.storage.js.
 */
export function isNewUser(ignoreTestEnv = false): boolean {
  if (typeof window === 'undefined') return false;
  if (!ignoreTestEnv && typeof process !== 'undefined' && process.env?.NODE_ENV === 'test') {
    return false;
  }

  try {
    if (getAuthMemory()) return false;
    if (localStorage.getItem(HAS_VISITED_KEY)) return false;
    return true;
  } catch {
    return false;
  }
}

/**
 * Marks the current user as having visited/onboarded so future sessions navigate normally.
 */
export function markUserVisited(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(HAS_VISITED_KEY, 'true');
  } catch {
    // Ignore storage restrictions
  }
}

/**
 * Records that the visitor has been shown the login gate, durably.
 *
 * Called when the login page loads. Without this, a first-time visitor who
 * left the login page by any route other than clicking one of its links
 * (back button, typed URL, closing the tab) had no memory written, so every
 * later visit was redirected to the login page again.
 *
 * No-op when any memory already exists, so a session-only login is never
 * silently upgraded to a durable one.
 */
export function acknowledgeGate(): void {
  if (typeof window === 'undefined') return;
  try {
    if (getAuthMemory() || localStorage.getItem(HAS_VISITED_KEY)) return;
    rememberAuth({ method: 'gate' }, { durable: true });
  } catch {
    // Ignore storage restrictions
  }
}

/**
 * Gatekeeper for new users: redirects any first-time visitor to the Login page.
 * Preserves the intended destination via `returnUrl` query parameter.
 *
 * @returns {boolean} True if redirected, false if allowed through.
 */
export function checkNewUserGate(ignoreTestEnv = false): boolean {
  if (!isNewUser(ignoreTestEnv)) return false;
  if (typeof window === 'undefined') return false;

  const pathname = window.location.pathname;
  if (pathname === '/login' || pathname === '/login.html' || pathname.startsWith('/login')) {
    return false;
  }

  const currentPathWithSearch =
    (window.location.pathname || '') +
    (window.location.search || '') +
    (window.location.hash || '');
  const returnParam =
    currentPathWithSearch &&
    currentPathWithSearch !== '/' &&
    currentPathWithSearch !== '/index.html'
      ? `?returnUrl=${encodeURIComponent(currentPathWithSearch)}`
      : '';

  log.info('New user detected — redirecting first visit to login page', {
    from: currentPathWithSearch,
  });

  if (typeof window.location.replace === 'function') {
    window.location.replace(`/login.html${returnParam}`);
  } else {
    window.location.href = `/login.html${returnParam}`;
  }
  return true;
}

/**
 * Initialises per-page boot behaviour.
 *
 * It used to also set `documentElement.style.opacity = '0'` and rely on
 * readyReveal() to undo it. That made every page's visibility conditional on
 * a JavaScript module resolving successfully — a blocked CDN or a single
 * import error left a fully-rendered page invisible with no way back. The
 * fade now lives in base.css as a CSS animation with `forwards`, so it
 * completes whether or not this file ever runs.
 */
export function initPageReveal(): void {
  initDevMode();
  if (typeof document !== 'undefined') {
    installErrorBoundary({ fatalFallback: 500 });

    // Error pages are destinations, not onboarding surfaces. Sending a
    // first-time visitor from /403 to /login.html would hide the failure
    // they are trying to understand.
    const onErrorPage = isErrorPagePath(window.location.pathname);
    if (!onErrorPage && checkNewUserGate()) {
      return;
    }
    initRouter();
    initNavDirection();
    initGlobalPaletteShortcut();
    initScrollToTop();
  }
}

/**
 * Marks the document body as booted to reveal styled content and fade the boot curtain.
 */
export function readyReveal(): void {
  if (typeof document !== 'undefined' && document.body) {
    document.body.classList.add('booted');
    document.body.style.opacity = '';
    document.body.style.pointerEvents = '';
  }
}

/**
 * Resolves a view name or URL to a final href.
 *
 * Accepts:
 *   - bare view names       "library"      → "/library.html"
 *   - view filenames        "library.html" → "/library.html"
 *   - view + query          "tale.html?id=x" → "/tale.html?id=x"
 *   - root-relative paths   "/shelf"       → unchanged
 *   - absolute URLs         "https://…"    → unchanged
 *
 * Relative forms are normalised to root-relative deliberately. Firebase
 * rewrites `/tale/**` to tale.html, so a page served at `/tale/abc` would
 * resolve a relative `library.html` to `/tale/library.html` — a 404 that
 * only appears on deep links and never in local development.
 */
export function resolveHref(target: string): string {
  const value = target.trim();
  if (!value) return value;

  const isExternal =
    /^(https?:)?\/\//i.test(value) ||
    value.startsWith('mailto:') ||
    value.startsWith('tel:') ||
    value.startsWith('#');

  if (isExternal || value.startsWith('/')) return value;

  const cleaned = value.replace(/^\.?\//, '');
  const [path, query = ''] = cleaned.split(/(?=[?#])/, 2);
  const isAsset = /\.(png|jpe?g|svg|webp|ico|gif|avif|css|js|json|xml|txt)$/i.test(path);
  const withExtension = isAsset || path.endsWith('.html') ? path : `${path}.html`;

  return `${VIEWS_PATH}${withExtension}${query}`;
}

/**
 * Returns the canonical hierarchical URL for a tale detail page.
 * Produces `/tales/{taleId}` which Firebase rewrites to `/tale.html`.
 *
 * All internal navigation to a tale page should go through this helper so that
 * the URL scheme is a single decision rather than scattered string literals.
 *
 * @param taleId - Firestore document ID of the tale
 * @param origin - Optional base origin for absolute URLs (e.g. window.location.origin)
 */
export function taleUrl(taleId: string, origin?: string): string {
  const path = `/tales/${encodeURIComponent(taleId)}`;
  return origin ? `${origin}${path}` : path;
}

/**
 * Returns the canonical hierarchical URL for a reader chapter page.
 * Produces `/tales/{taleId}/read/{chapterIndex}` which Firebase rewrites to `/reader.html`.
 *
 * @param taleId       - Firestore document ID of the tale
 * @param chapterIndex - 0-based chapter index (defaults to 0)
 * @param origin       - Optional base origin for absolute URLs
 */
export function readerUrl(
  taleId: string,
  chapterIndex: number | string = 0,
  origin?: string
): string {
  const path = `/tales/${encodeURIComponent(taleId)}/read/${chapterIndex}`;
  return origin ? `${origin}${path}` : path;
}

/**
 * Navigates to a destination view.
 * If small change: swaps respective div (#main-content) instantly.
 * If large change: executes full browser reload with smooth fade.
 *
 * @param target - Destination view name or URL
 * @param delay  - Extra delay in ms before the location changes (for full reloads)
 */
export function navigateTo(target: string, delay = 0): void {
  if (!target) return;

  const href = resolveHref(target);
  log.info('Navigating to', { target, resolvedHref: href });

  // If repeat visit in this session and small change: soft navigate
  if (
    typeof window !== 'undefined' &&
    !cacheService.isFirstVisit(href) &&
    isSmallChange(window.location.href, href)
  ) {
    softNavigate(href);
    return;
  }

  // First visit or large change: respect motion preference and reload page fully
  const reduced =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (reduced) {
    window.location.href = href;
    return;
  }

  // Same guard as router.executeFullReload: with cross-document View
  // Transitions the browser animates the swap, so the manual fade and its
  // wait would only fight it. delay still applies on this path.
  const crossDocumentSupported = typeof window !== 'undefined' && 'PageSwapEvent' in window;
  if (crossDocumentSupported) {
    if (delay > 0) {
      window.setTimeout(() => {
        window.location.href = href;
      }, delay);
    } else {
      window.location.href = href;
    }
    return;
  }

  const body = document.body;
  if (body) {
    body.style.transition = `opacity ${TRANSITION_DURATION_MS}ms var(--ease-standard, ease)`;
    body.style.opacity = '0';
    body.style.pointerEvents = 'none';
  }

  window.setTimeout(() => {
    window.location.href = href;
  }, TRANSITION_DURATION_MS + delay);
}

export type NavDirection = 'forward' | 'back';

export type NavActivationLike =
  | {
      navigationType?: string;
      entry?: { index?: number } | null;
      from?: { index?: number } | null;
    }
  | null
  | undefined;

/**
 * Resolves the direction of the navigation that revealed this document.
 * Pure: no DOM or storage access. Rule order: an explicit stored 'back'
 * flag (deep-link push, see safeNavigateBack) beats the activation type;
 * a traverse compares entry indices; push/replace is forward; anything
 * else (reload, unsupported, shape mismatch) is undefined so the default
 * cross-fade applies.
 */
export function getNavDirection(
  activation: NavActivationLike,
  storedFlag: string | null | undefined
): NavDirection | undefined {
  if (storedFlag === 'back') return 'back';

  if (!activation || typeof activation !== 'object') return undefined;

  if (activation.navigationType === 'traverse') {
    const fromIndex = activation.from?.index;
    const entryIndex = activation.entry?.index;
    if (typeof fromIndex !== 'number' || typeof entryIndex !== 'number') return undefined;
    if (fromIndex > entryIndex) return 'back';
    if (fromIndex < entryIndex) return 'forward';
    return undefined;
  }

  if (activation.navigationType === 'push' || activation.navigationType === 'replace') {
    return 'forward';
  }

  return undefined;
}

let navDirectionWired = false;

/**
 * One-shot pagereveal listener that stamps `data-nav-dir` on <html> for the
 * directional cross-document transition CSS in base.css. Feature-detected:
 * where `navigation.activation` is unavailable nothing is set and the
 * default fade applies. The `tt-nav-dir` session flag is read once and
 * deleted immediately.
 */
export function initNavDirection(): void {
  if (typeof window === 'undefined' || navDirectionWired) return;
  if (typeof window.addEventListener !== 'function') return;
  const nav = (window as { navigation?: { activation?: NavActivationLike } }).navigation;
  if (!('navigationActivation' in window) && !nav?.activation) return;

  navDirectionWired = true;

  // Sync stamp: pagereveal fires before deferred page modules run (observed
  // ~33ms in Chromium, readyState interactive), so a listener registered
  // here would miss it. activation stays readable after load, so stamp now
  // from activation + flag, consuming the flag (read once, deleted) exactly
  // as the pagereveal contract requires.
  const stamp = (consume: boolean) => {
    if (typeof document !== 'undefined' && document.documentElement.dataset.navDir) {
      if (consume) consumeFlag();
      return;
    }
    const activation = (window as { navigation?: { activation?: NavActivationLike } }).navigation
      ?.activation;
    const direction = getNavDirection(activation, readFlag());
    if (consume) consumeFlag();
    if (direction && typeof document !== 'undefined') {
      document.documentElement.dataset.navDir = direction;
    }
  };

  const readFlag = (): string | null => {
    try {
      return window.sessionStorage.getItem('tt-nav-dir');
    } catch {
      return null;
    }
  };

  const consumeFlag = () => {
    try {
      window.sessionStorage.removeItem('tt-nav-dir');
    } catch {
      // Ignore storage restrictions.
    }
  };

  stamp(true);
  // Kept for the case init ran before pagereveal, and bfcache restores.
  // Never clobbers a direction already stamped (see stamp guard).
  window.addEventListener('pagereveal', () => stamp(true), { once: true });
}

/**
 * Marks the next navigation as semantically "back" even though it is a push
 * (see safeNavigateBack's fallback and the reader's goBackToTale).
 * initNavDirection's pagereveal listener reads and deletes the flag.
 */
export function markNextNavigationBack(): void {
  try {
    window.sessionStorage.setItem('tt-nav-dir', 'back');
  } catch {
    // Storage unavailable; direction falls back to activation/default fade.
  }
}

/**
 * Safely navigates back to the originating in-app page, or falls back to home.
 * Prevents navigating back to the login page when the visitor is identified/authenticated,
 * and handles pasted URLs (no in-app history or cross-origin referrer) by routing to home.
 *
 * @param fallback - Destination when history.back() is unavailable or would lead to login (default: '/index.html').
 */
export function safeNavigateBack(fallback = '/index.html'): void {
  if (typeof window === 'undefined') return;

  const resolvedFallback = resolveHref(fallback);

  const isLoginUrl = (urlStr: string): boolean => {
    if (!urlStr) return false;
    try {
      const parsed = new URL(urlStr, window.location.origin);
      const p = parsed.pathname.toLowerCase();
      return (
        p === '/login' ||
        p === '/login.html' ||
        p.endsWith('/login.html') ||
        p.endsWith('/login') ||
        p.startsWith('/login')
      );
    } catch {
      return urlStr.includes('login');
    }
  };

  const hasHistory = Boolean(window.history && window.history.length > 1);
  const referrer = typeof document !== 'undefined' ? document.referrer : '';

  if (hasHistory && referrer) {
    try {
      const referrerUrl = new URL(referrer, window.location.origin);
      const isSameOrigin = referrerUrl.origin === window.location.origin;
      if (isSameOrigin && !isLoginUrl(referrer)) {
        window.history.back();
        return;
      }
    } catch {
      // Malformed referrer fallback
    }
  }

  const softNavUrl = window.history?.state?.url;
  if (hasHistory && softNavUrl && !isLoginUrl(softNavUrl)) {
    window.history.back();
    return;
  }

  // Safe fallback to home or specified destination instead of login.
  // This push is semantically "back", so mark it for initNavDirection:
  // without the flag the destination would slide in forward instead of out.
  markNextNavigationBack();
  if (typeof window.location.assign === 'function') {
    window.location.assign(resolvedFallback);
  } else {
    window.location.href = resolvedFallback;
  }
}

// Reset body pointer-events and opacity when navigating via browser back/forward buttons (bfcache)
if (typeof window !== 'undefined') {
  window.addEventListener('pageshow', () => {
    if (typeof document !== 'undefined' && document.body) {
      document.body.style.opacity = '';
      document.body.style.pointerEvents = '';
      document.body.classList.add('booted');
    }
  });
}

log.debug('Navigation initialized');
