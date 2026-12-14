// src/pages/profile/ai-name.js
// AI helper for profile name suggestions.
//
// Kept as a thin wrapper so the profile and settings pages keep their import.
// The Gemini call itself lives in services/ai.service.js: this file used to carry
// its own copy of the endpoint, model name and fetch logic, which had no retry or
// timeout and sent the key in the URL.

import { suggestPenName } from '@/services/ai.service.js';

/**
 * Suggests a mythic or folklore-inspired name based on a user bio.
 *
 * @param {string} bio - User biography
 * @param {string} [apiKey] - Gemini API Key (falls back to stored key if omitted)
 * @returns {Promise<string|null>}
 */
export function suggestNameFromBio(bio, apiKey) {
  // One retry is enough for a quick UI action; the default three would keep a spinner up for ~14s.
  return suggestPenName(bio, apiKey, { maxRetries: 1 });
}
