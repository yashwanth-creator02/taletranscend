// src/pages/status/__tests__/status.test.js
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { initStatusPage, resolveStatus } from '../status.js';
import {
  QUOTA_CONTEXT_KEY,
  QUOTA_GUARD_KEY,
  nextDailyReset,
} from '../../../utils/service-status.ts';

const TEMPLATE = `
  <h1 id="status-title"></h1>
  <p id="status-body"></p>
  <p id="status-reset" hidden></p>
  <button type="button" data-status-retry>Try again</button>
  <section id="error-context" hidden>
    <span id="error-context-source"></span>
    <time id="error-context-time"></time>
  </section>
  <p id="error-offline-hint" hidden></p>
  <link rel="canonical" href="https://taletranscend.web.app/status" />
`;

const NOW = new Date('2026-12-19T12:00:00Z').getTime();
const NEXT_RESET = Date.parse('2026-12-20T08:00:00Z');

function installLocation(pathname = '/status', search = '') {
  delete window.location;
  window.location = {
    pathname,
    search,
    href: `http://localhost:3000${pathname}${search}`,
    origin: 'http://localhost:3000',
    assign: vi.fn(),
    replace: vi.fn(),
    reload: vi.fn(),
  };
}

function writeContext(overrides = {}) {
  sessionStorage.setItem(
    QUOTA_CONTEXT_KEY,
    JSON.stringify({
      kind: 'quota',
      service: 'firestore',
      code: 'resource-exhausted',
      reason: 'resource-exhausted',
      detectedAt: NOW,
      resetAt: NEXT_RESET,
      source: '/library.html?filter=epic',
      ...overrides,
    })
  );
}

function mount() {
  document.body.innerHTML = TEMPLATE;
  sessionStorage.setItem(QUOTA_GUARD_KEY, `firestore:${NEXT_RESET}`);
  initStatusPage();
}

describe('status page', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    sessionStorage.clear();
    installLocation();
    vi.stubGlobal('navigator', { ...navigator, onLine: true });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    sessionStorage.clear();
    document.body.innerHTML = '';
  });

  describe('resolveStatus', () => {
    it('uses the context when the query agrees', () => {
      const view = resolveStatus({
        search: '?kind=quota&service=firestore',
        context: {
          service: 'firestore',
          resetAt: NEXT_RESET,
          detectedAt: NOW,
          source: '/library.html',
        },
        now: NOW,
      });

      expect(view).toMatchObject({
        service: 'firestore',
        heading: 'Daily Firestore allowance reached',
        showContext: true,
      });
      expect(view.resetText).toMatch(/Resets around .*12:00\s?(?:am|AM).*(?:PST|GMT-8)/i);
      expect(view.resetHidden).toBe(false);
    });

    it('names the auth limit without a reset clock', () => {
      const view = resolveStatus({
        search: '?kind=quota&service=auth',
        context: null,
        now: NOW,
      });

      expect(view).toMatchObject({
        service: 'auth',
        heading: 'Sign-in is temporarily limited',
        resetText: 'Try again later.',
        resetHidden: false,
        showContext: false,
      });
    });

    it('says the allowance should be restored once the reset has passed', () => {
      const view = resolveStatus({
        search: '?kind=quota&service=firestore',
        context: {
          service: 'firestore',
          resetAt: NOW - 1,
          detectedAt: NOW - 3_600_000,
          source: '/library.html',
        },
        now: NOW,
      });
      expect(view.heading).toBe('The allowance should be restored');
      expect(view.resetText).toMatch(/Was due around /);
      expect(view.resetHidden).toBe(false);
    });

    it('falls back to midnight Pacific when firestore is named without a context', () => {
      const view = resolveStatus({
        search: '?kind=quota&service=firestore',
        context: null,
        now: NOW,
      });
      expect(view.service).toBe('firestore');
      expect(view.resetHidden).toBe(false);
      expect(view.contextResetAt).toBe(nextDailyReset(new Date(NOW)));
    });

    it('uses the generic limit copy for an unknown service', () => {
      const view = resolveStatus({
        search: '?kind=quota&service=unknown',
        context: null,
        now: NOW,
      });
      expect(view.heading).toBe('The archive hit a usage limit');
      expect(view.resetHidden).toBe(true);
    });

    it('shows the neutral page with no params and no context', () => {
      const view = resolveStatus({ search: '', context: null, now: NOW });
      expect(view.heading).toBe('Service status');
      expect(view.body).toContain('No recent service limit');
      expect(view.resetHidden).toBe(true);
    });
  });

  describe('initStatusPage', () => {
    it('renders the firestore copy, reset time, canonical and request details', () => {
      installLocation('/status', '?kind=quota&service=firestore');
      writeContext();
      mount();

      expect(document.getElementById('status-title').textContent).toBe(
        'Daily Firestore allowance reached'
      );
      expect(document.getElementById('status-body').textContent).toContain('Firestore');
      const reset = document.getElementById('status-reset');
      expect(reset.hidden).toBe(false);
      expect(reset.textContent).toMatch(/December 20, 2026|20 December 2026/);
      expect(reset.textContent).toMatch(/12:00\s?(?:am|AM)/);
      expect(document.title).toBe('Daily Firestore allowance reached | TaleTranscend');
      expect(document.querySelector('link[rel="canonical"]').href).toBe(
        'http://localhost:3000/status'
      );
      const panel = document.getElementById('error-context');
      expect(panel.hidden).toBe(false);
      expect(document.getElementById('error-context-source').textContent).toBe(
        '/library.html?filter=epic'
      );
      expect(document.getElementById('error-context-time').dateTime).toBe(
        new Date(NOW).toISOString()
      );
    });

    it('hides the request details when the context is for another service', () => {
      installLocation('/status', '?kind=quota&service=auth');
      writeContext({ service: 'firestore' });
      mount();

      expect(document.getElementById('status-title').textContent).toBe(
        'Sign-in is temporarily limited'
      );
      expect(document.getElementById('error-context').hidden).toBe(true);
      expect(document.getElementById('error-context-source').textContent).toBe('');
    });

    it('renders the neutral fallback with no query and no context', () => {
      mount();

      expect(document.getElementById('status-title').textContent).toBe('Service status');
      expect(document.getElementById('status-reset').hidden).toBe(true);
      expect(document.getElementById('error-context').hidden).toBe(true);
      expect(document.title).toBe('Service status | TaleTranscend');
    });

    it('ignores a stale context and keeps the guard until Try again', () => {
      installLocation('/status', '?kind=quota&service=firestore');
      writeContext({ detectedAt: NOW - 10 * 60 * 1000 });
      mount();

      expect(document.getElementById('error-context').hidden).toBe(true);
      expect(sessionStorage.getItem(QUOTA_CONTEXT_KEY)).toBeNull();
      expect(sessionStorage.getItem(QUOTA_GUARD_KEY)).toBe(`firestore:${NEXT_RESET}`);
    });

    it('Try again clears the context and guard, then assigns the source', () => {
      installLocation('/status', '?kind=quota&service=firestore');
      writeContext();
      mount();

      document.querySelector('[data-status-retry]').click();

      expect(sessionStorage.getItem(QUOTA_CONTEXT_KEY)).toBeNull();
      expect(sessionStorage.getItem(QUOTA_GUARD_KEY)).toBeNull();
      expect(window.location.assign).toHaveBeenCalledWith('/library.html?filter=epic');
    });

    it.each(['//evil.example/x', '/429.html', '/status.html', 'javascript:alert(1)'])(
      'Try again reloads instead of following an unsafe source (%s)',
      (source) => {
        installLocation('/status', '?kind=quota&service=firestore');
        writeContext({ source });
        mount();

        document.querySelector('[data-status-retry]').click();

        expect(window.location.assign).not.toHaveBeenCalled();
        expect(window.location.reload).toHaveBeenCalledTimes(1);
      }
    );

    it('reloads when there is no recorded source', () => {
      installLocation('/status', '?kind=quota&service=auth');
      mount();

      document.querySelector('[data-status-retry]').click();

      expect(window.location.reload).toHaveBeenCalledTimes(1);
    });

    it('toggles the offline hint with connectivity', () => {
      mount();
      const hint = document.getElementById('error-offline-hint');
      expect(hint.hidden).toBe(true);

      vi.stubGlobal('navigator', { ...navigator, onLine: false });
      window.dispatchEvent(new Event('offline'));
      expect(hint.hidden).toBe(false);

      vi.stubGlobal('navigator', { ...navigator, onLine: true });
      window.dispatchEvent(new Event('online'));
      expect(hint.hidden).toBe(true);
    });
  });
});
