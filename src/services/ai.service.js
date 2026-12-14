// src/services/ai.service.js
// Centralized AI service.
// Interface for all generative and assistive features.

import { createLogger } from '@/utils';
import { getStoredApiKey } from './ai/apiKey.storage.js';

export { getStoredApiKey };

const log = createLogger('AIService');

const GEMINI_MODEL = 'gemini-2.0-flash';
const GEMINI_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

/** Longest user text sent for titles, refinement and name suggestions. */
const MAX_INPUT_CHARS = 2000;
/** Longest stretch of a draft sent for continuation (the END of the draft is kept). */
const MAX_CONTINUATION_CHARS = 4000;
/** A request that has not answered by now is abandoned instead of hanging the editor. */
const REQUEST_TIMEOUT_MS = 30_000;

/**
 * Generates a mythic title based on a synopsis or draft content.
 *
 * @param {string} prompt - Synopsis or snippet
 * @param {string} [apiKey] - Optional explicit API Key, falls back to stored key
 * @param {object} [options] - Optional call options (e.g. maxRetries)
 * @returns {Promise<string|null>}
 */
export async function suggestTitle(prompt, apiKey, options = {}) {
  if (!prompt || prompt.trim().length < 10) return null;
  const key = apiKey || getStoredApiKey();
  if (!key) return null;

  log.info('Requesting mythic title suggestion...');
  return _callGemini(
    `Suggest ONE epic, mythic, or fantasy title for a story with this synopsis: "${cleanUserText(prompt)}". Return ONLY the title text, no punctuation or formatting.`,
    key,
    options
  );
}

/**
 * Refines text for grammar and "mythic" tone.
 *
 * @param {string} text - Raw text to refine
 * @param {string} [apiKey] - Optional explicit API Key, falls back to stored key
 * @param {object} [options] - Optional call options (e.g. maxRetries)
 * @returns {Promise<string|null>}
 */
export async function refineMythicText(text, apiKey, options = {}) {
  if (!text || text.trim().length < 20) return null;
  const key = apiKey || getStoredApiKey();
  if (!key) return null;

  log.info('Requesting mythic text refinement...');
  return _callGemini(
    `Rewrite the following paragraph to be more epic, mythic, and elevated in tone while fixing grammar. Keep it roughly the same length. Return ONLY the refined text:\n\n"${cleanUserText(text)}"`,
    key,
    options
  );
}

/**
 * Generates a narrative continuation for a tale chapter draft.
 *
 * @param {string} prompt - Existing story draft text
 * @param {string} [apiKey] - Optional explicit API Key, falls back to stored key
 * @param {object} [options] - Optional call options (e.g. maxRetries)
 * @returns {Promise<string|null>}
 */
export async function generateTaleContinuation(prompt, apiKey, options = {}) {
  if (!prompt || prompt.trim().length < 20) return null;
  const key = apiKey || getStoredApiKey();
  if (!key) return null;

  log.info('Requesting mythic tale continuation...');
  return _callGemini(
    `You are a master chronicler of ancient folklore and mythic sagas. Seamlessly continue the following narrative, matching its tone, voice, and atmosphere. Write the next logical passage (roughly 100-250 words). Return ONLY the continuation text with no meta-commentary, markdown headings, or introductory phrases:\n\n"${cleanUserText(prompt, { max: MAX_CONTINUATION_CHARS, keep: 'end' })}"`,
    key,
    options
  );
}

/**
 * Suggests a folklore-inspired pen name from a short author bio.
 * Shares the single Gemini client above so retries, timeouts and key handling
 * are identical everywhere.
 *
 * @param {string} bio - Author biography
 * @param {string} [apiKey] - Optional explicit API Key, falls back to stored key
 * @param {object} [options] - Optional call options (e.g. maxRetries)
 * @returns {Promise<string|null>}
 */
export async function suggestPenName(bio, apiKey, options = {}) {
  if (!bio || !bio.trim()) return null;
  const key = apiKey || getStoredApiKey();
  if (!key) return null;

  log.info('Requesting pen-name suggestion...');
  return _callGemini(
    `Based on this user bio: "${cleanUserText(bio)}", suggest ONE unique, mythic, or folklore-inspired name for a storyteller/chronicler. Return ONLY the name, no punctuation or explanation.`,
    key,
    options
  );
}

/**
 * Prepares USER-SUPPLIED text for inclusion in a prompt.
 *
 * Strips control characters but KEEPS line breaks and tabs, because paragraph
 * structure is part of what the model is asked to refine or continue. It is
 * applied to the user's text only, never to the assembled prompt: sanitising the
 * whole prompt used to delete every newline and cut the END off a long draft,
 * which is exactly the part a continuation has to follow.
 *
 * This is hygiene, not a defence against prompt injection; the text is the
 * author's own and only ever goes to their own Gemini key.
 *
 * @param {unknown} input
 * @param {{ max?: number, keep?: 'start' | 'end' }} [opts] `keep: 'end'` retains the tail when the text is too long.
 * @returns {string}
 */
export function cleanUserText(input, { max = MAX_INPUT_CHARS, keep = 'start' } = {}) {
  if (!input) return '';
  const cleaned = String(input)
    .replace(/\r\n?/g, '\n')
    // eslint-disable-next-line no-control-regex
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (cleaned.length <= max) return cleaned;
  return keep === 'end' ? cleaned.slice(-max) : cleaned.slice(0, max);
}

/**
 * Internal Gemini implementation with retries and safety.
 */
async function _callGemini(text, apiKey, { maxRetries = 3 } = {}) {
  let attempt = 0;

  while (attempt <= maxRetries) {
    try {
      log.debug('Calling Gemini API', { model: GEMINI_MODEL, attempt });
      // The key travels in a header, not the query string, so it never lands in
      // URLs that browsers, proxies and error reports routinely record.
      const res = await fetch(GEMINI_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        body: JSON.stringify({
          contents: [{ parts: [{ text }] }],
          safetySettings: [
            { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
            { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
          ],
        }),
      });

      if (res.ok) {
        const json = await res.json();
        const raw = json.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
        const result = raw.trim() || null;

        if (result) {
          log.info('Gemini response received and parsed successfully');
        } else {
          log.warn('Gemini returned an empty or invalid response');
        }

        return result;
      }

      log.warn('Gemini request failed', {
        status: res.status,
        statusText: res.statusText,
        attempt,
      });

      // Retry on 429 (Rate Limit) or 5xx (Server Error)
      if (res.status === 429 || (res.status >= 500 && res.status < 600)) {
        attempt++;
        if (attempt <= maxRetries) {
          const delay = Math.pow(2, attempt) * 1000;
          log.info(`Retrying in ${delay}ms... (Attempt ${attempt}/${maxRetries})`);
          await new Promise((r) => setTimeout(r, delay));
          continue;
        }
      }

      return null;
    } catch (err) {
      log.error('AI Request error', err);
      attempt++;
      if (attempt <= maxRetries) {
        const delay = Math.pow(2, attempt) * 1000;
        await new Promise((r) => setTimeout(r, delay));
        continue;
      }
      return null;
    }
  }

  return null;
}
