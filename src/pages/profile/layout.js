/**
 * src/pages/profile/layout.js
 * Handles the visual layout, resizing, and modal accessibility for the profile page.
 */

import { initIcons } from '@ui/icons.js';

/* Layout mode. Mirrors the pre-paint formula in src/views/profile.html; keep
   both in sync. A media query cannot decide this: the user can widen the side
   panels until the centre column no longer fits, and a media query never sees
   the panel widths. */
const THREE_MIN_CENTER = 320;
const MD_BREAKPOINT = 768;
const LG_BREAKPOINT = 1200;
const HANDLE_TOTAL = 8;

export function resolveLayoutMode(viewport, left, right) {
  if (viewport < MD_BREAKPOINT) return 'one';
  if (viewport >= LG_BREAKPOINT && viewport - left - right - HANDLE_TOTAL >= THREE_MIN_CENTER) {
    return 'three';
  }
  return 'two';
}

export function initProfileLayout() {
  initIcons();
  const LEFT_MIN = 280;
  const LEFT_MAX = 520;
  const RIGHT_MIN = 280;
  const RIGHT_MAX = 500;
  const LEFT_DEFAULT = 430;
  const RIGHT_DEFAULT = 340;

  const savedLeft = localStorage.getItem('profile_left_width');
  const savedRight = localStorage.getItem('profile_right_width');

  let leftWidth = savedLeft
    ? Math.max(LEFT_MIN, Math.min(LEFT_MAX, parseInt(savedLeft, 10)))
    : LEFT_DEFAULT;
  let rightWidth = savedRight
    ? Math.max(RIGHT_MIN, Math.min(RIGHT_MAX, parseInt(savedRight, 10)))
    : RIGHT_DEFAULT;

  document.documentElement.style.setProperty('--left-panel-width', leftWidth + 'px');
  document.documentElement.style.setProperty('--right-panel-width', rightWidth + 'px');

  function applyLayoutMode() {
    document.documentElement.setAttribute(
      'data-profile-layout',
      resolveLayoutMode(window.innerWidth, leftWidth, rightWidth)
    );
  }
  applyLayoutMode();
  window.addEventListener('resize', applyLayoutMode);

  /* A drag may not push the centre below the three-mode floor; otherwise the
     mode would flip to two and hide the very handles being dragged. */
  function dragMax(side) {
    const other = side === 'left' ? rightWidth : leftWidth;
    const room = window.innerWidth - other - HANDLE_TOTAL - THREE_MIN_CENTER;
    return Math.min(side === 'left' ? LEFT_MAX : RIGHT_MAX, room);
  }

  /* ── Resize Handles ── */
  const handles = document.querySelectorAll('.resize-handle');
  let activeHandle = null;
  let startX = 0;
  let startWidth = 0;

  function onMouseDown(e, side) {
    activeHandle = side;
    const touch = e.touches && e.touches[0];
    startX = touch ? touch.clientX : e.clientX;

    const prop = side === 'left' ? '--left-panel-width' : '--right-panel-width';
    const style = getComputedStyle(document.documentElement);
    startWidth =
      parseInt(style.getPropertyValue(prop), 10) ||
      (side === 'left' ? LEFT_DEFAULT : RIGHT_DEFAULT);

    document.body.classList.add('resizing');

    if (e.cancelable !== false) e.preventDefault();
    e.stopPropagation();
  }

  function onMouseMove(e) {
    if (!activeHandle) return;

    const touch = e.touches && e.touches[0];
    const clientX = touch ? touch.clientX : e.clientX;
    if (clientX === undefined) return;

    const delta = clientX - startX;
    const prop = activeHandle === 'left' ? '--left-panel-width' : '--right-panel-width';
    const min = activeHandle === 'left' ? LEFT_MIN : RIGHT_MIN;

    let newWidth;
    if (activeHandle === 'left') {
      newWidth = startWidth + delta;
    } else {
      newWidth = startWidth - delta;
    }

    newWidth = Math.max(min, Math.min(dragMax(activeHandle), newWidth));
    if (activeHandle === 'left') leftWidth = newWidth;
    else rightWidth = newWidth;
    document.documentElement.style.setProperty(prop, newWidth + 'px');
  }

  function onMouseUp() {
    if (!activeHandle) return;
    const prop = activeHandle === 'left' ? '--left-panel-width' : '--right-panel-width';
    const val = parseInt(getComputedStyle(document.documentElement).getPropertyValue(prop));
    if (!isNaN(val)) {
      localStorage.setItem('profile_' + activeHandle + '_width', val);
    }
    activeHandle = null;
    document.body.classList.remove('resizing');
  }

  handles.forEach((handle) => {
    const side = handle.dataset.resize;
    handle.addEventListener('mousedown', (e) => onMouseDown(e, side));
    handle.addEventListener('touchstart', (e) => onMouseDown(e, side), {
      passive: false,
    });
  });

  window.addEventListener('mousemove', onMouseMove, { capture: true });
  window.addEventListener('touchmove', onMouseMove, { passive: false, capture: true });
  window.addEventListener('mouseup', onMouseUp, { capture: true });
  window.addEventListener('touchend', onMouseUp, { capture: true });

  /* Keyboard resize support */
  handles.forEach((handle) => {
    handle.addEventListener('keydown', (e) => {
      const side = handle.dataset.resize;
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const prop = side === 'left' ? '--left-panel-width' : '--right-panel-width';
      const current =
        parseInt(getComputedStyle(document.documentElement).getPropertyValue(prop), 10) ||
        (side === 'left' ? LEFT_DEFAULT : RIGHT_DEFAULT);
      const step = 20;
      let newWidth = current;

      if (side === 'left') {
        newWidth = e.key === 'ArrowRight' ? current + step : current - step;
      } else {
        newWidth = e.key === 'ArrowLeft' ? current + step : current - step;
      }

      const min = side === 'left' ? LEFT_MIN : RIGHT_MIN;
      newWidth = Math.max(min, Math.min(dragMax(side), newWidth));

      if (side === 'left') leftWidth = newWidth;
      else rightWidth = newWidth;
      document.documentElement.style.setProperty(prop, newWidth + 'px');
      localStorage.setItem('profile_' + side + '_width', newWidth);
      e.preventDefault();
    });
  });

  /* ── Modal Accessibility ── */
  const modal = document.getElementById('edit-modal');
  const modalCancelBtn = document.getElementById('btn-cancel-modal');

  if (modal) {
    /* Focus trap */
    function getFocusables() {
      return Array.from(
        modal.querySelectorAll(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
        )
      ).filter((el) => !el.disabled && el.offsetParent !== null);
    }

    modal.addEventListener('keydown', (e) => {
      if (e.key !== 'Tab') return;
      const focusables = getFocusables();
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];

      if (e.shiftKey) {
        if (document.activeElement === first) {
          last.focus();
          e.preventDefault();
        }
      } else {
        if (document.activeElement === last) {
          first.focus();
          e.preventDefault();
        }
      }
    });

    /* Close on Escape */
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !modal.classList.contains('hidden')) {
        modalCancelBtn?.click();
      }
    });

    /* Close on backdrop click */
    modal.addEventListener('click', (e) => {
      if (e.target === modal) {
        modalCancelBtn?.click();
      }
    });
  }

  /* ── Reading Goal Bar CSS Variable Bridge ── */
  const goalBar = document.getElementById('reading-goal-bar');
  if (goalBar) {
    const observer = new MutationObserver((mutations) => {
      mutations.forEach((m) => {
        if (m.type === 'attributes' && m.attributeName === 'style') {
          const width = goalBar.style.width;
          if (width && !width.includes('calc')) {
            const num = parseFloat(width);
            if (!isNaN(num)) {
              goalBar.style.setProperty('--progress', num / 100);
            }
          }
        }
      });
    });
    observer.observe(goalBar, { attributes: true });
  }

  /* ── Tab Trigger Enhancement ── */
  function enhanceInactiveTabs() {
    document.querySelectorAll('.tab-trigger:not(.tab-trigger--active)').forEach((el) => {
      el.classList.add('tab-trigger--inactive');
    });
    document.querySelectorAll('.tab-trigger--active').forEach((el) => {
      el.classList.remove('tab-trigger--inactive');
    });
  }
  enhanceInactiveTabs();

  const tabNavs = document.querySelectorAll('.tab-nav');
  tabNavs.forEach((nav) => {
    nav.addEventListener('click', (e) => {
      const btn = e.target.closest('.tab-trigger');
      if (!btn) return;
      nav.querySelectorAll('.tab-trigger').forEach((t) => {
        t.classList.remove('tab-trigger--active');
        t.classList.add('tab-trigger--inactive');
      });
      btn.classList.remove('tab-trigger--inactive');
      btn.classList.add('tab-trigger--active');
    });
  });

  /* ── Genre Chip Enhancement ── */
  const genreSelector = document.getElementById('genre-selector');
  if (genreSelector) {
    genreSelector.addEventListener('click', (e) => {
      const chip = e.target.closest('button, .genre-chip');
      if (!chip) return;
      chip.classList.toggle('active');
    });
  }
}
