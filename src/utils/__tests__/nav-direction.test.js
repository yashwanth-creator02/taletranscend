// src/utils/__tests__/nav-direction.test.js
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { getNavDirection, initNavDirection } from '../navigation.ts';

describe('getNavDirection', () => {
  const act = (navigationType, fromIndex, entryIndex) => ({
    navigationType,
    from: fromIndex === null ? null : { index: fromIndex },
    entry: { index: entryIndex },
  });

  it('returns back for traverse to a lower index', () => {
    expect(getNavDirection(act('traverse', 3, 1), null)).toBe('back');
  });
  it('returns forward for traverse to a higher index', () => {
    expect(getNavDirection(act('traverse', 1, 3), null)).toBe('forward');
  });
  it('returns undefined for traverse with equal indices', () => {
    expect(getNavDirection(act('traverse', 2, 2), null)).toBeUndefined();
  });
  it('returns forward for a normal push', () => {
    expect(getNavDirection(act('push', 1, 2), null)).toBe('forward');
  });
  it('returns forward for replace', () => {
    expect(getNavDirection(act('replace', 1, 1), null)).toBe('forward');
  });
  it('stored back flag wins over a push activation', () => {
    expect(getNavDirection(act('push', 1, 2), 'back')).toBe('back');
  });
  it('returns undefined when activation is missing (unsupported browser)', () => {
    expect(getNavDirection(undefined, null)).toBeUndefined();
    expect(getNavDirection(null, null)).toBeUndefined();
  });
  it('returns undefined for reload', () => {
    expect(getNavDirection(act('reload', 1, 1), null)).toBeUndefined();
  });
  it('returns undefined for traverse with no from entry (deep link)', () => {
    expect(getNavDirection(act('traverse', null, 0), null)).toBeUndefined();
  });
});

describe('initNavDirection pagereveal wiring', () => {
  beforeEach(() => {
    vi.resetModules();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    delete document.documentElement.dataset.navDir;
    sessionStorage.removeItem('tt-nav-dir');
  });

  it('sets data-nav-dir=back and consumes the flag on pagereveal', async () => {
    sessionStorage.setItem('tt-nav-dir', 'back');
    const handlers = {};
    vi.spyOn(window, 'addEventListener').mockImplementation((ev, fn) => {
      handlers[ev] = fn;
    });
    // stub navigation.activation as a push so only the flag can produce 'back'
    Object.defineProperty(window, 'navigation', {
      value: {
        activation: { navigationType: 'push', entry: { index: 2 }, from: { index: 1 } },
      },
      configurable: true,
    });
    const { initNavDirection: init } = await import('../navigation.ts');
    init();
    handlers['pagereveal']?.(new Event('pagereveal'));
    expect(document.documentElement.dataset.navDir).toBe('back');
    expect(sessionStorage.getItem('tt-nav-dir')).toBeNull();
  });

  it('stamps direction synchronously when pagereveal already fired before init', async () => {
    // Real browsers fire pagereveal before deferred page modules run, so a
    // listener-only registration misses it. activation stays readable, so
    // init must stamp immediately rather than wait for the event.
    vi.spyOn(window, 'addEventListener').mockImplementation(() => {});
    Object.defineProperty(window, 'navigation', {
      value: {
        activation: { navigationType: 'push', entry: { index: 2 }, from: { index: 1 } },
      },
      configurable: true,
    });
    const { initNavDirection: init } = await import('../navigation.ts');
    init();
    expect(document.documentElement.dataset.navDir).toBe('forward');
  });

  it('sync stamp consumes the flag and a later pagereveal does not clobber it', async () => {
    // pagereveal fires before deferred modules run, so init stamps
    // synchronously and consumes the flag then. A late pagereveal for the
    // same reveal must not overwrite the flag-derived 'back' with the
    // activation-derived 'forward'.
    sessionStorage.setItem('tt-nav-dir', 'back');
    const handlers = {};
    vi.spyOn(window, 'addEventListener').mockImplementation((ev, fn) => {
      handlers[ev] = fn;
    });
    Object.defineProperty(window, 'navigation', {
      value: {
        activation: { navigationType: 'push', entry: { index: 2 }, from: { index: 1 } },
      },
      configurable: true,
    });
    const { initNavDirection: init } = await import('../navigation.ts');
    init();
    expect(document.documentElement.dataset.navDir).toBe('back');
    expect(sessionStorage.getItem('tt-nav-dir')).toBeNull();
    handlers['pagereveal']?.(new Event('pagereveal'));
    expect(document.documentElement.dataset.navDir).toBe('back');
  });

  it('sets nothing when navigation.activation is unavailable', async () => {
    Object.defineProperty(window, 'navigation', { value: undefined, configurable: true });
    const { initNavDirection: init } = await import('../navigation.ts');
    expect(() => init()).not.toThrow();
    expect(document.documentElement.dataset.navDir).toBeUndefined();
  });
});
