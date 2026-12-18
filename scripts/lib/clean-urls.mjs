// scripts/lib/clean-urls.mjs
//
// Clean URLs the Vite dev server rewrites to their `.html` entry point. The
// server rewrites in firebase.json and vercel.json mirror this list, and
// scripts/__tests__/hosting-parity.test.js keeps them in agreement.

import { ERROR_CODES } from './error-codes.mjs';

const CLEAN_URL_PAGES = [...ERROR_CODES.map(String), 'status'];
const CLEAN_URL_PATTERN = new RegExp(`^/(?:${CLEAN_URL_PAGES.join('|')})/?$`);

/**
 * @param {string} pathname
 * @returns {string|null} the .html path to serve, or null when not a clean error/status URL
 */
export function cleanUrlPage(pathname) {
  return CLEAN_URL_PATTERN.test(pathname) ? pathname.replace(/\/$/, '') + '.html' : null;
}
