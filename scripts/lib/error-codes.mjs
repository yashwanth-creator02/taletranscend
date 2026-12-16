// scripts/lib/error-codes.mjs
//
// The one list of HTTP error pages the site ships. vite.config.js (entry points and
// dev-server rewrites) and scripts/generate-error-pages.js (page copy) both read it, and
// scripts/__tests__/hosting-parity.test.js checks routes.js and firebase.json against it,
// so a code can no longer be added in one place and forgotten in another.

export const ERROR_CODES = [400, 401, 403, 404, 405, 408, 429, 500, 502, 503, 504];
