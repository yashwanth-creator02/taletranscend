// src/ui/components/nav/__tests__/nav.test.js
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { hydrateNav, destroyNav } from '../nav.js';
import { onAuthStateChanged } from '@fb/index.js';
import { navState } from '../nav.state.js';
import { attachGlobalListeners } from '../nav.interactions.js';
import { updateNavActiveLinks } from '@/utils/router.js';

vi.mock('@fb/index.js', () => ({
  auth: { currentUser: null },
  onAuthStateChanged: vi.fn(() => vi.fn()),
}));

vi.mock('@/config/theme.config.js', () => ({ initAppTheme: vi.fn() }));

vi.mock('../nav.utils.js', () => ({ renderIcons: vi.fn() }));

vi.mock('../nav.interactions.js', () => ({
  attachGlobalListeners: vi.fn(),
  detachGlobalListeners: vi.fn(),
  updateNavUser: vi.fn(),
}));

vi.mock('@/utils/router.js', () => ({ updateNavActiveLinks: vi.fn() }));

const SHELL = `
  <div id="app-boot-curtain"></div>
  <header id="app-nav"></header>
  <div id="nav-notifications-container"></div>
  <div id="app-dock"></div>
  <div id="nav-command-palette"></div>
  <div id="mythic-toast-hub"></div>
`;

describe('Nav shell hydration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    navState.unsubscribeAuth = null;
    navState.hydrated = false;
    document.body.innerHTML = SHELL;
  });

  it('wires listeners and auth against template markup without injecting chrome', () => {
    hydrateNav();
    expect(document.querySelectorAll('#app-nav')).toHaveLength(1);
    expect(document.querySelectorAll('#app-dock')).toHaveLength(1);
    expect(attachGlobalListeners).toHaveBeenCalledTimes(1);
    expect(onAuthStateChanged).toHaveBeenCalledTimes(1);
    expect(updateNavActiveLinks).toHaveBeenCalledWith(window.location.href);
  });

  it('hydrates only once, even when a page re-initialises', () => {
    hydrateNav();
    hydrateNav();
    expect(attachGlobalListeners).toHaveBeenCalledTimes(1);
    expect(onAuthStateChanged).toHaveBeenCalledTimes(1);
  });

  it('warns and does nothing when the template is absent', () => {
    document.body.innerHTML = '';
    expect(() => hydrateNav()).not.toThrow();
    expect(attachGlobalListeners).not.toHaveBeenCalled();
    expect(onAuthStateChanged).not.toHaveBeenCalled();
  });

  it('destroyNav cleans up DOM and allows a later re-hydrate', () => {
    hydrateNav();
    const unsubscribe = vi.fn();
    navState.unsubscribeAuth = unsubscribe;

    destroyNav();
    expect(document.getElementById('app-nav')).toBeNull();
    expect(unsubscribe).toHaveBeenCalled();

    document.body.innerHTML = SHELL;
    hydrateNav();
    expect(onAuthStateChanged).toHaveBeenCalledTimes(2);
  });
});
