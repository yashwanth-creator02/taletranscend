// Parser-blocking boot gate for every page's <head>.
//
// Not imported by application code: scripts/vite-plugin-shell-template.mjs
// reads this file, minifies it and inlines it into every page at dev and build
// time. Content stays hidden until body.booted (see each page's anti-FOUC
// <style>). On a same-origin internal navigation that can run a cross-document
// View Transition, reveal at DOMContentLoaded so the transition snapshots real
// content instead of the curtain. Cold loads, external referrers and browsers
// without cross-document support keep the curtain until readyReveal().
//
// Keep it dependency-free, ES5-compatible and free of import/export syntax.
(function () {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;

  try {
    if ('PageSwapEvent' in window && document.referrer) {
      if (new URL(document.referrer).origin === window.location.origin) {
        document.addEventListener('DOMContentLoaded', function () {
          if (document.body) document.body.classList.add('booted');
        });
      }
    }
  } catch (_e) {
    // Malformed referrer: keep the curtain.
  }

  setTimeout(function () {
    if (document.body && !document.body.classList.contains('booted')) {
      document.body.classList.add('booted');
    }
  }, 1500);
})();
