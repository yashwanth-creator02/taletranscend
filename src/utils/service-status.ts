// src/utils/service-status.ts
//
// Detects Firebase allowance exhaustion and owns the hand-off to the static
// service-status page. This module must never import Firebase: the status page
// is the one page that has to load when the backend cannot answer.
//
// Quota numbers (Spark plan, checked 2026-12-18 against
// https://firebase.google.com/docs/firestore/quotas): 50,000 reads, 20,000
// writes, 20,000 deletes per day, resetting "around midnight Pacific time".
// If the project moves to Blaze, change the copy, not the detector.

import { isErrorPagePath } from './error-navigation.ts';

export type QuotaService = 'firestore' | 'auth' | 'unknown';

export interface QuotaStatus {
  kind: 'quota';
  service: QuotaService;
  code: string;
  reason: string;
  detectedAt: number;
  resetAt: number | null;
}

export interface QuotaContext extends QuotaStatus {
  source: string;
}

export const STATUS_PAGE_PATH = '/status.html';
export const QUOTA_CONTEXT_KEY = 'tt_quota_context';
export const QUOTA_GUARD_KEY = 'tt_quota_shown';
export const QUOTA_CONTEXT_MAX_AGE_MS = 5 * 60 * 1000;
export const RESET_TIME_ZONE = 'America/Los_Angeles';

const QUOTA_CODES = new Set(['resource-exhausted', 'quota-exceeded']);
// Firestore reports exhaustion as `resource-exhausted`, which is also used for
// ramp-up and per-user limits, so only a quota phrase identifies a daily limit.
const QUOTA_PHRASE = /quota exceeded|daily limit|daily quota|free tier/i;
const ABORTED_CODES = new Set(['cancelled', 'canceled', 'aborted']);
const QUOTA_SERVICES: readonly QuotaService[] = ['firestore', 'auth', 'unknown'];

function sessionStorageOrNull(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

function normalizedCode(rawCode: string): string {
  return rawCode.includes('/') ? rawCode.slice(rawCode.lastIndexOf('/') + 1) : rawCode;
}

function serviceFromPrefix(rawCode: string): QuotaService {
  if (!rawCode.includes('/')) return 'unknown';
  const prefix = rawCode.slice(0, rawCode.indexOf('/'));
  return prefix === 'firestore' || prefix === 'auth' ? prefix : 'unknown';
}

/**
 * Classifies an error as daily-allowance exhaustion, or returns null for every
 * other failure. `serviceHint` carries the call site's knowledge for SDK codes
 * that are unprefixed (Firestore reports `resource-exhausted`, not
 * `firestore/resource-exhausted`).
 */
export function detectQuotaStatus(error: unknown, serviceHint?: QuotaService): QuotaStatus | null {
  if (!error || typeof error !== 'object') return null;

  const record = error as Record<string, unknown>;
  if (record.name === 'AbortError') return null;

  const rawCode = typeof record.code === 'string' ? record.code.trim() : '';
  const bare = normalizedCode(rawCode);
  if (!bare || ABORTED_CODES.has(bare.toLowerCase())) return null;
  if (!QUOTA_CODES.has(bare)) return null;

  // A prefixed code names its service. Cloud Storage quota exhaustion needs
  // Blaze, so it is an upgrade problem, not a daily allowance: refuse it.
  const prefix = rawCode.includes('/') ? rawCode.slice(0, rawCode.indexOf('/')) : '';
  if (prefix && prefix !== 'firestore' && prefix !== 'auth') return null;

  const message = typeof record.message === 'string' ? record.message : '';
  if (bare === 'resource-exhausted' && !QUOTA_PHRASE.test(message)) return null;

  const service =
    serviceHint && serviceHint !== 'unknown' ? serviceHint : serviceFromPrefix(rawCode);

  return {
    kind: 'quota',
    service,
    code: bare,
    // Never copy `message`: it can contain document paths.
    reason: rawCode.slice(0, 120),
    detectedAt: Date.now(),
    resetAt: service === 'firestore' ? nextDailyReset() : null,
  };
}

function guardKey(status: QuotaStatus): string {
  return `${status.service}:${status.resetAt ?? 'none'}`;
}

function readGuard(): string | null {
  try {
    return sessionStorageOrNull()?.getItem(QUOTA_GUARD_KEY) ?? null;
  } catch {
    return null;
  }
}

function isBlockedPath(pathname: string): boolean {
  const clean = pathname.split(/[?#]/)[0].replace(/\/+$/, '');
  if (clean === STATUS_PAGE_PATH.replace(/\.html$/, '') || clean === STATUS_PAGE_PATH) return true;
  return isErrorPagePath(clean);
}

/**
 * True when a detected quota should open the status page. False on an
 * error/status page, offline, after the reset time, or when this tab already
 * showed this service and reset window.
 */
export function shouldShowQuotaPage(status: QuotaStatus, now: number = Date.now()): boolean {
  if (typeof window === 'undefined') return false;
  if (isBlockedPath(window.location.pathname)) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  if (status.resetAt !== null && status.resetAt <= now) return false;
  return readGuard() !== guardKey(status);
}

function normalizeSource(source: string): string {
  if (typeof source !== 'string') return '/';
  const trimmed = source.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return '/';
  return trimmed.slice(0, 300);
}

/**
 * Stores the quota context, sets the once-per-window guard, and replaces the
 * current URL with the static status page. Returns false when nothing was
 * started. The guard is sessionStorage: a 24-hour localStorage block would
 * strand a reader after the allowance returns.
 */
export function navigateToQuotaPage(
  status: QuotaStatus,
  options: { source?: string } = {}
): boolean {
  if (typeof window === 'undefined') return false;
  if (!shouldShowQuotaPage(status)) return false;

  const source = normalizeSource(
    options.source ?? `${window.location.pathname}${window.location.search}`
  );
  const context: QuotaContext = { ...status, source };

  const storage = sessionStorageOrNull();
  try {
    storage?.setItem(QUOTA_CONTEXT_KEY, JSON.stringify(context));
    storage?.setItem(QUOTA_GUARD_KEY, guardKey(status));
  } catch {
    // A missing context is better than blocking the status page.
  }

  const target = `${STATUS_PAGE_PATH}?kind=quota&service=${status.service}`;
  try {
    if (typeof window.location.replace === 'function') {
      window.location.replace(target);
    } else if (typeof window.location.assign === 'function') {
      window.location.assign(target);
    } else {
      window.location.href = target;
    }
  } catch {
    return false;
  }

  return true;
}

/** Reads the context written by navigateToQuotaPage, dropping invalid or stale entries. */
export function readQuotaContext(maxAgeMs: number = QUOTA_CONTEXT_MAX_AGE_MS): QuotaContext | null {
  const storage = sessionStorageOrNull();
  if (!storage) return null;

  try {
    const raw = storage.getItem(QUOTA_CONTEXT_KEY);
    if (!raw) return null;

    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      storage.removeItem(QUOTA_CONTEXT_KEY);
      return null;
    }

    const record = parsed as Record<string, unknown>;
    const service = record.service as QuotaService;
    const detectedAt = typeof record.detectedAt === 'number' ? record.detectedAt : Number.NaN;
    const code = typeof record.code === 'string' ? record.code : '';
    const source = typeof record.source === 'string' ? record.source : '';
    const resetAt =
      record.resetAt === null || typeof record.resetAt === 'number' ? record.resetAt : Number.NaN;
    const now = Date.now();

    const sourceIsSafe = source.startsWith('/') && !source.startsWith('//');
    const ageIsPlausible = detectedAt <= now + 60_000 && now - detectedAt <= maxAgeMs;

    if (
      record.kind !== 'quota' ||
      !QUOTA_SERVICES.includes(service) ||
      !code ||
      !Number.isFinite(detectedAt) ||
      !ageIsPlausible ||
      (resetAt !== null && !Number.isFinite(resetAt)) ||
      !sourceIsSafe
    ) {
      storage.removeItem(QUOTA_CONTEXT_KEY);
      return null;
    }

    return {
      kind: 'quota',
      service,
      code: code.slice(0, 120),
      reason: typeof record.reason === 'string' ? record.reason.slice(0, 120) : code.slice(0, 120),
      detectedAt,
      resetAt,
      source: source.slice(0, 300),
    };
  } catch {
    // Malformed JSON is not a context; drop it so it cannot fail twice.
    try {
      storage.removeItem(QUOTA_CONTEXT_KEY);
    } catch {
      // Ignore a storage that refuses writes.
    }
    return null;
  }
}

/** Clears both the context and the shown guard, so "Try again" starts clean. */
export function clearQuotaContext(): void {
  try {
    const storage = sessionStorageOrNull();
    storage?.removeItem(QUOTA_CONTEXT_KEY);
    storage?.removeItem(QUOTA_GUARD_KEY);
  } catch {
    // Storage can be unavailable in private or locked-down contexts.
  }
}

const clockFormatters = new Map<string, Intl.DateTimeFormat>();

function zonedParts(ms: number, timeZone: string): Record<string, number> {
  let formatter = clockFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    clockFormatters.set(timeZone, formatter);
  }

  const out: Record<string, number> = {};
  for (const part of formatter.formatToParts(new Date(ms))) {
    if (part.type !== 'literal') out[part.type] = Number(part.value);
  }
  return out;
}

function zoneOffsetMs(ms: number, timeZone: string): number {
  const parts = zonedParts(ms, timeZone);
  const asUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second
  );
  return asUtc - Math.floor(ms / 1000) * 1000;
}

/**
 * The next midnight in the reset zone as a UTC timestamp. Firebase documents
 * quotas as resetting "around midnight Pacific time"; this is that midnight.
 */
export function nextDailyReset(now: Date = new Date(), timeZone: string = RESET_TIME_ZONE): number {
  const ms = now.getTime();
  const parts = zonedParts(ms, timeZone);
  const wallMidnight = Date.UTC(parts.year, parts.month - 1, parts.day + 1);

  let guess = wallMidnight - zoneOffsetMs(ms, timeZone);
  // Settle the offset across a DST boundary on the coming midnight.
  for (let i = 0; i < 2; i += 1) guess = wallMidnight - zoneOffsetMs(guess, timeZone);
  return guess;
}

function tidySpaces(text: string): string {
  return text.replace(/[\u202f\u00a0]/g, ' ');
}

/** Full date, time and zone for the status page's reset line. */
export function formatResetTime(resetAt: number, locale?: string): string {
  return tidySpaces(
    new Intl.DateTimeFormat(locale, {
      timeZone: RESET_TIME_ZONE,
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZoneName: 'short',
    }).format(new Date(resetAt))
  );
}

function formatResetClock(resetAt: number): string {
  return tidySpaces(
    new Intl.DateTimeFormat(undefined, {
      timeZone: RESET_TIME_ZONE,
      hour: 'numeric',
      minute: '2-digit',
      timeZoneName: 'short',
    }).format(new Date(resetAt))
  );
}

/** Short one-line notice for toasts and inline errors. */
export function quotaNotice(status: QuotaStatus, now: number = Date.now()): string {
  if (status.service === 'auth') return 'Sign-in is temporarily limited. Try again later.';

  if (status.service === 'firestore' && status.resetAt !== null) {
    if (status.resetAt <= now) {
      return 'Daily Firestore limit reached. It should be restored now; try again.';
    }
    return `Daily Firestore limit reached. Resets around ${formatResetClock(status.resetAt)}.`;
  }

  return 'The archive hit a usage limit. Try again later.';
}
