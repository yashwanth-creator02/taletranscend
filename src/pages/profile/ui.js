// src/pages/profile/ui.js
// Profile page UI — tabbed modal controls, all field rendering,
// genre multi-select, avatar preview, toast notifications.

import { profileState, GENRE_OPTIONS } from './state.js';
import { ACHIEVEMENT_REGISTRY } from '@state/schemas/achievement.schema.js';
import { suggestNameFromBio } from './ai-name.js';
import { debounce } from '@/utils';
import { initIcons } from '@ui/icons.js';
import { showToast } from '@ui/components/toast.js';
import { showMissingGeminiKeyToast } from '@ui/components/geminiModal.js';
import {
  getStoredApiKey,
  setStoredApiKey,
  clearStoredApiKey,
} from '@/services/ai/apiKey.storage.js';
import {
  setText,
  setInput,
  formatNumber,
  formatJoinDate,
  timeAgo,
  escapeHtml as escapeHtml,
  taleUrl,
  readerUrl,
} from '@/utils';

/* ─────────────────────────────────────────────
   Modal
   ───────────────────────────────────────────── */

/**
 * Bootstraps all profile UI interactions:
 * - Modal open/close
 * - Tab switching
 * - Genre multi-select
 * - Avatar preview
 * - AI name suggestion button
 * - Gemini API key input
 * - Backdrop click to close
 */
export function initProfileUI() {
  _bindModalTriggers();
  _bindAuthorRegistryUI();
  _bindAchievementsModal();
  _bindTabSwitching();
  _buildGenreSelector();
  _bindAvatarPreview();
  _bindAiNameButton();
  _bindApiKeyInput();
  _bindBackdropClose();
}

function _bindModalTriggers() {
  ['btn-edit-desktop', 'btn-edit-mobile'].forEach((id) => {
    document.getElementById(id)?.addEventListener('click', () => {
      window.location.href = '/settings.html#profile';
    });
  });

  ['btn-close-modal', 'btn-cancel-modal'].forEach((id) => {
    document.getElementById(id)?.addEventListener('click', closeModal);
  });
}

function _bindAuthorRegistryUI() {
  ['btn-register-scribe-open', 'btn-edit-scribe-open'].forEach((id) => {
    document.getElementById(id)?.addEventListener('click', openAuthorModal);
  });

  document.getElementById('btn-cancel-profile-author')?.addEventListener('click', closeAuthorModal);

  document.getElementById('profile-author-modal')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget || e.target.classList?.contains('modal-backdrop')) {
      closeAuthorModal();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeAuthorModal();
  });
}

export function openAuthorModal() {
  const modal = document.getElementById('profile-author-modal');
  if (!modal) return;
  const penNameInput = document.getElementById('profile-pen-name-input');
  const emailInput = document.getElementById('profile-author-email-input');
  const bioInput = document.getElementById('profile-author-bio-input');
  const errorEl = document.getElementById('profile-author-form-error');

  if (penNameInput) {
    penNameInput.value = profileState.penName || profileState.name || '';
  }
  if (emailInput) {
    emailInput.value = profileState.authorEmail || '';
  }
  if (bioInput) {
    bioInput.value = profileState.authorBio || '';
  }
  if (errorEl) {
    errorEl.textContent = '';
    errorEl.classList.add('hidden');
  }

  modal.classList.remove('hidden');
  modal.classList.add('flex');
  document.body.style.overflow = 'hidden';
  window.requestAnimationFrame(() => {
    penNameInput?.focus();
  });
}

export function closeAuthorModal() {
  const modal = document.getElementById('profile-author-modal');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
  document.body.style.overflow = '';
}

export function openModal() {
  const modal = document.getElementById('edit-modal');
  if (!modal) return;
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  // Switch to basic tab on open
  switchTab('basic');
  document.body.style.overflow = 'hidden';
  window.requestAnimationFrame(() => {
    document.getElementById('input-name')?.focus();
  });
}

export function closeModal() {
  const modal = document.getElementById('edit-modal');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
  document.body.style.overflow = '';
  const trigger =
    document.getElementById('btn-edit-desktop') || document.getElementById('btn-edit-mobile');
  trigger?.focus?.();
}

function _bindBackdropClose() {
  document.getElementById('edit-modal')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget || e.target.classList?.contains('modal-backdrop')) {
      closeModal();
    }
  });
  // Escape key
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeModal();
  });
}

/* ─────────────────────────────────────────────
   Tabs
   ───────────────────────────────────────────── */

/**
 * Switches the visible tab panel and updates tab button styles.
 *
 * @param {'basic'|'identity'|'social'|'goals'} tab
 */
export function switchTab(tab) {
  profileState.activeModalTab = tab;

  // Toggle panel visibility
  ['basic', 'identity', 'social', 'goals', 'account'].forEach((t) => {
    const panel = document.getElementById(`tab-panel-${t}`);
    if (panel) panel.hidden = t !== tab;

    const btn = document.querySelector(`[data-tab="${t}"]`);
    if (btn) {
      btn.classList.toggle('tab-btn--active', t === tab);
      btn.classList.toggle('tab-btn--inactive', t !== tab);
    }
  });
}

function _bindTabSwitching() {
  document.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });
}

/* ─────────────────────────────────────────────
   Genre Multi-Select
   ───────────────────────────────────────────── */

/**
 * Builds the genre chip selector inside #genre-selector.
 * Chips are toggled; selected genres are stored in profileState.favouriteGenres.
 */
function _buildGenreSelector() {
  const container = document.getElementById('genre-selector');
  if (!container) return;

  container.innerHTML = GENRE_OPTIONS.map(
    (genre) => `
    <button
      type="button"
      class="genre-chip"
      data-genre="${genre}"
      aria-pressed="false"
    >${genre}</button>
  `
  ).join('');

  container.addEventListener('click', (e) => {
    const chip = e.target.closest('.genre-chip');
    if (!chip) return;

    const genre = chip.dataset.genre;
    const isSelected = chip.getAttribute('aria-pressed') === 'true';

    chip.setAttribute('aria-pressed', String(!isSelected));
    chip.classList.toggle('genre-chip--selected', !isSelected);

    if (!isSelected) {
      if (!profileState.favouriteGenres.includes(genre)) {
        profileState.favouriteGenres.push(genre);
      }
    } else {
      profileState.favouriteGenres = profileState.favouriteGenres.filter((g) => g !== genre);
    }
  });
}

/**
 * Updates genre chip visual state to match the current profileState.
 */
export function syncGenreChips() {
  document.querySelectorAll('.genre-chip').forEach((chip) => {
    const selected = profileState.favouriteGenres.includes(chip.dataset.genre);
    chip.setAttribute('aria-pressed', String(selected));
    chip.classList.toggle('genre-chip--selected', selected);
  });
}

/* ─────────────────────────────────────────────
   Avatar Preview
   ───────────────────────────────────────────── */

function _bindAvatarPreview() {
  const input = document.getElementById('input-avatar-url');
  const preview = document.getElementById('modal-avatar-preview');
  if (!input || !preview) return;

  const FALLBACK = '';

  input.addEventListener(
    'input',
    debounce((e) => {
      const url = e.target.value.trim();
      if (!url) {
        preview.src = FALLBACK;
        return;
      }
      const test = new Image();
      test.onload = () => {
        preview.src = url;
      };
      test.onerror = () => {
        preview.src = FALLBACK;
      };
      test.src = url;
    }, 500)
  );
}

/* ─────────────────────────────────────────────
   AI Name Suggestion & Gemini Key
   ───────────────────────────────────────────── */

function _bindAiNameButton() {
  const btn = document.getElementById('btn-suggest-name');
  const nameInput = document.getElementById('input-name');
  const bioInput = document.getElementById('input-bio');
  const keyInput = document.getElementById('input-gemini-key');
  if (!btn || !nameInput || !bioInput) return;

  btn.addEventListener('click', async () => {
    const bio = bioInput.value.trim();
    if (!bio || bio.length < 5) {
      showToast('Write a short bio first (at least 5 characters) to suggest a name.', 'info');
      bioInput.focus();
      return;
    }

    const apiKey =
      keyInput?.value?.trim() ||
      getStoredApiKey() ||
      (typeof window !== 'undefined' ? window.__GEMINI_KEY__ : null);

    if (!apiKey) {
      showMissingGeminiKeyToast();
      if (keyInput) {
        keyInput.focus();
        keyInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
        keyInput.classList.add('ring-2', 'ring-rune');
        setTimeout(() => keyInput.classList.remove('ring-2', 'ring-rune'), 2500);
      }
      return;
    }

    const originalText = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Suggesting…';

    try {
      const suggested = await suggestNameFromBio(bio, apiKey);

      if (suggested) {
        nameInput.value = suggested;
        if (keyInput?.value?.trim()) {
          setStoredApiKey(keyInput.value.trim());
        }
        showToast(`Suggested: "${suggested}"`, 'success');
      } else {
        showToast('Could not suggest a name. Check your Google API Key and try again.', 'error');
      }
    } catch {
      showToast('Name suggestion failed. Check your connection and Google API Key.', 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = originalText;
    }
  });
}

function _bindApiKeyInput() {
  const keyInput = document.getElementById('input-gemini-key');
  const toggleBtn = document.getElementById('btn-toggle-gemini-key');
  if (!keyInput) return;

  const storedKey = getStoredApiKey();
  if (storedKey) {
    keyInput.value = storedKey;
  }

  const saveBtn = document.getElementById('btn-save-gemini-key');

  const saveKey = () => {
    const val = keyInput.value.trim();
    if (val) {
      setStoredApiKey(val);
      showToast('Google API Key saved.', 'success');
    } else {
      clearStoredApiKey();
      showToast('Google API Key cleared.', 'info');
    }
  };

  keyInput.addEventListener('change', saveKey);

  if (saveBtn) {
    saveBtn.addEventListener('click', saveKey);
  }

  if (toggleBtn) {
    toggleBtn.addEventListener('click', () => {
      const isPassword = keyInput.type === 'password';
      keyInput.type = isPassword ? 'text' : 'password';
      toggleBtn.textContent = isPassword ? 'Hide' : 'Show';
    });
  }
}

/* ─────────────────────────────────────────────
   Profile UI Update
   ───────────────────────────────────────────── */

/**
 * Updates all visible profile display fields and modal inputs
 * from the provided data object.
 *
 * @param {Partial<import('./state.js').ProfileState>} data
 */
export function updateProfileUI(data) {
  // Display fields
  const cleanName =
    !data.name || data.name === 'User_Name' || data.name === 'Anonymous Reader'
      ? 'Wandering Chronicler'
      : data.name;
  setText('desktop-display-name', cleanName);
  setText('mobile-display-name', cleanName);
  setText('desktop-display-bio', data.bio || 'Whispering stories to the stars…');
  setText('mobile-display-bio', data.bio || 'Whispering stories to the stars…');
  setText('profile-location', data.location || '');
  setText('profile-website-display', data.website || '');
  setText('profile-pronouns', data.pronouns || '');
  setText('profile-joined', data.joinedAt ? `Joined ${formatJoinDate(data.joinedAt)}` : '');

  // Avatar
  if (data.avatarUrl) {
    ['profile-avatar-desktop', 'profile-avatar-mobile', 'modal-avatar-preview'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.src = data.avatarUrl;
    });
    document.querySelectorAll('.avatar-placeholder').forEach((el) => el.classList.add('hidden'));
    document.querySelectorAll('.avatar-img').forEach((el) => el.classList.remove('hidden'));
  }

  // Social links
  _setSocialLink(
    'social-link-twitter',
    data.twitterHandle ? `https://twitter.com/${data.twitterHandle}` : null
  );
  _setSocialLink(
    'social-link-instagram',
    data.instagramHandle ? `https://instagram.com/${data.instagramHandle}` : null
  );
  _setSocialLink('social-link-website', data.website || null);

  // Stats
  setText('stat-words-written', formatNumber(data.totalWordsWritten || 0));
  setText('stat-total-readers', formatNumber(data.totalReaders || 0));
  setText('stat-streak', String(data.writingStreak || 0));

  // Reading goal progress
  if (data.readingGoal) {
    setText('reading-goal-target', `${data.readingGoal} tales / yr`);
  }

  // Favourite genres pills
  _renderGenrePills(data.favouriteGenres || []);

  // Update Rank
  _renderRank(data.totalWordsWritten || 0);

  // Modal inputs
  setInput('input-name', data.name || '');
  setInput('input-bio', data.bio || '');
  setInput('input-pronouns', data.pronouns || '');
  setInput('input-avatar-url', data.avatarUrl || '');
  setInput('input-location', data.location || '');
  setInput('input-website', data.website || '');
  setInput('input-twitter', data.twitterHandle || '');
  setInput('input-instagram', data.instagramHandle || '');
  setInput('input-reading-goal', String(data.readingGoal || 12));

  const keyInput = document.getElementById('input-gemini-key');
  if (keyInput && !keyInput.value) {
    keyInput.value = getStoredApiKey() || '';
  }

  // Sync genre chips
  if (data.favouriteGenres) {
    profileState.favouriteGenres = [...data.favouriteGenres];
    syncGenreChips();
  }

  // Scribe / Author Registry Card
  _renderAuthorRegistry(data);

  // Render Feats & Achievements
  renderAchievements(data);
}

function _renderAuthorRegistry(data) {
  const authorCard = document.getElementById('author-registry-card');
  if (!authorCard) return;

  const isRegistered = Boolean(data.isAuthor && data.authorEmail);
  const unreg = document.getElementById('author-registry-unregistered');
  const reg = document.getElementById('author-registry-registered');
  const badge = document.getElementById('profile-author-badge');
  const penNameEl = document.getElementById('profile-author-pen-name');
  const emailEl = document.getElementById('profile-author-email-display');
  const bioWrap = document.getElementById('profile-author-bio-wrap');
  const bioEl = document.getElementById('profile-author-bio-display');

  if (isRegistered) {
    unreg?.classList.add('hidden');
    reg?.classList.remove('hidden');
    if (badge) {
      badge.textContent = 'Verified Scribe';
      badge.className =
        'text-[11px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border border-success/30 bg-success/10 text-success';
    }
    if (penNameEl) penNameEl.textContent = data.penName || data.name || 'Anonymous Scribe';
    if (emailEl) emailEl.textContent = data.authorEmail || '';
    if (data.authorBio && bioWrap && bioEl) {
      bioWrap.classList.remove('hidden');
      bioEl.textContent = data.authorBio;
    } else if (bioWrap) {
      bioWrap.classList.add('hidden');
    }
  } else {
    unreg?.classList.remove('hidden');
    reg?.classList.add('hidden');
    if (badge) {
      badge.textContent = 'Reader';
      badge.className =
        'text-[11px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border border-line-strong bg-surface-3 text-ink-soft';
    }
  }

  // Prefill author modal inputs
  setInput('profile-pen-name-input', data.penName || data.name || '');
  setInput('profile-author-email-input', data.authorEmail || '');
  setInput('profile-author-bio-input', data.authorBio || '');
}

function _renderRank(wordCount) {
  const badges = document.querySelectorAll('.mythic-badge');
  if (!badges.length) return;

  let rank = 'Explorer';
  let colorCls = 'text-accent-tint';
  let bgCls = 'bg-accent-soft';
  let borderCls = 'border-accent-line';

  if (wordCount >= 100000) {
    rank = 'Ancient One';
    colorCls = 'text-rune';
    bgCls = 'bg-rune/20';
    borderCls = 'border-rune/40';
  } else if (wordCount >= 50000) {
    rank = 'Sage';
    colorCls = 'text-success';
    bgCls = 'bg-success/20';
    borderCls = 'border-success/40';
  } else if (wordCount >= 10000) {
    rank = 'Chronicler';
    colorCls = 'text-accent-2';
    bgCls = 'bg-accent-2/20';
    borderCls = 'border-accent-2/40';
  }

  badges.forEach((badge) => {
    badge.className = `mythic-badge ${bgCls} ${borderCls} ${colorCls}`;
    badge.innerHTML = `<i data-lucide="sparkles" class="w-3.5 h-3.5"></i> ${rank}`;
    initIcons(badge);
  });
}

function _renderGenrePills(genres) {
  const container = document.getElementById('profile-genres');
  if (!container) return;
  if (!genres.length) {
    container.innerHTML = '<span class="text-xs text-ink-soft italic">No genres set</span>';
    return;
  }
  container.innerHTML = genres
    .map(
      (g) => `
    <span class="genre-pill">${g}</span>
  `
    )
    .join('');
}

function _setSocialLink(id, href) {
  const el = document.getElementById(id);
  if (!el) return;
  if (href) {
    el.href = href;
    el.closest('[data-social-wrap]')?.classList.remove('hidden');
  } else {
    el.closest('[data-social-wrap]')?.classList.add('hidden');
  }
}

/* ─────────────────────────────────────────────
   Stats Rendering
   ───────────────────────────────────────────── */

/**
 * Updates the chronicle stats panel with computed values.
 *
 * @param {{ wordsWritten: number, readers: number, readingTime: number, streak: number }} stats
 */
export function updateStatsUI(stats) {
  const words = typeof stats === 'number' ? stats : (stats?.wordsWritten ?? 0);
  const readers = typeof stats === 'object' ? (stats?.readers ?? 0) : 0;
  const readingTime = typeof stats === 'object' ? (stats?.readingTime ?? 0) : 0;
  const streak = typeof stats === 'object' ? (stats?.streak ?? 0) : 0;

  setText('stat-words-written', formatNumber(words));
  setText('stat-total-readers', formatNumber(readers));
  setText('stat-reading-time-given', `${Math.round(readingTime / 60)}h`);
  setText('stat-streak', String(streak));
}

/* ─────────────────────────────────────────────
   Toast Notifications
   ───────────────────────────────────────────── */

/**
 * Shows a toast notification.
 *
 * @param {string} message
 * @param {'success'|'error'|'info'} type
 */
export function showNotification(message, type = 'success') {
  showToast(message, type);
}

/* ─────────────────────────────────────────────
   Continue Reading Cards
   ───────────────────────────────────────────── */

/**
 * Renders the continue reading horizontal scroll section.
 *
 * @param {Array<Object>} tales
 */
export function renderContinueReading(tales) {
  const container = document.getElementById('continue-reading-list');
  if (!container) return;

  if (!tales || !tales.length) {
    container.innerHTML = `
      <div class="flex items-center gap-3 py-6 px-4 text-xs sm:text-sm text-ink-soft italic bg-surface-1 rounded-2xl border border-line-subtle w-full">
        <i data-lucide="book-open-check" class="w-4 h-4 text-muted not-italic shrink-0"></i>
        <span>No tales in progress.</span>
        <a href="/library.html" class="text-accent-tint hover:text-accent-tint font-semibold not-italic ml-1">Browse Library →</a>
      </div>
    `;
    initIcons(container);
    return;
  }

  container.innerHTML = tales.map(_buildContinueReadingCard).join('');
  initIcons(container);
}

function _cleanDisplayTitle(title, id) {
  if (!title || typeof title !== 'string') return 'Untitled Chronicle';
  const trimmed = title.trim();
  if (
    !trimmed ||
    trimmed === id ||
    trimmed === 'Untitled Tale' ||
    /^[a-zA-Z0-9_-]{20,}$/.test(trimmed)
  ) {
    return 'Untitled Chronicle';
  }
  return trimmed;
}

function _buildContinueReadingCard(tale) {
  const safeTitle = escapeHtml(_cleanDisplayTitle(tale.title, tale.id));
  const safeDescription = escapeHtml(tale.description || '');

  const cover =
    tale.coverUrl ||
    'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?auto=format&fit=crop&q=80&w=400';

  return `
    <a
      href="${readerUrl(tale.id, tale.lastChapterIndex)}"
      class="continue-card group snap-start shrink-0 w-60 sm:w-64 bg-surface-1 border border-line-subtle rounded-2xl overflow-hidden hover:bg-surface-1 hover:border-line transition-all duration-300 flex flex-col justify-between"
    >
      <div class="relative h-32 w-full bg-surface-3 overflow-hidden shrink-0">
        <img
          src="${cover}"
          alt="${safeTitle}"
          class="w-full h-full object-cover opacity-60 group-hover:opacity-85 group-hover:scale-105 transition-all duration-500"
          loading="lazy"
        />
        <div class="card-overlay"></div>
        <div class="absolute bottom-2.5 left-2.5">
          <span class="px-2 py-0.5 bg-black/70 backdrop-blur-md border border-line rounded-md text-[11px] font-black text-white/90 uppercase tracking-widest">
            ${escapeHtml(tale.era || 'Mythic Era')}
          </span>
        </div>
      </div>

      <div class="p-3.5 flex flex-col flex-1 justify-between gap-2.5">
        <div class="space-y-1">
          <h3 class="font-cinzel text-sm sm:text-base font-bold text-[var(--text-primary)] group-hover:text-accent-tint transition-colors truncate h-6 leading-6">
            ${safeTitle}
          </h3>
          <p class="text-xs text-ink-soft line-clamp-2 leading-relaxed font-medium h-9 overflow-hidden">
            ${safeDescription}
          </p>
        </div>

        <div class="pt-2 space-y-1.5 border-t border-line-subtle mt-auto">
          <div class="flex items-center justify-between text-[11px] font-black text-muted uppercase tracking-[0.15em]">
            <span>Progress</span>
            <span class="text-accent-tint">${tale.percent}%</span>
          </div>
          <div class="h-1 w-full bg-surface-1 rounded-full overflow-hidden">
            <div
              class="h-full bg-linear-to-r from-accent to-accent-2 rounded-full transition-all duration-700"
              style="width: ${Math.max(3, tale.percent)}%"
            ></div>
          </div>
        </div>
      </div>
    </a>
  `;
}

export function openAchievementsModal() {
  const modal = document.getElementById('achievements-modal');
  if (!modal) return;
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  document.body.style.overflow = 'hidden';
  document.getElementById('btn-close-achievements')?.focus();
}

export function closeAchievementsModal() {
  const modal = document.getElementById('achievements-modal');
  if (!modal || modal.classList.contains('hidden')) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
  document.body.style.overflow = '';
  document.getElementById('btn-open-achievements')?.focus();
}

function _bindAchievementsModal() {
  const modal = document.getElementById('achievements-modal');
  if (!modal) return;

  document
    .getElementById('btn-open-achievements')
    ?.addEventListener('click', openAchievementsModal);
  document
    .getElementById('btn-close-achievements')
    ?.addEventListener('click', closeAchievementsModal);

  modal.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeAchievementsModal();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeAchievementsModal();
  });

  // Focus trap, same shape as the edit modal's in layout.js.
  modal.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const focusables = Array.from(modal.querySelectorAll('button, [href]')).filter(
      (el) => !el.disabled && el.offsetParent !== null
    );
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      last.focus();
      e.preventDefault();
    } else if (!e.shiftKey && document.activeElement === last) {
      first.focus();
      e.preventDefault();
    }
  });
}

/* ─────────────────────────────────────────────
   Achievements Section
   ───────────────────────────────────────────── */

/**
 * Renders achievements: earned ones into #achievements-grid on the page, and
 * the whole registry into #achievements-modal-grid behind the popup. Updates
 * the unlocked count shield either way.
 *
 * @param {Object} [context={}]
 */
export function renderAchievements(context = {}) {
  const earnedGrid = document.getElementById('achievements-grid');
  const allGrid = document.getElementById('achievements-modal-grid');
  const countEl = document.getElementById('achievements-unlocked-count');
  if (!earnedGrid && !allGrid) return;

  const words = context.totalWordsWritten ?? profileState.totalWordsWritten ?? 0;
  const readers = context.totalReaders ?? profileState.totalReaders ?? 0;
  const publishedCount =
    context.publishedTalesCount ?? (context.publishedTales ? context.publishedTales.length : 0);
  const continueCount =
    context.continueReadingCount ?? (context.continueReading ? context.continueReading.length : 0);

  const entries = ACHIEVEMENT_REGISTRY.map((def) => {
    let isUnlocked = false;
    let progress = 0;
    let progressLabel = '';

    switch (def.id) {
      case 'first_tale_read':
        isUnlocked = continueCount > 0;
        progress = isUnlocked ? 100 : 0;
        progressLabel = isUnlocked ? 'Unlocked' : '0/1 Read';
        break;
      case 'ten_tales_complete':
        progress = Math.min(100, Math.round((continueCount / 10) * 100));
        isUnlocked = continueCount >= 10;
        progressLabel = `${Math.min(continueCount, 10)}/10 Tales`;
        break;
      case 'fifty_tales_complete':
        progress = Math.min(100, Math.round((continueCount / 50) * 100));
        isUnlocked = continueCount >= 50;
        progressLabel = `${Math.min(continueCount, 50)}/50 Tales`;
        break;
      case 'century_reader':
        progress = Math.min(100, Math.round((continueCount / 100) * 100));
        isUnlocked = continueCount >= 100;
        progressLabel = `${Math.min(continueCount, 100)}/100 Tales`;
        break;
      case 'night_reader':
        isUnlocked = false;
        progress = 0;
        progressLabel = '0/10 Hours';
        break;
      case 'first_tale_published':
        isUnlocked = publishedCount > 0;
        progress = isUnlocked ? 100 : 0;
        progressLabel = isUnlocked ? 'Unlocked' : '0/1 Published';
        break;
      case 'ten_tales_published':
        progress = Math.min(100, Math.round((publishedCount / 10) * 100));
        isUnlocked = publishedCount >= 10;
        progressLabel = `${Math.min(publishedCount, 10)}/10 Tales`;
        break;
      case 'ten_thousand_words':
        progress = Math.min(100, Math.round((words / 10000) * 100));
        isUnlocked = words >= 10000;
        progressLabel = `${formatNumber(Math.min(words, 10000))}/10,000 Words`;
        break;
      case 'hundred_thousand_words':
        progress = Math.min(100, Math.round((words / 100000) * 100));
        isUnlocked = words >= 100000;
        progressLabel = `${formatNumber(Math.min(words, 100000))}/100,000 Words`;
        break;
      case 'first_bookmark':
        isUnlocked = false;
        progress = 0;
        progressLabel = '0/1 Saved';
        break;
      case 'first_follower':
        progress = Math.min(100, Math.round((readers / 1) * 100));
        isUnlocked = readers >= 1;
        progressLabel = isUnlocked ? 'Unlocked' : '0/1 Follower';
        break;
      case 'hundred_readers':
        progress = Math.min(100, Math.round((readers / 100) * 100));
        isUnlocked = readers >= 100;
        progressLabel = `${Math.min(readers, 100)}/100 Readers`;
        break;
      default:
        isUnlocked = false;
        progress = 0;
        progressLabel = 'In Progress';
    }

    return { def, isUnlocked, progress, progressLabel };
  });

  const unlockedCount = entries.filter((e) => e.isUnlocked).length;
  const earned = entries.filter((e) => e.isUnlocked);

  const cardHtml = ({ def, isUnlocked, progress, progressLabel }) => `
      <div
        class="achievement-card ${isUnlocked ? 'achievement-card--unlocked' : 'achievement-card--locked'} p-3.5 sm:p-4 flex flex-col justify-between"
        data-tier="${def.tier}"
      >
        <div class="flex items-start gap-3">
          <div class="achievement-icon-wrap w-10 h-10 rounded-xl flex items-center justify-center shrink-0">
            <i data-lucide="${def.icon}" class="w-5 h-5"></i>
          </div>
          <div class="min-w-0 flex-1">
            <div class="flex items-center justify-between gap-1 mb-1">
              <h3 class="font-cinzel text-xs sm:text-sm font-bold text-[var(--text-primary)] truncate">
                ${escapeHtml(def.title)}
              </h4>
              <span class="achievement-tier-shield text-[11px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded">
                ${def.tier}
              </span>
            </div>
            <p class="text-[11px] text-ink-soft line-clamp-2 leading-relaxed">
              ${escapeHtml(def.description)}
            </p>
          </div>
        </div>

        <div class="mt-3 pt-2.5 border-t border-line-subtle space-y-1.5">
          <div class="flex items-center justify-between text-[11px] font-bold text-muted uppercase tracking-wider">
            <span>${isUnlocked ? 'Earned' : progressLabel}</span>
            <span>${progress}%</span>
          </div>
          <div class="h-1 w-full bg-surface-1 rounded-full overflow-hidden">
            <div
              class="h-full achievement-progress-bar rounded-full transition-all duration-700"
              style="width: ${progress}%"
            ></div>
          </div>
        </div>
      </div>
    `;

  if (earnedGrid) {
    earnedGrid.innerHTML = earned.map(cardHtml).join('');
    document.getElementById('achievements-empty')?.toggleAttribute('hidden', earned.length > 0);
    initIcons(earnedGrid);
  }

  if (allGrid) {
    allGrid.innerHTML = entries.map(cardHtml).join('');
    initIcons(allGrid);
  }

  if (countEl) countEl.textContent = String(unlockedCount);
}

/* ─────────────────────────────────────────────
   Contributions + Drafts
   ───────────────────────────────────────────── */

/**
 * Renders published tales into #contributions-grid (before the New Tale button).
 *
 * @param {Array<Object>} tales
 */
export function renderPublishedTales(tales) {
  const container = document.getElementById('contributions-grid');
  if (!container) return;

  // Always remove any previously injected cards, skeletons, and empty state
  container
    .querySelectorAll('.skeleton-card, .contribution-card, .contribution-empty-state')
    .forEach((el) => el.remove());

  const newBtn = document.getElementById('btn-new-story');

  if (!tales || !tales.length) {
    const emptyHtml = `
      <div class="contribution-empty-state flex flex-col justify-center p-5 sm:p-6 rounded-2xl bg-surface-1 border border-line-subtle text-ink-soft">
        <div class="flex items-center gap-2.5 text-[var(--text-primary)] font-cinzel font-bold text-sm mb-1.5">
          <i data-lucide="scroll" class="w-4 h-4 text-accent-tint"></i>
          <span>No Published Legends Yet</span>
        </div>
        <p class="text-xs text-muted leading-relaxed mb-3">
          Your chronicles have not yet been woven into the Great Library.
        </p>
        <span class="text-[10px] font-bold text-accent-tint uppercase tracking-widest flex items-center gap-1">
          Record a new story to publish <i data-lucide="arrow-right" class="w-3 h-3"></i>
        </span>
      </div>
    `;
    if (newBtn) {
      newBtn.insertAdjacentHTML('beforebegin', emptyHtml);
    } else {
      container.insertAdjacentHTML('afterbegin', emptyHtml);
    }
    initIcons(container);
    return;
  }

  const cards = tales.map(_buildPublishedCard).join('');
  if (newBtn) {
    newBtn.insertAdjacentHTML('beforebegin', cards);
  } else {
    container.insertAdjacentHTML('afterbegin', cards);
  }
  initIcons(container);
}

function _buildPublishedCard(tale) {
  const safeTitle = escapeHtml(tale.title || 'Untitled Tale');
  const safeDescription = escapeHtml(tale.description || '');

  const cover =
    tale.coverUrl ||
    'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?auto=format&fit=crop&q=80&w=400';

  const rawStatus = (
    tale.publicationStatus ||
    (tale.status !== 'published' && tale.status !== 'submitted' && tale.status !== 'draft'
      ? tale.status
      : null) ||
    'ongoing'
  ).toLowerCase();
  let statusLabel = 'Ongoing';
  let statusBadgeClass = 'bg-success/15 text-success border-success/25';

  if (rawStatus === 'completed') {
    statusLabel = 'Completed';
    statusBadgeClass = 'bg-accent-soft text-accent-tint border-accent-line';
  } else if (rawStatus === 'hiatus') {
    statusLabel = 'Hiatus';
    statusBadgeClass = 'bg-rune/15 text-rune border-rune/25';
  } else if (rawStatus === 'cancelled' || rawStatus === 'stopped') {
    statusLabel = 'Cancelled';
    statusBadgeClass = 'bg-danger/15 text-danger border-danger/25';
  }

  return `
    <div class="contribution-card group block bg-surface-1 border border-line-subtle rounded-2xl sm:rounded-3xl overflow-hidden hover:bg-surface-1 hover:border-accent-line hover:-translate-y-1 transition-all duration-300">
      <a href="${taleUrl(tale.id)}" class="block relative h-28 sm:h-32 bg-surface-3 overflow-hidden">
        <img src="${cover}" alt="${safeTitle}"
          class="w-full h-full object-cover opacity-60 group-hover:opacity-80 group-hover:scale-105 transition-all duration-500" loading="lazy" />
        <div class="absolute inset-0 bg-linear-to-t from-black/90 via-black/30 to-transparent"></div>
        <div class="absolute top-2.5 left-2.5 flex items-center gap-1.5 flex-wrap">
          <span class="px-2.5 py-0.5 bg-success/15 text-success text-[11px] font-black uppercase tracking-widest rounded-xs border border-success/25 backdrop-blur-md">
            Published
          </span>
          <span class="px-2 py-0.5 ${statusBadgeClass} text-[11px] font-bold uppercase tracking-widest rounded-xs border backdrop-blur-md">
            ${statusLabel}
          </span>
        </div>
        <div class="absolute bottom-2.5 left-3 right-3">
          <h3 class="font-cinzel font-bold text-ink text-sm sm:text-base leading-snug group-hover:text-accent-tint transition-colors truncate">
            ${safeTitle}
          </h3>
        </div>
      </a>
      <div class="p-3.5 sm:p-4 space-y-2.5">
        <p class="text-xs text-ink-soft line-clamp-2 leading-relaxed font-medium">${safeDescription}</p>
        <div class="flex items-center justify-between pt-2 border-t border-line-subtle">
          <div class="flex items-center gap-3 text-[10px] font-bold text-ink-soft uppercase tracking-widest">
            <span class="flex items-center gap-1.5">
              <i data-lucide="layers" class="w-3.5 h-3.5 text-ink-soft"></i>
              ${tale.chapterCount || 0} ch
            </span>
            ${tale.readCount ? `<span class="flex items-center gap-1.5"><i data-lucide="eye" class="w-3.5 h-3.5 text-ink-soft"></i>${formatNumber(tale.readCount)}</span>` : ''}
          </div>
          <div class="flex items-center gap-2">
            <a href="/contribution.html?taleId=${encodeURIComponent(tale.id)}" class="px-2 py-1 rounded-lg bg-surface-1 hover:bg-rune/20 border border-line hover:border-rune/40 text-[10px] font-bold text-rune hover:text-rune transition-colors flex items-center gap-1" title="Edit Chronicle">
              <i data-lucide="edit-3" class="w-3 h-3"></i> Edit
            </a>
            <a href="${taleUrl(tale.id)}" class="flex items-center gap-1 text-[10px] font-bold text-accent-tint hover:text-accent-tint">
              Read <i data-lucide="arrow-right" class="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform"></i>
            </a>
          </div>
        </div>
      </div>
    </div>
  `;
}

/**
 * Renders draft tiles into #drafts-grid.
 *
 * @param {Array<Object>} drafts
 */
export function renderDrafts(drafts) {
  const container = document.getElementById('drafts-grid');
  if (!container) return;

  if (!drafts || !drafts.length) {
    container.innerHTML = `
      <div class="col-span-full flex items-center gap-3 py-6 px-4 text-xs sm:text-sm text-ink-soft italic bg-surface-1 rounded-2xl border border-line-subtle font-medium">
        <i data-lucide="feather" class="w-4 h-4 text-muted not-italic shrink-0"></i>
        <span>No drafts awaiting preservation.</span>
        <a href="/contribution.html" class="text-accent-tint hover:text-accent-tint font-semibold not-italic ml-1">Begin a Draft →</a>
      </div>
    `;
    initIcons(container);
    return;
  }

  container.innerHTML = drafts.map(_buildDraftCard).join('');
  initIcons(container);
}

function _buildDraftCard(draft) {
  const safeTitle = escapeHtml(draft.title || 'Untitled Draft');
  const safeSynopsis = escapeHtml(draft.synopsis || 'No synopsis recorded yet.');

  const updated = draft.updatedAt?.seconds
    ? timeAgo(new Date(draft.updatedAt.seconds * 1000))
    : 'Recently';

  return `
    <a
      href="/contribution.html?draft=${draft.id}"
      class="group block bg-surface-1 border border-line-subtle rounded-2xl sm:rounded-3xl p-3.5 sm:p-4 hover:bg-surface-1 hover:border-rune/30 hover:-translate-y-1 transition-all duration-300"
    >
      <div class="flex items-center justify-between gap-2 mb-2.5">
        <span class="px-2 py-0.5 bg-rune/10 text-rune text-[11px] font-black uppercase tracking-widest rounded-xs border border-rune/20">
          Draft
        </span>
        <span class="text-[11px] font-medium text-ink-soft uppercase tracking-wider">${updated}</span>
      </div>
      <h3 class="font-cinzel font-bold text-[var(--text-primary)] text-sm sm:text-base group-hover:text-rune transition-colors truncate mb-1">
        ${safeTitle}
      </h3>
      <p class="text-xs text-ink-soft line-clamp-2 leading-relaxed mb-3 font-medium">
        ${safeSynopsis}
      </p>
      <div class="flex items-center justify-between text-[10px] font-bold uppercase tracking-widest text-ink-soft pt-2 border-t border-line-subtle">
        <span class="flex items-center gap-1.5">
          <i data-lucide="book-type" class="w-3.5 h-3.5 text-ink-soft"></i>
          ${draft.chapterCount || 0} ch
        </span>
        <span class="flex items-center gap-1 text-rune group-hover:gap-1.5 transition-all">
          Resume <i data-lucide="arrow-right" class="w-3.5 h-3.5"></i>
        </span>
      </div>
    </a>
  `;
}

/* ─────────────────────────────────────────────
   Contribution / Draft Tab Switcher
   ───────────────────────────────────────────── */

/**
 * Switches the contributions section between Published and Drafts tabs.
 *
 * @param {'published'|'drafts'} tab
 */
export function switchContribTab(tab) {
  ['published', 'drafts'].forEach((t) => {
    const panel = document.getElementById(`contrib-panel-${t}`);
    if (panel) panel.hidden = t !== tab;

    const btn = document.querySelector(`[data-contrib-tab="${t}"]`);
    if (btn) {
      btn.classList.toggle('contrib-tab--active', t === tab);
      btn.classList.toggle('contrib-tab--inactive', t !== tab);
    }
  });
}

/* ─────────────────────────────────────────────
   Skeleton Loaders
   ───────────────────────────────────────────── */

export function showContinueReadingSkeleton() {
  const container = document.getElementById('continue-reading-list');
  if (!container) return;
  container.innerHTML = Array.from(
    { length: 3 },
    () => `
    <div class="shrink-0 w-60 sm:w-64 rounded-2xl overflow-hidden bg-surface-1 border border-line-subtle p-3">
      <div class="h-28 skeleton rounded-xl mb-3"></div>
      <div class="space-y-2">
        <div class="skeleton h-4 w-3/4 rounded-md"></div>
        <div class="skeleton h-3 w-full rounded-md"></div>
        <div class="skeleton h-1.5 w-full rounded-full mt-2"></div>
      </div>
    </div>
  `
  ).join('');
}

export function showContributionsSkeleton() {
  const container = document.getElementById('contributions-grid');
  if (!container) return;
  const newBtn = document.getElementById('btn-new-story');
  container
    .querySelectorAll('.skeleton-card, .contribution-empty-state')
    .forEach((el) => el.remove());
  const skeletons = Array.from(
    { length: 2 },
    () => `
    <div class="skeleton-card rounded-2xl sm:rounded-3xl overflow-hidden bg-surface-1 border border-line-subtle">
      <div class="h-28 sm:h-32 skeleton"></div>
      <div class="p-3.5 sm:p-4 space-y-2.5">
        <div class="skeleton h-4 w-2/3 rounded-md"></div>
        <div class="skeleton h-3 w-full rounded-md"></div>
        <div class="skeleton h-3 w-1/3 rounded-md"></div>
      </div>
    </div>
  `
  ).join('');
  if (newBtn) {
    newBtn.insertAdjacentHTML('beforebegin', skeletons);
  } else {
    container.insertAdjacentHTML('afterbegin', skeletons);
  }
}
