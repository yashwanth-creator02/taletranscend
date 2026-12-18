// src/utils/__tests__/service-status.test.ts
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  QUOTA_CONTEXT_KEY,
  QUOTA_GUARD_KEY,
  STATUS_PAGE_PATH,
  clearQuotaContext,
  detectQuotaStatus,
  formatResetTime,
  navigateToQuotaPage,
  nextDailyReset,
  quotaNotice,
  readQuotaContext,
  shouldShowQuotaPage,
  type QuotaStatus,
} from '../service-status.ts';

function installLocation(pathname = '/library.html', search = '') {
  const win = window as unknown as { location: Location };
  delete (win as { location?: Location }).location;
  win.location = {
    pathname,
    search,
    href: `http://localhost:3000${pathname}${search}`,
    origin: 'http://localhost:3000',
    replace: vi.fn(),
    assign: vi.fn(),
    reload: vi.fn(),
  } as unknown as Location;
  return win.location;
}

const NOW = new Date('2026-12-19T12:00:00Z').getTime(); // Dec 19, 04:00 PST
const NEXT_RESET = Date.parse('2026-12-20T08:00:00Z'); // Dec 20, 00:00 PST

function firestoreQuota(overrides: Record<string, unknown> = {}) {
  return { code: 'resource-exhausted', message: 'Quota exceeded.', ...overrides };
}

describe('service status', () => {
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
  });

  describe('detectQuotaStatus', () => {
    it('names Firestore when the call site supplies the hint', () => {
      const status = detectQuotaStatus(firestoreQuota(), 'firestore');

      expect(status).toMatchObject({
        kind: 'quota',
        service: 'firestore',
        code: 'resource-exhausted',
        detectedAt: NOW,
        resetAt: NEXT_RESET,
      });
    });

    it('cannot name Firestore from an unprefixed code alone', () => {
      expect(detectQuotaStatus(firestoreQuota())).toMatchObject({
        kind: 'quota',
        service: 'unknown',
        resetAt: null,
      });
    });

    it('infers the service from a prefixed code', () => {
      const status = detectQuotaStatus(
        { code: 'firestore/resource-exhausted', message: 'Quota exceeded.' },
        undefined
      );

      expect(status).toMatchObject({ service: 'firestore', resetAt: NEXT_RESET });
    });

    it("accepts auth/quota-exceeded with the SDK's own message and no phrase match", () => {
      const status = detectQuotaStatus({
        code: 'auth/quota-exceeded',
        message: "The project's quota for this operation has been exceeded.",
      });

      expect(status).toMatchObject({ service: 'auth', code: 'quota-exceeded', resetAt: null });
    });

    it.each([
      ['The service is currently unavailable.', undefined],
      ['Some resource has been exhausted, perhaps a per-user quota.', undefined],
      ['Missing or insufficient permissions.', 'permission-denied'],
      ['Document not found.', 'not-found'],
      ['Authentication required.', 'unauthenticated'],
      ['Backend unavailable.', 'unavailable'],
      ['Deadline exceeded.', 'deadline-exceeded'],
      ['Internal error.', 'internal'],
      ['Data loss.', 'data-loss'],
      ['Too many requests.', 'too-many-requests'],
      ['Quota exceeded.', 'storage/quota-exceeded'],
    ])('rejects %s (%s) as a quota status', (message, code) => {
      expect(detectQuotaStatus({ code, message }, 'firestore')).toBeNull();
    });

    it.each([
      [
        'AbortError',
        { name: 'AbortError', code: 'resource-exhausted', message: 'Quota exceeded.' },
      ],
      ['cancelled code', { code: 'cancelled', message: 'Quota exceeded.' }],
      ['firestore/cancelled', { code: 'firestore/cancelled', message: 'Quota exceeded.' }],
    ])('rejects %s', (_label, error) => {
      expect(detectQuotaStatus(error, 'firestore')).toBeNull();
    });

    it.each([null, undefined, 'resource-exhausted', 429, {}])('rejects %s', (error) => {
      expect(detectQuotaStatus(error, 'firestore')).toBeNull();
    });

    it('keeps the message out of the reason so document paths never leak', () => {
      const status = detectQuotaStatus(
        firestoreQuota({
          message: 'Quota exceeded. projects/taletranscend/documents/tales/private-draft',
        }),
        'firestore'
      );

      expect(status?.reason).toBe('resource-exhausted');
      expect(status?.reason.length).toBeLessThanOrEqual(120);
      expect(JSON.stringify(status)).not.toContain('private-draft');
    });
  });

  describe('shouldShowQuotaPage', () => {
    const firestoreStatus = (overrides: Partial<QuotaStatus> = {}): QuotaStatus => ({
      kind: 'quota',
      service: 'firestore',
      code: 'resource-exhausted',
      reason: 'resource-exhausted',
      detectedAt: NOW,
      resetAt: NOW + 3_600_000,
      ...overrides,
    });

    it('allows a future reset on an ordinary page while online', () => {
      expect(shouldShowQuotaPage(firestoreStatus())).toBe(true);
    });

    it.each(['/status.html', '/status', '/429.html', '/429', '/404.html', '/500'])(
      'refuses to redirect from %s',
      (pathname) => {
        installLocation(pathname);
        expect(shouldShowQuotaPage(firestoreStatus())).toBe(false);
      }
    );

    it('refuses while the browser is offline', () => {
      vi.stubGlobal('navigator', { ...navigator, onLine: false });
      expect(shouldShowQuotaPage(firestoreStatus())).toBe(false);
    });

    it('refuses once the reset time has passed', () => {
      expect(shouldShowQuotaPage(firestoreStatus({ resetAt: NOW }))).toBe(false);
    });

    it('refuses the same service and window twice in one tab', () => {
      const status = firestoreStatus();
      sessionStorage.setItem(QUOTA_GUARD_KEY, `firestore:${status.resetAt}`);
      expect(shouldShowQuotaPage(status)).toBe(false);
    });

    it('allows again once the reset window changes', () => {
      sessionStorage.setItem(QUOTA_GUARD_KEY, `firestore:${NEXT_RESET}`);
      expect(shouldShowQuotaPage(firestoreStatus())).toBe(true);
    });

    it('dedupes a service with no reset time under service:none', () => {
      const auth = firestoreStatus({ service: 'auth', code: 'quota-exceeded', resetAt: null });
      expect(shouldShowQuotaPage(auth)).toBe(true);
      sessionStorage.setItem(QUOTA_GUARD_KEY, 'auth:none');
      expect(shouldShowQuotaPage(auth)).toBe(false);
    });
  });

  describe('navigateToQuotaPage', () => {
    const status: QuotaStatus = {
      kind: 'quota',
      service: 'firestore',
      code: 'resource-exhausted',
      reason: 'resource-exhausted',
      detectedAt: NOW,
      resetAt: NOW + 3_600_000,
    };

    it('writes the context and guard, then replaces the URL', () => {
      installLocation('/library.html', '?shelf=1');
      const location = window.location;

      expect(navigateToQuotaPage(status)).toBe(true);
      expect(location.replace).toHaveBeenCalledWith(
        `${STATUS_PAGE_PATH}?kind=quota&service=firestore`
      );
      expect(JSON.parse(sessionStorage.getItem(QUOTA_CONTEXT_KEY) as string)).toMatchObject({
        service: 'firestore',
        source: '/library.html?shelf=1',
      });
      expect(sessionStorage.getItem(QUOTA_GUARD_KEY)).toBe(`firestore:${status.resetAt}`);
    });

    it('does nothing twice in the same window', () => {
      installLocation('/library.html');
      expect(navigateToQuotaPage(status)).toBe(true);
      installLocation('/toc.html');
      expect(navigateToQuotaPage(status)).toBe(false);
      expect(window.location.replace).not.toHaveBeenCalled();
    });

    it('does nothing from a status or error page', () => {
      installLocation('/status.html');
      expect(navigateToQuotaPage(status)).toBe(false);
      installLocation('/429.html');
      expect(navigateToQuotaPage(status)).toBe(false);
      expect(sessionStorage.getItem(QUOTA_CONTEXT_KEY)).toBeNull();
    });

    it('does nothing while offline or after the reset', () => {
      vi.stubGlobal('navigator', { ...navigator, onLine: false });
      expect(navigateToQuotaPage(status)).toBe(false);

      vi.stubGlobal('navigator', { ...navigator, onLine: true });
      expect(navigateToQuotaPage({ ...status, resetAt: NOW })).toBe(false);
    });
  });

  describe('context and guard', () => {
    it('round-trips through sessionStorage and clears both keys', () => {
      const status: QuotaStatus = {
        kind: 'quota',
        service: 'auth',
        code: 'quota-exceeded',
        reason: 'auth/quota-exceeded',
        detectedAt: NOW,
        resetAt: null,
      };
      sessionStorage.setItem(QUOTA_CONTEXT_KEY, JSON.stringify({ ...status, source: '/settings' }));
      sessionStorage.setItem(QUOTA_GUARD_KEY, 'auth:none');

      expect(readQuotaContext()).toMatchObject({ service: 'auth', source: '/settings' });

      clearQuotaContext();
      expect(sessionStorage.getItem(QUOTA_CONTEXT_KEY)).toBeNull();
      expect(sessionStorage.getItem(QUOTA_GUARD_KEY)).toBeNull();
    });

    it('drops an expired or malformed context', () => {
      sessionStorage.setItem(
        QUOTA_CONTEXT_KEY,
        JSON.stringify({
          kind: 'quota',
          service: 'firestore',
          code: 'resource-exhausted',
          reason: 'resource-exhausted',
          detectedAt: NOW - 60 * 60 * 1000,
          resetAt: NEXT_RESET,
          createdAt: NOW - 60 * 60 * 1000,
        })
      );
      expect(readQuotaContext()).toBeNull();
      expect(sessionStorage.getItem(QUOTA_CONTEXT_KEY)).toBeNull();

      sessionStorage.setItem(QUOTA_CONTEXT_KEY, '{not json');
      expect(readQuotaContext()).toBeNull();
      expect(sessionStorage.getItem(QUOTA_CONTEXT_KEY)).toBeNull();
    });
  });

  describe('nextDailyReset', () => {
    it('returns the coming Pacific midnight on an ordinary PST day', () => {
      expect(nextDailyReset(new Date('2026-12-19T12:00:00Z'))).toBe(NEXT_RESET);
    });

    it('uses Pacific midnight even after UTC has rolled to the next day', () => {
      expect(nextDailyReset(new Date('2026-12-20T02:00:00Z'))).toBe(NEXT_RESET);
    });

    it('returns tomorrow when measured exactly at Pacific midnight', () => {
      expect(nextDailyReset(new Date('2026-12-20T08:00:00Z'))).toBe(
        Date.parse('2026-12-21T08:00:00Z')
      );
    });

    it('crosses the spring-forward boundary onto PDT', () => {
      expect(nextDailyReset(new Date('2026-03-08T09:30:00Z'))).toBe(
        Date.parse('2026-03-09T07:00:00Z')
      );
    });

    it('crosses the fall-back boundary onto PST', () => {
      expect(nextDailyReset(new Date('2026-11-01T09:30:00Z'))).toBe(
        Date.parse('2026-11-02T08:00:00Z')
      );
    });
  });

  describe('formatResetTime', () => {
    it('formats date, time and zone in Pacific time', () => {
      const formatted = formatResetTime(NEXT_RESET, 'en-US');
      expect(formatted).toContain('December 20');
      expect(formatted).toContain('12:00');
      expect(formatted).toContain('PST');
    });

    it('keeps the zone name in a non-US locale', () => {
      const formatted = formatResetTime(NEXT_RESET, 'en-GB');
      expect(formatted).toMatch(/PST|GMT-8/);
    });

    it('names PDT during daylight saving', () => {
      expect(formatResetTime(Date.parse('2026-06-15T07:00:00Z'), 'en-US')).toContain('PDT');
    });
  });

  describe('quotaNotice', () => {
    const base = {
      kind: 'quota' as const,
      code: 'resource-exhausted',
      reason: 'resource-exhausted',
      detectedAt: NOW,
    };

    it('names Firestore and the reset time', () => {
      const notice = quotaNotice({ ...base, service: 'firestore', resetAt: NEXT_RESET });
      expect(notice).toContain('Firestore');
      expect(notice).toMatch(/12:00\s?(?:am|AM)\s?(?:PST|GMT-8)/i);
    });

    it('says the allowance should be restored once the reset has passed', () => {
      const notice = quotaNotice({ ...base, service: 'firestore', resetAt: NOW - 1 });
      expect(notice).toContain('restored');
    });

    it('uses service-specific copy for auth and unknown', () => {
      expect(quotaNotice({ ...base, service: 'auth', resetAt: null })).toContain('Sign-in');
      expect(quotaNotice({ ...base, service: 'unknown', resetAt: null })).toContain('usage limit');
    });
  });
});
