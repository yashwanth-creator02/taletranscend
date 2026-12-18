// src/pages/status/status.js
//
// Controller for the static service-status page (src/views/status.html). It
// reads ?kind=quota&service=... and the context sessionStorage written by
// src/utils/service-status.ts and paints the explanation. This graph must stay
// Firebase-free: the page has to render when the backend has stopped answering.

import '@css/base.css';
import '@css/components.css';
import { initAppTheme } from '@config/theme.config.js';
import { initIcons } from '@ui/icons.js';
import { initPageReveal, readyReveal } from '@/utils/navigation.ts';
import { isErrorPagePath } from '@/utils/error-navigation.ts';
import {
  clearQuotaContext,
  formatResetTime,
  nextDailyReset,
  readQuotaContext,
  STATUS_PAGE_PATH,
} from '@/utils/service-status.ts';

const SERVICES = new Set(['firestore', 'auth', 'unknown']);

function readServiceParam(search) {
  try {
    const params = new URLSearchParams(search);
    if (params.get('kind') !== 'quota') return null;
    const service = params.get('service');
    return SERVICES.has(service) ? service : null;
  } catch {
    return null;
  }
}

/**
 * Resolves the copy for the page from the query and the stored quota context.
 * Exported so tests can pin the copy and reset-time decisions without a DOM.
 */
export function resolveStatus({ search, context, now = Date.now() }) {
  const paramService = readServiceParam(search);
  const contextMatches =
    context && (!paramService || paramService === context.service) ? context : null;

  const service = contextMatches?.service ?? paramService;
  let resetAt = contextMatches ? contextMatches.resetAt : null;

  if (!service) {
    return {
      service: null,
      heading: 'Service status',
      body: 'No recent service limit is recorded in this tab. Try again, or return home.',
      resetText: '',
      resetHidden: true,
      showContext: false,
      contextResetAt: null,
    };
  }

  if (service === 'firestore' && resetAt === null) {
    resetAt = nextDailyReset(new Date(now));
  }

  const base = {
    service,
    showContext: Boolean(contextMatches) && contextMatches.service === service,
    contextResetAt: resetAt,
    resetHidden: false,
  };

  if (service === 'firestore') {
    const restored = resetAt <= now;
    return {
      ...base,
      heading: restored ? 'The allowance should be restored' : 'Daily Firestore allowance reached',
      body: restored
        ? 'Firestore’s daily allowance has reset. Try again to pick up where you left off.'
        : 'The free daily Firestore allowance is spent. Reading and saving resume after the reset.',
      resetText: `${restored ? 'Was due around' : 'Resets around'} ${formatResetTime(resetAt)}.`,
    };
  }

  if (service === 'auth') {
    return {
      ...base,
      heading: 'Sign-in is temporarily limited',
      body: 'Sign-in requests reached a limit. Reading, browsing and saved progress still work.',
      resetText: 'Try again later.',
    };
  }

  return {
    ...base,
    heading: 'The archive hit a usage limit',
    body: 'A Firebase service reached its daily allowance. Try again later.',
    resetText: '',
    resetHidden: true,
  };
}

function formatTimestamp(timestamp) {
  const date = new Date(timestamp);
  try {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(date);
  } catch {
    return date.toLocaleString();
  }
}

function setText(id, value) {
  const element = document.getElementById(id);
  if (element) element.textContent = value;
}

function isSafeRetrySource(source) {
  if (typeof source !== 'string' || !source.startsWith('/') || source.startsWith('//')) {
    return false;
  }

  try {
    const url = new URL(source, window.location.origin);
    const path = url.pathname.replace(/\/$/, '');
    if (isErrorPagePath(url.pathname)) return false;
    if (path === STATUS_PAGE_PATH || path === STATUS_PAGE_PATH.replace(/\.html$/, '')) {
      return false;
    }
    return url.origin === window.location.origin;
  } catch {
    return false;
  }
}

function renderStatus(context) {
  const view = resolveStatus({ search: window.location.search, context });

  setText('status-title', view.heading);
  setText('status-body', view.body);
  document.title = `${view.heading} | TaleTranscend`;

  const canonical = document.querySelector('link[rel="canonical"]');
  if (canonical) canonical.href = `${window.location.origin}/status`;

  const reset = document.getElementById('status-reset');
  if (reset) {
    reset.hidden = view.resetHidden;
    reset.textContent = view.resetText;
  }

  const panel = document.getElementById('error-context');
  if (!panel) return;

  if (!view.showContext || !context) {
    panel.hidden = true;
    return;
  }

  setText('error-context-source', context.source);
  const time = document.getElementById('error-context-time');
  if (time) {
    time.textContent = formatTimestamp(context.detectedAt);
    time.dateTime = new Date(context.detectedAt).toISOString();
  }
  panel.hidden = false;
}

function setupRetry() {
  const buttons = document.querySelectorAll('[data-status-retry]');
  if (!buttons.length) return;

  buttons.forEach((button) => {
    button.addEventListener('click', () => {
      const context = readQuotaContext();
      clearQuotaContext();

      if (context && isSafeRetrySource(context.source)) {
        window.location.assign(context.source);
        return;
      }
      window.location.reload();
    });
  });
}

function setupOfflineHint() {
  const hint = document.getElementById('error-offline-hint');
  if (!hint) return;

  const update = () => {
    hint.hidden = navigator.onLine !== false;
  };

  update();
  window.addEventListener('online', update);
  window.addEventListener('offline', update);
}

export function initStatusPage() {
  const context = readQuotaContext();
  renderStatus(context);
  setupRetry();
  setupOfflineHint();
  initIcons();
  readyReveal();
}

initAppTheme();
initPageReveal();

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initStatusPage, { once: true });
} else {
  initStatusPage();
}
