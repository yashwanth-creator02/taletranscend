// src/services/tale/getTales.js
// Fetches community tales from Firestore.
// Used by the library and home pages to populate tale listings.

import {
  getDocs,
  query,
  where,
  orderBy,
  limit,
  startAfter,
  refs,
  getCountFromServer,
} from '@fb/index.js';
import { createTale } from '@state/index.js';
import { safeAsync, createLogger } from '@/utils';
import { cacheService } from '../cache.service.js';

const log = createLogger('GetTalesService');

// Cursor memory per page size ({ total, cursors: page -> lastDoc }). Lets
// sequential Next/Prev browsing fetch only the page it shows instead of
// re-reading every earlier page to reconstruct a startAfter cursor.
const _pageCursorsBySize = new Map();

/** Clears cached page cursors (exported for tests). */
export function clearTalePageCursorCache() {
  _pageCursorsBySize.clear();
}

/**
 * Retrieves published tales from Firestore.
 * Defaults to status='published' so draft/pending content is never leaked.
 * All returned objects are normalized via createTale.
 *
 * @param {Object} [options]
 * @param {string}   [options.status='published']   - Tale status filter
 * @param {number}   [options.count=50]             - Max results to fetch
 * @param {any}      [options.after=null]            - Firestore cursor for pagination (lastVisible snap)
 * @returns {Promise<import('@state/schemas/tale.schema.js').Tale[]>}
 */
export async function getTales({
  status = 'published',
  count = 50,
  after = null,
  onBackgroundUpdate = null,
} = {}) {
  log.debug('Fetching tales', { status, count, afterId: after?.id });

  const fetcher = async () => {
    let q = query(
      refs.tales(),
      where('status', '==', status),
      orderBy('publishedAt', 'desc'),
      limit(count)
    );

    if (after) {
      q = query(
        refs.tales(),
        where('status', '==', status),
        orderBy('publishedAt', 'desc'),
        startAfter(after),
        limit(count)
      );
    }

    const snap = await safeAsync(getDocs(q), {
      fallback: { empty: true, docs: [] },
      logContext: 'services.tale.getTales',
    });

    if (snap.empty) return [];

    return snap.docs.map((d) => createTale(d.id, d.data()));
  };

  if (!after) {
    return cacheService.fetchWithCache(`tales:list:${status}:${count}`, fetcher, {
      ttl: 5 * 60 * 1000,
      pageUrl: typeof window !== 'undefined' ? window.location.href : null,
      onBackgroundUpdate,
    });
  }

  return fetcher();
}

/**
 * Fetches a paginated batch of published tales.
 * Returns both the normalized tales and the last document snapshot
 * so the caller can request the next page via startAfter.
 *
 * @param {Object} [options]
 * @param {number} [options.count=20] - Page size
 * @param {import('firebase/firestore').DocumentSnapshot|null} [options.after=null] - Cursor
 * @returns {Promise<{tales: import('@state/schemas/tale.schema.js').Tale[], lastDoc: import('firebase/firestore').DocumentSnapshot|null}>}
 */
export async function getTalesPage({ count = 20, after = null } = {}) {
  let q = query(
    refs.tales(),
    where('status', '==', 'published'),
    orderBy('publishedAt', 'desc'),
    limit(count)
  );

  if (after) {
    q = query(
      refs.tales(),
      where('status', '==', 'published'),
      orderBy('publishedAt', 'desc'),
      startAfter(after),
      limit(count)
    );
  }

  const snap = await safeAsync(getDocs(q), {
    fallback: { empty: true, docs: [] },
    logContext: 'services.tale.getTalesPage',
  });

  if (snap.empty) return { tales: [], lastDoc: null };

  return {
    tales: snap.docs.map((d) => createTale(d.id, d.data())),
    lastDoc: snap.docs[snap.docs.length - 1],
  };
}

/**
 * Fetches a specific page of published tales with total count.
 * Uses page number instead of cursor for bidirectional navigation.
 *
 * @param {Object} options
 * @param {number} [options.page=1] - 1-based page number
 * @param {number} [options.perPage=8] - Items per page
 * @returns {Promise<{tales: Tale[], total: number, hasMore: boolean}>}
 */
export async function getTalesPageNumbered({
  page = 1,
  perPage = 8,
  onBackgroundUpdate = null,
} = {}) {
  return cacheService.fetchWithCache(
    `tales:page:${page}:${perPage}`,
    async () => {
      // Get total count first
      const countQuery = query(refs.tales(), where('status', '==', 'published'));
      const countSnap = await safeAsync(getCountFromServer(countQuery), {
        fallback: { data: () => ({ count: 0 }) },
        logContext: 'services.tale.getTalesPageNumbered.count',
      });
      const total = countSnap.data().count;

      // Build page query
      let q = query(
        refs.tales(),
        where('status', '==', 'published'),
        orderBy('publishedAt', 'desc'),
        limit(perPage)
      );

      const cursorCache = _pageCursorsBySize.get(perPage);
      const reusable = page > 1 && cursorCache?.total === total;
      let cursor = reusable ? cursorCache.cursors.get(page - 1) : null;

      // If not first page and no cached cursor for it, locate it once and
      // remember it for the next sequential page request.
      if (page > 1 && !cursor) {
        const prevQ = query(
          refs.tales(),
          where('status', '==', 'published'),
          orderBy('publishedAt', 'desc'),
          limit((page - 1) * perPage)
        );
        const prevSnap = await safeAsync(getDocs(prevQ), {
          fallback: { docs: [] },
          logContext: 'services.tale.getTalesPageNumbered.cursor',
        });
        const lastDoc = prevSnap.docs[prevSnap.docs.length - 1];
        if (lastDoc) {
          cursor = lastDoc;
          const entry = reusable ? cursorCache : { total, cursors: new Map() };
          _pageCursorsBySize.set(perPage, entry);
          entry.cursors.set(page - 1, lastDoc);
        }
      }

      if (page === 1) {
        // Fresh listing: drop cursors from the previous total/order so
        // sequential browsing only ever pays for its own page.
        _pageCursorsBySize.set(perPage, { total, cursors: new Map() });
      }

      if (cursor) {
        q = query(
          refs.tales(),
          where('status', '==', 'published'),
          orderBy('publishedAt', 'desc'),
          startAfter(cursor),
          limit(perPage)
        );
      }

      const snap = await safeAsync(getDocs(q), {
        fallback: { empty: true, docs: [] },
        logContext: 'services.tale.getTalesPageNumbered.data',
      });
      const tales = snap.docs.map((d) => createTale(d.id, d.data()));

      const lastDoc = snap.docs[snap.docs.length - 1];
      if (lastDoc) {
        const entry = _pageCursorsBySize.get(perPage);
        if (entry && entry.total === total) entry.cursors.set(page, lastDoc);
      }

      return {
        tales,
        total,
        hasMore: page * perPage < total,
      };
    },
    {
      ttl: 5 * 60 * 1000,
      pageUrl: typeof window !== 'undefined' ? window.location.href : null,
      onBackgroundUpdate,
    }
  );
}

/**
 * Fetches all tales by a specific author regardless of status.
 * Used by the profile page to show a writer's full portfolio.
 *
 * @param {string} authorId
 * @returns {Promise<import('@state/schemas/tale.schema.js').Tale[]>}
 */
export async function getTalesByAuthor(authorId) {
  if (!authorId) return [];

  return cacheService.fetchWithCache(
    `tales:author:${authorId}`,
    async () => {
      const q = query(refs.tales(), where('authorId', '==', authorId));
      const snap = await safeAsync(getDocs(q), {
        fallback: { empty: true, docs: [] },
        logContext: 'services.tale.getTalesByAuthor',
      });

      if (snap.empty) return [];

      return snap.docs.map((d) => createTale(d.id, d.data()));
    },
    { ttl: 5 * 60 * 1000 }
  );
}
