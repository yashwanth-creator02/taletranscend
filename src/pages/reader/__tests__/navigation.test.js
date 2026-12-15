// src/pages/reader/__tests__/navigation.test.js
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { applyNavigation, goBackToTale } from '../navigation.js';
import { readerState } from '../state.js';
import * as utils from '@/utils';

vi.mock('@/utils', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    navigateTo: vi.fn(),
    // Call through, but spy-able: the reader delegates its back decision here.
    navigateBackTo: vi.fn(actual.navigateBackTo),
  };
});

vi.mock('@ui/icons.js', () => ({
  initIcons: vi.fn(),
}));

describe('ReaderNavigation', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="chapter-nav"></div>';
    vi.clearAllMocks();

    // Reset location mock if needed, but we mostly test the DOM and navigateTo call
    delete window.location;
    window.location = { href: 'http://localhost/reader.html?id=t1&chapterId=0' };
  });

  describe('applyNavigation', () => {
    it('renders prev and next buttons', () => {
      const nav = {
        hasPrev: true,
        hasNext: true,
        prevIndex: 0,
        nextIndex: 2,
        prevTitle: 'Prev Ch',
        nextTitle: 'Next Ch',
      };

      applyNavigation(nav);

      const container = document.getElementById('chapter-nav');
      expect(container.innerHTML).toContain('Prev Ch');
      expect(container.innerHTML).toContain('Next Ch');
      expect(container.querySelectorAll('[data-nav-index]').length).toBe(2);
    });

    it('handles only next button (start of tale)', () => {
      const nav = {
        hasPrev: false,
        hasNext: true,
        nextIndex: 1,
        nextTitle: 'Next Ch',
      };

      applyNavigation(nav);

      const container = document.getElementById('chapter-nav');
      expect(container.innerHTML).not.toContain('Previous');
      expect(container.innerHTML).toContain('Next Ch');
    });

    it('updates URL on button click', () => {
      readerState.taleId = 't1';
      const nav = { hasNext: true, nextIndex: 1, nextTitle: 'Next' };
      applyNavigation(nav);

      const btn = document.querySelector('[data-nav-index="1"]');
      btn.click();

      expect(utils.navigateTo).toHaveBeenCalledWith('/tales/t1/read/1');
    });
  });

  describe('goBackToTale', () => {
    it('delegates the back decision to navigateBackTo for the tale', () => {
      readerState.taleId = 'tale-123';
      goBackToTale();
      // Only traverse when the previous entry really is this tale.
      expect(utils.navigateBackTo).toHaveBeenCalledWith('/tales/tale-123', {
        requireReferrerMatch: true,
        viaNavigateTo: true,
      });
    });

    it('navigates to library if no taleId', () => {
      readerState.taleId = null;
      goBackToTale();
      expect(utils.navigateTo).toHaveBeenCalledWith('library.html');
    });

    it('uses history.back() when the referrer is the tale page', () => {
      readerState.taleId = 'tale-008';
      delete window.location;
      window.location = {
        href: 'http://localhost/tales/tale-008/read/0',
        origin: 'http://localhost',
      };
      Object.defineProperty(document, 'referrer', {
        value: 'http://localhost/tales/tale-008',
        configurable: true,
      });
      Object.defineProperty(window.history, 'length', { value: 2, configurable: true });
      const backSpy = vi.spyOn(window.history, 'back').mockImplementation(() => {});
      sessionStorage.removeItem('tt-nav-dir');

      goBackToTale();

      expect(backSpy).toHaveBeenCalled();
      expect(utils.navigateTo).not.toHaveBeenCalled();
      expect(sessionStorage.getItem('tt-nav-dir')).toBeNull();
      backSpy.mockRestore();
    });

    it('marks tt-nav-dir and navigates when the referrer is not the tale', () => {
      readerState.taleId = 'tale-008';
      Object.defineProperty(document, 'referrer', { value: '', configurable: true });
      Object.defineProperty(window.history, 'length', { value: 1, configurable: true });
      sessionStorage.removeItem('tt-nav-dir');

      goBackToTale();

      expect(sessionStorage.getItem('tt-nav-dir')).toBe('back');
      expect(utils.navigateBackTo).toHaveBeenCalledWith('/tales/tale-008', {
        requireReferrerMatch: true,
        viaNavigateTo: true,
      });
    });
  });
});
