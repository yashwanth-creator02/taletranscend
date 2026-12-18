// src/services/admin.service.js
// Administration service for reviewing and executing chronicle deletion petitions,
// archive maintenance, and enforcing the TaleTranscend Chronicle Preservation Policy.

import {
  auth,
  db,
  getDocs,
  updateDoc,
  deleteDoc,
  writeBatch,
  query,
  orderBy,
  where,
  serverTimestamp,
  refs,
} from '@fb/index.js';
import { safeAsync, createLogger } from '@/utils';
import { createNotificationForUser } from './notification.service.js';

const log = createLogger('AdminService');

const DELETE_BATCH_LIMIT = 450;

async function _deleteCollectionDocs(colRef) {
  const snap = await getDocs(colRef);
  const docs = snap.docs;
  for (let i = 0; i < docs.length; i += DELETE_BATCH_LIMIT) {
    const batch = writeBatch(db);
    docs.slice(i, i + DELETE_BATCH_LIMIT).forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
}

/**
 * Dissolves a tale together with every subcollection it owns, children before
 * the tale document itself so nothing is orphaned. Failures propagate: the
 * caller must not mark the petition approved when the dissolution is partial.
 *
 * @param {string} taleId
 */
export async function deleteTaleTree(taleId) {
  const commentsSnap = await getDocs(refs.comments(taleId));
  for (const c of commentsSnap.docs) {
    const repliesSnap = await getDocs(refs.commentReplies(taleId, c.id));
    for (const r of repliesSnap.docs) {
      await _deleteCollectionDocs(refs.commentReplyLikes(taleId, c.id, r.id));
    }
    await _deleteCollectionDocs(refs.commentReplies(taleId, c.id));
    await _deleteCollectionDocs(refs.commentLikes(taleId, c.id));
  }
  await _deleteCollectionDocs(refs.comments(taleId));
  await _deleteCollectionDocs(refs.chapters(taleId));
  await _deleteCollectionDocs(refs.taleReactions(taleId));
  await _deleteCollectionDocs(refs.taleVersions(taleId));
  await deleteDoc(refs.tale(taleId));
}

/**
 * Checks whether the currently authenticated user possesses administrator or moderator privileges.
 *
 * Authority comes ONLY from custom claims. This must stay in lockstep with
 * `isAdmin()` in firestore.rules, which reads `request.auth.token.admin` /
 * `request.auth.token.moderator` and nothing else.
 *
 * The `users/{uid}.role` field is deliberately NOT consulted here: it is
 * client-writable, so trusting it would let a user grant themselves the admin
 * UI while every Firestore write is still rejected — a confusing half-state
 * that also masked a real permission bug. Use the `setModeratorClaim` callable
 * to grant claims.
 *
 * @param {import('firebase/auth').User} [user]
 * @returns {Promise<boolean>}
 */
export async function isCurrentUserAdmin(user = auth.currentUser) {
  if (!user) return false;
  try {
    const tokenResult = await user.getIdTokenResult?.();
    return Boolean(tokenResult?.claims?.admin || tokenResult?.claims?.moderator);
  } catch (err) {
    log.warn('Failed to verify admin status:', err);
    return false;
  }
}

/**
 * Retrieves all chronicle deletion petitions submitted by authors.
 *
 * @param {string} [statusFilter='pending'] 'pending' | 'approved' | 'rejected' | 'all'
 * @returns {Promise<Array<object>>}
 */
export async function getTaleDeletionRequests(statusFilter = 'pending') {
  return safeAsync(
    (async () => {
      let q;
      if (statusFilter && statusFilter !== 'all') {
        q = query(
          refs.deletionRequests(),
          where('status', '==', statusFilter),
          orderBy('createdAt', 'desc')
        );
      } else {
        q = query(refs.deletionRequests(), orderBy('createdAt', 'desc'));
      }
      const snap = await getDocs(q);
      return snap.docs.map((d) => ({
        id: d.id,
        ...d.data(),
      }));
    })(),
    {
      fallback: [],
      logContext: 'services.admin.getTaleDeletionRequests',
    }
  );
}

/**
 * Approves a tale deletion request, dissolving the chronicle from the archive
 * and updating the petition status to 'approved'.
 * Under TaleTranscend rules, only admins can delete public tales.
 *
 * @param {{
 *   requestId: string,
 *   taleId: string,
 *   adminUid?: string,
 *   adminNotes?: string,
 *   userId?: string
 * }} params
 * @returns {Promise<{ success: boolean }>}
 */
export async function approveTaleDeletionRequest({
  requestId,
  taleId,
  adminUid = '',
  adminNotes = '',
  userId = '',
}) {
  if (!requestId || !taleId) {
    throw new Error('Request ID and Tale ID are required to process deletion approval.');
  }

  log.info('Admin approving chronicle deletion request...', { requestId, taleId, adminUid });

  // 1. Delete the tale document and every subcollection it owns. Not wrapped
  // in safeAsync: a failed delete must abort before the petition is marked
  // approved or the author is told the chronicle was dissolved.
  await deleteTaleTree(taleId);

  // 2. Update the deletion petition status
  const reviewer = adminUid || auth.currentUser?.uid || 'admin';
  await updateDoc(refs.deletionRequest(requestId), {
    status: 'approved',
    reviewedBy: reviewer,
    reviewedAt: serverTimestamp(),
    adminNotes: adminNotes.trim(),
  });

  // 3. Dispatch notification to the author if userId is known
  if (userId) {
    await createNotificationForUser(userId, {
      type: 'system',
      title: 'Chronicle Removal Approved',
      message: `Your petition to remove chronicle ${taleId} has been approved by archive administration.`,
      link: 'profile.html',
    });
  }

  log.info('Chronicle deletion request approved and tale dissolved.', { requestId, taleId });
  return { success: true };
}

/**
 * Rejects a tale deletion request, keeping the chronicle immortalized in the archive
 * and notifying the author of the administration's decision.
 *
 * @param {{
 *   requestId: string,
 *   adminUid?: string,
 *   reason?: string,
 *   userId?: string,
 *   taleId?: string
 * }} params
 * @returns {Promise<{ success: boolean }>}
 */
export async function rejectTaleDeletionRequest({
  requestId,
  adminUid = '',
  reason = 'Preserved under TaleTranscend Chronicle Preservation Policy',
  userId = '',
  taleId = '',
}) {
  if (!requestId) {
    throw new Error('Request ID is required to reject deletion.');
  }

  log.info('Admin rejecting chronicle deletion request...', { requestId, adminUid });

  const reviewer = adminUid || auth.currentUser?.uid || 'admin';
  await safeAsync(
    updateDoc(refs.deletionRequest(requestId), {
      status: 'rejected',
      reviewedBy: reviewer,
      reviewedAt: serverTimestamp(),
      rejectionReason: reason.trim(),
    }),
    {
      logContext: 'services.admin.rejectTaleDeletionRequest.updateRequest',
    }
  );

  if (userId) {
    await createNotificationForUser(userId, {
      type: 'system',
      title: 'Chronicle Retention Notice',
      message: `Your petition to remove chronicle ${taleId || ''} was declined. The story remains preserved in the archive. Reason: ${reason}`,
      link: 'profile.html',
    });
  }

  log.info('Chronicle deletion request rejected.', { requestId });
  return { success: true };
}

/**
 * Directly removes a tale by administrative decree (e.g., copyright violation, terms breach).
 *
 * @param {{ taleId: string, adminUid?: string, reason?: string }} params
 * @returns {Promise<{ success: boolean }>}
 */
export async function adminDeleteTale({ taleId, adminUid = '', reason = '' }) {
  if (!taleId) throw new Error('Tale ID is required for administrative deletion.');

  log.warn('Administrative deletion of chronicle executed', { taleId, adminUid, reason });
  await deleteTaleTree(taleId);
  return { success: true };
}
