// Parser-blocking head stamp for cross-document View Transition direction.
//
// This file is NOT imported by application code. scripts/vite-plugin-shell-template.mjs
// reads it as text and inlines it into every page's <head> at dev and build time,
// so it runs before the first paint — the only point early enough to influence the
// browser's new-page snapshot. Chrome's guidance is explicit: pagereveal/DOM
// customization for cross-document transitions must come from a parser-blocking
// script, not a deferred module.
//
// Keep it dependency-free and free of import/export syntax: it ships as a classic
// inline <script>. The rule set mirrors getNavDirection in the plan and is covered
// by src/utils/__tests__/nav-direction-inline.test.js.
(function () {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  try {
    var root = document.documentElement;
    if (!root || root.getAttribute('data-nav-dir')) return;

    var flag = null;
    try {
      flag = window.sessionStorage.getItem('tt-nav-dir');
    } catch (_e) {
      flag = null;
    }

    var dir = null;
    if (flag === 'back') {
      dir = 'back';
    } else {
      var act = window.navigation && window.navigation.activation;
      if (act) {
        var type = act.navigationType;
        if (type === 'traverse') {
          var from = act.from && act.from.index;
          var entry = act.entry && act.entry.index;
          if (typeof from === 'number' && typeof entry === 'number') {
            if (from > entry) dir = 'back';
            else if (from < entry) dir = 'forward';
          }
        } else if (type === 'push') {
          dir = 'forward';
        }
        // 'replace' keeps the history index, so its direction is genuinely
        // undeterminable. Stamp nothing and let the default cross-fade play;
        // a semantically-back replace sets the tt-nav-dir flag above.
      }
    }

    // Read once: consume the deep-link flag whether or not it produced a
    // direction, so it can never mislabel a later navigation.
    if (flag !== null) {
      try {
        window.sessionStorage.removeItem('tt-nav-dir');
      } catch (_e) {
        // Storage blocked; the flag simply cannot be cleared.
      }
    }

    if (dir) root.setAttribute('data-nav-dir', dir);
  } catch (_e) {
    // Never let the stamp break the page.
  }
})();
