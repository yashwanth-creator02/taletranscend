import { describe, it, expect, vi, beforeEach } from 'vitest';
import { toggleResonance, getResonanceStatus, getResonanceCount } from '../resonance.service.js';

// Mock @fb/index.js
vi.mock('@fb/index.js', () => {
  const getDoc = vi.fn();
  const setDoc = vi.fn(() => Promise.resolve());
  const deleteDoc = vi.fn(() => Promise.resolve());
  const updateDoc = vi.fn(() => Promise.resolve());
  return {
    auth: { currentUser: { uid: 'u1' } },
    db: {},
    getDoc,
    setDoc,
    deleteDoc,
    updateDoc,
    runTransaction: vi.fn(async (_db, fn) =>
      fn({ get: getDoc, set: setDoc, update: updateDoc, delete: deleteDoc })
    ),
    increment: vi.fn((v) => ({ type: 'increment', value: v })),
    serverTimestamp: vi.fn(() => 'mock-timestamp'),
    refs: {
      taleReaction: vi.fn((tid, uid) => ({ path: `tales/${tid}/reactions/${uid}` })),
      tale: vi.fn((tid) => ({ path: `tales/${tid}` })),
    },
  };
});

// Mock @/utils
vi.mock('@/utils', () => ({
  safeCall: vi.fn(async (promise, fallback) => {
    try {
      return await promise;
    } catch {
      return fallback;
    }
  }),
  guardOffline: vi.fn(() => false),
  checkRateLimit: vi.fn(() => true),
  escapeHtml: vi.fn((s) => s),
  createLogger: vi.fn(() => ({
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    log: vi.fn(),
  })),
}));

describe('ResonanceService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('toggleResonance', () => {
    it('should throw error if not authenticated', async () => {
      const { auth } = await import('@fb/index.js');
      const originalUser = auth.currentUser;
      auth.currentUser = null;
      await expect(toggleResonance('t1')).rejects.toThrow('Authentication required');
      auth.currentUser = originalUser;
    });

    it('should add reaction if it does not exist (toggle ON)', async () => {
      const { getDoc, setDoc, updateDoc, auth } = await import('@fb/index.js');
      auth.currentUser = { uid: 'u1' };

      getDoc
        .mockResolvedValueOnce({ exists: () => false }) // reactionSnap
        .mockResolvedValueOnce({
          // taleSnap
          exists: () => true,
          data: () => ({ reactionCount: 10 }),
        });

      const result = await toggleResonance('t1');

      expect(setDoc).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          userId: 'u1',
          type: 'like',
        })
      );
      expect(updateDoc).toHaveBeenCalledWith(expect.anything(), { reactionCount: 11 });
      expect(result).toEqual({ active: true, count: 11 });
    });

    it('should remove reaction if it exists (toggle OFF)', async () => {
      const { getDoc, deleteDoc, updateDoc, auth } = await import('@fb/index.js');
      auth.currentUser = { uid: 'u1' };

      getDoc
        .mockResolvedValueOnce({ exists: () => true }) // reactionSnap
        .mockResolvedValueOnce({
          // taleSnap
          exists: () => true,
          data: () => ({ reactionCount: 10 }),
        });

      const result = await toggleResonance('t1');

      expect(deleteDoc).toHaveBeenCalled();
      expect(updateDoc).toHaveBeenCalledWith(expect.anything(), { reactionCount: 9 });
      expect(result).toEqual({ active: false, count: 9 });
    });

    it('returns error status if rate-limited', async () => {
      const { checkRateLimit } = await import('@/utils');
      vi.mocked(checkRateLimit).mockReturnValue(false);

      const result = await toggleResonance('t1');

      expect(result.status).toBe('rate-limited');
    });
  });

  describe('getResonanceStatus', () => {
    it('should return true if reaction exists', async () => {
      const { getDoc, auth } = await import('@fb/index.js');
      auth.currentUser = { uid: 'u1' };
      getDoc.mockResolvedValueOnce({ exists: () => true });
      const result = await getResonanceStatus('t1');
      expect(result).toBe(true);
    });

    it('should check status for explicit userId', async () => {
      const { getDoc } = await import('@fb/index.js');
      getDoc.mockResolvedValueOnce({ exists: () => true });
      const result = await getResonanceStatus('t1', 'user-explicit');
      expect(result).toBe(true);
    });

    it('should return false if userId is anonymous or missing', async () => {
      const { auth } = await import('@fb/index.js');
      const original = auth.currentUser;
      auth.currentUser = null;
      expect(await getResonanceStatus('t1')).toBe(false);
      expect(await getResonanceStatus('t1', 'anonymous')).toBe(false);
      auth.currentUser = original;
    });
  });

  describe('getResonanceCount', () => {
    it('should return 0 if taleId is missing', async () => {
      expect(await getResonanceCount('')).toBe(0);
      expect(await getResonanceCount(null)).toBe(0);
    });

    it('should return reactionCount from tale doc', async () => {
      const { getDoc } = await import('@fb/index.js');
      getDoc.mockResolvedValueOnce({
        data: () => ({ reactionCount: 42 }),
      });
      const count = await getResonanceCount('tale-xyz');
      expect(count).toBe(42);
    });

    it('should default to 0 if reactionCount field is missing', async () => {
      const { getDoc } = await import('@fb/index.js');
      getDoc.mockResolvedValueOnce({
        data: () => ({}),
      });
      const count = await getResonanceCount('tale-xyz');
      expect(count).toBe(0);
    });
  });
});
