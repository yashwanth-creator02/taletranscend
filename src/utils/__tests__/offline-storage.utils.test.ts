// src/utils/__tests__/offline-storage.utils.test.ts
import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  saveTaleOffline,
  getTaleOffline,
  removeTaleOffline,
  saveBookmarkOffline,
  getBookmarksOffline,
  syncBookmarksOffline,
} from '../offline-storage.utils.ts';

// The real browser provides this global; jsdom does not.
vi.stubGlobal('IDBKeyRange', {
  bound: (lower: unknown, upper: unknown) => ({ lower, upper, __range: true }),
});

// Mock idb with the composite [userId, taleId] shelf key and range deletes
// the real store uses.
vi.mock('idb', () => {
  const stores = new Map<string, Map<string, unknown>>();
  const storeOf = (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map());
    return stores.get(name)!;
  };
  const keyOf = (name: string, key: unknown) =>
    name === 'shelf' && Array.isArray(key) ? JSON.stringify(key) : String(key);
  const inRange = (key: string, range: { lower: unknown; upper: unknown }) => {
    const low = JSON.stringify(range.lower);
    const high = JSON.stringify(range.upper);
    return key >= low && key <= high;
  };

  const db = {
    put: vi.fn((name: string, val: any) => {
      storeOf(name).set(
        name === 'shelf' ? JSON.stringify([val.userId, val.taleId]) : String(val.id),
        val
      );
      return Promise.resolve();
    }),
    get: vi.fn((name: string, key: unknown) =>
      Promise.resolve(storeOf(name).get(keyOf(name, key)))
    ),
    delete: vi.fn((name: string, key: any) => {
      const store = storeOf(name);
      if (key?.__range) {
        for (const k of [...store.keys()]) if (inRange(k, key)) store.delete(k);
      } else {
        store.delete(keyOf(name, key));
      }
      return Promise.resolve();
    }),
    getAll: vi.fn((name: string, range?: any) => {
      const values = [...storeOf(name).entries()]
        .filter(([k]) => !range?.__range || inRange(k, range))
        .map(([, v]) => v);
      return Promise.resolve(values);
    }),
    transaction: vi.fn((name: string) => ({
      store: {
        delete: (range: any) => {
          const store = storeOf(name);
          for (const k of [...store.keys()]) if (inRange(k, range)) store.delete(k);
        },
        put: (val: any) => {
          storeOf(name).set(JSON.stringify([val.userId, val.taleId]), val);
        },
      },
      done: Promise.resolve(),
    })),
  };
  return { openDB: vi.fn(() => Promise.resolve(db)) };
});

describe('OfflineStorage Utils', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('saves and retrieves a tale', async () => {
    const tale = {
      id: 't1',
      title: 'Tale 1',
      chapters: [],
      lastReadAt: 123,
      authorName: '',
      coverUrl: '',
      synopsis: '',
    };
    await saveTaleOffline(tale);
    const retrieved = await getTaleOffline('t1');
    expect(retrieved).toEqual(tale);
  });

  it('removes a tale', async () => {
    const tale = {
      id: 't2',
      title: 'Tale 2',
      chapters: [],
      lastReadAt: 123,
      authorName: '',
      coverUrl: '',
      synopsis: '',
    };
    await saveTaleOffline(tale);
    await removeTaleOffline('t2');
    const retrieved = await getTaleOffline('t2');
    expect(retrieved).toBeUndefined();
  });

  it('saves and retrieves bookmarks for one user only', async () => {
    const mine = {
      userId: 'u1',
      taleId: 'b1',
      taleTitle: 'B1',
      authorName: '',
      coverUrl: '',
      chapterCount: 0,
      era: '',
      bookmarkedAt: 123,
    };
    const theirs = { ...mine, userId: 'u2', taleId: 'b2' };
    await saveBookmarkOffline(mine);
    await saveBookmarkOffline(theirs);
    const bookmarks = await getBookmarksOffline('u1');
    expect(bookmarks).toEqual([mine]);
  });

  it('syncs bookmarks without touching another user', async () => {
    const b1 = {
      userId: 'u1',
      taleId: 'sync1',
      taleTitle: 'S1',
      authorName: '',
      coverUrl: '',
      chapterCount: 0,
      era: '',
      bookmarkedAt: 1,
    };
    const b2 = { ...b1, taleId: 'sync2', taleTitle: 'S2', bookmarkedAt: 2 };
    const other = { ...b1, userId: 'u3', taleId: 'sync3' };
    await saveBookmarkOffline(other);

    await syncBookmarksOffline('u1', [b1, b2]);

    const bookmarks = await getBookmarksOffline('u1');
    expect(bookmarks).toHaveLength(2);
    expect(bookmarks).toContainEqual(b1);
    expect(bookmarks).toContainEqual(b2);
    expect(await getBookmarksOffline('u3')).toEqual([other]);
  });
});
