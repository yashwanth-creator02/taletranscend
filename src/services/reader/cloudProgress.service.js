// src/services/reader/cloudProgress.service.js
// Handles syncing and retrieving reader progress from Firestore.
// Chapter progress is stored in a subcollection for efficient per-chapter reads.
// All written objects conform to the ChapterProgress schema from progress.schema.js.

import { db, setDoc, getDoc, serverTimestamp, getDocs, runTransaction, refs } from '@fb/index.js';
import { createChapterProgress, createTaleProgress } from '@state/index.js';
import { PROGRESS_SYNC_DELAY_MS } from '@config/app.config.js';
import { safeCall, createLogger } from '@/utils';

const log = createLogger('CloudProgressService');
log.debug('Module initialized');

/* ─────────────────────────────────────────────
   Sync
   ───────────────────────────────────────────── */

/**
 * Syncs a user's chapter scroll progress and optional character offset to Firestore.
 * Also updates the tale-level progress document with lastReadAt and totalReadTimeMs.
 *
 * @param {Object} params
 * @param {string} params.userId
 * @param {string} params.taleId
 * @param {number} params.chapterIndex
 * @param {number} params.scrollPercent
 * @param {number} [params.lastCharacterOffset]
 * @param {number} [params.totalReadTimeMs]
 * @param {boolean} [params.allowBackward=false] - Explicit resets (mark unread)
 *   pass true; ordinary scroll syncs never move progress backward.
 */
export async function syncChapterProgressToCloud({
  userId,
  taleId,
  chapterIndex,
  scrollPercent,
  lastCharacterOffset = 0,
  totalReadTimeMs,
  allowBackward = false,
}) {
  if (!userId || !taleId || typeof chapterIndex !== 'number') return;
  if (!navigator.onLine) {
    log.debug('Offline: skipping cloud sync');
    return;
  }

  log.info('Syncing progress to cloud', { taleId, chapterIndex, scrollPercent });

  // Update tale-level progress with lastReadAt and optional totalReadTimeMs
  const taleUpdate = { lastReadAt: serverTimestamp() };
  if (typeof totalReadTimeMs === 'number') {
    taleUpdate.totalReadTimeMs = totalReadTimeMs;
  }

  return safeCall(
    Promise.all([
      // Monotonic: a stale tab reporting an older scroll position must not
      // roll back progress another device already advanced.
      runTransaction(db, async (tx) => {
        const chapterRef = refs.progressChapter(userId, taleId, chapterIndex);
        const snap = await tx.get(chapterRef);
        const previous = snap.exists() ? (snap.data().scrollPercent ?? 0) : null;
        if (!allowBackward && previous !== null && scrollPercent < previous) {
          log.debug('Skipping older progress', { taleId, chapterIndex, previous, scrollPercent });
          return;
        }
        tx.set(
          chapterRef,
          {
            scrollPercent,
            lastCharacterOffset,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      }),
      setDoc(refs.progress(userId, taleId), taleUpdate, { merge: true }),
    ]),
    undefined,
    'Failed to sync reading progress.',
    true // silent
  ).then(() => {
    log.debug('Cloud sync complete', { taleId, chapterIndex });
  });
}

/* ─────────────────────────────────────────────
   Retrieve
   ───────────────────────────────────────────── */

/**
 * Retrieves a user's full progress for a tale from Firestore.
 * Fetches both the tale-level document and the chapters subcollection.
 * Normalizes both through schema factories.
 *
 * @param {Object} params
 * @param {string} params.userId
 * @param {string} params.taleId
 * @returns {Promise<import('@state/schemas/progress.schema.js').TaleProgress|null>}
 */
export async function getCloudProgress({ userId, taleId }) {
  if (!userId || !taleId) return null;

  log.debug('Retrieving cloud progress', { userId, taleId });
  return safeCall(
    (async () => {
      const snap = await getDoc(refs.progress(userId, taleId));
      if (!snap.exists()) {
        log.info('No cloud progress found', { userId, taleId });
        return null;
      }

      const chaptersSnap = await getDocs(refs.progressChapters(userId, taleId));
      log.info(`Found ${chaptersSnap.docs.length} chapters with cloud progress`);

      // Build chapters map normalized through createChapterProgress
      const chapters = {};
      chaptersSnap.forEach((d) => {
        // Signature is createChapterProgress(taleId, chapterIndex, data).
        // Passing only d.data() left taleId undefined and chapterIndex missing.
        chapters[d.id] = createChapterProgress(taleId, Number(d.id), d.data());
      });

      // Signature is createTaleProgress(userId, taleId, data).
      return createTaleProgress(userId, taleId, { ...snap.data(), chapters });
    })(),
    null,
    'Failed to load reading progress.',
    true // silent - let local progress be the fallback without annoying the user
  );
}

/* ─────────────────────────────────────────────
   Debounced Sync
   ───────────────────────────────────────────── */

// Tracks pending sync timers keyed by userId:taleId:chapterIndex
const _timers = new Map();

/**
 * Schedules a debounced cloud sync for chapter progress.
 * Resets the timer on every call so only one write fires after the user stops scrolling.
 * Delay is controlled by PROGRESS_SYNC_DELAY_MS in app.config.js.
 *
 * @param {Object} payload - Same shape as syncChapterProgressToCloud params
 */
export function scheduleProgressSync(payload) {
  const { userId, taleId, chapterIndex } = payload;
  if (!userId || !taleId || typeof chapterIndex !== 'number') return;

  const key = `${userId}:${taleId}:${chapterIndex}`;
  clearTimeout(_timers.get(key));
  _timers.set(
    key,
    setTimeout(
      () =>
        syncChapterProgressToCloud(payload).catch((err) => log.warn('Debounced sync failed', err)),
      PROGRESS_SYNC_DELAY_MS
    )
  );
}

/**
 * Syncs marking a single chapter read to the cloud.
 */
export async function syncMarkChapterRead({ userId, taleId, chapterIndex }) {
  return syncChapterProgressToCloud({
    userId,
    taleId,
    chapterIndex,
    scrollPercent: 100,
  });
}

/**
 * Syncs marking a single chapter unread to the cloud.
 */
export async function syncMarkChapterUnread({ userId, taleId, chapterIndex }) {
  return syncChapterProgressToCloud({
    userId,
    taleId,
    chapterIndex,
    scrollPercent: 0,
    allowBackward: true,
  });
}

/**
 * Syncs marking all chapters in a tale as read to the cloud.
 */
export async function syncMarkAllChaptersRead({ userId, taleId, chapterCount }) {
  if (!userId || !taleId || !chapterCount || !navigator.onLine) return;
  const promises = [];
  for (let i = 0; i < chapterCount; i++) {
    promises.push(
      syncChapterProgressToCloud({
        userId,
        taleId,
        chapterIndex: i,
        scrollPercent: 100,
      })
    );
  }
  promises.push(
    setDoc(
      refs.progress(userId, taleId),
      {
        status: 'finished',
        finishedAt: serverTimestamp(),
        lastReadAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    )
  );
  return Promise.all(promises);
}

/**
 * Syncs marking all chapters in a tale as unread to the cloud.
 */
export async function syncMarkAllChaptersUnread({ userId, taleId, chapterCount }) {
  if (!userId || !taleId || !chapterCount || !navigator.onLine) return;
  const promises = [];
  for (let i = 0; i < chapterCount; i++) {
    promises.push(
      syncChapterProgressToCloud({
        userId,
        taleId,
        chapterIndex: i,
        scrollPercent: 0,
        allowBackward: true,
      })
    );
  }
  promises.push(
    setDoc(
      refs.progress(userId, taleId),
      {
        status: 'in_progress',
        finishedAt: null,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    )
  );
  return Promise.all(promises);
}
