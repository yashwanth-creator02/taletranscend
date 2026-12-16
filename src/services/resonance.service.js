// src/services/resonance.service.js
// Manages tale reactions (Soul Resonance) stored in Firestore.
// Reactions live at tales/{taleId}/reactions/{userId} per the finalized schema.
// reactionCount on the tale document is owned by THIS module: it is incremented
// in the same gesture as the reaction write. onReactionWrite is an intentional
// no-op — see docs/decisions/0006-reaction-count-ownership.md.

import { auth, db, getDoc, serverTimestamp, runTransaction, refs } from '@fb/index.js';
import { safeCall, guardOffline, createLogger, checkRateLimit } from '@/utils';

const log = createLogger('ResonanceService');
export const RESONANCE_COOLDOWN_MS = 2000; // 2s

/**
 * Toggles a user's Soul Resonance (reaction) on a tale.
 * Creates or deletes the reaction document and optimistically updates
 * the tale's reactionCount via increment.
 *
 * @param {string} taleId
 * @returns {Promise<{ active: boolean, count: number, status?: string }>}
 */
export async function toggleResonance(taleId) {
  const user = auth.currentUser;
  if (!user) throw new Error('Authentication required');

  if (guardOffline()) return { status: 'error' };

  if (!checkRateLimit(`resonance:${user.uid}:${taleId}`, RESONANCE_COOLDOWN_MS)) {
    const { showToast } = await import('@ui/components/toast.js');
    showToast('The weave needs time to stabilize.', 'warning');
    return { status: 'rate-limited' };
  }

  log.log('Toggling resonance', { userId: user.uid, taleId });
  return safeCall(
    (async () => {
      const reactionRef = refs.taleReaction(taleId, user.uid);
      const taleRef = refs.tale(taleId);

      // One transaction: the reaction doc and the tale's reactionCount move
      // together, so a failure can never leave them out of sync, and concurrent
      // toggles cannot lose each other's increments.
      const result = await runTransaction(db, async (tx) => {
        const reactionSnap = await tx.get(reactionRef);
        const taleSnap = await tx.get(taleRef);
        if (!taleSnap.exists()) throw new Error('Tale not found');

        const current = taleSnap.data()?.reactionCount ?? 0;
        const wasActive = reactionSnap.exists();

        if (wasActive) {
          const next = Math.max(0, current - 1);
          tx.delete(reactionRef);
          tx.update(taleRef, { reactionCount: next });
          return { active: false, count: next };
        }

        tx.set(reactionRef, {
          userId: user.uid,
          taleId,
          type: 'like',
          createdAt: serverTimestamp(),
          reactedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        tx.update(taleRef, { reactionCount: current + 1 });
        return { active: true, count: current + 1 };
      });

      return result;
    })(),
    { status: 'error' },
    'Failed to update resonance.'
  );
}

/**
 * Checks whether the current user has reacted to a tale.
 *
 * @param {string} taleId
 * @param {string} [userId]
 * @returns {Promise<boolean>}
 */
export async function getResonanceStatus(taleId, userId = null) {
  const uid = userId || auth.currentUser?.uid;
  if (!uid || uid === 'anonymous') return false;

  return safeCall(
    (async () => {
      const snap = await getDoc(refs.taleReaction(taleId, uid));
      return snap.exists();
    })(),
    false,
    'Failed to check resonance status.',
    true // silent
  );
}

/**
 * Gets the current resonance (reaction) count for a tale.
 *
 * @param {string} taleId
 * @returns {Promise<number>}
 */
export async function getResonanceCount(taleId) {
  if (!taleId) return 0;

  return safeCall(
    (async () => {
      const snap = await getDoc(refs.tale(taleId));
      return snap.data()?.reactionCount ?? 0;
    })(),
    0,
    'Failed to check resonance count.',
    true // silent
  );
}
