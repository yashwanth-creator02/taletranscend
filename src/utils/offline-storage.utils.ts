// src/utils/offline-storage.utils.ts
// Offline cache is scoped per user: a shared browser must never show one
// account's shelf or saved tales to another.
import { openDB, IDBPDatabase } from 'idb';

const DB_NAME = 'taletranscend-offline';
const DB_VERSION = 2;

export interface OfflineTale {
  id: string;
  title: string;
  authorName: string;
  coverUrl: string;
  synopsis: string;
  chapters: any[];
  lastReadAt: number;
}

export interface OfflineBookmark {
  userId: string;
  taleId: string;
  taleTitle: string;
  coverUrl: string;
  authorName: string;
  chapterCount: number;
  era: string;
  bookmarkedAt: number;
}

let _db: Promise<IDBPDatabase> | null = null;

/**
 * Initialises and returns the IndexedDB instance.
 */
async function getDB() {
  if (_db) return _db;

  _db = openDB(DB_NAME, DB_VERSION, {
    upgrade(db, oldVersion) {
      // Store full tale content for the reader
      if (!db.objectStoreNames.contains('reader')) {
        db.createObjectStore('reader', { keyPath: 'id' });
      }
      // v1 keyed the shelf by taleId alone, which shared bookmarks between
      // accounts on the same browser; v2 keys by [userId, taleId].
      if (oldVersion < 2 && db.objectStoreNames.contains('shelf')) {
        db.deleteObjectStore('shelf');
      }
      if (!db.objectStoreNames.contains('shelf')) {
        db.createObjectStore('shelf', { keyPath: ['userId', 'taleId'] });
      }
    },
  });

  return _db;
}

function userRange(userId: string): IDBKeyRange {
  return IDBKeyRange.bound([userId, ''], [userId, '\uffff']);
}

/* ─────────────────────────────────────────────
   Reader (Tales)
   ───────────────────────────────────────────── */

/**
 * Saves a full tale (with metadata and chapters) for offline reading.
 */
export async function saveTaleOffline(tale: OfflineTale): Promise<void> {
  const db = await getDB();
  await db.put('reader', tale);
}

/**
 * Retrieves a tale from local storage.
 */
export async function getTaleOffline(taleId: string): Promise<OfflineTale | undefined> {
  const db = await getDB();
  return db.get('reader', taleId);
}

/**
 * Removes a tale from local storage.
 */
export async function removeTaleOffline(taleId: string): Promise<void> {
  const db = await getDB();
  await db.delete('reader', taleId);
}

/* ─────────────────────────────────────────────
   Shelf (Bookmarks)
   ───────────────────────────────────────────── */

/**
 * Saves a bookmark for offline viewing on the shelf.
 */
export async function saveBookmarkOffline(bookmark: OfflineBookmark): Promise<void> {
  const db = await getDB();
  await db.put('shelf', bookmark);
}

/**
 * Retrieves all offline bookmarks for one user.
 */
export async function getBookmarksOffline(userId: string): Promise<OfflineBookmark[]> {
  const db = await getDB();
  if (!userId) return [];
  return db.getAll('shelf', userRange(userId));
}

/**
 * Replaces a user's offline bookmarks with the given set (sync).
 */
export async function syncBookmarksOffline(
  userId: string,
  bookmarks: OfflineBookmark[]
): Promise<void> {
  const db = await getDB();
  const tx = db.transaction('shelf', 'readwrite');
  await tx.store.delete(userRange(userId));
  for (const b of bookmarks) {
    await tx.store.put({ ...b, userId });
  }
  await tx.done;
}

/**
 * Removes a bookmark from offline storage.
 */
export async function removeBookmarkOffline(userId: string, taleId: string): Promise<void> {
  const db = await getDB();
  await db.delete('shelf', [userId, taleId]);
}
