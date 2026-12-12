// src/pages/profile/__tests__/ui.test.js
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  openModal,
  closeModal,
  switchTab,
  updateProfileUI,
  renderContinueReading,
  renderPublishedTales,
  renderDrafts,
  renderAchievements,
} from '../ui.js';
import { profileState } from '../state.js';

vi.mock('@ui/icons.js', () => ({
  initIcons: vi.fn(),
}));

vi.mock('@ui/components/toast.js', () => ({
  showToast: vi.fn(),
}));

vi.mock('@/utils', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    setText: vi.fn((id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    }),
    setInput: vi.fn((id, val) => {
      const el = document.getElementById(id);
      if (el) el.value = val;
    }),
    formatJoinDate: vi.fn(() => 'June 2026'),
  };
});

describe('ProfileUI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    document.body.innerHTML = `
      <div id="edit-modal" class="hidden"></div>
      <div id="tab-panel-basic"></div>
      <div id="tab-panel-identity"></div>
      <button data-tab="basic"></button>
      <button data-tab="identity"></button>
      <div id="desktop-display-name"></div>
      <div id="desktop-display-bio"></div>
      <div id="profile-genres"></div>
      <div id="continue-reading-list"></div>
      <div id="contributions-grid"></div>
      <div id="drafts-grid"></div>
      <div id="achievements-grid"></div>
      <div id="achievements-modal-grid"></div>
      <p id="achievements-empty" hidden></p>
      <span id="achievements-unlocked-count">0</span>
      <input id="input-name" />
      <div class="mythic-badge"></div>
    `;
  });

  describe('Modal controls', () => {
    it('opens modal and switches to basic tab', () => {
      openModal();
      const modal = document.getElementById('edit-modal');
      expect(modal.classList.contains('flex')).toBe(true);
      expect(modal.classList.contains('hidden')).toBe(false);
      expect(profileState.activeModalTab).toBe('basic');
    });

    it('closes modal', () => {
      openModal();
      closeModal();
      const modal = document.getElementById('edit-modal');
      expect(modal.classList.contains('hidden')).toBe(true);
    });
  });

  describe('switchTab', () => {
    it('updates state and panel visibility', () => {
      switchTab('identity');
      expect(profileState.activeModalTab).toBe('identity');
      expect(document.getElementById('tab-panel-identity').hidden).toBe(false);
      expect(document.getElementById('tab-panel-basic').hidden).toBe(true);
    });
  });

  describe('updateProfileUI', () => {
    it('populates fields from data', () => {
      const data = {
        name: 'Hero Scribe',
        bio: 'Legendary stories',
        totalWordsWritten: 15000,
        favouriteGenres: ['Mythic', 'Sci-Fi'],
      };

      updateProfileUI(data);

      expect(document.getElementById('desktop-display-name').textContent).toBe('Hero Scribe');
      expect(document.getElementById('input-name').value).toBe('Hero Scribe');
      expect(document.getElementById('profile-genres').innerHTML).toContain('Mythic');
      expect(document.querySelector('.mythic-badge').textContent).toContain('Chronicler');
    });
  });

  describe('renderContinueReading', () => {
    it('renders cards into list', () => {
      const tales = [{ id: 't1', title: 'Tale 1', percent: 45, lastChapterIndex: 0 }];
      renderContinueReading(tales);
      const list = document.getElementById('continue-reading-list');
      expect(list.innerHTML).toContain('Tale 1');
      expect(list.innerHTML).toContain('45%');
    });

    it('removes skeletons and displays empty message when no tales are in progress', () => {
      const list = document.getElementById('continue-reading-list');
      list.innerHTML = '<div class="skeleton-card">Loading...</div>';
      renderContinueReading([]);
      expect(list.querySelector('.skeleton-card')).toBeNull();
      expect(list.textContent).toContain('No tales in progress');
    });
  });

  describe('renderPublishedTales', () => {
    it('renders cards into grid', () => {
      const tales = [{ id: 't1', title: 'Published 1', description: 'Desc' }];
      renderPublishedTales(tales);
      const grid = document.getElementById('contributions-grid');
      expect(grid.innerHTML).toContain('Published 1');
    });

    it('removes skeletons and displays empty state message when tales array is empty', () => {
      const grid = document.getElementById('contributions-grid');
      grid.innerHTML = '<div class="skeleton-card"></div><button id="btn-new-story"></button>';
      renderPublishedTales([]);
      expect(grid.querySelector('.skeleton-card')).toBeNull();
      expect(grid.querySelector('.contribution-empty-state')).not.toBeNull();
      expect(grid.textContent).toContain('No Published Legends Yet');
    });
  });

  describe('renderDrafts', () => {
    it('renders empty message when drafts array is empty', () => {
      const grid = document.getElementById('drafts-grid');
      renderDrafts([]);
      expect(grid.textContent).toContain('No drafts awaiting preservation');
    });
  });

  describe('renderAchievements', () => {
    it('renders only earned cards on the page and the full registry in the modal', () => {
      renderAchievements({
        continueReading: [{ id: 't1' }],
        publishedTales: [{ id: 'p1' }],
        totalWordsWritten: 12000,
        totalReaders: 5,
      });

      const earnedGrid = document.getElementById('achievements-grid');
      const modalGrid = document.getElementById('achievements-modal-grid');
      const countEl = document.getElementById('achievements-unlocked-count');

      // 1 tale read, 1 published, 12k words, 5 readers -> 4 of 12 earned.
      expect(earnedGrid.querySelectorAll('.achievement-card').length).toBe(4);
      expect(earnedGrid.querySelectorAll('.achievement-card--locked').length).toBe(0);
      expect(modalGrid.querySelectorAll('.achievement-card').length).toBe(12);
      expect(earnedGrid.innerHTML).toContain('First Legend');
      expect(earnedGrid.innerHTML).toContain('Wordsmith');
      expect(earnedGrid.innerHTML).not.toContain('Centurion of Stories');
      expect(modalGrid.innerHTML).toContain('Centurion of Stories');
      expect(parseInt(countEl.textContent, 10)).toBe(4);
    });

    it('shows the empty state when nothing is earned', () => {
      renderAchievements({
        continueReading: [],
        publishedTales: [],
        totalWordsWritten: 0,
        totalReaders: 0,
      });

      expect(document.getElementById('achievements-grid').children.length).toBe(0);
      expect(document.getElementById('achievements-empty').hasAttribute('hidden')).toBe(false);
      expect(document.getElementById('achievements-modal-grid').children.length).toBe(12);
    });
  });
});
